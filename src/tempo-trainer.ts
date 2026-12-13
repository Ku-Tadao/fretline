export type TrainerSettings = { start:number; target:number; step:number; every:number }

export function trainerSettings(start:number,target:number,step:number,every:number):TrainerSettings|null{
  if(![start,target,step,every].every(Number.isInteger)) return null
  return start>=50&&target<=150&&target>start&&step>=1&&step<=25&&every>=1&&every<=16
    ?{start,target,step,every}:null
}

/** The transport counts wraps since its last sync. Only observed passes at the
 * current speed count; a long stall never skips multiple speed levels. */
export class TempoTrainer {
  private clock=-1
  private turn=0
  private passes=0
  speed:number
  constructor(readonly settings:TrainerSettings){this.speed=settings.start}
  get done(){return this.speed>=this.settings.target}
  get remaining(){return this.done?0:this.settings.every-this.passes}
  observe(clock:number,turn:number):number|undefined{
    if(this.done)return
    if(clock!==this.clock){this.clock=clock;this.turn=0}
    const completed=turn-this.turn
    if(completed<=0)return
    this.turn=turn
    this.passes+=completed
    if(this.passes<this.settings.every)return
    this.passes=0
    return this.speed=Math.min(this.settings.target,this.speed+this.settings.step)
  }
}
