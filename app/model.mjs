import {windowHours} from './hours.mjs'
import {catalogue,centre,walk,venueId} from './places.mjs'

export function initial() {
  return {users:{}, meals:[], blocks:[], feedback:[], passes:[], points:[], removed:[]}
}

function check(ok, message='Check your details.') {
  if (!ok) throw new Error(message)
}

function profile({name,job,topics,gender,look}) {
  for (const value of [name,job,topics]) {
    check(typeof value === 'string' && value.trim() && value.length <= 80)
  }
  check(name.length <= 24 && ['Woman','Man','Nonbinary'].includes(gender))
  // [hair style, hair colour, skin, top, glasses, beard, stubble]; older avatars have no stubble value.
  check(Array.isArray(look) && (look.length === 6 || look.length === 7) &&
    [5,6,6,6].every((n,i)=>Number.isInteger(look[i]) && look[i]>=0 && look[i]<n) &&
    look.slice(4).every(x=>typeof x==='boolean'))
  return {name:name.trim(),job:job.trim(),topics:topics.trim(),gender,look}
}

// Live places fetched around people (live-places.mjs) are kept in the state, so every
// person and every restart sees the same venues with the same IDs.
export function learnPlaces(s,found,now=Date.now()) {
  s.venues??={}; s.tiles??={}
  for(const {tile,rows,partial} of found) {
    // A partial (fallback) tile is searched again after a day instead of a week.
    if(tile) s.tiles[tile]=partial ? now-6*24*3600000 : now
    for(const p of rows) {
      try { s.venues[venueId(p)]={name:p.name,lat:p.lat,lon:p.lon,osm:p.osm,...(p.hours?{hours:p.hours}:{})} } catch {}
    }
  }
}
function localPlaces(s) {
  const local=new Map(catalogue)
  for(const [id,p] of Object.entries(s.venues||{}))local.set(Number(id),p)
  return local
}

export const messageCount=6
export const walks=[5,10,15,20]
const minute=60000
const day=t=>new Date(t).toLocaleDateString('sv-SE',{timeZone:'Europe/Vienna'})
const pair=(a,b)=>[a,b].sort().join('/')
const includes=(meal,id)=>meal.host===id || meal.guest===id
const other=(m,id)=>m.host===id ? m.guest : m.host
const active=m=>['open','waiting','proposal','confirmed'].includes(m.status)
// Only the person's real (shared) location counts; without it nothing is near.
const here=u=>u.loc
const located=(...who)=>who.every(u=>u?.loc)
// R4: someone who asks for their own gender only meets people of the same self-declared gender.
const allows=(a,b)=>!(a.same || b.same) || a.gender===b.gender
// Rounded to about 100 m and never shown to anyone (R33).
export function position(loc) {
  const {lat,lon}=loc||{}
  check(Number.isFinite(lat) && Number.isFinite(lon) &&
    Math.abs(lat-centre.lat)<1 && Math.abs(lon-centre.lon)<1,'Same Table is currently available in the Vienna area.')
  return {lat:Math.round(lat*1000)/1000,lon:Math.round(lon*1000)/1000}
}
const reach=u=>u.walk || 10
// Rank by hours, then by the longer walk. Break ties near the midpoint.
function nearby(venues,start,end,...who) {
  if(!located(...who))return []
  const hours=windowHours(start,end)
  const midpoint={
    lat:who.reduce((v,u)=>v+here(u).lat,0)/who.length,
    lon:who.reduce((v,u)=>v+here(u).lon,0)/who.length
  }
  const candidates=[]
  for(const [i,p] of venues){
    if(Math.abs(p.lat-midpoint.lat)>.014 || Math.abs(p.lon-midpoint.lon)>.021)continue
    const walks=who.map(u=>walk(here(u),p))
    if(walks.some((t,k)=>t>reach(who[k])))continue
    const status=hours(p.hours)
    if(status==='closed')continue
    candidates.push({i,unknown:status==='unknown',far:Math.max(...walks),mid:walk(midpoint,p)})
  }
  return candidates.sort((a,b)=>a.unknown-b.unknown || a.far-b.far || a.mid-b.mid || a.i-b.i)
    .map(x=>x.i)
}
function available(venues,i,start,end,...who){
  const p=venues.get(i)
  return p && located(...who) && who.every(u=>walk(here(u),p)<=reach(u)) &&
    windowHours(start,end)(p.hours)!=='closed'
}

