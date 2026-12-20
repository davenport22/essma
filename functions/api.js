// Cloudflare Pages Function for /api. Needs a D1 database bound as DB
// (Pages project → Settings → Bindings → D1 database, variable name DB).
import {handleApi,store,d1Db,sessionDays,sessionToken} from '../app/api.mjs'

const ready=new WeakMap()
// One store per database; the tables are created on the first request.
export async function open(db) {
  const st=store(d1Db(db))
  if(!ready.has(db))ready.set(db,st.init().catch(error=>{
    ready.delete(db)
    throw error
  }))
  await ready.get(db)
  return st
}
export const sessionCookie=session=>'session='+session+
  '; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age='+(session?sessionDays*86400:0)
// Google sign-in: secrets GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET from a Google Cloud OAuth
// client (web application) with redirect URI https://<site>/api/google. Without them it stays off.
export const googleClient=env=>env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ?
  {id:env.GOOGLE_CLIENT_ID,secret:env.GOOGLE_CLIENT_SECRET} : null
// Email codes go out through Resend once a domain is verified there: secrets RESEND_API_KEY
// and MAIL_FROM (for example "Same Table <hello@example.at>"). Without them email codes stay off.
function mailer(env) {
  if(!env.RESEND_API_KEY || !env.MAIL_FROM) return null
  return async(to,subject,text)=>{
    const sent=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(10000),
      headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({from:env.MAIL_FROM,to:[to],subject,text})}).catch(()=>null)
    if(!sent?.ok) throw Error('Resend answered '+(sent?.status??'nothing'))
  }
}
export async function onRequestPost(context) {
  const {request,env}=context
  const url=new URL(request.url)
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
  if(request.headers.get('Origin')!==url.origin || request.headers.get('Content-Type')!=='application/json')
    return new Response(null,{status:403})
  if(!env.DB) return new Response('{"error":"Database not connected."}',{status:500,headers})
  const text=await request.text()
  if(text.length>4096) return new Response(null,{status:413})
  const st=await open(env.DB)
  // Cloudflare sets CF-Connecting-IP to the visitor's address; it is the key for rate limits.
  const out=await handleApi(st,text,sessionToken(request.headers.get('Cookie')),{live:env.LIVE_PLACES!=='0',background:p=>context.waitUntil(p),
    iterations:Number(env.PASSWORD_ITERATIONS)||100000,reviewKey:env.REVIEW_KEY||'',
    origin:url.origin,mail:mailer(env),google:googleClient(env),ip:request.headers.get('CF-Connecting-IP')||''})
  if(out.session!==undefined) headers['Set-Cookie']=sessionCookie(out.session)
  return new Response(JSON.stringify(out.body),{status:out.status,headers})
}
