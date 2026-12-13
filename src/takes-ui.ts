/** Record what you play over one pass of the song or loop, and play it back with the song. */
import { invoke } from '@tauri-apps/api/core'
import { clock } from './music'
import type { InputEvent } from './native'
import type { Studio } from './studio'
import { TakeStore,cut,encodeWav,songKey,type Disk,type Take } from './takes'
import { $,esc,icon,input,problem,saveBlob,tell } from './ui'
import './takes.css'

const TAPE_SECONDS=960 // engine/capture.py TAPE_SECONDS

const disk:Disk={
  list:()=>invoke('take_files'),
  read:async name=>new Uint8Array(await invoke<ArrayBuffer>('take_read',{name})),
  write:(name,data)=>invoke('take_write',data,{headers:{'x-take':name}}),
  remove:name=>invoke('take_delete',{name}),
}
const store=new TakeStore(disk)

type Recording={start:number;speed:number;rate:number;pairs:number[];last:number;written:number}
let armed=false
let rec:Recording|undefined
let saving=0
let listening:{id:string;source:AudioBufferSourceNode;gain:GainNode;volume:number}|undefined
let confirmClear=false
let balance=Number(localStorage.getItem('fretline.takeBalance')??50)
let refreshView=()=>{}

const key=(app:Studio)=>songKey(app.song.title,app.audio.duration)
export const takeRecording=()=>!!rec
/** True while a take plays back: practice modes leave the transport alone. */
export const takeListening=()=>!!listening

/** Called when playback starts. Starts the take if Record was pressed. */
export function beginTake(app:Studio,rate:number){
  if(!armed) return
  armed=false
  const a=app.audio
  rec={start:a.playbackStart,speed:a.speed,rate,pairs:[],last:-Infinity,written:0}
  refreshView()
}

/** Every input event, with its song time as the scorer computes it (strikeTime at age 0). */
export function noteInput(app:Studio,e:InputEvent,song:number,accuracy:()=>number|null){
  const r=rec
  if(!r) return
  // Song time jumping back means the loop wrapped: one pass per take.
  if(song<r.last-0.25) return void endTake(app,accuracy())
  r.pairs.push(song-e.time*r.speed)
  r.last=Math.max(r.last,song)
  r.written=Math.max(r.written,Math.round(e.time*r.rate))
}

export async function endTake(app:Studio,accuracy:number|null){
  const r=rec
  rec=undefined
  if(!r) return
  refreshView()
  const c=cut(r.pairs,r.speed,r.rate,r.start,r.last,r.written,r.rate*TAPE_SECONDS)
  if(r.pairs.length<4||c.last-c.first<r.rate/2) return tell('The take was under half a second, so it was not kept.')
  saving++
  try{
    const pcm=await readTape(c.first,c.last,r.rate*TAPE_SECONDS)
    const {take,evicted}=await store.add({song:key(app),title:app.song.title,start:c.start,end:c.end,speed:r.speed,accuracy,rate:r.rate},encodeWav(pcm,r.rate))
    tell(`Kept take ${clock(take.start)}–${clock(take.end)}`+(evicted.length?`. Deleted ${evicted.length} oldest take${evicted.length>1?'s':''} to stay under the storage limit.`:'.'))
  }catch(e){problem(e)}
  finally{saving--;refreshView()}
}

async function readTape(first:number,last:number,ring:number){
  const out=new Int16Array(last-first)
  for(let n=first;n<last;){
    const at=n%ring,want=Math.min(last-n,ring-at)
    const raw=new Int16Array(await invoke<ArrayBuffer>('read_input',{offset:at*2}))
    if(!raw.length) throw Error('The recorded input was incomplete.')
    const got=Math.min(want,raw.length)
    out.set(raw.subarray(0,got),n-first)
    n+=got
  }
  return out
}

function gains(){
  const b=balance/100
  return {song:Math.min(1,2*(1-b)),take:Math.min(1,2*b)}
}

async function playTake(app:Studio,take:Take){
  stopTake(app)
  app.pause()
  const ctx=app.audio.context
  const buffer=await ctx.decodeAudioData((await store.audio(take.id)).slice().buffer)
  const a=app.audio
  if(a.loop&&(take.start<a.a||take.end>a.b+0.05)) a.update({loop:false})
  a.update({speed:take.speed})
  app.seek(take.start)
  app.updateControls()
  const volume=a.volume
  await a.play(take.end)
  if(!a.playing) return
  const source=ctx.createBufferSource(),gain=ctx.createGain()
  source.buffer=buffer
  source.connect(gain).connect(ctx.destination)
  listening={id:take.id,source,gain,volume}
  applyBalance(app)
  // The transport starts take.start at a.started; sample 0 of the take is take.start.
  source.start(a.started)
  source.onended=()=>{if(listening?.source===source) app.pause()}
  refreshView()
}

function applyBalance(app:Studio){
  if(!listening) return
  const g=gains()
  app.audio.setVolume(listening.volume*g.song)
  listening.gain.gain.value=listening.volume*g.take
}

