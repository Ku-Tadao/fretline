// Live fretboard under the tab: the note to play now (filled) and the one after it (outlined).
import { indexAt,pitchName } from './music'
import { chordStrip,resetChords } from './chord-view'
import type { Studio } from './studio'
import { $,active,button } from './ui'

const FRETS=22
// Real fret spacing: fret n sits at 1-2^(-n/12) of the scale length.
export const fretAt=(n:number)=>(1-2**(-n/12))/(1-2**(-FRETS/12))*100
const middle=(n:number)=>(fretAt(n-1)+fretAt(n))/2
let on=localStorage.getItem('fretline.board')!=='off'
let built='',last=-2,strings=0,capo=0

export function boardRefresh(app:Studio){
  const d=app.draft
  const tuning=d?(d.kind==='chords'?[]:d.tuning):app.part&&!app.part.drums?app.part.tuning:[]
  const toggle=button('boardToggle'),board=$('board')
  toggle.disabled=!tuning.length
  active('boardToggle',on)
  toggle.onclick=()=>{on=!on;localStorage.setItem('fretline.board',on?'on':'off');boardRefresh(app)}
  board.hidden=!on||!tuning.length
  last=-2
  resetChords()
  if(board.hidden) return
  capo=d?.capo??app.part?.capo??0
  strings=tuning.length
  const key=tuning.join()+'/'+capo
  if(key===built) return
  built=key
  const y=(s:number)=>(s-0.5)/strings*100
  const marks=[3,5,7,9,12,15,17,19,21]
  board.style.setProperty('--n',String(strings))
  board.innerHTML=`<div class="neck">
    ${tuning.map((_,i)=>`<span class="open" style="top:${y(i+1)}%">${pitchName(tuning[strings-1-i],false)}</span>`).join('')}
    ${marks.map(n=>`<i class="inlay ${n===12?'double':''}" style="left:${middle(n)}%"></i><small style="left:${middle(n)}%">${n}</small>`).join('')}
    ${Array.from({length:FRETS},(_,n)=>`<i class="wire" style="left:${fretAt(n+1)}%"></i>`).join('')}
    ${tuning.map((_,i)=>`<i class="wound" style="top:${y(i+1)}%;height:${(1+i*0.4).toFixed(1)}px"></i>`).join('')}
    ${capo?`<i class="capo" style="left:${middle(capo)}%" title="Capo ${capo}"></i>`:''}
    <div id="boardDots"></div></div><div id="chordBox" hidden></div>`
}

export function boardTick(app:Studio,time:number){
  if($('board').hidden) return
  const i=Math.max(0,indexAt(app.events,app.toScore(time)+0.006,n=>n.time))
  if(i===last) return
  last=i
  chordStrip(app,i,strings,capo)
  const now=app.events[i]?.plucks||[],next=app.events[i+1]?.plucks||[]
  const dot=(kind:string)=>(p:{string:number;fret:number})=>{
    if(!p.string||p.string>strings) return ''
    const n=Math.min(FRETS,p.fret+capo)
    return `<b class="${kind}" style="top:${(p.string-0.5)/strings*100}%;left:${n?middle(n)+'%':'-18px'}">${p.fret}</b>`
  }
  const same=(p:{string:number;fret:number})=>now.some(q=>q.string===p.string&&q.fret===p.fret)
  $('boardDots').innerHTML=next.filter(p=>!same(p)).map(dot('next')).join('')+now.map(dot('now')).join('')
}
