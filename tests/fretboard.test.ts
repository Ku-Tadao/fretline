import { test } from 'node:test'
import assert from 'node:assert/strict'
Object.assign(globalThis,{localStorage:{getItem:()=>null,setItem(){}}})
const near=(x:number,y:number)=>assert.ok(Math.abs(x-y)<1e-9,x+' != '+y)
const { across,fretAt,row }=await import('../src/fretboard.ts')

test('left-handed flips every fret position around the centre, right-handed keeps it',()=>{
  for(let n=0;n<=22;n++){
    assert.equal(across(fretAt(n),false),fretAt(n))
    assert.ok(Math.abs(across(fretAt(n),true)-(100-fretAt(n)))<1e-9)
  }
  assert.equal(across(fretAt(0),true),100) // nut on the right
  assert.ok(Math.abs(across(fretAt(22),true))<1e-9)
})

test('string rows: high string on top by default, low string on top when asked',()=>{
  for(const count of [4,5,6,7,8]){
    near(row(1,count,false),50/count)
    near(row(count,count,true),50/count)
    for(let s=1;s<=count;s++) near(row(s,count,true),row(count-s+1,count,false))
    const rows=Array.from({length:count},(_,i)=>row(i+1,count,false))
    assert.deepEqual([...rows].sort((a,b)=>a-b),rows)
  }
})
