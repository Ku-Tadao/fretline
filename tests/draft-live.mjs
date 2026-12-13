// Drafts (guitar, bass, chords, editing) and listening (recorded input through the live path).
import assert from 'node:assert/strict'
import { launch } from './launch.mjs'
const {page,errors,close}=await launch()
const shot=name=>page.screenshot({path:'.cache/e2e/'+name+'.png'})
const click=id=>page.locator('#'+id).click()
const pos=async()=>Number(await page.locator('#seek').inputValue())
const idle=()=>page.waitForSelector('#busy',{state:'hidden',timeout:120000})
const open=async(tab,audio)=>{
  await click('open')
  if(tab) await page.setInputFiles('#tabFile','.cache/fixtures/'+tab)
  if(audio) await page.setInputFiles('#audioFile','.cache/fixtures/'+audio)
  await click('load')
  await idle()
}
// A recording used as input stops by itself when the file ends.
const stopInput=async()=>{if(await page.locator('#inStop').count()) await click('inStop')}
const draft=async(kind)=>{
  await page.locator('[data-panel=draft]').click()
  await page.selectOption('#draftKind',kind)
  await click('makeDraft')
  await page.waitForTimeout(300)
  await idle()
}
try{
  // Guitar draft from a recording, then edit it.
  await open(null,'guitar.wav')
  await draft('guitar')
  let frets=await page.locator('#draft .fret').count()
  console.log('Guitar draft notes:',frets)
  assert.equal(frets,32)
  await shot('draft-guitar')
  await page.locator('#draft .fret').nth(3).click()
  await page.waitForSelector('#delNote')
  await click('delNote')
  assert.equal(await page.locator('#draft .fret').count(),31)
  await click('undo')
  assert.equal(await page.locator('#draft .fret').count(),32)
  await page.selectOption('#tuningPreset','Drop D')
  assert.match(await page.locator('#tuning').textContent(),/^D/)
  await click('seek').catch(()=>{})
  await page.locator('#seek').fill('1')
  await click('bar1')
  assert.match(await page.locator('#panel').innerText(),/Bar 1 is at 0:01/)
  console.log('Edited: delete, undo, Drop D re-fingering, bar 1 moved')

  // Exercise the real export button and reopen the same bytes. Capture only
  // this generated Blob so the test never writes to the user's Downloads.
  await page.evaluate(()=>{
    const create=URL.createObjectURL
    URL.createObjectURL=function(blob){
      if(blob.type.startsWith('application/vnd.recordare.musicxml')){
        window.exportedStudy=blob
        URL.createObjectURL=create
      }
      return create.call(URL,blob)
    }
    const prevent=e=>{
      if(!e.target.closest('a[download]')) return
      e.preventDefault()
      document.removeEventListener('click',prevent,true)
    }
    document.addEventListener('click',prevent,true)
  })
  await click('exportXml')
  const exported=await page.evaluate(()=>window.exportedStudy.text())
  assert.match(exported,/<score-partwise/)
  await click('open')
  await page.setInputFiles('#tabFile',{name:'roundtrip.musicxml',mimeType:'application/vnd.recordare.musicxml+xml',buffer:Buffer.from(exported)})
  await click('load')
  await idle()
  await page.waitForFunction(()=>document.querySelector('#source').textContent==='Tab playback'&&+document.querySelector('#score').dataset.ready>0)
  assert.match(await page.locator('#tuning').textContent(),/^D/)
  console.log('Reopened the exported MusicXML with its Drop D tuning')

  // Bass draft reaches the 5-string low B.
  await open(null,'bass.wav')
  await draft('bass')
  frets=await page.locator('#draft .fret').count()
  const tuning=await page.locator('#tuning').textContent()
  console.log('Bass draft notes:',frets,'tuning',tuning)
  assert.equal(frets,16)
  assert.match(tuning,/^B/)
  await shot('draft-bass')

  // Chord chart.
  await open(null,'chords.wav')
  await draft('chords')
  const labels=await page.locator('#draft .symbol:not(.again)').allTextContents()
  console.log('Chord chart:',labels.join(' '))
  for(const c of ['C','Am','F','G']) assert.ok(labels.includes(c),'missing '+c)
  await shot('draft-chords')

  // Listening: devices enumerate, then a recording plays the part into the scorer.
  await open('study.musicxml','guitar.wav')
  await page.locator('[data-panel=input]').click()
  await page.waitForSelector('#inStart:not([disabled])',{timeout:20000})
  const groups=await page.locator('#inSource optgroup').evaluateAll(g=>g.map(x=>x.label+': '+x.children.length))
  console.log('Input drivers:',groups.join(', '))
  await page.selectOption('#inSource','file')
  await page.setInputFiles('#playFile','.cache/fixtures/guitar.wav')
  await page.locator('[data-mode=score]').click()
  await click('inStart')
  await page.waitForFunction(()=>+document.querySelector('#seek').value>15.9,null,{timeout:40000})
  await page.waitForTimeout(600)
  const line=await page.locator('#scoreLine').textContent()
  console.log('Score with the part played correctly:',line)
  assert.ok(+line.split('%')[0]>=90,line)
  assert.match(await page.locator('#results').innerText(),/perfect/,'results card after a scored run')
  await shot('score')
  await stopInput()

  // Wait mode: playback must stop at each note and continue once it is played.
  await page.locator('[data-mode=wait]').click()
  await click('inStart')
  // The previous run left the playhead at the end; wait for this run to restart first.
  await page.waitForFunction(()=>+document.querySelector('#seek').value<1,null,{timeout:20000})
  await page.waitForFunction(()=>+document.querySelector('#seek').value>15,null,{timeout:45000})
  const waited=await page.locator('#waitLine').textContent()
  console.log('Wait mode with the recorded part:',waited)
  assert.ok(parseInt(waited)>=28&&parseInt(waited)<=32,waited)
  await stopInput()
  await page.waitForTimeout(300)
  // With silence as input, wait mode must hold at the first note, and Enter skips it.
  await page.selectOption('#inSource','file')
  await page.setInputFiles('#playFile','.cache/fixtures/silence.wav')
  await click('inStart')
  await page.waitForTimeout(1500)
  const held=await pos()
  assert.ok(held<0.1,'held at first note, position '+held)
  assert.match(await page.locator('#feedback').textContent(),/Play/)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  assert.ok(await pos()>held,'Enter skipped the note')
  await stopInput()
  assert.deepEqual(errors,[])
  console.log('PASS drafts and listening')
}catch(e){
  console.log(await page.locator('body').innerText().catch(()=>''),errors)
  await shot('draft-live-error')
  throw e
}finally{await close()}
