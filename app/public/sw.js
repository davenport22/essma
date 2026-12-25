// Offline helper: the app opens without network and can be installed as an app.
// Network first, so updates show at once; the saved copy is only used when offline.
// The API is never cached. A new version takes over at once; app.js then reloads open pages when they are idle.
const cache='bissn-v19'
const shell=['./','style.css','ui.js','de.js','i18n.js','app.js','plate.svg','app-qr.svg','manifest.webmanifest','icon-192.png','icon-512.png','display.woff2']
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(shell)).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(caches.keys()
  .then(keys=>Promise.all(keys.filter(k=>(k.startsWith('same-table-')||k.startsWith('bissn-')) && k!==cache).map(k=>caches.delete(k)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url)
  if(e.request.method!=='GET' || url.origin!==location.origin || url.pathname.startsWith('/api')) return
  // Pages are stored without their query (/?error=… is the same page), so the cache does not grow per link.
  // Redirected answers are not stored: browsers refuse them for a page load (Pages redirects /index.html to /).
  const page=e.request.mode==='navigate',key=page?url.origin+url.pathname:e.request
  e.respondWith(fetch(e.request).then(res=>{
    if(res.ok && !res.redirected){const copy=res.clone();caches.open(cache).then(c=>c.put(key,copy))}
    return res
  }).catch(()=>caches.match(key).then(hit=>hit||(page?caches.match('./'):Response.error()))))
})
// Alerts from the server (push.mjs), also while the app is closed. A newer one about the same meal replaces the older.
self.addEventListener('push',e=>{
  let n={}
  try{n=e.data.json()}catch{}
  e.waitUntil(self.registration.showNotification(n.title||'Bissn',{body:n.body||'Auf an Bissn?',icon:'icon-192.png',
    ...(n.tag?{tag:n.tag,renotify:true}:{})}))
})
self.addEventListener('notificationclick',e=>{
  e.notification.close()
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(open=>open.length?open[0].focus():self.clients.openWindow('./')))
})
