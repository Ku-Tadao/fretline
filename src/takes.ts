/** Recorded takes on disk: one mono WAV per take plus a takes.json index, under a size cap.
 * The disk is injected so tests run without Tauri; src/takes-ui.ts supplies the real one. */

export type Take={
  id:string
  song:string        // songKey() of the song it was played against
  title:string
  start:number       // song seconds at the first sample
  end:number         // song seconds at the last sample
  date:number        // ms since epoch
  speed:number       // playback speed while recording; one take second covers `speed` song seconds
  accuracy:number|null
  rate:number        // sample rate of the WAV
  bytes:number
}
export type NewTake=Omit<Take,'id'|'bytes'|'date'>&{date?:number}
export type Disk={
  list():Promise<{name:string;size:number}[]>
  read(name:string):Promise<Uint8Array>
  write(name:string,data:Uint8Array):Promise<void>
  remove(name:string):Promise<void>
}

export const TAKE_CAP=1024**3 // 1 GiB: about three hours of 48 kHz mono. Oldest takes go first.
const INDEX='takes.json'
const wavName=(id:string)=>id+'.wav'

export const songKey=(title:string,duration:number)=>title.trim().toLowerCase()+'|'+duration.toFixed(1)

/** Song time of take sample n. The inverse is used to cut the take from the input tape. */
export const songTimeAt=(take:Pick<Take,'start'|'speed'|'rate'>,sample:number)=>take.start+sample/take.rate*take.speed

export class TakeStore{
  private queue:Promise<unknown>=Promise.resolve()
  constructor(private disk:Disk,public cap=TAKE_CAP){}

  /** One operation at a time, so an add never races a cleanup of the same files. */
  private serial<T>(op:()=>Promise<T>):Promise<T>{
    const run=this.queue.then(op)
    this.queue=run.catch(()=>{})
    return run
  }

  private async load(){
    const files=await this.disk.list()
    const sizes=new Map(files.map(f=>[f.name,f.size]))
    let list:Take[]=[]
    if(sizes.has(INDEX)){
      try{ list=JSON.parse(new TextDecoder().decode(await this.disk.read(INDEX))) }
      catch{ list=[] } // A damaged index loses the metadata; the orphan WAVs are removed below.
      if(!Array.isArray(list)) list=[]
    }
    list=list.filter(t=>sizes.has(wavName(t.id)))
    for(const t of list) t.bytes=sizes.get(wavName(t.id))!
    const known=new Set(list.map(t=>wavName(t.id)))
    for(const f of files) if(f.name.endsWith('.wav')&&!known.has(f.name)) await this.disk.remove(f.name)
    return list
  }
  private save(list:Take[]){
    return this.disk.write(INDEX,new TextEncoder().encode(JSON.stringify(list)))
  }

  /** Newest first. */
  list(song?:string){
    return this.serial(async()=>(await this.load()).filter(t=>!song||t.song===song).sort((a,b)=>b.date-a.date))
  }
  usage(){
    return this.serial(async()=>(await this.load()).reduce((s,t)=>s+t.bytes,0))
  }
  /** Keep a take. When the cap is reached the oldest takes (of any song) are deleted and returned. */
  add(meta:NewTake,wav:Uint8Array){
    return this.serial(async()=>{
      if(wav.length>this.cap) throw Error('This take is larger than the take storage limit.')
      const list=(await this.load()).sort((a,b)=>a.date-b.date)
      const date=meta.date??Date.now()
      let id='t'+date.toString(36)
      while(list.some(t=>t.id===id)) id+='-'+Math.floor(Math.random()*36**4).toString(36)
      const take:Take={...meta,id,date,bytes:wav.length}
      const evicted:Take[]=[]
      let used=list.reduce((s,t)=>s+t.bytes,0)
      while(list.length&&used+wav.length>this.cap){
        const old=list.shift()!
        evicted.push(old)
        used-=old.bytes
      }
      await this.disk.write(wavName(id),wav)
      await this.save([...list,take])
      for(const t of evicted) await this.disk.remove(wavName(t.id))
      return {take,evicted}
    })
  }
  audio(id:string){
    return this.disk.read(wavName(id))
  }
  /** Delete takes by id. The index is written first, so a failed file delete leaves only an orphan to clean up. */
  remove(...ids:string[]){
    return this.serial(async()=>{
      const list=await this.load()
      await this.save(list.filter(t=>!ids.includes(t.id)))
      for(const id of ids) await this.disk.remove(wavName(id))
    })
  }
}

/** 16-bit mono PCM WAV. */
export function encodeWav(pcm:Int16Array,rate:number):Uint8Array{
  const out=new Uint8Array(44+pcm.length*2),view=new DataView(out.buffer)
  const text=(at:number,s:string)=>{for(let i=0;i<s.length;i++)out[at+i]=s.charCodeAt(i)}
  text(0,'RIFF');view.setUint32(4,36+pcm.length*2,true);text(8,'WAVE')
  text(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true)
  view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true)
  text(36,'data');view.setUint32(40,pcm.length*2,true)
  for(let i=0;i<pcm.length;i++) view.setInt16(44+i*2,pcm[i],true)
  return out
}

/** Median of (song time − detector time × speed) over a pass: the clock that maps tape samples to the song. */
export function fitClock(pairs:readonly number[]){
  const s=[...pairs].sort((a,b)=>a-b)
  return s.length?s[Math.floor(s.length/2)]:NaN
}

/** Which tape samples [first,last) hold song time from..to, clipped to what the ring still holds.
 * `pairs` are song time − detector seconds × speed, one per input event (the scorer's own strike times). */
export function cut(pairs:readonly number[],speed:number,rate:number,from:number,to:number,written:number,ring:number){
  const clock=fitClock(pairs)
  const at=(song:number)=>Math.round((song-clock)/speed*rate)
  const first=Math.max(at(from),0,written-ring)
  const last=Math.min(at(to),written)
  return {first,last,start:clock+first/rate*speed,end:clock+last/rate*speed}
}
