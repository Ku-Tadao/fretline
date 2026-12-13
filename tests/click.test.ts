import { test } from 'node:test'
import assert from 'node:assert/strict'
import { beats, clicks, grid, sound, type Click, type Run } from '../src/click.ts'
import { Transport } from '../src/audio.ts'
import { mapTime, type Anchor, type Bar } from '../src/music.ts'

const bar=(no:number,start:number,bpm:number,beats=4,denominator=4):Bar=>
  ({no,start,end:start+beats*60/bpm*4/denominator,bpm,beats,denominator,section:''})
const near=(xs:number[],ys:number[])=>{
  assert.equal(xs.length,ys.length,xs+' vs '+ys)
  xs.forEach((x,i)=>assert.ok(Math.abs(x-ys[i])<1e-9,xs+' vs '+ys))
}
const times=(cs:Click[])=>cs.map(c=>c.time)
const kinds=(cs:Click[])=>cs.map(c=>c.kind).join('')

// 4/4 at 120, a tempo change to 60, then a 7/8 bar at 120 (eighths at 0.25 s).
const b1=bar(0,0,120),b2=bar(1,b1.end,60),b3=bar(2,b2.end,120,7,8)
const bars=[b1,b2,b3]

test('beat clicks follow tempo changes and accent beat one',()=>{
  const cs=beats(bars,0,6)
  near(times(cs),[0,.5,1,1.5,2,3,4,5])
  assert.equal(kinds(cs),'01110111')
})

test('a 7/8 bar clicks seven even eighths',()=>{
  assert.equal(b3.end-b3.start,1.75)
  const cs=beats(bars,6,99)
  near(times(cs),[6,6.25,6.5,6.75,7,7.25,7.5])
  assert.equal(kinds(cs),'0111111')
})

test('windows are half open, so split scheduling never doubles or drops a click',()=>{
  const whole=times(beats(bars,0,8))
  const split=[0,.5,.73,2,3.0000001,6.25,8].flatMap((t,i,xs)=>i?times(beats(bars,xs[i-1],t)):[])
  near(split,whole)
})

test('the grid maps beats through the alignment into recording time',()=>{
  const anchors:Anchor[]=[[0,1],[2,2],[6,10]] // the recording plays bar 1 at double speed, bar 2 slower
  const toAudio=(t:number)=>mapTime(anchors,t),toScore=(t:number)=>mapTime(anchors,t,true)
  const g=grid(()=>bars,toScore,toAudio)
  near(times(g.beats(0,12)),[1,1.25,1.5,1.75,2,4,6,8,10,10.25,10.5,10.75,11,11.25,11.5])
  near(times([...g.beats(0,4),...g.beats(4,12)]),times(g.beats(0,12)))
  assert.deepEqual(g.bar(1.6),{length:1,beats:4})
  assert.deepEqual(g.bar(4.5),{length:8,beats:4})
  assert.equal(grid(()=>[],toScore,toAudio).bar(1),null)
})

const beatsAt=(from:number,to:number)=>beats(bars,from,to)
test('a count-in bar plays before origin, with its own accent and count sound',()=>{
  const run:Run={origin:2,lead:{length:4,beats:4},end:3.5,loop:false,a:0,b:7.75,loopLead:null}
  const cs=clicks(run,-10,10,beatsAt)
  near(times(cs),[-2,-1,0,1,2,3])
  assert.equal(kinds(cs),'022201')
  assert.equal(kinds(clicks(run,-10,10,null)),'0222','count-in without the metronome')
})

test('each loop pass gets a count-in and the A–B beats, whatever the window split',()=>{
  // Loop the 7/8 bar (6–7.75) with a count-in of that bar before every pass.
  const run:Run={origin:6.5,lead:{length:1.75,beats:7},end:7.75,loop:true,a:6,b:7.75,loopLead:{length:1.75,beats:7}}
  const all=clicks(run,0,14.75,beatsAt)
  // Lead, rest of pass 0, then two cycles of count-in (7) + bar (7), each 3.5 s long.
  assert.equal(kinds(all),'0222222'+'11111'+('0222222'+'0111111').repeat(2))
  near(times(all).slice(12,15),[7.75,8,8.25])
  near(times(all).slice(19,21),[9.5,9.75])
  near(times(all).slice(26),[11.25,11.5,11.75,12,12.25,12.5,12.75,13,13.25,13.5,13.75,14,14.25,14.5])
  const parts=[0,3.3,7.75,9.5,9.6,13,14.75].flatMap((t,i,xs)=>i?clicks(run,xs[i-1],t,beatsAt):[])
  near(times(parts),times(all))
})

test('click sounds are short, distinct and below full scale',()=>{
  const s=[0,1,2].map(k=>sound(k as 0|1|2))
  for(const x of s){
    const peak=Math.max(...x.map(Math.abs))
    assert.ok(peak>.3&&peak<=1)
    assert.ok(Math.abs(x.at(-1)!)<.01,'decays to silence')
  }
  assert.notDeepEqual(s[0],s[1])
  assert.notDeepEqual(s[1],s[2])
})

