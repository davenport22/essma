// Live places from OpenStreetMap around each person (R39), through the public Overpass API.
// Overpass only sees a map tile of about 2 × 2 km, never the exact location (R33).
// Tiles are kept for 7 days and shared by everyone, which keeps us far below the
// Overpass fair-use limit (about 10,000 requests a day). Data © OpenStreetMap contributors, ODbL.
import {inVienna} from './places.mjs'
export const endpoints=['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter']
const size={lat:.02,lon:.03}
const week=7*24*3600000
export const fallbackTTL=3600000

// Tiles that cover a 20-minute walk (about 1.2 km) around a point.
export function tilesFor({lat,lon}) {
  const tiles=new Set()
  for(const dy of [-.012,0,.012]) for(const dx of [-.018,0,.018])
    tiles.add(Math.floor((lat+dy)/size.lat)+':'+Math.floor((lon+dx)/size.lon))
  return [...tiles]
}
export function missingTiles(s,loc,now=Date.now()) {
  return tilesFor(loc).filter(t=>!(now-(s.tiles?.[t]||0)<week))
}

const tileOf=p=>Math.floor(p.lat/size.lat)+':'+Math.floor(p.lon/size.lon)
// One request for all missing tiles: Overpass allows only a few requests at a time per user.
export function query(tiles) {
  const ys=tiles.map(t=>Number(t.split(':')[0])), xs=tiles.map(t=>Number(t.split(':')[1]))
  const box=[Math.min(...ys)*size.lat,Math.min(...xs)*size.lon,(Math.max(...ys)+1)*size.lat,(Math.max(...xs)+1)*size.lon]
    .map(v=>v.toFixed(4)).join(',')
  return `[out:json][timeout:9];nwr["amenity"~"^(restaurant|cafe|fast_food|food_court|canteen)$"]["name"]["access"!~"^(private|no)$"](${box});out tags center 5000;`
}
// Street and house number, so a map link finds the exact branch of a chain.
const street=(road,number)=>road && number ? {addr:String(road).trim().slice(0,60)+' '+String(number).trim().slice(0,12)} : {}
// Cuisine (up to 3 lowercase OSM values) and whether the place marks vegetarian or vegan food.
const marked=v=>v==='yes' || v==='only'
export function food(tags) {
  const cuisine=[...new Set(String(tags.cuisine??'').toLowerCase().split(';').map(c=>c.trim()).filter(c=>c && c.length<=30))].slice(0,3)
  const veg=marked(tags['diet:vegan']) ? 'vegan' : marked(tags['diet:vegetarian']) ? 'vegetarian' : null
  return {...(cuisine.length?{cuisine}:{}),...(veg?{veg}:{})}
}
export function parse(json) {
  return (json.elements||[]).filter(e=>(e.type==='node'||e.type==='way') && e.tags?.name).map(e=>({
    name:String(e.tags.name).trim().slice(0,80),
    lat:e.lat??e.center?.lat, lon:e.lon??e.center?.lon,
    osm:e.type+'/'+e.id, kind:e.tags.amenity,
    ...(e.tags.opening_hours?{hours:String(e.tags.opening_hours).slice(0,200)}:{}),
    ...street(e.tags['addr:street'],e.tags['addr:housenumber']),...food(e.tags)
  })).filter(p=>p.name && Number.isFinite(p.lat) && Number.isFinite(p.lon))
}

