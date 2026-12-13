import { indexAt, RATE, type Bar } from './music'
import { $, active, input } from './ui'
import type { Studio } from './studio'

/** kind 0: beat one, 1: other beats, 2: count-in beats after the first. */
export type Click = {time:number; kind:0|1|2}
/** One bar in recording seconds, for the count-in. */
export type Measure = {length:number; beats:number}
export type Grid = {
  beats(from:number,to:number):Click[]
  bar(at:number):Measure|null
}
/** One playback run on the transport's unwrapped input clock: an optional count-in
 * (a muted pre-roll) before origin, music to b, then per loop pass a count-in and a..b. */
export type Run = {origin:number; lead:Measure|null; end:number; loop:boolean; a:number; b:number; loopLead:Measure|null}

/** Beat clicks with score time in [from,to). Beats split each bar evenly, so 7/8 clicks seven eighths. */
export function beats(bars:Bar[], from:number, to:number):Click[] {
  const out:Click[]=[]
  for(let i=Math.max(0,indexAt(bars,from,b=>b.start));i<bars.length&&bars[i].start<to;i++){
    // ponytail: assumes one tempo per bar; a mid-bar tempo change shifts the inner beats slightly.
    const b=bars[i],step=(b.end-b.start)/b.beats
    for(let k=0;k<b.beats;k++){
      const time=b.start+k*step
      if(time>=from&&time<to) out.push({time,kind:k?1:0})
    }
  }
  return out
}

/** The beat grid in recording time, through the alignment map. */
export function grid(bars:()=>Bar[], toScore:(t:number)=>number, toAudio:(t:number)=>number):Grid {
  return {
    beats(from,to){
      const pad=1e-6
      return beats(bars(),toScore(from)-pad,toScore(to)+pad).map(c=>({time:toAudio(c.time),kind:c.kind})).filter(c=>c.time>=from&&c.time<to)
    },
    bar(at){
      const list=bars(),b=list[Math.max(0,indexAt(list,toScore(at)+1e-6,x=>x.start))]
      return b?{length:toAudio(b.end)-toAudio(b.start),beats:b.beats}:null
    }
  }
}

/** Every click whose unwrapped input time lies in [v1,v2). */
export function clicks(run:Run, v1:number, v2:number, beatsAt:((from:number,to:number)=>Click[])|null):Click[] {
  const out:Click[]=[]
  const count=(m:Measure|null,start:number)=>{
    if(m) for(let k=0;k<m.beats;k++){
      const time=start+k*m.length/m.beats
      if(time>=v1&&time<v2) out.push({time,kind:k?2:0})
    }
  }
  const music=(from:number,to:number,shift:number)=>{
    const lo=Math.max(from,v1-shift),hi=Math.min(to,v2-shift)
    if(beatsAt&&lo<hi) for(const c of beatsAt(lo,hi)) out.push({time:c.time+shift,kind:c.kind})
  }
  if(run.lead) count(run.lead,run.origin-run.lead.length)
  music(run.origin,run.loop?run.b:run.end,0)
  if(run.loop){
    const pre=run.loopLead?.length||0,cycle=run.b-run.a+pre
    for(let k=Math.max(0,Math.floor((v1-run.b)/cycle));run.b+k*cycle<v2;k++){
      const base=run.b+k*cycle
      count(run.loopLead,base)
      music(run.a,run.b,base+pre-run.a)
    }
  }
  return out
}

/** Short synthesized blips: a bright accent, a softer beat and a lower wood tone for the count-in. */
export function sound(kind:0|1|2):Float32Array {
  const [hz,gain,decay]=([[1760,1,0.018],[1175,0.6,0.014],[880,0.85,0.022]] as const)[kind]
  const out=new Float32Array(Math.round(RATE*0.12))
  for(let i=0;i<out.length;i++){
    const t=i/RATE,env=Math.min(1,t/0.0008)*Math.exp(-t/decay)
    out[i]=gain*env*(Math.sin(2*Math.PI*hz*t)+0.35*Math.sin(4*Math.PI*hz*t))/1.35
  }
  return out
}

const store={
  get:(k:string,d:string)=>localStorage.getItem('fretline.'+k)??d,
  set:(k:string,v:string)=>localStorage.setItem('fretline.'+k,v)
}
/** Transport buttons: metronome, count-in and click volume. */
export function setupClick(app:Studio){
  const a=app.audio
  a.grid=grid(()=>app.bars,t=>app.toScore(t),t=>app.toAudio(t))
  a.metronome=store.get('metronome','0')==='1'
  a.countIn=store.get('countIn','0')==='1'
  a.setClickVolume(+store.get('clickVolume','0.6'))
  const show=()=>{
    active('metro',a.metronome);active('countIn',a.countIn)
    input('clickVolume').value=String(Math.round(a.clickVolume*100))
  }
  $('metro').onclick=()=>{a.setClicks({metronome:!a.metronome});store.set('metronome',a.metronome?'1':'0');show()}
  $('countIn').onclick=()=>{a.setClicks({countIn:!a.countIn});store.set('countIn',a.countIn?'1':'0');show()}
  input('clickVolume').oninput=()=>{a.setClickVolume(+input('clickVolume').value/100);store.set('clickVolume',String(a.clickVolume))}
  show()
}
