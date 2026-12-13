"""Draft notes and beat-synchronous chords. Return performance times, never hard quantize."""
import numpy as np
import beat
import pitch
from dsp import mono, load, chroma, norm_rows, RATE

PITCH_NAMES = ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B']


def segments(notes,confidence,attacks,step,duration,minimum):
    out=[]
    start=0
    for i in range(1,len(notes)+1):
        if i<len(notes) and notes[i]==notes[start]:
            # Group the consecutive frames that correspond to a single pick attack.
            if (i-start)*step<0.10 or not attacks[i] or attacks[i-1]:
                continue
        if notes[start] and (i-start)*step>=minimum:
            t=max(0,start*step)
            d=min(i*step,duration)-t
            if d>=minimum:
                out.append(dict(start=round(t,4),dur=round(d,4),pitch=int(notes[start]),
                                confidence=round(float(confidence[start:i].mean()),3)))
        start=i
    return out


def attack_times(wave):
    block=110
    samples=wave[:len(wave)//block*block].reshape(-1,block)
    rms=np.sqrt(np.mean(samples**2,axis=1))
    smooth=np.convolve(rms,[0.25,0.5,0.25],mode='same')
    prev=np.pad(smooth,(4,0))[:-4]
    rise=smooth-prev
    threshold=max(1e-5,0.11*np.percentile(smooth,95))
    peaks=np.flatnonzero((rise>threshold)&(rise>0.38*smooth)&(rise>=np.roll(rise,1))&(rise>np.roll(rise,-1)))
    return np.maximum(0,(peaks-1)*block/22050),rise[peaks]


def snap(notes,wave):
    times,strength=attack_times(wave)
    for i,n in enumerate(notes):
        old=n['start']
        stop=old+n['dur']
        left,right=np.searchsorted(times,[old-0.033,old+min(0.085,n['dur']*0.75)])
        if left<right:
            t=round(float(times[left+np.argmax(strength[left:right])]),4)
            if i and t<=notes[i-1]['start']+0.025:
                continue
            n['start']=t
            n['dur']=round(max(0.035,stop-t),4)
    for a,b in zip(notes,notes[1:]):
        a['dur']=round(min(b['start']-a['start'],a['dur']),4)
    return notes


def guitar_parts(frame, onset, dt, duration):
    """Keep distinct, sustained voices. Group a short strum into one attack."""
    events = []
    for midi in range(40, 89):
        level = frame[:, midi - 21]
        hits = onset[:, midi - 21]
        strong = level >= .27
        # A one-frame dip shouldn't split a ringing string.
        strong[1:-1] |= strong[:-2] & strong[2:]
        starts = strong & ~np.r_[False, strong[:-1]]
        again = strong & (hits > .52) & (hits >= np.roll(hits, 1)) & (hits > np.roll(hits, -1))
        edges = np.flatnonzero(starts | again | (~strong & np.r_[False, strong[:-1]]))
        for i, j in zip(edges, np.r_[edges[1:], len(level)]):
            if not strong[i]:
                continue
            t = i * dt
            length = min(j * dt, duration) - t
            if length < .068:
                continue
            confidence = float(level[i:j].mean())
            if confidence < .34 or (hits[max(0, i-2):i+4].max() < .28 and confidence < .54):
                continue
            events.append(dict(start=round(t, 4), dur=round(length, 4), pitch=midi,
                               confidence=round(confidence, 3)))
    events.sort(key=lambda e: e['start'])
    group = -1
    for note in events:
        if note['start'] - group > .043:
            group = note['start']
        note['dur'] = round(note['dur'] + note['start'] - group, 4)
        note['start'] = group
    # A weaker simultaneous octave is frequently the fundamental's first
    # or third overtone. Compare across adjacent model windows.
    clean = []
    for n in events:
        k = round(n['start']/dt)
        if n['confidence'] < .5 and any(
            frame[max(0, k-2):k+8, n['pitch'] - gap - 21].mean() > n['confidence']
            for gap in (12, 24) if n['pitch'] - gap >= 40
        ):
            continue
        if n['dur'] >= .08 or n['confidence'] >= .6:
            clean.append(n)
    return clean


def guitar(wave,progress,polyphonic=False):
    net=load('basic-pitch.onnx')
    # The published model predicts 172 time bins and 88 pitches (A0 to C8).
    length=43844
    trim=15
    stride=length-2*trim*256
    padded=np.pad(wave,(trim*256,length))
    frames=[]
    onsets=[]
    offsets=range(0,len(wave),stride)
    for j in range(0,len(offsets),8):
        batch=np.stack([padded[off:off+length] for off in offsets[j:j+8]])[:,:,None]
        levels,hits=net.run(['StatefulPartitionedCall:1','StatefulPartitionedCall:2'],
                            {'serving_default_input_2:0':batch})
        frames.append(levels[:,trim:-trim].reshape(-1,88))
        onsets.append(hits[:,trim:-trim].reshape(-1,88))
        progress('Transcribing guitar with Basic Pitch…',0.45+0.5*(j+1)/len(offsets))
    frame=np.concatenate(frames)
    onset=np.concatenate(onsets)
    dt=stride/142/22050
    if polyphonic:
        notes = guitar_parts(frame, onset, dt, len(wave)/22050)
        if notes:
            return notes
    # Select one melodic voice. Group sustained pitches and reject isolated weak harmonics.
    frame[:,:12]=0
    frame[:,70:]=0
    idx=np.argmax(frame,axis=1)
    rows=np.arange(len(idx))
    levels=frame[rows,idx]
    note=np.where(levels>0.22,idx+21,0)
    note=np.median(np.lib.stride_tricks.sliding_window_view(np.pad(note,1),3),axis=1)
    hits=onset[rows,idx]
    # Suppress release artifacts. A repeated pitch needs an acoustic attack as well.
    actual,_=attack_times(wave)
    attacks=(hits>=0.45)&(hits>=np.roll(hits,1))&(hits>np.roll(hits,-1))
    for i in np.flatnonzero(attacks):
        a,b=np.searchsorted(actual,[i*dt-0.033,i*dt+0.081])
        attacks[i]=b>a
    out=segments(note,levels,attacks,dt,len(wave)/22050,0.055)
    return snap(out,wave)


def chords(wave,grid):
    hop=441
    chrom,_,level=chroma(wave,hop=hop)
    times=np.arange(len(chrom))*hop/11025
    starts=np.asarray(grid['beats'])
    if not len(starts) or starts[0]>0.15:
        starts=np.r_[0,starts]
    end=np.r_[starts[1:],len(wave)/11025]
    f=np.zeros((len(starts),12))
    for i,(t,u) in enumerate(zip(starts,end)):
        a,b=np.searchsorted(times,[t,min(u,t+1.1)])
        if b<=a or level[a:b].max()<max(0.01,level.max()*0.05):
            continue
        f[i]=np.average(chrom[a:b],axis=0,weights=level[a:b]+1e-6)
    f=norm_rows(f)
    templates=[]
    labels=[]
    for root in range(12):
        for suffix,third in [('',4),('m',3)]:
            pattern=np.zeros(12)
            pattern[[0,third,7]]=[1.18,0.95,1.02]
            templates.append(np.roll(pattern,root))
            labels.append((PITCH_NAMES[root]+suffix,root,[0,third,7]))
    scores=f@norm_rows(np.asarray(templates)).T
    # An explicit no-chord state covers rests and ambiguous noise.
    scores=np.column_stack((scores,np.full(len(f),0.63)))
    labels.append(('N.C.',-1,[]))
    transition=np.eye(len(labels))*0.115
    best=scores[0].copy()
    path=[]
    for row in scores[1:]:
        ways=best[:,None]+transition
        path.append(ways.argmax(axis=0))
        best=row+ways.max(axis=0)
    ix=[best.argmax()]
    for parent in reversed(path):
        ix.append(parent[ix[-1]])
    out=[]
    for t,u,k in zip(starts,end,reversed(ix)):
        label,root,intervals=labels[k]
        out.append(dict(time=round(float(t),4),end=round(float(u),4),label=label,
                        root=root,intervals=intervals))
    return out


def transcribe(audio,config,progress):
    kind=config.get('kind')
    if kind not in ('guitar','bass','chords'):
        raise ValueError('Choose guitar, bass or chords.')
    progress('Preparing the recording…',0.04)
    channel=config.get('channel','mid')
    wave=mono(audio,channel,2)
    peak=np.max(np.abs(wave))
    if peak<0.0004:
        raise ValueError('No signal found. Try a different channel or stem.')
    wave*=min(10,0.85/peak)
    grid=beat.detect(wave,progress)
    detail=''
    notes=[]
    symbols=[]
    if kind=='guitar':
        notes=guitar(wave,progress,config.get('polyphonic',False))
        detail='Basic Pitch'
        if not notes:
            line=mono(audio,channel,4)
            values=pitch.track(line,11025,110,minimum=55,maximum=1250)
            notes=segments(*values,110/11025,len(audio)/RATE,0.065)
            detail='Single-note pitch fallback'
    elif kind=='bass':
        progress('Following the bass line…',0.52)
        line=mono(audio,channel,4)
        values=pitch.track(line,11025,110,minimum=26,maximum=420)
        notes=snap(segments(*values,110/11025,len(audio)/RATE,0.08),wave)
        detail='McLeod pitch tracker'
    else:
        progress('Matching beat-synchronous chords…',0.58)
        symbols=chords(mono(audio,channel,4),grid)
        detail='Major and minor triads'
    if not notes and not any(c['root']>=0 for c in symbols):
        raise ValueError('No clear notes found. Try the original mix, a different stem, or a cleaner recording.')
    progress('Draft ready',1)
    return dict(kind=kind,notes=notes,chords=symbols,detail=detail,**grid)
