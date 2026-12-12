// Live places from OpenStreetMap around each person (R39), through the public Overpass API.
// Overpass only sees a map tile of about 2 × 2 km, never the exact location (R33).
// Tiles are kept for 7 days and shared by everyone, which keeps us far below the
// Overpass fair-use limit (about 10,000 requests a day). Data © OpenStreetMap contributors, ODbL.
export const endpoints=['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter']
const size={lat:.02,lon:.03}
const week=7*24*3600000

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
  return `[out:json][timeout:12];nwr["amenity"~"^(restaurant|cafe|fast_food|food_court|canteen)$"]["name"]["access"!~"^(private|no)$"](${box});out body center 5000;`
}
export function parse(json) {
  return (json.elements||[]).filter(e=>(e.type==='node'||e.type==='way') && e.tags?.name).map(e=>({
    name:String(e.tags.name).trim().slice(0,80),
    lat:e.lat??e.center?.lat, lon:e.lon??e.center?.lon,
    osm:e.type+'/'+e.id, kind:e.tags.amenity,
    ...(e.tags.opening_hours?{hours:String(e.tags.opening_hours).slice(0,200)}:{})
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
      const res=await get(`${nominatim}?format=jsonv2&amenity=${amenity}&viewbox=${box}&bounded=1&limit=40&extratags=1`,
        {headers:agent,signal:AbortSignal.timeout(10000)})
      if(!res.ok) continue
      for(const x of await res.json()) {
        if(!['node','way'].includes(x.osm_type) || !x.name) continue
        const hours=x.extratags?.opening_hours
        rows.push({name:String(x.name).trim().slice(0,80),lat:Number(x.lat),lon:Number(x.lon),osm:x.osm_type+'/'+x.osm_id,
          kind:x.type,...(hours?{hours:String(hours).slice(0,200)}:{})})
      }
    } catch {}
  }
  return rows.filter(p=>Number.isFinite(p.lat) && Number.isFinite(p.lon))
}
// Share simultaneous searches for the same area. A failed area waits
// 90 seconds; other areas are not held up. Fallback results count as tiles for one day only.

const running=new Map(), failed=new Map()
// If Overpass has not answered after `head` ms, Nominatim starts too and the first usable answer
// wins, so a new area shows places within a few seconds. A later full Overpass answer goes to
// later(); the returned list then carries `rest`, a promise for that work.
export async function fetchMissing(s,loc,get=fetch,now=Date.now(),pause,later,head=2500) {
  if(!loc) return []
  const tiles=missingTiles(s,loc,now)
  for(const [key,t] of failed)if(now-t>=90000)failed.delete(key)
  const area=tileOf(loc)
  if(!tiles.length || now-(failed.get(area)||0)<90000) return []
  const key=tiles.join()
  if(running.has(key)) return running.get(key)
  const whole=rows=>tiles.map(tile=>({tile,rows:rows.filter(p=>tileOf(p)===tile)}))
  const partial=near=>tiles.map(tile=>({tile,partial:true,rows:near.filter(p=>tileOf(p)===tile)}))
  const job=(async()=>{
    const full=fetchArea(tiles,get), slow=Symbol('slow')
    let timer, near
    let rows=await Promise.race([full,new Promise(r=>{timer=setTimeout(r,head,slow)})])
    clearTimeout(timer)
    if(rows===slow) {
      const nearby=fetchNearby(loc,get,pause)
      const first=await Promise.race([full,nearby.then(n=>({n}))])
      if(first?.n) {
        near=first.n
        if(near.length) {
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
    near??=await fetchNearby(loc,get,pause)
    if(!near.length)failed.set(area,now)
    return near.length ? partial(near) : []
  })().finally(()=>running.delete(key))
  running.set(key,job)

  return job
}
// Where to look for someone: a new location they just shared, or their saved one. None: no search.
export function lookFor(s,id,body) {
  const loc=body.action==='settings' && body.loc
  if(loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lon)) return loc
  return s.users?.[id]?.loc || null
}

export function mapStatus(s,loc,now=Date.now()){
 if(!loc || !missingTiles(s,loc,now).length)return 'ready'
 return now-(failed.get(tileOf(loc))||0)<90000?'unavailable':'loading'
}
