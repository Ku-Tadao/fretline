import type { model, AlphaTabApi } from '@coderline/alphatab'

export const RATE = 44100
export const MAX_SECONDS = 15 * 60
export const TUNINGS = {
  'Standard guitar': [40,45,50,55,59,64],
  'Drop D': [38,45,50,55,59,64],
  'E♭ standard': [39,44,49,54,58,63],
  'D standard': [38,43,48,53,57,62],
  'Drop C': [36,43,48,53,57,62],
  '7-string guitar': [35,40,45,50,55,59,64],
  '4-string bass': [28,33,38,43],
  'Drop D bass': [26,33,38,43],
  '5-string bass': [23,28,33,38,43]
}
export const ROOTS = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B']
export const pitchName = (midi:number, octave=true) => ROOTS[(midi+120)%12]+(octave ? Math.floor(midi/12)-1 : '')
export const clamp = (x:number,lo:number,hi:number) => Math.min(hi,Math.max(lo,x))
export const clock = (s:number, fine=false) => {
  const t = Math.round(Math.max(0,s)*100)
  return Math.floor(t/6000)+':'+String(Math.floor(t/100)%60).padStart(2,'0')+(fine?'.'+String(t%100).padStart(2,'0'):'')
}
export function indexAt<T>(list:T[], time:number, get:(x:T)=>number):number {
  let lo=0, hi=list.length
  while (lo<hi) {
    const mid=(lo+hi)>>>1
    if (get(list[mid])<=time) lo=mid+1
    else hi=mid
  }
  return lo-1
}
export type Stereo = [Float32Array, Float32Array]
export type Anchor = [number, number] // score seconds, recording seconds
/** Optional playing techniques, read from the score. bend is the largest
 * bend in semitones; slideFrom/slideTo are frets the note slides in from or
 * out to; legato marks the second note of a hammer-on or pull-off. */
export type Technique = { bend?:number; slideFrom?:number; slideTo?:number; legato?:'h'|'p';
  mute?:boolean; harmonic?:'natural'|'artificial'; vibrato?:boolean }
export type Pluck = { start:number; dur:number; pitch:number; string:number; fret:number; confidence?:number; chord?:model.Chord } & Technique
export type Target = { time:number; pitches:number[]; plucks:Pluck[]; chord?:string }
export type Bar = {no:number; start:number; end:number; bpm:number; beats:number; denominator:number; section:string}
export type Beat = {start:number; end:number; no:number; ref:model.Beat}
export type Part = {name:string; notes:Pluck[]; beats:Beat[]; tuning:number[]; capo:number; drums:boolean}
export type Chart = {score:model.Score; parts:Part[]; bars:Bar[]; duration:number; preferred:number}
export type Chord = {time:number; end:number; label:string; root:number; intervals:number[]}
export type Draft = {
  kind:'guitar'|'bass'|'chords'; notes:Pluck[]; chords:Chord[]; beats:number[];
  tuning:number[]; capo:number; bar1:number; meter:number; bpm:number; fixedTempo:boolean
}

export function mapTime(anchors:Anchor[], time:number, inverse=false) {
  if (!anchors.length) return time
  const x=inverse?1:0, y=inverse?0:1
  const i=indexAt(anchors,time,p=>p[x])
  if (i<0) return time-anchors[0][x]+anchors[0][y]
  const a=anchors[i], b=anchors[i+1]
  if (!b) return time-a[x]+a[y]
  return a[y]+(time-a[x])*(b[y]-a[y])/(b[x]-a[x])
}
export function pin(anchors:Anchor[], score:number, audio:number):Anchor[] {
  if (![score,audio].every(Number.isFinite)||score<0||audio<0) throw Error('Choose a valid bar and recording time.')
  const sorted=anchors.filter(a=>Math.abs(a[0]-score)>0.001)
  sorted.push([score,audio])
  sorted.sort((a,b)=>a[0]-b[0])
  if(sorted.some((p,i)=>i>0 && p[1]<=sorted[i-1][1]+0.001))
    throw Error('This would put bars out of order. Remove the neighbouring anchor first.')
  return sorted
}

