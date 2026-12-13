"""Instrument input: device list, live capture, and the detector shared with file playback.

Every input path (ASIO, WASAPI exclusive/shared, MME microphone, or a recorded file) goes
through Detector, so recorded audio tests the same code that scores live playing.
Events carry `onset` as an age in seconds (how long before the end of the latest block the
attack happened), so the app can place it on its own clock.
"""
import os
from pathlib import Path
import queue
import sys
import time

import numpy as np
from pitch import estimate

HOP = 512
EMIT_EVERY = 2
TAPE_SECONDS = 16 * 60


class Tape:
    """Raw input as mono int16 in a ring file (input.pcm in the job folder) so the app can keep takes.

    Stream sample n sits at byte (n % size) * 2, and the Detector's event `time` is n / rate, so a
    take is cut from the same clock the scorer uses. A listen job truncates the file when it starts.
    """
    def __init__(self, rate, path='input.pcm'):
        self.size = int(rate * TAPE_SECONDS)
        self.n = 0
        self.file = open(path, 'w+b')

    def write(self, block):
        pcm = (np.clip(block, -1, 1) * 32767).astype('<i2')
        while len(pcm):
            at = self.n % self.size
            part = pcm[:self.size - at]
            self.file.seek(at * 2)
            self.file.write(part.tobytes())
            self.n += len(part)
            pcm = pcm[len(part):]
        self.file.flush()  # A take may be cut as soon as the app sees the event for this block.


class Detector:
    def __init__(self, sr):
        self.sr = sr
        self.size = 4096 if sr <= 48000 else 8192  # ~85 ms: two cycles of a 5-string low B
        self.buf = np.zeros(self.size, np.float32)
        self.fft_n = 2048
        self.window = np.hanning(self.fft_n).astype(np.float32)
        self.big_window = np.hanning(self.size).astype(np.float32)
        edges = np.geomspace(60, min(10000, sr / 2 - 1), 37)
        bins = np.fft.rfftfreq(self.fft_n, 1 / sr)
        self.band_of = np.clip(np.searchsorted(edges, bins) - 1, -1, 35)
        self.band_of[(bins < edges[0]) | (bins > edges[-1])] = -1
        self.prev_rel = np.zeros(36)
        self.floor = None
        # Never assume a quieter input than about -70 dBFS hiss, or digital silence turns tiny
        # release clicks into huge relative jumps.
        counts = np.bincount(self.band_of[self.band_of >= 0], minlength=36)
        self.min_floor = 1e-7 * float((self.window ** 2).sum()) * np.maximum(counts, 1)
        self.flux_hist = np.zeros(40, np.float32)
        self.peak_flux = 0.0
        self.processed = 0
        self.last_onset = -1e9
        self.pending = np.zeros(0, np.float32)
        self.hops = 0
        self.dropped = 0
        # 50 Hz mains hum notch (single-coil pickups in Europe), applied to the pitch input.
        w0 = 2 * np.pi * 50 / sr
        r = 0.995
        self.notch_b = np.array([1, -2 * np.cos(w0), 1], np.float64)
        self.notch_a = np.array([1, -2 * r * np.cos(w0), r * r], np.float64)
        self.zi = np.zeros(2)
        freqs = np.fft.rfftfreq(self.size, 1 / sr)
        self.band = (freqs >= 28) & (freqs <= 2200)
        self.midi_axis = 69 + 12 * np.log2(np.maximum(freqs[self.band], 1) / 440)

    def _notch(self, x):
        b, a = self.notch_b, self.notch_a
        y = np.empty_like(x, dtype=np.float64)
        z1, z2 = self.zi
        for i, v in enumerate(x):  # ponytail: per-sample loop, ~5k samples/s per hop is fine in CPython
            out = b[0] * v + z1
            z1 = b[1] * v - a[1] * out + z2
            z2 = b[2] * v - a[2] * out
            y[i] = out
        self.zi = np.array([z1, z2])
        return y.astype(np.float32)

    def feed(self, block):
        """Accept any number of mono float samples. Return a list of events to emit."""
        self.pending = np.concatenate([self.pending, np.asarray(block, np.float32)])
        events = []
        while len(self.pending) >= HOP:
            hop, self.pending = self.pending[:HOP], self.pending[HOP:]
            ev = self._hop(self._notch(hop))
            if ev is not None:
                events.append(ev)
        return events

    def _hop(self, hop):
        self.buf = np.roll(self.buf, -HOP)
        self.buf[-HOP:] = hop
        self.processed += HOP
        self.hops += 1
        level = float(np.sqrt(np.mean(hop * hop)))

        # Onset: positive spectral flux on the newest 2048 samples, adaptive threshold.
        power = np.abs(np.fft.rfft(self.buf[-self.fft_n:] * self.window)) ** 2
        keep = self.band_of >= 0
        energy = np.bincount(self.band_of[keep], power[keep], minlength=36) + 1e-9
        # Running noise level per band: learns from quiet frames, creeps up slowly during notes.
        if self.floor is None:
            self.floor = energy.copy()
        quiet = energy < self.floor * 4
        self.floor = np.where(quiet, self.floor + 0.05 * (energy - self.floor), self.floor * 1.01)
        self.floor = np.maximum(self.floor, self.min_floor)
        rel = 10 * np.log10((energy + self.floor) / self.floor)
        flux = float(np.maximum(0, rel - self.prev_rel).sum())
        self.prev_rel = rel
        hist = self.flux_hist
        # Relative to recent attacks too, so note releases and sustain wobble do not retrigger.
        threshold = max(np.median(hist) * 2 + 25, 0.3 * self.peak_flux)
        self.peak_flux = max(flux, self.peak_flux * 0.985)
        self.flux_hist = np.roll(hist, -1)
        self.flux_hist[-1] = flux
        onset = None
        now = self.processed / self.sr
        if flux > threshold and flux > hist[-1] and level > 0.0015 and now - self.last_onset > 0.05:
            self.last_onset = now
            # The attack lies inside the newest hop. Report its age at the end of this block.
            onset = round(HOP / 2 / self.sr, 4)

        if onset is None and self.hops % EMIT_EVERY:
            return None

        midi, cents, peaks = None, 0, []
        if level > 0.0008:
            m, clarity = estimate(self.buf[None], self.sr, minimum=27, maximum=1400, quality=0.6)
            if m[0] > 0:
                midi = int(round(m[0]))
                cents = int(round((m[0] - midi) * 100))
            spec = np.abs(np.fft.rfft(self.buf * self.big_window))[self.band]
            top = spec.max()
            if top > 0:
                local = (spec[1:-1] > spec[:-2]) & (spec[1:-1] >= spec[2:]) & (spec[1:-1] > top * 0.06)
                ix = np.flatnonzero(local) + 1
                ix = ix[np.argsort(spec[ix])[::-1][:10]]
                peaks = [[round(float(self.midi_axis[i]), 2), round(float(spec[i] / top), 3)] for i in ix]
        return dict(type='input', level=round(level, 5), midi=midi, cents=cents, onset=onset,
                    peaks=peaks, dropped=self.dropped, time=round(now, 4))


