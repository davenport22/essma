// Operator review for the local database (R29). Online, use the review page: /review.html.
//   node app/review.mjs              list people with reports or hidden points
//   node app/review.mjs close <id>   close an account for good (first 8 characters of the id are enough)
import {DatabaseSync} from 'node:sqlite'
import {store,sqliteDb,reviewList,reviewState,closeAccount} from './api.mjs'

const st=store(sqliteDb(new DatabaseSync(process.env.DB || new URL('./meals.sqlite',import.meta.url))))
await st.init()
const [command,target]=process.argv.slice(2)
const people=reviewList(await reviewState(st))
if(command==='close') {
  const s=await reviewState(st)
  const ids=Object.keys(s.users).filter(id=>target && id.startsWith(target))
  if(ids.length!==1) { console.error('Give one id from the list.'); process.exit(1) }
  await closeAccount(st,ids[0])
  console.log(`Closed ${s.users[ids[0]].name} (${ids[0].slice(0,8)}).`)
} else {
  if(!people.length) console.log('Nothing to review.')
  for(const p of people) {
    console.log(`\n${p.id.slice(0,8)}  ${p.name} · ${p.job}${p.closed?`  [closed: ${p.closed.why}]`:''}`)
    console.log(`  points in 30 days: ${p.points.length}/5 ${p.points.map(x=>x.why).join(', ')}`)
    for(const r of p.reports) console.log(`  report: ${r.what}${r.note?` · "${r.note}"`:''}`)
  }
}
