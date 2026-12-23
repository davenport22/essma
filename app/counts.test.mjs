import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {handleApi,store,sqliteDb,sourceOf} from './api.mjs'
import {replaceCatalogue} from './places.mjs'

replaceCatalogue([['Café Central',48.2103671,16.3653873,'node/319734659'],['Café Prückel',48.2076076,16.3804174,'node/1952352277']]
  .map(([name,lat,lon,osm])=>({name,lat,lon,osm})))

const now=Date.parse('2026-12-23T09:00Z')
const profile={action:'profile',name:'Alice',job:'Artist',topics:'Art',gender:'Woman',look:[0,1,2,3,false,true],loc:{lat:48.2085,lon:16.3731}}

test('Link tags: totals per tag and event, nothing about the person',async()=>{
  const st=store(sqliteDb(new DatabaseSync(':memory:')))
  await st.init()
  const call=(q,token,ip='1.1.1.1')=>handleApi(st,JSON.stringify(q),token,{now,live:false,iterations:1000,ip})
  assert.equal(sourceOf('reddit-wien'),'reddit-wien')
  assert.equal(sourceOf('<script>'),'direct')
  assert.equal(sourceOf(undefined),'direct')
  for(let i=0;i<7;i++)await call({action:'visit',src:'reddit-wien'})
  await call({action:'visit',src:'reddit-wien'},undefined,'2.2.2.2')
  const r=await call({action:'register',username:'alice',password:'alice-password-123',src:'reddit-wien'})
  await call({...profile,src:'reddit-wien'},r.session)
  await call({...profile,name:'Alicia',src:'reddit-wien'},r.session)
  assert.equal((await call({action:'post',start:now+3600000,end:now+7200000,place:null,src:'reddit-wien'},r.session)).body.error,undefined)
  const rows=await st.counts()
  const n=e=>rows.find(x=>x.event===e && x.source==='reddit-wien')?.n
  assert.equal(n('visit'),6)   // five per address and hour, plus one from the second address
  assert.equal(n('signup'),1)  // editing the profile again does not count
  assert.equal(n('table'),1)
  assert.deepEqual(Object.keys(rows[0]).sort(),['day','event','n','source'])
  assert.equal(rows[0].day,'2026-12-23')
  assert.equal((await call({action:'stats',key:'x'})).status,403)
})
