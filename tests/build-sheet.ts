/**
 * Writes the build sheet of a shipped activity (default PP-11) to docs/<id>-build-sheet.md and checks that it lists
 * every setting the activity has. Run: npm run build-sheet [activity id]
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { SEED_ACTIVITIES } from '../src/mock'
import { SEED_MASTER_LISTS } from '../src/mock/ppRuleConfig'
import { buildSheet } from '../src/features/studio/buildSheet'

const id = process.argv[2] ?? 'pp-11'
const act = SEED_ACTIVITIES.find((a) => a.id === id)
if (!act) { console.error(`No shipped activity ${id}`); process.exit(1) }
const { markdown, listed, total } = buildSheet(act, {
  activityName: (x) => SEED_ACTIVITIES.find((a) => a.id === x)?.name ?? x,
  masterListName: (x) => SEED_MASTER_LISTS.find((m) => m.id === x)?.name ?? x
})
mkdirSync('docs', { recursive: true })
const file = `docs/${id.toUpperCase()}-build-sheet.md`
writeFileSync(file, markdown)
console.log(`${file}: ${markdown.split('\n').length} lines; settings listed ${listed}, settings in the activity ${total}`)
if (listed !== total) { console.error('MISMATCH: the sheet does not list exactly the activity’s settings'); process.exit(1) }
console.log('OK: every setting is listed')
