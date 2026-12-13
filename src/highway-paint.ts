import { clamp, pitchName, type Pluck, type Target } from './music'
import { deriveShape } from './chords'
import { type Camera, type visible } from './highway-model'
import { disc, figures, glow, line, path, stringColor, type Pen } from './highway-scene'
import { buttonFace, judgement, ribbon } from './highway-effects'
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
    const d=row.scale
    line(c,'#0009',4*d,left,y+2*d,right,y+2*d)
    line(c,ink,major?3*d+1:2*d,left,y,right,y)
    for(const side of [-1,1]){
      const x=(side<0?left:right)+side*11*d
      glow(c,x,y,23*d,14*d,beat.loop?'#56ceff':'#ffb62e')
      line(c,major?'#fffbd9':'#ffe6b5',4*d,x-5*d,y,x+5*d,y)
    }
    last=y
    if(!major||Math.abs(y-lastLabel)<19||g.bridge-y<16)continue
    lastLabel=y
    const size=clamp(16*row.scale,11,15)
    c.font=figures(size)
    c.textAlign='right'
    const label=beat.loop?'B / A':beat.bar?String(beat.bar):'IN'
    const x=left-24*row.scale-6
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
  c.beginPath();c.rect(0,g.far-43,g.width,g.bridge-g.far+83);c.clip()
  for(const {row,notes,at,dt} of rows){
    const now=dt<=.012
    const {y,scale,x}=row
    const distinct=notes.map(n=>x(n.p.string))
    if(distinct.length>1&&dt>=-.095) {
      const left=Math.min(...distinct),right=Math.max(...distinct)
      line(c,'#050913',10*scale,left,y,right,y)
      line(c,'#ffaf3b',5*scale,left,y,right,y)
      line(c,'#fffada',2*scale,left,y,right,y)
    }
    for(const {p,end} of notes) {
      const s=p.string,ink=stringColor(s)
      const u=x(s),tail=g.project(Math.max(0,end)/span),t=tail.x(s)
      const radius=Math.min(10,g.spread/g.count*.091)
      const r=radius*scale,q=radius*tail.scale
      if(y-tail.y>5)ribbon(c,u,y,r,t,tail.y,q,ink,now,!!p.vibrato)
      const held=dt<-.095
      const hw=Math.min(row.lane*.39,clamp(g.height*.08,30,49)*Math.pow(scale,.78))*(held ? .76:1)
      const hh=Math.min(hw*.74,Math.max(10,clamp(g.height*.042,16,24)*Math.pow(scale,.65)))*(held ? .81:1)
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
        buttonFace(c,u,y,hw,hh,ink,p.fret,now)
        mark(c,u,y,hw,hh,p)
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
    const narrow=b.lane<85
    const dx=narrow?0:14
    c.font=figures(size)
    c.fillStyle='#eef1fa';c.fillText(pitch,x+dx,narrow?y+7:y,Math.min(50,b.lane*.86))
    c.fillStyle=color;c.font=figures(narrow?11:size-1);c.fillText(String(s),x-(narrow?0:19),narrow?y-8:y)
    if(!narrow)line(c,'#d7dcff43',1,x-5,y-size*.48,x-5,y+size*.38)
    if(!mark)continue
    const cx=x+(narrow?14:Math.min(b.lane*.4,48)),cy=narrow?y-9:y-1
    judgement(c,mark,now,reduced,cx,cy,narrow?6:9,x,b.y,Math.min(49,b.lane*.4))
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


/** A small fingering chart in the wing. Use only notes in this attack:
 * a score's full chord definition can include strings left out of the strum. */
export function chordCue(c:Pen,g:Camera,target:Target,active:boolean,reverse:boolean){
  if(g.width<650||g.height<355||g.count>8)return
  const name=target.chord||target.plucks.find(p=>p.chord)?.chord?.name
  const shape=deriveShape(target.plucks,g.count,name)
  if(!shape)return
  const fretted=shape.frets.filter(f=>f>0)
  const base=Math.max(...fretted,0)<=4?1:Math.min(...fretted)
  const rows=Math.max(4,Math.max(...fretted,0)-base+1)
  if(rows>6)return
  const gap=14,w=gap*(g.count-1)+42,h=112
  c.save()
  c.translate(14,14)
  path(c,'#060912ed',0,0,w,0,w,h-10,w-10,h,0,h)
  line(c,active?'#ffbf57':'#9bc7ff',2,0,0,w,0)
  c.textBaseline='middle';c.textAlign='left';c.fillStyle=active?'#ffcf83':'#c7ddff'
  c.font=figures(11);c.fillText(active?'NOW':'NEXT',10,16)
  c.textAlign='right';c.fillStyle='#fff';c.font=figures(16)
  c.fillText(shape.name||'Chord',w-10,16,w-55)
  const x=(s:number)=>25+(reverse?s-1:g.count-s)*gap
  for(let f=0;f<=rows;f++){
    const y=43+f*58/rows
    line(c,f===0&&base===1?'#dddbe2':'#778193',f===0&&base===1?3:1,x(1),y,x(g.count),y)
  }
  c.font=figures(11);c.textAlign='center';c.fillStyle='#feb961'
  if(base>1)c.fillText(String(base),10,43+29/rows)
  shape.frets.forEach((f,i)=>{
    const u=x(i+1),ink=stringColor(i+1)
    line(c,'#9195a1',1,u,43,u,101)
    if(f>0){
      const y=43+(f-base+.5)*58/rows
      disc(c,'#030610',u,y,6);disc(c,ink,u,y,4.7)
    }else{
      c.fillStyle=f?'#b4b9ca':ink;c.fillText(f?'×':'0',u,33)
    }
  })
  c.restore()
}
