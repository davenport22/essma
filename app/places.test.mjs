import {deflateSync} from 'node:zlib'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {handleApi,store,sqliteDb} from './api.mjs'
import {tilesFor,nominatim,fetchNearby,fetchMissing,mapStatus,memoryGate,parse} from './live-places.mjs'
import {initial} from './model.mjs'
import {windowHours} from './hours.mjs'

const now=Date.UTC(2026,11,20,10)
const here={lat:48.2085,lon:16.3731}
const day=24*3600000
async function setup(db=new DatabaseSync(':memory:')){
 const st=store(sqliteDb(db))
 await st.init()
 return {db,st}
}
const nearby=(st,{loc=here,ip='1.2.3.4',t=now,...o}={})=>handleApi(st,JSON.stringify({action:'nearby',loc,walk:10}),'',
 {now:t,ip,origin:'http://localhost',background:()=>{},wait:2000,...o})
const overpass=(id=1)=>({ok:true,json:async()=>({elements:[{type:'node',id,lat:48.2089,lon:16.3725,tags:{amenity:'cafe',name:'Voll'}}]})})

test('Nearby works anywhere in the world: Berlin asks the map services and gets its cafés',async()=>{
 const {st}=await setup()
 let calls=0
 const berlin={lat:52.5200,lon:13.4050}
 const get=async()=>{calls++;return {ok:true,json:async()=>({elements:[{type:'node',id:91,lat:52.5203,lon:13.4054,tags:{amenity:'cafe',name:'Kaffee Mitte'}}]})}}
 const res=await nearby(st,{loc:berlin,get})
 assert.equal(res.status,200)
 assert.ok(calls>0)
 assert.equal(res.body.error,undefined)
 assert.notEqual(res.body.mapStatus,'outside')
 assert.notEqual(await mapStatus(initial(),berlin,now),'outside')
})
test('Opening hours are read in the time zone where the café is',()=>{
 // 13:00 UTC on a winter Monday: 08:00 in New York, 14:00 in Vienna, midnight in Sydney.
 const t=Date.UTC(2026,11,21,13), h=3600000
 assert.equal(windowHours(t,t+h,'America/New_York')('Mo 07:00-10:00'),'open')
 assert.equal(windowHours(t,t+h)('Mo 07:00-10:00'),'closed')
 assert.equal(windowHours(t,t+h,'Australia/Sydney')('Tu 00:00-02:00'),'open')
})

test('Nearby searches are limited per address',async()=>{
 const {st}=await setup()
 for(let i=0;i<30;i++)assert.equal((await nearby(st,{live:false})).status,200)
 assert.equal((await nearby(st,{live:false})).status,429)
 assert.equal((await nearby(st,{live:false,ip:'5.6.7.8'})).status,200)
 assert.equal((await nearby(st,{live:false,t:now+61000})).status,200)
})

test('Two servers loading one new area at once make one Overpass request',async()=>{
 const {db}=await setup()
 const a=store(sqliteDb(db)), b=store(sqliteDb(db))
 let calls=0, release
 const gate=new Promise(r=>release=r)
 const get=async url=>{calls++;await gate;return url.startsWith(nominatim)?{ok:false}:overpass()}
 const both=Promise.all([nearby(a,{get,ip:'a'}),nearby(b,{get,ip:'b'})])
 await new Promise(r=>setTimeout(r,20))
 release()
 const [x,y]=await both
 assert.equal(calls,1)
 assert.deepEqual([x,y].map(r=>r.status),[200,200])
 assert.ok([x,y].some(r=>r.body.nearby.some(p=>p.name==='Voll')))
})

test('Nominatim is skipped while the shared limit is used up',async()=>{
 const {st}=await setup()
 assert.equal(await st.hit('nominatim',1,2300,now),true)
 const urls=[]
 const res=await nearby(st,{get:async url=>{urls.push(url);return {ok:false}}})
 // Nominatim was never tried, so the area is not marked failed: the next request searches again.
 assert.equal(res.body.mapStatus,'loading')
 assert.ok(urls.length>0)
 assert.ok(!urls.some(u=>u.startsWith(nominatim)))
 const again=await nearby(st,{t:now+3000,wait:4000,get:async url=>{urls.push(url);return {ok:false}}})
 assert.ok(urls.some(u=>u.startsWith(nominatim)))
 assert.equal(again.body.mapStatus,'unavailable')
})

test('The Nominatim slot is taken at the time of the request, not when the search began',async()=>{
 const gate=memoryGate(), taken=[]
 const take=gate.take
 gate.take=(key,ms,t)=>{if(key==='nominatim')taken.push(t);return take(key,ms,t)}
 const get=async url=>{if(!url.startsWith(nominatim))await new Promise(r=>setTimeout(r,40));return {ok:false}}
 await fetchMissing(initial(),here,get,now,async()=>{},undefined,10000,gate)
 assert.equal(taken.length,1)
 assert.ok(taken[0]>=now+70)
})

