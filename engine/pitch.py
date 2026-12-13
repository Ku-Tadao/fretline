"""McLeod normalized square difference, with early-peak selection and parabolic tuning."""
import numpy as np


def estimate(blocks,sample_rate,minimum=27,maximum=950,quality=0.58):
    rows=np.atleast_2d(blocks).astype(np.float32,copy=False)
    rows=rows-rows.mean(axis=1,keepdims=True)
    n=rows.shape[-1]
    lo=max(2,int(sample_rate/maximum))
    hi=min(int(sample_rate/minimum)+1,n//2)
    if hi<=lo+2:
        return np.zeros(len(rows)),np.zeros(len(rows))
    size=1<<(n+hi).bit_length()
    power=np.abs(np.fft.rfft(rows,n=size,axis=1))**2
    corr=np.fft.irfft(power,n=size,axis=1)[:,:hi+1]
    energy=np.pad(np.cumsum(rows*rows,axis=1),((0,0),(1,0)))
    den=energy[:,n-hi:][:,::-1]+energy[:,n:n+1]-energy[:,:hi+1]
    nsdf=2*corr/(den+1e-12)
    local=(nsdf[:,1:-1]>nsdf[:,:-2]) & (nsdf[:,1:-1]>=nsdf[:,2:])
    maxima=np.where(local,nsdf[:,1:-1],0)
    maxima[:,:lo-1]=0
    floor=np.maximum(quality,0.88*maxima.max(1,keepdims=True))
    lag=np.argmax(maxima>=floor,axis=1)+1
    idx=np.arange(len(rows))
    a,b,c=nsdf[idx,lag-1],nsdf[idx,lag],nsdf[idx,lag+1]
    shift=np.clip((a-c)/(2*(a+c-2*b)-1e-10),-0.5,0.5)
    hz=sample_rate/(lag+shift)
    valid=(lag>1)&(b>=quality)&(hz>=minimum)&(hz<=maximum)
    midi=np.where(valid,69+12*np.log2(hz/440),0)
    return midi, np.where(valid,np.clip(b,0,1),0)


def track(wave,sr,hop,minimum=27,maximum=370):
    from dsp import frames
    blocks=frames(wave,int(0.105*sr)//2*2,hop)
    midi,clarity=np.zeros((2,len(blocks)))
    rms=np.sqrt(np.mean(blocks[:,::5]**2,axis=1))
    for i in range(0,len(blocks),192):
        midi[i:i+192],clarity[i:i+192]=estimate(blocks[i:i+192],sr,minimum,maximum)
    silence=rms<max(0.0005,np.percentile(rms,95)*0.047)
    midi[silence]=0
    # Vote across five frames to suppress isolated harmonics and boundary glitches.
    notes=np.rint(np.median(np.lib.stride_tricks.sliding_window_view(np.pad(midi,2),5),axis=1))
    reduced=wave[:len(wave)//hop*hop].reshape(-1,hop)
    level=np.sqrt(np.mean(reduced**2,axis=1))
    prev=np.pad(level,(4,0))
    floor=max(0.001,np.percentile(level,92)*0.11)
    attack=(level>floor)&(level>np.maximum(prev[1:-3],prev[:-4])*2.25)
    return notes,clarity,np.pad(attack,(0,len(notes)-len(attack)))
