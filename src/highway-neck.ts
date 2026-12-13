import { clamp, pitchName } from './music'
import { fretMid, fretX, inlay, type NeckCamera, type visible, type visibleHands } from './highway-model'
import { disc, figures, glow, gradient, line, path, rail, stringColor, type Pen } from './highway-scene'
import { buttonFace, judgement, ribbon } from './highway-effects'
import { mark, type NoteBox } from './highway-paint'
import type { PracticeMark } from './live'

type Frame=ReturnType<typeof visible>
type Hands=ReturnType<typeof visibleHands>

/** The deck is projected every frame because the camera follows the hand. */
export function paintNeck(c:Pen,g:NeckCamera,frame:Frame,hands:Hands,span:number,maxFret:number,
    tuning:number[],transpose:number,grades:Map<number,PracticeMark & {fret:number}>,now:number,reduced:boolean){
  const boxes:NoteBox[]=[]
  const near=g.project(0),far=g.project(1)
  const nut=fretX(Math.max(0,g.view.lo-1)),end=fretX(Math.min(maxFret,g.view.hi+1))
  // Floor: the fret lanes receding into time.
  const dir=g.lefty?-1:1
  for(const [u,side] of [[nut,-dir],[end,dir]])rail(c,near.x(u),near.floor,far.x(u),far.floor,side,far.scale)
  path(c,gradient(c,g.far,g.ground-g.far,'#263455','#10182a','#070b12'),
    near.x(nut),near.floor,near.x(end),near.floor,far.x(end),far.floor,far.x(nut),far.floor)
  for(const h of hands){
    const a=g.project(h.from/span),b=g.project(h.to/span)
    const l=fretX(h.lo-1),r=fretX(h.hi)
    path(c,h.from>0?'#5fb8ff2b':'#ffc46a20',a.x(l),a.floor,a.x(r),a.floor,b.x(r),b.floor,b.x(l),b.floor)
    if(h.shift&&h.from<span*.97){
      // Announce the shift where it starts, so the hand can get there in time.
      line(c,'#8fd0ff',2*a.scale+1,a.x(l),a.floor,a.x(r),a.floor)
      c.font=figures(clamp(15*a.scale,10,15));c.textAlign='center';c.textBaseline='bottom'
      c.fillStyle='#bfe4ff';c.fillText('Move to '+h.lo,a.x((l+r)/2),a.floor-3)
    }
  }
  for(let n=0;n<=maxFret;n++){
    const u=fretX(n)
    if(u<nut||u>end)continue
    line(c,n?'#c9d6ff36':'#f1e6c766',n?1:2.5,near.x(u),near.floor,far.x(u),far.floor)
  }
  c.textBaseline='middle'
  for(const beat of frame.grid){
    const row=g.project(beat.dt/span),major=beat.bar!==undefined||beat.loop
    line(c,beat.loop?'#97cfff':major?'#e7e5ff66':'#c3d8ff22',major?1.6:1,row.x(nut),row.floor,row.x(end),row.floor)
    for(const [u,side] of [[nut,-dir],[end,dir]]){
      const x=row.x(u)+side*11*row.scale
      glow(c,x,row.floor,22*row.scale,13*row.scale,'#ffb62e')
      line(c,'#fffada',3*row.scale,x-5*row.scale,row.floor,x+5*row.scale,row.floor)
    }
    if(beat.bar&&g.ground-row.floor>14){
      c.font=figures(clamp(14*row.scale,10,13));c.textAlign=g.lefty?'left':'right';c.fillStyle='#d9e2ff'
      c.fillText(String(beat.bar),row.x(nut)-dir*(24*row.scale+4),row.floor)
    }
  }
  board(c,g,maxFret,hands)
  preview(c,g,frame)
  notes(c,g,frame,span,boxes)
  labels(c,g,tuning,transpose,grades,now,reduced)
  return boxes
}

