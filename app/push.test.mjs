import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {createECDH,createDecipheriv,hkdfSync,createPublicKey,verify} from 'node:crypto'
import {handleApi,store,sqliteDb} from './api.mjs'
import {encrypt,subscription,messages} from './push.mjs'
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
const now=Date.parse('2026-12-12T10:00Z'), hour=3600000, origin='https://same-table.test'
const u=s=>Buffer.from(s,'base64url')

test('Encryption matches the RFC 8291 example',async()=>{
  const pub='BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'
  const jwk={kty:'EC',crv:'P-256',x:u(pub).subarray(1,33).toString('base64url'),y:u(pub).subarray(33).toString('base64url')}
  const curve={name:'ECDH',namedCurve:'P-256'}
  const pair={publicKey:await crypto.subtle.importKey('jwk',jwk,curve,true,[]),
    privateKey:await crypto.subtle.importKey('jwk',{...jwk,d:'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'},curve,false,['deriveBits'])}
  const body=await encrypt('When I grow up, I want to be a watermelon',{
    p256dh:'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',auth:'BTBZMqHH6r4Tts7J_aSIgg'},
    u('DGv6ra1nlYgDCS1FRnbzlw'),pair)
  assert.equal(Buffer.from(body).toString('base64url'),'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN')
})

// A phone: its keys, and what it reads from an alert. Written apart from push.mjs.
function phone(name) {
  const ecdh=createECDH('prime256v1'); ecdh.generateKeys()
  const auth=Buffer.alloc(16,name)
  const endpoint='https://fcm.googleapis.com/fcm/send/'+name
  return {endpoint,sub:{endpoint,keys:{p256dh:ecdh.getPublicKey('base64url'),auth:auth.toString('base64url')}},
    read(body) {
      const b=Buffer.from(body), salt=b.subarray(0,16), theirs=b.subarray(21,86), sealed=b.subarray(86)
      const secret=hkdfSync('sha256',ecdh.computeSecret(theirs),auth,Buffer.concat([Buffer.from('WebPush: info\0'),ecdh.getPublicKey(),theirs]),32)
      const d=createDecipheriv('aes-128-gcm',Buffer.from(hkdfSync('sha256',Buffer.from(secret),salt,'Content-Encoding: aes128gcm\0',16)),
        Buffer.from(hkdfSync('sha256',Buffer.from(secret),salt,'Content-Encoding: nonce\0',12)))
      d.setAuthTag(sealed.subarray(-16))
      const text=Buffer.concat([d.update(sealed.subarray(0,-16)),d.final()])
      assert.equal(text.at(-1),2)
      return JSON.parse(text.subarray(0,-1))
    }}
}
async function server() {
  const st=store(sqliteDb(new DatabaseSync(':memory:')))
  await st.init()
  const phones={}, sent=[], jobs=[]
  const x={st,phones,sent,answer:201}
  const get=async(url,o)=>{
    const [name,p]=Object.entries(phones).find(([,p])=>p.endpoint===url)
    sent.push({to:name,...p.read(o.body),headers:o.headers})
    return new Response(null,{status:x.answer})
  }
  x.call=async(q,token,t=now)=>{
    const r=await handleApi(st,JSON.stringify(q),token,{now:t,live:false,iterations:1000,origin,get,background:p=>jobs.push(p)})
    while(jobs.length) await jobs.shift()
    return r
  }
  x.join=async name=>{
    const {session}=await x.call({action:'register',username:name,password:name+'-password-123'})
    await x.call({action:'profile',name:name[0].toUpperCase()+name.slice(1),job:'Artist',topics:'Art',gender:'Woman',look:[0,1,2,3,false,true],loc:{lat:48.2085,lon:16.3731}},session)
    phones[name]=phone(name)
    assert.equal((await x.call({action:'push-subscribe',...phones[name].sub},session)).status,200)
    return session
  }
  // The alerts since the last look, as [to, title, body].
  x.alerts=()=>sent.splice(0).map(a=>[a.to,a.title,a.body])
  return x
}
const seat={action:'post',start:now+hour,end:now+2*hour,place:5}
const search=()=>({action:'post',start:now+hour,end:now+3*hour,place:null})

test('Joining, messages and cancelling reach the other person only',async()=>{
  const x=await server(), alice=await x.join('alice'), bob=await x.join('bob')
  const {body:{plan}}=await x.call(seat,alice)
  assert.deepEqual(x.alerts(),[])
  await x.call({action:'join',id:plan.id},bob)
  assert.deepEqual(x.alerts(),[['alice','Bob joined your table','Café Hawelka · 12:00']])
  await x.call({action:'message',id:plan.id,code:1},alice)
  await x.call({action:'read'},bob)
  assert.deepEqual(x.alerts(),[['bob','Alice','Running 5 min late']])
  await x.call({action:'cancel',id:plan.id},bob)
  assert.deepEqual(x.alerts(),[['alice','Your guest cancelled','Your seat is open again.']])
  await x.call({action:'join',id:plan.id},bob)
  x.alerts()
  await x.call({action:'remove',id:plan.id},alice)
  assert.deepEqual(x.alerts(),[['bob','Plan cancelled','Alice can’t make it.']])
})

