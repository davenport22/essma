
let state={},page='home',pending=false
const timeZone='Europe/Vienna'
const date=t=>new Date(t).toLocaleDateString('sv-SE',{timeZone})
const clock=t=>new Date(t).toLocaleTimeString('en-GB',{timeZone,hour:'2-digit',minute:'2-digit'})
const startDefault=Math.ceil((Date.now()+1800000)/900000)*900000
let start=startDefault,end=start+3600000
if(date(start)!==date(end)){start+=43200000;end=start+3600000}
let same=false
const main=$('main')
function installHelp(){
 modal('Add to home screen','<p>On iPhone, use Safari → Share → Add to Home Screen. On Android, open the Chrome menu and choose Add to Home screen.</p><p>This build runs on your computer only. Updates appear while the page is open.</p>')
}
async function request(action='read',data={},silent=false){
 if(pending)return
 pending=true
 try{
  const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,action})})
  const next=await response.json()
  if(!response.ok)throw Error(next.error)
  $('header small').textContent='Vienna · Local pilot'
  if(silent && JSON.stringify(next)===JSON.stringify(state))return
  if(!state.me && next.me)same=next.me.same
  if(action!=='profile' && (next.plan || state.plan))page=next.plan?'plan':'home'
  state=next
  if(!silent)dlg.close()
  render()
 }catch(e){
  if(!silent)alert(e.message)
  else $('header small').textContent='Offline · Retrying'
 }finally{pending=false}
}
function saveAvatar(){
 looks[3]=draftLook.slice()
 if(state.me)request('profile',{...state.me,look:looks[3]})
 else {dlg.close();$('#avatar').innerHTML=face(looks[3])}
}
function profile(){page='profile';render()}
function home(){page='home';render()}
function myTable(){page='plan';render()}
function render(){
 $('header small').textContent='Vienna · Local pilot'
 $('nav').hidden=!state.me
 $('#find').setAttribute('aria-current',page==='home')
 $('#plans').setAttribute('aria-current',page==='plan')
 if(state.me){looks[3]=state.me.look;updateAvatar()}
 if(!state.me || page==='profile'){
  const p=state.me||{}
  main.innerHTML=`<div class="welcome"><h1>${p.name?'Your profile':'Share a meal'}</h1><p>${p.name?'Help your guest recognise you.':'Meet one person for a meal in central Vienna.'}</p></div>
  <form class="stack panel narrow"><div class="person"><div id="avatar">${face(looks[3])}</div><button type="button" onclick="editFace()">Design your avatar</button></div>
  ${[['name','First name','Alex'],['job','What you do','Designer'],['topics','Conversation topics','Films, hiking, coffee']].map(([key,title,hint])=>`<label>${title}<input required maxlength="${key==='name'?24:80}" placeholder="${hint}" name="${key}" value="${escapeText(p[key]||'')}"></label>`).join('')}
  <label>Gender for meal preferences<select name="gender" required><option value="">Choose one</option>${['Woman','Man','Nonbinary'].map(g=>`<option ${g===p.gender?'selected':''}>${g}</option>`).join('')}</select></label>
  <small>Use sample details. This local profile belongs to this browser.</small>
  <button class="primary">${p.name?'Save changes':'Find a table →'}</button></form>`
  $('form').onsubmit=e=>{
   e.preventDefault()
   page='home'
   request('profile',{...Object.fromEntries(new FormData(e.target)),look:looks[3]})
  }
  return
 }
 if(state.plan)return planView(state.plan)
 if(page==='plan'){
  main.innerHTML=`<div class="panel narrow stack"><h2>No plans yet</h2><button class="primary" onclick="home()">Find a table</button></div>`+feedback()
  return
 }
 const today=date(Date.now()),tomorrow=date(Date.parse(today+'T12:00Z')+86400000)
 main.innerHTML=`<div class="welcome"><h1>Share a meal</h1><p>Choose a time or join an open seat in central Vienna.</p></div>
 <div class="layout"><div class="panel stack"><h2>${icon('time')} Your time</h2>
 <div class="split days">${[today,tomorrow].map((d,i)=>`<button aria-pressed="${date(start)===d}" onclick="setDay('${d}')">${i?'Tomorrow':'Today'}</button>`).join('')}</div>
 <div class="split"><label>From<input type="time" value="${clock(start)}" onchange="setTime(this,0)"></label><label>Until<input type="time" value="${clock(end)}" onchange="setTime(this,1)"></label></div>
 <small>Vienna time · Allow at least 30 minutes.</small>
 <label class="check"><input type="checkbox" ${same?'checked':''} onchange="same=this.checked;render()">Only people of my gender</label>
 <button class="choice primary" onclick="post(null,true)">I pick the place →</button>
 <button class="choice" onclick="post(null,false)">Plan it for me →</button>
 <small>We’ll look for someone free at the same time. You both confirm before meeting.</small></div>
 <div class="stack"><div class="row"><h2>Open seats</h2><button onclick="openSeat()">＋ Open a seat</button></div>
 ${state.seats.filter(x=>!same||x.person.sameGender).map(x=>`<article class="stack">${person(x.person)}${place(x)}<div class="row">${block(x)}<button class="primary" onclick="act('join','${x.id}',{same})">Join →</button></div></article>`).join('')||'<article><h3>No open seats yet</h3><p>Pick a café and be the first to open a seat.</p></article>'}</div></div>${feedback()}`
}
function timestamp(d,t){
 const utc=Date.parse(d+'T'+t+'Z')
 const local=Date.parse(date(utc)+'T'+clock(utc)+'Z')
 const result=utc+(utc-local)
 if(clock(result)!==t || date(result)!==d)throw Error('Choose a valid Vienna time.')
 return result
}
function setDay(d){
 start=timestamp(d,clock(start));end=timestamp(d,clock(end));render()
}
function setTime(el,last){
 try{
  const value=timestamp(date(start),el.value)
  if(last)end=value
  else start=value
 }catch{render();alert('Choose a valid time.')}
}
function person(p){
 return `<div class="person">${face(p.look)}<div><h3>${escapeText(p.name)}</h3><p>${escapeText(p.job)}</p><small>${escapeText(p.topics)}</small></div></div>`
}
function when(x){
 return `${date(x.start)===date(Date.now())?'Today':'Tomorrow'} · ${clock(x.start)}–${clock(x.end)}`
}
function place(x){
 return `<div class="place"><strong>${x.place===null?'Vienna':places[x.place]}</strong><p>${when(x)}</p></div>`
}
function picker(n){
 return `<label>Public café<select id="venue">${places.slice(0,n).map((v,i)=>`<option value="${i}">${v}</option>`).join('')}</select></label>`
}
function openSeat(){
 modal('Open a seat',`<strong>${when({start,end})}</strong>${picker(5)}<label class="check"><input type="checkbox" id="late">Joining after the start is OK</label><p>The first guest to join confirms the meal.</p><button class="primary" onclick="post(Number($('#venue').value),false,$('#late').checked)">Open a seat</button>`)
}
function post(place,pick,late=false){request('post',{start,end,place,pick,late,same})}
function act(action,id,extra={}){request(action,{id,...extra})}
function block(x){
 return `<button class="link" onclick="if(confirm('Hide each other and cancel any shared plan?'))act('block','${x.id}')">Block</button>`
}
function planView(x){
 const confirmed=x.status==='confirmed'
 const titles={open:'Your seat is open',waiting:'Looking for company',proposal:'A meal suggestion',confirmed:'Table set'}
 let content=''
 if(x.status==='proposal'){
  content=x.accepted||!x.ready?'<p>Waiting for your guest to reply.</p>':`${x.pick?picker(3):''}<button class="primary" onclick="act('yes','${x.id}',{place:Number($('#venue')?.value)})">Yes, count me in</button>`
  content+=`<small>Reply by ${clock(x.start-900000)} Vienna time.</small><button onclick="act('skip','${x.id}')">No, next one</button>`
 }
 if(confirmed)content=`<a target="_blank" rel="noreferrer" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(places[x.place]+', Vienna, Austria')}">Open in maps ↗</a>
 <h3>Quick messages</h3>${x.messages.map(t=>`<p><b>${t.mine?'You':escapeText(x.person.name)}</b> · ${messages[t.code]}</p>`).join('')}
 <div class="split">${messages.map((t,i)=>`<button onclick="act('message','${x.id}',{code:${i}})">${t}</button>`).join('')}</div>`
 main.innerHTML=`<div class="panel narrow stack"><h2>${titles[x.status]}</h2>${confirmed?person(state.me):''}${x.person?person(x.person):'<p>Keep this page open for updates.</p>'}${place(x)}${content}
 <div class="row"><button onclick="if(confirm('Cancel this plan?'))act('cancel','${x.id}')">Cancel plan</button>${x.person?block(x):''}</div></div>`
}
function feedback(){
 const p=state.past
 if(!p)return ''
 return `<div class="panel narrow stack"><h2>How was your meal with ${escapeText(p.person.name)}?</h2><small>Private feedback stored locally.</small><input id="note" maxlength="400" placeholder="Optional note">${['All good','Did not show up','Unwanted flirting','Something felt off'].map((t,i)=>`<button onclick="act('feedback','${p.id}',{code:${i},note:$('#note').value})">${t}</button>`).join('')}</div>`
}
request()
setInterval(()=>{
 if(!dlg.open && page!=='profile' && state.me && !document.hidden &&
  !document.querySelector('input:focus,select:focus') && !$('#note')?.value)request('read',{},true)
},3000)

