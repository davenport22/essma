// Cloudflare Pages Function for /api. Needs a D1 database bound as DB
// (Pages project → Settings → Bindings → D1 database, variable name DB).
import {handleApi,store,d1Db,sessionDays} from '../app/api.mjs'

const ready=new WeakMap()
export async function onRequestPost(context) {
  const {request,env}=context
  const url=new URL(request.url)
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
  if(request.headers.get('Origin')!==url.origin || request.headers.get('Content-Type')!=='application/json')
    return new Response(null,{status:403})
  if(!env.DB) return new Response('{"error":"Database not connected."}',{status:500,headers})
  const text=await request.text()
  if(text.length>4096) return new Response(null,{status:413})
  const st=store(d1Db(env.DB))
  if(!ready.has(env.DB))ready.set(env.DB,st.init().catch(error=>{
    ready.delete(env.DB)
    throw error
  }))
  await ready.get(env.DB)
  const token=request.headers.get('Cookie')?.match(/(?:^|; *)session=([a-f0-9]{64})(?:;|$)/)?.[1]
  const out=await handleApi(st,text,token,{live:env.LIVE_PLACES!=='0',background:p=>context.waitUntil(p),
    iterations:Number(env.PASSWORD_ITERATIONS)||100000,reviewKey:env.REVIEW_KEY||''})
  if(out.session!==undefined) headers['Set-Cookie']='session='+out.session+
    '; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age='+(out.session?sessionDays*86400:0)
  return new Response(JSON.stringify(out.body),{status:out.status,headers})
}