test('Fallback rows never replace a full tile and expire after an hour',async()=>{
 const {st}=await setup()
 const full={name:'Full',osm:'node/1',lat:48.2,lon:16.37}, near={name:'Near',osm:'node/2',lat:48.2,lon:16.37}
 const read=async t=>(await st.tiles([t]))[0]
 await st.saveTile({tile:'x',rows:[full]},now)
 await st.saveTile({tile:'x',rows:[near],partial:true},now)
 assert.match((await read('x')).data,/Full/)
 // Over an expired full tile the fallback only postpones the next search.
 await st.saveTile({tile:'x',rows:[near],partial:true},now+8*day)
 const kept=await read('x')
 assert.match(kept.data,/Full/)
 assert.ok(kept.fetched>now)
 await st.saveTile({tile:'y',rows:[near],partial:true},now)
 assert.equal((await read('y')).fetched,now-7*day+3600000)
 await st.saveTile({tile:'y',rows:[full]},now+1000)
 assert.match((await read('y')).data,/Full/)
 await st.saveTile({tile:'y',rows:[near],partial:true},now+2*day)
 assert.match((await read('y')).data,/Full/)
})

test('A 24-hour venue is open across midnight',()=>{
 // Sunday 23:30 to Monday 00:30 in Vienna (UTC+1), and a weekday night.
 for(const start of [Date.UTC(2026,11,20,22,30),Date.UTC(2026,11,22,22,30)]){
  const hours=windowHours(start,start+3600000)
  assert.equal(hours('Mo-Su 00:00-24:00'),'open')
  assert.equal(hours('Mo-Su 00:00-23:00'),'closed')
 }
 assert.equal(windowHours(Date.UTC(2026,11,20,22,30),Date.UTC(2026,11,20,23,30))('Mo-Sa 00:00-24:00; Su 10:00-24:00'),'open')
})

test('A blank name from Nominatim or in a stored tile does not break nearby',async()=>{
 const get=async url=>({ok:true,json:async()=>[{osm_type:'node',osm_id:9,lat:'48.2',lon:'16.37',name:'   ',type:'cafe'}]})
 assert.deepEqual(await fetchNearby(here,get,async()=>{}),[])
 const {db,st}=await setup()
 const rows=[{name:'  ',osm:'node/7',lat:48.2087,lon:16.3729},{name:'Good',osm:'node/8',lat:48.2087,lon:16.3729}]
 for(const t of tilesFor(here))db.prepare('INSERT INTO osm_tiles(tile,fetched,data) VALUES(?,?,?)').run(t,now,JSON.stringify(rows))
 const res=await nearby(st,{get:async()=>{throw Error('no fetch')}})
 assert.equal(res.status,200)
 assert.deepEqual(res.body.nearby.map(p=>p.name),['Good'])
})

test('The importer refuses an unsorted extract',async()=>{
 const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs')
 const {tmpdir}=await import('node:os')
 const {join}=await import('node:path')
 const {extract}=await import('./import-osm.mjs')
 const uint=n=>{const b=[];while(n>=128){b.push(128+n%128);n=Math.floor(n/128)}return Buffer.from([...b,n])}
 const cat=(...p)=>Buffer.concat(p), field=(n,b)=>cat(uint(n*8+2),uint(b.length),b), num=(n,v)=>cat(uint(n*8),uint(v))
 const wrap=(type,raw,zip=3)=>{
  const blob=cat(num(2,raw.length),field(zip,zip===3?deflateSync(raw):raw)),header=cat(field(1,Buffer.from(type)),num(3,blob.length))
  const length=Buffer.alloc(4);length.writeUInt32BE(header.length)
  return cat(length,header,blob)
 }
 const dir=mkdtempSync(join(tmpdir(),'unsorted-'))
 try{
  const file=join(dir,'a.pbf')
  writeFileSync(file,wrap('OSMHeader',field(4,Buffer.from('OsmSchema-V0.6'))))
  assert.throws(()=>extract(file),/not sorted/)
  writeFileSync(file,wrap('OSMHeader',field(4,Buffer.from('OsmSchema-V0.6')),7))
  assert.throws(()=>extract(file),/compression/)
 }finally{rmSync(dir,{recursive:true,force:true})}
})

test('Places keep the OSM street address only when both street and number are known',()=>{
  const [full,partial]=parse({elements:[
    {type:'node',id:1,lat:48.2079,lon:16.3776,tags:{amenity:'cafe',name:'Aida','addr:street':'Wollzeile','addr:housenumber':'28'}},
    {type:'node',id:2,lat:48.2,lon:16.37,tags:{amenity:'cafe',name:'Aida','addr:street':'Wollzeile'}}]})
  assert.equal(full.addr,'Wollzeile 28')
  assert.equal(partial.addr,undefined)
})
