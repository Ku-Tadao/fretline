"""Stem separation with the model chosen in separators.json, one overlapping window at a time."""
import json
from pathlib import Path
import numpy as np
from dsp import load, MODELS
import fourier

REGISTRY = json.loads(Path(__file__).with_name('separators.json').read_text(encoding='utf-8'))
# ponytail: 1.3 s crossfade at window edges; the leaderboard's 50% overlap doubles GPU time for a few hundredths of a dB
OVERLAP = 58880
ORDER = ['Drums','Bass','Other','Vocals','Guitar','Piano']


def installed():
    return [m for m in REGISTRY['models'] if all((MODELS/f).is_file() for f in m['files'])]


def choose(wanted):
    ready = installed()
    if not ready:
        raise RuntimeError('No stem model is installed. Run scripts\\setup.ps1 -Stems.')
    for m in ready:
        if m['id'] == wanted:
            return m
    return next((m for m in ready if m['id'] == REGISTRY['default']), ready[0])


def open_model(m, gpu):
    nets = [load(f, gpu) for f in m['files']]
    return nets if m['family'] == 'demucs_bag' else nets[0]


def on_gpu(net):
    return 'DmlExecutionProvider' in (net[0] if isinstance(net, list) else net).get_providers()


def predict(net, batch, m):
    return getattr(fourier, m['family'])(net, batch)


def checked_prediction(net, batch, m):
    data = predict(net, batch, m)
    if data.shape != (len(m['stems']), 2, m['chunk']) or not np.isfinite(data).all() or np.max(np.abs(data)) > 4:
        raise RuntimeError('Invalid model output')
    return data


def separate(audio, config, progress):
    m = choose(config.get('model'))
    n = m['chunk']
    gpu = config.get('processor') != 'cpu'
    progress('Loading '+m['label']+'…', 0.01)
    try:
        net = open_model(m, gpu)
    except Exception:
        if not gpu:
            raise
        progress('GPU unavailable. Loading CPU model…',0.02)
        net = open_model(m, False)
    gpu = on_gpu(net)
    stride = n-OVERLAP
    # Stems are written in a fixed order whatever the model emits, so the mixer looks the same.
    order = sorted(range(len(m['stems'])), key=lambda i: ORDER.index(m['stems'][i]))
    other = m['stems'].index('Other')
    outputs = [np.memmap('stem%d.pcm'%i, mode='w+', dtype='<i2', shape=audio.shape) for i in range(len(order))]
    fade = np.linspace(0,1,OVERLAP,endpoint=False,dtype=np.float32)
    tail = None
    for at in range(0,len(audio),stride):
        if at and at+OVERLAP>=len(audio):
            break
        chunk = audio[at:at+n].astype(np.float32).T/32768
        size = chunk.shape[-1]
        if size<n:
            chunk = np.pad(chunk, ((0,0),(0,n-size)),mode='constant')
        batch = np.ascontiguousarray(chunk[None],dtype=np.float32)
        label = 'DirectML' if gpu else 'CPU'
        progress('Separating stems · '+label+' · %d%%'%round(100*at/len(audio)),0.05+0.93*at/len(audio))
        try:
            data = checked_prediction(net, batch, m)
        except Exception:
            if not gpu:
                raise
            del net
            gpu = False
            progress('Retrying separation on CPU…',0.05+0.93*at/len(audio))
            net = open_model(m, False)
            data = checked_prediction(net, batch, m)
        # The all-on mix should reproduce the supplied song even if the model leaves residual audio.
        data[other] += chunk - data.sum(axis=0)
        if tail is not None:
            data[:,:,:OVERLAP] = tail*(1-fade)+data[:,:,:OVERLAP]*fade
        tail = data[:,:,-OVERLAP:].copy()
        for i, output in zip(order, outputs):
            output[at:at+size] = np.rint(np.clip(data[i,:,:size].T*32768,-32768,32767)).astype('<i2')
    for out in outputs:
        out.flush()
    progress('Finishing stems…',1)
    return {'names':[m['stems'][i] for i in order], 'model':m['id'], 'processor':'DirectML' if gpu else 'CPU', 'frames':len(audio)}
