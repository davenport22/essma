import {windowHours,homeZone,validZone} from './hours.mjs'
import {catalogue,walk,venueId,foodGroup,foodGroups,diets} from './places.mjs'
import {fallbackTTL} from './live-places.mjs'

export function initial() {
  return {users:{}, meals:[], blocks:[], feedback:[], passes:[], points:[], removed:[]}
}

// A request the person can fix; the API answers 400 with this message.
export class Invalid extends Error {}
function check(ok, message='Check your details.') {
  if (!ok) throw new Invalid(message)
}

function profile({name,job,topics,gender,look,food,diet}) {
  for (const value of [name,job,topics]) {
    check(typeof value === 'string' && value.trim() && value.length <= 80)
  }
  check(name.length <= 24 && ['Woman','Man','Nonbinary'].includes(gender))
  // [hair style, hair colour, skin, top, glasses, beard, stubble]; older avatars have no stubble value.
  check(Array.isArray(look) && (look.length === 6 || look.length === 7) &&
    [5,6,6,6].every((n,i)=>Number.isInteger(look[i]) && look[i]>=0 && look[i]<n) &&
    look.slice(4).every(x=>typeof x==='boolean'))
  // Food preferences only sort places and partners; empty means anything is fine. Left out: unchanged.
  check(food===undefined || Array.isArray(food) && food.every(f=>foodGroups.includes(f)) && new Set(food).size===food.length)
  check(diet===undefined || diets.includes(diet))
  return {name:name.trim(),job:job.trim(),topics:topics.trim(),gender,look,
    ...(food?{food:foodGroups.filter(f=>food.includes(f))}:{}),...(diet?{diet}:{})}
}

// Live places fetched around people (live-places.mjs) are kept in the state, so every
// person and every restart sees the same venues with the same IDs.
export function learnPlaces(s,found,now=Date.now()) {
  s.venues??={}; s.tiles??={}
  for(const {tile,rows,partial} of found) {
    // A partial (fallback) tile is searched again after an hour instead of a week.
    if(tile) s.tiles[tile]=partial ? now-7*24*3600000+fallbackTTL : now
    for(const p of rows) {
      try { s.venues[venueId(p)]={name:p.name,lat:p.lat,lon:p.lon,osm:p.osm,...(p.kind?{kind:p.kind}:{}),...(p.hours?{hours:p.hours}:{}),
        ...(p.addr?{addr:p.addr}:{}),...(p.cuisine?{cuisine:p.cuisine}:{}),...(p.veg?{veg:p.veg}:{})} } catch {}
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
const month=30*24*60*minute
// Each person's own time zone (sent by their phone); older accounts without one keep Vienna.
const zone=u=>u?.tz || homeZone
const day=(t,tz=homeZone)=>new Date(t).toLocaleDateString('sv-SE',{timeZone:tz})
// The next calendar day where the person is, also across clock changes (a day can have 23 or 25 hours).
const tomorrow=(t,tz=homeZone)=>{
  for(let h=20;h<=28;h++){const d=day(t+h*60*minute,tz);if(d!==day(t,tz))return d}
  return day(t+24*60*minute,tz)
}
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
  check(Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat)<=85 && Math.abs(lon)<=180,'Location not recognised.')
  return {lat:Math.round(lat*1000)/1000,lon:Math.round(lon*1000)/1000}
}
const reach=u=>u.walk || 10
const likes=u=>u.food || []
const diet=u=>u.diet || 'any'
// How well a place suits someone: 1 for a liked food group (or anything), 1 more for food that fits their diet.
const suits=(u,group,veg)=>(!likes(u).length || likes(u).includes(group) ? 1 : 0) +
  (diet(u)==='vegetarian' && veg || diet(u)==='vegan' && veg==='vegan' ? 1 : 0)
// Shared food groups of two people; anything counts as one.
const shared=(a,b)=>!likes(a).length || !likes(b).length ? 1 : likes(a).filter(f=>likes(b).includes(f)).length
// What the client shows about a place's food.
const dish=p=>({...(p.cuisine?.length?{cuisine:p.cuisine[0].replaceAll('_',' ')}:{}),food:foodGroup(p),...(p.veg?{veg:p.veg}:{})})
// Rank by food preferences, then hours, then by the longer walk. Break ties near the midpoint.
function nearby(venues,start,end,...who) {
  if(!located(...who))return []
  const hours=windowHours(start,end,zone(who[0]))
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
    const group=foodGroup(p)
    candidates.push({i,score:who.reduce((v,u)=>v+suits(u,group,p.veg),0),unknown:status==='unknown',far:Math.max(...walks),mid:walk(midpoint,p)})
  }
  return candidates.sort((a,b)=>b.score-a.score || a.unknown-b.unknown || a.far-b.far || a.mid-b.mid || a.i-b.i)
    .map(x=>x.i)
}
function available(venues,i,start,end,...who){
  const p=venues.get(i)
  return p && located(...who) && who.every(u=>walk(here(u),p)<=reach(u)) &&
    windowHours(start,end,zone(who[0]))(p.hours)!=='closed'
}

