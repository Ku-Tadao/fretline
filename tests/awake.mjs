// Manual check: the screen wake lock follows play/pause and the setting in the real WebView2.
// `node tests/awake.mjs [exe]`. Pass --powercfg to also snapshot `powercfg /requests` (asks for admin).
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { launch } from './launch.mjs'
const exe=process.argv.slice(2).find(a=>!a.startsWith('--'))
const {page,close}=await launch(exe)
const log=[]
page.on('console',m=>{if(m.text().startsWith('[awake]')){log.push(m.text());console.log(m.text())}})
const requests=label=>{
  if(!process.argv.includes('--powercfg')) return ''
  const out=process.env.TEMP+'\\fretline-powercfg.txt'
  execFileSync('powershell.exe',['-NoProfile','-Command',`Start-Process cmd -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '/c powercfg /requests > "${out}"'`])
  const text=readFileSync(out,'utf8')
  console.log('--- powercfg /requests',label,'---\n'+text.split(/\r?\n\r?\n/).find(s=>s.startsWith('DISPLAY')))
  return text
}
const held=()=>page.evaluate(()=>new Promise(r=>setTimeout(r,800)))
try{
  await page.waitForFunction(()=>Number(document.querySelector('#score')?.dataset.ready)>0)
  await page.locator('#play').click()
  await held()
  assert.match(log.at(-1)||'',/taken/)
  const playing=requests('while playing')
  await page.screenshot({path:'.cache/e2e/awake-playing.png'})
  await page.locator('#play').click()
  await held()
  assert.match(log.at(-1)||'',/released/)
  const paused=requests('after pause')
  if(playing) assert.ok(/DISPLAY:\r?\n(?!None)/.test(playing)&&/DISPLAY:\r?\nNone/.test(paused),'powercfg shows the request only while playing')
  // Setting off: playing takes no lock.
  await page.locator('[data-panel=settings]').click()
  await page.evaluate(()=>{const b=document.querySelector('#awake');b.checked=false;b.dispatchEvent(new Event('change'))})
  const before=log.length
  await page.locator('#play').click()
  await held()
  assert.equal(log.length,before,'no lock with the setting off')
  await page.locator('#play').click()
  await page.evaluate(()=>{const b=document.querySelector('#awake');b.checked=true;b.dispatchEvent(new Event('change'))})
  console.log('PASS wake lock')
}finally{await close()}
