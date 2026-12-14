import { analyze,features,receiveStem } from './native'
import { channels,routed } from './audio'
import { clock,indexAt,pin,type Anchor,type Stereo } from './music'
import { $,button,esc,icon,input,problem,select,set,tell,tool } from './ui'
import type { Studio } from './studio'
import { restoreMix } from './recent'

export async function split(app:Studio) {
  const processor=select('processor')?.value||'auto'
  const model=select('separator')?.value||undefined
  const s=app.song
  const result=await app.task('Preparing stem separation…',async signal=>{
    const info=await features()
    if(!info.stems) throw Error('No stem model is installed. Run scripts\\setup.ps1 -Stems.')
    const {names,frames,processor:device,model:used}=await analyze<{names:string[];frames:number;processor:string;model:string}>(
      app,'split',s.data,{processor,model},signal)
    const label=info.separators.find(m=>m.id===used)?.label??used
    const data:Record<string,Stereo>={}
    for(let i=0;i<names.length;i++){
      app.progress('Loading '+names[i].toLowerCase()+'…',0.85+0.15*i/names.length)
      data[names[i]]=await receiveStem(i,frames,signal)
    }
    return {data,device:names.length+' stems · '+label+' · '+device}
  })
  if(!result||s!==app.song)return
  // Separation hears the full stereo image; the chosen side moves onto every stem.
  s.mixer=channels(result.data,s.route)
  s.route=undefined
  restoreMix(s)
  await app.remix()
  app.panel('mix')
  tell(result.device)
}

export async function autoSync(app:Studio) {
  const s=app.song,chart=s.chart
  if(!chart||!s.audio) return
  const notes=chart.parts.flatMap((p,i)=>p.notes.map(n=>[n.start,n.dur,n.pitch,i===s.track?1:0.55]))
  const result=await app.task('Matching the tab to your recording…',signal=>
    analyze<{anchors:Anchor[];similarity:number}>(app,'align',routed(s.data,s.route),
      {notes,duration:chart.duration,bars:chart.bars.map(b=>b.start)},signal))
  if(result) {
    s.anchors=result.anchors;s.nudge=0
    tell(result.similarity<0.53?'The match is uncertain. Check the first bar and add anchors if needed.':
      'Aligned '+Math.max(1,result.anchors.length-1)+' bars. Check the first beat in Sync.')
    app.draw()
    app.seek(app.audio.position)
  }
  app.panel('sync')
}

export function syncPanel(app:Studio){
  const s=app.song,chart=s.chart
  const pane=$('panel')
  if(app.draft||!chart||!s.audio) {
    pane.innerHTML=`<h2>Sync</h2><p>${app.draft?'Drafts follow the recording directly. Adjust bar one in Draft or select an imported part to align its tab.':s.demo?'This exercise is already in time. Open a tab with a recording to align your own music.':chart?'The synthesized guide follows the score. Add a recording for automatic alignment.':'Attach a matching Guitar Pro or MusicXML tab to follow the recording.'}</p>
      ${app.draft?'':`<button class="primary" id="attachSync">${icon('open')}${s.demo?'Open files':chart?'Attach recording':'Attach tab'}</button>`}`
    if(!app.draft) $('attachSync').onclick=()=>$(s.demo?'open':chart?'addAudio':'addTab').click()
    return
  }
  const bars=chart.bars
  const initial=Math.max(0,indexAt(bars,app.toScore(app.audio.position)+0.01,b=>b.start))
  pane.innerHTML=`
    <div class="row"><h2>Sync</h2><div class="spacer"></div><span class="badge">${s.anchors.length} points</span></div>
    <button class="primary full" id="match">${icon('sync')} Auto-align</button>
    <div class="stack"><div class="row"><h3>Nudge tab</h3><span class="spacer"></span><b id="nudgeVal"></b></div>
      <div class="row">${tool('earlier','minus','Tab 25 ms earlier','25 ms')}<button id="zeroNudge" class="grow">Reset</button>${tool('later','plus','Tab 25 ms later','25 ms')}</div>
      <input type="range" id="nudge" min="-3000" max="3000" step="5" aria-label="Tab delay in milliseconds">
      <small>Positive values move the tab later in the recording.</small>
    </div>
    <hr><div class="stack"><h3>Pin a bar</h3>
      <p>Choose a bar, seek to its first beat in the recording, then set the point.</p>
      <select id="whichBar" aria-label="Score bar">${bars.map((b,i)=>`<option value="${i}">Bar ${b.no+1} · ${clock(b.start,true)} ${esc(b.section)}</option>`).join('')}</select>
      <div class="row"><button id="toBar">Go to bar</button><button class="grow" id="setPoint">${icon('plus')} Pin here</button></div>
      <button id="clearPoints">Clear all points</button>
    </div>
    <div class="stack" id="anchors"></div>`
  const chosen=select('whichBar')
  chosen.value=String(initial)
  const change=(t:number)=>{
    s.nudge=Math.max(-3,Math.min(3,Math.round(t*1000)/1000))
    set('nudgeVal',(s.nudge>0?'+':'')+Math.round(s.nudge*1000)+' ms')
    input('nudge').value=String(Math.round(s.nudge*1000))
    app.draw()
  }
  change(s.nudge)
  const move=(t:number)=>{change(t);app.seek(app.audio.position)}
  $('match').onclick=()=>void autoSync(app)
  $('earlier').onclick=()=>move(s.nudge-0.025)
  $('later').onclick=()=>move(s.nudge+0.025)
  $('zeroNudge').onclick=()=>move(0)
  input('nudge').oninput=()=>move(+input('nudge').value/1000)
  $('toBar').onclick=()=>app.seek(app.toAudio(bars[+chosen.value].start))
  const update=()=>{
    const anchors=$('anchors')
    button('clearPoints').disabled=!s.anchors.length
    anchors.replaceChildren()
    s.anchors.forEach(([x,y],i)=>{
      const b=bars.find(b=>Math.abs(b.start-x)<0.001)
      const row=document.createElement('div');row.className='row'
      row.innerHTML=`<button class="grow">${b?'Bar '+(b.no+1):'End'} · ${clock(y+s.nudge,true)}</button><button aria-label="Remove sync point">${icon('close')}</button>`
      row.querySelectorAll('button')[0].onclick=()=>app.seek(y+s.nudge)
      row.querySelectorAll('button')[1].onclick=()=>{s.anchors.splice(i,1);redraw()}
      anchors.append(row)
    })
  }
  const redraw=()=>{update();app.draw();app.seek(app.audio.position)}
  $('setPoint').onclick=()=>{
    try {
      const b=bars[+chosen.value]
      s.anchors=pin(s.anchors,b.start,app.audio.position-s.nudge)
      redraw()
      tell('Pinned bar '+(b.no+1)+' at '+clock(app.audio.position,true))
    }catch(e){problem(e)}
  }
  $('clearPoints').onclick=()=>{s.anchors=[];redraw()}
  update()
}
