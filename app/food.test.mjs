import test from 'node:test'
import assert from 'node:assert/strict'
import {initial,update,exportOf,learnPlaces,Invalid} from './model.mjs'
import {foodGroup} from './places.mjs'
import {parse,fetchNearby} from './live-places.mjs'

const min=60000, hour=60*min
const now=Date.parse('2026-12-12T10:00Z')
const loc={lat:48.2085,lon:16.3731}
// Closest first: Burger Joint, Green Café, Pizzeria, Coffee Corner.
const venues=new Map([
  [1,{name:'Burger Joint',lat:48.2088,lon:16.3731,osm:'node/1',kind:'fast_food',cuisine:['burger']}],
  [2,{name:'Pizzeria',lat:48.2115,lon:16.3731,osm:'node/2',kind:'restaurant',cuisine:['pizza','italian']}],
  [3,{name:'Green Café',lat:48.2105,lon:16.3731,osm:'node/3',kind:'cafe',veg:'vegan'}],
  [4,{name:'Coffee Corner',lat:48.2125,lon:16.3731,osm:'node/4',kind:'cafe',cuisine:['coffee_shop'],veg:'vegetarian'}]
])
const person={action:'profile',job:'Artist',topics:'Art',gender:'Woman',look:[0,1,2,3,false,true],loc}
const post={action:'post',start:now+hour,end:now+2*hour,place:null}
function setup(){
  const s=initial()
  return {s,run:(id,q={action:'read'})=>update(s,id,q,now,venues)}
}

test('Overpass and Nominatim places keep cuisine and vegetarian or vegan food',async()=>{
  const [a,b,c,d]=parse({elements:[
    {type:'node',id:1,lat:48.2,lon:16.37,tags:{amenity:'restaurant',name:'A',cuisine:'Japanese; sushi;ramen;noodle','diet:vegetarian':'yes','diet:vegan':'only'}},
    {type:'node',id:2,lat:48.2,lon:16.37,tags:{amenity:'cafe',name:'B','diet:vegetarian':'only','diet:vegan':'no'}},
    {type:'node',id:3,lat:48.2,lon:16.37,tags:{amenity:'cafe',name:'C','diet:vegetarian':'no',cuisine:'x'.repeat(31)}},
    {type:'node',id:4,lat:48.2,lon:16.37,tags:{amenity:'cafe',name:'D','diet:vegan':'yes'}}]})
  assert.deepEqual(a.cuisine,['japanese','sushi','ramen'])
  assert.equal(a.veg,'vegan')
  assert.equal(b.veg,'vegetarian')
  assert.equal(b.cuisine,undefined)
  assert.equal(c.veg,undefined)
  assert.equal(c.cuisine,undefined)
  assert.equal(d.veg,'vegan')
  const get=async url=>({ok:true,json:async()=>url.includes('amenity=cafe')?[{osm_type:'node',osm_id:9,lat:'48.2',lon:'16.37',
    name:'Nomi',type:'cafe',extratags:{cuisine:'coffee_shop;cake','diet:vegetarian':'yes'}}]:[]})
  const [n]=await fetchNearby(loc,get,async()=>{})
  assert.deepEqual([n.cuisine,n.veg],[['coffee_shop','cake'],'vegetarian'])
  const s=initial()
  learnPlaces(s,[{tile:'t',rows:[a,n]}],now)
  assert.deepEqual(Object.values(s.venues).map(p=>[p.kind,p.cuisine,p.veg]),[['restaurant',['japanese','sushi','ramen'],'vegan'],['cafe',['coffee_shop','cake'],'vegetarian']])
})

test('A venue’s food group comes from its first cuisine, or its kind',()=>{
  const group=(cuisine,kind='restaurant')=>foodGroup({kind,...(cuisine?{cuisine:[cuisine]}:{})})
  assert.deepEqual(['japanese','indian','sushi'].map(c=>group(c)),['asian','asian','asian'])
  assert.equal(group('pizza'),'italian')
  assert.deepEqual([group('coffee_shop','cafe'),group('cake','cafe')],['coffee','coffee'])
  assert.deepEqual([group('regional'),group('austrian')],['austrian','austrian'])
  assert.equal(group('burger'),'other')
  assert.equal(group(null,'cafe'),'coffee')
  assert.equal(group(null,'restaurant'),'other')
  assert.equal(foodGroup({kind:'restaurant',cuisine:['burger','pizza']}),'other')
})