/** The board face at the strike line: wires, inlays, strings, fret numbers. */
function board(c:Pen,g:NeckCamera,maxFret:number,hands:Hands){
  const b=g.project(0),top=b.y(1),bottom=b.floor
  const x0=clamp(b.x(fretX(0)),-20,g.width+20),x1=clamp(b.x(fretX(maxFret)),-20,g.width+20)
  const depth=bottom-top
  path(c,gradient(c,top,depth,'#3b3b44','#181820','#100e15','#25232d','#0a0c12'),x0,top,x1,top,x1,bottom,x0,bottom)
  line(c,'#000917',7,x0,top,x1,top)
  line(c,'#edd5a7',2,x0,top,x1,top)
  // Fine, stationary grain in the ebony face.
  for(let i=1;i<depth;i+=3)line(c,i%5?'#ffffff06':'#00000044',1,x0,top+i,x1,top+i)
  const now=hands.find(h=>h.from===0)
  if(now){
    const l=b.x(fretX(now.lo-1)),r=b.x(fretX(now.hi))
    path(c,gradient(c,top,depth,'#ffc46a44','#ffaf4521','#ffbc5144'),l,top,r,top,r,bottom,l,bottom)
    line(c,'#ffbb58',3,l,top,r,top)
  }
  const mid=(top+bottom)/2
  for(let f=1;f<=maxFret;f++){
    const dots=inlay(f),x=b.x(fretMid(f))
    if(x<-10||x>g.width+10)continue
    for(let i=0;i<dots;i++){
      const y=dots===2?top+depth*(i?.7:.3):mid,r=clamp(g.rowHeight*.28,3,8)
      path(c,gradient(c,y-r,2*r,'#e3e5e9','#747579','#a8abae'),x-r*1.6,y,x,y-r,x+r*1.6,y,x,y+r)
    }
  }
  for(let n=0;n<=maxFret;n++){
    const x=b.x(fretX(n))
    if(x<-4||x>g.width+4)continue
    line(c,'#04050a',n?5:9,x,top,x,bottom)
    line(c,n?'#737b87':'#f3ead2',n?3:6,x,top,x,bottom)
    line(c,'#d7e1ea',1,x-.7,top,x-.7,bottom)
  }
  for(let s=1;s<=g.count;s++){
    const y=b.y(g.row(s)),thick=1+(s-1)/Math.max(1,g.count-1)*2.2
    line(c,'#0008',thick+2,x0,y+1,x1,y+1)
    line(c,stringColor(s)+'30',thick+4,x0,y,x1,y)
    line(c,stringColor(s),thick,x0,y,x1,y)
    line(c,'#ffffff8a',.6,x0,y-.4,x1,y-.4)
  }
  // Amber marks the strike line, as in Lanes.
  line(c,'#ffad4c',4,x0,bottom+2,x1,bottom+2)
  line(c,'#fffadd',1,x0,bottom+2,x1,bottom+2)
  c.font=figures(13);c.textAlign='center';c.textBaseline='top'
  for(let f=1;f<=maxFret;f++){
    const x=b.x(fretMid(f))
    if(x<0||x>g.width)continue
    const held=now&&f>=now.lo&&f<=now.hi
    c.fillStyle=held?'#ffd690':inlay(f)?'#e6ecff':'#8f9abb'
    c.fillText(String(f),x,bottom+7)
  }
}

// Cap each button against the projected string spacing. For quick runs
// use a narrow marker when a number would obscure the nearer fret.
const halfHeight=(g:NeckCamera,scale:number)=>clamp(g.rowHeight*.44*scale,6,18)
const size=(g:NeckCamera,f:number,scale:number)=>{
  const width=(fretX(f)-fretX(f-1))*g.unit
  const hh=halfHeight(g,scale)
  return {hw:clamp(width*.4*Math.sqrt(scale),hh*1.25,hh*2.35),hh}
}

/** Ghost finger positions of the next notes, on the board itself. */
function preview(c:Pen,g:NeckCamera,frame:Frame){
  const b=g.project(0)
  const next=frame.attacks.find(a=>a.dt>.012)
  if(!next)return
  c.save()
  c.globalAlpha=.85
  for(const {p} of next.notes){
    const y=b.y(g.row(p.string)),ink=stringColor(p.string)
    if(p.fret===0){c.setLineDash([6,5]);line(c,ink,2,b.x(fretX(g.view.lo)),y,b.x(fretX(g.view.hi)),y);c.setLineDash([]);continue}
    const {hw,hh}=size(g,p.fret,1)
    c.strokeStyle=ink;c.lineWidth=2.5;c.setLineDash([5,3])
    c.beginPath();c.roundRect(b.x(fretMid(p.fret))-hw,y-hh,hw*2,hh*2,hh*.5);c.stroke()
    c.setLineDash([])
  }
  c.restore()
}

