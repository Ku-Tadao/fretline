"""Install only pinned x64 wheels and inert ONNX files into this app's runtime."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import importlib
import json
from pathlib import Path
import shutil
import sys
import urllib.request
import zipfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
CACHE = ROOT / '.cache'
MODELS = ROOT / 'runtime' / 'models'
LIB = ROOT / 'runtime' / 'python' / 'packages'
BEAT = 'https://huggingface.co/nilsbc/beat-this-onnx/resolve/0d66b58ee1b3b42ec5e82334949626295f3ed82b/'
DEMIX = 'https://huggingface.co/StemSplitio/htdemucs-6s-onnx/resolve/49df9b6989cf2150840ea65b0bef77a2e471b678/'


def check(path, sha):
    if not path.is_file():
        return False
    with path.open('rb') as src:
        return hashlib.file_digest(src, 'sha256').hexdigest() == sha


def fetch(spec):
    name, url, sha = spec['name'], spec['url'], spec['sha256']
    file = CACHE / url.split('/')[-1]
    if not check(file, sha):
        print('Fetching', name, flush=True)
        part = file.with_suffix('.partial')
        for attempt in range(3):
            try:
                with urllib.request.urlopen(url, timeout=100) as source, part.open('wb') as out:
                    shutil.copyfileobj(source, out, length=1024 * 1024)
                if not check(part, sha):
                    raise ValueError('Checksum mismatch: ' + name)
                part.replace(file)
                break
            except (OSError, ValueError):
                if attempt == 2:
                    raise
    return name, file


def install(item, args):
    name, file = item
    if file.suffix == '.onnx':
        shutil.copyfile(file, MODELS / file.name)
        return
    with zipfile.ZipFile(file) as whl:
        for entry in whl.infolist():
            path = Path(entry.filename)
            if entry.is_dir():
                continue
            if path.is_absolute() or path.drive or '..' in path.parts:
                raise ValueError('Unsafe wheel path')
            if name == 'basic-pitch':
                if path.name == 'nmp.onnx':
                    (MODELS / 'basic-pitch.onnx').write_bytes(whl.read(entry))
                if '.dist-info/' not in entry.filename:
                    continue
            is_asio = 'asio' in path.name.lower() and path.suffix == '.dll'
            if is_asio and not args.asio:
                continue
            if args.extras_only and not is_asio:
                continue
            if path.parts[0].endswith('.data'):
                if path.parts[1] not in ('purelib', 'platlib'):
                    continue
                path = Path(*path.parts[2:])
            dest = LIB / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            with whl.open(entry) as src, dest.open('wb') as out:
                shutil.copyfileobj(src, out)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--stems', action='store_true')
    parser.add_argument('--asio', action='store_true')
    parser.add_argument('--extras-only', action='store_true')
    args = parser.parse_args()
    MODELS.mkdir(exist_ok=True, parents=True)
    CACHE.mkdir(exist_ok=True)
    items = json.loads((HERE / 'wheels.json').read_text(encoding='utf-8-sig'))
    if args.extras_only:
        items = [x for x in items if x['name'] == 'sounddevice' and args.asio]
    else:
        items.extend([
            dict(name='Beat This!', url=BEAT+'beat_this_final0.onnx',
                 sha256='a7e2c68b27f9db6a73416017f784ea8551a01373f4955a98db018827760c4a14'),
            dict(name='Beat This! mel filters', url=BEAT+'logmel.onnx',
                 sha256='f5afa499f5a42b05ea89a214561170cd4b76f92d67d3227f7c9833e8d79bbb43'),
        ])
    if args.stems:
        items.append(dict(name='HT-Demucs 6-stem (MIT, ONNX export by StemSplit)',
                          url=DEMIX+'htdemucs_6s_fp16weights.onnx',
                          sha256='7ce55792e2231c93fbf92de95f5fd5b3a5e6c89f7db690dfd693e8f1dce56869'))
    with ThreadPoolExecutor(max_workers=4) as pool:
        for item in pool.map(fetch, items):
            install(item, args)
    if not (MODELS / 'basic-pitch.onnx').is_file():
        raise RuntimeError('Basic Pitch model unavailable')
    # A fresh embedded Python may have cached the previously absent packages path.
    importlib.invalidate_caches()
    import numpy
    import onnxruntime as ort
    if args.stems:
        # Load only the generated protobuf definition from the pinned ONNX wheel.
        _, wheel = fetch(dict(name='ONNX schema',
            url='https://files.pythonhosted.org/packages/38/ce/102fd4a0b2a6d111a9c86745e084c4c68c0ee020eaa359a03a8d43e4646f/onnx-1.23.2-cp312-abi3-win_amd64.whl',
            sha256='9b382ba898a7c142a0801d03cf04ecabced96c1543c7b643a86f0928143802de'))
        sys.path.insert(0,str(wheel)+'/onnx')
        sys.path.insert(0,str(HERE))
        import onnx_ml_pb2
        from prepare_stems import prepare
        prepare(MODELS/'htdemucs_6s_fp16weights.onnx',MODELS/'demucs-fft-v1.onnx',onnx_ml_pb2)
    print('Offline worker ready. NumPy', numpy.__version__, 'ONNX Runtime', ort.__version__,
          ort.get_available_providers())


if __name__ == '__main__':
    main()
