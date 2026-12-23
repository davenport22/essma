import {deflateSync} from 'node:zlib'
import test from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {initial,update} from './model.mjs'

import {catalogue,replaceCatalogue,centre} from './places.mjs'
// Public cafés and restaurants in Vienna, taken from OpenStreetMap (© OpenStreetMap contributors, ODbL).
// Looked up with Nominatim on 2026-12-12. The real app imports places from OSM into its own database (R39).
const places=[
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
].map(([name,lat,lon,osm])=>({name,lat,lon,osm}))

replaceCatalogue(places)

const now=Date.parse('2026-12-12T10:00Z')
const profile={action:'profile',name:'Alex',job:'Artist',topics:'Art, tea',
  gender:'Woman',look:[0,1,2,3,false,true],loc:{lat:48.2085,lon:16.3731}}
const post={action:'post',start:now+3600000,end:now+7200000,place:null}
const origin='https://same-table.test'
// True when a reply carries a person's location: any `loc`, or coordinates without a public OSM id.
const personal=x=>JSON.stringify(x,(k,v)=>k==='loc' || (v && typeof v==='object' && ('lat' in v || 'lon' in v) && !v.osm)?'LEAK':v).includes('LEAK')
// Software passkey, built like a phone's: ES256 key, DER signatures, signed client data.
const enc=new TextEncoder()
const b64=b=>Buffer.from(b).toString('base64url')
const der=raw=>{
 const int=b=>{let i=0;while(i<31 && b[i]===0)i++;b=[...b.slice(i)];return b[0]&0x80?[0,...b]:b}
 const r=int(raw.slice(0,32)),s=int(raw.slice(32))
 return Uint8Array.from([0x30,4+r.length+s.length,2,r.length,...r,2,s.length,...s])
}
async function passkey(site=origin){
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
 // The same public key as COSE (kty EC2, ES256, P-256, x, y), as the authenticator puts it in authData.
 const jwk=await crypto.subtle.exportKey('jwk',keys.publicKey)
 const cose=[0xa5,1,2,3,0x26,0x20,1,0x21,0x58,32,...Buffer.from(jwk.x,'base64url'),0x22,0x58,32,...Buffer.from(jwk.y,'base64url')]
 const id=crypto.getRandomValues(new Uint8Array(16))
 const rp=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(new URL(site).hostname)))
 const auth=(flags,counter,extra=[])=>Uint8Array.from([...rp,flags,counter>>>24,counter>>16&255,counter>>8&255,counter&255,...extra])
 const clientData=(type,challenge)=>enc.encode(JSON.stringify({type,challenge,origin:site}))
 const body=r=>r.body??r
 return {
  async signUp(send,username){
   const options=await send({action:'passkey-options',mode:'create',...(username?{username}:{})}),o=body(options)
   if(o.error)return options
   return send({action:'passkey-create',id:b64(id),clientData:b64(clientData('webauthn.create',o.challenge)),
    authData:b64(auth(0x45,0,[...new Uint8Array(16),0,16,...id,...cose])),publicKey:b64(await crypto.subtle.exportKey('spki',keys.publicKey)),alg:-7,name:'iPhone · Safari'})
  },
  async signIn(send,{counter=0,edit=q=>q}={}){
   const o=body(await send({action:'passkey-options',mode:'get'}))
   const data=clientData('webauthn.get',o.challenge),a=auth(0x05,counter)
   const signed=new Uint8Array([...a,...new Uint8Array(await crypto.subtle.digest('SHA-256',data))])
   const raw=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,signed))
   return send(edit({action:'passkey-login',id:b64(id),clientData:b64(data),authData:b64(a),signature:b64(der(raw))}))
  }
 }
}
function setup(){
  const s=initial()
  const run=(id,q={action:'read'},t=now)=>update(s,id,q,t)
  for(const name of ['A','B','C'])run(name,{...profile,name,gender:name==='C'?'Man':'Woman'})
  return run
}