function notes(c:Pen,g:NeckCamera,frame:Frame,span:number,boxes:NoteBox[]){
  const caps:(()=>void)[]=[]
  const nearest=new Map<number,{y:number;hh:number;fret:number}>()
  for(const {notes,at,dt,chord} of frame.attacks){
    const row=g.project(Math.max(0,dt)/span),now=dt<=.012
    if(dt<-.095&&notes.every(n=>n.end<=0))continue
    const fretted=notes.filter(n=>n.p.fret>0)
    // A chord is one frame around its shape, named when the score names it.
    if(notes.length>1&&dt>=-.095){
      const rows=notes.map(n=>row.y(g.row(n.p.string)))
      const l=fretted.length===notes.length?Math.min(...fretted.map(n=>fretX(n.p.fret-1))):fretX(g.view.lo)
      const r=fretted.length===notes.length?Math.max(...fretted.map(n=>fretX(n.p.fret))):fretX(g.view.hi)
      const pad=g.rowHeight*.54*row.scale
      const top=Math.min(...rows)-pad,bottom=Math.max(...rows)+pad
      caps.push(()=>{
        c.strokeStyle=now?'#ffbf57':'#ffc572b5';c.lineWidth=now?2.4:1.4
        c.beginPath();c.roundRect(row.x(l),top,row.x(r)-row.x(l),bottom-top,6*row.scale);c.stroke()
        if(chord){
          c.font=figures(clamp(16*row.scale,10,16));c.textAlign='center';c.textBaseline='bottom'
          c.fillStyle='#fff3d6';c.fillText(chord,(row.x(l)+row.x(r))/2,top-3)
        }
      })
    }
    for(const {p,end} of notes){
      const ink=stringColor(p.string),h=g.row(p.string)
      const tail=g.project(clamp(end,0,span)/span)
      const u=p.fret?fretMid(p.fret):0,v=p.slideTo!==undefined?(p.slideTo?fretMid(p.slideTo):fretX(0)):u
      const y=row.y(h)
      const prev=nearest.get(p.string),radius=halfHeight(g,row.scale)
      if(prev&&prev.fret===p.fret&&prev.y-y<prev.hh+radius+2){
        const x=p.fret?row.x(u):g.centre
        if(prev.y-y>prev.hh)line(c,ink,2,x-radius,y,x+radius,y)
        continue
      }
      nearest.set(p.string,{y,hh:radius,fret:p.fret})
      if(p.fret===0){
        // Open strings span the hand's window, like an open-string bar.
        const l=fretX(g.view.lo),r=fretX(g.view.hi)
        const m=(l+r)/2
        if(end>Math.max(0,dt)+.05)ribbon(c,row.x(m),y,6*row.scale,tail.x(m),tail.y(h),6*tail.scale,ink,now)
        caps.push(()=>{
          const x=row.x(m),half=Math.abs(row.x(r)-row.x(l))/2
          const hh=radius
          line(c,'#03040bdd',hh*.6+3,x-half,y+1,x+half,y+1)
          line(c,ink,hh*.55,x-half,y,x+half,y)
          line(c,'#ffffffbb',1,x-half,y-1,x+half,y-1)
          if(hh<8){
            disc(c,ink,x,y,hh)
            disc(c,'#060915',x,y,hh*.64)
          }else buttonFace(c,x,y,hh*1.6,hh,ink,0,now)
          mark(c,x,y,hh*1.6,hh,p)
          boxes.push({x,y,rx:Math.max(hh*2,half),ry:hh+2,at})
        })
        continue
      }
      const {hw,hh}=size(g,p.fret,row.scale)
      if(end>Math.max(0,dt)+.05){
        // Sustain ribbon; a slide carries it across the frets it travels.
        const w=hw*.35,q=w*tail.scale/row.scale
        ribbon(c,row.x(u),y,w,tail.x(v),tail.y(h),q,ink,now,!!p.vibrato)
      }
      if(p.slideFrom!==undefined){
        const s=g.project(clamp(dt/span+.05,0,1))
        line(c,ink,3*row.scale+1,s.x(fretMid(p.slideFrom)),s.y(h),row.x(u),y)
      }
      caps.push(()=>{
        if(!now){
          line(c,ink+'88',1.6,row.x(u),y+hh,row.x(u),row.floor)
          glow(c,row.x(u),row.floor,hw,6,ink+'ad')
        }
        buttonFace(c,row.x(u),y,hw,hh,ink,p.fret,now)
        mark(c,row.x(u),y,hw,hh,p)
        boxes.push({x:row.x(u),y,rx:hw+3,ry:hh+4,at})
      })
    }
  }
  for(const draw of caps.reverse())draw()
}

function labels(c:Pen,g:NeckCamera,tuning:number[],transpose:number,grades:Map<number,PracticeMark & {fret:number}>,now:number,reduced:boolean){
  const b=g.project(0),size=clamp(g.rowHeight*.62,10,15)
  const x=g.lefty?g.width-30:30
  path(c,'#090d18e8',x-28,b.y(1)-2,x+28,b.y(1)-2,x+28,b.floor+2,x-28,b.floor+2)
  c.textBaseline='middle';c.textAlign='center'
  for(let s=1;s<=g.count;s++){
    const y=b.y(g.row(s))
    c.font=figures(size);c.fillStyle=stringColor(s);c.fillText(String(s),x-14,y)
    c.fillStyle='#eef1fa';c.fillText(pitchName(tuning[tuning.length-s]+transpose),x+8,y,30)
    const m=grades.get(s)
    if(!m)continue
    const cx=x+(g.lefty?-40:40)
    const u=m.fret?fretMid(m.fret):(fretX(g.view.lo)+fretX(g.view.hi))/2
    judgement(c,m,now,reduced,cx,y,Math.min(8,g.rowHeight*.4),b.x(u),y,Math.min(34,g.rowHeight*1.5))
  }
}
