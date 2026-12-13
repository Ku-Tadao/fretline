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

type Attack={i:number;at:number;notes:{p:Pluck;until:number}[];maxEnd:number;chord?:string}
type Mark={at:number;bar?:number}
export type HighwayMap={attacks:Attack[];grid:Mark[];hands:Hand[];views:View[]}
export type VisibleAttack={
  i:number;at:number;dt:number;turn:number;chord?:string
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
    attacks.push({i,at,notes,maxEnd:at,chord:ev.chord})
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
  const hands=handPositions(attacks)
  return {attacks,grid,hands,views:neckViews(hands)}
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
      if(sounding.length) attacks.push({i,at,dt,notes:sounding,turn,chord:map.attacks[j].chord})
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

/** A short, smooth stage-light pulse at mapped beats. Ignore beats before A
 * on a loop, and suppress the pulse during empty pre-roll. */
export function beatLight(map:HighwayMap,c:WindowClock){
  if(c.speed<=0)return 0
  const i=indexAt(map.grid,c.position,b=>b.at)
  const beat=map.grid[i]
  if(!beat||c.loop&&c.b-c.a>=.08&&beat.at<c.a)return 0
  const elapsed=(c.position-beat.at)/c.speed
  return Math.max(0,1-elapsed/.34)**2*(beat.bar===undefined ? .6:1)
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

// ---- Neck layout: left to right is the guitar neck, time is depth. ----

const EVEN=.35
/** Position of fret wire n in fret units (nut 0, wire 24 at 24). True 12-TET
 * spacing, where wire n sits at 1-2^(-n/12) of the scale, is blended with even
 * spacing so the frets near the body stay wide enough to read. */
export const fretX=(n:number)=>(1-EVEN)*32*(1-2**(-n/12))+EVEN*n
/** Centre of the space where fret f is pressed, between wires f-1 and f. */
export const fretMid=(f:number)=>(fretX(Math.max(0,f-1))+fretX(Math.max(1,f)))/2
export const inlay=(f:number)=>[3,5,7,9].includes(f%12)?1:f>0&&f%12===0?2:0

/** A hand position: fretted notes from `at` on fall between frets lo and hi. */
export type Hand={at:number;lo:number;hi:number}
/** One camera target: frets lo..hi are in view from `at`. The move towards it
 * starts at `start` (`step` with reduced motion), both in audio seconds. */
export type View={at:number;lo:number;hi:number;start:number;step:number}
const REACH=4      // frets beyond the index finger reachable without a shift
const HOLD=1.5     // seconds of upcoming positions the camera keeps in view
const LEAD=.45     // the camera arrives this long before the shift
const MOVE=.6      // longest camera move, in audio seconds

/** Open strings never move the hand. A note outside a five-fret stretch of
 * the current position starts a new one, four frets wide from the lowest. */
export function handPositions(attacks:{at:number;notes:{p:Pluck}[]}[]):Hand[]{
  const out:Hand[]=[]
  for(const a of attacks){
    let lo=Infinity,hi=-Infinity
    for(const {p} of a.notes)if(p.fret>0){lo=Math.min(lo,p.fret);hi=Math.max(hi,p.fret)}
    if(lo>hi)continue
    const cur=out.at(-1)
    if(cur&&lo>=cur.hi-REACH&&hi<=cur.lo+REACH){
      cur.lo=Math.min(cur.lo,lo);cur.hi=Math.max(cur.hi,hi)
    }else out.push({at:a.at,lo,hi:Math.max(hi,lo+REACH-1)})
  }
  return out
}

/** Keep the next HOLD seconds of hand positions in view, with a fret of margin
 * and at least seven frets wide. A target inside the current view that is only
 * a little narrower keeps the camera still, so it does not breathe. */
export function neckViews(hands:Hand[]):View[]{
  const out:View[]=[]
  let k=0
  for(let j=0;j<hands.length;j++){
    let lo=hands[j].lo,hi=hands[j].hi
    k=Math.max(k,j)
    while(k+1<hands.length&&hands[k+1].at<hands[j].at+HOLD)k++
    for(let m=j+1;m<=k;m++){lo=Math.min(lo,hands[m].lo);hi=Math.max(hi,hands[m].hi)}
    let a=lo-2,b=hi+1
    const grow=Math.max(0,7-(b-a))
    a-=grow/2;b+=grow/2
    if(a<0){b-=a;a=0}
    const cur=out.at(-1),at=hands[j].at
    if(cur&&a>=cur.lo&&b<=cur.hi&&cur.hi-cur.lo-(b-a)<=4)continue
    const gap=cur?at-cur.at:MOVE
    out.push({at,lo:a,hi:b,start:at-LEAD-Math.min(MOVE,gap),step:at-LEAD})
  }
  return out
}

const ease=(x:number)=>x*x*(3-2*x)
/** The fret window at audio time t, a pure function of the clock: seeking
 * jumps straight to the right view and pausing freezes it. Each move ends
 * before the next starts. Reduced motion steps instead of easing. */
export function neckView(views:View[],t:number,reduced=false){
  if(!views.length)return {lo:0,hi:7}
  const k=indexAt(views,t,v=>reduced?v.step:v.start)
  if(k<0)return {lo:views[0].lo,hi:views[0].hi}
  const to=views[k],from=views[k-1]
  const p=reduced||!from?1:ease(clamp((t-to.start)/(to.step-to.start),0,1))
  return {lo:from?from.lo+(to.lo-from.lo)*p:to.lo,hi:from?from.hi+(to.hi-from.hi)*p:to.hi}
}

/** Hand positions overlapping the next `seconds` of wall time. */
export function visibleHands(map:HighwayMap,c:WindowClock,seconds:number){
  const end=Math.min(c.loop&&c.b-c.a>=.08?c.b:c.duration,c.position+seconds*c.speed)
  const out:{lo:number;hi:number;from:number;to:number;shift:boolean}[]=[]
  for(let j=Math.max(0,indexAt(map.hands,c.position,h=>h.at));j<map.hands.length;j++){
    const h=map.hands[j],next=map.hands[j+1]?.at??Infinity
    if(h.at>=end)break
    if(next<=c.position)continue
    out.push({lo:h.lo,hi:h.hi,from:Math.max(0,(h.at-c.position)/c.speed),
      to:Math.min(seconds,(Math.min(next,end)-c.position)/c.speed),shift:j>0&&h.at>c.position})
  }
  return out
}

/** Pinhole camera for the neck. x is the neck (fret units), h the height of
 * a string row on the board face (0 floor, 1 top), z time (0 strike, 1 far). */
export function neckCamera(width:number,height:number,count:number,view:{lo:number;hi:number},mirror=false,lefty=false){
  // A shallower vanishing point keeps stacked strings legible at distance.
  const depth=1.65
  const board=clamp(height*.3,80,230)
  const ground=height-clamp(height*.1,34,64)
  const far=board/(1+depth)+clamp(height*.09,49,94)
  const horizon=(far*(1+depth)-ground)/depth
  const usable=width*.78
  const u0=fretX(view.lo),u1=fretX(view.hi)
  const unit=usable/Math.max(1,u1-u0),mid=(u0+u1)/2
  const centre=width/2+(lefty?-1:1)*width*.025
  const dir=lefty?-1:1
  // String 1 is on top, as in tablature; Mirror puts the low string on top.
  const row=(s:number)=>1-((mirror?count-s:s-1)+.5)/count
  const project=(z:number)=>{
    const scale=1/(1+depth*z)
    const floor=horizon+(ground-horizon)*scale
    return {scale,floor,
      x:(u:number)=>centre+dir*(u-mid)*unit*scale,
      y:(h:number)=>floor-h*board*scale}
  }
  return {width,height,count,board,ground,far,centre,unit,view,mirror,lefty,row,project,
    rowHeight:board/count}
}
export type NeckCamera=ReturnType<typeof neckCamera>
