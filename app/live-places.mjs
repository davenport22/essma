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
  return `[out:json][timeout:25];nwr["amenity"~"^(restaurant|cafe|fast_food|food_court|canteen)$"]["name"]["access"!~"^(private|no|customers)$"](${box});out center tags 3000;`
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
export async function fetchArea(tiles,get=fetch) {
  for(const url of endpoints) {
    try {
      const res=await get(url,{method:'POST',body:new URLSearchParams({data:query(tiles)}),
        signal:AbortSignal.timeout(15000)})
      if(res.ok) return parse(await res.json())
    } catch {}
  }
  return null
}
// A request already on its way is shared; after a failure the area waits 10 minutes.
let pending=null, failedAt=0
export async function fetchMissing(s,loc,get=fetch,now=Date.now()) {
  const tiles=missingTiles(s,loc,now)
  if(!tiles.length || now-failedAt<600000) return []
  if(pending) { await pending; return [] }
  pending=fetchArea(tiles,get).finally(()=>{pending=null})
  const rows=await pending
  if(!rows) { failedAt=now; return [] }
  return tiles.map(tile=>({tile,rows:rows.filter(p=>tileOf(p)===tile)}))
}
// Where to look for someone: a new location they just shared, their saved one, or the centre.
export function lookFor(s,id,body,centre) {
  const loc=body.action==='settings' && body.loc
  if(loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lon)) return loc
  return s.users?.[id]?.loc || centre
}
