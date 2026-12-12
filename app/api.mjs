// The API behind both servers: the local Node server (server.mjs, SQLite file) and
// Cloudflare Pages Functions (functions/api.js, Cloudflare D1). Same SQL, same rules.
//
// Accounts: username with a password (PBKDF2-SHA256), a passkey (WebAuthn, checked here with
// WebCrypto) or Google. Once a mail sender is configured, a 6-digit email code confirms the
// address at sign-up and signs in when a password is forgotten or on a new phone.
import {initial,update,position,nearbyVenues,walks,close} from './model.mjs'
import {venueId} from './places.mjs'
import {fetchMissing,mapStatus,tilesFor} from './live-places.mjs'


const enc=new TextEncoder()
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)))
const sha=async t=>hex(await crypto.subtle.digest('SHA-256',enc.encode(t)))
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const bytes=s=>Uint8Array.from(atob(String(s).replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
const minute=60000
const day=24*3600000
export const sessionDays=180

async function derive(password,salt,iterations) {
  const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits'])
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations},key,256))
}
function same(a,b) {
  let d=a.length^b.length
  for(let i=0;i<Math.min(a.length,b.length);i++) d|=a.charCodeAt(i)^b.charCodeAt(i)
  return d===0
}

export const schema=[
  'CREATE TABLE IF NOT EXISTS osm_tiles (tile TEXT PRIMARY KEY, fetched INTEGER NOT NULL, data TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, body TEXT, version INTEGER NOT NULL DEFAULT 0)',
  `CREATE TABLE IF NOT EXISTS accounts (username TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, salt TEXT NOT NULL,
    hash TEXT NOT NULL, iterations INTEGER NOT NULL, created INTEGER NOT NULL,
    failures INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0, email TEXT, google TEXT)`,
  'CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, account TEXT NOT NULL, expires INTEGER NOT NULL)',
  `CREATE TABLE IF NOT EXISTS passkeys (id TEXT PRIMARY KEY, account TEXT NOT NULL, key TEXT NOT NULL,
    alg INTEGER NOT NULL, counter INTEGER NOT NULL, created INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0, name TEXT)`,
  'CREATE INDEX IF NOT EXISTS passkeys_account ON passkeys(account)',
  `CREATE TABLE IF NOT EXISTS challenges (challenge TEXT PRIMARY KEY, type TEXT NOT NULL, account TEXT,
    username TEXT, expires INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS codes (email TEXT PRIMARY KEY, hash TEXT NOT NULL, purpose TEXT NOT NULL,
    account TEXT, username TEXT, password TEXT, expires INTEGER NOT NULL, sent INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0)`
]

