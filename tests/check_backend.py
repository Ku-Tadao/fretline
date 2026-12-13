"""Verify the bundled Windows PortAudio backend. No input is opened or recorded."""
from pathlib import Path
import sys
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'engine'))
import capture

asio = ROOT / 'runtime/python/packages/_sounddevice_data/portaudio-binaries/libportaudio64bit-asio.dll'
expected = asio if asio.is_file() else asio.with_name('libportaudio64bit.dll')
sd = capture._sd()
actual = Path(sd._libname)
assert actual.resolve() == expected.resolve(), (actual, expected)
info = capture.devices({})
print('Selected', actual.name, 'host APIs:', ', '.join(info['drivers']))
print('ASIO endpoints:', sum('ASIO' in d['driver'] for d in info['devices']))
if expected == asio and 'ASIO' not in info['drivers']:
    print('No ASIO host API reported on this machine. A physical interface is not required for this check.')
print('PASS backend selection (not a latency or hardware test)')
