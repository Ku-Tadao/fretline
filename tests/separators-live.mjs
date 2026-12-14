// Settings lists the installed stem models, Mix separates with the chosen one, and the setup guide runs.
// Run: node tests/separators-live.mjs   (after npm run release; needs at least two stem models installed)
import assert from 'node:assert/strict'
import { launch } from './launch.mjs'
const {page,errors,close}=await launch()
const tab=name=>page.locator(`[data-panel=${name}]`).click()
const open=async()=>{
  await page.locator('#open').click()
  await page.setInputFiles('#audioFile','.cache/fixtures/mix.wav')
  await page.locator('#load').click()
  await page.waitForSelector('#empty')
}
const card=id=>page.locator(`#panel [data-model="${id}"]`)
try{
  await tab('settings')
  await page.waitForSelector('#panel [data-model]')
  const models=await page.locator('#panel [data-model]').evaluateAll(o=>o.map(x=>({id:x.dataset.model,label:x.querySelector('b').textContent})))
  console.log('Installed:',models.map(m=>m.id).join(', '))
  assert.ok(models.length>=2,'install at least two stem models')
  assert.equal(await page.locator('#panel .models em').count(),1,'one model is marked best for this PC')
  for(const m of models){
    await open()
    await tab('settings')
    await card(m.id).click()
    assert.equal(await card(m.id).getAttribute('aria-checked'),'true')
    assert.match(await card(m.id).textContent(),/about \d+ (s|min) on the (GPU|CPU)/)
    await tab('mix')
    await page.waitForSelector(`#separatorAbout small:has-text("Uses ${m.label}")`)
    await page.locator('#separate').click()
    await page.waitForSelector('.channel',{timeout:180000})
    const toast=await page.locator('#toast').textContent()
    const names=await page.locator('.channel b').allTextContents()
    console.log(m.id,'→',names.join(' '),'·',toast)
    assert.ok(toast.includes(m.label),'separated with the chosen model')
    assert.ok(names.includes('Other'))
  }
  // The processor choice changes the estimate, and both choices are remembered.
  await tab('settings')
  await page.selectOption('#panel select[name=processor]','cpu')
  assert.match(await card(models[0].id).textContent(),/on the CPU/)
  await open()
  await tab('settings')
  assert.equal(await card(models.at(-1).id).getAttribute('aria-checked'),'true')
  assert.equal(await page.locator('#panel select[name=processor]').inputValue(),'cpu')
  await tab('mix')
  await page.waitForSelector('#separatorAbout button')
  await page.screenshot({path:'.cache/e2e/mix.png'})
  await tab('settings')
  await page.selectOption('#panel select[name=processor]','auto')
  await card('bs-roformer-sw').click().catch(()=>{})
  await page.locator('#panel').evaluate(p=>p.scrollTop=0)
  await page.screenshot({path:'.cache/e2e/settings-top.png'})
  await page.locator('#panel select[name=processor]').click()
  await page.waitForTimeout(300)
  await page.screenshot({path:'.cache/e2e/settings.png'})
  await page.keyboard.press('Escape')
  // The setup guide: three steps, then it closes.
  await page.locator('#guideAgain').click()
  for(const [i,title] of ['Welcome to Fretline','Choose a stem model',"You're set"].entries()){
    assert.equal(await page.locator('#setupTitle').textContent(),title)
    if(i===1) await page.waitForSelector('#setupBody [data-model]')
    await page.waitForTimeout(250)
    await page.screenshot({path:`.cache/e2e/guide-${i+1}.png`})
    await page.locator('#setupNext').click()
  }
  assert.equal(await page.locator('#setupDlg').evaluate(d=>d.open),false)
  assert.deepEqual(errors,[])
  console.log('PASS')
}finally{await close()}
