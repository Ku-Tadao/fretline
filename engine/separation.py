"""One six-source ONNX pass per overlapping 7.8 s window, bounded working memory."""
import numpy as np
from dsp import load, MODELS
from fourier import predict

N = 343980
OVERLAP = 44100
MODEL = 'demucs-fft-v1.onnx'
STEMS = ['Drums','Bass','Other','Vocals','Guitar','Piano']


def checked_prediction(net, batch):
    data = predict(net, batch)
    if data.shape != (len(STEMS), 2, N) or not np.isfinite(data).all() or np.max(np.abs(data)) > 4:
        raise RuntimeError('Invalid model output')
    return data


def separate(audio, config, progress):
    if not (MODELS/MODEL).exists():
        raise RuntimeError('Six-stem weights are not installed. Use the local extras setup described in the README.')
    gpu = config.get('processor') != 'cpu'
    progress('Loading six-stem model…', 0.01)
    try:
        net = load(MODEL,gpu)
    except Exception:
        if not gpu:
            raise
        progress('GPU unavailable. Loading CPU model…',0.02)
        net = load(MODEL)
    gpu = 'DmlExecutionProvider' in net.get_providers()
    stride = N-OVERLAP
    outputs = [np.memmap('stem%d.pcm'%i, mode='w+', dtype='<i2', shape=audio.shape) for i in range(6)]
    fade = np.linspace(0,1,OVERLAP,endpoint=False,dtype=np.float32)
    tail = None
    for at in range(0,len(audio),stride):
        if at and at+OVERLAP>=len(audio):
            break
        chunk = audio[at:at+N].astype(np.float32).T/32768
        size = chunk.shape[-1]
        if size<N:
            chunk = np.pad(chunk, ((0,0),(0,N-size)),mode='constant')
        batch = np.ascontiguousarray(chunk[None],dtype=np.float32)
        label = 'DirectML' if gpu else 'CPU'
        progress('Separating stems · '+label+' · %d%%'%round(100*at/len(audio)),0.05+0.93*at/len(audio))
        try:
            data = checked_prediction(net, batch)
        except Exception:
            if not gpu:
                raise
            del net
            gpu = False
            progress('Retrying separation on CPU…',0.05+0.93*at/len(audio))
            net = load(MODEL)
            data = checked_prediction(net, batch)
        # The all-on mix should reproduce the supplied song even if the model leaves residual audio.
        data[2] += chunk - data.sum(axis=0)
        if tail is not None:
            data[:,:,:OVERLAP] = tail*(1-fade)+data[:,:,:OVERLAP]*fade
        tail = data[:,:,-OVERLAP:].copy()
        for i, output in enumerate(outputs):
            output[at:at+size] = np.rint(np.clip(data[i,:,:size].T*32768,-32768,32767)).astype('<i2')
    for out in outputs:
        out.flush()
    progress('Finishing stems…',1)
    return {'names':STEMS, 'processor':'DirectML' if gpu else 'CPU', 'frames':len(audio)}
