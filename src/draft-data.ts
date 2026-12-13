import { clamp,indexAt,pitchName,ROOTS,TUNINGS,targets,type Chord,type Pluck,type Draft,type Bar,type Target } from './music'

export type DraftInfo=Omit<Draft,'tuning'|'capo'|'fixedTempo'|'notes'> & {detail:string;estimated:boolean;notes:Pick<Pluck,'pitch'|'start'|'dur'|'confidence'>[]}

// hand: fret under the index finger. An open string leaves the hand where it was.
type Choice={fret:number;string:number;score:number;prev:number;hand:number}
function choices(note:Pluck,tuning:number[],capo:number):Choice[]{
  const options:Choice[]=[]
  for(let i=0;i<tuning.length;i++){
    const fret=note.pitch-tuning[i]-capo
    if(fret>=0&&fret<=24-capo) options.push({fret,string:tuning.length-i,score:0,prev:-1,hand:0})
  }
  return options
}
// Physical distance between frets, in frets near the nut (frets get shorter toward the bridge).
const span=(a:number,b:number)=>Math.abs(2**(-a/12)-2**(-b/12))*17
function step(a:Choice,b:Choice,gap:number) {
  // A fretted note inside the four-fret box (one below for stretches) needs no shift.
  let hand=a.hand,shift=0
  if(b.fret>0){
    if(!hand) hand=Math.max(1,b.fret-1)
    else if(b.fret<hand-1||b.fret>hand+3){
      const next=b.fret<hand?b.fret:b.fret-3
      shift=span(hand,next)
      hand=next
    }
  }
  const open=b.fret===0?(a.hand>=3?0.5:0.1):0
  const move=(1.2+shift*0.9+Math.abs(a.string-b.string)*0.25)*(shift?1:0)+Math.abs(a.string-b.string)*0.12
  return {hand,cost:move/(1+Math.max(0,gap-0.15)*2.8)+open}
}
export function finger(notes:Pluck[],tuning:number[],capo:number):Pluck[]{
  const result=notes.map(n=>({...n,string:0,fret:-1}))
  const rows:{i:number;options:Choice[]}[]=[]
  result.forEach((note,i)=>{
    const options=choices(note,tuning,capo)
    if(!options.length) return
    const prev=rows.at(-1)
    for(const option of options){
      let best=prev?Infinity:0
      option.hand=option.fret>0?Math.max(1,option.fret-1):0
      if(prev) for(const [j,c] of prev.options.entries()){
        const s=step(c,option,note.start-result[prev.i].start)
        if(c.score+s.cost<best) {best=c.score+s.cost;option.prev=j;option.hand=s.hand}
      }
      // Lower positions are easier; very high frets are a last resort.
      option.score=best+option.fret*0.03+Math.max(0,option.fret-12)*0.15
    }
    rows.push({i,options})
  })
  let choice=-1
  for(let i=rows.length-1;i>=0;i--){
    const r=rows[i]
    const position=choice>=0?r.options[choice]:r.options.reduce((a,b)=>a.score<b.score?a:b)
    result[r.i].string=position.string
    result[r.i].fret=position.fret
    choice=position.prev
  }
  // The melodic pass supplies a preferred hand position. A strum needs
  // separate strings for its voices, within a single reachable stretch.
  for(const attack of targets(result)){
    if(attack.plucks.length<2)continue
    const voices=attack.plucks.slice().sort((a,b)=>a.pitch-b.pitch)
    const preferred=voices.find(n=>n.fret>0)?.fret??1
    type Placement={note:Pluck;string:number;fret:number}
    const options=voices.map(voice=>choices(voice,tuning,capo))
    let best=-Infinity,shape:Placement[]=[]
    // Test each possible index-finger fret. Match rising pitches to rising
    // strings, leaving impossible or low-confidence extra voices unassigned.
    for(let hand=1;hand<=24-capo;hand++){
      let table=new Map<number,{value:number;places:Placement[]}>()
      table.set(tuning.length+1,{value:0,places:[]})
      for(const [i,voice] of voices.entries()){
        const next=new Map(table)
        for(const option of options[i]){
          const f=option.fret
          if(f&&(f<hand||f>hand+4))continue
          for(const [prev,entry] of table){
            if(prev<=option.string)continue
            const value=entry.value+10+(voice.confidence??1)-f*.04
            if(value>(next.get(option.string)?.value??-Infinity))
              next.set(option.string,{value,places:[...entry.places,{note:voice,string:option.string,fret:f}]})
          }
        }
        table=next
      }
      for(const {value,places} of table.values()){
        const adjusted=value-Math.abs(hand-preferred)*.06
        if(adjusted>best){best=adjusted;shape=places}
      }
    }
    for(const n of voices){n.string=0;n.fret=-1}
    for(const p of shape){p.note.string=p.string;p.note.fret=p.fret}
  }
  return result
}
export function makeDraft(info:DraftInfo,instrument?:number[]):Draft {
  const low=Math.min(...info.notes.map(n=>n.pitch))
  const tuning=instrument??(info.kind==='bass'?(low<28?TUNINGS['5-string bass']:TUNINGS['4-string bass']):
    low===38?TUNINGS['Drop D']:low<38?TUNINGS['7-string guitar']:TUNINGS['Standard guitar'])
  const notes=finger(info.notes.map(n=>({...n,string:0,fret:-1})),tuning,0)
  return {...info,tuning:[...tuning],capo:0,fixedTempo:false,notes}
}
export function parseTuning(text:string) {
  const tuning=text.trim().split(/[,\s]+/).map(s=>{
    const note=/^([A-Ga-g])([#♯b♭]?)([0-7])$/.exec(s)
    if(!note) return NaN
    const accidental=note[2]?('#♯'.includes(note[2])?1:-1):0
    return (+note[3]+1)*12+ROOTS.indexOf(note[1].toUpperCase())+accidental
  })
  if(tuning.length<4||tuning.length>8||tuning.some((n,i)=>!Number.isFinite(n)||n<18||n>85||(i>0&&n<=tuning[i-1])))
    throw Error('Enter 4–8 rising notes with octaves, low to high. Example: E2 A2 D3 G3 B3 E4.')
  return tuning
}

export function barGrid(d:Draft,duration:number):Bar[]{
  const period=60/Math.max(20,d.bpm),meter=d.meter,anchor=clamp(d.bar1,0,Math.max(0,duration-0.1))
  const from=Math.max(0,indexAt(d.beats,anchor+0.01,t=>t))
  const nearest=d.beats[from+1]!==undefined&&Math.abs(d.beats[from+1]-anchor)<Math.abs(d.beats[from]-anchor)?from+1:from
  const times=[anchor]
  for(let i=1;i<2000;i++){
    const ix=nearest+i*meter
    const mapped=!d.fixedTempo&&ix<d.beats.length?anchor+(d.beats[ix]-d.beats[nearest]):times.at(-1)!+period*meter
    if(mapped>=duration-0.025||mapped<=times.at(-1)!+0.025) break
    times.push(mapped)
  }
  const bars:Bar[]=[]
  const newBar=(start:number,end:number,no:number,beats:number)=>{
    const partial=end-start<beats*period*0.67
    bars.push({start,end,no,bpm:partial?d.bpm:60*beats/(end-start),beats,denominator:meter===6?8:4,section:no<0?'Pickup':''})
  }
  if(anchor>0.02) newBar(0,anchor,-1,clamp(Math.round(anchor/period),1,meter))
  else times[0]=0
  times.forEach((t,i)=>newBar(t,times[i+1]??duration,i,meter))
  return bars
}
/** Suggest editable sections from changes in the played part. Compare the pitch
 * distribution and attack density in neighbouring four-bar windows. Matching
 * returns reuse a letter, without guessing verse/chorus from an isolated stem. */
export function suggestSections(bars:Bar[],notes:Pluck[]){
  const full=bars.filter(b=>b.no>=0)
  if(full.length<8)return
  const bins=full.map(()=>Array<number>(12).fill(0))
  for(const n of notes){
    const i=indexAt(full,n.start+.06,b=>b.start)
    if(i>=0&&n.string>0)bins[i][n.pitch%12]+=1+Math.min(.5,n.dur)
  }
  function windowAt(start:number){
    const sum=Array<number>(12).fill(0)
    for(const bin of bins.slice(start,start+4))for(let j=0;j<12;j++)sum[j]+=bin[j]
    return sum
  }
  function distance(a:number[],b:number[]){
    const aa=Math.hypot(...a),bb=Math.hypot(...b)
    if(!aa||!bb)return aa===bb?0:1
    const similarity=a.reduce((s,n,i)=>s+n*b[i],0)/(aa*bb)
    return 1-similarity*(.65+.35*Math.min(aa,bb)/Math.max(aa,bb))
  }
  const changes=[]
  for(let i=4;i<=full.length-4;i++){
    const d=distance(windowAt(i-4),windowAt(i))
    if(d>.32)changes.push({i,d})
  }
  const starts=[0]
  for(const {i} of changes.sort((a,b)=>b.d-a.d)){
    if(starts.every(j=>Math.abs(i-j)>=Math.max(4,full.length/16)))starts.push(i)
  }
  if(starts.length<2)return
  const themes:number[][]=[]
  for(const i of starts.sort((a,b)=>a-b)){
    const phrase=windowAt(i)
    let k=themes.findIndex(t=>distance(t,phrase)<.17)
    if(k<0)k=themes.push(phrase)-1
    full[i].section=(!i&&!phrase.some(Boolean))?'Intro':'Part '+String.fromCharCode(65+k)
  }
}

export function chordEvents(d:Draft):Target[]{
  if(d.kind!=='chords') return targets(d.notes.filter(n=>n.string>0))
  return d.chords.filter(c=>c.root>=0).map(c=>({time:c.time,chord:c.label,
    pitches:c.intervals.map(p=>48+c.root+p),plucks:[]}))
}
export function chordLabel(root:number,minor:boolean){
  return root<0?'N.C.':['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][root]+(minor?'m':'')
}

// Standard timewise values at sixteenth-note resolution for interchange.
// The session retains original sub-beat timing, independently of this quantized export.
function xmlPitch(midi:number,prefix=''){
  const n=pitchName(midi)
  return `<${prefix}step>${n[0]}</${prefix}step>${n.includes('♯')?`<${prefix}alter>1</${prefix}alter>`:''}<${prefix}octave>${Math.floor(midi/12)-1}</${prefix}octave>`
}
function symbol(c:Chord){
  if(c.root<0) return ''
  const name=ROOTS[c.root]
  return `<harmony><root><root-step>${name[0]}</root-step>${name.length===2?'<root-alter>1</root-alter>':''}</root><kind>${c.intervals[1]===3?'minor':'major'}</kind></harmony>`
}
export function exportXml(d:Draft,title:string,duration:number){
  const bars=barGrid(d,duration)
  const isChords=d.kind==='chords'
  const safe=title.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]!))
  const staff=isChords?'<clef><sign>G</sign><line>2</line></clef>':
    `<clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>${d.tuning.length}</staff-lines>${d.tuning.map((m,i)=>`<staff-tuning line="${i+1}">${xmlPitch(m,'tuning-')}</staff-tuning>`).join('')}<capo>${d.capo}</capo></staff-details>`
  const divisions=8,beatUnit=d.meter===6?4:8
  const part=isChords?'Chords':d.kind==='bass'?'Bass guitar':'Guitar'
  // Put every start and release on a shared grid. A chord can change membership
  // mid-note: split at that boundary, tying only the notes that actually continue.
  const allowed:[number,string,boolean][]=[
    [32,'whole',false],[24,'half',true],[16,'half',false],[12,'quarter',true],
    [8,'quarter',false],[6,'eighth',true],[4,'eighth',false],[2,'16th',false],
  ]
  let total=0
  const grid=bars.map(b=>{
    const start=total
    total+=b.beats*beatUnit
    return {start,end:total,seconds:b.start,step:(b.end-b.start)/(total-start)}
  })
  const quantize=(seconds:number)=>{
    const g=grid[Math.max(0,indexAt(grid,seconds,b=>b.seconds))]
    return clamp(g.start+2*Math.round((seconds-g.seconds)/g.step/2),g.start,g.end)
  }
  type Span={note:Pluck;start:number;end:number}
  const starts=new Map<number,Span[]>(),symbols=new Map<number,Chord[]>()
  const boundaries=new Set<number>([0,total])
  for(const g of grid) boundaries.add(g.end)
  if(isChords){
    for(const c of d.chords){
      const at=Math.min(total-2,quantize(c.time))
      symbols.set(at,[...(symbols.get(at)??[]),c])
      boundaries.add(at)
    }
  } else {
    for(const note of d.notes){
      const start=Math.min(total-2,quantize(note.start))
      const end=Math.max(start+2,quantize(note.start+note.dur))
      starts.set(start,[...(starts.get(start)??[]),{note,start,end}])
      boundaries.add(start);boundaries.add(end)
    }
  }
  const cuts=[...boundaries].sort((a,b)=>a-b)
  let current:Span[]=[],cut=0
  const measures=bars.map((b,idx)=>{
    const g=grid[idx]
    let body=idx===0?`<attributes><divisions>${divisions}</divisions><time><beats>${d.meter}</beats><beat-type>${b.denominator}</beat-type></time>${staff}</attributes>`:''
    const tempo=Math.max(1,Math.round(b.bpm*beatUnit/divisions))
    body+=`<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${tempo}</per-minute></metronome></direction-type><sound tempo="${tempo}"/></direction>`
    while(cuts[cut]<g.end){
      let pos=cuts[cut++]
      const until=cuts[cut]
      current=current.filter(row=>row.end>pos).concat(starts.get(pos)??[])
      for(const chord of symbols.get(pos)??[]) body+=symbol(chord)
      while(pos<until){
        const [length,type,dotted]=allowed.find(([k])=>k<=until-pos)!
        const value=`<voice>1</voice><type>${type}</type>${dotted?'<dot/>':''}`
        if(!current.length) body+=`<note><rest/><duration>${length}</duration>${value}</note>`
        current.forEach(({note:n,start,end},i)=>{
          const tie=(tag:string)=>(start<pos?`<${tag} type="stop"/>`:'')+(end>pos+length?`<${tag} type="start"/>`:'')
          const technical=n.string?`<technical><string>${n.string}</string><fret>${n.fret}</fret></technical>`:''
          const notation=tie('tied')+technical
          body+=`<note>${i?'<chord/>':''}<pitch>${xmlPitch(n.pitch)}</pitch><duration>${length}</duration>${tie('tie')}${value}${notation?`<notations>${notation}</notations>`:''}</note>`
        })
        pos+=length
      }
    }
    return `<measure number="${b.no+1}"${b.no<0?' implicit="yes"':''}>${body}</measure>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><work><work-title>${safe}</work-title></work><part-list><score-part id="P1"><part-name>${part}</part-name><score-instrument id="I1"><instrument-name>${part}</instrument-name></score-instrument><midi-instrument id="I1"><midi-channel>1</midi-channel><midi-program>${d.kind==='bass'?34:26}</midi-program></midi-instrument></score-part></part-list><part id="P1">${measures.join('')}</part></score-partwise>`
}
