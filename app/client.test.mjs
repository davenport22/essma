import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync,mkdtempSync,rmSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'

const pub=new URL('./public/',import.meta.url)
const tick=()=>new Promise(resolve=>setImmediate(resolve))
// ui.js + app.js on a small DOM stub. Every selector gets a node; nothing is ever focused.
function client({search='',fetch=async()=>({ok:true,json:async()=>({me:null,signedOut:true})}),alert=assert.fail,now}={}){
 const nodes=new Map(),listeners={},events={}
 const querySelector=key=>{
  if(key.includes(':focus'))return null
  if(!nodes.has(key))nodes.set(key,{setAttribute(){},showModal(){},close(){},focus(){},querySelector,isConnected:true})
  return nodes.get(key)
 }
 const ctx={document:{querySelector,addEventListener:(type,f)=>{listeners[type]=f}},addEventListener:(type,f)=>{events[type]=f},
  setInterval(){},setTimeout(){},clearTimeout(){},alert,fetch,URLSearchParams,
  FormData:function(form){return Object.entries(form.fields)},
  location:{search,hostname:'same-table.test',protocol:'https:'},history:{replaceState(){}}}
 if(now)ctx.Date=class extends Date{static now(){return now()}}
 for(const f of ['ui.js','app.js'])runInNewContext(readFileSync(new URL(f,pub),'utf8'),ctx)
 return {listeners,events,main:querySelector('main'),querySelector,run:code=>runInNewContext(code,ctx)}
}

test('No inline event handlers in the served pages; the CSP allows scripts from the site only',async()=>{
 for(const f of readdirSync(pub).filter(f=>/\.(js|html)$/.test(f)))
  assert.doesNotMatch(readFileSync(new URL(f,pub),'utf8'),/\son[a-z]+\s*=/i,f)
 const dir=mkdtempSync(join(tmpdir(),'table-csp-'))
 try{
  execFileSync(process.execPath,[new URL('./build-static.mjs',import.meta.url).pathname,dir])
  const csp=readFileSync(join(dir,'_headers'),'utf8').match(/Content-Security-Policy: (.*)/)[1]
  assert.match(csp,/script-src 'self';/)
  assert.doesNotMatch(csp,/script-src[^;]*unsafe-inline/)
 }finally{rmSync(dir,{recursive:true,force:true})}
 process.env.DB=':memory:'
 process.env.LIVE_PLACES='0'
 const {handle}=await import('./server.mjs')
 const headers={}
 await handle({method:'GET',url:'/',headers:{host:'127.0.0.1:4173'}},
  {setHeader(k,v){headers[k]=v},writeHead(){return this},end(){}},4173)
 assert.match(headers['Content-Security-Policy'],/script-src 'self';/)
 assert.doesNotMatch(headers['Content-Security-Policy'],/script-src[^;]*unsafe-inline/)
})

test('One delegated listener runs the data-action of the tapped control',async()=>{
 const c=client()
 await tick()
 c.run('PublicKeyCredential=function(){};state={me:null,signedOut:true};joining=true;joinMethod="password";render()')
 assert.match(c.main.innerHTML,/data-action="join-method" data-method="passkey"/)
 const button={dataset:{action:'join-method',method:'passkey'}}
 // A tap on the key icon inside the button still finds the button.
 c.listeners.click({target:{closest:()=>button},preventDefault(){}})
 assert.match(c.main.innerHTML,/Create account with passkey/)
 c.listeners.click({target:{closest:()=>({dataset:{action:'switch-form'}})}})
 assert.match(c.main.innerHTML,/Username or email/)
 // A change event never runs a click step and the other way round.
 c.listeners.change({target:{closest:()=>({dataset:{action:'switch-form'}})}})
 assert.match(c.main.innerHTML,/Username or email/)
})

