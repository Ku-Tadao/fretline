import { chordName } from './chords'
import { clamp,pitchName,type Pluck } from './music'
import { fretMid,fretX,inlay,type NeckCamera,type visible } from './highway-model'
import { disc,glow,gradient,line,path,type Pen } from './highway-scene'
import type { NoteBox } from './highway-paint'
import type { PracticeMark } from './live'

const palette=['#ff575f','#ffd648','#53b4ff','#ff933d','#45df95','#c18aff']
export function wire(count:number,s:number){
  const i=count-s-Math.max(0,count-6)
  return palette[i]??(i===-1?'#48e3ed':'#ff8bcd')
}
export function practiceWindow(view:{lo:number;hi:number},max:number){
  const width=Math.min(max,Math.max(12,view.hi-view.lo))
  const lo=clamp((view.lo+view.hi-width)/2,0,max-width)
  return {lo,hi:lo+width}
}
const digits=(size:number)=>'bold '+Math.round(size)+'px Consolas, monospace'
type Frame=ReturnType<typeof visible>
type Marks=Map<number,PracticeMark & {fret:number}>
function block(c:Pen,x:number,y:number,w:number,h:number,ink:string,p:Pluck){
  c.beginPath();c.roundRect(x-w,y-h,w*2,h*2,Math.min(5,h*.4))
  c.fillStyle=p.legato?'#11151e':ink;c.fill()
  c.lineWidth=p.legato?2:1.5;c.strokeStyle=p.legato?ink:'#070b11';c.stroke()
  c.textAlign='center';c.textBaseline='middle'
  c.fillStyle=p.legato?ink:'#080d15';c.font=digits(clamp(h*1.52,12,25))
  c.fillText(String(p.fret),x,y+.5,w*1.8)
  const tag=p.legato?.toUpperCase()||(p.mute?'PM':p.harmonic?'◇':p.vibrato?'∿':'')
  if(tag){
    c.fillStyle=ink;c.font=digits(13);c.fillText(tag,x-w-10,y)
  }
  if(p.bend){
    const u=x+w+12
    c.beginPath();c.moveTo(x+w,y);c.quadraticCurveTo(u,y,u,y-h-5)
    c.strokeStyle=ink;c.lineWidth=2;c.stroke()
    path(c,ink,u-4,y-h-4,u,y-h-11,u+4,y-h-4)
  }
}

/** Frets run across the screen. Each string is a height above the grid,
 * with recording time projected into depth. No decorative hit simulation. */
