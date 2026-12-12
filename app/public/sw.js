// Offline helper: the app opens without network and can be installed as an app.
// Network first, so updates show at once; the saved copy is only used when offline.
// The API is never cached.
const cache='same-table-v5'
const shell=['./','index.html','style.css','ui.js','app.js','plate.svg','waitlist.svg','manifest.webmanifest','icon-192.png','icon-512.png']
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(shell)).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(caches.keys()
  .then(keys=>Promise.all(keys.filter(k=>k.startsWith('same-table-') && k!==cache).map(k=>caches.delete(k)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url)
  if(e.request.method!=='GET' || url.origin!==location.origin || url.pathname.startsWith('/api')) return
  e.respondWith(fetch(e.request).then(res=>{
    if(res.ok){const copy=res.clone();caches.open(cache).then(c=>c.put(e.request,copy))}
    return res
  }).catch(()=>caches.match(e.request).then(hit=>hit||caches.match('index.html'))))
})
