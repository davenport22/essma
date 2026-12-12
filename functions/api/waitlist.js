export async function onRequest({request,env}) {
    const url = new URL(request.url)
    const reply = status => Response.json({saved: status === 200}, {status, headers: {'Cache-Control':'no-store'}})
    if (request.method !== 'POST') return reply(405)
    if (request.headers.get('Origin') !== url.origin) return reply(403)
    if (request.headers.get('Content-Type') !== 'application/json') return reply(415)
    if (Number(request.headers.get('Content-Length') ?? Infinity) > 1024) return reply(413)
    const data = await request.json().catch(() => null)
    const email = typeof data?.email === 'string' ? data.email.trim().toLowerCase() : ''
    if (data?.website || email.length > 254 || !/^[a-z0-9._%+'-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,63}$/.test(email)
        || email.startsWith('.') || email.includes('..') || email.includes('.@')
        || email.split('@')[1].split('.').some(s => s.length>63 || s.startsWith('-') || s.endsWith('-'))) return reply(400)
    try {
      const db=env.WAITLIST || env.DB
      await db.prepare('CREATE TABLE IF NOT EXISTS waitlist(email TEXT PRIMARY KEY, created_at TEXT DEFAULT CURRENT_TIMESTAMP)').run()
      const result = await db.prepare('INSERT INTO waitlist(email) VALUES (?) ON CONFLICT(email) DO NOTHING').bind(email).run()
      return reply(result.success ? 200 : 503)
    } catch { return reply(503) }
}
