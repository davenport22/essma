
// Browser errors go to the server log (README: Errors): one report per distinct message, at most 5 per page load,
// file name and page path only (no query). The reporter never throws and never reports its own failures.
const reported=new Set()
function reportError(message,file,line,col,stack){
 try {
  message=String(message||'Unknown error').slice(0,300)
  if(globalThis.STATIC_SITE || reported.has(message) || reported.size>=5)return
  reported.add(message)
  const at=file?[file,line,col]:String(stack||'').match(/([^\s()]+\.js[^\s():]*):(\d+):(\d+)/)?.slice(1)
  const where=at?`${String(at[0]).split(/[?#]/)[0].split('/').pop()}:${at[1]|0}:${at[2]|0}`:''
  fetch('/api',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'client-error',message,where,
   page:String(globalThis.location?.pathname||''),agent:String(globalThis.navigator?.userAgent||'').slice(0,120)})}).catch(()=>{})
 } catch {}
}
globalThis.addEventListener?.('error',e=>reportError(e.message,e.filename,e.lineno,e.colno,e.error?.stack))
globalThis.addEventListener?.('unhandledrejection',e=>reportError(e.reason?.message??e.reason,'',0,0,e.reason?.stack))
let state={},lastPoll=0,lastChange=0,page='home',pending=false,farewell=''
// Times show in the phone's own time zone; it also goes with every request so the server uses it.
const timeZone=(()=>{try{return Intl.DateTimeFormat().resolvedOptions().timeZone||'Europe/Vienna'}catch{return 'Europe/Vienna'}})()
const date=t=>new Date(t).toLocaleDateString('sv-SE',{timeZone})
const clock=t=>new Date(t).toLocaleTimeString('en-GB',{timeZone,hour:'2-digit',minute:'2-digit'})
// The default meal window: the next quarter hour at least 30 minutes away, for one hour, never across midnight.
let start,end
function defaultWindow(){
 start=Math.ceil((Date.now()+1800000)/900000)*900000;end=start+3600000
 if(date(start)!==date(end)){start+=43200000;end=start+3600000}
}
defaultWindow()

