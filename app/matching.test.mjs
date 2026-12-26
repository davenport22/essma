import test from 'node:test'
import assert from 'node:assert/strict'
import {initial,update,Invalid} from './model.mjs'
import {catalogue,replaceCatalogue,walk} from './places.mjs'

// The same public Vienna cafés as app.test.mjs (© OpenStreetMap contributors, ODbL).
replaceCatalogue([
  ['Café Central',48.2103671,16.3653873,'node/319734659'],
  ['Café Museum',48.2014374,16.3676655,'node/13671865604'],
  ['Café Landtmann',48.2115624,16.3614497,'node/339910920'],
  ['Café Prückel',48.2076076,16.3804174,'node/1952352277'],
  ['Café Sperl',48.1998385,16.3611697,'node/317815743'],
  ['Café Hawelka',48.2079556,16.3698053,'node/319735103'],
  ['Café Diglas Wollzeile',48.2086459,16.3752673,'node/839473189'],
  ['Café Schwarzenberg',48.2018516,16.3739176,'node/526684626'],
  ['Café Eiles',48.2093012,16.3548608,'node/244522889'],
  ['Café Ritter',48.1980313,16.3505703,'node/442579134'],
  ['Café Frauenhuber',48.2057270,16.3722936,'node/478887930'],
  ['Figlmüller Wollzeile',48.2094207,16.3748431,'node/1426806930'],
  ['Café Jelinek',48.1951835,16.3493987,'node/1570780361'],
  ['Café Weidinger',48.2043224,16.3365093,'node/1570195661'],
  ['Café Westend',48.1962072,16.3400519,'node/325140051'],
  ['Café Goldegg',48.1896950,16.3761259,'node/1711057804']
].map(([name,lat,lon,osm])=>({name,lat,lon,osm})))

const min=60000, hour=60*min, day=24*hour
const now=Date.parse('2026-12-12T10:00Z')
const loc={lat:48.2085,lon:16.3731}
const profile={action:'profile',name:'Alex',job:'Artist',topics:'Art, tea',gender:'Woman',look:[0,1,2,3,false,true],loc}
const post={action:'post',start:now+hour,end:now+2*hour,place:null}
function setup(t=now){
  const s=initial()
  const run=(id,q={action:'read'},at=t)=>update(s,id,q,at)
  for(const name of ['A','B','C'])run(name,{...profile,name,gender:name==='C'?'Man':'Woman'})
  return {s,run,here:(id,at,where=loc,walk=10)=>run(id,{action:'settings',walk,loc:where},at)}
}

test('Posting and cancelling for months keeps the stored state small; history keeps real meals',()=>{
  const {s,run,here}=setup()
  const met=run('A',{...post,place:5}).plan
  run('B',{action:'join',id:met.id})
  let peak=0,early
  for(let i=0;i<1000;i++){
    const t=now+3*hour+i*2*hour
    here('A',t)
    const {id}=run('A',{...post,start:t+30*min,end:t+90*min},t).plan
    run('A',{action:'cancel',id},t)
    const size=JSON.stringify(s).length
    if(i===100)early=size
    if(i>100)peak=Math.max(peak,size)
    // The meal with B is kept for weeks (feedback, history), past the 48 hours for internal rows.
    if(t-met.end>3*day && t-met.end<3*day+2*hour)assert.equal(run('A',undefined,t).past.id,met.id)
  }
  assert.ok(peak<early*1.5,`state grew from ${early} to ${peak} bytes`)
  assert.ok(!s.meals.some(m=>m.id===met.id))
  assert.equal(s.points.length,0)
})

test('At most 20 posts per account in 24 hours',()=>{
  const {run,here}=setup()
  for(let i=0;i<20;i++){
    const {id}=run('A',{...post,start:post.start+i*min,end:post.end+i*min}).plan
    run('A',{action:'cancel',id})
  }
  assert.throws(()=>run('A',post),e=>e instanceof Invalid && /Too many posts today/.test(e.message))
  // Another person is not affected, and the limit is rolling.
  assert.equal(run('B',post).plan.status,'waiting')
  const later=now+day+min
  here('A',later)
  assert.equal(run('A',{...post,start:later+hour,end:later+2*hour},later).plan.status,'waiting')
})

