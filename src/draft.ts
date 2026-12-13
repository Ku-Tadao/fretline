import { routed,type Route } from './audio'
import { analyze } from './native'
import { barGrid,suggestSections,chordEvents,chordLabel,exportXml,finger,makeDraft,parseTuning,type DraftInfo } from './draft-data'
import { DraftView } from './draft-view'
import { clamp,clock,pitchName,TUNINGS,type Draft,type Pluck } from './music'
import { $,button,esc,icon,input,problem,saveBlob,select,tell } from './ui'
import type { Studio } from './studio'
import './draft.css'

const view=new DraftView()
const history:string[]=[]
let editing:Studio['song']|undefined

function snapshot(d:Draft){
  history.push(JSON.stringify(d))
  if(history.length>60) history.shift()
}

/** Re-derive bars and expected events after any draft change, then redraw. */
export function draftRefresh(app:Studio){
  if(editing!==app.song){
    editing=app.song
    history.length=0
    view.selected=-1
  }
  const d=app.draft
  if(!d) return
  app.bars=barGrid(d,app.audio.duration)
  if(app.song.generated)suggestSections(app.bars,d.notes)
  app.events=chordEvents(d)
  view.prepare(app)
}

export function draftTick(app:Studio,time:number,follow:boolean){
  if(app.draft) view.tick(app,time,follow)
}

// Full refresh: bars, events, the toolbar tuning label, the draft view and the open panel.
function changed(app:Studio){
  app.refresh()
}

function refinger(d:Draft){
  d.notes=finger(d.notes,d.tuning,d.capo)
}

async function create(app:Studio){
  const s=app.song
  const kind=select('draftKind').value as Draft['kind']
  const source=select('draftSource').value
  const channel=select('draftChannel').value
  const stem=s.mixer[source]
  const data=source==='mix'?routed(s.data,s.route):stem&&routed(stem.data,stem.route)
  if(!data) return problem(Error('That stem is no longer available.'))
  if(channel==='side'&&data[0]===data[1]) return problem(Error('Side needs both channels. Set this part back to LR in Mix, or pick another channel.'))
  const info=await app.task('Creating draft…',signal=>
    analyze<DraftInfo>(app,'draft',data,{kind,channel},signal))
  if(!info||s!==app.song) return
  history.length=0
  s.draft=makeDraft(info)
  s.useDraft=true
  view.selected=-1
  app.refresh()
  app.panel('draft')
  const count=kind==='chords'?info.chords.filter(c=>c.root>=0).length+' chords':info.notes.length+' notes'
  tell(`Draft ready · ${count} · ${info.detail}. Check bar 1 and the tuning.`)
}

function noteEditor(d:Draft,i:number){
  const n=d.notes[i]
  const options=d.tuning.map((t,k)=>({string:d.tuning.length-k,fret:n.pitch-t-d.capo}))
    .filter(o=>o.fret>=0&&o.fret<=24)
  return `<div class="edit-box stack">
    <div class="row"><b>${pitchName(n.pitch)}</b><span class="spacer"></span><small>${clock(n.start,true)} · ${Math.round(n.dur*1000)} ms</small></div>
    <div class="row"><button class="tight" id="pDown">${icon('minus')}</button><span class="grow">Pitch</span><button class="tight" id="pUp">${icon('plus')}</button></div>
    <label>Position<select id="pos">${options.map(o=>`<option value="${o.string}" ${o.string===n.string?'selected':''}>String ${o.string} · fret ${o.fret}</option>`).join('')||'<option>Out of range</option>'}</select></label>
    <div class="row"><button class="tight" id="shorter">Shorter</button><button class="tight" id="longer">Longer</button><span class="spacer"></span><button class="tight" id="delNote">${icon('trash')} Delete</button></div>
  </div>`
}

function chordEditor(d:Draft,i:number){
  const c=d.chords[i]
  const minor=c.intervals[1]===3
  return `<div class="edit-box stack">
    <div class="row"><b>${esc(c.label)}</b><span class="spacer"></span><small>${clock(c.time,true)}</small></div>
    <label>Root<select id="cRoot"><option value="-1">No chord</option>${['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'].map((r,k)=>`<option value="${k}" ${k===c.root?'selected':''}>${r}</option>`).join('')}</select></label>
    <label class="check"><input type="checkbox" id="cMinor" ${minor?'checked':''}> Minor</label>
  </div>`
}

const side=(r?:Route)=>r==='left'?' · left side':r==='right'?' · right side':''

