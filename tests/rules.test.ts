/**
 * Rule-engine regression + scenario tests. Run: npm run test:rules
 * (bundles with rolldown, runs with node). No test framework needed.
 */
import assert from 'node:assert/strict'
import { PP_ACTIVITIES, ALL_BLUEPRINTS } from '../src/mock/ppActivities'
import {
  evaluateCalculatedFields, evaluateConditionalRules, evaluateValidationRules, evaluateAll, ruleExtra, legacyToRules,
  deviationRequired, detectNotifyChanges, fieldMissing, describeCondition, withMasterLists,
  canEditField, runScenario, normalizeReasonRemark,
  rowRuleFor, columnVisible, isRequired, cellEditable, fillAfterAcceptOpen, entryCellsOpen, deviationMissing
} from '../src/engine'
import { migrateStore, RULE_CONFIG_IDS, STORE_VERSION, reopenStuckInspection } from '../src/store/migrate'
import { buildDemoData } from '../src/mock/demoParts'
import { SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS, UNCONFIGURED } from '../src/mock'
import { APP_TODAY } from '../src/domain/today'
import { SEED_MASTER_LISTS } from '../src/mock/ppRuleConfig'
import { buildStage } from '../src/domain/stageMacro'
import type { ActivityDefinition } from '../src/domain'
import { buildVendorScores } from '../src/features/lessons/insights'
import { fieldVisibleToPersona } from '../src/features/scope'
import { SOR_ADHERENCE } from '../src/mock/sorAdherence'
import { SORA_SHOWCASE, SOR_CONF_SHOWCASE } from '../src/mock/sorAdherenceShowcase'
import { diffEntry, historyFor, foldSave } from '../src/engine/changeLog'
import { pulledTableRows, rowsFromCount as rowsFromCount2, evaluateValidationRules as evalRules2, evaluateAll as evalAll2, rowRuleFor as rowRule2, ruleExtra as ruleExtra2, columnVisible as colVis2 } from '../src/engine'
import { buildUsage } from '../src/mock/usage'

let pass = 0
let fail = 0
// Tests are queued and run in order; async tests are awaited (an un-awaited async test used to pass without running).
const queue: { name: string; fn: () => void | Promise<void> }[] = []
function t(name: string, fn: () => void | Promise<void>) {
  queue.push({ name, fn })
}
const section = (title: string) => queue.push({ name: `\n${title}`, fn: () => undefined })
const act = (id: string) => PP_ACTIVITIES.find((a) => a.id === id) as ActivityDefinition
const part: any = { department: 'A', partNo: 'X' }
const calc = (id: string, v: Record<string, any>, mrd?: string) => evaluateCalculatedFields(act(id), v, part, mrd, undefined, ruleExtra(act(id), undefined, { mrd, part }))

section('Regression: calculations moved from engine code to config')
t('pp-1 target date = MRD, cleared while MRD blank', () => {
  assert.equal(calc('pp-1', {}, '2026-12-01').target_date_msil_drawing, '2026-12-01')
  assert.equal('target_date_msil_drawing' in calc('pp-1', { target_date_msil_drawing: '2026-01-01' }, undefined), false)
})
t('pp-2 applicability from Tech / Process meeting status', () => {
  assert.equal(calc('pp-2', { tech_meeting_status: 'N', process_meeting: 'N' }).spec_meeting_applicability, 'Not applicable')
  assert.equal(calc('pp-2', { tech_meeting_status: 'Y', process_meeting: 'N' }).spec_meeting_applicability, 'Applicable')
  assert.equal(calc('pp-2', { process_meeting: 'Y' }).spec_meeting_applicability, 'Applicable')
  assert.equal(calc('pp-2', {}).spec_meeting_applicability, 'Data update pending')
  assert.equal(calc('pp-2', { tech_meeting_status: 'N' }).spec_meeting_applicability, 'Data update pending')
})
t('pp-10 accuracy', () => {
  assert.equal(calc('pp-10', { total_parameters: 12, ok_parameters: 11 }).accuracy, 91.7)
  assert.equal('accuracy' in calc('pp-10', { total_parameters: 0, ok_parameters: 0 }), false)
  assert.equal('accuracy' in calc('pp-10', { total_parameters: 10 }), false)
  assert.equal(calc('pp-10', { total_parameters: 10, ok_parameters: 0 }).accuracy, 0)
})
t('pp-11 correction beyond MRD', () => {
  const rows = [{ date: '2026-12-05' }]
  assert.equal(calc('pp-11', { ng_rows: rows }, '2026-12-01').correction_beyond_mrd, true)
  assert.equal(calc('pp-11', { ng_rows: rows }, undefined).correction_beyond_mrd, false)
  assert.equal(calc('pp-11', { ng_rows: [{ date: '2026-11-01' }] }, '2026-12-01').correction_beyond_mrd, false)
})
t('mpp-1 OTOP status: actual beyond MRD Non-OTOP, within MRD OTOP, plan beyond MRD Non-OTOP, else blank', () => {
  assert.equal(calc('mpp-1', {}, '2026-12-01').otop_status, undefined)
  assert.equal(calc('mpp-1', { otop_actual_end_date: '2026-11-01' }, '2026-12-01').otop_status, 'OTOP')
  assert.equal(calc('mpp-1', { otop_actual_end_date: '2026-12-09' }, '2026-12-01').otop_status, 'Non-OTOP')
  assert.equal(calc('mpp-1', { otop_planned_end_date: '2026-12-09' }, '2026-12-01').otop_status, 'Non-OTOP')
  assert.equal(calc('mpp-1', { otop_planned_end_date: '2026-12-09', otop_actual_end_date: '2026-11-20' }, '2026-12-01').otop_status, 'OTOP')
})
t('legacy ConditionalRule still hides / shows (pp-1 YES rule)', () => {
  const st = evaluateConditionalRules(act('pp-1').fields, { drawing_applicability: 'N' })
  assert.equal(st.spec_drawing_availability.visible, false)
  assert.equal(evaluateConditionalRules(act('pp-1').fields, { drawing_applicability: 'Y' }).spec_drawing_availability.visible, true)
  assert.equal(legacyToRules(act('pp-1').fields[1]).length, 1)
})
t('old sum validation rules unchanged (pp-10)', () => {
  const v = evaluateValidationRules(act('pp-10'), { total_parameters: 5, ok_parameters: 7 })
  assert.equal(v.length, 1)
})
t('no activity id / pp-9 field key hard-coded in engine, components, features or store', async () => {
  const fs = await import('node:fs')
  const path = await import('node:path')
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : /\.tsx?$/.test(d.name) ? [path.join(dir, d.name)] : []))
  const files = ['src/engine', 'src/components', 'src/features', 'src/store'].flatMap(walk).filter((f) => !f.replace(/\\/g, '/').endsWith('src/store/migrate.ts'))
  assert.ok(files.length > 50, `scanned only ${files.length} files`)
  const keys = pp9.fields.map((f) => f.key)
  const idPattern = /['"`](pp|mpp|sop)-\d+['"`]/
  const bad: string[] = []
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8')
    if (idPattern.test(src)) bad.push(`${f}: activity id`)
    for (const k of keys) if (new RegExp(`['"\`.]${k}\\b`).test(src)) bad.push(`${f}: ${k}`)
  }
  assert.deepEqual(bad, [])
})

section('pp-9 OT status (configuration only)')
const pp9 = act('pp-9')
const MRD = '2026-12-01'

/** Rows as an older migration left them (before v86 numbered the points and carried them into the next round). */
const pre86 = (rows: any[]) => rows.filter((r) => !r._carry).map(({ point_no, ...r }) => r)
const run = (v: Record<string, any>, today = '2026-11-30', groupState?: any, def: ActivityDefinition = pp9) =>
  evaluateAll(def, v, { mrd: MRD, today, part, groupState })
const base = { ot_planned_date: '2026-11-10' }
const fieldOf = (k: string) => pp9.fields.find((f) => f.key === k)!

t('stage status words: Pending / Started / Completed and Pending / Done', () => {
  assert.equal(run({}).values.tool_cutting_status, 'Pending')
  assert.equal(run({ tool_cutting_actual_start_date: '2026-10-01' }).values.tool_cutting_status, 'Started')
  assert.equal(run({ tool_cutting_actual_start_date: '2026-10-01', tool_cutting_actual_end_date: '2026-10-05' }).values.tool_cutting_status, 'Completed')
  assert.equal(run({}).values.tool_assembly_status, 'Pending')
  assert.equal(run({}).values.tool_trial_status, 'Pending')
  assert.equal(run({ tool_trial_actual_date: '2026-10-01' }).values.tool_trial_status, 'Done')
  assert.ok(!pp9.fields.some((f) => (f.options ?? []).includes('Not Started')))
})
t('stage status follows the actual dates only: start = Started, start + end = Completed, else Pending', () => {
  const st = (v: Record<string, any>) => run(v).values.tool_cutting_status
  assert.equal(st({ tool_cutting_actual_end_date: '2026-10-05' }), 'Pending') // end without start
  assert.equal(st({ tool_cutting_planned_start_date: '2026-10-10', tool_cutting_planned_end_date: '2026-10-01', tool_cutting_actual_start_date: '2026-10-02' }), 'Started') // planned dates never change it
  assert.equal(run({ tool_assembly_actual_start_date: '2026-10-01' }).values.tool_assembly_status, 'Started')
  assert.equal(run({ tool_assembly_actual_start_date: '2026-10-01', tool_assembly_actual_end_date: '2026-10-04' }).values.tool_assembly_status, 'Completed')
  assert.equal(run({ tool_trial_actual_date: '2026-10-03' }).values.tool_trial_status, 'Done')
  assert.equal(run({}).values.tool_trial_status, 'Pending')
  // a future actual is still blocked by the checks
  assert.ok(run({ tool_assembly_actual_start_date: '2026-12-20' }).violations.some((v) => v.message.includes('future')))
})
t('plan / actual validations (end ≥ start, end needs start, no future)', () => {
  assert.ok(run({ tool_cutting_planned_start_date: '2026-10-05', tool_cutting_planned_end_date: '2026-10-01' }).violations.length > 0)
  assert.ok(run({ tool_cutting_actual_end_date: '2026-10-01' }).violations.some((v) => v.message.includes('before')))
  assert.ok(run({ tool_cutting_actual_start_date: '2026-12-20' }).violations.some((v) => v.message.includes('future')))
})
t('stage delay remark: visible + mandatory when actual > planned', () => {
  const late = run({ tool_trial_planned_date: '2026-09-01', tool_trial_actual_date: '2026-10-01' })
  assert.equal(late.states.tool_trial_delay_remark.visible, true)
  assert.equal(late.states.tool_trial_delay_remark.mandatory, true)
  assert.equal(run({ tool_trial_planned_date: '2026-10-01', tool_trial_actual_date: '2026-10-01' }).states.tool_trial_delay_remark.visible, false)
  const cutLate = run({ tool_cutting_planned_start_date: '2026-09-01', tool_cutting_planned_end_date: '2026-09-10', tool_cutting_actual_start_date: '2026-09-01', tool_cutting_actual_end_date: '2026-09-12' })
  assert.equal(cutLate.states.tool_cutting_delay_remark.mandatory, true)
})
t('label: Tool Assembly Planned End Date', () => {
  assert.equal(fieldOf('tool_assembly_planned_end_date').label, 'Tool Assembly Planned End Date')
})
const otc = (row: Record<string, any>) => ({ ...base, ot_check: [row] })
t('OT check: the system status follows the actual vs MRD (a plan beyond MRD is Non-OT before an actual); blank until it can be decided', () => {
  assert.deepEqual(fieldOf('ot_status').options, ['OT', 'Non-OT'])
  assert.equal(fieldOf('ot_status').override, undefined, 'no override: the PIC changes the status in the row')
  assert.equal(run(base).values.ot_status ?? '', '')
  assert.equal(run(otc({ actual_date: '2026-11-20' })).values.ot_status, 'OT')
  assert.equal(run(otc({ actual_date: '2026-12-05' }), '2026-12-31').values.ot_status, 'Non-OT')
  assert.equal(run({ ot_planned_date: '2026-12-10' }).values.ot_status, 'Non-OT')
  assert.equal(run({ ot_planned_date: '2026-12-10', ot_check: [{ actual_date: '2026-11-28' }] }).values.ot_status, 'OT', 'the actual decides over the plan')
  assert.equal(run(otc({ actual_date: '2026-11-20' })).values.ot_check[0].system_status, 'OT')
})
t('MRD boundary is a setting: 0 = an actual on the MRD is OT, −1 = Non-OT', () => {
  assert.equal(run(otc({ actual_date: MRD })).values.ot_status, 'OT')
  const strict = { ...pp9, parameters: pp9.parameters!.map((p) => (p.key === 'ot_mrd_grace_days' ? { ...p, value: -1 } : p)) }
  assert.equal(run(otc({ actual_date: MRD }), '2026-12-02', undefined, strict).values.ot_status, 'Non-OT')
})
t('PIC status: only on a system OT (the PIC turns it Non-OT); the PIC\'s choice decides that round', () => {
  const pic = fieldOf('ot_check').columns!.find((c) => c.key === 'pic_status')!
  assert.equal(pic.enteredBy, 'PIC')
  assert.deepEqual(pic.options, ['OT', 'Non-OT'])
  assert.equal(pic.group, 'OT status')
  const rule = rowRule2(pp9, run(base).values, { mrd: MRD, today: '2026-11-30', part })
  assert.equal(rule(pic.showRule!, { system_status: 'OT' }), true)
  assert.equal(rule(pic.showRule!, { system_status: 'Non-OT' }), false, 'a system Non-OT cannot be turned OT')
  assert.equal(run(otc({ actual_date: '2026-11-20', pic_status: 'Non-OT' })).values.ot_status, 'Non-OT')
  assert.equal(run(otc({ actual_date: '2026-11-20', pic_status: 'OT' })).values.ot_status, 'OT')
})
t('delay reason (round 1): shown + mandatory for a slip within MRD (actual > plan, or plan > MRD − 60 as in the time plan), never with Non-OT', () => {
  const s = (v: Record<string, any>, today?: string) => run(v, today).states.ot_delay_reason
  assert.equal(s(otc({ actual_date: '2026-11-25' })).mandatory, true)
  assert.equal(s({ ot_planned_date: '2026-11-25' }, '2026-11-01').visible, true)
  assert.equal(s({ ot_planned_date: '2026-09-25', ot_check: [{ actual_date: '2026-09-20' }] }).visible, false, 'on plan, plan before the target')
  assert.equal(s(otc({ actual_date: '2026-11-25', pic_status: 'Non-OT' })).visible, false)
  assert.equal(s(otc({ actual_date: '2026-12-05' }), '2026-12-31').visible, false)
  const cols = fieldOf('ot_delay_reason').columns!.map((c) => c.key)
  assert.deepEqual(cols, ['reason', 'remark', 'action_plan'])
})
t('Non-OT reasons: reason, remark, action plan and target date per row; round and "raised by" by the system; PIC ✓ / ✕ per row', async () => {
  const { newRowFor } = await import('../src/engine')
  const f = fieldOf('non_ot_rows')
  assert.deepEqual(f.columns!.map((c) => c.key), ["round","point_no","carried","raised_by","reason","remark","pt_status","pt_first_due","pt_due","reclosing","reclose_comment","new_due","pt_plan","vendor_judgment","vendor_closure","closed_on","late_reason","revise","pic_judgment","plan_ok","plan_src","ot_overdue_row","decide_ok","action_plan","target_date","overdue_reason","pic_decision","pic_judged_on","pic_closure_comment","pic_remark"])
  assert.deepEqual(f.columns!.find((c) => c.key === 'pic_decision')!.options, ['Accept', 'Reject'])
  assert.equal(f.groupRowsBy, 'round')
  assert.equal(f.rowReview!.reviewerAddsRows, true)
  assert.equal(f.rowReview!.approveWhenClosed, false)
  const v = run({ ot_planned_date: '2026-12-10' }).values
  assert.deepEqual(newRowFor(f, 'Vendor', v), { round: 1, point_no: 1, raised_by: 'Vendor' })
  assert.deepEqual(newRowFor(f, 'PIC', v), { round: 1, point_no: 1, raised_by: 'PIC' })
  const st = run({ ot_planned_date: '2026-12-10' }).states.non_ot_rows
  assert.equal(st.visible && st.mandatory, true)
  assert.equal(pp9.groupReviews, undefined, 'no whole-section accept / reject')
})
t('OT rounds: every reason accepted → revised OT target date due on the round\'s latest target; Non-OT again → the next round; OT → closed', async () => {
  const { rowsToStart, sendBackDue, newRowFor } = await import('../src/engine')
  const extra = { ...ruleExtra2(pp9, {}), mrd: MRD, today: '2026-11-30' }
  const ev = (v: Record<string, any>) => run(v).values
  // PIC turns OT Non-OT and gives a reason → the form goes back to the vendor for the plan and target date.
  const r1 = { round: 1, raised_by: 'PIC', reason: 'Tool maturation delay', remark: 'Not ready at audit' }
  const v1 = ev({ ...otc({ actual_date: '2026-11-08', pic_status: 'Non-OT' }), non_ot_rows: [r1] })
  assert.equal(sendBackDue(pp9, v1, extra), true, 'step 1')
  assert.equal(rowsToStart(pp9, v1, extra).length, 0)
  const acc = (r: Record<string, any>) => ({ ...r, pic_decision: 'Accept', _stage: 1, _outcome: 'Accepted' })
  const v2 = ev({ ...v1, non_ot_rows: [acc({ ...r1, action_plan: 'Re-trial', target_date: '2026-11-26' }), acc({ round: 1, raised_by: 'Vendor', reason: 'Gauge', remark: 'x', action_plan: 'y', target_date: '2026-11-28' })] })
  assert.equal(sendBackDue(pp9, v2, extra), false, 'step 2')
  assert.deepEqual(rowsToStart(pp9, v2, extra).map((f) => f.key), ['reot'])
  assert.deepEqual(newRowFor(fieldOf('reot'), 'System', v2), { due_date: '2026-11-28' })
  // revised OT target date 1 turned Non-OT by the PIC → round 2 (no revised OT target date 2 until its reasons are accepted).
  const v3 = ev({ ...v2, reot: [{ due_date: '2026-11-28', actual_date: '2026-11-27', pic_status: 'Non-OT' }] })
  assert.equal(v3.current_round, 2)
  assert.equal(v3.ot_status, 'Non-OT')
  assert.equal(rowsToStart(pp9, v3, extra).length, 0)
  assert.equal(sendBackDue(pp9, v3, extra), true, 'round 2 needs reasons')
  // A revised OT target date not done yet counts as Non-OT; done within MRD and left by the PIC → OT, closed.
  assert.equal(ev({ ...v2, reot: [{ due_date: '2026-11-28' }] }).ot_status, 'Non-OT')
  const ok = ev({ ...v2, reot: [{ due_date: '2026-11-28', actual_date: '2026-11-27' }] })
  assert.equal(ok.ot_status, 'OT')
  assert.equal(ok.ot_case_status, 'Closed')
})
t('OT (client, Dec 9): rounds as OTOP — the next check opens when the vendor sends the plan; the vendor closes a carried reason before MSIL decides its plan; the closure is judged once the plan is accepted; OT only when every reason is accepted', async () => {
  const { rowsToStart, sendBackDue, newRowFor, carryRows, startReview, decideRow, isRowHeld, joinRows } = await import('../src/engine')
  const extra = { ...ruleExtra2(pp9, {}), mrd: MRD, today: '2026-11-20' }
  const calc = (v: Record<string, any>) => evaluateCalculatedFields(pp9, v, undefined, MRD, '2026-11-20', extra)
  const tbl = pp9.fields.find((f) => f.key === 'non_ot_rows')!
  const host = pp9.fields.find((f) => f.key === 'reot')!
  const pic = (r: any, d: string) => decideRow(tbl, r, 'PIC', { pic_decision: d, ...(d === 'Reject' ? { pic_remark: 'no' } : {}) }).row!
  const start = otc({ actual_date: '2026-11-08', pic_status: 'Non-OT' })
  const p = (n: number) => ({ round: 1, point_no: n, raised_by: 'Vendor', reason: 'Tool maturation delay', remark: 'x', action_plan: 'plan', target_date: '2026-11-26' })
  const s1 = calc(startReview(pp9, { ...start, non_ot_rows: [p(1), p(2)] }))
  assert.deepEqual(rowsToStart(pp9, s1, extra).map((f) => f.key), ['reot'], 'the next check opens once the plans are sent (no wait for the PIC)')
  const v2 = calc(carryRows(pp9, host, { ...s1, reot: [{ ...newRowFor(host, 'System', s1), actual_date: '2026-11-25' }] }, extra))
  const carried = v2.non_ot_rows.filter((r: any) => r.round === 2)
  assert.deepEqual(carried.map((r: any) => [r.point_no, r.carried]), [[1, 1], [2, 1]])
  assert.equal(v2.ot_status, 'Non-OT', 'open reasons keep it Non-OT')
  // The vendor closes point 1 before MSIL has decided its plan: the closure waits for the plan's acceptance.
  const s3 = calc(startReview(pp9, { ...v2, non_ot_rows: [...v2.non_ot_rows.slice(0, 2), { ...carried[0], vendor_judgment: 'Closed', vendor_closure: 'Done', closed_on: '2026-11-19' }, carried[1]] }))
  assert.equal(s3.non_ot_rows[2].pt_status, 'Closure awaiting MSIL · plan pending')
  assert.equal(isRowHeld(tbl.rowReview!, s3.non_ot_rows, s3.non_ot_rows[2]), true, 'closure waits for the plan decision')
  const acc = calc(joinRows(pp9, calc({ ...s3, non_ot_rows: [pic(s3.non_ot_rows[0], 'Accept'), pic(s3.non_ot_rows[1], 'Accept'), ...s3.non_ot_rows.slice(2)] }), extra))
  assert.equal(isRowHeld(tbl.rowReview!, acc.non_ot_rows, acc.non_ot_rows[2]), false, 'plan accepted: the closure can be judged')
  assert.equal(acc.non_ot_rows[3].pt_status, 'Due this week', 'point 2: due, the vendor closes it or revises its date')
  void sendBackDue
})
t('OTOP delay (client, Dec 8): only the actual dates make a delay (never the plan dates): an actual start after the planned end, or an actual end after it, within the MRD; given also while the form is with the PIC', () => {
  // Client, Dec 8: a late start and a late end each have their own delay table ("Delay in" filled by the system).
  const both = (v: any, today = '2026-10-15') => { const x = run(v, today, undefined, otop).states; return { start: x.otop_start_delay_reason, end: x.otop_delay_reason } }
  const st = (v: any, today = '2026-10-15') => { const b = both(v, today); return { visible: b.start.visible || b.end.visible, mandatory: !!(b.start.mandatory || b.end.mandatory) } }
  const plan = { otop_planned_start_date: '2026-09-02', otop_planned_end_date: '2026-09-10' }
  assert.equal(st(plan, '2026-09-20').visible, false, 'plan dates alone, even once passed: no delay')
  assert.equal(st({ otop_planned_start_date: '2026-10-01', otop_planned_end_date: '2026-11-04' }, '2026-09-20').visible, false, 'plan after the system target date: no delay')
  assert.equal(st({ ...plan, otop_actual_start_date: '2026-09-20' }, '2026-09-21').mandatory, true, 'actual start after the planned end')
  assert.equal(st({ ...plan, otop_actual_start_date: '2026-09-02', otop_actual_end_date: '2026-09-09' }, '2026-09-20').visible, false, 'done on time')
  assert.equal(st({ ...plan, otop_actual_start_date: '2026-09-03' }, '2026-09-05').mandatory, true, 'started after the planned start (client, Dec 8)')
  assert.equal(st({ ...plan, otop_actual_start_date: '2026-09-03', otop_actual_end_date: '2026-09-09' }, '2026-09-20').mandatory, true, 'started late, finished on time: still a delay reason')
  assert.equal(st({ ...plan, otop_actual_start_date: '2026-10-18', otop_actual_end_date: '2026-10-20' }).mandatory, true, 'late, within MRD')
  assert.deepEqual(Object.values(both({ ...plan, otop_actual_start_date: '2026-09-03', otop_actual_end_date: '2026-09-09' }, '2026-09-20')).map((x) => x.visible), [true, false], 'late start only: the start table')
  assert.deepEqual(Object.values(both({ ...plan, otop_actual_start_date: '2026-10-18', otop_actual_end_date: '2026-10-20' })).map((x) => x.mandatory), [true, true], 'both late: both tables')
  const dl = otop.fields.find((f) => f.key === 'otop_start_delay_reason')!.columns!.find((c) => c.key === 'delay_in')!
  assert.equal(dl.enteredBy, 'System')
  assert.equal(otop.fields.find((f) => f.key === 'otop_delay_reason')!.alwaysEditable, true)
})
t('OTOP (client, Dec 8): the next round opens when the vendor sends the plan; the closure is judged only after the plan is accepted; a rejected plan sets the closure aside (same round); overdue or a rejected closure → new plan, next round', async () => {
  const { rowsToStart, newRowFor, carryRows, startReview, decideRow, joinRows, isRowHeld } = await import('../src/engine')
  const isHeld = isRowHeld
  const def = SEED_ACTIVITIES.find((a) => a.id === 'mpp-1')!
  const today = '2026-11-20'
  const extra = { ...ruleExtra2(def, {}), mrd: MRD, today }
  const calc = (v: Record<string, any>, t = today) => evaluateCalculatedFields(def, v, undefined, MRD, t, { ...extra, today: t })
  const tbl = def.fields.find((f) => f.key === 'non_otop_reasons')!
  const host = def.fields.find((f) => f.key === 'otop_revised')!
  const rv = tbl.rowReview!
  const pic = (r: any, d: string) => decideRow(tbl, r, 'PIC', { pic_decision: d, ...(d === 'Reject' ? { pic_remark: 'no' } : {}) }).row!
  const join = (v: Record<string, any>, t = today) => calc(joinRows(def, v, { ...extra, today: t }), t)
  const p1 = { round: 1, point_no: 1, raised_by: 'Vendor', due_to_ecn: 'N', breakup: 'Tool Not Ready', nonotop_reason: ['Machine/Facility Delay'], detail: 'x', action_plan: 'rework die', revised_otop_date: '2026-11-26' }
  const start = { otop_check: [{ pic_status: 'Non-OTOP' }] }
  // 1. Sent, not decided yet: round 2 opens at once.
  const s1 = calc(startReview(def, { ...start, non_otop_reasons: [p1] }))
  assert.deepEqual(rowsToStart(def, s1, extra).map((f) => f.key), ['otop_revised'], 'no wait for the PIC')
  const v2 = join(carryRows(def, host, { ...s1, otop_revised: [newRowFor(host, 'System', s1)] }, extra))
  const copy = v2.non_otop_reasons[1]
  assert.deepEqual([copy.round, copy.carried, copy.pt_due], [2, 1, '2026-11-26'])
  // 2. Before the date the vendor can only close it; the closure waits for the plan's acceptance.
  const vj = tbl.columns!.find((c) => c.key === 'vendor_judgment')!
  assert.deepEqual(vj.options, ['Closed'], 'no "Not closed"')
  const s3 = calc(startReview(def, { ...v2, non_otop_reasons: [v2.non_otop_reasons[0], { ...copy, vendor_judgment: 'Closed', vendor_closure: 'done', closed_on: '2026-11-19' }] }))
  assert.equal(s3.non_otop_reasons[1].decide_ok, 'No')
  assert.equal(isRowHeld(rv, s3.non_otop_reasons, s3.non_otop_reasons[1]), true, 'closure waits for the plan decision')
  const acc = join({ ...s3, non_otop_reasons: [pic(s3.non_otop_reasons[0], 'Accept'), s3.non_otop_reasons[1]] })
  assert.equal(acc.non_otop_reasons[1].plan_ok, 'Accept')
  assert.equal(isRowHeld(rv, acc.non_otop_reasons, acc.non_otop_reasons[1]), false, 'plan accepted: the closure can be decided')
  assert.equal(s3.non_otop_reasons[1].pt_status, 'Closure awaiting MSIL · plan pending', 'the PIC sees the vendor closed it')
  assert.equal(acc.non_otop_reasons[1].pt_status, 'Closure awaiting MSIL')
  // The round's OTOP actual end is the system's: the latest "Closed on" of its points, once each is closed or moved on.
  assert.deepEqual([acc.otop_revised[0].actual_end, acc.otop_revised[0].round_done], ['2026-11-19', 'Yes'])
  assert.equal(def.fields.find((f) => f.key === 'otop_revised')!.columns!.find((c) => c.key === 'actual_end')!.enteredBy, 'System')
  const closed = calc({ ...acc, non_otop_reasons: [acc.non_otop_reasons[0], pic(acc.non_otop_reasons[1], 'Accept')] })
  assert.equal(closed.non_otop_reasons[1].pic_judgment, 'Accept', 'point closed')
  assert.equal(closed.non_otop_reasons[1].pt_status, 'Closed on time')
  // 3. Plan rejected after the vendor closed: the closure is set aside, the point stays in round 1.
  const rej = join({ ...s3, non_otop_reasons: [pic(s3.non_otop_reasons[0], 'Reject'), s3.non_otop_reasons[1]] })
  assert.deepEqual(rej.non_otop_reasons.map((r: any) => r.round), [1], 'copy (and its closure) set aside')
  assert.match(JSON.stringify(rej.non_otop_reasons[0]._log), /closure given in the next round is set aside/)
  // 4. Date passed without closure: overdue → reason for delay + new plan and date; no closure button.
  const late = calc(v2, '2026-11-28')
  const row = late.non_otop_reasons[1]
  const rule = rowRule2(def, late, { mrd: MRD, today: '2026-11-28', part })
  const col = (k: string) => tbl.columns!.find((c) => c.key === k)!
  assert.equal(row.otop_overdue_row, 'Yes')
  // Client, Dec 9: overdue asks nothing by itself — the vendor marks it closed or uses Revise date (tagged Timeline passed).
  assert.deepEqual([rule(col('action_plan').requiredRule!, row), rule(col('overdue_reason').requiredRule!, row), rule(col('vendor_judgment').showRule!, row)], [false, false, true])
  const rev = { ...row, revise: 'Revise timeline' }
  assert.deepEqual([rule(col('action_plan').requiredRule!, rev), rule(col('overdue_reason').requiredRule!, rev)], [true, true])
  assert.deepEqual(col('overdue_reason').tags!.filter((tg) => rule(tg.when, rev)).map((tg) => tg.label), ['Timeline passed'])
  // Client, Dec 8: or the vendor closes it late — no new plan then, the reason it was closed late instead; status still Overdue until then.
  assert.equal(row.pt_status, 'Overdue')
  const lateClosed = calc({ ...late, non_otop_reasons: [late.non_otop_reasons[0], { ...row, vendor_judgment: 'Closed', vendor_closure: 'done', closed_on: '2026-11-27' }] }, '2026-11-28')
  const lr = lateClosed.non_otop_reasons[1]
  const rule2 = rowRule2(def, lateClosed, { mrd: MRD, today: '2026-11-28', part })
  assert.deepEqual([lr.otop_overdue_row ?? '', rule2(col('action_plan').requiredRule!, lr), rule2(col('overdue_reason').requiredRule!, lr), rule2(col('late_reason').requiredRule!, lr)], ['', false, false, true])
  assert.equal(lr.pt_status, 'Closure awaiting MSIL · plan pending')
  const roundDelay = host.columns!.find((c) => c.key === 'reason')!
  assert.equal(rule(roundDelay.showRule!, late.otop_revised[0]), false, 'overdue is asked on the point only, not again as a round delay (no actual yet)')
  // 5. Client, Dec 23 (as Part inspection): closure kept open → the vendor gives a new plan (vendor comment) and a New
  // target date on that row (no Mark closed there); MSIL reviews that plan; the point is closed in the next round.
  const cr = calc({ ...acc, non_otop_reasons: [acc.non_otop_reasons[0], pic(acc.non_otop_reasons[1], 'Reject')] }).non_otop_reasons[1]
  assert.deepEqual([cr.pic_judgment ?? '', cr.vendor_judgment ?? '', cr.reclosing, cr._stage, cr.pt_status], ['', '', 'Yes', -1, 'Closure rejected'])
  const rule5 = rowRule2(def, { ...acc, non_otop_reasons: [acc.non_otop_reasons[0], cr] }, { mrd: MRD, today, part })
  assert.deepEqual([rule5(col('action_plan').requiredRule!, cr), rule5(col('revised_otop_date').requiredRule!, cr), rule5(col('vendor_judgment').showRule!, cr), rule5(col('revised_otop_date').altLabel!.when, cr)], [true, true, false, true])
  const again = { ...cr, action_plan: 'second cavity to be reworked', revised_otop_date: '2026-11-30' }
  const s5 = calc(startReview(def, { ...acc, non_otop_reasons: [acc.non_otop_reasons[0], again] }))
  const r5 = s5.non_otop_reasons[1]
  assert.equal(r5._stage, 0, 'with MSIL: the new plan')
  assert.deepEqual(rowsToStart(def, s5, extra).map((f) => f.key), ['otop_revised'], 'the next round opens for it')
  const ok5 = pic(r5, 'Accept')
  assert.deepEqual([ok5.pic_judgment ?? '', ok5.vendor_judgment ?? ''], ['', ''], 'accepting the plan does not close the point')
  const v6 = join(carryRows(def, host, { ...s5, non_otop_reasons: [s5.non_otop_reasons[0], ok5], otop_revised: [...s5.otop_revised, newRowFor(host, 'System', s5)] }, extra))
  const r3 = v6.non_otop_reasons.filter((r: any) => r.round === 3)
  assert.deepEqual(r3.map((r: any) => [r.point_no, r.carried, r.pt_due, r.plan_ok, r.pt_plan]), [[1, 2, '2026-11-30', 'Accept', 'second cavity to be reworked']], 'round 3: its new date and plan')
  // The PIC accepts a plan on screen: its closure in the next round can be decided in the same go.
  const { syncCarried } = await import('../src/engine')
  const onScreen = calc(syncCarried(def, { ...s3, non_otop_reasons: [{ ...s3.non_otop_reasons[0], pic_decision: 'Accept' }, s3.non_otop_reasons[1]] }))
  assert.equal(isHeld(rv, onScreen.non_otop_reasons, onScreen.non_otop_reasons[1]), false)
  // Names: one decision column, labelled for what it decides.
  const pd = col('pic_decision')
  // Client, Dec 8: two named decisions; stored Accept / Reject, shown as Closed / Open and Accept / Send back.
  assert.deepEqual([pd.label, pd.altLabel!.label], ['PIC review of Point Closure', 'PIC review of Action Plan'])
  assert.deepEqual([pd.optionLabels, pd.altLabel!.optionLabels], [{ Accept: 'Closed', Reject: 'Open' }, { Accept: 'Accept', Reject: 'Send back' }])
  assert.deepEqual(pd.options, ['Accept', 'Reject'], 'stored values unchanged')
  // OTOP check: the status from the vendor's dates is shown as "Vendor"; the PIC's reverification date beside the PIC's status, required with it.
  const chk = def.fields.find((f) => f.key === 'otop_check')!.columns!
  assert.equal(chk.find((c) => c.key === 'system_status')!.label, 'Vendor')
  const rd = chk.find((c) => c.key === 'pic_reverify_date')!
  assert.deepEqual([rd.label, rd.enteredBy, chk.indexOf(rd) - chk.findIndex((c) => c.key === 'pic_status')], ['MSIL Verification Date', 'PIC', 1])
  // The carried point shows the action plan it is closed against, next to the vendor's judgment.
  assert.equal(v2.non_otop_reasons[1].pt_plan, 'rework die')
  const cols = tbl.columns!.map((c) => c.key)
  assert.equal(cols.indexOf('vendor_judgment') - cols.indexOf('pt_plan'), 1)
  // MSIL declaring Non-OTOP against the vendor's status must add its reason.
  const { validateSave } = await import('../src/engine')
  const ex = { ...extra, part }
  const decl = (rows: any[]) => validateSave(def, { values: {}, validationState: 'Submitted' } as any, { otop_planned_start_date: '2026-09-01', otop_planned_end_date: '2026-10-01', otop_check: [{ pic_status: 'Non-OTOP', pic_reverify_date: '2026-11-20' }], non_otop_reasons: rows }, part as any, ex, { persona: 'PIC' }).issues.map((i) => i.ruleId)
  assert.ok(decl([]).includes('otop-pic-nonotop-reason'))
  assert.ok(!decl([{ round: 1, point_no: 1, raised_by: 'PIC', breakup: 'Process Not Ready', detail: 'x' }]).includes('otop-pic-nonotop-reason'))
})
t('OT rounds: an actual beyond MRD stays Non-OT, but its reasons still go round; closed once MSIL closes them all and the deviation is entered', async () => {
  const { rowsToStart } = await import('../src/engine')
  const extra = { ...ruleExtra2(pp9, {}), mrd: MRD, today: '2026-12-31' }
  const r1 = { round: 1, point_no: 1, raised_by: 'Vendor', reason: 'r', remark: 'x', action_plan: 'y', target_date: '2026-12-20', pic_decision: 'Accept', _stage: 1, _outcome: 'Accepted' }
  const v = run({ ...otc({ actual_date: '2026-12-05' }), non_ot_rows: [r1], deviation_raised: 'Yes', e_doc_number: 'ED-1', deviation_approval_status: 'Approved' }, '2026-12-31')
  assert.deepEqual(rowsToStart(pp9, v.values, extra).map((f) => f.key), ['reot'], 'the reasons go to the next check')
  assert.equal(v.values.ot_case_status, 'Open', 'not closed before MSIL closes the reasons')
  const c2 = { ...r1, round: 2, carried: 1, vendor_closure: 'done', vendor_judgment: 'Closed', pic_judgment: 'Accept' }
  assert.equal(run({ ...v.values, reot: [{ due_date: '2026-12-20' }], non_ot_rows: [r1, c2] }, '2026-12-31').values.ot_case_status, 'Open', 'the revised OT is not done yet (needed to close its round)')
  const v2 = run({ ...v.values, reot: [{ due_date: '2026-12-20', actual_date: '2026-12-10' }], non_ot_rows: [r1, c2] }, '2026-12-31')
  assert.equal(v2.values.actual_ot_date, '2026-12-10', 'the revised OT, still beyond MRD')
  assert.equal(v2.values.ot_status, 'Non-OT')
  assert.equal(v2.values.ot_case_status, 'Closed')
  assert.equal(run({ ...v2.values, non_ot_rows: [r1, { ...c2, pic_judgment: 'Reject' }] }, '2026-12-31').values.ot_case_status, 'Open', 'a reason not closed keeps it open')
})
t('revised OT target date: done after its due date (still within MRD) asks for a delay reason and remark on that row', () => {
  const v = run(base).values
  const rule = rowRule2(pp9, v, { mrd: MRD, today: '2026-11-30', part })
  const reason = fieldOf('reot').columns!.find((c) => c.key === 'reason')!
  assert.equal(rule(reason.showRule!, { due_date: '2026-11-20', actual_date: '2026-11-25' }), true)
  assert.equal(rule(reason.showRule!, { due_date: '2026-11-20', actual_date: '2026-11-19' }), false)
  assert.equal(rule(reason.showRule!, { due_date: '2026-11-20' }), true, 'not done, past the due date')
  assert.equal(rule(reason.showRule!, { due_date: '2026-11-20', actual_date: '2026-12-05' }), false, 'beyond MRD is Non-OT, not a delay')
  assert.equal(rule(reason.requiredRule!, { due_date: '2026-11-20', actual_date: '2026-11-25' }), true)
})
t('MSIL tool go-ahead: applicability shown; date and optional remark only when Yes', () => {
  const f = fieldOf('applicability_of_msil_tool_go_ahead')
  assert.equal(f.label, 'MSIL tool go-ahead applicability')
  assert.ok(!f.hiddenFromForm)
  const no = run({ applicability_of_msil_tool_go_ahead: 'N' }).states
  assert.equal(no.applicability_of_msil_tool_go_ahead.visible, true)
  assert.equal(no.msil_tool_go_ahead_date.visible || no.tool_go_ahead_remark.visible, false)
  const yes = run({ applicability_of_msil_tool_go_ahead: 'Y' }).states
  assert.equal(yes.msil_tool_go_ahead_date.visible && yes.tool_go_ahead_remark.visible, true)
  assert.equal(yes.tool_go_ahead_remark.mandatory, false)
  assert.equal(canEditField(fieldOf('tool_go_ahead_remark'), 'Vendor', undefined, yes.tool_go_ahead_remark), true)
})
t('deviation: E-Doc + approval status (both entered by the PIC) only for Non-OT beyond MRD; no approval chain for pp-9', () => {
  assert.equal(run({ ...base, ot_check: [{ actual_date: '2026-11-20' }] }).deviation, false)
  const asked = run({ ...base, ot_check: [{ actual_date: '2026-12-05' }] }, '2026-12-31')
  assert.equal(asked.states.deviation_raised.mandatory, true, '"Deviation raised" is asked first')
  assert.equal(asked.states.e_doc_number.visible, false)
  assert.deepEqual(fieldOf('deviation_raised').options, ['Yes', 'No', 'Not applicable'])
  const r = run({ ...base, ot_check: [{ actual_date: '2026-12-05' }], deviation_raised: 'Yes' }, '2026-12-31')
  assert.equal(r.deviation, true)
  assert.equal(r.states.e_doc_number.visible, true)
  assert.equal(r.states.e_doc_number.mandatory, true)
  assert.equal(r.states.deviation_approval_status.visible, true)
  assert.deepEqual(fieldOf('deviation_approval_status').options, ['Approved', 'Pending', 'Rejected'])
  assert.equal(pp9.deviation!.fetchStatus, false)
  assert.equal(pp9.deviation!.manualStatus, true)
  assert.equal(fieldOf('deviation_approval_status').enteredBy, 'PIC')
  assert.equal(fieldOf('deviation_approval_status').source, 'manual')
  assert.equal(pp9.deviation!.approvalChain, false)
  assert.equal(pp9.deviation!.enteredBy, 'PIC')
  assert.equal(fieldOf('e_doc_number').searchable, true)
  // sop-1 asks "Deviation raised" first; Yes shows the approval status
  const sop = act('sop-1')
  const st = evaluateAll(sop, { actual_otop_date: '2026-12-09', [sop.deviation!.raisedField!]: 'Yes' }, { mrd: MRD, today: '2026-12-31', part }).states
  assert.equal(st[sop.deviation!.statusField!]?.visible, true)
})
t('generic "Reason for delay" pop-up is off only where the activity has its own delay-reason field', () => {
  assert.equal(pp9.delayPopup, false)
  assert.equal(PP_ACTIVITIES.filter((a) => a.delayPopup === false).map((a) => a.id).sort().join(), 'mpp-1,mpp-7,pp-11,pp-9,sop-9')
})
t('master lists: Delay reasons (7) and Non-OT reasons (8) as in the field sheet', () => {
  const d = SEED_MASTER_LISTS.find((l) => l.id === 'delay-reasons')!
  const n = SEED_MASTER_LISTS.find((l) => l.id === 'non-ot-reasons')!
  assert.equal(d.items.length, 7)
  assert.ok(!d.items.includes('OT plan date > system defined target date'))
  assert.equal(n.items.length, 8)
  assert.ok(n.items.includes('OT plan date > system defined target date'))
  assert.ok(d.items.every((x) => n.items.includes(x)))
  assert.ok(!n.placeholder)
})
t('every saved scenario passes (the Builder runs the same runner)', () => {
  assert.ok((pp9.testScenarios ?? []).length >= 8)
  for (const sc of pp9.testScenarios!) {
    const r = runScenario(pp9, sc, { part })
    assert.ok(r.pass, `${sc.name}: ${r.failures.join('; ')}`)
  }
})
t('an Admin-built copy of the flow (other id, nothing else) behaves the same: no id dependency', () => {
  const copy = JSON.parse(JSON.stringify({ ...pp9, id: 'admin-built-ot' })) as ActivityDefinition
  for (const sc of copy.testScenarios!) assert.ok(runScenario(copy, sc, { part }).pass, sc.name)
})

section('Data, migration and sample data')
t('plain text reason + remark is read safely (never one key per character)', () => {
  const items = SEED_MASTER_LISTS.find((l) => l.id === 'delay-reasons')!.items
  assert.deepEqual(normalizeReasonRemark('Tool maturation delay', items), { reason: 'Tool maturation delay' })
  assert.deepEqual(normalizeReasonRemark('Supplier late', items), { remark: 'Supplier late' })
  assert.deepEqual(normalizeReasonRemark({ 0: 'L', 1: 'a', 2: 't', 3: 'e' }, items), { remark: 'Late' })
  assert.deepEqual(normalizeReasonRemark({ reason: 'ECN case', remark: 'x' }), { reason: 'ECN case', remark: 'x' })
  assert.ok(fieldMissing({ ...fieldOf('ot_delay_reason'), type: 'reasonRemark', reasonRemark: { listId: 'delay-reasons', remark: 'always' } }, 'Supplier late')!.includes('reason'))
})
t('STORE_VERSION migration: new pp-9 definition, strings → reason+remark, old status words, lists replaced', () => {
  assert.equal(STORE_VERSION, 226)
  const oldPp9 = { ...pp9, delayPopup: undefined, fields: pp9.fields.map((f) => (f.key === 'tool_cutting_status' ? { ...f, options: ['Not Started', 'Started', 'Completed'] } : f)) }
  const persisted = {
    activities: [oldPp9],
    entries: [{ id: 'e1', templateRowId: 'r', activityId: 'pp-9', partNo: 'X', validationState: 'Draft', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'Vendor',
      values: { ot_delay_reason: 'Supplier late', non_ot_reason_system: { 0: 'O', 1: 'k' }, tool_cutting_status: 'Not Started', ot_status: 'Pending', ot_status__override: 'OT' } },
      { id: 'e2', templateRowId: 'r', activityId: 'pp-9', partNo: 'Y', validationState: 'Draft', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'PIC',
      values: { ot_delay_reason: { reason: 'ECN case', remark: 'ECN 9' }, pic_non_ot_reason: 'Tool maturation delay', pic_non_ot_remark: 'Not ready', ot_status__override: 'Non-OT' } }],
    masterLists: [
      { id: 'delay-reasons', name: 'Delay reasons', items: ['ECN case', 'Tool maker selection delay', 'Tool go-ahead delay (MSIL)', 'Tool go-ahead delay (Vendor)', 'Design finalization delay (Vendor internal)', 'Tool maturation delay', 'OT plan date > system defined target date', 'Others'] },
      { id: 'non-ot-reasons', name: 'Non-OT reasons', items: ['Tool not ready', 'Process not ready', 'Design change (ECN)', 'Tool go-ahead delay (MSIL)', 'Tool maker delay', 'Others'], placeholder: true },
      { id: 'custom', name: 'Admin list', items: ['A'] }
    ]
  }
  const out = migrateStore(persisted, 48, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  const a = out.activities.find((x: any) => x.id === 'pp-9')
  assert.equal(a.delayPopup, false) // the seed definition replaced the stored one
  const v = out.entries[0].values
  assert.deepEqual(v.ot_delay_reason, [{ remark: 'Supplier late' }])
  assert.deepEqual(pre86(v.non_ot_rows), [{ round: 1, raised_by: 'Vendor', remark: 'Ok' }])
  assert.equal(v.tool_cutting_status, 'Pending')
  const v2 = out.entries[1].values
  assert.deepEqual(v2.ot_delay_reason, [{ reason: 'ECN case', remark: 'ECN 9' }])
  assert.deepEqual(pre86(v2.non_ot_rows), [{ round: 1, raised_by: 'PIC', reason: 'Tool maturation delay', remark: 'Not ready' }])
  assert.deepEqual(v2.ot_check, [{ pic_status: 'Non-OT' }])
  assert.equal('pic_non_ot_reason' in v2 || 'pic_non_ot_remark' in v2, false)
  // running it again changes nothing more
  assert.deepEqual(migrateStore(out, 51, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS }).entries.map((e: any) => e.values), out.entries.map((e: any) => e.values))
  assert.equal('ot_status' in v, false)
  assert.equal('ot_status__override' in v, false)
  assert.equal(out.masterLists.find((l: any) => l.id === 'delay-reasons').items.length, 7)
  assert.equal(out.masterLists.find((l: any) => l.id === 'non-ot-reasons').items.length, 8)
  assert.deepEqual(out.masterLists.find((l: any) => l.id === 'custom').items, ['A'])
  // an Admin-edited list is kept
  const edited = migrateStore({ ...persisted, masterLists: [{ id: 'delay-reasons', name: 'Delay reasons', items: ['Mine'] }] }, 48, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  assert.deepEqual(edited.masterLists.find((l: any) => l.id === 'delay-reasons').items, ['Mine'])
})
t('sample data is consistent: no actual end without start, no future actuals, planned end ≥ planned start', () => {
  const d = buildDemoData(SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS)
  const ots = d.entries.filter((e) => e.activityId === 'pp-9')
  assert.ok(ots.length > 0)
  for (const e of ots) {
    const v = e.values
    for (const s of ['tool_cutting', 'tool_assembly']) {
      if (v[`${s}_actual_end_date`]) assert.ok(v[`${s}_actual_start_date`], `${e.partNo} ${s} end without start`)
      if (v[`${s}_actual_end_date`] && v[`${s}_actual_start_date`]) assert.ok(v[`${s}_actual_end_date`] >= v[`${s}_actual_start_date`])
      if (v[`${s}_planned_end_date`] && v[`${s}_planned_start_date`]) assert.ok(v[`${s}_planned_end_date`] >= v[`${s}_planned_start_date`])
      for (const k of [`${s}_actual_start_date`, `${s}_actual_end_date`]) if (v[k]) assert.ok(v[k] <= APP_TODAY, `${e.partNo} ${k} in the future`)
    }
    for (const k of ['tool_trial_actual_date', 'actual_ot_date']) if (v[k]) assert.ok(v[k] <= APP_TODAY, `${e.partNo} ${k} in the future`)
    for (const k of ['ot_delay_reason', 'non_ot_reason_system']) if (v[k] !== undefined) assert.equal(typeof v[k], 'object')
    assert.ok(!['Not Started', 'Pending'].includes(v.ot_status))
  }
})

t('notify on change: planned dates, first save does not count', () => {
  assert.equal(detectNotifyChanges(pp9, undefined, { ot_planned_date: '2026-11-10' }).length, 0)
  assert.equal(detectNotifyChanges(pp9, { ot_planned_date: '' }, { ot_planned_date: '2026-11-10' }).length, 0)
  const ev = detectNotifyChanges(pp9, { ot_planned_date: '2026-11-10' }, { ot_planned_date: '2026-11-20' })
  assert.equal(ev.length, 1)
  assert.deepEqual(ev[0].roles, ['PIC'])
})
t('master lists feed the dropdown; changing the list changes options', () => {
  const lists = SEED_MASTER_LISTS.map((l) => (l.id === 'delay-reasons' ? { ...l, items: ['A', 'B'] } : l))
  const col = (ls: typeof lists) => withMasterLists(pp9.fields, ls).find((f) => f.key === 'ot_delay_reason')!.columns!.find((c) => c.key === 'reason')!.options
  assert.deepEqual(col(lists), ['A', 'B'])
  assert.equal(col(SEED_MASTER_LISTS)!.length, 7)
})
t('plain-English sentence for a condition', () => {
  const s = describeCondition(pp9.deviation!.when, (k) => pp9.fields.find((f) => f.key === k)?.label ?? k)
  assert.ok(s.includes('OT status') && s.includes('the MRD') && s.includes(' OR '))
})
t('sop-1 deviation trigger comes from config', () => {
  const a = act('sop-1')
  assert.equal(deviationRequired(a, { actual_otop_date: '2026-12-09' }, ruleExtra(a, undefined, { mrd: MRD })), true)
  assert.equal(deviationRequired(a, { actual_otop_date: '2026-11-09' }, ruleExtra(a, undefined, { mrd: MRD })), false)
})
t('C9 macro builds ordinary fields + rules for a brand-new activity', () => {
  const s = buildStage({ prefix: 'paint', label: 'Paint', kind: 'range' })
  assert.equal(s.fields.length, 6)
  const def = { id: 'new-1', name: 'New', scope: 'Both', fields: s.fields, validationRules: s.validationRules, flow: { steps: [] }, ownerPersona: 'PIC' } as unknown as ActivityDefinition
  const r = evaluateAll(def, { paint_actual_start_date: '2026-10-01' }, { today: '2026-10-15' })
  assert.equal(r.values.paint_status, 'Started')
})

section('Client field sheet (Nov 20): Mizenboshi, Spec meeting, Process audit, Homologation')
const states = (id: string, v: Record<string, any>, mrd?: string) => evaluateAll(act(id), v, { mrd, part })
t('Mizenboshi: applicability comes from the Applicability screen, not a field', () => {
  const a = act('pp-6')
  assert.equal(a.showApplicability, true)
  assert.ok(!a.fields.some((f) => /applicab/i.test(f.key)))
  assert.deepEqual(a.fields.find((f) => f.key === 'newness_score')!.options, ['3', '4', '5', '3+4', '3+5', '4+5', '3+4+5'])
  assert.deepEqual(a.fields.find((f) => f.key === 'newness_type')!.options, ['New Technology', 'New Design', 'Both'])
  assert.equal(a.fields.find((f) => f.key === 'remark')!.label, 'Newness detail')
  for (const k of ['planned_start_date', 'planned_end_date', 'actual_start_date', 'actual_end_date']) assert.equal(a.fields.find((f) => f.key === k)!.type, 'date')
})
t('Mizenboshi: Accepted + Rejected + Pending must equal the count of points', () => {
  const a = act('pp-6')
  const row = (x: number, y: number, z: number) => ({ count_of_mizenboshi_items: 10, mizenboshi_item_status: [{ accepted: x, rejected: y, pending: z }] })
  assert.equal(evaluateValidationRules(a, row(6, 2, 2)).length, 0)
  assert.equal(evaluateValidationRules(a, row(6, 2, 1)).length, 1)
  const v = calc('pp-6', row(6, 2, 2))
  assert.equal(v.count_accepted, 6)
  assert.equal(v.count_rejected, 2)
  assert.equal(v.count_pending, 2)
  assert.equal(a.fields.find((f) => f.key === 'mizenboshi_item_status')!.maxRows, 1)
})
t('Mizenboshi: reason for rejection shows only when something was rejected, and is optional', () => {
  const s0 = states('pp-6', { mizenboshi_item_status: [{ accepted: 3, rejected: 0, pending: 0 }] }).states.remark_reason_for_rejection
  assert.equal(s0.visible, false)
  const s1 = states('pp-6', { mizenboshi_item_status: [{ accepted: 3, rejected: 1, pending: 0 }] }).states.remark_reason_for_rejection
  assert.equal(s1.visible, true)
  assert.equal(s1.mandatory, false)
  // the add-up message carries the numbers
  const m = evaluateValidationRules(act('pp-6'), { count_of_mizenboshi_items: 14, mizenboshi_item_status: [{ accepted: 7, rejected: 3, pending: 3 }] })[0].message
  assert.ok(m.includes('13') && m.includes('14') && m.includes('Count of Mizenboshi points'), m)
})
t('Process audit: the PIC writes the NG observations; the Vendor answers with action plan and target date', () => {
  const f = act('mpp-5').fields.find((x) => x.key === 'ng_observations')!
  assert.deepEqual(f.addRowsBy, ['PIC'])
  const col = (k: string) => f.columns!.find((c) => c.key === k)!
  assert.equal(col('observation').enteredBy, 'PIC')
  const row = { observation: 'x' }
  assert.equal(cellEditable(f, col('observation'), row, 'PIC', 'Draft'), true)
  assert.equal(cellEditable(f, col('observation'), row, 'Vendor', 'Draft'), false)
  assert.equal(cellEditable(f, col('action_plan'), row, 'Vendor', 'Draft'), true)
  assert.equal(cellEditable(f, col('action_plan'), row, 'PIC', 'Draft'), false)
  assert.equal(entryCellsOpen(act('mpp-5'), { ng_observations: [row] }, 'PIC', 'Draft'), true)
})
t('Spec meeting: the rest shows only while Applicable; one status Enovia → SAP → Data Pending Updating', () => {
  const na = states('pp-2', { tech_meeting_status: 'N', process_meeting: 'N' }).states
  for (const k of ['spec_meeting_status', 'planned_start_date', 'planned_finish_date', 'actual_start_date', 'sap_actual_end_date', 'enovia_actual_end_date']) assert.equal(na[k].visible, false, k)
  assert.equal(na.tech_meeting_status.visible && na.process_meeting.visible && na.spec_meeting_applicability.visible, true)
  const ok = states('pp-2', { tech_meeting_status: 'Y', enovia_spec_meeting_status: 'Approved', sap_spec_meeting_status: 'Initiated' })
  assert.equal(ok.states.planned_finish_date.visible, true)
  assert.equal(ok.states.planned_finish_date.mandatory, true)
  assert.equal(ok.values.spec_meeting_status, 'Approved')
  assert.equal(states('pp-2', { tech_meeting_status: 'Y', sap_spec_meeting_status: 'Initiated' }).values.spec_meeting_status, 'Initiated')
  assert.equal(states('pp-2', { tech_meeting_status: 'Y' }).values.spec_meeting_status, 'Data Pending Updating')
  const a = act('pp-2')
  assert.equal(a.fields.find((f) => f.key === 'planned_finish_date')!.enteredBy, 'PIC')
  assert.equal(a.fields.find((f) => f.key === 'planned_start_date')!.source, 'enovia')
  assert.ok(!a.fields.some((f) => f.key === 'spec_meeting_not_applicable' || f.key === 'data_update_pending'))
})
t('Process audit: dates by hand; Completed / Pending from the actual date; NG table only on NG', () => {
  const a = act('mpp-5')
  assert.equal(a.showApplicability, true)
  assert.equal(a.fields.find((f) => f.key === 'audit_planned_date')!.source, 'manual')
  assert.equal(calc('mpp-5', {}).audit_completed_pending, 'Pending')
  assert.equal(calc('mpp-5', { audit_actual_date: '2026-10-01' }).audit_completed_pending, 'Completed')
  assert.equal(states('mpp-5', { audit_status: 'OK' }).states.ng_observations.visible, false)
  assert.equal(states('mpp-5', { audit_status: 'NG' }).states.ng_observations.visible, true)
})
t('Process audit: delay reason per row only when the target date is after the MRD (row rule)', () => {
  const a = act('mpp-5')
  const f = a.fields.find((x) => x.key === 'ng_observations')!
  const col = f.columns!.find((c) => c.key === 'delay_reason')!
  const rule = rowRuleFor(a, {}, { mrd: '2026-12-01' })
  const late = { observation: 'x', action_plan: 'y', target_date: '2026-12-10' }
  const early = { ...late, target_date: '2026-11-20' }
  assert.equal(columnVisible(f, col, late, 'Vendor', rule), true)
  assert.equal(isRequired(col, late, rule), true)
  assert.equal(columnVisible(f, col, early, 'Vendor', rule), false)
  assert.equal(isRequired(col, early, rule), false)
})
t('Process audit (client, Dec 2): the PIC fills the audit; OK closes it without the vendor; NG observations go to the vendor, who gives plan + date (PIC approves / rejects) and closes each action in parallel on one screen, no rounds; the PIC closes once all are addressed', async () => {
  const { startReview, decideRow, submitLateCells, lateCellsMissing, transitionEntry, approveAllowed, cellEditable: ce } = await import('../src/engine')
  const a = act('mpp-5')
  const f = a.fields.find((x) => x.key === 'ng_observations')!
  const col = (k: string) => f.columns!.find((c) => c.key === k)!
  assert.deepEqual(a.flow.steps.map((x) => x.role), ['PIC'], 'the PIC fills it and closes it')
  assert.ok(!a.fields.some((x) => x.key === 're_audit'), 'no rounds')
  assert.equal(f.groupRowsBy, undefined)
  const extra = { ...ruleExtra(a, undefined, { mrd: '2026-12-01', part }), today: '2026-11-20' }
  const c = (v: Record<string, any>) => evaluateCalculatedFields(a, v, part, '2026-12-01', '2026-11-20', extra)
  const close = (v: Record<string, any>) => transitionEntry(a, { id: 'e', templateRowId: 'r', activityId: 'mpp-5', partNo: 'X', validationState: 'Submitted', currentStepIndex: 0, history: [], values: v, updatedAt: '', updatedBy: 'PIC' } as any, 'Approve', '', 'PIC')
  // OK: closed at once by the PIC; no observations asked.
  const ok = c({ audit_actual_date: '2026-11-10', audit_status: 'OK' })
  assert.equal(ok.audit_case_status, 'Closed')
  assert.equal(approveAllowed(a, ok, extra), true)
  assert.equal(states('mpp-5', { audit_status: 'OK' }).states.ng_observations.visible, false)
  // NG: the PIC adds observations; not closable until each is addressed.
  const ng = c({ audit_actual_date: '2026-11-10', audit_status: 'NG', ng_observations: [{ point_no: 1, raised_by: 'PIC', observation: 'No poka-yoke' }, { point_no: 2, raised_by: 'PIC', observation: 'WIS missing' }] })
  assert.deepEqual([ng.audit_case_status, approveAllowed(a, ng, extra)], ['Open', false])
  assert.deepEqual(ng.ng_observations.map((r: any) => r.obs_status), ['Awaiting action plan', 'Awaiting action plan'])
  // The vendor gives plan + date and sends each to MSIL; the PIC approves one and rejects the other.
  const planned = c(startReview(a, { ...ng, ng_observations: ng.ng_observations.map((r: any) => ({ ...r, action_plan: 'Fix', target_date: '2026-11-25' })) }, ng, '2026-11-12T10:00:00Z'))
  assert.deepEqual(planned.ng_observations.map((r: any) => r.obs_status), ['Plan awaiting MSIL', 'Plan awaiting MSIL'])
  // In parallel the vendor marks an action closed while the plan awaits MSIL.
  assert.equal(ce(f, col('action_status'), planned.ng_observations[0], 'Vendor', 'Draft'), true)
  const r1 = decideRow(f, planned.ng_observations[0], 'PIC', { pic_decision: 'Accept' }).row!
  const r2 = decideRow(f, planned.ng_observations[1], 'PIC', { pic_decision: 'Reject', pic_remark: 'Date too late' }).row!
  const decided = c({ ...planned, ng_observations: [r1, r2] })
  assert.deepEqual(decided.ng_observations.map((r: any) => r.obs_status), ['Plan accepted: vendor to close', 'Plan sent back'])
  assert.equal(ce(f, col('action_plan'), r2, 'Vendor', 'Draft'), true, 'rejected: the vendor changes the plan')
  // The vendor closes action 1 (after approval) and fixes plan 2, closing it too; the PIC approves plan 2.
  // Closed needs its Closure Remarks: without them nothing is submitted yet (the form says what is missing).
  const rule = rowRuleFor(a, decided, extra)
  const noRemark = { ...decided, ng_observations: [{ ...r1, action_status: 'Closed' }, r2] }
  assert.deepEqual(lateCellsMissing(a, noRemark, rule), { ng_observations: ['NG observations · row 1: fill Closure Remarks'] })
  assert.equal(submitLateCells(a, noRemark, 'Vendor', '2026-11-20T09:00:00Z', rule).ng_observations[0]._sent?.includes('action_status') ?? false, false)
  assert.equal(c(noRemark).ng_observations[0].obs_status, 'Closure awaiting MSIL', 'the vendor ticked Closed (not yet submitted)')
  const { isRowHeld, rowsAwaiting } = await import('../src/engine')
  assert.equal(isRowHeld(f.rowReview!, decided.ng_observations, decided.ng_observations[0]), true, 'plan approved: the closure approval waits for the vendor')
  const v3 = c(submitLateCells(a, { ...decided, ng_observations: [{ ...r1, action_status: 'Closed', closure_remarks: 'Sensor fitted' }, r2] }, 'Vendor', '2026-11-20T09:00:00Z', rule))
  assert.deepEqual(v3.ng_observations[0]._sent.filter((k: string) => k === 'action_status' || k === 'closure_remarks'), ['action_status', 'closure_remarks'])
  assert.equal(v3.ng_observations[0].closure_date, '2026-11-20T09:00')
  // Closed by the vendor: the PIC now approves or rejects the closure (as in Part inspection).
  assert.equal(v3.ng_observations[0].obs_status, 'Closure awaiting MSIL')
  assert.deepEqual(rowsAwaiting(f, v3.ng_observations, 'PIC'), [0])
  assert.equal(approveAllowed(a, v3, extra), false, 'closure not approved yet')
  // Rejected closure: only the closure goes back (plan stays approved); the vendor closes it again.
  const back = decideRow(f, v3.ng_observations[0], 'PIC', { pic_closure_decision: 'Reject', pic_closure_remark: 'No evidence of the sensor' }).row!
  assert.deepEqual([back._stage, back.pic_decision, back.action_status, back.closure_remarks, back.pic_closure_remark], [1, 'Accept', undefined, undefined, 'No evidence of the sensor'])
  assert.equal(c({ ...v3, ng_observations: [back, v3.ng_observations[1]] }).ng_observations[0].obs_status, 'Closure rejected')
  assert.equal(ce(f, col('action_status'), back, 'Vendor', 'Submitted'), true, 'the vendor can close it again')
  // Client, Dec 15: found open → the vendor owes a new target date and a comment (the accepted plan stays); closing it
  // again without them submits nothing.
  const backRule = rowRuleFor(a, { ...v3, ng_observations: [back, v3.ng_observations[1]] }, extra)
  const backRow = c({ ...v3, ng_observations: [back, v3.ng_observations[1]] }).ng_observations[0]
  assert.deepEqual(['revised_target_date', 'vendor_comment'].map((k) => ce(f, col(k), backRow, 'Vendor', 'Submitted', backRule)), [true, true], 'new target date and comment open for the vendor')
  assert.equal(ce(f, col('action_plan'), backRow, 'Vendor', 'Submitted', backRule), false, 'the accepted plan stays')
  const noDate = submitLateCells(a, { ...v3, ng_observations: [{ ...back, action_status: 'Closed', closure_remarks: 'Sensor fitted' }, v3.ng_observations[1]] }, 'Vendor', '2026-11-21T08:00:00Z', backRule)
  assert.equal(noDate.ng_observations[0]._sent?.includes('action_status') ?? false, false, 'no new target date: nothing goes')
  const dated = submitLateCells(a, { ...v3, ng_observations: [{ ...back, revised_target_date: '2026-11-28', vendor_comment: 'Sensor on order' }, v3.ng_observations[1]] }, 'Vendor', '2026-11-21T07:00:00Z', backRule)
  assert.equal(c(dated).ng_observations[0].obs_status, 'New target date given')
  const again = submitLateCells(a, { ...v3, ng_observations: [{ ...back, revised_target_date: '2026-11-28', vendor_comment: 'Sensor fitted late', action_status: 'Closed', closure_remarks: 'Sensor fitted, photo attached' }, v3.ng_observations[1]] }, 'Vendor', '2026-11-21T08:00:00Z', backRule)
  // Client, Dec 8: the earlier closure remark is history once the vendor closes it again (not carried into the new decision).
  assert.equal(again.ng_observations[0].pic_closure_remark, undefined)
  assert.match(JSON.stringify(again.ng_observations[0]._log), /No evidence of the sensor/)
  const ok1 = decideRow(f, again.ng_observations[0], 'PIC', { pic_closure_decision: 'Accept' }).row!
  assert.deepEqual([ok1._stage, ok1._outcome, ok1.pic_closure_remark], [2, 'Accepted', undefined])
  // Client #239: a rejection's remark left in the row (e.g. typed, then the form submitted instead of sent back) is not
  // the closure remark once the PIC clicks Closed: switching the decision clears it, and an accept never keeps it.
  const { clearChangedDependents } = await import('../src/engine')
  const stale = { ...again.ng_observations[0], pic_closure_decision: 'Reject', pic_closure_remark: 'NG' }
  const switched = (clearChangedDependents(f, [stale], [{ ...stale, pic_closure_decision: 'Accept' }]) as any[])[0]
  assert.deepEqual([switched.pic_closure_decision, switched.pic_closure_remark], ['Accept', undefined])
  const rej = decideRow(f, again.ng_observations[0], 'PIC', { pic_closure_decision: 'Reject', pic_closure_remark: 'NG' }).row!
  const reClosed = submitLateCells(a, { ...again, ng_observations: [{ ...rej, revised_target_date: '2026-11-30', vendor_comment: 'Fixed', action_status: 'Closed', closure_remarks: 'Done now' }, again.ng_observations[1]] }, 'Vendor', '2026-11-22T08:00:00Z', rowRuleFor(a, { ...again, ng_observations: [rej, again.ng_observations[1]] }, extra)).ng_observations[0]
  const leftover = decideRow(f, { ...reClosed, pic_closure_remark: 'NG' }, 'PIC', { pic_closure_decision: 'Accept' }).row!
  assert.deepEqual([leftover._outcome, leftover.pic_closure_remark], ['Accepted', undefined])
  const ownWords = decideRow(f, reClosed, 'PIC', { pic_closure_decision: 'Accept', pic_closure_remark: 'Verified on line' }).row!
  assert.equal(ownWords.pic_closure_remark, 'Verified on line', 'a remark the PIC writes now is kept')
  // Observation 2: the vendor fixes the plan and closes it; the PIC approves the plan, then the closure.
  const re2 = startReview(a, { ...v3, ng_observations: [ok1, { ...v3.ng_observations[1], action_plan: 'Revised plan (client, Dec 8: a plan sent back must change)', target_date: '2026-11-22', action_status: 'Closed', closure_remarks: 'Done' }] }, v3, '2026-11-21T09:00:00Z')
  const p2 = decideRow(f, re2.ng_observations[1], 'PIC', { pic_decision: 'Accept' }).row!
  const fin = c({ ...re2, ng_observations: [re2.ng_observations[0], decideRow(f, p2, 'PIC', { pic_closure_decision: 'Accept' }).row!] })
  assert.deepEqual([fin.ng_observations.map((r: any) => r.obs_status), fin.audit_case_status, approveAllowed(a, fin, extra)], [['Closed on time', 'Closed on time'], 'Closed', true])
  assert.equal(close(fin).validationState, 'Approved', 'the PIC closes the activity')
  // Client, Dec 15: the rows tell the step on this shared screen (not the form's state): with the vendor, with MSIL,
  // every observation addressed; a closure found open is back with the vendor.
  const { rowWork, taskOf } = await import('../src/engine')
  const task = (v: Record<string, any>, status = 'Sent back') => taskOf({ activity: a, entry: { values: v } as any, part: part as any, status }, { releases: [], acks: [] })
  assert.deepEqual([rowWork(a, ng)?.kind, task(ng)], ['filler', 'Vendor Update'], 'observations raised: the vendor gives the plans')
  assert.deepEqual([rowWork(a, planned)?.kind, task(planned)], ['review', 'PIC Review'])
  assert.deepEqual([rowWork(a, decided)?.kind, rowWork(a, decided)?.returned], ['filler', true], 'a plan sent back, a closure owed')
  assert.deepEqual([rowWork(a, { ...v3, ng_observations: [back, v3.ng_observations[1]] })?.kind], ['filler'], 'closure found open: with the vendor')
  assert.deepEqual([rowWork(a, fin)?.kind, task(fin, 'Submitted')], ['done', 'PIC Approve'])
  assert.equal(task(ok, 'Draft'), 'PIC Data Entry', 'no observations: the form tells')
  // Pending with: rows and cells (not one per row).
  const { pendencyOf } = await import('../src/engine/pendency')
  const owed = pendencyOf(a, { values: ng, validationState: 'Draft' } as any, ng, part as any, extra, { roles: ['Vendor'] })
  assert.ok(owed[0].items.some((i) => i.text === '2 observations · 4 cells to fill'), JSON.stringify(owed))
})
for (const id of ['mpp-7', 'sop-9']) {
  const H = (v: Record<string, any>, mrd = '2026-12-01', today = '2026-11-20') => evaluateAll(act(id), v, { mrd, today, part })
  const REG = { homologation_applicable: 'Y', regulatory_marking_applicable: 'Y', camera_available: 'N' }
  const cam = () => act(id).fields.find((f) => f.key === 'camera_status')!
  const shown = (v: Record<string, any>, row: Record<string, any>, today = '2026-11-20') => {
    const vals = { ...REG, ...v, camera_status: [row] }
    const rule = rowRuleFor(act(id), vals, { mrd: '2026-12-01', today })
    return cam().columns!.filter((c) => columnVisible(cam(), c, row, 'Vendor', rule)).map((c) => c.key)
  }
  t(`Homologation (${id}): PIC fields first, then the camera-status table (one row per cycle, history kept)`, () => {
    assert.equal(H({}).states.regulatory_marking_applicable.visible, false)
    assert.equal(H({ homologation_applicable: 'Y' }).states.camera_status.visible, false)
    const s = H(REG).states
    assert.equal(s.camera_available.visible && s.camera_status.visible && s.camera_status.mandatory, true)
    assert.equal(cam().logRows, true)
    assert.equal(cam().minRows, 1)
    assert.equal(s.camera_status.reopened, true) // the vendor keeps updating rows after submit
  })
  t(`Homologation (${id}): each camera column appears (and is mandatory) once its condition applies`, () => {
    assert.deepEqual(shown({}, {}), ['considered'])
    assert.deepEqual(shown({}, { considered: 'No' }), ['considered', 'consider_target_date', 'consider_remarks'])
    assert.deepEqual(shown({}, { considered: 'Yes' }), ['considered', 'camera_type'])
    assert.deepEqual(shown({}, { considered: 'Yes', camera_type: 'OCR' }), ['considered', 'camera_type', 'implemented'])
    assert.deepEqual(shown({}, { considered: 'Yes', camera_type: 'OCR', implemented: 'No' }), ['considered', 'camera_type', 'implemented', 'impl_target_date'], 'MSIL verification only once implemented = Yes')
    assert.deepEqual(shown({}, { considered: 'Yes', camera_type: 'OCR', implemented: 'Yes', msil_verification: 'Not implemented' }), ['considered', 'camera_type', 'implemented', 'msil_verification', 'delay_category', 'reason_for_delay', 'action_plan', 'revised_target_date'])
    const req = (row: Record<string, any>, extra: Record<string, any> = {}) => {
      const rule = rowRule2(act(id), { ...REG, ...extra }, { mrd: '2026-12-01', today: '2026-11-20', part })
      return cam().columns!.filter((c) => c.required || (c.requiredRule && rule(c.requiredRule, row))).map((c) => c.key)
    }
    assert.deepEqual(req({ considered: 'No' }), ['considered', 'consider_target_date'])
    assert.deepEqual(req({ considered: 'Yes' }), ['considered', 'camera_type'])
    // Camera available = No is what brings the table; the type is asked once the camera is considered.
    assert.ok(req({ considered: 'Yes', camera_type: 'OCR', implemented: 'Yes', msil_verification: 'Not implemented' }).includes('revised_target_date'))
    assert.ok(req({ considered: 'Yes', camera_type: 'OCR', implemented: 'No', impl_target_date: '2026-11-10' }).includes('delay_category'))
  })
  t(`Homologation (${id}): E-Doc pop-up (latest row) — not considered without a target by MRD, not implemented + Not implemented, or past MRD unverified`, () => {
    const d = (row: Record<string, any>, today = '2026-11-20') => H({ ...REG, camera_status: [row] }, '2026-12-01', today).deviation
    assert.equal(d({ considered: 'No' }), true)
    assert.equal(d({ considered: 'No', consider_target_date: '2026-12-20' }), true)
    assert.equal(d({ considered: 'No', consider_target_date: '2026-11-25' }), false)
    assert.equal(d({ considered: 'Yes', camera_type: 'OCR', implemented: 'No', msil_verification: 'Not implemented' }), true)
    assert.equal(d({ considered: 'Yes', camera_type: 'OCR', implemented: 'No', impl_target_date: '2026-11-28' }), false)
    assert.equal(d({ considered: 'Yes', camera_type: 'OCR', implemented: 'No', impl_target_date: '2026-11-28' }, '2026-12-05'), true) // past MRD
    assert.equal(d({ considered: 'Yes', camera_type: 'OCR', implemented: 'Yes', msil_verification: 'Implemented' }, '2026-12-05'), false)
    // the latest row counts
    assert.equal(H({ ...REG, camera_status: [{ considered: 'No' }, { considered: 'Yes', camera_type: 'OCR', implemented: 'Yes', msil_verification: 'Implemented' }] }).deviation, false)
  })
  t(`Homologation (${id}): deviation answers are PIC-only (pop-up and form fields, never shown to the vendor)`, () => {
    const a = act(id)
    assert.equal(a.deviation!.popupOnly, false)
    for (const k of ['deviation_raised', 'e_doc_number', 'e_doc_approval_status']) assert.ok(!a.fields.find((f) => f.key === k)!.visibleToVendor, k)
    const v = { ...REG, camera_status: [{ considered: 'No' }] }
    const x = { mrd: '2026-12-01', today: '2026-11-20', part }
    assert.ok(deviationMissing(a, v, x)!.includes('Deviation raised'))
    assert.equal(deviationMissing(a, { ...v, deviation_raised: 'Y', e_doc_number: 'E1', e_doc_approval_status: 'Approved' }, x), null)
  })
}
t('v54 migration: the homologation answers become the first camera-status row', () => {
  const e = { id: 'h', templateRowId: 'r', activityId: 'mpp-7', partNo: 'X', validationState: 'Draft', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'PIC',
    values: { homologation_applicable: 'Y', camera_already_considered: 'Y', camera_type: 'OCR', camera_implemented: 'N', target_date: '2026-11-28', msil_verification: 'Not implemented', reason_for_delay: { reason: 'SC approval pending', remark: 'PO late' }, revised_target_date: '2026-12-05' } }
  const out = migrateStore({ activities: PP_ACTIVITIES, entries: [e], masterLists: SEED_MASTER_LISTS }, 53, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  assert.deepEqual(out.entries[0].values, { homologation_applicable: 'Y', camera_status: [{ considered: 'Yes', camera_type: 'OCR', implemented: 'No', impl_target_date: '2026-11-28', msil_verification: 'Not implemented', reason_for_delay: 'SC approval pending — PO late', revised_target_date: '2026-12-05' }] })
})
t('v50 migration: Mizenboshi, Process audit and Homologation values move to the new fields', () => {
  const e = (activityId: string, values: Record<string, any>) => ({ id: activityId, templateRowId: 'r', activityId, partNo: 'X', validationState: 'Draft', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'PIC', values })
  const out = migrateStore({
    activities: PP_ACTIVITIES,
    entries: [
      e('pp-6', { applicability: 'N', count_accepted: 4, count_rejected: 1, rejected_items: [{ item: 'Weld bead', reason: 'Not feasible' }], newness_type: 'New Tech. / New Design' }),
      e('mpp-5', { applicability_part_wise: 'Y', delay_reason: 'Tooling', ng_observations: [{ observation: 'a' }] }),
      e('mpp-7', { verification_completed: 'N', deviation_raised_pop_up: 'Y' }),
      e('sop-9', { target_date_remarks: '2026-12-02' })
    ],
    masterLists: SEED_MASTER_LISTS
  }, 49, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  const [m, pa, h, h2] = out.entries
  assert.deepEqual(m.values.mizenboshi_item_status, [{ accepted: 4, rejected: 1, pending: '' }])
  assert.equal(m.values.remark_reason_for_rejection, 'Weld bead: Not feasible')
  assert.equal('rejected_items' in m.values, false)
  assert.equal(m.values.newness_type, 'Both')
  assert.equal(m.notApplicable?.byRole, 'Admin')
  assert.equal(pa.notApplicable, undefined)
  assert.equal(pa.values.ng_observations[0].delay_reason, 'Tooling')
  assert.equal('delay_reason' in pa.values, false)
  assert.deepEqual(h.values.camera_status, [{ msil_verification: 'Not implemented' }])
  assert.equal(h.values.deviation_raised, 'Yes', 'v74: Y → Yes')
  assert.deepEqual(h2.values.camera_status, [{ impl_target_date: '2026-12-02' }])
  // Running it again changes nothing more.
  const again = migrateStore(out, 50, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  assert.deepEqual(again.entries.map((x: any) => x.values), out.entries.map((x: any) => x.values))
  assert.ok(out.masterLists.some((l: any) => l.id === 'homologation-delay-reasons'))
})

section('PPVT (sop-15): the whole flow as configuration')
const ppvt = act('sop-15')
const pv = (v: Record<string, any>, extra: Record<string, any> = {}) => evaluateAll(ppvt, v, { mrd: '2027-01-15', today: '2026-11-30', part: { ...part, section: 'NP2', attrs: { supply_chain_dept: 'SC-Lighting' } }, ...extra })
t('every saved PPVT scenario passes', () => {
  assert.ok((ppvt.testScenarios ?? []).length >= 5)
  for (const sc of ppvt.testScenarios!) {
    const r = runScenario(ppvt, sc, { part })
    assert.ok(r.pass, `${sc.name}: ${r.failures.join('; ')}`)
  }
})
t('Stage 1: QA department and SC come from the part; MSIL scope is the PIC\'s', () => {
  const r = pv({})
  assert.equal(r.values.qa_department, 'NP2')
  assert.equal(r.values.sc, 'SC-Lighting')
  assert.equal(ppvt.fields.find((f) => f.key === 'msil_scope')!.enteredBy, 'PIC')
})
t('Steps 1–2: one Vendor record per cycle, as a form; total = this + other model; capacity status from observed vs total; overall OK / Capacity NG / Quality NG / Both NG', () => {
  const f = ppvt.fields.find((x) => x.key === 'ppvt_self')!
  assert.equal(f.type, 'table')
  assert.equal(f.maxRows, 1)
  assert.equal(f.layout, 'form')
  assert.equal(ppvt.fields.find((x) => x.key === 'ppvt_msil')!.maxRows, 1)
  assert.equal(pv({ ppvt_self: [{ volume_current: 675 }] }).values.ppvt_status, 'Not Done')
  const row = (r: Record<string, any>) => pv({ ppvt_self: [r] }).values.ppvt_self[0]
  const both = row({ volume_current: 675, volume_other: 100, capacity_observed: 600, quality_status: 'NG' })
  assert.deepEqual([both.volume_total, both.capacity_status, both.overall_status, both.shortage], [775, 'NG', 'Both NG', -175])
  assert.equal(row({ volume_current: 675, volume_other: 100, capacity_observed: 775, quality_status: 'OK' }).overall_status, 'OK', 'observed = total is OK')
  assert.equal(row({ volume_current: 675, capacity_observed: 600, quality_status: 'OK' }).overall_status, 'Capacity NG')
  assert.equal(row({ volume_current: 675, capacity_observed: 700, quality_status: 'NG' }).overall_status, 'Quality NG')
  assert.equal(pv({ ppvt_self: [{ volume_current: 675, capacity_observed: 700, quality_status: 'OK' }] }).values.ppvt_status, 'Done')
  for (const k of ['volume_total', 'capacity_status', 'overall_status', 'shortage']) assert.equal(f.columns!.find((c) => c.key === k)!.enteredBy, 'System', k)
  for (const k of ['volume_current', 'capacity_observed', 'target_date', 'quality_status']) assert.equal(f.columns!.find((c) => c.key === k)!.required, true, k)
})
t('Step 2 cases: NG + NG → capacity and quality details; capacity NG only → capacity details; quality NG only → quality details; OK + OK → none', () => {
  const f = ppvt.fields.find((x) => x.key === 'ppvt_self')!
  const shown = (r: Record<string, any>) => {
    const v = pv({ ppvt_self: [r] }).values
    const rule = rowRuleFor(ppvt, v, {})
    return f.columns!.filter((c) => c.showRule && rule(c.showRule, v.ppvt_self[0])).map((c) => c.key)
  }
  const cap = ['capacity_issue', 'shortage', 'capacity_action_plan', 'capacity_target_date']
  const qual = ['quality_issue', 'quality_action_plan', 'rejection_pct', 'quality_target_date']
  assert.deepEqual(shown({ volume_current: 675, capacity_observed: 600, quality_status: 'NG' }), [...cap, ...qual], 'case 1')
  assert.deepEqual(shown({ volume_current: 675, capacity_observed: 600, quality_status: 'OK' }), cap, 'case 2')
  assert.deepEqual(shown({ volume_current: 675, capacity_observed: 700, quality_status: 'NG' }), qual, 'case 3')
  assert.deepEqual(shown({ volume_current: 675, capacity_observed: 700, quality_status: 'OK' }), [], 'case 4')
})
t('Stage 5: the PIC sees only their own values until they switch on the comparison; the MSIL table and the classification are never shown to the Vendor', () => {
  const st = pv({ msil_scope: 'MSIL scope', ppvt_self: [{ volume_current: 675, capacity_observed: 700, quality_status: 'OK' }] }).states
  assert.equal(st.ppvt_self.hiddenFor, undefined)
  assert.deepEqual(st.ppvt_msil.hiddenFor, ['Vendor'])
  const m = ppvt.fields.find((x) => x.key === 'ppvt_msil')!
  assert.equal(m.compareWith, 'ppvt_self')
  assert.equal(m.showUnderGroupsOf, 'ppvt_self')
  assert.equal(m.enteredBy, 'PIC')
  assert.ok(m.columns!.every((c) => !c.enteredBy || c.enteredBy === 'PIC' || c.enteredBy === 'System'))
  for (const k of ['vendor_accuracy', 'final_ppvt_result']) assert.deepEqual(ppvt.fields.find((f) => f.key === k)!.hiddenFrom!.roles, ['Vendor'], k)
  assert.equal(ppvt.fields.some((f) => f.key === 'vendor_vs_pic'), false)
  const cyc = ppvt.fields.find((x) => x.key === 'reverification_cycles')!
  for (const k of ['requirement', 'current_status', 'capacity_cm_category', 'quality_concern_category']) assert.equal(cyc.columns!.find((c) => c.key === k)!.hiddenFromVendor, true, k)
})
t('PIC classification: opens only on an NG cycle; c/m categories follow the final NG (8 capacity categories, part / process / both); Vendor dates editable after submit', () => {
  const f = ppvt.fields.find((x) => x.key === 'reverification_cycles')!
  const col = (k: string) => f.columns!.find((c) => c.key === k)!
  assert.equal(pv({ ppvt_self: [{ volume_current: 675, capacity_observed: 700, quality_status: 'OK' }] }).states.reverification_cycles.visible, false)
  assert.equal(pv({ ppvt_self: [{ volume_current: 675 }] }).states.reverification_cycles.visible, false)
  assert.equal(col('capacity_cm_category').options!.length, 8)
  assert.deepEqual(col('quality_concern_category').options, ['Part correction', 'Process correction', 'Both'])
  assert.deepEqual(col('requirement').options, ['Re-PPVT', 'Countermeasure Verification', 'OK As It Is'])
  assert.deepEqual(col('case_status').options, ['Open', 'Closed'])
  for (const k of ['requirement', 'current_status', 'capacity_cm_category', 'quality_concern_category', 'case_status']) assert.equal(col(k).enteredBy, 'PIC', k)
  for (const k of ['target_date_if_pending', 'capacity_impl_date', 'quality_impl_date']) assert.equal(col(k).enteredBy, 'Vendor', k)
  assert.equal(f.columns!.some((c) => c.key === 'final_closure_date'), false)
  const capNg = pv({ ppvt_self: [{ volume_current: 675, capacity_observed: 600, quality_status: 'OK' }] })
  assert.equal(capNg.states.reverification_cycles.visible, true)
  const rule = rowRuleFor(ppvt, capNg.values, { mrd: '2027-01-15' })
  assert.equal(rule(col('capacity_cm_category').showRule!, {}), true)
  assert.equal(rule(col('quality_concern_category').showRule!, {}), false)
  assert.equal(rule(col('capacity_impl_date').showRule!, { requirement: 'Countermeasure Verification' }), true)
  for (const k of ['capacity_impl_date', 'target_date_if_pending']) assert.equal(rule(col(k).showRule!, { requirement: 'OK As It Is' }), false, k)
  assert.ok(f.nextRow && f.lockEarlierRows)
  assert.deepEqual(f.alsoEditableBy, ['Vendor'])
  assert.equal(capNg.states.reverification_cycles.reopened, true)
  assert.equal(canEditField(f, 'Vendor', { validationState: 'Submitted' } as any, capNg.states.reverification_cycles), true)
})
t('v56 migration: a PPVT table keeps its first record; later rows go into the history', () => {
  const e = { id: 'p', templateRowId: 'r', activityId: 'sop-15', partNo: 'X', validationState: 'Draft', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'PIC',
    values: { msil_scope: 'Vendor scope', ppvt_self: [{ volume: 675, result: 'NG' }, { volume: 700, result: 'OK' }] } }
  const out = migrateStore({ activities: PP_ACTIVITIES, entries: [e], masterLists: SEED_MASTER_LISTS }, 55, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  assert.deepEqual(out.entries[0].values.ppvt_self, [{ volume: 675, result: 'NG' }])
  assert.match(out.entries[0].history.at(-1).action, /volume: 700, result: OK/)
  const again = migrateStore(out, 56, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  assert.equal(again.entries[0].history.length, 1)
})
t('PPVT: the Vendor sees the final status only when the PIC found otherwise (MSIL scope); never the scope', () => {
  const f = ppvt.fields.find((x) => x.key === 'final_ppvt_status')!
  const vis = (v: Record<string, any>) => { const st = pv(v).states.final_ppvt_status; return st.visible && !(st.hiddenFor ?? []).includes('Vendor') && fieldVisibleToPersona(f, 'Vendor') }
  assert.equal(vis({ msil_scope: 'MSIL scope', ppvt_self: [{ volume_current: 675, capacity_observed: 700, quality_status: 'OK' }], ppvt_msil: [{ volume_current: 675, capacity_observed: 600, quality_status: 'OK' }] }), true)
  assert.equal(vis({ msil_scope: 'MSIL scope', ppvt_self: [{ volume_current: 675, capacity_observed: 600, quality_status: 'OK' }], ppvt_msil: [{ volume_current: 675, capacity_observed: 600, quality_status: 'OK' }] }), false)
  assert.equal(vis({ ppvt_self: [{ volume_current: 675, capacity_observed: 700, quality_status: 'NG' }] }), false)
  assert.deepEqual(ppvt.fields.find((x) => x.key === 'msil_scope')!.hiddenFrom!.roles, ['Vendor'])
})

t('Closing: OK, or "OK As It Is", or the PIC\'s "Closed" on the NG case closes it and locks the whole form', () => {
  const ng = { volume_current: 675, capacity_observed: 700, quality_status: 'NG', quality_target_date: '2026-12-10' }
  const ok = { volume_current: 675, capacity_observed: 700, quality_status: 'OK' }
  assert.equal(pv({ ppvt_self: [ng, ok], reverification_cycles: [{ requirement: 'Re-PPVT' }] }).values.ppvt_case_status, 'Closed')
  assert.equal(pv({ ppvt_self: [ng], reverification_cycles: [{ requirement: 'OK As It Is' }] }).values.ppvt_case_status, 'Closed')
  assert.equal(pv({ ppvt_self: [ng], reverification_cycles: [{ requirement: 'Re-PPVT', case_status: 'Closed' }] }).values.ppvt_case_status, 'Closed')
  assert.equal(pv({ ppvt_self: [ng], reverification_cycles: [{ requirement: 'Re-PPVT', case_status: 'Open' }] }).values.ppvt_case_status, 'Open')
  const s = pv({ ppvt_self: [ok] }).states
  assert.ok(Object.values(s).every((x) => x.readOnly && !x.reopened))
  assert.equal(canEditField(ppvt.fields.find((f) => f.key === 'msil_scope')!, 'PIC', undefined, s.msil_scope), false)
})
t('SOP16 is folded into SOP15 (no input form)', () => {
  assert.ok(act('sop-16').fields.every((f) => f.dataOnly))
  assert.equal(ppvt.name, 'PPVT confirmation')
})
t('v52 + v54 migration: old PPVT values move into the new tables', () => {
  const e = { id: 'p', templateRowId: 'r', activityId: 'sop-15', partNo: 'X', validationState: 'Draft', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'PIC',
    values: { ppvt_msil_scope: 'Y', ppvt_volume: 675, ppvt_result: 'NG', capacity_observed: 500, ppvt_msil_scope_status: 'NG', ppvt_ng_category: 'Red' } }
  const out = migrateStore({ activities: PP_ACTIVITIES, entries: [e], masterLists: SEED_MASTER_LISTS }, 51, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  const v = out.entries[0].values
  assert.equal(v.msil_scope, 'MSIL scope')
  assert.deepEqual(v.ppvt_self, [{ volume: 675, result: 'NG', capacity_observed: 500 }])
  assert.deepEqual(v.ppvt_msil, [{ result: 'NG' }])
  assert.equal('ppvt_ng_category' in v || 'ppvt_volume' in v, false)
})
section('OTOP status (mpp-1): the OT pattern as configuration')
const otop = act('mpp-1')
t('every saved OTOP scenario passes', () => {
  assert.ok((otop.testScenarios ?? []).length >= 6)
  for (const sc of otop.testScenarios!) {
    const r = runScenario(otop, sc, { part })
    assert.ok(r.pass, `${sc.name}: ${r.failures.join('; ')}`)
  }
})
t('OTOP: the vendor enters the dates in stages (any time, also while with the PIC; MSIL told of each; a change needs a reason); status per round System | PIC (the PIC may set OTOP or Non-OTOP); no override', async () => {
  for (const k of ['otop_planned_start_date', 'otop_planned_end_date', 'otop_actual_start_date', 'otop_actual_end_date']) {
    const f = otop.fields.find((x) => x.key === k)!
    assert.deepEqual([f.enteredBy, f.alwaysEditable, f.notifyOnChange], ['Vendor', true, { roles: ['PIC'], requireReason: true, onEntry: true, reasonOnceSent: true }], k)
  }
  assert.equal(otop.fields.find((f) => f.key === 'machine_installation_date'), undefined, 'machine installation date removed')
  assert.equal(otop.groupReviews, undefined, 'no separate stage panels')
  const st = otop.fields.find((f) => f.key === 'otop_status')!
  assert.equal(st.enteredBy, 'System')
  assert.equal(st.override, undefined)
  const { detectNotifyChanges } = await import('../src/engine')
  assert.deepEqual(detectNotifyChanges(otop, { otop_planned_end_date: '2026-11-10' }, { otop_planned_end_date: '2026-11-10', otop_actual_start_date: '2026-11-12' }).map((c) => [c.field.key, c.entered]), [['otop_actual_start_date', true]], 'MSIL told of a date entered')
  assert.equal(run({ otop_planned_start_date: '2026-11-01' }, '2026-11-30', undefined, otop).states.otop_actual_start_date.readOnly, true, 'actual start waits for the plan dates')
  assert.equal(run({ otop_planned_start_date: '2026-11-01', otop_planned_end_date: '2026-11-10' }, '2026-11-30', undefined, otop).states.otop_actual_start_date.readOnly ?? false, false)
  // Client, Dec 8: two options per point; the form's Non-OTOP reason combines them.
  assert.deepEqual(otop.fields.find((f) => f.key === 'non_otop_reasons')!.columns!.find((c) => c.key === 'breakup')!.options, ['Tool Not Ready', 'Process Not Ready'])
  const nr = (rows: string[]) => evaluateCalculatedFields(otop, { non_otop_reasons: rows.map((b) => ({ breakup: b })) }, undefined, undefined).otop_nonotop_reason
  assert.deepEqual([nr(['Tool Not Ready', 'Tool Not Ready']), nr(['Process Not Ready']), nr(['Tool Not Ready', 'Process Not Ready', 'Tool Not Ready'])], ['Tool Not Ready', 'Process Not Ready', 'Tool & Process Not Ready'])
  const withCopy = evaluateCalculatedFields(otop, { non_otop_reasons: [{ breakup: 'Process Not Ready' }, { breakup: 'Tool Not Ready', carried: 1 }] }, undefined, undefined).otop_nonotop_reason
  assert.equal(withCopy, 'Process Not Ready', 'a copy carried into the next round is not counted again')
  const pic = otop.fields.find((f) => f.key === 'otop_check')!.columns!.find((c) => c.key === 'pic_status')!
  assert.equal(pic.enteredBy, 'PIC')
  assert.deepEqual(pic.options, ['OTOP', 'Non-OTOP'])
  const keys = otop.fields.map((f) => f.key)
  assert.equal(keys[keys.length - 1], 'deviation_approval_status')
  assert.ok(keys.indexOf('deviation_raised') < keys.indexOf('e_doc_number'))
  assert.equal(otop.deviation!.raisedField, 'deviation_raised')
})
t('OT (client, Dec 8): dates in phases as OTOP — the tool dates and the actual OT date stay editable while with MSIL, MSIL told of each, a reason to change one already sent', () => {
  const ot = SEED_ACTIVITIES.find((a) => a.id === 'pp-9')!
  const dates = ot.fields.filter((f) => /^tool_(cutting|assembly|trial)_(planned|actual)_/.test(f.key))
  assert.equal(dates.length, 10)
  for (const f of dates) assert.deepEqual([f.alwaysEditable, f.notifyOnChange?.onEntry, f.notifyOnChange?.reasonOnceSent], [true, true, true], f.key)
  for (const k of ['ot_check', 'ot_delay_reason']) assert.equal(ot.fields.find((f) => f.key === k)!.alwaysEditable, true, k)
})
t('Part inspection (client, Dec 8): the first inspection stays as submitted, also when sent back; applicability locked once submitted', async () => {
  const { reopenSubmittedCells, stampSubmittedCells, cellSubmitted, canEditField } = await import('../src/engine')
  const pi = SEED_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const fi = pi.fields.find((f) => f.key === 'first_inspection')!
  const v = stampSubmittedCells(pi, { first_inspection: [{ vendor_date: '2026-11-01', ecn: 'E1', vendor_status: 'NG' }] }, 'Vendor')
  assert.equal(cellSubmitted(fi, 'vendor_date', v.first_inspection[0]), true)
  assert.equal(cellSubmitted(fi, 'vendor_date', reopenSubmittedCells(pi, v).first_inspection[0]), true, 'kept locked when sent back')
  // Client, Dec 9: a cell submitted blank stays open, so a reason asked later (e.g. beyond MRD) can be filled — and is marked.
  // (Client, Dec 11: a blank cell is not held as submitted at all, so typing into it later never locks it after one letter.)
  assert.equal(v.first_inspection[0]._sent.includes('mrd_reason'), false)
  assert.equal(cellSubmitted(fi, 'mrd_reason', { ...v.first_inspection[0], mrd_reason: 'E' }), false)
  const ap = pi.fields.find((f) => f.key === 'inspection_applicability')!
  assert.equal(canEditField(ap, 'Vendor', { validationState: 'Draft', history: [] } as any, {}), true)
  assert.equal(canEditField(ap, 'Vendor', { validationState: 'Sent back', history: [{ action: 'Submitted' }] } as any, {}), false)
})
t('OTOP: Non-OTOP reasons per round — round and "raised by" by the system, action plan and revised OTOP date by the vendor, the PIC Accept / Reject each', () => {
  const f = otop.fields.find((x) => x.key === 'non_otop_reasons')!
  assert.deepEqual(f.columns!.map((c) => c.key), ['round', 'point_no', 'carried', 'raised_by', 'due_to_ecn', 'breakup', 'nonotop_reason', 'detail', 'pt_status', 'pt_first_due', 'pt_due', 'reclosing', 'reclose_comment', 'new_due', 'pt_plan', 'vendor_judgment', 'vendor_closure', 'closed_on', 'late_reason', 'revise', 'pic_judgment', 'plan_ok', 'plan_src', 'otop_overdue_row', 'decide_ok', 'action_plan', 'revised_otop_date', 'overdue_reason', 'pic_decision', 'pic_judged_on', 'pic_closure_comment', 'pic_remark'])
  assert.equal(f.groupRowsBy, 'round')
  assert.equal(f.rowReview!.reviewerAddsRows, true)
  assert.equal(f.columns!.find((c) => c.key === 'action_plan')!.enteredBy, 'Vendor')
  assert.equal(f.columns!.find((c) => c.key === 'revised_otop_date')!.enteredBy, 'Vendor')
  const rule = rowRuleFor(otop, {}, {})
  void rule
  const rev = otop.fields.find((x) => x.key === 'otop_revised')!
  assert.equal(rev.showUnderGroupsOf, 'non_otop_reasons')
  assert.deepEqual(rev.groupTitles, { first: 'OTOP check', next: 'OTOP check' })
})
t('OTOP: E-Doc number and deviation status are MSIL-only', () => {
  for (const k of ['e_doc_number', 'deviation_approval_status']) assert.ok(!otop.fields.find((f) => f.key === k)!.visibleToVendor, k)
})
t('v55 migration: the single Non-OTOP answers become the first reasons row', () => {
  const e = { id: 'o', templateRowId: 'r', activityId: 'mpp-1', partNo: 'X', validationState: 'Draft', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'PIC',
    values: { otop_actual_end_date: '2026-11-08', non_otop_breakup: 'Tool & Process Not  Ready', due_to_ecn: 'Y', tool_process_not_ready_breakup: 'Machine', remarks: 'Press late', actual_date_beyond_mrd: 'N', e_doc_number: 123 } }
  const out = migrateStore({ activities: PP_ACTIVITIES, entries: [e], masterLists: SEED_MASTER_LISTS }, 54, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  const v = out.entries[0].values
  // (v60 then puts the answers in the client's wording)
  assert.deepEqual(pre86(v.non_otop_reasons), [{ due_to_ecn: 'Y', breakup: 'Tool & Process Not Ready', tp_breakup: 'Machine/Facility Delay', detail: 'Press late' }])
  assert.equal(v.e_doc_number, '123')
  assert.equal('actual_date_beyond_mrd' in v || 'non_otop_breakup' in v, false)
})

section('Generic engine pieces added for PPVT')
t('math and match % calculations; part attribute paths', () => {
  const def = { id: 'g', name: 'g', scope: 'Both', flow: { steps: [] }, ownerPersona: 'PIC', fields: [
    { key: 'a', label: 'A', type: 'number', mandatory: false, enteredBy: 'PIC', source: 'manual', validatedBy: null, showOnDashboard: false },
    { key: 'b', label: 'B', type: 'number', mandatory: false, enteredBy: 'PIC', source: 'manual', validatedBy: null, showOnDashboard: false },
    { key: 'd', label: 'D', type: 'number', mandatory: false, enteredBy: 'System', source: 'calculated', validatedBy: null, showOnDashboard: false, calc: { rules: [], else: { kind: 'math', op: '/', left: { kind: 'field', key: 'a' }, right: { kind: 'field', key: 'b' }, decimals: 1 } } },
    { key: 'm', label: 'M', type: 'percent', mandatory: false, enteredBy: 'System', source: 'calculated', validatedBy: null, showOnDashboard: false, calc: { rules: [], else: { kind: 'matchPct', pairs: [['a', 'b'], ['x', 'y']] } } }
  ] } as unknown as ActivityDefinition
  assert.equal(evaluateAll(def, { a: 10, b: 4 }).values.d, 2.5)
  assert.equal('d' in evaluateAll(def, { a: 10, b: 0 }).values, false)
  assert.equal(evaluateAll(def, { a: 3, b: 3 }).values.m, 100)
  assert.equal(evaluateAll(def, { a: 3, b: 4, x: 'p', y: 'P' }).values.m, 50)
})

t('formula fields: = (Field A + Field B) * .8 — names bare or in [ ], numbers, brackets, blanks as 0, ÷ 0 blank, loops found', async () => {
  const { compileFormula, displayFormula, evalFormula } = await import('../src/engine/formula')
  const { findCalcCycle } = await import('../src/engine/rules')
  const fs = [{ key: 'a', label: 'Field A' }, { key: 'b', label: 'Field B' }, { key: 'c', label: 'Volume / day (shared line)' }]
  const r = compileFormula('= (Field A+Field B)*.8', fs)
  assert.equal(r.expr, '({a} + {b}) * 0.8')
  assert.equal(displayFormula(r.expr!, fs), '([Field A] + [Field B]) * 0.8')
  assert.equal(compileFormula('[Volume / day (shared line)] - [field a]', fs).expr, '{c} - {a}', 'names with operators in [ ], case ignored')
  const get = (v: Record<string, any>) => (k: string) => v[k]
  assert.equal(evalFormula(r.expr!, get({ a: 675, b: 100 })), 620)
  assert.equal(evalFormula(r.expr!, get({ a: 675 })), 540, 'a blank field counts as 0')
  assert.equal(evalFormula(r.expr!, get({})), undefined, 'every field blank → blank')
  assert.equal(evalFormula('{a} / {b}', get({ a: 1, b: 0 })), undefined, '÷ 0 → blank')
  assert.equal(evalFormula('{a} / 3', get({ a: 1 })), 0.33)
  assert.equal(evalFormula('{a} / 3', get({ a: 1 }), 0), 0)
  assert.equal(evalFormula('-{a} * 2 + 10', get({ a: '3' })), 4, 'leading minus; numbers typed as text')
  assert.match(compileFormula('= Field X * 2', fs).error!, /No field named “Field X”/)
  assert.match(compileFormula('= (Field A + Field B', fs).error!, /no closing \)/)
  assert.match(compileFormula('= Field A Field B', fs).error!, /No field named/)
  assert.match(compileFormula('= Field A +', fs).error!, /ends too early/)
  // Wired into the calc engine: evaluated in dependency order, its inputs known to the dependency graph.
  const num = (key: string, extra: any = {}) => ({ key, label: key.toUpperCase(), type: 'number', mandatory: false, enteredBy: 'PIC', source: 'manual', validatedBy: null, showOnDashboard: false, ...extra })
  const def = { id: 'g', name: 'g', scope: 'Both', flow: { steps: [] }, ownerPersona: 'PIC', fields: [
    num('t', { enteredBy: 'System', source: 'calculated', calc: { rules: [], else: { kind: 'formula', expr: '{s} * .8' } } }),
    num('s', { enteredBy: 'System', source: 'calculated', calc: { rules: [], else: { kind: 'formula', expr: '{a} + {b}' } } }),
    num('a'), num('b')
  ] } as unknown as ActivityDefinition
  const v = evaluateAll(def, { a: 675, b: 100 }).values
  assert.deepEqual([v.s, v.t], [775, 620])
  const loop = def.fields.map((f) => (f.key === 's' ? { ...f, calc: { rules: [], else: { kind: 'formula', expr: '{t} + 1' } } } : f)) as any
  assert.ok(findCalcCycle(loop), 'a loop of formulas is found')
})

t('formula conditions: IF(Field A + Field B > Field C, "NG", "OK"); comparisons, AND / OR, text; nothing judged before data', async () => {
  const { compileFormula, evalFormula, formulaTexts, displayFormula } = await import('../src/engine/formula')
  const fs = [{ key: 'a', label: 'Field A' }, { key: 'b', label: 'Field B' }, { key: 'c', label: 'Field C' }, { key: 'q', label: 'Quality status' }]
  const r = compileFormula('= IF(Field A + Field B > Field C, "NG", "OK")', fs)
  assert.equal(r.error, undefined)
  assert.equal(r.expr, 'IF({a} + {b} > {c}, "NG", "OK")')
  assert.equal(displayFormula(r.expr!, fs), 'IF([Field A] + [Field B] > [Field C], "NG", "OK")')
  assert.deepEqual(formulaTexts(r.expr!), ['NG', 'OK'])
  const get = (v: Record<string, any>) => (k: string) => v[k]
  assert.equal(evalFormula(r.expr!, get({ a: 675, b: 100, c: 700 })), 'NG')
  assert.equal(evalFormula(r.expr!, get({ a: 600, b: 100, c: 700 })), 'OK', '700 > 700 is false')
  assert.equal(evalFormula(r.expr!, get({})), undefined, 'nothing entered → blank, not OK')
  // Operators, text and AND / OR; a bare comparison gives Yes / No.
  const e = (typed: string) => compileFormula(typed, fs).expr!
  assert.equal(evalFormula(e('= IF(AND(Field A >= 10, [Quality status] = "ok"), "Pass", "Fail")'), get({ a: 10, q: 'OK' })), 'Pass')
  assert.equal(evalFormula(e('= IF(OR(Field A < 5, Field B <> 0), 1, 0)'), get({ a: 9, b: 0 })), 0)
  assert.equal(evalFormula(e('= Field A > Field B'), get({ a: 3, b: 2 })), 'Yes')
  assert.equal(evalFormula(e('= IF(Field A > 0, Field A * 2, 0)'), get({ a: 4 })), 8, 'a number branch stays a number')
  assert.match(compileFormula('= IF(Field A > 1, "NG")', fs).error!, /three parts/)
  assert.match(compileFormula('= Field A > Field B > Field C', fs).error!, /one comparison at a time/)
  assert.match(compileFormula('= IF(Field A > 1, "NG, "OK")', fs).error ?? '', /.+/)
  // In the calc engine: a calculated dropdown OK / NG.
  const num = (key: string, extra: any = {}) => ({ key, label: key, type: 'number', mandatory: false, enteredBy: 'PIC', source: 'manual', validatedBy: null, showOnDashboard: false, ...extra })
  const def = { id: 'g', name: 'g', scope: 'Both', flow: { steps: [] }, ownerPersona: 'PIC', fields: [
    num('a'), num('b'), num('c'),
    num('status', { type: 'dropdown', options: ['NG', 'OK'], enteredBy: 'System', source: 'calculated', calc: { rules: [], else: { kind: 'formula', expr: r.expr } } })
  ] } as unknown as ActivityDefinition
  assert.equal(evaluateAll(def, { a: 675, b: 100, c: 700 }).values.status, 'NG')
  assert.equal(evaluateAll(def, { a: 1, b: 1, c: 700 }).values.status, 'OK')
})

t('formula cases: if Col A = X and Col B = Z → Case 1, if Col A = Y and Col B = W → Case 2 … otherwise; nested IF; the case builder writes IFS', async () => {
  const { compileFormula, evalFormula, formulaTexts, casesFormula } = await import('../src/engine/formula')
  const fs = [{ key: 'a', label: 'Col A' }, { key: 'b', label: 'Col B' }, { key: 'n', label: 'Qty' }]
  const get = (v: Record<string, any>) => (k: string) => v[k]
  // Written by the Builder's case builder.
  const typed = casesFormula([
    { conds: [{ left: 'Col A', formula: false, op: '=', right: 'X' }, { left: 'Col B', formula: false, op: '=', right: 'Z' }], value: 'Case 1' },
    { conds: [{ left: 'Col A', formula: false, op: '=', right: 'Y' }, { left: 'Col B', formula: false, op: '=', right: 'W' }], value: 'Case 2' },
    { conds: [{ left: '', formula: false, op: '=', right: '' }], value: 'unfinished case is left out' }
  ], 'Other')
  assert.equal(typed, '= IFS(AND([Col A] = "X", [Col B] = "Z"), "Case 1", AND([Col A] = "Y", [Col B] = "W"), "Case 2", "Other")')
  const r = compileFormula(typed, fs)
  assert.equal(r.error, undefined)
  assert.deepEqual(formulaTexts(r.expr!), ['Case 1', 'Case 2', 'Other'])
  assert.equal(evalFormula(r.expr!, get({ a: 'X', b: 'Z' })), 'Case 1')
  assert.equal(evalFormula(r.expr!, get({ a: 'y', b: 'W' })), 'Case 2', 'text compares case-insensitively')
  assert.equal(evalFormula(r.expr!, get({ a: 'X', b: 'W' })), 'Other')
  assert.equal(evalFormula(r.expr!, get({})), undefined, 'nothing entered → blank')
  // Without "otherwise": no case → blank. Numbers and a formula as a side.
  const e = (t: string) => compileFormula(t, fs).expr!
  assert.equal(evalFormula(e('= IFS([Col A] = "X", "One")'), get({ a: 'Q' })), undefined)
  assert.equal(evalFormula(e(casesFormula([{ conds: [{ left: '[Qty] * 2', formula: true, op: '>=', right: '10' }], value: 'Big' }], 'Small')), get({ n: 5 })), 'Big')
  // Nested IF works the same way.
  const nested = e('= IF([Col A] = "X", IF([Col B] = "Z", "Case 1", "X only"), IF([Col A] = "Y", "Case 2", "Other"))')
  assert.deepEqual(['X|Z', 'X|Q', 'Y|', 'Q|'].map((p) => { const [a, b] = p.split('|'); return evalFormula(nested, get({ a, b })) }), ['Case 1', 'X only', 'Case 2', 'Other'])
  assert.match(compileFormula('= IFS()', fs).error!, /ends too early|IFS needs/)
})

t('Builder-made rules: a cycle opens when its conditions on several fields hold (none set = never); multi-field show rules; conditional Entered by (Vendor never sees what the PIC fills)', async () => {
  const { rowsToStart, resolveEnteredBy, conditionUnset } = await import('../src/engine/rules')
  const { fieldVisibleToPersona } = await import('../src/features/scope')
  const base = { mandatory: false, source: 'manual', validatedBy: null, showOnDashboard: false }
  const scope = { ...base, key: 'scope', label: 'Scope', type: 'dropdown', options: ['Vendor scope', 'MSIL scope'], enteredBy: 'PIC' }
  const trial = { ...base, key: 'trial', label: 'Trial', type: 'table', enteredBy: 'Vendor', maxRows: 1, lockEarlierRows: true, columns: [{ key: 'result', label: 'Result', type: 'dropdown', options: ['OK', 'NG'] }],
    nextRow: { when: { op: 'AND', items: [{ left: { kind: 'field', key: 'trial.result' }, op: '=', right: { kind: 'const', value: 'NG' } }, { left: { kind: 'field', key: 'scope' }, op: '=', right: { kind: 'const', value: 'MSIL scope' } }] } } }
  const note = { ...base, key: 'note', label: 'Note', type: 'text', enteredBy: 'Vendor',
    rules: [{ action: 'show', when: { op: 'OR', items: [{ left: { kind: 'field', key: 'scope' }, op: '=', right: { kind: 'const', value: 'MSIL scope' } }, { left: { kind: 'field', key: 'trial.result' }, op: '=', right: { kind: 'const', value: 'NG' } }] } }, { action: 'makeMandatory', when: { op: 'AND', items: [] } }],
    enteredByRule: { when: { left: { kind: 'field', key: 'scope' }, op: '=', right: { kind: 'const', value: 'MSIL scope' } }, role: 'PIC', otherwise: 'Vendor' } }
  const def = { id: 'b', name: 'B', scope: 'Both', flow: { steps: [] }, ownerPersona: 'PIC', fields: [scope, trial, note] } as unknown as ActivityDefinition
  const starts = (v: any) => rowsToStart(def, v, {}).map((f) => f.key)
  assert.deepEqual(starts({ scope: 'MSIL scope', trial: [{ result: 'NG' }] }), ['trial'], 'both conditions hold → a new cycle')
  assert.deepEqual(starts({ scope: 'Vendor scope', trial: [{ result: 'NG' }] }), [], 'only one holds → none')
  assert.deepEqual(starts({ scope: 'MSIL scope', trial: [{ result: 'NG' }, { result: 'OK' }] }), [], 'the latest cycle is read')
  const unset = { ...def, fields: [scope, { ...trial, nextRow: { when: { op: 'AND', items: [] } } }, note] } as unknown as ActivityDefinition
  assert.deepEqual(rowsToStart(unset, { scope: 'MSIL scope', trial: [{ result: 'NG' }] }, {}), [], 'no condition yet → never')
  assert.equal(conditionUnset({ op: 'AND', items: [] }), true)
  // Rules on several fields (OR); a rule with no conditions does nothing (not "always").
  const st = (v: any) => evaluateAll(def, v).states.note
  assert.equal(st({ scope: 'Vendor scope', trial: [{ result: 'OK' }] }).visible, false)
  assert.equal(st({ scope: 'Vendor scope', trial: [{ result: 'NG' }] }).visible, true)
  assert.equal(st({ scope: 'MSIL scope' }).visible, true)
  assert.equal(st({ scope: 'MSIL scope' }).mandatory, false, 'the empty rule does not make it mandatory')
  // Entered by follows the values; the Vendor does not see it while the PIC fills it; the PIC always sees it.
  const who = (v: any) => resolveEnteredBy(def, v).fields.find((f) => f.key === 'note')!
  assert.equal(who({ scope: 'MSIL scope' }).enteredBy, 'PIC')
  assert.equal(who({ scope: 'Vendor scope' }).enteredBy, 'Vendor')
  assert.equal(fieldVisibleToPersona(who({ scope: 'MSIL scope' }), 'Vendor'), false)
  assert.equal(fieldVisibleToPersona(who({ scope: 'Vendor scope' }), 'Vendor'), true)
  assert.equal(fieldVisibleToPersona(who({ scope: 'MSIL scope' }), 'PIC'), true)
  assert.equal(resolveEnteredBy(def, { scope: 'MSIL scope' }).fields[0], scope, 'other fields unchanged')
})

t('PPVT Confirmation (client, Dec 2): Total / Capacity / Overall per row; scope mandatory, Vendor scope has no MSIL PPVT; every PPVT OK → the PIC closes it alone; NG → requirement: Re-PPVT repeats both, Counter Measure Verification the vendor only, OK As It Is closes it and sends it to the SIC; nothing starts before the PIC answers', async () => {
  const { PPVT_DEMO: def } = await import('../src/mock/ppvtDemo')
  const { rowsToStart, newRowFor, transitionEntry } = await import('../src/engine')
  const { fieldVisibleToPersona } = await import('../src/features/scope')
  const save = (v: any) => {
    let x = evaluateCalculatedFields(def, v, part, undefined)
    const st = rowsToStart(def, x, {})
    for (const f of st) x[f.key] = [...(x[f.key] ?? []), newRowFor(f, 'System', x)]
    x = evaluateCalculatedFields(def, x, part, undefined)
    return { x, st: st.map((f) => f.key).sort() }
  }
  const pv = { current_volume: 675, other_volume: 100, capacity_observed: 600, ppvt_actual_date: '2026-10-08', quality_status: 'NG' }
  const row = (r: any) => save({ vendor_ppvt: [r] }).x.vendor_ppvt[0]
  assert.deepEqual(['total_volume', 'capacity_status', 'overall_status', 'shortage'].map((k) => row(pv)[k]), [775, 'NG', 'Both NG', 175])
  assert.equal(row({ ...pv, capacity_observed: 800 }).overall_status, 'Quality NG')
  assert.equal(row({ ...pv, quality_status: 'OK' }).overall_status, 'Capacity NG')
  assert.equal(row({ ...pv, capacity_observed: 800, quality_status: 'OK' }).overall_status, 'OK')
  assert.equal(def.fields.find((f) => f.key === 'scope')!.mandatory, true, 'the PIC marks the scope')
  const ok = { current_volume: 500, capacity_observed: 600, ppvt_actual_date: '2026-10-01', quality_status: 'OK' }
  const ng = { ...ok, capacity_observed: 400 }
  // Client, Dec 9: the next round opens once the round's action is closed (plan accepted with the requirement).
  const ngAcc = { ...ng, capacity_issue: 'x', capacity_action_plan: 'Second shift', capacity_target_date: '2026-11-10', capacity_plan_decision: 'Accept' }
  // (Closed on time: closed late, the reason for delay would be owed before the next round opens — client, Dec 11.)
  const ngC = { ...ngAcc, capacity_action_status: 'Closed', capacity_closure_remarks: 'Done', capacity_closed_on: '2026-11-05' }
  const run = (v: any, m: any, req?: string) => save({ scope: 'MSIL scope', vendor_ppvt: [v], msil_ppvt: [m], msil_requirement: [req ? { requirement: req } : {}] })
  const vrun = (v: any, req?: string) => save({ scope: 'Vendor scope', vendor_ppvt: [v], msil_requirement: [req ? { requirement: req } : {}] })
  // Vendor scope: no MSIL PPVT; the vendor's PPVT alone decides.
  assert.equal(evaluateAll(def, vrun(ok).x).states.msil_ppvt.visible, false, 'Vendor scope: no MSIL PPVT')
  assert.equal(evaluateAll(def, run(ok, ok).x).states.msil_ppvt.visible, true, 'MSIL scope: MSIL PPVT')
  assert.deepEqual([vrun(ok).x.all_ok, vrun(ok).x.cycle_status, vrun(ng).x.all_ok, vrun(ng).x.cycle_status], ['Yes', 'Closed', 'No', 'Open'])
  assert.deepEqual(vrun(ngAcc, 'Re-PPVT').st, [], 'the action not closed yet: no new round')
  assert.deepEqual(vrun(ngC, 'Re-PPVT').st, ['msil_requirement', 'vendor_ppvt'], 'Vendor scope Re-PPVT: the vendor repeats (no MSIL round)')
  // Either one not OK asks for the requirement, even before the other is judged; no scope yet: never "all OK".
  assert.equal(save({ scope: 'MSIL scope', vendor_ppvt: [ng] }).x.all_ok, 'No')
  assert.equal(save({ scope: 'MSIL scope', vendor_ppvt: [ok], msil_ppvt: [ng] }).x.all_ok, 'No')
  assert.equal(save({ scope: 'MSIL scope', vendor_ppvt: [ok] }).x.all_ok, undefined, 'MSIL PPVT still to do')
  assert.equal(save({ vendor_ppvt: [ok] }).x.all_ok, undefined, 'scope not marked yet')
  // Both OK: no new round, closed, no requirement asked.
  assert.deepEqual([run(ok, ok).st, run(ok, ok).x.cycle_status, run(ok, ok).x.all_ok], [[], 'Closed', 'Yes'])
  // MSIL PPVT not done yet: open, nothing asked.
  assert.deepEqual([save({ scope: 'MSIL scope', vendor_ppvt: [ok] }).x.cycle_status, save({ scope: 'MSIL scope', vendor_ppvt: [ok] }).x.all_ok], ['Open', undefined])
  // Something NG: the requirement decides; nothing starts before it is given.
  for (const [v, m] of [[ng, ok], [ok, ng], [ng, ng]]) {
    assert.deepEqual(run(v, m).st, [], 'no new round before the PIC answers')
    assert.equal(run(v, m).x.cycle_status, 'Open')
    assert.equal(run(v, m).x.all_ok, 'No')
  }
  assert.deepEqual(run(ngC, ng, 'Re-PPVT').st, ['msil_ppvt', 'msil_requirement', 'vendor_ppvt'], 'Re-PPVT: both repeat')
  assert.deepEqual(run(ngC, ok, 'Counter Measure Verification').st, ['msil_requirement', 'vendor_ppvt'], 'CMV: the vendor only')
  assert.deepEqual(run(ng, ng, 'OK As It Is').st, [], 'OK As It Is: no new round')
  assert.equal(run(ng, ng, 'OK As It Is').x.cycle_status, 'Closed')
  assert.deepEqual(save(run(ngC, ng, 'Re-PPVT').x).st, [], 'one new round per requirement')
  // The scope does not change the rounds (MSIL scope the same).
  assert.deepEqual(save({ scope: 'MSIL scope', vendor_ppvt: [ngC], msil_ppvt: [ok], msil_requirement: [{ requirement: 'Counter Measure Verification' }] }).st, ['msil_requirement', 'vendor_ppvt'])
  // CMV round 2: the vendor OK and the MSIL PPVT (round 1) OK → all OK, closed.
  const cmv = save({ scope: 'MSIL scope', vendor_ppvt: [ng, ok], msil_ppvt: [ok], msil_requirement: [{ requirement: 'Counter Measure Verification' }, {}] })
  assert.deepEqual([cmv.st, cmv.x.cycle_status], [[], 'Closed'])
  // Approval: all OK → the PIC's approval is final; OK As It Is → on to the SIC.
  const at = (values: any) => transitionEntry(def, { id: 'e', templateRowId: 'r', activityId: def.id, partNo: 'X', validationState: 'Submitted', currentStepIndex: 1, history: [], values, updatedAt: '', updatedBy: 'PIC' } as any, 'Approve', '', 'PIC')
  assert.deepEqual([at(run(ok, ok).x).validationState, at(run(ok, ok).x).currentStepIndex], ['Approved', 1], 'all OK: closed by the PIC, no SIC')
  assert.equal(at(cmv.x).validationState, 'Approved', 'all OK after CMV: no SIC')
  assert.deepEqual([at(run(ng, ng, 'OK As It Is').x).validationState, at(run(ng, ng, 'OK As It Is').x).currentStepIndex], ['Submitted', 2], 'OK As It Is: to the SIC')
  // The Vendor sees its own PPVT and the MSIL PPVT (read-only); the PIC sees the scope, both PPVTs, the requirement (when asked) and the closure.
  const sees = (persona: string, v: any) => { const x = evaluateCalculatedFields(def, v, part, undefined); const st = evaluateAll(def, x).states; return def.fields.filter((f) => !f.hiddenFromForm && fieldVisibleToPersona(f, persona) && st[f.key]?.visible !== false && !(st[f.key]?.hiddenFor ?? []).includes(persona as any)).map((f) => f.key) }
  assert.deepEqual(sees('Vendor', { scope: 'MSIL scope', vendor_ppvt: [ng], msil_ppvt: [ng] }), ['vendor_ppvt', 'msil_ppvt'], 'the requirement is the PIC\'s alone (client, Dec 8: rounds only)')
  assert.deepEqual(sees('PIC', { scope: 'MSIL scope', vendor_ppvt: [ng], msil_ppvt: [ng] }), ['scope', 'vendor_ppvt', 'msil_ppvt', 'msil_requirement'])
  assert.deepEqual(sees('PIC', { scope: 'MSIL scope', vendor_ppvt: [ok], msil_ppvt: [ok] }), ['scope', 'vendor_ppvt', 'msil_ppvt', 'closure_comments'], 'all OK: no requirement; closure comments')
  assert.deepEqual(sees('PIC', { scope: 'Vendor scope', vendor_ppvt: [ng] }), ['scope', 'vendor_ppvt', 'msil_requirement'], 'Vendor scope: no MSIL PPVT')
  assert.deepEqual(sees('PIC', { scope: 'Vendor scope', vendor_ppvt: [ok] }), ['scope', 'vendor_ppvt', 'closure_comments'])
  const req = def.fields.find((f) => f.key === 'msil_requirement')!
  // Its own cards per round, after the MSIL PPVT; no Current Status column.
  assert.equal(req.showUnderGroupsOf, 'vendor_ppvt', 'each round\'s requirement sits in that round\'s card (client, Dec 8)')
  assert.ok(def.fields.findIndex((f) => f.key === 'msil_requirement') > def.fields.findIndex((f) => f.key === 'msil_ppvt'))
  assert.equal(req.columns!.find((c) => c.key === 'requirement')!.hiddenFromVendor, true)
  assert.deepEqual(def.flow!.steps.map((x) => x.role), ['Vendor', 'PIC', 'SIC'])
})
t('v73 migration: OT status in rounds — the old loops become round-1 reason rows, an accepted loop\'s actual becomes revised OT target date 1', () => {
  const mk = (values: Record<string, any>, groupReviews?: any, fieldHistory?: any) => ({ id: 'p' + Math.random(), templateRowId: 'r', activityId: 'pp-9', partNo: 'X', validationState: 'Submitted', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'Vendor', values, groupReviews, fieldHistory })
  const sys = mk({ ot_planned_date: '2026-12-10', non_ot_reason_system: [{ reason: 'Tool maturation delay', remark: 'b', action_plan: 'c' }], non_ot_target_date: '2026-11-25', actual_ot_date: '2026-11-24', ot_status: 'OT' }, { 'system-non-ot': { status: 'accepted', rounds: [] } })
  const pic = mk({ ot_planned_date: '2026-11-10', actual_ot_date: '2026-11-26', ot_status__override: 'Non-OT', pic_non_ot_reasons: [{ remark: 'Not ready' }], revised_planned_ot_date: '2026-11-28', action_plan_remark: 'Re-trial' }, { 'pic-override-plan': { status: 'accepted', rounds: [] } }, { actual_ot_date: [{ value: '2026-11-20', at: '', by: 'Vendor' }] })
  const plain = mk({ ot_planned_date: '2026-11-10', actual_ot_date: '2026-11-08' })
  const out = migrateStore({ activities: PP_ACTIVITIES, entries: [sys, pic, plain], masterLists: SEED_MASTER_LISTS }, 72, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  const [a, b, c] = out.entries.map((e: any) => e.values)
  assert.deepEqual(a.ot_check, [{}])
  assert.deepEqual(pre86(a.non_ot_rows), [{ round: 1, raised_by: 'Vendor', reason: 'Tool maturation delay', remark: 'b', action_plan: 'c', target_date: '2026-11-25', pic_decision: 'Accept', _stage: 1, _outcome: 'Accepted' }])
  assert.deepEqual(a.reot, [{ due_date: '2026-11-25', actual_date: '2026-11-24' }])
  assert.equal('non_ot_reason_system' in a || 'non_ot_target_date' in a, false)
  assert.deepEqual(b.ot_check, [{ actual_date: '2026-11-20', pic_status: 'Non-OT' }])
  assert.equal(b.non_ot_rows[0].raised_by, 'PIC')
  assert.equal(b.non_ot_rows[0].action_plan, 'Re-trial')
  assert.deepEqual(b.reot, [{ due_date: '2026-11-28', actual_date: '2026-11-26' }])
  assert.equal('ot_status__override' in b, false)
  assert.deepEqual(c.ot_check, [{ actual_date: '2026-11-08' }])
  assert.equal(out.entries[1].groupReviews['pic-override-plan'], undefined)
  const ev = (v: any) => evaluateAll(pp9, v, { mrd: MRD, today: '2026-11-30', part }).values
  assert.equal(ev(a).ot_status, 'OT')
  assert.equal(ev(b).ot_status, 'OT')
  assert.deepEqual(migrateStore(out, 72, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS }).entries.map((e: any) => e.values), [a, b, c], 'runs once')
})

t('Lessons learnt reads fields only through their config (FieldDefinition.insight), never by key', () => {
  const act = { id: 'x-1', name: 'X', fields: [
    { key: 'any_result', label: 'R', type: 'dropdown', options: ['Pass', 'Fail'], insight: { kind: 'result', ngValue: 'Fail' } },
    { key: 'any_ontime', label: 'T', type: 'dropdown', insight: { kind: 'onTime', onValue: 'Yes', missValue: 'No' } },
    { key: 'any_rows', label: 'Rows', type: 'table', columns: [{ key: 'k', label: 'K', type: 'text' }], insight: { kind: 'ngCategory', column: 'k' } },
    { key: 'inspection_status', label: 'Not flagged', type: 'dropdown' }
  ] } as any
  const parts = [{ partNo: 'P', vendorName: 'V' }] as any
  const rows = [{ id: 'r', activityId: 'x-1' }] as any
  const e = (vals: any) => ({ id: Math.random().toString(), templateRowId: 'r', activityId: 'x-1', partNo: 'P', values: vals, validationState: 'Draft', history: [], currentStepIndex: 0 }) as any
  const [s] = buildVendorScores({ entries: [e({ any_result: 'Fail', any_ontime: 'No', any_rows: [{ k: 'Burr' }, { k: 'Burr' }] }), e({ any_result: 'Pass', any_ontime: 'Yes', inspection_status: 'NG' })], parts, activities: [act], templateRows: rows })
  assert.equal(s.inspections, 2)
  assert.equal(s.ngCount, 1)
  assert.equal(s.otop, 1)
  assert.equal(s.nonOtop, 1)
  assert.equal(s.topNgCategory, 'Burr')
})

t('Client 180 / 181 / 184 / 189: newness options; an end date never before its start; go-ahead remark label; Camera available is the vendor\'s', async () => {
  const { evaluateFieldChecks } = await import('../src/engine/rules')
  const a6 = act('pp-6')
  const msgs = (v: Record<string, any>) => evaluateFieldChecks(a6, v).map((x: any) => x.message)
  assert.deepEqual(msgs({ planned_start_date: '2026-10-10', planned_end_date: '2026-10-01' }), ['Planned end date must be on or after Planned start date'])
  assert.deepEqual(msgs({ planned_start_date: '2026-10-10', planned_end_date: '2026-10-10', actual_start_date: '2026-10-12', actual_end_date: '2026-10-11' }), ['Actual end date must be on or after Actual start date'])
  assert.deepEqual(msgs({ planned_start_date: '2026-10-10', planned_end_date: '2026-10-20' }), [])
  const a2 = act('pp-2')
  assert.equal(evaluateFieldChecks(a2, { planned_start_date: '2026-10-10', planned_finish_date: '2026-10-01' }).length, 1)
  assert.equal(act('pp-9').fields.find((f) => f.key === 'tool_go_ahead_remark')!.label, 'Tool go-ahead remark (Vendor)')
  for (const id of ['mpp-7', 'sop-9']) assert.equal(act(id).fields.find((f) => f.key === 'camera_available')!.enteredBy, 'Vendor')
  assert.deepEqual(act('pp-6').fields.find((f) => f.key === 'newness_type')!.options, ['New Technology', 'New Design', 'Both'])
})
t('Client 187: the dashboards take MSIL\'s judgment ("Awaiting MSIL" until given; a Non-OT counts at once), dated with the vendor\'s date', () => {
  const ev = (v: Record<string, any>) => run(v, '2026-11-20').values
  const a = ev(otc({ actual_date: '2026-11-08' }))
  assert.deepEqual([a.ot_status, a.ot_msil_status, a.ot_status_date], ['OT', 'Awaiting MSIL', '2026-11-08'])
  const b = ev(otc({ actual_date: '2026-11-08', pic_status: 'OT' }))
  assert.equal(b.ot_msil_status, 'OT')
  const c = ev(otc({ actual_date: '2026-11-08', pic_status: 'Non-OT' }))
  assert.equal(c.ot_msil_status, 'Non-OT')
  const d = ev(otc({ actual_date: '2026-12-08' }))
  assert.equal(d.ot_msil_status, 'Non-OT', 'beyond MRD: Non-OT at once')
  const col = fieldOf('ot_check').columns!.find((x) => x.key === 'pic_status')!
  assert.ok(col.requiredRule, 'MSIL judgment required on an OT')
})
t('Client 182 / 183 / 185: a late tool step pushes the later ones and the part\'s inspection (at risk); a later date waits for the earlier one', async () => {
  const { cascadeRisk, evaluateFieldStates, getFilteredData } = await import('../src/engine')
  const v = { tool_cutting_planned_start_date: '2026-08-01', tool_cutting_actual_start_date: '2026-08-11', tool_cutting_planned_end_date: '2026-08-20', tool_assembly_planned_end_date: '2026-09-10', ot_planned_date: '2026-09-30' }
  const r = cascadeRisk(pp9, v)!
  assert.equal(r.days, 10)
  assert.equal(r.from, 'Tool cutting start')
  assert.deepEqual(r.impacted.find((i) => i.label === 'Tool cutting end'), { label: 'Tool cutting end', planned: '2026-08-20', expected: '2026-08-30' })
  assert.equal(cascadeRisk(pp9, { ...v, tool_cutting_actual_start_date: '2026-08-01' }), undefined, 'on time: no risk')
  assert.equal(cascadeRisk(pp9, { ...v, tool_cutting_actual_end_date: '2026-08-20' }), undefined, 'caught up at the next step')
  const planned = { tool_cutting_planned_start_date: '2026-08-01' }
  const st = evaluateFieldStates(pp9.fields, planned, { ...ruleExtra2(pp9, undefined), def: pp9 })
  assert.equal(st.tool_cutting_actual_end_date.readOnly, true, 'cutting end waits for the planned cutting start')
  assert.equal(evaluateFieldStates(pp9.fields, { ...planned, tool_cutting_actual_start_date: '2026-08-11' }, { ...ruleExtra2(pp9, undefined), def: pp9 }).tool_cutting_actual_end_date.readOnly, false)
  // Sanity rule: every earlier step needs its planned AND actual date, with a message saying so.
  const none = evaluateFieldStates(pp9.fields, {}, { ...ruleExtra2(pp9, undefined), def: pp9 })
  assert.equal(none.tool_cutting_actual_end_date.readOnly, true, 'a step with no dates holds the next one')
  assert.match(none.tool_trial_actual_date.lockNote ?? '', /earlier date first/)
  const allButTrial = { tool_cutting_planned_start_date: '2026-08-01', tool_cutting_actual_start_date: '2026-08-01', tool_cutting_planned_end_date: '2026-08-10', tool_cutting_actual_end_date: '2026-08-10', tool_assembly_planned_start_date: '2026-08-11', tool_assembly_actual_start_date: '2026-08-11', tool_assembly_planned_end_date: '2026-08-20' }
  assert.equal(evaluateFieldStates(pp9.fields, allButTrial, { ...ruleExtra2(pp9, undefined), def: pp9 }).tool_trial_actual_date.readOnly, true, 'assembly end actual missing → trial waits')
  assert.equal(evaluateFieldStates(pp9.fields, { ...allButTrial, tool_assembly_actual_end_date: '2026-08-20' }, { ...ruleExtra2(pp9, undefined), def: pp9 }).tool_trial_actual_date.readOnly, false)
  // The Actual OT date (rounds table) waits for all five steps, planned and actual.
  const otCol = pp9.fields.flatMap((f) => f.columns ?? []).find((c) => c.label === 'Actual OT date')!
  const rr = (v: any) => rowRule2(pp9, v, ruleExtra2(pp9, undefined))
  const full = { ...allButTrial, tool_assembly_actual_end_date: '2026-08-20', tool_trial_planned_date: '2026-08-25' }
  assert.equal(rr(full)(otCol.lockRule!, {}), true, 'trial actual missing → OT actual locked')
  assert.equal(rr({ ...full, tool_trial_actual_date: '2026-08-25' })(otCol.lockRule!, {}), false)
  assert.ok(otCol.lockMessage)
  const col = fieldOf('ot_check').columns!.find((c) => c.key === 'actual_date')!
  assert.ok(col.lockRule, 'actual OT date waits for the tool trial date')
  // At risk: OT itself and the same part's Part inspection (not yet approved).
  const d = buildDemoData(SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS)
  const ot = d.entries.find((e) => e.activityId === 'pp-9')!
  // (Only these tool dates: the sample's own later dates are on time and would catch the delay up.)
  const otherThanDates = Object.fromEntries(Object.entries(ot.values).filter(([k]) => !/_date$/.test(k) && k !== 'ot_check'))
  const entries = [...d.entries.filter((e) => e !== ot), { ...ot, validationState: 'Draft' as const, values: { ...otherThanDates, ...v } }]
  const insts = getFilteredData(entries, SEED_ACTIVITIES, d.parts, SEED_TEMPLATE_ROWS, SEED_MODELS, { milestone: 'All', section: 'All', model: 'All', vendor: 'All', type: 'All' }, 'overview')
  const mine = insts.filter((i) => i.part.partNo === ot.partNo)
  assert.equal(mine.find((i) => i.activity.id === 'pp-9')?.atRisk?.days, 10)
  const pi = mine.find((i) => i.activity.id === 'pp-11')
  // At risk from the OT cascade — or from its own lateness when that is the larger (the worst risk is the one shown).
  if (pi && pi.status !== 'Approved') assert.ok(pi.atRisk && (pi.atRisk.from === 'Tool cutting start' || pi.atRisk.days >= 10), JSON.stringify(pi.atRisk))
})
t('Homologation: PIC\'s two answers hand the form to the vendor (camera available + status); Approve only when not applicable or the camera is verified', async () => {
  const { sendBackDue, approveAllowed, evaluateCalculatedFields, evaluateFieldStates } = await import('../src/engine')
  for (const id of ['mpp-7', 'sop-9']) {
    const a = act(id)
    const extra = { ...ruleExtra(a, undefined, { mrd: '2026-12-31', part }), today: '2026-11-20' }
    const c = (v: Record<string, any>) => evaluateCalculatedFields(a, v, part, '2026-12-31', '2026-11-20', extra)
    const yy = c({ homologation_applicable: 'Y', regulatory_marking_applicable: 'Y' })
    assert.equal(sendBackDue(a, yy, extra), true, `${id}: the vendor's turn`)
    assert.equal(approveAllowed(a, yy, extra), false)
    const st = evaluateFieldStates(a.fields, yy, { ...extra, def: a })
    assert.equal(st.camera_available.visible, true); assert.equal(st.camera_available.readOnly, false, 'editable even after submit')
    assert.equal(approveAllowed(a, c({ homologation_applicable: 'N' }), extra), true)
    assert.equal(approveAllowed(a, c({ homologation_applicable: 'Y', regulatory_marking_applicable: 'N' }), extra), true)
    assert.equal(approveAllowed(a, c({ homologation_applicable: 'Y' }), extra), false, 'marking not answered')
    const done = c({ homologation_applicable: 'Y', regulatory_marking_applicable: 'Y', camera_available: 'N', camera_status: [{ considered: 'Yes', camera_type: 'OCR', implemented: 'Yes', msil_verification: 'Implemented' }] })
    assert.equal(sendBackDue(a, done, extra), false); assert.equal(approveAllowed(a, done, extra), true)
    const col = a.fields.find((f) => f.key === 'camera_status')!.columns!.find((x) => x.key === 'delay_category')!
    assert.deepEqual(col.options, ['Camera already planned but delay in implementation', 'SC approval pending', 'SC approved, vendor implementation pending'])
  }
})
t('SOR Adherence: categories + Agreed / Disagreed totals pulled from the PP SOR (column map), read-only', () => {
  const sum = SOR_ADHERENCE.fields.find((f) => f.key === 'adherence_summary')!
  const pp = [{ sor_category_name: 'Plastic', total: 25, agree: 20, disagree: 5, not_applicable: 0 }, { sor_category_name: 'Sheet Metal', total: 12, agree: 10, disagree: 2, not_applicable: 0 }]
  const { rows, key } = pulledTableRows(sum, SEED_ACTIVITIES, pp)
  assert.deepEqual(rows, [{ sor_category: 'Plastic', sor_total: 25, na_total: 0, agreed_total: 20, disagreed_total: 5 }, { sor_category: 'Sheet Metal', sor_total: 12, na_total: 0, agreed_total: 10, disagreed_total: 2 }])
  assert.equal(key, 'sor_category')
  for (const k of ['sor_category', 'sor_total', 'na_total', 'agreed_total', 'disagreed_total']) assert.equal(sum.columns!.find((c) => c.key === k)!.enteredBy, 'System')
  assert.deepEqual(sum.columns!.map((c) => c.group ?? ''), ['', 'At PP', 'At PP', 'Agreed at PP', 'Agreed at PP', 'Agreed at PP', 'Disagreed at PP', 'Disagreed at PP', 'Disagreed at PP', 'Disagreed at PP'])
})
const soraSummary = (pa: number[], sa: number[]) => [
  { sor_category: 'Plastic', agreed_total: 20, agreed_impl: pa[0], agreed_under: pa[1], disagreed_total: 5, disagreed_impl: pa[2], disagreed_under: pa[3], disagreed_not_impl: pa[4] },
  { sor_category: 'Sheet Metal', agreed_total: 10, agreed_impl: sa[0], agreed_under: sa[1], disagreed_total: 2, disagreed_impl: sa[2], disagreed_under: sa[3], disagreed_not_impl: sa[4] }
]
// Disagreed points as pulled from the PP SOR, with the vendor's MPP status.
const soraPoints = [
  { _sl: '1.1', pp_category: 'Plastic', sor_point: 'Flow mark 0.2', disagree_reason: 'Gate', pp_classification: 'Cost Up', status: 'Implemented' },
  { _sl: '1.2', pp_category: 'Plastic', sor_point: 'Gloss 85', disagree_reason: 'Resin', pp_classification: 'Alt Control', status: 'Under implementation', target_date: '2027-02-01', remark: 'Trial' },
  { _sl: '2.1', pp_category: 'Sheet Metal', sor_point: 'Burr 0.05', disagree_reason: 'Die', pp_classification: 'Denial', status: 'Not implemented' }
]
t('SOR Adherence: every disagreed point comes from the PP SOR (category, point, reason, PP classification); agreed points stay as they were', () => {
  const f = SOR_ADHERENCE.fields.find((x) => x.key === 'disagreed_points')!
  assert.deepEqual(f.derivedRows, { from: 'activity', activityId: 'pp-3', fieldKey: 'disagreed_points', columns: { _sl: '_sl', pp_category: 'category', sor_point: 'requirement', disagree_reason: 'reason', pp_classification: 'classification' } })
  const pp = [{ _sl: '1.1', category: 'Plastic', requirement: 'Flow mark', reason: 'Gate', classification: 'Cost Up', pic_decision: 'Accept', _stage: 3 }]
  assert.deepEqual(pulledTableRows(f, PP_ACTIVITIES, pp).rows, [{ _sl: '1.1', pp_category: 'Plastic', sor_point: 'Flow mark', disagree_reason: 'Gate', pp_classification: 'Cost Up' }])
  assert.equal(pulledTableRows(f, PP_ACTIVITIES, pp).key, '_sl')
  assert.deepEqual(f.columns!.find((c) => c.key === 'status')!.options, ['Implemented', 'Under implementation', 'Not implemented'])
  assert.equal(SOR_ADHERENCE.fields.some((x) => x.key === 'disagreed_under_points' || x.key === 'disagreed_impl_points'), false)
  const summary = soraSummary([15, 5, 3, 1, 1], [10, 0, 2, 0, 0])
  const ag = SOR_ADHERENCE.fields.find((x) => x.key === 'agreed_under_points')!.derivedRows as any
  assert.equal(rowsFromCount2(summary, ag).filter((r) => r.sor_category === 'Plastic').length, 5)
})
t('SOR Adherence: "Disagreed at PP" counts itself from the statuses; target date and remark only for Under implementation; classifications MSIL-only', () => {
  const summary = [{ sor_category: 'Plastic', agreed_total: 20, agreed_impl: 20, agreed_under: 0, disagreed_total: 2 }, { sor_category: 'Sheet Metal', agreed_total: 5, agreed_impl: 5, agreed_under: 0, disagreed_total: 1 }]
  const out = evalAll2(SOR_ADHERENCE, { adherence_summary: summary, disagreed_points: soraPoints }, ruleExtra2(SOR_ADHERENCE, undefined, { mrd: '2026-12-15' })).values
  assert.deepEqual(out.adherence_summary.map((r: any) => [r.sor_category, r.disagreed_impl, r.disagreed_under, r.disagreed_not_impl]), [['Plastic', 1, 1, 0], ['Sheet Metal', 0, 0, 1]])
  assert.deepEqual(evalRules2(SOR_ADHERENCE, out), [], 'the split always adds up')
  const f = SOR_ADHERENCE.fields.find((x) => x.key === 'disagreed_points')!
  const c = (k: string) => f.columns!.find((x) => x.key === k)!
  const rule = rowRule2(SOR_ADHERENCE, {}, ruleExtra2(SOR_ADHERENCE, undefined, { mrd: '2026-12-15' }))
  for (const k of ['target_date', 'remark']) {
    assert.equal(rule(c(k).requiredRule!, { status: 'Under implementation' }), true, k)
    assert.equal(rule(c(k).showRule!, { status: 'Implemented' }), false, k)
    assert.equal(rule(c(k).showRule!, { status: 'Not implemented' }), false, k)
  }
  assert.equal(rule(c('target_date').warn!.when, { target_date: '2027-01-10' }), true)
  assert.deepEqual(c('mpp_classification').options, ['Ok As Is', 'Ok with Cost Up', 'Alt Control'])
  assert.ok(c('mpp_classification').required, 'mandatory at MPP (client point 179)')
  for (const k of ['pp_classification', 'mpp_classification']) {
    assert.equal(colVis2(f, c(k), {}, 'Vendor'), false, k)
    assert.equal(colVis2(f, c(k), {}, 'PIC'), true, k)
  }
  for (const t2 of SOR_ADHERENCE.fields.filter((x) => x.tile)) assert.equal(t2.visibleToVendor, false)
})
t('SOR Adherence: snapshot tiles — conversion count + %, split by classification, under impl., after MRD', () => {
  const v = {
    adherence_summary: [{ sor_category: 'Plastic', agreed_total: 20, agreed_impl: 15, agreed_under: 5, disagreed_total: 2 }, { sor_category: 'Sheet Metal', agreed_total: 5, agreed_impl: 5, agreed_under: 0, disagreed_total: 1 }],
    agreed_under_points: [{ target_date: '2027-01-10' }, { target_date: '2026-12-01' }],
    disagreed_points: soraPoints
  }
  const out = evalAll2(SOR_ADHERENCE, v, ruleExtra2(SOR_ADHERENCE, undefined, { mrd: '2026-12-15' })).values
  assert.equal(out.converted_points, 2) // implemented 1 + under impl. 1
  assert.equal(out.disagreed_total_all, 3)
  assert.equal(out.conversion_pct, 67)
  assert.equal(out.converted_by_classification, 'Cost Up 1 · Alt Control 1')
  assert.equal(out.points_under_impl, 6) // agreed 5 + disagreed 1
  assert.equal(out.points_after_mrd, 2)
})
t('v59 migration adds SOR Adherence with its MPP template row and archetype object, once', () => {
  const sora = ALL_BLUEPRINTS.find((a) => a.id === 'mpp-12')!
  const row = { id: 'tpl-NP1-mpp-12-MPP', section: 'NP1', activityId: 'mpp-12', milestoneId: 'MPP', startOffset: -60, endOffset: -30 }
  const others = SEED_ACTIVITIES.filter((a) => a.id !== 'mpp-12')
  const old = { activities: others, entries: [], masterLists: SEED_MASTER_LISTS, templateRows: SEED_TEMPLATE_ROWS.filter((r) => r.activityId !== 'mpp-12'), archetypes: [{ id: 'ARC-001', wbs: [] }] }
  const seeds = { activities: [...others, sora], masterLists: SEED_MASTER_LISTS, templateRows: [...SEED_TEMPLATE_ROWS.filter((r) => r.activityId !== 'mpp-12'), row], archetypes: [{ id: 'ARC-001', wbs: [{ id: 'w', activityId: 'mpp-12' }] }] }
  const out = migrateStore(old, 58, seeds)
  assert.ok(out.activities.some((a: any) => a.id === 'mpp-12'))
  assert.ok(out.templateRows.some((r: any) => r.activityId === 'mpp-12'))
  assert.equal(out.archetypes[0].wbs.length, 1)
  // From v59 on (the Admin deleted it): not brought back.
  const later = migrateStore({ ...old }, 59, seeds)
  assert.ok(!later.activities.some((a: any) => a.id === 'mpp-12'))
})

t('prototype scope: 14 configured activities, PPVT as the client configured it (Part inspection with all its sub-type rows); v78 drops the rest once with their work, dashboards and WBS objects; Admin-built activities stay', () => {
  // 14 configured + the "Parts drawing demo" copy (client, Dec 23).
  assert.equal(SEED_ACTIVITIES.length, 15)
  assert.ok(SEED_ACTIVITIES.some((a) => a.id === 'demo-pp-1'))
  assert.equal(SEED_TEMPLATE_ROWS.filter((r) => r.activityId === 'pp-11').length, 6)
  assert.ok(!SEED_ACTIVITIES.some((a) => a.id === 'pp-7') && SEED_ACTIVITIES.some((a) => a.id === 'mpp-12'))
  const mine = { ...act('pp-1'), id: 'act-mine', name: 'Mine' }
  const e = (row: string, activityId: string) => ({ id: `entry-${row}-P1`, templateRowId: row, activityId, partNo: 'P1', validationState: 'Draft', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'Vendor', values: {} })
  const stored = {
    activities: [...ALL_BLUEPRINTS, mine], masterLists: SEED_MASTER_LISTS,
    templateRows: [{ id: 'tpl-NP1-pp-1-PP', activityId: 'pp-1' }, { id: 'tpl-NP1-pp-10-PP', activityId: 'pp-10' }, { id: 'tpl-NP1-pp-11-PP-Weld', activityId: 'pp-11' }, { id: 'tpl-NP1-pp-11-MPP-Weld', activityId: 'pp-11' }, { id: 'tpl-x', activityId: 'act-mine' }],
    entries: [e('tpl-NP1-pp-1-PP', 'pp-1'), e('tpl-NP1-pp-10-PP', 'pp-10'), e('tpl-NP1-pp-11-MPP-Weld', 'pp-11'), e('tpl-x', 'act-mine')],
    delayReasons: [{ rowId: 'entry-tpl-NP1-pp-10-PP-P1', activityId: 'pp-10' }, { rowId: 'entry-tpl-NP1-pp-1-PP-P1', activityId: 'pp-1' }],
    dashboards: [{ activityId: 'overview' }, { activityId: 'pp-1' }, { activityId: 'pp-10' }],
    archetypes: [{ id: 'ARC-001', wbs: [{ activityId: 'pp-1' }, { activityId: 'pp-10' }, { name: 'not QA' }] }]
  }
  const seeds = { activities: SEED_ACTIVITIES, masterLists: SEED_MASTER_LISTS, templateRows: SEED_TEMPLATE_ROWS, unconfigured: UNCONFIGURED }
  const out = migrateStore(stored, 77, seeds)
  assert.deepEqual(out.activities.map((a: any) => a.id).sort(), [...SEED_ACTIVITIES.filter((a) => a.id !== 'demo-pp-1').map((a) => a.id), 'act-mine'].sort(), 'the demo copy is added on load (withDemo), not by this migration')
  assert.deepEqual(out.templateRows.filter((r: any) => r.activityId !== 'sop-9').map((r: any) => r.id), ['tpl-NP1-pp-1-PP', 'tpl-NP1-pp-11-PP-Weld', 'tpl-NP1-pp-11-MPP-Weld', 'tpl-x'])
  assert.deepEqual(out.entries.map((x: any) => x.templateRowId), ['tpl-NP1-pp-1-PP', 'tpl-NP1-pp-11-MPP-Weld', 'tpl-x'])
  assert.deepEqual(out.delayReasons.map((x: any) => x.activityId), ['pp-1'])
  assert.deepEqual(out.dashboards.map((x: any) => x.activityId).slice(0, 2), ['overview', 'pp-1'])
  assert.ok(!out.dashboards.some((x: any) => x.activityId === 'pp-10'))
  assert.ok(!out.dashboards.some((x: any) => x.activityId === 'sop-9'), 'sop-9 is not one of the 14 seeded activities')
  assert.ok(SEED_ACTIVITIES.filter((a) => a.id !== 'demo-pp-1').every((a) => out.dashboards.some((x: any) => x.activityId === a.id)), 'v84: every activity has a dashboard')
  assert.equal(out.archetypes[0].wbs.length, 2)
  // Once only: an Admin who later adds a library activity back keeps it.
  assert.ok(migrateStore({ ...stored, activities: [act('pp-10')] }, 78, seeds).activities.some((a: any) => a.id === 'pp-10'))
})

t('v60 migration: OTOP reasons take the client wording; the text delay reason becomes the first delay row', () => {
  const e = { id: 'o', templateRowId: 'r', activityId: 'mpp-1', partNo: 'X', validationState: 'Draft', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'Vendor',
    values: { otop_delay_reason: 'Trial slipped', non_otop_reasons: [{ due_to_ecn: 'Yes', breakup: 'Tool & process not ready', tp_breakup: 'Machine & facility delay', detail: 'x' }] } }
  const out = migrateStore({ activities: PP_ACTIVITIES, entries: [e], masterLists: SEED_MASTER_LISTS }, 59, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  assert.deepEqual(out.entries[0].values.otop_delay_reason, [{ remark: 'Trial slipped' }])
  assert.deepEqual(pre86(out.entries[0].values.non_otop_reasons), [{ due_to_ecn: 'Y', breakup: 'Tool & Process Not Ready', tp_breakup: 'Machine/Facility Delay', detail: 'x' }])
  const again = migrateStore(out, 60, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  assert.deepEqual(again.entries[0].values, out.entries[0].values)
})

t('Part inspection: ENOVIA target date and SAP evidence fetched on open and shown in the first-inspection row; v61 delay reason still migrates', () => {
  const pi = PP_ACTIVITIES.find((a) => a.id === 'pp-11')!
  for (const k of ['inspection_target_date', 'evidence_attachment']) {
    const f = pi.fields.find((x) => x.key === k)!
    assert.equal(f.autoFetch, true, k)
    assert.equal(f.enteredBy, 'System', k)
  }
  assert.equal(pi.fields.find((x) => x.key === 'inspection_applicability')!.enteredBy, 'Vendor')
  assert.equal(pi.deviation!.raisedField, 'deviation_raised')
  assert.equal(pi.trackNgRounds, undefined)
  const e = { id: 'p', templateRowId: 'r', activityId: 'pp-11', partNo: 'X', validationState: 'Draft', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'Vendor', values: { delay_reason: 'Fixture late' } }
  const out = migrateStore({ activities: PP_ACTIVITIES, entries: [e], masterLists: SEED_MASTER_LISTS }, 60, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  // v61 made it a reason + remark row; v71 moved it into the first-inspection row.
  assert.deepEqual(out.entries[0].values.first_inspection, [{ remark: 'Fixture late' }])
  const calc = evaluateAll(pi, { inspection_applicability: 'Y', inspection_target_date: '2026-11-10', evidence_attachment: 'Y', first_inspection: [{ vendor_status: 'OK' }] }, { mrd: '2026-12-01', today: '2026-11-01' }).values.first_inspection[0]
  assert.equal(calc.target_date, '2026-11-10')
  assert.equal(calc.evidence, 'Yes')
})

t('Part inspection: every judged value is split Vendor | PIC under one header; the PIC never sees an editable vendor cell', () => {
  const pi = PP_ACTIVITIES.find((a) => a.id === 'pp-11')!
  for (const key of ['first_inspection']) {
    const cols = pi.fields.find((x) => x.key === key)!.columns!
    const groups = [...new Set(cols.filter((c) => c.group).map((c) => c.group))]
    assert.ok(groups.length >= 2, key)
    for (const g of groups) assert.deepEqual(cols.filter((c) => c.group === g).map((c) => c.enteredBy), ['Vendor', 'PIC'], `${key} ${g}`)
  }
  // Re-inspection (client, Dec 8, hybrid): one actual date, the system's (the latest "Closed on"); the vendor's evidence.
  const reCols = pi.fields.find((x) => x.key === 'reinspection')!.columns!
  assert.equal(reCols.find((c) => c.key === 'vendor_date')!.enteredBy, 'System', 'client, Dec 10: the system fills it; not editable')
  // Client, Dec 9: MSIL's date beside it, the system's too: the day the PIC last checked a closure of the round.
  assert.deepEqual(['vendor_date', 'msil_date'].map((k) => [reCols.find((c) => c.key === k)!.enteredBy, reCols.find((c) => c.key === k)!.group]), [['System', 'Actual re-inspection date'], ['PIC', 'Actual re-inspection date']])
  assert.equal(pi.fields.find((x) => x.key === 'first_inspection')!.columns!.find((c) => c.key === 'match')!.hiddenFromVendor, true)
  assert.equal(pi.fields.find((x) => x.key === 'reinspection')!.columns!.find((c) => c.key === 'evidence')!.type, 'file')
  const ng = pi.fields.find((x) => x.key === 'ng_rows')!.columns!
  // Dec 8 (as OTOP): no Action Status on the plan's row; the closure is given on the point's row in the next round.
  assert.deepEqual(ng.map((c) => c.key), ['round', 'point_no', 'carried', 'raised_by', 'cat', 'obs', 'pt_status', 'pt_first_due', 'pt_due', 'reclosing', 'reclose_comment', 'new_due', 'pt_plan', 'vendor_judgment', 'vendor_closure', 'closed_on', 'late_reason', 'revise', 'pic_judgment', 'plan_ok', 'plan_src', 'overdue_row', 'decide_ok', 'date', 'plan', 'mrd_remark', 'pic_decision', 'pic_judged_on', 'pic_closure_comment', 'pic_remark'])
  assert.equal(ng.find((c) => c.key === 'plan')!.enteredBy, 'Vendor')
  assert.deepEqual(ng.find((c) => c.key === 'raised_by')!.autoFill, { from: 'author' })
  assert.equal(pi.groupReviews, undefined)
})

t('Part inspection: point by point — plan + target (PIC ✓), then the vendor\'s closure and judgment and MSIL\'s Accept / Reject per point; open points carry on; OK only when all are accepted', async () => {
  const { rowsToStart, sendBackDue, evaluateCalculatedFields, newRowFor, cellEditable, carryRows, rowRuleFor, startReview, decideRow, pendingByPoint, pendingCounts } = await import('../src/engine')
  const { syncCarried } = await import('../src/engine/rules')
  const pi = PP_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const ng = pi.fields.find((f) => f.key === 'ng_rows')!
  const re = pi.fields.find((f) => f.key === 'reinspection')!
  const extra = { ...ruleExtra2(pi, {}), mrd: '2026-12-01' }
  // Client, Dec 10: who each point is with at each step (role + what), and the counts at the top of the form.
  const owners = (v: Record<string, any>) => [...pendingByPoint(ng, v.ng_rows).entries()].map(([k, steps]) => [k, steps.map((s) => `${s.role}:${s.what}${s.waiting ? '(waiting)' : ''}`).join(' + ')])
  const counts = (v: Record<string, any>, who: string) => { const c = pendingCounts(ng, v.ng_rows, who); return [c.mine.points, c.theirs.points] }
  // As the form shows it: carried copies follow their point's earlier round (carry.sync, e.g. the plan MSIL accepted).
  const calc = (v: Record<string, any>) => evaluateCalculatedFields(pi, syncCarried(pi, v), undefined, '2026-12-01', '2026-11-20', extra)
  const col = (k: string) => ng.columns!.find((c) => c.key === k)!
  const pic = (r: any, d: string, remark?: string) => decideRow(ng, r, 'PIC', { pic_decision: d, ...(remark ? { pic_remark: remark } : {}) }).row!
  const submit = (v: Record<string, any>) => calc(startReview(pi, v))
  // Round 1: the PIC raises two points (numbered 1, 2); the vendor gives plans; the PIC accepts them.
  const v1 = calc({ inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'OK', msil_status: 'NG' }] })
  const p1 = newRowFor(ng, 'PIC', v1)
  assert.deepEqual(p1, { round: 1, point_no: 1, raised_by: 'PIC' })
  const v2 = calc({ ...v1, ng_rows: [{ ...p1, cat: 'Dimension', obs: 'Hole offset' }] })
  assert.deepEqual(newRowFor(ng, 'PIC', v2), { round: 1, point_no: 2, raised_by: 'PIC' })
  assert.equal(sendBackDue(pi, v2, extra), true, 'plan owed')
  assert.deepEqual(owners(v2), [['p-1', 'Vendor:plan']], 'a point the PIC raised: its action plan is with the vendor')
  assert.deepEqual([counts(v2, 'PIC'), counts(v2, 'Vendor')], [[0, 1], [1, 0]])
  assert.equal(cellEditable(ng, col('plan'), v2.ng_rows[0], 'Vendor', 'Sent back', rowRuleFor(pi, v2, extra)), true)
  const s1 = submit({ ...v2, ng_rows: [{ ...p1, cat: 'Dimension', obs: 'Hole offset', date: '2026-11-25', plan: 'Re-cut' }, { round: 1, point_no: 2, raised_by: 'PIC', cat: 'Material', obs: 'Grade', date: '2026-11-25', plan: 'New lot' }] })
  assert.deepEqual(rowsToStart(pi, s1, extra).map((f) => f.key), ['reinspection'], 'Dec 8: no wait for the PIC')
  assert.deepEqual(owners(s1), [['p-1', 'PIC:plan-review'], ['p-2', 'PIC:plan-review']], 'plans sent: with the PIC for review')
  assert.deepEqual([counts(s1, 'PIC'), counts(s1, 'Vendor')], [[2, 0], [0, 2]])
  {
    // Client's screenshot (Dec 10): round 2 opened while the plans wait for the PIC; the vendor closes point 1 early.
    // Point 1: plan with the PIC + closure given (reviewed after the plan); point 2: plan with the PIC + closure with the vendor.
    const early = calc(carryRows(pi, re, { ...s1, reinspection: [newRowFor(re, 'System', s1)] }, extra))
    const closedEarly = submit({ ...early, ng_rows: early.ng_rows.map((r: any) => (r.round === 2 && r.point_no === 1 ? { ...r, vendor_closure: 'Done', vendor_judgment: 'Closed', closed_on: '2026-11-19' } : r)) })
    assert.deepEqual(owners(closedEarly), [['p-1', 'PIC:plan-review + PIC:closure-review(waiting)'], ['p-2', 'PIC:plan-review + Vendor:closure']])
    // The PIC has 2 plans to review (the early closure is not counted until its plan is accepted); the vendor 1 closure.
    assert.deepEqual([counts(closedEarly, 'PIC'), counts(closedEarly, 'Vendor')], [[2, 1], [1, 2]])
  }
  const v3 = calc({ ...s1, ng_rows: s1.ng_rows.map((r: any) => pic(r, 'Accept')) })
  assert.deepEqual(rowsToStart(pi, v3, extra).map((f) => f.key), ['reinspection'])
  const v4 = calc(carryRows(pi, re, { ...v3, reinspection: [newRowFor(re, 'System', v3)] }, extra))
  const r2 = v4.ng_rows.filter((r: any) => r.round === 2)
  assert.deepEqual(r2.map((r: any) => [r.point_no, r.cat, r.carried]), [[1, 'Dimension', 1], [2, 'Material', 1]])
  assert.deepEqual(owners(v4), [['p-1', 'Vendor:closure'], ['p-2', 'Vendor:closure']], 'plans accepted: the closures are with the vendor')
  // Live closure: each carried point brings its timeline; its status is worked out against it (today 20 Nov).
  assert.deepEqual(r2.map((r: any) => [r.pt_first_due, r.pt_due, r.pt_status]), [['2026-11-25', '2026-11-25', 'Due this week'], ['2026-11-25', '2026-11-25', 'Due this week']])
  // The re-inspection's actual date and evidence are owed once its target date has come (needed to close the round).
  const reCol = (k: string) => re.columns!.find((c) => c.key === k)!
  assert.equal(reCol('evidence').requiredRule, undefined, 'evidence optional (client, Dec 8: company policy)')
  assert.equal(reCol('vendor_date').enteredBy, 'System', 'the re-inspection date is the latest "Closed on" of its points (not editable)')
  assert.equal(v4.inspection_status, 'NG')
  // A closure is owed only once its date has come (Dec 8): before 25 Nov the form stays with MSIL; on the date it returns.
  assert.equal(sendBackDue(pi, v4, { ...extra, today: '2026-11-20' }), false, 'closure not due yet (today 20 Nov, timeline 25 Nov)')
  const on25 = { ...extra, today: '2026-11-25' }
  assert.equal(sendBackDue(pi, evaluateCalculatedFields(pi, v4, undefined, '2026-12-01', '2026-11-25', on25), on25), true, 'closure owed on its date')
  const rule4 = rowRuleFor(pi, v4, { ...extra, today: '2026-11-20' })
  assert.equal(cellEditable(ng, col('obs'), r2[0], 'PIC', 'Submitted', rule4), false, 'a carried point keeps its observation')
  assert.equal(rule4(col('plan').showRule!, r2[0]), false, 'no new plan unless not closed')
  // Vendor: both closed → with the PIC. MSIL accepts point 1 (closed), rejects point 2 (not closed) → new plan owed.
  const s2 = submit({ ...v4, ng_rows: [...v3.ng_rows, ...r2.map((r: any) => ({ ...r, vendor_closure: 'Done', vendor_judgment: 'Closed' }))] })
  assert.deepEqual(s2.ng_rows.slice(2).map((r: any) => r._stage), [0, 0])
  assert.deepEqual(owners(s2), [['p-1', 'PIC:closure-review'], ['p-2', 'PIC:closure-review']], 'closed by the vendor: with the PIC for review')
  const c1 = pic(s2.ng_rows[2], 'Accept'); const c2 = pic(s2.ng_rows[3], 'Reject', 'Grade cert missing')
  // Client, Dec 28 (the 11 Dec flow): a closure kept open is recorded on its row ("Closure rejected"); the accepted plan stays.
  assert.equal(c1.pic_judgment, 'Accept'); assert.deepEqual([c2.pic_judgment, c2.vendor_judgment, c2.reclosing ?? '', c2._stage, c2.pic_remark], ['Reject', 'Closed', '', -1, 'Grade cert missing'])
  const v5 = calc({ ...s2, ng_rows: [...v3.ng_rows, c1, c2] })
  assert.equal(v5.inspection_status, 'NG')
  assert.equal(v5.ng_rows[3].pt_status, 'Closure rejected')
  assert.deepEqual(owners(v5), [['p-1', ''], ['p-2', 'Vendor:closure-rejected']], 'point 1 closed (nothing open); point 2: closure rejected, with the vendor')
  assert.deepEqual([counts(v5, 'PIC'), counts(v5, 'Vendor')], [[0, 1], [1, 0]])
  const rule5 = rowRuleFor(pi, v5, extra)
  // The vendor gives a vendor comment and a new target date on that row (its closure stays as given, locked); MSIL
  // reviews them like an action plan, and the point is closed in the NEXT round (round 3).
  assert.deepEqual([rule5(col('plan').showRule!, c2), rule5(col('plan').requiredRule!, c2), rule5(col('date').requiredRule!, c2), rule5(col('vendor_judgment').lockRule!, c2)], [true, true, true, true], 'a vendor comment + new target date; the closure on this row is locked')
  assert.deepEqual([rule5(col('plan').altLabel!.when, c2), rule5(col('date').altLabel!.when, c2)], [true, true], '"Vendor comment" / "New target date"')
  assert.equal(rule5(col('reclose_comment').showRule!, c2), false, 'no separate comment / date pair')
  assert.deepEqual(newRowFor(ng, 'PIC', v5), { round: 2, point_no: 3, raised_by: 'PIC' }, 'new points in any round')
  const s3 = submit({ ...v5, ng_rows: [...v3.ng_rows, c1, { ...c2, plan: 'Cert from the mill requested', date: '2026-11-28' }] })
  assert.deepEqual(owners(s3), [['p-1', ''], ['p-2', 'PIC:plan-review']], 'the comment and date go to MSIL for review')
  assert.deepEqual(rowsToStart(pi, s3, extra).map((f) => f.key), ['reinspection'], 'round 3 opens (as for any new plan)')
  // MSIL sends the comment back once: the vendor revises it; then accepts it.
  const sb = pic(s3.ng_rows[3], 'Reject', 'Give the mill name')
  assert.deepEqual([sb._stage, sb.pic_judgment], [-1, 'Reject'], 'still the kept-open closure, back with the vendor')
  const same = submit({ ...s3, ng_rows: [...s3.ng_rows.slice(0, 3), sb] })
  assert.equal(same.ng_rows[3]._stage, -1, 'not sent again unchanged')
  const s3b = submit({ ...s3, ng_rows: [...s3.ng_rows.slice(0, 3), { ...sb, plan: 'Cert from Tata mill requested' }] })
  const ok3 = pic(s3b.ng_rows[3], 'Accept')
  assert.deepEqual([ok3.pic_judgment, ok3.pic_decision], ['Reject', 'Accept'], 'accepting the comment does not close the point')
  const v6 = calc({ ...s3b, ng_rows: [...s3b.ng_rows.slice(0, 3), ok3] })
  assert.equal(v6.ng_rows[3].pt_status, 'New target date given')
  assert.equal(v6.inspection_status, 'NG')
  const v7 = calc(carryRows(pi, re, { ...v6, reinspection: [...v6.reinspection, newRowFor(re, 'System', v6)] }, extra))
  const r3 = v7.ng_rows.filter((r: any) => r.round === 3)
  assert.deepEqual(r3.map((r: any) => [r.point_no, r.carried, r.pt_first_due, r.pt_due, r.plan_ok, r.pt_plan]), [[2, 2, '2026-11-25', '2026-11-28', 'Accept', 'New lot']], 'round 3: point 2 with its new date; its accepted action plan and original timeline kept')
  assert.deepEqual(owners(v7), [['p-1', ''], ['p-2', 'Vendor:closure']], 'the closure is with the vendor, in round 3')
  // Round 3: the vendor closes it; MSIL closes it → OK, case closed.
  const s4 = submit({ ...v7, ng_rows: v7.ng_rows.map((r: any) => (r.round === 3 ? { ...r, vendor_closure: 'Cert', vendor_judgment: 'Closed', closed_on: '2026-11-27' } : r)) })
  assert.deepEqual(owners(s4), [['p-1', ''], ['p-2', 'PIC:closure-review']])
  const v8a = calc({ ...s4, ng_rows: s4.ng_rows.map((r: any) => (r.round === 3 ? pic(r, 'Accept') : r)) })
  assert.equal(v8a.ng_rows.find((r: any) => r.round === 3).pt_status, 'Closed late', 'against its original timeline')
  const v8 = calc({ ...v8a, reinspection: v8a.reinspection.map((r: any) => ({ ...r, vendor_date: '2026-11-27', evidence: 'r.pdf' })) })
  assert.equal(v8.inspection_status, 'OK')
  assert.equal(v8.case_status, 'Closed')
  assert.deepEqual(owners(v8), [['p-1', ''], ['p-2', '']], 'all closed: nothing pending on anyone')
  assert.deepEqual([counts(v8, 'PIC'), counts(v8, 'Vendor')], [[0, 0], [0, 0]])
  assert.equal(rowsToStart(pi, v8, extra).length, 0)
  assert.equal(sendBackDue(pi, v8, extra), false)
})

t('Part inspection (client, Dec 29): column groups list every shown column once; a closure kept open reads as one cell (display only)', async () => {
  const { rowRuleFor, evaluateCalculatedFields } = await import('../src/engine')
  const pi = PP_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const ng = pi.fields.find((f) => f.key === 'ng_rows')!
  const keys = ng.columns!.filter((c) => !c.shareCellWith && !(c.visibleTo && c.visibleTo.length === 1 && c.visibleTo[0] === 'System') && c.key !== 'round').map((c) => c.key)
  for (const [name, gs] of Object.entries(ng.columnGroups!)) {
    const listed = gs!.flatMap((g) => g.keys)
    assert.equal(new Set(listed).size, listed.length, `${name}: a column in two groups`)
    for (const k of listed) assert.ok(ng.columns!.some((c) => c.key === k), `${name}: no column ${k}`)
    if (name === 'later') assert.deepEqual(keys.filter((k) => !listed.includes(k)), [], 'later rounds: every shown column in a group')
  }
  const later = ng.columnGroups!.later!.flatMap((g) => g.keys)
  const at = (k: string) => later.indexOf(k)
  assert.ok(at('late_reason') < at('pic_judgment') && at('pic_remark') < at('date') && at('date') < at('plan') && at('plan') < at('mrd_remark'), 'closure → PIC review → new date, vendor comment, beyond MRD')
  const first = ng.columnGroups!.first.flatMap((g) => g.keys)
  assert.ok(first.indexOf('plan') < first.indexOf('pic_decision'), 'round 1 keeps plan before its review')
  const extra = { ...ruleExtra2(pi, {}), mrd: '2026-12-31' }
  const v = evaluateCalculatedFields(pi, { inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'OK', msil_status: 'NG' }],
    ng_rows: [{ round: 2, point_no: 1, carried: 1, raised_by: 'PIC', obs: 'x', vendor_judgment: 'Closed', vendor_closure: 'Done', closed_on: '2026-12-20', pic_judgment: 'Reject', pt_first_due: '2026-12-25' }] }, undefined, '2026-12-31', '2026-12-10', extra)
  const rule = rowRuleFor(pi, v, extra)
  const r = v.ng_rows[0]
  const col = (k: string) => ng.columns!.find((c) => c.key === k)!
  assert.ok(rule(col('vendor_judgment').readAs!.when, r), 'reads "Closure rejected by MSIL"')
  assert.equal(col('vendor_judgment').readAs!.text, 'Closure rejected by MSIL')
  assert.ok(rule(col('vendor_closure').readAs!.when, r) && !col('vendor_closure').readAs!.text, 'old comment blanked on screen')
  assert.equal(r.vendor_closure, 'Done', 'value kept')
  assert.equal(r.pt_status, 'Closure rejected', 'status unchanged')
})
t('Part inspection (client, Dec 28): Submit sends the complete points only; the others stay with the vendor, open, and the note names what they still need', async () => {
  const { startReview, submitNote, rowRuleFor, evaluateCalculatedFields, cellEditable } = await import('../src/engine')
  const pi = PP_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const ng = pi.fields.find((f) => f.key === 'ng_rows')!
  const extra = { ...ruleExtra2(pi, {}), mrd: '2026-12-31' }
  const pt = (n: number, o: any = {}) => ({ round: 1, point_no: n, raised_by: 'PIC', cat: 'Dimension', obs: `obs ${n}`, ...o })
  const v = evaluateCalculatedFields(pi, { inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'OK', msil_status: 'NG' }],
    ng_rows: [pt(1, { plan: 'Re-cut', date: '2026-12-20' }), pt(2), pt(3, { plan: 'New lot', date: '2026-12-21' }), pt(4, { plan: 'Shim' })] }, undefined, '2026-12-31', '2026-12-10', extra)
  const rule = rowRuleFor(pi, v, extra)
  const after = startReview(pi, v, undefined, undefined, undefined, rule)
  assert.deepEqual(after.ng_rows.map((r: any) => r._stage ?? -1), [0, -1, 0, -1], 'points 1 and 3 go; 2 and 4 stay')
  assert.deepEqual(after.ng_rows.map((r: any) => cellEditable(ng, ng.columns!.find((c) => c.key === 'plan')!, r, 'Vendor', 'Submitted', rule)), [false, true, false, true], 'still open for the vendor')
  const n = submitNote(ng, v.ng_rows, after.ng_rows, 'Vendor', 'Sent back', rule)!
  assert.equal(n.text, '2 NG points sent to MSIL. With you: NG point 2 still needs correction timeline and action plan; NG point 4 still needs correction timeline.')
  const none = submitNote(ng, v.ng_rows.map((r: any) => ({ ...r, plan: undefined })), startReview(pi, { ...v, ng_rows: v.ng_rows.map((r: any) => ({ ...r, plan: undefined })) }, undefined, undefined, undefined, rule).ng_rows, 'Vendor', 'Sent back', rule)!
  assert.equal(none.sent, 0, 'nothing complete: nothing sent (the form refuses that Submit)')
  assert.equal(submitNote(PP_ACTIVITIES.find((a) => a.id === 'pp-9')!.fields.find((f) => f.key === 'non_ot_rows')!, [], [], 'Vendor', 'Draft'), null, 'only where configured (Part inspection)')
  const { halfFilledRow } = await import('../src/engine/rowReview')
  assert.equal(halfFilledRow(ng, v.ng_rows, 'Vendor', 'Sent back', rule), '', 'a point with its plan but no date does not hold the Submit up')
})

t('Rounds never stall: an accepted point with no plan (old data) goes back to the vendor; sample cases agree with their result', async () => {
  const { sendBackDue, evaluateCalculatedFields } = await import('../src/engine')
  for (const [id, table, plan] of [['pp-11', 'ng_rows', 'plan'], ['pp-9', 'non_ot_rows', 'action_plan'], ['mpp-1', 'non_otop_reasons', 'action_plan']] as const) {
    const def = PP_ACTIVITIES.find((a) => a.id === id)!
    const extra = { ...ruleExtra2(def, {}), mrd: '2026-12-01' }
    const base = id === 'pp-11' ? { inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'NG' }] } : id === 'pp-9' ? { ot_check: [{ actual_date: '2026-11-08', pic_status: 'Non-OT' }] } : { otop_check: [{ pic_status: 'Non-OTOP' }] }
    const v = evaluateCalculatedFields(def, { ...base, [table]: [{ round: 1, point_no: 1, raised_by: 'Vendor', pic_decision: 'Accept', _stage: 1, _outcome: 'Accepted' }] }, undefined, '2026-12-01', '2026-11-20', extra)
    assert.equal(v[plan], undefined)
    assert.equal(sendBackDue(def, v, extra), true, id)
  }
  const demo = buildDemoData(SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS)
  const pi = PP_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const pes = demo.entries.filter((x: any) => x.activityId === 'pp-11' && x.values.reinspection); assert.ok(pes.length > 0, 'sample has re-inspected cases')
  for (const e of pes) {
    const v = evaluateCalculatedFields(pi, e.values, undefined, '2026-12-01', '2026-11-20', { ...ruleExtra2(pi, {}), mrd: '2026-12-01' })
    // OK once the points re-inspected in round 2 are all accepted (a re-inspection only just opened has none yet).
    const r2 = v.ng_rows.filter((r: any) => r.round === 2)
    const closed = r2.length > 0 && r2.every((r: any) => r.pic_judgment === 'Accept')
    assert.equal(v.inspection_status, closed ? 'OK' : 'NG', e.partNo)
  }
})
t('v68 migration: Part inspection NG points get their round and "raised by"; earlier rounds become accepted rows; the current round keeps its state', () => {
  const base = { id: 'p', templateRowId: 'r', activityId: 'pp-11', partNo: 'X', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'Vendor' }
  const cyc = { cycle: 1, values: { ng_rows: [{ raised_by: 'PIC', cat: 'Dimension', obs: 'a', date: '2026-11-20', plan: 'p' }] }, rounds: [], closedAt: '', closedBy: 'PIC' }
  const e = { ...base, validationState: 'Submitted', values: { inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'NG', msil_status: 'NG' }], ng_rows: [{ raised_by: 'Vendor', cat: 'Material', obs: 'b', date: '2026-11-25', plan: 'q' }], reinspection: [{ msil_status: 'NG' }, {}] }, groupReviews: { 'ng-correction': { status: 'inReview', rounds: [{ round: 1, submittedBy: 'Vendor', submittedAt: '', snapshot: {} }], cycles: [cyc] } } }
  const out = migrateStore({ activities: PP_ACTIVITIES, entries: [e], masterLists: SEED_MASTER_LISTS }, 67, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  const rows = out.entries[0].values.ng_rows
  assert.deepEqual(rows.map((r: any) => [r.round, r.raised_by, r._stage ?? -1, r.pic_decision ?? '', r.point_no, r.carried ?? 0, r.pic_judgment ?? '']), [
    [1, 'PIC', 1, 'Accept', 1, 0, ''], [2, 'PIC', 1, 'Accept', 1, 1, 'Reject'], [2, 'Vendor', 0, '', 2, 0, ''], [3, 'PIC', -1, '', 1, 2, ''], [3, 'Vendor', -1, '', 2, 2, '']])
  const again = migrateStore(out, 67, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  assert.deepEqual(again.entries[0].values.ng_rows, rows)
})

t('v69 migration: Part inspection points left with the vendor follow the form (approved → accepted; submitted + complete → with the PIC)', () => {
  const base = { templateRowId: 'r', activityId: 'pp-11', partNo: 'X', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'Vendor' }
  const row = { round: 1, raised_by: 'Vendor', cat: 'Dimension', obs: 'a', date: '2026-11-20', plan: 'p' }
  const es = [
    { ...base, id: 'a', validationState: 'Approved', values: { ng_rows: [row] } },
    { ...base, id: 's', validationState: 'Submitted', values: { ng_rows: [row, { round: 1, raised_by: 'PIC', cat: 'Material', obs: 'b' }] } },
    { ...base, id: 'b', validationState: 'Sent back', values: { ng_rows: [row] } }
  ]
  const out = migrateStore({ activities: PP_ACTIVITIES, entries: es, masterLists: SEED_MASTER_LISTS }, 68, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  const st = (id: string) => out.entries.find((e: any) => e.id === id).values.ng_rows.map((r: any) => r._stage ?? -1)
  assert.deepEqual(st('a'), [1])
  assert.deepEqual(st('s'), [0, -1])
  assert.deepEqual(st('b'), [-1])
  // The PIC's point still needs the vendor's plan: the submitted form goes back to the vendor.
  assert.equal(out.entries.find((e: any) => e.id === 's').validationState, 'Sent back')
  assert.equal(out.entries.find((e: any) => e.id === 'a').validationState, 'Approved')
})

t('Part inspection round cards: first inspection in round 1, re-inspection n in round n + 1; its target date is the round\'s latest timeline; a missed target asks for a delay reason', async () => {
  const { evaluateCalculatedFields, newRowFor, rowRuleFor } = await import('../src/engine')
  const pi = PP_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const f = (k: string) => pi.fields.find((x) => x.key === k)!
  assert.equal(f('first_inspection').showUnderGroupsOf, 'ng_rows')
  assert.equal(f('first_inspection').groupOffset, 0)
  assert.equal(f('reinspection').groupOffset, 1)
  assert.equal(pi.fields.some((x) => x.key === 'delay_reason'), false)
  const extra = { ...ruleExtra2(pi, {}), mrd: '2026-12-01', today: '2026-11-20' }
  const v = evaluateCalculatedFields(pi, { inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'NG', msil_status: 'NG' }], ng_rows: [{ round: 1, date: '2026-11-24', plan: 'a', pic_decision: 'Accept' }, { round: 1, date: '2026-11-26', plan: 'b', pic_decision: 'Accept' }] }, undefined, '2026-12-01', '2026-11-20', extra)
  assert.equal(v.next_target, '2026-11-26')
  assert.deepEqual(newRowFor(f('reinspection'), 'System', v), { target_date: '2026-11-26' })
  const rule = rowRuleFor(pi, v, extra)
  // Client, Dec 10: no delay remark on a re-inspection strip (its NG points give their own reasons); a remark given
  // earlier is still shown, never asked.
  const reason = f('reinspection').columns!.find((c) => c.key === 'remark')!
  assert.equal(rule(reason.showRule!, { target_date: '2026-11-26', vendor_date: '2026-11-27' }), false, 'inspected late: asked on the points')
  assert.equal(reason.requiredRule, undefined)
  assert.equal(rule(reason.showRule!, { target_date: '2026-11-26', vendor_date: '2026-11-27', remark: 'old' }), true, 'old data still shown')
  assert.equal(rule(reason.showRule!, { target_date: '2026-11-26', vendor_date: '2026-11-25' }), false, 'on time')
  // Dec 8 (as OTOP): only the actual makes a delay; an overdue point is asked on the point itself.
  assert.equal(rule(reason.showRule!, { target_date: '2026-11-18' }), false, 'not re-inspected yet, past the target: asked on the points')
  assert.deepEqual(f('first_inspection').columns!.filter((c) => c.key === 'reason' || c.key === 'remark').map((c) => !!c.showRule), [true, true])
  assert.equal(f('first_inspection').isDelayReason, true)
})

t('v71 migration: the first-inspection delay reason moves into its row; re-inspection rows get their round\'s target date', () => {
  const e = { id: 'p', templateRowId: 'r', activityId: 'pp-11', partNo: 'X', validationState: 'Draft', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'Vendor', values: { inspection_applicability: 'Y', first_inspection: [{ vendor_date: '2026-11-12' }], delay_reason: [{ reason: 'Fixture late', remark: 'Supplier' }], ng_rows: [{ round: 1, raised_by: 'Vendor', date: '2026-11-24', pic_decision: 'Accept', _stage: 1 }], reinspection: [{ vendor_status: 'OK' }] } }
  const out = migrateStore({ activities: PP_ACTIVITIES, entries: [e], masterLists: SEED_MASTER_LISTS }, 70, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  const v = out.entries[0].values
  assert.deepEqual(v.first_inspection, [{ vendor_date: '2026-11-12', reason: 'Fixture late', remark: 'Supplier' }])
  assert.equal('delay_reason' in v, false)
  assert.equal(v.reinspection[0].target_date, '2026-11-24')
  assert.deepEqual(migrateStore(out, 70, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS }).entries[0].values, v)
})

t('Part inspection: a late re-inspection never blocks the save for a delay remark (client, Dec 10: its NG points give the reasons)', async () => {
  const { validateSave } = await import('../src/engine')
  const pi = PP_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const extra = { ...ruleExtra2(pi, {}), mrd: '2026-12-01', today: '2026-11-20' }
  const entry = { values: {}, validationState: 'Submitted' as const }
  const base = { inspection_applicability: 'Y', first_inspection: [{ vendor_date: '2026-10-18', ecn: 'E', vendor_status: 'NG', msil_status: 'NG' }], ng_rows: [{ round: 1, raised_by: 'Vendor', cat: 'Dimension', obs: 'x', date: '2026-10-29', plan: 'p', pic_decision: 'Accept', _stage: 1, _outcome: 'Accepted' }] }
  const late = { ...base, reinspection: [{ target_date: '2026-10-29', vendor_date: '2026-10-30', vendor_status: 'OK', evidence: 'r.pdf' }] }
  const msgs = (v: Record<string, any>) => validateSave(pi, entry, v, undefined, extra, { persona: 'Vendor', mandatory: true }).issues.filter((i) => i.severity === 'block').map((i) => i.message).join(' | ')
  assert.doesNotMatch(msgs(late), /Delay remark/)
  assert.doesNotMatch(msgs({ ...base, reinspection: [{ ...late.reinspection[0], remark: 'Late fixture' }] }), /Delay/)
  assert.doesNotMatch(msgs({ ...base, reinspection: [{ ...late.reinspection[0], vendor_date: '2026-10-28' }] }), /Delay/)
})

t('v66 migration: Part inspection date / status → the vendor side of the first inspection; re-verification → the PIC side of re-inspection 1', () => {
  const e = { id: 'p', templateRowId: 'r', activityId: 'pp-11', partNo: 'X', validationState: 'Submitted', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'Vendor', values: { inspection_applicability: 'Y', inspection_actual_date: '2026-11-08', inspection_completed: 'Y', inspection_status: 'NG', ng_rows: [{ cat: 'Dimension', obs: 'x', date: '2026-11-25' }], reverification_date: '2026-11-26', reverification_status: 'NG' } }
  const out = migrateStore({ activities: PP_ACTIVITIES, entries: [e], masterLists: SEED_MASTER_LISTS }, 65, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  const v = out.entries[0].values
  assert.deepEqual(v.first_inspection, [{ vendor_date: '2026-11-08', vendor_status: 'NG' }])
  assert.deepEqual(v.reinspection, [{ msil_date: '2026-11-26', target_date: '2026-11-25' }])
  assert.deepEqual(v.ng_rows, [{ cat: 'Dimension', obs: 'x', date: '2026-11-25', round: 1, raised_by: 'Vendor', point_no: 1 }, { point_no: 1, raised_by: 'Vendor', cat: 'Dimension', obs: 'x', round: 2, carried: 1, _carry: 'reinspection:1', _kept: ['point_no', 'raised_by', 'cat', 'obs'], pic_judgment: 'Reject', date: '2026-11-25', _stage: 1, pic_decision: 'Accept', _outcome: 'Accepted', pt_due: '2026-11-25', pt_first_due: '2026-11-25' }])
  for (const k of ['inspection_actual_date', 'inspection_completed', 'reverification_date', 'reverification_status']) assert.equal(k in v, false, k)
  const again = migrateStore(out, 65, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  assert.deepEqual(again.entries[0].values, v)
})

t('Send back: a whole SOR form sent back returns its open points to the vendor; closed points stay closed', async () => {
  const { returnOpenRows, cellEditable, reviewFields } = await import('../src/engine')
  const sor = PP_ACTIVITIES.find((a) => a.id === 'pp-3')!
  const f = reviewFields(sor)[0]
  const values = { disagreed_points: [{ _sl: '1.1', requirement: 'a', reason: 'b', _stage: 0 }, { _sl: '1.2', requirement: 'c', reason: 'd', _stage: 3, _outcome: 'Accepted' }] }
  const out = returnOpenRows(sor, values, 'PIC', 'Counts are wrong')
  assert.equal(out.disagreed_points[0]._stage, -1)
  assert.deepEqual(out.disagreed_points[0]._note, { by: 'PIC', text: 'Counts are wrong' })
  assert.equal(out.disagreed_points[1]._stage, 3)
  const col = f.columns!.find((c) => c.key === 'requirement')!
  assert.equal(cellEditable(f, col, out.disagreed_points[0], 'Vendor', 'Sent back'), true)
  assert.equal(cellEditable(f, col, out.disagreed_points[1], 'Vendor', 'Sent back'), false)
})

t('Send back: after any send-back, every field of the role it went back to is editable (all activities)', async () => {
  const { canEditField, evaluateFieldStates, groupFieldKeys } = await import('../src/engine')
  for (const a of SEED_ACTIVITIES) {
    // Earlier dates of a chain filled (a later date stays closed until the earlier one is entered).
    const dates = Object.fromEntries(a.fields.filter((f) => f.type === 'date').map((f) => [f.key, '2026-01-01']))
    const states = evaluateFieldStates(a.fields, dates, { ...ruleExtra2(a, undefined), def: a })
    for (const role of ['Vendor', 'PIC']) {
      // (A field locked once submitted — FieldDefinition.lockOnceSubmitted — stays locked by design.)
      const own = a.fields.filter((f) => f.enteredBy === role && !f.calc && !f.pullFrom && !f.hiddenFromForm && !f.lockOnceSubmitted && f.source !== 'calculated' && states[f.key]?.visible !== false)
      for (const f of own) assert.ok(canEditField(f, role, { validationState: 'Sent back' }, states[f.key], (a.groupReviews ?? []).some((g) => groupFieldKeys(a, g).includes(f.key))), `${a.id} ${f.key} (${role})`)
    }
  }
})

t('Count-generated tables: a count of 0 means nothing to fill (SOR Adherence under implementation = 0)', async () => {
  const { fieldMissing } = await import('../src/engine')
  const f = SOR_ADHERENCE.fields.find((x) => x.key === 'agreed_under_points')!
  assert.equal(fieldMissing(f, []), null)
  assert.ok(fieldMissing(f, [{ _sl: '1.1', sor_category: 'Plastic' }]))
})

t('Sample data: an activity that reads another one follows it (no data before the source is approved, then the same rows)', async () => {
  const { pulledTableRows } = await import('../src/engine')
  const d = buildDemoData(SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS)
  for (const def of SEED_ACTIVITIES) {
    const pulls = def.fields.filter((f) => f.derivedRows?.from === 'activity')
    for (const e of d.entries.filter((x) => x.activityId === def.id)) {
      for (const f of pulls) {
        const src = d.entries.find((x) => x.activityId === f.derivedRows!.activityId && x.partNo === e.partNo)
        assert.equal(src?.validationState, 'Approved', `${def.id} ${e.partNo}: source not approved`)
        if (!e.values[f.key]) continue
        const want = pulledTableRows(f, SEED_ACTIVITIES, src!.values[f.derivedRows!.fieldKey]).rows
        assert.equal(e.values[f.key].length, want.length, `${def.id} ${e.partNo}`)
      }
    }
  }
})

t('v63 migration: an old stored SOR definition is replaced; old point columns mapped; stuck submitted points go to the PIC', () => {
  const seedSor = PP_ACTIVITIES.find((a) => a.id === 'pp-3')!
  const old = { ...seedSor, fields: seedSor.fields.map((f) => (f.key === 'disagreed_points' ? { ...f, rowNoun: undefined, label: 'old' } : f)) }
  const rows = [{ _sl: '1.1', requirement: 'A', reason: 'A', _stage: -1 }, { _sl: '1.2', requirement: 'B', reason: 'B', pic_decision: 'Reject', pic_reject_remark: 'fix', _stage: -1, _note: { by: 'PIC', text: 'fix' } }]
  const e = { id: 'p', templateRowId: 'r', activityId: 'pp-3', partNo: 'X', validationState: 'Submitted', history: [], currentStepIndex: 1, updatedAt: '', updatedBy: 'Vendor', values: { disagreed_points: rows } }
  const out = migrateStore({ activities: [old], entries: [e], masterLists: SEED_MASTER_LISTS }, 62, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  assert.equal(out.activities.find((a: any) => a.id === 'pp-3').fields.find((f: any) => f.key === 'disagreed_points').rowNoun, 'point')
  const p = out.entries[0].values.disagreed_points
  assert.equal(p[0]._stage, 0)
  assert.equal(p[1]._stage, -1)
  assert.equal(p[1].pic_decision, 'Send back')
  assert.equal(p[1].pic_remark, 'fix')
  assert.equal('pic_reject_remark' in p[1], false)
})

t('E-Doc: no system integration — every E-Doc field on a form is entered by the PIC; approval status Approved / Pending / Rejected', () => {
  for (const a of SEED_ACTIVITIES) {
    if (a.deviation) assert.equal(a.deviation.fetchStatus, false, `${a.id} deviation fetch`)
    for (const f of a.fields) {
      if (f.dataOnly) continue
      assert.notEqual(f.source, 'edoc', `${a.id} ${f.key}`)
      if (/approval_status|deviation_status/.test(f.key) && f.type === 'dropdown') {
        // Homologation uses the client's wording for its E-Doc status (Approved / Under approval / Rejected).
        assert.deepEqual(f.options, ['mpp-7', 'sop-9'].includes(a.id) ? ['Approved', 'Under approval', 'Rejected'] : ['Approved', 'Pending', 'Rejected'], `${a.id} ${f.key}`)
        assert.equal(f.enteredBy, 'PIC', `${a.id} ${f.key}`)
      }
    }
  }
  const old = { id: 'mpp-10x', name: 'x', fields: [{ key: 'deviation_approval_status', label: 's', type: 'dropdown', options: ['Approved', 'Rejected', 'Pending', 'In progress'], enteredBy: 'System', source: 'edoc' }] } as any
  const e = { id: 'e', templateRowId: 'r', activityId: 'mpp-10x', partNo: 'P', values: { deviation_approval_status: 'In progress' }, validationState: 'Draft', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: '' } as any
  const out = migrateStore({ activities: [old], entries: [e], masterLists: SEED_MASTER_LISTS }, 63, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  const f = out.activities[0].fields[0]
  assert.equal(f.enteredBy, 'PIC'); assert.equal(f.source, 'manual'); assert.deepEqual(f.options, ['Approved', 'Pending', 'Rejected'])
  assert.equal(out.entries[0].values.deviation_approval_status, 'Pending')
})

t('PPVT: exactly the columns of the client sheet; Vendor never sees the PIC values or the classification', () => {
  const pv = PP_ACTIVITIES.find((a) => a.id === 'sop-15')!
  const cols = (k: string) => pv.fields.find((f) => f.key === k)!.columns!.map((c) => c.key)
  assert.deepEqual(cols('ppvt_self'), ['volume_current', 'volume_other', 'volume_total', 'capacity_observed', 'target_date', 'capacity_status', 'quality_status', 'overall_status', 'capacity_issue', 'shortage', 'capacity_action_plan', 'capacity_target_date', 'quality_issue', 'quality_action_plan', 'rejection_pct', 'quality_target_date'])
  assert.deepEqual(cols('ppvt_msil'), ['volume_current', 'volume_other', 'volume_total', 'capacity_observed', 'capacity_status', 'quality_status', 'overall_status', 'capacity_issue', 'shortage', 'quality_issue', 'rejection_pct'])
  assert.deepEqual(cols('reverification_cycles'), ['requirement', 'current_status', 'capacity_cm_category', 'quality_concern_category', 'case_status', 'target_date_if_pending', 'capacity_impl_date', 'quality_impl_date'])
  for (const k of ['ppvt_msil', 'vendor_accuracy', 'final_ppvt_result']) {
    const h = pv.fields.find((f) => f.key === k)!.hiddenFrom!
    assert.ok(h.roles.includes('Vendor') && !h.when, `${k} never shown to the Vendor`)
  }
  assert.deepEqual(pv.fields.find((f) => f.key === 'ppvt_self')!.groupTitles, { first: 'PPVT', next: 'Re-PPVT {n}' })
})
t('PPVT cycles: the PIC\'s Re-PPVT or Countermeasure Verification starts the next cycle (back to the Vendor); OK As It Is ends it; nothing starts before the PIC classifies; MSIL scope starts the PIC\'s next check too', async () => {
  const { rowsToStart, sendBackDue } = await import('../src/engine')
  const pv = PP_ACTIVITIES.find((a) => a.id === 'sop-15')!
  const extra = ruleExtra2(pv, undefined)
  const calc = (v: Record<string, any>) => evaluateCalculatedFields(pv, v, part, '2027-01-15', '2026-11-30', { ...extra, mrd: '2027-01-15' })
  const keys = (v: any) => rowsToStart(pv, calc(v), extra).map((f) => f.key).sort()
  const ng = { volume_current: 675, volume_other: 100, capacity_observed: 600, target_date: '2026-11-20', quality_status: 'NG', capacity_target_date: '2026-12-10', quality_target_date: '2026-12-20' }
  // NG cycle, not classified yet: only its classification row starts.
  assert.deepEqual(keys({ ppvt_self: [ng] }), ['reverification_cycles'])
  assert.deepEqual(keys({ ppvt_self: [ng], reverification_cycles: [{}] }), [])
  // The PIC's requirement decides.
  for (const req of ['Re-PPVT', 'Countermeasure Verification']) assert.deepEqual(keys({ ppvt_self: [ng], reverification_cycles: [{ requirement: req }] }), ['ppvt_self'], req)
  assert.deepEqual(keys({ ppvt_self: [ng], reverification_cycles: [{ requirement: 'OK As It Is' }] }), [])
  // No target dates from the Vendor yet: no new cycle.
  assert.deepEqual(keys({ ppvt_self: [{ ...ng, quality_target_date: '' }], reverification_cycles: [{ requirement: 'Re-PPVT' }] }), [])
  // A new cycle started: nothing more starts on the next save.
  assert.deepEqual(keys({ ppvt_self: [ng, {}], reverification_cycles: [{ requirement: 'Re-PPVT' }] }), [])
  // OK: nothing starts.
  assert.deepEqual(keys({ ppvt_self: [{ volume_current: 675, capacity_observed: 700, quality_status: 'OK' }] }), [])
  // MSIL scope: the PIC's next check starts with the Vendor's next PPVT.
  const pic = { volume_current: 675, volume_other: 100, capacity_observed: 600, quality_status: 'NG' }
  assert.deepEqual(keys({ msil_scope: 'MSIL scope', ppvt_self: [ng], ppvt_msil: [pic], reverification_cycles: [{ requirement: 'Re-PPVT' }] }), ['ppvt_msil', 'ppvt_self'])
  assert.match(pv.fields.find((f) => f.key === 'ppvt_self')!.nextRow!.sendBack!, /cycle/)
  // MSIL scope, Vendor OK but PIC capacity NG: back to the Vendor for the capacity plan and target date.
  const vok = { volume_current: 675, capacity_observed: 700, quality_status: 'OK' }
  const pcap = { volume_current: 675, capacity_observed: 600, quality_status: 'OK' }
  assert.equal(sendBackDue(pv, calc({ msil_scope: 'MSIL scope', ppvt_self: [vok], ppvt_msil: [pcap] }), extra), true)
  assert.equal(sendBackDue(pv, calc({ msil_scope: 'MSIL scope', ppvt_self: [{ ...vok, capacity_target_date: '2026-12-10' }], ppvt_msil: [pcap] }), extra), false)
})
t('v65 migration: PPVT values in the 7-stage shape', () => {
  const e = { id: 'e', templateRowId: 'r', activityId: 'sop-15', partNo: 'P', validationState: 'Submitted', history: [], currentStepIndex: 1, updatedAt: '', updatedBy: '',
    values: { pic_verification_done: 'Y', ppvt_self: [{ volume: 1, ok_ng_details: 'x', ng_category: 'Red' }], ppvt_msil: [{ volume: 2, planned_date: '2026-01-01' }], reverification_cycles: [{ requirement: 'Re-PPVT', broad_quality_cm_category: 'y' }] } } as any
  const out = migrateStore({ activities: [], entries: [e], masterLists: SEED_MASTER_LISTS }, 64, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  const v = out.entries[0].values
  assert.deepEqual(v.ppvt_self, [{ volume: 1, ng_remark: 'x' }])
  assert.deepEqual(v.ppvt_msil, [{ volume: 2, verification_done: 'Y' }])
  assert.deepEqual(v.reverification_cycles, [{ requirement: 'Re-PPVT' }])
  assert.equal('pic_verification_done' in v, false)
})

section('MRD is the deciding date: beyond-MRD deviation, reason and alert on every activity')
t('"Latest date on the form": dates people enter (fields and table cells), never calculated or system-filled ones', async () => {
  const { enteredDates, latestEnteredDate, resolveOperand, buildRuleCtx } = await import('../src/engine')
  const fields = [
    { key: 'a', label: 'A', type: 'date', enteredBy: 'Vendor', mandatory: false, validatedBy: null, source: 'manual' },
    { key: 'b', label: 'B', type: 'date', enteredBy: 'System', mandatory: false, validatedBy: null, source: 'calculated' },
    { key: 't', label: 'T', type: 'table', enteredBy: 'Vendor', mandatory: false, validatedBy: null, source: 'manual',
      columns: [{ key: 'd', label: 'D', type: 'date' }, { key: 's', label: 'S', type: 'date', enteredBy: 'System', autoFill: { from: 'author' } }] }
  ] as any
  const v = { a: '2026-10-01', b: '2027-01-01', t: [{ d: '2026-11-05', s: '2027-02-02' }, { d: '2026-10-20' }] }
  assert.deepEqual(enteredDates(fields, v).map((d) => d.date), ['2026-10-01', '2026-11-05', '2026-10-20'])
  assert.equal(latestEnteredDate(fields, v), '2026-11-05')
  assert.equal(resolveOperand({ kind: 'latestDate' }, buildRuleCtx({ fields }, v)), '2026-11-05')
})
const devDate = (a: ActivityDefinition) => a.fields.find((f) => f.type === 'date' && f.source !== 'calculated' && f.enteredBy !== 'System' && !f.calc)
// A sheet-built activity (not refreshed from the seed on upgrade) whose deviation answers live in the pop-up.
const devAct = PP_ACTIVITIES.find((a) => a.deviation?.title === 'Deviation — date beyond MRD' && a.deviation.popupOnly && devDate(a) && !RULE_CONFIG_IDS.includes(a.id))!
t('every activity with dates and no deviation step of its own gets "a date beyond MRD" → deviation (Yes / No / Not applicable)', () => {
  const own = ['pp-9', 'mpp-1', 'pp-11', 'mpp-7', 'sop-9', 'sop-1']
  const withDates = PP_ACTIVITIES.filter((a) => !own.includes(a.id) && devDate(a))
  assert.ok(withDates.length > 5)
  for (const a of withDates) assert.ok(a.deviation, `${a.id} has the beyond-MRD deviation`)
  assert.ok(devAct, 'an activity whose deviation answers live in the pop-up')
  const k = devDate(devAct)!.key
  const ex = { mrd: '2026-10-31', today: '2026-11-23' }
  assert.equal(deviationRequired(devAct, { [k]: '2026-10-30' }, ex), false)
  assert.equal(deviationRequired(devAct, { [k]: '2026-11-02' }, ex), true)
  const raised = devAct.deviation!.raisedField!
  assert.equal(deviationMissing(devAct, { [k]: '2026-11-02' }, ex), 'Answer “Deviation raised” in the deviation pop-up first.')
  assert.match(deviationMissing(devAct, { [k]: '2026-11-02', [raised]: 'No' }, ex)!, /Deviation pending/)
  assert.equal(deviationMissing(devAct, { [k]: '2026-11-02', [raised]: 'Not applicable' }, ex), null, 'not applicable closes without an E-Doc')
  assert.match(deviationMissing(devAct, { [k]: '2026-11-02', [raised]: 'Yes' }, ex)!, /E-Doc number/)
  assert.equal(deviationMissing(devAct, { [k]: '2026-11-02', [raised]: 'Yes', [devAct.deviation!.edocField]: 'ED-9', [devAct.deviation!.statusField!]: 'Approved' }, ex), null)
})
t('"Deviation pending" (raised = No): the activity stays open for MSIL — its own workspace bucket and dashboard status, never shown to the vendor', async () => {
  const { entryDeviationPending, workBucket, dimensionGroup } = await import('../src/engine')
  const k = devDate(devAct)!.key
  const raised = devAct.deviation!.raisedField!
  const part = { partNo: 'P', partName: 'p', model: 'M', section: 's', vendorCode: 'v', vendorName: 'v', department: 'd', pic: 'x', type: 'NewPart' } as any
  const entry = (r: string) => ({ values: { [k]: '2026-11-02', [raised]: r } }) as any
  assert.equal(entryDeviationPending(devAct, entry('No'), '2026-10-31', part, '2026-11-23'), true)
  assert.equal(entryDeviationPending(devAct, entry('Yes'), '2026-10-31', part, '2026-11-23'), false)
  assert.equal(entryDeviationPending(devAct, entry('No'), '2026-11-30', part, '2026-11-23'), false, 'not beyond MRD')
  const inst = { notApplicable: false, status: 'Submitted', ryg: 'Red', deviationPending: true } as any
  assert.equal(workBucket(inst), 'Deviation pending')
  assert.deepEqual(dimensionGroup('status', inst), { key: 'DeviationPending', name: 'Deviation pending' })
})
t('the alert when a date after the MRD is picked is an activity setting (default: the vendor)', () => {
  for (const a of PP_ACTIVITIES) assert.ok(a.mrdAlertRoles === undefined || Array.isArray(a.mrdAlertRoles))
  // Absent = the vendor (the drawer reads `activity.mrdAlertRoles ?? ['Vendor']`).
})
t('Part inspection: a missed target within MRD asks a delay reason; past the MRD a reason for beyond MRD instead; a correction timeline beyond MRD asks it too', () => {
  const pi = act('pp-11')
  const rule = rowRule2(pi, {}, { mrd: '2026-10-31', today: '2026-11-23', part })
  const cols = pi.fields.find((f) => f.key === 'first_inspection')!.columns!
  const c = (k: string) => cols.find((x) => x.key === k)!
  const late = { target_date: '2026-10-10', vendor_date: '2026-10-20', vendor_status: 'OK' }
  assert.equal(rule(c('reason').showRule!, late), true)
  // Client, Dec 10: an NG first inspection is explained on its points — no delay reason / remark on the strip.
  assert.deepEqual([rule(c('reason').showRule!, { ...late, vendor_status: 'NG' }), rule(c('remark').showRule!, { ...late, vendor_status: 'NG' }), rule(c('reason').showRule!, { ...late, msil_status: 'NG' })], [false, false, false])
  assert.equal(rule(c('mrd_reason').showRule!, late), false)
  const beyond = { target_date: '2026-10-10', vendor_date: '2026-11-03' }
  assert.equal(rule(c('reason').showRule!, beyond), false, 'never both')
  // Client, Dec 10: asked once the inspection is OK (an NG one is explained on its points), not before its status is given.
  assert.equal(rule(c('mrd_reason').requiredRule!, { ...beyond, vendor_status: 'OK' }), true)
  assert.equal(rule(c('mrd_reason').requiredRule!, beyond), false, 'no status yet: nothing to explain on the strip')
  assert.equal(rule(c('mrd_reason').showRule!, { target_date: '2026-10-10', vendor_status: 'OK' }), true, 'not done and the MRD has passed')
  // Client, Dec 9: an NG first inspection is explained on its points — no beyond-MRD reason / remark on top.
  // Client, Dec 10: the first inspection's strip asks it only when the inspection is OK (explained once); an NG
  // inspection is explained on each NG point instead.
  assert.deepEqual([rule(c('mrd_reason').showRule!, { ...beyond, vendor_status: 'NG' }), rule(c('mrd_reason').showRule!, { ...beyond, vendor_status: 'OK' })], [false, true])
  assert.equal(rule(c('mrd_reason').showRule!, { ...beyond, vendor_status: 'OK', msil_status: 'NG' }), false, 'the PIC found NG: explained on the points')
  // On an NG point: ONE reason dropdown (client, Dec 9) — asked for a timeline beyond MRD too; its remark separate.
  const ngc = (k: string) => pi.fields.find((f) => f.key === 'ng_rows')!.columns!.find((x) => x.key === k)!
  assert.equal(pi.fields.find((f) => f.key === 'ng_rows')!.columns!.some((x) => x.key === 'mrd_reason' || x.key === 'revise_reason'), false)
  // Client, Dec 9 (final): no reason dropdown on the NG points; the beyond-MRD remark (tagged) and the vendor comment.
  assert.equal(pi.fields.find((f) => f.key === 'ng_rows')!.columns!.some((x) => ['overdue_reason', 'revise_remark', 'mrd_reason'].includes(x.key)), false)
  assert.equal(rule(ngc('mrd_remark').showRule!, { date: '2026-11-05' }), true)
  assert.deepEqual(ngc('mrd_remark').tags!.filter((tg) => rule(tg.when, { date: '2026-11-05' })).map((tg) => tg.label), ['Beyond MRD'])
  const revising = { carried: 1, revise: 'Revise timeline', pt_due: '2099-11-25' }
  assert.equal(rule(ngc('plan').requiredRule!, revising), true)
  assert.deepEqual(ngc('plan').tags!.filter((tg) => rule(tg.when, revising)).map((tg) => tg.label), ['New target date given'])
  // "Revise date" sits in the vendor action cell, beside Mark closed.
  assert.equal(pi.fields.find((f) => f.key === 'ng_rows')!.columns!.find((x) => x.key === 'revise')!.shareCellWith, 'vendor_judgment')
  assert.equal(pi.fields.find((f) => f.key === 'ng_rows')!.hideRowNumber, true)
})
t('v74 migration: "Deviation raised" Y / N become Yes / No; a stored activity without a deviation takes the seed\'s beyond-MRD one', () => {
  const stored = { ...devAct, deviation: undefined }
  const e = { id: 'e1', templateRowId: 'r', activityId: 'pp-11', partNo: 'X', validationState: 'Submitted', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'PIC', values: { deviation_raised: 'N' } }
  const out = migrateStore({ activities: [stored], entries: [e], masterLists: SEED_MASTER_LISTS }, 73, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  assert.equal(out.entries[0].values.deviation_raised, 'No')
  assert.ok(out.activities.find((a: ActivityDefinition) => a.id === devAct.id).deviation, 'beyond-MRD deviation added')
  const again = migrateStore({ activities: [stored], entries: [], masterLists: SEED_MASTER_LISTS }, 74, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  assert.equal(again.activities[0].deviation, undefined, 'once, on upgrade: an Admin who removed it keeps it removed')
})

t('time plan: every planned window ends before its MRD (IFM alone runs to SOP + 3 months); stored seed windows move to it once', () => {
  for (const r of SEED_TEMPLATE_ROWS.filter((x) => !x.subType)) {
    if (r.activityId === 'sop-11') { assert.equal(r.endOffset, 90); continue }
    assert.ok(r.endOffset < 0 && r.startOffset < r.endOffset, `${r.activityId} plan ${r.startOffset}…${r.endOffset}`)
  }
  const ot = SEED_TEMPLATE_ROWS.find((r) => r.activityId === 'pp-9')!
  assert.deepEqual([ot.startOffset, ot.endOffset], [-120, -60], 'OT: MRD − 4 months … MRD − 2 months')
  const kept = { ...SEED_TEMPLATE_ROWS.find((r) => r.activityId === 'pp-4')!, startOffset: -50, endOffset: -10 }
  const old = { ...ot, startOffset: -23, endOffset: 3 }
  const out = migrateStore({ activities: [act('pp-9')], entries: [{ id: 'x', activityId: 'pp-9', values: {}, history: [] }], masterLists: SEED_MASTER_LISTS, templateRows: [old, kept] }, 73,
    { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS, templateRows: SEED_TEMPLATE_ROWS })
  assert.deepEqual([out.templateRows[0].startOffset, out.templateRows[0].endOffset], [-120, -60])
  assert.deepEqual([out.templateRows[1].startOffset, out.templateRows[1].endOffset], [-50, -10], 'an Admin-changed window is kept')
})

section('SOR (pp-3): whole set PIC → SIC → DPM, MSIL view for the vendor, dated history')
t('whole set: the SIC decides only once the PIC has accepted every point; a point sent back comes again alone', async () => {
  const { rowsAwaiting, decideRow, waitingRoles, isRowHeld } = await import('../src/engine')
  const sor = act('pp-3')
  const f = sor.fields.find((x) => x.key === 'disagreed_points')!
  assert.equal(f.rowReview!.wholeSet, true)
  const at = '2026-07-01T10:00:00.000Z'
  const pic = (r: any) => decideRow(f, r, 'PIC', { pic_decision: 'Accept', classification: f.columns!.find((c) => c.key === 'classification')!.options![0], pic_remark: 'ok' }, at).row!
  const rows = [{ requirement: 'a', reason: 'x', _stage: 0 }, { requirement: 'b', reason: 'y', _stage: 0 }]
  const one = [pic(rows[0]), rows[1]]
  assert.equal(isRowHeld(f.rowReview!, one, one[0]), true, 'accepted by the PIC, waits for the rest')
  assert.deepEqual(rowsAwaiting(f, one, 'SIC'), [])
  assert.deepEqual(waitingRoles({ fields: [f] }, { disagreed_points: one }), ['PIC'])
  const both = [one[0], pic(rows[1])]
  assert.deepEqual(rowsAwaiting(f, both, 'SIC'), [0, 1], 'the whole set moves to the SIC')
  // The SIC sends one point back to the PIC: the other stays accepted by the SIC; the DPM waits for both.
  const sicOk = decideRow(f, both[0], 'SIC', { sic_decision: 'Accept' }, at).row!
  const sicNo = decideRow(f, both[1], 'SIC', { sic_decision: 'Reject', sic_route: 'Send back to PIC', sic_comment: 'Rework the reason' }, at).row!
  assert.deepEqual(rowsAwaiting(f, [sicOk, sicNo], 'DPM'), [])
  assert.deepEqual(rowsAwaiting(f, [sicOk, sicNo], 'PIC'), [1])
})
t('the vendor sees MSIL, never an acceptance: its history holds its own entries and what MSIL sent back to it', async () => {
  const { outsideLog, decideRow, startReview } = await import('../src/engine')
  const sor = act('pp-3')
  const f = sor.fields.find((x) => x.key === 'disagreed_points')!
  assert.deepEqual(f.rowReview!.outsideView, { roles: ['Vendor'], reviewersAs: 'MSIL' })
  const at = '2026-07-01T10:00:00.000Z'
  const start = startReview(sor, { disagreed_points: [{ requirement: 'a', reason: 'old reason' }] }, undefined, at).disagreed_points[0]
  // Client, Dec 9 (#244): the first send lists what was filled.
  assert.deepEqual(start._log.map((e: any) => [e.by, e.action, (e.changes ?? []).map((c: any) => c.to)]), [['Vendor', 'Submitted', ['a', 'old reason']]])
  const back = decideRow(f, start, 'PIC', { pic_decision: 'Send back', pic_remark: 'Give the test data' }, '2026-07-02T11:00:00.000Z').row!
  assert.equal(back._stage, -1)
  const again = startReview(sor, { disagreed_points: [{ ...back, reason: 'new reason' }] }, { disagreed_points: [back] }, '2026-07-03T09:00:00.000Z').disagreed_points[0]
  const last = again._log[again._log.length - 1]
  assert.equal(last.action, 'Resubmitted')
  assert.deepEqual(last.changes, [{ column: 'Disagree reason', from: 'old reason', to: 'new reason' }], 'the vendor change is in the history')
  const v = outsideLog(f.rowReview!, again, 'Vendor')!
  assert.deepEqual(v.map((e: any) => [e.by, e.action]), [['Vendor', 'Submitted'], ['MSIL', 'Send back'], ['Vendor', 'Resubmitted']])
  assert.equal((v[1] as any).text, 'Give the test data')
  // An acceptance never reaches the vendor's history.
  const ok = decideRow(f, again, 'PIC', { pic_decision: 'Accept', classification: f.columns!.find((c) => c.key === 'classification')!.options![0], pic_remark: 'fine' }).row!
  assert.equal(outsideLog(f.rowReview!, ok, 'Vendor')!.length, 3)
  assert.equal(outsideLog(f.rowReview!, ok, 'PIC'), null, 'MSIL roles see the full history')
  assert.equal(ok._log.length, 4)
  assert.match(ok._log[3].at, /^\d{4}-\d{2}-\d{2}T/)
})

t('v75 migration: SOR Adherence drops the count-generated disagreed tables (once); the rest stays', () => {
  const e = { id: 's', templateRowId: 'r', activityId: 'mpp-12', partNo: 'P', validationState: 'Draft', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'Vendor',
    values: { adherence_summary: [{ sor_category: 'Plastic' }], agreed_under_points: [{ sor_point: 'a' }], disagreed_under_points: [{ sor_point: 'x' }], disagreed_impl_points: [{ sor_point: 'y' }] } }
  const out = migrateStore({ activities: [], entries: [e], masterLists: SEED_MASTER_LISTS }, 74, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  assert.deepEqual(Object.keys(out.entries[0].values).sort(), ['adherence_summary', 'agreed_under_points'])
  assert.equal(migrateStore(out, 75, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS }).entries[0].history.length, out.entries[0].history.length)
})

t('v76 migration: OTOP in rounds — the PIC override becomes round 1\'s PIC status, the reasons round-1 rows; an accepted PIC plan\'s new actual becomes Revised OTOP date 1', () => {
  const mk = (values: any, groupReviews?: any, fieldHistory?: any) => ({ id: 'o' + Math.random(), templateRowId: 'r', activityId: 'mpp-1', partNo: 'P', validationState: 'Submitted', history: [], currentStepIndex: 1, updatedAt: '', updatedBy: 'PIC', values, groupReviews, fieldHistory })
  const pic = mk({ otop_planned_end_date: '2026-11-10', otop_actual_end_date: '2026-11-19', otop_status: 'Non-OTOP', otop_status__override: 'Non-OTOP', non_otop_reasons: [{ breakup: 'Tool Not Ready', detail: 'x', action_plan: 'y', revised_otop_date: '2026-11-20' }] },
    { 'otop-pic-plan': { status: 'accepted', rounds: [] } }, { otop_actual_end_date: [{ value: '2026-11-08', at: '', by: 'Vendor' }] })
  const plain = mk({ otop_planned_end_date: '2026-11-10', otop_actual_end_date: '2026-11-08', otop_status: 'OTOP' })
  const out = migrateStore({ activities: [], entries: [pic, plain], masterLists: SEED_MASTER_LISTS }, 75, { activities: PP_ACTIVITIES, masterLists: SEED_MASTER_LISTS })
  const [a, b] = out.entries.map((e: any) => e.values)
  assert.deepEqual(a.otop_check, [{ pic_status: 'Non-OTOP' }])
  assert.deepEqual(pre86(a.non_otop_reasons)[0], { round: 1, raised_by: 'PIC', breakup: 'Tool Not Ready', detail: 'x', action_plan: 'y', revised_otop_date: '2026-11-20', pic_decision: 'Accept', _stage: 1, _outcome: 'Accepted' })
  assert.deepEqual(a.otop_revised, [{ due_date: '2026-11-20', actual_end: '2026-11-19' }])
  assert.equal(a.otop_actual_end_date, '2026-11-08')
  assert.deepEqual(b.otop_check, [{}])
  assert.equal('otop_status__override' in a, false)
  const ev = (v: any) => evaluateAll(act('mpp-1'), v, { mrd: '2026-12-15', today: '2026-11-30', part }).values
  // Since Dec 8 a revised round is done (its OTOP actual end set by the system) only once its points are closed: the
  // migrated round 2, with no closures, stays Non-OTOP.
  assert.equal(ev(a).otop_status, 'Non-OTOP')
  assert.equal(ev(b).otop_status, 'OTOP')
})

async function main() {
  for (const q of queue) {
    if (q.name.startsWith('\n')) { console.log(q.name.slice(1)); continue }
    try {
      await q.fn()
      pass++
      console.log('  ok  ', q.name)
    } catch (e: any) {
      fail++
      console.log('  FAIL', q.name, '\n       ', String(e?.message ?? e).split('\n').slice(0, 6).join(' '))
    }
  }
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
void main()


t('Part inspection: the vendor\'s NG keeps the case open until the PIC gives his result, so accepted points start the re-inspection; v79 reopens cases stuck as Approved', () => {
  const def = act('pp-11')
  const v = { inspection_applicability: 'Y', first_inspection: [{ vendor_date: '2026-09-01', vendor_status: 'NG' }], ng_rows: [{ round: 1, raised_by: 'Vendor', cat: 'Dimension', obs: 'x', date: '2026-09-10', plan: 'p', pic_decision: 'Accept', _stage: 1 }] }
  const out = evalAll2(def, v, { mrd: '2026-10-31', today: '2026-09-05' }).values
  assert.equal(out.case_status, 'Open')
  // Client, Dec 10: the tag at the top is NG until everything is OK, also before the PIC has judged.
  assert.equal(out.inspection_status, 'NG')
  // … and the PIC's first-inspection status is NG by default once round 1 has an NG point (the PIC may change it).
  assert.equal(out.first_inspection[0].msil_status, 'NG')
  // Client, Dec 13: the first-inspection date is the PIC's to type (no longer filled by the system).
  assert.equal(out.first_inspection[0].msil_date, undefined)
  const e: any = { id: 'x', activityId: 'pp-11', templateRowId: 'r', partNo: 'P', validationState: 'Approved', history: [], values: v }
  assert.equal(reopenStuckInspection(e).validationState, 'Submitted')
  assert.equal(reopenStuckInspection({ ...e, values: { ...v, first_inspection: [{ vendor_status: 'NG', msil_status: 'OK' }] } }).validationState, 'Approved')
})

t('Rounds (Dec 8): a plan sent opens the next round (no wait for the PIC); a Reject sends it back and withdraws the untouched re-inspection; Approve only when the case is not open', async () => {
  const { startReview, decideRow } = await import('../src/engine/rowReview')
  const { approveAllowed, rowsToWithdraw, rowsToStart } = await import('../src/engine/rules')
  const def = act('pp-11')
  const ng = def.fields.find((f) => f.key === 'ng_rows')!
  const base = { inspection_applicability: 'Y', first_inspection: [{ vendor_date: '2026-09-01', vendor_status: 'NG' }] }
  const v = startReview(def, { ...base, ng_rows: [{ round: 1, raised_by: 'Vendor', cat: 'Dimension', obs: 'x', date: '2026-09-10', plan: 'p' }] })
  const row = v.ng_rows[0]
  assert.equal(row._stage, 0, 'with the PIC'); assert.equal(row.pic_decision, undefined)
  const extra = { mrd: '2026-10-31', today: '2026-09-05' }
  assert.deepEqual(rowsToStart(def, evalAll2(def, v, extra).values, extra).map((f) => f.key), ['reinspection'], 'the re-inspection opens once the plan is sent')
  assert.equal(approveAllowed(def, v, extra), false, 'no Approve while the case is open')
  const ok = decideRow(ng, row, 'PIC', { pic_decision: 'Accept' }).row!
  assert.equal(ok.pic_judgment, undefined, 'a plan accepted is not a closure')
  const v2 = { ...v, ng_rows: [ok] }
  assert.deepEqual(rowsToStart(def, evalAll2(def, v2, extra).values, extra).map((f) => f.key), ['reinspection'])
  const back = decideRow(ng, row, 'PIC', { pic_decision: 'Reject', pic_remark: 'Too late' }).row!
  assert.equal(back._stage, -1)
  assert.equal(decideRow(ng, row, 'PIC', { pic_decision: 'Reject' }).error?.startsWith('Fill'), true)
  // The started re-inspection (untouched) goes once a point of the round is open again.
  const started = { ...v, reinspection: [{ target_date: '2026-09-10' }], ng_rows: [back] }
  assert.deepEqual(rowsToWithdraw(def, evalAll2(def, started, extra).values, extra).map((f) => f.key), ['reinspection'])
  assert.equal(approveAllowed(def, { ...base, first_inspection: [{ vendor_status: 'NG', msil_status: 'OK' }] }, extra), true)
})

t('Homologation camera: cycles — a revised plan opens the next cycle; open until MSIL verifies Implemented (no Approve); MSIL Not implemented sends it back; v85 reopens forms approved while open', async () => {
  const { approveAllowed, rowsToStart, sendBackDue } = await import('../src/engine/rules')
  const { reopenOpenCamera } = await import('../src/store/migrate')
  for (const id of ['mpp-7', 'sop-9']) {
    const def = act(id)
    const extra = { mrd: '2026-12-31', today: '2026-11-20' }
    const base = { homologation_applicable: 'Y', regulatory_marking_applicable: 'Y', camera_available: 'N' }
    const notImpl = { ...base, camera_status: [{ considered: 'Yes', camera_type: 'OCR', implemented: 'Yes', msil_verification: 'Not implemented' }] }
    const calc = (v: any) => evalAll2(def, v, extra).values
    assert.equal(calc(notImpl).camera_case_status, 'Open')
    assert.equal(approveAllowed(def, notImpl, extra), false)
    assert.ok(sendBackDue(def, calc(notImpl), extra))
    const planned = { ...base, camera_status: [{ ...notImpl.camera_status[0], reason_for_delay: 'r', action_plan: 'a', revised_target_date: '2026-12-10' }] }
    assert.ok(!sendBackDue(def, calc(planned), extra))
    assert.deepEqual(rowsToStart(def, calc(planned), extra).map((f) => f.key), ['camera_status'])
    const done = { ...base, camera_status: [...planned.camera_status, { considered: 'Yes', camera_type: 'OCR', implemented: 'Yes', msil_verification: 'Implemented' }] }
    assert.equal(calc(done).camera_case_status, 'Closed')
    assert.equal(approveAllowed(def, done, extra), true)
    assert.equal(rowsToStart(def, calc(done), extra).length, 0)
  }
  const e: any = { id: 'x', activityId: 'mpp-7', validationState: 'Approved', history: [], values: { homologation_applicable: 'Y', regulatory_marking_applicable: 'Y', camera_status: [{ considered: 'No' }] } }
  assert.equal(reopenOpenCamera(e).validationState, 'Submitted')
  assert.equal(reopenOpenCamera({ ...e, values: { ...e.values, deviation_raised: 'Yes' } }).validationState, 'Approved')
})

t('History: a save lists what changed (cells old → new, rows added / deleted, decisions); the Vendor sees own lines and rows sent back, nothing internal; Save + Submit fold into one entry', async () => {
  const def: any = { fields: [
    { key: 'remark', label: 'Remarks', type: 'longText', enteredBy: 'Vendor', source: 'manual', mandatory: false },
    { key: 'total', label: 'Total', type: 'number', enteredBy: 'System', source: 'calculated', mandatory: false },
    { key: 'pts', label: 'Points', type: 'table', enteredBy: 'Vendor', source: 'manual', mandatory: false, rowNoun: 'point', columns: [
      { key: 'what', label: 'Point', type: 'text' },
      { key: 'plan', label: 'Action plan', type: 'text' },
      { key: 'cls', label: 'Classification', type: 'dropdown', enteredBy: 'PIC', hiddenFromVendor: true },
      { key: 'dec', label: 'Decision', type: 'dropdown', enteredBy: 'PIC' },
      { key: 'why', label: 'PIC comment', type: 'longText', enteredBy: 'PIC' },
      { key: 'n', label: 'No.', type: 'number', calc: { op: 'rowIndex' } },
    ], rowReview: { stages: [{ role: 'PIC', decisionColumn: 'dec', acceptValue: 'Accept', rejectValue: 'Reject', commentColumn: 'why', columns: ['cls'] }] } },
  ] }
  const before = { remark: '', total: 1, pts: [{ what: 'A', plan: 'p1' }, { what: 'B', plan: 'p2' }, { what: 'C', plan: 'p3' }] }
  // Vendor: B deleted, C's plan changed, D added, remark typed; the calculated total is not listed.
  const after = { remark: 'Checked', total: 9, pts: [{ what: 'A', plan: 'p1' }, { what: 'C', plan: 'p3b' }, { what: 'D', plan: 'p4' }], pts__deleted: [{ what: 'B', plan: 'p2', _deletedBy: 'Vendor' }] }
  const v = diffEntry(def, before, after, 'Vendor')
  assert.deepEqual(v.map((c) => [c.op, c.label]), [['set', 'Remarks'], ['deleted', 'Points · B'], ['added', 'Points · D'], ['set', 'Points · C · Action plan']])
  assert.equal(v[0].kind, 'comment')
  assert.equal(v[1].from, 'B · p2')
  assert.ok(v.every((c) => c.vendor))
  // Without a deletion record: a shorter list is matched by content (B removed, C unchanged).
  assert.deepEqual(diffEntry(def, before, { pts: [{ what: 'A', plan: 'p1' }, { what: 'C', plan: 'p3' }] }, 'Vendor').map((c) => [c.op, c.label]), [['deleted', 'Points · B']])
  // PIC: classifies A (internal) and accepts it; sends C back with a comment.
  const s0 = { pts: [{ what: 'A', plan: 'p1', _stage: 0 }, { what: 'C', plan: 'p3', _stage: 0 }] }
  const s1 = { pts: [{ what: 'A', plan: 'p1', cls: 'Major', dec: 'Accept', _stage: 1, _outcome: 'Accepted' }, { what: 'C', plan: 'p3', dec: 'Reject', why: 'Plan too late', _stage: -1, _note: { by: 'PIC', text: 'Plan too late' } }] }
  const p = diffEntry(def, s0, s1, 'PIC')
  const vend = p.filter((c) => c.vendor).map((c) => c.label + ':' + (c.to ?? ''))
  assert.ok(!vend.includes('Points · C · PIC comment:Plan too late'), 'the reason is said once, on the Sent back line')
  assert.ok(vend.includes('Points · C:Sent back: Plan too late'))
  assert.ok(!vend.some((x) => x.startsWith('Points · A')), 'the PIC\'s work on A is internal')
  assert.ok(p.some((c) => c.label === 'Points · A · Classification' && !c.vendor))
  const h: any[] = [
    { timestamp: '2026-11-26T10:00:00Z', persona: 'Vendor', action: 'Saved', changes: v },
    { timestamp: '2026-11-26T10:00:05Z', persona: 'Vendor', action: 'Submitted' },
  ]
  const folded = foldSave(h)
  assert.equal(folded.length, 1)
  assert.equal(folded[0].action, 'Submitted')
  assert.equal(folded[0].changes.length, 4)
  assert.equal(foldSave([h[0], { ...h[1], persona: 'PIC' }]).length, 2)
  const all: any[] = [...folded,
    { timestamp: '2026-11-26T11:00:00Z', persona: 'PIC', action: 'Saved', changes: p },
    { timestamp: '2026-11-26T11:01:00Z', persona: 'SIC', action: 'Approved at SIC' },
    { timestamp: '2026-11-26T11:02:00Z', persona: 'PIC', action: 'Sent back', comment: 'Fix C' }]
  const seen = historyFor(all, 'Vendor')
  assert.deepEqual(seen.map((x) => x.action), ['Submitted', 'Sent back', 'Sent back'])
  assert.ok(seen[1].changes!.every((c) => c.vendor))
  assert.equal(historyFor(all, 'PIC').length, 4)
})

t('Inspection: the round asks "Reason for beyond MRD" only when no NG point explains it; Homologation: Camera available Yes ends it, No opens the camera table', async () => {
  const { approveAllowed, sendBackDue } = await import('../src/engine/rules')
  const pi = act('pp-11')
  const re = pi.fields.find((f) => f.key === 'reinspection')!
  const extra = { mrd: '2026-12-01', today: '2026-12-10' }
  const vis = (row: any) => { const rule = rowRule2(pi, { inspection_applicability: 'Y' }, extra); return re.columns!.filter((c) => colVis2(re, c, row, 'Vendor', rule)).map((c) => c.key) }
  // Target from a point beyond MRD (already explained on the point), re-inspected beyond MRD → not asked again.
  assert.ok(!vis({ target_date: '2026-12-05', vendor_date: '2026-12-06' }).includes('remark'))
  // Client, Dec 10: re-inspected after MRD on points within MRD → not asked on the round either; each point's own
  // closure (closed after its timeline, revised timeline) gives the reason.
  assert.ok(!vis({ target_date: '2026-11-25', vendor_date: '2026-12-06' }).includes('remark'))
  const ng = pi.fields.find((f) => f.key === 'ng_rows')!
  assert.ok(ng.columns!.some((c) => c.key === 'mrd_remark'), 'the NG point keeps its own beyond-MRD remark')
  for (const id of ['mpp-7', 'sop-9']) {
    const h = act(id)
    const hx = { mrd: '2026-12-31', today: '2026-11-20' }
    const reg = { homologation_applicable: 'Y', regulatory_marking_applicable: 'Y' }
    const st = (v: any) => evalAll2(h, v, hx)
    const yes = st({ ...reg, camera_available: 'Y' })
    assert.equal(yes.states.camera_status.visible, false, 'Yes: no camera table')
    assert.equal(approveAllowed(h, { ...reg, camera_available: 'Y' }, hx), true, 'Yes: the journey ends (Approve)')
    assert.ok(!sendBackDue(h, yes.values, hx))
    const no = st({ ...reg, camera_available: 'N' })
    assert.equal(no.states.camera_status.visible, true, 'No: the camera table comes')
    assert.equal(approveAllowed(h, { ...reg, camera_available: 'N' }, hx), false)
    assert.ok(sendBackDue(h, no.values, hx), 'No: back to the vendor for the camera status')
    assert.equal(st(reg).states.camera_status.visible, false, 'not answered yet: no table')
  }
})

t('Live closure: the vendor sends one finished point on its own; its status follows its own timeline (overdue, awaiting MSIL, closed on time / late); v93 gives carried points their timelines', async () => {
  const { canSendRow, startReview, evaluateCalculatedFields, decideRow } = await import('../src/engine')
  const { pointTimelines } = await import('../src/store/migrate')
  const pi = PP_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const ng = pi.fields.find((f) => f.key === 'ng_rows')!
  assert.ok(ng.rowReview!.sendEachRow && ng.rowStatus?.column === 'pt_status')
  const extra = { ...ruleExtra2(pi, {}), mrd: '2026-12-31' }
  const calc = (v: Record<string, any>, today = '2026-11-26') => evaluateCalculatedFields(pi, v, undefined, '2026-12-31', today, { ...extra, today })
  const base = { inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'NG', msil_status: 'NG' }], reinspection: [{ target_date: '2026-12-15' }] }
  const orig = (no: number, date: string) => ({ round: 1, point_no: no, raised_by: 'PIC', cat: 'Dimension', obs: `P${no}`, date, plan: 'x', pic_decision: 'Accept', _stage: 1, _outcome: 'Accepted' })
  const car = (no: number, due: string, extraCells = {}) => ({ round: 2, point_no: no, raised_by: 'PIC', cat: 'Dimension', obs: `P${no}`, carried: 1, _carry: 'reinspection:1', _kept: ['point_no', 'raised_by', 'cat', 'obs'], pt_first_due: due, pt_due: due, ...extraCells })
  const v = calc({ ...base, ng_rows: [orig(1, '2026-12-01'), orig(2, '2026-12-15'), orig(3, '2026-11-20'), car(1, '2026-12-01', { vendor_closure: 'Dim +0.2', vendor_judgment: 'Closed', closed_on: '2026-11-29', plan_ok: 'Accept' }), car(2, '2026-12-15'), car(3, '2026-11-20')] })
  const st = (vv: any) => vv.ng_rows.slice(3).map((r: any) => r.pt_status)
  // Dec 8: the PIC sees at once that the vendor closed point 1.
  assert.deepEqual(st(v), ['Closure awaiting MSIL', 'Plan accepted: vendor to close', 'Overdue'])
  const rule = rowRule2(pi, v, extra)
  assert.equal(canSendRow(ng, v.ng_rows[3], 'Vendor', 'Sent back', rule), true, 'point 1 done → can be sent')
  assert.equal(canSendRow(ng, v.ng_rows[4], 'Vendor', 'Sent back', rule), false, 'point 2 untouched → nothing to send')
  assert.equal(canSendRow(ng, v.ng_rows[3], 'PIC', 'Sent back', rule), false)
  const sent = calc(startReview(pi, v, v, '2026-11-26T10:00:00Z', { field: 'ng_rows', rows: [3] }))
  assert.deepEqual(sent.ng_rows.slice(3).map((r: any) => r._stage ?? -1), [0, -1, -1], 'only point 1 goes to MSIL')
  assert.deepEqual(st(sent), ['Closure awaiting MSIL', 'Plan accepted: vendor to close', 'Overdue'])
  const acc = calc({ ...sent, ng_rows: sent.ng_rows.map((r: any, i: number) => (i === 3 ? decideRow(ng, r, 'PIC', { pic_decision: 'Accept' }).row : r)) })
  assert.equal(acc.ng_rows[3].pt_status, 'Closed on time')
  // Closed after its timeline: a reason on that point, and "Closed late".
  const lateRow = calc({ ...base, ng_rows: [orig(3, '2026-11-20'), car(3, '2026-11-20', { vendor_closure: 'ok', vendor_judgment: 'Closed', closed_on: '2026-11-24' })] })
  const lr = rowRule2(pi, lateRow, extra)
  const col = (k: string) => ng.columns!.find((c) => c.key === k)!
  assert.equal(lr(col('late_reason').requiredRule!, lateRow.ng_rows[1]), true)
  assert.equal(canSendRow(ng, lateRow.ng_rows[1], 'Vendor', 'Sent back', lr), false, 'not sendable without the late reason')
  const late2 = calc({ ...lateRow, ng_rows: [lateRow.ng_rows[0], { ...lateRow.ng_rows[1], late_reason: 'Supplier', _stage: 1, _outcome: 'Accepted', pic_decision: 'Accept', pic_judgment: 'Accept' }] })
  assert.equal(late2.ng_rows[1].pt_status, 'Closed late')
  // v93: carried rows without timelines get them from their earlier rows; run twice = same.
  const e: any = { id: 'x', activityId: 'pp-11', values: { ng_rows: [orig(1, '2026-12-01'), { ...car(1, ''), pt_first_due: undefined, pt_due: undefined }] } }
  const m = pointTimelines(e)
  assert.deepEqual([m.values.ng_rows[1].pt_first_due, m.values.ng_rows[1].pt_due], ['2026-12-01', '2026-12-01'])
  assert.deepEqual(pointTimelines(m), m)
})

t('Rounds by timeline (client, Nov 28): a new timeline accepted opens the next round at once; a point given one later joins it; the round\'s target = the latest; earlier re-inspections stay open until their date is in', async () => {
  const { rowsToStart, evaluateCalculatedFields, newRowFor, carryRows, joinRows, rowRuleFor, decideRow } = await import('../src/engine')
  const pi = PP_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const ng = pi.fields.find((f) => f.key === 'ng_rows')!
  const re = pi.fields.find((f) => f.key === 'reinspection')!
  const extra = { ...ruleExtra2(pi, {}), mrd: '2026-12-31', today: '2026-11-28' }
  const calc = (v: Record<string, any>) => evaluateCalculatedFields(pi, v, undefined, '2026-12-31', '2026-11-28', extra)
  const orig = (no: number) => ({ round: 1, point_no: no, raised_by: 'PIC', cat: 'Dimension', obs: `P${no}`, date: '2026-11-25', plan: 'x', pic_decision: 'Accept', _stage: 1, _outcome: 'Accepted' })
  const car = (no: number, more = {}) => ({ round: 2, point_no: no, raised_by: 'PIC', cat: 'Dimension', obs: `P${no}`, carried: 1, _carry: 'reinspection:1', _kept: ['point_no', 'raised_by', 'cat', 'obs'], pt_first_due: '2026-11-25', pt_due: '2026-11-25', ...more })
  const base = { inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'NG', msil_status: 'NG' }], reinspection: [{ target_date: '2026-11-25' }] }
  // Round 2: point 1 not closed, new timeline 7 Dec accepted; point 2 still with the vendor.
  const notClosed = (no: number, date: string) => car(no, { vendor_closure: 'not yet', revise: 'Revise timeline', plan: 'redo', date, pic_decision: 'Accept', _stage: 1, _outcome: 'Accepted' })
  const v1 = calc({ ...base, ng_rows: [orig(1), orig(2), notClosed(1, '2026-12-07'), car(2)] })
  assert.deepEqual(rowsToStart(pi, v1, extra).map((f) => f.key), ['reinspection'], 'round 3 opens at once')
  const v2 = calc(joinRows(pi, carryRows(pi, re, { ...v1, reinspection: [...v1.reinspection, newRowFor(re, 'System', v1)] }, extra), extra))
  assert.deepEqual(v2.ng_rows.filter((r: any) => r.round === 3).map((r: any) => [r.point_no, r.pt_first_due, r.pt_due]), [[1, '2026-11-25', '2026-12-07']])
  assert.equal(v2.reinspection[1].target_date, '2026-12-07')
  assert.equal(v2.inspection_status, 'NG')
  // Re-inspection 1 (round 2) is still open for its date; once the date is in it closes as history.
  const { earlierRowOpen } = await import('../src/engine')
  const rr = rowRuleFor(pi, v2, extra)
  // Client, Dec 8: its date is the system's and the evidence optional, so nothing is owed on it by the vendor.
  assert.equal(earlierRowOpen(re, v2.reinspection[0], rr), false)
  assert.equal(earlierRowOpen(re, { ...v2.reinspection[0], vendor_date: '2026-11-25' }, rr), false)
  assert.equal(earlierRowOpen(re, { ...v2.reinspection[0], vendor_date: '2026-11-25', evidence: 'e.pdf' }, rr), false)
  // Point 2 later: not closed, new timeline 15 Dec accepted → it joins round 3; the target moves to 15 Dec.
  const v3 = calc({ ...v2, ng_rows: v2.ng_rows.map((r: any) => (r.round === 2 && r.point_no === 2 ? notClosed(2, '2026-12-15') : r)) })
  assert.deepEqual(rowsToStart(pi, v3, extra).length, 0, 'no round 4: round 3 is already open')
  const v4 = calc(joinRows(pi, v3, extra))
  assert.deepEqual(v4.ng_rows.filter((r: any) => r.round === 3).map((r: any) => [r.point_no, r.pt_due]), [[1, '2026-12-07'], [2, '2026-12-15']])
  assert.equal(v4.reinspection[1].target_date, '2026-12-15')
  assert.deepEqual(calc(joinRows(pi, v4, extra)).ng_rows.length, v4.ng_rows.length, 'joining twice adds nothing')
  // Round 3: point 1 closed; point 2's closure rejected by MSIL (Dec 8: "Not closed" before the date is no option), new
  // timeline 20 Dec → round 4 with point 2 only.
  const closed = (r: any) => decideRow(ng, { ...r, vendor_closure: 'done', vendor_judgment: 'Closed', closed_on: '2026-12-06', _stage: 0 }, 'PIC', { pic_decision: 'Accept' }).row
  const v5 = calc({ ...v4, ng_rows: v4.ng_rows.map((r: any) => (r.round === 3 ? (r.point_no === 1 ? closed(r) : { ...r, ...notClosed(2, '2026-12-20'), vendor_judgment: 'Closed', pic_judgment: 'Reject', round: 3, carried: 2, _carry: 'reinspection:2', pt_due: '2026-12-15' }) : r)) })
  assert.deepEqual(rowsToStart(pi, v5, extra).map((f) => f.key), ['reinspection'], 'round 4 opens')
  const v6 = calc(joinRows(pi, carryRows(pi, re, { ...v5, reinspection: [...v5.reinspection, newRowFor(re, 'System', v5)] }, extra), extra))
  assert.deepEqual(v6.ng_rows.filter((r: any) => r.round === 4).map((r: any) => [r.point_no, r.pt_first_due, r.pt_due]), [[2, '2026-11-25', '2026-12-20']])
  assert.equal(v6.reinspection[2].target_date, '2026-12-20')
})

t('NG points (Part inspection, Process audit, OT, OTOP): the vendor keeps updating a point pending with MSIL, each update logged; locked once decided; several points sent at once', async () => {
  const { logPendingEdits, startReview, canSendRow } = await import('../src/engine')
  for (const id of ['pp-11', 'mpp-5', 'pp-9', 'mpp-1']) {
    const def = SEED_ACTIVITIES.find((a) => a.id === id)!
    const f = def.fields.find((x) => x.rowReview?.sendEachRow)!
    assert.ok(f, `${id} has a point table`)
    // Client, Dec 8: OTOP and Part inspection lock the vendor's cells once submitted (no edits while with MSIL).
    // Client, Dec 9: OT runs as OTOP (same lock).
    assert.equal(f.rowReview!.fillerEditsWhilePending, !['pp-11', 'mpp-1', 'pp-9'].includes(id), id)
  }
  const def = SEED_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const f = def.fields.find((x) => x.key === 'ng_rows')!
  const col = (k: string) => f.columns!.find((c) => c.key === k)!
  const point = { round: 1, point_no: 1, raised_by: 'Vendor', cat: 'Dimension', obs: 'Hole offset', date: '2026-11-20', plan: 'Rework die' }
  // Pending with the PIC (stage 0): as on the other point tables (Dec 8: no Action Status on the plan's row any more),
  // the vendor keeps updating its plan while MSIL has not decided.
  const pending = { ...point, _stage: 0 }
  for (const st of ['Submitted', 'Draft']) assert.equal(cellEditable(f, col('plan'), pending, 'Vendor', st), false, `plan locked once submitted (${st})`)
  // Sent back by MSIL: open again for the revised plan.
  assert.equal(cellEditable(f, col('plan'), { ...point, _stage: -1, _note: { by: 'PIC', text: 'x' } }, 'Vendor', 'Sent back'), true)
  assert.equal(cellEditable(f, col('pic_decision'), pending, 'PIC', 'Submitted'), true)
  assert.equal(cellEditable(f, col('pic_decision'), pending, 'Vendor', 'Submitted'), false, 'never the PIC decision')
  // Decided (accepted): locked again.
  assert.equal(cellEditable(f, col('plan'), { ...point, _stage: 1, _outcome: 'Accepted', pic_decision: 'Accept' }, 'Vendor', 'Submitted'), false)
  // OT (client, Dec 9, as OTOP): the vendor's plan is locked while MSIL decides.
  const ot = SEED_ACTIVITIES.find((a) => a.id === 'pp-9')!
  const ot9 = ot.fields.find((x) => x.rowReview?.sendEachRow)!
  const otPending = { round: 1, point_no: 1, raised_by: 'Vendor', reason: 'r', remark: 'x', action_plan: 'a', target_date: '2026-11-20', _stage: 0 }
  assert.equal(cellEditable(ot9, ot9.columns!.find((c) => c.key === 'action_plan')!, otPending, 'Vendor', 'Submitted'), false)
  void logPendingEdits
  // Send all: every finished point goes to MSIL in one go; one not finished stays.
  const rows = [point, { ...point, point_no: 2 }, { ...point, point_no: 3, plan: '' }]
  const rule = rowRuleFor(def, { ng_rows: rows }, {})
  const sendable = rows.map((r, i) => (canSendRow(f, r, 'Vendor', 'Draft', rule) ? i : -1)).filter((i) => i >= 0)
  assert.deepEqual(sendable, [0, 1])
  const sent = startReview(def, { ng_rows: rows }, undefined, '2026-11-01T10:00:00Z', { field: 'ng_rows', rows: sendable })
  assert.deepEqual(sent.ng_rows.map((r: any) => r._stage ?? -1), [0, 0, -1])
})

t('PPVT (Dec 7): only the PIC starts a new round (scope + Re-PPVT / Counter Measure Verification); an NG round cannot be closed without its requirement; an MSIL NG where the vendor was OK goes back to the vendor for the action plan', async () => {
  const { PPVT_DEMO: def } = await import('../src/mock/ppvtDemo')
  const { rowsToStart, newRowFor, sendBackDue, approveAllowed } = await import('../src/engine')
  const save = (v: any) => {
    let x = evaluateCalculatedFields(def, v, part, undefined)
    const st = rowsToStart(def, x, {})
    for (const f of st) x[f.key] = [...(x[f.key] ?? []), newRowFor(f, 'System', x)]
    x = evaluateCalculatedFields(def, x, part, undefined)
    return { x, st: st.map((f) => f.key).sort() }
  }
  const ok = { current_volume: 500, capacity_observed: 600, ppvt_actual_date: '2026-10-01', quality_status: 'OK' }
  const capNg = { ...ok, capacity_observed: 400 }
  const planned = { ...capNg, capacity_action_plan: 'Second shift', capacity_target_date: '2026-11-10' }
  const closed = { ...planned, capacity_plan_decision: 'Accept', capacity_action_status: 'Closed', capacity_closure_remarks: 'Done', capacity_closed_on: '2026-11-05' }
  // 1. The vendor closing every action starts nothing; the PIC's requirement does.
  assert.deepEqual(save({ scope: 'Vendor scope', vendor_ppvt: [closed], msil_requirement: [{}] }).st, [], 'closed actions: no new round')
  assert.deepEqual(save({ vendor_ppvt: [closed], msil_requirement: [{ requirement: 'Re-PPVT' }] }).st, [], 'no scope yet: no new round')
  assert.deepEqual(save({ scope: 'Vendor scope', vendor_ppvt: [closed], msil_requirement: [{ requirement: 'Counter Measure Verification' }] }).st, ['msil_requirement', 'vendor_ppvt'])
  // 2. An NG round cannot be closed without its requirement; the requirement is mandatory there.
  const ngOpen = save({ scope: 'Vendor scope', vendor_ppvt: [planned], msil_requirement: [{}] }).x
  assert.equal(approveAllowed(def, ngOpen), false, 'NG, no requirement: no Close activity')
  assert.equal(approveAllowed(def, save({ scope: 'Vendor scope', vendor_ppvt: [planned], msil_requirement: [{ requirement: 'OK As It Is' }] }).x), true)
  assert.equal(approveAllowed(def, save({ scope: 'Vendor scope', vendor_ppvt: [ok] }).x), true, 'all OK: closes as before')
  const reqCol = def.fields.find((f) => f.key === 'msil_requirement')!.columns!.find((c) => c.key === 'requirement')!
  const rule = (x: any) => rowRuleFor(def, x, {})
  assert.equal(rule(ngOpen)(reqCol.requiredRule!, ngOpen.msil_requirement[0]), false, 'plan not decided yet: no requirement yet')
  // Client, Dec 9: chosen by the PIC with the acceptance of the plan.
  const ngAcc = save({ scope: 'Vendor scope', vendor_ppvt: [{ ...planned, capacity_plan_decision: 'Accept' }], msil_requirement: [{}] }).x
  assert.equal(rule(ngAcc)(reqCol.requiredRule!, ngAcc.msil_requirement[0]), true, 'requirement mandatory with the accepted plan')
  // 3. MSIL scope, vendor OK, MSIL capacity NG: back to the vendor for the plan; the requirement waits for it.
  const msilNg = save({ scope: 'MSIL scope', vendor_ppvt: [ok], msil_ppvt: [capNg], msil_requirement: [{}] }).x
  assert.deepEqual([msilNg.msil_ppvt[0].capacity_status, msilNg.plans_owed, msilNg.all_ok], ['NG', 1, 'No'])
  assert.equal(sendBackDue(def, msilNg, {}), true, 'goes back to the vendor')
  // Client, Dec 8: the vendor gives that plan and target date in the MSIL PPVT form itself.
  const mpf = def.fields.find((f) => f.key === 'msil_ppvt')!
  const planCol = mpf.columns!.find((c) => c.key === 'capacity_action_plan')!
  assert.equal(planCol.enteredBy, 'Vendor')
  assert.equal(columnVisible(mpf, planCol, msilNg.msil_ppvt[0], 'Vendor', rule(msilNg)), true, 'the vendor gives the capacity action plan')
  assert.equal(rule(msilNg)(reqCol.requiredRule!, msilNg.msil_requirement[0]), true, 'an NG MSIL found: the PIC declares the requirement at once (client, Dec 9)')
  const answered = save({ scope: 'MSIL scope', vendor_ppvt: [ok], msil_ppvt: [{ ...capNg, capacity_action_plan: 'Second shift', capacity_target_date: '2099-01-10' }], msil_requirement: [{}] }).x
  assert.deepEqual([answered.plans_owed, sendBackDue(def, answered, {})], [0, false])
  assert.equal(rule(answered)(reqCol.requiredRule!, answered.msil_requirement[0]), true, 'still asked')
  // The vendor sees the MSIL PPVT, not its C/M category.
  const mp = def.fields.find((f) => f.key === 'msil_ppvt')!
  assert.equal(mp.visibleToVendor, true)
  assert.equal(mp.columns!.find((c) => c.key === 'quality_cm_category')!.hiddenFromVendor, true)
  // 4. Client, Dec 8: rounds only — the requirement card holds the PIC's Requirement alone (no re-verification fields).
  const req = def.fields.find((f) => f.key === 'msil_requirement')!
  assert.deepEqual(req.columns!.filter((c) => c.enteredBy !== 'System').map((c) => c.key), ['requirement'])
  assert.equal(req.earlierRowsOpenWhile, undefined)
  // The C/M categories open only once the vendor's action plan is in.
  const vpf = def.fields.find((f) => f.key === 'vendor_ppvt')!
  const capCm = vpf.columns!.find((c) => c.key === 'capacity_cm_category')!
  const capNgRow = save({ scope: 'Vendor scope', vendor_ppvt: [{ ...ok, capacity_observed: 400 }] }).x
  assert.equal(rule(capNgRow)(capCm.lockRule!, capNgRow.vendor_ppvt[0]), true, 'no plan yet: locked')
  assert.equal(rule(capNgRow)(capCm.lockRule!, { ...capNgRow.vendor_ppvt[0], capacity_action_plan: 'x' }), true, 'plan without its target date: still locked (client, Dec 9)')
  assert.equal(rule(capNgRow)(capCm.lockRule!, { ...capNgRow.vendor_ppvt[0], capacity_action_plan: 'x', capacity_target_date: '2026-12-20' }), false, 'plan and date given: open')
  // Client, Dec 9: the C/M category comes after the plan and its target date; the capacity NG issue is required.
  const vk = vpf.columns!.map((c) => c.key)
  assert.ok(vk.indexOf('capacity_cm_category') > vk.indexOf('capacity_target_date') && vk.indexOf('quality_cm_category') > vk.indexOf('quality_target_date'))
  assert.equal(rule(capNgRow)(vpf.columns!.find((c) => c.key === 'capacity_issue')!.requiredRule!, capNgRow.vendor_ppvt[0]), true)
  // Client, Dec 9: a round the vendor declares NG has no MSIL PPVT; one it declares OK has.
  assert.equal(rule(capNgRow)(mp.rowAppliesWhen!, { vendor_overall: 'Capacity NG' }), false)
  assert.equal(rule(capNgRow)(mp.rowAppliesWhen!, { vendor_overall: 'OK' }), true)
  assert.equal(rule(capNgRow)(mp.columns!.find((c) => c.key === 'quality_status')!.requiredRule!, { vendor_overall: 'Both NG' }), false, 'nothing asked of MSIL')
  // 5. The MSIL PPVT stays locked while the vendor's PPVT of the same round is open (not submitted).
  const lockCol = mp.columns!.find((c) => c.key === 'capacity_observed')!
  const open1 = save({ scope: 'MSIL scope', vendor_ppvt: [ok], msil_ppvt: [{}] }).x
  assert.equal(rule(open1)(lockCol.lockRule!, open1.msil_ppvt[0]), true, 'vendor not submitted: MSIL PPVT locked')
  const sent1 = save({ scope: 'MSIL scope', vendor_ppvt: [{ ...ok, _sent: ['quality_status'] }], msil_ppvt: [{}] }).x
  assert.equal(rule(sent1)(lockCol.lockRule!, sent1.msil_ppvt[0]), false, 'vendor submitted: MSIL PPVT open')
  const rep2 = save({ scope: 'MSIL scope', vendor_ppvt: [{ ...capNg, _sent: ['quality_status'] }, {}], msil_ppvt: [capNg, { round_no: 2 }], msil_requirement: [{ requirement: 'Re-PPVT' }, {}] }).x
  assert.equal(rule(rep2)(lockCol.lockRule!, rep2.msil_ppvt[1]), true, 'Re-PPVT open with the vendor: Re-MSIL PPVT locked')
})

t('PPVT actions: the vendor marks a capacity / quality action closed; not closed by its target date (or closed after it) is a delay with a reason owed; the form goes back to the vendor until it is given; an earlier cycle stays open until its actions close', async () => {
  const { PPVT_DEMO: def } = await import('../src/mock/ppvtDemo')
  const { sendBackDue, earlierRowOpen, validateSave } = await import('../src/engine')
  const vp = def.fields.find((f) => f.key === 'vendor_ppvt')!
  const base = { current_volume: 500, capacity_observed: 440, ppvt_actual_date: '2026-10-01', quality_status: 'OK', capacity_issue: 'x', capacity_action_plan: 'y', capacity_target_date: '2026-11-10', capacity_plan_decision: 'Accept' }
  const calc = (r: any, today: string) => evaluateCalculatedFields(def, { scope: 'Vendor scope', vendor_ppvt: [r] }, part, undefined, today, { today })
  const state = (r: any, today: string) => calc(r, today).vendor_ppvt[0].capacity_action_state
  assert.equal(state(base, '2026-11-05'), 'Open', 'before the target date')
  assert.equal(state(base, '2026-11-11'), 'Overdue', 'target date passed, not closed')
  assert.equal(state({ ...base, capacity_action_status: 'Closed', capacity_closed_on: '2026-11-09' }, '2026-11-20'), 'Closed on time')
  assert.equal(state({ ...base, capacity_action_status: 'Closed', capacity_closed_on: '2026-11-12' }, '2026-11-20'), 'Closed late')
  // Client, Dec 9: closed after its target date asks for the reason (and remark), and the form goes back to the vendor
  // until it is given; still open past its date, the vendor closes it or revises the date (no reason owed before).
  const extra = (today: string) => ({ today })
  const v1 = calc(base, '2026-11-11')
  assert.equal(v1.delay_reasons_owed, 0)
  const late = calc({ ...base, capacity_action_status: 'Closed', capacity_closure_remarks: 'r', capacity_closed_on: '2026-11-12' }, '2026-11-20')
  assert.equal(late.delay_reasons_owed, 1)
  assert.equal(sendBackDue(def, late, extra('2026-11-20')), true)
  const issues = validateSave(def, { validationState: 'Draft' } as any, late, part, extra('2026-11-20'), { persona: 'Vendor', mandatory: true }).issues.map((i) => i.message).join(' | ')
  assert.match(issues, /Capacity Reason for Delay/)
  const v2 = calc({ ...base, capacity_action_status: 'Closed', capacity_closure_remarks: 'r', capacity_closed_on: '2026-11-12', capacity_delay_remark: 'z' }, '2026-11-20')
  assert.equal(v2.delay_reasons_owed, 0)
  assert.equal(sendBackDue(def, v2, extra('2026-11-20')), false)
  // On time: no reason asked.
  assert.equal(calc({ ...base, capacity_action_status: 'Closed', capacity_closed_on: '2026-11-09' }, '2026-11-20').delay_reasons_owed, 0)
  // An earlier cycle stays editable while its action is open, and locks once it is closed.
  const rule = rowRuleFor(def, v1, extra('2026-11-11'))
  assert.equal(earlierRowOpen(vp, v1.vendor_ppvt[0], rule), true)
  // Client, Dec 9: closed but its closure remarks not given yet: still open for them; with them, it locks.
  const noRemarks = calc({ ...base, capacity_action_status: 'Closed', capacity_closed_on: '2026-11-09' }, '2026-11-20').vendor_ppvt[0]
  assert.equal(earlierRowOpen(vp, noRemarks, rowRuleFor(def, { vendor_ppvt: [noRemarks] }, extra('2026-11-20'))), true)
  const closedRow = calc({ ...base, capacity_action_status: 'Closed', capacity_closure_remarks: 'r', capacity_closed_on: '2026-11-09' }, '2026-11-20').vendor_ppvt[0]
  // Client, Dec 10: while the closure is still being typed (not submitted) the row stays open — one letter must not lock it.
  assert.equal(earlierRowOpen(vp, closedRow, rowRuleFor(def, { vendor_ppvt: [closedRow] }, extra('2026-11-20'))), true)
  const sentRow = { ...closedRow, _sent: [...(closedRow._sent ?? []), ...vp.columns!.filter((c) => c.fillAfterSubmit && closedRow[c.key] != null && closedRow[c.key] !== '').map((c) => c.key)] }
  assert.equal(earlierRowOpen(vp, sentRow, rowRuleFor(def, { vendor_ppvt: [sentRow] }, extra('2026-11-20'))), false, 'submitted: closed')
  // The vendor can close an action while the form is with the PIC.
  assert.equal(vp.alwaysEditable, true)
  // What the PIC sees in the part list (and is notified of when it changes): Delayed / Open / All closed.
  assert.equal(calc(base, '2026-11-05').action_status, 'Open')
  assert.equal(v1.action_status, 'Overdue')
  assert.equal(calc({ ...base, capacity_action_status: 'Closed', capacity_closed_on: '2026-11-12', capacity_delay_reason: 'Others', capacity_delay_remark: 'z' }, '2026-11-20').action_status, 'All closed')
  assert.equal(calc({ current_volume: 500, capacity_observed: 600, ppvt_actual_date: '2026-10-01', quality_status: 'OK' }, '2026-11-20').action_status, undefined, 'no action asked: blank')
  const as = def.fields.find((f) => f.key === 'action_status')!
  assert.deepEqual([as.showInPartList, as.notifyOnChange?.roles], [true, ['PIC']])
})

t('PPVT: C/M categories are the PIC\'s (hidden from the vendor); the MSIL PPVT asks the quality one only when the vendor\'s PPVT of that round did not; the requirement is asked per round', async () => {
  const { PPVT_DEMO: def } = await import('../src/mock/ppvtDemo')
  const { rowsToStart, newRowFor } = await import('../src/engine')
  const col = (t: string, k: string) => def.fields.find((f) => f.key === t)!.columns!.find((c) => c.key === k)
  for (const k of ['capacity_cm_category', 'quality_cm_category']) assert.deepEqual([col('vendor_ppvt', k)?.enteredBy, col('vendor_ppvt', k)?.hiddenFromVendor], ['PIC', true], k)
  assert.deepEqual([col('msil_ppvt', 'capacity_cm_category')?.enteredBy, col('msil_ppvt', 'capacity_cm_category')?.hiddenFromVendor], ['PIC', true], 'capacity category in the MSIL PPVT too (client, Dec 8)')
  const save = (v: any) => {
    let x = evaluateCalculatedFields(def, v, part, undefined)
    const st = rowsToStart(def, x, {})
    for (const f of st) x[f.key] = [...(x[f.key] ?? []), newRowFor(f, 'System', x)]
    return { x: evaluateCalculatedFields(def, x, part, undefined), st: st.map((f) => f.key).sort() }
  }
  const ok = { current_volume: 500, capacity_observed: 600, ppvt_actual_date: '2026-10-01', quality_status: 'OK' }
  const qng = { ...ok, quality_status: 'NG' }
  const cng = { ...ok, capacity_observed: 400 }
  const mp = def.fields.find((f) => f.key === 'msil_ppvt')!
  const catShown = (x: any, i: number) => columnVisible(mp, col('msil_ppvt', 'quality_cm_category')!, x.msil_ppvt[i], 'PIC', rowRuleFor(def, x, {}))
  // Vendor quality OK, MSIL quality NG: asked in the MSIL PPVT — once the vendor has given its plan and date (client,
  // Dec 17: not shown before). Vendor quality NG (asked there): not repeated.
  assert.equal(catShown(save({ scope: 'MSIL scope', vendor_ppvt: [ok], msil_ppvt: [qng] }).x, 0), false, 'no plan yet: not shown')
  const qngPlan = { ...qng, quality_action_plan: 'trim die rework', quality_target_date: '2026-10-20', quality_plan_decision: 'Accept' }
  assert.equal(catShown(save({ scope: 'MSIL scope', vendor_ppvt: [ok], msil_ppvt: [{ ...qngPlan, quality_plan_decision: undefined }] }).x, 0), false, 'plan not decided yet: not asked')
  assert.equal(catShown(save({ scope: 'MSIL scope', vendor_ppvt: [ok], msil_ppvt: [{ ...qngPlan, quality_plan_decision: 'Send back' }] }).x, 0), false, 'sent back: not asked')
  assert.equal(catShown(save({ scope: 'MSIL scope', vendor_ppvt: [ok], msil_ppvt: [qngPlan] }).x, 0), true, 'accepted: asked')
  assert.equal(catShown(save({ scope: 'MSIL scope', vendor_ppvt: [qng], msil_ppvt: [qng] }).x, 0), false, 'the vendor declared it: asked in the Vendor PPVT, not again (client, Dec 8)')
  // Round by round: round 1 vendor NG (asked there), round 2 vendor OK and MSIL NG → asked in round 2.
  const r2 = save({ scope: 'MSIL scope', vendor_ppvt: [qng, ok], msil_ppvt: [qngPlan, { ...qngPlan, round_no: 2 }], msil_requirement: [{ requirement: 'Re-PPVT' }, {}] }).x
  assert.deepEqual([catShown(r2, 0), catShown(r2, 1)], [false, true])
  // The requirement per round: round 1 NG asks it, round 2 all OK asks none and closes the activity.
  const req = def.fields.find((f) => f.key === 'msil_requirement')!
  const asked = (x: any) => (x.msil_requirement as any[]).map((r) => columnVisible(req, col('msil_requirement', 'requirement')!, r, 'PIC', rowRuleFor(def, x, {})))
  const two = save({ scope: 'MSIL scope', vendor_ppvt: [cng, ok], msil_ppvt: [cng, { ...ok, round_no: 2 }], msil_requirement: [{ requirement: 'Re-PPVT' }, {}] }).x
  assert.deepEqual([two.msil_requirement.map((r: any) => r.round_ok), asked(two), two.all_ok, two.cycle_status], [['No', 'Yes'], [true, false], 'Yes', 'Closed'])
  // Round 2 not OK again: asked again; still open.
  const again = save({ scope: 'MSIL scope', vendor_ppvt: [cng, cng], msil_ppvt: [cng, { ...ok, round_no: 2 }], msil_requirement: [{ requirement: 'Re-PPVT' }, {}] }).x
  assert.deepEqual([asked(again), again.all_ok, again.cycle_status], [[true, true], 'No', 'Open'])
  // Re-PPVT round 2 with the MSIL PPVT still to do: nothing decided yet.
  const pending = save({ scope: 'MSIL scope', vendor_ppvt: [cng, ok], msil_ppvt: [cng, { round_no: 2 }], msil_requirement: [{ requirement: 'Re-PPVT' }, {}] }).x
  assert.deepEqual([pending.all_ok, pending.cycle_status], [undefined, 'Open'])
  // Counter Measure Verification: round 2 has no MSIL PPVT; the vendor's alone decides it.
  const cmv = save({ scope: 'MSIL scope', vendor_ppvt: [cng, ok], msil_ppvt: [cng], msil_requirement: [{ requirement: 'Counter Measure Verification' }, {}] }).x
  assert.deepEqual([cmv.all_ok, cmv.cycle_status], ['Yes', 'Closed'])
  // A Re-PPVT after a CMV round: the new MSIL PPVT row is round 3 (not row 2's round).
  // (round 2's capacity action closed: client, Dec 9, the next round waits for it)
  const cngC = { ...cng, capacity_issue: 'x', capacity_action_plan: 'p', capacity_target_date: '2026-11-10', capacity_plan_decision: 'Accept', capacity_action_status: 'Closed', capacity_closure_remarks: 'r', capacity_closed_on: '2026-11-05' }
  const third = save({ scope: 'MSIL scope', vendor_ppvt: [cng, cngC], msil_ppvt: [cng], msil_requirement: [{ requirement: 'Counter Measure Verification' }, { requirement: 'Re-PPVT' }] })
  assert.deepEqual([third.st, third.x.msil_ppvt[1].round_no], [['msil_ppvt', 'msil_requirement', 'vendor_ppvt'], 3])
})
t('PPVT: once submitted, the vendor\'s entries stay as submitted; only cells not filled yet stay open; the latest row opens again when the form is back with the vendor', async () => {
  const { PPVT_DEMO: def } = await import('../src/mock/ppvtDemo')
  const { stampSubmittedCells, cellSubmitted } = await import('../src/engine')
  const vp = def.fields.find((f) => f.key === 'vendor_ppvt')!
  assert.equal(vp.lockSubmittedCells, true)
  const r = { current_volume: 500, capacity_observed: 440, ppvt_actual_date: '2026-10-01', quality_status: 'OK', capacity_issue: 'x', capacity_action_plan: 'y', capacity_target_date: '2026-11-10', capacity_cm_category: 'PIC value' }
  const sent = stampSubmittedCells(def, { vendor_ppvt: [r] }, 'Vendor').vendor_ppvt[0]
  assert.ok(sent._sent.includes('capacity_action_plan') && sent._sent.includes('current_volume'))
  assert.ok(!sent._sent.includes('capacity_cm_category'), 'the PIC\'s cells are not the vendor\'s')
  assert.ok(!sent._sent.includes('capacity_action_status'), 'a closure cell is filled after the submit')
  // Client, Dec 11: a cell left blank is not submitted (it stays open; stamped blank, it locked after one letter).
  assert.ok(!sent._sent.includes('other_volume'), 'a measurement left blank stays open')
  assert.equal(stampSubmittedCells(def, { vendor_ppvt: [{}] }, 'Vendor').vendor_ppvt[0]._sent, undefined, 'an empty new round is not submitted')
  // With the PIC: submitted cells read-only, blank ones (closure) open.
  assert.equal(cellSubmitted(vp, 'capacity_action_plan', sent, 0, 1, 'Submitted'), true)
  assert.equal(cellSubmitted(vp, 'capacity_action_status', sent, 0, 1, 'Submitted'), false)
  // The PIC sends it back for correction: the latest row opens again; an earlier round stays as submitted.
  const { reopenSubmittedCells } = await import('../src/engine')
  const back = reopenSubmittedCells(def, { vendor_ppvt: [sent, { ...sent }] }).vendor_ppvt
  assert.deepEqual([cellSubmitted(vp, 'capacity_action_plan', back[0]), cellSubmitted(vp, 'capacity_action_plan', back[1])], [true, false])
  // A send-back by the system (delay reason owed, a new round) keeps it locked.
  assert.equal(cellSubmitted(vp, 'capacity_action_plan', sent, 0, 1, 'Sent back'), true)
  // Closing the action later: stamped on that save too.
  const later = stampSubmittedCells(def, { vendor_ppvt: [{ ...sent, capacity_action_status: 'Closed', capacity_closed_on: '2026-11-08' }] }, 'Vendor').vendor_ppvt[0]
  assert.ok(later._sent.includes('capacity_action_status'))
  assert.equal(stampSubmittedCells(def, { vendor_ppvt: [sent] }, 'Vendor').vendor_ppvt[0], sent, 'nothing new: same row')
})

t('PPVT: an action\'s Closed On date is the day the vendor marks it Closed (written by the system, kept; cleared if the closure is undone)', async () => {
  const { PPVT_DEMO: def } = await import('../src/mock/ppvtDemo')
  const c = def.fields.find((f) => f.key === 'vendor_ppvt')!.columns!.find((x) => x.key === 'capacity_closed_on')!
  assert.equal(c.enteredBy, 'System')
  const base = { current_volume: 500, capacity_observed: 440, ppvt_actual_date: '2026-10-01', quality_status: 'OK', capacity_issue: 'x', capacity_action_plan: 'y', capacity_target_date: '2026-11-10' }
  const at = (r: any, today: string) => evaluateCalculatedFields(def, { scope: 'Vendor scope', vendor_ppvt: [r] }, part, undefined, today, { today }).vendor_ppvt[0]
  assert.equal(at(base, '2026-11-08').capacity_closed_on, undefined, 'open: no date')
  const closed = at({ ...base, capacity_action_status: 'Closed' }, '2026-11-08')
  assert.deepEqual([closed.capacity_closed_on, closed.capacity_action_state], ['2026-11-08', 'Closed on time'])
  assert.equal(at(closed, '2026-11-20').capacity_closed_on, '2026-11-08', 'kept on later days')
  const late = at({ ...base, capacity_action_status: 'Closed' }, '2026-11-15')
  assert.deepEqual([late.capacity_closed_on, late.capacity_action_state], ['2026-11-15', 'Closed late'])
  const { capacity_action_status: _x, ...undone } = closed
  void _x
  assert.equal(at(undone, '2026-11-09').capacity_closed_on, undefined, 'closure undone: date cleared')
})

t('Part inspection (client, Dec 8, as OTOP): no Action Status on the plan\'s row; the re-inspection opens when the vendor sends a plan; the closure (only "Closed") is judged once the plan is accepted; a rejected plan sets it aside; overdue → new plan with a reason; the re-inspection no longer waits for the plans', async () => {
  const { rowsToStart, newRowFor, carryRows, startReview, decideRow, joinRows, isRowHeld, evaluateCalculatedFields } = await import('../src/engine')
  const def = SEED_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const f = def.fields.find((x) => x.key === 'ng_rows')!
  const re = def.fields.find((x) => x.key === 'reinspection')!
  const col = (k: string) => f.columns!.find((c) => c.key === k)!
  assert.equal(f.columns!.find((c) => c.key === 'action_status'), undefined, 'no Action Status on the plan row')
  assert.deepEqual(col('vendor_judgment').options, ['Closed'])
  assert.deepEqual([col('pic_decision').label, col('pic_decision').altLabel!.label], ['PIC review of Point Closure', 'PIC review of Action Plan'])
  assert.ok(re.columns!.every((c) => !c.lockMessage), 'the re-inspection does not wait for the plans to be approved')
  const today = '2026-11-20', mrd = '2026-12-31'
  const extra = { ...ruleExtra2(def, {}), mrd, today }
  const calc = (v: Record<string, any>, t = today) => evaluateCalculatedFields(def, v, undefined, mrd, t, { ...extra, today: t })
  const join = (v: Record<string, any>) => calc(joinRows(def, v, extra))
  const pic = (r: any, d: string) => decideRow(f, r, 'PIC', { pic_decision: d, ...(d === 'Reject' ? { pic_remark: 'no' } : {}) }).row!
  const base = { inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'NG', msil_status: 'NG' }] }
  const p1 = { round: 1, point_no: 1, raised_by: 'Vendor', cat: 'Dimension', obs: 'Hole offset', date: '2026-11-26', plan: 'Rework die' }
  const s1 = calc(startReview(def, { ...base, ng_rows: [p1] }))
  assert.deepEqual(rowsToStart(def, s1, extra).map((x) => x.key), ['reinspection'], 'no wait for the PIC')
  const v2 = join(carryRows(def, re, { ...s1, reinspection: [newRowFor(re, 'System', s1)] }, extra))
  const copy = v2.ng_rows[1]
  const s3 = calc(startReview(def, { ...v2, ng_rows: [v2.ng_rows[0], { ...copy, vendor_judgment: 'Closed', vendor_closure: 'done', closed_on: '2026-11-19' }] }))
  assert.equal(s3.ng_rows[1].pt_status, 'Closure awaiting MSIL · plan pending')
  assert.equal(isRowHeld(f.rowReview!, s3.ng_rows, s3.ng_rows[1]), true, 'closure waits for the plan decision')
  const acc = join({ ...s3, ng_rows: [pic(s3.ng_rows[0], 'Accept'), s3.ng_rows[1]] })
  assert.deepEqual([acc.ng_rows[1].pt_status, isRowHeld(f.rowReview!, acc.ng_rows, acc.ng_rows[1])], ['Closure awaiting MSIL', false])
  const rej = join({ ...s3, ng_rows: [pic(s3.ng_rows[0], 'Reject'), s3.ng_rows[1]] })
  assert.deepEqual(rej.ng_rows.map((r: any) => r.round), [1], 'plan rejected: the closure is set aside, the point stays in round 1')
  const late = calc(v2, '2026-11-28')
  const rule = rowRule2(def, late, { mrd, today: '2026-11-28', part })
  // Client, Dec 9: overdue → Mark closed or Revise date (the same revise as before the date), nothing asked by itself.
  assert.deepEqual([late.ng_rows[1].pt_status, rule(col('plan').requiredRule!, late.ng_rows[1]), (col('overdue_reason')?.requiredRule ? rule(col('overdue_reason').requiredRule!, late.ng_rows[1]) : false)], ['Overdue', false, false])
  const rv2 = { ...late.ng_rows[1], revise: 'Revise timeline' }
  assert.deepEqual([rule(col('plan').requiredRule!, rv2), col('plan').tags!.filter((tg) => rule(tg.when, rv2)).map((tg) => tg.label)], [true, ['Timeline passed']])
})

t('Process Audit: link to the SAP defect report — latest 10 defects of the same part name, newest first, lessons-learnt columns only', async () => {
  const { sapViewRecords } = await import('../src/engine')
  const { SAP_DEFECT_COLUMNS, SAP_DEFECT_SAMPLE } = await import('../src/mock/sapDefects')
  const def = SEED_ACTIVITIES.find((a) => a.id === 'mpp-5')!
  const f = def.fields.find((x) => x.sapView)!
  assert.deepEqual(f.sapView, {
    table: 'defect-report', matchColumn: 'part_name', matchPart: 'partName', dateColumn: 'problem_date', limit: 10,
    addTo: { table: 'ng_observations', column: 'observation', fromColumns: ['counter_measure_occurrence', 'countermeasure_outflow'], refColumn: 'sap_ref', by: 'PIC' },
    mark: { label: 'Implemented', on: 'Implemented', off: 'Not implemented', by: 'PIC' }
  })
  assert.equal(f.hiddenFromVendor ?? !f.visibleTo?.includes('Vendor' as never), true, 'PIC only')
  // The report's columns marked "Lessons Learnt" in row 1, in its order.
  assert.deepEqual(SAP_DEFECT_COLUMNS.filter((c) => c.lessonsLearnt).map((c) => c.label), ['Problem Date', 'Vendor Code', 'Vendor Name', 'Responsibility', 'Occurence At', 'Defect From Shop', 'Problem Details', 'Root Cause Occurence', 'Counter Measure Occurrence', 'Root Cause Outflow', 'Countermeasure Outflow', 'Management Reasons', 'Key Technical Reasons'])
  assert.equal(SAP_DEFECT_SAMPLE.length, 10)
  const rows = Array.from({ length: 14 }, (_, i) => ({ part_name: i % 2 ? 'FRONT SEAT SET' : 'Front  seat set ', problem_date: `2026-03-${String(10 + i).padStart(2, '0')}`, notification_number: `N${i}`, problem_details: `d${i}` }))
  const other = { part_name: 'STATOR ASSY', problem_date: '2026-04-30', problem_details: 'x' }
  const out = sapViewRecords(f.sapView!, { partName: 'Front Seat Set' }, { columns: SAP_DEFECT_COLUMNS, rows: [...rows, other] })
  assert.deepEqual([out.total, out.rows.length], [14, 10], 'latest 10 of 14 for the same part name (case and spaces ignored)')
  assert.deepEqual(out.rows.map((r) => r.problem_date).slice(0, 2), ['2026-03-23', '2026-03-22'], 'newest first')
  assert.ok(out.rows.every((r) => !('notification_number' in r) && 'problem_details' in r), 'lessons-learnt columns only')
  assert.equal(out.rows[0]._id, 'N13', 'each record keeps its notification number as its id (for marks and added observations)')
  assert.equal(sapViewRecords(f.sapView!, { partName: 'Unknown' }, { columns: SAP_DEFECT_COLUMNS, rows }).total, 0)
})

t('Process audit (client, Dec 8): an unfinished observation stays with the vendor on Submit; the PIC accepts the plan and closes the point in one go', async () => {
  const { startReview, decideRow, decisionOpen, cellEditable } = await import('../src/engine/rowReview')
  const a = act('mpp-5')
  const f = a.fields.find((x) => x.key === 'ng_observations')!
  const rv = f.rowReview!
  const done = { point_no: 1, observation: 'o1', action_plan: 'PLAN 1', target_date: '2026-10-09', action_status: 'Closed', closure_remarks: 'CLOSED' }
  const half = { point_no: 2, observation: 'o2', action_plan: 'PLAN 2' }
  const sent = startReview(a, { ng_observations: [done, half] }).ng_observations
  assert.deepEqual(sent.map((r: any) => r._stage ?? -1), [0, -1], 'only the finished observation goes to the PIC')
  const r0 = { ...sent[0], pic_decision: 'Accept' }
  assert.equal(decisionOpen(rv, r0, 1), true, 'closure decision open once the plan is being accepted')
  assert.equal(decisionOpen(rv, { ...sent[0], pic_decision: 'Reject' }, 1), false)
  assert.equal(decisionOpen(rv, { ...sent[0], action_status: undefined, pic_decision: 'Accept' }, 1), false, 'no closure decision until the vendor has closed the action (client, Dec 8)')
  assert.equal(cellEditable(f, f.columns!.find((c) => c.key === 'pic_closure_decision')!, r0, 'PIC', 'Submitted'), true)
  const out = decideRow(f, sent[0], 'PIC', { ...r0, pic_closure_decision: 'Accept' }).row!
  assert.deepEqual([out._stage, out._outcome], [2, 'Accepted'], 'plan and closure decided together')
  const planOnly = decideRow(f, sent[0], 'PIC', r0).row!
  assert.equal(planOnly._stage, 1, 'no closure decision given: only the plan is decided')
  // A plan sent back goes again only once changed.
  const back = decideRow(f, sent[0], 'PIC', { ...sent[0], pic_decision: 'Reject', pic_remark: 'redo' }).row!
  const { canSendRow, unchangedSinceSendBack } = await import('../src/engine/rowReview')
  assert.equal(unchangedSinceSendBack(rv, back), true)
  assert.equal(canSendRow(f, back, 'Vendor', 'Submitted'), false, 'unchanged: cannot be sent')
  assert.equal(startReview(a, { ng_observations: [back] }).ng_observations[0]._stage, -1, 'unchanged: stays with the vendor on Submit')
  const fixed = { ...back, action_plan: 'PLAN 1 revised' }
  assert.equal(canSendRow(f, fixed, 'Vendor', 'Submitted'), true)
  assert.equal(startReview(a, { ng_observations: [fixed] }).ng_observations[0]._stage, 0)
  // Judged Open: no Closed / Open again until the vendor closes it anew.
  const accepted = decideRow(f, sent[0], 'PIC', r0).row!
  const open = decideRow(f, accepted, 'PIC', { ...accepted, pic_closure_decision: 'Reject', pic_closure_remark: 'not ok' }).row!
  const colC = f.columns!.find((c) => c.key === 'pic_closure_decision')!
  const { isRowHeld } = await import('../src/engine/rowReview')
  assert.equal(isRowHeld(rv, [open], open), true, 'after Open: waits for the vendor'); void colC
})

t('Part inspection (client, Dec 8, as OTOP): the PIC\'s inspection date and status open once the vendor\'s actual inspection date is in', () => {
  const def = SEED_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const fi = def.fields.find((f) => f.key === 'first_inspection')!
  const rule = rowRuleFor(def, {}, {})
  for (const k of ['msil_date', 'msil_status']) {
    const c = fi.columns!.find((x) => x.key === k)!
    assert.equal(rule(c.lockRule!, {}), true, `${k}: locked without the vendor's date`)
    assert.equal(rule(c.lockRule!, { vendor_date: '2026-11-01' }), false, `${k}: open once the vendor's date is in`)
  }
})

t('Client, Dec 9: the re-inspection\'s MSIL date is the day the PIC checked a closure; a resubmit logs every change made since the row was last sent', async () => {
  const { decideRow, startReview } = await import('../src/engine/rowReview')
  const def = SEED_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const f = def.fields.find((x) => x.key === 'ng_rows')!
  const carried = { round: 2, point_no: 1, carried: 1, plan_ok: 'Accept', vendor_judgment: 'Closed', vendor_closure: 'done', closed_on: '2026-12-01', _stage: 0 }
  const judged = decideRow(f, carried, 'PIC', { pic_decision: 'Accept' }, '2026-12-03T10:00:00Z').row!
  assert.deepEqual([judged.pic_judgment, judged.pic_judged_on], ['Accept', '2026-12-03'])
  const { joinRows } = await import('../src/engine')
  const v = joinRows(def, { inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'NG' }], reinspection: [{}], ng_rows: [{ round: 1, point_no: 1, plan: 'p', date: '2026-11-30', _stage: 1, _outcome: 'Accepted' }, judged] }, {})
  assert.equal(v.reinspection[0].msil_date, '2026-12-03')
  // History: the vendor changed the comment and the date; a draft save in between does not hide the date change.
  const sent = startReview(def, { ng_rows: [{ round: 1, point_no: 1, raised_by: 'Vendor', cat: 'Dimension', obs: 'x', plan: 'old plan', date: '2026-11-20' }] }, undefined, '2026-11-10T00:00:00Z').ng_rows[0]
  const back = decideRow(f, sent, 'PIC', { pic_decision: 'Reject', pic_remark: 'redo' }).row!
  const edited = { ...back, plan: 'new plan', date: '2026-11-25' }
  const again = startReview(def, { ng_rows: [edited] }, { ng_rows: [edited] }, '2026-11-12T00:00:00Z').ng_rows[0]
  const last = again._log[again._log.length - 1]
  assert.deepEqual((last.changes ?? []).map((c: any) => c.column).sort(), ['Action plan', 'Correction timeline'].sort())
})

t('Client, Dec 9: points listed at the first inspection join the open next round as they become ready; one deleted takes its untouched copy; correcting an observation does not copy twice', async () => {
  const { joinRows } = await import('../src/engine')
  const def = SEED_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const base = { inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'NG' }], reinspection: [{}] }
  const p1 = { round: 1, point_no: 1, raised_by: 'Vendor', cat: 'Dimension', obs: 'hole', plan: 'rework', date: '2026-12-20' }
  const copy1 = { round: 2, point_no: 1, carried: 1, raised_by: 'Vendor', cat: 'Dimension', obs: 'hole', _carry: 'reinspection:1', _kept: ['point_no', 'raised_by', 'cat', 'obs'] }
  const p2 = { round: 1, point_no: 2, raised_by: 'Vendor', cat: 'Material', obs: 'burr', plan: 'deburr', date: '2026-12-22' }
  const r2 = (v: any) => joinRows(def, v, {}).ng_rows.filter((r: any) => r.round === 2).map((r: any) => r.point_no).sort()
  assert.deepEqual(r2({ ...base, ng_rows: [p1, copy1, p2] }), [1, 2], 'point 2, added later in round 1, joins round 2')
  assert.deepEqual(r2({ ...base, ng_rows: [p1, copy1] }), [1])
  assert.deepEqual(r2({ ...base, ng_rows: [copy1, p2] }), [2], 'point 1 deleted: its untouched copy goes')
  assert.deepEqual(r2({ ...base, ng_rows: [copy1 && { ...copy1, vendor_judgment: 'Closed' }, p2] }), [1, 2], 'a copy someone worked on stays')
  const fixed = joinRows(def, { ...base, ng_rows: [{ ...p1, obs: 'hole pitch' }, copy1] }, {}).ng_rows
  assert.equal(fixed.filter((r: any) => r.round === 2).length, 1, 'no second copy after correcting the observation')
  assert.equal(fixed.find((r: any) => r.round === 2).obs, 'hole pitch', 'the copy follows the correction')
})
t('PPVT (client, Dec 9): the closure date is written by the system once the cycle is closed with its comments, then kept', async () => {
  const { PPVT_DEMO: def } = await import('../src/mock/ppvtDemo')
  const calc = (v: Record<string, any>, _id?: string) => evaluateCalculatedFields(def, v, part, undefined)
  const okRow = { current_volume: 500, capacity_observed: 520, ppvt_actual_date: '2026-12-01', quality_status: 'OK' }
  const open = calc({ scope: 'Vendor scope', vendor_ppvt: [okRow], msil_requirement: [{}] })
  assert.equal(open.cycle_status, 'Closed')
  assert.equal(open.closure_date ?? '', '', 'no comments yet: no date')
  const closed = calc({ scope: 'Vendor scope', vendor_ppvt: [okRow], msil_requirement: [{}], closure_comments: 'All OK.' })
  assert.match(String(closed.closure_date), /^\d{4}-\d{2}-\d{2}$/)
  const kept = calc({ scope: 'Vendor scope', vendor_ppvt: [okRow], msil_requirement: [{}], closure_comments: 'All OK.', closure_date: '2026-10-11' })
  assert.equal(kept.closure_date, '2026-10-11')
})
t('PPVT actions (client, Dec 9–10): MSIL accepts / sends back the plan; no Revise date; each action shows its status first; the original date kept; each NG of the next round opens when its action closes', async () => {
  const { PPVT_DEMO: def } = await import('../src/mock/ppvtDemo')
  const { clearChangedDependents, rowsToStart, newRowFor } = await import('../src/engine')
  const vp = def.fields.find((f) => f.key === 'vendor_ppvt')!
  const calc = (v: any, today = '2026-12-09') => evaluateCalculatedFields(def, { scope: 'Vendor scope', ...v }, part, undefined, today, { today })
  const row = { current_volume: 500, capacity_observed: 440, ppvt_actual_date: '2026-12-01', quality_status: 'OK', capacity_issue: 'x', capacity_action_plan: 'Second shift', capacity_target_date: '2026-12-20' }
  const rule = (x: any) => rowRuleFor(def, x, { today: '2026-12-09' })
  const col = (k: string) => vp.columns!.find((c) => c.key === k)!
  // The original target date is kept by the system.
  const r0 = calc({ vendor_ppvt: [row] }).vendor_ppvt[0]
  assert.equal(r0.capacity_first_target, '2026-12-20')
  // The PIC decides; the action (Mark closed) opens only on an accepted plan.
  assert.equal(rule({})(col('capacity_plan_decision').requiredRule!, r0), true)
  assert.equal(rule({})(col('capacity_action_status').showRule!, r0), false)
  const acc = { ...r0, capacity_plan_decision: 'Accept' }
  assert.equal(rule({})(col('capacity_action_status').showRule!, acc), true)
  // Client, Dec 10: no Revise date.
  for (const k of ['capacity_revise', 'capacity_revise_from', 'capacity_change_reason', 'capacity_change_comment', 'quality_revise']) assert.equal(vp.columns!.some((c) => c.key === k), false, k)
  // Client, Dec 10 (as Process audit): each action's status first, in words, with its colour.
  const step = (v: any, today = '2026-12-09') => calc({ vendor_ppvt: [v] }, today).vendor_ppvt[0].capacity_step
  assert.equal(vp.columns!.findIndex((c) => c.key === 'capacity_step') < vp.columns!.findIndex((c) => c.key === 'capacity_action_plan'), true)
  assert.ok(col('capacity_step').chipTones)
  assert.equal(step({ ...row, capacity_action_plan: '', capacity_target_date: '' }), 'Awaiting action plan')
  assert.equal(step(row), 'Plan awaiting MSIL')
  assert.equal(step({ ...row, capacity_plan_decision: 'Send back', capacity_plan_remark: 'too vague' }), 'Plan sent back')
  assert.equal(step({ ...row, capacity_plan_decision: 'Accept' }), 'Plan accepted: vendor to close')
  assert.equal(step({ ...row, capacity_plan_decision: 'Accept' }, '2026-12-22'), 'Overdue')
  assert.equal(step({ ...row, capacity_plan_decision: 'Accept', capacity_action_status: 'Closed', capacity_closure_remarks: 'r', capacity_closed_on: '2026-12-15' }), 'Closed on time')
  assert.equal(step({ ...row, capacity_plan_decision: 'Accept', capacity_action_status: 'Closed', capacity_closure_remarks: 'r', capacity_closed_on: '2026-12-22' }, '2026-12-22'), 'Closed late: reason for delay owed')
  assert.equal(step({ ...row, capacity_plan_decision: 'Accept', capacity_action_status: 'Closed', capacity_closure_remarks: 'r', capacity_closed_on: '2026-12-22', capacity_delay_remark: 'm' }, '2026-12-22'), 'Closed late')
  assert.equal(step({ ...row, capacity_status: undefined, capacity_observed: 600 }) ?? '', '', 'capacity OK: no action')
  // Sent back: changing the plan clears the decision (open again for MSIL).
  const back = { ...r0, capacity_plan_decision: 'Send back', capacity_plan_remark: 'too vague', _sent: ['capacity_plan_decision'] }
  const edited: any = clearChangedDependents(vp, [back], [{ ...back, capacity_action_plan: 'Second shift from 15 Dec' }])
  assert.deepEqual([edited[0].capacity_plan_decision, edited[0].capacity_plan_remark, edited[0]._sent], [undefined, undefined, []])
  assert.equal(rule({})(col('capacity_action_plan').reopenWhen!, back), true, 'a plan sent back can be changed after it was submitted')
  // Sent back and given a new date: the original date is kept and shown.
  const redone = calc({ vendor_ppvt: [{ ...r0, capacity_target_date: '2027-01-10' }] }).vendor_ppvt[0]
  assert.deepEqual([redone.capacity_target_date, redone.capacity_first_target], ['2027-01-10', '2026-12-20'])
  assert.equal(rule({})(col('capacity_first_target').showRule!, redone), true)
  // Once MSIL has decided every plan, accepted actions still open send the form to the vendor.
  const { sendBackDue } = await import('../src/engine')
  assert.equal(sendBackDue(def, calc({ vendor_ppvt: [acc] }), { today: '2026-12-09' }), true, 'accepted, open: to the vendor')
  assert.equal(sendBackDue(def, calc({ vendor_ppvt: [{ ...row, quality_status: 'NG', quality_issue: 'q', rejection_pct: 1, quality_action_plan: 'f', quality_target_date: '2026-12-22', capacity_plan_decision: 'Accept' }] }), { today: '2026-12-09' }), false, 'a plan still undecided: the PIC first')
  // Client, Dec 11: the next round (both NG, Re-PPVT) opens only once both actions are closed (with their remarks).
  const both = { ...row, quality_status: 'NG', quality_issue: 'q', rejection_pct: 2, quality_action_plan: 'fixture', quality_target_date: '2026-12-22', capacity_plan_decision: 'Accept', quality_plan_decision: 'Accept' }
  const start = (v: any) => { let x = calc(v); const st = rowsToStart(def, x, { today: '2026-12-09' }); for (const f of st) x[f.key] = [...(x[f.key] ?? []), newRowFor(f, 'System', x)]; return { x: calc(x), st: st.map((f) => f.key).sort() } }
  const req = [{ requirement: 'Re-PPVT' }]
  assert.deepEqual(start({ vendor_ppvt: [both], msil_requirement: req }).st, [], 'no action closed yet')
  assert.deepEqual(start({ vendor_ppvt: [{ ...both, capacity_action_status: 'Closed', capacity_closure_remarks: 'r' }], msil_requirement: req }).st, [], 'capacity closed, quality open: no Re-PPVT yet')
  assert.deepEqual(start({ vendor_ppvt: [{ ...both, quality_action_status: 'Closed', quality_closure_remarks: 'r' }], msil_requirement: req }).st, [], 'quality closed, capacity open: no Re-PPVT yet')
  assert.deepEqual(start({ vendor_ppvt: [{ ...both, capacity_action_status: 'Closed', quality_action_status: 'Closed', quality_closure_remarks: 'r' }], msil_requirement: req }).st, [], 'a closure remark still being given: no Re-PPVT yet')
  const two = start({ vendor_ppvt: [{ ...both, capacity_action_status: 'Closed', capacity_closure_remarks: 'r', quality_action_status: 'Closed', quality_closure_remarks: 'r' }], msil_requirement: req })
  assert.deepEqual(two.st, ['msil_requirement', 'vendor_ppvt'], 'both closed: the Re-PPVT opens')
  const r2 = two.x.vendor_ppvt[1]
  assert.deepEqual([r2.prev_cap_open ?? '', r2.prev_qual_open ?? ''], ['', ''])
  assert.deepEqual([rule(two.x)(col('capacity_observed').lockRule!, r2), rule(two.x)(col('quality_status').lockRule!, r2)], [false, false])
  // Closed late: the reason for delay (in words) is owed first.
  const lateBoth = { ...both, capacity_action_status: 'Closed', capacity_closure_remarks: 'r', capacity_closed_on: '2026-12-21', quality_action_status: 'Closed', quality_closure_remarks: 'r' }
  assert.deepEqual(start({ vendor_ppvt: [lateBoth], msil_requirement: req }).st, [], 'closed late, no reason for delay yet')
  assert.deepEqual(start({ vendor_ppvt: [{ ...lateBoth, capacity_delay_remark: 'Shift approval came late' }], msil_requirement: req }).st, ['msil_requirement', 'vendor_ppvt'])
  // Capacity NG only: its action alone decides.
  assert.deepEqual(start({ vendor_ppvt: [{ ...acc, capacity_action_status: 'Closed', capacity_closure_remarks: 'r' }], msil_requirement: req }).st, ['msil_requirement', 'vendor_ppvt'])
})
t('PPVT (client, Dec 11): no delay-reason dropdown; C/M category locked while a plan is sent back; a plan sent back is marked for the vendor (capacity and quality, Vendor and MSIL PPVT), given anew and reviewed again; a closure being typed keeps its round open', async () => {
  const { PPVT_DEMO: def } = await import('../src/mock/ppvtDemo')
  const { clearChangedDependents, stampSubmittedCells, cellSubmitted, earlierRowOpen, sendBackDue } = await import('../src/engine')
  const calc = (v: any, today = '2026-12-09') => evaluateCalculatedFields(def, { scope: 'MSIL scope', ...v }, part, undefined, today, { today })
  const rule = (x: any) => rowRuleFor(def, x, { today: '2026-12-09' })
  for (const t of ['vendor_ppvt', 'msil_ppvt']) {
    const tf = def.fields.find((f) => f.key === t)!
    const col = (k: string) => tf.columns!.find((c) => c.key === k)!
    for (const p of ['capacity', 'quality']) {
      // (a) No dropdown: the reason for delay is a text box.
      assert.equal(tf.columns!.some((c) => c.key === `${p}_delay_reason`), false, `${t} ${p}: no delay dropdown`)
      assert.deepEqual([col(`${p}_delay_remark`).type, col(`${p}_delay_remark`).label], ['longText', `${p[0].toUpperCase()}${p.slice(1)} Reason for Delay`])
      // (c) C/M category: owed once the plan and date are in; locked and not asked while the plan is sent back.
      const cm = col(`${p}_cm_category`)
      const given = { vendor_done: 'Yes', [`${p}_action_plan`]: 'plan', [`${p}_target_date`]: '2026-12-20' }
      const back = { ...given, [`${p}_plan_decision`]: 'Send back', [`${p}_plan_remark`]: 'too vague' }
      assert.deepEqual([rule({})(cm.lockRule!, given), rule({})(cm.lockRule!, back)], [false, true], `${t} ${p}: C/M lock`)
      // (e) Sent back: plan and date marked for the vendor (filled, theirs to change), tagged.
      for (const k of [`${p}_action_plan`, `${p}_target_date`]) {
        assert.deepEqual([rule({})(col(k).needsYouWhen!, back), rule({})(col(k).needsYouWhen!, given)], [true, false], `${t} ${k}: marked when sent back`)
        assert.ok(col(k).tags!.some((tg) => rule({})(tg.when, back)), `${t} ${k}: tagged`)
        assert.equal(rule({})(col(k).reopenWhen!, back), true, `${t} ${k}: open again`)
        assert.equal(rule({})(col(k).lockRule!, back), false)
      }
      // Changing the plan or only the date clears MSIL's review: awaiting MSIL again, no longer marked.
      for (const k of [`${p}_action_plan`, `${p}_target_date`]) {
        const after: any = (clearChangedDependents(tf, [back], [{ ...back, [k]: k.endsWith('date') ? '2027-01-10' : 'new plan' }]) as any[])[0]
        assert.deepEqual([after[`${p}_plan_decision`], after[`${p}_plan_remark`]], [undefined, undefined], `${t} ${k}: review cleared`)
        assert.equal(rule({})(col(k).needsYouWhen!, after), false)
      }
    }
  }
  // Vendor PPVT, capacity and quality: the status shown to the vendor follows the send-back and the new plan.
  const vp = def.fields.find((f) => f.key === 'vendor_ppvt')!
  const base = { current_volume: 500, capacity_observed: 440, ppvt_actual_date: '2026-12-01', quality_status: 'NG', quality_issue: 'q', rejection_pct: 2, capacity_issue: 'x',
    capacity_action_plan: 'Second shift', capacity_target_date: '2026-12-20', quality_action_plan: 'Fixture', quality_target_date: '2026-12-22' }
  const sent = stampSubmittedCells(def, { vendor_ppvt: [base] }, 'Vendor').vendor_ppvt[0]
  for (const p of ['capacity', 'quality']) {
    const back = { ...sent, [`${p}_plan_decision`]: 'Send back', [`${p}_plan_remark`]: 'too vague' }
    const v = calc({ vendor_ppvt: [back] })
    assert.equal(v.vendor_ppvt[0][`${p}_step`], 'Plan sent back', `${p}: status`)
    assert.equal(v.plans_sent_back, 1)
    assert.equal(sendBackDue(def, v, { today: '2026-12-09' }), true, `${p}: the form goes to the vendor`)
    // The plan is submitted, but open again for the vendor.
    assert.equal(cellSubmitted(vp, `${p}_action_plan`, v.vendor_ppvt[0]), true)
    assert.equal(rule(v)(vp.columns!.find((c) => c.key === `${p}_action_plan`)!.reopenWhen!, v.vendor_ppvt[0]), true)
    const redone: any = (clearChangedDependents(vp, v.vendor_ppvt, [{ ...v.vendor_ppvt[0], [`${p}_action_plan`]: 'Better plan', [`${p}_target_date`]: '2027-01-05' }]) as any[])[0]
    const v2 = calc({ vendor_ppvt: [redone] })
    assert.equal(v2.vendor_ppvt[0][`${p}_step`], 'Plan awaiting MSIL', `${p}: given anew`)
    assert.equal(v2.vendor_ppvt[0][`${p}_first_target`], p === 'capacity' ? '2026-12-20' : '2026-12-22', 'the original date kept')
    assert.equal(rule(v2)(vp.columns!.find((c) => c.key === `${p}_plan_decision`)!.requiredRule!, v2.vendor_ppvt[0]), true, 'MSIL reviews it again')
    assert.equal(v2.plans_sent_back, 0)
  }
  // (d2) A closure typed letter by letter in an earlier round (the next round already open) never locks the row.
  const closedAcc = { ...sent, capacity_plan_decision: 'Accept', quality_plan_decision: 'Accept', capacity_action_status: 'Closed', quality_action_status: 'Closed', quality_closure_remarks: 'done' }
  for (const typed of ['', 'S', 'Se', 'Second shift running']) {
    const r = calc({ vendor_ppvt: [{ ...closedAcc, capacity_closure_remarks: typed }, {}] }).vendor_ppvt[0]
    assert.equal(earlierRowOpen(vp, r, rule({ vendor_ppvt: [r, {}] })), true, `typing "${typed}"`)
    assert.equal(cellSubmitted(vp, 'capacity_closure_remarks', r), false)
  }
})
t('PPVT whole flow (client, Dec 11): MSIL\'s decisions final once saved; a sent-back plan must be changed and is reviewed again (marked for the PIC); Re-PPVT only once both actions are closed with remarks; nothing in the Re-PPVT locks after one letter; MSIL\'s quality NG needs its issue', async () => {
  const { PPVT_DEMO: def } = await import('../src/mock/ppvtDemo')
  const { clearChangedDependents, stampSubmittedCells, stampFinalCells, cellSubmitted, reopenSubmittedCells, rowsToStart, newRowFor, validateSave } = await import('../src/engine')
  const today = '2026-12-11'
  const ex = { today }
  const calc = (v: any) => evaluateCalculatedFields(def, { scope: 'Vendor scope', ...v }, part, undefined, today, ex)
  const rule = (x: any) => rowRuleFor(def, x, ex)
  const vp = def.fields.find((f) => f.key === 'vendor_ppvt')!
  const col = (k: string) => vp.columns!.find((c) => c.key === k)!
  // The form's cell rules (as FormRows): submitted / locked / reopened.
  const editable = (x: any, i: number, k: string, persona: string) => {
    const r = x.vendor_ppvt[i]; const c = col(k)
    if ((c.enteredBy ?? vp.enteredBy) !== persona || c.calc) return false
    if (c.showRule && !rule(x)(c.showRule, r)) return false
    if (c.lockRule && rule(x)(c.lockRule, r)) return false
    return !(cellSubmitted(vp, k, r) && !(c.reopenWhen && rule(x)(c.reopenWhen, r)))
  }
  const marked = (x: any, i: number, k: string, persona: string) => {
    const r = x.vendor_ppvt[i]; const c = col(k)
    const blank = r[k] === undefined || r[k] === null || r[k] === ''
    return editable(x, i, k, persona) && ((blank && (!!c.required || (!!c.requiredRule && rule(x)(c.requiredRule, r)))) || (!!c.needsYouWhen && rule(x)(c.needsYouWhen, r)))
  }
  const issues = (x: any, persona: string) => validateSave(def, { validationState: 'Sent back' } as any, x, part, ex, { persona, mandatory: true }).issues.map((i) => i.message).join(' | ')
  const edit = (x: any, i: number, patch: any) => { const before = x.vendor_ppvt; const after = before.map((r: any, j: number) => (j === i ? { ...r, ...patch } : r)); return calc({ ...x, vendor_ppvt: clearChangedDependents(vp, before, after) }) }
  const set = (x: any, i: number, patch: any) => calc({ ...x, vendor_ppvt: x.vendor_ppvt.map((r: any, j: number) => (j === i ? { ...r, ...patch } : r)) })

  // Round 1: the vendor declares both NG with both plans, submits.
  let x = calc({ vendor_ppvt: [{ current_volume: 1000, capacity_observed: 500, ppvt_actual_date: '2026-12-10', quality_status: 'NG', capacity_issue: 'short', quality_issue: 'burr', rejection_pct: 10,
    capacity_action_plan: 'Action 1', capacity_target_date: '2026-12-20', quality_action_plan: 'Action 2', quality_target_date: '2026-12-19' }], msil_requirement: [{}] })
  x = stampSubmittedCells(def, x, 'Vendor')
  // The PIC: quality accepted, capacity sent back; saved → final.
  assert.equal(marked(x, 0, 'capacity_plan_decision', 'PIC'), true, 'the PIC is asked to review')
  x = set(x, 0, { quality_plan_decision: 'Accept', capacity_plan_decision: 'Send back', capacity_plan_remark: 'capacity not ok', quality_cm_category: 'Part Correction' })
  assert.equal(rule(x)(col('capacity_cm_category').lockRule!, x.vendor_ppvt[0]), true, 'C/M locked while sent back')
  x = calc({ ...x, msil_requirement: [{ requirement: 'Re-PPVT' }] })
  x = stampFinalCells(def, x, 'PIC')
  for (const k of ['capacity_plan_decision', 'quality_plan_decision', 'capacity_plan_remark']) assert.equal(editable(x, 0, k, 'PIC'), false, `${k}: final once saved`)
  // The PIC's send-back of the form does not reopen them.
  x = calc(reopenSubmittedCells(def, x))
  assert.equal(editable(x, 0, 'capacity_plan_decision', 'PIC'), false, 'still final after the send-back')
  // The vendor: the status says what to do; the plan is marked; Submit waits for a change.
  assert.equal(x.vendor_ppvt[0].capacity_step, 'Plan sent back')
  assert.equal(marked(x, 0, 'capacity_action_plan', 'Vendor'), true)
  assert.match(issues(x, 'Vendor'), /change the Capacity Action Plan/)
  // The vendor closes quality (with its remarks): no Re-PPVT yet, capacity is still open.
  x = set(x, 0, { quality_action_status: 'Closed', quality_closure_remarks: 'ISSUE fixed' })
  assert.deepEqual(rowsToStart(def, x, ex).map((f) => f.key), [], 'quality closed, capacity sent back: no Re-PPVT')
  // A new capacity plan and date: MSIL's review clears and is asked again (marked for the PIC).
  x = edit(x, 0, { capacity_action_plan: 'Action 1 (second shift)' })
  x = edit(x, 0, { capacity_target_date: '2026-12-22' })
  assert.deepEqual([x.vendor_ppvt[0].capacity_plan_decision, x.vendor_ppvt[0].capacity_step], [undefined, 'Plan awaiting MSIL'])
  assert.doesNotMatch(issues(x, 'Vendor'), /change the/)
  x = stampSubmittedCells(def, x, 'Vendor')
  assert.equal(marked(x, 0, 'capacity_plan_decision', 'PIC'), true, 'marked for the PIC: review the new plan')
  assert.equal(editable(x, 0, 'capacity_plan_decision', 'PIC'), true)
  assert.equal(x.vendor_ppvt[0].capacity_first_target, '2026-12-20', 'the original date kept')
  // The PIC accepts; final.
  x = stampFinalCells(def, set(x, 0, { capacity_plan_decision: 'Accept', capacity_cm_category: '5. process optimisation' }), 'PIC')
  assert.equal(editable(x, 0, 'capacity_plan_decision', 'PIC'), false)
  // The vendor closes capacity: Re-PPVT once its closure remarks are in, not before.
  x = set(x, 0, { capacity_action_status: 'Closed' })
  assert.deepEqual(rowsToStart(def, x, ex).map((f) => f.key), [], 'closure remarks still owed')
  x = set(x, 0, { capacity_closure_remarks: 'Second shift running' })
  const st = rowsToStart(def, x, ex).map((f) => f.key).sort()
  assert.deepEqual(st, ['msil_requirement', 'vendor_ppvt'])
  for (const k of st) x[k] = [...x[k], newRowFor(def.fields.find((f) => f.key === k)!, 'System', x)]
  x = stampSubmittedCells(def, calc(x), 'Vendor')
  // Round 2 (Re-PPVT): every box open; typed letter by letter, nothing locks — also after a save with some boxes blank.
  assert.deepEqual([x.vendor_ppvt[1].prev_cap_open ?? '', x.vendor_ppvt[1].prev_qual_open ?? ''], ['', ''])
  // Client, Dec 11: the moment the Re-PPVT opens, its measurements are marked for the vendor (before anything is typed).
  for (const k of ['current_volume', 'capacity_observed', 'ppvt_actual_date', 'quality_status']) assert.equal(marked(x, 1, k, 'Vendor'), true, `Re-PPVT ${k} marked at once`)
  assert.equal(marked(x, 1, 'other_volume', 'Vendor'), false, 'optional: not marked')
  assert.match(issues(x, 'Vendor'), /Vendor PPVT: fill Current model volume \/ day, Capacity observed \/ day, PPVT Actual Date, Quality Status on row 2/)
  x = stampSubmittedCells(def, set(x, 1, { current_volume: 1000, ppvt_actual_date: '2026-12-18' }), 'Vendor')
  for (const typed of ['1', '10', '100', '1000']) {
    x = set(x, 1, { capacity_observed: Number(typed) })
    assert.equal(editable(x, 1, 'capacity_observed', 'Vendor'), true, `capacity observed "${typed}"`)
  }
  x = set(x, 1, { capacity_observed: 900 })
  for (const typed of ['s', 'sh', 'short by 100']) {
    x = set(x, 1, { capacity_issue: typed })
    assert.equal(editable(x, 1, 'capacity_issue', 'Vendor'), true, `capacity issue "${typed}"`)
  }
  // Round 1's decisions stay final.
  assert.equal(editable(x, 0, 'quality_plan_decision', 'PIC'), false)
  // MSIL's quality NG: the quality issue is mandatory.
  const mp = def.fields.find((f) => f.key === 'msil_ppvt')!
  const qi = mp.columns!.find((c) => c.key === 'quality_issue')!
  assert.deepEqual([rule({})(qi.requiredRule!, { quality_status: 'NG', vendor_overall: 'OK' }), rule({})(qi.requiredRule!, { quality_status: 'OK', vendor_overall: 'OK' })], [true, false])
  // Client, Dec 11: what the PIC enters in the MSIL PPVT and the requirement is final once saved (the vendor works to it);
  // a box the PIC left blank stays open; the vendor's plan in the MSIL PPVT stays the vendor's.
  const pic = stampFinalCells(def, { msil_ppvt: [{ vendor_done: 'Yes', current_volume: 1000, other_volume: 20, capacity_observed: 1000, ppvt_actual_date: '2026-12-11', capacity_issue: 'NG issue', quality_status: 'NG', capacity_action_plan: 'vendor plan' }], msil_requirement: [{ requirement: 'Re-PPVT' }] }, 'PIC')
  const mrow = pic.msil_ppvt[0]
  for (const k of ['current_volume', 'other_volume', 'capacity_observed', 'ppvt_actual_date', 'capacity_issue', 'quality_status']) assert.equal(cellSubmitted(mp, k, mrow), true, `MSIL PPVT ${k}: final once saved`)
  assert.equal(cellSubmitted(mp, 'quality_issue', { ...mrow, quality_issue: 'B' }), false, 'a box left blank stays open (no lock after one letter)')
  assert.equal(cellSubmitted(mp, 'capacity_action_plan', mrow), false, 'the vendor\'s cell is not the PIC\'s')
  const rq = def.fields.find((f) => f.key === 'msil_requirement')!
  assert.equal(cellSubmitted(rq, 'requirement', pic.msil_requirement[0]), true, 'requirement final once saved')
  // The vendor's own saves never make the vendor's entries final this way (they stay as the vendor submits them).
  assert.equal(stampFinalCells(def, { vendor_ppvt: [{ current_volume: 5 }] }, 'Vendor').vendor_ppvt[0]._sent, undefined)
})
t('Part inspection (client, Dec 9): the vendor\'s re-inspection date follows each closure on an accepted plan (latest so far); not editable (client, Dec 10)', async () => {
  const { joinRows, clearChangedDependents } = await import('../src/engine')
  const pi = PP_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const re = pi.fields.find((f) => f.key === 'reinspection')!
  const extra = { ...ruleExtra2(pi, {}), mrd: '2027-01-31', today: '2026-12-09' }
  const base = { inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'NG', msil_status: 'NG' }] }
  const orig = (no: number) => ({ round: 1, point_no: no, raised_by: 'Vendor', cat: 'Dimension', obs: `P${no}`, date: '2026-12-20', plan: 'x', pic_decision: 'Accept', _stage: 1, _outcome: 'Accepted' })
  const car = (no: number, more = {}) => ({ round: 2, point_no: no, raised_by: 'Vendor', cat: 'Dimension', obs: `P${no}`, carried: 1, _carry: 'reinspection:1', _kept: ['point_no'], pt_first_due: '2026-12-20', pt_due: '2026-12-20', plan_ok: 'Accept', ...more })
  const v = joinRows(pi, { ...base, ng_rows: [orig(1), orig(2), car(1, { vendor_judgment: 'Closed', vendor_closure: 'done', closed_on: '2026-12-05' }), car(2)], reinspection: [{ target_date: '2026-12-20' }] }, extra)
  assert.equal(v.reinspection[0].vendor_date, '2026-12-05', 'one point closed: its date at once')
  assert.equal(v.reinspection[0].round_done ?? '', '', 'the round is not done yet')
  const pend = joinRows(pi, { ...base, ng_rows: [{ ...orig(1), pic_decision: undefined, _stage: 0, _outcome: undefined }, orig(2), car(1, { plan_ok: '', vendor_judgment: 'Closed', vendor_closure: 'done', closed_on: '2026-12-05' }), car(2)], reinspection: [{ target_date: '2026-12-20' }] }, extra)
  assert.equal(pend.reinspection[0].vendor_date, '2026-12-05', 'client, Dec 10: the day the vendor closed it, whatever MSIL has decided')
  // Client, Dec 10: the PIC's date — the day it last judged a closure — filled by the system; the PIC may change it (kept).
  const judged = joinRows(pi, { ...v, ng_rows: v.ng_rows.map((r: any, i: number) => i === 2 ? { ...r, pic_judgment: 'Accept', pic_judged_on: '2026-12-08' } : r) }, extra)
  assert.equal(judged.reinspection[0].msil_date, '2026-12-08')
  const changed: any = clearChangedDependents(re, judged.reinspection, [{ ...judged.reinspection[0], msil_date: '2026-12-09' }])
  assert.equal(joinRows(pi, { ...judged, reinspection: changed }, extra).reinspection[0].msil_date, '2026-12-09', 'kept')
})
t('Client #244 / half-done (Dec 9): a point with Revise date pressed but no new timeline never leaves the vendor; a first send lists every cell filled', async () => {
  const { startReview } = await import('../src/engine')
  const pi = PP_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const car = { round: 2, point_no: 1, raised_by: 'Vendor', cat: 'Dimension', obs: 'P1', carried: 1, pt_first_due: '2026-12-20', pt_due: '2026-12-20', plan_ok: 'Accept', revise: 'Revise timeline' }
  const v = { inspection_applicability: 'Y', ng_rows: [car] }
  const rule = rowRuleFor(pi, v, { today: '2026-12-09' })
  assert.equal(startReview(pi, v, undefined, '2026-12-09T10:00:00Z', { field: 'ng_rows', rows: [0] }, rule).ng_rows[0]._stage ?? -1, -1, 'stays with the vendor')
  const full = { ...car, date: '2027-01-05', plan: 'New fixture' }
  const sent = startReview(pi, { ...v, ng_rows: [full] }, { ...v, ng_rows: [full] }, '2026-12-09T10:00:00Z', { field: 'ng_rows', rows: [0] }, rule).ng_rows[0]
  assert.equal(sent._stage, 0)
  const cols = (sent._log.at(-1).changes ?? []).map((c: any) => c.column)
  assert.ok(cols.includes('Correction timeline') && cols.includes('Action plan'), 'date and comment both in the history, though saved before')
})

section('Client feedback #242–#255 (Dec 11)')
t('Client #242: the planned dates follow the vendor\'s approved plan; a change waiting for MSIL, or rejected, keeps the dates approved before', async () => {
  const { resolveTrackedDates } = await import('../src/engine')
  const { approvedPlanDates } = await import('../src/domain')
  const { PPVT_DEMO } = await import('../src/mock/ppvtDemo')
  for (const id of ['pp-1', 'pp-2', 'pp-3', 'pp-4', 'pp-5', 'pp-6', 'pp-9', 'pp-11', 'pp-16', 'mpp-1', 'mpp-5', 'mpp-7']) assert.equal(act(id).followVendorPlan, true, id)
  assert.equal(PPVT_DEMO.followVendorPlan, true)
  const a = act('mpp-1')
  const row = { id: 'tpl-x', activityId: 'mpp-1', milestoneId: 'MPP', section: 'NP1', startOffset: -60, endOffset: -30 } as any
  const ver = (start: string, date: string) => ({ start, date, by: 'V', byRole: 'Vendor' as const, at: '2026-12-01T00:00:00Z', remark: 'Tool repair' })
  const withPlan = (vendorPlan: any) => ({ vendorPlan } as any)
  // No plan (and no MRD here): the system window, i.e. awaiting the MRD.
  assert.equal(resolveTrackedDates(row, undefined, undefined, a).status, 'awaitingMrd')
  const approved = withPlan({ status: 'Approved', current: ver('2026-10-01', '2026-11-01'), history: [] })
  assert.deepEqual(resolveTrackedDates(row, undefined, approved, a), { status: 'resolved', start: '2026-10-01', end: '2026-11-01', source: 'vendor' })
  // A change waiting for MSIL, then rejected: the approved dates stay in force.
  const pending = withPlan({ status: 'Submitted', current: ver('2026-10-05', '2026-11-20'), approved: { start: '2026-10-01', date: '2026-11-01' }, history: [] })
  assert.equal((resolveTrackedDates(row, undefined, pending, a) as any).end, '2026-11-01')
  const rejected = withPlan({ status: 'Sent back', current: ver('2026-10-05', '2026-11-20'), approved: { start: '2026-10-01', date: '2026-11-01' }, history: [] })
  assert.equal((resolveTrackedDates(row, undefined, rejected, a) as any).end, '2026-11-01')
  // Accepted: the new dates.
  const accepted = withPlan({ status: 'Approved', current: ver('2026-10-05', '2026-11-20'), approved: { start: '2026-10-05', date: '2026-11-20' }, history: [] })
  assert.equal((resolveTrackedDates(row, undefined, accepted, a) as any).end, '2026-11-20')
  // A first plan still waiting for MSIL: nothing approved yet, the system window.
  assert.equal(approvedPlanDates({ status: 'Submitted', current: ver('2026-10-05', '2026-11-20'), history: [] }), undefined)
  assert.equal(resolveTrackedDates(row, undefined, withPlan({ status: 'Submitted', current: ver('2026-10-05', '2026-11-20'), history: [] }), a).status, 'awaitingMrd')
  // The setting off: the plan does not move the dates.
  assert.equal(resolveTrackedDates(row, undefined, approved, { ...a, followVendorPlan: false }).status, 'awaitingMrd')
})
t('Client #243: OTOP — the top status shows the Non-OTOP breakup; the OTOP check row shows the overall breakup next to its status', () => {
  const otopDef = act('mpp-1')
  assert.equal(otopDef.headline?.detailField, 'otop_nonotop_reason')
  assert.deepEqual(otopDef.headline?.bad, ['Non-OTOP'])
  const col = otopDef.fields.find((f) => f.key === 'otop_check')!.columns!
  assert.equal(col.at(-1)!.key, 'overall_breakup', 'last, after the status')
  assert.equal(col.at(-1)!.enteredBy, 'System')
  const of = (rows: string[]) => evaluateCalculatedFields(otopDef, { otop_check: [{}], non_otop_reasons: rows.map((b) => ({ breakup: b })) }, undefined, undefined).otop_check[0].overall_breakup ?? ''
  assert.deepEqual([of(['Tool Not Ready']), of(['Process Not Ready', 'Process Not Ready']), of(['Tool Not Ready', 'Process Not Ready']), of([])], ['Tool Not Ready', 'Process Not Ready', 'Tool & Process Not Ready', ''])
})
t('Client #255 / #254: PPVT — a Re-PPVT the vendor found OK keeps the last NG at the top until MSIL has done its PPVT; the latest round\'s values for the output screen', async () => {
  const { PPVT_DEMO: def } = await import('../src/mock/ppvtDemo')
  const c = (v: Record<string, any>) => evaluateCalculatedFields(def, v, part, undefined, '2026-12-11', { today: '2026-12-11' })
  const ng = { current_volume: 500, capacity_observed: 400, ppvt_actual_date: '2026-12-01', quality_status: 'OK' }
  const ok = { current_volume: 500, capacity_observed: 520, ppvt_actual_date: '2026-12-10', quality_status: 'OK' }
  const r1 = { scope: 'MSIL scope', vendor_ppvt: [ng], msil_ppvt: [{ round_no: 1, ...ng }], msil_requirement: [{ requirement: 'Re-PPVT' }] }
  assert.equal(c(r1).latest_overall, 'Capacity NG')
  // Round 2: the vendor's Re-PPVT is OK, MSIL has not done its PPVT: still NG.
  const r2 = { ...r1, vendor_ppvt: [ng, ok], msil_requirement: [{ requirement: 'Re-PPVT' }, {}] }
  assert.equal(c(r2).latest_overall, 'Capacity NG', 'kept until MSIL confirms')
  // MSIL's PPVT of round 2 OK: OK. NG: MSIL's NG.
  assert.equal(c({ ...r2, msil_ppvt: [{ round_no: 1, ...ng }, { round_no: 2, ...ok }] }).latest_overall, 'OK')
  assert.equal(c({ ...r2, msil_ppvt: [{ round_no: 1, ...ng }, { round_no: 2, ...ok, quality_status: 'NG' }] }).latest_overall, 'Quality NG')
  // The vendor's Re-PPVT NG again: its NG.
  assert.equal(c({ ...r2, vendor_ppvt: [ng, { ...ok, quality_status: 'NG' }] }).latest_overall, 'Quality NG')
  // Counter Measure Verification (vendor only) and Vendor scope: the vendor's OK is the result.
  assert.equal(c({ ...r2, msil_requirement: [{ requirement: 'Counter Measure Verification' }, {}] }).latest_overall, 'OK')
  assert.equal(c({ scope: 'Vendor scope', vendor_ppvt: [ng, ok], msil_requirement: [{ requirement: 'Re-PPVT' }, {}] }).latest_overall, 'OK')
  // A first round the vendor found OK, before MSIL: as before (the vendor's).
  assert.equal(c({ scope: 'MSIL scope', vendor_ppvt: [ok], msil_requirement: [{}] }).latest_overall, 'OK')
  // #254: the values of the latest round: the vendor's until MSIL has done that round, then MSIL's.
  const v2 = c(r2)
  assert.deepEqual([v2.out_current_volume, v2.out_total_volume, v2.out_capacity_observed, v2.out_capacity_status, v2.out_quality_status, v2.out_headroom_pct, v2.out_round, v2.out_overall], [500, 500, 520, 'OK', 'OK', 4, 2, 'Capacity NG'])
  const m2 = c({ ...r2, msil_ppvt: [{ round_no: 1, ...ng }, { round_no: 2, ...ok, capacity_observed: 510 }] })
  assert.equal(m2.out_capacity_observed, 510)
  assert.equal(m2.out_headroom_pct, 2)
  const v1 = c(r1)
  assert.equal(v1.out_shortage, 100)
  assert.equal(v1.out_headroom_pct, -20)
  for (const f of def.fields.filter((x) => x.key.startsWith('out_'))) {
    assert.ok(f.showOnDashboard && f.showInPartList && f.showInDrillList && f.hiddenFromForm, f.key)
    assert.equal(f.source, 'calculated', f.key)
  }
})
t('Client, Dec 13: PPVT — a new round not judged yet keeps the last status at the top (NG stays NG until the new judgment)', async () => {
  const { PPVT_DEMO: def } = await import('../src/mock/ppvtDemo')
  const c = (v: Record<string, any>) => evaluateCalculatedFields(def, v, part, undefined, '2026-12-13', { today: '2026-12-13' })
  const ng = { current_volume: 500, capacity_observed: 400, ppvt_actual_date: '2026-12-01', quality_status: 'OK' }
  const ok = { current_volume: 500, capacity_observed: 520, ppvt_actual_date: '2026-12-10', quality_status: 'OK' }
  // Counter Measure Verification opened round 2; the vendor has not given its new PPVT yet: still the round-1 NG.
  const cmv = { scope: 'MSIL scope', vendor_ppvt: [ng, {}], msil_ppvt: [{}], msil_requirement: [{ requirement: 'Counter Measure Verification' }, {}] }
  assert.equal(c(cmv).latest_overall, 'Capacity NG')
  // Vendor scope, Re-PPVT round 2 still empty: the NG too.
  assert.equal(c({ scope: 'Vendor scope', vendor_ppvt: [ng, {}], msil_requirement: [{ requirement: 'Re-PPVT' }, {}] }).latest_overall, 'Capacity NG')
  // MSIL found NG in round 1, round 2 empty: MSIL's NG.
  assert.equal(c({ scope: 'MSIL scope', vendor_ppvt: [ok, {}], msil_ppvt: [{ round_no: 1, ...ok, quality_status: 'NG' }, {}], msil_requirement: [{ requirement: 'Re-PPVT' }, {}] }).latest_overall, 'Quality NG')
  // As soon as the vendor judges round 2, its status (OK after Counter Measure Verification).
  assert.equal(c({ ...cmv, vendor_ppvt: [ng, ok] }).latest_overall, 'OK')
  // Nothing judged at all: blank (no chip).
  assert.equal(c({ scope: 'MSIL scope', vendor_ppvt: [{}], msil_requirement: [{}] }).latest_overall ?? '', '')
  // The engine's "last value given".
  const { evaluateCalculatedFields: ev } = await import('../src/engine')
  const lastDef = { ...def, fields: [{ key: 'pick', label: 'Pick', type: 'text', enteredBy: 'System', source: 'calculated', calc: { rules: [], else: { kind: 'aggregate', fn: 'last', sources: [{ table: 't', column: 's' }, { table: 'u', column: 's' }] } } }] } as unknown as ActivityDefinition
  assert.equal(ev(lastDef, { t: [{ s: 'a' }, { s: 'b' }, {}] }, part).pick, 'b')
  assert.equal(ev(lastDef, { t: [{}], u: [{ s: 'x' }] }, part).pick, 'x')
  // Part Category "B".
  const { INTAKE_FIELDS } = await import('../src/mock/partIntakeFields')
  assert.deepEqual(INTAKE_FIELDS.find((f) => f.key === 'part_category')!.options, ['A', 'AR', 'A/AR', 'B', 'G', 'F'])
})
t('Client, Dec 13: the report has a summary (form state, rows per status), also the first sheet of its Excel', async () => {
  const { buildFormReport } = await import('../src/features/workspace/formReportModel')
  const sor = act('pp-3')
  const v = { sor_categories: [{ sor_category_name: 'Alt', total: 2, agree: 0, disagree: 2, not_applicable: 0 }], disagreed_points: [{ category: 'Alt', requirement: 'Weld spec', reason: 'x', pic_decision: 'Accept', _stage: 1 }, { category: 'Alt', requirement: 'Paint', reason: 'y' }] }
  const m = buildFormReport(sor, v, {}, 'PIC', { partNo: 'X1', activity: sor.name, status: 'Open', formState: 'Submitted', task: 'PIC Review' }, [])
  assert.deepEqual(m.summary.slice(0, 3), [['Current status', 'Open'], ['Form', 'Submitted'], ['Next step', 'PIC Review']])
  const pts = m.summary.find(([k]) => k === sor.fields.find((f) => f.key === 'disagreed_points')!.label)
  assert.ok(pts && pts[1].startsWith('2 rows'), JSON.stringify(m.summary))
})
t('Client #253: what is pending with the Vendor and with the PIC (the form\'s step, rows to decide / update, fields to fill, a date change)', async () => {
  const { pendencyOf, pendencyRoles } = await import('../src/engine/pendency')
  const fld = (key: string, enteredBy: string, extra: Record<string, any> = {}) => ({ key, label: key.toUpperCase(), type: 'text', mandatory: true, enteredBy, source: 'manual', validatedBy: null, showOnDashboard: false, ...extra })
  const def = { id: 'g', name: 'g', scope: 'Both', ownerPersona: 'PIC', followVendorPlan: true,
    flow: { steps: [{ stepIndex: 0, role: 'Vendor', label: 'Vendor', allowedOutcomes: ['Submit'] }, { stepIndex: 1, role: 'PIC', label: 'PIC', allowedOutcomes: ['Approve', 'Send back'] }] },
    fields: [fld('a', 'Vendor'), fld('b', 'Vendor')] } as unknown as ActivityDefinition
  assert.deepEqual(pendencyRoles(def, 'Vendor Submit'), ['Vendor', 'PIC'])
  const draft = pendencyOf(def, { values: {}, validationState: 'Draft' } as any, { a: 'x' }, part as any, {}, { task: 'Vendor Submit' })
  assert.deepEqual(draft.map((p) => [p.role, p.items.map((i) => i.text)]), [['Vendor', ['Submit', '1 field to fill']], ['PIC', []]])
  const review = pendencyOf(def, { values: { a: 'x', b: 'y' }, validationState: 'Submitted', vendorPlan: { status: 'Submitted', current: { start: '2026-12-01', date: '2026-12-20', by: 'V', byRole: 'Vendor', at: '' }, history: [] } } as any, { a: 'x', b: 'y' }, part as any, {}, { task: 'PIC Review' })
  assert.deepEqual(review.map((p) => [p.role, p.items.map((i) => i.text)]), [['Vendor', []], ['PIC', ['Review', '1 date change to decide']]])
  // A reviewed table: rows awaiting the PIC's decision; rows the vendor still owes.
  const sor = act('pp-3')
  const rows = [{ category: 'A', requirement: 'r1', reason: 'x', _stage: 0 }, { category: 'A', requirement: '', reason: '' }]
  const p3 = pendencyOf(sor, { values: {}, validationState: 'Submitted' } as any, { sor_categories: [{ sor_category_name: 'A', total: 2, agree: 0, disagree: 2, not_applicable: 0 }], disagreed_points: rows }, part as any, {}, { roles: ['Vendor', 'PIC'] })
  assert.ok(p3.find((p) => p.role === 'PIC')!.items.some((i) => i.text === '1 point to decide'), JSON.stringify(p3))
})
t('Client, Dec 12: one status for the top of the screen (what waits for the viewer, who has the form since when, what happened last)', async () => {
  const { statusModel } = await import('../src/engine/statusModel')
  const line = (role: string, ...items: string[]) => ({ role, items: items.map((text) => ({ text })) })
  const h = (action: string, persona: string, timestamp: string, extra: Record<string, any> = {}) => ({ action, persona, timestamp, ...extra }) as any
  const sub1 = h('Submitted', 'Vendor', '2026-12-01T10:00:00Z')
  const back = h('Sent back', 'PIC', '2026-12-02T10:00:00Z', { comment: 'Gauge reading over limit', actorName: 'R. Sharma' })
  const sub2 = h('Submitted', 'Vendor', '2026-12-03T10:00:00Z')
  // Vendor submitted, PIC to review: nothing for the vendor, who is waiting on the PIC since the submission.
  const v1 = statusModel({ pending: [line('Vendor'), line('PIC', 'Review')], role: 'Vendor', history: [sub1] })
  assert.equal(v1.tone, 'waiting')
  assert.deepEqual(v1.yours.items, [])
  assert.deepEqual(v1.others, [{ role: 'PIC', items: ['Review'], since: sub1.timestamp }])
  assert.deepEqual(v1.last, { kind: 'submitted', role: 'Vendor', at: sub1.timestamp })
  // Sent back: the vendor has it again since the send-back, with the reason; it is not a resubmission.
  const v2 = statusModel({ pending: [line('Vendor', '2 fields to fill'), line('PIC')], role: 'Vendor', history: [sub1, back] })
  assert.equal(v2.tone, 'yours')
  assert.deepEqual(v2.yours, { role: 'Vendor', items: ['2 fields to fill'], since: back.timestamp })
  assert.deepEqual(v2.last, { kind: 'sentBack', role: 'PIC', name: 'R. Sharma', at: back.timestamp, comment: 'Gauge reading over limit' })
  // Submitted again after the send-back: a resubmission, with the PIC since then.
  const p3 = statusModel({ pending: [line('Vendor'), line('PIC', 'Review')], role: 'PIC', history: [sub1, back, sub2] })
  assert.equal(p3.tone, 'yours')
  assert.deepEqual(p3.yours, { role: 'PIC', items: ['Review'], since: sub2.timestamp })
  assert.equal(p3.last!.kind, 'resubmitted')
  assert.equal(p3.last!.comment, undefined, 'only a send-back carries its reason')
  // Rows the vendor sent one by one: the vendor's own later submission means it is no longer "since the send-back".
  const v4 = statusModel({ pending: [line('Vendor', '1 point to update'), line('PIC')], role: 'Vendor', history: [sub1, back, sub2] })
  assert.equal(v4.yours.since, undefined)
  // Nothing for anyone; approved (closed); not applicable; no history yet; a viewer who is not one of the roles.
  assert.equal(statusModel({ pending: [line('Vendor'), line('PIC')], role: 'PIC', history: [] }).tone, 'clear')
  const done = statusModel({ pending: [line('Vendor'), line('PIC')], role: 'Vendor', history: [sub1, h('Approved', 'PIC', '2026-12-04T10:00:00Z')], closed: true })
  assert.equal(done.tone, 'closed')
  assert.equal(done.last!.kind, 'approved')
  assert.equal(statusModel({ pending: [], role: 'Vendor', history: [], notApplicable: true }).tone, 'na')
  const none = statusModel({ pending: [line('Vendor', 'x')], role: 'Vendor', history: [] })
  assert.equal(none.last, undefined)
  assert.equal(none.yours.since, undefined)
  const sic = statusModel({ pending: [line('Vendor', 'x'), line('PIC', 'y')], role: 'SIC', history: [] })
  assert.deepEqual(sic.yours.items, [])
  assert.equal(sic.tone, 'waiting')
  // A send-back, a resubmission, then a PIC approval and a reopening: a later submission is a plain one again.
  const re = statusModel({ pending: [], role: 'PIC', history: [sub1, back, sub2, h('Approved', 'PIC', '2026-12-04T10:00:00Z'), h('Reopened', 'System', '2026-12-05T10:00:00Z'), h('Submitted', 'Vendor', '2026-12-06T10:00:00Z')] })
  assert.equal(re.last!.kind, 'submitted')
  // Real forms: the status reads the same on a real activity's pending lines.
  const { pendencyOf } = await import('../src/engine/pendency')
  const sor = act('pp-3')
  const lines = pendencyOf(sor, { values: {}, validationState: 'Submitted' } as any, {}, part as any, {}, { roles: ['Vendor', 'PIC'] })
  const real = statusModel({ pending: lines, role: 'PIC', history: [sub1] })
  assert.deepEqual(real.yours.items, lines.find((l) => l.role === 'PIC')!.items.map((i) => i.text))
})
t('Client #252: the form report lists the fields and every table row with its status and history, as the role may see it', async () => {
  const { buildFormReport, reportText } = await import('../src/features/workspace/formReportModel')
  const { fmtDate } = await import('../src/features/scope')
  assert.equal(reportText('2026-12-05'), fmtDate('2026-12-05'))
  assert.equal(reportText(['a', 'b']), 'a, b')
  const sor = act('pp-3')
  const v = { sor_categories: [{ sor_category_name: 'Alt', total: 1, agree: 0, disagree: 1, not_applicable: 0 }], disagreed_points: [{ category: 'Alt', requirement: 'Weld spec', reason: 'Not feasible', pic_decision: 'Accept', classification: 'Cost Up', pic_remark: 'ok', _stage: 1, _log: [{ at: '2026-12-01T10:00:00Z', by: 'Vendor', action: 'Submitted' }, { at: '2026-12-02T10:00:00Z', by: 'PIC', action: 'Accept', text: 'ok' }] }] }
  const info = { partNo: 'X1', activity: sor.name }
  const pic = buildFormReport(sor, v, {}, 'PIC', info, [])
  const t2 = pic.tables.find((x) => x.title === sor.fields.find((f) => f.key === 'disagreed_points')!.label)!
  assert.ok(t2.columns.includes('Classification') && t2.columns.includes('Status') && t2.columns.at(-1) === 'History')
  assert.ok(t2.rows[0].at(-1)!.includes('Accept'), 'PIC sees the acceptance')
  const ven = buildFormReport(sor, v, {}, 'Vendor', info, [], {}, 'MSIL')
  const t3 = ven.tables.find((x) => x.title === t2.title)!
  assert.equal(t3.columns.includes('Classification'), false, 'hidden from the vendor')
  assert.equal(t3.rows[0].at(-1)!.includes('Accept'), false, 'the vendor does not see internal acceptances')
  assert.ok(pic.head.some(([k, val]) => k === 'Part' && val === 'X1'))
})
t('Client #242 (Dec 11): the form\'s planned-date fields are filled from the vendor\'s approved plan and locked; without one they are entered as before', async () => {
  const { ruleContext, evaluateRules, canEditField } = await import('../src/engine')
  const otopDef = act('mpp-1')
  const row = { id: 'tpl-x', activityId: 'mpp-1', milestoneId: 'MPP', section: 'NP1', startOffset: -60, endOffset: -30 } as any
  const plan = { status: 'Approved', current: { start: '2026-10-01', date: '2026-11-01', by: 'V', byRole: 'Vendor', at: '' }, history: [] }
  const extra = ruleContext(otopDef, row, part as any, { values: {}, vendorPlan: plan } as any, undefined)
  assert.deepEqual(extra.vendorPlan, { start: '2026-10-01', end: '2026-11-01' })
  const { values, states } = evaluateRules(otopDef, { otop_planned_start_date: '2026-09-01' }, part as any, extra)
  assert.equal(values.otop_planned_start_date, '2026-10-01', 'the approved plan replaces what was there')
  assert.equal(values.otop_planned_end_date, '2026-11-01')
  const f = otopDef.fields.find((x) => x.key === 'otop_planned_end_date')!
  assert.equal(canEditField(f, 'Vendor', { validationState: 'Draft' }, states[f.key]), false, 'changed only by a date-change request')
  // A change waiting for MSIL keeps the approved dates; no approved plan: entered by hand as before.
  const pend = ruleContext(otopDef, row, part as any, { values: {}, vendorPlan: { ...plan, status: 'Submitted', current: { ...plan.current, date: '2026-11-20' }, approved: { start: '2026-10-01', date: '2026-11-01' } } } as any, undefined)
  assert.equal(evaluateRules(otopDef, {}, part as any, pend).values.otop_planned_end_date, '2026-11-01')
  const none = ruleContext(otopDef, row, part as any, { values: {} } as any, undefined)
  assert.equal(none.vendorPlan, undefined)
  const hand = evaluateRules(otopDef, { otop_planned_end_date: '2026-09-15' }, part as any, none)
  assert.equal(hand.values.otop_planned_end_date, '2026-09-15')
  assert.equal(canEditField(f, 'Vendor', { validationState: 'Draft' }, hand.states[f.key]), true)
  // The other activities' planned dates follow too.
  const fp = (id: string) => act(id).fields.filter((x) => x.fromVendorPlan).map((x) => `${x.key}:${x.fromVendorPlan}`)
  assert.deepEqual(fp('pp-2'), ['planned_finish_date:end'])
  assert.deepEqual(fp('pp-4'), ['planned_bom_upload_date:end'])
  assert.deepEqual(fp('pp-6'), ['planned_start_date:start', 'planned_end_date:end'])
  assert.deepEqual(fp('mpp-5'), ['audit_planned_date:end'])
})

t('Client, Dec 13: the PIC\'s inspection dates are its own, owed to send the form on (not to save a draft); each closure has its "PIC closed on" date (kept) and an optional comment on Closed', async () => {
  const { decideRow, startReview, cellEditable } = await import('../src/engine/rowReview')
  const { validateSave } = await import('../src/engine')
  const def = act('pp-11')
  const ex = { mrd: '2026-12-31', today: '2026-12-03', part }
  const rule = (v: any) => rowRule2(def, v, ex)
  const entry: any = { values: {}, validationState: 'Submitted', history: [] }
  // First inspection: blank until the PIC types it; owed by the PIC once the vendor's date is in, except on a draft save.
  const v = { inspection_applicability: 'Y', first_inspection: [{ vendor_date: '2026-12-01', ecn: 'E1', vendor_status: 'OK', msil_status: 'OK' }] }
  assert.equal(evalAll2(def, v, ex).values.first_inspection[0].msil_date, undefined)
  const miss = (o: any, vals: any = v) => validateSave(def, entry, vals, part, ex, { persona: 'PIC', mandatory: true, ...o }).issues.filter((i) => i.field === 'first_inspection').length
  assert.equal(miss({}), 1, 'owed to send the form on')
  assert.equal(miss({ submitRequiredOnly: true }), 1, 'owed before the decisions go')
  assert.equal(miss({ draft: true }), 0, 'a draft save goes without it')
  assert.equal(miss({}, { ...v, first_inspection: [{ ...v.first_inspection[0], msil_date: '2026-12-02' }] }), 0)
  assert.equal(validateSave(def, entry, v, part, ex, { persona: 'Vendor', mandatory: true }).issues.filter((i) => i.field === 'first_inspection').length, 0, 'not the vendor\'s')
  // A closure the PIC checks: today by default, the date it types kept; editable while deciding, then locked.
  const f = def.fields.find((x) => x.key === 'ng_rows')!
  const col = (k: string) => f.columns!.find((c) => c.key === k)!
  const carried = { round: 2, point_no: 1, carried: 1, plan_ok: 'Accept', vendor_judgment: 'Closed', vendor_closure: 'done', closed_on: '2026-12-01', _stage: 0 }
  const vals = (r: any) => ({ inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'NG' }], reinspection: [{}], ng_rows: [{ round: 1, point_no: 1, plan: 'p', date: '2026-11-30', _stage: 1, _outcome: 'Accepted' }, r] })
  const picking = evalAll2(def, vals({ ...carried, pic_decision: 'Accept' }), ex).values.ng_rows[1]
  assert.equal(picking.pic_judged_on, '2026-12-03', 'today once Closed / Open is chosen')
  assert.equal(cellEditable(f, col('pic_judged_on'), picking, 'PIC', 'Submitted', rule(vals(picking))), true, 'the PIC may change it while deciding')
  assert.equal(columnVisible(f, col('pic_closure_comment'), picking, 'PIC', rule(vals(picking))), true, 'comment offered on Closed')
  const typed = decideRow(f, { ...carried, pic_judged_on: '2026-12-02' }, 'PIC', { pic_decision: 'Accept', pic_judged_on: '2026-12-02', pic_closure_comment: 'Checked on line' }, '2026-12-03T10:00:00Z').row!
  assert.deepEqual([typed.pic_judgment, typed.pic_judged_on, typed.pic_closure_comment], ['Accept', '2026-12-02', 'Checked on line'])
  assert.equal(cellEditable(f, col('pic_judged_on'), typed, 'PIC', 'Submitted', rule(vals(typed))), false, 'locked once decided')
  // Left Open: the date stays (the re-inspection date is the latest of them), the comment goes, also when the row is sent again.
  const open = decideRow(f, { ...carried, pic_judged_on: '2026-12-02' }, 'PIC', { pic_decision: 'Reject', pic_remark: 'not ok', pic_closure_comment: 'x' }, '2026-12-03T10:00:00Z').row!
  assert.deepEqual([open.pic_judgment, open.reclosing, open.pic_judged_on, open.pic_closure_comment, open._stage, open.pic_remark], ['Reject', undefined, '2026-12-02', undefined, -1, 'not ok'], 'Dec 28 (11 Dec flow): recorded "Closure rejected", its checked date and remark kept')
  assert.equal(columnVisible(f, col('pic_closure_comment'), { ...carried, pic_decision: 'Reject' }, 'PIC', rule(vals(open))), false, 'no comment on Open')
  const resent = startReview(def, { ng_rows: [{ ...open, plan: 'new', date: '2026-12-20' }] }, undefined, '2026-12-04T00:00:00Z').ng_rows[0]
  assert.equal(resent.pic_judged_on, '2026-12-02')
  const { joinRows } = await import('../src/engine')
  assert.equal(joinRows(def, vals(typed), {}).reinspection[0].msil_date, '2026-12-02')
  // OT and OTOP: the PIC's verification date, owed with its status, to send the form on.
  const otc = act('pp-9').fields.find((x) => x.key === 'ot_check')!.columns!
  const vd = otc.find((c) => c.key === 'pic_verify_date')!
  assert.deepEqual([vd.enteredBy, vd.requiredOnSubmit, otc.indexOf(vd) - otc.findIndex((c) => c.key === 'pic_status')], ['PIC', true, 1])
  assert.ok(act('pp-9').fields.find((x) => x.key === 'reot')!.columns!.some((c) => c.key === 'pic_verify_date'))
  const otopVd = act('mpp-1').fields.find((x) => x.key === 'otop_check')!.columns!.find((c) => c.key === 'pic_reverify_date')!
  assert.equal(otopVd.requiredOnSubmit, true)
  // Process audit: the actual date owed on Submit, not on a draft save; the closure's date and comment.
  const pa = act('mpp-5')
  const paMiss = (o: any) => validateSave(pa, { values: {}, validationState: 'Draft', history: [] } as any, { audit_planned_date: '2026-12-01' }, part, ex, { persona: 'PIC', mandatory: true, ...o }).issues.some((i) => i.field === 'audit_actual_date')
  assert.deepEqual([paMiss({}), paMiss({ draft: true })], [true, false])
  const obs = pa.fields.find((x) => x.key === 'ng_observations')!
  assert.deepEqual(obs.rowReview!.stages[1].columns, ['pic_closed_on', 'pic_closure_remark'])
  assert.equal(obs.columns!.find((c) => c.key === 'pic_closure_remark')!.label, 'PIC closure comment')
})

section('Activity Builder: every setting configurable (client, Dec 15)')
t('Builder: every setting of every shipped activity has a control in "All settings" (nothing only in code)', async () => {
  const { validateObject, SCHEMAS, newObject, validateSetting } = await import('../src/features/builder/settings/schema')
  const problems = SEED_ACTIVITIES.flatMap((a) => validateObject('activity', a, a.id))
  assert.deepEqual(problems.slice(0, 15), [], `${problems.length} settings the Builder cannot edit`)
  // New objects made by "+ Add" are valid as they are (their required settings filled in).
  for (const id of Object.keys(SCHEMAS) as (keyof typeof SCHEMAS)[]) assert.deepEqual(validateObject(id, newObject(id), id), [], id)
  // Process audit's whole review is there: the steps, the closure date, the close rule.
  const pa = SEED_ACTIVITIES.find((a) => a.id === 'mpp-5')!
  assert.ok(pa.approveWhen && validateSetting({ t: 'condition' }, pa.approveWhen, 'approveWhen').length === 0)
  const obs = pa.fields.find((f) => f.key === 'ng_observations')!
  assert.deepEqual(validateObject('rowReview', obs.rowReview, 'rowReview'), [])
  assert.ok(SCHEMAS.stage.some((p) => p.key === 'keepColumns') && SCHEMAS.column.some((p) => p.key === 'requiredOnSubmit') && SCHEMAS.field.some((p) => p.key === 'sapView'))
  // A setting the panel does not know is reported (e.g. a typo, or a property added without a Builder control).
  assert.match(validateObject('column', { key: 'a', label: 'A', type: 'text', colour: 'red' }, 'c')[0], /no setting in the Builder for "colour"/)
})
t('New version (client, Dec 15): the activity takes the new version with the Admin\'s changes carried over; a clash → the new version wins, noted', async () => {
  const { carryAdminEdits, diffEdits, applyEdits, editedBases } = await import('../src/store/configMerge')
  const base = SEED_ACTIVITIES.find((a) => a.id === 'mpp-5')!
  const col = (a: ActivityDefinition, k: string) => a.fields.find((f) => f.key === 'ng_observations')!.columns!.find((c) => c.key === k)!
  // The Admin renames a column, adds a field after the first, and changes the close button's wording.
  const extraField = { key: 'admin_note', label: 'Admin note', type: 'text', mandatory: false, enteredBy: 'PIC', source: 'manual', validatedBy: null, showOnDashboard: false } as any
  const mine: ActivityDefinition = {
    ...base, approveLabel: 'Close audit',
    fields: [base.fields[0], extraField, ...base.fields.slice(1)].map((f) => (f.key === 'ng_observations' ? { ...f, columns: f.columns!.map((c) => (c.key === 'action_plan' ? { ...c, label: 'Vendor action plan' } : c)) } : f))
  }
  // The new version changes another column and the same close-button wording.
  const next: ActivityDefinition = {
    ...base, approveLabel: 'Close the audit',
    fields: base.fields.map((f) => (f.key === 'ng_observations' ? { ...f, columns: f.columns!.map((c) => (c.key === 'target_date' ? { ...c, label: 'Target date (new)' } : c)) } : f))
  }
  const [out] = carryAdminEdits([mine], [next], { 'mpp-5': base }, '2026-12-15T00:00:00Z')
  assert.equal(col(out, 'action_plan').label, 'Vendor action plan', 'the Admin\'s change kept')
  assert.equal(col(out, 'target_date').label, 'Target date (new)', 'the new version\'s change in')
  assert.deepEqual(out.fields.slice(0, 2).map((f) => f.key), [base.fields[0].key, 'admin_note'], 'the Admin\'s field where it put it')
  assert.equal(out.approveLabel, 'Close the audit', 'a clash: the new version wins')
  assert.deepEqual(out.mergeNotes, [{ at: '2026-12-15T00:00:00Z', replaced: ['approveLabel'] }])
  // Nothing changed by the Admin: simply the new version. No base kept: the new version (as before).
  assert.equal(carryAdminEdits([base], [next], { 'mpp-5': base }, 'x')[0], next)
  assert.equal(carryAdminEdits([mine], [next], {}, 'x')[0], next)
  // An activity the Admin made stays; only changed activities keep their base.
  const own = { ...base, id: 'copy-x', name: 'My audit' }
  assert.deepEqual(carryAdminEdits([own], [next], {}, 'x').map((a) => a.id), ['mpp-5', 'copy-x'])
  assert.deepEqual(Object.keys(editedBases([mine, base], { 'mpp-5': base })), ['mpp-5'])
  assert.deepEqual(editedBases([base], { 'mpp-5': base }), {})
  // A removed setting goes; a list setting is one change.
  const removed = applyEdits(next, diffEdits(base, { ...base, approveHint: undefined } as any)).result
  assert.equal(removed.approveHint, undefined)
})

t('Builder: every shipped activity can be published again as it is (no Review-step error)', async () => {
  const { validateDraft } = await import('../src/features/builder/steps/ReviewStep')
  const bad = SEED_ACTIVITIES.filter((a) => !a.retired).flatMap((a) => validateDraft({ ...a, sourceId: a.id } as any).filter((m) => m.severity === 'error').map((m) => `${a.id}: ${m.message}`))
  assert.deepEqual(bad, [])
  // A field added in the Builder with a fetched source still needs its attribute.
  const draft: any = { ...SEED_ACTIVITIES[0], sourceId: null, fields: [{ key: 'field_1_0', label: 'X', type: 'text', source: 'sap', mandatory: false, enteredBy: 'System', validatedBy: null, showOnDashboard: false }] }
  assert.equal(validateDraft(draft).filter((m) => m.severity === 'error').length, 1)
})

section('RYG per activity and cascading by finish-to-start dependency (client, Dec 16)')
t('RYG: duration logic — not started 10% / 20% of the planned duration, started late, completed on / after the planned end', async () => {
  const { durationRyg } = await import('../src/engine/ryg')
  const lim = { y: 10, r: 20 }
  const L = (actS: string | undefined, actE: string | undefined, today: string) => durationRyg('2026-10-01', '2026-11-10', actS, actE, today, lim).level // 40 days
  assert.equal(L(undefined, undefined, '2026-09-20'), 'Green', 'planned start not reached')
  assert.equal(L(undefined, undefined, '2026-10-05'), 'Green', '4 days = 10%')
  assert.equal(L(undefined, undefined, '2026-10-06'), 'Yellow', '5 days = 13%')
  assert.equal(L(undefined, undefined, '2026-10-09'), 'Yellow', '8 days = 20%')
  assert.equal(L(undefined, undefined, '2026-10-10'), 'Red', '9 days = 23%')
  assert.equal(L(undefined, undefined, '2026-11-11'), 'Red', 'planned end passed')
  assert.equal(L('2026-10-04', undefined, '2026-10-20'), 'Green', 'started 3 days (8%) late')
  assert.equal(L('2026-10-08', undefined, '2026-10-20'), 'Yellow', 'started 7 days (18%) late')
  assert.equal(L('2026-10-02', undefined, '2026-11-12'), 'Red', 'started, planned end passed')
  assert.equal(L('2026-10-20', '2026-11-10', '2026-11-20'), 'Green', 'started late, completed on the planned end')
  assert.equal(L('2026-10-01', '2026-11-11', '2026-11-20'), 'Red', 'completed after the planned end')
})
t('RYG: single-day logic — 70% / 90% of the window passed; done within / after the window', async () => {
  const { singleDayRyg } = await import('../src/engine/ryg')
  const lim = { y: 70, r: 90 }
  const L = (done: string | undefined, today: string) => singleDayRyg('2026-10-01', '2026-10-11', done, today, lim).level // 10 days
  assert.equal(L(undefined, '2026-10-08'), 'Green', '70%')
  assert.equal(L(undefined, '2026-10-09'), 'Yellow', '80%')
  assert.equal(L(undefined, '2026-10-10'), 'Yellow', '90%')
  assert.equal(L(undefined, '2026-10-11'), 'Red', 'the last day: more than 90% passed')
  assert.equal(L(undefined, '2026-10-12'), 'Red', 'window closed')
  assert.equal(L(undefined, '2026-09-25'), 'Green', 'window not started')
  assert.equal(L('2026-10-11', '2026-10-20'), 'Green', 'done within the window')
  assert.equal(L('2026-10-12', '2026-10-20'), 'Red', 'done after the window')
})
t('RYG: quality logic — Red while an NG point is open, or closed after its planned closure or on / after the MRD; Green when all closed in time', async () => {
  const { qualityRyg, rygDetail } = await import('../src/engine/ryg')
  const def = act('mpp-5')
  const closed = (target: string, closure: string) => ({ point_no: 1, observation: 'x', action_plan: 'p', target_date: target, action_status: 'Closed', closure_remarks: 'ok', closure_date: closure, pic_decision: 'Accept', pic_closure_decision: 'Accept', _stage: 2, _outcome: 'Accepted' })
  assert.equal(qualityRyg(def, { ng_observations: [] }, '2026-12-01'), undefined, 'no points: not applicable')
  assert.equal(qualityRyg(def, { ng_observations: [{ point_no: 1, observation: 'x', target_date: '2026-12-20' }] }, '2026-12-01')!.level, 'Red', 'open (client, Dec 16: even before its date)')
  assert.equal(qualityRyg(def, { ng_observations: [closed('2026-11-10', '2026-11-08T10:00:00Z')] }, '2026-12-01')!.level, 'Green')
  const late = qualityRyg(def, { ng_observations: [closed('2026-11-10', '2026-11-12T10:00:00Z')] }, '2026-12-01')!
  assert.deepEqual([late.level, late.lines!.length], ['Red', 1])
  assert.equal(qualityRyg(def, { ng_observations: [closed('2026-12-10', '2026-12-02T10:00:00Z')] }, '2026-12-01')!.level, 'Red', 'closed after the MRD')
  // The overall colour is the worst; every logic's reason is listed, red first.
  const d = rygDetail({ def, entry: undefined, dates: { status: 'resolved', start: '2026-11-01', end: '2026-11-30' }, today: '2026-11-02', mrd: '2026-12-01', values: { audit_actual_date: '2026-11-02', ng_observations: [{ point_no: 1, observation: 'x' }] } })
  assert.equal(d.ryg, 'Red')
  assert.deepEqual(d.reasons.map((r) => [r.logic, r.level]), [['Quality', 'Red'], ['Single-day', 'Green']])
})
t('RYG: an activity without RYG settings is single-day, done when the form is closed; a late approval stays Red; awaiting MRD is Grey', async () => {
  const { rygDetail } = await import('../src/engine/ryg')
  const def = { fields: [] }
  const dates = { status: 'resolved' as const, start: '2026-10-01', end: '2026-10-11' }
  const approved = (on: string) => ({ validationState: 'Approved' as const, values: {}, history: [{ action: 'Approved', timestamp: `${on}T10:00:00Z` }] }) as any
  assert.equal(rygDetail({ def, entry: approved('2026-10-10'), dates, today: '2026-12-01', values: {} }).ryg, 'Green')
  assert.equal(rygDetail({ def, entry: approved('2026-10-15'), dates, today: '2026-12-01', values: {} }).ryg, 'Red')
  assert.equal(rygDetail({ def, entry: undefined, dates: { status: 'awaitingMrd', milestoneId: 'PP' }, today: '2026-12-01', values: {} }).ryg, 'Grey')
  assert.equal(rygDetail({ def, entry: undefined, dates, today: '2026-10-02', values: {}, predecessor: { days: 4, from: 'not finished, 4 days past its planned end', activity: 'OTOP status' } }).ryg, 'Yellow', 'cascading: at least Yellow')
})
t('Cascading (client, Dec 16): finish-to-start dependencies per trial, from the configuration; a late predecessor puts the dependent at risk', async () => {
  const { predecessorDelay } = await import('../src/engine/ryg')
  const deps = (id: string) => (act(id) ?? SEED_ACTIVITIES.find((a) => a.id === id)!).dependsOn ?? []
  const pairs = SEED_ACTIVITIES.flatMap((a) => (a.dependsOn ?? []).flatMap((d) => (d.trials ?? []).map((tr) => `${tr}: ${d.activityId} → ${a.id}`))).sort()
  assert.deepEqual(pairs, ['MPP: mpp-1 → mpp-12', 'MPP: mpp-1 → mpp-5', 'MPP: mpp-1 → mpp-7', 'MPP: mpp-1 → pp-11', 'PP: pp-9 → pp-11', 'SOP: mpp-1 → pp-11', 'SOP: mpp-1 → sop-15d'])
  assert.ok(deps('pp-11').every((d) => d.type === 'FS'))
  assert.equal(act('pp-9').cascade?.downstream, undefined, 'no hard list of downstream activities any more')
  // OTOP not finished, 6 days past its planned end; Part inspection was to start 2 days after it (lag 0): 4 days at risk.
  const late = predecessorDelay({ name: 'OTOP status', finish: { finish: '2026-11-16', late: 6, done: false } }, 0, '2026-11-12')!
  assert.deepEqual([late.days, late.activity], [4, 'OTOP status'])
  assert.equal(predecessorDelay({ name: 'OTOP', finish: { finish: '2026-11-10', late: 0, done: false } }, 0, '2026-11-05'), undefined, 'on time: no risk')
  assert.equal(predecessorDelay({ name: 'OTOP', finish: { finish: '2026-11-03', late: 3, done: true } }, 0, '2026-11-05'), undefined, 'late, but still before this one starts')
})

section('SOR Adherence examples (client, Dec 15)')
t('SOR Adherence showcase (client, Dec 15): every example opens without warnings, follows its closed PP SOR, numbers add up', () => {
  const d = buildDemoData(SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS)
  const def = SEED_ACTIVITIES.find((a) => a.id === 'mpp-12')!
  const states = new Set<string>()
  for (const c of SORA_SHOWCASE) {
    const pp = d.entries.find((e) => e.partNo === c.partNo && e.activityId === 'pp-3')
    const sora = d.entries.find((e) => e.partNo === c.partNo && e.activityId === 'mpp-12')
    assert.ok(pp && sora, `${c.partNo}: both forms seeded`)
    assert.equal(pp!.validationState, 'Approved', `${c.partNo}: PP SOR closed`)
    assert.ok(pp!.values.disagreed_points.every((r: any) => r._stage === 3), `${c.partNo}: every PP disagreed point closed`)
    states.add(sora!.validationState)
    const v = sora!.values
    // The form pulls these rows from the PP SOR: what is seeded is exactly what it would pull (pulled columns).
    for (const key of ['adherence_summary', 'disagreed_points']) {
      const f = def.fields.find((x) => x.key === key)!
      const pulled = pulledTableRows(f, SEED_ACTIVITIES, pp!.values[f.derivedRows!.fieldKey!])
      assert.equal(v[key].length, pulled.rows.length, `${c.partNo} ${key}: row count`)
      pulled.rows.forEach((r, i) => { for (const [k, val] of Object.entries(r)) assert.equal(String(v[key][i][k]), String(val), `${c.partNo} ${key}[${i}].${k}`) })
    }
    for (const r of pp!.values.sor_categories) assert.equal(r.agree + r.disagree + r.not_applicable, r.total, `${c.partNo} ${r.sor_category_name}: PP counts add up`)
    for (const r of v.adherence_summary) {
      assert.equal(r.disagreed_impl + r.disagreed_under + r.disagreed_not_impl, v.disagreed_points.filter((x: any) => x.pp_category === r.sor_category && x.status).length, `${c.partNo}: disagreed split counted`)
    }
    // Under-implementation rows: one per counted agreed point, numbered as the form numbers them.
    const f = def.fields.find((x) => x.key === 'agreed_under_points')!
    assert.deepEqual(v.agreed_under_points.map((r: any) => r._sl), rowsFromCount2(v.adherence_summary, f.derivedRows as any).map((r) => r._sl), `${c.partNo}: agreed under rows`)
    assert.deepEqual(evalRules2(def, v), [], `${c.partNo}: no sum warnings`)
  }
  assert.deepEqual([...states].sort(), ['Approved', 'Draft', 'Sent back', 'Submitted'])
  // Generic SOR Adherence rows are no longer seeded: other parts hold at most a vendor plan (planned dates), no form data.
  const others = d.entries.filter((e) => e.activityId === 'mpp-12' && !SORA_SHOWCASE.some((c) => c.partNo === e.partNo))
  assert.deepEqual(others.filter((e) => Object.keys(e.values).length > 0).map((e) => e.partNo), [])
  assert.ok(others.every((e) => e.validationState === 'Draft'), 'no empty form waiting on MSIL')
})

t('SOR confirmation showcase (client, Dec 15): one part per step of the point review, with real points, waiting on the right role', async () => {
  const { waitingRoles, rowStage } = await import('../src/engine')
  const d = buildDemoData(SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS)
  const def = SEED_ACTIVITIES.find((a) => a.id === 'pp-3')!
  const rv = def.fields.find((f) => f.key === 'disagreed_points')!.rowReview!
  const expect: Record<string, [string | null, string[]]> = {
    empty: [null, []], categories: ['Draft', []], ready: ['Draft', []], pic: ['Submitted', ['PIC']], picPartly: ['Submitted', ['PIC']],
    picSentBack: ['Sent back', []], sic: ['Submitted', ['SIC']], sicToPic: ['Submitted', ['PIC']], sicToVendor: ['Sent back', []], dpm: ['Submitted', ['DPM']], dpmToPic: ['Submitted', ['PIC']]
  }
  for (const c of SOR_CONF_SHOWCASE) {
    const e = d.entries.find((x) => x.partNo === c.partNo && x.activityId === 'pp-3')
    const [state, roles] = expect[c.step]
    assert.equal(e?.validationState ?? null, state, `${c.partNo} ${c.step}: state`)
    if (!e) continue
    const rows: any[] = e.values.disagreed_points
    // One point row per disagreed point counted in the categories, each with its category and Sl.
    assert.equal(rows.length, e.values.sor_categories.reduce((t: number, r: any) => t + r.disagree, 0))
    for (const r of e.values.sor_categories) assert.equal(r.agree + r.disagree + r.not_applicable, r.total)
    assert.deepEqual(waitingRoles(def, e.values), roles, `${c.partNo} ${c.step}: waiting on`)
    if (c.step !== 'categories') assert.ok(rows.every((r) => r.requirement && r.reason), `${c.partNo}: points described`)
    if (c.step === 'picSentBack' || c.step === 'sicToVendor') assert.ok(rows.some((r) => rowStage(r, rv) < 0 && r._note?.text), `${c.partNo}: a point back with the vendor, with the reason`)
  }
})

t('My Work "Approval workflow": sent back by SIC / DPM counts whole forms and single points, ever; an acceptance is not a send-back', async () => {
  const { sentBackBy } = await import('../src/features/mywork/workQueue')
  const d = buildDemoData(SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS)
  const byId = new Map(SEED_ACTIVITIES.map((a) => [a.id, a]))
  const insts = d.entries.map((e) => ({ entry: e, activity: byId.get(e.activityId)!, notApplicable: false } as any)).filter((i) => i.activity)
  const parts = (role: 'SIC' | 'DPM') => new Set(insts.filter((i) => sentBackBy(i, role)).map((i) => `${i.entry.partNo}|${i.entry.activityId}`))
  const sic = parts('SIC'), dpm = parts('DPM')
  // Points the SIC returned (to the PIC, to the vendor); the point the DPM returned to the PIC.
  assert.ok(sic.has('74821-M99X50|pp-3') && sic.has('75321-M99X60|pp-3'), 'SIC point send-backs')
  assert.ok(dpm.has('38731-M99X80|pp-3'), 'DPM point send-back')
  // Whole forms the SIC sent back (form history).
  assert.ok(insts.some((i) => i.entry.history.some((h: any) => h.persona === 'SIC' && h.action === 'Sent back') && sic.has(`${i.entry.partNo}|${i.entry.activityId}`)))
  // Accepted everywhere: not a send-back.
  for (const p of ['84621-M99X40', '38721-M99X70', '38711-M99W70']) assert.ok(!sic.has(`${p}|pp-3`) && !dpm.has(`${p}|pp-3`), p)
  assert.ok(!dpm.has('74821-M99X50|pp-3'), 'an SIC send-back is not the DPM\'s')
  // Still counted after the PIC re-decides it (ever): the SIC-returned point accepted again by the PIC.
  const { decideRow } = await import('../src/engine')
  const i = insts.find((x) => x.entry.partNo === '74821-M99X50' && x.entry.activityId === 'pp-3')!
  const f = i.activity.fields.find((x: any) => x.key === 'disagreed_points')
  const rows = i.entry.values.disagreed_points.map((r: any) => r._note ? decideRow(f, r, 'PIC', { pic_decision: 'Accept', classification: 'Cost Up', pic_remark: 'Rechecked: Cost Up.' }).row : r)
  assert.ok(sentBackBy({ ...i, entry: { ...i.entry, values: { ...i.entry.values, disagreed_points: rows } } }, 'SIC'))
})

section('OT dates by event (client, Dec 15)')
t('OT status: the dates are one table, a row per event (go-ahead → trial; OT stays in the OT check); every cell is a field of the form; each step\'s delay remark can be given whenever its dates can change', () => {
  const g = (pp9.fieldGrid ?? [])[0]
  assert.ok(g, 'OT has its dates table')
  assert.deepEqual(g.rows.map((r) => r.label), ['Tool go-ahead (MSIL)', 'Tool cutting', 'Tool assembly', 'Tool trial'])
  assert.deepEqual(g.columns, ['Planned start', 'Planned end', 'Actual start', 'Actual end', 'Status', 'Delay remark'])
  for (const r of g.rows) {
    assert.equal(r.cells.length, g.columns.length, r.label)
    for (const k of r.cells) if (k) assert.ok(pp9.fields.some((f) => f.key === k), `${r.label}: ${k} is a field`)
  }
  // One-date events sit under Planned end / Actual end.
  assert.deepEqual(g.rows[3].cells.slice(0, 4), [null, 'tool_trial_planned_date', null, 'tool_trial_actual_date'])
  for (const s of ['tool_cutting', 'tool_assembly', 'tool_trial']) {
    const f = pp9.fields.find((x) => x.key === `${s}_delay_remark`)!
    assert.equal(f.alwaysEditable, true, s)
    assert.ok((f.rules ?? []).some((r) => r.action === 'makeMandatory'), `${s}: required when late`)
  }
})

section('Usage Report (client, Dec 16)')
t('Usage Report: MSIL departments are the sections NP1–NP6, each with users', () => {
  const u = buildUsage('2026-12-16', [{ code: 'V1001', name: 'Minda Industries' }])
  const depts = new Set(u.users.filter((x) => x.kind === 'MSIL').map((x) => x.dept))
  assert.deepEqual([...depts].sort(), ['NP1', 'NP2', 'NP3', 'NP4', 'NP5', 'NP6'])
  assert.equal(u.users.find((x) => x.name === 'Rahul Verma')!.dept, 'NP1')
})

section('End-to-end findings (Dec 16)')
t('An always-editable vendor field (OT tool dates) is open while the form is open, and closed once MSIL has approved it', () => {
  const f = pp9.fields.find((x) => x.key === 'tool_cutting_actual_end_date')!
  assert.equal(f.alwaysEditable, true)
  assert.equal(canEditField(f, 'Vendor', { validationState: 'Submitted' } as any, {}), true)
  assert.equal(canEditField(f, 'Vendor', { validationState: 'Approved' } as any, {}), false)
  assert.equal(canEditField(f, 'Vendor', { validationState: 'Approved' } as any, { reopened: true }), true)
})

t('Sample data (client, Dec 16): every submitted or approved sample case passes today\'s checks; calculated values are current; points agree with their form', async () => {
  const { validateSave, ruleContext, evaluateRules } = await import('../src/engine/saveRules')
  const { reviewEntryState, hasReviewRows } = await import('../src/engine/rowReview')
  const d = buildDemoData(SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS)
  const problems: string[] = []
  for (const e of d.entries) {
    if (e.notApplicable) continue
    const def = SEED_ACTIVITIES.find((a) => a.id === e.activityId)!
    const row = SEED_TEMPLATE_ROWS.find((r) => r.id === e.templateRowId)!
    const part = d.parts.find((p) => p.partNo === e.partNo)!
    const extra = ruleContext(def, row, part, e, d.models.find((m) => m.name === part.model))
    const filler = def.flow.steps[0]?.role ?? 'PIC'
    if (e.validationState === 'Submitted' || e.validationState === 'Approved') {
      for (const i of validateSave(def, e, e.values, part, extra, { persona: filler, mandatory: true }).issues) if (i.severity === 'block') problems.push(`${def.id} ${e.partNo} [${e.validationState}]: ${i.message}`)
    }
    const { values: live } = evaluateRules(def, { ...e.values }, part, extra)
    for (const f of def.fields) {
      if (!(f.source === 'calculated' || f.calc) || f.type === 'table' || e.values[f.key] === undefined || live[f.key] === undefined) continue
      if (JSON.stringify(e.values[f.key]) !== JSON.stringify(live[f.key])) problems.push(`${def.id} ${e.partNo}: stored ${f.key} ${JSON.stringify(e.values[f.key])}, now ${JSON.stringify(live[f.key])}`)
    }
    // A form approved has no point still open; one with MSIL has none waiting on nobody (the showcase's "round open
    // while the plan waits" cases show points with the vendor on a form with MSIL, by design).
    if (hasReviewRows(def, live) && e.validationState === 'Approved' && reviewEntryState(def, live) === 'Sent back') problems.push(`${def.id} ${e.partNo}: approved with points sent back`)
  }
  assert.deepEqual(problems, [])
})

t('The PIC\'s own forms (client, Dec 16): the PIC submits and approves first, then the SIC approves, then the DPM', async () => {
  const { transitionEntry, taskOf } = await import('../src/engine')
  for (const id of ['pp-1', 'pp-2', 'pp-5', 'pp-6', 'pp-16']) {
    const def = act(id)
    assert.deepEqual(def.flow.steps.map((s) => s.role), ['PIC', 'PIC', 'SIC', 'DPM'], id)
    let e: any = { id: 'e', templateRowId: 'r', activityId: id, partNo: 'P', values: {}, validationState: 'Draft', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'PIC' }
    const task = () => taskOf({ activity: def, entry: e, part: { partNo: 'P' } as any, status: e.validationState }, { releases: [], acks: [] })
    assert.equal(task(), 'PIC Data Entry')
    e = transitionEntry(def, e, 'Submit', undefined, 'PIC')
    assert.deepEqual([e.validationState, e.currentStepIndex, task()], ['Submitted', 1, 'PIC Approve'])
    e = transitionEntry(def, e, 'Approve', undefined, 'PIC')
    assert.deepEqual([e.validationState, e.currentStepIndex, task()], ['Submitted', 2, 'SIC Approve'])
    e = transitionEntry(def, e, 'Approve', undefined, 'SIC')
    assert.deepEqual([e.validationState, e.currentStepIndex, task()], ['Submitted', 3, 'DPM Approve'])
    e = transitionEntry(def, e, 'Approve', undefined, 'DPM')
    assert.equal(e.validationState, 'Approved')
  }
  // Sample forms waiting at the SIC or the DPM show the earlier approvals in their history.
  const d = buildDemoData(SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS)
  const waiting = d.entries.filter((e) => ['pp-1', 'pp-6'].includes(e.activityId) && e.validationState === 'Submitted')
  assert.ok(waiting.some((e) => e.currentStepIndex === 2) && waiting.some((e) => e.currentStepIndex === 3))
  for (const e of waiting) assert.equal(e.history.filter((h) => h.action === 'Approved').length, e.currentStepIndex - 1, e.partNo)
})

t('Process audit (E2E, Dec 17): an NG audit is not sent on without an observation (the PIC raises them)', async () => {
  const { validateSave } = await import('../src/engine/saveRules')
  const pa = act('mpp-5')
  const e: any = { id: 'e', templateRowId: 'r', activityId: 'mpp-5', partNo: 'P', values: {}, validationState: 'Draft', history: [], currentStepIndex: 0, updatedAt: '', updatedBy: 'PIC' }
  const v = { applicability_part_wise: 'Y', audit_planned_date: '2026-10-20', audit_actual_date: '2026-10-05', audit_status: 'NG' }
  const r = validateSave(pa, e, v, undefined, {}, { persona: 'PIC', mandatory: true })
  assert.ok(r.issues.some((i) => i.field === 'ng_observations' && i.severity === 'block'), JSON.stringify(r.issues))
  const ok = validateSave(pa, e, { ...v, audit_status: 'OK' }, undefined, {}, { persona: 'PIC', mandatory: true })
  assert.ok(!ok.issues.some((i) => i.field === 'ng_observations'))
})

t('One vocabulary for action points (client, Dec 17): Process audit, PPVT, Part inspection, OT and OTOP use the same status words', () => {
  const WORDS = new Set(['Awaiting action plan', 'Plan sent back', 'Plan awaiting MSIL', 'Plan accepted: vendor to close', 'Due this week', 'Overdue', 'New target date requested', 'New target date given', 'Closure awaiting MSIL', 'Closure awaiting MSIL · plan pending', 'Closure rejected', 'Closed late: reason for delay owed', 'Closed on time', 'Closed late'])
  const cols: [string, string, string][] = [['mpp-5', 'ng_observations', 'obs_status'], ['pp-11', 'ng_rows', 'pt_status'], ['pp-9', 'non_ot_rows', 'pt_status'], ['mpp-1', 'non_otop_reasons', 'pt_status'], ['sop-15d', 'vendor_ppvt', 'capacity_step'], ['sop-15d', 'vendor_ppvt', 'quality_step'], ['sop-15d', 'msil_ppvt', 'quality_step']]
  for (const [a, t2, c] of cols) {
    const col = SEED_ACTIVITIES.find((x) => x.id === a)!.fields.find((f) => f.key === t2)!.columns!.find((x) => x.key === c)!
    for (const o of col.options ?? []) assert.ok(WORDS.has(o), `${a} ${c}: "${o}" is not one of the shared words`)
  }
})

t('Pending with (E2E, Dec 17): a Process audit whose observations are with the vendor is pending with the vendor, not the PIC', async () => {
  const { pendencyOf } = await import('../src/engine')
  const pa = act('mpp-5')
  const part: any = { partNo: 'P', vendorName: 'Minda Industries', vendorCode: 'V1001', section: 'NP1', pic: 'Rahul Verma' }
  const ctx: any = { picAssignments: [], releases: [{ partNo: 'P', released: true, at: '2026-09-01T00:00:00Z' }], acks: [{ partNo: 'P', status: 'Acknowledged', at: '2026-09-02T00:00:00Z' }], today: '2026-10-15' }
  const obs = (extra: Record<string, any>) => ({ point_no: 1, observation: 'No poka-yoke', action_plan: 'Sensor', target_date: '2026-10-30', ...extra })
  const sentBack: any = { id: 'e', templateRowId: 'r', activityId: 'mpp-5', partNo: 'P', validationState: 'Sent back', currentStepIndex: 0, history: [], updatedAt: '', updatedBy: 'PIC',
    values: { audit_status: 'NG', ng_observations: [obs({ _stage: -1, pic_decision: 'Reject', pic_remark: 'Too general', _note: { by: 'PIC', text: 'Too general' } })] } }
  assert.equal(pendencyOf({ activity: pa, entry: sentBack, part, status: 'Sent back' }, ctx)?.role, 'Vendor')
  const waitingPic: any = { ...sentBack, validationState: 'Submitted', values: { audit_status: 'NG', ng_observations: [obs({ _stage: 0 })] } }
  assert.equal(pendencyOf({ activity: pa, entry: waitingPic, part, status: 'Submitted' }, ctx)?.role, 'PIC')
})
t('Hints (E2E, Dec 16): the step says what its button says; no "Approve" while points wait for a decision or are with the vendor', async () => {
  const { pendencyOf } = await import('../src/engine/pendency')
  const part: any = { partNo: 'P', vendorName: 'Minda Industries', vendorCode: 'V1001', section: 'NP1' }
  const pa = act('mpp-5')
  const obs = (x: Record<string, any>) => ({ point_no: 1, observation: 'No poka-yoke', action_plan: 'Sensor', target_date: '2026-10-30', ...x })
  const pic = (values: any, task: string) => pendencyOf(pa, { values, validationState: 'Submitted' } as any, values, part, {}, { task, roles: ['Vendor', 'PIC'] }).find((l) => l.role === 'PIC')!.items.map((i) => i.text)
  // Everything closed: the PIC's step reads as its button ("Close activity" on the audit).
  assert.equal(pa.approveLabel, 'Close activity')
  const done = pic({ audit_status: 'NG', ng_observations: [obs({ _stage: 2, pic_decision: 'Accept', action_status: 'Closed', pic_closure_decision: 'Accept' })] }, 'PIC Approve')
  assert.ok(done.includes('Close activity') && !done.includes('Approve'), JSON.stringify(done))
  // A plan waiting for the PIC: the decision first, no "Approve".
  const deciding = pic({ audit_status: 'NG', ng_observations: [obs({ _stage: 0 })] }, 'PIC Approve')
  assert.ok(deciding.some((t) => /to decide/.test(t)) && !deciding.some((t) => t === 'Approve' || t === 'Close activity'), JSON.stringify(deciding))
  // A point still with the vendor: no "Approve" for the PIC.
  const withVendor = pic({ audit_status: 'NG', ng_observations: [obs({ _stage: -1, pic_decision: 'Reject', pic_remark: 'Too general' })] }, 'PIC Approve')
  assert.ok(!withVendor.some((t) => t === 'Approve' || t === 'Close activity'), JSON.stringify(withVendor))
})
t('Closure never without its plan (client, Dec 16): a point closed while its action plan is not sent stays with the vendor; sent together, both go', async () => {
  const { startReview, rowRuleFor } = await import('../src/engine')
  const def = act('mpp-1')
  const src = { round: 1, point_no: 1, raised_by: 'PIC', due_to_ecn: 'N', breakup: 'Tool Not Ready', nonotop_reason: ['Process Maturation Delay'], detail: 'x', action_plan: 'rework die', revised_otop_date: '2026-11-30' }
  const copy = { round: 2, point_no: 1, raised_by: 'PIC', due_to_ecn: 'N', breakup: 'Tool Not Ready', nonotop_reason: ['Process Maturation Delay'], detail: 'x', carried: 1, _carry: true, _kept: ['point_no', 'raised_by', 'due_to_ecn', 'breakup', 'nonotop_reason', 'detail'], vendor_judgment: 'Closed', vendor_closure: 'done', closed_on: '2026-11-29' }
  const vals = { non_otop_reasons: [src, copy] }
  const rule = rowRuleFor(def, vals, { today: '2026-11-29' } as any)
  const only = startReview(def, vals, undefined, undefined, { field: 'non_otop_reasons', rows: [1] }, rule)
  assert.deepEqual(only.non_otop_reasons.map((r: any) => r._stage ?? -1), [-1, -1], 'the closure waits for its plan')
  const both = startReview(def, vals, undefined, undefined, undefined, rule)
  assert.deepEqual(both.non_otop_reasons.map((r: any) => r._stage), [0, 0], 'plan and closure in one submit')
})
t('Hints (E2E, Dec 16): a point waiting for something else (e.g. a closure sent before its plan) owes the PIC nothing', async () => {
  const { pendencyOf } = await import('../src/engine/pendency')
  const part: any = { partNo: 'P', vendorName: 'Minda Industries', vendorCode: 'V1001', section: 'NP1' }
  const def = act('mpp-1')
  const copy = { round: 2, point_no: 1, raised_by: 'PIC', due_to_ecn: 'N', breakup: 'Tool Not Ready', nonotop_reason: ['Process Maturation Delay'], detail: 'x', carried: 1, vendor_judgment: 'Closed', vendor_closure: 'done', closed_on: '2026-11-29', _stage: 0 }
  const src = { round: 1, point_no: 1, raised_by: 'PIC', due_to_ecn: 'N', breakup: 'Tool Not Ready', nonotop_reason: ['Process Maturation Delay'], detail: 'x', action_plan: 'rework', revised_otop_date: '2026-11-30' }
  const values = { non_otop_reasons: [src, copy] }
  const pic = pendencyOf(def, { values, validationState: 'Submitted' } as any, values, part, {}, { roles: ['Vendor', 'PIC'] }).find((l) => l.role === 'PIC')!.items.map((i) => i.text)
  assert.ok(!pic.some((t) => /to update|to fill/.test(t)), JSON.stringify(pic))
})
t('Progress Status (client, Dec 17): every activity has its own work stages, none of them the part handshake', async () => {
  const { rowRuleFor } = await import('../src/engine')
  for (const a of SEED_ACTIVITIES) {
    const steps = a.progressSteps ?? []
    assert.ok(steps.length >= 2, `${a.id}: stages`)
    assert.ok(!steps.some((st) => /release|acknowledge/i.test(st.label)), `${a.id}: no handshake`)
    const done = (v: Record<string, any>) => steps.map((st) => rowRuleFor(a, v, {} as any)(st.doneWhen, {}))
    assert.equal(done({ _state: 'Draft', _step: 0 })[0], false, `${a.id}: nothing done on a new form`)
    assert.equal(done({ _state: 'Approved', _step: a.flow.steps.length - 1 }).at(-1), true, `${a.id}: the last stage done when closed`)
  }
  // Part inspection: Applicability, then the first inspection, then the NG points.
  const pi = SEED_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const at = (v: Record<string, any>) => pi.progressSteps!.findIndex((st) => !rowRuleFor(pi, v, {} as any)(st.doneWhen, {}))
  assert.equal(at({ _state: 'Draft' }), 0)
  assert.equal(at({ _state: 'Draft', inspection_applicability: 'Yes' }), 1)
  assert.equal(at({ _state: 'Submitted', inspection_applicability: 'Yes', first_inspection: [{ vendor_status: 'OK', msil_status: 'NG' }] }), 2)
})

section('MSIL dashboards: page builders (real tracker data)')
{
  const inst = (values: Record<string, any>, more: Record<string, any> = {}) => ({
    entry: { values, validationState: 'Submitted', fieldHistory: {}, updatedAt: `${APP_TODAY}T10:00:00Z` }, notApplicable: false, status: 'Submitted',
    dates: { status: 'resolved', start: APP_TODAY, end: APP_TODAY }, ...more
  }) as any
  const ctx = (mrd: number | null = 10, get: (n: string) => any = () => undefined) => ({ get, mrd, index: 0 })
  t('Parts Drawing: the Final drawing decides; classification from the form', async () => {
    const { PAGE_BUILDERS } = await import('../src/mock/clientDashboardBuilders')
    const b = PAGE_BUILDERS['parts-drawing-confirmation_1.html']
    const p: any = { cat: 'MSIL' }
    b(p, inst({ final_drawing_availability: 'Not Available', spec_drawing_availability: 'Available', part_classification: 'Proprietary' }), ctx())
    assert.equal(p.status, 'Not Available'); assert.equal(p.cat, 'Proprietary'); assert.equal(p.actual, null)
    const q: any = {}
    b(q, inst({ spec_drawing_availability: 'Available' }), ctx())
    assert.equal(q.status, 'Available'); assert.equal(q.actual, 0)
    const r: any = {}
    b(r, inst({ drawing_applicability: 'N' }), ctx())
    assert.equal(r.status, 'Not Applicable'); assert.equal(r.planned, null)
  })
  t('OT: Non-OT only once MSIL judges it; completed only with MSIL\'s OT and an actual date', async () => {
    const { PAGE_BUILDERS } = await import('../src/mock/clientDashboardBuilders')
    const b = PAGE_BUILDERS['otop-status.html']
    const OCAT = [['ecn', 'ECN Case'], ['tmd', 'Tool Maturation Delay'], ['sys', 'OT Plan Date > System Defined Target Date'], ['oth', 'Others']]
    const get = (n: string) => (n === 'OCAT' ? OCAT : undefined)
    const a: any = {}; b(a, inst({ ot_status: 'Non-OT', ot_msil_status: 'Awaiting MSIL' }), ctx(10, get))
    assert.equal(a.ot, true); assert.equal(a.otSt, 'Pending')
    const c: any = {}; b(c, inst({ ot_status: 'OT', ot_msil_status: 'Awaiting MSIL', actual_ot_date: APP_TODAY }), ctx(10, get))
    assert.equal(c.otSt, 'Verification Pending')
    const d: any = {}; b(d, inst({ ot_msil_status: 'Non-OT', non_ot_rows: [{ reason: 'OT plan date > system defined target date' }], deviation_raised: 'Yes' }), ctx(10, get))
    assert.equal(d.ot, false); assert.equal(d.oCat, 'sys'); assert.equal(d.dev, true)
    const e: any = {}; b(e, inst({ ot_status: 'OT', ot_msil_status: 'Awaiting MSIL', ot_planned_date: '2099-01-01', ot_delay_reason: [{ reason: 'Tool maturation delay' }] }), ctx(10, get))
    assert.equal(e.otDelay, true); assert.equal(e.oCat, 'tmd')
  })
  t('PPVT: the round counts once it reaches MSIL; Both NG counts under Quality and Capacity', async () => {
    const { PAGE_BUILDERS } = await import('../src/mock/clientDashboardBuilders')
    const b = PAGE_BUILDERS['ppvt-confirmation.html']
    const m: any = {}; b(m, inst({ scope: 'MSIL scope', vendor_ppvt: [{ overall_status: 'OK' }] }), ctx())
    assert.equal(m.sc, 'MSIL'); assert.equal(m.st, null); assert.equal(m.pd, 1); assert.equal(m.cmp, 'Pending')
    const k: any = {}; b(k, inst({ scope: 'MSIL scope', vendor_ppvt: [{ overall_status: 'OK', ppvt_actual_date: APP_TODAY }], msil_requirement: [{ shown_status: 'OK' }] }), ctx())
    assert.equal(k.st, 'OK'); assert.equal(k.dn, 1); assert.equal(k.pvd, 0)
    const c: any = {}; b(c, inst({ scope: 'Vendor scope', vendor_ppvt: [{ overall_status: 'OK', ppvt_actual_date: APP_TODAY }] }, { status: 'Approved' }), ctx())
    assert.equal(c.st, 'OK')
    const o: any = {}; b(o, inst({ scope: 'Vendor scope', vendor_ppvt: [{ overall_status: 'OK', ppvt_actual_date: APP_TODAY }] }), ctx())
    assert.equal(o.st, null)
    const v: any = {}; b(v, inst({ scope: 'Vendor scope', vendor_ppvt: [{ overall_status: 'Both NG', ppvt_actual_date: APP_TODAY }], msil_requirement: [{ shown_status: 'Both NG' }] }), ctx())
    assert.equal(v.ng, 1); assert.equal(v.q, 1); assert.equal(v.c, 1); assert.equal(v.open, 1)
  })
  t('Newness: a combined score ranks by its highest number; no score = not applicable', async () => {
    const { PAGE_BUILDERS } = await import('../src/mock/clientDashboardBuilders')
    const b = PAGE_BUILDERS['newness-mizenboshi-status.html']
    const p: any = {}; b(p, inst({ newness_score: '3+5', count_accepted: 2, count_rejected: 1, count_pending: 1, count_of_mizenboshi_items: 5 }), ctx())
    assert.equal(p.rank, 5); assert.equal(p.appPts, 4); assert.equal(p.ptsNA, 1); assert.equal(p.accPct, 50)
    const q: any = {}; b(q, inst({}), ctx())
    assert.equal(q.newApp, false); assert.equal(q.rankLabel, 'Not applicable')
  })
  t('Summary pages: NG from MSIL\'s result, else the form\'s state', async () => {
    const { summaryStatus } = await import('../src/mock/clientDashboardBuilders')
    assert.equal(summaryStatus(undefined), 'Not Ready')
    assert.equal(summaryStatus(inst({ inspection_status: 'NG' }, { status: 'Approved' })), 'NG')
    assert.equal(summaryStatus(inst({}, { status: 'Approved' })), 'OK')
    assert.equal(summaryStatus(inst({}, { status: 'Submitted' })), 'U/I')
    assert.equal(summaryStatus({ ...inst({}), entry: undefined, status: 'NotStarted' }), 'Not Ready')
  })
}
section('Dashboard map: where each dashboard page gets its numbers')
t('every field and column the map names exists on its activity; every tracker page has a map', async () => {
  const { DASHBOARD_FEEDS, DASHBOARD_PAGES, pagesForActivity } = await import('../src/mock/dashboardSources')
  const { PAGE_BUILDERS } = await import('../src/mock/clientDashboardBuilders')
  const bad: string[] = []
  for (const [id, feeds] of Object.entries(DASHBOARD_FEEDS)) {
    const def = SEED_ACTIVITIES.find((a) => a.id === id)
    if (!def) { bad.push(`${id}: no such activity`); continue }
    for (const f of feeds) {
      const field = def.fields.find((x) => x.key === f.field)
      if (!field) { bad.push(`${id}.${f.field}: field missing`); continue }
      if (f.column && !(field.columns ?? []).some((c) => c.key === f.column)) bad.push(`${id}.${f.field}.${f.column}: column missing`)
    }
  }
  assert.deepEqual(bad, [])
  for (const p of DASHBOARD_PAGES.filter((x) => x.kind === 'tracker')) {
    assert.ok(PAGE_BUILDERS[p.file], `${p.file}: has a builder`)
    assert.ok(DASHBOARD_FEEDS[p.activity!]?.length, `${p.file}: ${p.activity} has a field map`)
  }
  assert.equal(DASHBOARD_PAGES.filter((x) => x.kind === 'summary').length, 4)
  assert.ok(pagesForActivity('pp-11').some((p) => p.file === 'part-inspection-deviation-status.html'))
  assert.ok(pagesForActivity('pp-1').some((p) => p.kind === 'summary'), 'a summary activity also shows on the summary pages')
})
t('Dashboard tile filter: "only parts where Model is X" counts just those parts; the default tiles are unchanged', async () => {
  const { aggregateWidgetData, readChartProps, generateDashboardConfig } = await import('../src/engine')
  const d = buildDemoData(SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS)
  const F = { milestone: 'All', section: 'All', model: 'All', vendor: 'All', type: 'All' } as any
  const run = (props: any) => aggregateWidgetData({ id: 'w', type: 'chart', title: 't', grid: { x: 0, y: 0, w: 6, h: 4 }, props }, d.entries, SEED_ACTIVITIES, d.parts, SEED_TEMPLATE_ROWS, SEED_MODELS, F, 'overview')
  const all = run({ measure: 'count', groupBy: 'model', display: 'bar' })
  assert.ok(all.groups.length > 1, 'the sample has several models')
  const one = all.groups[0]
  const only = run({ measure: 'count', groupBy: 'model', display: 'bar', where: { dim: 'model', value: one.key } })
  assert.deepEqual(only.groups.map((g: any) => [g.key, g.value]), [[one.key, one.value]], 'only that model, same count')
  // Another dimension: the total of the filtered tile equals that group's count in the unfiltered tile.
  const byStatus = run({ measure: 'count', groupBy: 'status', display: 'kpi', where: { dim: 'model', value: one.key } })
  assert.equal(byStatus.groups.reduce((s: number, g: any) => s + g.value, 0), one.value)
  // A filter with no value is dropped when read back (the tile then counts everything, and the editor asks for the value).
  assert.equal(readChartProps({ measure: 'count', groupBy: 'model', where: { dim: 'model' } })?.where, undefined)
  assert.deepEqual(readChartProps({ measure: 'count', groupBy: 'model', where: { dim: 'model', value: 'X' } })?.where, { dim: 'model', value: 'X' })
  // Existing tiles carry no filter: unchanged.
  for (const w of generateDashboardConfig(SEED_ACTIVITIES[0]).widgets.filter((x) => x.type === 'chart')) assert.equal(readChartProps(w.props)?.where, undefined)
})




section('Lessons learnt (client, Dec 18): counts that match the dashboards')
t('First-time right over decided forms; audits apart; OTOP by MSIL; deviations on the form', () => {
  const parts = [{ partNo: 'X-1', vendorName: 'V' }] as any
  const acts = SEED_ACTIVITIES
  const rowOf = (id: string) => SEED_TEMPLATE_ROWS.find((r) => r.activityId === id)!
  const e = (act: string, values: Record<string, any>, state: string, sentBack = false) => ({
    id: `${act}-x`, templateRowId: rowOf(act).id, activityId: act, partNo: 'X-1', values, validationState: state,
    history: sentBack ? [{ action: 'Sent back' }] : [], currentStepIndex: 0, updatedAt: '', updatedBy: 'PIC'
  }) as any
  const entries = [
    e('pp-1', {}, 'Approved'), e('pp-2', {}, 'Sent back', true),
    e('pp-11', { inspection_status: 'NG' }, 'Submitted'),
    e('mpp-5', { audit_status: 'NG' }, 'Submitted'),
    e('mpp-1', { otop_status: 'OTOP', otop_msil_status: 'Awaiting MSIL', deviation_raised: 'Yes', deviation_approval_status: 'Approved' }, 'Submitted'),
    e('pp-9', { ot_msil_status: 'OT', deviation_raised: 'Yes', deviation_approval_status: 'Rejected' }, 'Submitted')
  ]
  const [s] = buildVendorScores({ entries, parts, activities: acts, templateRows: SEED_TEMPLATE_ROWS })
  assert.equal(s.firstTimeRight, 1); assert.equal(s.decided, 2)
  assert.equal(s.inspections, 1); assert.equal(s.ngCount, 1); assert.equal(s.audits, 1); assert.equal(s.auditNg, 1)
  assert.equal(s.otop + s.nonOtop, 0); assert.equal(s.otopPending, 1)
  assert.equal(s.deviations, 2); assert.equal(s.deviationsApproved, 1); assert.equal(s.deviationsRejected, 1)
})

t('Sample audit log (client, Dec 18): built from the sample data — every NG round and transfer logged, in time order', async () => {
  const { sampleAuditLog } = await import('../src/mock/sampleAudit')
  const d = buildDemoData(SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS)
  const htx = [
    { id: 'a', fromPartNo: d.parts[0].partNo, toPartNos: [d.parts[1].partNo], templateRowIds: [], keepSourceActive: true, requestedBy: 'PIC', requestedByName: 'X', requestedAt: '2026-10-01T10:00:00Z', status: 'Pending' },
    { id: 'b', fromPartNo: d.parts[0].partNo, toPartNos: [d.parts[2].partNo], templateRowIds: [], keepSourceActive: true, requestedBy: 'PIC', requestedByName: 'X', requestedAt: '2026-10-02T10:00:00Z', status: 'Rejected', decidedBy: 'SIC', decidedAt: '2026-10-03T10:00:00Z' }
  ] as any
  const log = sampleAuditLog(d, SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, htx, 'Minda Industries')
  const rounds = d.entries.reduce((a, e) => a + (e.ngRounds?.length ?? 0), 0)
  assert.ok(rounds >= 4)
  assert.equal(log.filter((x) => x.action === 'Submission marked NG').length, rounds)
  assert.equal(log.filter((x) => x.action === 'History transfer requested').length, 2)
  assert.equal(log.filter((x) => x.action === 'History transfer rejected').length, 1)
  assert.ok(log.some((x) => x.action === 'Excel template downloaded') && log.some((x) => x.action === 'Excel upload staged'))
  assert.deepEqual(log.map((x) => x.at), [...log.map((x) => x.at)].sort())
  assert.equal(new Set(log.map((x) => x.id)).size, log.length)
})
t('Demo data (client, Dec 18): five vendors; the other vendors have parts at every step, NG and Non-OTOP cases, and parts not started', () => {
  const d = buildDemoData(SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS)
  const others = d.parts.filter((p) => p.vendorName !== 'Minda Industries')
  assert.equal(new Set(others.map((p) => p.vendorName)).size, 4)
  const mine = (e: any) => others.some((p) => p.partNo === e.partNo)
  const states = new Set(d.entries.filter(mine).map((e) => e.validationState))
  for (const s of ['Draft', 'Submitted', 'Sent back', 'Approved']) assert.ok(states.has(s as any), s)
  assert.ok(d.entries.some((e) => mine(e) && e.values.inspection_status === 'NG'))
  assert.ok(d.entries.some((e) => mine(e) && e.values.otop_msil_status === 'Non-OTOP'))
  assert.ok(others.some((p) => !d.entries.some((e) => e.partNo === p.partNo)), 'a part with nothing started')
  assert.ok(others.some((p) => d.partReleases.some((r) => r.partNo === p.partNo) && !d.partAcks.some((a) => a.partNo === p.partNo)), 'a part not acknowledged')
})

section('Field blocks (Dec 21): NG points tracker and Save as block')
t('NG points tracker: own keys only, fresh prefix, no calculation cycle', async () => {
  const { ngPointsTracker, ngTrackerTemplate, strayRefs, NG_TRACKER_DEFAULTS, NG_TRACKER_KEYS } = await import('../src/mock/fieldBlocks')
  const { findCalcCycle } = await import('../src/engine/rules')
  const tpl = ngTrackerTemplate(NG_TRACKER_DEFAULTS)
  assert.deepEqual(strayRefs(tpl.fields, tpl.patch, NG_TRACKER_KEYS), [])
  const existing = [{ key: 'ngp1_x', label: 'x' } as any]
  const b = ngPointsTracker(existing, NG_TRACKER_DEFAULTS)
  assert.ok(b.fields.every((f) => f.key.startsWith('ngp2_')))
  assert.equal(findCalcCycle(b.fields), null)
  // No unprefixed tracker key is left anywhere (fields or activity settings).
  const s = JSON.stringify(b)
  for (const k of NG_TRACKER_KEYS) assert.ok(!new RegExp(`["{@]${k}(?=["}.]|-\\d)`).test(s), k)
  assert.ok(b.patch.sendBackWhen && b.patch.approveWhen && b.patch.deviation)
  const noDev = ngPointsTracker([], { ...NG_TRACKER_DEFAULTS, deviation: false, raisedBy: 'PIC', categories: ['A', 'B'] })
  assert.equal(noDev.patch.deviation, undefined)
  const tbl = noDev.fields.find((f) => f.type === 'table' && f.rowReview)!
  assert.deepEqual(tbl.addRowsBy, ['PIC'])
  assert.deepEqual(tbl.columns!.find((c) => c.key === 'cat')!.options, ['A', 'B'])
})
t('NG points tracker counts and closes exactly like Part inspection (every sample inspection part)', async () => {
  const { ngPointsTracker, NG_TRACKER_DEFAULTS } = await import('../src/mock/fieldBlocks')
  const b = ngPointsTracker([], NG_TRACKER_DEFAULTS)
  const k = (x: string) => `ngp1_${x}`
  const def = { ...act('pp-11'), id: 'blk', fields: b.fields } as ActivityDefinition
  const src = SEED_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const d = buildDemoData(SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS)
  const cases = d.entries.filter((e) => e.activityId === 'pp-11' && Array.isArray(e.values.ng_rows) && e.values.ng_rows.length && e.values.first_inspection?.[0]?.msil_status === 'NG')
  assert.ok(cases.length >= 3, `only ${cases.length} cases`)
  const counters = ['current_round', 'new_points', 'round_points', 'round_unclosed', 'pic_points_waiting', 'round_ready', 'pending_any', 'host_missing', 'next_target', 'reinspection_rows']
  for (const e of cases) {
    const mrd = '2027-03-01'
    const a = evaluateCalculatedFields(src, e.values, part, mrd, undefined, ruleExtra(src, undefined, { mrd, part }))
    const v = { [k('ng_result')]: 'NG', [k('ng_rows')]: e.values.ng_rows, [k('reinspection')]: e.values.reinspection ?? [] }
    const bv = evaluateCalculatedFields(def, v, part, mrd, undefined, ruleExtra(def, undefined, { mrd, part }))
    for (const c of counters) assert.deepEqual(bv[k(c)], a[c], `${e.partNo} ${c}`)
    assert.equal(bv[k('ng_status')], a.inspection_status, `${e.partNo} status`)
    assert.equal(bv[k('case_status')], a.case_status, `${e.partNo} case`)
  }
})
t('Save as block: a table brings its counters and status fields; inserting renames every reference', async () => {
  const { collectBlock, rekeyBlock } = await import('../src/engine/blocks')
  const src = SEED_ACTIVITIES.find((a) => a.id === 'pp-11')!
  const got = collectBlock(src.fields, 'ng_rows').map((f) => f.key)
  for (const x of ['ng_rows', 'reinspection', 'current_round', 'round_ready', 'case_status', 'inspection_status']) assert.ok(got.includes(x), x)
  assert.ok(!got.includes('sap_defect_history'))
  const { fields } = rekeyBlock(src.fields.filter((f) => got.includes(f.key)), 'blk1_')
  const s = JSON.stringify(fields)
  for (const x of got) assert.ok(!new RegExp(`["{@]${x}(?=["}.]|-\\d)`).test(s), x)
})
t('Dashboard maker: MSIL starters use only columns their rows have; Drawing status matches the PDC page rule; tiles add up', async () => {
  const { getFilteredData } = await import('../src/engine')
  const { computeTile, dashActivities, dashDims, dashGroup, dashInstances, dashFilter, dashRows, partNumbers } = await import('../src/engine/myDash')
  const { msilStarterDashboards } = await import('../src/mock/dashboardStarters')
  const { INTAKE_FIELDS } = await import('../src/mock/partIntakeFields')
  const attrs = INTAKE_FIELDS.filter((f) => !f.core).map((f) => ({ key: f.key, label: f.label }))
  const d = buildDemoData(SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS)
  const all = getFilteredData(d.entries, SEED_ACTIVITIES, d.parts, SEED_TEMPLATE_ROWS, SEED_MODELS, { milestone: 'All', section: 'All', model: 'All', vendor: 'All', type: 'All' }, 'overview', APP_TODAY)
  const starters = msilStarterDashboards(new Set(SEED_ACTIVITIES.map((a) => a.id)))
  assert.ok(starters.length >= 17, `${starters.length} starters`)
  for (const s of starters) {
    const acts = dashActivities(s, SEED_ACTIVITIES)
    const has = (src: any, dim: string) => dashDims(acts, s.columns, src, attrs).some((x) => x.id === dim)
    for (const t of s.tiles) {
      const src = t.source ?? s.source ?? 'partActivity'
      for (const u of [t.rows, t.cols, ...t.filters.map((f) => f.dim), ...(t.where ?? []).map((f) => f.dim)].filter(Boolean) as string[]) assert.ok(has(src, u), `${s.name} / ${t.title}: ${u}`)
    }
    for (const u of s.slicers) assert.ok(['partActivity', 'part', 'deviation'].some((src) => has(src, u)), `${s.name} slicer ${u}`)
    for (const c of s.columns) for (const r of c.rules) for (const f of r.when) assert.ok(has(s.source ?? 'partActivity', f.dim), `${s.name} column ${f.dim}`)
  }
  // Parts drawing confirmation: the page's own rule (Final drawing decides; Spec only while Final is blank).
  const pdc = starters.find((s) => s.basedOn === 'parts-drawing-confirmation_1.html')!
  const ctx = { dash: pdc, today: APP_TODAY }
  const rows = dashRows('partActivity', dashInstances(pdc, all))
  assert.ok(rows.length > 20)
  for (const r of rows) {
    const v = r.inst!.entry?.values ?? {}
    const app = !r.inst!.notApplicable && v.drawing_applicability !== 'N'
    const av = v.final_drawing_availability || v.spec_drawing_availability
    const want = !app ? 'Not Applicable' : av === 'Available' ? 'Available' : av === 'Not Available' ? 'Not Available' : 'Status Not Updated'
    assert.equal(dashGroup('col:drawing', r, ctx).name, want, r.part.partNo)
  }
  const cards = computeTile(pdc.tiles.find((x) => x.id === 'all-cards')!, rows, ctx)
  assert.equal(cards.groups.reduce((a, g) => a + (g.value ?? 0), 0), cards.total)
  const stacked = computeTile(pdc.tiles.find((x) => x.id === 'all-dept')!, rows, ctx)
  for (const g of stacked.groups) assert.equal(Object.values(g.parts).reduce((a: number, b) => a + (b ?? 0), 0), g.value, g.name)
  const pct = computeTile({ ...pdc.tiles[0], measure: 'percent' }, rows, ctx)
  assert.ok(Math.abs(pct.groups.reduce((a, g) => a + (g.value ?? 0), 0) - 100) < 1)
  const f = { dim: 'col:drawing', values: ['Available'] }
  assert.equal(dashFilter(rows, [{ ...f, op: 'is' }], ctx).length + dashFilter(rows, [{ ...f, op: 'isNot' }], ctx).length, rows.length)
  // Department status (part rows): one row per part; readiness = applicable activities approved; every part is in one "overall" group.
  const dhr = starters.find((s) => s.basedOn === 'department-head-review.html')!
  const dctx = { dash: dhr, today: APP_TODAY }
  const dInsts = dashInstances(dhr, all)
  const parts = dashRows('part', dInsts)
  assert.equal(parts.length, new Set(dInsts.map((i) => i.part.partNo)).size)
  const p0 = parts.find((p) => p.insts.some((i) => i.status === 'Approved'))!
  const n = partNumbers(p0, dctx)
  assert.equal(n.done, p0.insts.filter((i) => !i.notApplicable && i.status === 'Approved').length)
  assert.equal(n.readiness, Math.round((n.done / n.applicable) * 1000) / 10)
  const ov = computeTile(dhr.tiles.find((x) => x.id === 'cards')!, parts, dctx)
  assert.equal(ov.groups.reduce((a, g) => a + (g.value ?? 0), 0), parts.length)
  // Readiness % per activity = approved ÷ applicable parts of that activity.
  const ready = computeTile(dhr.tiles.find((x) => x.id === 'ready')!, dashRows('partActivity', dInsts), dctx)
  for (const g of ready.groups) {
    const app = dInsts.filter((i) => i.activity.name === g.name && !i.notApplicable)
    assert.equal(g.value, Math.round((app.filter((i) => i.status === 'Approved').length / app.length) * 1000) / 10, g.name)
  }
  // Deviations: one row per activity deviation check and per raised deviation, across activities.
  const pld = starters.find((s) => s.basedOn === 'part-list-deviation-special-parts.html')!
  const devs = dashRows('deviation', dashInstances(pld, all))
  const want = dashInstances(pld, all).reduce((a, i) => a + (i.deviationStage && i.deviationStage !== 'notApplicable' ? 1 : 0) + (i.entry?.deviations?.length ?? 0), 0)
  assert.equal(devs.length, want)
  assert.ok(new Set(devs.map((r) => r.inst!.activity.id)).size >= 1)
})
t("Dashboard maker: MSIL's comparator — every row reads real fields or MSIL's sample numbers, and adds up per model", async () => {
  const { getFilteredData } = await import('../src/engine')
  const { computeComparator, dashDims, dashNumbers, dashRows, dashInstances, dashGroup } = await import('../src/engine/myDash')
  const { msilStarterDashboards } = await import('../src/mock/dashboardStarters')
  const SAMPLE = (await import('../src/mock/comparatorSample.json')).default as any
  const d = buildDemoData(SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS)
  const all = getFilteredData(d.entries, SEED_ACTIVITIES, d.parts, SEED_TEMPLATE_ROWS, SEED_MODELS, { milestone: 'All', section: 'All', model: 'All', vendor: 'All', type: 'All' }, 'overview', APP_TODAY)
  const cmp = msilStarterDashboards(new Set(SEED_ACTIVITIES.map((a) => a.id))).find((s) => s.basedOn === 'model-comparator.html')!
  const tiles = cmp.tiles.filter((t) => t.visual === 'comparator')
  const rows = tiles.flatMap((t) => t.kpis!)
  // MSIL's list: 16 PP, 13 MPP (accessory parts dropped), 16 Pilot.
  assert.deepEqual([tiles[0].kpis!.length, tiles[1].kpis!.length, tiles[2].kpis!.length], [16, 13, 16])
  for (const k of rows) {
    const act = SEED_ACTIVITIES.find((a) => a.id === k.activity)
    if (k.activity) assert.ok(act, k.label)
    const dims = act ? new Set(dashDims([act], cmp.columns, 'partActivity').map((x) => x.id)) : new Set<string>()
    const nums = act ? new Set(dashNumbers([act]).map((x) => x.key)) : new Set<string>()
    for (const l of k.lines) for (const e of [l.num, l.den].filter(Boolean) as any[]) {
      if (e.kind === 'sample') { for (const r of e.refs) assert.ok(SAMPLE[e.page].models['Model 1'][r.tab][r.label] !== undefined, `${k.label} ${r.label}`) ; continue }
      assert.ok(act, `${k.label}: counts need an activity`)
      for (const f of e.filters) assert.ok(dims.has(f.dim), `${k.label}: ${f.dim}`)
      if (e.kind === 'sum') for (const n of e.numbers) assert.ok(nums.has(n.replace(/^-/, '').split('=')[0]), `${k.label}: ${n}`)
    }
  }
  const ctx = { dash: cmp, today: APP_TODAY }
  const insts = dashInstances(cmp, all)
  const pa = dashRows('partActivity', insts), dv = dashRows('deviation', insts)
  const models = [...new Set(SEED_MODELS.map((m) => m.name))].sort()
  const sample = (page: string, ref: { tab: string; label: string }, model: string) => { const p = SAMPLE[page]; const keys = Object.keys(p.models); return p.models[keys[Math.max(0, models.indexOf(model)) % keys.length]][ref.tab][ref.label] }
  const res = computeComparator(tiles[0], pa, dv, ctx, sample)
  const pdc = res.groups[0].rows.find((r) => r.row.activity === 'pp-1')!
  for (const c of res.cols) {
    const mine = pa.filter((r) => r.inst!.activity.id === 'pp-1' && r.inst!.row.milestoneId === 'PP' && r.part.model === c.key)
    const avail = mine.filter((r) => dashGroup('col:drawing', r, ctx).key === 'Available').length
    const app = mine.filter((r) => dashGroup('col:drawing', r, ctx).key !== 'Not Applicable').length
    assert.equal(pdc.cells[c.key].lines[0].text, `${avail} / ${app}`, c.key)
  }
  const dmu = res.groups[0].rows.find((r) => r.row.label.startsWith('DMU'))!
  const first = res.cols[0].key
  assert.ok(dmu.cells[first].lines.every((l) => l.sample))
  const m1 = SAMPLE['dmu-status.html'].models[Object.keys(SAMPLE['dmu-status.html'].models)[models.indexOf(first) % 6]]
  assert.equal(dmu.cells[first].lines[0].text, String(Number(m1.app['DMU Applicable Parts'] ?? m1.sum['DMU Applicable Parts'])))
})

// ── Round patterns ("+ Add rounds", client Dec 23): a whole activity in rounds, exactly like Part inspection / PPVT ──
t('Round patterns: with the default answers each is its source activity (same fields and settings, renamed keys only)', async () => {
  const { roundPattern, INSPECTION_PATTERN, CYCLES_PATTERN, ROUND_PATTERN_SOURCES } = await import('../src/mock/roundPatterns')
  const { renameRefs } = await import('../src/engine/blocks')
  for (const id of ['inspection', 'cycles'] as const) {
    const src = SEED_ACTIVITIES.find((a) => a.id === ROUND_PATTERN_SOURCES[id])!
    const r = id === 'inspection' ? roundPattern(id, [], INSPECTION_PATTERN.defaults) : roundPattern(id, [], CYCLES_PATTERN.defaults)
    assert.equal(r.fields.length, src.fields.length, id)
    assert.ok(r.fields.every((f) => f.key.startsWith(id === 'inspection' ? 'insp1_' : 'cyc1_')), id)
    const inv = Object.fromEntries(Object.entries(r.map).map(([a, b]) => [b, a]))
    const back = renameRefs({ fields: r.fields, patch: r.patch }, inv)
    assert.equal(JSON.stringify(back.fields), JSON.stringify(src.fields), `${id}: fields`)
    for (const [k, v] of Object.entries(back.patch)) assert.equal(JSON.stringify(v), JSON.stringify((src as Record<string, unknown>)[k]), `${id}: ${k}`)
    for (const k of ['flow', 'sendBackWhen', 'approveWhen', 'progressSteps', 'headline', 'outsideView', 'ryg']) assert.ok(k in r.patch, `${id} carries ${k}`)
  }
})
t('Round patterns: the rebuilt activity works out every prototype record exactly as its source does', async () => {
  const { roundPattern, INSPECTION_PATTERN, CYCLES_PATTERN, ROUND_PATTERN_SOURCES } = await import('../src/mock/roundPatterns')
  const { renameRefs } = await import('../src/engine/blocks')
  const demo = buildDemoData(SEED_ACTIVITIES, SEED_TEMPLATE_ROWS, SEED_MODELS)
  for (const id of ['inspection', 'cycles'] as const) {
    const src = SEED_ACTIVITIES.find((a) => a.id === ROUND_PATTERN_SOURCES[id])!
    const r = id === 'inspection' ? roundPattern(id, [], INSPECTION_PATTERN.defaults) : roundPattern(id, [], CYCLES_PATTERN.defaults)
    const inv = Object.fromEntries(Object.entries(r.map).map(([a, b]) => [b, a]))
    const clone = { ...src, id: 'rebuilt', ...r.patch, fields: r.fields } as ActivityDefinition
    const key = (k: string, m: Record<string, string>) => { const x = k.match(/^(.*?)(__system|\..*)?$/)!; return (m[x[1]] ?? x[1]) + (x[2] ?? '') }
    const entries = demo.entries.filter((e) => e.activityId === src.id)
    assert.ok(entries.length > 20, id)
    for (const e of entries) {
      const extra = { mrd: '2026-12-01', today: APP_TODAY }
      const a = evaluateAll(src, e.values, extra)
      const input = Object.fromEntries(Object.entries(renameRefs(e.values, r.map)).map(([k, v]) => [key(k, r.map), v]))
      const b = evaluateAll(clone, input, extra)
      const back = (o: Record<string, unknown>) => renameRefs(Object.fromEntries(Object.entries(o).map(([k, v]) => [key(k, inv), v])), inv)
      assert.equal(JSON.stringify(back(b.values)), JSON.stringify(a.values), `${id} ${e.partNo}: values`)
      assert.equal(JSON.stringify(back(b.states)), JSON.stringify(a.states), `${id} ${e.partNo}: shown / mandatory / locked`)
      assert.equal(b.deviation, a.deviation, `${id} ${e.partNo}: deviation`)
      assert.equal(JSON.stringify(renameRefs(b.violations, inv)), JSON.stringify(a.violations), `${id} ${e.partNo}: checks`)
    }
  }
})
t('Round patterns: the Admin’s names, categories and choices; added twice never clashes; dashboards read the new keys', async () => {
  const { roundPattern, patternDashboards, patternWords, INSPECTION_PATTERN } = await import('../src/mock/roundPatterns')
  const o = { ...INSPECTION_PATTERN.defaults, firstLabel: 'First OT check', pointsLabel: 'Non-OT points', recheckLabel: 'Re-OT', headlineLabel: 'OT', categories: ['Tooling', 'Fixture'], raisedBy: 'PIC' as const, deviation: false }
  const r = roundPattern('inspection', [], o)
  const s = JSON.stringify(r.fields)
  assert.ok(!/Re-inspection|First inspection|Correction rounds/.test(s), 'old names gone')
  assert.ok(s.includes('Re-OT') && s.includes('First OT check') && s.includes('Non-OT points'))
  assert.equal(r.patch.headline?.label, 'OT')
  const pts = r.fields.find((f) => f.label === 'Non-OT points')!
  assert.deepEqual(pts.columns!.find((c) => c.key === 'cat')!.options, ['Tooling', 'Fixture'])
  assert.deepEqual(pts.addRowsBy, ['PIC'])
  assert.ok(!r.fields.some((f) => /deviation|e_doc/.test(f.key)) && !r.patch.deviation && !r.patch.deviationFlow, 'no deviation')
  // Every reference stays inside the pattern (no key of the source left).
  const own = new Set(r.fields.map((f) => f.key))
  for (const m of JSON.stringify({ f: r.fields, p: r.patch }).matchAll(/"key":"(insp\d+_[a-z0-9_]+)"/g)) assert.ok(own.has(m[1]), m[1])
  const again = roundPattern('inspection', r.fields, INSPECTION_PATTERN.defaults)
  assert.ok(again.fields.every((f) => f.key.startsWith('insp2_')))
  const c = roundPattern('cycles', [], { checkName: 'Process audit' })
  const cs = JSON.stringify({ f: c.fields, p: c.patch })
  assert.ok(!cs.includes('PPVT') && cs.includes('Re-Process audit') && cs.includes('Vendor Process audit'))
  const d = patternDashboards('inspection', 'act-x', 'OT check', r.map, 'Admin', patternWords('inspection', o))
  assert.equal(d.length, 2)
  assert.ok(d.every((x) => x.activityIds.join() === 'act-x' && x.shared && !x.basedOn && x.name.startsWith('OT check')))
  const ds = JSON.stringify(d)
  assert.ok(ds.includes(`field:${r.map.inspection_status}`) && !ds.includes('field:inspection_status'))
})
t('Blocks: a pattern’s settings fill only what the activity has not set (an empty flow counts as not set)', async () => {
  const { patchIfEmpty } = await import('../src/engine/blocks')
  const flow = { steps: [{ stepIndex: 0, role: 'PIC', label: 'PIC', allowedOutcomes: ['Approve'] }] } as ActivityDefinition['flow']
  assert.ok('flow' in patchIfEmpty({ flow: { steps: [] } }, { flow }).patch)
  assert.deepEqual(patchIfEmpty({ flow }, { flow }).kept, ['flow'])
  assert.ok('allowNotApplicable' in patchIfEmpty({ allowNotApplicable: false }, { allowNotApplicable: true }).patch)
})

t('Parts drawing demo (client, Dec 23): a configured copy of Parts drawing under it in the WBS; added to a browser that lacks it, once', async () => {
  const { withDemo } = await import('../src/store/qaStore')
  const { SEED_ARCHETYPES } = await import('../src/mock')
  const demo = SEED_ACTIVITIES.find((a) => a.id === 'demo-pp-1')!
  const src = SEED_ACTIVITIES.find((a) => a.id === 'pp-1')!
  assert.equal(demo.name, 'Parts drawing demo')
  assert.deepEqual(demo.fields, src.fields, 'every field and rule')
  assert.deepEqual([demo.flow, demo.progressSteps, demo.deviation], [src.flow, src.progressSteps, src.deviation])
  const wbs = SEED_ARCHETYPES[0].wbs
  const at = wbs.findIndex((o) => o.activityId === 'pp-1')
  assert.deepEqual([wbs[at + 1].activityId, wbs[at + 1].parentId, wbs[at + 1].name], ['demo-pp-1', 'PP', 'Parts drawing demo'])
  // An older browser: no demo, no demo WBS row, no demo dashboard.
  const old = { activities: SEED_ACTIVITIES.filter((a) => a.id !== 'demo-pp-1'), archetypes: [{ ...SEED_ARCHETYPES[0], wbs: wbs.filter((o) => o.activityId !== 'demo-pp-1') }], dashboards: [] as any[] }
  const added = withDemo(old as any)
  assert.equal(added.activities!.findIndex((a: any) => a.id === 'demo-pp-1'), added.activities!.findIndex((a: any) => a.id === 'pp-1') + 1)
  const w2 = added.archetypes![0].wbs
  assert.equal(w2[w2.findIndex((o: any) => o.activityId === 'pp-1') + 1].activityId, 'demo-pp-1')
  assert.equal(added.dashboards!.filter((d: any) => d.activityId === 'demo-pp-1').length, 1)
  assert.equal(withDemo(added), added, 'already there: unchanged')
})