test('A Google error link shows only fixed sentences, never its own text',async()=>{
 for(const [search,text] of [['?error=%3Cscript%3Ealert(1)%3C/script%3E','Google sign-in failed. Try again.'],
  ['?error=Your+account+is+locked.+Call+0900','Google sign-in failed. Try again.'],
  ['?error=google-cancelled','Google sign-in was cancelled.'],['?error=google-expired','Google sign-in expired. Try again.'],
  ['?error=constructor','Google sign-in failed. Try again.']]){
  const alerts=[]
  client({search,alert:m=>alerts.push(m)})
  await tick()
  assert.deepEqual(alerts,[text],search)
 }
})

test('Error pages that are not JSON give one plain message',async()=>{
 const replies=[{ok:false,status:502,json:async()=>JSON.parse('<!DOCTYPE html><title>502 Bad gateway</title>')},
  {ok:false,status:405,json:async()=>JSON.parse('')},{ok:true,status:200,json:async()=>JSON.parse('<html>')}]
 for(const reply of replies){
  const c=client({fetch:async()=>reply})
  await tick()
  assert.match(c.main.innerHTML,/Couldn’t connect/)
  await assert.rejects(c.run('call({action:"read"})'),{message:'Bissn isn’t answering right now. Try again in a minute.'})
 }
 const c=client({fetch:async()=>({ok:false,status:400,json:async()=>({error:'Choose a valid time.'})})})
 await tick()
 await assert.rejects(c.run('call({action:"post"})'),{message:'Choose a valid time.'})
})

test('A guest walk shows only as similar, longer or shorter, never in minutes',async()=>{
 const c=client()
 await tick()
 assert.match(c.run('details({walk:7,guestWalk:"longer",hours:"open"})'),/You ~7 min · Guest: longer walk/)
 assert.match(c.run('details({walk:7,guestWalk:"same",hours:"open"})'),/Guest: similar walk/)
 const plain=c.run('details({walk:7,guestWalk:12,hours:"open"})')
 assert.match(plain,/~7 min walk/)
 assert.doesNotMatch(plain,/12/)
})

test('An app left open past its meal window asks for the next free slot',async()=>{
 let clock=Date.parse('2026-12-14T09:00Z')
 const bodies=[]
 const c=client({now:()=>clock,fetch:async(url,{body})=>{bodies.push(JSON.parse(body));return {ok:true,json:async()=>({me:{look:[0,0,0,0,false,false]},signedOut:false,closed:true})}}})
 await tick()
 const first=bodies[0]
 assert.ok(first.from>clock && first.to-first.from===3600000)
 clock=first.from+3*3600000
 c.run('poll(true)')
 await tick()
 const next=bodies.at(-1)
 assert.ok(next.from>clock,'the window moved to the future')
 assert.equal(next.to-next.from,3600000)
})

test('A poll that rebuilds the page keeps focus on the same control',async()=>{
 let n=0
 const c=client({fetch:async()=>({ok:true,json:async()=>({me:null,signedOut:true,emailLogin:!!(n++%2)})})})
 await tick()
 const focused={id:'guestGPS'},again={focused:false,focus(){this.focused=true}}
 c.run('document').activeElement=focused
 c.main.contains=el=>el===focused
 c.main.querySelector=q=>q==='[id="guestGPS"]'?again:null
 await c.run('request("read",{},true)')
 assert.equal(again.focused,true)
})

