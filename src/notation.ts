import type { AlphaTabApi, model } from '@coderline/alphatab'
import { indexAt, clamp, type Chart, type Part } from './music'

export class Engraving {
  api:AlphaTabApi
  private ready=false
  private current?:Chart
  private part?:Part
  private paper:HTMLElement
  private cursor:HTMLElement
  private barBox:HTMLElement
  private track=0
  private lastTime=0
  private lastRow=-1
  private position:{time:number; x:number; end:number; nextX:number;y:number; h:number;left:number; width:number}[]=[]
  page=false
  zoom=1.25
  staff=false
  onSeek:(time:number)=>void=()=>{}
  onError:(message:string)=>void=()=>{}
  constructor(private pane:HTMLElement){
    pane.innerHTML='<div class="paper"><div class="measure"></div><div class="notation"></div><div class="cursor"></div></div>'
    this.paper=pane.querySelector('.paper')!
    this.cursor=pane.querySelector('.cursor')!
    this.barBox=pane.querySelector('.measure')!
    const node=pane.querySelector<HTMLElement>('.notation')!
    this.api=new alphaTab.AlphaTabApi(node,{
      core:{scriptFile:new URL('/vendor/alphaTab.min.js',location.href).href,fontDirectory:new URL('/vendor/font/',location.href).href,
        useWorkers:true,enableLazyLoading:true,logLevel:alphaTab.LogLevel.Error},
      display:{layoutMode:alphaTab.LayoutMode.Horizontal,staveProfile:alphaTab.StaveProfile.Tab,
        scale:this.zoom,padding:[34,28,48,28],stretchForce:1.1,
        // Light ink on the dark stage (see --stage in theme.css).
        resources:{mainGlyphColor:'#f4f1ea',secondaryGlyphColor:'rgba(244,241,234,0.5)',
          staffLineColor:'rgba(255,255,255,0.22)',barSeparatorColor:'rgba(255,255,255,0.42)',
          barNumberColor:'#c9923c',scoreInfoColor:'#f4f1ea'}},
      player:{enablePlayer:false,enableCursor:false,enableUserInteraction:true}
    })
    this.api.renderStarted.on(()=>{this.ready=false;this.cursor.hidden=true;this.barBox.hidden=true})
    this.api.postRenderFinished.on(()=>this.refresh())
    this.api.error.on(err=>this.onError(String(err)))
    this.api.beatMouseDown.on(b=>this.clicked(b))
  }
  private clicked(beat:model.Beat){
    if(!this.part) return
    const options=this.part.beats.filter(b=>b.ref===beat||b.ref.id===beat.id)
    options.sort((a,b)=>Math.abs(a.start-this.lastTime)-Math.abs(b.start-this.lastTime))
    if(options.length) this.onSeek(options[0].start)
  }
  render(chart:Chart,track:number){
    this.current=chart
    this.track=track
    this.part=chart.parts[track]
    this.ready=false
    this.lastRow=-1
    this.pane.classList.toggle('paged',this.page)
    this.pane.scrollTo(0,0)
    const display=this.api.settings.display
    display.scale=this.zoom
    display.layoutMode=this.page?alphaTab.LayoutMode.Page:alphaTab.LayoutMode.Horizontal
    const fretted=this.part.tuning.length>0&&this.part.notes.some(n=>n.string>0)
    display.staveProfile=!fretted?alphaTab.StaveProfile.Score:this.staff?alphaTab.StaveProfile.ScoreTab:alphaTab.StaveProfile.Tab
    this.api.updateSettings()
    this.api.renderScore(chart.score,[track])
  }
  redraw(){
    if(this.current) this.render(this.current,this.track)
  }
  refresh(){
    const lookup=this.api.boundsLookup
    if(!this.current||!this.part||!lookup) return
    const points:typeof this.position=[]
    for(const beat of this.part.beats) {
      const bounds=lookup.findBeat(beat.ref)
      const mb=lookup.findMasterBarByIndex(this.current.bars[beat.no].no)
      if(!bounds||!mb) continue
      const r=mb.visualBounds
      const x=bounds.onNotesX||bounds.visualBounds.x
      const prev=points.at(-1)
      if(prev && x>prev.x && Math.abs(prev.y-r.y)<1) prev.nextX=x
      points.push({time:beat.start,x,end:beat.end,nextX:r.x+r.w,y:r.y,h:r.h,left:r.x,width:r.w})
    }
    this.position=points
    this.ready=true
    this.pane.dataset.ready=String(points.length)
    this.locate(this.lastTime,true)
  }
  locate(time:number,follow=false){
    this.lastTime=time
    if(!this.ready||!this.position.length) return
    const p=this.position[Math.max(0,indexAt(this.position,time,p=>p.time))]
    const q=clamp((time-p.time)/Math.max(0.01,p.end-p.time),0,1)
    const x=p.x+q*(p.nextX-p.x)
    const top=p.y-10
    this.cursor.hidden=false
    this.barBox.hidden=false
    this.cursor.style.transform=`translate(${x}px,${top}px)`
    this.cursor.style.height=`${p.h+20}px`
    this.barBox.style.transform=`translate(${p.left}px,${top}px)`
    this.barBox.style.width=`${p.width}px`
    this.barBox.style.height=`${p.h+20}px`
    if(!follow) return
    if(this.page){
      if(this.lastRow!==p.y){
        this.lastRow=p.y
        if(top<this.pane.scrollTop||p.y+p.h+25>this.pane.scrollTop+this.pane.clientHeight) this.pane.scrollTop=Math.max(0,top-30)
      }
    } else {
      this.pane.scrollLeft=Math.max(0,x-this.pane.clientWidth*0.28)
      if(this.lastRow!==p.y){
        this.lastRow=p.y
        this.pane.scrollTop=Math.max(0,this.paper.offsetTop+p.y-(this.pane.clientHeight-p.h)/2)
      }
    }
  }
}
