import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as alphaTab from '@coderline/alphatab'
import { exportXml } from '../src/draft-data.ts'
import { loadTab, type Draft, type Pluck } from '../src/music.ts'

Object.assign(globalThis,{alphaTab})
const note=(start:number,dur:number,pitch=60,string=2):Pluck=>({
  start,dur,pitch,string,fret:pitch-[0,64,59,55,50,45,40][string],
})
function roundtrip(notes:Pluck[],duration=4,overrides:Partial<Draft>={}){
  const d:Draft={kind:'guitar',notes,chords:[],tuning:[40,45,50,55,59,64],capo:0,bar1:0,beats:[],bpm:120,meter:4,fixedTempo:true,...overrides}
  const xml=exportXml(d,'Study & test',duration)
  const chart=loadTab(new TextEncoder().encode(xml))
  const actual=chart.parts[0].notes
  const project=(xs:Pluck[])=>xs.map(({start,dur,pitch,string,fret})=>[+start.toFixed(5),+dur.toFixed(5),pitch,string,fret])
    .sort((a,b)=>a[0]-b[0]||a[2]-b[2])
  assert.deepEqual(project(actual),project(notes))
  return xml
}

test('MusicXML keeps dotted notes, sustained values and cross-measure tie chains',()=>{
  const xml=roundtrip([note(0,.75),note(1.75,.75),note(2.625,1.375)])
  assert.match(xml,/<dot\/>/)
  assert.match(xml,/<tie type="start"\/>/)
  assert.match(xml,/<tied type="stop"\/>/)
  roundtrip([note(0,5.75)],6)
})

test('MusicXML chord pitches survive shared onsets and independent overlapping releases',()=>{
  const xml=roundtrip([note(0,.75),note(0,.5,64,1),note(.25,.75,55,3),note(1.75,.75),note(1.75,1,65,1)])
  assert.match(xml,/<chord\/>/)
})

test('MusicXML retains sharps and a six-eight bar boundary',()=>{
  roundtrip([note(0,.375,61),note(1.25,1.25,66,1)],3,{meter:6,bpm:240})
})
