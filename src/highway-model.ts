import { clamp, indexAt, type Bar, type Pluck, type Target } from './music'
import type { Transport } from './audio'

/** Geometry is in CSS pixels. z = 0 is the bridge; z = 1 is the far end of
 * the visible neck. A pinhole camera projects strings and time together. */
export function camera(width:number,height:number,count:number,mirror=false) {
  const centre=width/2
  const spread=Math.min(width*.82,Math.max(4,count)*167,height*2.35)
  const bridge=height-clamp(height*.15,57,92)
  const far=clamp(height*.17,42,110)
  const depth=2.15
  const project=(z:number)=>{
    const scale=1/(1+depth*z)
    const y=bridge-(bridge-far)*(1+depth)*z*scale
    const lane=spread/count*scale
    const x=(string:number)=>centre+(mirror?1:-1)*(string-(count+1)/2)*lane
    return {y,lane,scale,x,left:centre-spread*scale/2,right:centre+spread*scale/2}
  }
  return {width,height,count,centre,spread,bridge,far,project}
}
export type Camera=ReturnType<typeof camera>

export function playable(p:Pluck,count:number) {
  return Number.isInteger(p.string)&&p.string>=1&&p.string<=count&&Number.isInteger(p.fret)&&p.fret>=0
}

/** Never leave the player waiting for a target the view cannot show. */
export function fullyFretted(events:Target[],count:number) {
  return count>0&&events.length>0&&events.every(e=>
    e.plucks.length>0&&e.plucks.every(p=>playable(p,count)))
}

type Attack={i:number;at:number;notes:{p:Pluck;until:number}[];maxEnd:number}
type Mark={at:number;bar?:number}
export type HighwayMap={attacks:Attack[];grid:Mark[]}
export type VisibleAttack={
  i:number;at:number;dt:number;turn:number
  notes:{p:Pluck;end:number}[]
}
export type Guide={dt:number;bar?:number;loop?:boolean}
export type WindowClock=Pick<Transport,'position'|'speed'|'duration'|'loop'|'a'|'b'>

/** Store target indices unchanged for linking score judgements. Project each
 * release separately: the sync slope may change halfway through a sustain. */
export function mapHighway(events:Target[],bars:Bar[],count:number,toAudio:(t:number)=>number):HighwayMap {
  const attacks:Attack[]=[],grid:Mark[]=[]
  const previous=new Map<number,{until:number}>()
  events.forEach((ev,i)=>{
    const notes=ev.plucks.filter(p=>playable(p,count)).map(p=>({p,until:toAudio(p.start+p.dur)}))
    if(!notes.length) return
    const at=toAudio(ev.time)
    // A physical string cannot ring two frets at once. Trim the display
    // tail at its next attack without changing the source score or scorer.
    for(const n of notes){
      const last=previous.get(n.p.string)
      if(last)last.until=Math.min(last.until,at)
      previous.set(n.p.string,n)
    }
    attacks.push({i,at,notes,maxEnd:at})
  })
  let maxEnd=-Infinity
  for(const a of attacks){
    for(const n of a.notes)maxEnd=Math.max(maxEnd,a.at,n.until)
    a.maxEnd=maxEnd
  }
  for(const b of bars){
    const beats=clamp(b.beats,1,32)
    for(let i=0;i<beats;i++){
      grid.push({at:toAudio(b.start+i*(b.end-b.start)/beats),bar:i===0?b.no+1:undefined})
    }
  }
  return {attacks,grid}
}

/** Read the audio clock, not the frame count. Look-ahead is real time; at
 * half speed you see half as much music at once. Each pass is [A,B), so a
 * long tail is cut at B and the first notes of the next pass can be read
 * before the wrap. A seek into a ringing note retains its remaining ribbon. */
export function visible(map:HighwayMap,c:WindowClock,seconds:number) {
  const attacks:VisibleAttack[]=[],grid:Guide[]=[]
  const {speed,duration}=c
  const loop=c.loop&&c.b-c.a>=.08,lo=loop?c.a:0,hi=loop?c.b:duration
  let from=c.position,offset=0
  if(hi<=lo||speed<=0||!Number.isFinite(from)) return {attacks,grid}
  for(let turn=0;offset<seconds;turn++) {
    const until=Math.min(hi,from+(seconds-offset)*speed)
    const wall=(t:number)=>offset+(t-from)/speed
    if(turn) grid.push({dt:offset,loop:true})
    // Prefix maximum end is monotone, even if a held bass outlives many treble notes.
    const first=indexAt(map.attacks,from,v=>v.maxEnd)+1
    for(let j=first;j<map.attacks.length;j++) {
      const {at,i,notes}=map.attacks[j]
      if(at>=until) break
      if(at<lo) continue
      const dt=wall(at)
      const sounding=notes.filter(n=>n.until>from)
        .map(n=>({p:n.p,end:Math.min(seconds,wall(Math.min(hi,n.until)))}))
      if(sounding.length) attacks.push({i,at,dt,notes:sounding,turn})
    }
    for(let j=indexAt(map.grid,from-1e-6,v=>v.at)+1;j<map.grid.length;j++) {
      const {at,bar}=map.grid[j]
      if(at>=until) break
      if(at>=from) grid.push({dt:wall(at),bar})
    }
    if(!loop||until<hi) break
    offset+=Math.max(0,hi-from)/speed
    from=lo
  }
  return {attacks,grid}
}

/** Keyboard navigation respects the active loop. */
export function stepTarget(map:HighwayMap,c:WindowClock,direction:-1|1) {
  const list=map.attacks,lo=c.loop?c.a:0,hi=c.loop?c.b:c.duration
  const i=direction===1?indexAt(list,c.position+.005,v=>v.at)+1:indexAt(list,c.position-.005,v=>v.at)
  const next=list[i]?.at
  if(next>=lo&&next<hi) return next
  const wrap=direction===1?indexAt(list,lo-1e-6,v=>v.at)+1:indexAt(list,hi-1e-6,v=>v.at)
  const at=list[wrap]?.at
  return c.loop&&at>=lo&&at<hi?at:undefined
}
