/**
 * Studio building blocks (Dec 29): every base block adds cleanly to any activity (fresh keys, no stray references,
 * no logic issue), its rules behave on the real rule engine, the review block keeps SOR's stages, and an activity's
 * own settings are never overwritten. Run: npm run test:studio
 */
import type { ActivityDefinition, FieldDefinition } from '../src/domain'
import { evaluateFieldStates } from '../src/engine/rules'
import { checkLogic } from '../src/features/studio/logic'
import { addBlock, blockOf, savedBlockFields } from '../src/features/studio/blockKit'
import { FLOW_TEMPLATES } from '../src/features/studio/flowKit'
import { buildGraph } from '../src/features/studio/flowGraph'
import { BASE_BLOCKS, blockDefaults } from '../src/mock/baseBlocks'
import { ngPointsTracker, NG_TRACKER_DEFAULTS } from '../src/mock/fieldBlocks'
import { SEED_ACTIVITIES } from '../src/mock'
import { keyLockReason } from '../src/features/studio/keyRename'
import { parseSentence } from '../src/features/studio/sentenceParser'
import { readStatements, sentence } from '../src/features/studio/logic'

let failed = 0
const ok = (cond: unknown, msg: string) => { if (!cond) { failed++; console.error('  ✗', msg) } else console.log('  ✓', msg) }

const blank = (): ActivityDefinition => ({ id: 'draft-b', name: 'Blocks test', scope: 'Both', ownerPersona: 'PIC', fields: [], flow: { steps: [{ stepIndex: 0, role: 'Vendor', label: 'Vendor submits', allowedOutcomes: ['Submit'] }, { stepIndex: 1, role: 'PIC', label: 'PIC reviews', allowedOutcomes: ['Approve', 'Send back'] }] }, published: false })
const blockOfId = (id: string) => BASE_BLOCKS.find((b) => b.id === id)!
const keysOf = (fs: FieldDefinition[]) => new Set(fs.flatMap((f) => [f.key, ...(f.columns ?? []).map((c) => c.key)]))
/** Every field key a set of fields refers to ("key", "@key", "key.col", {key}). */
const refsIn = (fs: FieldDefinition[], universe: Set<string>) => { const s = JSON.stringify(fs.map((f) => ({ ...f, key: undefined }))); return [...universe].filter((k) => new RegExp(`["{@]${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=["}.]|-\\d)`).test(s)) }

console.log('Every base block, into a blank activity and into Part inspection (twice)')
const pi = SEED_ACTIVITIES.find((a) => a.id === 'pp-11')!
for (const b of BASE_BLOCKS) {
  for (const [name, host] of [['blank', blank()], ['Part inspection', structuredClone(pi)]] as const) {
    const first = b.build(host.fields, blockDefaults(b))
    const r1 = addBlock(host, first.fields, first.patch, null)
    const second = b.build(r1.def.fields, blockDefaults(b))
    const r2 = addBlock(r1.def, second.fields, second.patch, null)
    const all = r2.def.fields.map((f) => f.key)
    ok(new Set(all).size === all.length, `${b.label} → ${name}: no duplicate keys after adding it twice`)
    ok(first.fields.every((f) => !host.fields.some((h) => h.key === f.key)) && second.fields.every((f) => !first.fields.some((x) => x.key === f.key)), `${b.label} → ${name}: fresh keys each time`)
    const hostKeys = new Set(host.fields.map((f) => f.key))
    ok(refsIn(first.fields, hostKeys).length === 0, `${b.label} → ${name}: refers to none of the activity's own fields (${refsIn(first.fields, hostKeys).join(', ')})`)
    if (name === 'blank') {
      const issues = checkLogic(r1.def)
      ok(issues.length === 0, `${b.label}: no logic issue in a blank activity (${issues.map((i) => i.message ?? JSON.stringify(i)).join(' | ')})`)
    }
  }
}

