import { invoke } from '@tauri-apps/api/core'
import { job,pushAudio,features,type InputEvent,type Connected } from './native'
import { pitchName,clamp } from './music'
import { Scorer,WaitCursor,matches,type Judgement } from './scoring'
import { $,button,esc,icon,input,problem,select,set,tell } from './ui'
import type { Studio } from './studio'
import { beginTake,endTake,noteInput,stopTake,takeListening,takeRecording,takesPanel } from './takes-ui'

type Device={id:number;name:string;driver:string;channels:number;rate:number;latency:number}
type Mode='off'|'wait'|'score'

const state={
  devices:[] as Device[],
  discovery:'idle' as 'idle'|'loading'|'ready'|'error',
  released:Promise.resolve() as Promise<void>,
  running:undefined as AbortController|undefined,
  connected:undefined as Connected|undefined,
  file:undefined as File|undefined,
  last:undefined as InputEvent|undefined,
  mode:'off' as Mode,
  offset:Number(localStorage.getItem('fretline.offset')||0), // seconds, input+output latency
  scorer:undefined as Scorer|undefined,
  waiting:-1,
  struck:false,
  fileMode:false,
  waited:0,
  lastOnset:-1e9,
  cursor:new WaitCursor(),
  turn:0,ran:false,
  streak:0,best:0,points:0,
  recent:[] as {at:number;e:InputEvent}[],
  calibrating:undefined as {clicks:number[];hits:number[]}|undefined,
}
/** Accuracy of the current score run, for a take. */
function accuracy(){
  const s=state.mode==='score'?state.scorer?.stats():undefined
  return s?.total?s.accuracy:null
}
const icons:Record<Judgement,string>={perfect:'Perfect',good:'Good',miss:'Miss'}
const EARLY_MS=250

// A read-only view of real judgements for the highway. Do not infer hits
// from the playback cursor, especially when no instrument is connected.
export type PracticeMark={index:number;grade:Judgement;stamp:number}
const marks:PracticeMark[]=[]
/** Input is connected and Wait or Score mode is judging it. */
export const practising=()=>!!state.connected&&state.mode!=='off'
export const practiceMarks=():readonly PracticeMark[]=>marks
function mark(index:number,grade:Judgement){
  const stamp=performance.now()
  while(marks.length&&(marks.length>=24||stamp-marks[0].stamp>650)) marks.shift()
  marks.push({index,grade,stamp})
}

function header(){
  const live=$('live')
  live.classList.toggle('on',!!state.connected)
  live.querySelector('span')!.textContent=state.connected?state.connected.driver:state.running?'Connecting…':'Input off'
  $('hud').hidden=!(state.mode==='score'&&state.connected)
  $('practiceStats').hidden=$('hud').hidden
  if($('liveMix'))input('liveMix').disabled=!state.connected
}

// Streak multiplier: every 8 notes in a row adds one, up to four times the points.
const multiplier=()=>Math.min(4,1+Math.floor(state.streak/8))

export const stageMultiplier=()=>state.connected&&state.mode==='score'?multiplier():1

/** One judged note: keep the streak and points, and update the live scoreboard on the stage. */
function judged(index:number,j:Judgement,dt=0){
  mark(index,j)
  const before=multiplier()
  state.streak=j==='miss'?0:state.streak+1
  state.best=Math.max(state.best,state.streak)
  const mult=multiplier()
  if(j!=='miss') state.points+=(j==='perfect'?100:50)*mult
  flash(mult>before?`×${mult} multiplier`:icons[j]+(j==='good'?(dt<0?' · early':' · late'):''),j)
  const trail=$('hudTrail')
  trail.insertAdjacentHTML('beforeend',`<i class="${j}"></i>`)
  while(trail.children.length>28) trail.firstChild!.remove()
  scoreboard(true)
}

function scoreboard(bump=false){
  const hud=$('hud'),mult=multiplier(),s=state.scorer?.stats()
  hud.dataset.heat=String(mult)
  hud.style.setProperty('--progress',mult===4?'100%':(state.streak%8)*12.5+'%')
  set('hudStreak',String(state.streak))
  set('practiceScore',(s?.total?Math.round(s.accuracy*100)+'%':'—')+' accuracy   ·   '+state.streak+' streak')
  set('hudMult',mult>1?'×'+mult:'')
  set('hudScore',state.points.toLocaleString('en'))
  set('hudAcc',s?.total?Math.round(s.accuracy*100)+'% accuracy':'Play along to score')
  if(!bump) return
  // Restart the pop animation on the streak number.
  const n=$('hudStreak')
  n.classList.remove('bump');void n.offsetWidth;n.classList.add('bump')
}

