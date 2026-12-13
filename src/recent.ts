// Remembers songs between sessions: settings in localStorage (see song-memory.ts), and in IndexedDB
// the tab bytes (small) plus a file handle for the recording. Generated tracks keep both audio files for offline play.
import { practiceMix,type Recording } from './generate'
import { pitchName } from './music'
import { ago,find,forget,parse,remember,type Memory,type Saved,type SongState } from './song-memory'
import type { Song,Studio } from './studio'
import { $,esc,icon,input,problem,select,tell } from './ui'

const KEY='fretline.songs'
declare global { // Chromium File System Access, present in WebView2
  interface DataTransferItem { getAsFileSystemHandle?():Promise<FileSystemHandle|null> }
  interface FileSystemHandle {
    queryPermission(o:{mode:'read'}):Promise<PermissionState>
    requestPermission(o:{mode:'read'}):Promise<PermissionState>
  }
}
type Picker=(o:object)=>Promise<FileSystemFileHandle[]>
const picker=(window as unknown as {showOpenFilePicker?:Picker}).showOpenFilePicker
const handles=new Map<string,FileSystemFileHandle>()
let pending:(Promise<unknown>|undefined)[]=[]
const fileKey=(f:File)=>f.name+'|'+f.size+'|'+f.lastModified

export const load=()=>parse(localStorage.getItem(KEY))
function store(m:Memory){
  // Drafts can be large: on a full quota, let the oldest songs go rather than lose the latest.
  for(let songs=m.songs;;songs=songs.slice(0,-1)){
    try{ return localStorage.setItem(KEY,JSON.stringify({...m,songs})) }catch(e){ if(!songs.length) return problem(e) }
  }
}
export const recall=(id:string)=>find(load(),id)?.state

const db=()=>new Promise<IDBDatabase>((ok,fail)=>{
  const q=indexedDB.open('fretline',1)
  q.onupgradeneeded=()=>q.result.createObjectStore('files')
  q.onsuccess=()=>ok(q.result);q.onerror=()=>fail(q.error)
})
type Files={generated?:Recording;tab?:File;audio?:FileSystemFileHandle}
async function files(mode:IDBTransactionMode,run:(s:IDBObjectStore)=>IDBRequest|void){
  const t=(await db()).transaction('files',mode),req=run(t.objectStore('files'))
  return new Promise<unknown>((ok,fail)=>{t.oncomplete=()=>ok(req?.result);t.onerror=()=>fail(t.error)})
}

/** Stable identity: SHA-256 over each file's bytes and name. Moving a file keeps its settings. */
export async function songId(tab?:File,audio?:File){
  const hex=async(b:BufferSource)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('')
  const part=async(f?:File)=>f?await hex(await f.arrayBuffer())+':'+f.name:''
  return hex(new TextEncoder().encode('fretline/1|'+await part(tab)+'|'+await part(audio)))
}

/** Call at the end of a successful open: remembers the files and marks the song as opened now. */
export async function opened(app:Studio){
  const s=app.song
  if(!s.id) return
  save(app,Date.now())
  await Promise.all(pending).catch(()=>{})
  const audio=s.audio&&handles.get(fileKey(s.audio))
  const keep=new Set(load().songs.map(x=>x.id))
  await files('readwrite',st=>{
    st.put({tab:s.tab,audio,generated:s.generated} satisfies Files,s.id)
    const keys=st.getAllKeys() // drop files of songs that fell off the list
    keys.onsuccess=()=>keys.result.forEach(k=>keep.has(String(k))||st.delete(k))
  }).catch(problem)
}

function state(app:Studio,before?:SongState):SongState{
  const s=app.song,a=app.audio,stems=Object.entries(s.mixer)
  return {anchors:s.anchors,nudge:s.nudge,a:a.a,b:a.b,loop:a.loop,speed:a.speed,shift:a.shift,track:s.track,
    useDraft:s.useDraft,draft:s.draft,route:s.route,view:app.highway.on?'3d':app.score.page?'page':'scroll',
    // Stems are not kept, so a reopened song has none until they are separated again: keep their last mix.
    mixer:stems.length?Object.fromEntries(stems.map(([n,c])=>[n,{muted:c.muted,solo:c.solo,volume:c.volume,route:c.route}])):before?.mixer||{}}
}
let written=''
function save(app:Studio,now?:number){
  const s=app.song
  if(!s?.id||app.busy) return
  const m=load(),old=find(m,s.id)
  if(!old&&!now) return // forgotten while open
  const tuning=app.draft?.tuning||app.part?.tuning||[]
  const instrument=s.generated?.kind||(tuning.length?(/bass/i.test(app.part?.name||'')||tuning.length<=5?'bass':'guitar'):'')
  const entry:Saved={duration:app.audio.duration,instrument,thumb:s.generated?.thumb,id:s.id,title:s.title,artist:s.artist,opened:now||old!.opened,tab:s.tab?.name,audio:s.audio?.name,
    part:select('part').selectedOptions[0]?.text||'',tuning:tuning.map(n=>pitchName(n,false)).join(' '),state:state(app,old?.state)}
  const text=JSON.stringify(entry)
  if(text===written&&!now) return
  written=text
  store(now?remember(m,entry):{...m,songs:m.songs.map(x=>x.id===s.id?entry:x)})
}

