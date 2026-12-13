import type { Camera } from './highway-model'

export type Pen=CanvasRenderingContext2D
type Ink=string|CanvasGradient
export const stringColor=(n:number)=>['#99ddff','#b3a5ff','#f099c3','#ffad72','#f5d365','#6be5c3','#63b0ff','#ed908d'][(n-1)%8]
export const figures=(px:number)=>'bold '+Math.round(px)+'px Bahnschrift, "Segoe UI", sans-serif'

export function path(c:Pen,fill:Ink,...xy:number[]){
  c.beginPath()
  c.moveTo(xy[0],xy[1])
  for(let i=2;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1])
  c.closePath()
  c.fillStyle=fill
  c.fill()
}
export function line(c:Pen,stroke:Ink,size:number,x:number,y:number,u:number,v:number){
  c.beginPath();c.moveTo(x,y);c.lineTo(u,v)
  c.strokeStyle=stroke;c.lineWidth=size;c.stroke()
}
export function gradient(c:Pen,y:number,h:number,...colors:string[]){
  const g=c.createLinearGradient(0,y,0,y+h)
  colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v))
  return g
}
export function disc(c:Pen,color:Ink,x:number,y:number,r:number){
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill()
}

/** Original Copper Coast panorama. All scenery is deterministic, drawn only
 * on resize or tuning changes. No time-based scenery motion or screen shake. */
export function coast(c:Pen,g:Pick<Camera,'width'|'height'|'centre'|'far'>){
  const {width:w,height:h,centre:cx,far:f}=g
  const water=f*1.04
  let seed=135
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  c.fillStyle=gradient(c,0,water,'#101427','#2b2949','#75425c','#dd8563')
  c.fillRect(0,0,w,water+1)
  const aura=c.createRadialGradient(cx,f*.95,0,cx,f*.95,w*.45)
  aura.addColorStop(0,'#ffd899b0');aura.addColorStop(.33,'#f878593e');aura.addColorStop(1,'#ff838800')
  c.fillStyle=aura;c.fillRect(0,0,w,water)
  for(let i=0;i<Math.round(w*.1);i++){
    const x=rand()*w,y=rand()*water*.68
    disc(c,i%5?'#e1ddff75':'#ffedd4aa',x,y,i%5 ? .6 : 1)
  }
  const r=f*.46
  disc(c,gradient(c,f*.26,r*2,'#fff4c9','#ffb467','#ff7964'),cx,f*.76,r)
  for(let i=0;i<6;i++)line(c,'#f48666aa',1+i*.36,cx-r,f*(.77+i*.06),cx+r,f*(.77+i*.06))
  for(let i=0;i<17;i++){
    const x=rand()*w,y=f*(.49+rand()*.45)
    const length=rand()*w*.125
    path(c,'#f6bb9738',x,y,x+length,y-1.6,x+length*.6,y+1)
  }
  c.fillStyle=gradient(c,water,h*.56,'#473851','#192338','#0d1321','#090d15')
  c.fillRect(0,water,w,h-water)
  for(let i=0;i<400;i++){
    const x=rand()*w,y=water+h*.44*rand()**1.7
    line(c,i%7?'#8b91c41e':'#ffb88821',rand()+.35,x,y,x+rand()*w*.065,y)
  }
  // Two headlands, with a tiny navigation light to port.
  for(const s of [-1,1]){
    c.save();if(s===1){c.translate(w,0);c.scale(-1,1)}
    const coast=(color:string,points:number[])=>path(c,color,...points.map((a,i)=>i%2?a*f:a*w))
    coast('#363450',[0,.6,.066,.67,.104,.83,.139,.78,.197,.96,.238,.86,.27,.87,.31,.99,.43,1.04,0,1.04])
    coast('#24273d',[0,.74,.03,.69,.077,.79,.142,.91,.168,.9,.214,1.04,.254,1.09,.31,1.17,0,1.17])
    coast('#161e31',[0,.92,.035,.9,.106,1.13,.14,1.1,.174,1.19,.233,1.33,.22,1.35,0,1.35])
    for(let i=0;i<23;i++){
      const x=rand()*.2*w,y=f*(1.09+x/w*.68-rand()*.13)
      disc(c,i%3?'#ffc79199':'#ffe6b8',x,y,rand()*.85+.3)
    }
    coast('#0c1423',[0,1.2,.058,1.33,.118,1.59,.156,1.82,.213,2.01,.22,2.05,0,2.05])
    c.restore()
  }
  const lx=.139*w,wy=f*.85
  path(c,'#f2b07619',lx,wy,lx+.16*w,wy-.12*f,lx+.16*w,wy+.09*f)
  path(c,'#151c2d',lx-4,wy+f*.33,lx-2,wy,lx+2,wy,lx+4,wy+f*.33)
  path(c,'#12182b',lx-5,wy-2,lx,wy-6,lx+5,wy-2)
  disc(c,'#ffbd6650',lx,wy,5);disc(c,'#ffecd3',lx,wy,2)
  for(const s of [-1,1]){
    c.save();if(s===1){c.translate(w,0);c.scale(-1,1)}
    path(c,'#080d17',0,h*.53,.027*w,h*.5,.087*w,h*.66,.106*w,h*.67,.15*w,h*.82,.23*w,h,0,h)
    path(c,'#101929',0,h*.53,.027*w,h*.5,.087*w,h*.66,.06*w,h*.64,.048*w,h*.59)
    c.restore()
  }
}

