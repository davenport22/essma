import {places,centre,walk} from './places.mjs'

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
  check(Array.isArray(look) && look.length === 6 &&
    [5,6,6,6].every((n,i)=>Number.isInteger(look[i]) && look[i]>=0 && look[i]<n) &&
    look.slice(4).every(x=>typeof x==='boolean'))
  return {name:name.trim(),job:job.trim(),topics:topics.trim(),gender,look}
}

export const messageCount=6
export const walks=[5,10,15,20]
const minute=60000
const day=t=>new Date(t).toLocaleDateString('sv-SE',{timeZone:'Europe/Vienna'})
const pair=(a,b)=>[a,b].sort().join('/')
const includes=(meal,id)=>meal.host===id || meal.guest===id
const other=(m,id)=>m.host===id ? m.guest : m.host
const active=m=>['open','waiting','proposal','confirmed'].includes(m.status)
const allows=(a,b)=>!(a.same || b.same) || a.gender===b.gender
const here=u=>u.loc || centre
const reach=u=>u.walk || 10
// Places in reach of everyone given, nearest first by the longer of the walks.
function nearby(...who) {
  return places.map((p,i)=>({i,far:Math.max(...who.map(u=>walk(here(u),p)))}))
    .filter(x=>who.every(u=>walk(here(u),places[x.i])<=reach(u)))
    .sort((a,b)=>a.far-b.far).map(x=>x.i)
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

function match(s,now) {
  for(const a of s.meals) {
    if(a.status!=='waiting') continue
    const A=s.users[a.host]
    const b=s.meals.find(b=> b!==a && b.status==='waiting' &&
      allows(A,s.users[b.host]) &&
      !s.blocks.includes(pair(a.host,b.host)) &&
      !s.passes.some(p=>p.day===day(now) && p.pair===pair(a.host,b.host)) &&
      Math.min(a.end,b.end)-Math.max(a.start,b.start)>=30*minute &&
      nearby(A,s.users[b.host]).length)
    if(!b) continue
    const options=nearby(A,s.users[b.host]).slice(0,3)
    const picker=a.pick ? a.host : b.pick ? b.host : null
    a.status=b.status='paired'
    s.meals.push({id:crypto.randomUUID(),host:a.host,guest:b.host,picker,options,
      start:Math.max(a.start,b.start),end:Math.min(a.end,b.end),
      place:picker ? null : options[0], yes:[],status:'proposal',messages:[],sources:[a.id,b.id]})
  }
}

export function update(s,id,q,now=Date.now()) {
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
  const m=meals.find(x=>x.id===q.id)
  const mine=m && includes(m,id)
  // Reads users[id] each time: a new profile must not see a stale empty one.
  const visible=x=>{
    const me=users[id], host=users[x.host]
    return x.status==='open' && x.host!==id && !host.closed && allows(me,host) &&
      !s.blocks.includes(pair(id,x.host)) && !s.removed.some(r=>r.id===x.id && r.user===id) &&
      walk(here(me),places[x.place])<=reach(me)
  }
  if(q.action==='profile') {
    const data=profile(q), me=users[id]
    check(!current() || data.gender===me.gender,'Finish your plan before changing this.')
    users[id]={...me,...data,same:me?.same??false}
  } else if(q.action!=='read') {
    const me=users[id]
    check(me,'Create a profile first.')
    switch(q.action) {
      case 'settings': {
        check(walks.includes(q.walk))
        if(q.loc!==undefined) {
          const {lat,lon}=q.loc||{}
          check(q.loc===null || Number.isFinite(lat) && Number.isFinite(lon) &&
            Math.abs(lat-centre.lat)<1 && Math.abs(lon-centre.lon)<1,'This pilot covers Vienna only.')
          // Rounded to about 100 m and never shown to anyone (R33).
          me.loc=q.loc && {lat:Math.round(lat*1000)/1000,lon:Math.round(lon*1000)/1000}
        }
        me.walk=q.walk
        break
      }
      case 'post': {
        check(!current(),'You already have a plan.')
        const {start,end,place}=q
        check(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&
          start>now && end-start>=30*minute && end<=now+49*60*minute &&
          [day(now),day(now+24*60*minute)].includes(day(start)) && day(start)===day(end),
          'Choose at least 30 minutes today or tomorrow.')
        check(place===null || Number.isInteger(place)&&place>=0&&place<places.length)
        check(place===null || walk(here(me),places[place])<=20,'Choose a place within 20 minutes.')
        check(place!==null || start>now+15*minute,'Allow more than 15 minutes for replies.')
        me.same=!!q.same
        meals.push({id:crypto.randomUUID(),host:id,start,end,place,pick:!!q.pick,
          late:!!q.late,status:place===null?'waiting':'open',messages:[]})
        break
      }
      case 'join':
        check(!current() && m && visible(m) && (!q.same || me.gender===users[m.host].gender),
          'This seat is unavailable.')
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
  match(s,now)
  const spot=i=>i===null || i===undefined ? null : {i,name:places[i].name,osm:places[i].osm,walk:walk(here(me),places[i])}
  function view(x) {
    if(!x) return null
    const person=users[other(x,id)]
    const {status,start,end}=x
    return {id:x.id,status,start,end,place:spot(x.place),host:x.host===id,late:!!x.late,
      person:person && {name:person.name,job:person.job,topics:person.topics,look:person.look,
        sameGender:person.gender===me.gender},
      options:x.options?.map(spot),removable:x.host===id && !x.sources && !!x.guest,
      pick:x.picker===id,ready:!x.picker || x.picker===id || !!x.yes?.length,
      accepted:x.yes?.includes(id),messages:x.messages.map(t=>({mine:t.by===id,code:t.code,at:t.at}))}
  }
  const past=meals.findLast(x=>x.status==='done' && includes(x,id) &&
    !s.blocks.includes(pair(id,other(x,id))) && !s.feedback.some(f=>f.by===id&&f.id===x.id))
  const {closed,loc,...profileData}=me
  return {me:{...profileData,walk:reach(me),located:!!loc},plan:view(current()),past:view(past),
    nearby:(nearby(me).length ? nearby(me) : nearby({...me,walk:20}).slice(0,3)).map(spot),
    seats:meals.filter(visible).sort((a,b)=>a.start-b.start).map(view)}
}
