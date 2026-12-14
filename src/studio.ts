import { Transport,channels,mix,peaks,routed,type Mixer,type Route } from './audio'
import { demoChart,demoStems } from './demo'
import { clock,clamp,loadTab,mapTime,indexAt,pitchName,targets,synthesize,type Bar,type Chart,type Draft,
  type Anchor,type Stereo,type Target } from './music'
import { Engraving } from './notation'
import { Highway } from './highway'
import { TempoTrainer,trainerSettings } from './tempo-trainer'
import { Overview } from './overview'
import { $,active,button,dialog,drawWave,esc,hoverWave,icon,input,problem,select,set,tell,tool } from './ui'
import { noteDrop,opened,pick,recall,recentList,songId } from './recent'

import type { Recording } from './generate'
import { separatorPicker } from './native'

export type Song={
  generated?:Recording
  chart?:Chart; title:string; artist:string; tab?:File; audio?:File; demo?:boolean; study?:boolean; data:Stereo; mixer:Mixer;
  track:number; soloGuide:boolean; anchors:Anchor[]; nudge:number; draft?:Draft; useDraft:boolean; id?:string
  /** Side of the recording heard and analyzed while it has no stems. Stems carry their own. */
  route?:Route
}
export type Panel='mix'|'sync'|'input'|'draft'
export type Hooks={
  activate?:(app:Studio)=>void
  panel?:(app:Studio,p:Panel)=>boolean
  refresh?:(app:Studio)=>void
  tick?:(app:Studio,time:number,follow:boolean)=>void
  seek?:(app:Studio,position?:number)=>void
  trainingBlocked?:()=>boolean
  play?:(app:Studio)=>Promise<boolean>
  pause?:(app:Studio)=>void
  change?:(app:Studio)=>void
  key?:(app:Studio,key:string)=>boolean
  match?:(app:Studio)=>Promise<void>
  split?:(app:Studio)=>void
}
const filename=(s:string)=>s.replace(/\.[^.]+$/,'')
const colors=['#ffb648','#ff8a6b','#7cc0ff','#f291c4','#b9a2ff','#8be3b5']
const tabExt=/\.(?:gp[34578x]?|musicxml|mxl|xml)$/i
const audioExt=/\.(?:mp3|wav|flac|ogg|m4a|aac|webm|opus)$/i
const routes:[Route,string,string][]=[['left','L','Left channel only'],['stereo','LR','Stereo'],['right','R','Right channel only']]
const routeButtons=(id:string,route:Route='stereo',name:string)=>`<div class="segmented" role="group" aria-label="${name} channel">${routes.map(([r,label,title])=>
  `<button id="${id}-${r}" aria-pressed="${r===route}" title="${title}" aria-label="${name}: ${title}">${label}</button>`).join('')}</div>`

