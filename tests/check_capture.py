"""Live-input detector on recorded audio: onsets on time, pitch confirmed, low B reached.

Runs the same Detector the live ASIO/WASAPI/microphone path uses, fed as fast as possible.
Run: runtime\\python\\python.exe -I -B tests/check_capture.py
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'engine'))
import numpy as np  # noqa: E402
from capture import Detector  # noqa: E402

FIX = ROOT / '.cache' / 'fixtures'
truth = json.loads((FIX / 'expected.json').read_text())


def run(name, step, pitches, rate=44100, noise=0.0):
    pcm = np.fromfile(FIX / name / 'audio.pcm', '<i2').reshape(-1, 2).astype(np.float32).mean(1) / 32768
    if noise:
        rng = np.random.default_rng(1)
        t = np.arange(len(pcm)) / rate
        pcm = pcm + noise * rng.standard_normal(len(pcm)) + 0.01 * np.sin(2 * np.pi * 50 * t)
    det = Detector(rate)
    onsets, readings, log = [], [], []
    for i in range(0, len(pcm), 256):
        for ev in det.feed(pcm[i:i + 256]):
            log.append(ev)
            if ev['onset'] is not None:
                onsets.append(ev['time'] - ev['onset'])
            if ev['midi'] is not None:
                readings.append((ev['time'], ev['midi'] + ev['cents'] / 100))
    # The TypeScript scorer test replays this exact detector output.
    (FIX / f'events-{name}{"-noisy" if noise else ""}.json').write_text(json.dumps(log))
    expected = np.arange(len(pitches)) * step
    errors, pitch_ok = [], 0
    for k, t in enumerate(expected):
        near = [o for o in onsets if abs(o - t) < 0.1]
        if near:
            errors.append(min(near, key=lambda o: abs(o - t)) - t)
        # Pitch as the scorer would see it: any reading 40-150 ms after the attack within 40 cents.
        window = [m for (rt, m) in readings if t + 0.04 <= rt <= t + 0.15]
        if any(abs(m - pitches[k]) <= 0.4 for m in window):
            pitch_ok += 1
    extra = len(onsets) - len(errors)
    err = np.abs(errors) * 1000 if errors else np.array([999])
    print(f'{name:7s} onsets found {len(errors)}/{len(pitches)}  extra {extra}  '
          f'timing median {np.median(err):.1f} ms max {err.max():.1f} ms  pitch confirmed {pitch_ok}/{len(pitches)}')
    return len(errors), extra, err.max(), pitch_ok


ok = True
for args in [('guitar', 0.5, truth['notes'], 0), ('bass', 1.0, truth['bass'], 0), ('guitar', 0.5, truth['notes'], 0.004)]:
    found, extra, worst, pitch_ok = run(*args[:3], noise=args[3])
    n = len(args[2])
    ok &= found >= n - 1 and extra <= 2 and worst <= 30 and pitch_ok >= n - 2
print('PASS' if ok else 'FAIL')
sys.exit(0 if ok else 1)