test('Blocking the same person again adds nothing, and a cancelled meal cannot be used to block',()=>{
  const {s,run}=setup()
  const {id}=run('A',{...post,place:5}).plan
  run('B',{action:'join',id})
  run('B',{action:'block',id},post.end)
  run('B',{action:'block',id},post.end)
  assert.deepEqual(s.blocks,['A/B'])
  const other=setup()
  const seat=other.run('A',{...post,place:5}).plan
  other.run('C',{action:'join',id:seat.id})
  other.run('A',{action:'cancel',id:seat.id})
  assert.throws(()=>other.run('A',{action:'block',id:seat.id}),Invalid)
  assert.deepEqual(other.s.blocks,[])
})

test('An expired suggestion is not offered to the same pair again; the next one starts far enough ahead to answer (R15)',()=>{
  const {run,here}=setup()
  run('A',{...post,pick:true,end:now+4*hour})
  run('B',{...post,end:now+4*hour})
  const t=post.start-15*min
  assert.equal(run('A',undefined,t).plan.status,'waiting')
  // Later, past both searches' start, C posts: the suggestion starts at least 30 minutes away.
  const late=post.start+20*min
  assert.equal(run('A',undefined,late).plan.status,'waiting')
  here('C',late)
  const plan=run('C',{...post,start:late+20*min,end:now+4*hour},late).plan
  assert.equal(plan.status,'proposal')
  assert.ok(plan.start>=late+30*min && plan.start-late<35*min)
  const picked=run('A',undefined,late+10*min).plan
  assert.equal(picked.person.name,'C')
  assert.equal(run('A',{action:'yes',id:plan.id,place:picked.options[0].i},late+10*min).plan.status,'proposal')
  assert.equal(run('C',{action:'yes',id:plan.id},late+14*min).plan.status,'confirmed')
  assert.equal(run('B',undefined,late+14*min).plan.status,'waiting')
})

test('A short window posted 20 minutes ahead can still be matched and confirmed before its cut-off',()=>{
  const short={...post,start:now+20*min,end:now+50*min}
  let {run}=setup()
  run('A',short)
  const {id,start}=run('B',short).plan
  assert.equal(start,short.start)
  run('A',{action:'yes',id},now+4*min)
  assert.equal(run('B',{action:'yes',id},now+4*min).plan.status,'confirmed')
  // Alone, the same search ends 15 minutes before its start.
  ;({run}=setup())
  run('A',short)
  assert.equal(run('A',undefined,now+4*min).plan.status,'waiting')
  assert.equal(run('A',undefined,now+5*min).plan,null)
  assert.throws(()=>run('A',{...short,start:now+15*min,end:now+45*min},now+5*min),/15 minutes/)
})

test('Blocking during a suggestion sends the other person back to searching, never with the blocker',()=>{
  const {s,run}=setup()
  run('A',post)
  const {id}=run('B',post).plan
  run('B',{action:'block',id})
  assert.equal(run('B').plan,null)
  assert.equal(run('A').plan.status,'waiting')
  assert.deepEqual(s.blocks,['A/B'])
  assert.equal(s.points.length,0)
})

test('Declining a near-term suggestion you never accepted gives no point; cancelling after yes does (R23)',()=>{
  const soon={...post,start:now+20*min,end:now+90*min}
  let {s,run}=setup()
  run('A',soon)
  const {id,start}=run('B',soon).plan
  const t=start-25*min
  run('B',{action:'cancel',id},t)
  assert.equal(s.points.length,0)
  assert.equal(run('A',undefined,t).plan.status,'waiting')
  ;({s,run}=setup())
  run('A',soon)
  const second=run('B',soon).plan
  run('A',{action:'yes',id:second.id},second.start-25*min)
  run('A',{action:'cancel',id:second.id},second.start-25*min)
  assert.deepEqual(s.points.map(p=>[p.user,p.why]),[['A','late cancel']])
})

