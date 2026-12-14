"""Convert becruily's Mel-Band RoFormer guitar checkpoint to the ONNX network core Fretline runs.

Needs a Python with PyTorch, run once by setup.ps1 -Models melband-guitar:
    pip install torch einops rotary-embedding-torch beartype librosa onnx
Usage: python export_guitar.py <becruily_guitar.ckpt> <out.onnx>

Only the band split, transformers and mask head are exported. STFT, the mel-band gather, mask
averaging and ISTFT run in engine/fourier.py; the band layout they need is stored in the model's metadata.
The model code comes from ZFTurbo/Music-Source-Separation-Training (MIT), pinned by commit and checksum.
"""
import hashlib
import json
import sys
import urllib.request
from pathlib import Path

COMMIT = '3e6b5011d1a1cd827bd755e87604b11e1d659d5c'
CODE = {'mel_band_roformer.py': 'a28fce62020faad6461176660e012cf5799ae8a26c76fe4b2bc636f5b44b9fc5',
        'attend.py': '9e2bc619b93482c61bf18b807f170c5a95f94a68dc7832171b3377d8114ad661'}
# model: section of config_guitar_becruily.yaml, inference settings only
CONFIG = dict(dim=256, depth=4, stereo=True, num_stems=1, time_transformer_depth=1, freq_transformer_depth=1,
              num_bands=60, dim_head=64, heads=8, attn_dropout=0, ff_dropout=0, flash_attn=False,
              dim_freqs_in=1025, sample_rate=44100, stft_n_fft=2048, stft_hop_length=441, stft_win_length=2048,
              stft_normalized=False, mask_estimator_depth=2, mlp_expansion_factor=1)
CHUNK = 485100
GROUP = 2  # bands per time-attention pass; 15 took 7.8 s, 6 took 3.4 s, 2 took 2.7 s on a 12 GB RTX 3080 Ti


def fetch_code(root):
    folder = root / 'models' / 'bs_roformer'
    folder.mkdir(parents=True, exist_ok=True)
    for name in ('models/__init__.py', 'models/bs_roformer/__init__.py'):
        (root / name).touch()
    for name, sha in CODE.items():
        path = folder / name
        if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != sha:
            url = f'https://raw.githubusercontent.com/ZFTurbo/Music-Source-Separation-Training/{COMMIT}/models/bs_roformer/{name}'
            data = urllib.request.urlopen(url, timeout=60).read()
            if hashlib.sha256(data).hexdigest() != sha:
                raise ValueError('Checksum mismatch: ' + name)
            path.write_bytes(data)


def main(ckpt, out):
    root = Path(__file__).resolve().parents[1] / '.cache' / ('msst-' + COMMIT[:12])
    fetch_code(root)
    sys.path.insert(0, str(root))
    try:
        import onnx
        import torch
        from einops import pack, rearrange, unpack
        from models.bs_roformer.mel_band_roformer import MelBandRoformer
    except ImportError as exc:
        sys.exit(f'{exc}. This Python needs: pip install torch einops rotary-embedding-torch beartype librosa onnx')

    model = MelBandRoformer(**CONFIG).eval()
    state = torch.load(ckpt, map_location='cpu', weights_only=True)
    missing, unexpected = model.load_state_dict(state.get('state_dict', state), strict=False)
    # Only the band-layout buffers are rebuilt from the config rather than stored.
    if unexpected or not all('freq' in m or 'num_' in m for m in missing):
        raise RuntimeError(f'Checkpoint does not match the model: {missing} {unexpected}')

    class Core(torch.nn.Module):
        def __init__(self, m):
            super().__init__()
            self.m = m

        def forward(self, x):  # (1, frames, bands*2): band-gathered STFT, complex folded last
            m = self.m
            x = m.band_split(x)
            for time_t, freq_t in m.layers:
                x = rearrange(x, 'b t f d -> b f t d')
                x, ps = pack([x], '* t d')
                # Attend over time a few bands at a time: the same math, but DirectML never holds all
                # 60 bands' 1101x1101 score matrices at once (that overflows a 12 GB card and runs 50x slower).
                x = torch.cat([time_t(part) for part in x.split(GROUP)], 0)
                x, = unpack(x, ps, '* t d')
                x = rearrange(x, 'b f t d -> b t f d')
                x, ps = pack([x], '* f d')
                x, = unpack(freq_t(x), ps, '* f d')
            return torch.stack([fn(x) for fn in m.mask_estimators], dim=1)

    index = model.freq_indices.numpy()
    frames = 1 + CHUNK // CONFIG['stft_hop_length']
    with torch.no_grad():
        torch.onnx.export(Core(model).eval(), (torch.randn(1, frames, len(index) * 2),), str(out),
                          input_names=['bands'], output_names=['masks'], opset_version=17, dynamo=False)
    graph = onnx.load(str(out))
    meta = dict(n_fft=CONFIG['stft_n_fft'], hop=CONFIG['stft_hop_length'], chunk=CHUNK, zero_dc=True,
                freq_indices=index.tolist(), bands_per_freq=model.num_bands_per_freq.numpy().tolist())
    onnx.helper.set_model_props(graph, {'fretline': json.dumps(meta)})
    onnx.save(graph, str(out))
    print('Exported', out)


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]))
