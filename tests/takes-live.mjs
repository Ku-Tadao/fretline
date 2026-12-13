// Record takes from the recorded guitar fixture, check their alignment against the scorer,
// play one with the song, export it and delete takes. Takes go to a temporary folder.
import assert from 'node:assert/strict'
import { mkdir,mkdtemp,readFile,readdir } from 'node:fs/promises'
import { resolve,join } from 'node:path'
await mkdir('.cache/e2e',{recursive:true})
const dir=process.env.FRETLINE_TAKES=await mkdtemp(resolve('.cache/e2e/takes-'))
const {launch}=await import('./launch.mjs')
const {page,errors,close}=await launch()
const click=sel=>page.locator(sel).click()
const index=async()=>JSON.parse(await readFile(join(dir,'takes.json'),'utf8'))

/** Attacks in a mono 16-bit WAV: first sample above 0.03 after 30 ms below 0.01. */
function attacks(wav){
  const view=new DataView(wav.buffer,wav.byteOffset),rate=view.getUint32(24,true),n=(wav.length-44)/2
  const out=[];let quiet=0
  for(let i=0;i<n;i++){
    const x=Math.abs(view.getInt16(44+i*2,true))/32768
    if(x>0.03&&quiet>=rate*0.03) out.push(i)
    quiet=x<0.01?quiet+1:x>0.03?0:quiet
  }
  return {rate,out}
}

async function recordFile(){
  await page.waitForSelector('#inStart:not([disabled])')
  await page.selectOption('#inSource','file')
  await page.setInputFiles('#playFile','.cache/fixtures/guitar.wav')
  await click('#record')
  assert.match(await page.locator('#record').innerText(),/next play/)
  await click('#inStart')
  await page.waitForSelector('#record.rec:has-text("Stop recording")')
  await page.waitForSelector('#results:not([hidden])',{timeout:40000})
}

try{
  await click('#open')
  await page.setInputFiles('#tabFile','.cache/fixtures/study.musicxml')
  await click('#load')
  await page.waitForFunction(()=>document.querySelector('#source').textContent==='Tab playback')
  await click('#live')
  await page.locator('[data-mode=score]').click()
  await recordFile()
  await page.waitForSelector('.take')
  const report=await page.locator('#results').innerText()
  const [take]=await index()
  console.log('Take',JSON.stringify(take),'|',report.replaceAll('\n',' '))
  assert.ok(take.accuracy>0.85,'scored take keeps its accuracy')
  assert.equal(take.speed,1)
  assert.ok(take.start<0.05&&take.end>15,'one whole pass')

  // Alignment: every attack in the take, in song time, against the chart and the scorer's mean offset.
  const {rate,out}=attacks(await readFile(join(dir,take.id+'.wav')))
  const errs=out.map(i=>take.start+i/rate*take.speed).map(t=>t-Math.round(t/0.5)*0.5)
  assert.ok(errs.length>=30,`found ${errs.length} attacks`)
  const mean=errs.reduce((s,e)=>s+e,0)/errs.length
  const ms=/about (\d+) ms (early|late)/.exec(report)
  const scorer=ms?(+ms[1])*(ms[2]==='early'?-1:1)/1000:0
  console.log(`Take attacks: mean ${(mean*1000).toFixed(1)} ms, worst ${(Math.max(...errs.map(Math.abs))*1000).toFixed(1)} ms; scorer mean ${scorer*1000} ms`)
  assert.ok(Math.max(...errs.map(Math.abs))<0.02,'attacks sit on the notes')
  assert.ok(Math.abs(mean-scorer)<0.015,'take timing agrees with the scorer')

  await click('#closeResults')
  await page.locator('#takeList').scrollIntoViewIfNeeded()
  await page.screenshot({path:'.cache/e2e/takes.png'})

  // Play it with the song: transport moves, button flips to Stop, balance can change while playing.
  await click('.take [data-act=play]')
  await page.waitForSelector('.take [aria-label="Stop take"]')
  await page.waitForFunction(()=>+document.querySelector('#seek').value>0.6)
  await page.locator('#takeBalance').fill('100')
  await click('.take [data-act=play]')
  await page.waitForSelector('.take [aria-label="Play take"]')
  assert.equal(await page.locator('#play').getAttribute('aria-label'),'Play')

  // Export: capture the download the page starts instead of writing to Downloads.
  await page.evaluate(()=>{
    const make=URL.createObjectURL
    URL.createObjectURL=blob=>{window.__blob=blob;return make(blob)}
    HTMLAnchorElement.prototype.click=function(){
      window.__exported=window.__blob.arrayBuffer().then(b=>({name:this.download,size:b.byteLength,head:new TextDecoder().decode(b.slice(0,4))}))
    }
  })
  await click('.take [data-act=export]')
  await page.waitForFunction(()=>window.__exported)
  const exported=await page.evaluate(()=>window.__exported)
  console.log('Exported',exported)
  assert.equal(exported.head,'RIFF')
  assert.equal(exported.size,take.bytes)
  assert.match(exported.name,/^Tidal\sStudy take .*\.wav$/)

  // A second take, then delete one and clear the rest.
  await recordFile()
  await page.waitForFunction(()=>document.querySelectorAll('.take').length===2)
  await page.locator('.take [data-act=delete]').first().click()
  await page.waitForFunction(()=>document.querySelectorAll('.take').length===1)
  await click('#clearTakes')
  await click('#clearTakes:has-text("Delete all 1")')
  await page.waitForSelector('#takeList:has-text("No takes")')
  assert.deepEqual((await readdir(dir)).filter(f=>f.endsWith('.wav')),[])
  assert.deepEqual(await index(),[])
  assert.deepEqual(errors,[])
  console.log('PASS takes')
}catch(e){
  console.error(await page.locator('body').innerText().catch(()=>''))
  await page.screenshot({path:'.cache/e2e/takes-error.png'}).catch(()=>{})
  throw e
}finally{await close()}