// db(sql,params,'first'|'run') → row | number of changed rows. Adapters below.
export function store(db) {
  return {
    async init() {
      for(const sql of schema) await db(sql,[],'run')
      // Older local databases have no version column yet.
      try { await db('ALTER TABLE state ADD COLUMN version INTEGER NOT NULL DEFAULT 0',[],'run') } catch {}
      // Accounts made before email and Google sign-in have no such columns yet.
      for(const column of ['email','google'])
        try { await db(`ALTER TABLE accounts ADD COLUMN ${column} TEXT`,[],'run') } catch {}
      // Passkeys saved before they had a device name.
      try { await db('ALTER TABLE passkeys ADD COLUMN name TEXT',[],'run') } catch {}
      await db('CREATE UNIQUE INDEX IF NOT EXISTS accounts_email ON accounts(email)',[],'run')
      await db('CREATE UNIQUE INDEX IF NOT EXISTS accounts_google ON accounts(google)',[],'run')
    },
    tiles:keys=>db('SELECT tile,fetched,data FROM osm_tiles WHERE tile IN ('+keys.map(()=>'?').join(',')+')',keys,'all'),
    saveTile:({tile,rows,partial},now)=>db(
      'INSERT INTO osm_tiles(tile,fetched,data) VALUES(?,?,?) ON CONFLICT(tile) DO UPDATE SET fetched=excluded.fetched,data=excluded.data WHERE excluded.fetched>osm_tiles.fetched',
      [tile,partial?now-6*day:now,JSON.stringify(rows)],'run'),
    state:()=>db('SELECT body, version FROM state WHERE id=1',[],'first'),
    // Optimistic write: only succeeds if nobody wrote since we read (one seat, one guest).
    async putState(body,version) {
      if(version===null) return await db('INSERT INTO state (id,body,version) VALUES (1,?,1) ON CONFLICT DO NOTHING',[body],'run')===1
      return await db('UPDATE state SET body=?, version=version+1 WHERE id=1 AND version=?',[body,version],'run')===1
    },
    account:u=>db('SELECT * FROM accounts WHERE username=?',[u],'first'),
    accountById:id=>db('SELECT * FROM accounts WHERE id=?',[id],'first'),
    accountByEmail:e=>db('SELECT * FROM accounts WHERE email=?',[e],'first'),
    accountByGoogle:g=>db('SELECT * FROM accounts WHERE google=?',[g],'first'),
    // Accounts without a password keep salt and hash empty.
    addAccount:a=>db('INSERT INTO accounts (username,id,salt,hash,iterations,created,email,google) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
      [a.username,a.id,a.salt??'',a.hash??'',a.iterations??0,a.created,a.email??null,a.google??null],'run'),
    dropAccount:id=>db('DELETE FROM accounts WHERE id=?',[id],'run'),
    setEmail:(id,e)=>db('UPDATE accounts SET email=? WHERE id=? AND NOT EXISTS (SELECT 1 FROM accounts WHERE email=?)',[e,id,e],'run'),
    setGoogle:(id,g)=>db('UPDATE accounts SET google=? WHERE id=? AND google IS NULL',[g,id],'run'),
    setPassword:(id,p)=>db('UPDATE accounts SET salt=?, hash=?, iterations=?, failures=0, locked_until=0 WHERE id=?',[p.salt,p.hash,p.iterations,id],'run'),
    failures:(u,n,until)=>db('UPDATE accounts SET failures=?, locked_until=? WHERE username=?',[n,until,u],'run'),
    addPasskey:p=>db('INSERT INTO passkeys (id,account,key,alg,counter,created,name) VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
      [p.id,p.account,p.key,p.alg,p.counter,p.created,p.name],'run'),
    passkey:id=>db('SELECT * FROM passkeys WHERE id=?',[id],'first'),
    passkeysOf:a=>db('SELECT id,name,created,used FROM passkeys WHERE account=? ORDER BY created',[a],'all'),
    dropPasskey:(id,a)=>db('DELETE FROM passkeys WHERE id=? AND account=?',[id,a],'run'),
    // The counter only moves forward (synced passkeys always send 0), so a cloned key shows up.
    passkeyUsed:(id,counter,now)=>db('UPDATE passkeys SET counter=?, used=? WHERE id=? AND (counter<? OR (?=0 AND counter=0))',[counter,now,id,counter,counter],'run'),
    async addChallenge(c,now) {
      await db('DELETE FROM challenges WHERE expires<?',[now],'run')
      await db('INSERT INTO challenges (challenge,type,account,username,expires) VALUES (?,?,?,?,?)',[c.challenge,c.type,c.account,c.username,c.expires],'run')
    },
    // Single use: only the request that deletes the row may continue.
    async takeChallenge(challenge,now) {
      const row=await db('SELECT * FROM challenges WHERE challenge=?',[challenge],'first')
      return row && row.expires>now && await db('DELETE FROM challenges WHERE challenge=?',[challenge],'run')===1 ? row : null
    },
    // At most one code per address and minute; a new code replaces the old one.
    async putCode(c,now) {
      await db('DELETE FROM codes WHERE expires<?',[now],'run')
      return await db(`INSERT INTO codes (email,hash,purpose,account,username,password,expires,sent) VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(email) DO UPDATE SET hash=excluded.hash, purpose=excluded.purpose, account=excluded.account,
        username=excluded.username, password=excluded.password, expires=excluded.expires, sent=excluded.sent, tries=0 WHERE codes.sent<=?`,
        [c.email,c.hash,c.purpose,c.account,c.username,c.password,c.expires,now,now-minute],'run')===1
    },
    code:e=>db('SELECT * FROM codes WHERE email=?',[e],'first'),
    codeMiss:e=>db('UPDATE codes SET tries=tries+1 WHERE email=?',[e],'run'),
    dropCode:e=>db('DELETE FROM codes WHERE email=?',[e],'run'),
    takeCode:(e,hash)=>db('DELETE FROM codes WHERE email=? AND hash=?',[e,hash],'run'),
    addSession:(t,id,expires)=>db('INSERT INTO sessions (token,account,expires) VALUES (?,?,?)',[t,id,expires],'run'),
    session:t=>db('SELECT account, expires FROM sessions WHERE token=?',[t],'first'),
    dropSession:t=>db('DELETE FROM sessions WHERE token=?',[t],'run')
  }
}
export const sqliteDb=database=>async(sql,params,mode)=>{
  const statement=database.prepare(sql)
  if(mode==='all')return statement.all(...params)
  return mode==='first' ? statement.get(...params)??null : Number(statement.run(...params).changes)
}
export const d1Db=d1=>async(sql,params,mode)=>{
  const statement=d1.prepare(sql).bind(...params)
  if(mode==='all')return (await statement.all()).results
  return mode==='first' ? await statement.first() : (await statement.run()).meta.changes
}

