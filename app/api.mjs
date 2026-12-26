// The API behind both servers: the local Node server (server.mjs, SQLite file) and
// Cloudflare Pages Functions (functions/api.js, Cloudflare D1). Same SQL, same rules.
//
// Accounts: username with a password (PBKDF2-SHA256), a passkey (WebAuthn, checked here with
// WebCrypto) or Google. Once a mail sender is configured, a 6-digit email code confirms the
// address at sign-up and signs in when a password is forgotten or on a new phone.
import {initial,update,position,nearbyVenues,walks,close,forget,exportOf,Invalid} from './model.mjs'
import {venueId} from './places.mjs'
import {fetchMissing,mapStatus,tilesFor,fallbackTTL} from './live-places.mjs'
import {newKeys,subscription,send,news,searching} from './push.mjs'


const enc=new TextEncoder()
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)))
const sha=async t=>hex(await crypto.subtle.digest('SHA-256',enc.encode(t)))
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const bytes=s=>Uint8Array.from(atob(String(s).replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
const minute=60000
const day=24*3600000
export const sessionDays=180
// The session token from a Cookie header, or undefined.
export const sessionToken=cookie=>cookie?.match(/(?:^|; *)session=([a-f0-9]{64})(?:;|$)/)?.[1]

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
  'CREATE TABLE IF NOT EXISTS osm_tiles (tile TEXT PRIMARY KEY, fetched INTEGER NOT NULL, data TEXT NOT NULL, partial INTEGER NOT NULL DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, body TEXT, version INTEGER NOT NULL DEFAULT 0)',
  `CREATE TABLE IF NOT EXISTS accounts (username TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, salt TEXT NOT NULL,
    hash TEXT NOT NULL, iterations INTEGER NOT NULL, created INTEGER NOT NULL, email TEXT, google TEXT)`,
  'CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, account TEXT NOT NULL, expires INTEGER NOT NULL)',
  `CREATE TABLE IF NOT EXISTS passkeys (id TEXT PRIMARY KEY, account TEXT NOT NULL, key TEXT NOT NULL,
    alg INTEGER NOT NULL, counter INTEGER NOT NULL, created INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0, name TEXT)`,
  'CREATE INDEX IF NOT EXISTS passkeys_account ON passkeys(account)',
  `CREATE TABLE IF NOT EXISTS challenges (challenge TEXT PRIMARY KEY, type TEXT NOT NULL, account TEXT,
    username TEXT, expires INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS codes (email TEXT PRIMARY KEY, hash TEXT NOT NULL, purpose TEXT NOT NULL,
    account TEXT, username TEXT, password TEXT, expires INTEGER NOT NULL, sent INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0)`,
  'CREATE INDEX IF NOT EXISTS sessions_account ON sessions(account)',
  // Rate limits: key (e.g. 'login:<ip>') → requests in the window that ends at reset.
  'CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset INTEGER NOT NULL)',
  // Totals per day, link tag (?ref=, e.g. reddit-wien) and event. Never linked to a person.
  'CREATE TABLE IF NOT EXISTS counts (day TEXT NOT NULL, source TEXT NOT NULL, event TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day,source,event))',
  // Browsers that get alerts (push.mjs), with the language to write in. Tied to the session: signing out ends them.
  `CREATE TABLE IF NOT EXISTS push (endpoint TEXT PRIMARY KEY, account TEXT NOT NULL, session TEXT NOT NULL,
    p256dh TEXT NOT NULL, auth TEXT NOT NULL, lang TEXT NOT NULL, created INTEGER NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS push_account ON push(account)',
  'CREATE TABLE IF NOT EXISTS push_keys (id INTEGER PRIMARY KEY, body TEXT NOT NULL)'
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
      // Map tiles saved before fallback rows were marked.
      try { await db('ALTER TABLE osm_tiles ADD COLUMN partial INTEGER NOT NULL DEFAULT 0',[],'run') } catch {}
      await db('CREATE UNIQUE INDEX IF NOT EXISTS accounts_email ON accounts(email)',[],'run')
      await db('CREATE UNIQUE INDEX IF NOT EXISTS accounts_google ON accounts(google)',[],'run')
    },
    tiles:keys=>db('SELECT tile,fetched,data FROM osm_tiles WHERE tile IN ('+keys.map(()=>'?').join(',')+')',keys,'all'),
    // Fallback (partial) rows count for an hour and never replace a full Overpass tile: over an
    // expired full tile they only postpone the next search, keeping its rows.
    saveTile:({tile,rows,partial},now)=>db(
      `INSERT INTO osm_tiles(tile,fetched,data,partial) VALUES(?,?,?,?) ON CONFLICT(tile) DO UPDATE SET fetched=excluded.fetched,
        data=CASE WHEN excluded.partial=0 OR osm_tiles.partial=1 THEN excluded.data ELSE osm_tiles.data END,
        partial=CASE WHEN excluded.partial=0 OR osm_tiles.partial=1 THEN excluded.partial ELSE 0 END
        WHERE excluded.fetched>osm_tiles.fetched`,
      [tile,partial?now-7*day+fallbackTTL:now,JSON.stringify(rows),partial?1:0],'run'),
    // One more request under key: true while at most max fall in the current window of ms.
    // One statement, so parallel requests cannot all read the same count.
    hit:async(key,max,ms,now)=>(await db(`INSERT INTO limits (key,count,reset) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET
      count=CASE WHEN limits.reset<=? THEN 1 ELSE limits.count+1 END, reset=CASE WHEN limits.reset<=? THEN excluded.reset ELSE limits.reset END
      RETURNING count`,[key,now+ms,now,now],'first')).count<=max,
    count:(day,source,event)=>db('INSERT INTO counts (day,source,event,n) VALUES (?,?,?,1) ON CONFLICT(day,source,event) DO UPDATE SET n=n+1',[day,source,event],'run'),
    counts:()=>db('SELECT day,source,event,n FROM counts ORDER BY day,source,event',[],'all'),
    clearLimit:key=>db('DELETE FROM limits WHERE key=?',[key],'run'),
    // Whether a limit key (see hit) is still in its window.
    free:key=>db('DELETE FROM limits WHERE key=?',[key],'run'),
    held:async(key,now)=>!!await db('SELECT 1 AS x FROM limits WHERE key=? AND reset>?',[key,now],'first'),
    // The app's one push key pair; the first request makes it.
    async pushKeys() {
      const read=()=>db('SELECT body FROM push_keys WHERE id=1',[],'first')
      let row=await read()
      if(!row) {
        await db('INSERT INTO push_keys (id,body) VALUES (1,?) ON CONFLICT DO NOTHING',[JSON.stringify(await newKeys())],'run')
        row=await read()
      }
      return JSON.parse(row.body)
    },
    addPush:(p,account,session,now)=>db(`INSERT INTO push (endpoint,account,session,p256dh,auth,lang,created) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(endpoint) DO UPDATE SET account=excluded.account, session=excluded.session, p256dh=excluded.p256dh, auth=excluded.auth, lang=excluded.lang, created=excluded.created`,
      [p.endpoint,account,session,p.p256dh,p.auth,p.lang,now],'run'),
    // Only browsers that are still signed in, the 5 newest.
    pushOf:(account,now)=>db(`SELECT p.endpoint,p.p256dh,p.auth,p.lang FROM push p JOIN sessions s ON s.token=p.session AND s.account=p.account
      WHERE p.account=? AND s.expires>? ORDER BY p.created DESC LIMIT 5`,[account,now],'all'),
    dropPush:endpoint=>db('DELETE FROM push WHERE endpoint=?',[endpoint],'run'),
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
    // Account deletion: everything stored under the account, its email and its username, then the account.
    async forgetAccount(a) {
      const email=a.email??''
      await db('DELETE FROM passkeys WHERE account=?',[a.id],'run')
      await db('DELETE FROM sessions WHERE account=?',[a.id],'run')
      await db('DELETE FROM push WHERE account=?',[a.id],'run')
      await db('DELETE FROM challenges WHERE account=? OR username=?',[a.id,a.username],'run')
      await db('DELETE FROM codes WHERE account=? OR email=?',[a.id,email],'run')
      await db(`DELETE FROM limits WHERE key IN (?,?,?) OR substr(key,1,length(?))=? OR substr(key,1,length(?))=?`,
        ['password:'+a.username,'password:'+email,'export:'+a.id,'sent:'+email+' ','sent:'+email+' ','code:'+email+' ','code:'+email+' '],'run')
      await db('DELETE FROM accounts WHERE id=?',[a.id],'run')
    },
    sessionCount:async(a,now)=>(await db('SELECT COUNT(*) AS n FROM sessions WHERE account=? AND expires>?',[a,now],'first')).n,
    setEmail:(id,e)=>db('UPDATE accounts SET email=? WHERE id=? AND NOT EXISTS (SELECT 1 FROM accounts WHERE email=?)',[e,id,e],'run'),
    setGoogle:(id,g)=>db('UPDATE accounts SET google=? WHERE id=? AND google IS NULL',[g,id],'run'),
    setPassword:(id,p)=>db('UPDATE accounts SET salt=?, hash=?, iterations=? WHERE id=?',[p.salt,p.hash,p.iterations,id],'run'),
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
    // A new code replaces the old one (how often is up to sendCode's limits).
    async putCode(c,now) {
      await db('DELETE FROM codes WHERE expires<?',[now],'run')
      await db(`INSERT INTO codes (email,hash,purpose,account,username,password,expires,sent) VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(email) DO UPDATE SET hash=excluded.hash, purpose=excluded.purpose, account=excluded.account,
        username=excluded.username, password=excluded.password, expires=excluded.expires, sent=excluded.sent, tries=0`,
        [c.email,c.hash,c.purpose,c.account,c.username,c.password,c.expires,now],'run')
    },
    // Uses up one of the 5 tries before the guess is compared: the row while tries are left, else null.
    tryCode:(e,now)=>db('UPDATE codes SET tries=tries+1 WHERE email=? AND tries<5 AND expires>? RETURNING *',[e,now],'first'),
    takeCode:(e,hash)=>db('DELETE FROM codes WHERE email=? AND hash=?',[e,hash],'run'),
    // Expired sessions, their alerts and rate limits are cleared whenever someone signs in.
    async addSession(t,id,expires,now) {
      await db('DELETE FROM sessions WHERE expires<=?',[now],'run')
      await db('DELETE FROM push WHERE session NOT IN (SELECT token FROM sessions)',[],'run')
      await db('DELETE FROM limits WHERE reset<=?',[now],'run')
      await db('INSERT INTO sessions (token,account,expires) VALUES (?,?,?)',[t,id,expires],'run')
    },
    session:t=>db('SELECT account, expires FROM sessions WHERE token=?',[t],'first'),
    dropSession:t=>db('DELETE FROM sessions WHERE token=?',[t],'run'),
    // Every session of an account except keep (a token hash, or '' for all).
    dropSessions:(account,keep)=>db('DELETE FROM sessions WHERE account=? AND token<>?',[account,keep],'run')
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
// Rate limit per key (usually per IP address, see handleApi's ip option).
async function limit(st,key,max,ms,now) {
  if(!await st.hit(key,max,ms,now)) throw new Refused('Too many tries. Wait a few minutes and try again.',429)
}

// Read, change and write the shared state; retry if someone else wrote in between.
// changed(before,after) runs once, after a write that went through.
async function apply(st,change,changed) {
  for(let tries=0;tries<8;tries++) {
    const row=await st.state()
    const state=row?JSON.parse(row.body):initial()
    const result=await change(state)
    const next=JSON.stringify(state)
    if(next===row?.body) return result
    if(await st.putState(next,row?row.version:null)) {
      if(row) changed?.(JSON.parse(row.body),state)
      return result
    }
  }
  throw new Refused('Busy, please try again.',503)
}

// Operator review (R29): people with reports or hidden points, newest first.
const codes=['All good','Did not show up','Unwanted flirting','Something felt off','Rude or offensive']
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
// Also signs the person out everywhere.
export async function closeAccount(st,id,now=Date.now(),changed) {
  await apply(st,s=>{
    if(!s.users[id]) throw new Refused('No such person.')
    close(s,id,'operator',now)
  },changed)
  await st.dropSessions(id,'')
}

const taken=()=>new Refused('This username is taken.')
function username(q) {
  const name=String(q.username||'').trim().toLowerCase()
  if(!/^[a-z0-9._-]{3,24}$/.test(name)) throw new Refused('Choose a username with 3–24 letters, numbers, dots, dashes or underscores.')
  return name
}
async function hashPassword(q,iterations) {
  const password=String(q.password||'')
  if(password.length<8 || password.length>200) throw new Refused('Choose a password with at least 8 characters.')
  const salt=random(16)
  return {salt,hash:await derive(password,salt,iterations),iterations}
}
// Sign-up with a password. With email codes on, this goes through sendCode instead.
async function signUp(st,q,now,iterations,emailLogin,ip) {
  if(emailLogin) throw new Refused('Confirm your email first.')
  const name=username(q)
  await limit(st,'signup:'+ip,20,3600000,now)
  const secret=await hashPassword(q,iterations), id=random(16)
  if(await st.addAccount({username:name,id,created:now,...secret})!==1) throw taken()
  return id
}
// Password checks count tries per typed name (username or email): 10, then 15 minutes' wait.
// The try is counted before the slow hash, so parallel guesses cannot slip past. Counting per
// name, not per account, keeps unknown names identical and never shows that a username and an
// email belong together; an account so gets 10 tries per name it has.
async function passwordMatches(st,a,name,password,now,iterations) {
  if(!await st.hit('password:'+name,10,15*minute,now)) throw new Refused('Too many wrong passwords. Try again in 15 minutes.',429)
  if(!a?.hash) { await derive(password,'none',iterations); return false }
  if(!same(await derive(password,a.salt,a.iterations),a.hash)) return false
  await st.clearLimit('password:'+name)
  return true
}
// Changing a password or an email needs the current password, or a sign-in in the last 15 minutes
// (for example with an email code after "Forgot password?").
async function recentSignIn(st,q,a,signedInAt,now,iterations,what) {
  if(now-signedInAt<15*minute) return
  if(!a.hash) throw new Refused(`Sign in again, then ${what} within 15 minutes.`)
  if(!await passwordMatches(st,a,a.username,String(q.current||''),now,iterations)) throw new Refused('Your current password is wrong.')
}
// A new password also signs out every other device (keep: this session's token hash).
async function newPassword(st,q,id,signedInAt,now,iterations,keep) {
  const a=await st.accountById(id)
  await recentSignIn(st,q,a,signedInAt,now,iterations,'set a password')
  await st.setPassword(id,await hashPassword(q,iterations))
  await st.dropSessions(id,keep)
}
function emailAddress(q) {
  const email=String(q.email||'').trim().toLowerCase()
  if(email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Refused('Enter a valid email address.')
  return email
}

// Username or email plus password. Unknown names, accounts without a password and wrong
// passwords get the same answer after the same work, so nobody learns who has an account.
async function signIn(st,q,now,iterations,ip) {
  const name=String(q.username||'').trim().toLowerCase().slice(0,254)
  await limit(st,'login:'+ip,30,15*minute,now)
  const a=name.includes('@') ? await st.accountByEmail(name) : await st.account(name)
  if(!await passwordMatches(st,a,name,String(q.password||''),now,iterations)) throw new Refused('Wrong username or password.')
  return a.id
}

// Passkeys. The browser makes the key pair; we keep the public key (SPKI from getPublicKey())
// and check each sign-in signature. Attestation is not requested, so the key is self-declared,
// like a password the person picks. ES256 covers Apple, Google and most keys; RS256 Windows Hello.
const algorithms={'-7':{name:'ECDSA',namedCurve:'P-256',hash:'SHA-256'},'-257':{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'}}
const passkeyFailed=()=>new Refused('Passkey check failed. Try again.')
async function publicKey(key,alg,extractable=false) {
  if(!algorithms[alg]) throw new Refused('This passkey type is not supported.')
  try { return await crypto.subtle.importKey('spki',bytes(key),algorithms[alg],extractable,['verify']) }
  catch { throw passkeyFailed() }
}
// Just enough CBOR for a COSE key: numbers, byte and text strings (as bytes), maps. Returns [value, next index].
function cbor(b,i) {
  if(i>=b.length) throw passkeyFailed()
  const major=b[i]>>5, info=b[i++]&31
  let n=info
  if(info===24) n=b[i++]
  else if(info===25) { n=b[i]<<8|b[i+1]; i+=2 }
  else if(info===26) { n=(b[i]<<24>>>0)+(b[i+1]<<16|b[i+2]<<8|b[i+3]); i+=4 }
  else if(info>23) throw passkeyFailed()
  if(i>b.length) throw passkeyFailed()
  if(major===0) return [n,i]
  if(major===1) return [-1-n,i]
  if(major===2 || major===3) {
    if(i+n>b.length) throw passkeyFailed()
    return [b.subarray(i,i+n),i+n]
  }
  if(major!==5) throw passkeyFailed()
  const map=new Map()
  for(let k=0,key,value;k<n;k++) {
    [key,i]=cbor(b,i);
    [value,i]=cbor(b,i)
    map.set(key,value)
  }
  return [map,i]
}
// The key the browser reported (SPKI) must be the one in the signed authenticator data (COSE),
// and RSA keys need at least 2048 bits.
async function sameKey(cose,key,alg) {
  const jwk=await crypto.subtle.exportKey('jwk',await publicKey(key,alg,true))
  const m=cbor(cose,0)[0]
  if(!(m instanceof Map)) throw passkeyFailed()
  const field=k=>{
    let v=m.get(k)
    if(!(v instanceof Uint8Array)) throw passkeyFailed()
    while(alg!==-7 && v.length>1 && v[0]===0) v=v.subarray(1)
    return v
  }
  if(m.get(3)!==alg) throw passkeyFailed()
  if(alg===-7 ? m.get(1)===2 && m.get(-1)===1 && b64(field(-2))===jwk.x && b64(field(-3))===jwk.y :
    m.get(1)===3 && b64(field(-1))===jwk.n && b64(field(-2))===jwk.e && (field(-1).length>256 || field(-1).length===256 && field(-1)[0]>=0x80))
    return
  throw passkeyFailed()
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
async function passkeyOptions(st,q,origin,now,signedIn,emailLogin,ip) {
  const challenge=b64(crypto.getRandomValues(new Uint8Array(32))), rpId=new URL(origin).hostname
  const expires=now+5*minute
  if(q.mode==='get') {
    await st.addChallenge({challenge,type:'webauthn.get',account:null,username:null,expires},now)
    return {challenge,rpId}
  }
  let account=signedIn, name=null, excludeCredentials
  if(signedIn) {
    name=(await st.accountById(signedIn))?.username
    // The browser then refuses to make a second passkey for this account on the same device.
    excludeCredentials=(await st.passkeysOf(signedIn)).map(k=>k.id)
  } else {
    // With email sign-in on, a new account starts with a confirmed email (sendCode).
    if(emailLogin) throw new Refused('Confirm your email first.')
    name=username(q)
    await limit(st,'signup:'+ip,20,3600000,now)
    if(await st.account(name)) throw taken()
    account=random(16)
  }
  if(!name) throw new Refused('Please sign in.',401)
  await st.addChallenge({challenge,type:'webauthn.create',account,username:signedIn?null:name,expires},now)
  return {challenge,rpId,userId:account,name,...excludeCredentials&&{excludeCredentials}}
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
  await sameKey(auth.subarray(55+length),key,alg)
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
  if(!pk) throw new Refused('This passkey is not registered with Bissn.')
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
// The answer is the same whether or not the address has an account:
// - everything the request could get wrong (address, username, password) is checked first;
// - the limits (one a minute, 5 an hour) count per address and IP, for every request, so they
//   answer alike and someone else's requests never block the owner's own;
// - an address with nothing to confirm (no account, or someone else's when signed in) gets no
//   mail and its stored code, if any, stays untouched;
// - the mail goes out in the background, so a slow or failing mail service shows nothing.
// Changing an email that is already set needs a recent sign-in or the current password.
async function sendCode(st,q,now,mail,signedIn,signedInAt,iterations,ip,background) {
  if(!mail) throw new Refused('Email sign-in is not available yet.')
  const email=emailAddress(q)
  const name=!signedIn && q.username!==undefined ? username(q) : null
  await limit(st,'mail:'+ip,20,3600000,now)
  if(name && await st.account(name)) throw taken()
  const password=name && q.password!==undefined ? JSON.stringify(await hashPassword(q,iterations)) : null
  if(signedIn) {
    const a=await st.accountById(signedIn)
    if(a.email===email) throw new Refused('This is already your email.')
    if(a.email) await recentSignIn(st,q,a,signedInAt,now,iterations,'change your email')
  }
  if(!await st.hit('sent:'+email+' '+ip,1,minute,now)) throw new Refused('A code is on its way. Wait a minute before asking for another.')
  await limit(st,'code:'+email+' '+ip,5,3600000,now)
  const owner=await st.accountByEmail(email)
  const [purpose,account]=signedIn ? (owner?[]:['add',signedIn]) : owner ? ['login',owner.id] : name ? ['signup',random(16)] : []
  if(!purpose) return {sent:true}
  const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0')
  await st.putCode({email,hash:await sha(email+':'+code),purpose,account,username:name,password,expires:now+10*minute},now)
  background(mail(email,purpose==='login'?'Your Bissn sign-in code':'Confirm your email for Bissn',
    `Your Bissn code is ${code}. It works for 10 minutes.\n\nIf you didn’t ask for it, ignore this email.`)
    .catch(error=>console.error('Email code not sent:',error.message)))
  return {sent:true}
}
// A guess first uses up one of the code's 5 tries, in one statement, so parallel guesses
// cannot get more than 5 compares; the fifth miss ends the code. Codes come from many places
// (see sendCode), so guesses are also limited per IP.
async function checkCode(st,q,now,signedIn,mail,ip,background) {
  const email=emailAddress(q)
  const wrong=new Refused('Wrong or expired code.')
  await limit(st,'verify:'+ip,30,3600000,now)
  const row=await st.tryCode(email,now)
  if(!row) throw wrong
  const hash=await sha(email+':'+String(q.code||'').trim())
  if(!same(hash,row.hash)) {
    if(row.tries>=5) await st.takeCode(email,row.hash)
    throw wrong
  }
  if(await st.takeCode(email,hash)!==1) throw wrong
  if(row.purpose==='login') return row.account
  if(row.purpose==='add') {
    if(row.account!==signedIn) throw wrong
    const a=await st.accountById(signedIn)
    if(await st.setEmail(signedIn,email)!==1) throw new Refused('This email belongs to another account.')
    // The old address hears about the change, in case it was not its owner.
    if(a.email && mail) background(mail(a.email,'Your Bissn email was changed',
      `The email of your Bissn account ${a.username} is now ${email}.\n\nIf you didn’t do this, sign in with your password or a passkey and change it back.`)
      .catch(error=>console.error('Email change notice not sent:',error.message)))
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
// Download my data (GDPR Art. 15/20): the account row without secrets, plus what the meal state holds.
async function exportData(st,id,now) {
  await limit(st,'export:'+id,10,3600000,now)
  const a=await st.accountById(id)
  const iso=t=>t?new Date(t).toISOString():null
  const passkeys=(await st.passkeysOf(id)).map(k=>({name:k.name,created:iso(k.created),used:iso(k.used)}))
  return {account:{username:a.username,email:a.email,created:iso(a.created),google:!!a.google,passkeys,
    sessions:await st.sessionCount(id,now),alertDevices:(await st.pushOf(id,now)).length},...exportOf(await reviewState(st),id,now)}
}
// Delete my account (GDPR Art. 17): needs a recent sign-in or the password. Meals first, so a
// failure there leaves the account in place to try again; then every row of the account.
async function deleteAccount(st,q,id,signedInAt,now,iterations,changed) {
  const a=await st.accountById(id)
  await recentSignIn(st,q,a,signedInAt,now,iterations,'delete your account')
  await apply(st,s=>{forget(s,id,now)},changed)
  await st.forgetAccount(a)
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
// and, after a successful sign-in, a new session token. The session cookie (SameSite=Strict) is
// only sent with the start, so its hash rides along in the state cookie and that session ends
// once the new one exists. Errors go back as a short code the app turns into a sentence.
export async function googleRoute(st,url,stateCookie,{origin,google,now=Date.now(),get=fetch,session:previous}) {
  const home=code=>({location:code?'/?error=google-'+code:'/',state:''})
  if(!google) return home('unavailable')
  const redirect=origin+'/api/google'
  if(!url.searchParams.has('code') && !url.searchParams.has('error')) {
    const state=random(16), verifier=b64(crypto.getRandomValues(new Uint8Array(32)))
    const auth=new URL('https://accounts.google.com/o/oauth2/v2/auth')
    for(const [k,v] of Object.entries({client_id:google.id,redirect_uri:redirect,response_type:'code',scope:'openid email',
      state,code_challenge:b64(await crypto.subtle.digest('SHA-256',enc.encode(verifier))),code_challenge_method:'S256',prompt:'select_account'}))
      auth.searchParams.set(k,v)
    return {location:auth.href,state:state+'.'+verifier+(previous?'.'+await sha(previous):'')}
  }
  const [saved,verifier,old]=String(stateCookie||'').split('.')
  if(url.searchParams.get('error')) return home('cancelled')
  if(!saved || !verifier || !same(String(url.searchParams.get('state')),saved)) return home('expired')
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
    !(claims.exp*1000>now) || !claims.sub) return home('failed')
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
    if(!made) return home('failed')
  }
  if(old) await st.dropSession(old)
  const session=random(32)
  await st.addSession(await sha(session),account,now+sessionDays*day,now)
  return {...home(''),session}
}

// Public map rows stay separate from the shared meal record. Each request gets
// a fresh, restricted view of the tiles intersecting this walk, never a global list.
async function localMap(st,loc,now){
  const area={loc,tiles:{},venues:new Map()}
  if(!loc)return area
  for(const {tile,fetched,data} of await st.tiles(tilesFor(loc))){
    area.tiles[tile]=fetched
    for(const p of JSON.parse(data)){
      let id
      try{id=venueId(p)}catch{continue}
      area.venues.set(id,p)
    }
  }
  return area
}
// Searches are shared through the database, so they hold across Worker instances.
const gate=st=>({take:(key,ms,now)=>st.hit(key,1,ms,now),held:(key,now)=>st.held(key,now),free:key=>st.free(key)})
async function refresh(st,area,now,get,background){
  const save=found=>Promise.all(found.map(row=>st.saveTile(row,now)))
  const job=fetchMissing(area,area.loc,get,now,undefined,save,undefined,gate(st))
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

// Sends alerts to every signed-in browser of the people concerned. A failure is logged, never shown.
async function deliver(st,alerts,origin,now,post) {
  let keys
  await Promise.all(alerts.map(async a=>{
    const subs=await st.pushOf(a.to,now)
    if(!subs.length) return
    keys??=st.pushKeys()
    for(const sub of subs) {
      try { if(!await send(sub,{...a,...a[sub.lang==='de'?'de':'en']},{keys:await keys,origin,now,post})) await st.dropPush(sub.endpoint) }
      catch(error) { console.error('Alert not sent:',error.message) }
    }
  }))
}

// One API call. Returns {status, body, session}: session is a new token to set,
// '' to clear the cookie, or undefined to leave it. background(promise) keeps work alive.
// origin: this page's origin, for passkeys. mail(to,subject,text): sends email; null turns email codes off.
// google: {id, secret} or null; only tells the app whether to show "Continue with Google".
// The link tag a visitor came with (?ref=reddit-wien): short, lower case, letters, digits and dashes only.
export const sourceOf=v=>typeof v==='string' && /^[a-z0-9-]{1,24}$/.test(v) ? v : 'direct'
const dayOf=t=>new Date(t).toISOString().slice(0,10)
// Counting never breaks a request.
const tally=async(st,q,event,now)=>{try{await st.count(dayOf(now),sourceOf(q.src),event)}catch{}}
export async function handleApi(st,text,token,{now=Date.now(),live=true,background=p=>p,iterations=100000,reviewKey='',get=fetch,wait=9000,origin,mail=null,google=null,ip=''}={}) {
  let action
  // Alerts go out after the answer, so nobody waits for a push service.
  const watch=actor=>(before,after)=>{
    const alerts=news(before,after,actor), again=searching(before,after,actor)
    if(!alerts.length && !again.length) return
    background((async()=>{
      await deliver(st,alerts,origin,now,get)
      for(const person of again) {
        const found=[]
        await lookFor(person,(b,a)=>found.push(...news(b,a,null)))
        await deliver(st,found,origin,now,get)
      }
    })().catch(error=>console.error('Alerts failed:',error.message)))
  }
  const lookFor=(person,changed)=>apply(st,async state=>{
    if(!state.users[person]) return
    if(!live) return void update(state,person,{action:'read'},now)
    update(state,person,{action:'read'},now,(await localMap(st,state.users[person].loc,now)).venues)
  },changed)
  try {
    const q=JSON.parse(text)
    if(!q || typeof q!=='object' || typeof q.action!=='string') throw new Refused('Invalid request.')
    action=q.action.slice(0,40)
    if(q.action==='client-error') {
      // A browser error, signed in or out: one sanitised log line (README: Errors), nothing stored.
      // Over 20 an hour per address the answer stays the same, but nothing is logged.
      if(await st.hit('error:'+ip,20,3600000,now)) {
        const clean=(v,max)=>(typeof v==='string'?v:'').split(/[?#]/)[0].slice(0,max)
        console.error('Client error',JSON.stringify({message:clean(q.message,300),where:clean(q.where,120).split('/').pop(),
          page:clean(q.page,120),agent:clean(q.agent,120)}))
      }
      return {status:200,body:{ok:true}}
    }
    if(q.action==='visit') {
      // First visit of a browser with a link tag; a few per address and hour count.
      if(await st.hit('visit:'+ip,5,3600000,now)) await tally(st,q,'visit',now)
      return {status:200,body:{ok:true}}
    }
    if(q.action==='stats') {
      if(!reviewKey || reviewKey.length<24 || !same(String(q.key||''),reviewKey)) throw new Refused('Wrong review key.',403)
      return {status:200,body:{counts:await st.counts()}}
    }
    if(q.action==='review' || q.action==='review-close') {
      // Only with the operator key (REVIEW_KEY, at least 24 characters).
      if(!reviewKey || reviewKey.length<24 || !same(String(q.key||''),reviewKey)) throw new Refused('Wrong review key.',403)
      if(q.action==='review-close') await closeAccount(st,String(q.id||''),now,watch(String(q.id||'')))
      return {status:200,body:{people:reviewList(await reviewState(st),now)}}
    }
    if(q.action==='nearby'){
      const loc=position(q.loc)
      const from=Number.isSafeInteger(q.from) && Math.abs(q.from-now)<49*3600000?q.from:now
      const to=Number.isSafeInteger(q.to) && q.to>from && q.to-from<=day?q.to:from+3600000
      const minutes=walks.includes(q.walk)?q.walk:10
      // Anyone may search, so each address gets a limited number of searches a minute.
      if(!await st.hit('nearby:'+ip,30,minute,now)) throw new Refused('Too many searches. Try again in a minute.',429)
      let area=await localMap(st,loc,now)
      let status=live?await mapStatus(area,loc,now,gate(st)):'unavailable'
      if(status==='loading' && await loadFirst(st,area,now,get,background,wait)) {
        area=await localMap(st,loc,now)
        status=await mapStatus(area,loc,now,gate(st))
      }
      return {status:200,body:{mapStatus:status,nearby:nearbyVenues(area.venues,loc,minutes,from,to,q.tz)}}
    }
    let session
    const hashed=token ? await sha(token) : ''
    const row=hashed && (await st.session(hashed))
    let id=row && row.expires>now ? row.account : null
    const signedInAt=row ? row.expires-sessionDays*day : 0
    const signedOut={me:null,signedOut:true,emailLogin:!!mail,googleLogin:!!google}
    if(q.action==='passkey-options' || q.action==='passkey-create') await limit(st,'passkey:'+ip,60,10*minute,now)
    if(q.action==='passkey-options') return {status:200,body:await passkeyOptions(st,q,origin,now,id,!!mail,ip)}
    if(q.action==='email-code') return {status:200,body:await sendCode(st,q,now,mail,id,signedInAt,iterations,ip,background)}
    if(q.action==='account' && id) return {status:200,body:await accountInfo(st,id,!!mail)}
    if(q.action==='push-key' && id) return {status:200,body:{key:(await st.pushKeys()).public}}
    if(q.action==='push-subscribe' && id) {
      await limit(st,'push:'+ip,30,3600000,now)
      const sub=subscription(q)
      if(!sub) throw new Refused('This browser cannot get alerts.')
      await st.addPush({...sub,lang:q.lang==='de'?'de':'en'},id,hashed,now)
      return {status:200,body:{ok:true}}
    }
    if(q.action==='export' && id) return {status:200,body:await exportData(st,id,now)}
    if(q.action==='delete-account' && id) {
      await deleteAccount(st,q,id,signedInAt,now,iterations,watch(id))
      return {status:200,body:{...signedOut,deleted:true},session:''}
    }
    if(q.action==='set-password' && id) {
      await newPassword(st,q,id,signedInAt,now,iterations,hashed)
      q.action='read'
    } else if(q.action==='passkey-remove' && id) {
      await removePasskey(st,q,id,!!mail)
      q.action='read'
    } else if(['register','login','passkey-login','passkey-create','email-verify'].includes(q.action)) {
      const who=q.action==='register' ? await signUp(st,q,now,iterations,!!mail,ip) :
        q.action==='login' ? await signIn(st,q,now,iterations,ip) :
        q.action==='passkey-login' ? await passkeyLogin(st,q,origin,now) :
        q.action==='passkey-create' ? await passkeyCreate(st,q,origin,now,id) : await checkCode(st,q,now,id,mail,ip,background)
      if(who!==id) {
        if(hashed) await st.dropSession(hashed)
        id=who
        session=random(32)
        await st.addSession(await sha(session),id,now+sessionDays*day,now)
      }
      q.action='read'
    } else if(q.action==='logout') {
      if(hashed) await st.dropSession(hashed)
      return {status:200,body:signedOut,session:''}
    }
    if(!id) return q.action==='read' ? {status:200,body:signedOut} :
      {status:401,body:{...signedOut,error:'Please sign in.'}}
    let area, firstProfile=false
    const body=await apply(st,async state=>{
      // A sign-up counts once the person has made their profile (any sign-in method).
      firstProfile=q.action==='profile' && !state.users?.[id]
      if(!live)return update(state,id,q,now)
      const loc=(q.action==='settings' || q.action==='profile') && q.loc!==undefined
        ?position(q.loc):state.users[id]?.loc
      area=await localMap(st,loc,now)
      return update(state,id,q,now,area.venues)
    },watch(id))
    // Tables put up and meals agreed, per link tag.
    if(firstProfile && body.me) await tally(st,q,'signup',now)
    if(q.action==='post') await tally(st,q,'table',now)
    if(q.action==='join' || q.action==='yes' && body.plan?.status==='confirmed') await tally(st,q,'meal',now)
    if(live && body.me?.located && (!body.plan || body.plan.status==='waiting')) {
      body.mapStatus=await mapStatus(area,area.loc,now,gate(st))
      if(body.mapStatus==='loading' && await loadFirst(st,area,now,get,background,wait)) {
        // Answer again with the places just found, for the same time window.
        const fresh=await apply(st,async state=>{
          area=await localMap(st,state.users[id]?.loc,now)
          return update(state,id,{action:'read',from:q.from,to:q.to},now,area.venues)
        },watch(id))
        return {status:200,body:{...fresh,mapStatus:await mapStatus(area,area.loc,now,gate(st))},session}
      }
    }
    return {status:200,body,session}
  } catch(error) {
    if(error instanceof Refused) return {status:error.status,body:{error:error.message}}
    if(error instanceof Invalid) return {status:400,body:{error:error.message}}
    if(error instanceof SyntaxError || error instanceof TypeError) return {status:400,body:{error:'Invalid request.'}}
    // Anything else (database, network) stays on the server: logged with the action name, never the request.
    console.error('API error',action,error?.stack||error)
    return {status:500,body:{error:'Could not save your changes.'}}
  }
}