export function paintTrainer(c:Pen,g:NeckCamera,frame:Frame,span:number,tuning:number[],transpose:number,
    grades:Marks,now:number,reduced:boolean){
  const boxes:NoteBox[]=[]
  const b=g.project(0),f=g.project(1),dir=g.lefty?-1:1
  const lo=fretX(g.view.lo),hi=fretX(g.view.hi)
  const left=b.x(lo),right=b.x(hi),floor=b.floor,top=b.y(1)
  const horizon=f.floor-g.board*f.scale
  const a=g.rowHeight
  const base=gradient(c,horizon,g.height-horizon,'#10151f','#141b25','#0c1016')
  c.fillStyle=base;c.fillRect(0,0,g.width,g.height)
  path(c,gradient(c,f.floor,floor-f.floor,'#151c27','#212a36','#1c2531'),
    left,floor,right,floor,f.x(hi),f.floor,f.x(lo),f.floor)
  for(const beat of frame.grid){
    const r=g.project(beat.dt/span)
    const major=beat.loop||beat.bar!==undefined
    line(c,beat.loop?'#ffbf57':major?'#94aec880':'#94aec832',major?1.8:1,r.x(lo),r.floor,r.x(hi),r.floor)
    if(major&&r.floor<top-12){
      c.font=digits(13);c.textAlign=g.lefty?'left':'right';c.textBaseline='middle'
      c.fillStyle='#b9c9dd'
      c.fillText(beat.loop?'B / A':String(beat.bar),r.x(lo)-dir*12,r.floor)
    }
  }
  for(let n=Math.ceil(g.view.lo);n<=g.view.hi;n++){
    const u=fretX(n)
    line(c,'#93acc335',1,b.x(u),floor,f.x(u),f.floor)
  }
  for(const u of [lo,hi])line(c,'#9bafc56e',1.5,b.x(u),floor,f.x(u),f.floor)
  // The strike plane has an opaque face and numbered fret positions.
  const next=frame.attacks.find(n=>n.dt>.012)
  const held=new Set(frame.attacks.filter(n=>n.dt<=.012).flatMap(n=>n.notes.map(v=>v.p.fret)))
  path(c,gradient(c,top,g.board,'#1a222e','#141b25'),left,top,right,top,right,floor,left,floor)
  for(let n=Math.ceil(g.view.lo);n<=g.view.hi;n++){
    const u=fretX(n),x=b.x(u)
    line(c,n?'#98acbf65':'#c3cad4',n?1.25:3,x,top,x,floor)
  }
  for(let n=Math.floor(g.view.lo)+1;n<=Math.ceil(g.view.hi);n++){
    const u=fretMid(n),x=b.x(u)
    if(u<lo||u>hi)continue
    const dots=inlay(n)
    for(let i=0;i<dots;i++)disc(c,'#8696ad88',x,top+g.board*(dots===1 ? .5:i ? .72:.28),clamp(a*.19,3,7))
    c.textAlign='center';c.textBaseline='middle'
    if(held.has(n))glow(c,x,floor,60,17,'#90eeff77')
    c.font=digits(clamp(g.height*.035,16,26));c.fillStyle=held.has(n)?'#89efff':dots?'#ffffff':'#c5ceda'
    c.fillText(String(n),x,floor+(g.height-floor)*.54)
  }
  c.fillStyle=gradient(c,floor-12,24,'#7ae6ff00','#7ae6ff65','#7ae6ff00')
  c.fillRect(Math.min(left,right),floor-12,Math.abs(right-left),24)
  line(c,'#b8f3ff',2.4,left,floor,right,floor)
  c.font=digits(13);c.textAlign=g.lefty?'left':'right';c.fillStyle='#a8e9ff'
  c.fillText('NOW',left-13*dir,floor)
  for(let s=1;s<=g.count;s++){
    const y=b.y(g.row(s)),ink=wire(g.count,s),weight=(g.count===4?2.8:1.25)+1.4*s/g.count
    line(c,ink+'aa',weight,left,y,right,y)
    c.textAlign='center';c.font=digits(clamp(a*.59,11,18));c.fillStyle=ink
    c.fillText(pitchName(tuning[g.count-s]+transpose),left-35*dir,y)
    const landing=next?.notes.find(n=>n.p.string===s)?.p
    if(landing?.fret){
      const x=b.x(fretMid(landing.fret))
      if(x>=Math.min(left,right)&&x<=Math.max(left,right)){
        disc(c,'#10151d',x,y,7)
        disc(c,ink,x,y,5)
        disc(c,'#10151d',x,y,3)
      }
    }
    const m=grades.get(s)
    if(!m)continue
    c.save()
    c.globalAlpha=reduced?1:clamp(1-(now-m.stamp)/650,0,1)
    const x=m.fret?b.x(fretMid(m.fret)):g.centre
    const color=m.grade==='miss'?'#ff796b':'#6ff6bc'
    if(!reduced)glow(c,x,y,m.fret?65:g.width*.4,a,color+'ac')
    line(c,color,3,x-22,y+a*.43,x+22,y+a*.43)
    c.font=digits(18);c.fillStyle=color;c.fillText(m.grade==='miss'?'×':'✓',right+21*dir,y)
    c.restore()
  }

  const draw:(()=>void)[]=[]
  const closest=new Map<number,number>()
  for(const attack of frame.attacks){
    const {at,dt,notes}=attack,r=g.project(Math.max(0,dt)/span)
    const chord=notes.length>1&&dt>=-.095
    const depth=r.scale
    if(chord){
      const positions=notes.filter(n=>n.p.fret>0).map(n=>n.p.fret)
      const rows=notes.map(n=>r.y(g.row(n.p.string)))
      const x1=r.x(positions.length?fretX(Math.min(...positions)-1):lo)
      const x2=r.x(positions.length?fretX(Math.max(...positions)):hi)
      const pad=Math.max(9,a*depth*.56),y=Math.min(...rows)-pad,h=Math.max(...rows)-y+pad
      const x=Math.min(x1,x2)
      const name=attack.chord||notes.find(n=>n.p.chord)?.p.chord?.name||chordName(notes.map(n=>n.p.pitch))
      c.beginPath();c.roundRect(x,y,Math.abs(x1-x2),h,5);c.fillStyle='#9fceff1c';c.fill()
      c.strokeStyle='#c1d9fa99';c.lineWidth=1.5;c.stroke()
      if(name){
        c.fillStyle='#edf5ff';c.font=digits(clamp(22*depth,14,22))
        c.textAlign='left';c.textBaseline='bottom';c.fillText(name,x,y-4)
      }
    }
    for(const {p,end} of notes){
      const s=p.string,ink=wire(g.count,s),level=g.row(s)
      const tail=g.project(end/span),u=p.fret?fretMid(p.fret):(lo+hi)/2
      const v=p.slideTo?fretMid(p.slideTo):u
      const x=r.x(u),y=r.y(level),ty=tail.y(level)
      const hh=clamp(a*.44*depth,9,19),hw=clamp(hh*1.6,13,31)
      const w=hw*.34,q=w*tail.scale/depth
      if(y-ty>4){
        for(const m of [1.85,1,.26]){
          path(c,ink+(m>1?'30':m===1?'be':'ff'),x-w*m,y,x+w*m,y,tail.x(v)+q*m,ty,tail.x(v)-q*m,ty)
        }
      }
      if(p.slideFrom!=null)line(c,ink,3,r.x(fretMid(p.slideFrom)),y-hh*2,x,y)
      if(dt>0&&!p.fret){
        line(c,ink+'65',1.2,x,y,x,r.floor)
        line(c,ink+'99',2,x-9,r.floor,x+9,r.floor)
      }
      if(dt>0&&p.fret){
        line(c,ink+'6c',1,x,y,x,r.floor)
        disc(c,ink,x,r.floor,2.4)
      }
      const gap=(closest.get(s)??Infinity)-y
      if(gap<hh*1.8&&dt>0&&attack!==next){
        line(c,ink,2,x-hw*.7,y,x+hw*.7,y)
        continue
      }
      closest.set(s,y)
      draw.push(()=>{
        if(!p.fret){
          const half=Math.abs(r.x(hi)-r.x(lo))/2,height=clamp(8*depth,3,8)
          line(c,'#080d15',height+3,x-half,y,x+half,y)
          line(c,ink,height,x-half,y,x+half,y)
          boxes.push({x,y,rx:half,ry:height+3,at})
        }else{
          block(c,x,y,hw,hh,ink,p)
          boxes.push({x,y,rx:hw,ry:hh,at})
        }
      })
    }
  }
  for(const paint of draw.reverse())paint()
  return boxes
}
