import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {handleApi,store,sqliteDb} from './api.mjs'

const now=Date.parse('2026-12-12T10:00Z')
// Captures console.error lines while f runs.
async function logged(f){
 const lines=[],error=console.error
 // Node 22 prints its "SQLite is experimental" warning through console.error: not an app log.
 console.error=(...a)=>{if(!/ExperimentalWarning/.test(String(a[0])))lines.push(a)}
 try{await f()}finally{console.error=error}
 return lines
}
async function api(){
 const st=store(sqliteDb(new DatabaseSync(':memory:')))
 await st.init()
 return {st,call:(q,ip='203.0.113.7',t=now,token='')=>handleApi(st,typeof q==='string'?q:JSON.stringify(q),token,{now:t,live:false,ip})}
}

test('A browser error is logged as one sanitised line, signed out, and goes quiet after 20 an hour per address',async()=>{
 const {call}=await api()
 const report={action:'client-error',message:'x'.repeat(400),where:'https://same-table.test/js/app.js?v=3:10:2',
  page:'/join?code=secret#frag',agent:'Mozilla/5.0 '+'y'.repeat(200),cookie:'session=abc',account:'acc-1'}
 let answers=[]
 const lines=await logged(async()=>{for(let i=0;i<25;i++)answers.push(await call(report))})
 assert.ok(answers.every(a=>a.status===200 && a.body.ok===true))
 assert.equal(lines.length,20)
 assert.equal(lines[0][0],'Client error')
 assert.deepEqual(JSON.parse(lines[0][1]),{message:'x'.repeat(300),where:'app.js',page:'/join',agent:('Mozilla/5.0 '+'y'.repeat(200)).slice(0,120)})
 assert.doesNotMatch(lines[0][1],/secret|frag|session|acc-1|203\.0\.113/)
 // Another address has its own limit; an hour later the first one is heard again.
 assert.equal((await logged(()=>call(report,'198.51.100.2'))).length,1)
 assert.equal((await logged(()=>call(report,'203.0.113.7',now+3600001))).length,1)
})

test('A server failure logs the action and the stack, never the request; refusals are not logged',async()=>{
 const {st,call}=await api()
 st.session=async()=>{throw Error('database gone')}
 let out
 const lines=await logged(async()=>{out=await call({action:'read',note:'private words'},undefined,now,'a'.repeat(64))})
 assert.equal(out.status,500)
 assert.equal(lines.length,1)
 assert.deepEqual(lines[0].slice(0,2),['API error','read'])
 assert.match(String(lines[0][2]),/database gone/)
 assert.ok(!JSON.stringify(lines).includes('private words'))
 assert.equal((await logged(()=>call('{bad'))).length,0)
 assert.equal((await logged(()=>call({action:'review',key:'nope'}))).length,0)
})