class Refused extends Error {constructor(message,status=400){super(message);this.status=status}}

// Read, change and write the shared state; retry if someone else wrote in between.
async function apply(st,change) {
  for(let tries=0;tries<8;tries++) {
    const row=await st.state()
    const state=row?JSON.parse(row.body):initial()
    const result=await change(state)
    const next=JSON.stringify(state)
    if(next===row?.body || await st.putState(next,row?row.version:null)) return result
  }
  throw new Refused('Busy, please try again.',503)
}

// Operator review (R29): people with reports or hidden points, newest first.
const codes=['All good','Did not show up','Unwanted flirting','Something felt off']
export function reviewList(s,now=Date.now()) {
  const month=now-30*day
  return Object.entries(s.users).map(([id,u])=>({id,name:u.name,job:u.job,closed:u.closed||null,
      points:(s.points||[]).filter(p=>p.user===id && p.at>month).map(p=>({why:p.why,at:p.at})),
      reports:s.feedback.filter(f=>f.about===id && f.code>0).map(f=>({what:codes[f.code],note:f.note,at:f.at}))}))
    .filter(x=>x.reports.length || x.points.length)
    .sort((a,b)=>Math.max(0,...b.reports.map(r=>r.at||0),...b.points.map(p=>p.at))-Math.max(0,...a.reports.map(r=>r.at||0),...a.points.map(p=>p.at)))
}
export async function reviewState(st) {
  const row=await st.state()
  return row?JSON.parse(row.body):initial()
}
export const closeAccount=(st,id,now=Date.now())=>apply(st,s=>{
  if(!s.users[id]) throw new Refused('No such person.')
  close(s,id,'operator',now)
})

