import { hasInput,monitorVolume,setMonitor } from './live'
import { clamp } from './music'
import { $,active,icon,input,problem,set } from './ui'
import type { Studio } from './studio'

function loopMarkers(app:Studio){
  const a=app.audio
  for(const key of ['a','b'] as const){
    const handle=$('drag'+key)
    const move=(t:number)=>{
      const start=key==='a'?clamp(t,0,a.b-.081):a.a
      const end=key==='b'?clamp(t,a.a+.081,a.duration):a.b
      app.stopTrainer()
      a.update({a:start,b:end,loop:true})
      app.hooks.seek?.(app,a.position)
      app.updateControls()
    }
    handle.onpointerdown=e=>{
      if(e.button!==0)return
      handle.setPointerCapture(e.pointerId)
      $('tip').hidden=true
    }
    handle.onpointermove=e=>{
      if(!handle.hasPointerCapture(e.pointerId))return
      const area=$('wavearea').getBoundingClientRect()
      move((e.clientX-area.x)/area.width*a.duration)
    }
    handle.onkeydown=e=>{
      const delta=e.key==='ArrowLeft'?-.05:e.key==='ArrowRight'?.05:0
      if(!delta)return
      e.stopPropagation();e.preventDefault()
      move(a[key]+delta)
    }
  }
}

function mixer(app:Studio){
  const pop=$('mixPop'),song=app.song
  const bass=song.generated?song.generated.kind==='bass':(app.draft?.tuning||app.part?.tuning||[]).length<=5
  const name=bass?'Bass':'Guitar'
  const part=song.mixer[name]
  const backing=Object.values(song.mixer).filter(c=>c!==part)
  const slider=(id:string,label:string,volume:number,disabled=false)=>
    `<label>${label}<output id="${id}Val">${Math.round(volume*100)}%</output>
      <input id="${id}" type="range" min="0" max="100" value="${Math.round(volume*100)}" ${disabled?'disabled':''}></label>`
  pop.innerHTML=`<div class="row"><h2>Mixer</h2><span class="spacer"></span><button aria-label="Close mixer" id="hideMix">${icon('close')}</button></div>
    ${slider('backMix','Original backing track',backing.length?backing[0].muted?0:backing[0].volume:app.audio.volume)}
    ${slider('stemMix','Isolated '+name.toLowerCase(),part&&!part.muted?part.volume:0,!part)}
    ${slider('liveMix','Live input',monitorVolume(),!hasInput())}
    <small>${part?'':'Use a generated track or separate stems in Studio. '}Use headphones for live monitoring.</small>
    ${hasInput()?'':'<button id="mixConnect">Set up audio input</button>'}`
  $('hideMix').onclick=closeMix
  if($('mixConnect'))$('mixConnect').onclick=()=>{closeMix();$('live').click()}
  for(const id of ['backMix','stemMix','liveMix']){
    const el=input(id)
    el.oninput=()=>{
      set(id+'Val',el.value+'%')
      if(id==='liveMix')setMonitor(app,+el.value/100)
    }
    if(id==='liveMix')continue
    el.onchange=()=>{
      const v=+el.value/100
      if(!backing.length&&id==='backMix'){app.audio.setVolume(v);app.updateControls();return}
      for(const ch of Object.values(song.mixer))ch.solo=false
      for(const ch of id==='backMix'?backing:[part]){
        ch.volume=v;ch.muted=v===0
      }
      if(app.selected==='mix')app.panel('mix')
      void app.remix().catch(problem)
    }
  }
  pop.hidden=false
  $('quickMix').setAttribute('aria-expanded','true')
}
function closeMix(){
  $('mixPop').hidden=true
  $('quickMix').setAttribute('aria-expanded','false')
}

export function setupPractice(app:Studio){
  loopMarkers(app)
  const stats=$('practiceStats')
  stats.onclick=()=>{
    const show=stats.getAttribute('aria-pressed')!=='true'
    active('practiceStats',show)
    stats.title=(show?'Hide':'Show')+' accuracy and streak'
  }
  const studio=$('studio')
  const tools=(open:boolean)=>{
    app.highway.focus(false)
    studio.classList.toggle('show-tools',open)
    active('studioTools',open)
    if(!open)studio.classList.remove('tuning-now')
  }
  $('studioTools').onclick=()=>tools(!studio.classList.contains('show-tools'))
  $('live').addEventListener('click',()=>{
    studio.classList.remove('tuning-now','library-open')
    tools(true)
  })
  $('tuner').onclick=()=>{
    if(studio.classList.contains('tuning-now')){tools(false);return}
    app.pause()
    $('live').click()
    studio.classList.add('tuning-now')
  }
  for(const el of document.querySelectorAll<HTMLElement>('[data-panel]')){
    el.addEventListener('click',()=>studio.classList.remove('tuning-now'))
  }
  $('quickMix').onclick=()=> $('mixPop').hidden?mixer(app):closeMix()
  document.addEventListener('pointerdown',e=>{
    if(!(e.target as Element).closest('#quickMix,#mixPop'))closeMix()
  })
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'){
      if(!$('mixPop').hidden)closeMix()
      else if(!document.querySelector('dialog[open]'))tools(false)
    }
  })
}
