// Live fretboard under the tab: the note to play now (filled) and the one after it (outlined),
// over an optional scale overlay.
import { indexAt,pitchName,ROOTS } from './music'
import { SCALES,degrees,guessKey,pitchSet } from './scales'
import type { Studio } from './studio'
import { $,active,button } from './ui'

const FRETS=22
// Real fret spacing: fret n sits at 1-2^(-n/12) of the scale length.
export const fretAt=(n:number)=>(1-2**(-n/12))/(1-2**(-FRETS/12))*100
const middle=(n:number)=>(fretAt(n-1)+fretAt(n))/2
let on=localStorage.getItem('fretline.board')!=='off'
let built='',last=-2,strings=0,capo=0,tuning:number[]=[],drawn=''
// Overlay settings, kept between songs. An empty scale means the overlay is off.
const scale:{root:number;name:string;labels:'none'|'notes'|'intervals'}=
  {root:0,name:'',labels:'notes',...JSON.parse(localStorage.getItem('fretline.scale')||'{}')}
if(!(scale.name in SCALES)) scale.name=''

export function boardRefresh(app:Studio){
  const d=app.draft
  tuning=d?(d.kind==='chords'?[]:d.tuning):app.part&&!app.part.drums?app.part.tuning:[]
  const toggle=button('boardToggle'),board=$('board')
  toggle.disabled=!tuning.length
  active('boardToggle',on)
  toggle.onclick=()=>{on=!on;localStorage.setItem('fretline.board',on?'on':'off');boardRefresh(app)}
  board.hidden=!on||!tuning.length
  last=-2
  if(board.hidden) return
  capo=d?.capo??app.part?.capo??0
  strings=tuning.length
  const key=tuning.join()+'/'+capo
  if(key===built) return
  built=key
  drawn=''
  const y=(s:number)=>(s-0.5)/strings*100
  const marks=[3,5,7,9,12,15,17,19,21]
  board.style.setProperty('--n',String(strings))
  const opt=(v:string|number,label:string,on:boolean)=>`<option value="${v}"${on?' selected':''}>${label}</option>`
  board.innerHTML=`<div class="scalebar">
    <label for="scaleName">Scale</label>
    <select id="scaleRoot" aria-label="Scale root">${ROOTS.map((r,i)=>opt(i,r,i===scale.root)).join('')}</select>
    <select id="scaleName">${opt('','Off',!scale.name)}${Object.keys(SCALES).map(n=>opt(n,n,n===scale.name)).join('')}</select>
    <select id="scaleLabels" aria-label="Scale labels">${opt('notes','Note names',scale.labels==='notes')}${opt('intervals','Intervals',scale.labels==='intervals')}${opt('none','No labels',scale.labels==='none')}</select>
    <button id="scaleGuess" title="Guess a key from this part's notes">Guess key</button><span id="scaleHint"></span></div>
    <div class="neck">
    ${tuning.map((_,i)=>`<span class="open" style="top:${y(i+1)}%">${pitchName(tuning[strings-1-i],false)}</span>`).join('')}
    ${marks.map(n=>`<i class="inlay ${n===12?'double':''}" style="left:${middle(n)}%"></i><small style="left:${middle(n)}%">${n}</small>`).join('')}
    ${Array.from({length:FRETS},(_,n)=>`<i class="wire" style="left:${fretAt(n+1)}%"></i>`).join('')}
    ${tuning.map((_,i)=>`<i class="wound" style="top:${y(i+1)}%;height:${(1+i*0.4).toFixed(1)}px"></i>`).join('')}
    ${capo?`<i class="capo" style="left:${middle(capo)}%" title="Capo ${capo}"></i>`:''}
    <div id="boardScale"></div><div id="boardDots"></div></div>`
  const save=()=>{localStorage.setItem('fretline.scale',JSON.stringify(scale));$('scaleHint').textContent='';drawScale(app)}
  const pick=(id:string)=>$(id) as HTMLSelectElement
  pick('scaleRoot').onchange=e=>{scale.root=+(e.target as HTMLSelectElement).value;save()}
  pick('scaleName').onchange=e=>{scale.name=(e.target as HTMLSelectElement).value;save()}
  pick('scaleLabels').onchange=e=>{scale.labels=(e.target as HTMLSelectElement).value as typeof scale.labels;save()}
  button('scaleGuess').onclick=()=>{
    // Guess in sounding pitch, so it matches the overlay at the current pitch shift.
    const g=guessKey((d?.notes||app.part?.notes||[]).map(n=>({pitch:n.pitch+app.audio.shift,dur:n.dur})))
    if(!g) return
    Object.assign(scale,{root:g.root,name:g.scale})
    pick('scaleRoot').value=String(g.root);pick('scaleName').value=g.scale
    save()
    $('scaleHint').textContent=`Guess: ${ROOTS[g.root]} ${g.scale.replace(/ \(.*/,'')} · ${Math.round(g.fit*100)}% of notes fit`
  }
  drawScale(app)
}

// Every fret whose sounding pitch (tuning + fret + pitch shift) is in the scale. Frets behind the capo stay empty.
function drawScale(app:Studio){
  const shift=app.audio.shift,key=[built,shift,scale.root,scale.name,scale.labels].join('|')
  if(key===drawn) return
  drawn=key
  const set=pitchSet(scale.root,scale.name),names=degrees(scale.name)
  let html=''
  if(set.size) for(let s=1;s<=strings;s++) for(let n=capo;n<=FRETS;n++){
    const pitch=tuning[strings-s]+n+shift,pc=((pitch%12)+12)%12
    if(!set.has(pc)) continue
    const label=scale.labels==='notes'?pitchName(pitch,false):scale.labels==='intervals'?names.get((pc-scale.root+12)%12):''
    html+=`<b class="${pc===scale.root?'root':''}" style="top:${(s-0.5)/strings*100}%;left:${n?middle(n)+'%':'-18px'}">${label}</b>`
  }
  $('boardScale').innerHTML=html
}

export function boardTick(app:Studio,time:number){
  if($('board').hidden) return
  drawScale(app)
  const i=Math.max(0,indexAt(app.events,app.toScore(time)+0.006,n=>n.time))
  if(i===last) return
  last=i
  const now=app.events[i]?.plucks||[],next=app.events[i+1]?.plucks||[]
  const dot=(kind:string)=>(p:{string:number;fret:number})=>{
    if(!p.string||p.string>strings) return ''
    const n=Math.min(FRETS,p.fret+capo)
    return `<b class="${kind}" style="top:${(p.string-0.5)/strings*100}%;left:${n?middle(n)+'%':'-18px'}">${p.fret}</b>`
  }
  const same=(p:{string:number;fret:number})=>now.some(q=>q.string===p.string&&q.fret===p.fret)
  $('boardDots').innerHTML=next.filter(p=>!same(p)).map(dot('next')).join('')+now.map(dot('now')).join('')
}
