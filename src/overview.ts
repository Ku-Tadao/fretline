/** Song overview strip: one cell per bar, with sections, the A–B loop, the playhead and,
 * after a scored run, each bar's accuracy. Click seeks; shift-click or drag loops bars. */
import { clamp,indexAt } from './music'
import { barHeat } from './scoring'
import { barSection } from './sections'
import { $,esc,tell } from './ui'
import type { Studio } from './studio'

const pct=(x:number)=>(x*100).toFixed(3)+'%'
/** Coral at 0, amber at half, mint when clean. */
const heatColor=(acc:number)=>acc<0.5
  ?`color-mix(in oklab,var(--coral),var(--amber) ${Math.round(acc*200)}%)`
  :`color-mix(in oklab,var(--amber),var(--mint) ${Math.round((acc-0.5)*200)}%)`

export class Overview {
  private heat:(number|null)[]=[]
  private owner:unknown
  private part:string|undefined
  private layout=''
  private starts:number[]=[] // bar starts on the recording clock
  private cells:HTMLButtonElement[]=[]
  private names:string[]=[] // section name where one starts, per bar
  private current=-1
  private anchor=-1
  private drag=-1
  private root=$('overview')
  constructor(private app:Studio){
    const bars=$('ovBars')
    bars.addEventListener('pointerdown',e=>{
      if(e.button!==0||!this.cells.length) return
      e.preventDefault()
      const i=this.at(e.clientX)
      this.focusCell(i)
      if(e.shiftKey) return this.loop(this.anchor>=0?this.anchor:Math.max(0,this.current),i)
      this.drag=i
      bars.setPointerCapture(e.pointerId)
    })
    bars.addEventListener('pointermove',e=>{
      if(this.drag<0) return
      const i=this.at(e.clientX)
      if(i!==this.drag) this.preview(this.drag,i)
    })
    const end=(e:PointerEvent,commit:boolean)=>{
      if(this.drag<0) return
      const from=this.drag,to=this.at(e.clientX)
      this.drag=-1
      if(!commit) return this.paintLoop()
      this.anchor=from
      this.focusCell(to)
      if(to===from) this.go(from)
      else this.loop(from,to)
    }
    bars.addEventListener('pointerup',e=>end(e,true))
    bars.addEventListener('pointercancel',e=>end(e,false))
    // Keyboard and screen-reader activation arrive as clicks without a pointer (detail 0).
    bars.addEventListener('click',e=>{
      const cell=(e.target as HTMLElement).closest<HTMLElement>('[data-i]')
      if(e.detail!==0||!cell) return
      const i=+cell.dataset.i!
      if(e.shiftKey) this.loop(this.anchor>=0?this.anchor:Math.max(0,this.current),i)
      else {this.anchor=i;this.go(i)}
    })
    bars.addEventListener('keydown',e=>{
      const n=this.cells.length,from=this.cells.indexOf(document.activeElement as HTMLButtonElement)
      if(!n||from<0) return
      const k=e.key.toLowerCase(),step=({arrowleft:-1,arrowright:1,pageup:-8,pagedown:8} as Record<string,number>)[k]
      // Page Up/Down move between section starts, like the global keys; ±8 bars when there are none.
      const heads=this.names.flatMap((name,i)=>name?[i]:[])
      const section=!heads.length||!step||Math.abs(step)<8?-1:step<0?heads.findLast(i=>i<from)??0:heads.find(i=>i>from)??n-1
      const to=e.key==='Home'?0:e.key==='End'?n-1:section>=0?section:step?clamp(from+step,0,n-1):-1
      if(to<0) return
      e.preventDefault();e.stopPropagation()
      this.focusCell(to)
      if(e.shiftKey){
        if(this.anchor<0) this.anchor=from
        this.loop(this.anchor,to)
      } else this.anchor=-1
    })
  }
  private get bars(){ return this.app.bars }
  /** Bar under a screen x position. */
  private at(x:number){
    const r=$('ovBars').getBoundingClientRect()
    const t=clamp((x-r.left)/Math.max(1,r.width),0,1)*this.app.audio.duration
    return clamp(indexAt(this.starts,t,s=>s)-1,0,this.cells.length-1)
  }
  private go(i:number){ this.app.seek(this.starts[i]) }
  private span(i:number,j:number){
    const lo=Math.min(i,j),hi=Math.max(i,j)
    return {lo,hi,a:this.starts[lo],b:Math.min(this.app.audio.duration,this.app.toAudio(this.bars[hi].end))}
  }
  private loop(i:number,j:number){
    const {lo,hi,a,b}=this.span(i,j),audio=this.app.audio,p=audio.position
    if(b-a<0.08) return
    audio.update({a,b,loop:true})
    this.app.seek(p>=a&&p<b?p:a)
    const no=(k:number)=>this.bars[k].no+1
    tell(lo===hi?`Looping bar ${no(lo)}`:`Looping bars ${no(lo)}–${no(hi)}`)
  }
  private rove(i:number){
    for(const c of this.cells) if(c.tabIndex===0) c.tabIndex=-1
    if(this.cells[i]) this.cells[i].tabIndex=0
  }
  private focusCell(i:number){ this.rove(i);this.cells[i].focus() }
  private label(i:number){
    const b=this.bars[i],acc=this.heat[i]
    return (b.no<0?'Pickup':`Bar ${b.no+1}`)+(barSection(b)?`, ${barSection(b)}`:'')+(acc==null?'':`, ${Math.round(acc*100)}% hit`)
  }
  /** Layout from the bars and the sync map. Cheap when nothing moved. */
  render(){
    const app=this.app,dur=app.audio.duration,s=app.song
    // A new song or part starts with an empty map.
    const owner=s&&s.track+"|"+s.useDraft
    if(this.owner!==s||this.part!==owner){this.owner=s;this.part=owner;this.heat=[];this.layout=''}
    const show=!!s&&this.bars.length>0&&dur>0
    this.root.hidden=!show
    if(!show){this.cells=[];this.starts=[];this.layout='';return}
    this.starts=this.bars.map(b=>app.toAudio(b.start))
    const names=this.names=this.bars.map(barSection)
    const layout=dur+'|'+this.starts.join(',')+'|'+names.join('\u0001')
    if(layout===this.layout) return
    this.layout=layout
    const parts:string[]=[],sections:string[]=[]
    let open=-1
    const close=(until:number)=>{
      if(open<0) return
      if(this.bars[open].no<0&&names[open]==='Pickup'&&(until-this.starts[open])/dur<.055)return
      const left=clamp(this.starts[open]/dur,0,1)
      sections.push(`<span style="left:${pct(left)};width:${pct(Math.max(0,Math.min(1,until/dur)-left))}">${esc(names[open])}</span>`)
    }
    this.bars.forEach((b,i)=>{
      // A tab can run past a shorter recording: those bars collapse at the edge, still reachable by keyboard.
      const left=clamp(this.starts[i]/dur,0,1),right=clamp(app.toAudio(b.end)/dur,0,1)
      parts.push(`<button tabindex="-1" data-i="${i}"${names[i]?' class="section"':''} style="left:${pct(left)};width:${pct(Math.max(0,right-left))}"></button>`)
      if(names[i]){close(this.starts[i]);open=i}
    })
    close(Math.min(dur,app.toAudio(this.bars.at(-1)!.end)))
    $('ovSections').innerHTML=sections.join('')
    $('ovBars').innerHTML=parts.join('')
    this.cells=Array.from($('ovBars').querySelectorAll('button'))
    this.current=-1
    this.paintHeat()
    this.paintLoop()
    this.rove(0)
  }
  /** Merge one scored run's judged bars into the map. */
  record(judged:{bar:number;total:number;hit:number}[]){
    if(!judged.length) return
    this.heat=barHeat(this.heat,judged,this.bars.length)
    this.paintHeat()
  }
  private paintHeat(){
    const scored=this.heat.some(h=>h!=null)
    this.root.classList.toggle('scored',scored)
    this.cells.forEach((c,i)=>{
      const acc=this.heat[i]
      c.style.background=acc==null?'':heatColor(acc)
      c.ariaLabel=c.title=this.label(i)
    })
  }
  paintLoop(){
    const a=this.app.audio,dur=a.duration,span=$('ovLoop')
    span.hidden=!a.loop||!dur
    if(span.hidden) return
    span.style.left=pct(a.a/dur);span.style.width=pct((a.b-a.a)/dur)
  }
  private preview(i:number,j:number){
    const {a,b}=this.span(i,j),dur=this.app.audio.duration,span=$('ovLoop')
    span.hidden=false;span.style.left=pct(a/dur);span.style.width=pct((b-a)/dur)
  }
  /** Playhead and current bar; `bar` is the index Studio already found. */
  paint(time:number,bar:number){
    if(this.root.hidden) return
    $('ovHead').style.left=pct(time/Math.max(0.001,this.app.audio.duration))
    if(bar===this.current) return
    this.cells[this.current]?.removeAttribute('aria-current')
    this.current=bar
    const cell=this.cells[bar]
    if(!cell) return
    cell.setAttribute('aria-current','true')
    if(!this.root.contains(document.activeElement)) this.rove(bar)
  }
}
