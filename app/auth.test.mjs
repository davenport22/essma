import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {handleApi,googleRoute,store,sqliteDb} from './api.mjs'

const now=Date.parse('2026-12-12T10:00Z')
const origin='https://same-table.test'
const minute=60000
const enc=new TextEncoder()
const b64=b=>Buffer.from(b).toString('base64url')
async function accounts(mail=null,ip='203.0.113.7') {
 const st=store(sqliteDb(new DatabaseSync(':memory:')))
 await st.init()
 const call=(q,token,t=now,from=ip)=>handleApi(st,JSON.stringify(q),token,{now:t,live:false,origin,mail,iterations:1000,ip:from})
 return {st,call}
}
// Software ES256 passkey; keyFrom swaps in another key pair's COSE key to fake a mismatch.
async function passkey(keyFrom) {
 const pair=()=>crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
 const keys=await pair(), coseKeys=keyFrom?await pair():keys
 const jwk=await crypto.subtle.exportKey('jwk',coseKeys.publicKey)
 const cose=[0xa5,1,2,3,0x26,0x20,1,0x21,0x58,32,...Buffer.from(jwk.x,'base64url'),0x22,0x58,32,...Buffer.from(jwk.y,'base64url')]
 const id=crypto.getRandomValues(new Uint8Array(16))
 const rp=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(new URL(origin).hostname)))
 const auth=(flags,extra=[])=>Uint8Array.from([...rp,flags,0,0,0,0,...extra])
 const clientData=(type,challenge)=>enc.encode(JSON.stringify({type,challenge,origin}))
 return {
  id:b64(id),
  async signUp(send,username) {
   const o=await send({action:'passkey-options',mode:'create',...(username?{username}:{})})
   if(o.body.error)return o
   return send({action:'passkey-create',id:b64(id),clientData:b64(clientData('webauthn.create',o.body.challenge)),
    authData:b64(auth(0x45,[...new Uint8Array(16),0,16,...id,...cose])),publicKey:b64(await crypto.subtle.exportKey('spki',keys.publicKey)),alg:-7})
  }
 }
}
async function password(st,username,secret,email=null) {
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),'PBKDF2',false,['deriveBits'])
 const hash=Buffer.from(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode('salt'),iterations:1000},key,256)).toString('hex')
 await st.addAccount({username,id:username+'-id',created:0,email,salt:'salt',hash,iterations:1000})
}

test('Rate limit: allows max requests per window, then resets',async()=>{
 const {st}=await accounts()
 const hits=await Promise.all(Array.from({length:8},()=>st.hit('k',5,minute,now)))
 assert.equal(hits.filter(Boolean).length,5)
 assert.equal(await st.hit('k',5,minute,now+minute-1),false)
 assert.equal(await st.hit('k',5,minute,now+minute),true)
 assert.equal(await st.hit('other',5,minute,now),true)
})

test('Email codes: 20 parallel wrong guesses get at most 5 compares, then the code is gone',async()=>{
 let code
 const {st,call}=await accounts(async(to,subject,text)=>{code=text.match(/\b\d{6}\b/)?.[0]})
 await call({action:'email-code',email:'dana@example.com',username:'dana'})
 let compares=0
 const tryCode=st.tryCode
 st.tryCode=async(...a)=>{const row=await tryCode(...a);if(row)compares++;return row}
 const wrong=code==='000000'?'111111':'000000'
 const answers=await Promise.all(Array.from({length:20},()=>call({action:'email-verify',email:'dana@example.com',code:wrong})))
 assert.ok(answers.every(a=>a.body.error==='Wrong or expired code.'))
 assert.equal(compares,5)
 assert.equal((await call({action:'email-verify',email:'dana@example.com',code})).status,400)
})

test('Email codes: someone else asking never blocks or cancels the owner\'s code',async()=>{
 const mails=[]
 const {st,call}=await accounts(async(to,subject,text)=>mails.push({to,code:text.match(/\b\d{6}\b/)?.[0]}))
 await password(st,'alex','right passphrase','alex@example.com')
 await password(st,'eve','right passphrase','eve@example.com')
 // An attacker's address can ask for 5 codes an hour, one a minute; the answers do not depend on the account.
 for(const email of ['alex@example.com','free@example.com']){
  for(let i=0;i<5;i++)assert.deepEqual((await call({action:'email-code',email},undefined,now+i*minute,'192.0.2.66')).body,{sent:true})
  assert.match((await call({action:'email-code',email},undefined,now+4*minute,'192.0.2.66')).body.error,/Wait a minute/)
  assert.equal((await call({action:'email-code',email},undefined,now+5*minute,'192.0.2.66')).status,429)
 }
 assert.ok(mails.every(m=>m.to==='alex@example.com'))
 // The owner still gets a code and can use it.
 await call({action:'email-code',email:'alex@example.com'},undefined,now+5*minute)
 const code=mails.at(-1).code
 // Signed in as someone else, asking for alex's address leaves alex's code alone.
 const {session}=await call({action:'login',username:'eve',password:'right passphrase'},undefined,now+5*minute,'192.0.2.67')
 assert.deepEqual((await call({action:'email-code',email:'alex@example.com'},session,now+5*minute,'192.0.2.67')).body,{sent:true})
 const back=await call({action:'email-verify',email:'alex@example.com',code},undefined,now+5*minute)
 assert.equal(back.status,200)
 assert.ok(back.session)
})