test('The app picks the café and both people must confirm',()=>{
 const run=setup()
 run('A',post)
 const {id,place}=run('B',{...post,pick:true}).plan
 assert.ok(place?.name)
 assert.equal(run('A').plan.pick,false)
 assert.equal(run('B',{action:'yes',id,place:9}).plan.place.name,place.name)
 assert.equal(run('B').plan.status,'proposal')
 assert.equal(run('A',{action:'yes',id}).plan.status,'confirmed')
 assert.throws(()=>run('C',{action:'message',id,code:1}))
 assert.throws(()=>run('A',{action:'message',id,code:9}))
 run('A',{action:'message',id,code:1})
 assert.deepEqual(run('B').plan.messages,[{mine:false,code:1,at:now}])
 run('A',{action:'feedback',id,code:2,note:'private'},post.end)
 assert.ok(!JSON.stringify(run('B',undefined,post.end)).includes('private'))
})
test('Nobody picks by hand, and a skipped pair is not immediately rematched',()=>{
 const run=setup()
 run('A',{...post,pick:true})
 const {id}=run('B',{...post,pick:true}).plan
 assert.ok(!run('A').plan.pick && !run('B').plan.pick)
 run('B',{action:'skip',id})
 assert.equal(run('A').plan.status,'waiting')
 run('C',post)
 assert.equal(run('A').plan.person.name,'C')
})
test('An expired suggestion sends both searches back to waiting, and the picker gets the next one (R15)',()=>{
 const run=setup()
 run('A',{...post,pick:true})
 assert.equal(run('B',post).plan.status,'proposal')
 const t=post.start-900000
 assert.equal(run('A',undefined,t).plan.status,'waiting')
 assert.equal(run('B',undefined,t).plan.status,'waiting')
 run('C',{action:'settings',walk:10,loc:profile.loc},t)
 const next=run('C',{...post,start:post.start+1800000,end:post.end+1800000},t).plan
 assert.equal(next.status,'proposal')
 assert.equal(next.person.name,'A')
 assert.equal(run('B',undefined,t).plan.status,'waiting')
})
test('Gender filter (R4), block in both directions and cancellation',()=>{
 const run=setup()
 const {id}=run('A',{...post,same:true,place:0}).plan
 assert.equal(run('C').seats.length,0)
 assert.throws(()=>run('C',{action:'join',id}))
 assert.equal(run('A').me.same,true)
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
 assert.deepEqual(run('A',{...profile,look:[1,0,0,0,false,false,true]}).me.look,[1,0,0,0,false,false,true])
 assert.throws(()=>run('A',{...profile,look:[1,0,0,0,false,false,'yes']}))
 assert.throws(()=>run('A',{...profile,look:[1,0,0,0,false,false,true,true]}))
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
 assert.deepEqual(await a({action:'read'}),{me:null,signedOut:true,emailLogin:false,googleLogin:false})
 assert.equal((await a(profile)).signedOut,true)
 let n=0
 for(const client of [a,b,c]){await (await passkey('http://127.0.0.1:4173')).signUp(client,'guest'+(n++));await client(profile)}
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
  if(!nodes.has(key))nodes.set(key,{setAttribute(){},showModal(){},close(){},querySelector})
  return nodes.get(key)
 }
 const ctx={document:{querySelector,addEventListener(){}},setInterval(){},alert:assert.fail,
   fetch:async()=>({ok:true,json:async()=>({me:null})})}
 for(const file of ['ui.js','app.js'])runInNewContext(readFileSync(new URL('./public/'+file,import.meta.url),'utf8'),ctx)
 await new Promise(resolve=>setImmediate(resolve))
 const main=querySelector('main')
 assert.match(main.innerHTML,/First name/)
 ctx.PublicKeyCredential=function(){}
 runInNewContext('state={me:null,signedOut:true,emailLogin:false,googleLogin:false};joining=true;render()',ctx)
 assert.match(main.innerHTML,/Join Same Table/)
 assert.match(main.innerHTML,/type="password"/)
 assert.match(main.innerHTML,/>Passkey</)
 assert.doesNotMatch(main.innerHTML,/type="email"|Google/)
 runInNewContext('joinMethod="passkey";render()',ctx)
 assert.match(main.innerHTML,/Create account with passkey/)
 assert.doesNotMatch(main.innerHTML,/type="password"/)
 runInNewContext('joining=false;render()',ctx)
 assert.match(main.innerHTML,/Username or email/)
 assert.match(main.innerHTML,/Sign in with a passkey/)
 assert.doesNotMatch(main.innerHTML,/Forgot password|Continue with Google/)
 runInNewContext('state.emailLogin=true;state.googleLogin=true;render()',ctx)
 assert.match(main.innerHTML,/Forgot password/)
 assert.match(main.innerHTML,/href="\/api\/google"/)
 runInNewContext('joining=true;joinMethod="password";render()',ctx)
 assert.match(main.innerHTML,/type="email"/)
 assert.match(main.innerHTML,/>Google</)
 const run=setup()
 const {id}=run('A',{...post,place:5}).plan
 ctx.snapshot=run('B')
 runInNewContext('state=snapshot;render();editFace()',ctx)
 assert.match(main.innerHTML,/Tables & places nearby/)
 assert.match(main.innerHTML,/Places to eat nearby/)
 // Map links point at the café's coordinates, so a chain opens the right branch.
 assert.match(main.innerHTML,/google\.com\/maps\/search\/[^"/]+\/@\d+\.\d{5},\d+\.\d{5},19z"/)
 // Anywhere in the world: name at the café's coordinates (never a city name glued on), so a chain opens the right branch.
 assert.equal(runInNewContext('mapLink({name:"Aida",addr:"Wollzeile 28",lat:48.2079,lon:16.3776})',ctx),
  'https://www.google.com/maps/search/Aida/@48.20790,16.37760,19z')
 assert.equal(runInNewContext('mapLink({name:"Aida",addr:"Wollzeile 28"})',ctx),
  'https://www.google.com/maps/search/?api=1&query=Aida%2C%20Wollzeile%2028')
 assert.equal(runInNewContext('destination({name:"Aida",lat:48.2079,lon:16.3776})',ctx),'48.20790,16.37760')
 runInNewContext('state.window=[start,end];render()',ctx)
 assert.match(main.innerHTML,/Open here<\/button>/)
 assert.match(main.innerHTML,/Choose from all places nearby →/)
 assert.doesNotMatch(main.innerHTML,/＋ Open a seat|Choose a place/)
 // R4: gender stays editable on the home screen before posting (select revealed by Change).
 assert.match(main.innerHTML,/Your gender: <b>\w+<\/b> · <button class="link" data-action="edit-gender">Change/)
 assert.match(main.innerHTML,/<select id="hostGender" data-action="gender">/)
 assert.match(main.innerHTML,/data-action="find-someone">Find someone · \d\d:\d\d–\d\d:\d\d →/)
 assert.equal(main.innerHTML.match(/class="primary"/g).length,1+(main.innerHTML.match(/>Join →/g)||[]).length)
 assert.match(main.innerHTML,/Only people of my gender/)
 assert.match(main.innerHTML,/Join →/)
 assert.match(querySelector('#preview').innerHTML,/<svg/)
 ctx.snapshot=run('B',{action:'join',id})
 runInNewContext('state=snapshot;page="home";render()',ctx)
 assert.match(main.innerHTML,/Go to my table/)
 assert.doesNotMatch(main.innerHTML,/Join →/)
 runInNewContext('page="plan";render()',ctx)
 assert.match(main.innerHTML,/Table set/)
 assert.match(main.innerHTML,/Look for A</)
 assert.match(main.innerHTML,/maps\/dir\/\?api=1&destination=\d+\.\d{5}%2C\d+\.\d{5}&travelmode=walking/)
 assert.match(main.innerHTML,/Show my avatar/)
})