async function loadDevices(app:Studio){
  if(state.running||state.discovery==='loading') return
  state.discovery='loading'
  if(app.selected==='input') inputPanel(app)
  try{
    // Discovery and capture occupy the same native slot. Wait for a stopped
    // stream to release it rather than continuously retrying on failure.
    await state.released
    const r=await job<{devices:Device[]}>('devices',{},new AbortController().signal,()=>{})
    state.devices=r.devices
    state.discovery='ready'
  }catch(e){state.devices=[]; state.discovery='error'; problem(e)}
  if(app.selected==='input') inputPanel(app)
}

// The same mono ring feeds recorded takes, tuning and optional monitoring.
// Schedule short contiguous buffers on the output clock, skipping stale audio.
let monitor:GainNode|undefined
let through=0,nextOutput=0,reading=false
export const hasInput=()=>!!state.connected
export const monitorVolume=()=>monitor?.gain.value??0
export function setMonitor(app:Studio,volume:number){
  const ctx=app.audio.context
  if(!monitor){
    monitor=ctx.createGain()
    monitor.connect(ctx.destination)
  }
  monitor.gain.value=clamp(volume,0,1)
  if(volume)void ctx.resume()
}
async function listenBack(app:Studio,time:number){
  const bus=monitor,rate=state.connected?.sampleRate
  if(!rate||!bus?.gain.value||reading)return
  const end=Math.round(time*rate/512)*512
  const first=Math.max(through,end-Math.max(2048,Math.round(rate*.08)))
  if(end<=first)return
  reading=true
  try{
    const ctx=app.audio.context
    const buf=ctx.createBuffer(1,end-first,rate),out=buf.getChannelData(0)
    for(let i=first;i<end;){
      const offset=i%(960*rate)
      const pcm=new Int16Array(await invoke<ArrayBuffer>('read_input',{offset:offset*2,length:(end-i)*2}))
      const n=Math.min(pcm.length,end-i,960*rate-offset)
      if(!n)return
      for(let j=0;j<n;j++)out[i-first+j]=pcm[j]/32768
      i+=n
    }
    if(monitor!==bus||!bus.gain.value)return
    through=end
    if(nextOutput<ctx.currentTime||nextOutput>ctx.currentTime+.12)nextOutput=ctx.currentTime+.025
    const src=ctx.createBufferSource()
    src.buffer=buf;src.connect(bus);src.start(nextOutput)
    nextOutput+=buf.duration
  }catch(e){bus.gain.value=0;problem(e)}
  finally{reading=false}
}

function stop(){
  monitor?.disconnect()
  monitor=undefined;through=nextOutput=0
  if($('liveMix'))input('liveMix').value='0'
  marks.length=0
  state.running?.abort()
  state.running=undefined
  state.connected=undefined
  state.last=undefined
  header()
}

async function start(app:Studio){
  if(state.running||state.discovery==='loading') return
  const ctrl=new AbortController()
  state.running=ctrl
  header()
  const source=select('inSource').value
  state.fileMode=source==='file'
  let options:object
  try{
    if(source==='file'){
      if(!state.file) throw Error('Choose a recording of your playing first.')
      const data=await app.audio.decode(state.file)
      ctrl.signal.throwIfAborted()
      await pushAudio(null,data,ctrl.signal)
      options={source:'file'}
    } else {
      const dev=state.devices.find(d=>d.id===+source)
      if(!dev) throw Error('Choose an input device.')
      options={device:dev.id,channel:+select('inChannel').value,exclusive:input('exclusive')?.checked??false}
    }
    await state.released
    ctrl.signal.throwIfAborted()
  }catch(e){
    if(state.running===ctrl){ stop(); problem(e); if(app.selected==='input') inputPanel(app) }
    return
  }
  state.released=job<void>('listen',options,ctrl.signal,e=>{
    if(e.type==='connected'){
      state.connected=e
      header()
      if(app.selected==='input') inputPanel(app)
      // A recording used as input starts together with the song, like playing along live.
      if(source==='file'){app.seek(app.audio.loop?app.audio.a:0);void app.play(false)}
      else reset(app)
    } else if(e.type==='input') onInput(app,e)
  }).catch(e=>{if(!ctrl.signal.aborted) problem(e)}).finally(()=>{
    if(state.running===ctrl){stop();if(app.selected==='input') inputPanel(app)}
  })
}

