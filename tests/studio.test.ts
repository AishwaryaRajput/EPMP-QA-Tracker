/**
 * Activity Configuration Studio: the logic layer, checked against the real rule engine.
 * Run: npm run test:studio
 */
import type { ActivityDefinition } from '../src/domain'
import { carryRows, evaluateFieldStates, rowsToStart, buildRuleCtx, evalCondition } from '../src/engine/rules'
import { localAssistant, acceptItem } from '../src/features/studio/assistant'
import type { ProposalItem } from '../src/features/studio/assistant'
import { buildGraph } from '../src/features/studio/flowGraph'
import { addStatement, checkLogic, readStatements, removeStatement, sentence } from '../src/features/studio/logic'
import { applyCandidate, parseSentence } from '../src/features/studio/sentenceParser'
import { addRowReviewer, setupRounds } from '../src/features/studio/fieldKit'

let failed = 0
const ok = (cond: unknown, msg: string) => { if (!cond) { failed++; console.error('  ✗', msg) } else console.log('  ✓', msg) }

const blank = (): ActivityDefinition => ({ id: 'draft-x', name: '', scope: 'Both', ownerPersona: 'PIC', fields: [], flow: { steps: [] }, published: false })

console.log('Assistant: the example paragraph')
const text = 'I need a part inspection form where the vendor records OK or NG. If NG, they must add defect details and a corrective action plan. PIC must approve the plan before closure. Unresolved defects should carry forward into subsequent inspection rounds.'
const proposal = localAssistant.propose(text, blank()) as { items: ProposalItem[]; unmatched: string[] }
ok(proposal.items.length >= 6, `proposes several items (${proposal.items.length})`)
ok(proposal.unmatched.length === 0, `every sentence understood (${proposal.unmatched.join(' | ')})`)
ok(!blank().fields.length, 'proposing changes nothing')
let def = blank()
const accepted = new Set<string>()
for (const it of proposal.items) { const r = acceptItem(def, proposal.items, it.id, accepted, {}); def = r.def; r.applied.forEach((a) => accepted.add(a)) }
ok(def.name === 'Part Inspection', `named from the description (${def.name})`)
ok(def.flow.steps.map((s) => s.role).join() === 'Vendor,PIC', `steps Vendor then PIC (${def.flow.steps.map((s) => s.role)})`)
const tables = def.fields.filter((f) => f.type === 'table')
ok(tables.length === 2, `a table of rounds and a table of defects (${tables.map((t) => t.label)})`)
const defects = tables.find((t) => /defect/i.test(t.label))!
ok(!!defects?.columns?.some((c) => /corrective action plan/i.test(c.label)), 'corrective action plan is a column of the defect table')
ok(defects?.rowReview?.stages[0]?.role === 'PIC', 'PIC decides each defect row')
const host = tables.find((t) => t.nextRow)!
ok(!!host?.nextRow?.carry && host.nextRow.carry.table === defects.key, 'rounds table carries unresolved defects forward')

console.log('Engine: the configured rules behave')
const hostKey = host.key
const resKey = host.columns![0].key
const vals = (rows: any[]) => ({ [hostKey]: rows })
const st = (v: Record<string, any>) => evaluateFieldStates(def.fields, v, { def })
ok(st(vals([{ [resKey]: 'OK' }]))[defects.key].visible === false, 'defect table hidden when the result is OK')
ok(st(vals([{ [resKey]: 'NG' }]))[defects.key].visible === true, 'defect table shown when the result is NG')
ok(st(vals([{ [resKey]: 'NG' }]))[defects.key].mandatory === true, 'defect table required when NG')
const ctx = buildRuleCtx(def, vals([{ [resKey]: 'NG' }]))
ok(evalCondition(host.nextRow!.when, ctx), 'a new round is due when the latest result is NG')
const withPoints: Record<string, any> = { [hostKey]: [{ [resKey]: 'NG' }], [defects.key]: [{ round: 1, description: 'Scratch', status: 'Open' }, { round: 1, description: 'Dent', status: 'Closed' }] }
ok(rowsToStart(def, withPoints, {}).some((f) => f.key === hostKey), 'rowsToStart lists the rounds table')
const carried = carryRows(def, host, withPoints, {})
const rows = carried[defects.key] as any[]
ok(rows.length === 3 && rows[2].round === 2 && rows[2].description === 'Scratch', 'the open defect is carried into round 2, the closed one is not')

