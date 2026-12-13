/** Score-informed hit checking: is the expected note or chord present, and when was it struck?
 * Pure functions, no DOM, so tests can feed recorded detector output straight in. */
export type Reading={midi:number|null;cents:number;peaks:number[][]}
export type Judgement='perfect'|'good'|'miss'
export type Expect={time:number;pitches:number[]}

// Starting windows from the research (README step 4). Real seconds, slightly late-tolerant
// because low bass pitch takes ~85 ms to confirm.
export const WINDOW={perfect:0.045,early:-0.08,late:0.12,confirm:0.18}
export const TOLERANCE=0.4 // semitones (40 cents)

export function matches(r:Reading,pitches:number[],shift=0):boolean{
  const want=pitches.map(p=>p+shift)
  if(want.length===1){
    const p=want[0]
    if(r.midi!==null) return Math.abs(r.midi+r.cents/100-p)<=TOLERANCE
    const strongest=r.peaks[0]
    return !!strongest&&Math.abs(strongest[0]-p)<=TOLERANCE&&
      !r.peaks.some(([m,s])=>s>0.5&&Math.abs(m-(p-12))<=TOLERANCE)
  }
  // Chords: most expected notes present (loose, like Rocksmith/Yousician), little unexplained energy.
  const near=(m:number,p:number)=>Math.abs(m-p)<=0.45
  const present=want.filter(p=>r.peaks.some(([m,s])=>s>=0.08&&(near(m,p)||near(m,p+12))))
  const need=Math.max(2,Math.ceil(want.length*0.6))
  if(present.length<Math.min(need,want.length)) return false
  let total=0,stray=0
  for(const [m,s] of r.peaks){
    total+=s
    if(!want.some(p=>[0,12,19,24].some(h=>near(m,p+h)))) stray+=s
  }
  return total>0&&stray/total<0.5
}

export function grade(dt:number):Judgement|null{
  if(dt<WINDOW.early||dt>WINDOW.late) return null
  return Math.abs(dt)<=WINDOW.perfect?'perfect':'good'
}

/** Tracks one play-through. Times are on the song clock; `speed` converts to real seconds. */
export class Scorer{
  results=new Map<number,{judgement:Judgement;dt:number}>()
  private pending:{time:number;expires:number}[]=[]
  constructor(public targets:Expect[],public from=0,public until=Infinity){}
  /** Alignment can stretch a bar unevenly. Window widths stay in real seconds,
   * so transform the targets once, never transform a player's timing error. */
  static forRecording(events:Expect[],toAudio:(t:number)=>number,from:number,until:number){
    return new Scorer(events.map(e=>({time:toAudio(e.time),pitches:e.pitches})),from,until)
  }
  /** An interval is half open. A note at B belongs to the next phrase. */
  finish(){
    this.pending=[]
    return this.expire(Infinity,1)
  }
  onset(time:number,speed:number){
    this.pending.push({time,expires:time+WINDOW.confirm*speed})
  }
  reading(now:number,r:Reading,speed:number,shift=0):{index:number;judgement:Judgement;dt:number}|null{
    this.pending=this.pending.filter(p=>p.expires>=now)
    for(const p of this.pending){
      let best=-1,bestDt=0
      for(let i=0;i<this.targets.length;i++){
        const t=this.targets[i]
        if(t.time>=this.until) break
        if(t.time<this.from||this.results.has(i)) continue
        const dt=(p.time-t.time)/speed
        if(dt<WINDOW.early) break
        if(grade(dt)&&(best<0||Math.abs(dt)<Math.abs(bestDt))&&matches(r,t.pitches,shift)){best=i;bestDt=dt}
      }
      if(best>=0){
        const judgement=grade(bestDt)!
        this.results.set(best,{judgement,dt:bestDt})
        this.pending.splice(this.pending.indexOf(p),1)
        return {index:best,judgement,dt:bestDt}
      }
    }
    return null
  }
  /** Mark targets whose window has passed as missed. Returns the newly missed indexes. */
  expire(now:number,speed:number):number[]{
    const missed:number[]=[]
    for(let i=0;i<this.targets.length;i++){
      const t=this.targets[i]
      if(t.time>=this.until) break
      if(t.time<this.from||this.results.has(i)) continue
      if(t.time+(WINDOW.late+WINDOW.confirm)*speed>=now) break
      this.results.set(i,{judgement:'miss',dt:0})
      missed.push(i)
    }
    return missed
  }
  /** Judged notes per bar, for finding the bars to practise. `starts` are bar start times, ascending. */
  bars(starts:number[]){
    const out=new Map<number,{bar:number;total:number;hit:number}>()
    for(const [i,r] of this.results){
      let b=0
      while(b+1<starts.length&&starts[b+1]<=this.targets[i].time+0.001) b++
      const e=out.get(b)||{bar:b,total:0,hit:0}
      e.total++
      if(r.judgement!=='miss') e.hit++
      out.set(b,e)
    }
    return [...out.values()].sort((a,b)=>a.bar-b.bar)
  }
  stats(){
    const v=[...this.results.values()]
    const count=(j:Judgement)=>v.filter(x=>x.judgement===j).length
    const perfect=count('perfect'),good=count('good'),miss=count('miss')
    const hits=v.filter(x=>x.judgement!=='miss')
    const mean=hits.length?hits.reduce((a,b)=>a+b.dt,0)/hits.length:0
    return {perfect,good,miss,total:v.length,accuracy:v.length?(perfect+good)/v.length:0,meanOffset:mean}
  }
}

/** Monotone cursor: an animation frame that jumps over a note must still stop
 * there. Only a hit, an explicit skip, or a fresh seek consumes a target. */
export class WaitCursor {
  private next=0
  private times:number[]=[]
  private until=Infinity
  reset(events:Expect[],toAudio:(t:number)=>number,from:number,until:number){
    this.times=events.map(e=>toAudio(e.time))
    this.next=0
    while(this.next<this.times.length&&this.times[this.next]<from) this.next++
    this.until=until
  }
  due(now:number){
    const t=this.times[this.next]
    return t!==undefined&&t<this.until&&t<=now+0.005?this.next:-1
  }
  consume(){ this.next++ }
}

/** Accuracy per bar for the song overview: null where nothing was judged.
 * A newer run replaces only the bars it judged, so looping one phrase keeps the rest of the map. */
export function barHeat(prev:readonly (number|null)[],judged:{bar:number;total:number;hit:number}[],count:number){
  const out=Array.from({length:count},(_,i)=>prev[i]??null)
  for(const b of judged) if(b.bar>=0&&b.bar<count&&b.total>0) out[b.bar]=b.hit/b.total
  return out
}