test('The creator hears when a seat or search ends with nobody, others never do',()=>{
 let run=setup()
 const seat=run('A',{...post,place:5}).plan
 assert.equal(run('A').ended,null)
 const after=run('A',{action:'read'},post.start)
 assert.equal(after.plan,null)
 assert.equal(after.ended.id,seat.id)
 assert.equal(after.ended.place.i,5)
 assert.equal(run('B',{action:'read'},post.start).ended,null)
 assert.throws(()=>run('B',{action:'dismiss',id:seat.id},post.start))
 assert.equal(run('A',{action:'read'},post.end+12*3600000).ended,null)
 run('A',{action:'dismiss',id:seat.id},post.start)
 assert.equal(run('A',{action:'read'},post.start).ended,null)
 // A search with nobody free ends 15 minutes before its start, or once replies and a 30-minute meal no longer fit; a new plan hides the note.
 run=setup()
 run('C',post)
 assert.equal(run('C',{action:'read'},post.end-61*60000).plan.status,'waiting')
 const searched=run('C',{action:'read'},post.end-60*60000)
 assert.equal(searched.plan,null)
 assert.equal(searched.ended.place,null)
 assert.equal(searched.me.located,false)
 run('C',{action:'settings',walk:10,loc:profile.loc},post.start)
 assert.equal(run('C',{...post,start:post.start+3600000,end:post.end+3600000,place:5},post.start).ended,null)
 // A meal that happened is not "nobody joined".
 run=setup()
 const {id}=run('A',{...post,place:5}).plan
 run('B',{action:'join',id})
 assert.equal(run('A',{action:'read'},post.end).ended,null)
})
test('History lists meals, your empty seats and cancellations, never internal steps or blocked people',()=>{
 const run=setup()
 const met=run('A',{...post,place:5}).plan
 run('B',{action:'join',id:met.id})
 let h=run('A',{action:'read'},post.end).history
 assert.deepEqual(h.map(x=>[x.status,x.person?.name]),[['done','B']])
 // Next day: an empty seat that runs out, then a seat cancelled by its host.
 const later={start:post.start+86400000,end:post.end+86400000}
 run('A',{action:'settings',walk:10,loc:profile.loc},post.end)
 run('A',{...post,...later,place:5},post.end)
 run('A',{action:'settings',walk:10,loc:profile.loc},later.start)
 h=run('A',{action:'read'},later.start).history
 assert.deepEqual(h.map(x=>x.status),['expired','done'])
 const gone=run('A',{...post,start:later.start+3600000,end:later.end+3600000,place:5},later.start).plan
 run('A',{action:'cancel',id:gone.id},later.start)
 h=run('A',{action:'read'},later.start).history
 assert.deepEqual(h.map(x=>x.status),['cancelled','expired','done'])
 // B sees the meal but not A's own empty or cancelled seats; after blocking, the meal goes too.
 assert.deepEqual(run('B',{action:'read'},later.start).history.map(x=>x.status),['done'])
 run('B',{action:'block',id:met.id},later.start)
 assert.deepEqual(run('B',{action:'read'},later.start).history,[])
 assert.deepEqual(run('A',{action:'read'},later.start).history.map(x=>x.status),['cancelled','expired'])
 // Searches that were paired into a suggestion never show up on their own.
 const run2=setup()
 run2('A',post); run2('C',{...post,place:null})
 const s=run2('A').plan
 assert.equal(s?.status,'proposal')
 assert.deepEqual(run2('A').history,[])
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
 assert.ok(!personal(seen))
 assert.ok(personal({me:{loc:{lat:48.205,lon:16.36}}}) && personal({person:{lat:48.205,lon:16.36}}))
 // Any real place on earth is fine (Berlin); impossible coordinates are refused.
 run('B',{action:'settings',walk:10,loc:{lat:52.5,lon:13.4}})
 assert.throws(()=>run('B',{action:'settings',walk:10,loc:{lat:95,lon:13.4}}))
 assert.throws(()=>run('B',{action:'settings',walk:10,loc:{lat:52.5,lon:200}}))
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
  for(const name of ['A','B'])run(name,{action:'settings',walk:10,loc:profile.loc},t)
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
  assert.equal(plan.place.guestWalk,'same')
  assert.ok(!personal(plan))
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
 const {block,head,field,cat,packed,num}=pbfFixture()
 const nodes=block(field(2,cat(packed(1,[2,2,2,2]),packed(8,[964000000,200,0,0]),
   packed(9,[326000000,0,200,0]),packed(10,[1,2,3,4,5,6,0,0,0,1,2,3,4,7,8,0]))))
 const ways=block(field(3,cat(num(1,99),packed(2,[1,3]),packed(3,[2,4]),packed(8,[2,2,2,3]))))
 const dir=mkdtempSync(join(tmpdir(),'venues-test-'))
 try{
  const file=join(dir,'test.pbf')
  writeFileSync(file,cat(head(),nodes,ways))
  const found=extract(file)
  assert.deepEqual(found.map(p=>p.osm),['node/1','way/99'])
  assert.equal(found[0].hours,'24/7')
  assert.ok(Math.abs(found[1].lat-48.20000667)<0.000001)
  writeFileSync(file,cat(head(),nodes.subarray(0,-1)))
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
 function wrap(type,raw){
  const blob=cat(num(2,raw.length),field(3,deflateSync(raw)))
  const header=cat(field(1,Buffer.from(type)),num(3,blob.length))
  const length=Buffer.alloc(4)
  length.writeUInt32BE(header.length)
  return cat(length,header,blob)
 }
 const head=(sorted=true)=>wrap('OSMHeader',cat(field(4,Buffer.from('OsmSchema-V0.6')),field(4,Buffer.from('DenseNodes')),
  ...(sorted?[field(5,Buffer.from('Sort.Type_then_ID'))]:[])))
 function block(group){
  const strings=['','amenity','cafe','name','Cafe','opening_hours','24/7','access','private']
  const table=cat(...strings.map(s=>field(1,Buffer.from(s))))
  return wrap('OSMData',cat(field(1,table),field(2,group)))
 }
 return {block,head,field,cat,packed,num}
}

test('Build makes the API site and the browser demo without any map download',async()=>{
 const {mkdtempSync,readFileSync,existsSync,rmSync}=await import('node:fs')
 const {tmpdir}=await import('node:os')
 const {join}=await import('node:path')
 const {execFileSync}=await import('node:child_process')
 const dir=mkdtempSync(join(tmpdir(),'table-build-'))
 try{
  const script=new URL('./build-static.mjs',import.meta.url).pathname
  execFileSync(process.execPath,[script,join(dir,'api')],{env:{...process.env,HTTPS_PROXY:'http://0.0.0.0:9'}})
  execFileSync(process.execPath,[script,join(dir,'demo'),'--demo'],{env:{...process.env,HTTPS_PROXY:'http://0.0.0.0:9'}})
  assert.ok(!readFileSync(join(dir,'api/index.html'),'utf8').includes('local.js'))
  assert.ok(!existsSync(join(dir,'api/model.mjs')))
  assert.ok(readFileSync(join(dir,'demo/index.html'),'utf8').includes('local.js'))
  assert.ok(existsSync(join(dir,'demo/live-places.mjs')))
 }finally{rmSync(dir,{recursive:true,force:true})}
})
async function accounts(mail=null){
 const {DatabaseSync}=await import('node:sqlite')
 const {handleApi,store,sqliteDb}=await import('./api.mjs')
 const db=new DatabaseSync(':memory:')
 const st=store(sqliteDb(db))
 await st.init()
 const call=(q,token,t=now)=>handleApi(st,JSON.stringify(q),token,{now:t,live:false,origin,mail,iterations:1000})
 return {db,st,call}
}
// Account info with the passkey list reduced to a count, for comparisons.
const summary=a=>({...a,passkeys:a.passkeys.length})
test('Passkeys: sign up without a password, sign in, refuse replays, forgeries and cloned keys',async()=>{
 const {st,call}=await accounts()
 const phone=await passkey()
 assert.deepEqual((await call({action:'read'})).body,{me:null,signedOut:true,emailLogin:false,googleLogin:false})
 assert.equal((await phone.signUp(call,'a')).status,400)
 const made=await phone.signUp(call,'Alex')
 assert.equal(made.status,200)
 assert.match(made.session,/^[a-f0-9]{64}$/)
 assert.equal(made.body.me,null)
 assert.equal((await (await passkey()).signUp(call,'alex')).body.error,'This username is taken.')
 assert.equal((await call(profile,made.session)).body.me.name,'Alex')
 assert.deepEqual(summary((await call({action:'account'},made.session)).body.account),
  {username:'alex',email:null,passkeys:1,password:false,google:false,emailLogin:false})
 const [key]=(await call({action:'account'},made.session)).body.account.passkeys
 assert.equal(key.name,'iPhone · Safari')
 assert.equal(key.created,now)
 // The only way in cannot be removed; with a second passkey it can.
 assert.match((await call({action:'passkey-remove',id:key.id},made.session)).body.error,/only way to sign in/)
 const spare=await passkey()
 assert.equal((await spare.signUp(q=>call(q,made.session))).status,200)
 assert.equal((await call({action:'passkey-remove',id:key.id},made.session)).status,200)
 assert.equal((await call({action:'account'},made.session)).body.account.passkeys.length,1)
 assert.equal((await phone.signIn(call)).body.error,'This passkey is not registered with Same Table.')
 assert.equal((await spare.signIn(call)).status,200)
 const [kept]=(await call({action:'account'},made.session)).body.account.passkeys
 const other=await (await passkey()).signUp(call,'otherperson')
 assert.equal((await call({action:'passkey-remove',id:kept.id},other.session)).body.error,'This passkey is not on your account.')
 assert.ok(!(await st.session(made.session)))
 assert.equal((await call({action:'login',username:'alex',password:''})).body.error,'Wrong username or password.')

 const again=await spare.signIn(call)
 assert.equal(again.body.me.name,'Alex')
 assert.match(again.session,/^[a-f0-9]{64}$/)
 // The same signed answer cannot be used twice.
 let sent
 await spare.signIn(call,{edit:q=>sent=q})
 assert.equal((await call(sent)).body.error,'Passkey request expired. Try again.')
 const forged=await spare.signIn(call,{edit:q=>({...q,signature:b64(der(new Uint8Array(64).fill(7)))})})
 assert.equal(forged.body.error,'Passkey check failed. Try again.')
 const evil=Buffer.from(JSON.stringify({type:'webauthn.get',challenge:'x',origin:'https://evil.example'})).toString('base64url')
 assert.equal((await spare.signIn(call,{edit:q=>({...q,clientData:evil})})).status,400)
 assert.equal((await (await passkey('https://evil.example')).signIn(call)).status,400)
 assert.equal((await (await passkey()).signIn(call)).body.error,'This passkey is not registered with Same Table.')
 // A key that counts must keep counting up.
 assert.equal((await spare.signIn(call,{counter:5})).status,200)
 assert.equal((await spare.signIn(call,{counter:3})).body.error,'Passkey check failed. Try again.')
 assert.equal((await spare.signIn(call,{counter:0})).status,400)

 assert.equal((await call({action:'logout'},again.session)).session,'')
 assert.equal((await call({action:'read'},again.session)).body.signedOut,true)
 assert.equal((await call({action:'post',...post},again.session)).status,401)
 assert.equal((await call({action:'read'},made.session,now+181*86400000)).body.signedOut,true)
})
test('Passwords: sign up, sign in, change with the current password or a fresh sign-in',async()=>{
 const {call}=await accounts()
 assert.equal((await call({action:'register',username:'sam',password:'too short'})).body.error,'Choose a password with at least 12 characters.')
 const made=await call({action:'register',username:'Sam',password:'a long passphrase'})
 assert.match(made.session,/^[a-f0-9]{64}$/)
 assert.equal((await call({action:'register',username:'sam',password:'another passphrase'})).body.error,'This username is taken.')
 assert.equal((await call({action:'login',username:'SAM',password:'a long passphrase'})).status,200)
 // Within 15 minutes of signing in, no current password is needed.
 assert.equal((await call({action:'set-password',password:'second passphrase'},made.session,now+10*60000)).status,200)
 const later=now+20*60000
 assert.equal((await call({action:'set-password',password:'third passphrase'},made.session,later)).body.error,'Your current password is wrong.')
 assert.equal((await call({action:'set-password',current:'second passphrase',password:'third passphrase'},made.session,later)).status,200)
 assert.equal((await call({action:'login',username:'sam',password:'second passphrase'},undefined,later)).status,400)
 assert.equal((await call({action:'login',username:'sam',password:'third passphrase'},undefined,later)).status,200)
 // A passkey-only account can add a password only right after signing in.
 const phone=await passkey()
 const {session}=await phone.signUp(call,'kim')
 assert.match((await call({action:'set-password',password:'kim passphrase'},session,later)).body.error,/Sign in again/)
 assert.equal((await call({action:'set-password',password:'kim passphrase'},session)).status,200)
 assert.equal((await call({action:'login',username:'kim',password:'kim passphrase'})).status,200)
 assert.equal((await call({action:'register',username:'eve',password:'a long passphrase'},undefined)).status,200)
 const {call:mailCall}=await accounts(async()=>{})
 assert.equal((await mailCall({action:'register',username:'eve',password:'a long passphrase'})).body.error,'Confirm your email first.')
})
test('Older password accounts: username or email, lockout, passkey added alongside',async()=>{
 const {db,call}=await accounts()
 const key=await crypto.subtle.importKey('raw',enc.encode('long enough'),'PBKDF2',false,['deriveBits'])
 const hash=Buffer.from(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode('salt'),iterations:1000},key,256)).toString('hex')
 db.prepare("INSERT INTO accounts (username,id,salt,hash,iterations,created,email) VALUES ('alex','old','salt',?,1000,0,'alex@example.com')").run(hash)
 assert.equal((await call({action:'login',username:'Alex',password:'long enough'})).status,200)
 const byEmail=await call({action:'login',username:'ALEX@example.com',password:'long enough'})
 assert.equal(byEmail.status,200)
 for(let i=0;i<10;i++)assert.equal((await call({action:'login',username:'alex',password:'wrong pass'})).status,400)
 assert.match((await call({action:'login',username:'ALEX',password:'long enough'})).body.error,/15 minutes/)
 assert.equal((await call({action:'login',username:'alex',password:'long enough'},undefined,now+16*60000)).status,200)
 assert.equal((await call({action:'login',username:'nobody',password:'long enough'})).body.error,'Wrong username or password.')
 assert.equal((await call({action:'account'},byEmail.session)).body.account.password,true)
 const phone=await passkey()
 assert.equal((await phone.signUp(call)).status,400)
 const kept=await phone.signUp(q=>call(q,byEmail.session))
 assert.equal(kept.status,200)
 assert.equal(kept.session,undefined)
 assert.deepEqual(summary((await call({action:'account'},byEmail.session)).body.account),
  {username:'alex',email:'alex@example.com',passkeys:1,password:true,google:false,emailLogin:false})
 assert.equal((await call({action:'login',username:'alex',password:'long enough'},undefined,now+16*60000)).status,200)
 assert.equal((await phone.signIn(call)).status,200)
 // With a password left, the only passkey can go.
 const [only]=(await call({action:'account'},byEmail.session)).body.account.passkeys
 assert.equal((await call({action:'passkey-remove',id:only.id},byEmail.session)).status,200)
 assert.equal((await call({action:'account'},byEmail.session)).body.account.passkeys.length,0)
})
test('Google sign-in: PKCE, state check, new account, linked by a confirmed email only',async()=>{
 const {db,st,call}=await accounts()
 const {googleRoute}=await import('./api.mjs')
 const google={id:'client.apps.googleusercontent.com',secret:'client secret'}
 const route=(url,cookie,get)=>googleRoute(st,new URL(origin+url),cookie,{origin,google,now,get})
 assert.match((await googleRoute(st,new URL(origin+'/api/google'),undefined,{origin,google:null,now})).location,/^\/\?error=/)
 const start=await route('/api/google')
 const auth=new URL(start.location),[state,verifier]=start.state.split('.')
 assert.equal(auth.origin,'https://accounts.google.com')
 assert.equal(auth.searchParams.get('redirect_uri'),origin+'/api/google')
 assert.equal(auth.searchParams.get('state'),state)
 assert.equal(auth.searchParams.get('code_challenge'),b64(await crypto.subtle.digest('SHA-256',enc.encode(verifier))))
 assert.equal(auth.searchParams.has('client_secret'),false)
 let claims,sent
 const get=async(url,init)=>{
  assert.equal(url,'https://oauth2.googleapis.com/token')
  sent=Object.fromEntries(init.body)
  return {ok:true,json:async()=>({id_token:'e30.'+b64(enc.encode(JSON.stringify(claims)))+'.sig'})}
 }
 const back=s=>route('/api/google?code=c0de&state='+s,start.state,get)
 const who=async out=>summary((await call({action:'account'},out.session)).body.account)
 claims={iss:'https://accounts.google.com',aud:google.id,sub:'111',email:'Dana@gmail.com',email_verified:true,exp:now/1000+600}
 assert.match((await back('wrong')).location,/expired/)
 assert.match((await route('/api/google?code=c0de&state='+state,undefined,get)).location,/expired/)
 assert.match((await route('/api/google?error=access_denied&state='+state,start.state,get)).location,/cancelled/)
 const first=await back(state)
 assert.equal(first.location,'/')
 assert.equal(sent.code_verifier,verifier)
 assert.equal(sent.client_secret,'client secret')
 assert.deepEqual(await who(first),{username:'dana',email:'dana@gmail.com',passkeys:0,password:false,google:true,emailLogin:false})
 assert.equal((await who(await back(state))).username,'dana')
 for(const bad of [{aud:'other'},{iss:'https://evil.example'},{exp:now/1000-1}]){
  claims={...claims,...bad}
  assert.match((await back(state)).location,/failed/)
  claims={iss:'https://accounts.google.com',aud:google.id,sub:'111',email:'Dana@gmail.com',email_verified:true,exp:now/1000+600}
 }
 db.prepare("INSERT INTO accounts (username,id,salt,hash,iterations,created,email) VALUES ('sam','sam','','',0,0,'sam@example.com')").run()
 claims={...claims,sub:'333',email:'sam@example.com',email_verified:false}
 assert.deepEqual(await who(await back(state)),{username:'diner',email:null,passkeys:0,password:false,google:true,emailLogin:false})
 claims={...claims,sub:'222',email_verified:true}
 assert.equal((await who(await back(state))).username,'sam')
})
test('Email codes confirm the address, sign in on a new phone and never reveal who has an account',async()=>{
 let mails=[],down=false
 const {call}=await accounts(async(to,subject,text)=>{
  if(down)throw Error('Could not send the email. Try again in a minute.')
  mails.push({to,subject,code:text.match(/\b\d{6}\b/)?.[0]})
 })
 const last=()=>mails.at(-1)
 assert.equal((await call({action:'read'})).body.emailLogin,true)
 assert.equal((await (await passkey()).signUp(call,'dana')).body.error,'Confirm your email first.')
 assert.equal((await call({action:'email-code',email:'not an email',username:'dana'})).status,400)
 assert.deepEqual((await call({action:'email-code',email:' Dana@Example.com',username:'Dana'})).body,{sent:true})
 assert.equal(last().to,'dana@example.com')
 assert.match(last().subject,/Confirm/)
 assert.match((await call({action:'email-code',email:'dana@example.com',username:'dana'})).body.error,/Wait a minute/)
 assert.equal((await call({action:'email-verify',email:'dana@example.com',code:'000000'===last().code?'111111':'000000'})).body.error,'Wrong or expired code.')
 const made=await call({action:'email-verify',email:'dana@example.com',code:last().code})
 assert.match(made.session,/^[a-f0-9]{64}$/)
 assert.deepEqual(summary((await call({action:'account'},made.session)).body.account),
  {username:'dana',email:'dana@example.com',passkeys:0,password:false,google:false,emailLogin:true})
 // With a password: checked before the mail goes out, saved once the code is confirmed.
 assert.equal((await call({action:'email-code',email:'lee@example.com',username:'lee',password:'short'})).status,400)
 await call({action:'email-code',email:'lee@example.com',username:'lee',password:'a long passphrase'})
 await call({action:'email-verify',email:'lee@example.com',code:last().code})
 assert.equal((await call({action:'login',username:'lee@example.com',password:'a long passphrase'})).status,200)
 assert.equal((await call({action:'email-verify',email:'dana@example.com',code:last().code})).status,400)

 // Signing up again with a taken address quietly sends a sign-in code instead.
 const later=now+2*60000
 assert.deepEqual((await call({action:'email-code',email:'dana@example.com',username:'other'},undefined,later)).body,{sent:true})
 assert.match(last().subject,/sign-in/)
 const back=await call({action:'email-verify',email:'dana@example.com',code:last().code},undefined,later)
 assert.equal((await call({action:'account'},back.session,later)).body.account.username,'dana')
 // Unknown address: same answer, but no mail and nothing to confirm.
 const before=mails.length
 assert.deepEqual((await call({action:'email-code',email:'nobody@example.com'},undefined,later)).body,{sent:true})
 assert.equal(mails.length,before)
 // Five wrong guesses end the code; an old code expires after 10 minutes.
 const t=now+4*60000
 await call({action:'email-code',email:'dana@example.com'},undefined,t)
 const code=last().code
 for(let i=0;i<5;i++)await call({action:'email-verify',email:'dana@example.com',code:code==='123456'?'654321':'123456'},undefined,t)
 assert.equal((await call({action:'email-verify',email:'dana@example.com',code},undefined,t)).status,400)
 await call({action:'email-code',email:'dana@example.com'},undefined,t+2*60000)
 assert.equal((await call({action:'email-verify',email:'dana@example.com',code:last().code},undefined,t+13*60000)).status,400)

 // Changing the email needs a recent sign-in; someone else's address gets the usual answer and no mail.
 const phone=await passkey()
 const p=await phone.signUp(q=>call(q,made.session))
 assert.equal(p.status,200)
 const u=t+20*60000
 assert.equal((await call({action:'email-code',email:'dana@example.com'},made.session,u)).body.error,'This is already your email.')
 assert.equal((await call({action:'email-code',email:'new@example.com'},made.session,u)).body.error,'Sign in again, then change your email within 15 minutes.')
 const fresh=(await phone.signIn(q=>call(q,undefined,u))).session
 const sent=mails.length
 assert.deepEqual((await call({action:'email-code',email:'lee@example.com'},fresh,u)).body,{sent:true})
 assert.equal(mails.length,sent)
 // A failing mail service looks the same as a sent mail.
 down=true
 assert.deepEqual((await call({action:'email-code',email:'new@example.com'},fresh,u)).body,{sent:true})
 assert.equal(mails.length,sent)
 down=false
 assert.deepEqual((await call({action:'email-code',email:'new@example.com'},fresh,u+60000)).body,{sent:true})
 assert.equal((await call({action:'email-verify',email:'new@example.com',code:last().code},fresh,u+60000)).status,200)
 assert.equal(last().to,'dana@example.com')
 assert.match(last().subject,/changed/)
})
test('Cloudflare function with D1: sign up, open a seat, one concurrent join wins',async()=>{
 const {DatabaseSync}=await import('node:sqlite')
 const {onRequestPost}=await import('../functions/api.js')
 const db=new DatabaseSync(':memory:')
 // Minimal stand-in for Cloudflare D1 on top of SQLite.
 const D1={prepare:sql=>({bind:(...p)=>({
  first:async()=>db.prepare(sql).get(...p)??null,
  run:async()=>({meta:{changes:Number(db.prepare(sql).run(...p).changes)}})})})}
 const env={DB:D1,LIVE_PLACES:'0'}
 function phone(){
  let cookie=''
  return async data=>{
   const request=new Request('https://same-table.pages.dev/api',{method:'POST',body:JSON.stringify(data),
    headers:{Origin:'https://same-table.pages.dev','Content-Type':'application/json',Cookie:cookie}})
   const res=await onRequestPost({request,env,waitUntil(){}})
   const set=res.headers.get('Set-Cookie')
   if(set){assert.match(set,/HttpOnly; Secure/);cookie=set.split(';')[0]}
   return res.json()
  }
 }
 const bad=await onRequestPost({request:new Request('https://same-table.pages.dev/api',{method:'POST',body:'{}',
  headers:{Origin:'https://evil.example','Content-Type':'application/json'}}),env,waitUntil(){}})
 assert.equal(bad.status,403)
 const [a,b,c]=[phone(),phone(),phone()]
 let n=0
 for(const p of [a,b,c]){await (await passkey('https://same-table.pages.dev')).signUp(p,'cf'+(n++));await p(profile)}
 const start=Date.parse(new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Vienna'})+'T12:00Z')+86400000
 const {plan}=await a({...post,start,end:start+3600000,place:5})
 const answers=await Promise.all([b({action:'join',id:plan.id}),c({action:'join',id:plan.id})])
 assert.equal(answers.filter(x=>x.plan?.status==='confirmed').length,1)
 assert.equal(answers.filter(x=>x.error).length,1)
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
test('Live places: when Overpass and Nominatim fail, known places stay and we wait',async()=>{
 const {fetchMissing}=await import('./live-places.mjs')
 let calls=0
 const down=async()=>{calls++;return {ok:false}}
 const s=initial(), far={lat:48.30,lon:16.50}, quick=async()=>{}
 assert.deepEqual(await fetchMissing(s,far,down,now,quick),[])
 // Overpass twice, then Nominatim for cafés, restaurants and fast food.
 assert.equal(calls,5)
 assert.deepEqual(await fetchMissing(s,far,down,now+60000,quick),[])
 assert.equal(calls,5)
})
test('Team review needs the key, lists reports and points, and closes an account',async()=>{
 const {DatabaseSync}=await import('node:sqlite')
 const {handleApi,store,sqliteDb}=await import('./api.mjs')
 const st=store(sqliteDb(new DatabaseSync(':memory:')))
 await st.init()
 const reviewKey='k'.repeat(32)
 const call=(q,token,t=now)=>handleApi(st,JSON.stringify(q),token,{now:t,live:false,origin,reviewKey})
 const a=(await (await passkey()).signUp(call,'host')).session
 const b=(await (await passkey()).signUp(call,'guest')).session
 await call({...profile,name:'Host'},a); await call({...profile,name:'Guest'},b)
 const {plan}=(await call({...post,place:5},a)).body
 await call({action:'join',id:plan.id},b)
 await call({action:'feedback',id:plan.id,code:1,note:'never came'},a,post.end)
 assert.equal((await call({action:'review',key:'wrong'})).status,403)
 assert.equal((await handleApi(st,JSON.stringify({action:'review',key:''}),undefined,{now,live:false})).status,403)
 const {people}=(await call({action:'review',key:reviewKey},undefined,post.end)).body
 assert.equal(people.length,1)
 assert.equal(people[0].name,'Guest')
 assert.equal(people[0].reports[0].note,'never came')
 assert.equal(people[0].points.length,1)
 const after=(await call({action:'review-close',key:reviewKey,id:people[0].id},undefined,post.end)).body
 assert.equal(after.people[0].closed.why,'operator')
 // Closing signs the person out everywhere.
 assert.equal((await call({action:'read'},b,post.end)).body.signedOut,true)
})

test('Live places: Nominatim fills in when Overpass is busy, without marking tiles complete',async()=>{
 const {fetchMissing,nominatim,memoryGate}=await import('./live-places.mjs')
 const {learnPlaces}=await import('./model.mjs')
 const urls=[]
 const get=async url=>{
  urls.push(url)
  if(!url.startsWith(nominatim))return {ok:false}
  const cafe=url.includes('amenity=cafe')
  return {ok:true,json:async()=>[{osm_type:'node',osm_id:cafe?501:502,lat:'48.1501',lon:'16.2501',name:cafe?'Ecke Café':'Ecke Wirt',type:cafe?'cafe':'restaurant',
   extratags:cafe?{opening_hours:'Mo-Su 07:00-22:00'}:null}]}
 }
 const s=initial(), here={lat:48.15,lon:16.25}
 const found=await fetchMissing(s,here,get,now,async()=>{},undefined,undefined,memoryGate())
 assert.equal(urls.filter(u=>u.startsWith(nominatim)).length,3) // cafés, restaurants, fast food
 assert.ok(!urls.some(u=>u.includes('48.15,')||u.includes('16.25,')))
 learnPlaces(s,found,now)
 assert.equal(Object.keys(s.venues).length,2)
 // fallback tiles are searched again after an hour, not a week
 const {missingTiles}=await import('./live-places.mjs')
 assert.equal(missingTiles(s,here,now+59*60000).length,0)
 assert.ok(missingTiles(s,here,now+3600000).length>0)
})
test('Without a real location nothing is near: no seats, no cafés, no posting',()=>{
 const s=initial(),run=(id,q={action:'read'},t=now)=>update(s,id,q,t)
 run('A',{...profile,name:'A'})
 run('A',{...post,place:5})
 const {loc,...noLocation}=profile
 const view=run('N',{...noLocation,name:'Nora'})
 assert.equal(view.me.located,false)
 assert.equal(view.seats.length,0)
 assert.equal(view.nearby.length,0)
 assert.throws(()=>run('N',{...post,place:5}),/location/)
 assert.throws(()=>run('N',{action:'settings',walk:10,loc:null}))
 const after=run('N',{action:'settings',walk:10,loc:{lat:48.2084,lon:16.3730}})
 assert.equal(after.me.located,true)
 assert.equal(after.seats.length,1)
})
test('Host gender is editable before posting',()=>{
 const run=setup()
 assert.throws(()=>run('A',{action:'settings',walk:10,gender:'invalid'}))
 run('A',{action:'settings',walk:10,gender:'Man'})
 run('A',{...post,place:5,same:true})
 assert.equal(run('C').seats.length,1)
 assert.equal(run('B').seats.length,0)
 assert.throws(()=>run('A',{action:'settings',walk:10,gender:'Woman'}))
})
test('Concurrent GPS and centre lookups both finish without a default location',async()=>{
 const {fetchMissing,lookFor,mapStatus,memoryGate}=await import('./live-places.mjs')
 const gate=memoryGate()
 const centre=profile.loc,loc={lat:48.15,lon:16.29},s=initial()
 let calls=0
 const get=async()=>{calls++;return {ok:true,json:async()=>({elements:[]})}}
 const [a,b]=await Promise.all([centre,loc].map(p=>fetchMissing(s,p,get,now)))
 assert.ok(a.length && b.length)
 assert.equal(calls,2)
 assert.equal(lookFor(initial(),'A',{action:'read'}),null)
 const bad=async()=>({ok:true,json:async()=>({remark:'timeout',elements:[]})})
 assert.deepEqual(await fetchMissing(s,loc,bad,now,async()=>{},undefined,undefined,gate),[])
 assert.equal(await mapStatus(s,loc,now,gate),'unavailable')
 assert.equal(await mapStatus(s,centre,now,gate),'loading')
})
test('Live API ignores fixtures, asks for coordinates, and shares only real venue seats across sessions',async()=>{
 const {DatabaseSync}=await import('node:sqlite')
 const {handleApi,store,sqliteDb}=await import('./api.mjs')
 const {venueId}=await import('./places.mjs')
 const db=new DatabaseSync(':memory:')
 const st=store(sqliteDb(db))
 await st.init()
 const calls=[],jobs=[]
 const get=async(url,options)=>{
  calls.push(options.body.get('data'))
  return {ok:true,json:async()=>({elements:[
   {type:'node',id:729081,lat:48.2091,lon:16.3732,tags:{name:'Real response',amenity:'cafe'}},
   {type:'node',id:729082,lat:48.2551,lon:16.4101,tags:{name:'Outside',amenity:'restaurant'}}
  ]})}
 }
 const call=async(q,token,t=now)=>handleApi(st,JSON.stringify(q),token,{now:t,origin,live:true,get,background:p=>jobs.push(p)})
 const q={action:'nearby',loc:profile.loc,walk:10,from:post.start,to:post.end}
 assert.equal((await call({action:'nearby'})).status,400)
 assert.equal(calls.length,0)
 // A new area is loaded before the first answer, so places show straight away.
 const first=(await call(q)).body
 assert.equal(first.mapStatus,'ready')
 assert.deepEqual(first.nearby.map(p=>p.name),['Real response'])
 await Promise.all(jobs)
 assert.match(calls[0],/out tags center/)
 assert.doesNotMatch(calls[0],/48\.2085|16\.3731/)
 const next=(await call(q)).body
 assert.equal(next.mapStatus,'ready')
 assert.deepEqual(next.nearby.map(p=>p.name),['Real response'])
 assert.deepEqual(Object.keys(next).sort(),['mapStatus','nearby'])
 assert.equal(await st.state(),null)
 const id=venueId({name:'Real response',osm:'node/729081',...profile.loc})
 const sessions=[]
 for(const username of ['owner','guest']){
  const {session}=await (await passkey()).signUp(call,username)
  sessions.push(session)
  assert.equal((await call(profile,session)).body.nearby[0].i,id)
 }
 const [a,b]=sessions
 assert.equal((await call({...post,place:5},a)).status,400)
 const seat=(await call({...post,place:id},a)).body.plan
 assert.equal(seat.status,'open')
 const available=(await call({action:'read'},b)).body.seats
 assert.equal(available.length,1)
 assert.equal(available[0].id,seat.id)
 assert.equal(available[0].place.guestWalk,undefined)
 assert.equal((await call({action:'join',id:seat.id},b)).body.plan.status,'confirmed')
 assert.equal((await call({action:'read'},a)).body.plan.status,'confirmed')
 assert.equal(calls.length,1)
 assert.equal(JSON.parse((await st.state()).body).venues,undefined)
 db.close()
})
test('Location expires between visits, with no centre fallback',()=>{
 const run=setup()
 const later=now+31*60000
 const view=run('A',undefined,later)
 assert.equal(view.me.located,false)
 assert.deepEqual(view.nearby,[])
 assert.throws(()=>run('A',{...post,place:5},later),/location/)
 assert.ok(run('A',{action:'settings',walk:10,loc:profile.loc},later).nearby.length)
})
test('The live entry offers GPS before signup and omits the walkthrough',async()=>{
 const {readFileSync}=await import('node:fs')
 const {runInNewContext}=await import('node:vm')
 const nodes=new Map()
 const querySelector=key=>{
  if(!nodes.has(key))nodes.set(key,{isConnected:true,close(){}})
  return nodes.get(key)
 }
 const actions=[]
 const ctx={document:{querySelector,addEventListener(){}},setInterval(){},isSecureContext:true,alert:assert.fail,
  navigator:{geolocation:{getCurrentPosition(ok){ok({coords:{latitude:48.237182,longitude:16.321442,accuracy:20}})}}},
  fetch:async(url,{body})=>{
   const data=JSON.parse(body)
   actions.push(data)
   return {ok:true,json:async()=>data.action==='read'?{me:null,signedOut:true}:
    {nearby:[{name:'A & B',osm:'node/321',hours:'unknown',walk:7}],mapStatus:'ready'}}
  }}
 for(const file of ['ui.js','app.js'])runInNewContext(readFileSync(new URL('./public/'+file,import.meta.url),'utf8'),ctx)
 await new Promise(resolve=>setImmediate(resolve))
 const entry=querySelector('main').innerHTML
 assert.match(entry,/Preview places near me/)
 assert.doesNotMatch(entry,/Try the demo|Sample|pilot/i)
 assert.equal(actions.length,1)
 runInNewContext('findNearby()',ctx)
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(actions[1].action,'nearby')
 assert.deepEqual(actions[1].loc,{lat:48.237,lon:16.321})
 assert.match(querySelector('#guestPlaces').innerHTML,/A &amp; B/)
})
test('A slow Overpass does not hold up the first places: Nominatim answers first, Overpass is saved later',async()=>{
 const {fetchMissing,nominatim,memoryGate}=await import('./live-places.mjs')
 let release
 const overpassDone=new Promise(r=>release=r)
 const get=async url=>{
  if(url.startsWith(nominatim))return {ok:true,json:async()=>[{osm_type:'node',osm_id:601,lat:'48.1301',lon:'16.2201',name:'Schnell Café',type:'cafe'}]}
  await overpassDone
  return {ok:true,json:async()=>({elements:[{type:'node',id:602,lat:48.1302,lon:16.2202,tags:{name:'Voll Beisl',amenity:'restaurant'}}]})}
 }
 const later=[]
 const found=await fetchMissing(initial(),{lat:48.13,lon:16.22},get,now,async()=>{},f=>later.push(f),5,memoryGate())
 assert.ok(found.some(t=>t.partial && t.rows.some(p=>p.name==='Schnell Café')))
 release()
 await found.rest
 assert.ok(later.length===1 && later[0].some(t=>!t.partial && t.rows.some(p=>p.name==='Voll Beisl')))
})
test('A same-gender-only search is never matched with another gender (R4)',()=>{
 const run=setup()
 run('A',{...post,same:true})
 assert.equal(run('C',post).plan.status,'waiting')
 assert.equal(run('B',post).plan.status,'proposal')
})