const taken=()=>new Refused('This username is taken.')
function username(q) {
  const name=String(q.username||'').trim().toLowerCase()
  if(!/^[a-z0-9._-]{3,24}$/.test(name)) throw new Refused('Choose a username with 3–24 letters, numbers, dots, dashes or underscores.')
  return name
}
async function hashPassword(q,iterations) {
  const password=String(q.password||'')
  if(password.length<12 || password.length>200) throw new Refused('Choose a password with at least 12 characters.')
  const salt=random(16)
  return {salt,hash:await derive(password,salt,iterations),iterations}
}
// Sign-up with a password. With email codes on, this goes through sendCode instead.
async function signUp(st,q,now,iterations,emailLogin) {
  if(emailLogin) throw new Refused('Confirm your email first.')
  const name=username(q), secret=await hashPassword(q,iterations), id=random(16)
  if(await st.addAccount({username:name,id,created:now,...secret})!==1) throw taken()
  return id
}
// A new password needs the current one, or a sign-in in the last 15 minutes (for example
// with an email code after "Forgot password?").
async function newPassword(st,q,id,signedInAt,now,iterations) {
  const a=await st.accountById(id)
  const fresh=now-signedInAt<15*minute
  if(!fresh && !(a.hash && same(await derive(String(q.current||''),a.salt,a.iterations),a.hash)))
    throw new Refused(a.hash?'Your current password is wrong.':'Sign in again, then set a password within 15 minutes.')
  await st.setPassword(id,await hashPassword(q,iterations))
}
function emailAddress(q) {
  const email=String(q.email||'').trim().toLowerCase()
  if(email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Refused('Enter a valid email address.')
  return email
}

// Username or email plus password.
async function signIn(st,q,now) {
  const name=String(q.username||'').trim().toLowerCase()
  const a=name.includes('@') ? await st.accountByEmail(name) : await st.account(name)
  const wrong=new Refused('Wrong username or password.')
  if(!a) { await derive(String(q.password||''),'none',1000); throw wrong }
  if(!a.hash) throw new Refused('This account has no password. Sign in with a passkey, Google or an email code.')
  if(a.locked_until>now) throw new Refused('Too many wrong passwords. Try again in 15 minutes.')
  if(!same(await derive(String(q.password||''),a.salt,a.iterations),a.hash)) {
    const n=a.failures+1
    await st.failures(a.username,n>=10?0:n,n>=10?now+15*minute:0)
    throw wrong
  }
  if(a.failures) await st.failures(a.username,0,0)
  return a.id
}

// Passkeys. The browser makes the key pair; we keep the public key (SPKI from getPublicKey())
// and check each sign-in signature. Attestation is not requested, so the key is self-declared,
// like a password the person picks. ES256 covers Apple, Google and most keys; RS256 Windows Hello.
const algorithms={'-7':{name:'ECDSA',namedCurve:'P-256',hash:'SHA-256'},'-257':{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'}}
const passkeyFailed=()=>new Refused('Passkey check failed. Try again.')
async function publicKey(key,alg) {
  if(!algorithms[alg]) throw new Refused('This passkey type is not supported.')
  try { return await crypto.subtle.importKey('spki',bytes(key),algorithms[alg],false,['verify']) }
  catch { throw passkeyFailed() }
}
// Authenticators sign ES256 in DER; WebCrypto wants r and s as two 32-byte numbers.
function rawSignature(der) {
  const out=new Uint8Array(64)
  let i=2
  if(der[0]!==0x30) throw passkeyFailed()
  for(const half of [0,32]) {
    if(der[i]!==2) throw passkeyFailed()
    let n=der.subarray(i+2,i+2+der[i+1])
    i+=2+der[i+1]
    while(n.length>32 && n[0]===0) n=n.subarray(1)
    if(n.length>32) throw passkeyFailed()
    out.set(n,half+32-n.length)
  }
  return out
}
async function passkeyOptions(st,q,origin,now,signedIn,emailLogin) {
  const challenge=b64(crypto.getRandomValues(new Uint8Array(32))), rpId=new URL(origin).hostname
  const expires=now+5*minute
  if(q.mode==='get') {
    await st.addChallenge({challenge,type:'webauthn.get',account:null,username:null,expires},now)
    return {challenge,rpId}
  }
  let account=signedIn, name=null
  if(signedIn) name=(await st.accountById(signedIn))?.username
  else {
    // With email sign-in on, a new account starts with a confirmed email (sendCode).
    if(emailLogin) throw new Refused('Confirm your email first.')
    name=username(q)
    if(await st.account(name)) throw taken()
    account=random(16)
  }
  if(!name) throw new Refused('Please sign in.',401)
  await st.addChallenge({challenge,type:'webauthn.create',account,username:signedIn?null:name,expires},now)
  return {challenge,rpId,userId:account,name}
}
// Common checks: the browser's signed client data names our page and a fresh challenge.
async function ceremony(st,q,type,origin,now) {
  let clientData,data
  try {
    clientData=bytes(q.clientData)
    data=JSON.parse(new TextDecoder().decode(clientData))
  } catch { throw passkeyFailed() }
  if(data.type!==type || data.origin!==origin || data.crossOrigin) throw passkeyFailed()
  const challenge=await st.takeChallenge(String(data.challenge),now)
  if(!challenge || challenge.type!==type) throw new Refused('Passkey request expired. Try again.')
  const auth=bytes(String(q.authData||''))
  const rpHash=hex(await crypto.subtle.digest('SHA-256',enc.encode(new URL(origin).hostname)))
  // Flags: user present (1) and verified by Face ID, fingerprint or screen lock (4).
  if(auth.length<37 || hex(auth.subarray(0,32))!==rpHash || (auth[32]&5)!==5) throw passkeyFailed()
  return {challenge,clientData,auth,counter:new DataView(auth.buffer).getUint32(33)}
}
async function passkeyCreate(st,q,origin,now,signedIn) {
  const {challenge,auth,counter}=await ceremony(st,q,'webauthn.create',origin,now)
  if(!(auth[32]&0x40) || auth.length<55) throw passkeyFailed()
  const length=auth[53]<<8|auth[54]
  const id=String(q.id||'')
  if(auth.length<55+length || b64(auth.subarray(55,55+length))!==id) throw passkeyFailed()
  const alg=Number(q.alg), key=String(q.publicKey||'')
  // Shown in the profile so people can tell their passkeys apart, e.g. "iPhone · Safari".
  const name=String(q.name||'').replace(/[^\p{L}\p{N} ·._-]/gu,'').trim().slice(0,40)||null
  await publicKey(key,alg)
  const account=challenge.account
  if(challenge.username) {
    if(await st.addAccount({username:challenge.username,id:account,created:now})!==1) throw taken()
  } else if(account!==signedIn) throw new Refused('Please sign in.',401)
  if(await st.addPasskey({id,account,key,alg,counter,created:now,name})!==1) {
    if(challenge.username) await st.dropAccount(account)
    throw new Refused('This passkey is already registered.')
  }
  return account
}
async function passkeyLogin(st,q,origin,now) {
  const {clientData,auth,counter}=await ceremony(st,q,'webauthn.get',origin,now)
  const pk=await st.passkey(String(q.id||''))
  if(!pk) throw new Refused('This passkey is not registered with Same Table.')
  const signed=new Uint8Array(auth.length+32)
  signed.set(auth)
  signed.set(new Uint8Array(await crypto.subtle.digest('SHA-256',clientData)),auth.length)
  let signature
  try { signature=bytes(String(q.signature||'')) } catch { throw passkeyFailed() }
  if(pk.alg===-7) signature=rawSignature(signature)
  if(!await crypto.subtle.verify(algorithms[pk.alg],await publicKey(pk.key,pk.alg),signature,signed)) throw passkeyFailed()
  if(await st.passkeyUsed(pk.id,counter,now)!==1) throw passkeyFailed()
  return pk.account
}

// Email codes: confirm a new address, sign in on a new phone, or add an email to an account.
// The answer is the same whether or not the address has an account.
async function sendCode(st,q,now,mail,signedIn,iterations) {
  if(!mail) throw new Refused('Email sign-in is not available yet.')
  const email=emailAddress(q)
  const owner=await st.accountByEmail(email)
  let purpose='none', account=null, name=null, password=null
  if(signedIn) {
    if(owner) throw new Refused(owner.id===signedIn?'This is already your email.':'This email belongs to another account.')
    purpose='add'; account=signedIn
  } else if(owner) {
    purpose='login'; account=owner.id
  } else if(q.username!==undefined) {
    name=username(q)
    if(q.password!==undefined) password=JSON.stringify(await hashPassword(q,iterations))
    if(await st.account(name)) throw taken()
    purpose='signup'; account=random(16)
  }
  const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0')
  if(!await st.putCode({email,hash:await sha(email+':'+code),purpose,account,username:name,password,expires:now+10*minute},now))
    throw new Refused('A code is on its way. Wait a minute before asking for another.')
  const text=purpose==='none'
    ?'Someone asked to sign in to Same Table with this address, but no account uses it. Open the app to create one.'
    :`Your Same Table code is ${code}. It works for 10 minutes.\n\nIf you didn’t ask for it, ignore this email.`
  try { await mail(email,purpose==='login'||purpose==='none'?'Your Same Table sign-in code':'Confirm your email for Same Table',text) }
  catch(error) { await st.dropCode(email); throw error }
  return {sent:true}
}
async function checkCode(st,q,now,signedIn) {
  const email=emailAddress(q)
  const row=await st.code(email)
  const wrong=new Refused('Wrong or expired code.')
  if(!row || row.expires<=now || row.purpose==='none') throw wrong
  const hash=await sha(email+':'+String(q.code||'').trim())
  if(!same(hash,row.hash)) {
    if(row.tries>=4) await st.dropCode(email)
    else await st.codeMiss(email)
    throw wrong
  }
  if(await st.takeCode(email,hash)!==1) throw wrong
  if(row.purpose==='login') return row.account
  if(row.purpose==='add') {
    if(row.account!==signedIn) throw wrong
    if(await st.setEmail(signedIn,email)!==1) throw new Refused('This email belongs to another account.')
    return signedIn
  }
  if(await st.addAccount({username:row.username,id:row.account,created:now,email,...(row.password?JSON.parse(row.password):{})})!==1)
    throw (await st.accountByEmail(email)) ? new Refused('This email belongs to another account.') : taken()
  return row.account
}
async function accountInfo(st,id,emailLogin) {
  const a=await st.accountById(id)
  const passkeys=(await st.passkeysOf(id)).map(k=>({id:k.id,name:k.name,created:k.created,used:k.used}))
  return {account:{username:a.username,email:a.email,passkeys,password:!!a.hash,google:!!a.google,emailLogin}}
}
// Removing a passkey never leaves an account without a way to sign in.
async function removePasskey(st,q,id,emailLogin) {
  const a=await st.accountById(id), keys=await st.passkeysOf(id), key=String(q.id||'')
  if(!keys.some(k=>k.id===key)) throw new Refused('This passkey is not on your account.')
  if(keys.length===1 && !a.hash && !a.google && !(a.email && emailLogin))
    throw new Refused('This passkey is your only way to sign in. Set a password first.')
  await st.dropPasskey(key,id)
}

// Google sign-in: authorization code flow with PKCE, no Google script on our pages.
// google = {id, secret} from the Google Cloud OAuth client; redirect URI <origin>/api/google.
// GET /api/google without a code starts; Google sends the person back with ?code&state.
// Returns {location, state} (state: value for the short-lived "google" cookie, '' clears it)
// and, after a successful sign-in, a new session token.
export async function googleRoute(st,url,stateCookie,{origin,google,now=Date.now(),get=fetch}) {
  const home=message=>({location:message?'/?error='+encodeURIComponent(message):'/',state:''})
  if(!google) return home('Google sign-in is not available yet.')
  const redirect=origin+'/api/google'
  if(!url.searchParams.has('code') && !url.searchParams.has('error')) {
    const state=random(16), verifier=b64(crypto.getRandomValues(new Uint8Array(32)))
    const auth=new URL('https://accounts.google.com/o/oauth2/v2/auth')
    for(const [k,v] of Object.entries({client_id:google.id,redirect_uri:redirect,response_type:'code',scope:'openid email',
      state,code_challenge:b64(await crypto.subtle.digest('SHA-256',enc.encode(verifier))),code_challenge_method:'S256',prompt:'select_account'}))
      auth.searchParams.set(k,v)
    return {location:auth.href,state:state+'.'+verifier}
  }
  const [saved,verifier]=String(stateCookie||'').split('.')
  if(url.searchParams.get('error')) return home('Google sign-in was cancelled.')
  if(!saved || !verifier || !same(String(url.searchParams.get('state')),saved)) return home('Google sign-in expired. Try again.')
  let claims
  try {
    const answer=await get('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({code:url.searchParams.get('code'),client_id:google.id,client_secret:google.secret,
        redirect_uri:redirect,grant_type:'authorization_code',code_verifier:verifier})})
    const token=await answer.json()
    // Straight from Google's token endpoint over TLS, so the ID token needs no signature check (OIDC 3.1.3.7).
    claims=answer.ok && JSON.parse(new TextDecoder().decode(bytes(token.id_token.split('.')[1])))
  } catch { claims=null }
  if(!claims || claims.aud!==google.id || !['https://accounts.google.com','accounts.google.com'].includes(claims.iss) ||
    !(claims.exp*1000>now) || !claims.sub) return home('Google sign-in failed. Try again.')
  const sub=String(claims.sub), email=claims.email_verified===true && claims.email ? String(claims.email).toLowerCase() : null
  let account=(await st.accountByGoogle(sub))?.id
  // A confirmed email that already has an account: link Google to it.
  if(!account && email) {
    const owner=await st.accountByEmail(email)
    if(owner && await st.setGoogle(owner.id,sub)===1) account=owner.id
  }
  if(!account) {
    account=random(16)
    const local=(email||'').split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g,'').slice(0,18)
    const base=local.length>=3?local:'diner'
    let made=false
    for(let i=0;i<6 && !made;i++)
      made=await st.addAccount({username:i?base+'-'+random(2):base,id:account,created:now,email,google:sub})===1
    if(!made) return home('Google sign-in failed. Try again.')
  }
  const session=random(32)
  await st.addSession(await sha(session),account,now+sessionDays*day)
  return {...home(''),session}
}

