import assert from 'node:assert/strict'
import {test} from 'node:test'
import {TempoTrainer,trainerSettings} from '../src/tempo-trainer'

test('validates settings before touching the transport',()=>{
  assert.equal(trainerSettings(60,60,5,2),null)
  assert.equal(trainerSettings(60,100,0,2),null)
  assert.equal(trainerSettings(60,100,5,17),null)
  assert.equal(trainerSettings(60,100,5,1.5),null)
  assert.equal(trainerSettings(NaN,100,5,2),null)
  assert.deepEqual(trainerSettings(50,150,25,16),{start:50,target:150,step:25,every:16})
})

test('count unique wraps, carry progress through a clock restart and clamp to target',()=>{
  const trainer=new TempoTrainer(trainerSettings(60,68,5,2)!)
  assert.equal(trainer.observe(1,0),undefined)
  assert.equal(trainer.observe(1,1),undefined)
  assert.equal(trainer.observe(1,1),undefined)
  assert.equal(trainer.remaining,1)
  assert.equal(trainer.observe(2,0),undefined)
  assert.equal(trainer.observe(2,1),65)
  assert.equal(trainer.remaining,2)
  assert.equal(trainer.observe(3,2),68)
  assert.equal(trainer.done,true)
  assert.equal(trainer.observe(4,20),undefined)
})

test('a late animation frame can advance only one speed level',()=>{
  const trainer=new TempoTrainer(trainerSettings(60,100,5,2)!)
  assert.equal(trainer.observe(1,50),65)
  assert.equal(trainer.observe(2,0),undefined)
  assert.equal(trainer.observe(2,1),undefined)
  assert.equal(trainer.observe(2,2),70)
})