// Hidden points (R25). Five within 30 days close the account for good (R26).
function point(s,user,why,now) {
  s.points.push({user,why,at:now})
  const recent=s.points.filter(p=>p.user===user && now-p.at<30*24*60*minute)
  if(recent.length>=5) close(s,user,'points',now)
}
// A guest who leaves a joined seat (not a matched plan) gives it back: the host keeps the seat,
// open for others (or cancelled once started, unless late joins are allowed). A cancelled copy
// keeps the join in both histories.
const seat=m=>!m.sources && m.place!=null
function leave(s,m,now) {
  if(!m.late && m.start<=now) return void(m.status='cancelled')
  s.meals.push({...m,id:crypto.randomUUID(),status:'cancelled',messages:[]})
  delete m.guest
  m.messages=[]
  m.status='open'
  m.left=true
}
export function close(s,user,why,now=Date.now()) {
  const u=s.users[user]
  if(!u || u.closed) return
  u.closed={why,at:now}
  endMeals(s,user,now)
}
// A closed or deleted person's active meals end: joined seats reopen, their own seats and plans
// are cancelled and the partners' searches wait again. Nobody gets a point for it.
function endMeals(s,user,now) {
  for(const m of s.meals.filter(m=>active(m) && includes(m,user))) {
    if(seat(m) && m.guest===user) { leave(s,m,now); continue }
    m.status='cancelled'
    for(const src of s.meals.filter(x=>m.sources?.includes(x.id) && x.host!==user)) src.status='waiting'
  }
}

// Shown in place of someone who deleted their account.
export const gone='deleted'
const deletedPerson={name:'Deleted account',job:'',topics:'',look:[0,3,1,5,false,false]}
const inPair=(p,id)=>p.split('/').includes(id)
// Erasure (Art. 17). Meals shared with someone stay in the partner's history with the person
// replaced by `gone`; their feedback about others stays for review, unsigned. Idempotent.
export function forget(s,id,now=Date.now()) {
  s.points??=[]; s.removed??=[]; s.passes??=[]
  endMeals(s,id,now)
  const swap=x=>x===id?gone:x
  s.meals=s.meals.filter(m=>{
    if(!includes(m,id)) return true
    const partner=other(m,id)
    if(!partner || partner===gone) return false
    m.host=swap(m.host); m.guest=swap(m.guest)
    if(m.picker) m.picker=swap(m.picker)
    if(m.yes) m.yes=m.yes.map(swap)
    for(const t of m.messages) t.by=swap(t.by)
    return true
  })
  delete s.users[id]
  s.points=s.points.filter(p=>p.user!==id)
  s.blocks=s.blocks.filter(p=>!inPair(p,id))
  s.passes=s.passes.filter(p=>p.by!==id && !inPair(p.pair,id))
  s.removed=s.removed.filter(r=>r.user!==id)
  s.feedback=s.feedback.filter(f=>f.about!==id)
  for(const f of s.feedback) f.by=swap(f.by)
}
// Access and portability (Art. 15/20): what the meal state holds about id. Other people appear
// only by first name.
export function exportOf(s,id,now=Date.now()) {
  const u=s.users[id]
  if(!u) return null
  const when=t=>t==null?null:new Date(t).toISOString(), venues=localPlaces(s)
  return {exportedAt:when(now),
    profile:{name:u.name,job:u.job,topics:u.topics,gender:u.gender,sameGender:!!u.same,look:u.look,walk:reach(u),food:likes(u),diet:diet(u),
      closed:u.closed?{why:u.closed.why,at:when(u.closed.at)}:null},
    location:u.loc?{lat:u.loc.lat,lon:u.loc.lon,at:when(u.locatedAt)}:null,
    timeZone:u.tz||null,
    meals:s.meals.filter(m=>includes(m,id)).map(m=>{
      const o=other(m,id)
      return {id:m.id,role:m.host===id?'host':'guest',status:m.status,start:when(m.start),end:when(m.end),
        place:(m.saved||venues.get(m.place))?.name??null,
        with:o?{name:s.users[o]?s.users[o].name.split(/\s+/)[0]:deletedPerson.name}:null,
        messages:m.messages.filter(t=>t.by===id).map(t=>({code:t.code,at:when(t.at)}))}
    }),
    feedbackGiven:s.feedback.filter(f=>f.by===id).map(f=>({code:f.code,note:f.note,at:when(f.at),meal:f.id})),
    reportsAboutYou:s.feedback.filter(f=>f.about===id && f.code>0).map(f=>({code:f.code,at:when(f.at)})),
    points:(s.points||[]).filter(p=>p.user===id).map(p=>({reason:p.why,at:when(p.at)})),
    blocked:s.blocks.filter(p=>inPair(p,id)).length,
    skips:(s.passes||[]).filter(p=>p.by===id).map(p=>({day:p.day}))}
}

