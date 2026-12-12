import imported from './catalogue.mjs'
import {replaceCatalogue} from './places.mjs'
if(imported)replaceCatalogue(imported)
// Static site only (GitHub Pages): no server, so the meal model runs in the browser.
// All tabs of one browser share the data; each tab is one person. Try it with two tabs.
import {initial,update} from './model.mjs'

const key='same-table-pilot'
let id=sessionStorage.getItem(key+'-me')
if(!id){id=crypto.randomUUID();sessionStorage.setItem(key+'-me',id)}

function run(body){
  const state=JSON.parse(localStorage.getItem(key)||'null')||initial()
  try {
    const result=update(state,id,body)
    localStorage.setItem(key,JSON.stringify(state))
    return result
  } catch(error) {
    throw Error(error.constructor===Error?error.message:'Invalid request.')
  }
}
// One writer at a time across tabs, like the server's transaction.
globalThis.localApi=body=>navigator.locks
  ? navigator.locks.request(key,()=>run(body))
  : Promise.resolve().then(()=>run(body))
addEventListener('storage',e=>{if(e.key===key)request('read',{},true)})
request()
