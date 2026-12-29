/**
 * Activity Configuration Studio: configuration integrity and the PP-11 capabilities (conditions, cell behaviour,
 * calculations), checked against the shipped activities and the real engine.
 * Run: npm run test:studio
 */
import type { ActivityDefinition, ConditionNode } from '../src/domain'
import { SEED_ACTIVITIES } from '../src/mock'
import { applyCalcFields, buildRuleCtx, carryRows, evalCondition, evaluateFieldStates, isGroupNode, rowRuleFor, runScenario } from '../src/engine/rules'
import { cellEditable, cellOwner, newRowFor } from '../src/engine/rowReview'
import { calcCount, calcSteps, calcWords, helperField, traceCalc } from '../src/features/studio/calcKit'
import { autoKindOf, columnBehaviour, ensureRoundNumber, ensureRowNumber, lockedUntilFilled, setColumn, untilFilledKeys } from '../src/features/studio/cellKit'
import { coverage, coverageSummary } from '../src/features/studio/coverage'
import { PALETTE, addReviewStep, addRowReviewer, insertField, newColumn, newField, setupRounds } from '../src/features/studio/fieldKit'
import { insertStep, updateStep } from '../src/features/studio/flowKit'
import { keyLockReason, renameKey } from '../src/features/studio/keyRename'
import { shownValue, typedValue } from '../src/features/studio/typedValues'
import { readStatements, readables, replaceStatement, sentence } from '../src/features/studio/logic'
import { parseSentence } from '../src/features/studio/sentenceParser'
import { conditionEditable, conditionWords, parseConditionWords, sameCondition } from '../src/features/studio/words'

let failed = 0
const ok = (cond: unknown, msg: string) => { if (!cond) { failed++; console.error('  ✗', msg) } else console.log('  ✓', msg) }

