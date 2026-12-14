"""Install only pinned x64 wheels and inert ONNX files into this app's runtime."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import importlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import urllib.request
import zipfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
CACHE = ROOT / '.cache'
MODELS = ROOT / 'runtime' / 'models'
LIB = ROOT / 'runtime' / 'python' / 'packages'
BEAT = 'https://huggingface.co/nilsbc/beat-this-onnx/resolve/0d66b58ee1b3b42ec5e82334949626295f3ed82b/'
SEPARATORS = json.loads((ROOT / 'engine' / 'separators.json').read_text(encoding='utf-8'))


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


def install_separator(m, prepare, schema):
    sources = [fetch(dict(name=m['label'], url=d['url'], sha256=d['sha256']))[1] for d in m['download']]
    if m['prepare'] == 'export':
        # No ONNX release exists; convert the checkpoint with a Python that has PyTorch.
        torch_python = os.environ.get('FRETLINE_TORCH_PYTHON') or shutil.which('python') or 'python'
        core = CACHE / (Path(m['files'][0]).stem + '-core.onnx')
        print('Converting', m['label'], 'with', torch_python, flush=True)
        if subprocess.run([torch_python, str(HERE / 'export_guitar.py'), str(sources[0]), str(core)]).returncode:
            raise RuntimeError('Converting ' + m['label'] + ' needs a Python with PyTorch. Set FRETLINE_TORCH_PYTHON '
                               'to one, or install: pip install torch einops rotary-embedding-torch beartype librosa onnx')
        sources = [core]
    for source, target in zip(sources, m['files']):
        prepare('gates' if m['prepare'] == 'export' else m['prepare'], source, MODELS / target, schema, len(m['stems']))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--stems', action='store_true', help='install the default separation model')
    parser.add_argument('--models', default='', help='comma-separated separation model ids, or "all"')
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
    known = {m['id']: m for m in SEPARATORS['models']}
    wanted = [x for x in args.models.split(',') if x]
    wanted = list(known) if wanted == ['all'] else wanted
    if args.stems and SEPARATORS['default'] not in wanted:
        wanted.insert(0, SEPARATORS['default'])
    unknown = [x for x in wanted if x not in known]
    if unknown:
        raise SystemExit('Unknown separation model: ' + ', '.join(unknown) + '. Choose from: ' + ', '.join(known))
    separators = [known[x] for x in wanted]
    with ThreadPoolExecutor(max_workers=4) as pool:
        for item in pool.map(fetch, items):
            install(item, args)
    if not (MODELS / 'basic-pitch.onnx').is_file():
        raise RuntimeError('Basic Pitch model unavailable')
    # A fresh embedded Python may have cached the previously absent packages path.
    importlib.invalidate_caches()
    import numpy
    import onnxruntime as ort
    if separators:
        # Load only the generated protobuf definition from the pinned ONNX wheel.
        _, wheel = fetch(dict(name='ONNX schema',
            url='https://files.pythonhosted.org/packages/38/ce/102fd4a0b2a6d111a9c86745e084c4c68c0ee020eaa359a03a8d43e4646f/onnx-1.23.2-cp312-abi3-win_amd64.whl',
            sha256='9b382ba898a7c142a0801d03cf04ecabced96c1543c7b643a86f0928143802de'))
        sys.path.insert(0,str(wheel)+'/onnx')
        sys.path.insert(0,str(HERE))
        import onnx_ml_pb2
        from prepare_stems import prepare
        for m in separators:
            install_separator(m, prepare, onnx_ml_pb2)
    if not args.extras_only:
        sys.path.insert(0,str(HERE))
        import tools
        tools.setup()
    print('Offline worker ready. NumPy', numpy.__version__, 'ONNX Runtime', ort.__version__,
          ort.get_available_providers())


if __name__ == '__main__':
    main()
