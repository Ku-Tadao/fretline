import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SCALES,degrees,guessKey,pitchSet } from '../src/scales.ts'

const sorted=(s:Set<number>)=>[...s].sort((a,b)=>a-b)

test('scale pitch sets',()=>{
  assert.deepEqual(sorted(pitchSet(0,'Major (Ionian)')),[0,2,4,5,7,9,11])
  assert.deepEqual(sorted(pitchSet(9,'Natural minor (Aeolian)')),[0,2,4,5,7,9,11]) // A minor = C major notes
  assert.deepEqual(sorted(pitchSet(4,'Minor pentatonic')),[2,4,7,9,11]) // E G A B D
  assert.deepEqual(sorted(pitchSet(9,'Blues')),[0,2,3,4,7,9]) // A C D D♯ E G
  assert.deepEqual(sorted(pitchSet(9,'Harmonic minor')),[0,2,4,5,8,9,11]) // A B C D E F G♯
  assert.equal(pitchSet(0,'Chromatic').size,12)
  assert.equal(pitchSet(0,'Whole tone').size,6)
  assert.equal(pitchSet(0,'nope').size,0)
  // Modes of C major share its notes.
  const c=sorted(pitchSet(0,'Major (Ionian)')).join()
  for(const [mode,root] of [['Dorian',2],['Phrygian',4],['Lydian',5],['Mixolydian',7],['Locrian',11]] as const)
    assert.equal(sorted(pitchSet(root,mode)).join(),c,mode)
  for(const [name,ivs] of Object.entries(SCALES)){
    assert.equal(ivs[0],0,name)
    assert.ok(ivs.every((x,i)=>x<12&&(i===0||x>ivs[i-1])),name)
  }
})

test('interval labels',()=>{
  assert.deepEqual([...degrees('Lydian').values()],['1','2','3','♯4','5','6','7'])
  assert.deepEqual([...degrees('Locrian').values()],['1','♭2','♭3','4','♭5','♭6','♭7'])
  assert.deepEqual([...degrees('Blues').values()],['1','♭3','4','♭5','5','♭7'])
})

test('key guess',()=>{
  const n=(pitches:number[],dur=0.5)=>pitches.map(pitch=>({pitch,dur}))
  // C major scale up and down, landing on C.
  assert.deepEqual({...guessKey(n([60,62,64,65,67,69,71,72,72,67,60]))!,fit:1},{root:0,scale:'Major (Ionian)',fit:1})
  // Same notes, but A and E carry the weight: A minor.
  const am=guessKey([...n([57,60,64,69,57,64],1),...n([59,62,65,67])])!
  assert.equal(am.root,9);assert.equal(am.scale,'Natural minor (Aeolian)')
  // E minor pentatonic riff, an octave down on a bass.
  const em=guessKey(n([28,31,33,35,38,40,28,28,35],0.4))!
  assert.equal(em.root,4);assert.equal(em.scale,'Natural minor (Aeolian)')
  assert.equal(guessKey([]),null)
})
