
let state={},lastPoll=0,lastChange=0,page='home',pending=false
const timeZone='Europe/Vienna'
const date=t=>new Date(t).toLocaleDateString('sv-SE',{timeZone})
const clock=t=>new Date(t).toLocaleTimeString('en-GB',{timeZone,hour:'2-digit',minute:'2-digit'})
const startDefault=Math.ceil((Date.now()+1800000)/900000)*900000
let start=startDefault,end=start+3600000
if(date(start)!==date(end)){start+=43200000;end=start+3600000}
let same=false
const main=$('main')
const label=globalThis.STATIC_SITE?'Vienna · Demo':globalThis.location?.hostname==='127.0.0.1'?'Vienna · Local pilot':'Vienna · Pilot'
const store=typeof localStorage==='object'?localStorage:{getItem(){},setItem(){}}
const installed=typeof matchMedia==='function' && matchMedia('(display-mode: standalone)').matches || !!globalThis.navigator?.standalone
const canNotify=()=>typeof Notification==='function'
const reminded=new Set()
function installHelp(){
 store.setItem('installHelp','seen')
 modal('Add to home screen',`<p>Same Table tells you when someone says yes, joins your table, and 15 minutes before you meet. <b>That only works once the app is on your home screen.</b></p>
 <div class="stack"><strong>iPhone</strong><p>Open this page in Safari → tap Share <span aria-hidden="true">⎙</span> → Add to Home Screen → open Same Table from there.</p>
 <strong>Android</strong><p>Open this page in Chrome → tap the menu ⋮ → Install app (or Add to Home screen).</p></div>
 <p>You can skip this and still use the app, but you will miss these updates. This guide stays under Profile.</p>
 <button class="primary" onclick="dlg.close()">Got it</button>`)
}
async function allowNotes(){
 if(!canNotify())return alert('This browser cannot show notifications.')
 await Notification.requestPermission()
 render()
}
function banner(){
 if(!installed)return `<p class="notice">Not on your home screen yet, so you’ll miss updates. <button class="link" onclick="installHelp()">How to install</button></p>`
 if(canNotify() && Notification.permission==='default')return `<p class="notice">Get a note when someone says yes, joins your table, and 15 minutes before you meet. <button class="link" onclick="allowNotes()">Turn on notifications</button></p>`
 return ''
}
function note(title,body){
 if(canNotify() && Notification.permission==='granted')new Notification(title,{body,icon:'plate.svg'})
}
// Local pilot: notes appear while the page is open. The real app sends Web Push (R35).
function notify(before,after){
 const a=after.plan,b=before.plan
 if(!a || !before.me)return
 if(a.status==='proposal' && b?.status!=='proposal')note('A meal suggestion',`${a.person.name} is free at the same time.`)
 if(a.status==='confirmed' && b?.status!=='confirmed')note('Table set',`${a.person.name} · ${a.place.name} · ${clock(a.start)}`)
 const fresh=a.messages.filter(t=>!t.mine).length-(b?.messages?.filter(t=>!t.mine).length||0)
 if(a.status==='confirmed' && b?.status==='confirmed' && fresh>0)note(a.person.name,messages[a.messages.findLast(t=>!t.mine).code])
 if(a.status==='confirmed' && a.start-Date.now()<=900000 && !reminded.has(a.id)){reminded.add(a.id);note('Meal in 15 minutes',`${a.place.name} with ${a.person.name}`)}
}
// Local server: POST to api. Static site (GitHub Pages): the same model runs in this browser.
async function call(body){
 if(globalThis.localApi)return localApi(body)
 if(globalThis.STATIC_SITE)throw Error('Loading…')
 const response=await fetch('api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 const next=await response.json()
 if(next.signedOut && !response.ok){state={me:null,signedOut:true};render()}
 if(!response.ok)throw Error(next.error)
 return next
}
async function request(action='read',data={},silent=false){
 if(pending)return
 pending=true
 try{
  const next=await call({...data,action,from:start,to:end})
  $('header small').textContent=label
  if(silent && JSON.stringify(next)===JSON.stringify(state))return true
  if(!state.me && next.me)same=next.me.same
  // Jump to My table only when the plan starts or changes; a routine refresh never moves you.
  const before=state.plan?state.plan.id+state.plan.status:'',after=next.plan?next.plan.id+next.plan.status:''
  if(action!=='profile' && before!==after)page=next.plan?'plan':page==='plan'?'home':page
  notify(state,next)
  state=next
  if(next.me)lastChange=Date.now()
  if(!silent)dlg.close()
  render()
  return true
 }catch(e){
  if(e instanceof TypeError){$('header small').textContent='Offline · Retrying';return}
  if(!silent)alert(e.message)
  else $('header small').textContent='Offline · Retrying'
 }finally{pending=false}
}
function saveAvatar(){
 looks[3]=draftLook.slice()
 if(state.me)request('profile',{...state.me,look:looks[3]})
 else {dlg.close();$('#avatar').innerHTML=face(looks[3])}
}
// Username and password only. No email yet, so a forgotten password cannot be reset.
let joining=true
function signIn(){
 main.innerHTML=`<div class="welcome"><h1>Share a meal</h1><p>Meet one person for a meal in Vienna.</p></div>
 <form class="stack panel narrow"><div class="split days"><button type="button" aria-pressed="${joining}" onclick="joining=true;render()">Create account</button><button type="button" aria-pressed="${!joining}" onclick="joining=false;render()">Sign in</button></div>
 <label>Username<input name="username" required minlength="3" maxlength="24" pattern="[A-Za-z0-9._\-]+" autocomplete="username" autocapitalize="none" spellcheck="false"></label>
 <label>Password<input name="password" type="password" required minlength="8" maxlength="200" autocomplete="${joining?'new-password':'current-password'}"></label>
 <small>${joining?'At least 8 characters. We can’t reset passwords yet: if you forget yours, create a new account. Your password manager can remember it.':'Forgot your password? We can’t reset it yet. Create a new account instead.'}</small>
 <button class="primary">${joining?'Create account →':'Sign in →'}</button></form>`
 $('form').onsubmit=e=>{
  e.preventDefault()
  request(joining?'register':'login',Object.fromEntries(new FormData(e.target)))
 }
}
function profile(){page='profile';render()}
function home(){page='home';render()}
function myTable(){page='plan';render()}
function render(){
 $('header small').textContent=label
 $('nav').hidden=!state.me
 if(state.signedOut)return signIn()
 if(state.closed){
  main.innerHTML=`<div class="panel narrow stack"><h2>This account has been closed</h2><p>It received too many reports or late cancellations. Accounts are not reopened.</p></div>`
  return
 }
 $('#find').setAttribute('aria-current',page==='home')
 $('#plans').setAttribute('aria-current',page==='plan')
 if(state.me){looks[3]=state.me.look;updateAvatar()}
 if(!state.me || page==='profile'){
  const p=state.me||{}
  main.innerHTML=`<div class="welcome"><h1>${p.name?'Your profile':'Share a meal'}</h1><p>${p.name?'Help your guest recognise you.':'Meet one person for a meal in central Vienna.'}</p></div>
  <form class="stack panel narrow"><div class="person"><div id="avatar">${face(looks[3])}</div><button type="button" onclick="editFace()">Design your avatar</button></div>
  ${[['name','First name','Alex'],['job','What you do','Designer'],['topics','Conversation topics','Films, hiking, coffee']].map(([key,title,hint])=>`<label>${title}<input required maxlength="${key==='name'?24:80}" placeholder="${hint}" name="${key}" value="${escapeText(p[key]||'')}"></label>`).join('')}
  <label>Gender for meal preferences<select name="gender" required><option value="">Choose one</option>${['Woman','Man','Nonbinary'].map(g=>`<option ${g===p.gender?'selected':''}>${g}</option>`).join('')}</select></label>
  ${globalThis.STATIC_SITE?'<small>Demo: data stays in this browser. Open a second tab to be a second person.</small>':''}
  <button class="primary">${p.name?'Save changes':'Find a table →'}</button>${p.name?'<button type="button" onclick="installHelp()">Install guide</button>':''}${globalThis.STATIC_SITE?'':'<button type="button" class="link" onclick="if(confirm(\'Sign out? You need your password to sign in again.\'))request(\'logout\')">Sign out</button>'}</form>`
  $('form').onsubmit=e=>{
   e.preventDefault()
   page='home'
   request('profile',{...Object.fromEntries(new FormData(e.target)),look:looks[3]})
  }
  if(!p.name && !installed && !store.getItem('installHelp'))installHelp()
  return
 }
 if(state.plan && page==='plan')return planView(state.plan)
 if(page==='plan'){
  main.innerHTML=`<div class="panel narrow stack"><h2>No plans yet</h2><button class="primary" onclick="home()">Find a table</button></div>`+feedback()
  return
 }
 const today=date(Date.now()),tomorrow=date(Date.parse(today+'T12:00Z')+86400000)
 const reach=state.me.walk
 const seats=state.seats.filter(x=>!same||x.person.sameGender)
 const plan=state.plan
 const left=plan?`<div class="panel stack"><h2>${icon('plans')} ${titles[plan.status]}</h2>${place(plan)}<p>You have a plan. Cancel it on My table to make a new one or join a seat.</p><button class="primary" onclick="myTable()">Go to my table →</button></div>`:''
 main.innerHTML=`<div class="welcome"><h1>Share a meal</h1><p>Choose a time or join an open seat in Vienna.</p></div>${gpsBanner()}${banner()}
 <div class="layout">${left}<div class="panel stack" ${plan?'hidden':''}><h2>${icon('time')} Your time</h2>
 <div class="split days">${[today,tomorrow].map((d,i)=>`<button aria-pressed="${date(start)===d}" onclick="setDay('${d}')">${i?'Tomorrow':'Today'}</button>`).join('')}</div>
 <div class="split"><label>From<input type="time" value="${clock(start)}" onchange="setTime(this,0)"></label><label>Until<input type="time" value="${clock(end)}" onchange="setTime(this,1)"></label></div>
 <small>Vienna time · Allow at least 30 minutes.</small>
 <div class="split"><label>Walking distance<select onchange="settings({walk:Number(this.value)})">${[5,10,15,20].map(n=>`<option value="${n}" ${n===reach?'selected':''}>${n} min</option>`).join('')}</select></label>
 <label>Starting from<button type="button" onclick="locate()">${icon('pin')} ${state.me.located?'My location':'City centre'}</button></label></div>
 <small>${state.me.located?'We use your location only to find people and places nearby. Nobody sees it.':'Tap to use your location instead of Stephansplatz. Nobody else sees it.'}</small>
 ${state.me.located?'<button class="link" onclick="settings({loc:null})">Use city centre instead</button>':''}
 <label class="check"><input type="checkbox" ${same?'checked':''} onchange="same=this.checked;render()">Only people of my gender</label>
 <button class="choice primary" onclick="post(null,true)"><b>Find someone · I pick the café →</b><small>We look for one person free at this time. Then you choose from 3 cafés near you both.</small></button>
 <button class="choice" onclick="post(null,false)"><b>Find someone · you pick the café →</b><small>We look for one person and choose the café for you both.</small></button>
 <small>Want a particular café right now? Open a seat there and someone nearby can join.</small></div>
 <div class="stack"><div class="row"><h2>Open seats</h2>${plan?'':'<button onclick="openSeat()">＋ Open a seat</button>'}</div>
 ${seats.map(x=>`<article class="stack">${person(x.person)}${place(x)}${x.late?'<small>Joining after the start is OK.</small>':''}<div class="row">${block(x)}${plan?'':`<button class="primary" onclick="act('join','${x.id}',{same})">Join →</button>`}</div></article>`).join('')||`<article class="stack"><h3>No open seats within ${reach} min</h3><p>Be the first: open a seat and someone nearby can join you.</p><button class="primary" onclick="openSeat()">Open a seat</button></article>`}</div></div>${feedback()}`
}
function settings(change){
 request('settings',{walk:state.me.walk,...change})
}
// GPS: asked once with a tap; after that the app refreshes the position each time it opens
// (at most every 5 minutes) and only sends it on when it moved more than about 200 m.
let lastFix=0
function locate(silent=false){
 if(!globalThis.navigator?.geolocation)return silent||alert('This browser cannot share a location.')
 navigator.geolocation.getCurrentPosition(p=>{
  store.setItem('gps','on')
  lastFix=Date.now()
  const loc={lat:Math.round(p.coords.latitude*1000)/1000,lon:Math.round(p.coords.longitude*1000)/1000}
  const sent=JSON.parse(store.getItem('gps-sent')||'null')
  if(silent && state.me?.located && sent && Math.abs(sent.lat-loc.lat)<.002 && Math.abs(sent.lon-loc.lon)<.003)return
  store.setItem('gps-sent',JSON.stringify(loc))
  settings({loc})
 },e=>{
  if(e.code===1)store.setItem('gps','off')
  if(!silent)alert(e.code===1?'Location is blocked. Allow it for this site in your phone’s settings to see places near you.':'Location unavailable. Your starting point has not changed.')
 },{maximumAge:300000,timeout:15000,enableHighAccuracy:false})
}
function autoLocate(){
 if(store.getItem('gps')==='on' && state.me && !state.plan && page==='home' && Date.now()-lastFix>300000)locate(true)
}
function gpsBanner(){
 if(state.me.located)return ''
 return `<p class="notice">${store.getItem('gps')==='off'?'Location is off, so we use Stephansplatz. Allow location for this site in your phone’s settings to see places near you.':'We use Stephansplatz until you share your location.'} <button class="link" onclick="locate()">Use my location</button></p>`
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
function details(v){
 const walks=v.guestWalk ? 'You ~'+v.walk+' min · Guest ~'+v.guestWalk+' min' : '~'+v.walk+' min walk'
 const hours={open:'Scheduled open',closed:'Unavailable',unknown:'Check hours'}
 return walks+' · '+hours[v.hours]
}
function place(x){
 return `<div class="place"><strong>${icon('pin')}${x.place?escapeText(x.place.name):'Place to be chosen'}</strong><p>${x.place?details(x.place)+' · ':''}${when(x)}</p></div>`
}
function picker(list){
 return `<div class="stack" role="radiogroup" aria-label="Public place">${list.map((v,i)=>`<label class="cafe"><input type="radio" name="venue" value="${v.i}" ${i?'':'checked'}>${escapeText(v.name)}<small>${details(v)}</small></label>`).join('')}</div>`
}
const venue=()=>Number(document.querySelector('[name=venue]:checked')?.value)
async function openSeat(){
 if(pending)return
 if(start<=Date.now() || end-start<1800000)return alert('Choose a future window of at least 30 minutes.')
 if(!await request('read',{},true))return alert('Could not refresh cafés. Try again.')
 if(state.plan || state.window?.[0]!==start || state.window?.[1]!==end)return
 if(!state.nearby.length)return modal('No cafés available','<p>None found yet. The first time in a new area, places near you can take up to 20 seconds to load: try again shortly. Otherwise choose a longer walk or another time.</p>')
 modal('Open a seat',`<strong>${when({start,end})}</strong>${picker(state.nearby)}<label class="check"><input type="checkbox" id="late">Joining after the start is OK</label><p>The first guest to join confirms the meal.</p><button class="primary" onclick="post(venue(),false,$('#late').checked)">Open a seat</button>`)
}
const titles={open:'Your seat is open',waiting:'Looking for company',proposal:'A meal suggestion',confirmed:'Table set'}
// Turn a search into an open seat at a café of your choice, same time.
function pickNow(id,from,to){
 if(!state.nearby.length)return modal('No cafés available','<p>None found yet. The first time in a new area, places near you can take up to 20 seconds to load: try again shortly. Otherwise choose a longer walk or another time.</p>')
 modal('Pick a café now',`<strong>${when({start:from,end:to})}</strong>${picker(state.nearby)}<label class="check"><input type="checkbox" id="late">Joining after the start is OK</label><p>We stop searching and open a seat there. The first person nearby to join gets it.</p><button class="primary" onclick="switchToSeat('${id}',${from},${to})">Open a seat here</button>`)
}
async function switchToSeat(id,from,to){
 const choice=venue(),late=$('#late').checked
 if(!Number.isInteger(choice))return alert('Choose a café.')
 if(await request('cancel',{id}))request('post',{start:from,end:to,place:choice,pick:false,late,same})
}
function post(place,pick,late=false){request('post',{start,end,place,pick,late,same})}
function act(action,id,extra={}){request(action,{id,...extra})}
function block(x){
 return `<button class="link" onclick="if(confirm('Hide each other and cancel any shared plan?'))act('block','${x.id}')">Block</button>`
}
function planView(x){
 const confirmed=x.status==='confirmed'
 let content=''
 if(x.status==='proposal'){
  content=!x.options.length?'<p>No suitable café remains. Skip to find another plan.</p>':x.accepted||!x.ready?'<p>Waiting for your guest to reply.</p>':`${x.pick?'<strong>Pick a place that suits you both</strong>'+picker(x.options):''}<button class="primary" onclick="act('yes','${x.id}',{place:venue()})">Yes, count me in</button>`
  content+=`<small>Reply by ${clock(x.start-900000)} Vienna time.</small><button onclick="act('skip','${x.id}')">No, next one</button>`
 }
 if(x.status==='open')content='<p>The first person nearby to join gets the seat. Keep this page open for updates.</p>'
 if(x.status==='waiting')content=`<p>We’re looking for one person who is free at this time within ${state.me.walk} min of you. As soon as we find someone, ${x.wantsPick?'you pick one of 3 cafés near you both':'we pick a café near you both'}, and you both say yes.</p>
 <small>The search ends at ${clock(x.start-900000)} if nobody is found. You can leave this screen; we keep looking.</small>
 <div class="row"><button onclick="home()">Back to start</button><button onclick="pickNow('${x.id}',${x.start},${x.end})">Pick a café now instead</button></div>`
 const actions=`<div class="row"><button onclick="if(confirm('Cancel this plan?'))act('cancel','${x.id}')">Cancel plan</button>${x.removable?`<button class="link" onclick="if(confirm('Remove your guest? The seat opens again.'))act('remove','${x.id}')">Remove guest</button>`:''}${x.person?block(x):''}</div>`
 if(!confirmed){
  main.innerHTML=`<div class="panel narrow stack"><h2>${titles[x.status]}</h2>${x.person?person(x.person):''}${place(x)}${content}${actions}</div>`
  return
 }
 // Walking directions in Google Maps (app or web) by the place's name; OpenStreetMap as an alternative.
 const map=`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(x.place.name+', Wien')}&travelmode=walking`
 main.innerHTML=`<div class="narrow stack">${banner()}<div class="ticket arrive"><h2>Table set</h2>
 <div class="pair"><div class="avatar">${face(state.me.look)}</div><div class="stamp">SET</div><div class="avatar">${face(x.person.look)}</div></div>
 <p>You and ${escapeText(x.person.name)}</p>${place(x)}</div>
 <div class="panel stack"><h2>Find each other</h2>
 <div class="person">${face(x.person.look)}<div><h3>Look for ${escapeText(x.person.name)}</h3><p>${describe(x.person.look)}</p><small>${escapeText(x.person.job)} · ${escapeText(x.person.topics)}</small></div></div>
 <div class="split"><a class="button" target="_blank" rel="noreferrer" href="${map}">${icon('pin')} Directions</a><button onclick="showMe()">Show my avatar</button></div>
 <small>Opens Google Maps. <a target="_blank" rel="noreferrer" href="https://www.openstreetmap.org/${x.place.osm}">Also on OpenStreetMap</a>.</small>
 <h3>Quick messages</h3>${x.messages.map(t=>`<p><b>${t.mine?'You':escapeText(x.person.name)}</b> · ${messages[t.code]}${t.at?` <small>${clock(t.at)}</small>`:''}</p>`).join('')||'<small>No messages yet. Tap one when you arrive.</small>'}
 <div class="split">${messages.map((t,i)=>`<button onclick="act('message','${x.id}',{code:${i}})">${t}</button>`).join('')}</div>
 ${actions}</div></div>`
}
function showMe(){
 modal('Hold up your phone',`<div class="sign"><div class="spot">${face(state.me.look)}</div><b>${escapeText(state.me.name)}</b><p>Same Table · ${escapeText(state.plan.place.name)}</p></div>`)
}
function feedback(){
 const p=state.past
 if(!p)return ''
 return `<div class="panel narrow stack"><h2>How was your meal with ${escapeText(p.person.name)}?</h2><small>Private. ${escapeText(p.person.name)} never sees it. Our team reviews reports.</small><input id="note" maxlength="400" placeholder="Optional note">${['All good','Did not show up','Unwanted flirting','Something felt off'].map((t,i)=>`<button onclick="act('feedback','${p.id}',{code:${i},note:$('#note').value})">${t}</button>`).join('')}</div>`
}
if(!globalThis.STATIC_SITE)request().then(()=>autoLocate())
// Ask the server every 3 s while a plan is under way, every 15 s otherwise (free request limit),
// never while the app is in the background, and at once when it comes back.
function due(){
 const busy=state.plan && ['open','waiting','proposal','confirmed'].includes(state.plan.status)
 return Date.now()-lastPoll>=(busy||Date.now()-lastChange<60000?3000:15000)
}
function poll(force){
 if(dlg.open || page==='profile' || !state.me || document.hidden ||
  document.querySelector('input:focus,select:focus') || $('#note')?.value || !(force||due()))return
 lastPoll=Date.now()
 request('read',{},true).then(changed=>{if(changed)autoLocate()})
}
setInterval(poll,3000)
globalThis.addEventListener?.('visibilitychange',()=>{if(!document.hidden){poll(true);autoLocate()}})
if(globalThis.navigator?.serviceWorker && globalThis.location?.protocol!=='file:')
 navigator.serviceWorker.register('sw.js').catch(()=>{})
