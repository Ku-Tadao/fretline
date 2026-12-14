import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { Stereo } from './music'
import { clamp } from './music'
import type { Studio } from './studio'
import type { Cost,Hardware } from './separator-advice'

type Action='download'|'align'|'split'|'draft'|'devices'|'listen'|'hardware'
type Progress = {type:'progress';message:string;fraction:number}
export type InputEvent = {type:'input'; level:number; midi:number|null; cents:number; onset:number|null; peaks:number[][]; dropped:number; time:number}
export type Connected = {type:'connected';sampleRate:number;driver:string;channels:number;latency:number}
export type Separator = {id:string;label:string;about:string;licence:string;stems:string[];rating:{bass?:number;guitar?:number};cost:Cost}
export type Features = {ready:boolean;stems:boolean;asio:boolean;separators:Separator[];defaultSeparator:string;ratingSource:string;costMeasured:string}
let counter=0
export const features=()=>invoke<Features>('capabilities')

const SEPARATOR='fretline.separator',PROCESSOR='fretline.processor'
export const saveSeparator=(id:string)=>localStorage.setItem(SEPARATOR,id)
export const savedSeparator=()=>localStorage.getItem(SEPARATOR)
/** 'auto' uses the GPU when DirectML has one. */
export const processor=()=>localStorage.getItem(PROCESSOR)==='cpu'?'cpu':'auto'
export const saveProcessor=(p:string)=>localStorage.setItem(PROCESSOR,p)
/** The saved stem model if it is installed and has the stem needed, else the default, else any that has it. */
export function pickSeparator(info:Features,need?:string){
  const usable=info.separators.filter(m=>!need||m.stems.includes(need))
  const saved=localStorage.getItem(SEPARATOR)
  return usable.find(m=>m.id===saved)??usable.find(m=>m.id===info.defaultSeparator)??usable[0]
}

let probe:Promise<Hardware>|undefined
/** This PC's RAM and DirectML GPU, asked once per session. */
export const hardware=()=>probe??=job<Hardware>('hardware',{},new AbortController().signal,()=>{})
  .catch(e=>{probe=undefined;throw e})

export async function job<T>(action:Action,options:object,signal:AbortSignal,
    event:(data:Progress|InputEvent|Connected)=>void):Promise<T>{
  const id=++counter
  signal.throwIfAborted()
  const off=await listen<{id:number;payload:Progress|InputEvent|Connected}>('worker',msg=>{
    if(msg.payload.id===id&&!signal.aborted) event(msg.payload.payload)
  })
  const cancel=()=>void invoke('cancel_job',{id})
  try{
    signal.throwIfAborted()
    signal.addEventListener('abort',cancel,{once:true})
    const result=await invoke<T>('run_job',{action,options,id})
    signal.throwIfAborted()
    return result
  }finally{
    signal.removeEventListener('abort',cancel)
    off()
  }
}

export async function analyze<T>(app:Studio,action:Action,data:Stereo,options:object,signal:AbortSignal):Promise<T>{
  await pushAudio(app,data,signal)
  return job<T>(action,options,signal,e=>{
    if(e.type==='progress') app.progress(e.message,0.05+e.fraction*(action==='split'?0.8:0.95))
  })
}

/** Copy PCM into the worker's private job folder (the only way audio reaches Python). */
export async function pushAudio(app:Studio|null,data:Stereo,signal:AbortSignal){
  await invoke('begin_audio')
  const [l,r]=data
  const size=512*1024
  for(let first=0;first<l.length;first+=size){
    signal.throwIfAborted()
    const frames=Math.min(size,l.length-first)
    const pcm=new Int16Array(frames*2)
    for(let i=0;i<frames;i++){
      pcm[i*2]=clamp(Math.round(l[first+i]*32768),-32768,32767)
      pcm[i*2+1]=clamp(Math.round(r[first+i]*32768),-32768,32767)
    }
    await invoke('push_audio',new Uint8Array(pcm.buffer))
    app?.progress('Preparing local audio…',0.05*(first+frames)/l.length)
  }
}

export async function receiveStem(stem:number,frames:number,signal:AbortSignal):Promise<Stereo>{
  const left=new Float32Array(frames),right=new Float32Array(frames)
  for(let start=0;start<frames;){
    signal.throwIfAborted()
    const raw=await invoke<ArrayBuffer>('read_stem',{stem,offset:start*4})
    const view=new Int16Array(raw)
    if(view.length%2||!view.length||start+view.length/2>frames) throw Error('A separated track was incomplete. Please retry.')
    for(let i=0;i<view.length;i+=2){
      left[start]=view[i]/32768;right[start]=view[i+1]/32768;start++
    }
  }
  return [left,right]
}


/** Interleaved worker PCM as a portable recording for the local library. */
export async function receiveWav(stem:number,frames:number,signal:AbortSignal){
  const header=new DataView(new ArrayBuffer(44))
  const tag=(i:number,t:string)=>[...t].forEach((ch,k)=>header.setUint8(i+k,ch.charCodeAt(0)))
  tag(0,'RIFF');tag(8,'WAVEfmt ');tag(36,'data')
  for(const [i,n] of [[4,36+frames*4],[16,16],[24,44100],[28,176400],[40,frames*4]])header.setUint32(i,n,true)
  for(const [i,n] of [[20,1],[22,2],[32,4],[34,16]])header.setUint16(i,n,true)
  const parts:BlobPart[]=[header]
  for(let offset=0;offset<frames*4;){
    signal.throwIfAborted()
    const block=await invoke<ArrayBuffer>('read_stem',{stem,offset})
    if(!block.byteLength||offset+block.byteLength>frames*4)throw Error('Incomplete audio. Try again.')
    parts.push(block)
    offset+=block.byteLength
  }
  return new File(parts,'Recording.wav',{type:'audio/wav'})
}