export function draftPanel(app:Studio){
  const s=app.song,pane=$('panel')
  if(!s.audio&&!s.demo){
    pane.innerHTML=`<h2>Draft</h2><p>Drafts are made from a recording. Attach one first.</p><button class="primary" id="needAudio">${icon('open')}Attach recording</button>`
    $('needAudio').onclick=()=>input('addAudio').click()
    return true
  }
  const d=s.draft
  const stems=Object.keys(s.mixer)
  const preferred=stems.includes('Guitar')?'Guitar':stems.includes('Bass')?'Bass':'mix'
  const createForm=`
    <div class="stack">
      <label>Make<select id="draftKind"><option value="guitar">Guitar notes (single line)</option><option value="bass" ${s.generated?.kind==='bass'?'selected':''}>Bass notes</option><option value="chords">Chord chart</option></select></label>
      <label>From<select id="draftSource"><option value="mix">Full recording${side(s.route)}</option>${stems.map(n=>`<option value="${esc(n)}" ${n===preferred?'selected':''}>${esc(n)} stem${side(s.mixer[n].route)}</option>`).join('')}</select></label>
      <label>Channel<select id="draftChannel"><option value="mid">Both (mid)</option><option value="left">Left</option><option value="right">Right</option><option value="side">Side (L−R)</option></select></label>
      <button class="primary full" id="makeDraft">${icon('draft')} ${d?'Replace draft':'Create draft'}</button>
      <small>${stems.length?'Separated stems give cleaner drafts.':'Separate stems in Mix first for cleaner drafts.'} Left, right or side can isolate a hard-panned guitar.</small>
    </div>`
  if(!d){
    pane.innerHTML=`<h2>Draft</h2><p>Transcribe a part from the recording. Guitar results are a starting point to correct, not a finished tab.</p>${createForm}`
    bindCreate(app)
    return true
  }
  const chords=d.kind==='chords'
  const sel=view.selected
  const presets=Object.entries(TUNINGS).filter(([,t])=>d.kind==='bass'?t.length<=5:t.length>=6)
  const current=presets.find(([,t])=>t.join()===d.tuning.join())?.[0]||'custom'
  pane.innerHTML=`
    <div class="row"><h2>Draft</h2><div class="spacer"></div>${app.draft?'':`<button id="showDraft">Show</button>`}</div>
    <p>${chords?d.chords.filter(c=>c.root>=0).length+' chords':d.notes.length+' notes'} · ${Math.round(d.bpm)} BPM · ${d.meter}/${d.meter===6?8:4}</p>
    <div class="stack">
      <h3>Bars</h3>
      <div class="row"><button class="grow" id="bar1">Bar 1 starts at playhead</button></div>
      <small>Bar 1 is at ${clock(d.bar1,true)}. Automatic bar detection is often off by a beat.</small>
      <div class="row"><label class="grow">Meter<select id="meter">${[3,4,6].map(m=>`<option value="${m}" ${m===d.meter?'selected':''}>${m}/${m===6?8:4}</option>`).join('')}</select></label>
      <label class="grow">Tempo<input id="bpm" type="number" min="30" max="300" step="0.5" value="${Math.round(d.bpm*2)/2}"></label></div>
      <label class="check"><input type="checkbox" id="fixed" ${d.fixedTempo?'checked':''}> Steady tempo (ignore detected beats)</label>
    </div>
    ${chords?'':`<hr><div class="stack"><h3>Tuning</h3>
      <select id="tuningPreset">${presets.map(([name])=>`<option ${name===current?'selected':''}>${name}</option>`).join('')}<option value="custom" ${current==='custom'?'selected':''}>Custom…</option></select>
      <div class="row"><input class="grow" id="tuningText" value="${d.tuning.map(t=>pitchName(t)).join(' ')}" aria-label="Tuning, low to high"><button id="applyTuning">Apply</button></div>
      <label>Capo<input id="capo" type="number" min="0" max="12" value="${d.capo}"></label>
    </div>`}
    <hr><div class="stack"><div class="row"><h3>Edit</h3><span class="spacer"></span><button class="tight" id="undo" ${history.length?'':'disabled'}>${icon('undo')} Undo</button></div>
      ${sel>=0&&(chords?d.chords[sel]:d.notes[sel])?(chords?chordEditor(d,sel):noteEditor(d,sel)):`<small>Click a ${chords?'chord':'note'} to edit it. Keys: Delete removes, ↑ ↓ change pitch.</small>`}
      ${chords?'':`<button id="addNote">${icon('plus')} Add note at playhead</button>`}
    </div>
    <hr><div class="stack">
      <button id="exportXml">${icon('download')} Export MusicXML</button>
      <details><summary>New draft</summary>${createForm}</details>
      <button id="discard">${icon('trash')} Discard draft</button>
    </div>`
  bindCreate(app)
  if(!app.draft) $('showDraft').onclick=()=>void app.switchTrack('draft')
  const edit=(fn:()=>void,refing=false)=>{snapshot(d);fn();if(refing)refinger(d);changed(app)}
  $('bar1').onclick=()=>edit(()=>{d.bar1=app.audio.position})
  select('meter').onchange=()=>edit(()=>{d.meter=+select('meter').value})
  input('bpm').onchange=()=>edit(()=>{d.bpm=clamp(+input('bpm').value||d.bpm,30,300)})
  input('fixed').onchange=()=>edit(()=>{d.fixedTempo=input('fixed').checked})
  if(!chords){
    select('tuningPreset').onchange=()=>{
      const name=select('tuningPreset').value as keyof typeof TUNINGS|'custom'
      if(name==='custom'){input('tuningText').focus();return}
      edit(()=>{d.tuning=[...TUNINGS[name]]},true)
    }
    $('applyTuning').onclick=()=>{try{const t=parseTuning(input('tuningText').value);edit(()=>{d.tuning=t},true)}catch(e){problem(e)}}
    input('capo').onchange=()=>edit(()=>{d.capo=clamp(Math.round(+input('capo').value||0),0,12)},true)
    $('addNote').onclick=()=>edit(()=>{
      const t=app.audio.position
      const near=d.notes.reduce<Pluck|undefined>((best,n)=>!best||Math.abs(n.start-t)<Math.abs(best.start-t)?n:best,undefined)
      const note={start:t,dur:0.25,pitch:near?.pitch??d.tuning[0]+5,string:0,fret:-1}
      d.notes.push(note)
      d.notes.sort((a,b)=>a.start-b.start)
      view.selected=d.notes.indexOf(note)
    },true)
  }
  $('undo').onclick=()=>undo(app)
  $('exportXml').onclick=()=>{
    saveBlob(new Blob([exportXml(d,s.title,app.audio.duration)],{type:'application/vnd.recordare.musicxml+xml'}),s.title+' draft.musicxml')
    tell('Exported. Times are rounded to sixteenth notes in the file.')
  }
  $('discard').onclick=()=>{s.draft=undefined;s.useDraft=false;history.length=0;view.selected=-1;app.refresh();app.panel('draft')}
  if(sel<0) return true
  if(chords&&d.chords[sel]){
    const c=d.chords[sel]
    const apply=()=>edit(()=>{
      const root=+select('cRoot').value,minor=input('cMinor').checked
      c.root=root;c.intervals=root<0?[]:[0,minor?3:4,7];c.label=chordLabel(root,minor)
    })
    select('cRoot').onchange=apply;input('cMinor').onchange=apply
  } else if(d.notes[sel]){
    const n=d.notes[sel]
    $('pDown').onclick=()=>edit(()=>{n.pitch--;n.string=0},true)
    $('pUp').onclick=()=>edit(()=>{n.pitch++;n.string=0},true)
    select('pos').onchange=()=>edit(()=>{const st=+select('pos').value;n.string=st;n.fret=n.pitch-d.tuning[d.tuning.length-st]-d.capo})
    $('shorter').onclick=()=>edit(()=>{n.dur=Math.max(0.04,n.dur*0.7)})
    $('longer').onclick=()=>edit(()=>{n.dur=n.dur/0.7})
    $('delNote').onclick=()=>edit(()=>{d.notes.splice(sel,1);view.selected=-1})
  }
  return true
}

function bindCreate(app:Studio){
  const kind=select('draftKind')
  if(!kind) return
  const source=select('draftSource')
  kind.onchange=()=>{
    const want=kind.value==='bass'?'Bass':kind.value==='guitar'?'Guitar':'mix'
    if([...source.options].some(o=>o.value===want)) source.value=want
  }
  button('makeDraft').onclick=()=>void create(app)
}

function undo(app:Studio){
  const last=history.pop()
  if(!last||!app.song.draft) return
  app.song.draft=JSON.parse(last)
  view.selected=-1
  changed(app)
}

export function draftKey(app:Studio,key:string){
  const d=app.draft
  if(!d||view.selected<0||d.kind==='chords') return false
  const n=d.notes[view.selected]
  if(!n) return false
  if(key==='delete'||key==='backspace'){snapshot(d);d.notes.splice(view.selected,1);view.selected=-1}
  else if(key==='arrowup'||key==='arrowdown'){snapshot(d);n.pitch+=key==='arrowup'?1:-1;n.string=0;refinger(d)}
  else return false
  changed(app)
  return true
}

export function setupDraftView(app:Studio){
  view.choose=i=>{view.highlight(i);app.panel('draft')}
}
