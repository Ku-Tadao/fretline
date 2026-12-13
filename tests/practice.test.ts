import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Transport } from '../src/audio.ts'
import { mapTime, type Anchor } from '../src/music.ts'
import { Scorer,WaitCursor,barHeat } from '../src/scoring.ts'

const note=(time:number)=>({time,pitches:[60]})
const correct={midi:60,cents:0,peaks:[]}
const identity=(t:number)=>t

test('each loop scores again, discards pending attacks and excludes the note at B',()=>{
  const clock={currentTime:0}
  const a=Object.assign(new Transport(),{duration:5,playing:true,a:1,b:3,loop:true})
  Object.assign(a,{ctx:clock,origin:a.a})
  const events=[0,1,1.5,2,2.5,3].map(note)
  let turn=-1,s!:Scorer
  for(let pass=0;pass<2;pass++){
    for(let i=0;i<4;i++){
      clock.currentTime=pass*2+i*.5
      if(a.loopTurn!==turn){
        turn=a.loopTurn
        s=Scorer.forRecording(events,identity,a.a,a.b)
        assert.equal(s.reading(a.position,correct,1),null)
      }
      s.onset(a.position,1)
      assert.equal(s.reading(a.position,correct,1)?.judgement,'perfect')
      assert.equal(s.stats().total,i+1)
    }
    assert.equal(turn,pass)
    assert.deepEqual(s.finish(),[])
    s.onset(a.a,1)
  }
  clock.currentTime=8.05
  assert.equal(a.loopTurn,4,'a long animation hitch must not hide a wrap')
})

test('EOF finalises a missed tail, while replay starts at the beginning',()=>{
  const a=Object.assign(new Transport(),{duration:2})
  const events=Array.from({length:10},(_,i)=>note(i*.2))
  const s=Scorer.forRecording(events,identity,0,a.duration)
  for(const n of events.slice(0,9)){
    s.onset(n.time,1)
    s.reading(n.time,correct,1)
  }
  assert.deepEqual(s.expire(1.99,1),[])
  assert.deepEqual(s.finish(),[9])
  assert.deepEqual(s.finish(),[],'settlement is idempotent')
  assert.equal(s.stats().accuracy,.9)
  a.seek(a.duration)
  assert.equal(a.playbackStart,0)
  a.update({loop:true,a:.5,b:1.75})
  assert.equal(a.playbackStart,.5)
})

test('a late display frame does not consume any waiting notes',()=>{
  const q=new WaitCursor()
  q.reset([0,.5,.55,1].map(note),identity,.46,1)
  assert.equal(q.due(.46),-1)
  assert.equal(q.due(.54),1)
  assert.equal(q.due(.97),1)
  q.consume()
  assert.equal(q.due(.97),2)
  q.consume()
  assert.equal(q.due(1),-1)
})

test('sync drift and playback speed preserve a real 60 ms late attack',()=>{
  const anchors:Anchor[]=[[0,0],[2,3],[4,4]]
  for(const speed of [.5,1,1.5]){
    const s=Scorer.forRecording([note(1),note(3)],t=>mapTime(anchors,t),0,4)
    for(const beat of [1.5,3.5]){
      const t=beat+.06*speed
      s.onset(t,speed)
      const r=s.reading(t,correct,speed)!
      assert.equal(r.judgement,'good')
      assert.ok(Math.abs(r.dt-.06)<1e-8)
    }
  }
})

test('overview heat: per-bar accuracy from a scored run, empty bars stay null',()=>{
  // Bars start at 0, 2, 4, 6. Two notes in bar 0, one in bar 1, none in bar 2, one in bar 3.
  const s=new Scorer([note(0.5),note(1.5),note(2.5),note(6.5)])
  s.onset(0.5,1);s.reading(0.5,correct,1)
  s.onset(6.5,1);s.reading(6.5,correct,1)
  s.expire(1e9,1)
  const heat=barHeat([],s.bars([0,2,4,6]),4)
  assert.deepEqual(heat,[0.5,0,null,1])
})

test('overview heat: a later run (a loop) replaces only the bars it judged',()=>{
  const first=barHeat([],[{bar:0,total:4,hit:1},{bar:1,total:2,hit:2}],3)
  const looped=barHeat(first,[{bar:0,total:4,hit:4}],3)
  assert.deepEqual(looped,[1,1,null])
  // Out-of-range and empty entries are ignored; a shorter part truncates.
  assert.deepEqual(barHeat(looped,[{bar:7,total:1,hit:1},{bar:2,total:0,hit:0}],2),[1,1])
})