export class Studio {
  audio=new Transport()
  score=new Engraving($('score'))
  highway=new Highway(this)
  overview=new Overview(this)
  song!:Song
  bars:Bar[]=[]
  events:Target[]=[]
  waveData=new Float32Array(0)
  selected:Panel='mix'
  private frameTime=-1
  private beat=-1
  private barIndex=-1
  private eventIndex=-2
  private job?:AbortController
  private viewPlaying=false
  private lastVolume=0.68
  private mixing=0
  private trainer?:TempoTrainer
  private get canTrain(){const a=this.audio;return a.loop&&a.b<=a.duration&&a.b-a.a>=0.5&&!this.hooks.trainingBlocked?.()}
  constructor(public hooks:Hooks={}){
    this.bind()
    this.score.onSeek=s=>this.seek(this.toAudio(s))
    this.score.onError=e=>tell('Could not render this part. '+e,true)
    this.hooks.activate?.(this)
    this.demo()
    new ResizeObserver(()=>this.draw()).observe($('wavearea'))
    requestAnimationFrame(this.frame)
  }
  get draft() { return this.song?.useDraft?this.song.draft:undefined }
  get part() { return this.song?.chart?.parts[this.song.track] }
  get busy(){ return !!this.job }
  toScore(time:number){
    if(this.draft||!this.song.chart) return time
    return mapTime(this.song.anchors,time-this.song.nudge,true)
  }
  toAudio(time:number){
    if(this.draft||!this.song.chart) return time
    return mapTime(this.song.anchors,time)+this.song.nudge
  }
  progress(name:string,p?:number) {
    set('status',name)
    const bar=$<HTMLProgressElement>('progress')
    if(p==null) bar.removeAttribute('value')
    else bar.value=clamp(p,0,1)
  }
  async task<T>(name:string,run:(signal:AbortSignal)=>Promise<T>):Promise<T|undefined>{
    if(this.busy) return
    const ctrl=new AbortController()
    this.job=ctrl
    this.pause()
    this.progress(name)
    $('busy').hidden=false
    try { return await run(ctrl.signal) }
    catch(e){ if(!ctrl.signal.aborted) problem(e) }
    finally{this.job=undefined;$('busy').hidden=true}
  }
  demo(study=false){
    const chart=demoChart(study)
    const mixer=channels(demoStems(chart,study))
    this.install({chart,title:chart.score.title,artist:'Fretline',demo:true,study,track:0,
      data:mix(mixer),mixer,nudge:0,anchors:[],useDraft:false,soloGuide:false})
  }
  install(next:Song){
    this.pause()
    this.mixing++
    this.trainer=undefined
    this.song=next
    $('studio').classList.remove('library-open')
    this.selected=next.chart||next.draft?'mix':'draft'
    this.audio.update({speed:1,shift:0})
    this.audio.setAudio(this.heard())
    this.waveData=peaks(next.data)
    this.refresh()
  }
  async open(tab?:File,audio?:File,align=true){
    if(!tab&&!audio) return
    const old=this.song
    const result=await this.task('Opening your song…',async signal=>{
      const chart=tab?loadTab(new Uint8Array(await tab.arrayBuffer())):undefined
      signal.throwIfAborted()
      const track=chart?.preferred||0
      let data:Stereo
      if(audio) data=await this.audio.decode(audio)
      else if(chart){
        this.score.render(chart,track)
        data=await this.guide(chart,null,signal)
      } else throw Error('Choose a tab or a recording.')
      const id=await songId(tab,audio)
      signal.throwIfAborted()
      // A song opened before comes back as it was left.
      const st=recall(id)
      if(st){this.highway.on=st.view==='3d';this.score.page=st.view==='page'}
      this.install({chart,tab,audio,data,mixer:{},title:chart?.score.title?.trim()||filename((tab||audio)!.name),
        artist:chart?.score.artist?.trim()||'',track:st&&st.track<(chart?.parts.length||1)?st.track:track,
        nudge:st?.nudge||0,anchors:st?.anchors||[],draft:st?.draft,useDraft:!!st?.draft&&st.useDraft,soloGuide:false,id,route:st?.route})
      if(st){
        this.audio.update({speed:st.speed,shift:st.shift,a:st.a,b:Math.min(st.b,this.audio.duration),loop:st.loop})
        this.hooks.seek?.(this)
        this.updateControls()
      }
      return st?.anchors.length?'synced':'new'
    })
    if(!result&&this.song===old) this.refresh()
    if(result) await opened(this)
    if(result==='new'&&tab&&audio&&align) await this.hooks.match?.(this)
  }
  private guide(chart:Chart,solo:number|null,signal:AbortSignal){
    this.progress('Rendering the arrangement…',0)
    return synthesize(this.score.api,chart.duration,solo,f=>this.progress('Rendering the arrangement…',f),signal)
  }
  async renderGuide(solo:boolean,track=this.song.track){
    const s=this.song
    if(!s.chart) return
    const data=await this.task('Rendering guide…',signal=>this.guide(s.chart!,solo?track:null,signal))
    if(!data) {select('part').value=String(s.track);return}
    s.track=track
    s.soloGuide=solo
    s.data=data
    this.audio.setAudio(data,true)
    this.waveData=peaks(data)
    this.refresh()
  }
  /** What the transport plays: the stem mix, or the recording on its chosen side. */
  heard(){
    const s=this.song
    return Object.keys(s.mixer).length?mix(s.mixer):routed(s.data,s.route)
  }
  async remix(){
    const n=++this.mixing
    const running=this.audio.playing
    this.audio.setAudio(this.heard(),true)
    if(running&&n===this.mixing) await this.play(false)
  }
  async switchTrack(value:string){
    const s=this.song
    this.pause()
    if(value==='draft') s.useDraft=true
    else {
      if(s.soloGuide&&s.track!==+value) {
        await this.renderGuide(true,+value)
        return
      }
      s.useDraft=false;s.track=+value
    }
    this.refresh()
  }
  refresh(){
    const s=this.song, chart=s.chart
    set('title',s.title)
    $('title').title=s.title
    set('artist',s.artist)
    set('source',s.generated?'Generated · '+s.generated.kind:s.demo?'Demo · 3 stems':s.audio?filename(s.audio.name)===s.title?'Recording':s.audio.name:'Tab playback')
    $('source').title=s.audio?.name||s.tab?.name||''
    const parts=select('part')
    parts.replaceChildren()
    chart?.parts.forEach((p,i)=>parts.add(new Option(p.name,String(i))))
    if(s.draft) parts.add(new Option(s.draft.kind==='chords'?'Chord chart':s.draft.kind==='bass'?'Bass draft':'Guitar draft','draft'))
    if(!parts.options.length) parts.add(new Option('Recording','0'))
    parts.value=this.draft?'draft':String(s.track)
    parts.disabled=parts.options.length<=1
    $('score').hidden=!chart||!!this.draft
    $('draft').hidden=!this.draft
    $('empty').hidden=!!chart||!!this.draft
    for(const id of ['scroll','page','smaller','larger']) button(id).disabled=!chart&&!this.draft
    button('staff').disabled=!chart||!!this.draft||!this.part?.tuning.length||this.part.drums
    this.bars=chart?.bars||[]
    this.events=this.part?targets(this.part.notes):[]
    this.hooks.refresh?.(this)
    const tuning=this.draft?.tuning||this.part?.tuning||[]
    const capo=this.draft?.capo??this.part?.capo??0
    set('tuning',tuning.map(n=>pitchName(n,false)).join('  ')+(capo?'   ·   Capo '+capo:''))
    $('tuning').title=tuning.map(n=>pitchName(n)).join(' ')
    this.renderSheet()
    this.panel()
    this.hooks.change?.(this)
    this.updateControls()
    this.draw()
    this.paint(true)
  }
  renderSheet() {
    if(this.song.chart&&!this.draft) this.score.render(this.song.chart,this.song.track)
    active('staff',this.score.staff)
    this.frameTime=-1;this.barIndex=-1;this.eventIndex=-2;this.beat=-1
    set('bar',''); set('bpm','');set('next','');$('pulse').replaceChildren()
    if(this.draft) this.hooks.refresh?.(this)
    this.highway.refresh()
  }
  draw(){
    if(!this.song) return
    this.highway.invalidate()
    drawWave(this.waveData,this.audio.duration,this.bars.map(b=>this.toAudio(b.start)),
      this.draft?[]:this.song.anchors.map(a=>a[1]+this.song.nudge))
    this.overview.render()
  }
  panel(panel:Panel=this.selected) {
    this.selected=panel
    for(const b of document.querySelectorAll<HTMLElement>('[data-panel]')) b.setAttribute('aria-pressed',String(b.dataset.panel===panel))
    $('panel').scrollTop=0
    if(panel==='mix') this.mixerPanel()
    else if(!this.hooks.panel?.(this,panel)) $('panel').replaceChildren()
  }
  private mixerPanel(){
    const {song:s}=this,entries=Object.entries(s.mixer)
    const studio=entries.length>0
    $('panel').innerHTML=`
      <div class="row"><h2>${studio?'Stem mixer':s.audio?'Recording':'Tab playback'}</h2><div class="spacer"></div>${studio?'<button id="resetMix">Reset</button>':''}</div>
      ${entries.map(([name,c],i)=>`<div class="channel" style="--tone:${colors[i%colors.length]}">
        <div class="row"><i></i><b>${esc(name)}</b>${routeButtons('r'+i,c.route,esc(name))}<button id="m${i}" aria-label="Mute ${esc(name)}" title="Mute ${esc(name)}" aria-pressed="${c.muted}">M</button>
          <button id="s${i}" class="solo" aria-label="Solo ${esc(name)}" title="Solo ${esc(name)}" aria-pressed="${c.solo}">S</button></div>
        <div class="row"><input class="grow" type="range" min="0" max="120" id="v${i}" value="${Math.round(c.volume*100)}" aria-label="${esc(name)} volume">
          <small id="vol${i}">${Math.round(c.volume*100)}%</small></div></div>`).join('')}
      ${studio?'<small>M mutes a part and S plays it solo; you can solo several. L or R plays one side only, handy when a guitar is panned hard.</small>':''}
      ${s.audio&&!studio?`<div class="stack"><h3>Channel</h3>${routeButtons('rec',s.route,'Recording')}
        <small>Play only the left or right side, in both ears. Many recordings pan the guitars hard. Drafts and auto-align use the same side.</small></div>`:''}
      ${s.demo?`<hr><div class="stack">
        ${s.draft?'':`<button id="study">${icon('track')}${s.study?'Back to Copper Coast':'Try chord study'}</button>`}
        <h3>Play your own song</h3><p>Open a Guitar Pro or MusicXML tab, a recording, or both together.</p><button id="own">${icon('open')} Choose files</button>${recentList()}</div>`:
      `${s.audio?(studio?'':`<p>Split the recording into stems on this PC. Which stems you get depends on the model.</p>
       <button class="primary" id="separate">${icon('mix')}Separate stems</button>
       <label>Model<select id="separator"></select></label>
       <label>Processor<select id="processor"><option value="auto">GPU if available</option><option value="cpu">CPU</option></select></label>
       <div class="stack" id="separatorAbout"></div>`):
       `<p>Playing a synthesized guide from the imported tab.</p>
        <button id="soloGuide" aria-pressed="${s.soloGuide}">${s.soloGuide?'Play all parts':'Solo selected part'}</button>`}
       <hr><div class="stack">${tool('attach','sync',s.audio?'Replace recording':'Attach recording',s.audio?'Replace recording':'Attach recording')}
       ${s.chart?'':tool('attachTab','track','Attach tab','Attach tab')}</div>`}`
    if(s.demo){
      $('own').onclick=()=>$('open').click()
      if(!s.draft)$('study').onclick=()=>this.demo(!s.study)
    }else {
      $('attach').onclick=()=>void pick('addAudio')
      if(!s.chart) $('attachTab').onclick=()=>void pick('addTab')
      if(!s.audio) $('soloGuide').onclick=()=>void this.renderGuide(!s.soloGuide)
      else if(!studio){
        $('separate').onclick=()=>this.hooks.split?.(this)
        void separatorPicker(select('separator'),select('processor'),$('separatorAbout'),this.audio.duration).catch(problem)
      }
    }
    const bindRoute=(id:string,set:(r:Route)=>void)=>{for(const [r] of routes) $(id+'-'+r).onclick=()=>{set(r);this.mixerPanel();void this.remix().catch(problem)}}
    if(s.audio&&!studio) bindRoute('rec',r=>s.route=r)
    if(!studio) return
    const changed=()=>{this.mixerPanel(); void this.remix().catch(problem)}
    $('resetMix').onclick=()=>{
      entries.forEach(([,c])=>{c.solo=false;c.muted=false;c.volume=1;c.route='stereo'})
      changed()
    }
    entries.forEach(([,c],i)=>{
      $('m'+i).onclick=()=>{c.muted=!c.muted;if(c.muted)c.solo=false;changed()}
      $('s'+i).onclick=()=>{c.solo=!c.solo;if(c.solo)c.muted=false;changed()}
      input('v'+i).oninput=()=>set('vol'+i,input('v'+i).value+'%')
      input('v'+i).onchange=()=>{c.volume=+input('v'+i).value/100;void this.remix().catch(problem)}
      bindRoute('r'+i,r=>c.route=r)
    })
  }
  updateControls(){
    const a=this.audio
    input('seek').max=String(a.duration)
    set('duration',clock(a.duration));set('rate',Math.round(a.speed*100)+'%');set('shift',(a.shift>0?'+':'')+a.shift+' st')
    active('repeat',a.loop)
    this.showTrainer()
    $('pointA').title='Set start · '+clock(a.a,true)+' ( [ )'
    $('pointB').title='Set end · '+clock(a.b,true)+' ( ] )'
    const loop=$('loopSpan')
    loop.hidden=!a.loop
    loop.style.left=100*a.a/a.duration+'%'
    loop.style.width=100*(a.b-a.a)/a.duration+'%'
    this.overview.paintLoop()
    input('tempo').value=String(Math.round(a.speed*100))
    for(const id of ['a','b'] as const){
      const el=$('drag'+id)
      el.style.left=100*a[id]/a.duration+'%'
      el.setAttribute('aria-valuenow',a[id].toFixed(2))
      el.setAttribute('aria-valuemax',String(a.duration))
      el.title=id.toUpperCase()+' · '+clock(a[id],true)
    }
    button('slower').disabled=a.speed<=0.25
    button('faster').disabled=a.speed>=(this.highway.practice?1:1.5)
    button('up').disabled=a.shift>=12
    button('down').disabled=a.shift<=-12
    input('volume').value=String(Math.round(a.volume*100));active('mute',!a.volume)
  }
  async play(count=true){
    try{
      if(this.busy) return
      if(await this.hooks.play?.(this)) return
      await this.audio.play(null,count)
    } catch(e){problem(e)}
  }
  pause(){
    this.audio.pause()
    this.hooks.pause?.(this)
  }
  seek(seconds:number){
    if(!Number.isFinite(seconds)) return
    this.trainer=undefined
    if(this.audio.loop&&(seconds<this.audio.a||seconds>=this.audio.b)) this.audio.update({loop:false})
    this.audio.seek(seconds)
    this.hooks.seek?.(this)
    this.paint(true)
    this.updateControls()
  }
  jump(n:number){
    const t=this.audio.position
    const k=indexAt(this.bars,this.toScore(t+0.01),b=>b.start)
    const i=n<0&&k>=0&&t-this.toAudio(this.bars[k].start)>0.35?k:k+n
    this.seek(this.bars.length?this.toAudio(this.bars[clamp(i,0,this.bars.length-1)].start):t+n*5)
  }
  private paint(follow=false) {
    if(!this.song) return
    const a=this.audio,t=a.position
    if(a.playing!==this.viewPlaying){
      this.viewPlaying=a.playing
      $('play').innerHTML=icon(a.playing?'pause':'play')
      $('play').setAttribute('aria-label',a.playing?'Pause':'Play')
    }
    if(this.highway.on)this.highway.paint(t)
    if(!follow&&this.frameTime===t) return
    this.frameTime=t
    set('elapsed',clock(t))
    input('seek').value=String(t)
    $('head').style.left=(t/Math.max(0.001,a.duration)*100)+'%'
    const s=this.toScore(t)
    if(!this.highway.on&&this.song.chart&&!this.draft) this.score.locate(s,follow||a.playing)
    const i=Math.max(0,indexAt(this.bars,s,b=>b.start))
    const b=this.bars[i]
    this.overview.paint(t,i)
    if(b){
      if(i!==this.barIndex){
        this.barIndex=i;this.beat=-1
        set('bar',b.no<0?'':`Bar ${b.no+1} / ${this.bars.at(-1)!.no+1}`)
        set('bpm',Math.round(b.bpm)+' BPM')
        $('pulse').innerHTML='<i></i>'.repeat(clamp(b.beats,0,16))
      }
      const beat=clamp(Math.floor((s-b.start)/(b.end-b.start)*b.beats),0,b.beats-1)
      if(this.beat!==beat){
        this.beat=beat
        Array.from($('pulse').children).forEach((dot,k)=>dot.classList.toggle('current',k===beat))
      }
    }
    const idx=indexAt(this.events,s+0.006,n=>n.time)
    if(idx!==this.eventIndex||follow){
      this.eventIndex=idx
      const target=this.events[Math.max(0,idx)]
      if(target){
        const n=target.plucks[0],names=target.chord||target.pitches.map(p=>pitchName(p+a.shift)).join(' · ')
        set('next',names+(n?.string&&target.pitches.length===1?`    /    String ${n.string} · ${n.fret===0?'Open':'Fret '+n.fret}`:''))
      } else set('next','')
    }
  }
  private frame=()=>{
    requestAnimationFrame(this.frame)
    const a=this.audio
    if(!this.song) return
    this.advanceTrainer()
    const time=a.position
    this.hooks.tick?.(this,time,a.playing||this.frameTime!==time)
    // Let wait mode claim a final note even when the frame lands at EOF.
    if(a.playing&&!a.loop&&time>=a.duration) this.pause()
    this.paint()
  }
  private showTrainer(){
    const t=this.trainer
    active('trainer',!!t&&!t.done)
    const status=t?(t.done?'Target reached: '+t.speed+'%.':
      t.speed+'% → '+t.settings.target+'%. '+t.remaining+' '+(t.remaining===1?'pass':'passes')+' to the next increase.'):
      this.hooks.trainingBlocked?.()?'Switch out of Wait mode to use the trainer.':
      this.canTrain?'Start at A and build up your speed on every set of passes.':'Turn on an A–B loop at least half a second long first.'
    set('trainerStatus',status)
    $('trainer').title='Speed trainer: '+status
    button('trainerStart').disabled=!this.canTrain
    button('trainerStop').hidden=!t
  }
  stopTrainer(){
    this.trainer=undefined
    this.showTrainer()
  }
  private advanceTrainer(){
    const t=this.trainer,a=this.audio
    if(!t)return
    if(!this.canTrain){this.stopTrainer();return}
    if(!a.playing||t.done)return
    const before=t.remaining,rate=t.observe(a.loopClock,a.loopTurn)
    if(rate!==undefined){
      a.update({speed:rate/100})
      this.hooks.seek?.(this,a.a)
      this.updateControls()
      if(t.done)tell('Speed trainer target reached: '+rate+'%.')
    } else if(t.remaining!==before)this.showTrainer()
  }
  private startTrainer(){
    if(!this.canTrain)return
    const settings=trainerSettings(...(['trainerFrom','trainerTarget','trainerStep','trainerPasses'] as const)
      .map(id=>input(id).valueAsNumber) as [number,number,number,number])
    if(!settings){set('trainerStatus','Use whole numbers and set a target above the starting speed.');return}
    this.trainer=new TempoTrainer(settings)
    this.audio.update({speed:settings.start/100},this.audio.a)
    this.hooks.seek?.(this,this.audio.a)
    this.updateControls()
    this.paint(true)
    dialog('trainerDlg').close()
    tell('Speed trainer ready at '+settings.start+'%.')
  }
  private adjust(setting:'speed'|'shift',amount:number){
    const a=this.audio
    if(setting==='speed'){
      this.trainer=undefined
      a.update({speed:amount?clamp(Math.round((a.speed+amount)*100)/100,0.25,this.highway.practice?1:1.5):1})
    } else a.update({shift:amount?clamp(a.shift+amount,-12,12):0})
    this.hooks.seek?.(this)
    this.updateControls()
    this.paint(true)
  }
  private mark(start:boolean){
    const a=this.audio,p=a.position
    if(start) {
      if(p>a.duration-0.08) return tell('Choose a start before the end of the recording.',true)
      this.trainer=undefined
      a.update({a:p,b:p>=a.b-0.08?a.duration:a.b})
      if(a.loop) this.hooks.seek?.(this)
      tell('Loop starts at '+clock(p,true))
    } else {
      if(p<=a.a+0.08) return tell('Set the end after point A.',true)
      this.trainer=undefined
      a.update({b:p,loop:true})
      this.hooks.seek?.(this)
      tell('Looping '+clock(a.a,true)+' – '+clock(a.b,true))
    }
    this.updateControls()
  }
  private bind(){
    const on=(id:string,fn:()=>void)=>$(id).onclick=fn
    for(const b of document.querySelectorAll<HTMLElement>('[data-panel]')) b.onclick=()=>this.panel(b.dataset.panel as Panel)
    on('live',()=>{this.highway.focus(false);this.panel('input')});on('help',()=>dialog('helpDlg').showModal())
    on('toast',()=>$('toast').hidden=true)
    on('cancel',()=>this.job?.abort())
    on('play',()=>this.audio.playing?this.pause():void this.play())
    on('home',()=>this.seek(this.audio.loop?this.audio.a:0))
    on('back',()=>this.jump(-1));on('forward',()=>this.jump(1))
    on('page',()=>this.highway.leave(true))
    on('scroll',()=>this.highway.leave(false))
    on('staff',()=>{this.score.staff=!this.score.staff;this.renderSheet()})
    const zoom=(d:number)=>{
      if(this.highway.on)return this.highway.zoom(Math.sign(d))
      this.score.zoom=clamp(this.score.zoom+d,0.75,2);this.renderSheet()
    }
    on('larger',()=>zoom(0.125));on('smaller',()=>zoom(-0.125))
    input('tempo').oninput=()=>{
      const delta=+input('tempo').value/100-this.audio.speed
      if(delta)this.adjust('speed',delta)
    }
    on('slower',()=>this.adjust('speed',-0.05));on('faster',()=>this.adjust('speed',0.05));on('rate',()=>this.adjust('speed',0))
    on('down',()=>this.adjust('shift',-1));on('up',()=>this.adjust('shift',1));on('shift',()=>this.adjust('shift',0))
    on('pointA',()=>this.mark(true));on('pointB',()=>this.mark(false))
    on('repeat',()=>{this.trainer=undefined;this.audio.update({loop:!this.audio.loop});this.hooks.seek?.(this);this.updateControls()})
    on('trainer',()=>{this.showTrainer();dialog('trainerDlg').showModal()})
    on('trainerStop',()=>{this.stopTrainer();dialog('trainerDlg').close();tell('Speed trainer stopped. Current speed kept.')})
    $<HTMLFormElement>('trainerForm').onsubmit=e=>{e.preventDefault();this.startTrainer()}
    on('mute',()=>{if(this.audio.volume)this.lastVolume=this.audio.volume;this.audio.setVolume(this.audio.volume?0:this.lastVolume);this.updateControls()})
    select('part').onchange=()=>void this.switchTrack(select('part').value)
    input('volume').oninput=()=>{this.audio.setVolume(+input('volume').value/100);this.updateControls()}
    input('seek').oninput=()=>this.seek(+input('seek').value)
    hoverWave()
    on('goTab',()=>input('addTab').click());on('goDraft',()=>this.panel('draft'))
    for(const id of ['addAudio','addTab']){
      input(id).onchange=()=>{
        const file=input(id).files?.[0]
        if(file) void this.open(id==='addTab'?file:this.song.tab,id==='addAudio'?file:this.song.audio)
        input(id).value=''
      }
    }
    const fileChange=()=>{
      const tab=input('tabFile').files?.[0], rec=input('audioFile').files?.[0]
      set('tabName',tab?.name||'GP3–8, GPX, XML, MXL')
      set('audioName',rec?.name||'WAV, FLAC, MP3 and other supported audio')
      $('pickTab').classList.toggle('loaded',!!tab)
      $('pickAudio').classList.toggle('loaded',!!rec)
      button('load').disabled=!tab&&!rec
    }
    input('tabFile').onchange=input('audioFile').onchange=fileChange
    on('pickTab',()=>void pick('tabFile'));on('pickAudio',()=>void pick('audioFile'))
    on('open',()=>{input('tabFile').value=input('audioFile').value='';fileChange();dialog('openDlg').showModal()})
    on('load',()=>{dialog('openDlg').close();void this.open(input('tabFile').files?.[0],input('audioFile').files?.[0])})
    on('demo',()=>{dialog('openDlg').close();this.demo()})
    window.addEventListener('dragover',e=>{e.preventDefault();if(!this.busy)$('drop').hidden=false})
    window.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drop').hidden=true})
    window.addEventListener('drop',e=>{
      e.preventDefault();$('drop').hidden=true
      noteDrop(e.dataTransfer)
      const files=Array.from(e.dataTransfer?.files||[])
      const tab=files.find(f=>tabExt.test(f.name)),rec=files.find(f=>audioExt.test(f.name))
      if(!files.length||files.length!==Number(!!tab)+Number(!!rec)) return tell('Drop one tab, one recording, or one of each.',true)
      dialog('openDlg').close()
      void this.open(tab,rec)
    })
    window.addEventListener('keydown',e=>{
      const k=e.key.toLowerCase()
      if(document.querySelector('dialog[open]'))return
      if(this.busy){if(k==='escape')this.job?.abort();return}
      if(e.ctrlKey&&k==='o'){e.preventDefault();$('open').click();return}
      if($('studio').classList.contains('library-open'))return
      if(e.ctrlKey||e.altKey||e.metaKey)return
      if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement){
        if(k!==' '||e.target instanceof HTMLSelectElement||e.target.type!=='range')return
      }
      if(!e.repeat&&this.highway.key(k)){e.preventDefault();return}
      if(this.hooks.key?.(this,k)){e.preventDefault();return}
      const id=({' ':'play','home':'home','arrowleft':'back','arrowright':'forward','[':'pointA',']':'pointB',l:'repeat','-':'slower','+':'faster','=':'faster',m:'mute','?':'help'} as Record<string,string>)[k]
      if(id&&!e.repeat){e.preventDefault();$(id).click()}
    })
  }
}
