// Refreshes schema.sql, the copy of the live database's structure (no rows) that the database tests run on.
// It comes from the newest nightly backup, so run it after a migration has been applied and backed up:
//   npm run test:db:refresh
// Needs `gh` signed in to an account that can read the private backup repo. Only the structure file is read.
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const here = new URL('.', import.meta.url)
const from = process.argv[2]
const dump = from
  ? readFileSync(from, 'utf8')
  : execFileSync('gh', ['api', '-H', 'Accept: application/vnd.github.raw', 'repos/Bharadhwaj18/db-dump/contents/db/schema.sql'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
if (/^(COPY|INSERT INTO) public\./m.test(dump)) throw new Error('That file has rows in it. Only the structure belongs here.')

const upTo = readdirSync(new URL('../migrations/', here)).filter(f => f.endsWith('.sql')).sort().at(-1).slice(0, 14)
// psql-only lines (\restrict and so on) mean nothing to other tools, and change every night.
const clean = dump.replace(/\r\n/g, '\n').replace(/^\\.*\n/gm, '').trim()
writeFileSync(new URL('schema.sql', here), `-- Copied from the live database by refresh-schema.mjs. Don't edit by hand.\n-- Includes migrations up to: ${upTo}\n\n${clean}\n`)
console.log(`schema.sql now matches the live database, up to migration ${upTo}.`)