test('The Pages Worker routes /api and /api/google and falls back to the WAITLIST database',async()=>{
 const {DatabaseSync}=await import('node:sqlite')
 const worker=(await import('./pages-worker.mjs')).default
 const db=new DatabaseSync(':memory:')
 // Minimal stand-in for Cloudflare D1 on top of SQLite.
 const D1={prepare:sql=>({bind:(...p)=>({
  first:async()=>db.prepare(sql).get(...p)??null,
  all:async()=>({results:db.prepare(sql).all(...p)}),
  run:async()=>({meta:{changes:Number(db.prepare(sql).run(...p).changes)}})})})}
 const site='https://same-table.test'
 const assets={fetch:async request=>new Response('asset '+new URL(request.url).pathname)}
 const ctx={waitUntil(){}}
 const api=()=>new Request(site+'/api',{method:'POST',body:'{"action":"read"}',headers:{Origin:site,'Content-Type':'application/json'}})
 assert.equal((await worker.fetch(new Request(site+'/api'),{ASSETS:assets},ctx)).status,405)
 assert.equal((await worker.fetch(new Request(site+'/api/google',{method:'POST'}),{ASSETS:assets},ctx)).status,405)
 assert.equal(await (await worker.fetch(new Request(site+'/style.css'),{ASSETS:assets},ctx)).text(),'asset /style.css')
 assert.equal((await worker.fetch(api(),{ASSETS:assets},ctx)).status,500)
 const read=await worker.fetch(api(),{ASSETS:assets,WAITLIST:D1,LIVE_PLACES:'0'},ctx)
 assert.equal(read.status,200)
 assert.equal((await read.json()).signedOut,true)
 const google=await worker.fetch(new Request(site+'/api/google'),{ASSETS:assets,WAITLIST:D1},ctx)
 assert.equal(google.status,302)
 db.close()
})

test('Guest search shows the server’s message for places outside Vienna and for too many searches',async()=>{
 for(const reply of [{ok:true,status:200,json:async()=>({mapStatus:'unavailable',nearby:[],error:'Places are only available in Vienna.'})},
  {ok:false,status:429,json:async()=>({error:'Too many searches. Try again in a minute.'})}]){
  let first=true
  const c=client({fetch:async()=>first?(first=false,{ok:true,json:async()=>({me:null,signedOut:true})}):reply})
  await tick()
  c.run('guestLocation={lat:47.07,lon:15.44};guestPlaces()')
  await tick()
  const box=c.querySelector('#guestPlaces')
  assert.ok((box.innerHTML??box.textContent).includes((await reply.json()).error))
 }
})

test('Changing an email that is set sends the current password with the code request',async()=>{
 const bodies=[]
 const c=client({fetch:async(url,{body})=>{bodies.push(JSON.parse(body));return {ok:true,json:async()=>bodies.length>1?{sent:true}:{me:null,signedOut:true}}}})
 await tick()
 c.run('addEmail(true,true)')
 assert.match(c.querySelector('section').innerHTML,/name="current"/)
 const form={fields:{email:'new@example.com',current:'old password 1'},
  querySelector:q=>q==='.code'?{hidden:true,querySelector:()=>({focus(){}})}:{}}
 c.querySelector('#emailForm').onsubmit({preventDefault(){},target:form})
 await tick()
 // Every request carries the phone's time zone.
 assert.deepEqual(bodies.at(-1),{action:'email-code',email:'new@example.com',current:'old password 1',tz:bodies.at(-1).tz,src:'direct'})
 assert.equal(typeof bodies.at(-1).tz,'string')
 c.run('addEmail(false,true)')
 assert.doesNotMatch(c.querySelector('section').innerHTML,/name="current"/)
})

test('Browser errors are reported once per message, at most 5 a page, without the query string',async()=>{
 const reports=[]
 const c=client({search:'?token=secret',fetch:async(url,{body,keepalive})=>{
  const q=JSON.parse(body)
  if(q.action!=='client-error')return {ok:true,json:async()=>({me:null,signedOut:true})}
  reports.push({url,keepalive,...q})
  throw Error('offline')
 }})
 await tick()
 c.run('location.pathname="/"')
 c.events.error({message:'boom',filename:'https://same-table.test/app.js?v=2',lineno:12,colno:7})
 c.events.error({message:'boom',filename:'https://same-table.test/app.js',lineno:12,colno:7})
 c.events.unhandledrejection({reason:{message:'late',stack:'Error: late\n    at go (https://same-table.test/ui.js?v=1:3:4)'}})
 for(const m of ['a','b','c','d'])c.events.error({message:m,filename:'',lineno:0,colno:0})
 await tick()
 assert.deepEqual(reports.map(r=>r.message),['boom','late','a','b','c'])
 assert.deepEqual(reports[0],{url:'/api',keepalive:true,action:'client-error',message:'boom',where:'app.js:12:7',page:'/',agent:''})
 assert.equal(reports[1].where,'ui.js:3:4')
 assert.ok(!JSON.stringify(reports).includes('secret'))
})