// Fetch the area; try the next public instance if one is busy. Failure returns null.
const agent={'User-Agent':'SameTable/0.1 (Vienna; github.com/JustaRsearchGuy/same-table)'}
export async function fetchArea(tiles,get=fetch) {
  for(const url of endpoints) {
    try {
      const res=await get(url,{method:'POST',body:new URLSearchParams({data:query(tiles)}),
        headers:agent,signal:AbortSignal.timeout(10000)})
      if(res.ok){const data=await res.json();if(!data.remark && Array.isArray(data.elements)){
          const rows=parse(data)
          if(rows.length || !data.elements.length)return rows
        }}
    } catch {}
  }
  return null
}
// Fallback when Overpass is busy: OpenStreetMap's Nominatim search, cafés and restaurants
// in the 20-minute box around the person (two small requests, one after the other as its
// usage policy asks). Only the box is sent. These do not count as complete tiles, so
// Overpass is tried again later.
export const nominatim='https://nominatim.openstreetmap.org/search'
export async function fetchNearby({lat,lon},get=fetch,pause=ms=>new Promise(r=>setTimeout(r,ms))) {
  // Align edges to the grid so the box never discloses a person's rounded centre.
  const box=[Math.floor((lon-.018)/size.lon)*size.lon,Math.ceil((lat+.012)/size.lat)*size.lat,
    Math.ceil((lon+.018)/size.lon)*size.lon,Math.floor((lat-.012)/size.lat)*size.lat].map(v=>v.toFixed(4)).join(',')
  const rows=[]
  for(const amenity of ['cafe','restaurant']) {
    if(amenity!=='cafe') await pause(1100)
    try {
      const res=await get(`${nominatim}?format=jsonv2&amenity=${amenity}&viewbox=${box}&bounded=1&limit=40&extratags=1&addressdetails=1`,
        {headers:agent,signal:AbortSignal.timeout(10000)})
      if(!res.ok) continue
      for(const x of await res.json()) {
        if(!['node','way'].includes(x.osm_type) || !String(x.name??'').trim()) continue
        const hours=x.extratags?.opening_hours
        rows.push({name:String(x.name).trim().slice(0,80),lat:Number(x.lat),lon:Number(x.lon),osm:x.osm_type+'/'+x.osm_id,
          kind:x.type,...(hours?{hours:String(hours).slice(0,200)}:{}),...street(x.address?.road,x.address?.house_number),...food(x.extratags||{})})
      }
    } catch {}
  }
  return rows.filter(p=>Number.isFinite(p.lat) && Number.isFinite(p.lon))
}
// Who may search where. Servers pass limits shared by all instances (the database); the
// browser demo uses this in-memory one. take(key,ms,now): true at most once per `ms`.
// held(key,now): whether `key` was taken less than its `ms` ago. free(key): gives it back.
export function memoryGate(){
  const until=new Map()
  return {
    async take(key,ms,now){if(now<(until.get(key)||0))return false;until.set(key,now+ms);return true},
    async held(key,now){return now<(until.get(key)||0)},
    async free(key){until.delete(key)}
  }
}
const local=memoryGate()
// One search per area at a time (the lease), a failed area waits 90 seconds, and Nominatim
// gets at most its two requests per 2.3 s (one a second, its usage policy) across everyone.
const lease=30000, backoff=90000, nominatimGap=2300

// If Overpass has not answered after `head` ms, Nominatim starts too and the first usable answer
// wins, so a new area shows places within a few seconds. A later full Overpass answer goes to
// later(); the returned list then carries `rest`, a promise for that work.
export async function fetchMissing(s,loc,get=fetch,now=Date.now(),pause,later,head=2500,gate=local) {
  if(!loc || !inVienna(loc)) return []
  const tiles=missingTiles(s,loc,now), area=tileOf(loc)
  if(!tiles.length || await gate.held('fail:'+area,now) || !await gate.take('lease:'+area,lease,now)) return []
  const whole=rows=>tiles.map(tile=>({tile,rows:rows.filter(p=>tileOf(p)===tile)}))
  const partial=near=>tiles.map(tile=>({tile,partial:true,rows:near.filter(p=>tileOf(p)===tile)}))
  // The Nominatim slot is taken when the request really starts, seconds after `now`.
  // null: someone else just used it, so Nominatim was not tried.
  const start=Date.now()
  const fallback=async()=>await gate.take('nominatim',nominatimGap,now+Date.now()-start) ? fetchNearby(loc,get,pause) : null
  try{return await search()}finally{await gate.free('lease:'+area)}
  async function search(){
  const full=fetchArea(tiles,get), slow=Symbol('slow')
  let timer, near
  let rows=await Promise.race([full,new Promise(r=>{timer=setTimeout(r,head,slow)})])
  clearTimeout(timer)
  if(rows===slow) {
    const nearby=fallback()
    const first=await Promise.race([full,nearby.then(n=>({n}))])
    if(first && 'n' in first) {
      near=first.n
      if(near?.length) {
        const out=partial(near)
        out.rest=full.then(r=>r && later && later(whole(r))).catch(()=>{})
        return out
      }
      rows=await full
    } else {
      rows=first
      if(!rows) near=await nearby
    }
  }
  if(rows) return whole(rows)
  if(near===undefined) near=await fallback()
  // Without a Nominatim try the area is not marked failed: the next request searches again.
  if(!near) return []
  if(!near.length) await gate.take('fail:'+area,backoff,now)
  return near.length ? partial(near) : []
  }
}
// Where to look for someone: a new location they just shared, or their saved one. None: no search.
export function lookFor(s,id,body) {
  const loc=body.action==='settings' && body.loc
  if(loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lon)) return loc
  return s.users?.[id]?.loc || null
}

export async function mapStatus(s,loc,now=Date.now(),gate=local){
 if(loc && !inVienna(loc))return 'outside'
 if(!loc || !missingTiles(s,loc,now).length)return 'ready'
 return await gate.held('fail:'+tileOf(loc),now)?'unavailable':'loading'
}
