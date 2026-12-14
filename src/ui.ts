import { clamp,clock } from './music'

const paths={
 library:'M4 4v16M9 4v16M14 4l6 16',
 tuner:'M7 3v8a5 5 0 0010 0V3m-5 13v6',
 link:'M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-2 2m3 4a5 5 0 00-7 0l-3 3a5 5 0 007 7l2-2',
 lights:'M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10l2 2M5 19l2-2M17 7l2-2M17 12a5 5 0 11-10 0 5 5 0 0110 0',
 highway:'M3 21L9 3h6l6 18M12 3v18M6 13h12M4 18h16',
 play:'M6 4l13 8-13 8z', pause:'M8 4v16M16 4v16', home:'M5 5v14M19 5L8 12l11 7z',
 prev:'M11 6l-6 6 6 6M19 6l-6 6 6 6', next:'M5 6l6 6-6 6M13 6l6 6-6 6',
 open:'M3 19V5h7l2 2h9v3H7L3 19zm0 0h16l3-9', winMax:'M5 5h14v14H5z',
 close:'M6 6l12 12M18 6L6 18', check:'M4 12l5 5L20 6',
 mix:'M5 3v6m0 4v8M12 3v11m0 4v3M19 3v3m0 4v11M3 9h4v4H3zM10 14h4v4h-4zM17 6h4v4h-4z',
 sync:'M2 12h3l2-6 4 13 3-15 3 11 2-3h3', mic:'M9 6a3 3 0 016 0v6a3 3 0 01-6 0zM5 11v1a7 7 0 0014 0v-1M12 19v3',
 draft:'M14 5l5 5M3 21l5-1L21 7l-5-5L3 15z', piano:'M4 4h16v16H4zM9 13v7M15 13v7M8 4v9h2V4M14 4v9h2V4',
 scroll:'M3 7h18M3 12h18M3 17h18M9 4v16', page:'M5 3h10l4 4v14H5zM8 10h8M8 14h8M8 18h5',
 loop:'M19 8l-3-3m3 3l-3 3m3-3H6a3 3 0 00-3 3v2m2 3l3 3m-3-3l3-3m-3 3h13a3 3 0 003-3v-2',
 audio:'M3 9v6h4l5 4V5L7 9zm13-1a5 5 0 010 8m3-11a10 10 0 010 14',
 plus:'M5 12h14M12 5v14', minus:'M5 12h14', settings:'M3 6h8m4 0h6M3 12h3m4 0h11M3 18h11m4 0h3M11 4h4v4h-4zM6 10h4v4H6zM14 16h4v4h-4z',
 zoomIn:'M17 17l4 4M7 10h6m-3-3v6M3 10a7 7 0 1014 0 7 7 0 10-14 0',
 zoomOut:'M17 17l4 4M7 10h6M3 10a7 7 0 1014 0 7 7 0 10-14 0',
 track:'M9 17V5l11-2v12M9 17a3 3 0 11-6 0 3 3 0 016 0m11-2a3 3 0 11-6 0 3 3 0 016 0',
 download:'M12 3v12m-5-5l5 5 5-5M4 15v5h16v-5', trash:'M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7',
 help:'M12 2a10 10 0 100 20 10 10 0 000-20zm-3 7a3 3 0 116 0c0 2-3 2-3 5m0 3v.2',
 undo:'M8 5l-5 5 5 5M3 10h12a5 5 0 010 10h-4',
 redo:'M16 5l5 5-5 5m5-5H9a5 5 0 000 10h4',
 arrow:'M4 12h16m-6-6l6 6-6 6',
 gear:'M12 5a7 7 0 100 14 7 7 0 000-14zM12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM12 5V2.5M12 19v2.5M5 12H2.5M19 12h2.5M17 7l1.7-1.7M7 7L5.3 5.3M7 17l-1.7 1.7M17 17l1.7 1.7'
}
export type Icon=keyof typeof paths
export const icon=(name:Icon)=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="${name==='play'?'currentColor':'none'}" stroke="currentColor" stroke-width="${name==='pause'?4:1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
export const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
export const input=(id:string)=>$<HTMLInputElement>(id)
export const select=(id:string)=>$<HTMLSelectElement>(id)
export const dialog=(id:string)=>$<HTMLDialogElement>(id)
export const button=(id:string)=>$<HTMLButtonElement>(id)
export const esc=(s:unknown)=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
export const tool=(id:string,name:Icon,title:string,label='')=>`<button id="${id}" title="${title}" aria-label="${title}">${icon(name)}${label}</button>`
export const active=(id:string,on:boolean)=>$(id).setAttribute('aria-pressed',String(on))
export const set=(id:string,text:string)=>{const node=$(id);if(node.textContent!==text) node.textContent=text}
let messageTimer=0
export function tell(message:string,err=false) {
  const t=$('toast')
  t.textContent=message
  t.classList.toggle('problem',err)
  t.hidden=false
  clearTimeout(messageTimer)
  messageTimer=window.setTimeout(()=>t.hidden=true,err?9300:3600)
}
export const problem=(e:unknown)=>{
  if(e instanceof DOMException&&e.name==='AbortError') return
  console.error(e)
  tell(e instanceof Error?e.message:String(e),true)
}
export function saveBlob(blob:Blob,name:string) {
  const link=document.createElement('a')
  link.href=URL.createObjectURL(blob)
  link.download=name.replace(/[\\/:*?"<>|]/g,'_')
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
const scoreTypes='.gp,.gpx,.gp3,.gp4,.gp5,.gp7,.gp8,.musicxml,.xml,.mxl'
const audioTypes='.wav,.mp3,.flac,.m4a,.ogg,.opus,.aac,.webm'
const tab=(id:string,name:Icon,label:string)=>`<button data-panel="${id}">${icon(name)}<span>${label}</span></button>`
export function shell(){
  const drag='data-tauri-drag-region'
  $('studio').innerHTML=`
  <header ${drag}>
    <div class="brand" ${drag}><img src="/fretline.svg" alt="" ${drag}><span ${drag}>Fretline</span></div>
    <button id="libraryBtn">${icon('library')}Library</button>
    <div class="song" ${drag}><h1 id="title" ${drag}>Fretline</h1>
      <div class="sub" ${drag}><span id="artist" ${drag}></span><span id="source" ${drag}></span><span id="bpm" ${drag}></span></div>
    </div>
    <div class="actions" ${drag}>
      <button id="practiceStats" hidden title="Hide accuracy and streak" aria-pressed="true"><span id="practiceScore"></span></button>
      <button id="tuner">${icon('tuner')}Tuner</button>
      <button id="live" aria-label="Audio input settings" title="Set up an instrument input">${icon('settings')}<i></i><span>Input off</span></button>
      <button id="open">${icon('open')}Open files</button>
      ${tool('help','help','Keyboard shortcuts and help')}
      <div class="win" id="winControls" hidden>${tool('winMin','minus','Minimize')}${tool('winMax','winMax','Maximize')}${tool('winClose','close','Close')}</div>
    </div>
  </header>
  <main id="library"></main>
  <section class="work">
    <section class="sheet">
      <div class="toolbar">
        <button id="studioTools">${icon('mix')}Studio</button>
        <div class="pick"><select id="part" aria-label="Practice part"></select></div>
        <span id="tuning"></span>
        <div class="spacer"></div>
        <div class="segmented">${tool('scroll','scroll','Horizontal scrolling tab','Scroll')}${tool('page','page','Page view','Page')}${tool('highway','highway','Practice fretboard (H)','Practice')}</div>
        <button id="staff" title="Show standard notation too">Notation</button><button id="boardToggle" title="Show where the notes sit on the neck">Fretboard</button>
        <button id="heroMode">Guitar Hero</button>
        <button id="layout" title="Switch between string lanes and the guitar neck">Lanes</button><button id="mirror" title="Reverse the lane order for left-handed practice">Mirror</button><button id="lefty" title="Flip the neck for left-handed players">Left-handed</button>
        ${tool('stageLights','lights','Concert lighting and hit effects')}<button id="wide" title="Hide tools for a wider stage (F)">Focus</button>
        <div class="zoomer">${tool('smaller','zoomOut','Zoom out')}<span id="zoom">125%</span>${tool('larger','zoomIn','Zoom in')}</div>
      </div>
      <div class="surface" id="surface">
        <div id="score"></div><div id="draft" hidden></div>
        <div id="empty" hidden><b>Start from this recording</b><span>Create a guitar or bass draft, make a chord chart, or add a tab you have.</span>
        <div class="row"><button id="goDraft" class="primary">Create draft</button><button id="goTab">Attach tab</button></div></div>
        <canvas id="road" role="img" aria-describedby="wayCue" hidden>3D highway. Play the numbered frets together at the amber line. Use H for tablature.</canvas>
        <div id="hud" hidden><div class="streak"><b id="hudStreak">0</b><span>streak</span><em id="hudMult"></em></div><div id="hudTrail" title="Your last notes"></div><div class="tally"><b id="hudScore">0</b><span id="hudAcc"></span></div></div>
        <div id="feedback" role="status"></div><div id="results" hidden></div>
      </div>
      <div id="board" hidden></div>
      <div class="readout">
        <span id="bar"></span><div class="sections" id="sections" hidden><select id="section" aria-label="Jump to section (Page Up / Page Down)" title="Jump to section (Page Up / Page Down)"></select>${tool('sectionLoop','loop','Loop this section')}${tool('sectionEdit','draft','Add, rename or remove a section at this bar','<span>Add section</span>')}</div><div class="dots" id="pulse"></div><span class="spacer"></span><span id="next"></span><span id="wayCue"></span>
      </div>
    </section>
    <aside id="tools">
      <div class="tabs">${tab('mix','mix','Mix')}${tab('sync','sync','Sync')}${tab('draft','draft','Draft')}${tab('input','mic','Input')}<button data-panel="settings" class="gear" title="Settings" aria-label="Settings">${icon('gear')}</button></div>
      <div id="panel"></div>
    </aside>
  </section>
  <footer>
    <div class="timeline"><time id="elapsed">0:00</time>
      <div id="wavearea"><div class="waveClip"><canvas id="wave"></canvas><div id="loopSpan"></div><div id="head"></div></div>
        <input id="seek" type="range" aria-label="Seek recording" min="0" max="20" step="0.001" value="0">
        <button id="draga" role="slider" aria-label="Loop start" aria-valuemin="0">A</button>
        <button id="dragb" role="slider" aria-label="Loop end" aria-valuemin="0">B</button>
        <span id="tip" hidden></span></div>
      <time id="duration">0:20</time>
    </div>
    <div id="overview" role="group" aria-label="Song overview, one button per bar" aria-describedby="ovHelp" hidden>
      <div id="ovSections" aria-hidden="true"></div><div id="ovTrack"><div id="ovBars"></div><div id="ovLoop" hidden></div><div id="ovHead"></div></div>
      <span id="ovHelp" hidden>Arrow keys, Page Up, Page Down, Home and End move between bars. Enter seeks. Hold Shift while moving to loop bars.</span>
    </div>
    <div class="transport">
      <div class="controls">${tool('home','home','Start (Home)')}${tool('back','prev','Previous bar (Left)')}${tool('play','play','Play or pause (Space)')}${tool('forward','next','Next bar (Right)')}</div>
      <div class="modules">
        <div class="control"><label for="rate">Speed</label><div>${tool('slower','minus','Slower by 5% (−)')}<input type="range" min="25" max="100" step="1" value="100" aria-label="Speed percentage" id="tempo"><button id="rate" title="Reset speed">100%</button>${tool('faster','plus','Faster by 5% (+)')}</div></div>
        <div class="control"><label for="shift">Pitch</label><div>${tool('down','minus','Down a semitone')}<button id="shift" title="Reset pitch">0 st</button>${tool('up','plus','Up a semitone')}</div></div>
        <div class="control"><label for="repeat">Loop</label><div><button id="pointA" title="Set loop start here ([)">A</button>${tool('repeat','loop','Toggle loop (L)')}<button id="pointB" title="Set loop end here (])">B</button><button id="trainer" aria-label="Speed trainer" aria-haspopup="dialog" aria-pressed="false">Trainer</button></div></div>
        <div class="control"><label for="metro">Click</label><div><button id="metro" title="Metronome click on every beat">Beat</button><button id="countIn" title="Count in before playing">Count-in</button><input type="range" id="clickVolume" aria-label="Click volume" title="Click volume" min="0" max="100" value="60"></div></div>
      </div>
      <div class="volume"><button id="quickMix" aria-expanded="false">${icon('mix')}Mixer</button>${tool('mute','audio','Mute playback (M)')}<input type="range" id="volume" aria-label="Playback volume" value="68" min="0" max="100"></div>
    </div>
    <div id="mixPop" hidden></div>
  </footer>
  <div id="toast" role="status" hidden></div>
  <div id="drop" hidden><div>${icon('download')}<b>Drop a tab, a recording or both</b></div></div>
  <div id="busy" hidden><div class="wait"><ol id="pipeline" hidden></ol><b id="status"></b><progress id="progress" max="1"></progress><button id="cancel">Cancel</button></div></div>
  <input id="addAudio" type="file" accept="${audioTypes}" hidden>
  <input id="addTab" type="file" accept="${scoreTypes}" hidden>
  <dialog id="openDlg">
    <form method="dialog"><h2>Open a song</h2><button aria-label="Close">${icon('close')}</button></form>
    <p>Choose a tab, a recording or both. You can also drop files onto the player.</p>
    <button class="filebox" id="pickTab">${icon('track')}<span>Guitar Pro or MusicXML<small id="tabName">GP3–8, GPX, XML, MXL</small></span>${icon('plus')}</button>
    <input type="file" id="tabFile" hidden accept="${scoreTypes}">
    <button class="filebox" id="pickAudio">${icon('sync')}<span>Recording<small id="audioName">WAV, FLAC, MP3 and other supported audio</small></span>${icon('plus')}</button>
    <input type="file" id="audioFile" hidden accept="${audioTypes}">
    <div id="recentOpen"></div>
    <p class="fine">Files stay on this PC. Use music you have permission to practise with.</p>
    <div class="row"><button id="demo">Try the demo</button><span class="spacer"></span><button class="primary" id="load" disabled>Open song ${icon('arrow')}</button></div>
  </dialog>
  <dialog id="trainerDlg" aria-labelledby="trainerTitle">
    <form method="dialog"><h2 id="trainerTitle">Speed trainer</h2><button aria-label="Close">${icon('close')}</button></form>
    <p>Repeat an A–B loop and increase the speed after each set of passes. Your pitch stays the same.</p>
    <form id="trainerForm">
      <div class="trainerGrid">
        <div><label for="trainerFrom">Start speed</label><span class="unit"><input id="trainerFrom" type="number" value="60" min="50" max="149" required><i>%</i></span></div>
        <div><label for="trainerTarget">Target speed</label><span class="unit"><input id="trainerTarget" type="number" value="100" min="51" max="150" required><i>%</i></span></div>
        <div><label for="trainerStep">Increase by</label><span class="unit"><input id="trainerStep" type="number" value="5" min="1" max="25" required><i>points</i></span></div>
        <div><label for="trainerPasses">Passes per step</label><span class="unit"><input id="trainerPasses" type="number" value="2" min="1" max="16" required><i>×</i></span></div>
      </div>
      <p id="trainerStatus" role="status"></p>
      <div class="row"><button id="trainerStop" type="button" hidden>Stop trainer</button><span class="spacer"></span><button id="trainerStart" class="primary" type="submit">Start at A</button></div>
    </form>
  </dialog>
  <dialog id="helpDlg" class="wide"><form method="dialog"><h2>Practising with Fretline</h2><button aria-label="Close">${icon('close')}</button></form>
    <h3>Getting started</h3>
    <p>In Library, choose guitar or bass and paste a YouTube link or select local audio. Use recordings you have permission to download. Generated parts are estimates. Check fingerings in Studio → Draft.</p>
    <p>Open a tab to hear a synthesized arrangement. Add the matching recording in Mix. Check the alignment in Sync. If you only have audio, start in Draft.</p>
    <h3>Loops and sections</h3>
    <p>Click a beat to seek. Set A and B as you listen, then use Loop to repeat that section. Pick a section by the bar number to jump to it, or loop it. Add your own sections, or rename the file's, at the current bar.</p>
    <p>The strip under the waveform has one cell per bar: click one to jump there, or drag or Shift-click to loop bars. After a scored run it shows how well each bar went. Open Trainer next to B to build up to a target speed over several passes. Pitch moves the recording and expected input in semitones.</p>
    <h3>Practice</h3>
    <p>Strike each coloured block as it reaches the matching string. A wide bar means open. Play boxed notes together and hold for the length of the tail. Flip the low string to the top or bottom. Drag A and B on the waveform to loop. Count gives four clicks. Use headphones before raising Live input in Mixer.</p>
    <h3>Guitar Hero</h3>
    <p>Play the frets at the amber line. A hollow 0 is an open string. Linked frets form a chord. Follow each coloured ribbon until it ends. Click a fret to seek. Mirror reverses the lanes. Zoom changes how many seconds you can see ahead. Switch Lanes to Neck to follow your fretting hand. The sun button dims the crowd and disables stage lighting and hit sparks. Checks and crosses show real judgements.</p>
    <p>Neck turns the stage into the guitar neck, frets left to right: the camera follows your hand, the shaded band is your hand position, and a blue line announces the next shift. Ghost outlines on the board show where your fingers go next. Left-handed flips the neck.</p>
    <h3>Keys</h3>
    <div class="keys">${[['Play or pause','Space'],['Previous / next bar','←   →'],['Start','Home'],['Set A / B','[   ]'],['Loop','L'],['Previous / next section','PgUp   PgDn'],['Slower / faster','−   +'],['Mute','M'],['Open files','Ctrl O'],['Skip wait target','Enter'],['Toggle 3D highway','H'],['Focus / restore tools','F / Esc'],['Previous / next 3D note',',   .'],['Loop bars in the overview','Shift ←  →']].map(([text,key])=>`<div>${text}<kbd>${key}</kbd></div>`).join('')}</div>
    <p class="fine">Fretline 0.2 · Runs entirely on this PC<br>Music notation by alphaTab. Time and pitch by Signalsmith Stretch. See the included notices for licences.</p>
  </dialog>
  <dialog id="setupDlg" class="wide" aria-labelledby="setupTitle">
    <form method="dialog"><h2 id="setupTitle"></h2><button aria-label="Close">${icon('close')}</button></form>
    <div id="setupBody"></div>
    <div class="row"><div class="dots" id="setupDots"></div><span class="spacer"></span><button id="setupBack">Back</button><button class="primary" id="setupNext"></button></div>
  </dialog>
  <dialog id="sectionDlg"><form method="dialog"><h2>Section at <span id="sectionAt"></span></h2><button aria-label="Close">${icon('close')}</button></form>
    <p>Name the section that starts at this bar. Fretline keeps your sections for this song on this PC.</p>
    <input id="sectionName" maxlength="40" aria-label="Section name" placeholder="Chorus">
    <div class="row"><button id="sectionRemove">${icon('trash')}Remove</button><span class="spacer"></span><button class="primary" id="sectionSave">Save</button></div>
  </dialog>`
}
export function drawWave(data:Float32Array, duration:number, bars:number[],pins:number[]) {
  const canvas=$<HTMLCanvasElement>('wave'), r=window.devicePixelRatio
  const w=canvas.width=Math.round(canvas.clientWidth*r),h=canvas.height=Math.round(canvas.clientHeight*r)
  const ctx=canvas.getContext('2d')!
  if(!w||!h||!duration) return
  ctx.fillStyle='#ffffff1c'
  for(const s of bars) if(s>=0&&s<duration) ctx.fillRect(Math.round(s/duration*w),0,1,h)
  ctx.fillStyle='#8f8d96'
  // Thin rounded bars; the played part is tinted by a CSS blend layer on #head.
  const step=Math.max(3,Math.round(r*4)),width=Math.max(1,step-Math.round(r*2))
  ctx.beginPath()
  for(let i=0;i<w;i+=step){
    const v=data[Math.floor(i/w*data.length)]||0
    const a=Math.max(r*2,v*h*0.82)
    ctx.roundRect(i,(h-a)/2,width,a,width/2)
  }
  ctx.fill()
  ctx.fillStyle='#ffb648'
  for(const s of pins) ctx.fillRect(Math.round(s/duration*w)-r,0,2*r,7*r)
}
export function hoverWave(){
  const s=input('seek')
  s.onpointermove=e=>{
    const b=s.getBoundingClientRect(),ratio=clamp((e.clientX-b.x)/b.width,0,1)
    const tip=$('tip')
    tip.hidden=false; tip.style.left=ratio*100+'%'
    tip.textContent=clock(+s.max*ratio,true)
  }
  s.onpointerleave=()=>$('tip').hidden=true
}