test('A suggestion, then both agreed: only the person not looking hears about it',async()=>{
  const x=await server(), alice=await x.join('alice'), bob=await x.join('bob')
  await x.call(search(),alice)
  const {body:{plan}}=await x.call(search(),bob)
  assert.deepEqual(x.alerts(),[['alice','A meal suggestion','Bob is free at the same time. Can you make it?']])
  await x.call({action:'yes',id:plan.id},alice)
  assert.deepEqual(x.alerts(),[])
  await x.call({action:'yes',id:plan.id},bob)
  assert.deepEqual(x.alerts().map(a=>a.slice(0,2)),[['alice','Table set']])
})

test('Each device gets its own language, and the time where its owner is',async()=>{
  const x=await server(), alice=await x.join('alice'), bob=await x.join('bob')
  await x.call({action:'push-subscribe',lang:'de',...x.phones.alice.sub},alice)
  await x.call({action:'read',tz:'Europe/London'},alice)
  const id=(await x.call(seat,alice)).body.plan.id
  await x.call({action:'join',id},bob)
  assert.deepEqual(x.alerts(),[['alice','Bob setzt sich zu dir','Café Hawelka · 11:00']])
  await x.call({action:'message',id,code:3},bob)
  assert.deepEqual(x.alerts(),[['alice','Bob','Beim Eingang']])
})

test('After someone leaves, two searches with closed apps still find each other',async()=>{
  const x=await server(), alice=await x.join('alice'), bob=await x.join('bob'), cara=await x.join('cara')
  await x.call(search(),alice)
  const {body:{plan}}=await x.call(search(),bob)
  await x.call(search(),cara)
  x.alerts()
  // Alice leaves altogether: Bob and Cara are both waiting and neither has the app open.
  await x.call({action:'delete-account',current:'alice-password-123'},alice)
  assert.ok(plan)
  assert.deepEqual(x.alerts().map(a=>a.slice(0,2)).sort(),[['bob','A meal suggestion'],['cara','A meal suggestion']])
})

test('Signing out, unsubscribing and deleting end the alerts',async()=>{
  const x=await server(), alice=await x.join('alice'), bob=await x.join('bob')
  const id=(await x.call(seat,alice)).body.plan.id
  // 410: the browser unsubscribed, so the row goes.
  x.answer=410
  await x.call({action:'join',id},bob)
  assert.equal(x.alerts().length,1)
  await x.call({action:'message',id,code:0},bob)
  assert.equal(x.alerts().length,0)
  x.answer=201
  await x.call({action:'logout'},bob)
  await x.call({action:'message',id,code:0},alice)
  assert.equal(x.alerts().length,0)
  await x.call({action:'push-subscribe',...x.phones.alice.sub},alice)
  const a=await x.st.account('alice')
  assert.equal((await x.st.pushOf(a.id,now)).length,1)
  await x.call({action:'delete-account',current:'alice-password-123'},alice)
  assert.equal((await x.st.pushOf(a.id,now)).length,0)
})

test('Alerts are signed with the app’s key; only signed-in people get it',async()=>{
  const x=await server(), alice=await x.join('alice'), bob=await x.join('bob')
  assert.equal((await x.call({action:'push-key'})).status,401)
  assert.equal((await x.call({action:'push-subscribe',...x.phones.bob.sub})).status,401)
  const {key}=(await x.call({action:'push-key'},alice)).body
  const id=(await x.call(seat,alice)).body.plan.id
  await x.call({action:'join',id},bob)
  const {headers}=x.sent[0], [,token,k]=headers.Authorization.match(/^vapid t=(\S+), k=(\S+)$/)
  assert.equal(k,key)
  const [head,claims,signature]=token.split('.')
  assert.deepEqual(JSON.parse(u(claims)),{aud:'https://fcm.googleapis.com',exp:now/1000+12*3600,sub:origin})
  const jwk={kty:'EC',crv:'P-256',x:u(key).subarray(1,33).toString('base64url'),y:u(key).subarray(33).toString('base64url')}
  assert.ok(verify('sha256',head+'.'+claims,{key:createPublicKey({key:jwk,format:'jwk'}),dsaEncoding:'ieee-p1363'},u(signature)))
  assert.equal(headers.TTL,String(2*3600))
})

test('Only real push services are accepted as an address',()=>{
  const {keys}=phone('x').sub
  for(const endpoint of ['https://web.push.apple.com/abc','https://updates.push.services.mozilla.com/wpush/v2/x','https://wns2-par02p.notify.windows.com/w/?token=x'])
    assert.ok(subscription({endpoint,keys}),endpoint)
  for(const endpoint of ['http://fcm.googleapis.com/x','https://example.com/x','https://fcm.googleapis.com.example.com/x','https://127.0.0.1/x','https://fcm.googleapis.com:8443/x','nonsense'])
    assert.equal(subscription({endpoint,keys}),null,endpoint)
  assert.equal(subscription({endpoint:'https://web.push.apple.com/abc',keys:{p256dh:'AAAA',auth:keys.auth}}),null)
})

test('Message texts match the app in both languages',()=>{
  const read=f=>readFileSync(new URL('./public/'+f,import.meta.url),'utf8'), ctx={}
  ctx.globalThis=ctx
  runInNewContext(read('de.js'),ctx)
  const list=JSON.parse(JSON.stringify(runInNewContext(read('ui.js').match(/^const messages=(.*)$/m)[1])))
  assert.deepEqual(messages.en,list)
  assert.deepEqual(messages.de,list.map(m=>ctx.DE[m]))
})