/** Recording time, not score time: alignment anchors change the spacing of
 * expected notes, never the number of real milliseconds an attack was late. */
function strikeTime(app:Studio,e:InputEvent,age:number){
  const a=app.audio
  if(state.fileMode){
    const t=e.time*a.speed
    return (a.loop?a.a+t%(a.b-a.a):t)-age*a.speed
  }
  return a.position-(age+state.offset)*a.speed
}

function onInput(app:Studio,e:InputEvent){
  state.last=e
  void listenBack(app,e.time)
  if(app.audio.playing) noteInput(app,e,strikeTime(app,e,0),accuracy)
  const clock=performance.now()
  if(e.onset!==null) state.lastOnset=clock
  // Recent readings shortly after an attack, so a note played just before the wait counts.
  state.recent=state.recent.filter(r=>clock-r.at<EARLY_MS)
  if(clock-state.lastOnset<EARLY_MS) state.recent.push({at:clock,e})
  if(state.calibrating&&e.onset!==null){
    const ctx=app.audio.context
    state.calibrating.hits.push(ctx.currentTime-e.onset)
  }
  const shift=app.audio.shift
  if(state.mode==='wait'&&state.waiting>=0){
    if(e.onset!==null) state.struck=true
    const t=app.events[state.waiting]
    if(t&&state.struck&&matches(e,t.pitches,shift)){
      mark(state.waiting,'good')
      flash('Good','good')
      state.waited++
      consumeWait()
      void app.play(false)
    }
  }
  // A recording carries its own clock, so it can score while playback is still starting.
  if(state.mode==='score'&&state.ran&&state.scorer&&!app.audio.counting&&(app.audio.playing||state.fileMode)){
    scoreTurn(app)
    const sp=app.audio.speed
    if(e.onset!==null) state.scorer.onset(strikeTime(app,e,e.onset),sp)
    const hit=state.scorer.reading(strikeTime(app,e,0),e,sp,shift)
    if(hit) judged(hit.index,hit.judgement,hit.dt)
  }
  meter()
}

function flash(text:string,kind:string){
  const f=$('feedback')
  f.textContent=text
  // Restart the animation even when the same judgement repeats.
  f.className='';void f.offsetWidth;f.className=kind
  clearTimeout(Number(f.dataset.timer))
  // The wait prompt stays until the note is played.
  if(kind!=='wait') f.dataset.timer=String(window.setTimeout(()=>{f.textContent='';f.className=''},700))
}

function meter(){
  const e=state.last
  const bar=$('inLevel')
  if(!bar) return
  bar.style.width=clamp(Math.sqrt((e?.level||0)*8)*100,0,100)+'%'
  set('inNote',e?.midi!=null?pitchName(e.midi):'–')
  set('inCents',e?.midi!=null?(e.cents>0?'+':'')+e.cents+' cents':'')
  const needle=$('inNeedle')
  needle.hidden=e?.midi==null
  needle.style.left=50+clamp(e?.cents||0,-50,50)+'%'
  needle.classList.toggle('tuned',Math.abs(e?.cents||0)<=5)
  if($('waitLine')) set('waitLine',state.waited+' notes played in wait mode')
  if(state.scorer&&$('scoreLine')) {
    const s=state.scorer.stats()
    set('scoreLine',s.total?`${Math.round(s.accuracy*100)}% · ${s.perfect} perfect · ${s.good} good · ${s.miss} missed`:'Play along to score.')
  }
}

function forgetAttack(){
  state.waiting=-1
  state.struck=false
  state.recent=[]
  state.lastOnset=-1e9
}

function consumeWait(){
  state.cursor.consume()
  forgetAttack()
}

function reset(app:Studio,position=app.audio.position){
  if(takeRecording()) void endTake(app,accuracy()) // a seek, loop turn or mode change ends the pass
  marks.length=0
  const a=app.audio
  forgetAttack()
  state.waited=0
  state.turn=a.loopTurn
  const from=Math.max(a.loop?a.a:0,position-0.002)
  const until=a.loop?a.b:a.duration
  if(state.ran&&state.scorer) record(app,state.scorer) // a loop pass or a seek mid-run
  if(state.mode==='wait') state.cursor.reset(app.events,t=>app.toAudio(t),from,until)
  state.scorer=state.mode==='score'?Scorer.forRecording(app.events,t=>app.toAudio(t),from,until):undefined
  state.ran=!!state.connected&&a.playing
  $('feedback').textContent=''
  $('results').hidden=true
  state.streak=state.best=state.points=0
  $('hudTrail').replaceChildren()
  header()
  scoreboard()
  meter()
}

