// Single entry point for Pages dashboard uploads (bundle as _worker.js).
import {onRequestPost} from '../functions/api.js'
import {onRequest} from '../functions/api/waitlist.js'
import {onRequestGet as google} from '../functions/api/google.js'
export default {
 async fetch(request,env,ctx){
  const path=new URL(request.url).pathname
  if(path==='/api/waitlist')return onRequest({request,env})
  if(path==='/api/google'){
   if(request.method!=='GET')return new Response(null,{status:405})
   return google({request,env:{...env,DB:env.DB||env.WAITLIST}})
  }
  if(path==='/api'){
   if(request.method!=='POST')return new Response(null,{status:405})
   return onRequestPost({request,env:{...env,DB:env.DB||env.WAITLIST},waitUntil:p=>ctx.waitUntil(p)})
  }
  return env.ASSETS.fetch(request)
 }
}
