// Language: German with a Viennese touch (default on German-language phones) or English.
// app.js renders English; this layer swaps every shown text for its German version (exact phrases in DE, phrases with
// changing parts in DE_PATTERNS). What has no entry stays English. Names, places and messages people type are never
// in the list, so they stay as written. The choice is kept on this device (Profile → Settings or the footer).
;(()=>{
const store=typeof localStorage==='object'?localStorage:{getItem(){},setItem(){}}
const saved=store.getItem('lang')
const lang=globalThis.LANG=saved==='de'||saved==='en'?saved:/^de\b/i.test(globalThis.navigator?.language||'')?'de':'en'
globalThis.setLang=l=>{store.setItem('lang',l||(lang==='de'?'en':'de'));location.reload()}
// The footer switch names the other language.
const label=()=>{const b=document.querySelector('.lang-switch');if(b)b.textContent=lang==='de'?'English':'Deutsch'}
document.body?label():document.addEventListener('DOMContentLoaded',label)
const DE=globalThis.DE||{}, DE_PATTERNS=globalThis.DE_PATTERNS||[]
const missed=globalThis.I18N_MISSED=new Set(), german=new Set(Object.values(DE))
const tr=globalThis.tr=s=>{
 if(lang!=='de' || typeof s!=='string')return s
 const m=s.match(/^(\s*)([\s\S]*?)(\s*)$/), key=m[2]
 if(!key)return s
 if(Object.hasOwn(DE,key))return m[1]+DE[key]+m[3]
 for(const [re,to] of DE_PATTERNS){if(re.test(key))return m[1]+key.replace(re,to)+m[3]}
 if(/[A-Za-z]{2}/.test(key) && !german.has(key))missed.add(key)
 return s
}
if(lang!=='de')return
document.documentElement.lang='de'
const done=new WeakMap(), attrs=['aria-label','placeholder','title','alt']
const skip=el=>el.closest?.('[translate=no],script,style,textarea,.mine,.theirs,[data-own]')
function text(node){
 if(done.get(node)===node.nodeValue)return
 const el=node.parentElement
 if(el && skip(el))return
 const next=tr(node.nodeValue)
 // An <option> without value sends its text: keep the English value the server expects.
 if(next!==node.nodeValue && el?.tagName==='OPTION' && !el.hasAttribute('value'))el.setAttribute('value',el.textContent.trim())
 if(next!==node.nodeValue)node.nodeValue=next
 done.set(node,node.nodeValue)
}
function element(el){
 if(skip(el))return
 for(const a of attrs){const v=el.getAttribute(a);if(v){const n=tr(v);if(n!==v)el.setAttribute(a,n)}}
}
function walk(root){
 if(root.nodeType===3)return text(root)
 if(root.nodeType!==1)return
 element(root)
 const w=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT)
 for(let n=w.nextNode();n;n=w.nextNode())n.nodeType===3?text(n):element(n)
}
const start=()=>{
 document.title=tr(document.title)
 walk(document.body)
 new MutationObserver(list=>{for(const m of list){
  if(m.type==='characterData')text(m.target)
  else if(m.type==='attributes')element(m.target)
  else m.addedNodes.forEach(walk)
 }}).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attrs})
}
document.body?start():document.addEventListener('DOMContentLoaded',start)
for(const f of ['alert','confirm']){const o=globalThis[f];if(o)globalThis[f]=m=>o.call(globalThis,tr(String(m)))}
const p=globalThis.prompt;if(p)globalThis.prompt=(m,v)=>p.call(globalThis,tr(String(m)),v)
})()