const main=$('main')
const label=globalThis.STATIC_SITE?'Demo':['127.0.0.1','localhost'].includes(globalThis.location?.hostname)?'Local':'Live'
const store=typeof localStorage==='object'?localStorage:{getItem(){},setItem(){}}
// Link tag (?ref=reddit-wien): kept on this device so totals per tag can be counted (visits, sign-ups,
// tables, meals). Only the tag goes to the server, never anything about the person. It leaves the address bar.
const source=(()=>{
 const tag=(globalThis.location?.search||'').match(/[?&]ref=([a-zA-Z0-9-]{1,24})(?:&|#|$)/)?.[1]?.toLowerCase()
 if(tag && /^[a-z0-9-]{1,24}$/.test(tag)){
  const first=store.getItem('ref')!==tag
  store.setItem('ref',tag)
  globalThis.history?.replaceState?.(null,'',globalThis.location.pathname)
  if(first && !globalThis.localApi && !globalThis.STATIC_SITE)globalThis.fetch?.('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'visit',src:tag})}).catch(()=>{})
 }
 return store.getItem('ref')||'direct'
})()
const installed=typeof matchMedia==='function' && matchMedia('(display-mode: standalone)').matches || !!globalThis.navigator?.standalone
const canNotify=()=>typeof Notification==='function'
const reminded=new Set()
// Alerts from the server (push.mjs) reach this device even with the app closed.
let pushTried=false,pushOn=false
async function connectPush(){
 if(pushTried || globalThis.STATIC_SITE || !state.me || !canNotify() || Notification.permission!=='granted' || !globalThis.PushManager || !navigator.serviceWorker)return
 pushTried=true
 try{
  const reg=await navigator.serviceWorker.ready
  const {key}=await call({action:'push-key'})
  let sub=await reg.pushManager.getSubscription()
  // Made for another key (a new database): start over.
  if(sub && b64(sub.options.applicationServerKey)!==key){await sub.unsubscribe();sub=null}
  sub??=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes(key)})
  await call({action:'push-subscribe',lang:globalThis.LANG,...sub.toJSON()})
  pushOn=true
 }catch(e){reportError('Alerts not connected: '+(e?.message||e))}
}
// The visitor's own device comes first; the others stay below for sharing the tip.
function installHelp(){
 store.setItem('installHelp','seen')
 const ua=globalThis.navigator?.userAgent||'', own=/iPhone|iPad/.test(ua)?0:/Android/.test(ua)?1:2
 const guides=[`<div class="stack"><strong>iPhone</strong><p>Notifications only work from the home screen icon.</p>
 <ol><li>Open Bissn in Safari, not inside TikTok or Instagram.</li><li>Tap Share. On newer iPhones it is behind the ••• button.</li><li>Tap Add to Home Screen.</li><li>Open Bissn from the new icon and sign in again.</li><li>Tap Turn on notifications.</li></ol></div>`,
 `<div class="stack"><strong>Android</strong><ol><li>Open Bissn in Chrome.</li><li>Tap Turn on notifications. That is enough to get them.</li><li>For an icon, tap the menu ⋮, then Install app or Add to Home screen.</li></ol></div>`,
 `<div class="stack"><strong>Computer</strong><ol><li>Open Bissn in Chrome, Edge, Firefox or Safari.</li><li>Click Turn on notifications. Nothing to install.</li><li>Keep the browser running. The Bissn tab can be closed.</li></ol></div>`]
 const [first]=guides.splice(own,1)
 modal('Get notifications',`<p>We tell you when someone joins your table, says yes or cancels, even with Bissn closed.</p>${first}
 ${state.me && canNotify() && Notification.permission==='default'?'<button class="primary" data-action="notes">Turn on notifications</button>':''}
 <details><summary>Other devices</summary>${guides.join('')}</details>
 <button data-action="close">Got it</button>`)
}
async function allowNotes(){
 if(!canNotify())return installHelp()
 await Notification.requestPermission()
 if(dlg.open)dlg.close()
 pushTried=false
 connectPush()
 render()
}
// Settings → This device: whether notifications are on.
function notesSetting(){
 if(globalThis.STATIC_SITE)return ''
 if(!canNotify())return '<small>On iPhone, add Bissn to your home screen to get notifications.</small>'
 return {granted:'<small>Notifications are on.</small>',denied:'<small>Notifications are blocked. Allow them for Bissn in your browser or phone settings.</small>'}[Notification.permission]||
  '<button type="button" data-action="notes">Turn on notifications</button>'
}
// Each notice can be dismissed for good on this device (stored per notice).
function banner(){
 const demo=!!globalThis.STATIC_SITE
 const [key,html]=[
  [demo,'demo','Local testing only'],
  [!demo && !installed && !!state.plan && !canNotify(),'install','Add Bissn to your home screen to hear when someone joins you. <button class="link" data-action="install">How to install</button>'],
  [!demo && (installed || !!state.plan) && canNotify() && Notification.permission==='default','alerts','Get a note when someone says yes or joins your table, even with Bissn closed. <button class="link" data-action="notes">Turn on notifications</button>']
 ].find(([show,key])=>show && !store.getItem('hide-'+key))?.slice(1)||[]
 return key?`<p class="notice"><span>${html}</span><button class="link close" aria-label="Dismiss" data-action="hide-banner" data-key="${key}">✕</button></p>`:''
}
function note(title,body){
 if(globalThis.tr){title=tr(title);body=tr(body)}
 if(!canNotify() || Notification.permission!=='granted')return
 try {new Notification(title,{body,icon:'plate.svg'})}
 catch {navigator.serviceWorker?.ready.then(reg=>reg.showNotification(title,{body,icon:'plate.svg'})).catch(()=>{})}
}
// The page checks for updates while visible.
function notify(before,after){
 const a=after.plan,b=before.plan
 const e=after.ended
 if(e && before.me && b?.id===e.id)note(e.place?'Your seat has closed':'Your search has ended',`Quiet time nearby. Try another time.`)
 if(!a || !before.me)return
 // With alerts from the server on, these would show twice.
 if(!pushOn){
 if(a.status==='proposal' && b?.status!=='proposal')note('A meal suggestion',`${a.person.name} is free at the same time.`)
 if(a.status==='confirmed' && b?.status!=='confirmed')note('Table set',`${a.person.name} · ${a.place.name} · ${clock(a.start)}`)
 const fresh=a.messages.filter(t=>!t.mine).length-(b?.messages?.filter(t=>!t.mine).length||0)
 if(a.status==='confirmed' && b?.status==='confirmed' && fresh>0)note(a.person.name,messages[a.messages.findLast(t=>!t.mine).code])
 }
 if(a.status==='confirmed' && a.start-Date.now()<=900000 && !reminded.has(a.id)){reminded.add(a.id);note('Meal in 15 minutes',`${a.place.name} with ${a.person.name}`)}
}
// Local server: POST to api. Static site (GitHub Pages): the same model runs in this browser.
// Cloudflare error pages and empty 403/405/413 answers are not JSON: one plain message instead of a parser error.
const serverTrouble='Bissn isn’t answering right now. Try again in a minute.'
async function call(body){
 body={...body,tz:timeZone,src:source}
 if(globalThis.localApi)return localApi(body)
 if(globalThis.STATIC_SITE)throw Error('Loading…')
 const response=await fetch('/api',{signal:globalThis.AbortSignal?.timeout?.(18000),method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 const next=await response.json().catch(()=>null)
 if(!next || typeof next!=='object')throw Error(serverTrouble)
 if(next.signedOut && !response.ok){state={me:null,signedOut:true,emailLogin:!!next.emailLogin};render()}
 if(!response.ok)throw Error(typeof next.error==='string'?next.error:serverTrouble)
 return next
}
let activeRequest
async function request(action='read',data={},silent=false){
 if(pending && silent)return
 while(pending)await activeRequest
 activeRequest=performRequest(action,data,silent)
 return activeRequest
}
async function performRequest(action='read',data={},silent=false){
 if(pending)return
 pending=true
 try{
  const next=await call({...data,action,from:start,to:end})
  showLabel()
  if(silent && JSON.stringify(next)===JSON.stringify(state))return true
  if(next.signedOut && !state.signedOut){
   page='home'
   gpsTicket++
   locating=false
   gpsMessage=''
   guestLocation=null
   lastFix=0
   pushTried=pushOn=false
   if(action==='logout' || action==='delete-account')store.setItem('gps','off')
  }

  // Jump to My table only when the plan starts or changes; a routine refresh never moves you.
  const before=state.plan?state.plan.id+state.plan.status:'',after=next.plan?next.plan.id+next.plan.status:''
  if(action!=='profile' && before!==after)page=next.plan?'plan':page==='plan'?'home':page
  notify(state,next)
  if(!state.me && next.me){same=!!next.me.same;farewell=''}
  state=next
  connectPush()
  if(next.me && action!=='read')lastChange=Date.now()
  if(!silent)dlg.close()
  const focus=silent?focusKey():''
  render()
  if(focus)main.querySelector(focus)?.focus()
  if(!silent)toast(confirmation(action,next))
  return true
 }catch(e){
  if(!state.me && action==='read' && !state.signedOut){
   main.innerHTML='<div class="panel narrow stack"><h2>Couldn’t connect</h2><p>Check your connection and try again.</p><button class="primary" data-action="refresh">Retry</button></div>'
   return
  }
  if(e instanceof TypeError || e.name==='TimeoutError'){
   $('header small').textContent='Connection interrupted'
   if(!silent)alert('We couldn’t confirm the change. Check your connection and refresh.')
   return
  }
  if(!silent)alert(e.message)
  else $('header small').textContent='Offline · Retrying'
 }finally{pending=false}
}
// A poll rebuilds the page: put keyboard and screen-reader focus back on the same control (by id or data-action).
function focusKey(){
 const el=document.activeElement
 if(!el || !main.contains?.(el))return ''
 const attrs=el.id?[['id',el.id]]:Object.entries(el.dataset||{}).map(([k,v])=>['data-'+k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()),v])
 return attrs.map(([k,v])=>`[${k}="${v.replace(/["\\]/g,'\\$&')}"]`).join('')
}
function saveAvatar(){
 looks[3]=draftLook.slice()
 if(state.me)request('profile',{...state.me,look:looks[3]})
 else {dlg.close();$('#avatar').innerHTML=face(looks[3])}
}
// Green dot next to the city while the app has a current location.
function showLabel(){
 const live=!!(state.me?.located||guestLocation)
 $('header small').hidden=label==='Live'
 $('header small').innerHTML=(live?'<span class="live" role="img" aria-label="Location on"></span>':'')+label
}
// Short confirmation after an action, so a tap never ends in silence.
let toastTimer
function toast(text){
 if(!text)return
 const el=$('#toast')
 el.innerHTML=icon('check')+escapeText(text)
 el.className='show'
 clearTimeout(toastTimer)
 toastTimer=setTimeout(()=>{el.className=''},2800)
}
function confirmation(action,x){
 const p=x.plan
 if(action==='post')return ''
 return {yes:'You said yes',cancel:'Plan cancelled',remove:'Guest removed',profile:'Profile saved',message:'Message sent',feedback:'Thanks. Only our team sees this.',block:'Blocked',report:'Reported and blocked. Thanks for telling us.',
  'passkey-create':'Passkey saved','passkey-remove':'Passkey removed','passkey-login':'Signed in',login:'Signed in',register:'Account created','email-verify':'Email confirmed','set-password':'Password saved',
  'delete-account':'Your account was deleted.'}[action]||''
}
// Passkeys: the phone's Face ID, fingerprint or screen lock instead of a password.
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const bytes=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
const hasPasskeys=()=>!!globalThis.PublicKeyCredential
// A label for the passkey list, e.g. "iPhone · Safari". Only the browser's own description is used.
function deviceName(){
 const ua=navigator.userAgent
 const system=/iPhone/.test(ua)?'iPhone':/iPad/.test(ua)?'iPad':/Android/.test(ua)?'Android':/Mac OS X/.test(ua)?'Mac':/Windows/.test(ua)?'Windows':/Linux/.test(ua)?'Linux':'Device'
 const browser=/Edg/.test(ua)?'Edge':/Firefox|FxiOS/.test(ua)?'Firefox':/Chrome|CriOS/.test(ua)?'Chrome':/Safari/.test(ua)?'Safari':''
 return browser?system+' · '+browser:system
}
function passkeyError(e){
 alert(e.name==='NotAllowedError'?'Passkey cancelled or timed out.':e.name==='InvalidStateError'?'This device already has a Bissn passkey.':e.message)
}
// New account (username given) or one more passkey for the signed-in account.
async function createPasskey(username){
 const o=await call({action:'passkey-options',mode:'create',...(username?{username}:{})})
 const cred=await navigator.credentials.create({publicKey:{challenge:bytes(o.challenge),rp:{id:o.rpId,name:'Bissn'},
  user:{id:new TextEncoder().encode(o.userId),name:o.name,displayName:o.name},
  // The account's passkeys: a phone that already holds one refuses (InvalidStateError) instead of replacing it.
  excludeCredentials:(o.excludeCredentials||[]).map(id=>({type:'public-key',id:bytes(id)})),
  pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
  authenticatorSelection:{residentKey:'required',userVerification:'required'},attestation:'none',timeout:300000}})
 const r=cred.response
 if(!r.getPublicKey?.())throw Error('This browser can’t save passkeys for Bissn. Update it or use Safari or Chrome.')
 return request('passkey-create',{id:cred.id,clientData:b64(r.clientDataJSON),authData:b64(r.getAuthenticatorData()),
  publicKey:b64(r.getPublicKey()),alg:r.getPublicKeyAlgorithm(),name:deviceName()})
}
async function signInPasskey(button){
 button.disabled=true
 try{
  const o=await call({action:'passkey-options',mode:'get'})
  const cred=await navigator.credentials.get({publicKey:{challenge:bytes(o.challenge),rpId:o.rpId,userVerification:'required',timeout:300000}})
  const r=cred.response
  if(await request('passkey-login',{id:cred.id,clientData:b64(r.clientDataJSON),authData:b64(r.authenticatorData),signature:b64(r.signature)}))
   await useGuestLocation()
 }catch(e){passkeyError(e)}
 finally{button.disabled=false}
}
async function addPasskey(){
 try{await createPasskey()}catch(e){passkeyError(e)}
}
// After a password or email-code sign-in: offer a passkey once.
async function offerPasskey(){
 if(!hasPasskeys())return
 const a=(await call({action:'account'}).catch(()=>({}))).account
 if(!a || a.passkeys.length)return
 modal('Add a passkey',`<p>Next time, sign in with Face ID, fingerprint or your screen lock. Nothing to remember.</p>
 <button class="primary" data-action="add-passkey">${icon('key')} Add a passkey</button><button data-action="close">Not now</button>`)
}
async function afterSignIn(){
 await useGuestLocation()
 offerPasskey()
}
// Email code in two steps on the same form: send the code, then confirm it.
async function codeStep(form,extra,done){
 const f=Object.fromEntries(new FormData(form)),field=form.querySelector('.code'),button=form.querySelector('button.primary')
 button.disabled=true
 try{
  if(field.hidden){
   await call({action:'email-code',email:f.email,...extra})
   field.hidden=false
   field.querySelector('input').required=true
   field.querySelector('input').focus()
   button.textContent='Confirm code →'
   toast('Code sent to '+f.email+'. Check spam too.')
  }else if(await request('email-verify',{email:f.email,code:f.code}))await done()
 }catch(e){alert(e.message)}
 finally{button.disabled=false}
}
const codeField='<label hidden class="code">6-digit code from the email<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6"></label>'
const emailField='<label>Email<input name="email" type="email" required maxlength="254" autocomplete="email" autocapitalize="none" spellcheck="false"></label>'
// "Forgot password?": sign in with an email code, then choose a new password.
function forgotPassword(){
 modal('Forgot password?',`<form class="stack" id="forgotForm"><p>We email you a code. Sign in with it, then choose a new password.</p>${emailField}${codeField}<button class="primary">Send code →</button></form>`)
 $('#forgotForm').onsubmit=e=>{e.preventDefault();codeStep(e.target,{},()=>setPassword(false))}
}
// The current password is needed unless you signed in during the last 15 minutes.
function setPassword(current){
 modal(current?'Change password':'Choose a password',`<form class="stack" id="passwordForm">
 ${current?'<label>Current password<input name="current" type="password" maxlength="200" autocomplete="current-password"></label>':''}
 <label>New password<input name="password" type="password" required minlength="8" maxlength="200" autocomplete="new-password"></label>
 <small>At least 8 characters.</small><button class="primary">Save password</button></form>`)
 $('#passwordForm').onsubmit=e=>{e.preventDefault();request('set-password',Object.fromEntries(new FormData(e.target)))}
}
// Changing an email that is already set needs the current password, unless you signed in during the last 15 minutes.
function addEmail(change,password){
 modal(change?'Change your email':'Add your email',`<form class="stack" id="emailForm"><p>${change?'We send a code to the new address.':'Sign in on a new phone with a code sent to this address.'} Other diners never see it.</p>${emailField}
 ${change&&password?'<label>Current password<input name="current" type="password" maxlength="200" autocomplete="current-password"></label><small>Not needed if you signed in during the last 15 minutes.</small>':''}
 ${change&&!password?'<small>Signed in more than 15 minutes ago? Sign out and in again first.</small>':''}
 ${codeField}<button class="primary">Send code →</button></form>`)
 $('#emailForm').onsubmit=e=>{
  e.preventDefault()
  const {current}=Object.fromEntries(new FormData(e.target))
  codeStep(e.target,current===undefined?{}:{current},()=>{})
 }
}
const day=t=>new Date(t).toLocaleDateString(globalThis.LANG==='de'?'de-AT':'en-GB',{timeZone,day:'numeric',month:'short',year:'numeric'})
// Removed here, and the phone's password manager is told so it can drop it too (where supported).
async function removePasskey(id){
 if(!confirm('Remove this passkey? You can no longer sign in with it.'))return
 if(await request('passkey-remove',{id}))
  PublicKeyCredential.signalUnknownCredential?.({rpId:location.hostname,credentialId:id}).catch(()=>{})
}
async function showAccount(){
 const box=$('#account')
 const a=(await call({action:'account'}).catch(()=>({}))).account
 if(!a || !box.isConnected)return
 box.innerHTML=`<h2>${icon('key')} Sign-in</h2><p>Username <b>${escapeText(a.username)}</b></p>
 <p>${a.password?`${icon('check')} Password set`:'No password'}</p>
 <button type="button" data-action="password" data-current="${a.password}">${a.password?'Change password':'Set a password'}</button>
 ${a.passkeys.length?`<ul class="passkeys">${a.passkeys.map(k=>`<li>${icon('key')}<span><b>${escapeText(k.name||'Passkey')}</b><small>Added ${day(k.created)}${k.used?' · last used '+day(k.used):''}</small></span>
  <button type="button" class="link" data-action="remove-passkey" data-id="${escapeText(k.id)}">Remove</button></li>`).join('')}</ul>`:'<p>No passkey yet.</p>'}
 ${hasPasskeys()?`<button type="button" data-action="add-passkey">${icon('key')} ${a.passkeys.length?'Add a passkey on this device':'Add a passkey'}</button>`:''}
 ${a.google?`<p>${icon('check')} Google connected</p>`:''}
 ${a.email?`<p>Email <b>${escapeText(a.email)}</b></p>${a.emailLogin?`<button type="button" data-action="add-email" data-change="true" data-password="${a.password}">Change email</button>`:''}`:
  a.emailLogin?'<button type="button" data-action="add-email">Add your email</button><small>To sign in on a new phone.</small>':''}`
}
// Download my data: everything the server holds about you, as one JSON file (README: Accounts).
async function downloadData(button){
 button.disabled=true
 try{
  const url=URL.createObjectURL(new Blob([JSON.stringify(await call({action:'export'}),null,2)],{type:'application/json'}))
  const link=document.createElement('a')
  link.href=url
  link.download=`same-table-data-${date(Date.now())}.json`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
  toast('Your data is downloaded')
 }catch(e){alert(e.message)}
 finally{button.disabled=false}
}
const danger='data-tone="danger"'
// Delete account: the current password, unless you signed in during the last 15 minutes.
async function deleteAccount(){
 const a=(await call({action:'account'}).catch(()=>({}))).account
 modal('Delete your account',`<form class="stack" id="deleteForm"><p><b>This cannot be undone.</b> Your account, profile, location, passkeys and other sign-in methods are deleted right away.</p>
 <p>Seats you joined open again for their host. Your own open seats and searches are cancelled, and anyone paired with you goes back to searching.</p>
 <p>Meals you shared stay in the other person’s history as “Deleted account”. Feedback you wrote about someone stays, without your name.</p>
 ${a?.password?'<label>Current password<input name="current" type="password" maxlength="200" autocomplete="current-password"></label><small>Not needed if you signed in during the last 15 minutes.</small>':
  '<small>Signed in more than 15 minutes ago? Sign out and in again first.</small>'}
 <button class="primary" ${danger}>Delete my account</button></form>`)
 $('#deleteForm').onsubmit=async e=>{
  e.preventDefault()
  if(!confirm('Delete your Bissn account for good?'))return
  if(await request('delete-account',Object.fromEntries(new FormData(e.target)))){farewell='Your account was deleted.';render()}
 }
}
// R4: only meet people of my own gender. Remembered from the last seat or search.
let same=false
let joining=true,joinMethod=hasPasskeys()?'passkey':'password',guestLocation=null,guestWalk=10,guestSearch=0
// Guest browsing returns public OSM venues only. Keep the rounded fix in this tab.
function findNearby(){
 const ticket=++guestSearch
 guestLocation=null
 showLabel()
 const box=$('#guestPlaces')
 const button=$('#guestGPS')
 const current=()=>ticket===guestSearch && box.isConnected && state.signedOut
 const fail=text=>{
  if(!current())return
  box.textContent=text
  button.disabled=false
 }
 if(!globalThis.isSecureContext || !navigator.geolocation)return fail('Allow location in a browser with GPS support.')
 button.disabled=true
 box.textContent='Getting your location…'
 navigator.geolocation.getCurrentPosition(({coords})=>{
  if(!current())return
  if(!Number.isFinite(coords.latitude)||!Number.isFinite(coords.longitude)||coords.accuracy>500)
   return fail('Location is too approximate. Enable precise location and try again.')
  guestLocation={lat:Math.round(coords.latitude*1000)/1000,lon:Math.round(coords.longitude*1000)/1000}
  lastFix=Date.now()
  button.disabled=false
  showLabel()
  guestPlaces()
 },e=>fail(e.code===1?'Allow location for this site in your browser settings, then retry.':'Couldn’t get a GPS fix. Please try again.'),{maximumAge:0,enableHighAccuracy:true,timeout:15000})
}
async function guestPlaces(attempt=0){
 const box=$('#guestPlaces')
 const ticket=++guestSearch
 const current=()=>ticket===guestSearch && box?.isConnected && state.signedOut
 if(!guestLocation || !current())return
 if(!attempt)box.textContent='Looking for places to eat…'
 try{
  const result=await call({action:'nearby',loc:guestLocation,walk:guestWalk,from:start,to:end})
  if(!current())return
  const loading=result.mapStatus==='loading' && attempt<13
  const status=typeof result.error==='string'?escapeText(result.error):loading?'Checking OpenStreetMap…':result.mapStatus!=='ready'?'Map service unavailable. Try again shortly.':
   result.nearby.length?'':'No places found for this time. Try a longer walk.'
  box.innerHTML=`<div class="row"><strong>Nearby places</strong><select aria-label="Walking time" data-action="guest-walk">${[5,10,15,20].map(n=>`<option value="${n}" ${n===guestWalk?'selected':''}>${n} min walk</option>`).join('')}</select></div>
  <small>${when({start,end})}</small>
  ${result.nearby.slice(0,5).map(v=>`<div class="spot-row"><strong>${escapeText(v.name)}</strong><small>${details(v)}</small></div>`).join('')}
  ${status?`<small>${status}</small>`:''}
  ${loading?'':`<button data-action="guest-places">Refresh places</button>`}
  <small>Create an account to open or join a table here.</small>`
  if(loading)setTimeout(()=>{if(current())guestPlaces(attempt+1)},3500)
 }catch(e){if(current())box.textContent=e.name==='Error'?e.message:'Couldn’t load places. Try again.'}
}
async function useGuestLocation(){
 if(!guestLocation || !state.me || state.plan || Date.now()-lastFix>300000)return
 const loc=guestLocation
 guestLocation=null
 if(await settings({loc,walk:guestWalk}))store.setItem('gps','on')
}
// Google's "G", as its sign-in branding asks.
const googleLogo='<svg class="symbol" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>'
const googleButton=()=>`<a class="button method" href="/api/google">${googleLogo} Continue with Google</a>`
const methodNames={password:'Password',passkey:'Passkey',google:'Google'}
function joinForm(){
 const methods=['password',...(hasPasskeys()?['passkey']:[]),...(state.googleLogin?['google']:[])]
 if(!methods.includes(joinMethod))joinMethod='password'
 const tabs=methods.length>1?`<div class="tabs days" role="group" aria-label="Sign-in method">${methods.map(m=>`<button type="button" aria-pressed="${m===joinMethod}" data-action="join-method" data-method="${m}">${methodNames[m]}</button>`).join('')}</div>`:''
 if(joinMethod==='google')return tabs+'<p>Use your Google account. Bissn only receives your email address.</p>'+googleButton()
 const mail=state.emailLogin,password=joinMethod==='password'
 return tabs+`<form class="stack" id="join">
 <label>Username<input name="username" required minlength="3" maxlength="24" pattern="[A-Za-z0-9._\\-]+" autocomplete="username" autocapitalize="none" spellcheck="false"></label>
 <small class="hint">3–24 letters, numbers, dots, dashes or underscores. Other diners see your first name, not this.</small>
 ${mail?emailField:''}
 ${password?'<label>Password<input name="password" type="password" required minlength="8" maxlength="200" autocomplete="new-password"></label><small class="hint">At least 8 characters.</small>':''}
 ${mail?codeField:''}
 <button class="primary">${mail?'Send code →':password?'Create account':icon('key')+' Create account with passkey'}</button>
 <small>${mail?'We email you a 6-digit code to confirm the address.':password?'No email reset yet — add a passkey as a backup.':'No password. Your phone signs you in with Face ID, fingerprint or screen lock.'}</small></form>`
}
function signInForm(){
 const others=hasPasskeys()||state.googleLogin
 return `<form class="stack" id="password">
 <label>Username or email<input name="username" required maxlength="254" autocomplete="username" autocapitalize="none" spellcheck="false"></label>
 <label>Password<input name="password" type="password" required maxlength="200" autocomplete="current-password"></label>
 ${state.emailLogin?'<button type="button" class="link forgot" data-action="forgot">Forgot password?</button>':''}
 <button class="primary">Sign in</button></form>
 ${others?'<p class="or"><span>or</span></p>':''}
 ${hasPasskeys()?`<button type="button" class="method" data-action="passkey-sign-in">${icon('key')} Sign in with a passkey</button>`:''}
 ${state.googleLogin?googleButton():''}`
}
function signIn(){
 main.innerHTML=`<div class="entry">
 <section class="hero">
 <div class="hero-copy">
 <p class="eyebrow">Auf an Bissn? · Coffee, lunch or dinner near you</p>
 <h1>One meal,<br><em>two seats.</em></h1>
 <p>Pick a time. We find one person nearby and a place to eat you can both walk to.</p>
 <p class="stickers" aria-label="Bissn in short"><span>1 : 1</span><span>Not a dating app</span><span>Free</span></p>
 <p><button type="button" class="cta" data-action="to-join">Get started →</button></p>
 </div>
 <div class="ticket preview sealed" aria-hidden="true">
 <div class="ticket-head"><b>Table set</b><span>Today · 12:30</span></div>
 <div class="board" id="demoBoard" translate="no">${tiles(demoPlaces[0])}</div>
 <div class="pair"><div class="avatar">${face(looks[0])}</div><div class="stamp">${stamp('SET','12:30')}</div><div class="avatar">${face(looks[1])}</div></div>
 </div>
 </section>
 <div class="stack panel account-access">
 ${farewell?`<p role="status" class="done">${icon('check')} ${farewell}</p>`:''}
 <p class="kicker">${joining?'Create account':'Account access'}</p>
 <h2>${joining?'Join Bissn':'Sign in'}</h2>
 <p>${joining?'Choose how you sign in. Every account has its own username.':'Continue to your Bissn account.'}</p>
 ${joining?joinForm():signInForm()}
 <p class="switch">${joining?'Already registered?':'Need an account?'} <button type="button" class="link" data-action="switch-form">${joining?'Sign in':'Create an account'}</button></p></div>
 <section class="discover stack">
 <h2>How it works</h2>
 <ol class="how">
 <li><b>Pick a time</b> today or tomorrow.</li>
 <li><b>Join an open seat</b> nearby, or we find one person free at the same time.</li>
 <li><b>Both say yes</b> and meet there: a café, a restaurant or a kebab place.</li></ol>
 <p class="trust">Conversation, not dating · Drawn avatars, no photos or ratings · Optional same-gender filter</p>
 <button class="secondary" type="button" id="guestGPS" data-action="find-nearby">${icon('pin')} Preview places near me</button>
 <small>Browse places without an account. We round your location to about 100 metres. Other diners never see it.</small>
 <div id="guestPlaces" class="stack" role="status"></div>
 </section></div>`
 if(guestLocation)guestPlaces()
 rotateBoard($('#demoBoard'))
 const join=$('#join'),password=$('#password')
 if(join)join.onsubmit=async e=>{
  e.preventDefault()
  const f=Object.fromEntries(new FormData(e.target))
  if(state.emailLogin)return codeStep(e.target,{username:f.username,...(f.password===undefined?{}:{password:f.password})},afterSignIn)
  const submit=e.target.querySelector('button.primary')
  submit.disabled=true
  try{
   if(joinMethod==='password'){if(await request('register',f))await afterSignIn()}
   else if(await createPasskey(f.username))await useGuestLocation()
  }catch(error){passkeyError(error)}
  finally{submit.disabled=false}
 }
 if(password)password.onsubmit=async e=>{
  e.preventDefault()
  const submit=e.target.querySelector('button.primary')
  submit.disabled=true
  if(await request('login',Object.fromEntries(new FormData(e.target))))await afterSignIn()
  submit.disabled=false
 }
}
// The logo: back to the start screen from anywhere.
function goHome(){
 if(dlg.open)dlg.close()
 page='home'
 render()
 scrollTo(0,0)
}
// Large QR code, easy to scan from another phone.
function showQR(){
 modal('Share Bissn',`<img class="qr-large" src="app-qr.svg" alt="QR code that opens Bissn">
 <p>Point a phone camera at the code. It opens <b>${escapeText(location.host)}</b>.</p>
 <button type="button" class="primary" data-action="share-app">${icon('share')} Send the link</button>
 <button type="button" class="secondary" data-action="share-challenge">Send the January challenge</button>`)
}
// Profile page tabs: Profile (what others see) or Settings (only you); remembered for the session.
let profileTab='profile'
function profile(){page='profile';profileTab='profile';render()}
// Switch in place, so unsaved changes in the form stay.
function showTab(key){
 profileTab=key
 for(const t of main.querySelectorAll('[role=tab]'))t.setAttribute('aria-selected',t.dataset.tab===key)
 for(const panel of main.querySelectorAll('[role=tabpanel]'))panel.hidden=panel.id!=='tab-'+key
}
function home(){page='home';render()}
function myTable(){page='plan';render()}
function render(){
 $('body').className=state.signedOut?'landing':''
 showLabel()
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
  const tab=(key,title)=>`<button role="tab" id="tab-${key}-label" aria-controls="tab-${key}" aria-selected="${profileTab===key}" data-action="profile-tab" data-tab="${key}">${title}</button>`
  const signOut=globalThis.STATIC_SITE?'':'<button type="button" class="link" data-action="sign-out">Sign out</button>'
  const form=`<form class="stack panel narrow"><div class="person"><div id="avatar">${face(looks[3])}</div><button type="button" data-action="avatar">Design your avatar</button></div>
  ${[['name','First name','Alex'],['job','What you do','Designer'],['topics','Conversation topics','Films, hiking, coffee']].map(([key,title,hint])=>`<label>${title}<input required maxlength="${key==='name'?24:80}" placeholder="${hint}" name="${key}" value="${escapeText(p[key]||'')}"></label>`).join('')}
  <label>Your gender<select name="gender" required><option value="">Choose one</option>${['Woman','Man','Nonbinary'].map(g=>`<option ${g===p.gender?'selected':''}>${g}</option>`).join('')}</select></label>
  ${foodFields(p)}
  ${globalThis.STATIC_SITE?'<small>Demo changes stay in this browser.</small>':''}
  <button class="primary">${p.name?'Save changes':'Find a table →'}</button>${p.name?'':signOut}</form>`
  // Signed up: Profile (what others see) and Settings (only you). At sign-up only the form.
  main.innerHTML=!p.name?`<div class="welcome"><h1>Share a meal</h1><p>Choose what other diners will see.</p></div>${form}`:
  `<div class="welcome"><h1>Your profile</h1></div>
  <div class="split days narrow profile-tabs" role="tablist" aria-label="Profile">${tab('profile','Profile')}${tab('settings','Settings')}</div>
  <div role="tabpanel" id="tab-profile" aria-labelledby="tab-profile-label" ${profileTab==='profile'?'':'hidden'}><p class="narrow tab-note">What other diners see. Helps your guest recognise you.</p>${form}</div>
  <div role="tabpanel" id="tab-settings" aria-labelledby="tab-settings-label" ${profileTab==='settings'?'':'hidden'}><p class="narrow tab-note">Only you see this.</p>
  ${globalThis.STATIC_SITE?'':`<div class="panel narrow stack" id="account"><h2>${icon('key')} Sign-in</h2><p class="loading">Loading sign-in options…</p></div>`}
  <div class="panel narrow stack"><h2>Tell a friend</h2><p>Bissn only works with people nearby. Send it to someone who's free at lunch around you too.</p><button type="button" class="primary" data-action="share-app">${icon('share')} Send the link</button><button type="button" class="secondary" data-action="share-challenge">Send the January challenge</button></div>
  <div class="panel narrow stack"><h2>Support Bissn</h2><p>Bissn is free and has no ads. If it brought you a good meal, you can chip in. Optional, and it changes nothing in the app.</p><a class="button tip" href="https://ko-fi.com/davidschneiderbauer" target="_blank" rel="noopener noreferrer">♥ Donate on Ko-fi</a></div>
  <div class="panel narrow stack" translate="no"><h2>Sprache · Language</h2><div class="tabs days" role="group" aria-label="Sprache · Language"><button type="button" data-action="lang" data-lang="de" aria-pressed="${globalThis.LANG==='de'}">Deutsch</button><button type="button" data-action="lang" data-lang="en" aria-pressed="${globalThis.LANG!=='de'}">English</button></div></div>
  <div class="panel narrow stack"><h2>This device</h2><button type="button" data-action="install">Install guide</button>${notesSetting()}${signOut}</div>
  ${globalThis.STATIC_SITE?'':`<div class="panel narrow stack"><h2>Your data</h2><p>Download a copy of what Bissn holds about you, or delete your account.</p>
  <button type="button" data-action="download-data">Download my data</button>
  <button type="button" data-action="delete-account" ${danger}>Delete account</button></div>`}</div>`
  if(p.name && !globalThis.STATIC_SITE)showAccount()
  $('form').onsubmit=e=>{
   e.preventDefault()
   page='home'
   const useFix=!state.me && guestLocation && Date.now()-lastFix<300000
   const fields=[...new FormData(e.target)]
   request('profile',{...Object.fromEntries(fields),food:fields.filter(([k])=>k==='food').map(([,v])=>v),look:looks[3],...(useFix?{loc:guestLocation}:{})}).then(ok=>{
    if(ok && useFix){guestLocation=null;store.setItem('gps','on');if(guestWalk!==10)settings({walk:guestWalk})}
   })
  }
  return
 }
 if(state.plan && page==='plan')return planView(state.plan)
 if(!state.me.located && page==='home')return whereView()
 if(page==='plan'){
  main.innerHTML=endedCard()+`<div class="panel narrow stack"><h2>No plans yet</h2><button class="primary" data-action="find">Find a table</button></div>`+feedback()+historyPanel()
  return
 }
 const today=date(Date.now()),tomorrow=date(Date.parse(today+'T12:00Z')+86400000)
 const reach=state.me.walk
 const seats=state.seats.filter(x=>!same||x.person.sameGender)
 const plan=state.plan
 const left=plan?`<div class="panel stack"><h2>${icon(marks[plan.status])} ${titles[plan.status]}</h2>${place(plan)}<p>${plan.status==='waiting'?'You are looking for company. Joining a table below ends your search.':'You have a plan. Cancel it on My table to make a new one or join a seat.'}</p><button class="primary" data-action="plans">Go to my table →</button></div>`:''
 const gpsOn=!locating && store.getItem('gps')==='on'
 // When & where: one compact bar above both columns (hidden while a plan is under way, as before).
 const bar=plan?'':`<section class="panel bar" aria-label="When and where">
 ${presetButtons()}<div class="split days" role="group" aria-label="Day">${[today,tomorrow].map((d,i)=>`<button aria-pressed="${date(start)===d}" data-action="day" data-day="${d}">${i?'Tomorrow':'Today'}</button>`).join('')}</div>
 <label>From<select class="time" data-action="from">${times(clock(start))}</select></label><label>Until<select class="time" data-action="until">${times(clock(end))}</select></label>
 <label>Walking distance<select data-action="walk">${[5,10,15,20].map(n=>`<option value="${n}" ${n===reach?'selected':''}>${n} min</option>`).join('')}</select></label>
 <div class="facts">${gpsOn?`<span class="gps"><i class="live"></i>Location on · <button class="link" data-action="locate">Update</button></span>`:`<button data-action="locate" ${locating?'disabled':''}>${icon('pin')} Use my location</button>`}
 ${genderField('hostGender')}
 <label class="check"><input type="checkbox" ${same?'checked':''} data-action="same">Only people of my gender</label>
 ${gpsMessage?`<small role="status">${gpsMessage}</small>`:''}</div></section>`
 const match=plan?'':`<section class="panel stack match"><h2>${icon('find')} Find company</h2>${foodLine()}
 <button class="primary" data-action="find-someone">Find someone · ${clock(start)}–${clock(end)} →</button>
 <p class="how-short">One person within ${reach} min. We pick the place, you both say yes.</p></section>`
 const empty=`No open seats within ${reach} min yet.${plan?'':' Open one at a place below.'}`
 const tables=`<section class="panel stack tables"><h2>${icon('coffee')} Tables & places nearby</h2>
 ${seats.map(x=>`<article class="stack seat">${person(x.person)}${place(x)}<div class="row">${x.late?'<small>Joining after the start is OK.</small>':''}${block(x)}${plan&&plan.status!=='waiting'?'':`<button class="primary" data-action="join" data-id="${x.id}">Join →</button>`}</div></article>`).join('')||`<div class="empty"><p>${empty}</p><button class="link" data-action="share-app">${icon('share')} Tell someone nearby about Bissn</button></div>`}${plan?'':nearbyPanel()}</section>`
 main.innerHTML=`<div class="welcome"><h1>${greeting()}</h1><p>Choose a time or join an open seat near you.</p></div>${banner()}${endedCard()}
 ${bar}<div class="layout${seats.length?' seats':''}">${left}${match}${tables}</div>${feedback()}`
}
// Quarter-hour choices in 24-hour local time; a value off the grid stays selectable.
function times(chosen){
 const all=Array.from({length:96},(_,i)=>String(i/4|0).padStart(2,'0')+':'+String(i%4*15).padStart(2,'0'))
 if(!all.includes(chosen))all.push(chosen),all.sort()
 return all.map(t=>`<option ${t===chosen?'selected':''}>${t}</option>`).join('')
}
// One line "Your gender: Man · Change"; Change reveals the select in place (R4: editable before posting).
let editGender=false
function genderField(id){
 return `<span class="gender" ${editGender?'hidden':''}>Your gender: <b>${escapeText(state.me.gender||'')}</b> · <button class="link" data-action="edit-gender">Change</button></span>
 <label class="gender" ${editGender?'':'hidden'}>Your gender<select id="${id}" data-action="gender">${['Woman','Man','Nonbinary'].map(g=>`<option ${g===state.me.gender?'selected':''}>${g}</option>`).join('')}</select></label>`
}
function showGender(){editGender=true;render();$('#hostGender')?.focus()}
function settings(change){
 return request('settings',{walk:state.me.walk,...change})
}
let lastFix=0,gpsTicket=0,locating=false,gpsMessage=''
function locate(silent=false){
 if(locating || !state.me || state.plan)return
 const ticket=++gpsTicket
 locating=true
 lastFix=Date.now()
 gpsMessage='Finding your location…'
 render()
 function finish(message){
  if(ticket!==gpsTicket)return
  locating=false
  gpsMessage=message
  if(page==='home' && state.me)render()
 }
 function fail(e){
  if(ticket!==gpsTicket)return
  if(e.code===1)store.setItem('gps','off')
  finish(e.code===1?'Location blocked. Allow location in site settings and retry.':e.code===3?'GPS timed out. Try again outside or near a window.':'Location unavailable. Your starting point did not change.')
 }
 if(globalThis.isSecureContext===false || !globalThis.navigator?.geolocation)
  return finish('Open this page over HTTPS in a browser with location access.')
 try{
  navigator.geolocation.getCurrentPosition(async p=>{
   if(ticket!==gpsTicket)return
   if(!state.me || state.plan || page!=='home')return finish('')
   const {latitude,longitude,accuracy}=p.coords
   if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||accuracy>500)
    return finish('Location too imprecise. Enable precise location and retry.')
   const loc={lat:Math.round(latitude*1000)/1000,lon:Math.round(longitude*1000)/1000}
   const ok=await settings({loc})
   if(ticket!==gpsTicket)return
   if(!ok)return finish('Could not update your location. Please retry.')
   if(!globalThis.STATIC_SITE)store.setItem('gps','on')
   finish(accuracy>150?'Location is approximate. Try a longer walk.':'')
  },fail,{maximumAge:silent?60000:0,timeout:15000,enableHighAccuracy:true})
 }catch{fail({})}
}
function autoLocate(){
 if(!globalThis.STATIC_SITE && store.getItem('gps')==='on' && state.me && !state.plan && page==='home' && Date.now()-lastFix>300000)locate(true)
}
function nearbyPanel(){
 const current=state.window?.[0]===start && state.window?.[1]===end
 const rows=current?state.nearby:[]
 const message=locating?'Waiting for GPS…':!current?'Refresh to see places for this time.':state.mapStatus==='loading'?'Loading nearby places…':state.mapStatus==='unavailable'?'Map service unavailable. Try again in 90 seconds.':rows.length?'':'No places found for this time. Try a longer walk or another time.'
 return `<div class="stack" id="nearby"><div><h3>Places to eat nearby</h3><small>Cafés, restaurants & quick bites within ${state.me.walk} min · OpenStreetMap</small></div>
 ${message?`<small role="status">${message}</small>`:''}
 ${locating?'':rows.slice(0,3).map(v=>`<div class="row venue"><div><strong>${escapeText(v.name)}</strong><br><small>${details(v)}</small></div><button data-action="open-seat" data-venue="${v.i}">Open here</button></div>`).join('')}
 ${!locating && rows.length?'<button data-action="open-seat">Choose from all places nearby →</button>':''}
 ${!locating && message?'<button data-action="refresh">Refresh places</button>':''}</div>`
}
// Without the real location the app cannot show anything nearby: one simple screen.
function whereView(){
 const off=store.getItem('gps')==='off'
 main.innerHTML=`<div class="welcome"><h1>Where are you?</h1><p>We show people and places within walking distance of you.</p></div>${endedCard()}
 <div class="panel narrow stack"><p>We save an approximate position for nearby places and tables. Other diners never see it.</p>
 ${gpsMessage?'<p role="status">'+gpsMessage+'</p>':''}
 ${off?'<p class="notice">Location is blocked. Allow it for this site in your phone’s settings, then tap below.</p>':''}
 <button class="primary" data-action="locate">${icon('pin')} Share my location</button></div>`
}
function timestamp(d,t){
 const utc=Date.parse(d+'T'+t+'Z')
 const local=Date.parse(date(utc)+'T'+clock(utc)+'Z')
 const result=utc+(utc-local)
 if(clock(result)!==t || date(result)!==d)throw Error('Choose a valid time.')
 return result
}
// Quick times: one tap for the usual moments. Past ones move to tomorrow. "Soon" is half an hour from now.
const presets=[['soon','Soon','in 30 min'],['lunch','Lunch','12:00','13:30'],['coffee','Coffee','15:00','16:00'],['dinner','Dinner','18:30','20:00']]
function presetButtons(){
 return `<div class="presets" role="group" aria-label="Quick times">${presets.map(([k,label,a,b])=>{
  const soon=Math.ceil((Date.now()+1800000)/900000)*900000
  const on=b?clock(start)===a&&clock(end)===b:start===soon&&end===soon+3600000
  return `<button type="button" data-action="preset" data-p="${k}" aria-pressed="${on}"><b>${label}</b><small>${b?a:a}</small></button>`}).join('')}</div>`
}
function setPreset(k){
 const p=presets.find(x=>x[0]===k)
 if(!p)return
 if(!p[3]){defaultWindow();return request()}
 const today=date(Date.now()),next=date(Date.parse(today+'T12:00Z')+86400000)
 let d=today,s=timestamp(d,p[2]),e=timestamp(d,p[3])
 if(e-Date.now()<45*60000){d=next;s=timestamp(d,p[2]);e=timestamp(d,p[3])}
 start=Math.max(s,Math.ceil((Date.now()+900000)/900000)*900000);end=e
 request()
}
function setDay(d){
 start=timestamp(d,clock(start));end=timestamp(d,clock(end));request()
}
function setTime(el,last){
 try{
  const value=timestamp(date(start),el.value)
  if(last)end=value
  else start=value
  request()
 }catch{render();alert('Choose a valid time.')}
}
// Food preferences are optional and only sort cafés and company, never hide anyone (README: Food).
const foodNames={coffee:'Coffee & cake',austrian:'Local & regional',italian:'Italian & pizza',asian:'Asian',other:'Other'}
const dietNames={vegetarian:'Vegetarian',vegan:'Vegan'}
const foodOf=p=>Array.isArray(p?.food)?Object.keys(foodNames).filter(k=>p.food.includes(k)).map(k=>foodNames[k]).join(', '):''
const dietOf=p=>Object.hasOwn(dietNames,p?.diet??'')?dietNames[p.diet]:''
// Profile: "What do you like?" chips and the diet. At sign-up it stays folded so the first form is short.
function foodFields(p){
 const food=Array.isArray(p.food)?p.food:[],diet=dietOf(p)?p.diet:'any'
 const pill=(attrs,text,on)=>`<label><input type="checkbox" data-action="food" ${attrs} ${on?'checked':''}>${text}</label>`
 const body=`<div class="stack"><fieldset><legend>What do you like? <small>(optional)</small></legend><div class="pills">
 ${pill('value=""','Anything is fine',!food.length)}${Object.entries(foodNames).map(([k,t])=>pill(`name="food" value="${k}"`,(k==='coffee'?'☕ ':'')+t,food.includes(k))).join('')}</div></fieldset>
 <fieldset><legend>Diet</legend><div class="segments">${[['any','Anything'],...Object.entries(dietNames)].map(([k,t])=>`<label><input type="radio" name="diet" value="${k}" ${k===diet?'checked':''}>${t}</label>`).join('')}</div></fieldset>
 <small>Only sorts places and company, never hides anyone. The person you meet sees it.</small></div>`
 return p.name?`<div class="food" id="food">${body}</div>`:`<details class="food" id="food"><summary>Food preferences (optional)</summary>${body}</details>`
}
// "Anything is fine" clears the other choices; clearing them all selects it again.
function chooseFood(el){
 const boxes=Array.from(el.form.querySelectorAll('[data-action=food]')),anything=boxes.find(b=>!b.value)
 if(el===anything)for(const b of boxes)b.checked=b===anything
 else anything.checked=!boxes.some(b=>b.value && b.checked)
}
// The heading on Find a table asks the question of the hour.
function greeting(h=new Date().getHours()+new Date().getMinutes()/60){
 return h<10.5?'Up for coffee?':h<14.5?'Up for lunch?':h<17?'Coffee this afternoon?':h<21.5?'Up for dinner?':'Lunch tomorrow?'
}
// Find company: "Food: Asian, Italian & pizza · (leaf) Vegetarian · Change".
function foodLine(){
 const diet=dietOf(state.me)
 return `<p class="food-line">Food: <b>${foodOf(state.me)||'anything'}</b>${diet?` · <b class="veg">${icon('leaf')}${diet}</b>`:''} · <button class="link" data-action="food-prefs">Change</button></p>`
}
function likes(p){
 const text=[foodOf(p)&&'Likes '+foodOf(p),dietOf(p)].filter(Boolean).join(' · ')
 return text?`<small class="likes">${text}</small>`:''
}
function person(p){
 return `<div class="person">${face(p.look)}<div><h3>${escapeText(p.name)}</h3><p>${escapeText(p.job)}</p><small>${escapeText(p.topics)}</small>${likes(p)}</div></div>`
}
function when(x){
 return `${date(x.start)===date(Date.now())?'Today':'Tomorrow'} · ${clock(x.start)}–${clock(x.end)}`
}
// For things that already happened: Today, Yesterday or the date.
function pastWhen(x){
 const d=date(x.start),now=Date.now()
 const label=d===date(now)?'Today':d===date(now-86400000)?'Yesterday':new Date(x.start).toLocaleDateString(globalThis.LANG==='de'?'de-AT':'en-GB',{timeZone,weekday:'short',day:'numeric',month:'short'})
 return `${label} · ${clock(x.start)}–${clock(x.end)}`
}
// My table → History. Newest first; the server already left out internal steps and blocked people.
function historyPanel(){
 if(!state.history?.length)return ''
 const what=x=>x.status==='done'?`Table set with ${escapeText(x.person.name)}`:
  x.status==='expired'?(x.place?'Seat closed':'Search ended'):x.person?`Cancelled · with ${escapeText(x.person.name)}`:'Cancelled'
 return `<div class="panel narrow stack"><h2>${icon('time')} History</h2><ul class="history">${state.history.map(x=>`<li>
 ${x.person?face(x.person.look):`<span class="mark">${icon(x.status==='expired'?'time':'close')}</span>`}
 <span><b>${what(x)}</b><small>${x.place?escapeText(x.place.name)+' · ':''}${pastWhen(x)}</small></span></li>`).join('')}</ul></div>`
}
// On a suggestion the server says only how the guest's walk compares with yours, never their minutes.
const guestWalks={same:'similar walk',longer:'longer walk',shorter:'shorter walk'}
// Google Maps opens the right branch of a chain: by name and street when OSM has the address,
// otherwise by name at the café's coordinates (search) or at the exact point (directions).
const located=v=>Number.isFinite(v?.lat) && Number.isFinite(v?.lon)
const point=v=>v.lat.toFixed(5)+','+v.lon.toFixed(5)
const mapLink=v=>v.addr && !located(v) ? 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(v.name+', '+v.addr) :
 'https://www.google.com/maps/search/'+encodeURIComponent(v.name)+'/@'+point(v)+',19z'
