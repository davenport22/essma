// Web Push (R35): alerts on the phone while the app is closed. No package and no setup: the key
// pair (VAPID, RFC 8292) is made on first use and kept in the database; messages are encrypted for
// the one browser that subscribed (RFC 8291), so the push services cannot read them.
const enc=new TextEncoder()
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const bytes=s=>Uint8Array.from(atob(String(s).replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
const join=(...parts)=>{
  const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0))
  let i=0
  for(const p of parts) { out.set(p,i); i+=p.length }
  return out
}
const curve={name:'ECDH',namedCurve:'P-256'}

export async function newKeys() {
  const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
  return {public:b64(await crypto.subtle.exportKey('raw',pair.publicKey)),private:await crypto.subtle.exportKey('jwk',pair.privateKey)}
}

// Only the browsers' own push services: the server never calls an address a visitor made up.
const services=/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/
export function subscription(q) {
  try {
    const url=new URL(String(q.endpoint)), p256dh=String(q.keys.p256dh), auth=String(q.keys.auth)
    if(url.protocol!=='https:' || url.port || url.username || !services.test(url.hostname) || url.href.length>1000) return null
    const key=bytes(p256dh)
    if(key.length!==65 || key[0]!==4 || bytes(auth).length!==16) return null
    return {endpoint:url.href,p256dh,auth}
  } catch { return null }
}

async function hkdf(salt,secret,info,length) {
  const key=await crypto.subtle.importKey('raw',secret,'HKDF',false,['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},key,length*8))
}
// aes128gcm body for one subscription. salt and pair are only passed in by the RFC 8291 test.
export async function encrypt(text,{p256dh,auth},salt=crypto.getRandomValues(new Uint8Array(16)),pair) {
  pair??=await crypto.subtle.generateKey(curve,true,['deriveBits'])
  const theirs=bytes(p256dh), ours=new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey))
  const shared=await crypto.subtle.deriveBits({name:'ECDH',public:await crypto.subtle.importKey('raw',theirs,curve,false,[])},pair.privateKey,256)
  const secret=await hkdf(bytes(auth),shared,join(enc.encode('WebPush: info\0'),theirs,ours),32)
  const key=await crypto.subtle.importKey('raw',await hkdf(salt,secret,enc.encode('Content-Encoding: aes128gcm\0'),16),'AES-GCM',false,['encrypt'])
  const iv=await hkdf(salt,secret,enc.encode('Content-Encoding: nonce\0'),12)
  const sealed=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,join(enc.encode(text),new Uint8Array([2]))))
  // Header: salt, record size 4096, key length 65, our public key.
  return join(salt,new Uint8Array([0,0,16,0,65]),ours,sealed)
}
async function authorization(endpoint,keys,origin,now) {
  const part=x=>b64(enc.encode(JSON.stringify(x)))
  const claim=part({typ:'JWT',alg:'ES256'})+'.'+part({aud:new URL(endpoint).origin,exp:Math.floor(now/1000)+12*3600,sub:origin})
  const key=await crypto.subtle.importKey('jwk',keys.private,{name:'ECDSA',namedCurve:'P-256'},false,['sign'])
  return `vapid t=${claim}.${b64(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,enc.encode(claim)))}, k=${keys.public}`
}
// Sends one alert. False when the browser has unsubscribed and the row can go.
export async function send(sub,{title,body,tag,until},{keys,origin,now,post=fetch}) {
  const answer=await post(sub.endpoint,{method:'POST',signal:AbortSignal.timeout(10000),
    headers:{Authorization:await authorization(sub.endpoint,keys,origin,now),'Content-Encoding':'aes128gcm',
      'Content-Type':'application/octet-stream',Urgency:'high',TTL:String(Math.max(60,Math.round((until-now)/1000)))},
    body:await encrypt(JSON.stringify({title,body,tag}),sub)})
  if(answer.status===404 || answer.status===410) return false
  if(!answer.ok) throw Error(`${new URL(sub.endpoint).hostname} answered ${answer.status}`)
  return true
}

// Same texts and order as `messages` in public/ui.js and their German in public/de.js (a test compares them).
export const messages={
  en:["I'm here","Running 5 min late","Got a table inside","At the entrance","Waiting outside","Need to cancel"],
  de:['Bin da','Bin 5 Minuten später','Sitz schon drin','Beim Eingang','Wart draußen','Muss leider absagen']}
const homeZone='Europe/Vienna'
// What changed for other people between two meal states: [{to,en:{title,body},de:{title,body},tag,until}].
// actor made the change and sees it on screen, so gets no alert (null: nobody was looking).
export function news(before,after,actor) {
  const old=new Map(before.meals.map(m=>[m.id,m])), out=[]
  const name=id=>(after.users[id]||before.users[id])?.name||'?'
  for(const m of after.meals) {
    const was=old.get(m.id)
    // en and de: [title, body]
    const tell=(to,en,de)=>{
      const u=after.users[to]
      if(to!==actor && u && !u.closed) out.push({to,en:{title:en[0],body:en[1]},de:{title:de[0],body:de[1]},tag:m.id,until:m.end})
    }
    const other=id=>m.host===id?m.guest:m.host
    const where=to=>`${m.saved.name} · ${new Date(m.start).toLocaleTimeString('en-GB',{timeZone:after.users[to]?.tz||homeZone,hour:'2-digit',minute:'2-digit'})}`
    const cancelled=(to,by)=>tell(to,['Plan cancelled',`${name(by)} can’t make it.`],['Treffen abgesagt',`${name(by)} kann leider nicht.`])
    if(m.status==='proposal') {
      // The app picks the place, so both have something to answer at once.
      if(!was) for(const to of [m.host,m.guest]) tell(to,['A meal suggestion',`${name(other(to))} is free at the same time. Can you make it?`],
        ['Auf an Bissn?',`${name(other(to))} hat zur gleichen Zeit Zeit. Passt’s dir?`])
    } else if(m.status==='confirmed' && was?.status!=='confirmed') {
      if(m.sources) for(const to of [m.host,m.guest]) tell(to,['Table set',`${name(other(to))} · ${where(to)}`],['Passt, fix!',`${name(other(to))} · ${where(to)}`])
      else tell(m.host,[`${name(m.guest)} joined your table`,where(m.host)],[`${name(m.guest)} setzt sich zu dir`,where(m.host)])
    } else if(was?.status==='confirmed') {
      const last=m.messages.at(-1), prior=was.messages.at(-1)
      if(!m.guest) {
        if(actor===was.host) cancelled(was.guest,was.host)
        else tell(m.host,['Your guest cancelled',m.status==='open'?'Your seat is open again.':'Your plan has ended.'],
          ['Dein Gast hat abgesagt',m.status==='open'?'Dein Platz ist wieder frei.':'Das Treffen ist beendet.'])
      } else if(m.status==='cancelled') { cancelled(was.host,was.guest); cancelled(was.guest,was.host) }
      else if(m.status==='confirmed' && last && (last.at!==prior?.at || last.by!==prior.by || last.code!==prior.code))
        tell(other(last.by),[name(last.by),messages.en[last.code]],[name(last.by),messages.de[last.code]])
    }
  }
  return out
}
// People whose search is waiting again after someone else's step. Matching only runs for the person
// looking, so with the app closed they would never get a new suggestion: the server looks for them.
export function searching(before,after,actor) {
  const paired=new Set(before.meals.filter(m=>m.status==='paired').map(m=>m.id))
  return [...new Set(after.meals.filter(m=>m.status==='waiting' && m.host!==actor && paired.has(m.id)).map(m=>m.host))]
}
