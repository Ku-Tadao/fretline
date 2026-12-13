import { test } from 'node:test'
import assert from 'node:assert/strict'
import { channels,mix,routed } from '../src/audio.ts'
import type { Stereo } from '../src/music.ts'

const pair=(l:number[],r:number[]):Stereo=>[Float32Array.from(l),Float32Array.from(r)]
const plain=(s:Stereo)=>s.map(x=>Array.from(x))

test('routed plays one side to both ears and leaves stereo alone',()=>{
  const s=pair([1,2],[3,4])
  assert.equal(routed(s),s)
  assert.equal(routed(s,'stereo'),s)
  assert.deepEqual(plain(routed(s,'left')),[[1,2],[1,2]])
  assert.deepEqual(plain(routed(s,'right')),[[3,4],[3,4]])
})

test('mix routes each stem before volume, mute and solo',()=>{
  const m=channels({gtr:pair([1,0],[0,1]),bass:pair([0.5,0.5],[0.25,0.25])})
  assert.deepEqual(plain(mix(m)),[[1.5,0.5],[0.25,1.25]])
  m.gtr.route='left'
  assert.deepEqual(plain(mix(m)),[[1.5,0.5],[1.25,0.25]])
  m.gtr.route='right';m.gtr.volume=2
  assert.deepEqual(plain(mix(m)),[[0.5,2.5],[0.25,2.25]])
  m.bass.solo=true
  assert.deepEqual(plain(mix(m)),[[0.5,0.5],[0.25,0.25]])
  m.bass.solo=false;m.bass.muted=true
  assert.deepEqual(plain(mix(m)),[[0,2],[0,2]])
})

test('stems start on the side the recording was set to, and the source is untouched',()=>{
  const g=pair([1],[2])
  const m=channels({g},'right')
  assert.equal(m.g.route,'right')
  assert.deepEqual(plain(mix(m)),[[2],[2]])
  assert.deepEqual(plain(g),[[1],[2]])
  assert.equal(channels({g}).g.route,'stereo')
})
