// Public cafés and restaurants in Vienna, taken from OpenStreetMap (© OpenStreetMap contributors, ODbL).
// Looked up with Nominatim on 2026-12-12. The real app imports places from OSM into its own database (R39).
export const places=[
  ['Café Central',48.2103671,16.3653873,'node/319734659'],
  ['Café Museum',48.2014374,16.3676655,'node/13671865604'],
  ['Café Landtmann',48.2115624,16.3614497,'node/339910920'],
  ['Café Prückel',48.2076076,16.3804174,'node/1952352277'],
  ['Café Sperl',48.1998385,16.3611697,'node/317815743'],
  ['Café Hawelka',48.2079556,16.3698053,'node/319735103'],
  ['Café Diglas Wollzeile',48.2086459,16.3752673,'node/839473189'],
  ['Café Schwarzenberg',48.2018516,16.3739176,'node/526684626'],
  ['Café Eiles',48.2093012,16.3548608,'node/244522889'],
  ['Café Ritter',48.1980313,16.3505703,'node/442579134'],
  ['Café Frauenhuber',48.2057270,16.3722936,'node/478887930'],
  ['Figlmüller Wollzeile',48.2094207,16.3748431,'node/1426806930'],
  ['Café Jelinek',48.1951835,16.3493987,'node/1570780361'],
  ['Café Weidinger',48.2043224,16.3365093,'node/1570195661'],
  ['Café Westend',48.1962072,16.3400519,'node/325140051'],
  ['Café Goldegg',48.1896950,16.3761259,'node/1711057804']
].map(([name,lat,lon,osm])=>({name,lat,lon,osm}))

// Stephansplatz: middle of the Vienna pilot area (locations must lie within 1° of it).
export const centre={lat:48.2085,lon:16.3731}

// Walking minutes: straight-line distance, 1.3 for streets, 80 m per minute.
export function walk(a,b) {
  const r=Math.PI/180
  const x=(b.lon-a.lon)*r*Math.cos((a.lat+b.lat)/2*r), y=(b.lat-a.lat)*r
  return Math.max(1,Math.round(Math.hypot(x,y)*6371000*1.3/80))
}

// Keep legacy IDs for the original cafés. A refreshed extract can arrive in any order.
export const catalogue=new Map(places.map((p,i)=>[i,p]))
export function venueId(p){
  if(!/^(node|way)\/[1-9]\d*$/.test(p.osm) || !Number.isFinite(p.lat) ||
     !Number.isFinite(p.lon) || !p.name?.trim())throw Error('Invalid venue')
  const legacy=places.findIndex(x=>x.osm===p.osm)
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
