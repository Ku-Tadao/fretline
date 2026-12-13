import { generate,videoId,type Instrument } from './generate'
import { clock } from './music'
import { load,opened,reopen } from './recent'
import { $,active,button,esc,icon,input,problem,select } from './ui'
import type { Studio } from './studio'

const steps=['Downloading Audio','Isolating Instrument','Detecting Notes','Building Fretboard']
function row(id:string,title:string,artist:string,bass:boolean,duration?:number,thumb?:string){
  const demo=id==='copper'||id==='ember'
  return `<article class="songRow">
    <div class="art ${demo?id:'record'}">${thumb?`<img alt="" src="data:image/jpeg;base64,${esc(thumb)}">`:''}</div>
    <div><b>${esc(title)}</b><small>${esc(artist||'Local track')}</small></div>
    <span class="instrument">${bass?'Bass':'Guitar'}</span>
    <time>${duration?clock(duration):'—'}</time>
    <button data-song="${esc(id)}" aria-label="Play ${esc(title)}">${icon('play')}Play</button>
    ${demo?'':`<button data-forget="${esc(id)}" aria-label="Forget ${esc(title)}" title="Remove from library">${icon('close')}</button>`}
  </article>`
}

export function setupLibrary(app:Studio){
  const root=$('studio'),page=$('library')
  page.innerHTML=`
    <div class="importBanner"><div>
      <h2>Play a song</h2>
      <p>Turn a recording into a guitar or bass part you can practise.</p>
      <form id="generateForm">
        <label>${icon('link')}<input id="youtube" type="url" aria-label="YouTube link" placeholder="Paste YouTube link..." required></label>
        <select id="instrument" aria-label="Instrument">
          <option value="guitar">6-String Guitar</option><option value="bass">4-String Bass</option>
        </select>
        <button class="primary" id="generate">Generate Track ${icon('arrow')}</button>
      </form>
      <div class="importExtras"><button id="generateFile">${icon('open')}Use local audio</button>
        <input hidden type="file" id="localRecording" accept="audio/*">
        <small>Up to 15 minutes · Use recordings you have permission to download.</small>
      </div>
    </div></div>
    <section class="shelf"><div class="row"><h2>Recent songs</h2><span class="spacer"></span>
      <button id="resume">Return to practice ${icon('arrow')}</button></div>
      <div id="songs"></div>
    </section>`
  const render=()=>{
    const bass=select('instrument').value==='bass'
    const recent=load().songs
    $('songs').innerHTML=recent.map(s=>row(s.id,s.title,s.artist||s.part,s.instrument==='bass',s.duration,s.thumb)).join('')+
      row('copper','Copper Coast','Fretline  /  Single notes',bass,20)+row('ember','Ember Bay','Fretline  /  Chords',bass,20)
  }
  const show=()=>{
    app.pause()
    root.classList.add('library-open')
    $('mixPop').hidden=true
    render()
  }
  const enter=()=>{
    root.classList.remove('library-open','show-tools','tuning-now')
    active('studioTools',false)
    app.highway.startPractice()
  }
  $('libraryBtn').onclick=show
  $('resume').onclick=()=>root.classList.remove('library-open')
  $('songs').onclick=async e=>{
    const id=(e.target as Element).closest<HTMLElement>('[data-song]')?.dataset.song
    if(!id||app.busy)return
    if(id==='copper'||id==='ember'){
      app.demo(id==='ember')
      if(select('instrument').value==='bass')await app.switchTrack('1')
    }else{
      const before=app.song
      await reopen(app,id)
      if(before===app.song)return
    }
    enter()
    await app.play()
  }
  select('instrument').onchange=render
  document.addEventListener('library-change',render)
  const build=async(source:string|File)=>{
    if(app.busy)return
    const list=$('pipeline')
    list.innerHTML=steps.map((text,i)=>`<li>${i===0&&typeof source!=='string'?'Opening Audio':text}</li>`).join('')
    list.hidden=false
    const stage=(i:number)=>{
      Array.from(list.children).forEach((el,k)=>el.className=k===i?'current':k<i?'done':'')
      app.progress(steps[i])
    }
    stage(0)
    try{
      const song=await generate(app,source,select('instrument').value as Instrument,stage)
      if(!song)return
      app.install(song)
      enter()
      await opened(app)
      input('youtube').value=''
    }finally{list.hidden=true}
  }
  $<HTMLFormElement>('generateForm').onsubmit=e=>{
    e.preventDefault()
    const value=input('youtube').value
    if(!videoId(value))return problem(Error('Paste a link to one YouTube video.'))
    void build(value)
  }
  button('generateFile').onclick=()=>input('localRecording').click()
  input('localRecording').onchange=()=>{
    const file=input('localRecording').files?.[0]
    if(file)void build(file)
    input('localRecording').value=''
  }
  show()
}
