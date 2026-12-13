import { clamp, pitchName, type Pluck } from './music'
import { type Camera, type visible } from './highway-model'
import { disc, figures, gradient, line, path, stringColor, type Pen } from './highway-scene'
import type { PracticeMark } from './live'

export type NoteBox={x:number;y:number;rx:number;ry:number;at:number}
type Frame=ReturnType<typeof visible>

function beats(c:Pen,g:Camera,frame:Frame,span:number) {
  let last=-Infinity,lastLabel=-Infinity
  c.textBaseline='middle'
  for(const beat of frame.grid){
    const row=g.project(beat.dt/span)
    const {left,right,y}=row
    const major=beat.bar!==undefined||beat.loop
    if(!major&&Math.abs(y-last)<5) continue
    const ink=beat.loop?'#97cfff':major?'#e7e5ff78':'#c3d8ff2b'
    line(c,ink,major?1.8:1,left,y,right,y)
    last=y
    if(!major||Math.abs(y-lastLabel)<19||g.bridge-y<16)continue
    lastLabel=y
    const size=clamp(16*row.scale,11,15)
    c.font=figures(size)
    c.textAlign='right'
    const label=beat.loop?'B / A':beat.bar?String(beat.bar):'IN'
    const x=left-18
    const len=c.measureText(label).width+14
    path(c,'#0a111ee8',x-len,y-9,x,y-9,x+5,y,x,y+9,x-len,y+9)
    c.fillStyle=beat.loop?'#98d4ff':'#e6ecff'
    c.fillText(label,x-6,y+1)
  }
}

// Bends are written in whole steps: ½ is one semitone, full is two.
const amount=(semitones:number)=>{
  const steps=Math.round(semitones*2)/4
  return steps===1?'full':(Math.floor(steps)||'')+(['','¼','½','¾'][Math.round(steps%1*4)])
}
/** Technique marks shared by both layouts: H, P and PM tags, slide and
 * vibrato signs, a diamond for harmonics and a bend arrow sized to the bend. */
export function mark(c:Pen,x:number,y:number,hw:number,hh:number,p:Pluck){
  const slide=p.slideTo!==undefined?p.slideTo>p.fret?'↗':'↘':p.slideFrom!==undefined?p.slideFrom<p.fret?'↗':'↘':''
  const tag=[p.legato?.toUpperCase(),p.mute&&'PM',slide,p.vibrato&&'vib'].filter(Boolean).join(' ')
  const size=clamp(hh*.85,9,14)
  if(tag){
    c.font=figures(size)
    const w=c.measureText(tag).width+8,left=x-hw-2,top=y-hh-size-4
    c.fillStyle='#0a101ce8';c.beginPath();c.roundRect(left,top,w,size+4,3);c.fill()
    c.fillStyle='#fff1cf';c.textAlign='left';c.textBaseline='middle';c.fillText(tag,left+4,top+size/2+2.5)
  }
  if(p.harmonic){
    const r=hh*.55,d=x+hw+r*.4
    path(c,'#f4f7ff',d,y-r,d+r*.75,y,d,y+r,d-r*.75,y)
    if(p.harmonic==='artificial')disc(c,'#0a1120',d,y,r*.25)
  }
  if(p.bend){
    const arrow=x+hw*.75,tip=y-hh-6-hh*Math.min(4,p.bend)*.45
    line(c,'#f8f2d8',1.8,arrow,y-hh*.6,arrow,tip+4)
    path(c,'#f8f2d8',arrow-4.5,tip+5,arrow+4.5,tip+5,arrow,tip-2)
    c.font=figures(size);c.textAlign='left';c.textBaseline='middle'
    c.fillStyle='#f8f2d8';c.fillText(amount(p.bend),arrow+5,tip+2)
  }
}

function fret(c:Pen,x:number,y:number,hw:number,hh:number,label:string,ink:string,on:boolean,p:Pluck){
  const cut=Math.min(hh*.55,hw*.35)
  const face=(offset:number)=>[x-hw+cut,y-hh+offset,x+hw-cut,y-hh+offset,
    x+hw,y+offset,x+hw-cut,y+hh+offset,x-hw+cut,y+hh+offset,x-hw,y+offset]
  path(c,'#020613db',...face(hh*.36))
  path(c,ink+'96',...face(hh*.2))
  path(c,gradient(c,y-hh,hh*2,'#fff8ee',ink,ink),...face(0))
  c.strokeStyle=on?'#fff5cd':'#090d1c'
  c.lineWidth=on?2.3:1.35;c.stroke()
  if(on){
    c.strokeStyle='#ffbc59ab';c.lineWidth=1.6
    c.beginPath();c.roundRect(x-hw-5,y-hh-5,hw*2+10,hh*2+12,hh*.55);c.stroke()
  }
  if(label==='0'){
    const a=hw*.68
    c.fillStyle='#101825'
    c.beginPath();c.roundRect(x-a,y-hh*.76,a*2,hh*1.52,hh*.76);c.fill()
  }
  c.font=figures(clamp(hh*1.34,11,27))
  c.textAlign='center';c.textBaseline='middle'
  c.fillStyle=label==='0'?'#fffbef':'#0a1120'
  c.fillText(label,x,y+.8,hw*1.45)
  mark(c,x,y,hw,hh,p)
}

