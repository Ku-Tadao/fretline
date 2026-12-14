"""Private stdio worker. Receives settings on stdin. All PCM is confined to the job directory."""
import json
import sys
from pathlib import Path

MODELS = Path(__file__).resolve().parents[1] / 'runtime' / 'models'


def emit(kind, **data):
    print(json.dumps(dict(type=kind, **data), allow_nan=False, separators=(',', ':')), flush=True)


def progress(message, fraction):
    emit('progress', message=message, fraction=float(fraction))


def main():
    task = sys.argv[1]
    config = json.load(sys.stdin)
    if task == 'download':
        from youtube import download
        return download(config, progress)
    if task == 'hardware':
        from hardware import hardware
        return hardware()
    if task in ('devices', 'listen'):
        from capture import devices, listen
        return devices(config) if task == 'devices' else listen(config, emit)
    import numpy as np
    source = Path('audio.pcm')
    if not source.is_file() or source.stat().st_size < 44100 // 2 * 4:
        raise ValueError('Choose at least half a second of audio.')
    audio = np.memmap(source, dtype='<i2', mode='r').reshape(-1, 2)
    if task == 'split':
        from separation import separate
        return separate(audio, config, progress)
    if task == 'align':
        from align import align
        return align(audio, config, progress)
    if task == 'draft':
        from transcription import transcribe
        return transcribe(audio, config, progress)
    raise ValueError('Unsupported analysis')


if __name__ == '__main__':
    try:
        emit('result', data=main())
    except Exception as exc:
        emit('error', message=str(exc)[:800] or type(exc).__name__)
        sys.exit(1)
