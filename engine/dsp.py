"""Signal utilities shared between analysis jobs. Times are always seconds."""
from pathlib import Path
import numpy as np

MODELS = Path(__file__).resolve().parents[1] / 'runtime' / 'models'
RATE = 44100


def load(name, gpu=False):
    import onnxruntime as ort
    path = MODELS / name
    if not path.is_file():
        raise RuntimeError('Missing model: ' + name + '. Run scripts/setup.ps1 with the matching options.')
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 4
    opts.inter_op_num_threads = 1
    opts.log_severity_level = 3
    # The arena keeps the separation graph's 10 GB peak for the whole session.
    opts.enable_cpu_mem_arena = False
    opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    providers = ['CPUExecutionProvider']
    if gpu and 'DmlExecutionProvider' in ort.get_available_providers():
        opts.enable_mem_pattern = False
        providers.insert(0, 'DmlExecutionProvider')
    return ort.InferenceSession(str(path), opts, providers=providers)


def mono(audio, channel='mid', factor=4):
    # Anti-alias high harmonics before integer decimation. Process in bounded blocks.
    kernel_size = 8 * factor + 1
    x = np.arange(kernel_size) - kernel_size // 2
    fir = np.sinc(x * 0.91 / factor) * np.hanning(kernel_size)
    fir = (fir / fir.sum()).astype(np.float32)
    pad = kernel_size // 2
    result = np.empty((len(audio) + factor - 1) // factor, np.float32)
    for i in range(0, len(audio), 441000):
        l, r = max(i - pad, 0), min(i + 441000 + pad, len(audio))
        a = audio[l:r].astype(np.float32) / 32768
        if channel == 'left':
            y = a[:, 0]
        elif channel == 'right':
            y = a[:, 1]
        elif channel == 'side':
            y = (a[:, 0] - a[:, 1]) / 2
        else:
            y = (a[:, 0] + a[:, 1]) / 2
        start = i - l
        dec = np.convolve(y, fir, mode='same')[start:start+441000:factor]
        result[i//factor:i//factor + len(dec)] = dec
    return result


def frames(audio, n, hop):
    pad = np.pad(audio, (n // 2, n // 2), mode='constant')
    return np.lib.stride_tricks.sliding_window_view(pad, n)[::hop]


def norm_rows(m):
    return m / (np.linalg.norm(m, axis=1, keepdims=True) + 1e-7)


def chroma(audio, sr=11025, hop=551):
    """Peak-weighted triangular log-frequency filters plus positive spectral flux."""
    n = 4096
    ff = np.fft.rfftfreq(n, 1/sr)
    lo, hi = np.searchsorted(ff, [28, 1700])
    midi = 69 + 12*np.log2(ff[lo:hi]/440)
    weights = np.maximum(0, 1 - np.abs((midi[:, None] - np.arange(12) + 6) % 12 - 6))
    weights *= np.minimum(1,(460/ff[lo:hi])**0.6)[:, None]
    weights = weights.astype(np.float32)
    chunk = frames(audio,n,hop)
    window = np.hanning(n).astype(np.float32)
    out = np.empty((len(chunk),12),np.float32)
    flux = np.empty(len(chunk),np.float32)
    last = np.zeros(hi-lo,np.float32)
    for i in range(0, len(chunk), 192):
        spectrum = np.abs(np.fft.rfft(chunk[i:i+192]*window,axis=1))[:,lo:hi]
        compressed = np.log1p(4*spectrum)
        f = np.maximum(0,np.diff(compressed,axis=0,prepend=last[None])).sum(axis=1)
        flux[i:i+len(f)] = f
        last = compressed[-1]
        peak = (spectrum >= np.roll(spectrum,1,axis=1)) & (spectrum > np.roll(spectrum,-1,axis=1))
        chrom = (np.sqrt(spectrum)*peak) @ weights
        out[i:i+len(chrom)] = np.maximum(0,chrom - np.median(chrom,axis=1,keepdims=True)*0.7)
    level = np.linalg.norm(out,axis=1)
    flux = np.minimum(1, flux/(np.percentile(flux,94)+1e-6))
    return norm_rows(out), flux, level


def midi_hz(midi):
    return 440 * 2**((midi-69)/12)