/** Each A–B pass has a fresh score and no queued attacks from the last pass.
 * Check both on animation ticks and on input: either can arrive first at A. */
function scoreTurn(app:Studio){
  const a=app.audio
  if(a.loop&&a.playing&&state.turn!==a.loopTurn) reset(app,a.a)
}

const record=(app:Studio,sc:Scorer)=>app.overview.record(sc.bars(app.bars.map(b=>app.toAudio(b.start))))

/** After a scored run: the result, timing tendency and the weakest bars, each one click from a loop. */
function summary(app:Studio){
  const sc=state.scorer,card=$('results')
  if(!state.ran||state.mode!=='score'||!sc) return
  state.ran=false
  // At natural EOF the ordinary confirmation window can outlive playback.
  // Manual pause must not penalise the unplayed remainder of the song.
  if(!app.audio.loop&&app.audio.position>=app.audio.duration){
    for(const i of sc.finish()) judged(i,'miss')
    meter()
  }
  record(app,sc)
  const s=sc.stats()
  if(s.total<8) return
  const weak=sc.bars(app.bars.map(b=>app.toAudio(b.start))).filter(b=>b.hit<b.total).sort((a,b)=>a.hit/a.total-b.hit/b.total).slice(0,3)
  const ms=Math.round(s.meanOffset*1000)
  card.innerHTML=`<button id="closeResults" aria-label="Close">${icon('close')}</button>
    <strong>${Math.round(s.accuracy*100)}<small>%</small></strong>
    <p><b>${state.points.toLocaleString('en')}</b> points · best streak <b>${state.best}</b></p>
    <p>${s.perfect} perfect · ${s.good} good · ${s.miss} missed</p>
    <p>${s.perfect+s.good<8?'':Math.abs(ms)<15?'Your timing is centred.':`You play about ${Math.abs(ms)} ms ${ms<0?'early':'late'} on average.`}</p>
    ${weak.length?`<h3>Practise these</h3><div class="row wrap">${weak.map(b=>`<button data-bar="${b.bar}">Bar ${app.bars[b.bar].no+1} · ${b.hit} of ${b.total}</button>`).join('')}</div>`:'<h3>Every bar clean</h3>'}`
  card.hidden=false
  $('closeResults').onclick=()=>card.hidden=true
  for(const b of card.querySelectorAll<HTMLElement>('[data-bar]')) b.onclick=()=>{
    const bar=app.bars[+b.dataset.bar!]
    app.audio.update({a:app.toAudio(bar.start),b:Math.min(app.audio.duration,app.toAudio(bar.end)),loop:true})
    app.seek(app.audio.a)
    tell('Looping bar '+(bar.no+1)+'. Press Space to play.')
  }
}

async function calibrate(app:Studio){
  if(!state.connected) return tell('Start an input first.',true)
  app.pause()
  const ctx=app.audio.context
  await ctx.resume()
  const beat=60/90,first=ctx.currentTime+1.2
  const clicks=Array.from({length:8},(_,i)=>first+i*beat)
  for(const t of clicks){
    const osc=ctx.createOscillator(),gain=ctx.createGain()
    osc.frequency.value=1500
    gain.gain.setValueAtTime(0.4,t);gain.gain.exponentialRampToValueAtTime(0.001,t+0.06)
    osc.connect(gain).connect(ctx.destination);osc.start(t);osc.stop(t+0.07)
  }
  state.calibrating={clicks,hits:[]}
  tell('Play one note on each of the 8 clicks.')
  await new Promise(r=>setTimeout(r,(1.2+8*beat+0.4)*1000))
  const {hits}=state.calibrating
  state.calibrating=undefined
  // Pair each click with the closest attack and take the median difference.
  const diffs=clicks.map(c=>hits.reduce((b,h)=>Math.abs(h-c)<Math.abs(b-c)?h:b,Infinity)-c)
    .filter(d=>Math.abs(d)<0.35).sort((a,b)=>a-b)
  if(diffs.length<5) return tell(`Only ${diffs.length} of 8 clicks were matched. Check the input level and try again.`,true)
  const median=diffs[Math.floor(diffs.length/2)]
  state.offset=Math.round(median*1000)/1000
  localStorage.setItem('fretline.offset',String(state.offset))
  tell('Latency offset set to '+Math.round(state.offset*1000)+' ms.')
  inputPanel(app)
}

