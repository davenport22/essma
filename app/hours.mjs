// Conservative subset of OSM opening_hours. Unsupported exceptions are unknown.
const days=['Mo','Tu','We','Th','Fr','Sa','Su']
// Opening hours are local time where the café is: the time zone of the person nearby (their phone's).
export const homeZone='Europe/Vienna'
const formats=new Map()
function local(tz){
  if(!formats.has(tz))formats.set(tz,new Intl.DateTimeFormat('en-GB',{timeZone:tz,
    weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}))
  return formats.get(tz)
}
// A time zone name the runtime knows, such as "America/New_York".
export function validZone(tz){
  if(typeof tz!=='string' || !tz || tz.length>64)return false
  try{new Intl.DateTimeFormat('en',{timeZone:tz});return true}catch{return false}
}
function slot(t,tz){
  const parts=Object.fromEntries(local(tz).formatToParts(t).map(p=>[p.type,p.value]))
  return days.indexOf(parts.weekday.slice(0,2))*1440+Number(parts.hour)*60+Number(parts.minute)
}

function schedule(text){
  if(text==='24/7')return [[0,10080]]
  if(!text)return null
  const week=days.map(()=>[])
  for(const clause of text.split(';')){
    const parts=clause.trim().match(/^(?:((?:Mo|Tu|We|Th|Fr|Sa|Su)(?:[-,](?:Mo|Tu|We|Th|Fr|Sa|Su))*)\s+)?(.+)$/)
    if(!parts)return null
    const ranges=[]
    if(!['off','closed'].includes(parts[2])){
      for(const range of parts[2].split(',')){
        const m=range.trim().match(/^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-4]):([0-5]\d)$/)
        if(!m || m[3]==='24' && m[4]!=='00')return null
        const a=60*Number(m[1])+Number(m[2]), b=60*Number(m[3])+Number(m[4])
        if(a===b)return null
        ranges.push([a,b<a?b+1440:b])
      }
    }
    for(const span of (parts[1]||'Mo-Su').split(',')){
      const [a,b=a,...extra]=span.split('-')
      if(extra.length)return null
      for(let d=days.indexOf(a);;d=(d+1)%7){
        week[d]=ranges
        if(d===days.indexOf(b))break
      }
    }
  }
  return week.flatMap((list,d)=>list.map(([a,b])=>[d*1440+a,d*1440+b]))
}

// Touching or overlapping spans become one (Mo-Su 00:00-24:00 is open across midnight),
// including the wrap from Sunday night to Monday.
function merge(spans){
  const out=[]
  for(const [a,b] of [-10080,0,10080].flatMap(w=>spans.map(([a,b])=>[a+w,b+w])).sort((x,y)=>x[0]-y[0])){
    const last=out.at(-1)
    if(last && a<=last[1])last[1]=Math.max(last[1],b)
    else out.push([a,b])
  }
  return out
}

export function windowHours(start,end,tz=homeZone){
  const from=slot(start,tz), until=slot(end,tz)+(slot(end,tz)<=slot(start,tz)?10080:0)
  const cache=new Map()
  return text=>{
    if(cache.has(text))return cache.get(text)
    const spans=schedule(text)
    let result='unknown'
    if(spans && end>start && Math.abs(until-from-(end-start)/60000)<1){
      result=merge(spans).some(([a,b])=>a<=from && b>=until)?'open':'closed'
    }else if(text==='24/7')result='open'
    cache.set(text,result)
    return result
  }
}
