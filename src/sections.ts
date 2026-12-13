import { indexAt,type Bar } from './music'
import { $,button,dialog,esc,input,select,tell } from './ui'
import type { Studio } from './studio'

// Score-time range of one section as played, so a repeated section appears once per pass.
export type Section={name:string; first:number; last:number; start:number; end:number}
// User edits keyed by master bar number. An empty name removes a file marker.
export type Marks=Record<number,string>

export function sections(bars:Bar[],marks:Marks={}):Section[]{
  const name=(b:Bar)=>(marks[b.no]??b.section).trim()
  const heads=bars.flatMap((b,i)=>name(b)?[i]:[])
  if(!heads.length) return []
  if(heads[0]>0) heads.unshift(0)
  const seen=new Map<string,number>()
  return heads.map((first,k)=>{
    const last=(heads[k+1]??bars.length)-1
    const base=name(bars[first])||'Start'
    const n=(seen.get(base)||0)+1
    seen.set(base,n)
    return {name:n>1?`${base} (${n})`:base,first,last,start:bars[first].start,end:bars[last].end}
  })
}
export const sectionAt=(list:Section[],score:number)=>indexAt(list,score,s=>s.start)

let list:Section[]=[], marks:Marks={}, key='', shown=-2
/** A bar's section name with this song's edits applied, for the overview strip. */
export const barSection=(b:Bar)=>(marks[b.no]??b.section).trim()
const storeKey=(app:Studio)=>'fretline.sections:'+app.song.title+':'+(app.song.chart?.score.masterBars.length??app.song.id??app.bars.length)

function save(app:Studio){
  if(Object.keys(marks).length) localStorage.setItem(key,JSON.stringify(marks))
  else localStorage.removeItem(key)
  sectionsRefresh(app)
}
const barAt=(app:Studio)=>Math.max(0,indexAt(app.bars,app.toScore(app.audio.position+0.01),b=>b.start))

export function sectionsRefresh(app:Studio){
  const chart=app.draft||app.song.chart
  $('sections').hidden=!chart
  if(!chart){list=[];marks={};key='';return}
  const k=storeKey(app)
  if(k!==key){key=k;try{marks=JSON.parse(localStorage.getItem(k)||'{}')}catch{marks={}}}
  list=sections(app.bars,marks)
  const pick=select('section')
  pick.innerHTML=list.length?list.map((s,i)=>`<option value="${i}">${esc(s.name)}${app.bars[s.first].no<0?'':' · bar '+(app.bars[s.first].no+1)}</option>`).join('')
    :'<option value="-1">No sections</option>'
  // With no sections yet, the row is just one labelled button to add the first.
  pick.hidden=button('sectionLoop').hidden=!list.length
  button('sectionEdit').classList.toggle('labelled',!list.length)
  shown=-2
  sectionsTick(app)
  app.overview.render()
}
export function sectionsTick(app:Studio){
  if(!list.length) return
  const i=Math.max(0,sectionAt(list,app.toScore(app.audio.position+0.01)))
  if(i!==shown){shown=i;select('section').value=String(i)}
}
function go(app:Studio,i:number){
  const s=list[i]
  if(s) app.seek(app.toAudio(s.start))
}
function loop(app:Studio,i:number){
  const s=list[i]
  if(!s) return
  const a=app.audio, from=app.toAudio(s.start), to=Math.min(a.duration,app.toAudio(s.end))
  if(to-from<0.08) return tell('This section is outside the recording.',true)
  a.update({a:from,b:to,loop:true})
  app.seek(from)
  tell('Looping '+s.name)
}
export function sectionKey(app:Studio,key:string){
  if(key!=='pageup'&&key!=='pagedown') return false
  if(!list.length){tell('No sections yet. Use the section button by the bar number to add one.');return true}
  const t=app.toScore(app.audio.position+0.01), k=sectionAt(list,t)
  // Like the bar keys: Page Up first returns to the start of the current section.
  const back=k>=0&&app.audio.position-app.toAudio(list[k].start)>0.35
  go(app,Math.min(list.length-1,Math.max(0,key==='pageup'?(back?k:k-1):k+1)))
  return true
}
export function setupSections(app:Studio){
  select('section').onchange=()=>go(app,+select('section').value)
  button('sectionLoop').onclick=()=>loop(app,Math.max(0,sectionAt(list,app.toScore(app.audio.position+0.01))))
  button('sectionEdit').onclick=()=>{
    const bar=app.bars[barAt(app)]
    if(!bar) return
    const name=(marks[bar.no]??bar.section).trim()
    $('sectionAt').textContent=bar.no<0?'Pickup':`Bar ${bar.no+1}`
    input('sectionName').value=name
    button('sectionRemove').hidden=!name
    dialog('sectionDlg').showModal()
    input('sectionName').select()
  }
  const apply=(name:string)=>{
    const bar=app.bars[barAt(app)]
    dialog('sectionDlg').close()
    if(!bar) return
    if(name===bar.section.trim()) delete marks[bar.no]
    else marks[bar.no]=name
    save(app)
  }
  const saveName=()=>apply(input('sectionName').value.trim().slice(0,40))
  button('sectionSave').onclick=saveName
  input('sectionName').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();saveName()}}
  button('sectionRemove').onclick=()=>apply('')
}
