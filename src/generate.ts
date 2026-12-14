import { channels } from './audio'
import { makeDraft, type DraftInfo } from './draft-data'
import { TUNINGS, type Stereo } from './music'
import { analyze, features, job, pickSeparator, processor, pushAudio, receiveWav } from './native'
import type { Song, Studio } from './studio'

export type Instrument='guitar'|'bass'
export type Recording={audio:File;stem:File;kind:Instrument;thumb:string}
type Download={frames:number;title:string;artist:string;thumb:string}

export function videoId(link:string){
  let url:URL
  try{ url=new URL(link.trim()) }catch{return}
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.port)return
  const host=url.hostname.replace(/^(www|m|music)\./,'')
  const [,type,key]=url.pathname.split('/')
  const id=host==='youtu.be'?type:host==='youtube.com'?type==='watch'?url.searchParams.get('v'):
    ['shorts','embed','live'].includes(type)?key:null:null
  if(id&&/^[\w-]{11}$/.test(id))return id
}

/** Keeping the residual as a backing channel makes both faders independent:
 * when both are at unity their sum is the original recording. */
export function practiceMix(data:Stereo,part:Stereo,kind:Instrument){
  const backing:Stereo=[data[0].slice(),data[1].slice()]
  for(let ch=0;ch<2;ch++){
    if(data[ch].length!==part[ch].length)throw Error('The saved stem has a different duration.')
    for(let i=0;i<backing[ch].length;i++)backing[ch][i]-=part[ch][i]
  }
  return channels({Backing:backing,[kind==='bass'?'Bass':'Guitar']:part})
}

export function arrange(info:DraftInfo){
  const draft=makeDraft(info,TUNINGS[info.kind==='bass'?'4-string bass':'Standard guitar'])
  if(!draft.notes.some(n=>n.string>0))throw Error('No notes fit the selected instrument. Try another part.')
  return draft
}

export async function generate(app:Studio,source:string|File,kind:Instrument,step:(i:number)=>void){
  return app.task('Preparing audio…',async signal=>{
    const support=await features()
    const separator=pickSeparator(support,kind==='bass'?'Bass':'Guitar')
    if(!separator)throw Error('Instrument isolation needs a stem model with a '+kind+' stem. Run setup with -Stems.')
    let audio:File,title:string,artist='',thumb=''
    if(typeof source==='string'){
      const video=videoId(source)
      if(!video)throw Error('Paste a link to one YouTube video.')
      const result=await job<Download>('download',{video},signal,e=>{
        if(e.type==='progress')app.progress(e.message,e.fraction)
      })
      title=result.title;artist=result.artist;thumb=result.thumb
      audio=await receiveWav(0,result.frames,signal)
    }else{
      audio=source;title=audio.name.replace(/\.[^.]+$/,'')
    }
    const data=await app.audio.decode(audio)
    step(1)
    await pushAudio(app,data,signal)
    const result=await job<{names:string[];frames:number}>('split',{processor:processor(),model:separator.id},signal,e=>{
      if(e.type==='progress')app.progress(e.message,e.fraction)
    })
    const stem=await receiveWav(result.names.indexOf(kind==='bass'?'Bass':'Guitar'),result.frames,signal)
    const part=await app.audio.decode(stem)
    step(2)
    const info=await analyze<DraftInfo>(app,'draft',part,{kind,channel:'mid',polyphonic:kind==='guitar'},signal)
    step(3)
    app.progress('Mapping finger positions…',.85)
    const draft=arrange(info)
    const mixer=practiceMix(data,part,kind)
    signal.throwIfAborted()
    return {title,artist,data,draft,mixer,audio,generated:{audio,stem,kind,thumb},
      id:crypto.randomUUID(),track:0,soloGuide:false,anchors:[],nudge:0,useDraft:true} satisfies Song
  })
}