def _sd():
    # sounddevice chooses a PortAudio library once, at import time. Selection must
    # agree between discovery and capture, and must never change the user's shell.
    asio = (Path(__file__).resolve().parents[1] / 'runtime' / 'python' / 'packages'
            / '_sounddevice_data' / 'portaudio-binaries' / 'libportaudio64bit-asio.dll')
    if sys.platform == 'win32':
        if asio.is_file():
            os.environ['SD_ENABLE_ASIO'] = '1'
        else:
            os.environ.pop('SD_ENABLE_ASIO', None)
    import sounddevice as sd
    return sd


def devices(config):
    sd = _sd()
    apis = sd.query_hostapis()
    out = []
    for i, d in enumerate(sd.query_devices()):
        if d['max_input_channels'] < 1:
            continue
        out.append(dict(id=i, name=d['name'], driver=apis[d['hostapi']]['name'],
                        channels=d['max_input_channels'], rate=d['default_samplerate'],
                        latency=round(d['default_low_input_latency'] * 1000, 1)))
    return dict(devices=out, drivers=[a['name'] for a in apis])


def listen(config, emit):
    if config.get('source') == 'file':
        return play_file(config, emit)
    sd = _sd()
    dev = int(config['device'])
    info = sd.query_devices(dev)
    driver = sd.query_hostapis(info['hostapi'])['name']
    channel = int(config.get('channel', 0))
    if not 0 <= channel < info['max_input_channels']:
        raise ValueError('That input channel does not exist on this device.')
    rate = int(config.get('rate') or info['default_samplerate'])
    extra = None
    if 'WASAPI' in driver and config.get('exclusive'):
        extra = sd.WasapiSettings(exclusive=True)
    elif 'ASIO' in driver:
        extra = sd.AsioSettings(channel_selectors=[channel])
    channels = 1 if 'ASIO' in driver else channel + 1
    pick = 0 if 'ASIO' in driver else channel
    q = queue.Queue(maxsize=400)
    det = Detector(rate)
    tape = Tape(rate)

    def callback(indata, frames, t, status):
        try:
            q.put_nowait(indata[:, pick].copy())
        except queue.Full:
            det.dropped += 1

    with sd.InputStream(device=dev, channels=channels, samplerate=rate, blocksize=256,
                        latency='low', dtype='float32', callback=callback, extra_settings=extra) as stream:
        emit('connected', sampleRate=rate, driver=driver + (' exclusive' if extra and 'WASAPI' in driver else ''),
             channels=info['max_input_channels'], latency=round(stream.latency * 1000, 1))
        while True:
            block = q.get()
            # Ages are measured from the end of the newest block; account for queued audio.
            backlog = q.qsize() * 256 / rate
            tape.write(block)
            for ev in det.feed(block):
                if ev['onset'] is not None:
                    ev['onset'] = round(ev['onset'] + backlog, 4)
                print_event(emit, ev)


def play_file(config, emit):
    """Feed audio.pcm (44.1 kHz stereo int16 in the job folder) through the detector in real time."""
    pcm = np.fromfile(Path('audio.pcm'), '<i2').reshape(-1, 2)
    mono = pcm.astype(np.float32).mean(axis=1) / 32768
    rate = 44100
    det = Detector(rate)
    tape = Tape(rate)
    emit('connected', sampleRate=rate, driver='Recorded file', channels=1, latency=0)
    realtime = config.get('realtime', True)
    start = time.perf_counter()
    for i in range(0, len(mono), 256):
        tape.write(mono[i:i + 256])
        for ev in det.feed(mono[i:i + 256]):
            print_event(emit, ev)
        if realtime:
            ahead = (i + 256) / rate - (time.perf_counter() - start)
            if ahead > 0:
                time.sleep(ahead)
    return dict(frames=len(mono))


def print_event(emit, ev):
    emit(ev.pop('type'), **ev)
