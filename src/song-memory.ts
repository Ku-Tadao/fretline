// What Fretline remembers about each song between sessions. Pure data: no DOM, so it is unit tested.
// Stored as one versioned JSON value. Anything unreadable, from an older version or malformed is dropped.
import type { Anchor,Draft } from './music'

export const VERSION=1
export const LIMIT=40 // songs kept; the oldest is forgotten first
export type View='scroll'|'page'|'3d'
export type Route='stereo'|'left'|'right'
export type Mix=Record<string,{muted:boolean;solo:boolean;volume:number;route?:Route}>
export type SongState={
  anchors:Anchor[]; nudge:number; a:number; b:number; loop:boolean; speed:number; shift:number
  track:number; useDraft:boolean; view:View; mixer:Mix; draft?:Draft; route?:Route // side of a recording without stems
}
export type Saved={
  id:string; title:string; artist:string; part:string; tuning:string; opened:number
  duration?:number; thumb?:string; instrument?:string
  tab?:string; audio?:string // file names, for messages
  state:SongState
}
export type Memory={v:typeof VERSION; songs:Saved[]} // most recently opened first

const num=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x)
const str=(x:unknown):x is string=>typeof x==='string'
const bool=(x:unknown):x is boolean=>typeof x==='boolean'
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x)
const nums=(x:unknown)=>Array.isArray(x)&&x.every(num)
const route=(x:unknown)=>x===undefined||['stereo','left','right'].includes(x as string)

function validState(s:unknown):s is SongState{
  if(!obj(s)) return false
  const {anchors,mixer,draft}=s
  return Array.isArray(anchors)&&anchors.every(p=>Array.isArray(p)&&p.length===2&&nums(p))&&
    [s.nudge,s.a,s.b,s.speed,s.shift,s.track].every(num)&&bool(s.loop)&&bool(s.useDraft)&&
    ['scroll','page','3d'].includes(s.view as string)&&
    obj(mixer)&&Object.values(mixer).every(c=>obj(c)&&bool(c.muted)&&bool(c.solo)&&num(c.volume)&&route(c.route))&&route(s.route)&&
    (draft===undefined||obj(draft)&&['guitar','bass','chords'].includes(draft.kind as string)&&
      Array.isArray(draft.notes)&&Array.isArray(draft.chords)&&nums(draft.beats)&&nums(draft.tuning))
}
const valid=(x:unknown):x is Saved=>obj(x)&&[x.id,x.title,x.artist,x.part,x.tuning].every(str)&&num(x.opened)&&
  (x.tab===undefined||str(x.tab))&&(x.audio===undefined||str(x.audio))&&validState(x.state)

export function parse(raw:string|null):Memory{
  let data:unknown
  try{ data=JSON.parse(raw||'null') }catch{ data=null }
  if(!obj(data)||data.v!==VERSION||!Array.isArray(data.songs)) return {v:VERSION,songs:[]}
  const seen=new Set<string>()
  const songs=data.songs.filter(valid).sort((x,y)=>y.opened-x.opened).filter(s=>!seen.has(s.id)&&!!seen.add(s.id))
  return {v:VERSION,songs:songs.slice(0,LIMIT)}
}
export const find=(m:Memory,id:string)=>m.songs.find(s=>s.id===id)
/** Store or update a song and move it to the front. */
export const remember=(m:Memory,song:Saved):Memory=>({v:VERSION,songs:[song,...m.songs.filter(s=>s.id!==song.id)].slice(0,LIMIT)})
export const forget=(m:Memory,id:string):Memory=>({v:VERSION,songs:m.songs.filter(s=>s.id!==id)})

export function ago(then:number,now=Date.now()){
  const m=Math.round((now-then)/60000)
  if(m<1) return 'just now'
  if(m<60) return m+' min ago'
  const h=Math.round(m/60)
  if(h<24) return h+' h ago'
  const d=Math.round(h/24)
  if(d===1) return 'yesterday'
  return d<30?d+' days ago':new Date(then).toLocaleDateString()
}
