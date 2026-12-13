declare const alphaTab: typeof import('@coderline/alphatab')

interface StretchNode extends AudioWorkletNode {
  inputTime: number
  setUpdateInterval(interval: number, callback?: (seconds: number)=>void): Promise<void>
  schedule(change: {output?:number;active?:boolean;input?:number;rate?:number;semitones?:number;loopStart?:number;loopEnd?:number}): Promise<void>
  addBuffers(data: Float32Array[], transfer?: ArrayBuffer[]): Promise<number>
  dropBuffers(): Promise<unknown>
  latency(): Promise<number>
}
declare function SignalsmithStretch(ctx: AudioContext, options?: AudioWorkletNodeOptions): Promise<StretchNode>
