import test from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {initial,update} from './model.mjs'

const now=Date.parse('2026-12-12T10:00Z')
const profile={action:'profile',name:'Alex',job:'Artist',topics:'Art, tea',
  gender:'Woman',look:[0,1,2,3,false,true]}
const post={action:'post',start:now+3600000,end:now+7200000,place:null}
function setup(){
  const s=initial()
  const run=(id,q={action:'read'},t=now)=>update(s,id,q,t)
  for(const name of ['A','B','C'])run(name,{...profile,name,gender:name==='C'?'Man':'Woman'})
  return run
}

test('Both people must confirm, picker first',()=>{
 const run=setup()
 run('A',post)
 const {id}=run('B',{...post,pick:true}).plan
 assert.throws(()=>run('A',{action:'yes',id}))
 assert.equal(run('B',{action:'yes',id,place:2}).plan.status,'proposal')
 assert.equal(run('A',{action:'yes',id}).plan.status,'confirmed')
 assert.throws(()=>run('C',{action:'message',id,code:1}))
 assert.throws(()=>run('A',{action:'message',id,code:9}))
 run('A',{action:'message',id,code:1})
 assert.deepEqual(run('B').plan.messages,[{mine:false,code:1}])
 run('A',{action:'feedback',id,code:2,note:'private'},post.end)
 assert.ok(!JSON.stringify(run('B',undefined,post.end)).includes('private'))
})
test('First picker wins and a skipped pair is not immediately rematched',()=>{
 const run=setup()
 run('A',{...post,pick:true})
 const {id}=run('B',{...post,pick:true}).plan
 assert.ok(run('A').plan.pick)
 run('B',{action:'skip',id})
 assert.equal(run('A').plan.status,'waiting')
 run('C',post)
 assert.equal(run('A').plan.person.name,'C')
})
test('Expiry releases both people',()=>{
 const run=setup()
 run('A',post)
 run('B',post)
 assert.equal(run('B',undefined,post.start-900000).plan,null)
})
test('Gender filter, block in both directions and cancellation',()=>{
 const run=setup()
 const {id}=run('A',{...post,same:true,place:0}).plan
 assert.equal(run('C').seats.length,0)
 assert.throws(()=>run('C',{action:'join',id}))
 run('B',{action:'block',id})
 assert.equal(run('B').seats.length,0)
 run('A',{action:'cancel',id})
 run('B',{...post,place:2})
 assert.equal(run('A').seats.length,0)
})
test('Reject invalid profiles, times and venues',()=>{
 const run=setup()
 assert.throws(()=>run('A',{...profile,look:[99]}))
 assert.throws(()=>run('A',{...post,start:now}))
 assert.throws(()=>run('A',{...post,place:7}))
 assert.throws(()=>run('A',{...post,end:post.start+1}))
})
test('SQLite request handler gives one seat to only one concurrent guest',async()=>{
 process.env.DB=':memory:'
 const {handle}=await import('./server.mjs')
 function browser(){
  let cookie
  return async data=>{
   const req=Object.assign(Readable.from([JSON.stringify(data)]),{method:'POST',url:'/api',
     headers:{cookie,host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173','content-type':'application/json'}})
   let result
   await handle(req,{setHeader(k,v){if(k==='Set-Cookie')cookie=v.split(';')[0]},
     writeHead(){return this},end(v){result=JSON.parse(v)}},4173)
   return result
  }
 }
 const [a,b,c]=[browser(),browser(),browser()]
 for(const client of [a,b,c])await client(profile)
 const start=Date.parse(new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Vienna'})+'T12:00Z')+86400000
 const {plan}=await a({...post,start,end:start+3600000,place:2})
 const join={action:'join',id:plan.id}
 const answers=await Promise.all([b(join),c(join)])
 assert.equal(answers.filter(x=>x.plan?.status==='confirmed').length,1)
 assert.equal(answers.filter(x=>x.error).length,1)
 assert.equal((await a({action:'read'})).plan.status,'confirmed')
})

test('Client renders onboarding, seats, avatar editor and confirmed plan',async()=>{
 const {readFileSync}=await import('node:fs')
 const {runInNewContext}=await import('node:vm')
 const nodes=new Map()
 function querySelector(key){
  if(!nodes.has(key))nodes.set(key,{setAttribute(){},showModal(){},close(){}})
  return nodes.get(key)
 }
 const ctx={document:{querySelector},setInterval(){},alert:assert.fail,
   fetch:async()=>({ok:true,json:async()=>({me:null})})}
 for(const file of ['ui.js','app.js'])runInNewContext(readFileSync(new URL('./public/'+file,import.meta.url),'utf8'),ctx)
 await new Promise(resolve=>setImmediate(resolve))
 const main=querySelector('main')
 assert.match(main.innerHTML,/First name/)
 const run=setup()
 const {id}=run('A',{...post,place:1}).plan
 ctx.snapshot=run('B')
 runInNewContext('state=snapshot;render();editFace()',ctx)
 assert.match(main.innerHTML,/Join →/)
 assert.match(querySelector('#preview').innerHTML,/<svg/)
 ctx.snapshot=run('B',{action:'join',id})
 runInNewContext('state=snapshot;render()',ctx)
 assert.match(main.innerHTML,/Table set/)
})
