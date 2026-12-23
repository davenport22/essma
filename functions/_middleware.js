// The app moved from sametable.pages.dev to bissn.pages.dev (2026-12-23). Pages and links on the old address
// redirect (temporarily, 302, until an own domain exists) with path and ?ref= kept; /api keeps answering there so
// pages still open on the old address don't break.
export const moved=url=>{
  const u=new URL(url)
  if(u.hostname!=='sametable.pages.dev' || u.pathname.startsWith('/api')) return null
  u.hostname='bissn.pages.dev'
  return u.toString()
}
export async function onRequest({request,next}) {
  const to=moved(request.url)
  return to ? Response.redirect(to,302) : next()
}