/** Stems were separated again: bring back the mix the player last used. */
export function restoreMix(s:Song){
  const mix=s.id?recall(s.id)?.mixer:undefined
  for(const [n,c] of Object.entries(s.mixer)) if(mix?.[n]) Object.assign(c,mix[n])
}

/** Open a file picker that also gives Fretline a handle, so Recent songs can reopen the recording. */
export async function pick(id:string){
  const el=input(id)
  if(!picker) return el.click()
  try{
    const [h]=await picker({types:[{description:'Supported files',accept:{'application/octet-stream':el.accept.split(',')}}]})
    const f=await h.getFile()
    handles.set(fileKey(f),h)
    const dt=new DataTransfer();dt.items.add(f);el.files=dt.files
    el.dispatchEvent(new Event('change'))
  }catch(e){ if((e as Error).name!=='AbortError') el.click() }
}
/** Dropped files carry handles too; they must be requested during the drop event. */
export function noteDrop(data:DataTransfer|null){
  pending=Array.from(data?.items||[],item=>item.getAsFileSystemHandle?.().then(async h=>{
    if(h instanceof FileSystemFileHandle) handles.set(fileKey(await h.getFile()),h)
  }))
}

export async function reopen(app:Studio,id:string){
  const saved=find(load(),id)
  if(!saved||app.busy) return
  ;(document.querySelector('dialog[open]') as HTMLDialogElement|null)?.close()
  const kept=await files('readonly',st=>st.get(id)).catch(()=>undefined) as Files|undefined
  if(kept?.generated){
    const generated=kept.generated,st=saved.state
    const song=await app.task('Opening practice track…',async signal=>{
      const data=await app.audio.decode(generated.audio)
      const part=await app.audio.decode(generated.stem)
      signal.throwIfAborted()
      return {id,title:saved.title,artist:saved.artist,track:0,soloGuide:false,anchors:[],nudge:0,
        audio:generated.audio,generated,draft:st.draft,useDraft:!!st.draft,data,mixer:practiceMix(data,part,generated.kind)}
    })
    if(!song)return
    restoreMix(song)
    app.install(song)
    app.audio.update({speed:st.speed,shift:st.shift,a:st.a,b:st.b,loop:st.loop})
    app.seek(st.loop?st.a:0)
    save(app,Date.now())
    return
  }
  let audio:File|undefined
  try{
    const h=kept?.audio
    if(saved.audio){
      if(!h) throw Error()
      if(await h.queryPermission({mode:'read'})!=='granted'&&await h.requestPermission({mode:'read'})!=='granted') throw Error()
      audio=await h.getFile()
    }
    if(saved.tab&&!kept?.tab) throw Error()
  }catch{
    const name=saved.audio&&!audio?saved.audio:saved.tab
    return tell(`Couldn’t find “${name}”. It may have been moved, renamed or deleted. Open it again with Open files and Fretline will restore your settings.`,true)
  }
  await app.open(kept?.tab,audio)
}

/** The Recent songs list. Rendered into the start panel and the Open dialog; clicks are delegated. */
export function recentList(){
  const songs=load().songs.slice(0,12)
  if(!songs.length) return ''
  return `<div class="recent"><div class="row"><h3>Recent songs</h3><span class="spacer"></span><button data-clear>Clear</button></div>
    ${songs.map(s=>`<div class="row"><button class="grow song" data-reopen="${s.id}" title="${esc([s.tab,s.audio].filter(Boolean).join(' + '))}">
      <b>${esc(s.title)}</b><small>${esc([s.part,s.tuning].filter(Boolean).join(' · '))}</small><small>${ago(s.opened)}</small></button>
      <button data-forget="${s.id}" title="Forget ${esc(s.title)}" aria-label="Forget ${esc(s.title)}">${icon('close')}</button></div>`).join('')}</div>`
}
const redraw=()=>{for(const el of document.querySelectorAll('.recent')) el.outerHTML=recentList()||'<div class="recent" hidden></div>'}

export function setupRecent(app:Studio){
  $('open').addEventListener('click',()=>{$('recentOpen').innerHTML=recentList()})
  document.addEventListener('click',e=>{
    const b=(e.target as Element).closest<HTMLElement>('[data-reopen],[data-forget],[data-clear]')
    if(!b) return
    if(b.dataset.reopen) return void reopen(app,b.dataset.reopen).catch(problem)
    const ids=b.dataset.forget?[b.dataset.forget]:load().songs.map(s=>s.id)
    if(!b.dataset.forget&&!b.dataset.armed){ // second click confirms
      b.dataset.armed='1';b.textContent='Clear all?'
      return void setTimeout(()=>{delete b.dataset.armed;b.textContent='Clear'},3000)
    }
    store(ids.reduce(forget,load()))
    void files('readwrite',st=>{for(const id of ids) st.delete(id)}).catch(problem)
    redraw()
    document.dispatchEvent(new Event('library-change'))
    tell(b.dataset.forget?'Song forgotten':'Recent songs cleared')
  })
  setInterval(()=>save(app),2000)
  addEventListener('pagehide',()=>save(app))
}