// A suggestion starts at least 30 minutes from now (rounded up to 5 minutes), so the other
// person has 15 minutes to answer before the R15 cut-off, but never so late that less than
// 30 minutes are left. A search stays open until 15 minutes before its start, or longer
// while a 30-minute meal still fits after the 30 minutes for replies.
const soon=now=>Math.ceil((now+30*minute)/(5*minute))*5*minute
const closes=m=>Math.max(m.start-15*minute,m.end-60*minute)
// Only the viewer's search is matched. Its partner is the earliest eligible search sharing the
// most food groups with the viewer; preferences never exclude anyone. The earlier search hosts.
function match(s,now,venues,viewer) {
  const me=s.users[viewer], most=likes(me).length || 1
  for(const mine of s.meals.filter(m=>m.host===viewer && m.status==='waiting')) {
    let best, before=true
    for(const o of s.meals) {
      if(o===mine) { before=false; continue }
      const them=s.users[o.host]
      if(o.status!=='waiting' || !allows(me,them) ||
        s.blocks.includes(pair(viewer,o.host)) ||
        s.passes.some(p=>p.day===day(now,zone(me)) && p.pair===pair(viewer,o.host))) continue
      const both=shared(me,them)
      if(best && both<=best.both) continue
      const end=Math.min(mine.end,o.end), start=Math.max(mine.start,o.start,Math.min(soon(now),end-30*minute))
      if(end-start<30*minute) continue
      const [a,b]=before ? [o,mine] : [mine,o]
      const options=nearby(venues,start,end,s.users[a.host],s.users[b.host]).slice(0,3)
      if(!options.length) continue
      best={a,b,both,options,start,end}
      if(both>=most) break
    }
    if(!best) continue
    const {a,b,options,start,end}=best
    // The app always picks the place for a match: the nearest café that suits both (R10).
    const picker=null
    a.status=b.status='paired'
    s.meals.push({id:crypto.randomUUID(),host:a.host,guest:b.host,picker,options,start,end,
      place:picker ? null : options[0], yes:[],status:'proposal',messages:[],sources:[a.id,b.id]})
  }
}

function expire(s,now) {
  for(const m of s.meals.filter(active)) {
    if(m.status==='proposal' && now>=m.start-15*minute) {
      // R15: both searches go back to waiting and the picker gets the next one, not the same person again today.
      m.status='expired'
      const tz=zone(s.users[m.host])
      s.passes.push({day:day(now,tz),tz,pair:pair(m.host,m.guest)})
      for(const src of s.meals.filter(x=>m.sources.includes(x.id))) src.status='waiting'
    } else if(now>=m.end) m.status=m.status==='confirmed'?'done':'expired'
  }
  for(const m of s.meals) {
    if(m.status==='waiting' && now>=closes(m) ||
       m.status==='open' && !m.late && m.start<=now) m.status='expired'
  }
}

