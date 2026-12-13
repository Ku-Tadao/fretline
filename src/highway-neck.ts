import { clamp, pitchName, type Pluck } from './music'
import { fretMid, fretX, inlay, type NeckCamera, type visible, type visibleHands } from './highway-model'
import { disc, figures, gradient, line, path, stringColor, type Pen } from './highway-scene'
import { mark, type NoteBox } from './highway-paint'
import type { PracticeMark } from './live'

type Frame=ReturnType<typeof visible>
type Hands=ReturnType<typeof visibleHands>

/** Neck view, drawn every frame because the camera follows the hand. About
 * fifty strokes of board plus the visible notes: cheap next to the notes. */
export function paintNeck(c:Pen,g:NeckCamera,frame:Frame,hands:Hands,span:number,maxFret:number,
    tuning:number[],transpose:number,grades:Map<number,PracticeMark>,now:number,reduced:boolean){
  const boxes:NoteBox[]=[]
  const near=g.project(0),far=g.project(1)
  const nut=fretX(0),end=fretX(maxFret)
  // Floor: the fret lanes receding into time.
  path(c,'#0b111ddd',near.x(nut),near.floor,near.x(end),near.floor,far.x(end),far.floor,far.x(nut),far.floor)
  for(const h of hands){
    const a=g.project(h.from/span),b=g.project(h.to/span)
    const l=fretX(h.lo-1),r=fretX(h.hi)
    path(c,h.from>0?'#5fb8ff1c':'#ffc46a24',a.x(l),a.floor,a.x(r),a.floor,b.x(r),b.floor,b.x(l),b.floor)
    if(h.shift&&h.from<span*.97){
      // Announce the shift where it starts, so the hand can get there in time.
      line(c,'#8fd0ff',2*a.scale+1,a.x(l),a.floor,a.x(r),a.floor)
      c.font=figures(clamp(15*a.scale,10,15));c.textAlign='center';c.textBaseline='bottom'
      c.fillStyle='#bfe4ff';c.fillText('Move to '+h.lo,a.x((l+r)/2),a.floor-3)
    }
  }
  for(let n=0;n<=maxFret;n++){
    const u=fretX(n)
    line(c,n?'#c9d6ff24':'#f1e6c766',n?1:2.5,near.x(u),near.floor,far.x(u),far.floor)
  }
  c.textBaseline='middle'
  for(const beat of frame.grid){
    const row=g.project(beat.dt/span),major=beat.bar!==undefined||beat.loop
    line(c,beat.loop?'#97cfff':major?'#e7e5ff66':'#c3d8ff22',major?1.6:1,row.x(nut),row.floor,row.x(end),row.floor)
    if(beat.bar&&g.ground-row.floor>14){
      c.font=figures(clamp(14*row.scale,10,13));c.textAlign=g.lefty?'left':'right';c.fillStyle='#d9e2ff'
      c.fillText(String(beat.bar),row.x(nut)-(g.lefty?-8:8),row.floor)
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
  path(c,'#140f12e6',x0,top,x1,top,x1,bottom,x0,bottom)
  const now=hands.find(h=>h.from===0)
  if(now){
    const l=b.x(fretX(now.lo-1)),r=b.x(fretX(now.hi))
    path(c,'#ffc46a26',l,top,r,top,r,bottom,l,bottom)
  }
  const mid=(top+bottom)/2
  for(let f=1;f<=maxFret;f++){
    const dots=inlay(f),x=b.x(fretMid(f))
    if(x<-10||x>g.width+10)continue
    for(let i=0;i<dots;i++)disc(c,'#e9dcc455',x,dots===2?top+(bottom-top)*(i?.7:.3):mid,clamp(g.rowHeight*.22,3,7))
  }
  for(let n=0;n<=maxFret;n++){
    const x=b.x(fretX(n))
    if(x<-4||x>g.width+4)continue
    line(c,n?'#b9bccb':'#f3ead2',n?2:6,x,top,x,bottom)
  }
  for(let s=1;s<=g.count;s++){
    const y=b.y(g.row(s)),thick=1+(s-1)/Math.max(1,g.count-1)*2.2
    line(c,'#0008',thick+2,x0,y+1,x1,y+1)
    line(c,stringColor(s),thick,x0,y,x1,y)
  }
  // Amber marks the strike line, as in Lanes.
  line(c,'#ffad4c',3,x0,bottom+2,x1,bottom+2)
  c.font=figures(13);c.textAlign='center';c.textBaseline='top'
  for(let f=1;f<=maxFret;f++){
    const x=b.x(fretMid(f))
    if(x<0||x>g.width)continue
    const held=now&&f>=now.lo&&f<=now.hi
    c.fillStyle=held?'#ffd690':inlay(f)?'#e6ecff':'#8f9abb'
    c.fillText(String(f),x,bottom+7)
  }
}

const size=(g:NeckCamera,f:number,scale:number)=>{
  const width=(fretX(f)-fretX(f-1))*g.unit
  const hh=Math.min(g.rowHeight*.44,15)*Math.pow(scale,.7)
  return {hw:clamp(width*.38,hh*1.1,32)*Math.pow(scale,.7),hh}
}

/** Ghost finger positions of the next notes, on the board itself. */
function preview(c:Pen,g:NeckCamera,frame:Frame){
  const b=g.project(0)
  const next=frame.attacks.filter(a=>a.dt>.012).slice(0,2)
  next.forEach((a,k)=>{
    c.globalAlpha=k?.3:.6
    for(const {p} of a.notes){
      const y=b.y(g.row(p.string)),ink=stringColor(p.string)
      if(p.fret===0){c.setLineDash([6,5]);line(c,ink,2,b.x(fretX(g.view.lo)),y,b.x(fretX(g.view.hi)),y);c.setLineDash([]);continue}
      const {hw,hh}=size(g,p.fret,1)
      c.strokeStyle=ink;c.lineWidth=2.5;c.setLineDash([5,3])
      c.beginPath();c.roundRect(b.x(fretMid(p.fret))-hw,y-hh,hw*2,hh*2,hh*.5);c.stroke()
      c.setLineDash([])
    }
  })
  c.globalAlpha=1
}

function gem(c:Pen,x:number,y:number,hw:number,hh:number,p:Pluck,on:boolean){
  const ink=stringColor(p.string)
  const shape=()=>{
    c.beginPath()
    if(p.harmonic){c.moveTo(x,y-hh*1.25);c.lineTo(x+hw,y);c.lineTo(x,y+hh*1.25);c.lineTo(x-hw,y);c.closePath()}
    else c.roundRect(x-hw,y-hh,hw*2,hh*2,hh*.45)
  }
  // Same build as the Lanes tiles: a dark lip, a tinted edge, then a lit face.
  c.save();c.translate(0,hh*.36);shape();c.fillStyle='#020613db';c.fill();c.restore()
  c.save();c.translate(0,hh*.2);shape();c.fillStyle=ink+'96';c.fill();c.restore()
  shape();c.fillStyle=gradient(c,y-hh,hh*2,'#fff8ee',ink,ink);c.fill()
  c.strokeStyle=on?'#fff5cd':'#090d1c';c.lineWidth=on?2.4:1.3;c.stroke()
  if(on){c.strokeStyle='#ffbc59aa';c.lineWidth=1.6;c.beginPath();c.roundRect(x-hw-5,y-hh-5,hw*2+10,hh*2+10,hh*.6);c.stroke()}
  c.font=figures(clamp(hh*1.3,9,24));c.textAlign='center';c.textBaseline='middle'
  c.fillStyle='#0a1120';c.fillText(String(p.fret),x,y+.8,hw*1.6)
  mark(c,x,y,hw,hh,p)
}

function notes(c:Pen,g:NeckCamera,frame:Frame,span:number,boxes:NoteBox[]){
  const caps:(()=>void)[]=[]
  for(const {notes,at,dt,chord} of frame.attacks){
    const row=g.project(Math.max(0,dt)/span),now=dt<=.012
    if(dt<-.095&&notes.every(n=>n.end<=0))continue
    const fretted=notes.filter(n=>n.p.fret>0)
    // A chord is one frame around its shape, named when the score names it.
    if(notes.length>1&&dt>=-.095){
      const rows=notes.map(n=>row.y(g.row(n.p.string)))
      const l=fretted.length?Math.min(...fretted.map(n=>fretX(n.p.fret-1))):fretX(g.view.lo)
      const r=fretted.length?Math.max(...fretted.map(n=>fretX(n.p.fret))):fretX(g.view.hi)
      const pad=g.rowHeight*.6*row.scale
      const top=Math.min(...rows)-pad,bottom=Math.max(...rows)+pad
      caps.push(()=>{
        c.strokeStyle=now?'#fff3c8':'#e8ecffaa';c.lineWidth=now?2.4:1.4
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
      if(p.fret===0){
        // Open strings span the hand's window, like an open-string bar.
        const l=fretX(g.view.lo),r=fretX(g.view.hi)
        const m=(l+r)/2
        if(end>Math.max(0,dt)+.05)path(c,ink+'60',row.x(m)-6*row.scale,y,row.x(m)+6*row.scale,y,tail.x(m)+6*tail.scale,tail.y(h),tail.x(m)-6*tail.scale,tail.y(h))
        caps.push(()=>{
          // A slim bar: three open strings in a chord must not bury the board.
          line(c,'#02050cbb',4*row.scale+3,row.x(l),y+1.5,row.x(r),y+1.5)
          line(c,now?'#fff5cd':ink,3*row.scale+1.5,row.x(l),y,row.x(r),y)
          const x=row.x((l+r)/2),hh=Math.min(g.rowHeight*.44,15)*Math.pow(row.scale,.7)
          disc(c,'#101825',x,y,hh*1.05)
          c.font=figures(clamp(hh*1.3,9,22));c.textAlign='center';c.textBaseline='middle'
          c.fillStyle='#fffbef';c.fillText('0',x,y+.8)
          mark(c,x,y,hh,hh,p)
          boxes.push({x,y,rx:Math.max(hh*2,(row.x(r)-row.x(l))/2),ry:hh+4,at})
        })
        continue
      }
      const {hw,hh}=size(g,p.fret,row.scale)
      if(end>Math.max(0,dt)+.05){
        // Sustain ribbon; a slide carries it across the frets it travels.
        const w=hw*.35,q=w*tail.scale/row.scale
        path(c,ink+'70',row.x(u)-w,y,row.x(u)+w,y,tail.x(v)+q,tail.y(h),tail.x(v)-q,tail.y(h))
        if(p.vibrato){
          c.beginPath()
          for(let i=0;i<=24;i++){
            const k=i/24,x=row.x(u)+(tail.x(v)-row.x(u))*k,yy=y+(tail.y(h)-y)*k
            c.lineTo(x+Math.sin(i*1.6)*w*1.2*(1-k*.6),yy)
          }
          c.strokeStyle='#fff8e8cc';c.lineWidth=1.4;c.stroke()
        }
      }
      if(p.slideFrom!==undefined){
        const s=g.project(clamp(dt/span+.05,0,1))
        line(c,ink,3*row.scale+1,s.x(fretMid(p.slideFrom)),s.y(h),row.x(u),y)
      }
      caps.push(()=>{
        if(!now)line(c,ink+'55',1.5,row.x(u),y+hh,row.x(u),row.floor)
        gem(c,row.x(u),y,hw,hh,p,now)
        boxes.push({x:row.x(u),y,rx:hw+3,ry:hh+4,at})
      })
    }
  }
  for(const draw of caps.reverse())draw()
}

function labels(c:Pen,g:NeckCamera,tuning:number[],transpose:number,grades:Map<number,PracticeMark>,now:number,reduced:boolean){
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
    const ok=m.grade!=='miss',ink=ok?m.grade==='perfect'?'#64f8b4':'#c9ef74':'#ff816b'
    c.save()
    c.globalAlpha=reduced?1:Math.min(1,(1-clamp((now-m.stamp)/650,0,1))*3)
    const cx=x+(g.lefty?-40:40)
    disc(c,ink,cx,y,Math.min(8,g.rowHeight*.4))
    if(ok){line(c,'#091821',2,cx-4,y,cx-1,y+3);line(c,'#091821',2,cx-1,y+3,cx+4,y-3)}
    else{line(c,'#241315',2,cx-3,y-3,cx+3,y+3);line(c,'#241315',2,cx-3,y+3,cx+3,y-3)}
    c.restore()
  }
}