function notes(c:Pen,g:Camera,frame:Frame,span:number,boxes:NoteBox[]){
  const rows=frame.attacks.map(a=>({...a,row:g.project(Math.max(0,a.dt)/span)}))
  const last=new Map<number,number>()
  const coming=new Map<number,number>()
  for(const a of rows){
    if(a.dt<=0)continue
    for(const n of a.notes)if(!coming.has(n.p.string))coming.set(n.p.string,a.row.y)
  }
  const caps:(()=>void)[]=[]
  c.save()
  c.beginPath();c.rect(0,g.far-14,g.width,g.bridge-g.far+52);c.clip()
  for(const {row,notes,at,dt} of rows){
    const now=dt<=.012
    const {y,scale,x}=row
    // Tiny, separate ribbons for every string. Their taper is projected from
    // the same camera as the heads, so held notes cannot jump lanes.
    const distinct=notes.map(n=>x(n.p.string))
    if(distinct.length>1&&dt>=-.095) {
      const left=Math.min(...distinct),right=Math.max(...distinct)
      line(c,'#09101a',5*scale,left,y,right,y)
      line(c,'#ffecce',2.5*scale,left,y,right,y)
    }
    for(const {p,end} of notes) {
      const s=p.string,ink=stringColor(s)
      const u=x(s),tail=g.project(Math.max(0,end)/span),t=tail.x(s)
      const radius=Math.min(9,g.spread/g.count*.10)
      const r=radius*scale,q=radius*tail.scale
      if(y-tail.y>5) {
        path(c,ink+'85',u-r,y,u+r,y,t+q,tail.y,t-q,tail.y)
        path(c,ink+'60',u-r*.46,y,u+r*.46,y,t+q*.46,tail.y,t-q*.46,tail.y)
        line(c,'#ffffffe0',Math.max(.7,1.3*scale),u-r*.72,y,t-q*.72,tail.y)
        line(c,ink,Math.max(1,2.3*scale),t-q-1,tail.y,t+q+1,tail.y)
      }
      const held=dt<-.095
      const hw=Math.min(row.lane*.40,clamp(g.height*.066,26,40)*Math.pow(scale,.78))*(held ? .76:1)
      const hh=Math.min(hw*.74,Math.max(9,clamp(g.height*.033,13,20)*Math.pow(scale,.65)))*(held ? .81:1)
      // When two distant attacks share pixels, keep the nearer number legible
      // and the farther attack visible as a thin coloured pick until it clears.
      if(held&&y-(coming.get(s)??-Infinity)<hh*2.7+4)continue
      const distance=(last.get(s)??Infinity)-y
      if(distance<hh*1.9+3){
        if(distance>hh*.8) line(c,ink,3,u-hw*.7,y,u+hw*.7,y)
        continue
      }
      last.set(s,y)
      caps.push(()=>{
        fret(c,u,y,hw,hh,String(p.fret),ink,now,p)
        boxes.push({x:u,y,rx:hw+3,ry:hh+4,at})
      })
    }
  }
  for(const draw of caps.reverse())draw()
  c.restore()
}

function labels(c:Pen,g:Camera,tuning:number[],transpose:number,grades:Map<number,PracticeMark>,now:number,reduced:boolean) {
  const b=g.project(0)
  c.textAlign='center';c.textBaseline='middle'
  const y=b.y+(g.height-b.y)*.67
  const size=clamp(g.height*.028,13,18)
  for(let s=1;s<=g.count;s++){
    const x=b.x(s),color=stringColor(s)
    const mark=grades.get(s)
    const pitch=pitchName(tuning[tuning.length-s]+transpose)
    const narrow=b.lane<70
    const dx=narrow?0:14
    c.font=figures(size)
    c.fillStyle='#eef1fa';c.fillText(pitch,x+dx,narrow?y+7:y,Math.min(50,b.lane*.86))
    c.fillStyle=color;c.font=figures(narrow?11:size-1);c.fillText(String(s),x-(narrow?0:19),narrow?y-8:y)
    if(!narrow)line(c,'#d7dcff43',1,x-5,y-size*.48,x-5,y+size*.38)
    if(!mark)continue
    const age=clamp((now-mark.stamp)/650,0,1)
    const ok=mark.grade!=='miss'
    const ink=ok?mark.grade==='perfect'?'#64f8b4':'#c9ef74':'#ff816b'
    const cx=x+(narrow?14:Math.min(b.lane*.4,48)),cy=narrow?y-9:y-1
    c.save()
    c.globalAlpha=reduced?1:Math.min(1,(1-age)*3)
    if(!reduced&&age<.5){
      const offset=11+age*40
      for(const side of [-1,1]){
        const u=x+side*Math.min(b.lane*.42,47)
        line(c,ink,2.4,u,b.y+3,u+side*offset*.15,b.y-offset*.45)
        line(c,ink,1.5,u,b.y+6,u+side*offset*.33,b.y+offset*.5)
      }
    }
    disc(c,ink,cx,cy,narrow?6:9)
    if(ok){
      line(c,'#091821',2,cx-4,cy,cx-1,cy+3);line(c,'#091821',2,cx-1,cy+3,cx+4,cy-3)
    }else{
      line(c,'#241315',2,cx-3,cy-3,cx+3,cy+3);line(c,'#241315',2,cx-3,cy+3,cx+3,cy-3)
    }
    c.restore()
  }
}

export function paintHighway(c:Pen,g:Camera,frame:Frame,span:number,tuning:number[],transpose:number,
    grades:Map<number,PracticeMark>,now:number,reduced:boolean) {
  const boxes:NoteBox[]=[]
  beats(c,g,frame,span)
  notes(c,g,frame,span,boxes)
  labels(c,g,tuning,transpose,grades,now,reduced)
  return boxes
}