// All meals live in one stored record, so it must stay small. Meals that happened or were
// cancelled with someone stay 30 days (history, feedback); everything else 48 hours after its end.
function prune(s,now) {
  s.meals=s.meals.filter(m=>now-m.end<(m.guest && ['done','cancelled'].includes(m.status) ? month : 48*60*minute))
  const live=s.meals.filter(active), busy=new Set(live.flatMap(m=>[m.host,m.guest]))
  s.points=s.points.filter(p=>now-p.at<month)
  s.feedback=s.feedback.filter(f=>now-(f.at||0)<month)
  s.passes=s.passes.filter(p=>p.day===day(now,p.tz||homeZone))
  s.removed=s.removed.filter(r=>live.some(m=>m.id===r.id))
  // Require a new fix after inactivity. An active meal keeps its original origin.
  for(const [id,u] of Object.entries(s.users)) if(u.loc && !busy.has(id) && now-(u.locatedAt||0)>30*minute) {
    delete u.loc
    delete u.locatedAt
  }
}

// Guest discovery has no user, seat, or profile data.
export function nearbyVenues(venues,loc,minutes,from,to,tz=homeZone){
  const who={loc,walk:minutes,tz:validZone(tz)?tz:homeZone}
  return nearby(venues,from,to,who).slice(0,12).map(i=>{
    const p=venues.get(i)
    return {i,name:p.name,osm:p.osm,lat:p.lat,lon:p.lon,addr:p.addr,walk:walk(loc,p),hours:windowHours(from,to,who.tz)(p.hours),...dish(p)}
  })
}

