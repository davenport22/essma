import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {handleApi,store,sqliteDb,sessionDays} from './api.mjs'
import {replaceCatalogue} from './places.mjs'

// Public cafés in Vienna from OpenStreetMap (© OpenStreetMap contributors, ODbL), as in app.test.mjs.
replaceCatalogue([
  ['Café Central',48.2103671,16.3653873,'node/319734659'],
  ['Café Museum',48.2014374,16.3676655,'node/13671865604'],
  ['Café Landtmann',48.2115624,16.3614497,'node/339910920'],
  ['Café Prückel',48.2076076,16.3804174,'node/1952352277'],
  ['Café Sperl',48.1998385,16.3611697,'node/317815743'],
  ['Café Hawelka',48.2079556,16.3698053,'node/319735103']
].map(([name,lat,lon,osm])=>({name,lat,lon,osm})))

const now=Date.parse('2026-12-12T10:00Z')
const minute=60000
const profile=name=>({action:'profile',name,job:'Artist',topics:'Art, tea',gender:'Woman',look:[0,1,2,3,false,true],loc:{lat:48.2085,lon:16.3731}})
const sha=async t=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t))).toString('hex')
async function server() {
  const st=store(sqliteDb(new DatabaseSync(':memory:')))
  await st.init()
  const call=(q,token,t=now)=>handleApi(st,JSON.stringify(q),token,{now:t,live:false,iterations:1000})
  const join=async name=>{
    const r=await call({action:'register',username:name,password:name+'-password-123'})
    assert.equal(r.status,200)
    await call(profile(name[0].toUpperCase()+name.slice(1)),r.session)
    return r.session
  }
  return {st,call,join}
}
// Alice hosts a seat, Bob joins it: one confirmed meal they share.
async function sharedMeal() {
  const x=await server()
  const alice=await x.join('alice'), bob=await x.join('bob')
  const {body:{plan}}=await x.call({action:'post',start:now+3600000,end:now+7200000,place:5},alice)
  assert.equal((await x.call({action:'join',id:plan.id},bob)).body.plan.status,'confirmed')
  await x.call({action:'message',id:plan.id,code:0},alice)
  return {...x,alice,bob,plan}
}

test('Export and delete need a session',async()=>{
  const {call}=await server()
  for(const action of ['export','delete-account']) {
    const r=await call({action})
    assert.equal(r.status,401)
    assert.equal(r.body.signedOut,true)
  }
})

test('Export: own account and meal data, no secrets and no other person’s id',async()=>{
  const {st,call,alice,plan}=await sharedMeal()
  const a=await st.account('alice'), b=await st.account('bob')
  await st.addPasskey({id:'key-1',account:a.id,key:'PUBLIC-KEY-BYTES',alg:-7,counter:0,created:now,name:'iPhone · Safari'})
  const r=await call({action:'export'},alice)
  assert.equal(r.status,200)
  const at=new Date(now).toISOString()
  assert.deepEqual(r.body.account,{username:'alice',email:null,created:at,google:false,
    passkeys:[{name:'iPhone · Safari',created:at,used:null}],sessions:1,alertDevices:0})
  assert.equal(r.body.profile.name,'Alice')
  assert.equal(r.body.meals.length,1)
  assert.equal(r.body.meals[0].id,plan.id)
  assert.equal(r.body.meals[0].role,'host')
  assert.deepEqual(r.body.meals[0].with,{name:'Bob'})
  assert.equal(r.body.meals[0].messages.length,1)
  const text=JSON.stringify(r.body)
  for(const secret of [a.hash,a.salt,alice,await sha(alice),b.id,'PUBLIC-KEY-BYTES','"key-1"']) assert.ok(!text.includes(secret),secret)
  assert.doesNotMatch(text,/"(hash|salt|token|key)"/)
})

test('Export: at most 10 an hour per account',async()=>{
  const {call,join}=await server()
  const alice=await join('alice')
  for(let i=0;i<10;i++) assert.equal((await call({action:'export'},alice)).status,200)
  assert.equal((await call({action:'export'},alice)).status,429)
  assert.equal((await call({action:'export'},alice,now+3600000)).status,200)
})

test('Delete: needs a recent sign-in or the password, then everything of the account is gone',async()=>{
  const {st,call,alice,bob}=await sharedMeal()
  const a=await st.account('alice'), later=now+16*minute
  await st.addPasskey({id:'key-1',account:a.id,key:'k',alg:-7,counter:0,created:now,name:'Mac'})
  // A second device's session goes too.
  await st.addSession(await sha('other-device'),a.id,now+sessionDays*24*3600000,now)
  let r=await call({action:'delete-account'},alice,later)
  assert.equal(r.status,400)
  assert.equal(r.body.error,'Your current password is wrong.')
  r=await call({action:'delete-account',current:'not-the-password'},alice,later)
  assert.equal(r.status,400)
  assert.ok(await st.accountById(a.id))

  r=await call({action:'delete-account',current:'alice-password-123'},alice,later)
  assert.equal(r.status,200)
  assert.equal(r.body.deleted,true)
  assert.equal(r.body.signedOut,true)
  assert.equal(r.session,'')
  assert.equal(await st.accountById(a.id),null)
  assert.deepEqual(await st.passkeysOf(a.id),[])
  assert.equal(await st.sessionCount(a.id,later),0)
  assert.equal((await call({action:'read'},alice,later)).body.signedOut,true)
  assert.equal((await call({action:'export'},alice,later)).status,401)
  assert.ok(!(await st.state()).body.includes(a.id))

  // Bob's shared meal still reads, without Alice's id.
  const partner=await call({action:'read'},bob,later)
  assert.equal(partner.status,200)
  assert.equal(partner.body.me.name,'Bob')
  assert.ok(!JSON.stringify(partner.body).includes(a.id))

  // The username is free again.
  const again=await call({action:'register',username:'alice',password:'new-password-456'},undefined,later)
  assert.equal(again.status,200)
  assert.notEqual((await st.account('alice')).id,a.id)
})

test('Delete: within 15 minutes of signing in no password is needed; passkey-only accounts must sign in again',async()=>{
  const {st,call,join}=await server()
  const dana=await join('dana')
  assert.equal((await call({action:'delete-account'},dana,now+14*minute)).body.deleted,true)
  assert.equal(await st.account('dana'),null)

  await st.addAccount({username:'erin',id:'erin-id',created:0})
  await st.addSession(await sha('erin-token'),'erin-id',now-3600000+sessionDays*24*3600000,now)
  const r=await call({action:'delete-account',current:'anything'},'erin-token')
  assert.equal(r.status,400)
  assert.equal(r.body.error,'Sign in again, then delete your account within 15 minutes.')
  assert.ok(await st.account('erin'))
})