export function inputPanel(app:Studio){
  if(state.discovery==='idle'){void loadDevices(app);return true}
  const scanning=state.discovery==='loading'
  const pane=$('panel')
  const groups=new Map<string,Device[]>()
  for(const d of state.devices) groups.set(d.driver,[...(groups.get(d.driver)||[]),d])
  const order=['ASIO','Windows WASAPI','Windows WDM-KS','Windows DirectSound','MME']
  const sorted=[...groups.entries()].sort((a,b)=>(order.indexOf(a[0])+99)%99-(order.indexOf(b[0])+99)%99)
  const chosen=localStorage.getItem('fretline.device')||''
  pane.innerHTML=`
    <div class="row"><h2>Input</h2><div class="spacer"></div>${state.running?`<button id="inStop">Stop</button>`:''}</div>
    <div class="stack">
      <label>Source<select id="inSource">
        ${sorted.map(([driver,list])=>`<optgroup label="${esc(driver)}">${list.map(d=>`<option value="${d.id}" ${String(d.id)===chosen?'selected':''}>${esc(d.name)}</option>`).join('')}</optgroup>`).join('')}
        <optgroup label="Testing"><option value="file" ${chosen==='file'?'selected':''}>Recording of my playing…</option></optgroup>
      </select></label>
      ${state.running?'':`<button id="rescan" ${scanning?'disabled':''}>${scanning?'Looking for devices…':'Refresh devices'}</button>
      ${!scanning&&!state.devices.length?`<small>${state.discovery==='error'?'Device lookup failed.':'No hardware inputs found.'} Use a recording or refresh the device list.</small>`:''}`}
      <div id="inDetail"></div>
      ${state.running?'':`<button class="primary full" id="inStart">${icon('mic')} Start input</button>`}
      <small>ASIO gives the lowest latency with an audio interface. WASAPI exclusive suits a Rocksmith cable. Microphones work through any driver; use headphones so the song doesn't leak in.</small>
    </div>
    <div class="tunerbox stack">
      ${state.connected?'':'<small class="tunerHelp">Start an input, then play one open string at a time.</small>'}
      <div class="row"><b id="inNote" class="tuner">–</b><span id="inCents"></span><span class="spacer"></span><small>${state.connected?`${esc(state.connected.driver)} · ${state.connected.sampleRate} Hz${state.connected.latency?` · ${state.connected.latency} ms driver latency`:''}`:''}</small></div>
      <div class="needle" title="Tuning: centre is in tune"><i id="inNeedle"></i></div>
      <div class="meter" title="Input level"><i id="inLevel"></i></div>
    </div>
    <hr><div class="stack">
      <h3>Practice mode</h3>
      <div class="segmented" role="radiogroup">${(['off','wait','score'] as Mode[]).map(m=>`<button data-mode="${m}" aria-pressed="${state.mode===m}">${{off:'Listen',wait:'Wait mode',score:'Score'}[m]}</button>`).join('')}</div>
      <small>${state.mode==='wait'?'Playback pauses at each note until you play it. Enter skips a note.':state.mode==='score'?'Hits within 45 ms are perfect, up to 120 ms late or 80 ms early are good. Pitch must be within 40 cents.':'Shows the note you play.'}</small>
      ${state.mode==='score'?'<p id="scoreLine"></p><button id="resetScore">Restart scoring</button>':''}
      ${state.mode==='wait'?'<p id="waitLine"></p>':''}
    </div>
    <hr><div class="stack">
      <h3>Latency offset</h3>
      <div class="row"><input class="grow" type="range" id="offset" min="-100" max="400" step="1" value="${Math.round(state.offset*1000)}" aria-label="Latency offset in milliseconds"><b id="offsetVal">${Math.round(state.offset*1000)} ms</b></div>
      <button id="calibrate" ${state.connected?'':'disabled'}>Calibrate with clicks</button>
    </div>
    <div id="takesBox"></div>`
  const takes=()=>takesPanel(app,state.mode==='wait'?'wait':state.connected?'live':!state.running&&select('inSource').value==='file'?'file':'off')
  const detail=()=>{
    const v=select('inSource').value
    if($('takesBox')?.childElementCount) takes()
    localStorage.setItem('fretline.device',v)
    const d=state.devices.find(x=>String(x.id)===v)
    if(v==='file') $('inDetail').innerHTML=`<button id="pickPlay" class="full">${icon('open')} ${state.file?esc(state.file.name):'Choose recording'}</button><small>Plays this file into the scorer as if it were your instrument, starting with the song.</small><input type="file" id="playFile" accept="audio/*" hidden>`
    else if(d) $('inDetail').innerHTML=`<label>Channel<select id="inChannel">${Array.from({length:d.channels},(_,i)=>`<option value="${i}">Input ${i+1}</option>`).join('')}</select></label>
      ${d.driver.includes('WASAPI')?'<label class="check"><input type="checkbox" id="exclusive" checked> Exclusive mode (lower latency, mutes other apps)</label>':''}`
    else $('inDetail').innerHTML=state.devices.length?'':'<small>Looking for devices…</small>'
    if(v==='file'){
      $('pickPlay').onclick=()=>input('playFile').click()
      input('playFile').onchange=()=>{state.file=input('playFile').files?.[0];detail()}
    }
  }
  if(!state.running){
    select('inSource').onchange=detail
    select('inSource').disabled=scanning
    button('inStart').disabled=scanning
    button('rescan').onclick=()=>void loadDevices(app)
    if(!scanning) detail()
    button('inStart').onclick=()=>void start(app)
  } else {
    select('inSource').disabled=true
    $('inStop').onclick=()=>{stop();inputPanel(app)}
  }
  for(const b of pane.querySelectorAll<HTMLElement>('[data-mode]')) b.onclick=()=>{
    state.mode=b.dataset.mode as Mode
    if(state.mode==='wait')app.stopTrainer()
    reset(app)
    inputPanel(app)
  }
  if(state.mode==='score') $('resetScore').onclick=()=>reset(app)
  input('offset').oninput=()=>{
    state.offset=+input('offset').value/1000
    localStorage.setItem('fretline.offset',String(state.offset))
    set('offsetVal',Math.round(state.offset*1000)+' ms')
  }
  $('calibrate').onclick=()=>void calibrate(app)
  takes()
  meter()
  return true
}