test('"Tomorrow" is the next Vienna calendar day across both clock changes',()=>{
  for(const [at,ok,wrong] of [
    // Saturday 23:30 before the spring change: Sunday is tomorrow, Monday is not.
    ['2027-03-27T22:30Z','2027-03-28T10:00Z','2027-03-29T10:00Z'],
    // Sunday 00:30 on the autumn change: Monday is tomorrow.
    ['2027-10-30T22:30Z','2027-11-01T11:00Z','2027-11-02T11:00Z']
  ]){
    const t=Date.parse(at),{run}=setup(t)
    const start=Date.parse(ok)
    assert.equal(run('A',{...post,start,end:start+hour}).plan.status,'waiting')
    run('A',{action:'cancel',id:run('A').plan.id})
    assert.throws(()=>run('A',{...post,start:Date.parse(wrong),end:Date.parse(wrong)+hour}),/today or tomorrow/)
  }
})

test('A suggestion compares walks without numbers; seats never do',()=>{
  const {run,here}=setup()
  const near={lat:48.208,lon:16.37}, far={lat:48.214,lon:16.37}
  // A only walks 5 minutes, so every option is much closer to A than to B.
  here('A',now,near,5); here('B',now,far,20)
  run('A',{...post,pick:true})
  const {plan}=run('B',post)
  const mine=run('A').plan
  const bucket=d=>Math.abs(d)<=3?'same':d>0?'longer':'shorter'
  for(const v of mine.options){
    const p=catalogue.get(v.i)
    assert.equal(v.guestWalk,bucket(walk(far,p)-walk(near,p)))
  }
  assert.ok(mine.options.length && mine.options.every(v=>v.guestWalk==='longer'))
  assert.ok(plan.options.every(v=>v.guestWalk==='shorter'))
  const seat=setup()
  seat.run('A',{...post,place:5})
  assert.equal(seat.run('B').seats[0].place.guestWalk,undefined)
})

test('Stale locations of everyone are cleared, not only the visitor\'s',()=>{
  const {s,run}=setup()
  run('B',post)
  run('C',undefined,now+31*min)
  assert.equal(s.users.A.loc,undefined)
  assert.equal(s.users.A.locatedAt,undefined)
  assert.ok(s.users.B.loc)
})

test('A guest who cancels a joined seat gives it back to the host; matched plans still cancel',()=>{
  const {s,run,here}=setup()
  const id=run('A',{...post,place:0}).plan.id
  run('B',{action:'join',id})
  run('B',{action:'cancel',id})
  assert.equal(run('B').plan,null)
  const a=run('A')
  assert.equal(a.plan.status,'open')
  assert.equal(a.plan.guestLeft,true)
  assert.deepEqual(a.history.map(x=>x.status),['cancelled'])
  assert.deepEqual(run('B').history.map(x=>[x.status,x.person.name]),[['cancelled','A']])
  assert.equal(s.points.length,0)
  // The guest may come back; the next guest clears the note.
  run('C',{action:'join',id})
  assert.equal(run('A').plan.guestLeft,false)
  // Late: under 30 minutes before start gives the guest a point; the seat still reopens.
  run('C',{action:'cancel',id},now+40*min)
  assert.deepEqual(s.points.map(p=>[p.user,p.why]),[['C','late cancel']])
  assert.equal(run('A',{action:'read'},now+40*min).plan.status,'open')
  // After the start a seat without late joins is cancelled.
  here('B',now+50*min)
  run('B',{action:'join',id},now+50*min)
  run('B',{action:'cancel',id},now+61*min)
  assert.equal(run('A',{action:'read'},now+61*min).plan,null)
  assert.equal(s.meals.find(m=>m.id===id).status,'cancelled')
})
test('Closing a guest account reopens the seat; cancelling a matched plan cancels it',async()=>{
  const {s,run}=setup()
  const id=run('A',{...post,place:0}).plan.id
  run('B',{action:'join',id})
  const {close}=await import('./model.mjs')
  close(s,'B','test',now)
  assert.equal(run('A').plan.status,'open')
  assert.equal(run('C',{action:'join',id}).plan.status,'confirmed')
  const m=setup()
  m.run('A',post); m.run('B',post)
  const plan=m.run('A').plan
  assert.equal(plan.status,'proposal')
  m.run('B',{action:'cancel',id:plan.id})
  assert.equal(m.s.meals.find(x=>x.id===plan.id).status,'cancelled')
})

