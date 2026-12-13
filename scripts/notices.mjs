// Collects the licence texts of everything compiled into fretline.exe into one folder.
// Usage: node scripts/notices.mjs <output folder>
import { execFileSync } from 'node:child_process'
import { copyFileSync,mkdirSync,readdirSync,readFileSync,writeFileSync } from 'node:fs'
import { dirname,join } from 'node:path'

const out=process.argv[2]
if(!out) throw Error('Give an output folder.')
mkdirSync(out,{recursive:true})
const at='node_modules/@coderline/alphatab/'
copyFileSync(at+'LICENSE',join(out,'alphaTab-MPL-2.0.txt'))
copyFileSync(at+'dist/font/Bravura-OFL.txt',join(out,'Bravura-OFL-1.1.txt'))
copyFileSync(at+'dist/soundfont/LICENSE',join(out,'Sonivox-soundfont-Apache-2.0.txt'))
copyFileSync('licenses/Signalsmith-Stretch-MIT.txt',join(out,'Signalsmith-Stretch-MIT.txt'))

// Rust crates linked into the Windows build, with each crate's own licence files.
const meta=JSON.parse(execFileSync('cargo',['metadata','--format-version','1','--offline',
  '--manifest-path','src-tauri/Cargo.toml','--filter-platform','x86_64-pc-windows-msvc'],
  {encoding:'utf8',maxBuffer:64*1024*1024}))
const byId=new Map(meta.packages.map(p=>[p.id,p]))
const nodes=new Map(meta.resolve.nodes.map(n=>[n.id,n]))
const used=new Set(),todo=[meta.resolve.root]
while(todo.length){
  const node=nodes.get(todo.pop())
  for(const dep of node.deps){
    // Build scripts and proc macros run at compile time and aren't shipped.
    if(!dep.dep_kinds.some(k=>k.kind===null)) continue
    const pkg=byId.get(dep.pkg)
    if(pkg.targets.every(t=>t.kind.includes('proc-macro'))) continue
    if(!used.has(dep.pkg)){used.add(dep.pkg);todo.push(dep.pkg)}
  }
}
let text='Rust crates compiled into fretline.exe, with their licence files.\n'
let missing=0
for(const pkg of [...used].map(id=>byId.get(id)).sort((a,b)=>a.name.localeCompare(b.name))){
  const dir=dirname(pkg.manifest_path)
  const files=readdirSync(dir).filter(f=>/^(licen[cs]e|copying|notice)/i.test(f))
  text+=`\n${'='.repeat(78)}\n${pkg.name} ${pkg.version} (${pkg.license||'see files'})\n${pkg.repository||''}\n`
  if(!files.length){missing++;text+='\nNo licence file in the published crate. Licence: '+(pkg.license||'unknown')+'\n'}
  for(const f of files) text+=`\n--- ${f} ---\n`+readFileSync(join(dir,f),'utf8')
}
// Standard texts for the crates above that declare MIT or Apache-2.0 but ship no file.
const serde=dirname([...byId.values()].find(p=>p.name==='serde').manifest_path)
text+=`\n${'='.repeat(78)}\nStandard licence texts referred to above\n`
for(const f of ['LICENSE-MIT','LICENSE-APACHE']) text+=`\n--- ${f} ---\n`+readFileSync(join(serde,f),'utf8')
writeFileSync(join(out,'rust-crates.txt'),text)
console.log(`Licence texts for ${used.size} crates written to ${out} (${missing} crates without a licence file).`)
