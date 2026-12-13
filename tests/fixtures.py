"""Deterministic original PCM and notation for Fretline. No downloads."""
import json
import wave
from pathlib import Path
from zipfile import ZipFile
import numpy as np

HERE = Path(__file__).resolve().parents[1] / '.cache' / 'fixtures'
RATE = 44100
MELODY = [40,47,52,55,45,48,52,57,43,50,55,59,42,45,50,54,
          48,52,55,60,45,52,57,60,43,47,50,55,40,47,52,40]
BASS = [23,28,30,33,35,38,40,43,41,38,36,33,31,28,26,23]
TRIADS = [(48,52,55),(45,48,52),(41,45,48),(43,47,50)]*2
TUNE = [40,45,50,55,59,64]


def pluck(pitch,length,amp=0.38):
    t=np.arange(round(length*RATE))/RATE
    x=t*np.pi*2*440*2**((pitch-69)/12)
    body=np.sin(x)+0.43*np.sin(2*x+0.1)+0.22*np.sin(3*x)+0.13*np.sin(4*x+0.1)
    env=np.minimum(1,t*600)*np.minimum(1,(length-t)*65)*np.exp(-2.9*t)
    return (amp*body*env).astype(np.float32)


def write(name,song):
    s=np.column_stack([song,song*0.93]) if song.ndim==1 else song
    pcm=(np.clip(s,-1,1)*32767).astype('<i2')
    with wave.open(str(HERE/(name+'.wav')),'wb') as wf:
        wf.setparams((2,2,RATE,len(s),'NONE',''))
        wf.writeframes(pcm.tobytes())
    (HERE/name).mkdir(exist_ok=True)
    pcm.tofile(HERE/name/'audio.pcm')


def xml():
    def note(n):
        step,alt=[('C',0),('C',1),('D',0),('D',1),('E',0),('F',0),('F',1),('G',0),('G',1),('A',0),('A',1),('B',0)][n%12]
        i=max(i for i,t in enumerate(TUNE) if t<=n)
        return f'<note><pitch><step>{step}</step><alter>{alt}</alter><octave>{n//12-1}</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><notations><technical><string>{6-i}</string><fret>{n-TUNE[i]}</fret></technical></notations></note>'
    def tuning():
        return ''.join(f'<staff-tuning line="{i+1}"><tuning-step>{name}</tuning-step><tuning-octave>{TUNE[i]//12-1}</tuning-octave></staff-tuning>' for i,name in enumerate('EADGBE'))
    attrs = f'<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>6</staff-lines>{tuning()}</staff-details></attributes><direction><sound tempo="120"/></direction>'
    bars=''
    for j in range(8):
        bars+=f'<measure number="{j+1}">'+(attrs if j==0 else '')+''.join(map(note,MELODY[j*4:j*4+4]))+'</measure>'
    return f'<?xml version="1.0" encoding="utf-8"?><score-partwise version="3.1"><work><work-title>Tidal Study</work-title></work><part-list><score-part id="P1"><part-name>Guitar</part-name><midi-instrument id="I1"><midi-channel>1</midi-channel><midi-program>26</midi-program></midi-instrument></score-part></part-list><part id="P1">{bars}</part></score-partwise>'


def make():
    HERE.mkdir(exist_ok=True,parents=True)
    (HERE/'study.musicxml').write_text(xml(),encoding='utf-8')
    with ZipFile(HERE/'study.mxl','w') as z:
        z.writestr('META-INF/container.xml','<?xml version="1.0"?><container><rootfiles><rootfile full-path="score.xml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>')
        z.writestr('score.xml',xml())
    times=[0.74]
    for i in range(len(MELODY)):
        times.append(times[-1]+0.515+0.065*np.sin(i/5))
    drift=np.zeros(round((times[-1]+0.41)*RATE),np.float32)
    clean=np.zeros(16*RATE,np.float32)
    bass=clean.copy()
    chord=clean.copy()
    for i,p in enumerate(MELODY):
        sound=pluck(p,0.425)
        pos=round(times[i]*RATE)
        drift[pos:pos+len(sound)]=sound
        j=round(i*RATE/2)
        clean[j:j+len(sound)]=sound
    for i,p in enumerate(BASS):
        sound=pluck(p,0.85)
        bass[i*RATE:i*RATE+len(sound)]=sound
    for i,notes in enumerate(TRIADS):
        for beat in range(4):
            for j,pitch in enumerate(notes):
                pos=i*2*RATE+beat*RATE//2+j*400
                sound=pluck(pitch,0.448,0.165)
                chord[pos:pos+len(sound)]+=sound
    write('drift',drift)
    write('guitar',clean)
    write('bass',bass)
    write('chords',chord)
    write('mix',np.stack([clean*0.8+bass*0.56,chord*0.75+clean*0.35+bass*0.56],axis=1))
    write('silence',np.zeros(2*RATE,np.float32))
    (HERE/'expected.json').write_text(json.dumps(dict(notes=MELODY,barTimes=times[::4],bass=BASS)),encoding='utf-8')
    (HERE/'invalid.gp5').write_bytes(b'This is not a score')
    print('Original fixtures:',HERE)


if __name__=='__main__':
    make()