test('Food: profile chips, café cuisine with a leaf, the Find company line and the person card',async()=>{
 const bodies=[]
 const c=client({fetch:async(url,{body})=>{bodies.push(JSON.parse(body));return {ok:true,json:async()=>({me:null,signedOut:true})}}})
 await tick()
 // Sign-up: the food part is folded below the main fields; nothing chosen means "Anything is fine".
 c.run('state={me:null};render()')
 const signUp=c.main.innerHTML
 assert.match(signUp,/<details class="food" id="food"><summary>Food preferences \(optional\)/)
 assert.ok(signUp.indexOf('name="gender"')<signUp.indexOf('id="food"'))
 assert.match(signUp,/data-action="food" value="" checked>Anything is fine/)
 assert.match(signUp,/name="diet" value="any" checked>Anything/)
 c.querySelector('form').onsubmit({preventDefault(){},target:{fields:{name:'Alex',job:'Artist',topics:'Tea',gender:'Woman',food:'asian',diet:'vegan'}}})
 await tick()
 assert.deepEqual([bodies.at(-1).food,bodies.at(-1).diet],[['asian'],'vegan'])
 // Profile: open, with the saved choices pressed.
 c.run('STATIC_SITE=true;state={me:{name:"Alex",job:"Artist",topics:"Tea",gender:"Woman",look:[0,0,0,0,false,false],food:["asian","italian"],diet:"vegetarian"}};page="profile";render()')
 const saved=c.main.innerHTML
 assert.match(saved,/<div class="food" id="food">/)
 assert.match(saved,/name="food" value="asian" checked>Asian/)
 assert.match(saved,/name="food" value="coffee" >☕ Coffee & cake/)
 assert.match(saved,/data-action="food" value="" >Anything is fine/)
 assert.match(saved,/name="diet" value="vegetarian" checked>/)
 // "Anything is fine" clears the others; clearing the last choice selects it again.
 const boxes=[{value:'',checked:false},{value:'asian',checked:true},{value:'italian',checked:false}]
 const form={querySelectorAll:()=>boxes}
 c.run('chooseFood')({...boxes[0],form})
 c.run('chooseFood')(Object.assign(boxes[0],{checked:true,form}))
 assert.deepEqual(boxes.map(b=>b.checked),[true,false,false])
 boxes[1].checked=true
 c.run('chooseFood')(Object.assign(boxes[1],{form}))
 assert.equal(boxes[0].checked,false)
 boxes[1].checked=false
 c.run('chooseFood')(boxes[1])
 assert.equal(boxes[0].checked,true)
 // Find company: one line with a Change button that goes to the profile.
 assert.equal(c.run('foodLine()'),'<p class="food-line">Food: <b>Italian & pizza, Asian</b> · <b class="veg">'+c.run("icon('leaf')")+'Vegetarian</b> · <button class="link" data-action="food-prefs">Change</button></p>')
 c.run('state.me={...state.me,food:[],diet:"any"}')
 assert.match(c.run('foodLine()'),/^<p class="food-line">Food: <b>anything<\/b> · <button/)
 // Cafés: cuisine and a leaf when OpenStreetMap knows them, nothing otherwise.
 const veg=c.run('details({walk:7,hours:"open",cuisine:"japanese",veg:"vegan"})')
 // Distance and hours come first, then the food.
 assert.match(veg,/<span class="chip">~7 min walk<\/span> .*<span class="chip">Japanese<\/span> <span class="chip"><span class="veg" role="img" aria-label="Vegan options" title="Vegan options"><svg/)
 assert.match(c.run('details({walk:7,cuisine:"<b>coffee shop",veg:"maybe"})'),/^<span class="chip">~7 min walk<\/span> <span class="chip">&lt;b&gt;coffee shop<\/span>$/)
 assert.equal(c.run('details({walk:7,hours:"open"})'),'<span class="chip">~7 min walk</span> <span class="chip"><b class="ok">Open then</b></span>')
 // The other person's card: what they like, only when set.
 assert.match(c.run('person({name:"Bo",job:"Cook",topics:"Jazz",look:[0,0,0,0,false,false],food:["asian","italian"],diet:"vegetarian"})'),/<small class="likes">Likes Italian & pizza, Asian · Vegetarian<\/small>/)
 assert.match(c.run('person({name:"Bo",job:"Cook",topics:"Jazz",look:[0,0,0,0,false,false],diet:"vegan"})'),/<small class="likes">Vegan<\/small>/)
 assert.doesNotMatch(c.run('person({name:"Bo",job:"Cook",topics:"Jazz",look:[0,0,0,0,false,false],food:[],diet:"any"})'),/likes/)
})

