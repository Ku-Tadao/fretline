import { copyFile, mkdir } from 'node:fs/promises'
const dir='public/vendor/'
await mkdir(dir+'font',{ recursive:true })
const at='node_modules/@coderline/alphatab/dist/'
for(const file of ['alphaTab.min.js','font/Bravura.woff2','font/Bravura.woff','font/Bravura.otf']){
  await copyFile(at+file,dir+file)
}
await copyFile(at+'soundfont/sonivox.sf2',dir+'sonivox.sf2')
await copyFile('node_modules/signalsmith-stretch/SignalsmithStretch.js',dir+'stretch.js')
