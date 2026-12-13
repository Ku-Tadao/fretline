"""Beat This! front end and overlapping time windows. Output times in seconds."""
import numpy as np
from dsp import load


def detect(wave,progress):
    progress('Finding beats and bar lines…',0.12)
    # Short clips get silent context. Compute mel frames in bounded 90 s strips.
    front=load('logmel.onnx')
    network=load('beat_this_final0.onnx')
    sr=22050
    hop=441
    length=len(wave)/sr
    pieces=[]
    for i in range(0,len(wave),sr*90):
        left=max(0,i-sr)
        end=min(len(wave),i+sr*90)
        chunk=np.ascontiguousarray(wave[None,left:end+sr])
        m=front.run(None,{'audio':chunk})[0]
        pieces.append(m[(i-left)//hop:int(np.ceil((end-left)/hop))])
    mel=np.concatenate(pieces)
    result=np.empty((2,len(mel)),np.float32)
    for i in range(0,len(mel),1300):
        left=max(0,i-100)
        stop=min(len(mel),i+1300)
        window=mel[left:stop+100]
        if len(window)<200:
            window=np.pad(window,((0,200-len(window)),(0,0)))
        values=network.run(None,{'mel':window[None]})
        result[:,i:stop]=np.vstack(values)[:,i-left:stop-left]
        progress('Finding beats and bar lines…',0.12+0.28*stop/len(mel))
    b,d=result
    candidates=np.flatnonzero((b>=0)&(b>=np.roll(b,1))&(b>np.roll(b,-1)))
    if b[0]>=0: candidates=np.r_[0,candidates]
    ix=[]
    for j in candidates:
        if not ix or j-ix[-1]>=10:
            ix.append(j)
        elif b[j]>b[ix[-1]]:
            ix[-1]=j
    beats=np.array(ix,dtype=float)/50
    if len(beats)<3:
        above=np.flatnonzero(abs(wave)>np.max(abs(wave))*0.1)
        first=float(above[0])/sr if len(above) else 0
        beats=np.arange(first,length,0.5)
        return dict(beats=beats.tolist(),bar1=first,meter=4,bpm=120,estimated=False)
    down=[k for k,j in enumerate(ix) if d[max(0,j-2):j+3].max()>=0]
    step=float(np.median(np.diff(beats)))
    diff=np.diff(down)
    meter=3 if len(diff) and np.mean(diff==3)>0.6 else 4
    first=down[0]%meter if down else 0
    return dict(beats=beats.tolist(),bar1=float(beats[first]),meter=meter,
                bpm=round(60/step,2),estimated=True)
