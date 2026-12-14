import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advise, duration, recommend } from '../src/separator-advice.ts'

const roformer={gpu:0.18,cpu:2.6,vram:9.1,ram:9.2}
const scnet={gpu:0.03,cpu:0.24,vram:1.6,ram:1.3}
const big={ram:32,ramFree:17,gpu:{name:'RTX 3080 Ti',vram:11.8}}
const song=240

test('a GPU with enough memory: quick, no warnings', ()=>{
  const a=advise(roformer,big,'auto',song)
  assert.equal(a.device,'GPU')
  assert.ok(Math.abs(a.seconds-43.2)<0.01)
  assert.deepEqual(a.warnings,[])
})

test('too little video memory warns and estimates far slower', ()=>{
  const a=advise(roformer,{...big,gpu:{name:'GTX 1660',vram:6}},'auto',song)
  assert.equal(a.device,'GPU')
  assert.match(a.warnings[0],/9\.1 GB of video memory and GTX 1660 has 6\.0 GB/)
  assert.ok(a.seconds>=song*roformer.cpu)
  assert.match(a.warnings.at(-1)!,/take a while/)
  // A small model fits the same card.
  assert.deepEqual(advise(scnet,{...big,gpu:{name:'GTX 1660',vram:6}},'auto',song).warnings,[])
})

test('CPU: the slow estimate and RAM limits', ()=>{
  const a=advise(roformer,{ram:8,ramFree:5,gpu:null},'auto',song)
  assert.equal(a.device,'CPU')
  assert.match(a.warnings[0],/No GPU/)
  assert.match(a.warnings[1],/9\.2 GB of RAM on the CPU and this PC has 8\.0 GB/)
  assert.ok(Math.abs(a.seconds-624)<0.01)
  assert.match(advise(roformer,{ram:16,ramFree:6,gpu:null},'cpu',song).warnings[0],/free RAM/)
  assert.deepEqual(advise(scnet,{ram:8,ramFree:5,gpu:null},'cpu',song).warnings,[])
})

test('choosing CPU ignores the GPU', ()=>{
  assert.equal(advise(scnet,big,'cpu',song).device,'CPU')
})

test('durations read naturally', ()=>{
  assert.equal(duration(2),'5 s')
  assert.equal(duration(43),'45 s')
  assert.equal(duration(624),'10 min')
})

test('recommends the best-scoring model that fits this PC', ()=>{
  const models=[{id:'scnet',cost:scnet,rating:{}},{id:'sw',cost:roformer,rating:{bass:14.6,guitar:9}},
    {id:'6s',cost:{gpu:0.04,cpu:0.31,vram:1.5,ram:2.4},rating:{bass:11.4,guitar:5.3}}]
  assert.equal(recommend(models,big)!.id,'sw')
  assert.equal(recommend(models,{...big,gpu:{name:'GTX 1660',vram:6}})!.id,'6s')
  assert.equal(recommend(models,{ram:16,ramFree:10,gpu:null})!.id,'6s')
  assert.equal(recommend(models.slice(1,2),{ram:4,ramFree:2,gpu:null})!.id,'sw')
})