export function update(s,id,q,now=Date.now(),venues=localPlaces(s)) {
  s.points??=[]; s.removed??=[]
  expire(s,now)
  prune(s,now)
  const {users,meals}=s
  // The phone's time zone comes with every request; it follows the person when they travel.
  if(users[id] && validZone(q.tz) && users[id].tz!==q.tz && !meals.some(x=>active(x)&&includes(x,id))) users[id].tz=q.tz
  check(!users[id]?.closed || q.action==='read','This account has been closed.')
  const current=()=>meals.find(m=>active(m)&&includes(m,id))
  // The other person's search goes back to waiting, unless both had already said yes.
  const release=m=>{
    if(m.sources && m.yes.length<2) for(const x of meals) if(m.sources.includes(x.id) && x.host!==id) x.status='waiting'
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
    users[id]={...me,...data,same:me?.same??false,...(validZone(q.tz)?{tz:q.tz}:{})}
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
        check(meals.filter(x=>x.host===id && now-x.posted<24*60*minute).length<20,'Too many posts today.')
        const {start,end,place}=q
        check(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&
          start>now && end-start>=30*minute && end<=now+49*60*minute &&
          [day(now,zone(me)),tomorrow(now,zone(me))].includes(day(start,zone(me))) && day(start,zone(me))===day(end,zone(me)),
          'Choose at least 30 minutes today or tomorrow.')
        check(place===null || available(venues,place,start,end,me),'Choose a café within your walk and opening hours.')
        check(place!==null || closes({start,end})>now,'Allow more than 15 minutes for replies.')
        me.same=!!q.same
        meals.push({id:crypto.randomUUID(),host:id,posted:now,start,end,place,pick:false,
          late:!!q.late,status:place===null?'waiting':'open',messages:[]})
        break
      }
      case 'join': {
        // Someone still searching may take an open table instead: the search ends.
        const own=current()
        check((!own || own.status==='waiting') && m && visible(m) && (!q.same || me.gender===users[m.host].gender),
          'This seat is unavailable.')
        if(own) own.status='cancelled'
        m.saved=venues.get(m.place)
        m.guest=id
        delete m.left
        m.status='confirmed'
        break
      }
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
        check(available(venues,m.place,m.start,m.end,users[m.host],users[m.guest]),'Venue unavailable. Choose another plan.')
        m.saved=venues.get(m.place)
        m.yes.push(id)
        if(m.yes.length===2) m.status='confirmed'
        break
      case 'skip':
        check(mine && m.status==='proposal')
        // "Not this time" is the only way out of a suggestion. After 3 skips a day (R14) it
        // no longer looks for someone else: it ends the plan like a cancel, same point rule.
        if(s.passes.filter(p=>p.by===id && p.day===day(now,zone(me))).length>=3) {
          if(m.yes.includes(id) && m.start-now<30*minute) point(s,id,'late cancel',now)
          s.passes.push({day:day(now,zone(me)),tz:zone(me),pair:pair(id,other(m,id))})
          release(m)
          m.status='cancelled'
          break
        }
        s.passes.push({by:id,day:day(now,zone(me)),tz:zone(me),pair:pair(id,other(m,id))})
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
        // Letting someone down less than 30 minutes before gives a point (R23);
        // declining a suggestion you never said yes to does not.
        if(other(m,id) && (m.status==='confirmed' || m.yes?.includes(id)) && m.start-now<30*minute)
          point(s,id,'late cancel',now)
        if(seat(m) && m.guest===id) { leave(s,m,now); break }
        release(m)
        m.status='cancelled'
        break
      // Report: a reason for the team, then the same as block.
      case 'report':
      case 'block': {
        check(m && (visible(m) || mine && users[other(m,id)] && ['proposal','confirmed','done'].includes(m.status)))
        if(q.action==='report') {
          check([2,3,4].includes(q.code))
          if(!s.feedback.some(f=>f.by===id && f.id===m.id && f.code>1))
            s.feedback.push({by:id,about:other(m,id),id:m.id,code:q.code,note:String(q.note||'').slice(0,400),at:now,report:true})
        }
        const p=pair(id,other(m,id))
        if(!s.blocks.includes(p)) s.blocks.push(p)
        if(mine && active(m)) {
          release(m)
          m.status='cancelled'
        }
        break
      }
      case 'dismiss':
        check(m && m.host===id && m.status==='expired')
        m.seen=true
        break
      case 'feedback':
        check(mine && m.status==='done' && users[other(m,id)] && [0,1,2,3].includes(q.code) &&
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
  // In a suggestion, the partner's walk compared with yours; their location stays hidden (R33).
  const compare=d=>Math.abs(d)<=3?'same':d>0?'longer':'shorter'
  function spot(i,start,end,partner,saved){
    if(i==null)return null
    const p=saved||venues.get(i)
    if(!p)return {i,name:'Venue unavailable',hours:'closed',walk:'–'}
    return {i,name:p.name,osm:p.osm,lat:p.lat,lon:p.lon,addr:p.addr,walk:me.loc?walk(here(me),p):'–',
      guestWalk:partner?.loc && me.loc?compare(walk(here(partner),p)-walk(here(me),p)):undefined,hours:windowHours(start,end,zone(me))(p.hours),...dish(p)}
  }
  function view(x) {
    if(!x) return null
    const o=other(x,id), person=o && (users[o]||deletedPerson), partner=x.status==='proposal' && person
    const {status,start,end}=x
    return {id:x.id,status,start,end,place:spot(x.place,start,end,partner,x.saved),host:x.host===id,late:!!x.late,
      person:person && {name:person.name,job:person.job,topics:person.topics,look:person.look,
        sameGender:person.gender===me.gender,food:likes(person),...(diet(person)!=='any'?{diet:diet(person)}:{})},
      options:x.options?.filter(i=>available(venues,i,start,end,me,person)).map(i=>spot(i,start,end,partner)),removable:x.host===id && !x.sources && !!x.guest,
      pick:x.picker===id,wantsPick:!!x.pick,ready:!x.picker || x.picker===id || !!x.yes?.length,
      accepted:x.yes?.includes(id),theyAccepted:!!x.yes?.some(u=>u!==id),guestLeft:!!x.left && x.host===id,messages:x.messages.map(t=>({mine:t.by===id,code:t.code,at:t.at}))}
  }
  const past=meals.findLast(x=>x.status==='done' && includes(x,id) && users[other(x,id)] &&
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
  return {me:{...profileData,walk:reach(me),located:!!loc,same:!!me.same,food:likes(me),diet:diet(me)},plan:view(current()),past:view(past),ended:view(ended),history,
    // While searching, the cafés for the search window (to switch to an open seat); else for the chosen time.
    nearby:(cur=>!cur?nearby(venues,from,to,me).slice(0,12).map(i=>spot(i,from,to)):
      cur.status==='waiting'?nearby(venues,cur.start,cur.end,me).slice(0,12).map(i=>spot(i,cur.start,cur.end)):[])(current()),
    window:[from,to],
    seats:meals.filter(visible).sort((a,b)=>a.start-b.start).map(view)}
}
