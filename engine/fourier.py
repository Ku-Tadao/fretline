"""FFT interface for the 7.8-second hybrid Demucs graph."""
import numpy as np

WINDOW = np.hanning(4097)[:-1].astype(np.float32)
NORM = np.zeros(351232,np.float32)
for i in range(340):
    NORM[i*1024:i*1024+4096] += WINDOW**2
KEEP = slice(3584,3584+343980)


def predict(net, batch):
    padded = np.pad(batch[0],((0,0),(1536,1620)),mode='reflect')
    padded = np.pad(padded,((0,0),(2048,2048)),mode='reflect')
    time = np.lib.stride_tricks.sliding_window_view(padded,4096,axis=1)[:,::1024,:]
    spec = np.fft.rfft(time*WINDOW,axis=2,norm='ortho').transpose(0,2,1)
    real,imag,wave = net.run(None,{'mix':batch,
        '/real_stft/Conv_output_0':np.ascontiguousarray(spec.real,dtype=np.float32),
        '/real_stft/Conv_1_output_0':np.ascontiguousarray(spec.imag,dtype=np.float32)})
    if not (np.isfinite(wave).all() and np.isfinite(real).all() and np.isfinite(imag).all()):
        raise RuntimeError('Non-finite output from the separation model.')
    # Limit peak memory by reconstructing two channels at a time.
    for n in range(6):
        sl = slice(n*2,n*2+2)
        z = (real[sl]+1j*imag[sl]).transpose(0,2,1)
        chunks = np.fft.irfft(z,n=4096,norm='ortho',axis=2)*WINDOW
        signal = np.zeros((2,len(NORM)),np.float32)
        for phase in range(4):
            position = phase*1024
            block = chunks[:,phase::4].reshape(2,-1)
            signal[:,position:position+block.shape[1]] += block
        wave[0,n] += signal[:,KEEP]/NORM[KEEP]
    return wave[0]