export const liveHooks={
  tick(app:Studio,time:number){
    const a=app.audio
    if(!state.connected||!a.playing||a.counting||takeListening()) return
    if(state.mode==='wait'&&state.waiting<0){
      const wrapped=a.loop&&state.turn!==a.loopTurn
      // An entire render frame can be lost at B. Honour outstanding notes
      // from that pass before advancing the cursor to A.
      if(wrapped&&state.cursor.due(a.b)<0) reset(app,a.a)
      const i=state.cursor.due(wrapped&&state.turn!==a.loopTurn?a.b:time)
      if(i>=0){
        const t=app.events[i]
        const early=state.recent.some(r=>performance.now()-r.at<EARLY_MS&&matches(r.e,t.pitches,a.shift))
        if(early){
          mark(i,'good')
          consumeWait()
          state.waited++
          flash('Good','good')
        } else {
          state.waiting=i;state.struck=false
          app.pause()
          // Return to the target if the display tick crossed it. This is not a
          // user seek and must retain the cursor and outstanding wait.
          a.seek(app.toAudio(t.time))
          flash('Play '+(t.chord||t.pitches.map(p=>pitchName(p+a.shift)).join(' ')),'wait')
        }
      }
    }
    if(state.mode==='score'&&state.scorer){
      scoreTurn(app)
      const now=time-Math.max(0,state.fileMode?0:state.offset)*a.speed
      for(const i of state.scorer.expire(now,a.speed)) judged(i,'miss')
      meter()
    }
  },
  play(app:Studio){
    const a=app.audio
    if(state.mode==='wait'&&state.waiting>=0) consumeWait() // explicit skip
    if(state.mode==='score'||(state.mode==='wait'&&a.playbackStart!==a.position)) reset(app,a.playbackStart)
    state.turn=0 // Transport.play establishes a new unwrapped clock.
    state.ran=!!state.connected
    if(state.connected&&state.mode!=='wait') beginTake(app,state.connected.sampleRate)
    $('results').hidden=true
  },
  pause(app:Studio){
    stopTake(app)
    summary(app)
    if(takeRecording()) void endTake(app,accuracy())
  },
  seek(app:Studio,position?:number){reset(app,position)},
  trainingBlocked:()=>state.mode==='wait',
  key(app:Studio,key:string){
    if(key==='enter'&&state.mode==='wait'&&state.waiting>=0){void app.play(false);return true}
    return false
  },
  async init(){
    const f=await features().catch(()=>undefined)
    if(f&&!f.ready) tell('The local worker is not installed. Run scripts\\setup.ps1, see the README.',true)
  }
}
