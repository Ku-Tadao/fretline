import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as alphaTab from '@coderline/alphatab'
import { chordName, deriveShape, diagram, findBarre, shapeFromChord } from '../src/chords.ts'
import { readScore, targets, TUNINGS, type Pluck } from '../src/music.ts'

Object.assign(globalThis,{alphaTab})
// Frets listed high string first, like Pluck.string 1..n. -1 is not played.
const plucks=(frets:number[],tuning:number[],capo=0):Pluck[]=>frets.flatMap((fret,i)=>fret<0?[]:[{
  start:0,dur:1,string:i+1,fret,pitch:tuning[tuning.length-1-i]+capo+fret,
}])
const guitar=TUNINGS['Standard guitar']

test('a full F shape is a barre across all six strings',()=>{
  const s=deriveShape(plucks([1,1,2,3,3,1],guitar),6)!
  assert.equal(s.name,'F')
  assert.deepEqual(s.barre,{fret:1,from:0,to:5})
})

test('a B minor shape barres five strings and mutes the low E',()=>{
  const s=deriveShape(plucks([2,3,4,4,2,-1],guitar),6)!
  assert.equal(s.name,'Bm')
  assert.deepEqual(s.frets,[2,3,4,4,2,-1])
  assert.deepEqual(s.barre,{fret:2,from:0,to:4})
})

test('open chords with few fingers have no barre, and unplayed strings are muted',()=>{
  const c=deriveShape(plucks([0,1,0,2,3,-1],guitar),6)!
  assert.equal(c.name,'C')
  assert.equal(c.barre,undefined)
  assert.equal(c.frets[5],-1)
  const d=deriveShape(plucks([2,3,2,0,-1,-1],guitar),6)!
  assert.equal(d.name,'D')
  assert.deepEqual(d.frets,[2,3,2,0,-1,-1])
  assert.equal(findBarre([0,2,2,2,0,-1]),undefined)
  // Open or muted strings inside the span rule a barre out.
  assert.equal(findBarre([3,0,3,5,5,3]),undefined)
})

test('a capo keeps the shape frets and names the sounding chord',()=>{
  const s=deriveShape(plucks([0,1,0,2,3,-1],guitar,2),6)!
  assert.deepEqual(s.frets,[0,1,0,2,3,-1])
  assert.equal(s.name,'D')
  assert.match(diagram(s,2),/capo 2/)
  const barred=deriveShape(plucks([1,1,2,3,3,1],guitar,3),6)!
  assert.equal(barred.name,'G♯')
  assert.deepEqual(barred.barre,{fret:1,from:0,to:5})
})

test('works for bass, seven strings and single notes',()=>{
  const bass=TUNINGS['4-string bass']
  const s=deriveShape(plucks([-1,2,2,0],bass),4)!
  assert.equal(s.frets.length,4)
  assert.equal(s.name,'E5')
  const seven=deriveShape(plucks([-1,-1,-1,-1,2,2,0],TUNINGS['7-string guitar']),7)!
  assert.equal(seven.name,'B5')
  assert.equal(deriveShape(plucks([-1,-1,3,-1,-1,-1],guitar),6),null)
  assert.equal(chordName([40,47,52,56]),'E')
  assert.equal(chordName([43,52,55,59]),'Em/G')
})

test('high shapes draw from their first fret',()=>{
  const svg=diagram(deriveShape(plucks([7,8,9,9,7,-1],guitar),6)!,0)
  assert.match(svg,/class="base">7</)
  assert.doesNotMatch(svg,/class="nut"/)
})

test('Guitar Pro chord definitions reach the practice targets',()=>{
  const chart=readScore(alphaTab.importer.ScoreLoader.loadAlphaTex(String.raw`\title "Chords"
\track "Guitar"
\tuning E4 B3 G3 D3 A2 E2
\chord ("Fmaj" 1 1 2 3 3 1) {barre 1}
\chord ("Csus" 3 3 0 0 3 -1)
.
:2 (1.1 1.2 2.3 3.4 3.5 1.6){ch "Fmaj"} (3.1 3.2 0.3 0.4 3.5){ch "Csus"}`))
  const events=targets(chart.parts[0].notes)
  const gp=events.map(t=>t.plucks.find(p=>p.chord)?.chord)
  assert.ok(gp[0]&&gp[1])
  const f=shapeFromChord(gp[0]!,6)!
  assert.equal(f.name,'Fmaj')
  assert.deepEqual(f.frets,[1,1,2,3,3,1])
  assert.deepEqual(f.barre,{fret:1,from:0,to:5})
  const c=shapeFromChord(gp[1]!,6)!
  assert.deepEqual(c.frets,[3,3,0,0,3,-1])
  assert.equal(c.barre,undefined)
})
