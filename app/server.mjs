import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {handleApi,store,sqliteDb,sessionDays} from './api.mjs'

if(process.env.DB!==':memory:' || import.meta.main)await import('./load-places.mjs')
const db=new DatabaseSync(process.env.DB || new URL('./meals.sqlite',import.meta.url))
const st=store(sqliteDb(db))
await st.init()
const types={'waitlist.svg':'image/svg+xml','waitlist.html':'text/html','waitlist.js':'text/javascript','index.html':'text/html','style.css':'text/css','ui.js':'text/javascript',
  'app.js':'text/javascript','plate.svg':'image/svg+xml','manifest.webmanifest':'application/manifest+json',
  'sw.js':'text/javascript','review.html':'text/html','review.js':'text/javascript',
  'icon-192.png':'image/png','icon-512.png':'image/png','apple-touch-icon.png':'image/png'}
export async function handle(req,res,port) {
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; script-src-attr 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
  const host='127.0.0.1:'+port
  if(req.headers.host!==host) return res.writeHead(403).end()
  if(req.method==='GET' && req.url==='/same-place'){
    const html=readFileSync(new URL('./public/index.html',import.meta.url),'utf8')
    res.setHeader('Content-Type','text/html; charset=utf-8')
    return res.end(html.replaceAll('Same Table','Same Place')
      .replace('<link rel="manifest" href="manifest.webmanifest">',''))
  }
  const file=req.url==='/'?'index.html':req.url==='/waitlist'?'waitlist.html':req.url.slice(1)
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
  const token=req.headers.cookie?.match(/(?:^|; *)session=([a-f0-9]{64})(?:;|$)/)?.[1]
  const out=await handleApi(st,body,token,{live:process.env.LIVE_PLACES!=='0',reviewKey:process.env.REVIEW_KEY||''})
  if(out.session!==undefined) res.setHeader('Set-Cookie','session='+out.session+
    '; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(out.session?sessionDays*86400:0))
  res.writeHead(out.status).end(JSON.stringify(out.body))
}
if(import.meta.main){
  // The weekly Austria map download is off by default; live places replace it. OSM_WEEKLY=1 turns it on.
  if(process.env.OSM_WEEKLY==='1')(await import('./refresh.mjs')).weekly()
  const server=createServer((req,res)=>handle(req,res,server.address().port))
  server.listen(Number(process.env.PORT||4173),'127.0.0.1',()=>{
    console.log('http://127.0.0.1:'+server.address().port)
  })
}
