import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as alphaTab from '@coderline/alphatab'
import { beatLight, camera, fretMid, fretX, fullyFretted, handPositions, inlay, mapHighway, neckCamera, neckView, neckViews, stepTarget, visible, visibleHands, type WindowClock } from '../src/highway-model.ts'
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

test('neck frets follow 12-TET, softened so frets near the body stay readable',()=>{
  near(fretX(0),0);near(fretX(24),24)
  const widths=Array.from({length:24},(_,i)=>fretX(i+1)-fretX(i))
  for(let i=1;i<24;i++)assert.ok(widths[i]<widths[i-1],'each fret is narrower than the last')
  // True 12-TET would make fret 1 four times wider than fret 24.
  assert.ok(widths[0]/widths[23]>2&&widths[0]/widths[23]<3)
  assert.ok(fretX(12)>12,'the octave is past the middle of 24 frets')
  for(let f=1;f<=24;f++)assert.ok(fretMid(f)>fretX(f-1)&&fretMid(f)<fretX(f))
  assert.deepEqual([3,5,7,9,12,15,24,4].map(inlay),[1,1,1,1,2,1,2,0])
})

test('hand positions ignore open strings and shift only beyond a five-fret stretch',()=>{
  const at=(t:number,...frets:number[])=>({at:t,notes:frets.map(f=>({p:note(t,.1,1,f)}))})
  assert.deepEqual(handPositions([at(0,0),at(1,3,5),at(2,0,7),at(3,4),at(4,10,12),at(5,9)]),[
    {at:1,lo:3,hi:7},{at:4,lo:9,hi:13}])
})

test('the neck camera keeps upcoming positions in view, eases before each shift and jumps on seek',()=>{
  const map=mapHighway(targets([note(0,.4,6,3),note(.5,.4,5,5),note(4,.4,4,12),note(4.5,.4,3,14),note(9,.4,1,1)]),[],6,identity)
  const views=map.views
  assert.equal(views.length,3)
  for(const v of views){
    assert.ok(v.hi-v.lo>=7&&v.lo>=0)
    assert.ok(v.start<v.step&&v.step<v.at,'the move ends before the shift arrives')
  }
  assert.ok(views[1].lo<=12-2&&views[1].hi>=15)
  // Before the shift: still at the first position. After: at the second.
  assert.deepEqual(neckView(views,2.9),{lo:views[0].lo,hi:views[0].hi})
  assert.deepEqual(neckView(views,views[1].step),{lo:views[1].lo,hi:views[1].hi})
  const half=neckView(views,(views[1].start+views[1].step)/2)
  near(half.lo,(views[0].lo+views[1].lo)/2)
  // A pure function of the clock: seeking back or forward lands exactly.
  assert.deepEqual(neckView(views,8.9),neckView(views,8.9))
  assert.deepEqual(neckView(views,0),{lo:views[0].lo,hi:views[0].hi})
  // Reduced motion steps: never between two views.
  for(let t=0;t<10;t+=.05){
    const v=neckView(views,t,true)
    assert.ok(views.some(w=>w.lo===v.lo&&w.hi===v.hi))
  }
  assert.deepEqual(neckView([],1),{lo:0,hi:7})
  assert.equal(neckViews([]).length,0)
})

test('upcoming hand positions announce a shift inside the look-ahead',()=>{
  const map=mapHighway(targets([note(0,.4,6,3),note(2,.4,4,12)]),[],6,identity)
  const hands=visibleHands(map,clock(1),3)
  assert.equal(hands.length,2)
  near(hands[0].from,0);near(hands[0].to,1)
  assert.equal(hands[1].shift,true);near(hands[1].from,1)
  assert.equal(visibleHands(map,clock(1,{speed:.5}),3)[1].from,2)
})

test('the neck camera maps frets across the screen, flips for left-handers and stacks strings',()=>{
  const view={lo:2,hi:10}
  const cam=neckCamera(980,538,6,view),lefty=neckCamera(980,538,6,view,false,true),mirror=neckCamera(980,538,6,view,true)
  const s=cam.project(0)
  assert.ok(s.x(fretX(2))>0&&s.x(fretX(10))<980&&s.x(fretX(2))<s.x(fretX(10)))
  assert.ok(lefty.project(0).x(fretX(2))>lefty.project(0).x(fretX(10)))
  assert.ok(s.y(cam.row(1))<s.y(cam.row(6)),'string 1 is on top, as in tab')
  assert.ok(mirror.project(0).y(mirror.row(1))>mirror.project(0).y(mirror.row(6)))
  const far=cam.project(1)
  assert.ok(far.scale<s.scale&&far.floor<s.floor)
  near(s.floor,cam.ground)
})

test('alphaTab note effects become slides, legato, palm mutes, harmonics, vibrato and bend amounts',()=>{
  const chart=loadTab(new TextEncoder().encode(String.raw`\title "Marks" \tuning E4 B3 G3 D3 A2 E2 .
:4 5.3{sib} 5.3{h} 7.3 7.2{pm} | 12.1{nh} 5.2{ah} 7.4{v} 7.3{b (0 4)} | 5.4{ss} 9.4 7.5{sou} 3.2{b (0 2)}`))
  const n=chart.parts[0].notes
  assert.equal(n[0].slideFrom,2)
  assert.equal(n[2].legato,'h')
  assert.equal(n[3].mute,true)
  assert.equal(n[4].harmonic,'natural')
  assert.equal(n[5].harmonic,'artificial')
  assert.equal(n[6].vibrato,true)
  assert.equal(n[7].bend,2,'a full bend is two semitones')
  assert.equal(n[8].slideTo,9)
  assert.equal(n[10].slideTo,10)
  assert.equal(n[11].bend,1)
  assert.equal(n[1].bend,undefined)
})


test('stage lighting follows the mapped beat, transport rate and loop start',()=>{
  const bars=[{no:0,start:0,end:2,beats:4,denominator:4,bpm:120,section:''}]
  const map=mapHighway([],bars,6,t=>t*2+1)
  near(beatLight(map,clock(.99)),0)
  near(beatLight(map,clock(1)),1)
  near(beatLight(map,clock(2)),.6)
  near(beatLight(map,clock(1.17)),.25)
  near(beatLight(map,clock(1.085,{speed:.5})),.25)
  near(beatLight(map,clock(1.7)),0)
  near(beatLight(map,clock(1.1,{loop:true,a:1.1,b:2.4})),0)
  near(beatLight(map,clock(2,{loop:true,a:1.1,b:2.4})),.6)
  near(beatLight(mapHighway([],[],4,identity),clock(0)),0)
})

test('neck keeps the high string clear of the score feedback at the horizon',()=>{
  for(const height of [260,510,900])for(const count of [4,6,8]){
    const cam=neckCamera(980,height,count,{lo:0,hi:7})
    assert.ok(cam.project(1).y(1)>=48)
    assert.ok(cam.project(1).floor<cam.project(0).y(1))
  }
})
