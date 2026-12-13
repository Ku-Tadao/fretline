"""Synthesize each tab part, transcribe it with the app's own code, score against the tab.

Input: .cache/measure/parts.json written by tests/measure.ts. Output: .cache/measure/scores.json.
The audio is a synthesized plucked string per part (isolated, no mix, one note per string at a
time as in the tab), so these numbers are an
upper bound for real recordings. Matching follows the usual note-level rule: same MIDI pitch,
onset within 50 ms, each reference note used once.
"""
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'engine'))
import numpy as np  # noqa: E402
from transcription import transcribe  # noqa: E402

RATE = 44100
OUT = ROOT / '.cache' / 'measure'
rng = np.random.default_rng(7)


def tone(pitch, length, bass):
    # Plucked string: decaying harmonics (upper ones faster), slight inharmonicity, pick noise.
    n = round(min(length, 3.0) * RATE)
    t = np.arange(n) / RATE
    f = 440 * 2 ** ((pitch - 69) / 12)
    out = np.zeros(n)
    for h in range(1, 13):
        fh = f * h * np.sqrt(1 + 0.00008 * h * h)
        if fh > 9000:
            break
        amp = (0.9 if h == 1 else 1.0) / h ** (1.1 if bass else 0.8)
        out += amp * np.sin(2 * np.pi * fh * t + h) * np.exp(-t * (1.6 + 0.9 * h))
    attack = rng.normal(0, 0.25, min(n, 220)) * np.linspace(1, 0, min(n, 220))
    out[:len(attack)] += attack
    out *= np.minimum(1, t * 900) * np.minimum(1, (n / RATE - t) * 60)
    return out


def render(notes, duration, bass):
    wave = np.zeros(round((duration + 1) * RATE))
    for k, n in enumerate(notes):
        # A string sounds one note at a time: the next pluck on the same string stops this one.
        length = n['dur'] + 0.05
        for m in notes[k + 1:]:
            if m['string'] == n['string'] and m['start'] > n['start'] + 0.001:
                length = min(length, m['start'] - n['start'])
                break
        s = tone(n['pitch'], length, bass) * (0.8 + 0.4 * rng.random())
        i = round(n['start'] * RATE)
        wave[i:i + len(s)] += s[:len(wave) - i]
    wave = wave / (np.abs(wave).max() + 1e-9) * 0.7
    pcm = (wave * 32767).astype('<i2')
    return np.stack([pcm, pcm], axis=1)


def match(ref, est, tol=0.05, octave=False):
    used, hits = set(), 0
    for e in est:
        for i, r in enumerate(ref):
            if i in used or abs(r['start'] - e['start']) > tol:
                continue
            if r['pitch'] == e['pitch'] or (octave and (r['pitch'] - e['pitch']) % 12 == 0):
                used.add(i)
                hits += 1
                break
    p = hits / len(est) if est else 0
    r = hits / len(ref) if ref else 0
    return dict(precision=p, recall=r, f1=2 * p * r / (p + r) if p + r else 0)


def beats_f(ref, est, tol=0.07):
    used, hits = set(), 0
    for e in est:
        for i, r in enumerate(ref):
            if i not in used and abs(r - e) <= tol:
                used.add(i)
                hits += 1
                break
    p = hits / len(est) if est else 0
    r = hits / len(ref) if ref else 0
    return 2 * p * r / (p + r) if p + r else 0


def top_voice(notes):
    out = []
    for n in notes:
        if out and abs(n['start'] - out[-1]['start']) < 0.024:
            if n['pitch'] > out[-1]['pitch']:
                out[-1] = n
        else:
            out.append(n)
    return out


def main():
    parts = json.loads((OUT / 'parts.json').read_text('utf-8'))
    scores = []
    for part in parts:
        bass = part['kind'] == 'bass'
        audio = render(part['notes'], part['duration'], bass)
        start = time.perf_counter()
        result = transcribe(audio, dict(kind=part['kind']), lambda *_: None)
        seconds = time.perf_counter() - start
        est = sorted(result['notes'], key=lambda n: n['start'])
        ref = part['notes']
        top = top_voice(ref)
        row = dict(song=part['song'], part=part['part'], kind=part['kind'], seconds=round(seconds, 1),
                   window=part['duration'], ref=len(ref), top=len(top), est=len(est),
                   polyphony=round(len(ref) / max(1, len(top)), 2),
                   all=match(ref, est), melody=match(top, est), octave=match(top, est, octave=True),
                   beats=beats_f(part['beats'], result['beats']),
                   bpm=[round(part['bpm']), round(result.get('bpm') or 0)])
        print(row['song'], '|', row['part'], '|', row['kind'], 'F1 all %.2f melody %.2f beats %.2f'
              % (row['all']['f1'], row['melody']['f1'], row['beats']), flush=True)
        scores.append(row)
    (OUT / 'scores.json').write_text(json.dumps(scores, indent=1), 'utf-8')


if __name__ == '__main__':
    main()
