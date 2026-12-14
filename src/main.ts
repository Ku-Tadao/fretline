import './theme.css'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { $,shell,problem } from './ui'
import { Studio } from './studio'
import { autoSync,split,syncPanel } from './analysis'
import { draftKey,draftPanel,draftRefresh,draftTick,setupDraftView } from './draft'
import { boardRefresh,boardTick } from './fretboard'
import { inputPanel,liveHooks,practising } from './live'
import { keepAwake } from './awake'
import { settingsPanel,setupGuide } from './settings'
import { sectionKey,sectionsRefresh,sectionsTick,setupSections } from './sections'
import { setupRecent } from './recent'
import { setupClick } from './click'

import { setupPractice } from './practice'
import { setupLibrary } from './library'
import './practice.css'

shell()
window.addEventListener('unhandledrejection',e=>problem(e.reason))
const app=new Studio({
  panel(app,p){
    if(p==='sync'){syncPanel(app);return true}
    if(p==='draft') return draftPanel(app)
    if(p==='input') return inputPanel(app)
    if(p==='settings') return settingsPanel(app)
    return false
  },
  refresh(app){draftRefresh(app);boardRefresh(app);sectionsRefresh(app)},
  tick(app,time,follow){
    if(!app.highway.on){draftTick(app,time,follow);boardTick(app,time)}
    liveHooks.tick(app,time)
    sectionsTick(app)
  },
  async play(app){liveHooks.play(app);return false},
  seek:(app,position)=>liveHooks.seek(app,position),
  trainingBlocked:liveHooks.trainingBlocked,
  change:app=>liveHooks.seek(app),
  pause:app=>liveHooks.pause(app),
  key:(app,k)=>liveHooks.key(app,k)||sectionKey(app,k)||(!app.highway.on&&draftKey(app,k)),
  match:autoSync,
  split
})
setupDraftView(app)
setupSections(app)
setupRecent(app)
setupClick(app)
setupPractice(app)
setupLibrary(app)
// Custom title bar: the header is the drag region, these are the window buttons.
if('__TAURI_INTERNALS__' in window){
  const win=getCurrentWindow()
  $('winControls').hidden=false
  $('winMin').onclick=()=>void win.minimize()
  $('winMax').onclick=()=>void win.toggleMaximize()
  $('winClose').onclick=()=>void win.close()
}
void liveHooks.init()
void setupGuide(app).catch(problem)
keepAwake(()=>app.audio.playing||practising())
