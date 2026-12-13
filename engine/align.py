"""Local symbolic-to-recording alignment by slope-constrained chroma DTW."""
import numpy as np
from dsp import RATE, mono, chroma, norm_rows


def symbolic(notes, count, step):
    score = np.zeros((count,12), np.float32)
    attacks = np.zeros(count, np.float32)
    for start, duration, pitch, weight in notes:
        p = int(pitch) % 12
        at = min(count-1, max(0, round(start/step)))
        end = min(count,at+max(2,round(min(6,duration)/step)))
        level = weight * (1 - 0.57*np.arange(end-at)/(end-at))
        score[at:end,p] += level
        score[at:end,(p+7)%12] += level * 0.13
        attacks[at] += weight
    blurred = 0.5*score+0.25*np.roll(score,1,axis=0)+0.25*np.roll(score,-1,axis=0)
    a = np.convolve(attacks,[0.12,0.48,1,0.48,0.12],mode='same')
    return norm_rows(np.sqrt(blurred)), np.minimum(1,a/(np.percentile(a[a>0],70)+1e-7))


def warp(score, onset, features, flux, level, step, progress):
    # Predecessors (1,1), (1,2), (2,1). Positive slope means no backwards jumps.
    n,m = len(score),len(features)
    width = min(m, max(round(7/step),round(0.12*m)))
    jumps = np.zeros((n,2*width+1),dtype=np.uint8)
    origin = np.maximum(0,np.round(np.arange(n)*(m-1)/(n-1)).astype(int)-width)
    older = np.full(m+2,np.inf,np.float32)
    last = older.copy()
    current = older.copy()
    values = np.empty((3,2*width+1),np.float32)
    quiet = level < np.percentile(level,90)*0.055
    edge = min(width,max(4,round(m*0.24)))
    for i,lo in enumerate(origin):
        hi = min(m,lo+2*width+1)
        size = hi-lo
        segment = slice(lo+2,hi+2)
        similarity = features[lo:hi] @ score[i]
        cost = 1.0 - similarity
        if not score[i].any():
            cost[:] = np.where(quiet[lo:hi],0.08,0.61)
        else:
            cost[quiet[lo:hi]] = 0.95
        cost += 0.24*np.abs(onset[i]-flux[lo:hi])
        current.fill(np.inf)
        if i == 0:
            current[2:edge+2] = cost[:edge]+np.arange(edge)*0.019
        else:
            values[0,:size] = last[lo+1:hi+1]
            values[1,:size] = last[lo:hi]+0.15+cost*0.5
            values[2,:size] = older[lo+1:hi+1]+0.15+cost*0.5
            jumps[i,:size] = values[:,:size].argmin(axis=0)
            current[segment] = cost+values[:,:size].min(axis=0)
        older,last,current = last,current,older
        if i%300==0:
            progress('Following tempo changes…',0.35+0.58*i/n)
    tail = last[2:][-edge:]+np.arange(edge-1,-1,-1)*0.027
    if not np.isfinite(tail).any():
        raise ValueError('Could not find a continuous path. Use manual sync points.')
    j = m-edge+int(np.argmin(tail))
    i = n-1
    seq = []
    while i>=0 and j>=0:
        seq.append((i,j))
        if not i:
            break
        d = jumps[i,j-origin[i]]
        i -= 2 if d==2 else 1
        j -= 2 if d==1 else 1
    seq=np.array(seq[::-1])
    a,b=seq[:,0],seq[:,1]
    valid = (score[a].sum(1)>0)&(~quiet[b])
    confidence = np.sum(score[a[valid]]*features[b[valid]],axis=1)
    return a*step,b*step,round(float(confidence.mean()),3) if len(confidence) else 0


def refine(wave, notes, x, y):
    """Use short attack windows to remove timing bias from the long bass/chroma windows."""
    step = 55
    data = wave[:len(wave)//step*step].reshape(-1,step)
    energy = np.sqrt(np.mean(data**2,axis=1))
    bright = np.sqrt(np.mean(np.diff(data,axis=1)**2,axis=1))
    curve = np.zeros(len(data))
    for env in (energy,bright):
        smooth = np.convolve(env,[0.25,0.5,0.25],mode='same')
        curve += np.maximum(0,smooth-np.pad(smooth,(3,0))[:-3])/(np.percentile(env,98)+1e-6)
    peaks = np.flatnonzero((curve>np.roll(curve,1)) & (curve>=np.roll(curve,-1))
                           & (curve>max(0.095,np.percentile(curve,86))))
    times = np.maximum(0,(peaks-1)*step/11025)
    matches=[]
    for t in sorted(set(note[0] for note in notes)):
        guess=np.interp(t,x,y)
        l,r=np.searchsorted(times,[guess-0.105,guess+0.17])
        if r==l:
            continue
        strength=curve[peaks[l:r]]
        score=strength**0.7 * np.exp(-0.5*((times[l:r]-guess-0.035)/0.075)**2)
        at=times[l+int(score.argmax())]
        if matches and at<=matches[-1][1]+0.045:
            continue
        matches.append((t,at,at-guess))
    if len(matches)<3:
        return lambda t: float(np.interp(t,x,y))
    starts,exact,delta=np.asarray(matches).T
    def at(t):
        guess=np.interp(t,x,y)
        local=np.abs(starts-t)<=1.7
        if not local.any():
            return float(guess)
        centre=np.median(delta[local])
        ok=local & (np.abs(delta-centre)<0.083)
        if not ok.any():
            return float(guess+centre)
        if np.min(abs(starts[ok]-t))<0.005:
            return float(exact[ok][np.argmin(abs(starts[ok]-t))])
        if ok.sum()>=3 and np.ptp(starts[ok])>0.3:
            fit=np.polyfit(starts[ok]-t,exact[ok],1,w=np.exp(-abs(starts[ok]-t)))
            if 0.55<=fit[0]<=1.85 and abs(fit[1]-guess-centre)<0.13:
                return float(fit[1])
        return float(guess+centre)
    return at


def align(audio,config,progress):
    duration=float(config['duration'])
    sound_duration=len(audio)/RATE
    notes=config.get('notes',[])
    if not (0.55<duration/sound_duration<1.8):
        raise ValueError('The tab and recording differ greatly in length. Check the arrangement or add manual anchors.')
    if duration<1 or len(notes)<3:
        raise ValueError('Automatic sync needs at least three pitched notes. Use manual anchors.')
    hop=max(441,round(max(duration,sound_duration)*11025/9000))
    step=hop/11025
    progress('Measuring pitch and attacks…',0.07)
    wave=mono(audio)
    features,flux,level=chroma(wave,hop=hop)
    if level.max()<0.01:
        raise ValueError('No musical signal detected. Check the recording.')
    score,onset=symbolic(notes,round(duration/step)+1,step)
    progress('Matching the score…',0.34)
    x,y,confidence=warp(score,onset,features,flux,level,step,progress)
    refined=refine(wave,notes,x,y)
    anchors=[]
    for t in sorted(set([0.0,*config['bars'],duration])):
        if not (0<=t<=duration):
            continue
        at=refined(t)
        at=float(np.clip(at,0,sound_duration))
        if not anchors or (at>anchors[-1][1]+0.01 and t>anchors[-1][0]+0.01):
            anchors.append([round(t,5),round(at,5)])
    progress('Sync map ready',1)
    if len(anchors)<2:
        raise ValueError('Alignment failed. Use manual anchors.')
    return {'anchors':anchors,'similarity':confidence}
