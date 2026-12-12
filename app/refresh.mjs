import {createHash} from 'node:crypto'
import {createWriteStream,mkdtempSync,readFileSync,rmSync,statSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {Worker} from 'node:worker_threads'
import {replaceCatalogue} from './places.mjs'

const source='https://download.geofabrik.de/europe/austria-latest.osm.pbf'
const target=new URL('./vienna.json',import.meta.url)

async function get(url){
  const res=await fetch(url,{signal:AbortSignal.timeout(1800000)})
  if(!res.ok || !res.url.startsWith('https://download.geofabrik.de/'))
    throw Error('Geofabrik download failed: '+res.status)
  return res
}

export async function refresh(){
  const dir=mkdtempSync(join(tmpdir(),'vienna-osm-'))
  try{
    const path=join(dir,'austria.osm.pbf')
    const expected=(await (await get(source+'.md5')).text()).trim().split(/\s+/)[0]
    const hash=createHash('md5') // Geofabrik transport checksum, in addition to HTTPS
    const response=await get(source)
    await pipeline(response.body,async function* (stream){
      let bytes=0
      for await(const part of stream){
        bytes+=part.length
        if(bytes>2_000_000_000)throw Error('Extract larger than expected')
        hash.update(part)
        yield part
      }
    },createWriteStream(path,{flags:'wx'}))
    if(hash.digest('hex')!==expected)throw Error('Extract checksum mismatch')
    await new Promise((resolve,reject)=>{
      const job=new Worker(new URL('./import-osm.mjs',import.meta.url),{workerData:{path}})
      job.once('error',reject)
      job.once('exit',code=>code?reject(Error('OSM import failed')):resolve())
    })
    replaceCatalogue(JSON.parse(readFileSync(target,'utf8')))
  }finally{
    rmSync(dir,{recursive:true,force:true})
  }
}

export async function refreshIfDue(){
  if(process.env.OSM_WEEKLY==='0')return
  const mtime=statSync(target,{throwIfNoEntry:false})?.mtimeMs||0
  if(Date.now()-mtime<7*86400000)return
  try{await refresh()}
  catch(e){console.warn('Keeping previous venues:',e.message)}
}

export function weekly(){
  let busy=false
  async function check(){
    if(busy)return
    busy=true
    try{await refreshIfDue()}
    finally{busy=false}
  }
  check()
  setInterval(check,86400000).unref()
}
if(import.meta.main)await refresh()