console.log('Applicability: the reason shows and is required only when No')
{
  const b = blockOfId('applicability').build([], blockDefaults(blockOfId('applicability')))
  const [q, r] = b.fields
  const st = (v: string) => evaluateFieldStates(b.fields, { [q.key]: v }, {})[r.key]
  ok(st('N').visible && st('N').mandatory, 'No → reason shown and required')
  ok(!st('Y').visible, 'Yes → reason hidden')
  ok(q.mandatory === true && q.type === 'yesNo', 'the question is a required Yes / No')
}

console.log('Planned and actual date: delay reason and beyond-MRD reason')
{
  const blk = blockOfId('dates')
  const b = blk.build([], blockDefaults(blk))
  const [plan, actual, delay, mrdR] = b.fields
  const st = (v: Record<string, string>) => evaluateFieldStates(b.fields, v, { mrd: '2027-01-31' })
  ok(st({ [plan.key]: '2027-01-10', [actual.key]: '2027-01-15' })[delay.key].mandatory, 'done after the plan → delay reason required')
  ok(!st({ [plan.key]: '2027-01-10', [actual.key]: '2027-01-08' })[delay.key].visible, 'done on time → no delay reason')
  ok(!st({ [plan.key]: '2027-01-10' })[delay.key].visible, 'not done yet → no delay reason')
  ok(st({ [plan.key]: '2027-01-10', [actual.key]: '2027-02-05' })[mrdR.key].mandatory, 'done after the MRD → MRD reason required')
  ok(st({ [plan.key]: '2027-02-10' })[mrdR.key].mandatory, 'planned after the MRD (not done) → MRD reason required')
  ok(!st({ [plan.key]: '2027-01-10', [actual.key]: '2027-01-20' })[mrdR.key].visible, 'within the MRD → no MRD reason')
  ok(blk.build([], { ...blockDefaults(blk), mrd: false }).fields.length === 3, 'MRD reason left out when not asked for')
  ok(plan.label === 'Completion planned date' && actual.enteredBy === 'Vendor' && plan.enteredBy === 'PIC', 'names and owners from the answers')
}

console.log('Evidence upload and Deviation')
{
  const ev = blockOfId('evidence').build([], { ...blockDefaults(blockOfId('evidence')), required: false, label: 'Trial report' })
  ok(ev.fields[0].type === 'file' && ev.fields[0].mandatory === false && ev.fields[0].label === 'Trial report', 'file field, optional, named from the answers')
  const dv = blockOfId('deviation').build([], blockDefaults(blockOfId('deviation')))
  const [raised, edoc, appr] = dv.fields
  const st = (v: string) => evaluateFieldStates(dv.fields, { [raised.key]: v }, {})
  ok(st('Yes')[edoc.key].visible && st('Yes')[edoc.key].mandatory && st('Yes')[appr.key].visible, 'raised Yes → E-Doc shown and required, approval shown')
  ok(!st('No')[edoc.key].visible && !st('No')[appr.key].visible, 'raised No → both hidden')
  ok(dv.fields.every((f) => f.section === 'Deviation' && f.enteredBy === 'PIC'), 'in a Deviation section, recorded by the PIC')
}