test('Profile page: a Profile tab for what others see and a Settings tab for you only',async()=>{
 const c=client()
 await tick()
 c.main.querySelectorAll=()=>[]
 c.run('state={me:{name:"Alex",job:"Artist",topics:"Tea",gender:"Woman",look:[0,0,0,0,false,false],food:[],diet:"any"}};profile()')
 const panels=()=>{
  const html=c.main.innerHTML,at=html.indexOf('id="tab-settings"')
  return {html,profile:html.slice(0,at),settings:html.slice(at)}
 }
 let {html,profile,settings}=panels()
 assert.match(html,/role="tablist"/)
 assert.match(html,/role="tab" id="tab-profile-label" aria-controls="tab-profile" aria-selected="true"/)
 assert.match(html,/role="tab" id="tab-settings-label" aria-controls="tab-settings" aria-selected="false"/)
 for(const part of ['data-action="avatar"','name="name"','name="job"','name="topics"','name="gender"','id="food"','Save changes'])assert.ok(profile.includes(part),part)
 for(const part of ['id="account"','data-action="install"','data-action="download-data"','data-action="delete-account"','data-action="sign-out"'])assert.ok(settings.includes(part),part)
 assert.match(settings,/^id="tab-settings" aria-labelledby="tab-settings-label" hidden>/)
 // The chosen tab stays when the page is drawn again; Profile in the header opens the Profile tab.
 c.run('showTab("settings");render()')
 ;({profile,settings}=panels())
 assert.match(profile,/id="tab-profile" aria-labelledby="tab-profile-label" hidden>/)
 assert.doesNotMatch(settings,/^id="tab-settings"[^>]*hidden/)
 c.listeners.click({target:{closest:()=>({dataset:{action:'profile'}})}})
 assert.match(panels().settings,/^id="tab-settings"[^>]*hidden>/)
 // Sign-up has no tabs: only the form, with Sign out under it.
 c.run('state={me:null};render()')
 assert.doesNotMatch(c.main.innerHTML,/tablist/)
 assert.match(c.main.innerHTML,/Find a table →<\/button><button type="button" class="link" data-action="sign-out">/)
})

test('Sharing a seat, a search or a table sends meal, place and time, never names or location',async()=>{
 const c=client({fetch:async()=>({ok:true,json:async()=>({me:null,signedOut:true})})})
 await tick()
 const t=Date.now()+3600000
 const x=JSON.stringify({id:'m1',start:t,end:t+3600000,place:{name:'Kebab Haus',lat:48.2,lon:16.3},person:{name:'Bea'}})
 const seat=c.run(`shareText({...${x},status:'open'})`)
 assert.match(seat,/^Free seat for (coffee|lunch|dinner|a bite) at Kebab Haus, (today|tomorrow) \d\d:\d\d\. Join me on Bissn:$/)
 assert.match(c.run(`shareText({...${x},status:'waiting'})`),/I'm looking for company nearby on Bissn/)
 const table=c.run(`shareText({...${x},status:'confirmed'})`)
 assert.match(table,/^Got a table at Kebab Haus/)
 for(const text of [seat,table])assert.doesNotMatch(text,/Bea|48\.2|16\.3/)
})