const destination=v=>located(v) ? point(v) : v.addr ? v.name+', '+v.addr : v.name
const vegNames={vegetarian:'Vegetarian options',vegan:'Vegan options'}
function details(v){
 const walks=Object.hasOwn(guestWalks,v.guestWalk??'') ? 'You ~'+v.walk+' min · Guest: '+guestWalks[v.guestWalk] : '~'+v.walk+' min walk'
 const hours={open:'<b class="ok">Open then</b>',closed:'Closed then',unknown:'Check hours'}
 // OpenStreetMap's cuisine ("japanese") and a leaf when it marks vegetarian or vegan food.
 const cuisine=v.cuisine?escapeText(v.cuisine[0].toUpperCase()+v.cuisine.slice(1)):''
 const veg=Object.hasOwn(vegNames,v.veg??'')?'<span class="veg" role="img" aria-label="'+vegNames[v.veg]+'" title="'+vegNames[v.veg]+'">'+icon('leaf')+'</span>':''
 // Separate chips: a line breaks only between them, never inside one.
 return [walks,hours[v.hours],cuisine,veg,located(v)?'<a href="'+mapLink(v)+'" target="_blank" rel="noreferrer">Map ↗</a>':''].filter(Boolean).map(t=>'<span class="chip">'+t+'</span>').join(' ')
}
function place(x){
 return `<div class="place"><strong>${icon('pin')}${x.place?escapeText(x.place.name):'Place to be chosen'}</strong><p>${x.place?details(x.place)+' · ':''}${when(x)}</p></div>`
}
function picker(list){
 return `<div class="stack venues" role="radiogroup" aria-label="Public place">${[...list].sort((a,b)=>(a.hours!=='open')-(b.hours!=='open')||a.walk-b.walk).map((v,i)=>`<label class="cafe"><input type="radio" name="venue" value="${v.i}" ${i?'':'checked'}>${escapeText(v.name)}<small>${details(v)}</small></label>`).join('')}</div>`
}
const venue=()=>Number(document.querySelector('[name=venue]:checked')?.value)
async function openSeat(preferred){
 if(locating)return alert('Wait for your location to update.')
 while(pending)await activeRequest
 if(start<=Date.now() || end-start<1800000)return alert('Choose a future window of at least 30 minutes.')
 if(!await request('read',{},true))return alert('Could not refresh places. Try again.')
 if(state.plan || state.window?.[0]!==start || state.window?.[1]!==end)return
 if(!state.nearby.length){
  render()
  $('#nearby')?.scrollIntoView({block:'center'})
  return
 }
 const options=state.nearby.slice()
 if(preferred!==undefined){
  if(!options.some(v=>v.i===preferred))return alert('This place is no longer available.')
  options.sort((a,b)=>Number(b.i===preferred)-Number(a.i===preferred))
 }
 modal('Open a seat',`<strong>${when({start,end})}</strong><small>Your gender · ${state.me.gender} <button class="link" data-action="change-gender">Change</button></small>${picker(options)}<label class="check"><input type="checkbox" id="late">Joining after the start is OK</label><p>The first guest to join confirms the meal.</p><button class="primary" data-action="post-here">Open a seat</button>`)
}
 const titles={open:'Your seat is open',waiting:'Looking for company',proposal:'A meal suggestion',confirmed:'Table set'}