/** A transport on a fake audio clock that records every click and gate change. */
function fake(speed:number,extra:object={}){
  const clock={currentTime:0}
  const started:{at:number;buffer:number}[]=[],gates:[string,number,number][]=[]
  const param={cancelScheduledValues(){},setValueAtTime(v:number,t:number){gates.push(['set',v,t])},linearRampToValueAtTime(v:number,t:number){gates.push(['ramp',v,t])}}
  const ctx={...clock,get currentTime(){return clock.currentTime},
    createBufferSource:()=>({buffer:0,connect(){},start(at:number){started.push({at,buffer:this.buffer})},stop(){}})}
  const scheduled:object[]=[]
  const t=Object.assign(new Transport(),{duration:20,speed,metronome:true,countIn:true,...extra})
  t.grid=grid(()=>bars,x=>x,x=>x)
  Object.assign(t,{ctx,node:{schedule:(x:object)=>scheduled.push(x)},gate:{gain:param},clickBus:{},sounds:[0,1,2],playing:true})
  ;(globalThis as any).window??={setInterval:()=>0}
  return {t,clock,started,gates,scheduled,pump:()=>(t as any).pump()}
}

test('clicks land on the stretched audio clock at 50% and 150% speed, after a count-in',()=>{
  for(const speed of [.5,1.5]){
    const {t,clock,started,scheduled,pump}=fake(speed,{origin:2})
    ;(t as any).sync(t.grid!.bar(2))
    // The worklet starts one bar early (muted) and reaches 2 s exactly one bar later at this speed.
    assert.deepEqual(scheduled[0],{active:true,input:-2,output:.018,rate:speed,semitones:0,loopStart:0,loopEnd:0})
    for(;clock.currentTime<12;clock.currentTime+=.025) pump()
    const real=(v:number)=>.018+(v+2)/speed
    const want=[-2,-1,0,1,2,3,4,5,6,6.25,6.5,6.75,7,7.25,7.5].map(real).filter(x=>x<12.29)
    near(started.map(s=>s.at),want)
    assert.equal(started.map(s=>s.buffer).slice(0,6).join(''),'022201')
    clock.currentTime=real(1);assert.equal(t.counting,true);assert.equal(t.position,2)
    clock.currentTime=real(3);assert.equal(t.counting,false);assert.ok(Math.abs(t.position-3)<1e-9)
  }
})

test('looping with count-in mutes a one-bar pre-roll before A on every pass',()=>{
  const {t,clock,started,gates,scheduled,pump}=fake(1,{loop:true,a:2,b:6,origin:2})
  ;(t as any).sync(null)
  assert.equal((scheduled[0] as any).loopStart,-2,'the worklet loop includes the 4 s count-in bar at A')
  assert.equal((scheduled[0] as any).loopEnd,6)
  // On the unwrapped input clock: pass 0 plays bar 2 (60 BPM) at 2..6, a count-in fills 6..10
  // while the display holds at A, pass 1 plays 10..14, the next count-in 14..18.
  const real=(v:number)=>.018+v-2
  for(;clock.currentTime<16;clock.currentTime+=.025) pump()
  clock.currentTime=real(5.5);assert.equal(t.loopTurn,0);assert.ok(Math.abs(t.position-5.5)<1e-9)
  clock.currentTime=real(7);assert.equal(t.counting,true);assert.equal(t.position,2);assert.equal(t.loopTurn,1)
  clock.currentTime=real(11);assert.equal(t.counting,false);assert.ok(Math.abs(t.position-3)<1e-9)
  clock.currentTime=real(15);assert.equal(t.loopTurn,2);assert.equal(t.position,2)
  near(started.map(s=>s.at),[2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18].map(real))
  assert.equal(started.map(s=>s.buffer).join(''),'0111'+'0222'+'0111'+'0222'+'0')
  const closes=gates.filter(g=>g[0]==='ramp'&&g[1]===0).map(g=>g[2]),opens=gates.filter(g=>g[0]==='ramp'&&g[1]===1).map(g=>g[2]-.003)
  near(closes,[6,14].map(real))
  near(opens,[10,18].map(real))
})

test('without a count-in the loop wraps exactly as before',()=>{
  const {t,clock}=fake(1,{loop:true,a:1,b:3,origin:1,countIn:false})
  ;(t as any).sync(null)
  clock.currentTime=.018+4.5
  assert.equal(t.loopTurn,2)
  assert.ok(Math.abs(t.position-1.5)<1e-9)
  assert.equal(t.counting,false)
})


test('practice counts exactly four beats in a 7/8 bar, including at 25% speed',()=>{
  const {t,clock,started,pump}=fake(.25,{origin:6,fourBeats:true})
  const transport=t as any
  transport.sync(transport.measure(6))
  for(;clock.currentTime<4.2;clock.currentTime+=.025)pump()
  near(started.map(s=>s.at),[.018,1.018,2.018,3.018,4.018])
  assert.equal(started.map(s=>s.buffer).join(''),'02220')
})