/** Rasterize the static 3D neck once at the output resolution. */
export function scenery(c:Pen,g:Camera) {
  const {height:h,width:w,project,bridge:by,count}=g
  const far=project(1),near=project(0)
  coast(c,g)
  const fy=far.y
  path(c,'#050912',far.left-5,fy,far.right+5,fy,near.right+16,by+9,near.right+9,by+18,near.left-9,by+18,near.left-16,by+9)
  path(c,gradient(c,fy,by-fy,'#352f43','#1b2334','#131a27','#0d1321'),far.left,fy,far.right,fy,near.right,by,near.left,by)
  for(let s=1;s<=count;s++){
    const color=stringColor(s)
    const x0=near.x(s),x1=far.x(s)
    path(c,gradient(c,fy,by-fy,color+'08',color+'09',color+'23'),x1-far.lane*.47,fy,x1+far.lane*.47,fy,x0+near.lane*.47,by,x0-near.lane*.47,by)
    if(s!==count)line(c,'#f5f8ff21',1,near.x(s+.5),by,far.x(s+.5),fy)
    const thick=.8+s/count*1.5
    line(c,'#04081599',thick+2,x0+1,by,x1,fy)
    line(c,color+'94',thick,x0,by,x1,fy)
    line(c,'#fff8e147',.6,x0-.4,by,x1-.4,fy)
  }
  for(const side of [-1,1]) {
    const x=side<0?near.left:near.right,u=side<0?far.left:far.right
    path(c,gradient(c,fy,by-fy,'#84708e','#555475','#26344c','#1d263d'),u,fy,u+side*5,fy,x+side*16,by,x,by)
    line(c,'#f6dfbdad',1.4,u,fy,x,by)
    line(c,'#080d19',2,u+side*3,fy,x+side*9,by)
    for(let i=0;i<15;i++) {
      const row=project(i/15)
      const dx=(side<0?row.left:row.right)+side*11*row.scale
      line(c,i%4?'#aabde651':'#ffe2a8',Math.max(1,2*row.scale),dx,row.y,dx+side*4*row.scale,row.y)
    }
  }
  // Amber is always the strike line, never a successful judgement.
  c.fillStyle=gradient(c,by-17,34,'#ffbc4300','#ffbc4355','#ffbc4300')
  c.fillRect(near.left-13,by-17,g.spread+26,34)
  line(c,'#ffad4c',5,near.left-13,by,near.right+13,by)
  line(c,'#fff4ca',1.5,near.left-13,by,near.right+13,by)
  for(const side of [-1,1]){
    const x=(side<0?near.left:near.right)+side*17
    path(c,'#ffbf63',x,by,x+side*10,by-7,x+side*10,by+7)
  }
  for(let s=1;s<=count;s++) {
    const x=near.x(s),half=Math.min(near.lane*.38,39)
    path(c,'#0c1323',x-half,by-1,x-half+5,by-10,x+half-5,by-10,x+half,by-1,x+half-5,by+10,x-half+5,by+10)
    line(c,stringColor(s),3,x-half+5,by+6,x+half-5,by+6)
    line(c,'#ffffffaa',1,x-half+6,by-5,x+half-6,by-5)
  }
  const fog=gradient(c,fy-1,Math.min(h*.11,60),'#dfa58571','#cf8c811c','#ac748900')
  c.fillStyle=fog;c.fillRect(0,fy-1,w,Math.min(h*.11,60))
}
