import { RATE, readScore, type Stereo, type Chart } from './music'

const melody=[
'0.6 2.5 2.4 0.3 2.3 0.3 2.4 2.5',
'3.6 2.5 0.4 0.3 4.3 0.3 0.4 2.5',
'3.5 2.4 0.3 1.2 3.2 1.2 0.3 2.4',
'0.4 2.3 3.2 2.1 3.1 2.1 3.2 2.3',
'0.6 2.5 2.4 0.3 0.2 3.2 0.2 0.3',
'3.6 2.5 0.4 0.3 3.2 0.2 2.3 0.3',
'3.5 2.4 0.3 1.2 0.1 3.2 1.2 0.3',
'0.4 2.3 3.2 2.1 0.1 3.2 0.2 0.3'
]
const low=['0.4 0.4 2.3 2.4','3.4 3.4 0.2 2.4','3.3 3.3 3.4 2.3','5.3 5.3 5.4 3.3']

// A second, original eight-bar study: two-note shapes, full triads
// and a shift up the neck. These are ordinary scored parts, not
// hard-coded animation cues. Both demos use the same three-stem renderer.
const chordStudy=[
  '0.6 :4 (2.5 2.4 4.3) :8 3.2 :4 (0.3 0.2 0.1) :8 2.4 2.5',
  '3.6 :4 (2.5 0.4 0.3) :8 3.2 :4 (4.3 3.2 3.1) :8 0.4 2.5',
  '3.5 :4 (2.4 0.3 1.2) :8 0.1 :4 (0.3 1.2 3.1) :8 2.4 3.5',
  '0.4 2.3 :4 (3.2 2.1) (2.3 3.2 3.1) :8 2.1 3.2',
  '0.6 2.5 2.4 4.3 :4 (7.3 8.2 7.1) :8 7.2 8.2',
  '3.6 :4 (5.4 4.3 3.2) :8 3.1 5.1 3.1 3.2 4.3',
  '3.5 2.4 :4 (0.3 1.2 0.1) :8 3.1 0.1 :4 (0.3 1.2)',
  '0.4 :4 (2.3 3.2 2.1) :8 0.1 :2 (2.4 0.3 0.2 0.1)'
]

export function demoChart(study=false):Chart {
  const tab=String.raw`\title "${study?'Ember Bay':'Copper Coast'}"
\artist "Fretline"
\tempo 96
\track "Electric guitar"
\instrument 27
\tuning E4 B3 G3 D3 A2 E2
.
\ts 4 4 :8 ${(study?chordStudy:melody).join(' | :8 ')}
\track "Bass guitar"
\instrument 34
\tuning G2 D2 A1 E1
.
:4 ${[...low,...low.slice(0,3),study?'5.3 5.3 0.4 0.4':low[3]].join(' | :4 ')}`
  const chart=readScore(alphaTab.importer.ScoreLoader.loadAlphaTex(tab))
  chart.bars[0].section='Intro'
  chart.bars[2].section='Verse'
  chart.bars[4].section='Chorus'
  chart.bars[7].section='Outro'
  return chart
}

// An original exercise. Generate three stems without a media download or a model.
export function demoStems(chart:Chart,study=false) {
  const frames=Math.round(chart.duration*RATE)
  const blank=():Stereo=>[new Float32Array(frames),new Float32Array(frames)]
  const guitar=blank(),bass=blank(),drums=blank()
  let seed=543
  function noise() {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    return seed/2147483648-1
  }
  for(const [idx,part] of chart.parts.entries()) for(const [q,n] of part.notes.entries()){
    const freq=440*2**((n.pitch-69)/12)
    const at=Math.round(n.start*RATE)
    const out=idx?bass:guitar
    const gain=idx?0.21:study?0.095:0.16
    const period=Math.round(RATE/freq)
    const ring=Float32Array.from({length:period},()=>noise())
    for(let i=0;i<Math.min(frames-at,RATE*n.dur*(idx?1.04:2.35));i++) {
      const t=i/RATE, p=2*Math.PI*t*freq
      const a=i%period
      const transient=ring[a]
      ring[a]=(ring[a]+ring[(a+1)%period])*0.494
      const smooth=Math.min(1,t*400)*Math.min(1,Math.max(0,(n.dur*(idx?1.04:2.35)-t)*40))
      const wave=Math.sin(p)+0.46*Math.sin(2*p)*Math.exp(-3*t)+0.28*Math.sin(3*p+0.1)*Math.exp(-5*t)
      const amp=(q%4===0?1.1:0.92)*smooth*gain*Math.exp(-t*(idx?2:4))
      const x=amp*(wave+(idx?0.25:0.65)*transient)
      out[0][at+i]+=x
      out[1][at+i]+=x*(idx?1:0.92)
      if(!idx&&at+i+12400<frames) out[1][at+i+12400]+=x*0.16
    }
  }
  for(let beat=0;beat<64;beat++){
    const at=Math.round(beat*RATE*60/192)
    let last=0
    for(let i=0;i<Math.min(frames-at,RATE*0.25);i++){
      const t=i/RATE,r=noise(),hat=(r-last)*Math.exp(-t*68)*0.04
      last=r
      let x=hat
      if(beat%4===0) x+=Math.sin(Math.PI*2*(55*t+3*(1-Math.exp(-t*35))))*Math.exp(-t*16)*0.33
      if(beat%4===2) x+=(r*0.15+Math.sin(Math.PI*2*190*t)*0.06)*Math.exp(-t*23)
      drums[0][at+i]+=x; drums[1][at+i]+=x-hat*0.25
    }
  }
  return {Guitar:guitar,Bass:bass,Drums:drums}
}
