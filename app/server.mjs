import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {initial,update,learnPlaces} from './model.mjs'
import {fetchMissing,lookFor} from './live-places.mjs'
import {centre} from './places.mjs'

if(process.env.DB!==':memory:' || import.meta.main)await import('./load-places.mjs')
const db=new DatabaseSync(process.env.DB || new URL('./meals.sqlite',import.meta.url))
db.exec('CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, body TEXT)')
const read=db.prepare('SELECT body FROM state WHERE id=1')
const save=db.prepare('INSERT OR REPLACE INTO state VALUES(1,?)')
const types={'index.html':'text/html','style.css':'text/css','ui.js':'text/javascript',
  'app.js':'text/javascript','plate.svg':'image/svg+xml','manifest.webmanifest':'application/manifest+json'}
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
  const file=req.url==='/'?'index.html':req.url.slice(1)
  if(req.method==='GET' && Object.hasOwn(types,file)) {
    res.setHeader('Content-Type',types[file]+'; charset=utf-8')
    return res.end(readFileSync(new URL('./public/'+file,import.meta.url)))
  }
  if(req.url!=='/api' || req.method!=='POST' || req.headers.origin!=='http://'+host ||
    req.headers['content-type']!=='application/json') return res.writeHead(403).end()
  res.setHeader('Content-Type','application/json')
  try {
    let body=''
    req.setEncoding('utf8')
    for await(const part of req) {
      body+=part
      if(body.length>4096) return res.writeHead(413).end()
    }
    const token=req.headers.cookie?.match(/(?:^|; *)meal=([a-f0-9]{64})(?:;|$)/)?.[1]
    const id=token || randomBytes(32).toString('hex')
    if(!token) res.setHeader('Set-Cookie','meal='+id+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000')
    const q=JSON.parse(body)
    // Live places around this person (R39), loaded in the background: the answer never
    // waits for the map service; the page's next refresh shows them. Off with LIVE_PLACES=0.
    if(process.env.LIVE_PLACES!=='0') {
      const before=read.get(), seen=before?JSON.parse(before.body):initial()
      fetchMissing(seen,lookFor(seen,id,q,centre)).then(found=>{
        if(!found.length)return
        db.exec('BEGIN IMMEDIATE')
        try {
          const row=read.get(), state=row?JSON.parse(row.body):initial()
          learnPlaces(state,found)
          save.run(JSON.stringify(state))
          db.exec('COMMIT')
        } catch { db.exec('ROLLBACK') }
      }).catch(()=>{})
    }
    // No await inside this transaction. A second join always sees the first write.
    db.exec('BEGIN IMMEDIATE')
    try {
      const row=read.get()
      const state=row?JSON.parse(row.body):initial()
      const result=update(state,id,q)
      const next=JSON.stringify(state)
      if(next!==row?.body) save.run(next)
      db.exec('COMMIT')
      res.end(JSON.stringify(result))
    } catch(error) {
      db.exec('ROLLBACK')
      res.writeHead(400).end(JSON.stringify({error:error.constructor===Error?error.message:'Invalid request.'}))
    }
  } catch {
    res.writeHead(500).end('{"error":"Could not save your changes."}')
  }
}
if(import.meta.main){
  if(process.env.OSM_WEEKLY!=='0')(await import('./refresh.mjs')).weekly()
  const server=createServer((req,res)=>handle(req,res,server.address().port))
  server.listen(Number(process.env.PORT||4173),'127.0.0.1',()=>{
    console.log('http://127.0.0.1:'+server.address().port)
  })
}