test('Passwords: parallel wrong guesses lock after 10, the same for unknown names',async()=>{
 const {st,call}=await accounts()
 await password(st,'alex','right passphrase','alex@example.com')
 const guesses=await Promise.all(Array.from({length:20},(_,i)=>call({action:'login',username:'alex',password:'wrong '+i},undefined,now,'198.51.100.'+i)))
 assert.equal(guesses.filter(g=>g.body.error==='Wrong username or password.').length,10)
 assert.equal(guesses.filter(g=>g.status===429).length,10)
 assert.match((await call({action:'login',username:'alex',password:'right passphrase'},undefined,now,'198.51.100.99')).body.error,/15 minutes/)
 // Counted per typed name, so a locked username says nothing about which email belongs to it.
 assert.deepEqual((await call({action:'login',username:'alex@example.com',password:'wrong'},undefined,now,'198.51.100.98')).body,
  (await call({action:'login',username:'other@example.com',password:'wrong'},undefined,now,'198.51.100.98')).body)
 assert.equal((await call({action:'login',username:'alex',password:'right passphrase'},undefined,now+16*minute)).status,200)
 // An unknown name answers the same way, lockout included.
 const unknown=await Promise.all(Array.from({length:11},(_,i)=>call({action:'login',username:'nobody',password:'wrong '+i},undefined,now,'198.51.100.'+i)))
 assert.deepEqual(unknown.map(u=>u.body).sort(),guesses.slice(0,11).map(g=>g.body).sort())
})

test('Login answers are identical for unknown names, accounts without a password and wrong passwords',async()=>{
 const {st,call}=await accounts()
 await password(st,'alex','right passphrase')
 await st.addAccount({username:'kim',id:'kim-id',created:0})
 const body=async username=>(await call({action:'login',username,password:'some passphrase'})).body
 assert.deepEqual(await body('alex'),{error:'Wrong username or password.'})
 assert.deepEqual(await body('nobody'),await body('alex'))
 assert.deepEqual(await body('kim'),await body('alex'))
 // Too many tries from one address are refused before any account is looked at.
 for(let i=0;i<30;i++)await call({action:'login',username:'u'+i,password:'x'},undefined,now,'192.0.2.1')
 assert.equal((await call({action:'login',username:'alex',password:'right passphrase'},undefined,now,'192.0.2.1')).status,429)
})

test('Email codes: the request is checked before the address is looked up',async()=>{
 const mails=[]
 const {st,call}=await accounts(async to=>mails.push(to))
 await password(st,'alex','right passphrase','alex@example.com')
 for(const email of ['alex@example.com','free@example.com']) {
  assert.match((await call({action:'email-code',email,username:'a'})).body.error,/username/)
  assert.match((await call({action:'email-code',email,username:'x',password:'short'})).body.error,/username/)
  assert.equal((await call({action:'email-code',email,username:'alex'})).body.error,'This username is taken.')
  assert.match((await call({action:'email-code',email,username:'newname',password:'short'})).body.error,/12 characters/)
 }
 // Signed in, another account's address: the usual answer, no mail, nothing to confirm.
 const {session}=await call({action:'login',username:'alex',password:'right passphrase'})
 await st.addAccount({username:'eve',id:'eve-id',created:0,email:'eve@example.com'})
 assert.deepEqual((await call({action:'email-code',email:'eve@example.com'},session)).body,{sent:true})
 assert.equal(mails.length,0)
 assert.equal((await st.account('eve')).email,'eve@example.com')
})

