import { RATE, MAX_SECONDS, clamp, type Stereo } from './music'

/** Which side of a recording or stem is heard. Left and Right play that side as mono to both ears. */
export type Route = 'stereo'|'left'|'right'
export type Channel = {data:Stereo; muted:boolean; solo:boolean; volume:number; route?:Route}
export type Mixer = Record<string,Channel>
export function channels(stems:Record<string,Stereo>, route:Route='stereo'):Mixer {
  return Object.fromEntries(Object.entries(stems).map(([name,data])=>[name,{data,muted:false,solo:false,volume:1,route}]))
}
/** Route without copying: both sides share the chosen channel's samples. */
export function routed(data:Stereo, route:Route='stereo'):Stereo {
  return route==='left'?[data[0],data[0]]:route==='right'?[data[1],data[1]]:data
}
export function mix(mixer:Mixer):Stereo {
  const list=Object.values(mixer)
  if (!list.length) throw Error('No parts to mix.')
  const frames=list[0].data[0].length
  const out:Stereo=[new Float32Array(frames),new Float32Array(frames)]
  const solo=list.some(c=>c.solo)
  for(const c of list) {
    if(solo?!c.solo:c.muted) continue
    const data=routed(c.data,c.route)
    for(let k=0;k<2;k++) {
      const dst=out[k], src=data[k]
      if(src.length!==frames) throw Error('Stem lengths do not match.')
      for(let i=0;i<frames;i++) dst[i]+=src[i]*c.volume
    }
  }
  return out
}
export function peaks(data:Stereo, bins=2400) {
  const values=new Float32Array(bins)
  let overall=0
  for(let i=0;i<data[0].length;i+=4) {
    const j=Math.floor(i*bins/data[0].length)
    const x=Math.max(Math.abs(data[0][i]),Math.abs(data[1][i]))
    if(x>values[j]) values[j]=x
    if(x>overall) overall=x
  }
  if(overall>0) for(let j=0;j<bins;j++) values[j]=Math.sqrt(values[j]/overall)
  return values
}