/** JSON with sorted keys and no undefined: two setups are the same when this is the same. */
function canon(x: unknown): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort)
    if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v as object).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined).map((k) => [k, sort((v as Record<string, unknown>)[k])]))
    return v
  }
  return JSON.stringify(sort(x))
}
/** Paths where two setups differ. */
function diff(a: unknown, b: unknown, path = ''): string[] {
  if (canon(a) === canon(b)) return []
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    const keys = new Set([...Object.keys(a as object), ...Object.keys(b as object)])
    return [...keys].flatMap((k) => diff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}/${k}`))
  }
  return [path || '/']
}

const pp11 = SEED_ACTIVITIES.find((a) => a.id === 'pp-11')!
ok(!!pp11, 'PP-11 (Part inspection) is among the shipped activities')

// ── 1. Opening and re-saving keeps everything ──────────────────────────────────────────────────────────────────────
console.log('Integrity: open → re-save every rule unchanged → identical, for every shipped activity')
let stmtCount = 0
for (const act of SEED_ACTIVITIES) {
  // Opening in the Studio = a copy of the activity as a draft (StudioPage), nothing else changes.
  let d: ActivityDefinition = structuredClone(act)
  const stmts = readStatements(d)
  stmtCount += stmts.length
  for (const s of stmts) d = replaceStatement(d, s, { when: s.when, then: s.then }).def
  const changed = diff(act, d)
  ok(changed.length === 0, `${act.id} ${act.name}: ${stmts.length} rules re-saved, setup identical${changed.length ? ` (differs at ${changed.slice(0, 4).join(', ')})` : ''}`)
}
ok(stmtCount > 50, `rules read from the shipped activities: ${stmtCount}`)

// ── 2. Rules written as sentences read back to the same rule ───────────────────────────────────────────────────────
console.log('Words: every rule the Studio writes as a sentence reads back to the same rule')
let total = 0, same = 0, kept = 0
const misses: string[] = []
for (const act of SEED_ACTIVITIES) {
  for (const s of readStatements(act)) {
    if (s.then.type === 'reject') continue
    if (!conditionEditable(s.when, act)) { kept++; continue }
    total++
    const x = sentence(s, act)
    const p = parseSentence(act, `IF ${x.ifText}, THEN ${x.thenText}`)
    if (p.ok && sameCondition(p.candidate.when, s.when) && canon(p.candidate.then) === canon(s.then)) same++
    else misses.push(`${act.id}: IF ${x.ifText}, THEN ${x.thenText}${p.ok ? '' : ` → ${p.message}`}`)
  }
}
ok(same === total, `${same} of ${total} rules written as a sentence read back identically (${kept} more use comparisons edited with the detailed controls, not as a sentence)`)
for (const m of misses.slice(0, 8)) console.log('     miss:', m)

console.log('Words: every condition anywhere in PP-11 (rules, calculations, columns) reads back the same')
const allConds: { where: string; node: ConditionNode; rowOf?: string }[] = []
for (const f of pp11.fields) {
  for (const r of f.rules ?? []) allConds.push({ where: `${f.key} rule`, node: r.when })
  for (const r of f.calc?.rules ?? []) allConds.push({ where: `${f.key} calc`, node: r.when })
  if (f.calc?.else?.kind === 'aggregate' && f.calc.else.where) allConds.push({ where: `${f.key} count`, node: f.calc.else.where, rowOf: f.calc.else.sources[0]?.table })
  for (const c of f.columns ?? []) for (const k of ['showRule', 'requiredRule', 'lockRule'] as const) if (c[k]) allConds.push({ where: `${f.key}.${c.key} ${k}`, node: c[k]!, rowOf: f.key })
}
let cEditable = 0, cSame = 0
const cMiss: string[] = []
for (const c of allConds) {
  if (!conditionEditable(c.node, pp11, { rowOf: c.rowOf })) continue
  cEditable++
  const w = conditionWords(c.node, pp11, { rowOf: c.rowOf })
  const p = parseConditionWords(w, pp11, { rowOf: c.rowOf })
  if (p.ok && sameCondition(p.value, c.node)) cSame++; else cMiss.push(`${c.where}: ${w}${p.ok ? '' : ` → ${p.error}`}`)
}
ok(cEditable > 0 && cSame === cEditable, `${cSame} of ${cEditable} PP-11 conditions written as a sentence read back identically (${allConds.length - cEditable} use comparisons edited with the detailed controls)`)
for (const m of cMiss.slice(0, 8)) console.log('     miss:', m)

// ── 3. Nested AND / OR, typed and visual ───────────────────────────────────────────────────────────────────────────
console.log('Conditions: nested groups')
const devDef: ActivityDefinition = {
  id: 'x', name: 'Inspection with deviation', scope: 'Both', ownerPersona: 'PIC', published: false, flow: { steps: [{ stepIndex: 0, role: 'Vendor', label: 'Vendor submits', allowedOutcomes: ['Submit'] }, { stepIndex: 1, role: 'PIC', label: 'PIC reviews', allowedOutcomes: ['Approve', 'Send back'] }] },
  fields: [
    { key: 'result', label: 'Inspection result', type: 'dropdown', options: ['OK', 'NG'], mandatory: true, enteredBy: 'Vendor', source: 'manual', validatedBy: null, showOnDashboard: false, kpiRole: null },
    { key: 'target', label: 'Correction target date', type: 'date', mandatory: false, enteredBy: 'Vendor', source: 'manual', validatedBy: null, showOnDashboard: false, kpiRole: null },
    { key: 'deviation_raised', label: 'Deviation raised', type: 'dropdown', options: ['Yes', 'No', 'Not applicable'], mandatory: false, enteredBy: 'PIC', source: 'manual', validatedBy: null, showOnDashboard: false, kpiRole: null }
  ]
}
const typed = parseSentence(devDef, 'IF (Inspection Result = NG AND MRD is exceeded) OR (Deviation is manually raised) THEN initiate Deviation Workflow')
ok(typed.ok, `the example sentence is understood${typed.ok ? '' : `: ${typed.message}`}`)
if (typed.ok) {
  const w = typed.candidate.when!
  ok(isGroupNode(w) && w.op === 'OR' && w.items.length === 2 && isGroupNode(w.items[0]) && (w.items[0] as { op: string }).op === 'AND', 'it reads as (… and …) or …')
  ok(typed.candidate.then.type === 'deviation', 'THEN starts the Deviation process')
  const words = conditionWords(w, devDef)
  ok(/^\(.+ and .+\) or .+/.test(words), `written back: ${words}`)
  const back = parseConditionWords(words, devDef)
  ok(back.ok && sameCondition(back.value, w), 'and read again, the same condition')
  const ctx = (v: Record<string, any>, mrd = '2026-12-01') => buildRuleCtx(devDef, v, { mrd })
  ok(evalCondition(w, ctx({ result: 'NG', target: '2026-12-10' })), 'runs: NG with a date beyond MRD → deviation')
  ok(!evalCondition(w, ctx({ result: 'NG', target: '2026-11-10' })), 'runs: NG within MRD → no deviation')
  ok(evalCondition(w, ctx({ result: 'OK', deviation_raised: 'Yes' })), 'runs: raised by hand → deviation')
  ok(!evalCondition(w, ctx({ result: 'OK' })), 'runs: OK and nothing raised → no deviation')
}
const mixed = parseConditionWords('“Inspection result” is “NG” and “Correction target date” is later than the MRD − 14 days or “Deviation raised” is “Yes”', devDef)
ok(mixed.ok && isGroupNode(mixed.value) && mixed.value.op === 'OR', '“and” binds before “or” when there are no brackets')
const other = parseConditionWords('“Correction target date” is later than the field “Correction target date”', devDef)
ok(other.ok && !isGroupNode(other.value) && other.value.right?.kind === 'field', 'a field can be compared with another field')
const bad = parseConditionWords('the colour of the sky is blue', devDef)
ok(!bad.ok, `an unknown field is reported, not guessed${bad.ok ? '' : ` (“${bad.error}”)`}`)

// ── 4. Editing touches only what was edited ────────────────────────────────────────────────────────────────────────
console.log('Integrity: an edit changes only what was edited')
{
  const s = readStatements(pp11).find((x) => x.then.type === 'field' && conditionEditable(x.when, pp11))!
  const nested: ConditionNode = { op: 'OR', items: [s.when!, { left: { kind: 'field', key: 'inspection_applicability' }, op: 'blank' }] }
  const r = replaceStatement(pp11, s, { when: nested, then: s.then })
  const paths = diff(pp11, r.def)
  ok(paths.length > 0 && paths.every((p) => /\/rules\/\d+\/when/.test(p)), `changing one rule’s condition changes only that rule (${paths.slice(0, 3).join(', ')})`)
  const tbl = pp11.fields.find((f) => f.key === 'ng_rows')!
  const col = tbl.columns!.find((c) => c.key === 'obs')!
  const d2 = setColumn(pp11, 'ng_rows', 'obs', (c) => ({ ...c, label: 'NG observation (details)' }))
  ok(canon(diff(pp11, d2)) === canon([`/fields/${pp11.fields.indexOf(tbl)}/columns/${tbl.columns!.indexOf(col)}/label`]), 'renaming a column changes only its name')
  const next = readStatements(pp11).find((x) => x.then.type === 'nextRound')!
  const r3 = replaceStatement(pp11, next, { when: { op: 'AND', items: [next.when!] }, then: next.then })
  const host = r3.def.fields.find((f) => f.key === (next.then as { host: string }).host)!
  ok(!!host.nextRow?.carry?.join && !!host.nextRow.carry.sync?.length && !!host.nextRow.carry.hostLatest && !!host.nextRow.keepWhile, 'editing the next-round rule keeps late-joining points, synced copies, round dates and withdrawal')
}

// ── 5. Behaviour stays the same ────────────────────────────────────────────────────────────────────────────────────
console.log('Execution: PP-11’s own test scenarios, before and after a full Studio round trip')
{
  let d: ActivityDefinition = structuredClone(pp11)
  for (const s of readStatements(d)) d = replaceStatement(d, s, { when: s.when, then: s.then }).def
  for (const s of readStatements(d)) {
    if (s.then.type === 'reject' || !conditionEditable(s.when, d)) continue
    const x = sentence(s, d)
    const p = parseSentence(d, `IF ${x.ifText}, THEN ${x.thenText}`)
    if (p.ok && p.candidate.then.type !== 'reject') d = replaceStatement(d, s, { when: p.candidate.when, then: p.candidate.then }).def
  }
  const already: string[] = []
  for (const sc of pp11.testScenarios ?? []) {
    const a = runScenario(pp11, sc), b = runScenario(d, sc)
    if (!a.pass) already.push(`${sc.name}: ${a.failures.join('; ')}`)
    const same = a.pass === b.pass && canon(a.failures) === canon(b.failures) && canon(a.snapshot.values) === canon(b.snapshot.values) && canon(a.snapshot.states) === canon(b.snapshot.states) && a.snapshot.deviation === b.snapshot.deviation
    ok(same, `${sc.name}: same result after the round trip (${a.pass ? 'passes' : 'fails on the shipped PP-11 as well'})${same ? '' : ` — differs: ${diff(a.snapshot, b.snapshot).slice(0, 4).join(', ')}`}`)
  }
  if (already.length) console.log(`     note: ${already.length} shipped PP-11 scenario(s) already fail before any Studio change:\n       ${already.join('\n       ')}`)
}

// ── 6. Cell behaviour, set up by the Studio and run by the engine ───────────────────────────────────────────────────
console.log('Cell behaviour: numbering, round, owner from a column, locked until filled, keep what was submitted')
{
  let d: ActivityDefinition = {
    id: 'y', name: 'Inspection', scope: 'Both', ownerPersona: 'PIC', published: false, flow: { steps: [{ stepIndex: 0, role: 'Vendor', label: 'Vendor submits', allowedOutcomes: ['Submit'] }, { stepIndex: 1, role: 'PIC', label: 'PIC reviews', allowedOutcomes: ['Approve', 'Send back'] }] },
    fields: [
      { key: 'rounds', label: 'Inspection rounds', type: 'table', mandatory: true, enteredBy: 'Vendor', source: 'manual', validatedBy: null, showOnDashboard: false, columns: [{ key: 'result', label: 'Result', type: 'dropdown', options: ['OK', 'NG'], enteredBy: 'Vendor' }, { key: 'date', label: 'Date', type: 'date', enteredBy: 'Vendor' }] },
      { key: 'pts', label: 'NG points', type: 'table', mandatory: false, enteredBy: 'Vendor', source: 'manual', validatedBy: null, showOnDashboard: false, columns: [{ key: 'obs', label: 'NG observation', type: 'longText' }, { key: 'plan', label: 'Action plan', type: 'longText', enteredBy: 'Vendor' }, { key: 'plan_date', label: 'Plan target', type: 'date', enteredBy: 'Vendor' }] }
    ]
  }
  d = setupRounds(d, { hostLabel: 'Inspection rounds', hostKey: 'rounds', itemsKey: 'pts', resultColumn: 'result', repeatValue: 'NG' }).def
  const numberCol = newColumn(d, 'Point number', 'number', 'System')
  const byCol = newColumn(d, 'NG raised by', 'text', 'System', [numberCol.key])
  d = { ...d, fields: d.fields.map((f) => (f.key === 'pts' ? { ...f, columns: [numberCol, byCol, ...f.columns!] } : f)) }
  d = ensureRowNumber(d, 'pts', numberCol.key)
  d = ensureRoundNumber(d, 'pts', 'round')
  d = setColumn(d, 'pts', byCol.key, (c) => ({ ...c, autoFill: { from: 'author' } }))
  d = setColumn(d, 'pts', 'obs', (c) => ({ ...c, ownerFrom: byCol.key }))
  d = setColumn(d, 'pts', 'plan_date', (c) => ({ ...c, lockRule: lockedUntilFilled(['plan']), lockMessage: 'Give the plan first.' }))
  d = { ...d, fields: d.fields.map((f) => (f.key === 'rounds' ? { ...f, lockSubmittedCells: true, keepSubmittedOnSendBack: true } : f)) }
  const pts = () => d.fields.find((f) => f.key === 'pts')!
  const col = (k: string) => pts().columns!.find((c) => c.key === k)!
  ok(autoKindOf(col(numberCol.key), d) === 'number' && autoKindOf(col('round'), d) === 'round' && autoKindOf(col(byCol.key), d) === 'author', 'the Studio reads the column fills back as number, round, author')
  ok(untilFilledKeys(col('plan_date').lockRule)?.join() === 'plan', '“locked until Action plan is filled in” reads back')
  const behaviour = columnBehaviour(col('plan_date'), pts(), d)
  ok(behaviour.some((b) => /Locked until “Action plan” is filled in/.test(b)), `explained: ${behaviour.join(' ')}`)

  let v: Record<string, any> = applyCalcFields(d, { rounds: [{ result: 'NG' }] })
  const r1 = newRowFor(pts(), 'PIC', v)
  ok(r1[numberCol.key] === 1 && r1.round === 1 && r1[byCol.key] === 'PIC', `a new row gets number 1, round 1, raised by PIC (${JSON.stringify(r1)})`)
  v = applyCalcFields(d, { ...v, pts: [{ ...r1, obs: 'Scratch', status: 'Open' }] })
  const r2 = newRowFor(pts(), 'Vendor', v)
  ok(r2[numberCol.key] === 2, 'the next row gets number 2')
  const rule = rowRuleFor(d, v, {})
  ok(cellOwner(pts(), col('obs'), { ...r1 }) === 'PIC' && cellEditable(pts(), col('obs'), r1, 'PIC', 'Draft', rule) && !cellEditable(pts(), col('obs'), r1, 'Vendor', 'Draft', rule), 'the observation is filled by the role that raised the point')
  ok(!cellEditable(pts(), col('plan_date'), { ...r1, plan: '' }, 'Vendor', 'Draft', rule) && cellEditable(pts(), col('plan_date'), { ...r1, plan: 'Re-cut' }, 'Vendor', 'Draft', rule), 'the plan target opens once the plan is given')
  const host = d.fields.find((f) => f.key === 'rounds')!
  const carried = carryRows(d, host, { ...v, pts: [{ ...r1, obs: 'Scratch', status: 'Open' }, { ...r2, obs: 'Dent', status: 'Closed' }] }, {})
  const c2 = (carried.pts as any[]).filter((r) => r.round === 2)
  ok(c2.length === 1 && c2[0][numberCol.key] === 1 && c2[0].obs === 'Scratch', 'an open point moves into round 2 with its own number; a closed one does not')
}

// ── 7. Calculations ─────────────────────────────────────────────────────────────────────────────────────────────────
console.log('Calculations: IF / THEN / ELSE, conditional counts, explained and tried on sample answers')
{
  // Rebuilt with the Studio's builders: points of the current round, plans still owed, case status (as PP-11 has them).
  const cur: ConditionNode = { left: { kind: 'field', key: 'round' }, op: '=', right: { kind: 'field', key: 'current_round' } }
  const owed: ConditionNode = { op: 'AND', items: [cur, { left: { kind: 'field', key: 'plan' }, op: 'blank' }] }
  let d: ActivityDefinition = {
    id: 'z', name: 'Calc', scope: 'Both', ownerPersona: 'PIC', published: false, flow: { steps: [] },
    fields: [
      { key: 'pts', label: 'NG points', type: 'table', mandatory: false, enteredBy: 'Vendor', source: 'manual', validatedBy: null, showOnDashboard: false, columns: [{ key: 'round', label: 'Round', type: 'number', enteredBy: 'System' }, { key: 'plan', label: 'Action plan', type: 'longText' }, { key: 'pic', label: 'PIC judgment', type: 'dropdown', options: ['Accept', 'Reject'] }] },
      helperField('current_round', 'Current round', { rules: [], else: { kind: 'const', value: 2 } }),
      helperField('round_points', 'Points in the current round', calcCount('pts', cur)),
      helperField('plans_owed', 'Plans still owed', calcCount('pts', owed)),
      helperField('round_unclosed', 'Points not closed', calcCount('pts', { op: 'AND', items: [cur, { left: { kind: 'field', key: 'pic' }, op: '!=', right: { kind: 'const', value: 'Accept' } }] })),
      helperField('case_status', 'Case status', calcSteps([
        { when: { op: 'AND', items: [{ left: { kind: 'field', key: 'round_points' }, op: '>', right: { kind: 'const', value: 0 } }, { left: { kind: 'field', key: 'round_unclosed' }, op: '=', right: { kind: 'const', value: 0 } }] }, value: { kind: 'const', value: 'Closed' } },
        { when: { left: { kind: 'field', key: 'round_points' }, op: '>', right: { kind: 'const', value: 0 } }, value: { kind: 'const', value: 'Open' } }
      ]), 'dropdown', ['Open', 'Closed'])
    ]
  }
  const answers = { pts: [{ round: 1, plan: 'x', pic: 'Accept' }, { round: 2, plan: '', pic: '' }, { round: 2, plan: 'y', pic: 'Accept' }] }
  const v = applyCalcFields(d, { ...answers })
  ok(v.round_points === 2 && v.plans_owed === 1 && v.round_unclosed === 1, `counts in the current round: points 2, plans owed 1, not closed 1 (${v.round_points}, ${v.plans_owed}, ${v.round_unclosed})`)
  ok(v.case_status === 'Open', 'case status: Open while a point of the round is not closed')
  const t = traceCalc(d, 'case_status', answers)
  ok(t.value === 'Open' && t.step === 1, 'the tester says which step applies (step 2)')
  const allClosed = { pts: [{ round: 2, plan: 'y', pic: 'Accept' }] }
  ok(traceCalc(d, 'case_status', allClosed).value === 'Closed' && traceCalc(d, 'case_status', allClosed).step === 0, 'every point accepted → Closed (step 1)')
  ok(traceCalc(d, 'case_status', { pts: [] }).step === 'else', 'no points → OTHERWISE')
  const words = calcWords(d.fields.find((f) => f.key === 'case_status')!.calc, d).join(' | ')
  ok(/IF “Points in the current round” is greater than 0 and “Points not closed” is 0, THEN “Closed”/.test(words) && /OTHERWISE nothing/.test(words), `explained: ${words}`)
  const owedWords = calcWords(d.fields.find((f) => f.key === 'plans_owed')!.calc, d).join(' ')
  ok(/number of rows in “NG points” where “Round” is the field “Current round” and “Action plan” is empty/.test(owedWords), `explained: ${owedWords}`)
  d = { ...d }
  // PP-11's own calculations explain without gaps.
  const unexplained = pp11.fields.filter((f) => f.calc).filter((f) => calcWords(f.calc, pp11).some((l) => l.includes('…')))
  ok(unexplained.length === 0, `every PP-11 calculation (${pp11.fields.filter((f) => f.calc).length}) is explained in words${unexplained.length ? ` — not: ${unexplained.map((f) => f.key).join(', ')}` : ''}`)
}

// ── 8. Coverage ─────────────────────────────────────────────────────────────────────────────────────────────────────
console.log('Coverage: every setting (nested ones included) of every shipped activity')
{
  const s = coverageSummary(pp11)
  const items = coverage(pp11)
  ok(s.kept === 0, `PP-11: ${s.editable} editable, ${s.partly} as structured text, ${s.kept} kept as they are (${items.length} settings)`)
  const partly = [...new Set(items.filter((i) => i.status === 'partly').map((i) => `${i.where}: ${i.setting}`))]
  if (partly.length) console.log('     as structured text:', partly.join(' | '))
  for (const a of SEED_ACTIVITIES) {
    const sa = coverageSummary(a)
    const kept = [...new Set(coverage(a).filter((i) => i.status === 'kept').map((i) => i.setting))]
    ok(sa.kept === 0, `${a.id}: ${sa.editable} editable, ${sa.partly} as text, ${sa.kept} kept${kept.length ? ` (${kept.join(', ')})` : ''}`)
  }
}

// ── 10. PP-11 from a blank activity, through the Studio's own operations ────────────────────────────────────────────
for (const pp11 of ['pp-11', 'pp-3', 'mpp-12'].map((id) => SEED_ACTIVITIES.find((a) => a.id === id)!)) {
console.log(`From scratch: ${pp11.id} ${pp11.name} rebuilt in a blank activity with the Studio’s operations, then compared and run`)
  // What the panels do: add a step and set its settings; add a field from the library, set its saved name while it is
  // new, set each of its settings (SpecRows / the field panel write the property, removing one deletes it); add each
  // column and set its settings the same way; set the activity's settings (Status & tracking, rules).
  const put = <T extends object>(o: T, target: object): T => {
    const out = { ...o } as Record<string, unknown>
    for (const k of Object.keys(out)) if (!(k in target)) delete out[k]
    for (const [k, v] of Object.entries(target)) out[k] = structuredClone(v)
    return out as T
  }
  let b: ActivityDefinition = { id: 'draft-pp11', name: '', scope: 'Both', ownerPersona: 'PIC', fields: [], flow: { steps: [] }, published: false }
  pp11.flow.steps.forEach((s, i) => { b = insertStep(b, i - 1, { role: s.role }); b = updateStep(b, i, put(b.flow.steps[i], s)) })
  let renameOk = true
  for (const f of pp11.fields) {
    const item = PALETTE.find((p) => p.type === f.type && !p.source) ?? PALETTE[0]
    const nf = newField(b, item, { label: f.label })
    b = insertField(b, { ...nf, columns: undefined })
    const r = renameKey(b, nf.key, f.key)
    if (r.error) renameOk = false
    b = r.def
    for (const c of f.columns ?? []) {
      const nc = newColumn(b, c.label, c.type, c.enteredBy ?? f.enteredBy, [f.key])
      b = { ...b, fields: b.fields.map((x) => (x.key === f.key ? { ...x, columns: [...(x.columns ?? []), nc] } : x)) }
      const rc = renameKey(b, f.key, c.key, nc.key)
      if (rc.error) renameOk = false
      b = setColumn(rc.def, f.key, c.key, (cur) => put(cur, c))
    }
    b = { ...b, fields: b.fields.map((x) => (x.key === f.key ? put(x, { ...f, columns: x.columns }) : x)) }
  }
  ok(renameOk, `every field and column got ${pp11.id}’s saved name while new`)
  // The id and "published" are the app's, not settings: the new activity keeps its own.
  const { fields: _f, flow: _fl, id: _id, published: _p, ...settings } = pp11
  void _f; void _fl; void _id; void _p
  b = { ...put(b, { ...settings, id: b.id, published: b.published, fields: b.fields, flow: b.flow }) }
  const changed = diff({ ...pp11, id: b.id, published: b.published }, b)
  ok(changed.length === 0, `the rebuilt activity is identical to ${pp11.id}${changed.length ? ` (differs at ${changed.slice(0, 5).join(', ')})` : ''}`)
  for (const sc of pp11.testScenarios ?? []) {
    const a = runScenario(pp11, sc), r = runScenario(b, sc)
    ok(a.pass === r.pass && canon(a.snapshot) === canon(r.snapshot), `${sc.name}: rebuilt behaves the same (${a.pass ? 'passes' : `fails as on the shipped ${pp11.id}`})`)
  }
  ok(coverageSummary(b).kept === 0, 'every setting of the rebuilt activity has a Studio control')
  ok(coverageSummary(b).partly === 0, `every setting of the rebuilt ${pp11.id} has its own control, none only as structured text`)
}

// ── 10b. Rows pulled from another activity find their source ─────────────────────────────────────────────────────
console.log('From scratch: SOR adherence (mpp-12) pulls its rows from SOR confirmation (pp-3)')
{
  const mpp12 = SEED_ACTIVITIES.find((a) => a.id === 'mpp-12')!
  for (const f of mpp12.fields) {
    const d = f.derivedRows
    if (d?.from === 'activity') {
      const src = SEED_ACTIVITIES.find((a) => a.id === d.activityId)?.fields.find((x) => x.key === d.fieldKey)
      const missing = Object.entries(d.columns ?? {}).filter(([to, from]) => from !== '_sl' && (!src?.columns?.some((c) => c.key === from) || !f.columns?.some((c) => c.key === to)))
      ok(!!src && src.type === 'table' && missing.length === 0, `${f.key}: rows from ${d.activityId} → ${d.fieldKey}, every mapped column exists on both sides${missing.length ? ` (missing ${missing.map(([a, b]) => `${a}←${b}`).join(', ')})` : ''}`)
    }
    if (d?.from === 'count') {
      const src = mpp12.fields.find((x) => x.key === d.fieldKey)
      ok(!!src?.columns?.some((c) => c.key === d.countColumn) && !!src?.columns?.some((c) => c.key === d.labelColumn) && !!f.columns?.some((c) => c.key === d.targetLabelColumn), `${f.key}: one row per “${d.countColumn}” of ${d.fieldKey}, label into ${d.targetLabelColumn}`)
    }
  }
}

// ── 10c. The controls a person uses give pp-3's and mpp-12's values ─────────────────────────────────────────────────
console.log('From scratch, by the controls: pp-3’s three review steps, mpp-12’s per-category counts and rounding')
{
  const pp3 = SEED_ACTIVITIES.find((a) => a.id === 'pp-3')!
  const pts = pp3.fields.find((f) => f.key === 'disagreed_points')!
  let d: ActivityDefinition = { ...pp3, fields: pp3.fields.map((f) => (f.key === pts.key ? { ...f, rowReview: undefined } : f)) }
  for (const st of pts.rowReview!.stages) d = addReviewStep(d, pts.key, st.role)
  const got = d.fields.find((f) => f.key === pts.key)!.rowReview!.stages
  const want = pts.rowReview!.stages
  ok(got.length === 3 && got.every((s, i) => s.decisionColumn === want[i].decisionColumn && s.acceptValue === want[i].acceptValue && s.rejectValue === want[i].rejectValue && canon([...s.columns].sort()) === canon([...want[i].columns].sort())),
    `“…using existing columns” picks each step’s decision column, accept / reject values and columns (${got.map((s) => `${s.role}: ${s.decisionColumn} ${s.acceptValue}/${s.rejectValue}`).join('; ')})`)
  ok(d.fields.find((f) => f.key === pts.key)!.columns!.length === pts.columns!.length, 'no columns were added')
  const after = addRowReviewer({ ...d, fields: d.fields.map((f) => (f.key === pts.key ? { ...f, rowReview: undefined } : f)) }, pts.key, 'PIC').fields.find((f) => f.key === pts.key)!.rowReview!
  ok(after.approveWhenClosed === undefined, 'Add reviewer leaves “approved once every row is accepted” at its default (not written)')

  const mpp12 = SEED_ACTIVITIES.find((a) => a.id === 'mpp-12')!
  const host = readables(mpp12, { rowOf: 'disagreed_points', hostRowOf: 'adherence_summary' })
  ok(host.some((r) => r.id === 'h:adherence_summary:sor_category'), 'counting points of “Disagreed points” from a summary row offers that row’s “SOR category”')
  ok(!host.some((r) => r.id === 'h:adherence_summary:sor_point'), 'a cell the counted rows have themselves is not offered from the summary row')
  const col = mpp12.fields.find((f) => f.key === 'adherence_summary')!.columns!.find((c) => c.key === 'disagreed_impl')!
  const agg = col.calc!.else as Extract<NonNullable<typeof col.calc>['else'], { kind: 'aggregate' }>
  ok(conditionEditable(agg.where, mpp12, { rowOf: 'disagreed_points', host: 'adherence_summary' }), 'that count’s “only rows where” is edited with the simple controls')
  const w = calcWords(col.calc, mpp12, { rowOf: 'adherence_summary' }).join(' ')
  ok(/this row’s “SOR category”/.test(w), `explained: ${w}`)
  const pct = mpp12.fields.find((f) => f.key === 'conversion_pct')!
  ok(/rounded to 0 decimals/.test(calcWords(pct.calc, mpp12).join(' ')), 'the percentage says it is rounded to 0 decimals (the editor has a decimals box)')
}

// ── 11. Advanced settings survive unrelated edits; an advanced edit changes only itself ──────────────────────────────
console.log('Integrity: advanced round and review settings')
{
  const host = pp11.fields.find((f) => f.nextRow?.carry)!
  const relabel = { ...pp11, fields: pp11.fields.map((f) => (f.key === 'inspection_applicability' ? { ...f, label: 'Inspection applicable?' } : f)) }
  ok(canon(relabel.fields.find((f) => f.key === host.key)) === canon(host), 'renaming another field leaves the round settings as they are')
  const noJoin = { ...pp11, fields: pp11.fields.map((f) => (f.key === host.key ? { ...f, nextRow: { ...f.nextRow!, carry: (({ join: _j, ...rest }) => rest)(f.nextRow!.carry!) } } : f)) }
  const d = diff(pp11, noJoin)
  ok(d.length === 1 && /nextRow\/carry\/join$/.test(d[0]), `switching off “points join a round later” changes only that (${d.join(', ')})`)
  const pts = pp11.fields.find((f) => f.rowReview)!
  const st = pts.rowReview!.stages[0]
  const moved = { ...pp11, fields: pp11.fields.map((f) => (f.key === pts.key ? { ...f, rowReview: { ...f.rowReview!, stages: [{ ...st, waitNote: 'Decide the plan first' }] } } : f)) }
  ok(diff(pp11, moved).every((p) => /rowReview\/stages\/0\/waitNote$/.test(p)), 'a review-step note changes only that note')
}

// ── 13. What a person types in the Studio can give PP-11's exact values ─────────────────────────────────────────────
console.log('From scratch, by typing: saved names shared by two tables, explicit “off”, true / false, scenario answers')
{
  // A second table's column may take the same saved name as a column of another table (PP-11: vendor_date …).
  const shared = { ...pp11, fields: [...pp11.fields.filter((f) => f.key !== 'reinspection'), { ...pp11.fields.find((f) => f.key === 'reinspection')!, columns: [{ key: 'new_col', label: 'Actual re-inspection date', type: 'date' as const }] }] }
  ok(keyLockReason(shared, undefined, false, 'reinspection', 'new_col') === '' && !renameKey(shared, 'reinspection', 'vendor_date', 'new_col').error, 'a new column can be saved as “vendor_date” although First inspection has a “vendor_date” too')
  ok(keyLockReason(pp11, pp11, false, 'reinspection', 'vendor_date') !== '', 'a column of the published activity keeps its saved name')
  // Every value in PP-11's scenarios, typed as the scenario editor shows it, is stored exactly as PP-11 has it.
  const vals: unknown[] = []
  const collect = (v: unknown) => { if (Array.isArray(v)) v.forEach(collect); else if (v && typeof v === 'object') Object.values(v).forEach(collect); else vals.push(v) }
  for (const sc of pp11.testScenarios ?? []) { collect(sc.input); collect(sc.expect.values ?? {}) }
  const bad = vals.filter((v) => v !== undefined && v !== '' && typedValue(shownValue(v)) !== v)
  ok(bad.length === 0, `all ${vals.length} scenario values type back exactly${bad.length ? ` (not: ${bad.slice(0, 5).map(String).join(', ')})` : ''}`)
  ok(typedValue('true') === true && typedValue('1') === 1 && typedValue('"3"') === '3' && typedValue('NG') === 'NG', 'true → yes, 1 → a number, "3" in quotes → the text 3, NG → text')
}

// ── 12. The two scenarios that fail on the shipped PP-11 ─────────────────────────────────────────────────────────────
console.log('Pre-existing: why scenarios 7 and 7b fail on the shipped PP-11 (no Studio change involved)')
{
  const re = pp11.fields.find((f) => f.key === 'reinspection')!
  const cols = (re.columns ?? []).map((c) => c.key)
  const stale = ['7', '7b'].map((n) => (pp11.testScenarios ?? []).find((s) => s.name.startsWith(`${n} ·`))!)
  const usesOld = stale.every((s) => (s.input.reinspection as any[])?.some((r) => 'vendor_status' in r || 'msil_status' in r))
  ok(!cols.includes('vendor_status') && !cols.includes('msil_status') && !cols.includes('match') && usesOld,
    'the re-inspection table has no Vendor / PIC status or “match” columns any more (its result comes from its points, client Dec 10), but scenarios 7 and 7b still give and expect them: the scenarios are out of date, the configuration is not changed')
}

// ── 9. Field states still work for a PP-11 rule edited as nested ───────────────────────────────────────────────────
console.log('Execution: a nested rule made in the Studio drives the form')
{
  const s = readStatements(pp11).find((x) => x.then.type === 'field' && x.then.action === 'show' && x.then.target.kind === 'field' && x.then.target.key === 'applicability_reason')!
  const nested: ConditionNode = { op: 'OR', items: [s.when!, { op: 'AND', items: [{ left: { kind: 'field', key: 'inspection_applicability' }, op: '=', right: { kind: 'const', value: 'Y' } }, { left: { kind: 'latestDate' }, op: '>', right: { kind: 'mrd' } }] }] }
  const d = replaceStatement(pp11, s, { when: nested, then: s.then }).def
  const st = (vals: Record<string, any>) => evaluateFieldStates(d.fields, vals, { def: d, mrd: '2026-12-01' })
  ok(st({ inspection_applicability: 'N' }).applicability_reason.visible, 'shown for “not applicable” (the original rule)')
  ok(st({ inspection_applicability: 'Y', first_inspection: [{ vendor_date: '2026-12-20' }] }).applicability_reason.visible, 'shown for applicable with a date beyond MRD (the new group)')
  ok(!st({ inspection_applicability: 'Y', first_inspection: [{ vendor_date: '2026-11-20' }] }).applicability_reason.visible, 'hidden otherwise')
}

if (failed) { console.error(`\n${failed} check(s) failed`); process.exit(1) } else console.log('\nAll checks passed')