export function targets(notes:Pluck[]):Target[] {
  const out:Target[]=[]
  for(const n of notes) {
    if(n.pitch<16||n.pitch>115) continue
    const prev=out.at(-1)
    if(prev && n.start-prev.time<0.024) {
      if(!prev.pitches.includes(n.pitch)) prev.pitches.push(n.pitch)
      prev.plucks.push(n)
    } else out.push({time:n.start,pitches:[n.pitch],plucks:[n]})
  }
  return out
}

// Unpitched slides in or out travel three frets, like the notation draws them.
const SLIDE=3
/** Map alphaTab 1.9 note effects to Fretline's techniques. */
export function technique(n:model.Note):Technique {
  const t:Technique={}
  if(n.hasBend) t.bend=Math.max(.5,(n.maxBendPoint?.value??2)/2)
  const {SlideInType:In,SlideOutType:Out,HarmonicType:H,VibratoType:V}=alphaTab.model
  if(n.slideInType===In.IntoFromBelow) t.slideFrom=Math.max(1,n.fret-SLIDE)
  if(n.slideInType===In.IntoFromAbove) t.slideFrom=n.fret+SLIDE
  const out=n.slideOutType
  if((out===Out.Shift||out===Out.Legato)&&n.slideTarget) t.slideTo=n.slideTarget.fret
  else if(out===Out.OutUp||out===Out.PickSlideUp) t.slideTo=n.fret+SLIDE
  else if(out===Out.OutDown||out===Out.PickSlideDown) t.slideTo=Math.max(0,n.fret-SLIDE)
  const from=n.hammerPullOrigin
  if(from) t.legato=n.fret>=from.fret?'h':'p'
  if(n.isPalmMute) t.mute=true
  if(n.harmonicType!==H.None) t.harmonic=n.harmonicType===H.Natural?'natural':'artificial'
  if(n.vibrato!==V.None) t.vibrato=true
  return t
}

export function loadTab(bytes:Uint8Array):Chart {
  if(bytes.length>24*1024*1024) throw Error('This score exceeds 24 MB. Export a version without embedded audio.')
  if(!bytes.length) throw Error('This score is empty.')
  const settings=new alphaTab.Settings()
  settings.core.logLevel=alphaTab.LogLevel.Error
  // MusicXML and Guitar Pro are parsed by signature. Some GP4 tabs have a .gp3 extension.
  const score=alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes,settings)
  return readScore(score)
}

