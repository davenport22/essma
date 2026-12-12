import {imported} from './load-places.mjs'
// Builds the browser-only version for GitHub Pages: node app/build-static.mjs _site
import {mkdirSync,readdirSync,copyFileSync,readFileSync,writeFileSync} from 'node:fs'
const out=process.argv[2]||'_site', app=new URL('./',import.meta.url)
mkdirSync(out,{recursive:true})
for(const f of readdirSync(new URL('public/',app))) copyFileSync(new URL('public/'+f,app),out+'/'+f)
for(const f of ['model.mjs','places.mjs','hours.mjs','local.js']) copyFileSync(new URL(f,app),out+'/'+f)
const html=readFileSync(new URL('public/index.html',app),'utf8')
  .replace('<script src="ui.js">','<script>STATIC_SITE=true</script>\n<script src="ui.js">')
  .replace('<script src="app.js"></script>','<script src="app.js"></script>\n<script type="module" src="local.js"></script>')
  .replace('Vienna · Local pilot','Vienna · Demo')
writeFileSync(out+'/index.html',html)
writeFileSync(out+'/.nojekyll','')
console.log('Built',out)
writeFileSync(out+'/catalogue.mjs','export default '+JSON.stringify(imported))
