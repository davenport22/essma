// Stephansplatz: reference for the Vienna service area (locations must lie within 1° of it).
export const centre={lat:48.2085,lon:16.3731}
// Vienna's bounding box: only for the optional offline Vienna import (import-osm.mjs). Live places work anywhere.
export const inVienna=({lat,lon})=>lat>=48.11 && lat<=48.33 && lon>=16.17 && lon<=16.59

// Walking minutes: straight-line distance, 1.3 for streets, 80 m per minute.
export function walk(a,b) {
  const r=Math.PI/180
  const x=(b.lon-a.lon)*r*Math.cos((a.lat+b.lat)/2*r), y=(b.lat-a.lat)*r
  return Math.max(1,Math.round(Math.hypot(x,y)*6371000*1.3/80))
}

// Keep legacy IDs for the original cafés. A refreshed extract can arrive in any order.
const legacyIDs=['node/319734659', 'node/13671865604', 'node/339910920', 'node/1952352277', 'node/317815743', 'node/319735103', 'node/839473189', 'node/526684626', 'node/244522889', 'node/442579134', 'node/478887930', 'node/1426806930', 'node/1570780361', 'node/1570195661', 'node/325140051', 'node/1711057804']
export const catalogue=new Map()
export function venueId(p){
  if(!/^(node|way)\/[1-9]\d*$/.test(p.osm) || !Number.isFinite(p.lat) ||
     !Number.isFinite(p.lon) || !p.name?.trim())throw Error('Invalid venue')
  const legacy=legacyIDs.indexOf(p.osm)
  const id=legacy>=0?legacy:100+Number(p.osm.split('/')[1])*2+Number(p.osm.startsWith('way'))
  if(!Number.isSafeInteger(id))throw Error('Invalid venue ID')
  return id
}
export function replaceCatalogue(rows){
  const next=new Map()
  for(const p of rows){
    const id=venueId(p)
    if(next.has(id))throw Error('Invalid venue ID')
    next.set(id,p)
  }
  if(!next.size)throw Error('Empty catalogue')
  catalogue.clear()
  for(const [id,p] of next)catalogue.set(id,p)
}

// Food preferences (profile) and venue groups. A venue's group comes from its first OSM cuisine
// value; one without a cuisine is coffee when it is a café, else other.
export const foodGroups=['coffee','austrian','italian','asian','other']
export const diets=['any','vegetarian','vegan']
const cuisineGroups={
  coffee:['coffee_shop','coffee','cafe','cake','cakes','tea','bubble_tea','ice_cream','frozen_yogurt','bakery','pastry',
    'patisserie','confectionery','dessert','chocolate','donut','waffle','crepe','breakfast','brunch','sandwich','bagel'],
  austrian:['austrian','regional','viennese','heuriger','schnitzel','tyrolean','styrian','german','bavarian'],
  italian:['italian','pizza','pasta','italian_pizza','neapolitan','trattoria'],
  asian:['asian','indian','japanese','chinese','thai','vietnamese','korean','sushi','ramen','noodle','noodles','dim_sum',
    'dumplings','pho','curry','nepalese','pakistani','bangladeshi','sri_lankan','tibetan','indonesian','malaysian',
    'filipino','taiwanese','cantonese','sichuan','mongolian','burmese','cambodian','laotian','singaporean','himalayan',
    'japanese_fusion','udon','yakitori','teppanyaki','izakaya','hot_pot','bento','okonomiyaki']
}
const groupOf=new Map(Object.entries(cuisineGroups).flatMap(([g,list])=>list.map(c=>[c,g])))
export function foodGroup(p){
  const first=p.cuisine?.[0]
  if(first) return groupOf.get(first)||'other'
  return p.kind==='cafe'?'coffee':'other'
}