export class Transport {
  private ctx?:AudioContext
  private node?:StretchNode
  private main?:GainNode
  private gate?:GainNode
  private startAt=0
  private origin=0
  private epoch=0
  private init?:Promise<void>
  private loaded=false
  private pending:Stereo|null=null
  private serial:Promise<unknown>=Promise.resolve()
  private stopAt:number|null=null
  private clockRevision=0
  get loopClock(){return this.clockRevision}
  playing=false
  duration=0
  speed=1
  shift=0
  volume=0.68
  loop=false
  a=0
  b=0
  private wrap(s:number) {
    if(this.loop && this.b-this.a>=0.08 && s>=this.b) return this.a+(s-this.a)%(this.b-this.a)
    return s
  }
  get position() {
    if(!this.playing||!this.ctx) return this.origin
    const p=this.origin+Math.max(0,this.ctx.currentTime-this.startAt)*this.speed
    return clamp(this.wrap(Math.min(p,this.stopAt??Infinity)),0,this.duration)
  }
  /** Normalize before both the practice hooks and worklet start a new run. */
  get playbackStart(){
    const t=this.origin>=this.duration-0.004?0:this.origin
    return this.loop&&(t<this.a||t>=this.b)?this.a:t
  }
  /** Count full turns on the unwrapped audio clock, not on animation frames. */
  get loopTurn(){
    if(!this.playing||!this.ctx||!this.loop||this.b-this.a<0.08) return 0
    const elapsed=Math.max(0,this.ctx.currentTime-this.startAt)*this.speed
    return Math.max(0,Math.floor((this.origin+elapsed-this.a)/(this.b-this.a)))
  }
  /** Context time at which `origin` is heard; lets other sources start in step with a play(). */
  get started(){ return this.startAt }
  get reachedStop(){
    return this.stopAt!==null&&this.playing&&this.ctx!.currentTime>=this.startAt+(this.stopAt-this.origin)/this.speed
  }
  get context(){
    if(!this.ctx) this.ctx=new AudioContext({sampleRate:RATE,latencyHint:'interactive'})
    return this.ctx
  }
  async decode(file:Blob):Promise<Stereo>{
    if(file.size>350*1024*1024) throw Error('This file exceeds 350 MB. Please open a shorter excerpt.')
    let buf:AudioBuffer
    try { buf=await this.context.decodeAudioData(await file.arrayBuffer()) }
    catch { throw Error('Cannot decode this recording. Try a WAV, FLAC or MP3 audio file.') }
    if(!buf.length||buf.duration>MAX_SECONDS) throw Error('Choose a recording up to 15 minutes long.')
    if(buf.numberOfChannels>2) throw Error('Please use a mono or stereo recording.')
    return [buf.getChannelData(0),buf.getChannelData(buf.numberOfChannels-1)]
  }
  private async connect(){
    const ctx=this.context
    if(!ctx.audioWorklet) throw Error('AudioWorklet is unavailable. Install a current WebView2 runtime.')
    // One unconnected input: the 1.3.2 worklet reads inputList[0] while paused and throws without it.
    const node=await SignalsmithStretch(ctx,{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2]})
    this.main=ctx.createGain()
    this.main.gain.value=this.volume
    this.gate=ctx.createGain()
    node.connect(this.gate).connect(this.main).connect(ctx.destination)
    this.node=node
  }
  async ready(){
    const ctx=this.context
    if(ctx.state!=='running') await ctx.resume()
    if(!this.init) this.init=this.connect().catch(err=>{this.init=undefined;throw err})
    await this.init
    await this.flush()
  }
  private flush(){
    const op=this.serial.then(async()=>{
      if(!this.pending || !this.node) return
      const current=this.pending
      this.pending=null
      await this.node.dropBuffers()
      // One buffer only: signalsmith-stretch 1.3.2's worklet throws once playback crosses into a
      // second added buffer, and a thrown AudioWorklet stays silent for good. The worklet owns this
      // copy (transferred, not cloned); the mixer keeps the originals.
      const pair=current.map(x=>x.slice())
      await this.node.addBuffers(pair,pair.map(p=>p.buffer))
      this.loaded=true
    })
    this.serial=op.catch(()=>{})
    return op
  }
  setAudio(data:Stereo|null, keep=false){
    const p=this.position
    this.pause()
    this.pending=data
    this.loaded=false
    this.duration=data?data[0].length/RATE:0
    this.origin=keep?Math.min(p,this.duration):0
    if(!keep){ this.loop=false;this.a=0;this.b=this.duration }
    if(!data&&this.node) void this.node.dropBuffers()
  }
  setVolume(vol:number) {
    this.volume=clamp(vol,0,1)
    if(this.main) this.main.gain.setTargetAtTime(this.volume,this.context.currentTime,0.015)
  }
  private sync(){
    if(!this.node||!this.playing) return
    this.clockRevision++
    this.startAt=this.context.currentTime+0.018
    const gate=this.gate!.gain
    gate.cancelScheduledValues(this.context.currentTime)
    gate.setValueAtTime(1,this.context.currentTime)
    void this.node.schedule({
      active:true,input:this.origin,output:this.startAt,rate:this.speed,semitones:this.shift,
      loopStart:this.loop?this.a:0,loopEnd:this.loop?this.b:0
    })
    if(this.stopAt!==null){
      const t=this.startAt+Math.max(0,this.stopAt-this.origin)/this.speed
      gate.setValueAtTime(1,Math.max(this.startAt,t-0.006))
      gate.linearRampToValueAtTime(0,t)
    }
  }
  async play(until:number|null=null) {
    if(!this.duration) return
    const tag=++this.epoch
    await this.ready()
    if(!this.loaded||tag!==this.epoch) return
    this.origin=this.playbackStart
    this.stopAt=until
    this.playing=true
    this.sync()
  }
  pause(){
    this.epoch++
    if(this.playing){
      this.origin=this.position
      void this.node?.schedule({active:false,output:this.context.currentTime,input:this.origin})
      this.playing=false
    }
    this.stopAt=null
  }
  seek(seconds:number){
    this.origin=clamp(seconds,0,this.duration)
    this.stopAt=null
    this.sync()
  }
  update(params:Partial<Pick<Transport,'speed'|'shift'|'loop'|'a'|'b'>>,position=this.position) {
    this.origin=clamp(position,0,this.duration)
    Object.assign(this,params)
    if(this.loop&&this.b-this.a<0.08) this.loop=false
    if(this.loop&&(this.origin>=this.b||this.origin<this.a)) this.origin=this.a
    this.sync()
  }
}