// Public map rows stay separate from the shared meal record. Each request gets
// a fresh, restricted view of the tiles intersecting this walk, never a global list.
async function localMap(st,loc,now){
  const area={loc,tiles:{},venues:new Map()}
  if(!loc)return area
  for(const {tile,fetched,data} of await st.tiles(tilesFor(loc))){
    area.tiles[tile]=fetched
    for(const p of JSON.parse(data))area.venues.set(venueId(p),p)
  }
  return area
}
async function refresh(st,area,now,get,background){
  const save=found=>Promise.all(found.map(row=>st.saveTile(row,now)))
  const job=fetchMissing(area,area.loc,get,now,undefined,save)
  // A slower, fuller Overpass answer may arrive after the reply: keep that save alive.
  background(job.then(found=>found.rest).catch(()=>{}))
  await save(await job)
}
// A new area is loaded before answering (up to `wait` ms), so the first screen already lists
// real places. A slower search goes on in the background. True when it finished in time.
async function loadFirst(st,area,now,get,background,wait){
  const job=refresh(st,area,now,get,background).then(()=>true,()=>true)
  let timer
  const done=await Promise.race([job,new Promise(r=>{timer=setTimeout(r,wait,false)})])
  clearTimeout(timer)
  if(!done) background(job)
  return done
}

