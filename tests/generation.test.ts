import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mix} from '../src/audio.ts'
import {arrange,practiceMix,videoId} from '../src/generate.ts'
import {practiceWindow,wire} from '../src/highway-trainer.ts'
import {TUNINGS,type Stereo} from '../src/music.ts'
import {barGrid,suggestSections,type DraftInfo} from '../src/draft-data.ts'

test('only a single public YouTube video ID reaches the worker',()=>{
  const id='y-X_1234567'
  for(const prefix of ['https://youtu.be/','https://www.youtube.com/watch?v=',
    'https://music.youtube.com/watch?v=','https://m.youtube.com/shorts/','https://youtube.com/embed/']){
    assert.equal(videoId(prefix+id),id)
  }
  for(const url of ['https://youtube.com.evil.example/watch?v='+id,'https://youtu.be@evil.example/'+id,
    'file://youtube.com/watch?v='+id,'https://youtube.com/watch?v=bad','https://youtube.com/playlist?list='+id,
    'https://example.com@youtube.com/watch?v='+id,'https://youtu.be/'+id+'%20--help']){
    assert.equal(videoId(url),undefined)
  }
})

test('backing and stem sum to the recording, and mute independently',()=>{
  const audio:Stereo=[Float32Array.of(1,.5),Float32Array.of(-.5,-1)]
  const part:Stereo=[Float32Array.of(.25,-.25),Float32Array.of(.5,0)]
  const m=practiceMix(audio,part,'guitar')
  assert.deepEqual(mix(m),audio)
  m.Guitar.muted=true
  assert.deepEqual(mix(m),[Float32Array.of(.75,.75),Float32Array.of(-1,-1)])
  m.Backing.muted=true;m.Guitar.muted=false
  assert.deepEqual(mix(m),part)
  assert.throws(()=>practiceMix(audio,[new Float32Array(1),part[1]],'bass'))
})

const info=(kind:'guitar'|'bass',pitches:number[]):DraftInfo=>({
  kind,chords:[],bar1:0,beats:[],meter:4,bpm:120,detail:'',estimated:true,
  notes:pitches.map(pitch=>({start:0,dur:.45,pitch,confidence:.85}))
})
test('an estimated strum uses distinct strings and stays within reach',()=>{
  const {notes,tuning}=arrange(info('guitar',[40,47,52,55,59,64]))
  assert.deepEqual(tuning,TUNINGS['Standard guitar'])
  assert.deepEqual(notes.map(n=>n.string),[6,5,4,3,2,1])
  assert.deepEqual(notes.map(n=>n.fret),[0,2,2,0,0,0])
  const bass=arrange(info('bass',[23,28]))
  assert.deepEqual(bass.tuning,TUNINGS['4-string bass'])
  assert.deepEqual(bass.notes.map(n=>n.string),[0,4])
  assert.throws(()=>arrange(info('bass',[23])),/No notes fit/)
})

test('string colours correspond to pitch order and a moving fret window stays on the neck',()=>{
  const colors=['#ff575f','#ffd648','#53b4ff','#ff933d','#45df95','#c18aff']
  for(const n of [4,6])assert.deepEqual(Array.from({length:n},(_,i)=>wire(n,n-i)),colors.slice(0,n))
  assert.deepEqual(practiceWindow({lo:0,hi:6},24),{lo:0,hi:12})
  assert.deepEqual(practiceWindow({lo:10,hi:16},24),{lo:7,hi:19})
  assert.deepEqual(practiceWindow({lo:20,hi:24},24),{lo:12,hi:24})
})


test('generated sections follow musical changes and recognise a returning passage',()=>{
  const draft=arrange(info('guitar',[40]))
  draft.notes=Array.from({length:24},(_,i)=>({...draft.notes[0],start:2*i,pitch:i>=8&&i<16?45:40}))
  const bars=barGrid(draft,48)
  suggestSections(bars,draft.notes)
  assert.deepEqual(bars.filter(b=>b.section).map(b=>[b.no,b.section]),[[0,'Part A'],[8,'Part B'],[16,'Part A']])
})
