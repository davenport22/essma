import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

function load(language,saved){
  const ctx={navigator:{language},localStorage:{getItem:k=>k==='lang'?saved??null:null,setItem(){}},
    document:{body:null,addEventListener(){},documentElement:{},querySelector:()=>null}}
  ctx.globalThis=ctx
  for(const f of ['de.js','i18n.js'])runInNewContext(readFileSync(new URL('./public/'+f,import.meta.url),'utf8'),ctx)
  return ctx
}

test('German on German phones, English otherwise, and the saved choice wins',()=>{
  assert.equal(load('de-AT').LANG,'de')
  assert.equal(load('en-US').LANG,'en')
  assert.equal(load('de-AT','en').LANG,'en')
  assert.equal(load('en-GB','de').LANG,'de')
})

test('Fixed texts, texts with changing parts, and what stays as written',()=>{
  const {tr}=load('de-AT')
  assert.equal(tr('Find a table'),'Tisch finden')
  assert.equal(tr('  Profile '),'  Profil ')
  assert.equal(tr('~7 min walk'),'~7 Min. zu Fuß')
  assert.equal(tr('Your gender · Woman'),'Dein Geschlecht · Frau')
  assert.equal(tr('Free seat for lunch at Café Museum, today 12:15. Join me on Bissn:'),
    'Freier Platz auf a Mittagessen im Café Museum, heut um 12:15. Setz di dazu auf Bissn:')
  assert.equal(tr('Sign in again, then delete your account within 15 minutes.'),'Meld dich nochmal an und lösch dein Konto innerhalb von 15 Minuten.')
  assert.equal(tr('Meissl & Schadn'),'Meissl & Schadn')
  assert.equal(load('en-US').tr('Find a table'),'Find a table')
})

test('Every server message has a German version',()=>{
  const {DE,tr}=load('de-AT')
  for(const f of ['api.mjs','model.mjs'])
    for(const [,m] of readFileSync(new URL('./'+f,import.meta.url),'utf8').matchAll(/(?:new (?:Refused|Invalid)\(|check\([^,()]+,)'([^']+)'/g))
      assert.ok(Object.hasOwn(DE,m) || tr(m)!==m,`missing German for: ${m}`)
})