test('After 3 skips a day, "Not this time" still ends a suggestion instead of failing (R14)',()=>{
  const {s,run}=setup()
  const today=new Date(now).toLocaleDateString('sv-SE',{timeZone:'Europe/Vienna'})
  s.passes.push(...['x','y','z'].map(o=>({by:'A',day:today,pair:'A|'+o})))
  run('A',post);run('B',post)
  const plan=run('A').plan
  assert.equal(plan.status,'proposal')
  run('A',{action:'skip',id:plan.id})
  assert.equal(s.meals.find(m=>m.id===plan.id).status,'cancelled')
  assert.equal(run('B').plan?.status,'waiting')
  assert.equal(run('A').plan,null)
  assert.deepEqual(s.points,[])
})

test('Someone searching sees open tables and can join one; the search ends',()=>{
  const {s,run}=setup()
  run('B',post)
  const search=run('B').plan
  assert.equal(search.status,'waiting')
  const table=run('C',{...post,place:5}).plan
  const seen=run('B')
  assert.ok(seen.seats.some(x=>x.id===table.id))
  assert.equal(run('B',{action:'join',id:table.id}).plan.status,'confirmed')
  assert.equal(s.meals.find(m=>m.id===search.id).status,'cancelled')
  assert.equal(run('C').plan.status,'confirmed')
  // A suggestion or a confirmed plan still blocks joining.
  run('A',{...post,place:6})
  assert.throws(()=>run('B',{action:'join',id:run('A').plan.id}),/unavailable/)
})

test('"Today" and "tomorrow" follow each person\'s own time zone, anywhere in the world',()=>{
 const s=initial(),nyc={lat:40.7306,lon:-73.9866}
 // 10:00 UTC on 12 Dec is 05:00 in New York. 23:00–23:45 New York time on 13 Dec ("tomorrow" there)
 // is 14 Dec in Vienna, so only the phone's own time zone makes it valid.
 const start=Date.parse('2026-12-14T04:00Z'),late={action:'post',start,end:start+45*60000,place:null}
 update(s,'N',{...profile,loc:nyc,tz:'America/New_York'},now)
 assert.equal(s.users.N.tz,'America/New_York')
 update(s,'N',late,now)
 assert.equal(s.meals.filter(m=>m.host==='N').length,1)
 update(s,'V',{...profile,name:'Vera'},now)
 assert.throws(()=>update(s,'V',late,now),/today or tomorrow/)
 // A made-up zone is ignored, the known one stays.
 update(s,'N',{action:'read',tz:'Mars/Olympus'},now)
 assert.equal(s.users.N.tz,'America/New_York')
})

test('A suggestion tells each person whether the other already said yes',()=>{
  const {run}=setup()
  run('A',post)
  const {id}=run('B',post).plan
  assert.equal(run('A').plan.theyAccepted,false)
  run('B',{action:'yes',id})
  const a=run('A').plan
  assert.equal(a.theyAccepted,true)
  assert.equal(a.accepted,false)
  assert.equal(run('B').plan.theyAccepted,false)
})

test('Reporting keeps a reason for the team and blocks like Block; the other person sees nothing',()=>{
  const {s,run}=setup()
  run('A',post)
  const {id}=run('B',post).plan
  assert.throws(()=>run('B',{action:'report',id,code:0}))
  run('B',{action:'report',id,code:3,note:'odd'})
  assert.deepEqual(s.feedback.map(f=>[f.by,f.about,f.code,f.note]),[['B','A',3,'odd']])
  assert.equal(s.blocks.length,1)
  assert.equal(run('A').plan?.status==='proposal',false)
  assert.throws(()=>run('B',{action:'report',id,code:4}))
  assert.equal(s.feedback.length,1)
})