const marks={open:'coffee',waiting:'find',proposal:'magic',confirmed:'check'}
const steps={open:['Table open','Someone joins','Table set'],waiting:['Searching nearby','Both say yes','Table set'],proposal:['Found someone','Both say yes','Table set']}
function progress(status){
 return `<ol class="how">${steps[status].map((t,i)=>`<li${i===1?' aria-current="step"':''}>${icon(['check','time','coffee'][i])}${t}</li>`).join('')}</ol>`
}
// You, then the seat across: empty until someone joins, greyed out until they say yes.
function seatPair(x){
 const guest=x.person?`<div class="avatar ${x.theyAccepted?'said-yes':'pending'}">${face(x.person.look)}</div>`:`<div class="avatar empty">${icon(x.status==='waiting'?'find':'plus')}</div>`
 return `<div class="pair" aria-hidden="true"><div class="avatar">${face(state.me.look)}</div><span class="dots"><i></i><i></i><i></i></span>${guest}</div>`
}
// Turn a search into an open seat at a café of your choice, same time.
function pickNow(id,from,to){
 if(!state.nearby.length)return modal('No places available','<p>None found yet. The first time in a new area, places near you can take up to 20 seconds to load: try again shortly. Otherwise choose a longer walk or another time.</p>')
 modal('Open a seat instead',`<strong>${when({start:from,end:to})}</strong>${picker(state.nearby)}<label class="check"><input type="checkbox" id="late">Joining after the start is OK</label><p>We stop searching and open a seat there. The first person nearby to join gets it.</p><button class="primary" data-action="switch" data-id="${id}" data-from="${from}" data-to="${to}">Open a seat here</button>`)
}
async function switchToSeat(id,from,to){
 const choice=venue(),late=$('#late').checked
 if(!Number.isInteger(choice))return alert('Choose a place.')
 if(await request('cancel',{id}))request('post',{start:from,end:to,place:choice,pick:false,late,same})
}
function post(place,pick,late=false){if(locating)return alert("Wait for GPS to finish.");request('post',{start,end,place,pick,late,same})}
function act(action,id,extra={}){return request(action,{id,...extra})}
function block(x){
 return `<button class="link" data-action="report-sheet" data-id="${x.id}">Report or block</button>`
}
// Report with a reason (our team sees it, the other person never does) or only block. Both hide you from each other.
function reportSheet(id){
 modal('Report or block',`<p>You will not see each other again and any shared plan ends. A report also goes to our team, never to the other person.</p>
 <input id="note" maxlength="400" placeholder="What happened? (optional)">
 <div class="stack">${['Unwanted flirting','Something felt off','Rude or offensive'].map((t,i)=>`<button data-action="report" data-id="${id}" data-code="${i+2}">${t}</button>`).join('')}</div>
 <button class="link" data-action="block" data-id="${id}">Only block, no report</button>`)
}
// While searching: open tables nearby that share at least 30 minutes with the search. Joining ends the search.
function openTables(x){
 const fit=state.seats.filter(t=>(!same||t.person.sameGender) && Math.min(t.end,x.end)-Math.max(t.start,x.start)>=1800000)
 return fit.length?`<h3>Open tables at your time</h3>${fit.map(t=>`<article class="stack seat">${person(t.person)}${place(t)}<div class="row">${block(t)}<button class="primary" data-action="join" data-id="${t.id}">Join instead →</button></div></article>`).join('')}`:''
}
// Sharing: the phone's share sheet (WhatsApp, Instagram, Slack …), else the text is copied.
// Only what the person sees here goes out: meal, place and time, never their name or location.
const appLink=()=>(globalThis.location?.origin||'https://bissn.pages.dev')+'/'
const meal=t=>{const h=Number(clock(t).slice(0,2));return h<11?'coffee':h<15?'lunch':h>=17?'dinner':'a bite'}
function shareText(x){
 const at=x.place?' at '+x.place.name:'', time=(date(x.start)===date(Date.now())?'today ':'tomorrow ')+clock(x.start)
 if(x.status==='open')return `Free seat for ${meal(x.start)}${at}, ${time}. Join me on Bissn:`
 if(x.status==='waiting')return `Up for ${meal(x.start)} ${time}? I'm looking for company nearby on Bissn:`
 return `Got a table${at} for ${meal(x.start)} with someone new. Try Bissn:`
}
async function share(text,url=appLink()){
 text=globalThis.tr?globalThis.tr(text):text
 try{
  if(navigator.share)return await navigator.share({title:'Bissn',text,url})
  await navigator.clipboard.writeText(text+' '+url)
  toast('Copied. Paste it in a chat.')
 }catch(e){if(e?.name!=='AbortError')prompt('Copy this and send it:',text+' '+url)}
}
// A calendar file for the table: the phone offers to add it, with the place and a reminder 15 minutes before.
function calendarFile(x){
 const stamp=t=>new Date(t).toISOString().replace(/[-:]/g,'').replace(/\.\d+/,'')
 const esc=t=>String(t).replace(/[\\;,]/g,m=>'\\'+m).replace(/\n/g,'\\n')
 const tr=globalThis.tr||(t=>t)
 const title=tr('Bissn with')+' '+x.person.name+' · '+x.place.name
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Bissn//EN','BEGIN:VEVENT','UID:'+x.id+'@bissn','DTSTAMP:'+stamp(Date.now()),
  'DTSTART:'+stamp(x.start),'DTEND:'+stamp(Math.min(x.end,x.start+5400000)),'SUMMARY:'+esc(title),'LOCATION:'+esc(x.place.addr?x.place.name+', '+x.place.addr:x.place.name),
  'DESCRIPTION:'+esc(tr('Look for')+' '+x.person.name+'. '+appLink()),
  'BEGIN:VALARM','TRIGGER:-PT15M','ACTION:DISPLAY','DESCRIPTION:'+esc(title),'END:VALARM','END:VEVENT','END:VCALENDAR'].join('\r\n')
}
function addToCalendar(){
 const x=state.plan
 if(!x?.place||!x.person)return
 const url=URL.createObjectURL(new Blob([calendarFile(x)],{type:'text/calendar'}))
 const a=document.createElement('a');a.href=url;a.download='bissn.ics';document.body.append(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(url),10000)
}
const shareButton=(x,label,cls='')=>`<button type="button" class="${cls}" data-action="share-plan" data-id="${x.id}">${icon('share')} ${label}</button>`
function planView(x){
 const confirmed=x.status==='confirmed'
 let content=''
 if(x.status==='proposal'){
  const who=escapeText(x.person?.name||'They')
  content=!x.options.length?'<p>No suitable place remains. Tap “Not this time” to look for someone else.</p>':x.accepted?`<p>Waiting for ${who} to say yes.</p>`:`${x.theyAccepted?`<p class="notice yes-first">${icon('check')}<span>${who} already said yes. Your turn.</span></p>`:''}<button class="primary" data-action="yes" data-id="${x.id}">Yes, count me in</button>`
  content+=`<small>Reply by ${clock(x.start-900000)}.</small><button data-action="skip" data-id="${x.id}">Not this time</button>`
 }
 if(x.status==='open')content=(x.guestLeft?'<p class="notice">Your guest cancelled. Your seat is open again.</p>':'')+'<p>The first person nearby to join gets the seat.</p>'+shareButton(x,'Share this seat','primary')+'<small>Friends and colleagues nearby can join it. They see the place and time, nothing else.</small>'
 if(x.status==='waiting')content=`<small>Searching until ${clock(Math.max(x.start-900000,x.end-3600000))}.</small>
 ${shareButton(x,'Ask friends nearby','secondary')}
 <div class="row"><button data-action="find">Back to start</button><button data-action="pick-now" data-id="${x.id}" data-from="${x.start}" data-to="${x.end}">Open a seat instead</button></div>${openTables(x)}`
 const actions=`<div class="row">${x.status==='proposal'?'':`<button data-action="cancel" data-id="${x.id}">Cancel plan</button>`}${x.removable?`<button class="link" data-action="remove" data-id="${x.id}">Remove guest</button>`:''}${x.person?block(x):''}</div>`
 if(!confirmed){
  main.innerHTML=`<div class="narrow stack">${banner()}</div><div class="panel narrow stack"><h2>${icon(marks[x.status])} ${titles[x.status]}</h2>${seatPair(x)}${progress(x.status)}${x.person?person(x.person):''}${place(x)}${content}${actions}</div>`+historyPanel()
  return
 }
 // Walking directions in Google Maps (app or web) to this exact café; OpenStreetMap as an alternative.
 const map=`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination(x.place))}&travelmode=walking`
 const cafe=x.place?.name||'Table'
 main.innerHTML=`<div class="narrow stack">${banner()}<div class="ticket" id="ticket">
 <div class="ticket-head"><h2>Table set</h2><span>${when(x)}</span></div>
 <div class="board" role="img" translate="no" aria-label="${escapeText(cafe)}">${tiles(cafe)}</div>
 <div class="pair"><div class="avatar">${face(state.me.look)}</div><div class="stamp">${stamp('SET',clock(x.start))}</div><div class="avatar">${face(x.person.look)}</div></div>
 <p class="with">You and ${escapeText(x.person.name)}</p><div class="stub"><div class="place"><strong>${icon('pin')}${escapeText(cafe)}</strong><p>${details(x.place)}</p></div></div></div>
 <div class="split ticket-actions">${shareButton(x,'Share','secondary')}<button type="button" class="secondary" data-action="calendar">${icon('time')} Add to calendar</button></div>
 <div class="panel stack"><h2>Find each other</h2>
 <div class="person">${face(x.person.look)}<div><h3>Look for ${escapeText(x.person.name)}</h3><p>${describe(x.person.look)}</p><small>${escapeText(x.person.job)} · ${escapeText(x.person.topics)}</small>${likes(x.person)}</div></div>
 <div class="split"><a class="button" target="_blank" rel="noreferrer" href="${map}">${icon('pin')} Directions</a><button data-action="show-me">Show my avatar</button></div>
 <small>Meet inside the place, not before. Tell a friend where you are. Opens Google Maps. <a target="_blank" rel="noreferrer" href="https://www.openstreetmap.org/${x.place.osm}">Also on OpenStreetMap</a>.</small>
 <h3>Quick messages</h3>${x.messages.map(t=>`<p><b>${t.mine?'You':escapeText(x.person.name)}</b> · ${messages[t.code]}${t.at?` <small>${clock(t.at)}</small>`:''}</p>`).join('')||'<small>No messages yet. Tap one when you arrive.</small>'}
 <div class="split">${messages.map((t,i)=>i===5?'':`<button data-action="message" data-id="${x.id}" data-code="${i}">${t}</button>`).join('')}</div>
 ${actions}</div>${historyPanel()}</div>`
 flapIn($('#ticket'),x.id)
}
// The café name on a split-flap board, like the old Solari departure boards: one module per letter, words kept whole.
// Each module has a fixed top half (next letter), a fixed bottom half (current letter) and a flap that falls from the
// hinge in the middle: its front carries the current top half, its back the next bottom half.
const flapDrum=' ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789&.\'-'
const glyph=c=>`<b>${escapeText(c===' '?'\u00a0':c)}</b>`
const module_=c=>`<span class="tile" data-c="${escapeText(c)}"><span class="half top">${glyph(c)}</span><span class="half bottom">${glyph(c)}</span><span class="flap front" hidden>${glyph(c)}</span><span class="flap back" hidden>${glyph(c)}</span></span>`
function tiles(text,from){
 let k=0
 return text.toUpperCase().split(/\s+/).filter(Boolean).map(w=>`<span class="word">${[...w].map(c=>module_(from?from[k++]??' ':c)).join('')}</span>`).join('')
}
// The letters a module passes on its way to the target, in drum order, at most `max` of them (real boards turn the
// whole drum; a short run keeps the moment under a second).
function drumRun(from,to,max){
 const d=[...flapDrum],a=Math.max(0,d.indexOf(from)),b=d.indexOf(to)
 if(b<0)return [to]
 const run=[];for(let i=a;i!==b;i=(i+1)%d.length)run.push(d[(i+1)%d.length])
 return run.slice(-max)
}
// One flip of one module. Resolves when the flap has landed. Uses the Web Animations API, so DevTools can slow it.
function flip(t,next,last){
 const cur=t.dataset.c,[top,bottom,front,back]=t.children
 top.innerHTML=glyph(next);front.innerHTML=glyph(cur);back.innerHTML=glyph(next)
 front.hidden=back.hidden=false
 const fall=last?150:62
 const a=front.animate([{transform:'rotateX(0deg)',filter:'brightness(1)'},{transform:'rotateX(-90deg)',filter:'brightness(.6)'}],{duration:fall*.5,easing:'cubic-bezier(.55,0,1,.45)',fill:'both'})
 return a.finished.then(()=>{
  front.hidden=true
  const land=last?[{transform:'rotateX(90deg)',filter:'brightness(1.35)'},{transform:'rotateX(-14deg)',filter:'brightness(.97)',offset:.62},{transform:'rotateX(5deg)',filter:'brightness(1.02)',offset:.84},{transform:'rotateX(0deg)',filter:'brightness(1)'}]
   :[{transform:'rotateX(90deg)',filter:'brightness(1.35)'},{transform:'rotateX(0deg)',filter:'brightness(1)'}]
  const b=back.animate(land,{duration:last?fall*1.3:fall*.5,easing:last?'cubic-bezier(.2,.7,.3,1)':'cubic-bezier(0,.55,.45,1)',fill:'both'})
  return b.finished.then(()=>{bottom.innerHTML=glyph(next);back.hidden=true;a.cancel();b.cancel();t.dataset.c=next})
 })
  .catch(()=>{})
}
// Turn every module of a board to its target letter. delay(i) staggers left to right, like a board being driven.
function driveBoard(board,targets,{max=7,delay=i=>i*28}={}){
 const mods=[...board.querySelectorAll('.tile')]
 const canAnimate=typeof mods[0]?.animate==='function'
 return Promise.all(mods.map((t,i)=>{
  const to=targets[i]??' '
  if(!canAnimate){t.dataset.c=to;t.querySelectorAll('b').forEach(b=>b.textContent=to);return}
  const run=drumRun(t.dataset.c||' ',to,max)
  return new Promise(r=>setTimeout(r,delay(i))).then(()=>run.reduce((p,c,k)=>p.then(()=>t.isConnected&&flip(t,c,k===run.length-1)),Promise.resolve()))
 }))
}
const letters=text=>text.toUpperCase().split(/\s+/).filter(Boolean).join('').split('')
// The landing ticket shows every kind of place: it flaps to the next one every few seconds.
const demoPlaces=['Kebab Haus','Trattoria','Pho 88','Kaffeehaus','Burger Bar','Taco Loco']
function rotateBoard(board,i=0){
 if(!board?.isConnected || typeof setTimeout!=='function' || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return
 setTimeout(()=>{
  if(!board.isConnected || document.hidden)return rotateBoard(board,i)
  const next=(i+1)%demoPlaces.length,was=letters(demoPlaces[i])
  board.innerHTML=tiles(demoPlaces[next],was)
  driveBoard(board,letters(demoPlaces[next]),{max:5,delay:k=>k*40}).then(()=>rotateBoard(board,next))
 },3400)
}
// Signature moment, once per meal: the board turns from blank to the café's name, the two of you slide together,
// then the stamp lands.
function flapIn(ticket,id){
 if(typeof ticket?.querySelectorAll!=='function' || !ticket.classList)return
 const key='flap-'+id
 if(store.getItem(key) || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return ticket.classList.add('sealed')
 store.setItem(key,'1')
 globalThis.scrollTo?.({top:0,behavior:'smooth'})
 const board=ticket.querySelector('.board'),target=letters(board.getAttribute('aria-label')||'')
 board.innerHTML=tiles(board.getAttribute('aria-label')||'',target.map(()=>' '))
 ticket.classList.add('flapping')
 setTimeout(()=>driveBoard(board,target,{max:5,delay:i=>90+i*22}).then(()=>{
  if(!ticket.isConnected)return
  ticket.classList.add('sealed');navigator.vibrate?.([10,40,22])
 }),0)
}
function showMe(){
 modal('Hold up your phone',`<div class="sign"><div class="spot">${face(state.me.look)}</div><b>${escapeText(state.me.name)}</b><p>Bissn · ${escapeText(state.plan.place.name)}</p></div>`)
}
// Your own seat or search ran out: say so kindly instead of letting it vanish.
function endedCard(){
 const e=state.ended
 if(!e)return ''
 // One small line until dismissed: what ended, nothing more.
 return `<p class="notice ended"><span>${e.place?`Nobody joined your table at <b>${escapeText(e.place.name)}</b>`:'Nobody was free nearby'} · ${pastWhen(e)}</span><button class="link close" aria-label="Dismiss" data-action="dismiss" data-id="${e.id}">✕</button></p>`
}
function feedback(){
 const p=state.past
 if(!p)return ''
 return `<div class="panel narrow stack"><h2>How was your meal with ${escapeText(p.person.name)}?</h2><small>Private. ${escapeText(p.person.name)} never sees it. Our team reviews reports.</small><input id="note" maxlength="400" placeholder="Optional note">${['All good','Did not show up','Unwanted flirting','Something felt off'].map((t,i)=>`<button data-action="feedback" data-id="${p.id}" data-code="${i}">${t}</button>`).join('')}</div>`
}
// The CSP allows no inline handlers: controls name their step in data-action, and one listener per event type runs it.
const clicks={
 close:()=>dlg.close(),
 logo:(el,e)=>{e.preventDefault();goHome()},
 calendar:()=>addToCalendar(),
 'share-plan':()=>state.plan&&share(shareText(state.plan)),
 lang:el=>globalThis.setLang?.(el.dataset.lang),
 'share-app':()=>share('Lunch with someone new nearby, no dating, free. Try Bissn:',appLink()+'?ref=friend'),
 'share-challenge':()=>share('4 lunches, 4 new people: up for the January challenge?',appLink()+'challenge?ref=friend'),
 find:()=>home(),plans:()=>myTable(),profile:()=>profile(),avatar:()=>editFace(),qr:()=>showQR(),
 'food-prefs':()=>{profile();$('#food')?.scrollIntoView?.({block:'center'})},'profile-tab':el=>showTab(el.dataset.tab),
 install:()=>installHelp(),notes:()=>allowNotes(),refresh:()=>request(),
 'add-passkey':()=>addPasskey(),'remove-passkey':el=>removePasskey(el.dataset.id),
 'download-data':el=>downloadData(el),'delete-account':()=>deleteAccount(),
 password:el=>setPassword(el.dataset.current==='true'),'add-email':el=>addEmail(el.dataset.change==='true',el.dataset.password==='true'),
 'find-nearby':()=>findNearby(),'guest-places':()=>guestPlaces(),
 'join-method':el=>{joinMethod=el.dataset.method;render()},'switch-form':()=>{joining=!joining;render()},
 forgot:()=>forgotPassword(),'passkey-sign-in':el=>signInPasskey(el),
 'sign-out':()=>{if(confirm('Sign out of Bissn on this device?'))request('logout')},
 day:el=>setDay(el.dataset.day),preset:el=>setPreset(el.dataset.p),locate:()=>locate(),
 'open-seat':el=>openSeat(el.dataset.venue===undefined?undefined:Number(el.dataset.venue)),
 'find-someone':()=>post(null,false),'edit-gender':()=>showGender(),
 'hide-banner':el=>{store.setItem('hide-'+el.dataset.key,'1');render()},
 'change-gender':()=>{dlg.close();showGender()},'post-here':()=>post(venue(),false,$('#late').checked),
 'pick-now':el=>pickNow(el.dataset.id,Number(el.dataset.from),Number(el.dataset.to)),
 switch:el=>switchToSeat(el.dataset.id,Number(el.dataset.from),Number(el.dataset.to)),
 join:el=>act('join',el.dataset.id,{same}),
 block:el=>act('block',el.dataset.id),
 'report-sheet':el=>reportSheet(el.dataset.id),
 'to-join':()=>{const box=$('.account-access');box.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'});setTimeout(()=>box.querySelector('input')?.focus({preventScroll:true}),450)},
 report:el=>act('report',el.dataset.id,{code:Number(el.dataset.code),note:$('#note')?.value||''}),
 yes:el=>act('yes',el.dataset.id,{place:venue()}),skip:el=>act('skip',el.dataset.id),
 cancel:el=>{if(confirm('Cancel this plan?'))act('cancel',el.dataset.id)},
 remove:el=>{if(confirm('Remove your guest? The seat opens again.'))act('remove',el.dataset.id)},
 'show-me':()=>showMe(),message:el=>act('message',el.dataset.id,{code:Number(el.dataset.code)}),
 dismiss:el=>act('dismiss',el.dataset.id),
 feedback:el=>act('feedback',el.dataset.id,{code:Number(el.dataset.code),note:$('#note').value}).then(ok=>{
  // After a good meal is the one moment we ask.
  if(ok && el.dataset.code==='0')modal('Support Bissn',`<p>Bissn is free and has no ads. If it brought you a good meal, you can chip in. Optional, and it changes nothing in the app.</p><div class="stack"><a class="button tip" href="https://ko-fi.com/davidschneiderbauer" target="_blank" rel="noopener noreferrer">♥ Donate on Ko-fi</a><button data-action="close">Not now</button></div>`)
 }),
 feature:el=>chooseFeature(Number(el.dataset.k),Number(el.dataset.j)),facial:el=>chooseFacial(Number(el.dataset.j)),
 'save-avatar':()=>saveAvatar()
}
const changes={
 'guest-walk':el=>{guestWalk=Number(el.value);guestPlaces()},
 from:el=>setTime(el,0),until:el=>setTime(el,1),
 walk:el=>settings({walk:Number(el.value)}),gender:el=>{editGender=false;settings({gender:el.value})},
 same:el=>{same=el.checked;render()},glasses:el=>chooseFeature(4,el.checked),food:el=>chooseFood(el)
}
for(const [type,table] of [['click',clicks],['change',changes]])
 document.addEventListener(type,e=>{
  const el=e.target.closest?.('[data-action]'),run=el && Object.hasOwn(table,el.dataset.action) && table[el.dataset.action]
  if(run)run(el,e)
 })
// Google sign-in comes back to /?error=<code> when it did not work. Only these fixed sentences are shown, never the link's text.
const googleErrors={'google-unavailable':'Google sign-in is not available yet.','google-cancelled':'Google sign-in was cancelled.',
 'google-expired':'Google sign-in expired. Try again.','google-failed':'Google sign-in failed. Try again.'}
const returned=globalThis.location?.search && new URLSearchParams(location.search).get('error')
if(returned){history.replaceState(null,'','/');alert(Object.hasOwn(googleErrors,returned)?googleErrors[returned]:googleErrors['google-failed'])}
if(!globalThis.STATIC_SITE)request().then(()=>autoLocate())
// Ask the server every 3 s while a plan is under way, every 15 s otherwise (free request limit),
// never while the app is in the background, and at once when it comes back.
function due(){
 const busy=state.plan && ['open','waiting','proposal','confirmed'].includes(state.plan.status)
 return Date.now()-lastPoll>=(busy||state.mapStatus==='loading'||Date.now()-lastChange<60000?3000:15000)
}
// An app left open for hours keeps a meal window that has passed: start over from the next free slot.
function freshWindow(){
 if(start<=Date.now() && !dlg.open)defaultWindow()
}
function poll(force){
 if(dlg.open || page==='profile' || !state.me || document.hidden ||
  document.querySelector('input:focus,select:focus') || $('#note')?.value || !(force||due()))return
 lastPoll=Date.now()
 freshWindow()
 request('read',{},true).then(changed=>{if(changed)autoLocate()})
}
// After a deploy the new service worker takes over at once (sw.js): reload into the new app.js
// at a calm moment, so an old page never keeps talking to the new API.
let updated=false
const idle=()=>!dlg.open && page!=='profile' && !pending && !document.querySelector('input:focus,select:focus,textarea:focus') &&
 !Array.from(main.querySelectorAll('input')).some(i=>i.type==='checkbox'?i.checked!==i.defaultChecked:i.value!==i.defaultValue)
setInterval(()=>updated && idle()?location.reload():poll(),3000)
globalThis.addEventListener?.('visibilitychange',()=>{if(!document.hidden){freshWindow();poll(true);autoLocate()}})
if(!globalThis.STATIC_SITE && globalThis.navigator?.serviceWorker && globalThis.location?.protocol!=='file:'){
 const controlled=!!navigator.serviceWorker.controller
 navigator.serviceWorker.addEventListener('controllerchange',()=>{updated=controlled})
 navigator.serviceWorker.register('sw.js').catch(()=>{})
}
