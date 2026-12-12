import {workerData} from 'node:worker_threads'
// Read Geofabrik OSM PBF locally. No user positions or queries leave the app.
// Format: https://github.com/openstreetmap/OSM-binary/tree/master/osmpbf
import {openSync,closeSync,readSync,writeFileSync,renameSync} from 'node:fs'
import {inflateSync} from 'node:zlib'

function reader(bytes){
  let i=0
  function uint(){
    let value=0, factor=1
    for(let n=0;n<10 && i<bytes.length;n++){
      const b=bytes[i++]
      value+=(b&127)*factor
      if(b<128)return value
      factor*=128
    }
    throw Error('Invalid protobuf integer')
  }
  function signed(){
    const n=uint()
    return n%2 ? -(n+1)/2 : n/2
  }
  function take(size){
    if(i+size>bytes.length)throw Error('Truncated field')
    i+=size
    return bytes.subarray(i-size,i)
  }
  function fields(){
    const result=[]
    while(i<bytes.length){
      const tag=uint(),wire=tag&7
      if(![0,1,2,5].includes(wire))throw Error('Unknown wire type')
      const value=wire===0?uint():take(wire===2?uint():wire===1?8:4)
      ;(result[tag>>>3]??=[]).push(value)
    }
    return result
  }
  return {uint,signed,fields,more:()=>i<bytes.length}
}
const decode=buf=>reader(buf).fields()
const first=(fields,n)=>fields[n]?.[0]
function* blocks(path){
  const fd=openSync(path,'r')
  function read(size,eof=false){
    if(!(size>0 && size<=32*1024*1024))throw Error('Invalid block length')
    const buf=Buffer.allocUnsafe(size)
    let offset=0
    while(offset<size){
      const n=readSync(fd,buf,offset,size-offset,null)
      if(!n && eof && !offset)return null
      if(!n)throw Error('Truncated PBF')
      offset+=n
    }
    return buf
  }
  try{
    for(let len;(len=read(4,true));){
      const header=decode(read(len.readUInt32BE()))
      const blob=decode(read(first(header,3)))
      if(first(header,1).toString()!=='OSMData')continue
      const raw=first(blob,1)??inflateSync(first(blob,3),{maxOutputLength:32*1024*1024})
      const block=decode(raw)
      const scale=(first(block,17)??100)*1e-9
      if(first(block,19)||first(block,20))throw Error('Unsupported coordinate offsets')
      const strings=decode(first(block,1))[1].map(s=>s.toString())
      for(const group of block[2])yield {g:decode(group),strings,scale}
    }
  }finally{closeSync(fd)}
}

function metadata(tags){
  if(!['cafe','restaurant','canteen'].includes(tags.amenity) ||
    !tags.name?.trim() || tags.name.length>150 ||
    tags.access && !['yes','public','customers','permissive'].includes(tags.access))return
  return {name:tags.name.trim(),hours:tags.opening_hours?.slice(0,512)||''}
}
function tagsOf(obj,strings){
  const tags=Object.create(null)
  const keys=reader(first(obj,2)||[]),vals=reader(first(obj,3)||[])
  while(keys.more())tags[strings[keys.uint()]]=strings[vals.uint()]
  return tags
}
const inside=(lat,lon)=>lat>=48.11 && lat<=48.33 && lon>=16.17 && lon<=16.59
export function extract(path){
  const venues=[],ways=[],needed=new Map()
  // First collect references only for candidate venue polygons, not all Austrian nodes.
  for(const {g,strings} of blocks(path)){
    if(!g[3] || !strings.includes('amenity'))continue
    for(const bytes of g[3]){
      const w=decode(bytes),meta=metadata(tagsOf(w,strings))
      if(!meta || !w[8])continue
      const refs=reader(first(w,8)),ids=[]
      let id=0
      while(refs.more())ids.push(id+=refs.signed())
      if(ids.length<4 || ids[0]!==ids.at(-1))continue
      ids.pop()
      for(const ref of ids)needed.set(ref,null)
      ways.push({ids,meta,osm:'way/'+first(w,1)})
    }
  }
  for(const {g,strings,scale} of blocks(path)){
    if(g[3])break // Geofabrik sorts nodes before ways
    function add(id,lat,lon,tags){
      if(!inside(lat,lon))return
      if(needed.has(id))needed.set(id,[lat,lon])
      const meta=tags && metadata(tags)
      if(meta)venues.push({...meta,osm:'node/'+id,lat,lon})
    }
    for(const bytes of g[1]||[]){
      const n=decode(bytes),z=x=>x%2?-(x+1)/2:x/2
      add(z(first(n,1)),z(first(n,8))*scale,z(first(n,9))*scale,tagsOf(n,strings))
    }
    for(const bytes of g[2]||[]){
      const d=decode(bytes),ids=reader(first(d,1)),ys=reader(first(d,8)),xs=reader(first(d,9))
      const kv=reader(first(d,10)||[])
      let id=0,y=0,x=0
      while(ids.more()){
        id+=ids.signed(); y+=ys.signed(); x+=xs.signed()
        const lat=y*scale,lon=x*scale
        let tags
        if(kv.more()){
          for(let k;(k=kv.uint());){
            const v=kv.uint()
            if(inside(lat,lon)){
              tags??=Object.create(null)
              tags[strings[k]]=strings[v]
            }
          }
        }
        add(id,lat,lon,tags)
      }
    }
  }
  for(const {ids,meta,osm} of ways){
    if(!ids.every(id=>needed.get(id)))continue
    const mean=i=>ids.reduce((sum,id)=>sum+needed.get(id)[i],0)/ids.length
    venues.push({...meta,osm,lat:mean(0),lon:mean(1)})
  }
  return venues
}

if(import.meta.main || workerData?.path){
  const venues=extract(workerData?.path || process.argv[2])
  if(venues.length<100 || new Set(venues.map(v=>v.osm)).size!==venues.length)
    throw Error('Incomplete Vienna import. Previous catalogue retained.')
  const target=new URL('./vienna.json',import.meta.url)
  const temp=new URL('./vienna-'+process.pid+'.tmp',import.meta.url)
  writeFileSync(temp,JSON.stringify(venues))
  renameSync(temp,target)
  console.log('Imported',venues.length,'Vienna venues')
}
