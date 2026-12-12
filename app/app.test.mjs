import {deflateSync} from 'node:zlib'
import test from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {initial,update} from './model.mjs'

const now=Date.parse('2026-12-12T10:00Z')
const profile={action:'profile',name:'Alex',job:'Artist',topics:'Art, tea',
  gender:'Woman',look:[0,1,2,3,false,true]}
const post={action:'post',start:now+3600000,end:now+7200000,place:null}
function setup(){
  const s=initial()
  const run=(id,q={action:'read'},t=now)=>update(s,id,q,t)
  for(const name of ['A','B','C'])run(name,{...profile,name,gender:name==='C'?'Man':'Woman'})
  return run
}

test('Both people must confirm, picker first',()=>{
 const run=setup()
 run('A',post)
 const {id,options}=run('B',{...post,pick:true}).plan
 assert.equal(options.length,3)
 assert.throws(()=>run('A',{action:'yes',id}))
 assert.throws(()=>run('B',{action:'yes',id,place:9}))
 assert.equal(run('B',{action:'yes',id,place:options[1].i}).plan.status,'proposal')
 assert.equal(run('A').plan.place.name,options[1].name)
 assert.equal(run('A',{action:'yes',id}).plan.status,'confirmed')
 assert.throws(()=>run('C',{action:'message',id,code:1}))
 assert.throws(()=>run('A',{action:'message',id,code:9}))
 run('A',{action:'message',id,code:1})
 assert.deepEqual(run('B').plan.messages,[{mine:false,code:1,at:now}])
 run('A',{action:'feedback',id,code:2,note:'private'},post.end)
 assert.ok(!JSON.stringify(run('B',undefined,post.end)).includes('private'))
})
test('First picker wins and a skipped pair is not immediately rematched',()=>{
 const run=setup()
 run('A',{...post,pick:true})
 const {id}=run('B',{...post,pick:true}).plan
 assert.ok(run('A').plan.pick)
 run('B',{action:'skip',id})
 assert.equal(run('A').plan.status,'waiting')
 run('C',post)
 assert.equal(run('A').plan.person.name,'C')
})
test('Expiry releases both people',()=>{
 const run=setup()
 run('A',post)
 run('B',post)
 assert.equal(run('B',undefined,post.start-900000).plan,null)
})
test('Gender filter, block in both directions and cancellation',()=>{
 const run=setup()
 const {id}=run('A',{...post,same:true,place:0}).plan
 assert.equal(run('C').seats.length,0)
 assert.throws(()=>run('C',{action:'join',id}))
 run('B',{action:'block',id})
 assert.equal(run('B').seats.length,0)
 run('A',{action:'cancel',id})
 assert.throws(()=>run('B',{...post,place:2}),/within your walk/)
 for(const name of ['A','B'])run(name,{action:'settings',walk:15})
 run('B',{...post,place:2})
 assert.equal(run('A').seats.length,0)
})
test('Reject invalid profiles, times and venues',()=>{
 const run=setup()
 assert.throws(()=>run('A',{...profile,look:[99]}))
 assert.throws(()=>run('A',{...post,start:now}))
 assert.throws(()=>run('A',{...post,place:99}))
 assert.throws(()=>run('A',{...post,place:13}))
 assert.throws(()=>run('A',{...post,end:post.start+1}))
})
test('SQLite request handler gives one seat to only one concurrent guest',async()=>{
 process.env.DB=':memory:'
 process.env.LIVE_PLACES='0'
 const {handle}=await import('./server.mjs')
 function browser(){
  let cookie
  return async data=>{
   const req=Object.assign(Readable.from([JSON.stringify(data)]),{method:'POST',url:'/api',
     headers:{cookie,host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173','content-type':'application/json'}})
   let result
   await handle(req,{setHeader(k,v){if(k==='Set-Cookie')cookie=v.split(';')[0]},
     writeHead(){return this},end(v){result=JSON.parse(v)}},4173)
   return result
  }
 }
 const [a,b,c]=[browser(),browser(),browser()]
 for(const client of [a,b,c])await client(profile)
 const start=Date.parse(new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Vienna'})+'T12:00Z')+86400000
 const {plan}=await a({...post,start,end:start+3600000,place:5})
 const join={action:'join',id:plan.id}
 const answers=await Promise.all([b(join),c(join)])
 assert.equal(answers.filter(x=>x.plan?.status==='confirmed').length,1)
 assert.equal(answers.filter(x=>x.error).length,1)
 assert.equal((await a({action:'read'})).plan.status,'confirmed')
})

test('Client renders onboarding, seats, avatar editor and confirmed plan',async()=>{
 const {readFileSync}=await import('node:fs')
 const {runInNewContext}=await import('node:vm')
 const nodes=new Map()
 function querySelector(key){
  if(!nodes.has(key))nodes.set(key,{setAttribute(){},showModal(){},close(){}})
  return nodes.get(key)
 }
 const ctx={document:{querySelector},setInterval(){},alert:assert.fail,
   fetch:async()=>({ok:true,json:async()=>({me:null})})}
 for(const file of ['ui.js','app.js'])runInNewContext(readFileSync(new URL('./public/'+file,import.meta.url),'utf8'),ctx)
 await new Promise(resolve=>setImmediate(resolve))
 const main=querySelector('main')
 assert.match(main.innerHTML,/First name/)
 const run=setup()
 const {id}=run('A',{...post,place:5}).plan
 ctx.snapshot=run('B')
 runInNewContext('state=snapshot;render();editFace()',ctx)
 assert.match(main.innerHTML,/Join →/)
 assert.match(querySelector('#preview').innerHTML,/<svg/)
 ctx.snapshot=run('B',{action:'join',id})
 runInNewContext('state=snapshot;render()',ctx)
 assert.match(main.innerHTML,/Table set/)
 assert.match(main.innerHTML,/Look for A</)
 assert.match(main.innerHTML,/Show my avatar/)
})

test('A new person can sign up while a seat is open',()=>{
 const run=setup()
 run('A',{...post,place:5})
 const view=run('D',{...profile,name:'Dana'})
 assert.equal(view.me.name,'Dana')
 assert.equal(view.seats.length,1)
})
test('Walking distance limits seats and location is never shared',()=>{
 const run=setup()
 run('A',{action:'settings',walk:10,loc:{lat:48.2097,lon:16.3712}})
 const seat=run('A',{...post,place:6}).plan
 assert.equal(seat.place.walk,6)
 run('B',{action:'settings',walk:5,loc:{lat:48.1952,lon:16.3494}})
 assert.equal(run('B').seats.length,0)
 run('B',{action:'settings',walk:20,loc:{lat:48.2050,lon:16.3600}})
 const seen=run('B')
 assert.equal(seen.seats.length,1)
 assert.ok(!JSON.stringify(seen).includes('48.2'))
 assert.throws(()=>run('B',{action:'settings',walk:10,loc:{lat:52.5,lon:13.4}}))
})
test('A host can remove a guest: the seat reopens and the host gets a hidden point',()=>{
 const s=initial(),run=(id,q={action:'read'},t=now)=>update(s,id,q,t)
 for(const name of ['A','B'])run(name,{...profile,name})
 const {id}=run('A',{...post,place:5}).plan
 run('B',{action:'join',id})
 assert.ok(run('A').plan.removable)
 assert.throws(()=>run('B',{action:'remove',id}))
 assert.equal(run('A',{action:'remove',id}).plan.status,'open')
 assert.equal(run('B').plan,null)
 assert.equal(run('B').seats.length,0)
 assert.equal(s.points.length,1)
 assert.ok(!JSON.stringify(run('A')).includes('removed a guest'))
})
test('Five points in 30 days close an account for good',()=>{
 const s=initial(),run=(id,q={action:'read'},t=now)=>update(s,id,q,t)
 for(const name of ['A','B'])run(name,{...profile,name})
 for(let i=0;i<5;i++){
  const t=now+i*86400000, start=t+20*60000
  const {id}=run('A',{...post,start,end:start+3600000,place:5},t).plan
  run('B',{action:'join',id},t)
  run('A',{action:'cancel',id},t)
 }
 assert.equal(s.points.length,5)
 assert.deepEqual(run('A',undefined,now+5*86400000),{me:null,closed:true})
 assert.throws(()=>run('A',{...profile},now+5*86400000))
})
test('Reporting a no-show gives the other person a point',()=>{
 const run=setup()
 const {id}=run('A',{...post,place:5}).plan
 run('B',{action:'join',id})
 run('B',{action:'feedback',id,code:1},post.end)
 assert.throws(()=>run('B',{action:'feedback',id,code:1},post.end))
})

import {windowHours} from './hours.mjs'
import {catalogue,replaceCatalogue,places,centre} from './places.mjs'

test('Vienna opening hours cover the entire meal, including overnight and split shifts',()=>{
 const hours=windowHours(post.start,post.end) // Saturday noon in Vienna
 assert.equal(hours('Mo-Sa 10:00-13:00; Su off'),'open')
 assert.equal(hours('Mo-Fr 10:00-18:00'),'closed')
 assert.equal(hours('Sa 10:00-12:30,13:00-18:00'),'closed')
 assert.equal(hours('24/7'),'open')
 assert.equal(hours('Sa 09:00-14:00; PH off'),'unknown')
 assert.equal(hours(''),'unknown')
 const midnight=Date.parse('2026-12-13T23:15:00Z')
 assert.equal(windowHours(midnight,midnight+1800000)('Su 19:00-02:00'),'open')
})

test('Imported venues use the overlap, both walking limits, public IDs and current hours',()=>{
 const venue=(id,hours,lon=centre.lon)=>({...centre,lon,name:'Cafe '+id,osm:'node/'+id,hours})
 const rows=[venue(1,'Sa 12:30-13:00'),venue(2,''),venue(3,'Sa off'),venue(4,'24/7',16.39)]
 try{
  replaceCatalogue(rows)
  const run=setup()
  run('A',{action:'settings',walk:5})
  run('B',{action:'settings',walk:20})
  const only=run('A',{action:'read',from:post.start,to:post.end}).nearby
  assert.deepEqual(only.map(v=>v.name),['Cafe 2'])
  assert.throws(()=>run('A',{...post,place:102}))
  run('A',post)
  const {plan}=run('B',{...post,start:post.start+1800000,end:post.end+1800000})
  assert.equal(plan.place.name,'Cafe 1')
  assert.equal(plan.place.hours,'open')
  assert.deepEqual(plan.options.map(v=>v.hours),['open','unknown'])
  assert.ok(plan.place.guestWalk<=5)
  assert.doesNotMatch(JSON.stringify(plan),/"(lat|lon|loc)":/)
  replaceCatalogue(rows.slice().reverse())
  run('A',{action:'yes',id:plan.id})
  assert.equal(run('B',{action:'yes',id:plan.id}).plan.place.osm,'node/1')
  replaceCatalogue(rows.slice(1))
  assert.equal(run('A').plan.place.name,'Cafe 1')
 }finally{replaceCatalogue(places)}
})

test('No pairing without a common venue and no stale seat after a closing change',()=>{
 try{
  const open={...centre,osm:'way/50',name:'Cafe',hours:'24/7'}
  replaceCatalogue([open])
  const run=setup()
  const {id}=run('A',{...post,place:[...catalogue.keys()][0]}).plan
  replaceCatalogue([{...open,hours:'Sa off'}])
  assert.equal(run('B').seats.length,0)
  assert.throws(()=>run('B',{action:'join',id}))
  run('A',{action:'cancel',id})
  run('A',post)
  assert.equal(run('B',post).plan.status,'waiting')
 }finally{replaceCatalogue(places)}
})

test('Compressed OSM PBF import resolves dense nodes, private access and closed ways',async()=>{

 const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs')
 const {tmpdir}=await import('node:os')
 const {join}=await import('node:path')
 const {extract}=await import('./import-osm.mjs')
 const {block,field,cat,packed,num}=pbfFixture()
 const nodes=block(field(2,cat(packed(1,[2,2,2,2]),packed(8,[964000000,200,0,0]),
   packed(9,[326000000,0,200,0]),packed(10,[1,2,3,4,5,6,0,0,0,1,2,3,4,7,8,0]))))
 const ways=block(field(3,cat(num(1,99),packed(2,[1,3]),packed(3,[2,4]),packed(8,[2,2,2,3]))))
 const dir=mkdtempSync(join(tmpdir(),'venues-test-'))
 try{
  const file=join(dir,'test.pbf')
  writeFileSync(file,cat(nodes,ways))
  const found=extract(file)
  assert.deepEqual(found.map(p=>p.osm),['node/1','way/99'])
  assert.equal(found[0].hours,'24/7')
  assert.ok(Math.abs(found[1].lat-48.20000667)<0.000001)
  writeFileSync(file,nodes.subarray(0,-1))
  assert.throws(()=>extract(file),/Truncated/)
 }finally{rmSync(dir,{recursive:true,force:true})}
})

test('Unknown schedules remain labelled, and a removed suggestion cannot be confirmed',()=>{
 try{
  replaceCatalogue([{...centre,osm:'node/777',name:'A'}])
  const run=setup()
  run('A',post)
  const {plan}=run('B',post)
  assert.equal(plan.place.hours,'unknown')
  replaceCatalogue([{...centre,osm:'node/778',name:'B'}])
  assert.throws(()=>run('A',{action:'yes',id:plan.id}),/unavailable/)
  assert.equal(run('B').plan.options.length,0)
 }finally{replaceCatalogue(places)}
})

function pbfFixture(){
 function uint(n){
  const bytes=[]
  while(n>=128){bytes.push(128+n%128);n=Math.floor(n/128)}
  return Buffer.from([...bytes,n])
 }
 const cat=(...parts)=>Buffer.concat(parts)
 const field=(n,b)=>cat(uint(n*8+2),uint(b.length),b)
 const num=(n,v)=>cat(uint(n*8),uint(v))
 const packed=(n,list)=>field(n,cat(...list.map(uint)))
 function block(group){
  const strings=['','amenity','cafe','name','Cafe','opening_hours','24/7','access','private']
  const table=cat(...strings.map(s=>field(1,Buffer.from(s))))
  const raw=cat(field(1,table),field(2,group))
  const blob=cat(num(2,raw.length),field(3,deflateSync(raw)))
  const header=cat(field(1,Buffer.from('OSMData')),num(3,blob.length))
  const length=Buffer.alloc(4)
  length.writeUInt32BE(header.length)
  return cat(length,header,blob)
 }
 return {block,field,cat,packed,num}
}

test('Static build imports OSM before publishing, reuses fresh data and keeps stale data on failure',async()=>{
 const {mkdtempSync,cpSync,readFileSync,rmSync,utimesSync}=await import('node:fs')
 const {tmpdir}=await import('node:os')
 const {join}=await import('node:path')
 const {pathToFileURL}=await import('node:url')
 const {createHash}=await import('node:crypto')
 const {block,field,cat,packed}=pbfFixture()
 const repeat=n=>Array(100).fill(n)
 const bytes=block(field(2,cat(packed(1,repeat(2)),packed(8,[964000000,...repeat(0).slice(1)]),
   packed(9,[326000000,...repeat(0).slice(1)]),packed(10,repeat([1,2,3,4,0]).flat()))))
 const dir=mkdtempSync(join(tmpdir(),'table-build-'))
 const original=globalThis.fetch,env=process.env.OSM_WEEKLY,output=process.argv[2]
 const calls=[]
 try{
  for(const file of ['public','build-static.mjs','load-places.mjs','refresh.mjs','import-osm.mjs',
    'model.mjs','places.mjs','hours.mjs','live-places.mjs','local.js'])
   cpSync(new URL(file,import.meta.url),join(dir,file),{recursive:true})
  delete process.env.OSM_WEEKLY
  process.argv[2]=join(dir,'site')
  const build=pathToFileURL(join(dir,'build-static.mjs'))
  const snapshot=join(dir,'vienna.json')
  const published=()=>readFileSync(join(dir,'site/catalogue.mjs'),'utf8')
  globalThis.fetch=async url=>{
   calls.push(url)
   const checksum=createHash('md5').update(bytes).digest('hex')
   const response=new Response(url.endsWith('.md5')?checksum:bytes)
   return Object.defineProperty(response,'url',{value:url})
  }
  await import(build+'?first')
  assert.equal(calls.length,2)
  assert.equal(JSON.parse(published().slice('export default '.length)).length,100)
  await import(build+'?fresh')
  assert.equal(calls.length,2)
  utimesSync(snapshot,0,0)
  const before=readFileSync(snapshot,'utf8')
  globalThis.fetch=async url=>{calls.push(url);throw Error('offline')}
  await import(build+'?stale')
  assert.equal(calls.length,3)
  assert.equal(readFileSync(snapshot,'utf8'),before)
  assert.equal(published(),'export default '+before)
 }finally{
  globalThis.fetch=original
  if(env===undefined)delete process.env.OSM_WEEKLY
  else process.env.OSM_WEEKLY=env
  if(output===undefined)process.argv.length=2
  else process.argv[2]=output
  rmSync(dir,{recursive:true,force:true})
 }
})
test('Live places: one Overpass request per area, coarse tiles only, shared by everyone',async()=>{
 const {fetchMissing,tilesFor,parse}=await import('./live-places.mjs')
 const {learnPlaces}=await import('./model.mjs')
 const calls=[]
 const overpass=async(url,init)=>{
  calls.push(init.body.get('data'))
  return {ok:true,json:async()=>({elements:[
   {type:'node',id:4242,lat:48.2089,lon:16.3725,tags:{amenity:'restaurant',name:'Test Beisl',opening_hours:'Mo-Su 10:00-22:00'}},
   {type:'way',id:77,center:{lat:48.2091,lon:16.3740},tags:{amenity:'cafe',name:'Test Café'}},
   {type:'relation',id:5,tags:{amenity:'cafe',name:'Ignored'}}]})}
 }
 const s=initial(), here={lat:48.2085,lon:16.3731}
 const found=await fetchMissing(s,here,overpass,now)
 assert.equal(calls.length,1)
 assert.ok(!calls[0].includes('48.2085'))
 assert.equal(found.length,tilesFor(here).length)
 learnPlaces(s,found,now)
 assert.deepEqual(await fetchMissing(s,here,overpass,now+3600000),[])
 assert.equal(calls.length,1)
 const run=(id,q={action:'read'},t=now)=>update(s,id,q,t)
 run('A',{...profile,name:'A'})
 const near=run('A').nearby.map(p=>p.name)
 assert.ok(near.includes('Test Beisl') && near.includes('Test Café'))
 const beisl=run('A').nearby.find(p=>p.name==='Test Beisl')
 const seat=run('A',{...post,place:beisl.i}).plan
 assert.equal(seat.place.name,'Test Beisl')
 assert.equal(parse({elements:[{type:'node',id:1,lat:1,lon:1,tags:{amenity:'cafe'}}]}).length,0)
})
test('Live places: a failed Overpass request keeps the known places and waits',async()=>{
 const {fetchMissing}=await import('./live-places.mjs')
 let calls=0
 const down=async()=>{calls++;return {ok:false}}
 const s=initial(), far={lat:48.30,lon:16.50}
 assert.deepEqual(await fetchMissing(s,far,down,now),[])
 assert.equal(calls,2)
 assert.deepEqual(await fetchMissing(s,far,down,now+60000),[])
 assert.equal(calls,2)
})
