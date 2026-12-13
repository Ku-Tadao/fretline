import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as alphaTab from '@coderline/alphatab'
import { camera, fullyFretted, mapHighway, stepTarget, visible, type WindowClock } from '../src/highway-model.ts'
import { demoChart, demoStems } from '../src/demo.ts'
import { channels, mix } from '../src/audio.ts'
import { exportXml } from '../src/draft-data.ts'
import { loadTab, mapTime, targets, TUNINGS, type Anchor, type Draft, type Pluck } from '../src/music.ts'

Object.assign(globalThis,{alphaTab})
const identity=(s:number)=>s
const clock=(position=0,extra:Partial<WindowClock>={}):WindowClock=>({
  position,speed:1,duration:20,loop:false,a:0,b:20,...extra,
})
const note=(start:number,dur=.5,string=6,fret=0):Pluck=>({
  start,dur,string,fret,pitch:40+fret,
})
const near=(x:number,y:number)=>assert.ok(Math.abs(x-y)<1e-8,x+' != '+y)

test('never enter 3D when a practice target has no playable location',()=>{
  assert.equal(fullyFretted([],6),false)
  assert.equal(fullyFretted([{time:0,pitches:[40],plucks:[]}],6),false)
  assert.equal(fullyFretted(targets([note(0),note(1,.5,0,-1)]),6),false)
  assert.equal(fullyFretted(targets([note(0),note(.5,.2,7,3)]),6),false)
  assert.equal(fullyFretted(targets([note(0),note(.5,.2,7,3)]),7),true)
})

test('perspective projects towards a fixed strike line, including mirrored 4–8-string boards',()=>{
  for(const [w,h] of [[584,313],[980,538],[1920,920]])for(const count of [4,5,6,7,8]){
    const cam=camera(w,h,count),reverse=camera(w,h,count,true)
    const close=cam.project(0),far=cam.project(1),mid=cam.project(.5)
    near(close.y,cam.bridge);near(far.y,cam.far)
    assert.ok(close.lane>mid.lane&&mid.lane>far.lane)
    assert.ok(close.y-mid.y>mid.y-far.y)
    assert.ok(close.x(count)<close.x(1))
    for(const z of [0,.5,1])for(let s=1;s<=count;s++){
      const row=cam.project(z)
      near(row.x(s),reverse.project(z).x(count-s+1))
      assert.ok(row.left<row.x(s)&&row.x(s)<row.right)
      assert.ok(row.x(s)>0&&row.x(s)<w)
    }
  }
})

test('real MusicXML imports keep 4/5/6/7/8-string assignments, open strings, frets and tied chords',()=>{
  for(const tuning of [TUNINGS['4-string bass'],TUNINGS['5-string bass'],TUNINGS['Standard guitar'],
    TUNINGS['7-string guitar'],[30,...TUNINGS['7-string guitar']]]){
    const notes=tuning.map((p,i)=>({...note(1.75,i%2?1:.5,tuning.length-i,i*2),pitch:p+i*2}))
    const d:Draft={kind:tuning.length<6?'bass':'guitar',notes,chords:[],tuning,beats:[],bar1:0,
      meter:4,bpm:120,capo:0,fixedTempo:true}
    const xml=exportXml(d,'Coastline',4)
    const chart=loadTab(new TextEncoder().encode(xml))
    const part=chart.parts[0]
    assert.deepEqual(part.tuning,tuning)
    const map=mapHighway(targets(part.notes),chart.bars,tuning.length,identity)
    assert.equal(map.attacks.length,1)
    const frame=visible(map,clock(1.75),3)
    const chord=frame.attacks[0]
    near(chord.dt,0);assert.equal(chord.notes.length,tuning.length)
    for(const n of notes){
      const onStage=chord.notes.find(m=>m.p.string===n.string)!
      assert.equal(onStage.p.fret,n.fret)
      near(onStage.end,n.dur)
    }
  }
})

