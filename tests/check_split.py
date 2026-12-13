"""GPU (DirectML) and CPU separation must agree, and stems must sum back to the mix.

Run: runtime\\python\\python.exe -I -B tests/check_split.py
"""
import os
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'engine'))
import numpy as np  # noqa: E402
from dsp import load  # noqa: E402
from fourier import predict  # noqa: E402
import separation  # noqa: E402
from separation import MODEL, N  # noqa: E402

pcm = np.fromfile(ROOT / '.cache/fixtures/mix/audio.pcm', '<i2').reshape(-1, 2)
chunk = np.zeros((2, N), np.float32)
chunk[:, :min(N, len(pcm))] = pcm[:N].T / 32768
batch = np.ascontiguousarray(chunk[None])

def timed(net, label):
    start = time.perf_counter()
    result = predict(net, batch)
    print(label, 'ok in %.2fs' % (time.perf_counter() - start))
    return result


cpu = timed(load(MODEL), 'CPU')
assert np.isfinite(cpu).all()
try:
    candidate = load(MODEL, True)
except Exception as exc:
    print('SKIP GPU parity: DirectML could not initialise:', str(exc)[:160])
    candidate = None
if candidate is not None and 'DmlExecutionProvider' in candidate.get_providers():
    gpu = timed(candidate, 'DirectML')
    rel = np.abs(cpu - gpu).max() / (np.abs(cpu).max() + 1e-9)
    print('max relative difference GPU vs CPU: %.5f%%' % (100 * rel))
    assert rel < 1e-3, 'GPU output disagrees with CPU'
else:
    print('SKIP GPU parity: no working DirectML provider; testing CPU fallback')
del candidate


def check_output(result):
    assert result['processor'] == 'CPU'
    assert result['frames'] == len(pcm)
    tracks = [np.fromfile(f'stem{i}.pcm', '<i2').reshape(-1, 2) for i in range(6)]
    assert all(t.shape == pcm.shape for t in tracks)
    error = np.abs(np.sum(tracks, axis=0, dtype=np.int32) - pcm)
    # Rounding six independent stereo signals can cost at most three PCM units.
    assert error.max() <= 3, ('all-on mix changed', int(error.max()))
    return int(error.max())


class Provider:
    def __init__(self, gpu):
        self.gpu = gpu

    def get_providers(self):
        return ['DmlExecutionProvider'] if self.gpu else ['CPUExecutionProvider']


def exercise_fallback(mode):
    # Replace only the model boundary. The actual overlap, CPU retry, residual,
    # clip/quantize and all six file writes run unchanged on the full fixture.
    calls = []
    def fake_load(name, gpu=False):
        if gpu and mode == 'startup':
            raise RuntimeError('GPU unavailable')
        return Provider(gpu and mode != 'absent')

    def fake_predict(net, audio):
        calls.append(net.gpu)
        if net.gpu and len(calls) == 2:
            if mode == 'exception':
                raise RuntimeError('device removed')
            return np.full((6, 2, N), np.nan, np.float32)
        out = np.zeros((6, 2, N), np.float32)
        out[1] = audio[0] * .38
        out[4] = audio[0] * .27
        return out

    old_load, old_predict = separation.load, separation.predict
    separation.load, separation.predict = fake_load, fake_predict
    try:
        result = separation.separate(pcm, {'processor':'auto'}, lambda *_: None)
        if mode in ('absent','startup'):
            assert not any(calls)
        else:
            assert calls[:3] == [True,True,False]
        assert not calls[-1]
        print(mode, 'fallback; max remix error:', check_output(result))
    finally:
        separation.load, separation.predict = old_load, old_predict


with tempfile.TemporaryDirectory(dir=ROOT/'.cache') as folder:
    original = Path.cwd()
    try:
        os.chdir(folder)
        result = separation.separate(pcm, {'processor':'cpu'}, lambda *_: None)
        print('Real CPU separation; max remix error:', check_output(result))
        for failure in ('absent','startup','exception','invalid'):
            exercise_fallback(failure)
    finally:
        os.chdir(original)
print('PASS')
