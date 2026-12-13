import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sectionAt, sections } from '../src/sections.ts'
import type { Bar } from '../src/music.ts'

// Two-second 4/4 bars in played order: master bar numbers repeat where the score repeats.
const play=(order:number[],marks:Record<number,string>)=>order.map((no,i):Bar=>({
  no,start:i*2,end:i*2+2,bpm:120,beats:4,denominator:4,section:marks[no]||'',
}))
const ranges=(bars:Bar[],edits={})=>sections(bars,edits).map(s=>[s.name,s.first,s.last,s.start,s.end])

test('a song without markers has no sections until the player adds one',()=>{
  const bars=play([0,1,2,3],{})
  assert.deepEqual(sections(bars),[])
  assert.deepEqual(ranges(bars,{2:'Solo'}),[['Start',0,1,0,4],['Solo',2,3,4,8]])
})

test('each section runs to the next marker and the last one to the end of the song',()=>{
  const bars=play([0,1,2,3,4,5],{0:'Intro',2:'Verse',5:'Outro'})
  assert.deepEqual(ranges(bars),[['Intro',0,1,0,4],['Verse',2,4,4,10],['Outro',5,5,10,12]])
})

test('repeats list a section once per pass with its own audio range',()=>{
  // Verse (bars 1–2) repeated, then Chorus, then the verse again via a jump.
  const bars=play([0,1,0,1,2,3,0,1],{0:'Verse',2:'Chorus'})
  assert.deepEqual(ranges(bars),[
    ['Verse',0,1,0,4],['Verse (2)',2,3,4,8],['Chorus',4,5,8,12],['Verse (3)',6,7,12,16],
  ])
})

test('player edits rename or remove file markers and apply on every pass',()=>{
  const bars=play([0,1,0,1,2],{0:'Verse',2:'Chorus'})
  assert.deepEqual(ranges(bars,{0:'A riff',2:''}),[['A riff',0,1,0,4],['A riff (2)',2,4,4,10]])
})

test('the current section is found by score time',()=>{
  const list=sections(play([0,1,2,3],{1:'Verse',3:'Chorus'}))
  assert.deepEqual([-1,0,1.99,2,5.9,6,7.99].map(t=>sectionAt(list,t)),[-1,0,0,1,1,2,2])
})
