import imported from './catalogue.mjs'
import {replaceCatalogue} from './places.mjs'
if(imported)replaceCatalogue(imported)
// Static site only (Cloudflare Pages): no server, so the meal model runs in the browser.
// All tabs of one browser share the data; each tab is one person. Try it with two tabs.
import {initial,update,learnPlaces} from './model.mjs'
import {fetchMissing,lookFor} from './live-places.mjs'
import {centre} from './places.mjs'

const key='same-table-pilot'
let id=sessionStorage.getItem(key+'-me')
if(!id){id=crypto.randomUUID();sessionStorage.setItem(key+'-me',id)}

const load=()=>JSON.parse(localStorage.getItem(key)||'null')||initial()
// Live places around this person, straight from OpenStreetMap's Overpass API.
async function live(body){
  const s=load()
  return fetchMissing(s,lookFor(s,id,body,centre))
}
function run(body){
  const state=load()
  try {
    const result=update(state,id,body)
    localStorage.setItem(key,JSON.stringify(state))
    return result
  } catch(error) {
    throw Error(error.constructor===Error?error.message:'Invalid request.')
  }
}
// One writer at a time across tabs, like the server's transaction.
const locked=f=>navigator.locks ? navigator.locks.request(key,f) : Promise.resolve().then(f)
// The answer never waits for the map service; new places show on the next refresh.
globalThis.localApi=body=>{
  live(body).then(found=>{
    if(!found.length)return
    return locked(()=>{
      const state=load()
      learnPlaces(state,found)
      localStorage.setItem(key,JSON.stringify(state))
    }).then(()=>request('read',{},true))
  }).catch(()=>{})
  return locked(()=>run(body))
}
addEventListener('storage',e=>{if(e.key===key)request('read',{},true)})
request()