test('recording anchors, nudge and speed project real starts, releases, downbeats and seeks',()=>{
  const anchors:Anchor[]=[[0,0],[2,3],[4,4]]
  const events=targets([note(1,2),note(2,.25,1,7)])
  const map=mapHighway(events,[{no:3,start:2,end:4,beats:4,denominator:4,bpm:120,section:''}],6,
    t=>mapTime(anchors,t)+.025)
  for(const speed of [.5,1,1.5]){
    const f=visible(map,clock(1.525,{speed}),5)
    near(f.attacks[0].dt,0)
    near(f.attacks[0].notes[0].end,2/speed)
    near(f.attacks[1].dt,1.5/speed)
    near(f.grid[0].dt,1.5/speed)
    assert.equal(f.grid[0].bar,4)
  }
  assert.equal(visible(map,clock(3.45),3).attacks[0].i,0,'long note survives seeking past shorter one')
  assert.deepEqual(visible(map,clock(3.6),3).attacks,[])
  assert.deepEqual(visible(map,clock(0),3).attacks.map(a=>a.i),[0])
})

test('A–B look-ahead crosses multiple wraps, clips sustains, excludes B and respects the scoring index',()=>{
  const notes=[note(0,.3,0,-1),note(.8,2,4,7),note(1,.15),note(1.25,2,2,6),note(1.5),note(2)]
  const map=mapHighway(targets(notes),[],6,identity)
  const c=clock(1.4,{a:1,b:1.5,loop:true})
  const frame=visible(map,c,1.05)
  assert.deepEqual(frame.attacks.map(a=>a.i),[3,2,3,2,3])
  assert.deepEqual(frame.attacks.map(a=>a.turn),[0,1,1,2,2])
  assert.equal(frame.grid.filter(b=>b.loop).length,2)
  near(frame.attacks[0].notes[0].end,.1)
  near(frame.attacks[1].dt,.1)
  near(frame.attacks[3].dt,.6)
  assert.equal(stepTarget(map,c,1),1)
  assert.equal(stepTarget(map,{...c,position:1},-1),1.25)
  assert.deepEqual(visible(map,clock(20),5).attacks,[])
})

test('a fast re-attack takes priority on its own string without mutating written durations',()=>{
  const events=targets([note(0,1,5,4),note(.05,.05,5,7),note(.1,.05,5,11)])
  const map=mapHighway(events,[],6,identity)
  assert.equal(events[0].plucks[0].dur,1)
  assert.deepEqual(visible(map,clock(.05),2).attacks.map(a=>a.i),[1,2])
  assert.deepEqual(visible(map,clock(.1),2).attacks.map(a=>a.i),[2])
  assert.equal(visible(map,clock(.16),2).attacks.length,0)
})

test('camera work is local to the visible window on a dense fifteen-minute tab',()=>{
  const events=targets(Array.from({length:30000},(_,i)=>note(i*.03,.03,i%6+1,i%20)))
  const map=mapHighway(events,[],6,identity)
  const frame=visible(map,clock(895,{duration:900,speed:1.5}),2)
  assert.ok(frame.attacks.length>=100&&frame.attacks.length<=102)
  assert.equal(frame.attacks.at(-1)!.i,29933)
  assert.equal(stepTarget(map,clock(0),-1),undefined)
})

test('Ember Bay is an ordinary two-part 8-bar score with playable original audio and chords',()=>{
  const chart=demoChart(true)
  assert.equal(chart.score.title,'Ember Bay')
  assert.equal(chart.bars.length,8)
  near(chart.duration,20)
  assert.deepEqual(chart.parts.map(p=>p.tuning.length),[6,4])
  const events=targets(chart.parts[0].notes)
  near(events[1].time,.3125)
  assert.deepEqual(events[1].plucks.map(p=>p.string).sort(),[3,4,5])
  assert.ok(events.some(e=>e.plucks.length===4))
  const audio=mix(channels(demoStems(chart,true)))
  for(const track of audio){
    assert.equal(track.length,20*44100)
    let peak=0
    for(const sample of track)peak=Math.max(peak,Math.abs(sample))
    assert.ok(peak>.15&&peak<1,'normal unclipped mix: '+peak)
  }
})
