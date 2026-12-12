// The API behind both servers: the local Node server (server.mjs, SQLite file) and
// Cloudflare Pages Functions (functions/api.js, Cloudflare D1). Same SQL, same rules.
//
// Accounts: username + password only. There is no email, so a forgotten password cannot be
// reset: the person creates a new account. Passwords are stored as PBKDF2-SHA256 hashes.
import {initial,update,position,nearbyVenues,walks,close} from './model.mjs'
import {venueId} from './places.mjs'
import {fetchMissing,mapStatus,tilesFor} from './live-places.mjs'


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
  'CREATE TABLE IF NOT EXISTS osm_tiles (tile TEXT PRIMARY KEY, fetched INTEGER NOT NULL, data TEXT NOT NULL)',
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
export async function handleApi(st,text,token,{now=Date.now(),live=true,background=p=>p,iterations=100000,reviewKey='',get=fetch,wait=9000}={}) {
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
