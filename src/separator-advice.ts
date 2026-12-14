// How long a stem model should take on this PC, and what to warn about. Pure, so it is unit tested.
// Costs are measured on one PC (see costMeasured in engine/separators.json); other PCs differ.

export type Cost = {gpu:number;cpu:number;vram:number;ram:number}
export type Hardware = {ram:number;ramFree:number;gpu:{name:string;vram:number}|null}
export type Advice = {device:'GPU'|'CPU';seconds:number;warnings:string[]}

// Over this many minutes of waiting, say so and point at a quicker option.
const SLOW = 5*60
// Windows and Fretline itself need memory besides the model.
const HEADROOM = 2

export function advise(cost:Cost,hw:Hardware,processor:string,duration:number):Advice{
  const gpu=processor!=='cpu'&&hw.gpu?hw.gpu:null
  const warnings:string[]=[]
  let seconds=duration*(gpu?cost.gpu:cost.cpu)
  if(processor!=='cpu'&&!hw.gpu) warnings.push('No GPU found for DirectML, so this runs on the CPU.')
  if(gpu&&gpu.vram<cost.vram){
    // Measured: a graph that overflowed 12 GB ran about 50x slower once DirectML spilled into system memory.
    warnings.push(`Needs about ${gb(cost.vram)} of video memory and ${gpu.name} has ${gb(gpu.vram)}. `+
      'It will spill into system memory and can run many times slower. A smaller model or the CPU may be quicker.')
    seconds=Math.max(seconds*10,duration*cost.cpu)
  }
  if(!gpu&&hw.ram<cost.ram+HEADROOM)
    warnings.push(`Needs about ${gb(cost.ram)} of RAM on the CPU and this PC has ${gb(hw.ram)}. Windows will swap to disk, which is very slow.`)
  else if(!gpu&&hw.ramFree<cost.ram)
    warnings.push(`Needs about ${gb(cost.ram)} of free RAM and ${gb(hw.ramFree)} is free now. Close other programs first.`)
  if(seconds>SLOW) warnings.push('This will take a while. SCNet Small or HT-Demucs 6s are much quicker.')
  return {device:gpu?'GPU':'CPU',seconds,warnings}
}

/** The best-scoring model that runs on this PC without a warning. If none does, the quickest. */
export function recommend<T extends {cost:Cost;rating:{bass?:number;guitar?:number}}>(models:T[],hw:Hardware,processor='auto'){
  const score=(m:T)=>(m.rating.bass??0)+(m.rating.guitar??0)
  const rated=models.map(m=>({m,a:advise(m.cost,hw,hw.gpu?processor:'cpu',240)}))
  return (rated.filter(r=>!r.a.warnings.length).sort((x,y)=>score(y.m)-score(x.m))[0]
    ??rated.sort((x,y)=>x.a.seconds-y.a.seconds)[0])?.m
}

const gb=(n:number)=>(n<10?n.toFixed(1):Math.round(n))+' GB'

export function duration(seconds:number){
  if(seconds<60) return Math.max(5,Math.round(seconds/5)*5)+' s'
  return Math.round(seconds/60)+' min'
}
