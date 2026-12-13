import { clamp,clock,indexAt,pitchName,type Draft } from './music'
import type { Studio } from './studio'
import { $,esc } from './ui'

export class DraftView {
  selected=-1
  choose:(index:number)=>void=()=>{}
  private rowCount=1
  private last=-1
  private width=0
  private height=0
  private y=0
  private margin=0
  private line=0
  private curr=-1
  private get el(){return $('draft')}

  prepare(app:Studio){
    const d=app.draft
    if(!d) return
    this.last=this.curr=-1
    const chords=d.kind==='chords'
    const bars=app.bars
    const page=app.score.page
    const z=app.score.zoom
    const total=bars.length
    const maxWidth=Math.max(200,this.el.clientWidth-22)
    const normalWidth=248*z
    this.margin=38*z
    this.rowCount=page?clamp(Math.floor((maxWidth-this.margin)/normalWidth),1,5):total
    this.width=page?(maxWidth-this.margin)/this.rowCount:normalWidth
    this.line=20*z
    this.y=(chords?48:46)*z
    this.height=this.y+(chords?80*z:this.line*(d.tuning.length-1)+42*z)
    const rows=Math.ceil(total/this.rowCount)
    const labels=chords?'':d.tuning.slice().reverse().map((p,i)=>`<span class="slabel" style="top:${this.y+i*this.line}px">${pitchName(p+d.capo,false)}</span>`).join('')
    const systems=Array.from({length:rows},(_,i)=>{
      const num=Math.min(this.rowCount,total-i*this.rowCount)
      const w=num*this.width
      const strings=chords?'':d.tuning.map((_,s)=>`<i class="string" style="top:${this.y+s*this.line}px;left:${this.margin}px;width:${w}px"></i>`).join('')
      return `<div class="draft-row" style="top:${i*this.height}px;height:${this.height}px;width:${w+this.margin}px">${labels}${strings}</div>`
    })
    const rowTop=(k:number)=>Math.floor(k/this.rowCount)*this.height
    const grid=bars.map((b,k)=>{
      const ticks=Array.from({length:b.beats},(_,a)=>`<i style="left:${100*a/b.beats}%"></i>`).join('')
      return `<div class="draft-bar" data-k="${k}" style="left:${this.margin+k%this.rowCount*this.width}px;top:${rowTop(k)+this.y-6}px;width:${this.width}px;height:${chords?55*z:this.line*(d.tuning.length-1)+12}px"><b>${b.no<0?'Pickup':b.no+1}</b>${ticks}</div>`
    })
    const at=(time:number)=>{
      const k=Math.max(0,indexAt(bars,time,b=>b.start))
      const b=bars[k]
      const left=this.margin+this.width*(k%this.rowCount+clamp((time-b.start)/(b.end-b.start),0,1))
      return {b,k,left,top:rowTop(k)+this.y}
    }
    const items=chords?d.chords.map((c,i)=>{
      const {left,top,b}=at(c.time)
      const w=Math.min(this.width/b.beats,(c.end-c.time)/(b.end-b.start)*this.width)
      const same=i>0&&d.chords[i-1].label===c.label&&c.time-b.start>0.05
      return `<button class="symbol ${same?'again':''}" data-item="${i}" title="${esc(c.label)} · ${clock(c.time,true)}" style="top:${top}px;left:${left+3}px;width:${Math.max(22,w-6)}px;height:${42*z}px">${same?'╱':esc(c.label)}</button>`
    }):d.notes.map((n,i)=>{
      const {left,top,b}=at(n.start)
      const time=n.start-b.start
      const len=Math.min(n.dur,b.end-b.start-time)*this.width/(b.end-b.start)
      const y=top+(n.string?n.string-1:0)*this.line
      const title=`${pitchName(n.pitch)} · ${clock(n.start,true)} · ${Math.round(n.dur*1000)} ms`
      return `<i class="length" style="top:${y-2}px;left:${left}px;width:${Math.max(0,len-6)}px"></i>
        <button class="fret ${n.string?'':'unplayable'}" data-item="${i}" title="${title}" aria-label="${title}" style="left:${left}px;top:${y}px">${n.string?n.fret:'?'}</button>`
    })
    this.el.innerHTML=`<div class="draft-paper" style="width:${this.margin+this.width*this.rowCount+16}px;height:${this.height*rows}px;font-size:${z*14}px">${systems.join('')}${grid.join('')}${items.join('')}<div id="draftCursor" class="cursor"></div></div>`
    this.el.classList.toggle('page-draft',page)
    this.el.onclick=e=>{
      const node=e.target as HTMLElement
      const item=node.closest<HTMLElement>('[data-item]')
      if(item) {
        const i=Number(item.dataset.item)
        app.pause()
        app.seek(chords?d.chords[i].time:d.notes[i].start)
        this.choose(i)
        return
      }
      const bar=node.closest<HTMLElement>('[data-k]')
      if(bar){
        const b=bars[Number(bar.dataset.k)]
        const rect=bar.getBoundingClientRect()
        app.seek(b.start+(b.end-b.start)*clamp((e.clientX-rect.x)/rect.width,0,1))
      }
    }
    this.highlight(this.selected)
    this.tick(app,app.audio.position,true)
  }
  highlight(i:number){
    this.el.querySelector('.chosen')?.classList.remove('chosen')
    this.selected=i
    this.el.querySelector(`[data-item="${i}"]`)?.classList.add('chosen')
  }
  tick(app:Studio,time:number,follow:boolean){
    const d:Draft|undefined=app.draft
    if(!d||!$('draftCursor')||!app.bars.length) return
    const k=Math.max(0,indexAt(app.bars,time,b=>b.start))
    const b=app.bars[k],row=Math.floor(k/this.rowCount)
    const x=this.margin+this.width*(k%this.rowCount+clamp((time-b.start)/(b.end-b.start),0,1))
    const y=row*this.height+this.y-10
    const cursor=$('draftCursor')
    cursor.style.transform=`translate(${x}px,${y}px)`
    cursor.style.height=(d.kind==='chords'?55*app.score.zoom:this.line*(d.tuning.length-1)+20)+'px'
    if(k!==this.last){
      this.el.querySelector('.draft-bar.current')?.classList.remove('current')
      this.el.querySelector(`[data-k="${k}"]`)?.classList.add('current')
      this.last=k
    }
    const i=d.kind==='chords'?indexAt(d.chords,time+0.004,c=>c.time):indexAt(d.notes,time+0.004,n=>n.start)
    if(i!==this.curr){
      this.el.querySelector('.sounding')?.classList.remove('sounding')
      this.el.querySelector(`[data-item="${i}"]`)?.classList.add('sounding')
      this.curr=i
    }
    if(follow){
      if(!app.score.page) this.el.scrollLeft=Math.max(0,x-this.el.clientWidth*0.28)
      else if(y<this.el.scrollTop||y+this.height-this.y>this.el.scrollTop+this.el.clientHeight)
        this.el.scrollTop=row*this.height
    }
  }
}
