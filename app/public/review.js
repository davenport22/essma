// Team review page (R29): people with reports or hidden points; close an account for good.
const $=q=>document.querySelector(q)
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const when=t=>t?new Date(t).toLocaleString('en-GB',{timeZone:'Europe/Vienna',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):''
let key=sessionStorage.getItem('review-key')||''
async function call(body){
 const res=await fetch('api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,key})})
 // Cloudflare error pages and empty answers are not JSON.
 const data=await res.json().catch(()=>null)
 if(!res.ok){
  if(res.status===403){key='';sessionStorage.removeItem('review-key');$('#unlock').hidden=false}
  throw Error(typeof data?.error==='string'?data.error:'The server isn’t answering right now. Try again in a minute.')
 }
 if(!data)throw Error('The server isn’t answering right now. Try again in a minute.')
 return data
}
function show({people}){
 $('#unlock').hidden=true
 $('#list').innerHTML=people.map(p=>`<article class="stack"><div class="row"><h3>${esc(p.name)}</h3><small>${esc(p.job)} · ${esc(p.id.slice(0,8))}</small></div>
 <p><b>${p.points.length}/5</b> points in 30 days${p.points.length?': '+p.points.map(x=>esc(x.why)).join(', '):''}</p>
 ${p.reports.map(r=>`<p>${esc(r.what)}${r.note?` · “${esc(r.note)}”`:''} <small>${when(r.at)}</small></p>`).join('')}
 ${p.closed?`<p class="notice">Closed (${esc(p.closed.why)}) ${when(p.closed.at)}</p>`:`<button data-id="${esc(p.id)}">Close account for good</button>`}</article>`).join('')
  ||'<div class="panel"><h3>Nothing to review</h3><p>No reports and no points in the last 30 days.</p></div>'
}
async function load(){try{show(await call({action:'review'}))}catch(e){alert(e.message)}}
$('#unlock').onsubmit=e=>{
 e.preventDefault()
 key=new FormData(e.target).get('key')
 sessionStorage.setItem('review-key',key)
 load()
}
$('#list').onclick=async e=>{
 const id=e.target.dataset?.id
 if(!id || !confirm('Close this account for good? It cannot be reopened.'))return
 try{show(await call({action:'review-close',id}))}catch(err){alert(err.message)}
}
if(key)load()
