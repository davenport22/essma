import {refreshIfDue} from './refresh.mjs'
// Builds the browser-only demo for Cloudflare Pages: node app/build-static.mjs _site
// Cloudflare Pages settings: build command "node --test app/app.test.mjs && node app/build-static.mjs _site",
// output directory "_site", environment variable NODE_VERSION=22.
import {mkdirSync,readdirSync,copyFileSync,readFileSync,writeFileSync} from 'node:fs'
const out=process.argv[2]||'_site', app=new URL('./',import.meta.url)
// Read the snapshot only after the worker has installed the new file.
await refreshIfDue()
const {imported}=await import('./load-places.mjs')
console.log(imported ? 'Vienna OSM venues: '+imported.length : 'Using fallback cafés')
mkdirSync(out,{recursive:true})
for(const f of readdirSync(new URL('public/',app))) copyFileSync(new URL('public/'+f,app),out+'/'+f)
for(const f of ['model.mjs','places.mjs','hours.mjs','live-places.mjs','local.js']) copyFileSync(new URL(f,app),out+'/'+f)
writeFileSync(out+'/static.js','STATIC_SITE=true\n')
const html=readFileSync(new URL('public/index.html',app),'utf8')
  .replace('<script src="ui.js">','<script src="static.js"></script>\n<script src="ui.js">')
  .replace('<script src="app.js"></script>','<script src="app.js"></script>\n<script type="module" src="local.js"></script>')
  .replace('Vienna · Local pilot','Vienna · Demo')
writeFileSync(out+'/index.html',html)
// Cloudflare Pages reads _headers: same protections as the local server.
writeFileSync(out+'/_headers',`/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: same-origin
  Content-Security-Policy: default-src 'self'; connect-src 'self' https://overpass-api.de https://overpass.private.coffee; style-src 'self' 'unsafe-inline'; script-src 'self'; script-src-attr 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'
/*.mjs
  Content-Type: text/javascript; charset=utf-8
`)
console.log('Built',out)
writeFileSync(out+'/catalogue.mjs','export default '+JSON.stringify(imported))
