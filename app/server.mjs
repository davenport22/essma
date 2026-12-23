import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {handleApi,googleRoute,store,sqliteDb,sessionDays,sessionToken} from './api.mjs'

if(process.env.DB!==':memory:' || import.meta.main)await import('./load-places.mjs')
const db=new DatabaseSync(process.env.DB || new URL('./meals.sqlite',import.meta.url))
const st=store(sqliteDb(db))
await st.init()
const types={'app-qr.svg':'image/svg+xml','index.html':'text/html','style.css':'text/css','ui.js':'text/javascript',
  'app.js':'text/javascript','plate.svg':'image/svg+xml','manifest.webmanifest':'application/manifest+json',
  'sw.js':'text/javascript','review.html':'text/html','review.js':'text/javascript',
  'privacy.html':'text/html','imprint.html':'text/html','display.woff2':'font/woff2',
  'icon-192.png':'image/png','challenge.html':'text/html','challenge.js':'text/javascript','de.js':'text/javascript','i18n.js':'text/javascript','flyer.html':'text/html','qr-flyer.svg':'image/svg+xml','og-challenge.png':'image/png','icon-512.png':'image/png','apple-touch-icon.png':'image/png'}
// Local testing with LOCAL_MAIL=1: email codes are printed here instead of being sent.
const localMail=process.env.LOCAL_MAIL==='1' ? async(to,subject,text)=>console.log(`Mail to ${to}: ${subject}\n${text}`) : null
// Google sign-in locally: the same OAuth client with redirect URI http://localhost:<port>/api/google.
const google=process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET ?
  {id:process.env.GOOGLE_CLIENT_ID,secret:process.env.GOOGLE_CLIENT_SECRET} : null
const sessionCookie=session=>'session='+session+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(session?sessionDays*86400:0)
export async function handle(req,res,port) {
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'")
  // localhost too: browsers refuse passkeys on an IP address.
  const host=req.headers.host
  if(host!=='127.0.0.1:'+port && host!=='localhost:'+port) return res.writeHead(403).end()
  if(req.method==='GET' && req.url==='/same-place'){
    const html=readFileSync(new URL('./public/index.html',import.meta.url),'utf8')
    res.setHeader('Content-Type','text/html; charset=utf-8')
    return res.end(html.replaceAll('Bissn','Same Place')
      .replace('<link rel="manifest" href="manifest.webmanifest">',''))
  }
  if(req.method==='GET' && req.url.split('?')[0]==='/api/google') {
    const saved=req.headers.cookie?.match(/(?:^|; *)google=([A-Za-z0-9._-]+)/)?.[1]
    const out=await googleRoute(st,new URL(req.url,'http://'+host),saved,{origin:'http://'+host,google,session:sessionToken(req.headers.cookie)})
    res.setHeader('Set-Cookie',['google='+out.state+'; HttpOnly; SameSite=Lax; Path=/api/google; Max-Age='+(out.state?600:0),
      ...(out.session?[sessionCookie(out.session)]:[])])
    return res.writeHead(302,{Location:out.location}).end()
  }
  const path=req.method==='GET'?req.url.split('?')[0]:req.url
  const file=path==='/'?'index.html':['/challenge','/flyer'].includes(path)?path.slice(1)+'.html':path.slice(1)
  if(req.method==='GET' && Object.hasOwn(types,file)) {
    res.setHeader('Content-Type',types[file]+'; charset=utf-8')
    return res.end(readFileSync(new URL('./public/'+file,import.meta.url)))
  }
  if(req.url!=='/api' || req.method!=='POST' || req.headers.origin!=='http://'+host ||
    req.headers['content-type']!=='application/json') return res.writeHead(403).end()
  res.setHeader('Content-Type','application/json')
  let body=''
  req.setEncoding('utf8')
  for await(const part of req) {
    body+=part
    if(body.length>4096) return res.writeHead(413).end()
  }
  const out=await handleApi(st,body,sessionToken(req.headers.cookie),{live:process.env.LIVE_PLACES!=='0',reviewKey:process.env.REVIEW_KEY||'',
    origin:'http://'+host,mail:localMail,google,ip:req.socket?.remoteAddress||''})
  if(out.session!==undefined) res.setHeader('Set-Cookie',sessionCookie(out.session))
  res.writeHead(out.status).end(JSON.stringify(out.body))
}
if(import.meta.main){
  // The weekly Austria map download is off by default; live places replace it. OSM_WEEKLY=1 turns it on.
  if(process.env.OSM_WEEKLY==='1')(await import('./refresh.mjs')).weekly()
  const server=createServer((req,res)=>handle(req,res,server.address().port))
  server.listen(Number(process.env.PORT||4173),'127.0.0.1',()=>{
    console.log('http://localhost:'+server.address().port)
  })
}
