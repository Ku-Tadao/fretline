// Scale overlay data and a key guess. Intervals are semitones above the root, written from theory.
export const SCALES:Record<string,number[]>={
  'Major (Ionian)':[0,2,4,5,7,9,11],
  'Natural minor (Aeolian)':[0,2,3,5,7,8,10],
  'Harmonic minor':[0,2,3,5,7,8,11],
  'Melodic minor':[0,2,3,5,7,9,11],
  'Dorian':[0,2,3,5,7,9,10],
  'Phrygian':[0,1,3,5,7,8,10],
  'Lydian':[0,2,4,6,7,9,11],
  'Mixolydian':[0,2,4,5,7,9,10],
  'Locrian':[0,1,3,5,6,8,10],
  'Major pentatonic':[0,2,4,7,9],
  'Minor pentatonic':[0,3,5,7,10],
  'Blues':[0,3,5,6,7,10],
  'Whole tone':[0,2,4,6,8,10],
  'Diminished (whole-half)':[0,2,3,5,6,8,9,11],
  'Diminished (half-whole)':[0,1,3,4,6,7,9,10],
  'Chromatic':[0,1,2,3,4,5,6,7,8,9,10,11],
  'Phrygian dominant':[0,1,4,5,7,8,10],
  'Double harmonic':[0,1,4,5,7,8,11],
  'Hungarian minor':[0,2,3,6,7,8,11],
  'Hirajoshi':[0,2,3,7,8],
  'In (Miyako-bushi)':[0,1,5,7,8],
  'Egyptian (suspended pentatonic)':[0,2,5,7,10]
}
const MAJOR=SCALES['Major (Ionian)']
const PLAIN=['1','♭2','2','♭3','3','4','♭5','5','♭6','6','♭7','7']

/** Pitch classes (0 = C) of a scale on a root. */
export const pitchSet=(root:number,scale:string)=>new Set((SCALES[scale]||[]).map(i=>(root+i)%12))

/** Degree label for each interval: seven-note scales are spelled against the major scale (Lydian ♯4), others use a fixed table. */
export function degrees(scale:string):Map<number,string>{
  const ivs=SCALES[scale]||[]
  return new Map(ivs.map((iv,i)=>{
    if(ivs.length!==7) return [iv,PLAIN[iv]]
    const d=iv-MAJOR[i]
    return [iv,(d<0?'♭':d>0?'♯':'')+(i+1)]
  }))
}

/** Best major or natural minor key for duration-weighted pitches. A guess, not an analysis. */
export function guessKey(notes:{pitch:number;dur:number}[]):{root:number;scale:string;fit:number}|null{
  const w=new Array(12).fill(0)
  for(const n of notes) w[((n.pitch%12)+12)%12]+=Math.max(0.05,n.dur)
  const total=w.reduce((a,b)=>a+b,0)
  if(!total) return null
  let best={root:0,scale:'',fit:0},top=-Infinity
  for(const scale of ['Major (Ionian)','Natural minor (Aeolian)']) for(let root=0;root<12;root++){
    const set=pitchSet(root,scale)
    const inside=w.reduce((a,x,pc)=>a+(set.has(pc)?x:0),0)
    // ponytail: in-scale weight plus a tonic and fifth bonus to split relative keys; use key profiles if guesses disappoint.
    const score=inside*2-total+w[root]*0.6+w[(root+7)%12]*0.3
    if(score>top){top=score;best={root,scale,fit:inside/total}}
  }
  return best
}