/** Stop take playback and give the song its volume back. Called on every pause. */
export function stopTake(app:Studio){
  const l=listening
  if(!l) return
  listening=undefined
  l.source.onended=null
  try{l.source.stop()}catch{}
  l.gain.disconnect()
  app.audio.setVolume(l.volume)
  app.updateControls()
  refreshView()
}

const percent=(x:number)=>Math.round(x*100)+'%'
const megabytes=(n:number)=>(n/1024/1024).toFixed(n<1024*1024*10?1:0)+' MB'

/** The Takes section at the end of the Input panel. `file`: a recording is chosen as input but not
 * started yet, so Record arms and the take starts together with the file. */
export function takesPanel(app:Studio,status:'live'|'file'|'wait'|'off'){
  const box=$('takesBox')
  if(!box) return
  refreshView=()=>takesPanel(app,status)
  const song=key(app)
  box.innerHTML=`<hr><div class="stack">
    <div class="row"><h3>Takes</h3><span class="spacer"></span><small id="takeUsage"></small></div>
    ${status==='live'||status==='file'?`<button id="record" class="full${rec||armed?' rec':''}" aria-pressed="${!!rec||armed}">${rec?'Stop recording':armed?'Recording on next play…':'Record'}</button>
      <small>${rec?'Recording this pass. It ends at the loop end, at the end of the song, or when you pause.':status==='file'?'Press Record, then Start input. The recording plays with the song and is kept as a take.':'Plays from the loop start (or here) and records your input for one pass, lined up with the song using the latency offset.'}</small>`
      :`<small>${status==='wait'?'Wait mode stops the song at every note, so takes record in Listen or Score mode.':'Start an input to record what you play.'}</small>`}
    <div class="row balance"><small>Song</small><input class="grow" type="range" id="takeBalance" min="0" max="100" step="5" value="${balance}" aria-label="Balance between the song and the take"><small>Take</small></div>
    <div id="takeList" class="takes">${saving?'<small>Saving take…</small>':''}</div>
  </div>`
  const record=$('record')
  if(record) record.onclick=()=>{
    if(rec){app.pause();return}
    stopTake(app)
    armed=!armed
    if(armed&&status==='live'){app.pause();void app.play()}
    refreshView()
  }
  const range=input('takeBalance')
  range.oninput=()=>{
    balance=+range.value
    localStorage.setItem('fretline.takeBalance',String(balance))
    applyBalance(app)
  }
  void Promise.all([store.list(song),store.usage()]).then(([list,used])=>{
    if(!box.isConnected||key(app)!==song) return
    $('takeUsage').textContent=used?megabytes(used)+' of '+megabytes(store.cap):''
    const holder=$('takeList')
    holder.innerHTML=(saving?'<small>Saving take…</small>':'')+(list.length?list.map(t=>`<div class="take" data-id="${esc(t.id)}">
        <div class="grow"><b>${esc(new Date(t.date).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}))}</b>
        <small>${clock(t.start)}–${clock(t.end)} · ${percent(t.speed)} speed${t.accuracy==null?'':` · ${percent(t.accuracy)} accuracy`}</small></div>
        <button data-act="play" title="${listening?.id===t.id?'Stop':'Play with the song'}" aria-label="${listening?.id===t.id?'Stop take':'Play take'}">${icon(listening?.id===t.id?'pause':'play')}</button>
        <button data-act="export" title="Export as WAV" aria-label="Export take as WAV">${icon('download')}</button>
        <button data-act="delete" title="Delete take" aria-label="Delete take">${icon('trash')}</button>
      </div>`).join('')+`<button id="clearTakes">${confirmClear?`Delete all ${list.length} takes of this song?`:'Delete all takes of this song'}</button>`
      :(saving?'':'<small>No takes for this song yet.</small>'))
    for(const row of holder.querySelectorAll<HTMLElement>('.take')){
      const take=list.find(t=>t.id===row.dataset.id)!
      for(const b of row.querySelectorAll<HTMLElement>('[data-act]')) b.onclick=()=>void act(app,take,b.dataset.act!).catch(problem)
    }
    const clear=$('clearTakes')
    if(clear) clear.onclick=()=>{
      if(!confirmClear){confirmClear=true;refreshView();return}
      confirmClear=false
      stopTake(app)
      void store.remove(...list.map(t=>t.id)).then(()=>tell('Deleted every take of this song.')).catch(problem).finally(refreshView)
    }
  }).catch(e=>{
    if(box.isConnected) $('takeList').innerHTML=`<small>Takes are unavailable: ${esc(e instanceof Error?e.message:String(e))}</small>`
  })
}

async function act(app:Studio,take:Take,what:string){
  confirmClear=false
  if(what==='play'){
    if(listening?.id===take.id) return app.pause()
    return playTake(app,take)
  }
  if(what==='export'){
    const stamp=new Date(take.date).toISOString().slice(0,16).replace('T',' ').replace(':','-')
    return saveBlob(new Blob([(await store.audio(take.id)).slice().buffer],{type:'audio/wav'}),`${take.title} take ${stamp}.wav`)
  }
  if(what==='delete'){
    if(listening?.id===take.id) app.pause()
    await store.remove(take.id)
    tell('Take deleted.')
    refreshView()
  }
}
