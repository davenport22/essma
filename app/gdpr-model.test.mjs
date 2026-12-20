import test from 'node:test'
import assert from 'node:assert/strict'
import {initial,update,forget,exportOf,Invalid} from './model.mjs'

const min=60000, hour=60*min, day=24*hour
const now=Date.parse('2026-12-12T10:00Z')
const loc={lat:48.2085,lon:16.3731}
const X='user-x-9f2', B='user-b-41c', C='user-c-77a', D='user-d-03e'
const cafe={name:'Café Central',lat:48.2103671,lon:16.3653873,osm:'node/319734659'}

// X hosts an open seat, has joined B's seat, and is in a matched plan with C. All at once
// only by hand: the app lets a person have one plan, but closure must cope with any state.
function world(){
  const s=initial()
  for(const [id,name,gender] of [[X,'Xena Park','Woman'],[B,'Bea Smith','Woman'],[C,'Cleo','Woman'],[D,'Dan','Man']])
    update(s,id,{action:'profile',name,job:'Artist',topics:'Art',gender,look:[0,1,2,3,false,true],loc},now)
  const later={start:now+2*hour,end:now+3*hour,messages:[]}
  s.meals.push(
    {id:'seat-x',host:X,place:0,status:'open',posted:now,...later},
    {id:'seat-b',host:B,guest:X,place:1,saved:cafe,status:'confirmed',posted:now,...later,messages:[{by:X,code:2,at:now},{by:B,code:1,at:now}]},
    {id:'search-c',host:C,place:null,status:'paired',posted:now,...later},
    {id:'search-x',host:X,place:null,status:'paired',posted:now,...later},
    {id:'plan',host:C,guest:X,picker:X,options:[0],place:null,yes:[C],status:'proposal',sources:['search-c','search-x'],...later},
    {id:'past',host:B,guest:X,place:0,saved:cafe,status:'done',start:now-3*day,end:now-3*day+hour,messages:[{by:X,code:0,at:now-3*day}]},
    {id:'alone',host:X,place:null,status:'expired',start:now-day,end:now-day+hour,messages:[]})
  s.feedback.push({by:X,about:B,id:'past',code:2,note:'Kept staring',at:now-2*day},
    {by:B,about:X,id:'past',code:3,note:'Odd vibe from Xena',at:now-2*day})
  s.points.push({user:X,why:'late cancel',at:now-day})
  s.blocks.push([X,D].sort().join('/'))
  s.passes.push({by:X,day:'2026-12-12',pair:[X,C].sort().join('/')})
  return s
}

test('Deleting an account ends every meal like closure, without points, and leaves no trace of the id',()=>{
  const s=world()
  forget(s,X,now)
  assert.ok(!JSON.stringify(s).includes(X))
  assert.equal(s.users[X],undefined)
  assert.ok(!s.meals.some(m=>m.id==='seat-x' || m.id==='search-x' || m.id==='alone'),'meals with only X are gone')
  const seatB=s.meals.find(m=>m.id==='seat-b')
  assert.equal(seatB.status,'open')
  assert.equal(seatB.guest,undefined)
  assert.deepEqual(seatB.messages,[])
  assert.equal(s.meals.find(m=>m.id==='search-c').status,'waiting')
  const plan=s.meals.find(m=>m.id==='plan')
  assert.equal(plan.status,'cancelled')
  assert.equal(plan.guest,'deleted')
  assert.equal(plan.picker,'deleted')
  assert.deepEqual(s.points,[])
  assert.deepEqual(s.blocks,[])
  assert.deepEqual(s.passes,[])
  // Feedback X gave stays for the review of B, unsigned; feedback about X is gone.
  assert.deepEqual(s.feedback,[{by:'deleted',about:B,id:'past',code:2,note:'Kept staring',at:now-2*day}])
})

test('The partner still sees the shared past meal with a deleted account, and every view works',()=>{
  const s=world()
  forget(s,X,now)
  const b=update(s,B,{action:'read'},now)
  const past=b.history.find(x=>x.id==='past')
  assert.equal(past.person.name,'Deleted account')
  assert.equal(past.person.job,'')
  assert.equal(past.person.look.length,6)
  assert.equal(past.place.name,'Café Central')
  assert.deepEqual(past.messages,[{mine:false,code:0,at:now-3*day}])
  assert.equal(b.history.find(x=>x.status==='cancelled' && x.host).person.name,'Deleted account')
  assert.equal(b.past,null)
  assert.equal(b.plan.id,'seat-b')
  assert.equal(update(s,C,{action:'read'},now).history.find(x=>x.id==='plan').person.name,'Deleted account')
  assert.ok(update(s,D,{action:'read'},now).me)
  // Nobody can rate or block a deleted account.
  assert.throws(()=>update(s,B,{action:'feedback',id:'past',code:1},now),Invalid)
  assert.throws(()=>update(s,B,{action:'block',id:'past'},now),Invalid)
  assert.ok(!JSON.stringify(s).includes(X))
})

test('Deleting twice changes nothing; a later deleted partner removes the shared meal',()=>{
  const s=world()
  forget(s,X,now)
  const once=JSON.stringify(s)
  forget(s,X,now)
  assert.equal(JSON.stringify(s),once)
  forget(s,B,now)
  assert.ok(!s.meals.some(m=>m.id==='past'))
  assert.ok(!JSON.stringify(s).includes(B))
  assert.deepEqual(s.feedback,[])
})

test('The data export holds the person’s own data and other people only by first name',()=>{
  const s=world()
  const e=exportOf(s,X,now)
  const json=JSON.stringify(e)
  for(const id of [B,C,D]) assert.ok(!json.includes(id))
  assert.ok(!json.includes('Odd vibe'),'the reporter’s note stays private')
  assert.ok(!json.includes('Smith'),'first names only')
  assert.deepEqual(JSON.parse(json),e,'plain JSON')
  assert.deepEqual(e.profile,{name:'Xena Park',job:'Artist',topics:'Art',gender:'Woman',sameGender:false,
    look:[0,1,2,3,false,true],walk:10,food:[],diet:'any',closed:null})
  assert.deepEqual(e.location,{lat:48.209,lon:16.373,at:new Date(now).toISOString()})
  const past=e.meals.find(m=>m.id==='past')
  assert.deepEqual(past,{id:'past',role:'guest',status:'done',start:new Date(now-3*day).toISOString(),
    end:new Date(now-3*day+hour).toISOString(),place:'Café Central',with:{name:'Bea'},messages:[{code:0,at:new Date(now-3*day).toISOString()}]})
  assert.deepEqual(e.meals.find(m=>m.id==='seat-b').messages,[{code:2,at:new Date(now).toISOString()}])
  assert.equal(e.meals.find(m=>m.id==='seat-x').with,null)
  assert.deepEqual(e.meals.find(m=>m.id==='plan').with,{name:'Cleo'})
  assert.deepEqual(e.feedbackGiven,[{code:2,note:'Kept staring',at:new Date(now-2*day).toISOString(),meal:'past'}])
  assert.deepEqual(e.reportsAboutYou,[{code:3,at:new Date(now-2*day).toISOString()}])
  assert.deepEqual(e.points,[{reason:'late cancel',at:new Date(now-day).toISOString()}])
  assert.equal(e.blocked,1)
  assert.deepEqual(e.skips,[{day:'2026-12-12'}])
  assert.equal(exportOf(s,'nobody',now),null)
})
