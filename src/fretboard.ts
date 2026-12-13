// Live fretboard under the tab: the note to play now (filled) and the one after it (outlined).
import { indexAt,pitchName } from './music'
import type { Studio } from './studio'
import { $,active,button } from './ui'

const FRETS=22
// Real fret spacing: fret n sits at 1-2^(-n/12) of the scale length.
export const fretAt=(n:number)=>(1-2**(-n/12))/(1-2**(-FRETS/12))*100
const middle=(n:number)=>(fretAt(n-1)+fretAt(n))/2
// Left-handed boards put the nut on the right, so every x flips. Text stays upright
// because only positions move, never a CSS mirror transform.
export const across=(x:number,lefty:boolean)=>lefty?100-x:x
// String 1 (highest) sits on top unless the low string is asked to be on top.
export const row=(string:number,strings:number,lowTop:boolean)=>((lowTop?strings-string+1:string)-0.5)/strings*100
const saved=(key:string,fallback:boolean)=>{const v=localStorage.getItem(key);return v?v==='on':fallback}
let on=saved('fretline.board',true)
let lefty=saved('fretline.leftHanded',false),lowTop=saved('fretline.lowOnTop',false)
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
  if(board.hidden) return
  capo=d?.capo??app.part?.capo??0
  strings=tuning.length
  const key=tuning.join()+'/'+capo+'/'+lefty+'/'+lowTop
  if(key===built) return
  built=key
  const x=(n:number)=>across(middle(n),lefty)
  const marks=[3,5,7,9,12,15,17,19,21]
  const each=Array.from({length:strings},(_,i)=>i+1)
  board.style.setProperty('--n',String(strings))
  board.classList.toggle('lefty',lefty)
  board.innerHTML=`<div class="neck">
    ${each.map(s=>`<span class="open" style="top:${row(s,strings,lowTop)}%">${pitchName(tuning[strings-s],false)}</span>`).join('')}
    ${marks.map(n=>`<i class="inlay ${n===12?'double':''}" style="left:${x(n)}%"></i><small style="left:${x(n)}%">${n}</small>`).join('')}
    ${Array.from({length:FRETS},(_,n)=>`<i class="wire" style="left:${across(fretAt(n+1),lefty)}%"></i>`).join('')}
    ${each.map(s=>`<i class="wound" style="top:${row(s,strings,lowTop)}%;height:${(1+(s-1)*0.4).toFixed(1)}px"></i>`).join('')}
    ${capo?`<i class="capo" style="left:${x(capo)}%" title="Capo ${capo}"></i>`:''}
    <div id="boardDots"></div></div>
    <div class="boardopts">
      <button id="lefty" title="Flip the neck so the nut is on the right">Left-handed</button>
      <button id="lowTop" title="Put the lowest string on top, as you see it looking down at the neck">Low on top</button>
    </div>`
  active('lefty',lefty);active('lowTop',lowTop)
  const flip=(id:string,keyName:string,get:()=>boolean,set:(v:boolean)=>void)=>{
    button(id).onclick=()=>{set(!get());localStorage.setItem(keyName,get()?'on':'off');boardRefresh(app)}
  }
  flip('lefty','fretline.leftHanded',()=>lefty,v=>lefty=v)
  flip('lowTop','fretline.lowOnTop',()=>lowTop,v=>lowTop=v)
}

export function boardTick(app:Studio,time:number){
  if($('board').hidden) return
  const i=Math.max(0,indexAt(app.events,app.toScore(time)+0.006,n=>n.time))
  if(i===last) return
  last=i
  const now=app.events[i]?.plucks||[],next=app.events[i+1]?.plucks||[]
  const dot=(kind:string)=>(p:{string:number;fret:number})=>{
    if(!p.string||p.string>strings) return ''
    const n=Math.min(FRETS,p.fret+capo)
    // Open strings sit just past the nut, outside the neck.
    const left=n?across(middle(n),lefty)+'%':lefty?'calc(100% + 18px)':'-18px'
    return `<b class="${kind}" style="top:${row(p.string,strings,lowTop)}%;left:${left}">${p.fret}</b>`
  }
  const same=(p:{string:number;fret:number})=>now.some(q=>q.string===p.string&&q.fret===p.fret)
  $('boardDots').innerHTML=next.filter(p=>!same(p)).map(dot('next')).join('')+now.map(dot('now')).join('')
}
