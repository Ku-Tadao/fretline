"""Exercise the actual guitar model on single notes and triads from fixtures.py."""
from collections import defaultdict
from pathlib import Path
import runpy
import wave
import numpy as np
from transcription import guitar

fixtures = runpy.run_path(str(Path(__file__).with_name('fixtures.py')))
for kind in ['guitar', 'chords']:
    with wave.open(str(fixtures['HERE'] / (kind + '.wav'))) as audio:
        raw = np.frombuffer(audio.readframes(audio.getnframes()), dtype='<i2')
        signal = raw.reshape(-1, audio.getnchannels())[::2, 0].astype('float32') / 32768
    events = guitar(signal, lambda *_: None, True)
    groups = defaultdict(set)
    for n in events:
        groups[n['start']].add(n['pitch'])
    expected = ([{p} for p in fixtures['MELODY']] if kind == 'guitar' else
                [set(chord) for chord in fixtures['TRIADS'] for _ in range(4)])
    matches = sum(any(abs(t - i / 2) < .07 and group == pitches for t, group in groups.items())
                  for i, pitches in enumerate(expected))
    print(kind, matches, 'of', len(expected), 'correct pitch sets,', len(groups), 'detected onsets')
    assert matches >= len(expected) * .8 and len(groups) <= 40