test('Food preferences are optional and only known groups and diets are accepted',()=>{
  const {run}=setup()
  for(const bad of [{food:['sushi']},{food:['asian','asian']},{food:'asian'},{diet:'keto'},{diet:null}])
    assert.throws(()=>run('A',{...person,name:'Ann',...bad}),Invalid)
  assert.deepEqual([run('A',{...person,name:'Ann'}).me.food,run('A').me.diet],[[],'any'])
  assert.deepEqual(run('A',{...person,name:'Ann',food:[]}).me.food,[])
  const me=run('A',{...person,name:'Ann',food:['other','asian'],diet:'vegan'}).me
  assert.deepEqual([me.food,me.diet],[['asian','other'],'vegan'])
})

test('A profile save without food preferences keeps them; an empty list means anything',()=>{
  const {run}=setup()
  run('A',{...person,name:'Ann',food:['italian'],diet:'vegetarian'})
  const kept=run('A',{...person,name:'Ann',look:[1,1,2,3,false,true]}).me
  assert.deepEqual([kept.food,kept.diet,kept.look[0]],[['italian'],'vegetarian',1])
  assert.deepEqual(run('A',{...person,name:'Ann',diet:'vegan'}).me.food,['italian'])
  const cleared=run('A',{...person,name:'Ann',food:[]}).me
  assert.deepEqual([cleared.food,cleared.diet],[[],'vegan'])
})

test('Places someone likes come first; with anything the order stays by walk',()=>{
  const {run}=setup()
  const names=r=>r.nearby.map(p=>p.name)
  assert.deepEqual(names(run('A',{...person,name:'Ann'})),['Burger Joint','Green Café','Pizzeria','Coffee Corner'])
  assert.deepEqual(names(run('B',{...person,name:'Bea',food:['italian']})),['Pizzeria','Burger Joint','Green Café','Coffee Corner'])
  assert.deepEqual(names(run('C',{...person,name:'Cleo',diet:'vegetarian'})),['Green Café','Coffee Corner','Burger Joint','Pizzeria'])
  assert.deepEqual(names(run('D',{...person,name:'Dana',diet:'vegan'})),['Green Café','Burger Joint','Pizzeria','Coffee Corner'])
  const near=run('A').nearby
  assert.deepEqual(near.map(p=>[p.cuisine,p.food,p.veg]),
    [['burger','other',undefined],[undefined,'coffee','vegan'],['pizza','italian',undefined],['coffee shop','coffee','vegetarian']])
  assert.ok(!('cuisine' in near[1]) && !('veg' in near[0]))
})

test('A search pairs with someone sharing food; nobody is left out for their preferences',()=>{
  const pairOf=(foods,block)=>{
    const {s,run}=setup()
    const ids=['B','C','A']
    for(const [k,id] of ids.entries()) run(id,{...person,name:id,food:foods[k],diet:id==='C'?'vegetarian':'any'})
    if(block) s.blocks.push('B/C')
    for(const id of ids) run(id,post)
    return run('A').plan
  }
  const shared=pairOf([['italian'],['asian'],['asian']],true)
  assert.equal(shared.status,'proposal')
  assert.deepEqual([shared.person.name,shared.person.food,shared.person.diet],['C',['asian'],'vegetarian'])
  const first=pairOf([[],[],[]],true)
  assert.equal(first.person.name,'B')
  assert.ok(!('diet' in first.person))
  const none=pairOf([['italian'],['austrian'],['asian']],true)
  assert.equal(none.status,'proposal')
  assert.equal(none.person.name,'B')
  const {s,run}=setup()
  run('A',{...person,name:'A',food:['asian']}); run('B',{...person,name:'B',food:['italian']})
  run('B',post); run('A',post)
  assert.equal(run('A').plan.person.name,'B')
  assert.equal(s.meals.find(m=>m.status==='proposal').host,'B','the earlier search hosts')
})

test('The data export holds the food preferences',()=>{
  const {s,run}=setup()
  run('A',{...person,name:'Ann',food:['coffee'],diet:'vegetarian'})
  const e=exportOf(s,'A',now)
  assert.deepEqual([e.profile.food,e.profile.diet],[['coffee'],'vegetarian'])
})