export function readScore(score:model.Score):Chart {
  if(!score.tracks.length || !score.masterBars.length) throw Error('The file has no playable parts.')
  if(score.masterBars.length>3000||score.tracks.length>100) throw Error('This score is too large to play. Export a section first.')
  const file=new alphaTab.midi.MidiFile()
  const gen=new alphaTab.midi.MidiFileGenerator(score,null,new alphaTab.midi.AlphaSynthMidiFileHandler(file))
  gen.generate()
  const played=gen.tickLookup.masterBars
  if (!played.length || played.length>6000) throw Error('Could not read the repeat order.')
  const events=played.flatMap(p=>p.tempoChanges.map(t=>({tick:t.tick,bpm:t.tempo,time:0})))
  events.sort((a,b)=>a.tick-b.tick)
  if(!events.length||events[0].tick>0) events.unshift({tick:0,bpm:score.tempo||120,time:0})
  const ppq=file.division||960
  for(let i=0;i<events.length;i++) {
    const e=events[i], last=events[i-1]
    if(!Number.isFinite(e.bpm)||e.bpm<=0) e.bpm=last?.bpm||120
    e.time=last?last.time+(e.tick-last.tick)*60/last.bpm/ppq:0
  }
  const seconds=(tick:number)=>{
    const e=events[Math.max(0,indexAt(events,tick,v=>v.tick))]
    return e.time+(tick-e.tick)*60/e.bpm/ppq
  }
  const bars=played.map(p=>({
    no:p.masterBar.index,start:seconds(p.start),end:seconds(p.end),
    bpm:p.tempoChanges[0]?.tempo || score.tempo,beats:p.masterBar.timeSignatureNumerator,
    denominator:p.masterBar.timeSignatureDenominator,section:p.masterBar.section?.text || ''
  }))
  const duration=bars.at(-1)!.end
  if(!Number.isFinite(duration)||duration<=0||duration>MAX_SECONDS) throw Error('Open a score between one beat and 15 minutes long.')
  const parts=score.tracks.map((track,i):Part=>{
    const staff=track.staves[0]
    const beats:Beat[]=[],notes:Pluck[]=[]
    const ties=new Map<model.Note,Pluck>()
    for(let k=0;k<played.length;k++){
      const p=played[k]
      for(const st of track.staves){
        const bar=st.bars[p.masterBar.index]
        if(!bar) continue
        for(const voice of bar.voices) for(const beat of voice.beats) {
          const tick=p.start+beat.playbackStart
          const start=Math.max(0,seconds(tick)),end=seconds(tick+beat.playbackDuration)
          if(st===staff && voice===bar.voices[0]) beats.push({start,end,no:k,ref:beat})
          if(st.isPercussion) continue
          for(const n of beat.notes) {
            if(n.isDead || n.realValue<0 || n.realValue>127) continue
            // A tied segment extends the original sounding note, not a second attack.
            // Track each chain separately, including different tails inside a chord.
            const origin=n.tieOrigin&&ties.get(n.tieOrigin)
            if(n.tieOrigin) ties.delete(n.tieOrigin)
            if(origin){
              origin.dur=Math.max(origin.dur,end-origin.start)
              if(n.tieDestination) ties.set(n,origin)
              continue
            }
            const pluck={start,dur:Math.max(0.03,end-start),pitch:n.realValue,
              string:n.string>0 ? st.tuning.length-n.string+1:0, fret:n.fret, ...technique(n), ...(beat.chord&&{chord:beat.chord})}
            notes.push(pluck)
            if(n.tieDestination) ties.set(n,pluck)
          }
        }
      }
    }
    return {name:track.name?.trim()||'Part '+(i+1),notes:notes.sort((a,b)=>a.start-b.start),
      beats:beats.sort((a,b)=>a.start-b.start),drums:staff.isPercussion,
      tuning:staff.isPercussion?[]:Array.from(staff.tuning).reverse(),capo:staff.capo}
  })
  const priority=parts.map((p,i)=>{
    const program=score.tracks[i].playbackInfo.program
    if(!p.notes.length || p.drums) return -20
    return (/lead|guitar|gitaar|guitare/i.test(p.name)?6:0)+(program>=24&&program<=31?5:0)
       + (p.tuning.length>=6?2:0)-(/bass|vocal|vox|keys|piano/i.test(p.name)?4:0)
  })
  return {score,parts,bars,duration,preferred:priority.indexOf(Math.max(...priority))}
}

export async function synthesize(api:AlphaTabApi, duration:number, solo:number|null, progress:(p:number)=>void, abort:AbortSignal):Promise<Stereo>{
  const options=new alphaTab.synth.AudioExportOptions()
  const font=await fetch('/vendor/sonivox.sf2',{signal:abort})
  if(!font.ok) throw Error('Could not load the local SoundFont.')
  options.soundFonts=[new Uint8Array(await font.arrayBuffer())]
  options.sampleRate=RATE
  options.useSyncPoints=false
  if(solo!==null) api.score!.tracks.forEach((_,i)=>options.trackVolume.set(i,i===solo?1:0))
  const exporter=await api.exportAudio(options)
  const frames=Math.ceil(duration*RATE)
  const stereo:Stereo=[new Float32Array(frames),new Float32Array(frames)]
  try {
    let at=0,peak=0
    while(at<frames) {
      abort.throwIfAborted()
      const chunk=await exporter.render(3300)
      if(!chunk?.samples.length) break
      for(let i=0;i<chunk.samples.length&&at<frames;i+=2,at++) {
        const a=chunk.samples[i],b=chunk.samples[i+1]
        stereo[0][at]=a; stereo[1][at]=b
        peak=Math.max(peak,Math.abs(a),Math.abs(b))
      }
      progress(at/frames)
    }
    if(peak<1e-7) throw Error('No sound in this arrangement. Choose a different part or attach a recording.')
    const trim=Math.min(3,0.91/peak)
    for(const channel of stereo) for(let i=0;i<channel.length;i++) channel[i]*=trim
    return stereo
  } finally { exporter.destroy() }
}