console.log('Statements: read → text → write → read')
const stmts = readStatements(def)
ok(stmts.some((s) => s.then.type === 'nextRound'), 'next-round rule is listed')
ok(stmts.filter((s) => s.then.type === 'field').length >= 2, 'form rules are listed')
const fieldStmt = stmts.find((s) => s.then.type === 'field' && s.then.action === 'show')!
const sx = sentence(fieldStmt, def)
ok(/Inspection rounds/.test(sx.ifText) && /show/.test(sx.thenText), `reads as a sentence: IF ${sx.ifText}, THEN ${sx.thenText}`)
const removed = removeStatement(def, fieldStmt)
ok(readStatements(removed).length === stmts.length - 1, 'removing a statement removes only its settings')
ok(readStatements(addStatement(removed, fieldStmt).def).length === stmts.length, 'adding it back restores it')

console.log('Sentences')
const nongo = parseSentence(def, 'IF Result is NG, THEN require Defect details')
ok(nongo.ok, `parses a require rule${nongo.ok ? '' : `: ${nongo.message}`}`)
let d2 = def
const p1 = parseSentence(d2, 'IF any Target date is later than MRD, THEN initiate the Deviation process')
ok(p1.ok, `parses the deviation rule (${p1.ok ? '' : p1.message})`)
if (p1.ok) { const r = applyCandidate(d2, p1.candidate); d2 = r.def; ok(!!d2.deviation, 'deviation trigger set') ; ok(d2.fields.some((f) => f.key === 'e_doc_number'), 'deviation fields added') }
const p2 = parseSentence(d2, 'IF the PIC rejects the corrective action plan, THEN send it back to the Vendor')
ok(p2.ok, `parses a rejection route (${p2.ok ? '' : p2.message})`)
const p3 = parseSentence(d2, 'IF the lamp is on THEN fly')
ok(!p3.ok, 'reports what it cannot understand')
ok(!checkLogic(d2).some((i) => i.severity === 'error'), `no errors in the logic (${checkLogic(d2).filter((i) => i.severity === 'error').map((i) => i.message)})`)

console.log('Workflow diagram follows the same rules')
const g = buildGraph(d2)
ok(g.nodes.some((n) => n.kind === 'decision' && n.title === 'Deviation?'), 'deviation appears as a decision')
ok(g.nodes.some((n) => n.kind === 'decision' && n.title === 'Another round?'), 'rounds appear as a decision')
ok(g.nodes.filter((n) => n.kind === 'step').length === 2, 'two steps')
const devStmt = readStatements(d2).find((s) => s.then.type === 'deviation')!
ok((g.nodesOfStatement[devStmt.id] ?? []).length >= 1, 'selecting the rule finds its node')
const gRemoved = buildGraph(removeStatement(d2, devStmt))
ok(!gRemoved.nodes.some((n) => n.title === 'Deviation?'), 'removing the rule removes the decision from the diagram')

console.log('Checks')
const broken = addStatement(blank(), { when: { op: 'AND', items: [] }, then: { type: 'sendBack', comment: '' } }).def
ok(checkLogic(broken).some((i) => /no condition/.test(i.message)), 'incomplete rule is reported')
const t = setupRounds(addRowReviewer({ ...blank(), flow: { steps: [] }, fields: [{ key: 'pts', label: 'Points', type: 'table', mandatory: false, enteredBy: 'Vendor', source: 'manual', validatedBy: null, showOnDashboard: false, columns: [{ key: 'd', label: 'D', type: 'text' }] }] }, 'pts', 'PIC'), { hostLabel: 'Rounds', itemsKey: 'pts', repeatValue: 'NG' })
ok(!t.error && !!t.def.fields.find((f) => f.key === t.hostKey)?.nextRow, 'rounds can be added to a reviewed table')

if (failed) { console.error(`\n${failed} check(s) failed`); process.exit(1) } else console.log('\nAll checks passed')
