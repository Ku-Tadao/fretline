// Chord panel beside the 2D fretboard: the chord to hold now (or the next one, dimmed)
// and a strip of the chords coming after it.
import { deriveShape,diagram,shapeFromChord,shapeKey,type Shape } from './chords'
import type { Studio } from './studio'
import { $ } from './ui'

const AHEAD=64,STRIP=3
let cache=new Map<number,Shape|null>(),names:Map<string,string>|null=null,shown=''

export function resetChords(){cache=new Map();names=null;shown='\0'} // forces the next strip to redraw or hide

function shapeAt(app:Studio,i:number,strings:number):Shape|null {
  if(cache.has(i)) return cache.get(i)!
  // Name derived shapes after the tab's own chord definitions when the frets match.
  if(!names){
    names=new Map()
    for(const t of app.events) for(const p of t.plucks) if(p.chord?.name.trim()) {
      const s=shapeFromChord(p.chord,strings)
      if(s) names.set(shapeKey(s),s.name)
    }
  }
  const t=app.events[i]
  const gp=t?.plucks.find(p=>p.chord)?.chord
  const s=t?(gp&&shapeFromChord(gp,strings))||deriveShape(t.plucks,strings,t.chord):null
  if(s&&!t?.chord) s.name=names!.get(shapeKey(s))||s.name
  cache.set(i,s)
  return s
}

const same=(a:Shape,b:Shape)=>shapeKey(a)===shapeKey(b)&&a.name===b.name
const figure=(s:Shape,capo:number,kind:string,label=s.name||'?')=>
  `<figure class="${kind}"><figcaption>${label}</figcaption>${diagram(s,capo,kind!=='main'&&kind!=='main later')}</figure>`

export function chordStrip(app:Studio,i:number,strings:number,capo:number){
  const box=$('chordBox')
  if(!box) return
  let at=i,main:Shape|null=null
  for(;at<Math.min(app.events.length,i+AHEAD)&&!(main=shapeAt(app,at,strings));at++);
  const strip:Shape[]=[]
  for(let j=at+1,prev=main;main&&j<Math.min(app.events.length,at+AHEAD)&&strip.length<STRIP;j++){
    const s=shapeAt(app,j,strings)
    if(s&&!same(s,prev!)) strip.push(prev=s)
  }
  const html=main?figure(main,capo,at===i?'main':'main later',at===i?main.name||'Chord':'Next · '+(main.name||'chord'))
    +(capo?`<small>Capo ${capo}</small>`:'')
    +(strip.length?`<div class="strip">${strip.map(s=>figure(s,capo,'small')).join('')}</div>`:''):''
  if(html===shown) return
  shown=html
  box.hidden=!main
  box.innerHTML=html
}
