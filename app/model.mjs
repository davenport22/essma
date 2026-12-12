import {randomUUID} from 'node:crypto'

export function initial() {
  return {users:{}, meals:[], blocks:[], feedback:[], passes:[]}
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

const minute=60000
const day=t=>new Date(t).toLocaleDateString('sv-SE',{timeZone:'Europe/Vienna'})
const pair=(a,b)=>[a,b].sort().join('/')
const includes=(meal,id)=>meal.host===id || meal.guest===id
const other=(m,id)=>m.host===id ? m.guest : m.host
const active=m=>['open','waiting','proposal','confirmed'].includes(m.status)
const allows=(a,b)=>!(a.same || b.same) || a.gender===b.gender

function match(s,now) {
  for(const a of s.meals) {
    if(a.status!=='waiting') continue
    const b=s.meals.find(b=> b!==a && b.status==='waiting' &&
      allows(s.users[a.host],s.users[b.host]) &&
      !s.blocks.includes(pair(a.host,b.host)) &&
      !s.passes.some(p=>p.day===day(now) && p.pair===pair(a.host,b.host)) &&
      Math.min(a.end,b.end)-Math.max(a.start,b.start)>=30*minute)
    if(!b) continue
    const picker=a.pick ? a.host : b.pick ? b.host : null
    a.status=b.status='paired'
    s.meals.push({id:randomUUID(),host:a.host,guest:b.host,picker,
      start:Math.max(a.start,b.start),end:Math.min(a.end,b.end),
      place:picker ? null : 0, yes:[],status:'proposal',messages:[],sources:[a.id,b.id]})
  }
}

export function update(s,id,q,now=Date.now()) {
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
  const current=()=>meals.find(m=>active(m)&&includes(m,id))
  const me=users[id]
  const m=meals.find(x=>x.id===q.id)
  const mine=m && includes(m,id)
  const visible=x=>x.status==='open' && x.host!==id && allows(me,users[x.host]) &&
    !s.blocks.includes(pair(id,x.host))
  if(q.action==='profile') {
    const data=profile(q)
    check(!current() || data.gender===me.gender,'Finish your plan before changing this.')
    users[id]={...data,same:me?.same??false}
  } else if(q.action!=='read') {
    check(me,'Create a profile first.')
    switch(q.action) {
      case 'post': {
        check(!current(),'You already have a plan.')
        const {start,end,place}=q
        check(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&
          start>now && end-start>=30*minute && end<=now+49*60*minute &&
          [day(now),day(now+24*60*minute)].includes(day(start)) && day(start)===day(end),
          'Choose at least 30 minutes today or tomorrow.')
        check(place===null || Number.isInteger(place)&&place>=0&&place<5)
        check(place!==null || start>now+15*minute,'Allow more than 15 minutes for replies.')
        me.same=!!q.same
        meals.push({id:randomUUID(),host:id,start,end,place,pick:!!q.pick,
          late:!!q.late,status:place===null?'waiting':'open',messages:[]})
        break
      }
      case 'join':
        check(!current() && m && visible(m) && (!q.same || me.gender===users[m.host].gender),
          'This seat is unavailable.')
        m.guest=id
        m.status='confirmed'
        break
      case 'yes':
        check(mine && m.status==='proposal' && !m.yes.includes(id))
        if(m.picker && !m.yes.length) {
          check(id===m.picker && [0,1,2].includes(q.place))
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
        check(mine && m.status==='confirmed' && [0,1,2,3].includes(q.code))
        m.messages.push({by:id,code:q.code})
        m.messages=m.messages.slice(-12)
        break
      case 'cancel':
        check(mine && active(m))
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
        s.feedback.push({by:id,id:m.id,code:q.code,note:String(q.note||'').slice(0,400)})
        break
      default: check(false)
    }
  }
  if(!users[id]) return {me:null}
  match(s,now)
  function view(x) {
    if(!x) return null
    const person=users[other(x,id)]
    const {status,start,end,place}=x
    return {id:x.id,status,start,end,place,host:x.host===id,
      person:person && {name:person.name,job:person.job,topics:person.topics,look:person.look,
        sameGender:person.gender===users[id].gender},
      pick:x.picker===id,ready:!x.picker || x.picker===id || !!x.yes?.length,
      accepted:x.yes?.includes(id),messages:x.messages.map(t=>({mine:t.by===id,code:t.code}))}
  }
  const past=meals.findLast(x=>x.status==='done' && includes(x,id) &&
    !s.blocks.includes(pair(id,other(x,id))) && !s.feedback.some(f=>f.by===id&&f.id===x.id))
  return {me:users[id],plan:view(current()),past:view(past),
    seats:meals.filter(visible).sort((a,b)=>a.start-b.start).map(view)}
}
