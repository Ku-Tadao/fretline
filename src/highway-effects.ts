import { clamp } from './music'
import { disc, figures, glow, gradient, line, oval, path, type Pen } from './highway-scene'
import type { PracticeMark } from './live'

/** Layered metal rim, saturated bevel and a high-contrast fret face.
 * A string played open has a hollow centre in both views. */
export function buttonFace(c:Pen,x:number,y:number,w:number,h:number,ink:string,fret:number,on:boolean){
  if(on)glow(c,x,y,2*w,2.4*h,ink+'bc')
  const compact=h<11
  oval(c,'#00030cee',x,y+h*.32,w+1,h+1)
  oval(c,ink,x,y+h*.23,w,h)
  oval(c,'#050813',x,y+h*.12,w+1,h+1)
  oval(c,on?'#fff5b5':gradient(c,y-h,2*h,'#fcffff','#515e71','#09101d','#adb9d1'),x,y,w,h)
  oval(c,'#050811',x,y,w*.94,h*.9)
  oval(c,gradient(c,y-h,2*h,'#ffffff',ink,ink,'#ffffff'),x,y,w*.86,h*.82)
  if(!fret){
    oval(c,'#0a0c17',x,y,w*.67,h*.68)
  }else if(!compact){
    oval(c,ink,x,y,w*.73,h*.72)
    oval(c,gradient(c,y-h,h,'#ffffffbd','#ffffff00'),x,y-h*.28,w*.63,h*.41)
  }
  c.font=figures(clamp(h*1.22,10,30));c.textAlign='center';c.textBaseline='middle'
  c.fillStyle=fret?'#050913':'#ffffff'
  c.fillText(String(fret),x,y+.8,w*1.2)
}

/** A projected sustain, with a bright core and a separate end cap. */
export function ribbon(c:Pen,x:number,y:number,w:number,u:number,v:number,q:number,ink:string,active:boolean,vibrato=false){
  const strip=(a:number,color:string)=>path(c,color,x-w*a,y,x+w*a,y,u+q*a,v,u-q*a,v)
  strip(2,ink+'24');strip(1,ink+'cc');strip(.67,ink)
  strip(active ? .39:.18,active?'#ffffee':'#ffffffa8')
  line(c,ink,2,u-q-1,v,u+q+1,v)
  if(vibrato){
    c.beginPath()
    for(let i=0;i<=24;i++){
      const k=i/24
      c.lineTo(x+(u-x)*k+Math.sin(i*1.6)*(w+(q-w)*k)*1.25,y+(v-y)*k)
    }
    c.strokeStyle='#fff8e8';c.lineWidth=1.5;c.stroke()
  }
}

/** Only measured judgements can ignite a string. Use elapsed time rather
 * than accumulating particles so effects stay bounded at any tempo. */
export function judgement(c:Pen,m:PracticeMark,now:number,reduced:boolean,
    cx:number,cy:number,r:number,x:number,y:number,power:number){
  const age=clamp((now-m.stamp)/650,0,1)
  const ok=m.grade!=='miss'
  const ink=ok?m.grade==='perfect'?'#64f8b4':'#c9ef74':'#ff816b'
  c.save()
  if(!reduced){
    const t=Math.min(1,age*1.6)
    c.globalAlpha=1-t
    glow(c,x,y,1.8*power,1.55*power,ink+'da')
    if(ok&&t<1){
      // Send two jets around the button, leaving the fret readable.
      const rise=power*2.15*Math.sin(Math.PI*Math.sqrt(t))
      const fire=gradient(c,y-rise,rise,'#ff630000','#ff9a20','#fff3b1')
      for(const side of [-1,1]){
        const base=x+side*power*.87
        path(c,fire,base-side*power*.24,y,base+side*power*.04,y-rise*.61,
          base-side*power*.08,y-rise,base+side*power*.27,y-rise*.46,base+side*power*.15,y)
      }
      for(let i=0;i<13;i++){
        const dx=Math.cos(i*4.3)*power*1.3,dy=power*(1.8+i%5*.47)
        const px=x+dx*t,py=y-dy*t+power*1.9*t*t
        line(c,i%3?'#ffe174':ink,1.9-t,px,py,px+dx*.055,py-dy*.055)
      }
    }
    c.globalAlpha=Math.min(1,(1-age)*3)
  }
  disc(c,'#050810',cx,cy,r+1.5)
  disc(c,ink,cx,cy,r)
  if(ok){
    line(c,'#091821',2,cx-4,cy,cx-1,cy+3);line(c,'#091821',2,cx-1,cy+3,cx+4,cy-3)
  }else{
    line(c,'#241315',2,cx-3,cy-3,cx+3,cy+3);line(c,'#241315',2,cx-3,cy+3,cx+3,cy-3)
  }
  c.restore()
}
