// Replays recorded detector output (written by tests/check_capture.py) through the scorer.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Scorer,matches,type Reading } from '../src/scoring.ts'

const fix='.cache/fixtures/'
const truth=JSON.parse(readFileSync(fix+'expected.json','utf8'))
type Ev=Reading&{onset:number|null;time:number}

function play(file:string,targets:{time:number;pitches:number[]}[],delay=0,shift=0){
  const events:Ev[]=JSON.parse(readFileSync(fix+file,'utf8'))
  const s=new Scorer(targets)
  for(const e of events){
    const now=e.time+delay
    if(e.onset!==null) s.onset(now-e.onset,1)
    s.reading(now,e,1,shift)
    s.expire(now,1)
  }
  s.expire(1e9,1)
  return s.stats()
}
const guitar=truth.notes.map((p:number,i:number)=>({time:i*0.5,pitches:[p]}))
const bass=truth.bass.map((p:number,i:number)=>({time:i,pitches:[p]}))

test('played correctly: every note perfect',()=>{
  const r=play('events-guitar.json',guitar)
  assert.equal(r.perfect,32,JSON.stringify(r))
})
test('5-string bass down to low B scores',()=>{
  const r=play('events-bass.json',bass)
  assert.ok(r.perfect+r.good>=16,JSON.stringify(r))
})
test('with background noise and 50 Hz hum',()=>{
  const r=play('events-guitar-noisy.json',guitar)
  assert.ok(r.perfect>=30,JSON.stringify(r))
})
test('70 ms late is good, not perfect',()=>{
  const r=play('events-guitar.json',guitar,0.07)
  assert.equal(r.good,32,JSON.stringify(r))
})
test('250 ms late misses',()=>{
  const r=play('events-guitar.json',guitar,0.25)
  assert.equal(r.miss,32,JSON.stringify(r))
})
test('wrong notes (a whole tone off) miss',()=>{
  const r=play('events-guitar.json',guitar,0,2)
  assert.equal(r.miss,32,JSON.stringify(r))
})
test('chord: expected notes present passes, random strings fail',()=>{
  const cMajor=[48,52,55,60]
  const strum:Reading={midi:null,cents:0,peaks:[[48,1],[52,0.7],[55,0.8],[60,0.5],[67,0.3]]}
  assert.ok(matches(strum,cMajor))
  const mash:Reading={midi:null,cents:0,peaks:[[49,1],[54,0.9],[58,0.8],[61,0.6]]}
  assert.ok(!matches(mash,cMajor))
  const partial:Reading={midi:null,cents:0,peaks:[[48,1],[55,0.8],[60,0.4]]}
  assert.ok(matches(partial,cMajor),'a muted string is forgiven')
})
test('single note: octave-low playing is rejected',()=>{
  assert.ok(!matches({midi:40,cents:0,peaks:[[40,1],[52,0.6]]},[52]))
  assert.ok(matches({midi:52,cents:30,peaks:[]},[52]))
  assert.ok(!matches({midi:52,cents:-45,peaks:[]},[52]))
})
test('bars: misses are counted in the bar they belong to',()=>{
  const s=new Scorer([0,1,2,3].map(time=>({time,pitches:[52]})))
  s.results.set(0,{judgement:'perfect',dt:0}).set(1,{judgement:'miss',dt:0}).set(2,{judgement:'good',dt:0.06}).set(3,{judgement:'miss',dt:0})
  assert.deepEqual(s.bars([0,2,3]),[{bar:0,total:2,hit:1},{bar:1,total:1,hit:1},{bar:2,total:1,hit:0}])
})
