"""NumPy STFT front ends around the separation graphs.

Every family turns one (1, 2, N) float chunk into (stems, 2, N) in the model's own stem order.
The graphs only hold the networks; transforms match torch.stft/istft with center=True.
"""
import json
import numpy as np


def hann(n):
    return (0.5-0.5*np.cos(2*np.pi*np.arange(n)/n)).astype(np.float32)


def stft(x, n, hop, window, scale=1.0):
    padded = np.pad(x, ((0,0),(n//2,n//2)), mode='reflect')
    frames = np.lib.stride_tricks.sliding_window_view(padded, n, axis=1)[:, ::hop]
    return (np.fft.rfft(frames*window, axis=2)*scale).transpose(0,2,1)


def istft(z, n, hop, window, length, scale=1.0):
    frames = np.fft.irfft(z.transpose(0,2,1), n=n, axis=2)*(window*scale)
    out = np.zeros((z.shape[0], n+hop*(frames.shape[1]-1)), np.float32)
    norm = np.zeros(out.shape[1], np.float32)
    for t in range(frames.shape[1]):
        out[:, t*hop:t*hop+n] += frames[:, t]
        norm[t*hop:t*hop+n] += window**2
    keep = slice(n//2, n//2+length)
    return out[:, keep]/np.maximum(norm[keep], 1e-8)


def finite(*arrays):
    if not all(np.isfinite(a).all() for a in arrays):
        raise RuntimeError('Non-finite output from the separation model.')


def roformer_sw(net, batch):
    """BS-RoFormer SW: stereo STFT packed per bin as [re L, im L, re R, im R] -> six complex masks."""
    n = batch.shape[-1]
    spec = stft(batch[0], 2048, 512, hann(2048))
    packed = np.empty((4*spec.shape[1], spec.shape[2]), np.float32)
    packed[0::4], packed[1::4] = spec[0].real, spec[0].imag
    packed[2::4], packed[3::4] = spec[1].real, spec[1].imag
    masks = net.run(None, {'stft_chunk': packed})[0]
    finite(masks)
    out = np.empty((masks.shape[1], 2, n), np.float32)
    for s in range(masks.shape[1]):
        m = masks[:, s]
        z = np.stack([m[0::4]+1j*m[1::4], m[2::4]+1j*m[3::4]])*spec
        z[:, 0] = 0
        out[s] = istft(z, 2048, 512, hann(2048), n)
    return out


def melband(net, batch):
    """Mel-Band RoFormer core: band-gathered STFT in, per-band complex masks out, averaged where bands overlap."""
    meta = json.loads(net.get_modelmeta().custom_metadata_map['fretline'])
    n, fft, hop = batch.shape[-1], meta['n_fft'], meta['hop']
    index = np.array(meta['freq_indices'])
    spec = stft(batch[0], fft, hop, hann(fft))
    interleaved = spec.transpose(1,0,2).reshape(-1, spec.shape[2])  # row = bin*2 + channel
    picked = interleaved[index]
    bands = np.stack([picked.real, picked.imag], -1).transpose(1,0,2).reshape(1, spec.shape[2], -1)
    masks = net.run(None, {'bands': np.ascontiguousarray(bands, np.float32)})[0]
    finite(masks)
    count = np.repeat(np.array(meta['bands_per_freq'], np.float32), 2)[:, None]
    out = np.zeros((2, 2, n), np.float32)
    m = masks[0, 0].reshape(spec.shape[2], -1, 2)
    summed = np.zeros(interleaved.shape, np.complex64)
    np.add.at(summed, index, (m[..., 0]+1j*m[..., 1]).T)
    z = (summed/np.maximum(count, 1e-8)*interleaved).reshape(-1, 2, spec.shape[2]).transpose(1,0,2)
    if meta['zero_dc']:
        z[:, 0] = 0
    out[0] = istft(z, fft, hop, hann(fft), n)
    return out  # Guitar, then an empty Other that separation fills with the residual


def scnet(net, batch):
    """SCNet: rectangular-window normalized STFT, end-padded to an even frame count, four stems out."""
    n, fft, hop = batch.shape[-1], 4096, 1024
    pad = hop - n % hop
    if (n+pad)//hop % 2 == 0:
        pad += hop
    x = np.pad(batch[0], ((0,0),(0,pad)))
    window = np.ones(fft, np.float32)
    spec = stft(x, fft, hop, window, fft**-0.5)
    packed = np.stack([spec[0].real, spec[0].imag, spec[1].real, spec[1].imag])[None].astype(np.float32)
    out_spec = net.run(None, {'spec': packed})[0][0]
    finite(out_spec)
    out = np.empty((4, 2, n), np.float32)
    for s in range(4):
        c = out_spec[4*s:4*s+4]
        z = np.stack([c[0]+1j*c[1], c[2]+1j*c[3]])
        out[s] = istft(z, fft, hop, window, n+pad, fft**0.5)[:, :n]
    return out


DEMUCS_WINDOW = hann(4096)


def demucs(net, batch):
    """Hybrid Demucs with its STFT moved out of the graph: 7.8 s chunks, 'ortho' FFT, extra reflect padding."""
    n = batch.shape[-1]
    padded = np.pad(batch[0],((0,0),(1536,1620)),mode='reflect')
    spec = stft(padded, 4096, 1024, DEMUCS_WINDOW, 4096**-0.5)
    real,imag,wave = net.run(None,{'mix':batch,
        '/real_stft/Conv_output_0':np.ascontiguousarray(spec.real,dtype=np.float32),
        '/real_stft/Conv_1_output_0':np.ascontiguousarray(spec.imag,dtype=np.float32)})
    finite(real, imag, wave)
    for s in range(wave.shape[1]):
        z = real[s*2:s*2+2]+1j*imag[s*2:s*2+2]
        wave[0,s] += istft(z, 4096, 1024, DEMUCS_WINDOW, 1536+n, 4096**0.5)[:, 1536:]
    return wave[0]


def demucs_bag(nets, batch):
    """HT-Demucs FT: four specialists, each keeping only the stem it was tuned for."""
    return np.stack([demucs(net, batch)[i] for i, net in enumerate(nets)])
