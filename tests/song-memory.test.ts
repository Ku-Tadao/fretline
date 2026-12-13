import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LIMIT,VERSION,ago,find,forget,parse,remember,type Saved } from '../src/song-memory.ts'

const song=(id:string,opened=1,extra:Partial<Saved>={}):Saved=>({
  id,title:'Song '+id,artist:'',part:'Guitar',tuning:'E A D G B E',opened,tab:'a.gp',
  state:{anchors:[[0,0.5],[2,2.6]],nudge:0.025,a:1,b:3,loop:true,speed:0.8,shift:-2,track:1,useDraft:false,view:'3d',
    mixer:{Guitar:{muted:true,solo:false,volume:0.6}}},...extra,
})

test('round trips through JSON with newest first and a cap',()=>{
  let m=parse(null)
  for(let i=0;i<LIMIT+5;i++) m=remember(m,song('s'+i,i))
  const back=parse(JSON.stringify(m))
  assert.equal(back.songs.length,LIMIT)
  assert.equal(back.songs[0].id,'s'+(LIMIT+4))
  assert.deepEqual(find(back,'s'+(LIMIT+4)),m.songs[0])
  assert.equal(find(back,'s0'),undefined,'oldest forgotten first')
})

test('reopening moves a song to the front without duplicates; forget removes it',()=>{
  let m=remember(remember(parse(null),song('a',1)),song('b',2))
  m=remember(m,song('a',3))
  assert.deepEqual(m.songs.map(s=>s.id),['a','b'])
  assert.deepEqual(forget(m,'a').songs.map(s=>s.id),['b'])
})

test('corrupt, old or foreign data is ignored safely',()=>{
  for(const raw of ['', '{', 'null', '42', '[]', '{"v":0,"songs":[]}', JSON.stringify({v:VERSION+1,songs:[song('x')]}),
    JSON.stringify({v:VERSION,songs:'nope'})]) assert.deepEqual(parse(raw),{v:VERSION,songs:[]},raw)
  const bad=[
    {...song('1'),opened:'yesterday'},
    {...song('2'),state:{...song('2').state,view:'cinema'}},
    {...song('3'),state:{...song('3').state,anchors:[[1]]}},
    {...song('4'),state:{...song('4').state,speed:null}},
    {...song('5'),state:{...song('5').state,mixer:{Bass:{muted:1,solo:false,volume:1}}}},
    {...song('6'),state:{...song('6').state,draft:{kind:'kazoo'}}},
    {...song('7'),state:{...song('7').state,route:'middle'}},
    {...song('8'),state:{...song('8').state,mixer:{Bass:{muted:false,solo:false,volume:1,route:'up'}}}},
    null,'text',
  ]
  const m=parse(JSON.stringify({v:VERSION,songs:[...bad,song('ok',5),song('ok',2)]}))
  assert.deepEqual(m.songs.map(s=>[s.id,s.opened]),[['ok',5]],'keeps only valid entries, newest copy of a duplicate')
})

test('keeps an edited draft',()=>{
  const draft={kind:'bass' as const,notes:[{start:0,dur:1,string:4,fret:3,pitch:31}],chords:[],beats:[0,0.5],
    tuning:[28,33,38,43],capo:0,bar1:0,meter:4,bpm:120,fixedTempo:false}
  const s=song('d',1,{state:{...song('d').state,useDraft:true,draft}})
  assert.deepEqual(parse(JSON.stringify(remember(parse(null),s))).songs[0].state.draft,draft)
})

test('keeps the L/R channel choice',()=>{
  const s=song('r',1,{state:{...song('r').state,route:'left',mixer:{Guitar:{muted:false,solo:false,volume:1,route:'right'}}}})
  const back=parse(JSON.stringify(remember(parse(null),s))).songs[0].state
  assert.equal(back.route,'left')
  assert.equal(back.mixer.Guitar.route,'right')
})

test('relative times',()=>{
  const now=Date.UTC(2026,0,10)
  assert.equal(ago(now-20000,now),'just now')
  assert.equal(ago(now-5*60000,now),'5 min ago')
  assert.equal(ago(now-3*3600000,now),'3 h ago')
  assert.equal(ago(now-26*3600000,now),'yesterday')
  assert.equal(ago(now-4*86400000,now),'4 days ago')
})
