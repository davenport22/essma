// Cloudflare Pages Function for GET /api/google: starts Google sign-in and receives the answer.
import {googleRoute,sessionToken} from '../../app/api.mjs'
import {open,sessionCookie,googleClient} from '../api.js'

export async function onRequestGet({request,env}) {
  const url=new URL(request.url)
  if(!env.DB) return new Response('Database not connected.',{status:500})
  const saved=request.headers.get('Cookie')?.match(/(?:^|; *)google=([A-Za-z0-9._-]+)/)?.[1]
  const out=await googleRoute(await open(env.DB),url,saved,{origin:url.origin,google:googleClient(env),
    session:sessionToken(request.headers.get('Cookie'))})
  const headers=new Headers({Location:out.location,'Cache-Control':'no-store'})
  // Lax, not Strict: the browser comes back from accounts.google.com.
  headers.append('Set-Cookie','google='+out.state+'; HttpOnly; Secure; SameSite=Lax; Path=/api/google; Max-Age='+(out.state?600:0))
  if(out.session) headers.append('Set-Cookie',sessionCookie(out.session))
  return new Response(null,{status:302,headers})
}