test('Changing an email that is set needs a fresh sign-in or the current password',async()=>{
 const mails=[]
 const {st,call}=await accounts(async(to,subject,text)=>mails.push({to,subject,code:text.match(/\b\d{6}\b/)?.[0]}))
 await password(st,'alex','right passphrase','alex@example.com')
 const {session}=await call({action:'login',username:'alex',password:'right passphrase'})
 const later=now+20*minute
 assert.match((await call({action:'email-code',email:'new@example.com'},session,later)).body.error,/current password is wrong/)
 assert.match((await call({action:'email-code',email:'new@example.com',current:'wrong'},session,later)).body.error,/current password is wrong/)
 assert.deepEqual((await call({action:'email-code',email:'new@example.com',current:'right passphrase'},session,later)).body,{sent:true})
 assert.equal((await call({action:'email-verify',email:'new@example.com',code:mails.at(-1).code},session,later)).status,200)
 assert.equal(mails.at(-1).to,'alex@example.com')
 assert.equal((await st.account('alex')).email,'new@example.com')
})

test('A new password signs out every other device; closing an account signs out all',async()=>{
 const {st,call}=await accounts()
 await password(st,'alex','right passphrase')
 const a=(await call({action:'login',username:'alex',password:'right passphrase'})).session
 const b=(await call({action:'login',username:'alex',password:'right passphrase'})).session
 assert.equal((await call({action:'set-password',password:'brand new passphrase'},a,now+minute)).status,200)
 assert.equal((await call({action:'read'},b,now+minute)).body.signedOut,true)
 assert.notEqual((await call({action:'read'},a,now+minute)).body.signedOut,true)
 // Expired sessions are cleared at the next sign-in.
 await st.addSession('old','alex-id',now-1,now-2)
 await call({action:'login',username:'alex',password:'brand new passphrase'},undefined,now+minute)
 assert.equal(await st.session('old'),null)
})

test('Google: error codes only, and the previous session ends',async()=>{
 const {st,call}=await accounts()
 const google={id:'client.apps.googleusercontent.com',secret:'s'}
 assert.equal((await googleRoute(st,new URL(origin+'/api/google'),undefined,{origin,google:null,now})).location,'/?error=google-unavailable')
 await password(st,'alex','right passphrase')
 const old=(await call({action:'login',username:'alex',password:'right passphrase'})).session
 const start=await googleRoute(st,new URL(origin+'/api/google'),undefined,{origin,google,now,session:old})
 const state=new URL(start.location).searchParams.get('state')
 const route=(q,get)=>googleRoute(st,new URL(origin+'/api/google?'+q),start.state,{origin,google,now,get})
 assert.equal((await route('error=access_denied')).location,'/?error=google-cancelled')
 assert.equal((await route('code=c&state=nope')).location,'/?error=google-expired')
 assert.equal((await route('code=c&state='+state,async()=>({ok:false,json:async()=>({})}))).location,'/?error=google-failed')
 const claims={iss:'https://accounts.google.com',aud:google.id,sub:'1',email:'a@gmail.com',email_verified:true,exp:now/1000+600}
 const done=await route('code=c&state='+state,async()=>({ok:true,json:async()=>({id_token:'e30.'+b64(JSON.stringify(claims))+'.s'})}))
 assert.equal(done.location,'/')
 assert.ok(done.session)
 assert.equal((await call({action:'read'},old)).body.signedOut,true)
})

test('Passkeys: excludeCredentials lists the account keys; the key must match authData',async()=>{
 const {call}=await accounts()
 const phone=await passkey()
 const {session}=await phone.signUp(call,'alex')
 assert.ok(session)
 const o=(await call({action:'passkey-options',mode:'create'},session)).body
 assert.deepEqual(o.excludeCredentials,[phone.id])
 assert.equal((await call({action:'passkey-options',mode:'create',username:'sam'})).body.excludeCredentials,undefined)
 assert.equal((await (await passkey(true)).signUp(call,'mallory')).body.error,'Passkey check failed. Try again.')
})

test('Sign-ups and passkey requests are limited per address; unexpected errors stay private',async()=>{
 const {st,call}=await accounts()
 for(let i=0;i<20;i++)assert.equal((await call({action:'register',username:'user'+i,password:'a long passphrase'})).status,200)
 assert.equal((await call({action:'register',username:'one-more',password:'a long passphrase'})).status,429)
 assert.equal((await call({action:'register',username:'one-more',password:'a long passphrase'},undefined,now,'192.0.2.9')).status,200)
 for(let i=0;i<60;i++)await call({action:'passkey-options',mode:'get'},undefined,now,'192.0.2.10')
 assert.equal((await call({action:'passkey-options',mode:'get'},undefined,now,'192.0.2.10')).status,429)
 const {session}=await call({action:'login',username:'user1',password:'a long passphrase'},undefined,now,'192.0.2.11')
 st.state=async()=>{throw Error('D1_ERROR: no such table: state')}
 assert.deepEqual(await call({action:'read'},session,now),{status:500,body:{error:'Could not save your changes.'}})
})
