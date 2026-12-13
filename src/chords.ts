// Chord fingering diagrams: from a Guitar Pro chord definition when the tab has one,
// otherwise derived from the notes of the target. Frets are relative to the capo,
// like the tab itself. Index 0 is the highest string (Pluck.string 1).
import type { model } from '@coderline/alphatab'
import { ROOTS, type Pluck } from './music'

export type Shape = {name:string; frets:number[]; barre?:{fret:number; from:number; to:number}}

// Pitch-class templates, most common first so ties go to the simpler name.
const KINDS:[string,number[]][]=[
  ['',[0,4,7]],['m',[0,3,7]],['7',[0,4,7,10]],['m7',[0,3,7,10]],['maj7',[0,4,7,11]],
  ['5',[0,7]],['sus4',[0,5,7]],['sus2',[0,2,7]],['dim',[0,3,6]],['aug',[0,4,8]],['6',[0,4,7,9]],['m6',[0,3,7,9]],
  ['add9',[0,2,4,7]],['7sus4',[0,5,7,10]],['m7♭5',[0,3,6,10]],['dim7',[0,3,6,9]]
]

/** Name the sounding chord, root position first, then as a slash chord over the bass. */
export function chordName(pitches:number[]):string {
  if(pitches.length<2) return ''
  const bass=Math.min(...pitches)%12
  const set=[...new Set(pitches.map(p=>p%12))]
  let best=''
  for(const root of [bass,...set.filter(r=>r!==bass)]) {
    const rel=set.map(p=>(p-root+12)%12).sort((a,b)=>a-b).join()
    const kind=KINDS.find(([,iv])=>iv.join()===rel)
    if(!kind) continue
    best=ROOTS[root]+kind[0]+(root===bass?'':'/'+ROOTS[bass])
    break
  }
  return best
}

/** A barre where more strings are fretted than four fingers can hold, and the lowest
    fret spans two or more strings with nothing open or muted between them. */
export function findBarre(frets:number[]):Shape['barre'] {
  const fretted=frets.filter(f=>f>0)
  if(fretted.length<5) return undefined
  const fret=Math.min(...fretted)
  const at=frets.flatMap((f,i)=>f===fret?[i]:[])
  const from=at[0],to=at.at(-1)!
  if(at.length<2 || frets.slice(from,to+1).some(f=>f<fret)) return undefined
  return {fret,from,to}
}

/** Derive a diagram from the plucks of one practice target. Null when it is not a chord. */
export function deriveShape(plucks:Pluck[],strings:number,name=''):Shape|null {
  const frets=Array<number>(strings).fill(-1)
  for(const p of plucks) if(p.string>0&&p.string<=strings) frets[p.string-1]=p.fret
  if(frets.filter(f=>f>=0).length<2) return null
  return {name:name||chordName(plucks.map(p=>p.pitch)),frets,barre:findBarre(frets)}
}

/** Read a Guitar Pro chord definition. Its barre list names frets; the span comes from the strings. */
export function shapeFromChord(chord:model.Chord,strings:number):Shape|null {
  const frets=Array.from({length:strings},(_,i)=>chord.strings[i]??-1)
  if(frets.every(f=>f<0)) return null
  const fret=chord.barreFrets.find(f=>f>0)
  const at=frets.flatMap((f,i)=>f===fret?[i]:[])
  return {name:chord.name.trim(),frets,barre:fret&&at.length>1?{fret,from:at[0],to:at.at(-1)!}:findBarre(frets)}
}

export const shapeKey=(s:Shape)=>s.frets.join()

/** SVG chord box: strings run top to bottom with the lowest on the left; frets as rows. */
export function diagram(s:Shape,capo:number,small=false):string {
  const n=s.frets.length,fretted=s.frets.filter(f=>f>0)
  const top=Math.max(...fretted,0)
  const base=top<=5?1:Math.min(...fretted)
  const rows=Math.max(4,top-base+1)
  const gap=small?8:15,row=small?10:20,left=small?12:18,head=small?9:15
  const w=left+gap*(n-1)+(small?6:10),h=head+row*rows+4
  const x=(i:number)=>left+gap*(n-1-i)
  const y=(f:number)=>head+row*(f-base+0.5)
  const r=small?3.2:5
  let out=''
  for(let i=0;i<n;i++) out+=`<line x1="${x(i)}" y1="${head}" x2="${x(i)}" y2="${head+row*rows}" class="str"/>`
  for(let f=0;f<=rows;f++) out+=`<line x1="${x(n-1)}" y1="${head+row*f}" x2="${x(0)}" y2="${head+row*f}" class="${f===0&&base===1?'nut':'fret'}"/>`
  if(base>1) out+=`<text x="${left-(small?4:6)}" y="${head+row*0.5}" class="base">${base}</text>`
  if(s.barre) out+=`<rect x="${x(s.barre.to)-r}" y="${y(s.barre.fret)-r}" width="${x(s.barre.from)-x(s.barre.to)+2*r}" height="${2*r}" rx="${r}" class="dot"/>`
  s.frets.forEach((f,i)=>{
    if(f>0) out+=`<circle cx="${x(i)}" cy="${y(f)}" r="${r}" class="dot"/>`
    else if(f===0) out+=`<circle cx="${x(i)}" cy="${head/2}" r="${r*0.62}" class="open"/>`
    else out+=`<text x="${x(i)}" y="${head/2}" class="mute">×</text>`
  })
  const title=(s.name||'Chord')+': '+s.frets.map(f=>f<0?'x':f).reverse().join(' ')+(capo?', capo '+capo:'')
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${title}"><title>${title}</title>${out}</svg>`
}
