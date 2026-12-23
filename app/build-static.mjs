// Builds the site for Cloudflare Pages: node app/build-static.mjs _site
//   default   the app talks to /api (functions/api.js with the D1 database)
//   --demo    browser-only demo without a server: data stays in one browser (two tabs = two people)
// No map download here: places load live around each person (live-places.mjs).
import {mkdirSync,readdirSync,copyFileSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const args=process.argv.slice(2)
const demo=args.includes('--demo')
const out=args.find(a=>!a.startsWith('--'))||'_site', app=new URL('./',import.meta.url)
mkdirSync(out,{recursive:true})
// Only files under version control ship (never a stray .DS_Store or local note); outside a git checkout, the whole folder.
let files=[]
try {
  files=execFileSync('git',['ls-files','-z','public'],{cwd:fileURLToPath(app),encoding:'utf8',stdio:['ignore','pipe','ignore']})
    .split('\0').filter(Boolean).map(f=>f.slice('public/'.length)).filter(f=>existsSync(new URL('public/'+f,app)))
} catch {}
if(!files.length) files=readdirSync(new URL('public/',app))
for(const f of files) copyFileSync(new URL('public/'+f,app),out+'/'+f)
let html=readFileSync(new URL('public/index.html',app),'utf8')
if(demo) {
  // A local vienna.json (from app/import-osm.mjs, run by hand) is used if present.
  const {imported}=await import('./load-places.mjs')
  for(const f of ['model.mjs','places.mjs','hours.mjs','live-places.mjs','local.js']) copyFileSync(new URL(f,app),out+'/'+f)
  writeFileSync(out+'/catalogue.mjs','export default '+JSON.stringify(imported))
  writeFileSync(out+'/static.js','STATIC_SITE=true\n')
  html=html.replace('<script src="ui.js">','<script src="static.js"></script>\n<script src="ui.js">')
    .replace('<script src="app.js"></script>','<script src="app.js"></script>\n<script type="module" src="local.js"></script>')
    .replace('<small>Local</small>','<small>Demo</small>')
} else {
  html=html.replace('<small>Local</small>','<small>Live</small>')
  // Old links to the demo and the retired waiting list open the app.
  writeFileSync(out+'/_redirects','/demo / 302\n/demo/ / 302\n/demo/* / 302\n/waitlist / 302\n/waitlist.html / 302\n')
}
writeFileSync(out+'/index.html',html)
// Cloudflare Pages reads _headers: same protections as the local server.
writeFileSync(out+'/_headers',`/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: same-origin
  Content-Security-Policy: default-src 'self'; connect-src 'self'${demo?' https://overpass-api.de https://overpass.private.coffee https://nominatim.openstreetmap.org':''}; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'
/*.mjs
  Content-Type: text/javascript; charset=utf-8
`)
console.log('Built',out,demo?'(browser-only demo)':'(with /api)')