// One API call. Returns {status, body, session}: session is a new token to set,
// '' to clear the cookie, or undefined to leave it. background(promise) keeps work alive.
// origin: this page's origin, for passkeys. mail(to,subject,text): sends email; null turns email codes off.
// google: {id, secret} or null; only tells the app whether to show "Continue with Google".
export async function handleApi(st,text,token,{now=Date.now(),live=true,background=p=>p,iterations=100000,reviewKey='',get=fetch,wait=9000,origin,mail=null,google=null}={}) {
  try {
    const q=JSON.parse(text)
    if(!q || typeof q!=='object' || typeof q.action!=='string') throw new Refused('Invalid request.')
    if(q.action==='review' || q.action==='review-close') {
      // Only with the operator key (REVIEW_KEY, at least 24 characters).
      if(!reviewKey || reviewKey.length<24 || !same(String(q.key||''),reviewKey)) throw new Refused('Wrong review key.',403)
      if(q.action==='review-close') await closeAccount(st,String(q.id||''),now)
      return {status:200,body:{people:reviewList(await reviewState(st),now)}}
    }
    if(q.action==='nearby'){
      const loc=position(q.loc)
      const from=Number.isSafeInteger(q.from) && Math.abs(q.from-now)<49*3600000?q.from:now
      const to=Number.isSafeInteger(q.to) && q.to>from && q.to-from<=day?q.to:from+3600000
      const minutes=walks.includes(q.walk)?q.walk:10
      let area=await localMap(st,loc,now)
      let status=live?mapStatus(area,loc,now):'unavailable'
      if(status==='loading' && await loadFirst(st,area,now,get,background,wait)) {
        area=await localMap(st,loc,now)
        status=mapStatus(area,loc,now)
      }
      return {status:200,body:{mapStatus:status,nearby:nearbyVenues(area.venues,loc,minutes,from,to)}}
    }
    let session
    const row=token && (await st.session(await sha(token)))
    let id=row && row.expires>now ? row.account : null
    const signedInAt=row ? row.expires-sessionDays*day : 0
    const signedOut={me:null,signedOut:true,emailLogin:!!mail,googleLogin:!!google}
    if(q.action==='passkey-options') return {status:200,body:await passkeyOptions(st,q,origin,now,id,!!mail)}
    if(q.action==='email-code') return {status:200,body:await sendCode(st,q,now,mail,id,iterations)}
    if(q.action==='account' && id) return {status:200,body:await accountInfo(st,id,!!mail)}
    if(q.action==='set-password' && id) {
      await newPassword(st,q,id,signedInAt,now,iterations)
      q.action='read'
    } else if(q.action==='passkey-remove' && id) {
      await removePasskey(st,q,id,!!mail)
      q.action='read'
    } else if(['register','login','passkey-login','passkey-create','email-verify'].includes(q.action)) {
      const who=q.action==='register' ? await signUp(st,q,now,iterations,!!mail) :
        q.action==='login' ? await signIn(st,q,now) :
        q.action==='passkey-login' ? await passkeyLogin(st,q,origin,now) :
        q.action==='passkey-create' ? await passkeyCreate(st,q,origin,now,id) : await checkCode(st,q,now,id)
      if(who!==id) {
        if(token) await st.dropSession(await sha(token))
        id=who
        session=random(32)
        await st.addSession(await sha(session),id,now+sessionDays*day)
      }
      q.action='read'
    } else if(q.action==='logout') {
      if(token) await st.dropSession(await sha(token))
      return {status:200,body:signedOut,session:''}
    }
    if(!id) return q.action==='read' ? {status:200,body:signedOut} :
      {status:401,body:{...signedOut,error:'Please sign in.'}}
    let area
    const body=await apply(st,async state=>{
      if(!live)return update(state,id,q,now)
      const loc=(q.action==='settings' || q.action==='profile') && q.loc!==undefined
        ?position(q.loc):state.users[id]?.loc
      area=await localMap(st,loc,now)
      return update(state,id,q,now,area.venues)
    })
    if(live && body.me?.located && (!body.plan || body.plan.status==='waiting')) {
      body.mapStatus=mapStatus(area,area.loc,now)
      if(body.mapStatus==='loading' && await loadFirst(st,area,now,get,background,wait)) {
        // Answer again with the places just found, for the same time window.
        const fresh=await apply(st,async state=>{
          area=await localMap(st,state.users[id]?.loc,now)
          return update(state,id,{action:'read',from:q.from,to:q.to},now,area.venues)
        })
        return {status:200,body:{...fresh,mapStatus:mapStatus(area,area.loc,now)},session}
      }
    }
    return {status:200,body,session}
  } catch(error) {
    if(error instanceof Refused) return {status:error.status,body:{error:error.message}}
    if(error.constructor===Error) return {status:400,body:{error:error.message}}
    if(error instanceof SyntaxError || error instanceof TypeError) return {status:400,body:{error:'Invalid request.'}}
    return {status:500,body:{error:'Could not save your changes.'}}
  }
}
