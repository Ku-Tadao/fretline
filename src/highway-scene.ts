import type { Camera } from './highway-model'

export type Pen=CanvasRenderingContext2D
type Ink=string|CanvasGradient
export const stringColor=(n:number)=>['#cc85ff','#ff9537','#41bcff','#ffdf32','#ff535e','#36f28b','#30edee','#ff79bc'][(n-1)%8]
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

export function glow(c:Pen,x:number,y:number,rx:number,ry:number,color:string){
  c.save()
  c.translate(x,y);c.scale(rx,ry)
  const g=c.createRadialGradient(0,0,0,0,0,1)
  g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00')
  c.fillStyle=g;c.fillRect(-1,-1,2,2)
  c.restore()
}

export function oval(c:Pen,ink:Ink,x:number,y:number,rx:number,ry:number){
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,2*Math.PI);c.fillStyle=ink;c.fill()
}

/** Cache the venue once per resize. Keep the two speaker stacks in frame. */
export function arena(c:Pen,g:Camera,image:HTMLImageElement,lights:boolean){
  const {width:w,height:h}=g
  c.fillStyle=gradient(c,0,h,'#101d35','#0d0e17','#030406');c.fillRect(0,0,w,h)
  if(image.naturalWidth){
    c.globalAlpha=lights?1:.14
    c.drawImage(image,0,0,w,h)
    c.globalAlpha=1
  }
  c.fillStyle=gradient(c,0,h,'#05061122','#05061114','#06071155','#030406f5')
  c.fillRect(0,0,w,h)
}

/** The light pools are behind the instrument. Phase comes from the nearest
 * preceding beat on the mapped recording, so pausing freezes the entire rig. */
export function lightRig(c:Pen,g:Camera,beat:number,heat:number){
  const {width:w,height:h}=g
  for(const s of [-1,1]){
    const x=w*(.5+s*.324)
    c.globalAlpha=.23+beat*.55
    glow(c,x,h*.047,w*.16,h*.24,'#348affad')
    c.globalAlpha=.16+heat*.10+beat*.33
    glow(c,w*(.5+s*.44),h*.55,w*.18,h*.32,'#ff6300a6')
    if(heat>1)glow(c,w*(.5+s*.24),h*.067,w*.14,h*.17,'#ff913799')
  }
  c.globalAlpha=1
}

/** A machined rail in perspective. A and B are the near and far ends. */
export function rail(c:Pen,x:number,y:number,u:number,v:number,side:number,k:number){
  const band=(l:number,r:number,ink:Ink)=>path(c,ink,
    x+l*side,y,x+r*side,y,u+r*k*side,v,u+l*k*side,v)
  band(0,23,'#03060a')
  band(2,20,gradient(c,v,y-v,'#667597','#232b40','#909bb3','#242936','#a6b0bd','#394254'))
  band(3,5,'#c9dded')
  band(6,16,'#060915')
  band(8,14,'#de4216')
  band(9,12,'#ffc156')
  band(10,11,'#ffffcd')
  band(19,20,'#9aa2b9')
}

/** Static deck, bridge and recessed sockets. Project the lane boundaries
 * through the same camera as the note heads and the moving beat bars. */
export function scenery(c:Pen,g:Camera){
  const {width:w,height:h,project,bridge:by,count,far:fy}=g
  const far=project(1),near=project(0)
  const deck=(ink:Ink)=>path(c,ink,far.left,fy,far.right,fy,near.right,by,near.left,by)
  glow(c,w/2,fy,g.spread*.42,fy*.75,'#639aff63')
  deck(gradient(c,fy,by-fy,'#354362','#101621','#0d101b','#060911'))
  for(let s=1;s<=count;s++){
    const ink=stringColor(s)
    const p=near.x(s),q=far.x(s)
    const strip=(a:number,b:number,color:Ink)=>path(c,color,
      q+a*far.lane,fy,q+b*far.lane,fy,p+b*near.lane,by,p+a*near.lane,by)
    strip(-.5,.5,gradient(c,fy,by-fy,ink+'0a',ink+'08',ink+'12',ink+'28'))
    strip(-.5,-.47,'#ffffff0d');strip(.47,.5,'#03040780')
    strip(-.025,.025,ink+'1a')
    strip(-.009,.009,ink+'72')
    line(c,'#f3f5ff50',.7,p,by,q,fy)
    if(s!==count)line(c,'#c4deff5e',1,near.x(s+.5),by,far.x(s+.5),fy)
  }
  for(const side of [-1,1]){
    const x=side<0?near.left:near.right,u=side<0?far.left:far.right
    rail(c,x,by,u,fy,side,far.scale)
    for(let i=0;i<38;i++){
      const row=project(i/38),k=row.scale
      const dx=(side<0?row.left:row.right)+side*11*k
      line(c,'#121521',2.4*k,dx-side*5*k,row.y,dx+side*5*k,row.y)
    }
  }
  c.fillStyle=gradient(c,fy,55,'#99c6ff4a','#83acff00')
  c.fillRect(far.left,fy,far.right-far.left,1)
  glow(c,w/2,fy,g.spread*.32,26,'#87bcff50')
  // Continue the neck below the targets so that the bridge has real depth.
  const l=near.left-24,r=near.right+24
  path(c,gradient(c,by,h-by,'#586370','#161b28','#090b13','#04060b'),
    l,by,r,by,r+18,h-20,r+3,h-6,l-3,h-6,l-18,h-20)
  line(c,'#090a10',14,l,by,r,by)
  c.fillStyle=gradient(c,by-17,34,'#ff8b0800','#ff8b08a8','#ff8b0800')
  c.fillRect(l,by-17,r-l,34)
  line(c,'#ff9d1c',5,l,by,r,by)
  line(c,'#fffada',1.8,l,by,r,by)
  for(const side of [-1,1]){
    const x=(side<0?l:r)+side*3
    path(c,'#ffd174',x,by,x+side*10,by-8,x+side*10,by+8)
  }
  for(let s=1;s<=count;s++){
    const x=near.x(s),ink=stringColor(s)
    const a=Math.min(near.lane*.43,h*.091,56),b=Math.min(a*.54,(h-by)*.31)
    glow(c,x,by,a*1.6,b*1.9,ink+'77')
    oval(c,'#030509',x,by+5,a+2,b+2)
    oval(c,gradient(c,by-b,b*2,'#c6d9e7','#242c3a','#090b14','#9aa3b0'),x,by,a+1,b+1)
    oval(c,'#040712',x,by,a-1,b-1)
    oval(c,ink,x,by,a*.87,b*.81)
    oval(c,gradient(c,by-b,2*b,'#05060c','#101420','#263145'),x,by,a*.80,b*.66)
    oval(c,ink+'33',x,by,a*.8,b*.66)
    line(c,ink,2.4,x-a*.42,by,x+a*.42,by)
    line(c,'#ffffffaa',.8,x-a*.3,by,x+a*.3,by)
    line(c,ink,2,x-a*.61,h-10,x+a*.61,h-10)
  }
}