// Hidden points (R25). Five within 30 days close the account for good (R26).
function point(s,user,why,now) {
  s.points.push({user,why,at:now})
  const recent=s.points.filter(p=>p.user===user && now-p.at<30*24*60*minute)
  if(recent.length>=5) close(s,user,'points',now)
}
export function close(s,user,why,now=Date.now()) {
  const u=s.users[user]
  if(!u || u.closed) return
  u.closed={why,at:now}
  for(const m of s.meals) if(active(m) && includes(m,user)) {
    m.status='cancelled'
    for(const src of s.meals.filter(x=>m.sources?.includes(x.id) && x.host!==user)) src.status='waiting'
  }
}

function match(s,now,venues,viewer) {
  for(const a of s.meals) {
    if(a.status!=='waiting') continue
    const A=s.users[a.host]
    let options
    const b=s.meals.find(b=> b!==a && b.status==='waiting' &&
      allows(s.users[a.host],s.users[b.host]) &&
      (a.host===viewer || b.host===viewer) &&
      !s.blocks.includes(pair(a.host,b.host)) &&
      !s.passes.some(p=>p.day===day(now) && p.pair===pair(a.host,b.host)) &&
      Math.min(a.end,b.end)-Math.max(a.start,b.start)>=30*minute &&
      (options=nearby(venues,Math.max(a.start,b.start),Math.min(a.end,b.end),A,s.users[b.host]).slice(0,3)).length)
    if(!b) continue
    const picker=a.pick ? a.host : b.pick ? b.host : null
    a.status=b.status='paired'
    s.meals.push({id:crypto.randomUUID(),host:a.host,guest:b.host,picker,options,
      start:Math.max(a.start,b.start),end:Math.min(a.end,b.end),
      place:picker ? null : options[0], yes:[],status:'proposal',messages:[],sources:[a.id,b.id]})
  }
}

// Guest discovery has no user, seat, or profile data.
export function nearbyVenues(venues,loc,minutes,from,to){
  const who={loc,walk:minutes}
  return nearby(venues,from,to,who).slice(0,12).map(i=>{
    const p=venues.get(i)
    return {i,name:p.name,osm:p.osm,walk:walk(loc,p),hours:windowHours(from,to)(p.hours)}
  })
}

