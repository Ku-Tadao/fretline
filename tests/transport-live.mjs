import assert from 'node:assert/strict'
import {launch} from './launch.mjs'
const {page,errors,close}=await launch()
const click=id=>page.locator('#'+id).click()
// Ten high notes on a two-second timeline. The recorded guitar fixture is
// deliberately in a different register, so even the last note must be missed.
const xml='<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Test</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>2</divisions><time><beats>5</beats><beat-type>4</beat-type></time></attributes><direction><sound tempo="150"/></direction>'+'<note><pitch><step>D</step><octave>6</octave></pitch><duration>1</duration><voice>1</voice><type>eighth</type></note>'.repeat(10)+'</measure></part></score-partwise>'
try {
  await click('open')
  await page.setInputFiles('#tabFile',{name:'tail.musicxml',mimeType:'application/vnd.recordare.musicxml+xml',buffer:Buffer.from(xml)})
  await click('load')
  await page.waitForFunction(()=>document.querySelector('#source').textContent==='Tab playback')
  assert.equal(await page.locator('#seek').getAttribute('max'),'2')
  await click('live')
  await page.waitForSelector('#inStart:not([disabled])')
  await page.selectOption('#inSource','file')
  await page.setInputFiles('#playFile','.cache/fixtures/guitar.wav')
  await page.locator('[data-mode=score]').click()
  await click('inStart')
  for(let i=0;i<2;i++){
    if(i===1)await click('play')
    await page.waitForFunction(()=>+document.querySelector('#seek').value<.4)
    await page.waitForSelector('#results:not([hidden])')
    const report=await page.locator('#results').innerText()
    assert.match(report,/10 missed/)
    console.log('EOF run',i+1,report.replaceAll('\n',' '))
  }
  await click('closeResults')
  await click('home')
  await page.locator('#seek').fill('1')
  await click('pointB')
  await click('play')
  for(let i=0;i<2;i++){
    await page.waitForFunction(()=>document.querySelector('#hudTrail').children.length>=3)
    await page.waitForFunction(()=>+document.querySelector('#seek').value<.2&&document.querySelector('#hudTrail').children.length===0)
    console.log('Loop reset',i+1)
  }
  assert.deepEqual(errors,[])
} catch(e) {console.error(await page.locator('body').innerText());throw e}
finally { await close() }
