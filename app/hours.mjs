// Conservative subset of OSM opening_hours. Unsupported exceptions are unknown.
const days=['Mo','Tu','We','Th','Fr','Sa','Su']
const local=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Vienna',
  weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
function slot(t){
  const parts=Object.fromEntries(local.formatToParts(t).map(p=>[p.type,p.value]))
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

export function windowHours(start,end){
  const from=slot(start), until=slot(end)
  const cache=new Map()
  return text=>{
    if(cache.has(text))return cache.get(text)
    const spans=schedule(text)
    let result='unknown'
    if(spans && until>from && Math.abs(until-from-(end-start)/60000)<1){
      result=spans.some(([a,b])=>a<=from && b>=until ||
        a<=from+10080 && b>=until+10080)?'open':'closed'
    }else if(text==='24/7')result='open'
    cache.set(text,result)
    return result
  }
}
