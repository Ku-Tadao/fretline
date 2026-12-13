import type { Studio } from './studio'
import { clamp, pitchName, type Draft, type Pluck } from './music'
import { beatLight, camera, mapHighway, fullyFretted, neckCamera, neckView, stepTarget, visible, visibleHands, type Camera, type HighwayMap } from './highway-model'
import { arena, lightRig, scenery } from './highway-scene'
import { paintTrainer,practiceWindow } from './highway-trainer'
import { paintNeck } from './highway-neck'
import { chordCue, paintHighway, type NoteBox } from './highway-paint'
import { practiceMarks, stageMultiplier, type PracticeMark } from './live'
import { $, active, button, set, tell } from './ui'
import './highway.css'

/** One additional view of Studio, not a second player. The Studio animation
 * loop calls paint after wait-mode interception and before its idle check. */
export class Highway {
  private canvas=$<HTMLCanvasElement>('road')
  private pen=this.canvas.getContext('2d',{alpha:false})
  private background=document.createElement('canvas')
  private venue=new Image()
  private lights=localStorage.getItem('fretline.stageLights')!=='off'
  private reduce=matchMedia('(prefers-reduced-motion: reduce)')
  private tuning:number[]=[]
  private width=0
  private height=0
  private dpr=0
  private geometry?:Camera
  private map?:HighwayMap
  private boxes:NoteBox[]=[]
  private last=''
  private animating=false
  private mirror=false
  private arcade=false
  get practice(){return this.on&&!this.arcade}
  startPractice(){
    this.arcade=false
    this.focus(false)
    this.show(!button('highway').disabled)
    this.app.updateControls()
  }
  // Neck: left to right is the guitar neck. Lanes: one lane per string.
  private neck=localStorage.getItem('fretline.layout')==='neck'
  // Shared with the 2D fretboard's Left-handed button.
  private get lefty(){return localStorage.getItem('fretline.leftHanded')==='on'}
  private maxFret=24
  private wide=false
  private span=3
  private lastDraft?:Draft
  private transpose=NaN
  // Only this separate preview opens on the highway. Draft creation always
  // opens its editor, and non-fretted parts keep their native score display.
  on=true
  constructor(private app:Studio){
    this.venue.onload=()=>{this.geometry=undefined;this.last=''}
    this.venue.src='/arena.png'
    active('stageLights',this.lights)
    $('stageLights').onclick=()=>{
      this.lights=!this.lights
      localStorage.setItem('fretline.stageLights',this.lights?'on':'off')
      active('stageLights',this.lights)
      this.geometry=undefined
      this.last=''
    }
    $('highway').onclick=()=>this.startPractice()
    $('heroMode').onclick=()=>{
      this.arcade=!this.arcade
      this.focus(false)
      this.show(true)
      this.app.updateControls()
    }
    $('mirror').onclick=()=>{
      this.mirror=!this.mirror
      this.show(true)
    }
    $('layout').onclick=()=>{
      this.neck=!this.neck
      localStorage.setItem('fretline.layout',this.neck?'neck':'lanes')
      this.show(true)
    }
    $('lefty').onclick=()=>{
      localStorage.setItem('fretline.leftHanded',this.lefty?'off':'on')
      this.show(true)
      this.app.hooks.refresh?.(this.app)
    }
    $('wide').onclick=()=>this.focus(!this.wide)
    active('wide',false)
    const resize=()=>{
      this.width=this.canvas.clientWidth
      this.height=this.canvas.clientHeight
      this.geometry=undefined
      this.last=''
    }
    new ResizeObserver(resize).observe(this.canvas)
    this.reduce.addEventListener('change',()=>{this.last=''})
    const hit=(e:MouseEvent)=>this.boxes.findLast(b=>Math.abs(e.offsetX-b.x)<b.rx&&Math.abs(e.offsetY-b.y)<b.ry)
    this.canvas.onpointermove=e=>{this.canvas.style.cursor=hit(e)?'pointer':''}
    this.canvas.onclick=e=>{
      const note=hit(e)
      if(note) app.seek(note.at)
    }
  }
  refresh(){
    const d=this.app.draft,p=this.app.part
    this.tuning=d?d.kind==='chords'?[]:d.tuning:p&&!p.drums?p.tuning:[]
    const count=this.tuning.length
    const usable=!!this.pen&&fullyFretted(this.app.events,count)
    const toggle=button('highway')
    toggle.disabled=!usable
    toggle.title=usable?'Practice fretboard (H)':'3D needs a string and fret for every practice target'
    const editing=!!d&&d!==this.lastDraft
    this.lastDraft=d
    this.show(this.on&&usable&&!editing)
  }
  invalidate(){
    this.map=undefined
    this.last=''
  }
  private show(value:boolean){
    if(value&&button('highway').disabled)return
    this.on=value
    const s=this.app.score
    this.canvas.hidden=!value
    $('studio').classList.toggle('practice-mode',this.practice)
    active('heroMode',this.arcade)
    active('highway',this.practice)
    this.app.audio.fourBeats=this.practice
    button('countIn').title=this.practice?'Count four beats before playing':'Count one bar before playing'
    set('mirror',this.practice?(this.mirror?'Low on top':'Low on bottom'):'Mirror')
    $('surface').closest('.sheet')!.classList.toggle('highway',value)
    $('score').inert=value
    $('draft').inert=value
    active('scroll',!value&&!s.page);active('page',!value&&s.page)
    active('mirror',this.mirror);active('lefty',this.lefty);active('layout',this.neck)
    $('surface').closest('.sheet')!.classList.toggle('neck-view',this.neck)
    set('layout',this.neck?'Neck':'Lanes')
    button('layout').title=this.neck?'Neck view: frets left to right. Switch to one lane per string':
      'Lanes view: one lane per string. Switch to the guitar neck, frets left to right'
    button('mirror').title=this.practice?'Flip string orientation':this.neck?'Put the low string on top':'Reverse the lane order for left-handed practice'
    this.invalidate()
    this.geometry=undefined
    this.boxes=[]
    this.zoom(0)
    if(!value){
      this.focus(false)
      return
    }
    this.width=this.canvas.clientWidth
    this.height=this.canvas.clientHeight
    this.transpose=NaN
    this.paint(this.app.audio.position)
  }
  focus(value:boolean){
    this.wide=value
    document.querySelector('.work')!.classList.toggle('wide-road',value)
    active('wide',value)
    set('wide',value?'Exit focus':'Focus')
    button('wide').title=value?'Show tools (Esc)':'Hide tools for a wider stage (F)'
  }
  zoom(direction:number){
    this.span=clamp(this.span-direction*.5,1.5,5)
    set('zoom',this.on?this.span.toFixed(1)+' s':Math.round(this.app.score.zoom*100)+'%')
    for(const id of ['smaller','larger']){
      const farther=id==='smaller'
      const el=button(id)
      el.title=this.on?farther?'Show more time ahead':'Spread out incoming notes':farther?'Zoom out':'Zoom in'
      el.setAttribute('aria-label',el.title)
      el.disabled=this.on?(farther?this.span>=5:this.span<=1.5):!this.app.song.chart&&!this.app.draft
    }
  }
  key(key:string){
    if(key==='h'){
      if(button('highway').disabled)tell(button('highway').title)
      else if(this.on)this.leave(this.app.score.page)
      else this.show(true)
      return true
    }
    if(!this.on) return false
    if(key==='f'||key==='escape'&&this.wide){this.focus(!this.wide);return true}
    if(key===','||key==='.'){
      const at=stepTarget(this.timeline(),this.app.audio,key===','?-1:1)
      if(at!==undefined)this.app.seek(at)
      return true
    }
    return false
  }
  leave(page:boolean){
    this.on=false
    this.app.score.page=page
    this.app.renderSheet()
  }
  private timeline(){
    if(!this.map){
      this.map=mapHighway(this.app.events,this.app.bars,this.tuning.length,t=>this.app.toAudio(t))
      let top=0
      for(const a of this.map.attacks)for(const {p} of a.notes)top=Math.max(top,p.fret,p.slideTo??0,p.slideFrom??0)
      this.maxFret=Math.max(24,top)
    }
    return this.map
  }
  private fit(dpr:number){
    this.dpr=dpr
    const w=Math.round(this.width*dpr),h=Math.round(this.height*dpr)
    this.canvas.width=this.background.width=w
    this.canvas.height=this.background.height=h
    const base=this.background.getContext('2d',{alpha:false})!
    base.setTransform(dpr,0,0,dpr,0,0)
    this.geometry=camera(this.width,this.height,this.tuning.length,this.mirror)
    if(this.practice){
      base.fillStyle='#0d1016'
      base.fillRect(0,0,this.width,this.height)
      return
    }
    arena(base,this.geometry,this.venue,this.lights)
    if(!this.neck)scenery(base,this.geometry)
  }
  private describe(transpose:number){
    this.transpose=transpose
    const names=this.tuning.map((p,i)=>(this.tuning.length-i)+' '+pitchName(p+transpose))
    if(this.practice||this.neck)this.canvas.setAttribute('aria-label',(this.practice?'Practice fretboard. ':'3D neck. ')+'Strings top to bottom: '+
      (this.mirror?names:names.reverse()).join(', ')+'. Frets run '+(this.lefty?'right to left':'left to right')+
      '. Play each fret at the board. '+(this.practice?'Wide bars are open strings.':'Zero means open.'))
    else this.canvas.setAttribute('aria-label','3D highway. Strings left to right: '+
      (this.mirror?names.reverse():names).join(', ')+'. Play at the amber line. Zero means open.')
  }
  paint(t:number){
    const c=this.pen
    if(!this.on||!c||!this.width||!this.height)return
    const a=this.app.audio
    const ratio=Math.min(2,window.devicePixelRatio,Math.sqrt(4_000_000/(this.width*this.height)))
    const marks=practiceMarks()
    const signature=[t,a.speed,a.shift,a.loop,a.a,a.b,this.span,marks.at(-1)?.stamp,ratio].join('/')
    if(!this.animating&&signature===this.last)return
    this.last=signature
    if(!this.geometry||this.dpr!==ratio)this.fit(ratio)
    const g=this.geometry!
    const now=performance.now(),grades=new Map<number,PracticeMark & {fret:number}>()
    for(const m of marks) {
      if(now-m.stamp>650)continue
      for(const p of this.app.events[m.index]?.plucks||[]) grades.set(p.string,{...m,fret:p.fret})
    }
    this.animating=grades.size>0
    const clock={position:t,speed:a.speed,duration:a.duration,loop:a.loop,a:a.a,b:a.b}
    const frame=visible(this.timeline(),clock,this.span)
    c.resetTransform()
    c.drawImage(this.background,0,0)
    c.setTransform(ratio,0,0,ratio,0,0)
    const capo=this.app.draft?.capo??this.app.part?.capo??0
    if(capo+a.shift!==this.transpose)this.describe(capo+a.shift)
    if(this.practice){
      const view=practiceWindow(neckView(this.timeline().views,t,this.reduce.matches),this.maxFret)
      const n=neckCamera(this.width,this.height,this.tuning.length,view,this.mirror,this.lefty)
      this.boxes=paintTrainer(c,n,frame,this.span,this.tuning,this.transpose,grades,now,this.reduce.matches)
    }else{
      const quiet=this.reduce.matches||!this.lights
      if(!quiet)lightRig(c,g,beatLight(this.timeline(),clock),stageMultiplier())
      const chord=frame.attacks.find(n=>n.dt>=-.095&&n.notes.length>1)
      if(chord)chordCue(c,g,this.app.events[chord.i],chord.dt<=.012,this.neck?this.lefty:this.mirror)
      if(this.neck){
        const view=neckView(this.timeline().views,t,this.reduce.matches)
        const n=neckCamera(this.width,this.height,this.tuning.length,view,this.mirror,this.lefty)
        this.boxes=paintNeck(c,n,frame,visibleHands(this.timeline(),clock,this.span),this.span,this.maxFret,
          this.tuning,this.transpose,grades,now,quiet)
      }else this.boxes=paintHighway(c,g,frame,this.span,this.tuning,this.transpose,grades,now,quiet)
    }
    const cue=frame.attacks.findLast(n=>n.dt>=-.095&&n.dt<=.012)??
      frame.attacks.find(n=>n.dt>0)??frame.attacks.at(-1)
    const text=cue?(cue.dt<-.095?'Hold':cue.dt<=.012?'Now':'Next')+'  ·  '+cue.notes.map(({p})=>
      'S'+p.string+' '+(p.fret===0?'open':'fret '+p.fret)+techniqueText(p)).join('  +  '):''
    set('wayCue',text)
  }
}

const techniqueText=(p:Pluck)=>[p.legato==='h'&&'hammer-on',p.legato==='p'&&'pull-off',p.mute&&'palm mute',
  p.harmonic&&p.harmonic+' harmonic',p.slideFrom!==undefined&&'slide in',p.slideTo!==undefined&&'slide to '+p.slideTo,
  p.bend&&'bend '+p.bend,p.vibrato&&'vibrato'].filter(Boolean).map(t=>' '+t).join('')
