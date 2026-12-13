import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { TakeStore,cut,encodeWav,songKey,songTimeAt,type Disk,type NewTake } from '../src/takes.ts'

function memory(){
  const files=new Map<string,Uint8Array>()
  const disk:Disk={
    list:async()=>[...files].map(([name,d])=>({name,size:d.length})),
    read:async n=>{const d=files.get(n);if(!d)throw Error('missing '+n);return d},
    write:async(n,d)=>{files.set(n,d)},
    remove:async n=>{files.delete(n)},
  }
  return {files,disk}
}
const meta=(song:string,date:number):NewTake=>({song,title:song,start:1,end:3,speed:1,accuracy:null,rate:48000,date})

test('takes are kept per song, newest first, and deleted with their audio',async()=>{
  const {files,disk}=memory()
  const store=new TakeStore(disk)
  const a=(await store.add(meta('a',1),new Uint8Array(10))).take
  const b=(await store.add({...meta('a',2),accuracy:0.9},new Uint8Array(20))).take
  await store.add(meta('b',3),new Uint8Array(30))
  assert.deepEqual((await store.list('a')).map(t=>t.id),[b.id,a.id])
  assert.equal((await store.list('a'))[0].accuracy,0.9)
  assert.equal(await store.usage(),60)
  assert.equal((await store.audio(a.id)).length,10)
  await store.remove(a.id)
  assert.equal(files.has(a.id+'.wav'),false)
  assert.deepEqual((await store.list('a')).map(t=>t.id),[b.id])
  // A fresh store over the same folder sees the same takes.
  assert.equal((await new TakeStore(disk).list()).length,2)
})

test('the cap evicts the oldest takes first and refuses a take larger than the cap',async()=>{
  const {files,disk}=memory()
  const store=new TakeStore(disk,100)
  const first=(await store.add(meta('a',1),new Uint8Array(40))).take
  const second=(await store.add(meta('b',2),new Uint8Array(40))).take
  const {evicted}=await store.add(meta('a',3),new Uint8Array(40))
  assert.deepEqual(evicted.map(t=>t.id),[first.id])
  assert.equal(files.has(first.id+'.wav'),false)
  assert.deepEqual((await store.list()).map(t=>t.date),[3,2])
  assert.ok(await store.usage()<=100)
  await assert.rejects(store.add(meta('a',4),new Uint8Array(101)),/larger than/)
  assert.ok(files.has(second.id+'.wav'),'a refused take deletes nothing')
})

test('same-millisecond takes get distinct ids, a damaged index and orphan audio are cleaned up',async()=>{
  const {files,disk}=memory()
  const store=new TakeStore(disk)
  const [x,y]=await Promise.all([store.add(meta('a',5),new Uint8Array(4)),store.add(meta('a',5),new Uint8Array(4))])
  assert.notEqual(x.take.id,y.take.id)
  files.set('stray.wav',new Uint8Array(8))
  files.delete(y.take.id+'.wav')
  assert.deepEqual((await store.list()).map(t=>t.id),[x.take.id])
  assert.equal(files.has('stray.wav'),false)
  files.set('takes.json',new TextEncoder().encode('{not json'))
  assert.deepEqual(await store.list(),[])
  assert.equal(files.has(x.take.id+'.wav'),false,'audio without metadata is not kept forever')
})

test('WAV header and song keys',()=>{
  const wav=encodeWav(new Int16Array([0,32767,-32768]),44100)
  const view=new DataView(wav.buffer)
  assert.equal(new TextDecoder().decode(wav.slice(0,4)),'RIFF')
  assert.equal(view.getUint32(24,true),44100)
  assert.equal(view.getUint32(40,true),6)
  assert.equal(view.getInt16(46,true),32767)
  assert.equal(songKey(' Tidal Study ',16.04),songKey('tidal study',16))
})

// The take must put each attack at the same song time the scorer judged it at.
// Replays the recorded guitar fixture's detector output as live input with latency and IPC jitter.
test('a cut take lines up with the scorer strike times, at any speed and offset',()=>{
  const events=JSON.parse(readFileSync('.cache/fixtures/events-guitar.json','utf8')) as {time:number;onset:number|null}[]
  const rate=44100
  for(const [speed,offset,origin] of [[1,0.12,0],[0.75,0.2,4],[1.25,0.05,2]]){
    // Song position when each event reaches the app; strikeTime() subtracts (age + offset) × speed.
    const strike=(e:{time:number},age:number,jitter:number)=>origin+(e.time+offset+jitter)*speed-(age+offset)*speed
    const pairs=events.map((e,i)=>strike(e,0,((i*7919)%13-6)/1000)-e.time*speed)
    const written=Math.round(events.at(-1)!.time*rate)
    const c=cut(pairs,speed,rate,origin,origin+100,written,rate*960)
    assert.ok(c.first===0&&c.last===written)
    const take={start:c.start,speed,rate}
    for(const e of events.filter(e=>e.onset!==null)){
      const scorer=strike(e,e.onset!,0)
      const sample=Math.round((e.time-e.onset!)*rate)-c.first
      assert.ok(Math.abs(songTimeAt(take,sample)-scorer)<0.007,`speed ${speed}: ${songTimeAt(take,sample)} vs ${scorer}`)
    }
  }
  // Clipped to what the ring still holds.
  const c=cut([0,0,0],1,100,0,50,4000,1000)
  assert.deepEqual([c.first,c.last,c.start,c.end],[3000,4000,30,40])
})
