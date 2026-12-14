// Keep the display awake while practising: playing, or listening in Wait/Score mode.
// Uses the Screen Wake Lock API. The browser drops the lock when the page is hidden
// and the OS drops it when the process exits, so it can never outlive the app.

const KEY='fretline.awake'
let enabled=localStorage.getItem(KEY)!=='off'
let lock:WakeLockSentinel|null=null
let pending=false,refused=false // refused: don't retry until the next play

async function sync(want:boolean){
  want=want&&enabled&&document.visibilityState==='visible'
  if(!want) refused=false
  if(pending||refused||want===!!lock) return
  pending=true
  try{
    if(want){
      lock=await navigator.wakeLock.request('screen')
      console.info('[awake] screen wake lock taken')
      lock.onrelease=()=>{lock=null;console.info('[awake] screen wake lock released')}
    }else await lock!.release()
  }catch(e){refused=want;console.warn('[awake] wake lock unavailable',e)}
  finally{pending=false}
}

/** Polls `active` and holds the lock while it returns true. */
let active=()=>false
/** Bind the Settings checkbox. */
export function awakeBox(box:HTMLInputElement){
  box.checked=enabled
  box.onchange=()=>{enabled=box.checked;localStorage.setItem(KEY,enabled?'on':'off');void sync(active())}
}
export function keepAwake(isActive:()=>boolean){
  if(!('wakeLock' in navigator)) return console.warn('[awake] Screen Wake Lock API not supported')
  active=isActive
  // Re-acquire after the window is shown again; the browser released it on hide.
  document.addEventListener('visibilitychange',()=>void sync(active()))
  setInterval(()=>void sync(active()),500)
}
