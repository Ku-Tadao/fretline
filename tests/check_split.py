"""Every installed separation model: GPU (DirectML) and CPU must agree, and stems must sum back to the mix.

Run: runtime\\python\\python.exe -I -B tests/check_split.py [model ids]
"""
import os
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'engine'))
import numpy as np  # noqa: E402
import separation  # noqa: E402
from separation import ORDER, installed, open_model, predict  # noqa: E402

pcm = np.fromfile(ROOT / '.cache/fixtures/mix/audio.pcm', '<i2').reshape(-1, 2)
models = [m for m in installed() if len(sys.argv) < 2 or m['id'] in sys.argv[1:]]
assert models, 'No separation model installed'


def batch_for(n):
    chunk = np.zeros((2, n), np.float32)
    chunk[:, :min(n, len(pcm))] = pcm[:n].T / 32768
    return np.ascontiguousarray(chunk[None])


def timed(net, m, label):
    start = time.perf_counter()
    result = predict(net, batch_for(m['chunk']), m)
    print('  ', label, 'ok in %.2fs' % (time.perf_counter() - start))
    return result


def check_output(result, m, processor=None):
    if processor:
        assert result['processor'] == processor
    assert result['frames'] == len(pcm)
    assert result['names'] == sorted(m['stems'], key=ORDER.index)
    tracks = [np.fromfile(f'stem{i}.pcm', '<i2').reshape(-1, 2) for i in range(len(m['stems']))]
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


def exercise_fallback(mode, m):
    # Replace only the model boundary. The actual overlap, CPU retry, residual,
    # clip/quantize and all file writes run unchanged on the full fixture.
    calls = []
    def fake_open(spec, gpu):
        if gpu and mode == 'startup':
            raise RuntimeError('GPU unavailable')
        return Provider(gpu and mode != 'absent')

    def fake_predict(net, audio, spec):
        calls.append(net.gpu)
        if net.gpu and len(calls) == 2:
            if mode == 'exception':
                raise RuntimeError('device removed')
            return np.full((len(spec['stems']), 2, spec['chunk']), np.nan, np.float32)
        out = np.zeros((len(spec['stems']), 2, spec['chunk']), np.float32)
        out[0] = audio[0] * .38
        return out

    old = separation.open_model, separation.predict
    separation.open_model, separation.predict = fake_open, fake_predict
    try:
        result = separation.separate(pcm, {'processor':'auto','model':m['id']}, lambda *_: None)
        if mode in ('absent','startup'):
            assert not any(calls)
        else:
            assert calls[:3] == [True,True,False]
        assert not calls[-1]
        print('  ', mode, 'fallback; max remix error:', check_output(result, m))
    finally:
        separation.open_model, separation.predict = old


with tempfile.TemporaryDirectory(dir=ROOT/'.cache') as folder:
    original = Path.cwd()
    try:
        os.chdir(folder)
        for m in models:
            print(m['label'])
            cpu = timed(open_model(m, False), m, 'CPU')
            assert np.isfinite(cpu).all()
            try:
                candidate = open_model(m, True)
            except Exception as exc:
                print('   SKIP GPU parity: DirectML could not initialise:', str(exc)[:160])
                candidate = None
            if candidate is not None and separation.on_gpu(candidate):
                gpu = timed(candidate, m, 'DirectML')
                rel = np.abs(cpu - gpu).max() / (np.abs(cpu).max() + 1e-9)
                print('   max relative difference GPU vs CPU: %.5f%%' % (100 * rel))
                assert rel < 1e-3, 'GPU output disagrees with CPU'
            else:
                print('   SKIP GPU parity: no working DirectML provider')
            del candidate
            result = separation.separate(pcm, {'processor':'auto','model':m['id']}, lambda *_: None)
            assert result['model'] == m['id']
            print('   Real separation (%s); max remix error:' % result['processor'], check_output(result, m))
        for failure in ('absent','startup','exception','invalid'):
            exercise_fallback(failure, models[0])
    finally:
        os.chdir(original)
print('PASS')