export function update(s,id,q,now=Date.now(),venues=localPlaces(s)) {
  s.points??=[]; s.removed??=[]
  const {users,meals}=s
  for(const m of meals.filter(active)) {
    if(m.status==='proposal' && now>=m.start-15*minute) {
      m.status='expired'
      for(const src of meals.filter(x=>m.sources.includes(x.id))) src.status='waiting'
    } else if(now>=m.end) m.status=m.status==='confirmed'?'done':'expired'
  }
  for(const m of meals) {
    if(m.status==='waiting' && m.start<=now+15*minute ||
       m.status==='open' && !m.late && m.start<=now) m.status='expired'
  }
  check(!users[id]?.closed || q.action==='read','This account has been closed.')
  const current=()=>meals.find(m=>active(m)&&includes(m,id))
  // Require a new fix after inactivity. An active meal keeps its original origin.
  if(users[id]?.loc && !current() && now-(users[id].locatedAt||0)>30*minute) {
    delete users[id].loc
    delete users[id].locatedAt
  }
  const m=meals.find(x=>x.id===q.id)
  const mine=m && includes(m,id)
  // Reads users[id] each time: a new profile must not see a stale empty one.
  const visible=x=>{
    const me=users[id], host=users[x.host]
    return x.status==='open' && x.host!==id && !host.closed && allows(me,host) &&
      !s.blocks.includes(pair(id,x.host)) && !s.removed.some(r=>r.id===x.id && r.user===id) &&
      available(venues,x.place,x.start,x.end,host,me)
  }
  if(q.action==='profile') {
    const data=profile(q), me=users[id]
    check(!current() || data.gender===me.gender,'Finish your plan before changing this.')
    users[id]={...me,...data,same:me?.same??false}
    // The location can come with the profile (asked for when signing up).
    if(q.loc!==undefined && !current()){
      users[id].loc=position(q.loc)
      users[id].locatedAt=now
    }
  } else if(q.action!=='read') {
    const me=users[id]
    check(me,'Create a profile first.')
    switch(q.action) {
      case 'settings': {
        check(!current(),'Finish your plan before changing your starting point.')
        check(walks.includes(q.walk))
        if(q.loc!==undefined) {
          me.loc=position(q.loc)
          me.locatedAt=now
        }
        if(q.gender!==undefined){
          check(['Woman','Man','Nonbinary'].includes(q.gender))
          me.gender=q.gender
        }
        me.walk=q.walk
        break
      }
      case 'post': {
        check(me.loc,'Share your location first.')
        check(!current(),'You already have a plan.')
        const {start,end,place}=q
        check(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&
          start>now && end-start>=30*minute && end<=now+49*60*minute &&
          [day(now),day(now+24*60*minute)].includes(day(start)) && day(start)===day(end),
          'Choose at least 30 minutes today or tomorrow.')
        check(place===null || available(venues,place,start,end,me),'Choose a café within your walk and opening hours.')
        check(place!==null || start>now+15*minute,'Allow more than 15 minutes for replies.')
        me.same=!!q.same
        meals.push({id:crypto.randomUUID(),host:id,start,end,place,pick:!!q.pick,
          late:!!q.late,status:place===null?'waiting':'open',messages:[]})
        break
      }
      case 'join':
        check(!current() && m && visible(m) && (!q.same || me.gender===users[m.host].gender),
          'This seat is unavailable.')
        m.saved=venues.get(m.place)
        m.guest=id
        m.status='confirmed'
        break
      case 'remove':
        // The host takes the seat back and gets a hidden point (R19).
        check(mine && m.host===id && !m.sources && m.guest && m.status==='confirmed')
        s.removed.push({id:m.id,user:m.guest})
        delete m.guest
        m.messages=[]
        m.status=m.late || m.start>now ? 'open' : 'cancelled'
        point(s,id,'removed a guest',now)
        break
      case 'yes':
        check(mine && m.status==='proposal' && !m.yes.includes(id))
        if(m.picker && !m.yes.length) {
          check(id===m.picker && m.options.includes(q.place))
          m.place=q.place
        }
        check(available(venues,m.place,m.start,m.end,users[m.host],users[m.guest]),'Venue unavailable. Choose another plan.')
        m.saved=venues.get(m.place)
        m.yes.push(id)
        if(m.yes.length===2) m.status='confirmed'
        break
      case 'skip':
        check(mine && m.status==='proposal')
        check(s.passes.filter(p=>p.by===id && p.day===day(now)).length<3,'Daily skip limit reached.')
        s.passes.push({by:id,day:day(now),pair:pair(id,other(m,id))})
        m.status='declined'
        for(const src of meals.filter(x=>m.sources.includes(x.id))) src.status='waiting'
        break
      case 'message':
        check(mine && m.status==='confirmed' && Number.isInteger(q.code) && q.code>=0 && q.code<messageCount)
        m.messages.push({by:id,code:q.code,at:now})
        m.messages=m.messages.slice(-12)
        break
      case 'cancel':
        check(mine && active(m))
        // Letting someone down less than 30 minutes before gives a point (R23).
        if(other(m,id) && ['proposal','confirmed'].includes(m.status) && m.start-now<30*minute)
          point(s,id,'late cancel',now)
        m.status='cancelled'
        if(m.sources && m.yes.length<2) {
          const src=meals.find(x=>m.sources.includes(x.id)&&x.host!==id)
          src.status='waiting'
        }
        break
      case 'block':
        check(m && (visible(m) || mine && m.guest))
        s.blocks.push(pair(id,other(m,id)))
        if(mine && active(m)) m.status='cancelled'
        break
      case 'dismiss':
        check(m && m.host===id && m.status==='expired')
        m.seen=true
        break
      case 'feedback':
        check(mine && m.status==='done' && [0,1,2,3].includes(q.code) &&
          !s.feedback.some(f=>f.by===id&&f.id===m.id))
        s.feedback.push({by:id,about:other(m,id),id:m.id,code:q.code,note:String(q.note||'').slice(0,400),at:now})
        if(q.code===1) point(s,other(m,id),'no-show',now)
        break
      default: check(false)
    }
  }
  const me=users[id]
  if(!me) return {me:null}
  if(me.closed) return {me:null,closed:true}
  match(s,now,venues,id)
  function spot(i,start,end,guest,saved){
    if(i==null)return null
    const p=saved||venues.get(i)
    if(!p)return {i,name:'Venue unavailable',hours:'closed',walk:'–'}
    return {i,name:p.name,osm:p.osm,walk:me.loc?walk(here(me),p):'–',
      guestWalk:guest?.loc && current()?.status==='proposal'?walk(here(guest),p):undefined,hours:windowHours(start,end)(p.hours)}
  }
  function view(x) {
    if(!x) return null
    const person=users[other(x,id)]
    const {status,start,end}=x
    return {id:x.id,status,start,end,place:spot(x.place,start,end,person,x.saved),host:x.host===id,late:!!x.late,
      person:person && {name:person.name,job:person.job,topics:person.topics,look:person.look,
        sameGender:person.gender===me.gender},
      options:x.options?.filter(i=>available(venues,i,start,end,me,person)).map(i=>spot(i,start,end,person)),removable:x.host===id && !x.sources && !!x.guest,
      pick:x.picker===id,wantsPick:!!x.pick,ready:!x.picker || x.picker===id || !!x.yes?.length,
      accepted:x.yes?.includes(id),messages:x.messages.map(t=>({mine:t.by===id,code:t.code,at:t.at}))}
  }
  const past=meals.findLast(x=>x.status==='done' && includes(x,id) &&
    !s.blocks.includes(pair(id,other(x,id))) && !s.feedback.some(f=>f.by===id&&f.id===x.id))
  // Your own seat or search that ran out with nobody, until you dismiss it (or 12 hours pass).
  const ended=!current() && meals.findLast(x=>x.host===id && x.status==='expired' && !x.sources && !x.seen && now-x.end<12*60*minute)
  // My table → History: meals that happened, your seats and searches that ran out, and cancellations.
  // Internal steps (paired searches, passed or expired suggestions) and blocked people stay out.
  const history=meals.filter(x=>includes(x,id) && !(x.guest && s.blocks.includes(pair(id,other(x,id)))) &&
    (x.status==='done' || x.status==='cancelled' || x.status==='expired' && !x.sources && x.host===id))
    .slice(-12).reverse().map(view)
  const from=Number.isSafeInteger(q.from) && Math.abs(q.from-now)<49*60*minute?q.from:now
  const to=Number.isSafeInteger(q.to) && q.to>from && q.to-from<=24*60*minute?q.to:from+60*minute
  const {closed,loc,locatedAt,...profileData}=me
  return {me:{...profileData,walk:reach(me),located:!!loc,same:!!me.same},plan:view(current()),past:view(past),ended:view(ended),history,
    // While searching, the cafés for the search window (to switch to an open seat); else for the chosen time.
    nearby:(cur=>!cur?nearby(venues,from,to,me).slice(0,12).map(i=>spot(i,from,to)):
      cur.status==='waiting'?nearby(venues,cur.start,cur.end,me).slice(0,12).map(i=>spot(i,cur.start,cur.end)):[])(current()),
    window:[from,to],
    seats:meals.filter(visible).sort((a,b)=>a.start-b.start).map(view)}
}