console.log('Points with multi-level review: SOR’s stages, 1 to 3 levels')
{
  const blk = blockOfId('pointReview')
  const sor = SEED_ACTIVITIES.find((a) => a.id === 'pp-3')!.fields.find((f) => f.key === 'disagreed_points')!
  const three = blk.build([], blockDefaults(blk)).fields[0]
  ok(JSON.stringify(three.rowReview!.stages) === JSON.stringify(sor.rowReview!.stages), 'three levels: exactly SOR’s PIC → SIC → DPM stages')
  ok(three.rowReview!.wholeSet === true && !three.derivedRows && three.addRowsBy?.join() === 'Vendor', 'points move as a whole; the vendor adds the rows')
  const two = blk.build([], { ...blockDefaults(blk), levels: '2' }).fields[0]
  ok(two.rowReview!.stages.map((s) => s.role).join() === 'PIC,SIC' && !two.columns!.some((c) => c.key.startsWith('dpm_')), 'two levels: PIC, SIC; no DPM columns')
  const one = blk.build([], { ...blockDefaults(blk), levels: '1', classes: [] }).fields[0]
  ok(one.rowReview!.stages.length === 1 && !one.columns!.some((c) => /^(sic_|dpm_)|classification/.test(c.key)), 'one level, no classification: PIC only, and its columns only')
  ok(one.rowReview!.stages[0].columns.every((k) => one.columns!.some((c) => c.key === k)), 'every stage column exists in the table')
  const cols = new Set(one.columns!.map((c) => c.key))
  ok(one.columns!.every((c) => !c.showWhen || cols.has(c.showWhen.column)), 'no column shows on a column that was left out')
}

console.log('NG points tracker: the same block as the Classic Builder')
{
  const viaStudio = blockOfId('ngTracker').build([], blockDefaults(blockOfId('ngTracker')))
  const direct = ngPointsTracker([], NG_TRACKER_DEFAULTS)
  ok(JSON.stringify(viaStudio) === JSON.stringify(direct), 'identical fields and settings')
}

console.log('Adding never overwrites the activity, nor takes on a section’s rules')
{
  const host = blank()
  host.approveWhen = { left: { kind: 'const', value: 1 }, op: '=', right: { kind: 'const', value: 1 } }
  host.fields = [{ key: 'a', label: 'A', type: 'text', mandatory: false, enteredBy: 'Vendor', source: 'manual', validatedBy: null, showOnDashboard: false, section: 'S', rules: [{ when: { left: { kind: 'field', key: 'x' }, op: 'filled' }, action: 'show' }] }]
  const t = blockOfId('ngTracker').build(host.fields, blockDefaults(blockOfId('ngTracker')))
  const r = addBlock(host, t.fields, t.patch, 'a')
  ok(JSON.stringify(r.def.approveWhen) === JSON.stringify(host.approveWhen) && r.kept.includes('approveWhen'), 'the activity’s own approve rule is kept and reported')
  ok(!!r.def.sendBackWhen, 'a setting the activity did not have is brought in')
  ok(r.def.fields[1].key === t.fields[0].key, 'placed after the selected field')
  ok(t.fields.every((f) => JSON.stringify(r.def.fields.find((x) => x.key === f.key)) === JSON.stringify(f)), 'block fields unchanged (no section rule taken on)')
  let threw = false
  try { addBlock(r.def, t.fields, t.patch, null) } catch { threw = true }
  ok(threw, 'adding the same keys twice is refused')
}

console.log('Save as block → add elsewhere')
{
  const saved = blockOf(pi, 'ng_rows')
  ok(saved.some((f) => f.key === 'ng_rows') && saved.length > 5, `the points table with the fields that work it (${saved.length})`)
  const host = structuredClone(pi)
  const nf = savedBlockFields(host, saved)
  ok(nf.every((f) => f.key.startsWith('blk1_')) && !nf.some((f) => keysOf(host.fields).has(f.key)), 'fresh blk1_ keys, no clash with the activity')
  const own = new Set(saved.map((f) => f.key))
  ok(refsIn(nf, own).length === 0, 'no reference left to the old keys')
}

console.log('Journey templates')
{
  const four = FLOW_TEMPLATES.find((t) => t.id === 'vendor-pic-sic-dpm')!
  const steps = four.steps('PIC')
  ok(steps.map((s) => s.role).join() === 'Vendor,PIC,SIC,DPM' && steps.map((s) => s.stepIndex).join() === '0,1,2,3', 'Vendor, PIC, SIC, DPM in order')
  ok(steps.slice(1).every((s) => s.allowedOutcomes.includes('Approve') && s.allowedOutcomes.includes('Send back')), 'each reviewer approves or sends back')
}

