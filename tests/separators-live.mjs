// The Mix panel lists the installed stem models, and the chosen one is the one that separates.
// Run: node tests/separators-live.mjs   (after npm run release; needs at least two stem models installed)
import assert from 'node:assert/strict'
import { launch } from './launch.mjs'
const {page,errors,close}=await launch()
const open=async audio=>{
  await page.locator('#open').click()
  await page.setInputFiles('#audioFile','.cache/fixtures/'+audio)
  await page.locator('#load').click()
  await page.waitForSelector('#empty')
  await page.locator('[data-panel=mix]').click()
  await page.waitForFunction(()=>document.querySelector('#separator')?.options.length>0)
}
try{
  await open('mix.wav')
  const models=await page.locator('#separator option').evaluateAll(o=>o.map(x=>({id:x.value,label:x.textContent.replace(' (recommended)','')})))
  console.log('Installed:',models.map(m=>m.id).join(', '))
  assert.ok(models.length>=2,'install at least two stem models')
  for(const m of models){
    await open('mix.wav')
    await page.selectOption('#separator',m.id)
    await page.waitForSelector('#separatorAbout small:has-text("About ")')
    const about=await page.locator('#separatorAbout').textContent()
    assert.match(about,/About \d+ (s|min) on the (GPU|CPU)/)
    if(m.id==='bs-roformer-sw') assert.equal(await page.locator('#separatorAbout .rating .meter').count(),2)
    await page.selectOption('#processor','auto')
    await page.locator('#separate').click()
    await page.waitForSelector('.channel',{timeout:180000})
    const toast=await page.locator('#toast').textContent()
    const names=await page.locator('.channel b').allTextContents()
    console.log(m.id,'→',names.join(' '),'·',toast)
    assert.ok(toast.includes(m.label),'separated with the chosen model')
    assert.ok(names.includes('Other'))
  }
  // Switching to CPU changes the estimate.
  await open('mix.wav')
  await page.selectOption('#separator','bs-roformer-sw')
  await page.selectOption('#processor','cpu')
  assert.match(await page.locator('#separatorAbout').textContent(),/on the CPU/)
  await page.screenshot({path:'.cache/e2e/model-ratings.png'})
  await page.selectOption('#separator',models.at(-1).id)
  // The choice is remembered for the next recording.
  await open('mix.wav')
  assert.equal(await page.locator('#separator').inputValue(),models.at(-1).id)
  assert.deepEqual(errors,[])
  console.log('PASS')
}finally{await close()}
