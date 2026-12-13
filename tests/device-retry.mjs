// The production Windows binary and IPC with an isolated, deterministic worker.
// Never open a microphone or change the real installation, drivers or settings.
import assert from 'node:assert/strict'
import { copyFile,mkdir,mkdtemp,readFile,readdir,rm,writeFile } from 'node:fs/promises'
import { dirname,join,resolve } from 'node:path'
import { launch } from './launch.mjs'

const cache=resolve('.cache')
const testDir=await mkdtemp(join(cache,'device-retry-'))
const exe=join(testDir,'fretline.exe'), log=join(testDir,'engine','calls.txt')
const source=resolve(process.argv[2]||'src-tauri/target/release/fretline.exe')
const python=join(testDir,'runtime','python')
const worker=`from pathlib import Path
import json
import sys
import time
log = Path(__file__).with_name('calls.txt')
action = sys.argv[1]
calls = log.read_text().splitlines() if log.exists() else []
calls.append(action)
log.write_text('\\n'.join(calls))
config = json.load(sys.stdin)
def emit(kind, **fields):
    print(json.dumps(dict(type=kind, **fields)), flush=True)
if action == 'devices':
    n = calls.count(action)
    if n == 1:
        emit('result', data=dict(devices=[]))
    elif n == 2:
        emit('error', message='Simulated device failure')
    else:
        emit('result', data=dict(devices=[dict(id=11, name='Synthetic interface', driver='ASIO', channels=2, rate=48000, latency=3)]))
elif action == 'listen' and config.get('source') == 'file':
    emit('connected', sampleRate=44100, driver='Recorded file', channels=1, latency=0)
    time.sleep(2)
    emit('result', data={})
else:
    emit('error', message='Unexpected device operation')
`
let app
try{
  await mkdir(python,{recursive:true})
  await mkdir(dirname(log))
  await copyFile(source,exe)
  for(const name of await readdir('runtime/python',{withFileTypes:true})){
    if(name.isFile()) await copyFile(join('runtime/python',name.name),join(python,name.name))
  }
  await writeFile(join(testDir,'engine','worker.py'),worker)
  app=await launch(exe)
  const {page,errors}=app
  const click=id=>page.locator('#'+id).click()
  const ready=()=>page.waitForSelector('#inStart:not([disabled])')
  const calls=async()=> (await readFile(log,'utf8')).split(/\r?\n/)
  await click('live')
  await ready()
  assert.match(await page.locator('#panel').innerText(),/No hardware inputs found/)
  await page.locator('[data-mode=score]').click()
  await page.locator('[data-panel=mix]').click()
  await click('live')
  await page.waitForTimeout(500)
  assert.deepEqual(await calls(),['devices'])
  await click('rescan')
  await ready()
  assert.match(await page.locator('#panel').innerText(),/Device lookup failed/)
  await page.waitForTimeout(500)
  assert.deepEqual(await calls(),['devices','devices'])
  await page.setInputFiles('#playFile','.cache/fixtures/silence.wav')
  await click('inStart')
  await page.waitForSelector('#inStop')
  await click('inStop')
  await click('rescan')
  await ready()
  assert.equal(await page.locator('#inSource option[value="11"]').count(),1)
  assert.deepEqual(await calls(),['devices','devices','listen','devices'])
  assert.deepEqual(errors.filter(s=>!s.includes('Simulated device failure')),[])
  console.log('PASS empty result, lookup failure, recorded input, stop and explicit rescan')
}finally{
  if(app) await app.close()
  if(dirname(testDir)===cache&&testDir.startsWith(join(cache,'device-retry-')))
    await rm(testDir,{recursive:true,force:true,maxRetries:5,retryDelay:200})
}
