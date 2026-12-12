// The public walkthrough never writes accounts, meals or positions to the pilot.
import {initial,update,learnPlaces} from './model.mjs'
import {centre} from './places.mjs'
import {fetchMissing,mapStatus} from './live-places.mjs'
const sample=initial()
const profile={action:'profile',name:'Alex',job:'Designer',topics:'Coffee, cinema',gender:'Woman',look:[0,1,2,3,false,true],loc:centre}
update(sample,'visitor',profile)
let custom=false
for(const [name,place,look,topics] of [
 ['Mira',5,[2,3,4,1,true,false],'Photography, hiking'],
 ['Leo',6,[1,1,0,2,false,false],'Music, travel']
]){
 update(sample,name,{...profile,name,topics,look,job:name==='Leo'?'Architect':'Illustrator'})
 update(sample,name,{action:'post',start,end,place})
}
globalThis.localApi=async body=>{
 const result=update(sample,'visitor',body)
 if(body.action==='settings' && body.loc)custom=true
 if(custom && !result.plan){
  const origin=sample.users.visitor.loc
  result.mapStatus=mapStatus(sample,origin)
  if(body.action==='settings' && body.loc)fetchMissing(sample,origin).then(found=>{
   learnPlaces(sample,found)
   request('read',{},true)
  }).catch(()=>{})
 }
 return result
}
request()
