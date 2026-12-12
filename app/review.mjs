// Operator review for the local pilot (R29): list reports and hidden points, close an account.
//   node app/review.mjs              list people with reports or points
//   node app/review.mjs close <id>   close an account for good (first 8 characters of the id are enough)
import {DatabaseSync} from 'node:sqlite'
import {close} from './model.mjs'

const db=new DatabaseSync(process.env.DB || new URL('./meals.sqlite',import.meta.url))
db.exec('CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, body TEXT)')
const row=db.prepare('SELECT body FROM state WHERE id=1').get()
if(!row) { console.log('No data yet.'); process.exit() }
const s=JSON.parse(row.body)
s.points??=[]
const codes=['All good','Did not show up','Unwanted flirting','Something felt off']
const [command,target]=process.argv.slice(2)

if(command==='close') {
  const ids=Object.keys(s.users).filter(id=>target && id.startsWith(target))
  if(ids.length!==1) { console.error('Give one id from the list.'); process.exit(1) }
  db.exec('BEGIN IMMEDIATE')
  const fresh=JSON.parse(db.prepare('SELECT body FROM state WHERE id=1').get().body)
  close(fresh,ids[0],'operator')
  db.prepare('INSERT OR REPLACE INTO state VALUES(1,?)').run(JSON.stringify(fresh))
  db.exec('COMMIT')
  console.log(`Closed ${fresh.users[ids[0]].name} (${ids[0].slice(0,8)}).`)
} else {
  const month=Date.now()-30*24*3600000
  const flagged=Object.entries(s.users).map(([id,u])=>({id,u,
    reports:s.feedback.filter(f=>f.about===id && f.code>0),
    points:s.points.filter(p=>p.user===id && p.at>month)}))
    .filter(x=>x.reports.length || x.points.length)
  if(!flagged.length) console.log('Nothing to review.')
  for(const {id,u,reports,points} of flagged) {
    console.log(`\n${id.slice(0,8)}  ${u.name} · ${u.job}${u.closed?`  [closed: ${u.closed.why}]`:''}`)
    console.log(`  points in 30 days: ${points.length}/5 ${points.map(p=>p.why).join(', ')}`)
    for(const f of reports) console.log(`  report: ${codes[f.code]}${f.note?` · "${f.note}"`:''}`)
  }
}