console.log('Every block together, on an activity started from scratch')
{
  let d: ActivityDefinition = { id: 'draft-s', name: '', scope: 'Both', ownerPersona: 'PIC', fields: [], flow: { steps: [] }, published: false }
  for (const b of BASE_BLOCKS) { const x = b.build(d.fields, blockDefaults(b)); d = addBlock(d, x.fields, x.patch, null).def }
  let drew = true
  try { buildGraph(d) } catch { drew = false }
  ok(drew, 'the journey drawing still works before any step is added')
  const four = FLOW_TEMPLATES.find((t) => t.id === 'vendor-pic-sic-dpm')!
  const withFlow = { ...d, flow: { steps: four.steps() } }
  const issues = checkLogic(withFlow)
  ok(issues.length === 0, `all blocks + the 4-level journey: nothing to check (${issues.map((i) => i.message).join(' | ')})`)
  try { buildGraph(withFlow) } catch { drew = false }
  ok(drew, 'the journey drawing works with all blocks and the 4-level journey')
}

console.log('Saved names: only real references lock them')
{
  const tbl = (cols: string[]): FieldDefinition => ({ key: 't', label: 'T', type: 'table', enteredBy: 'Vendor', columns: cols.map((k) => ({ key: k, label: k, type: 'text', enteredBy: 'Vendor' })) } as FieldDefinition)
  const d0: ActivityDefinition = { id: 'x', name: 'X', description: '', scope: 'Both', ownerPersona: 'PIC', fields: [{ key: 'when', label: 'When', type: 'date', enteredBy: 'Vendor' } as FieldDefinition, tbl(['description', 'date'])], flow: { steps: [] }, published: false }
  ok(keyLockReason(d0, undefined, false, 't', 'description') === '', 'a new table’s “Description” column can be renamed (the activity’s own description setting is not a reference)')
  ok(keyLockReason(d0, undefined, false, 't', 'date') === '', 'a column saved as “date” can be renamed (a field of the kind “date” is not a reference)')
  const d1 = { ...d0, fields: [d0.fields[0], { ...d0.fields[1], columns: [...d0.fields[1].columns!, { key: 'late', label: 'Late', type: 'text', enteredBy: 'Vendor', showRule: { left: { kind: 'field', key: 'date' }, op: 'filled' } }] }] } as ActivityDefinition
  ok(keyLockReason(d1, undefined, false, 't', 'date') !== '', 'a column a rule refers to stays fixed')
  const d2 = { ...d0, fields: [{ ...d0.fields[0], rules: [{ action: 'show', when: { left: { kind: 'field', key: 't.date' }, op: 'filled' } }] }, d0.fields[1]] } as ActivityDefinition
  ok(keyLockReason(d2, undefined, false, 't', 'date') !== '', 'a column referred to as table.column stays fixed')
}

console.log('A typed “start the next round … and carry the open rows of … forward” sets up the carry-forward')
{
  const pi = SEED_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const st = readStatements(pi).find((x) => x.then.type === 'nextRound')!
  const x = sentence(st, pi)
  const bare = { ...pi, fields: pi.fields.map((f) => (f.nextRow ? { ...f, nextRow: undefined } : f)) } as ActivityDefinition
  const p: any = parseSentence(bare, `IF ${x.ifText}, THEN ${x.thenText}`)
  ok(p.ok && p.candidate.then.type === 'nextRound' && p.candidate.then.carry?.table === 'ng_rows', 'the carried table is the one named in the sentence')
  ok(p.ok && p.candidate.then.carry?.roundColumn === 'round' && p.candidate.then.carry?.fromColumn === 'carried', 'with its round and “carried” columns, as when picked in the rule')
}

console.log(failed ? `\n${failed} failed` : '\nall passed')
if (failed) process.exit(1)
