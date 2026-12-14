// The Settings tab and the first-run guide. Both show the same stem model choice.
import { features,hardware,pickSeparator,processor,savedSeparator,saveProcessor,saveSeparator } from './native'
import { advise,duration as spoken,recommend } from './separator-advice'
import { awakeBox } from './awake'
import { $,button,dialog,esc,icon,input,problem } from './ui'
import type { Studio } from './studio'

const DONE='fretline.setup'
// Estimates outside Mix are for a song of this length.
const SONG=240
const about=()=>Promise.all([features(),hardware().catch(()=>null)])

/** One card per installed model, plus the processor choice. */
async function stemChoice(box:HTMLElement){
  const [info,hw]=await about()
  if(!info.separators.length){
    box.innerHTML='<p>No stem model is installed yet. Run <b>setup.cmd</b> in the Fretline folder, then restart Fretline. Tabs and recordings work without one.</p>'
    return
  }
  const draw=()=>{
    const chosen=pickSeparator(info)!.id,best=hw&&recommend(info.separators,hw,processor())
    box.innerHTML=`<div class="models" role="radiogroup" aria-label="Stem model">${info.separators.map(m=>{
      const a=hw&&advise(m.cost,hw,processor(),SONG)
      const scores=(['bass','guitar'] as const).filter(k=>m.rating[k]!==undefined)
        .map(k=>`${k==='bass'?'Bass':'Guitar'} <b>${m.rating[k]!.toFixed(1)} dB</b>`).join(' · ')||'Not rated yet'
      return `<button role="radio" aria-checked="${m.id===chosen}" data-model="${esc(m.id)}">
        <span><b>${esc(m.label)}</b>${m.id===best?.id?'<em>Best for this PC</em>':''}</span>
        <small>${scores}${a?` · about ${spoken(a.seconds)} on the ${a.device}`:''}</small>
        ${m.id===chosen?`<small>${esc(m.about)} ${esc(m.licence)}</small>`:''}
        ${a?a.warnings.map(w=>`<small class="warning">${esc(w)}</small>`).join(''):''}
      </button>`}).join('')}</div>
      <label>Processor<select name="processor"><option value="auto">GPU if available</option><option value="cpu">CPU</option></select></label>
      <small>Scores: ${esc(info.ratingSource)}. Times are for a 4-minute song, scaled from an ${esc(info.costMeasured)}.</small>`
    const device=box.querySelector('select')!
    device.value=processor()
    device.onchange=()=>{saveProcessor(device.value);draw()}
    for(const b of box.querySelectorAll<HTMLElement>('[data-model]')) b.onclick=()=>{saveSeparator(b.dataset.model!);draw()}
  }
  draw()
}

/** Mix: which model Separate stems will use and how long this recording should take. */
export async function stemSummary(box:HTMLElement,seconds:number,change:()=>void){
  const [info,hw]=await about()
  const m=pickSeparator(info)
  if(!m){box.innerHTML='<small>No stem model is installed. Run setup.cmd first.</small>';return}
  const a=hw&&advise(m.cost,hw,processor(),seconds)
  box.innerHTML=`<small>Uses ${esc(m.label)}${a?`, about ${spoken(a.seconds)} on the ${a.device}`:''}.</small>
    ${a?a.warnings.map(w=>`<p class="warning">${esc(w)}</p>`).join(''):''}
    <button>${icon('gear')}Change model</button>`
  box.querySelector('button')!.onclick=change
}

export function settingsPanel(app:Studio){
  $('panel').innerHTML=`<h2>Settings</h2>
    <div class="stack"><h3>Stem model</h3>
      <small>Splits a recording into instruments. Separate stems in Mix and Generate Track in Library both use it.</small>
      <div class="stack" id="stemChoice"></div></div>
    <hr><div class="stack"><h3>Screen</h3>
      <label class="check"><input type="checkbox" id="awake"> Keep the screen awake while playing or listening in Wait and Score mode</label></div>
    <hr><button id="guideAgain">Show the setup guide again</button>`
  void stemChoice($('stemChoice')).catch(problem)
  awakeBox(input('awake'))
  $('guideAgain').onclick=()=>void setupGuide(app,true).catch(problem)
  return true
}

/** Three steps, shown once: this PC, the stem model, where things are. */
export async function setupGuide(app:Studio,again=false){
  if(!('__TAURI_INTERNALS__' in window)||(!again&&localStorage.getItem(DONE))) return
  const [info,hw]=await about()
  // Checked again after the wait, so a test or a second window that finished meanwhile wins.
  if(!again&&localStorage.getItem(DONE)) return
  const best=hw&&recommend(info.separators,hw,processor())
  if(best&&!savedSeparator()) saveSeparator(best.id)
  const dlg=dialog('setupDlg'),body=$('setupBody')
  const pages:[string,()=>void][]=[
    ['Welcome to Fretline',()=>{body.innerHTML=`
      <p>Practise guitar and bass along with real songs. Paste a YouTube link, open a tab or a recording, or plug in your instrument. Everything runs on this PC.</p>
      <h3>Your PC</h3>
      <div class="facts">
        <div><small>Memory</small><b>${hw?esc(hw.ram)+' GB RAM':'Unknown'}</b></div>
        <div><small>Graphics</small><b>${hw?.gpu?esc(hw.gpu.name):'No GPU found'}</b><small>${hw?.gpu?esc(hw.gpu.vram)+' GB video memory':'Fretline will use the CPU'}</small></div>
      </div>
      <p class="fine">Fretline uses this to suggest a stem model that runs well here.</p>`}],
    ['Choose a stem model',()=>{
      body.innerHTML='<p>A stem model splits a recording into instruments, so Fretline can isolate the guitar or bass. Better models need more memory.</p><div class="stack"></div>'
      void stemChoice(body.querySelector<HTMLElement>('.stack')!).catch(problem)}],
    ['You\'re set',()=>{body.innerHTML=`<div class="facts one">
      <div>${icon('library')}<span><b>Library</b><small>Paste a YouTube link or choose local audio, and Fretline builds a part to practise.</small></span></div>
      <div>${icon('open')}<span><b>Open files</b><small>Load a Guitar Pro or MusicXML tab, a recording, or both.</small></span></div>
      <div>${icon('mic')}<span><b>Input</b><small>Plug in your instrument to be scored as you play.</small></span></div>
      <div>${icon('gear')}<span><b>Settings</b><small>Change the stem model any time: Studio, then the gear tab.</small></span></div>
    </div>`}],
  ]
  let step=0
  const show=()=>{
    $('setupTitle').textContent=pages[step][0]
    pages[step][1]()
    $('setupDots').innerHTML=pages.map((_,i)=>`<i class="${i===step?'current':''}"></i>`).join('')
    $('setupBack').hidden=!step
    button('setupNext').innerHTML=step<pages.length-1?'Next '+icon('arrow'):'Start playing'
  }
  $('setupBack').onclick=()=>{step--;show()}
  $('setupNext').onclick=()=>{if(++step<pages.length) show(); else dlg.close()}
  // Closing early counts as done: the suggested model is already saved.
  dlg.onclose=()=>{localStorage.setItem(DONE,'1');body.replaceChildren();if(app.selected==='settings') app.panel()}
  show()
  if(!dlg.open) dlg.showModal()
}
