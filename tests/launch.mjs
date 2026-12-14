import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { resolve, join } from 'node:path'
import { readFile,mkdir,mkdtemp } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'

// Only the Fretline child receives these WebView2 test options. Never connect to a user's browser.
export async function launch(file=process.argv[2]||'src-tauri/target/release/fretline.exe',entry='studio') {
  const exe=resolve(file), cache=resolve('.cache/e2e')
  await mkdir(cache,{recursive:true})
  const profile=await mkdtemp(join(cache,'profile-'))
  const env={...process.env,WEBVIEW2_USER_DATA_FOLDER:profile,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port=0 --mute-audio --disable-background-timer-throttling --disable-renderer-backgrounding'}
  const child=spawn(exe,[],{env,windowsHide:true,stdio:['ignore','inherit','inherit'],cwd:cache})
  const errors=[]
  let browser
  async function close() {
    if(browser) await browser.close().catch(()=>{})
    if(child.exitCode===null) {
      const exit=once(child,'exit')
      child.kill()
      await Promise.race([exit,delay(2000)])
    }
  }
  try{
    let port
    for(let i=0;i<150&&!port;i++){
      if(child.exitCode!==null) throw Error('App exited '+child.exitCode)
      for(const path of [join(profile,'EBWebView','DevToolsActivePort'),join(profile,'DevToolsActivePort')]){
        const val=await readFile(path,'utf8').catch(()=>'')
        port=Number(val.split('\n')[0])
        if(port) break
      }
      if(!port) await delay(100)
    }
    if(!port) throw Error('No WebView2 endpoint in Fretline temporary profile')
    browser=await chromium.connectOverCDP('http://127.0.0.1:'+port)
    const ctx=browser.contexts()[0]
    const page=ctx.pages()[0]||await ctx.waitForEvent('page',{timeout:8000})
    page.on('console',m=>{
      if(['error','warning'].includes(m.type())){
        console.log('[WebView]',m.text().slice(0,400))
        if(m.type()==='error') errors.push(m.text().slice(0,400))
      }
    })
    page.on('pageerror',e=>{console.error('[JS]',String(e));errors.push(String(e))})
    page.setDefaultTimeout(12000)
    // A fresh profile would open the first-run guide over everything.
    await page.waitForSelector('#setupDlg',{state:'attached'})
    await page.evaluate(()=>{localStorage.setItem('fretline.setup','1');document.querySelector('#setupDlg')?.close()})
    if(entry==='studio'){
      await page.locator('#resume').click()
      await page.locator('#studioTools').click()
    }
    console.log('Launched',exe,'PID',child.pid)
    return {page,ctx,child,errors,close}
  }catch(e){ await close(); throw e }
}
