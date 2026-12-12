// The API behind both servers: the local Node server (server.mjs, SQLite file) and
// Cloudflare Pages Functions (functions/api.js, Cloudflare D1). Same SQL, same rules.
//
// Accounts: username + password only. There is no email, so a forgotten password cannot be
// reset: the person creates a new account. Passwords are stored as PBKDF2-SHA256 hashes.
import {initial,update,learnPlaces} from './model.mjs'
import {fetchMissing,lookFor} from './live-places.mjs'
import {centre} from './places.mjs'

const enc=new TextEncoder()
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)))
const sha=async t=>hex(await crypto.subtle.digest('SHA-256',enc.encode(t)))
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
  'CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, body TEXT, version INTEGER NOT NULL DEFAULT 0)',
  `CREATE TABLE IF NOT EXISTS accounts (username TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, salt TEXT NOT NULL,
    hash TEXT NOT NULL, iterations INTEGER NOT NULL, created INTEGER NOT NULL,
    failures INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0)`,
  'CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, account TEXT NOT NULL, expires INTEGER NOT NULL)'
]

// db(sql,params,'first'|'run') → row | number of changed rows. Adapters below.
export function store(db) {
  return {
    async init() {
      for(const sql of schema) await db(sql,[],'run')
      // Older local databases have no version column yet.
      try { await db('ALTER TABLE state ADD COLUMN version INTEGER NOT NULL DEFAULT 0',[],'run') } catch {}
    },
    state:()=>db('SELECT body, version FROM state WHERE id=1',[],'first'),
    // Optimistic write: only succeeds if nobody wrote since we read (one seat, one guest).
    async putState(body,version) {
      if(version===null) return await db('INSERT INTO state (id,body,version) VALUES (1,?,1) ON CONFLICT DO NOTHING',[body],'run')===1
      return await db('UPDATE state SET body=?, version=version+1 WHERE id=1 AND version=?',[body,version],'run')===1
    },
    account:u=>db('SELECT * FROM accounts WHERE username=?',[u],'first'),
    addAccount:a=>db('INSERT INTO accounts (username,id,salt,hash,iterations,created) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING',
      [a.username,a.id,a.salt,a.hash,a.iterations,a.created],'run'),
    failures:(u,n,until)=>db('UPDATE accounts SET failures=?, locked_until=? WHERE username=?',[n,until,u],'run'),
    addSession:(t,id,expires)=>db('INSERT INTO sessions (token,account,expires) VALUES (?,?,?)',[t,id,expires],'run'),
    session:t=>db('SELECT account, expires FROM sessions WHERE token=?',[t],'first'),
    dropSession:t=>db('DELETE FROM sessions WHERE token=?',[t],'run')
  }
}
export const sqliteDb=database=>async(sql,params,mode)=>{
  const statement=database.prepare(sql)
  return mode==='first' ? statement.get(...params)??null : Number(statement.run(...params).changes)
}
export const d1Db=d1=>async(sql,params,mode)=>{
  const statement=d1.prepare(sql).bind(...params)
  return mode==='first' ? await statement.first() : (await statement.run()).meta.changes
}

class Refused extends Error {constructor(message,status=400){super(message);this.status=status}}

// Read, change and write the shared state; retry if someone else wrote in between.
async function apply(st,change) {
  for(let tries=0;tries<8;tries++) {
    const row=await st.state()
    const state=row?JSON.parse(row.body):initial()
    const result=change(state)
    const next=JSON.stringify(state)
    if(next===row?.body || await st.putState(next,row?row.version:null)) return result
  }
  throw new Refused('Busy, please try again.',503)
}

async function signUp(st,q,now,iterations) {
  const username=String(q.username||'').trim().toLowerCase()
  const password=String(q.password||'')
  if(!/^[a-z0-9._-]{3,24}$/.test(username)) throw new Refused('Choose a username with 3–24 letters, numbers, dots, dashes or underscores.')
  if(password.length<8 || password.length>200) throw new Refused('Choose a password with at least 8 characters.')
  const salt=random(16), id=random(16)
  const hash=await derive(password,salt,iterations)
  if(await st.addAccount({username,id,salt,hash,iterations,created:now})!==1) throw new Refused('This username is taken.')
  return id
}
async function signIn(st,q,now) {
  const username=String(q.username||'').trim().toLowerCase()
  const a=await st.account(username)
  const wrong=new Refused('Wrong username or password.')
  if(!a) { await derive(String(q.password||''),'none',1000); throw wrong }
  if(a.locked_until>now) throw new Refused('Too many wrong passwords. Try again in 15 minutes.')
  if(!same(await derive(String(q.password||''),a.salt,a.iterations),a.hash)) {
    const n=a.failures+1
    await st.failures(username,n>=10?0:n,n>=10?now+15*60000:0)
    throw wrong
  }
  if(a.failures) await st.failures(username,0,0)
  return a.id
}

// One API call. Returns {status, body, session}: session is a new token to set,
// '' to clear the cookie, or undefined to leave it. background(promise) keeps work alive.
export async function handleApi(st,text,token,{now=Date.now(),live=true,background=p=>p,iterations=100000}={}) {
  try {
    const q=JSON.parse(text)
    if(!q || typeof q!=='object' || typeof q.action!=='string') throw new Refused('Invalid request.')
    let session
    let id=token && (await st.session(await sha(token)))
    id=id && id.expires>now ? id.account : null
    if(q.action==='register' || q.action==='login') {
      id=q.action==='register' ? await signUp(st,q,now,iterations) : await signIn(st,q,now)
      session=random(32)
      await st.addSession(await sha(session),id,now+sessionDays*day)
      q.action='read'
    } else if(q.action==='logout') {
      if(token) await st.dropSession(await sha(token))
      return {status:200,body:{me:null,signedOut:true},session:''}
    }
    if(!id) return q.action==='read' ? {status:200,body:{me:null,signedOut:true}} :
      {status:401,body:{error:'Please sign in.',signedOut:true}}
    if(live) {
      const seen=await st.state(), s=seen?JSON.parse(seen.body):initial()
      // Live places around this person (R39), loaded in the background: the answer never waits.
      background(fetchMissing(s,lookFor(s,id,q,centre)).then(found=>
        found.length && apply(st,state=>learnPlaces(state,found,now))).catch(()=>{}))
    }
    const body=await apply(st,state=>update(state,id,q,now))
    return {status:200,body,session}
  } catch(error) {
    if(error instanceof Refused) return {status:error.status,body:{error:error.message}}
    if(error.constructor===Error) return {status:400,body:{error:error.message}}
    if(error instanceof SyntaxError || error instanceof TypeError) return {status:400,body:{error:'Invalid request.'}}
    return {status:500,body:{error:'Could not save your changes.'}}
  }
}
