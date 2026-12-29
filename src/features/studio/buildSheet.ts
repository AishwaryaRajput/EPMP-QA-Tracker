/**
 * Build sheet: an activity written out as the steps to build it from a blank activity in the Studio — every setting,
 * where to click, and its value in the Studio's own words. Generated from the configuration itself (the shared settings
 * schema, the Studio's describers), so it cannot miss or misstate a setting.
 */
import type { ActivityDefinition, ConditionNode, FieldDefinition, TestScenario } from '../../domain'
import { SCHEMAS, STATE_KEYS } from '../builder/settings/schema'
import type { Kind, SchemaId } from '../builder/settings/schema'
import { PERSONAS } from '../../store/personaStore'
import { calcWords } from './calcKit'
import { coverage } from './coverage'
import { readStatements, sentence, stepName } from './logic'
import { COLUMN_LOOK, TABLE_DISPLAY, TRACKING_KEYS } from './studioKeys'
import { Q, conditionEditable, conditionWords, names, operandWords } from './words'

export interface SheetOptions { activityName?: (id: string) => string; masterListName?: (id: string) => string }

const role = (r: string) => (r === 'System' ? 'System (automatic)' : PERSONAS.find((p) => p.id === r)?.label ?? r)
const present = (v: unknown) => v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0)

const TYPE_ITEM: Record<string, string> = {
  text: 'Short text', longText: 'Long text', number: 'Number', percent: 'Percentage', date: 'Date', yesNo: 'Yes / No', dropdown: 'Dropdown', multiSelect: 'Multiple choice',
  file: 'File upload', reasonRemark: 'Reason + remark', table: 'Repeatable table', comparison: 'Side-by-side check', pivotSummary: 'Summary table'
}
const SOURCE_WORDS: Record<string, string> = { manual: 'Typed in by a person', calculated: 'Worked out by the system', sap: 'Fetched from SAP', enovia: 'Fetched from ENOVIA', edoc: 'Fetched from E-Doc', regapp: 'Fetched from Regulatory App', upload: 'Uploaded file' }
const COL_TYPE: Record<string, string> = { text: 'Short text', longText: 'Long text', number: 'Number', date: 'Date', dropdown: 'Dropdown', multiSelect: 'Multiple choice', file: 'File upload' }

/** Where a field setting is set in the field panel. */
function fieldPlace(k: string, f: FieldDefinition): string {
  const calc = f.source === 'calculated'
  if (['label', 'enteredBy', 'section', 'mandatory', 'options', 'optionsFrom', 'reasonRemark'].includes(k)) return 'Field panel (top)'
  if (k === 'type') return calc ? 'Field panel → Gives' : f.type === 'table' ? 'the library item you picked' : 'Field panel → Kind of field'
  if (k === 'calc') return 'How it is worked out'
  if (k === 'hiddenFromForm') return calc ? 'How it is worked out → Show it on the form (off)' : 'More settings → Not on the form'
  if (['enteredByRule', 'visibleToVendor', 'hiddenFrom', 'alsoEditableBy', 'lockOnceSubmitted', 'alwaysEditable', 'requiredOnSubmit'].includes(k)) return 'Who fills it in, sees it and changes it'
  if (k === 'stampDateWhen') return 'Filled in automatically'
  if (['source', 'autoFetch', 'searchable'].includes(k)) return 'Where the value comes from'
  if (['showOnDashboard', 'kpiRole', 'showInPartList', 'showInDrillList'].includes(k)) return 'Dashboard and lists'
  if (k === 'sapView') return 'SAP records link'
  if (['rowNoun', 'minRows', 'maxRows', 'logRows'].includes(k)) return 'Table settings (under the columns)'
  if (['lockSubmittedCells', 'keepSubmittedOnSendBack', 'lockEarlierRows', 'earlierRowsOpenUntilDone', 'addRowsBy', 'groupRowsBy'].includes(k)) return 'How rows behave'
  if (k === 'rowReview') return 'Approval of each row (choose the role, then “…using existing columns” when its columns are already in the table, or Add reviewer to create them; then the review step and More review settings)'
  if (k === 'nextRow') return 'Rounds and carry-forward (When the round starts: If–Then rule “Next round”)'
  if (TABLE_DISPLAY.includes(k)) return 'Round cards, summary and status'
  return 'More settings → + Add a setting'
}
/** Where a column setting is set in the column's settings (cog). */
function columnPlace(k: string): string {
  if (['label', 'type', 'group', 'options', 'choiceButtons'].includes(k)) return 'Column (top)'
  if (['autoFill', 'calc', 'stampDateWhen', 'stampFrom', 'ownerFrom', 'enteredBy'].includes(k)) return 'Who fills it in'
  if (['lockRule', 'lockMessage', 'fillAfterSubmit', 'openInEarlierRows', 'finalOnSave', 'reopenWhen', 'clearWhenChanged'].includes(k)) return 'When it can be changed'
  if (['hiddenFromVendor', 'visibleTo', 'showRule', 'showWhen'].includes(k)) return 'Who can see it'
  if (['required', 'requiredRule', 'requiredWhen', 'requiredOnSubmit'].includes(k)) return 'When it is needed'
  if (COLUMN_LOOK.includes(k)) return 'How it looks'
  return 'More column settings → + Add a setting'
}
/** Where an activity setting is set. */
function activityPlace(k: string): string {
  if (k === 'name') return 'Name at the top of the Studio'
  if (['scope', 'description', 'showSectionTitles'].includes(k)) return '1 · Form, with no field selected (Activity details)'
  if (['approveHint', 'approveLabel', 'allowNotApplicable'].includes(k)) return '2 · Workflow & rules → Workflow settings'
  if (k === 'ryg') return '3 · Status & tracking → RYG logic'
  if (k === 'dependsOn') return '3 · Status & tracking → Depends on other activities'
  if (k === 'timelineTemplate') return '3 · Status & tracking → Timeline template'
  if (TRACKING_KEYS.headline.includes(k)) return '3 · Status & tracking → Status headline'
  if (TRACKING_KEYS.progress.includes(k)) return '3 · Status & tracking → Progress stages'
  if (TRACKING_KEYS.deviation.includes(k)) return '3 · Status & tracking → Deviation'
  if (TRACKING_KEYS.visibility.includes(k)) return '3 · Status & tracking → Pop-ups and what others see'
  if (TRACKING_KEYS.planning.includes(k)) return '3 · Status & tracking → Planning'
  if (k === 'defaultMilestoneId') return '5 · Test & publish → Track it under'
  return '3 · Status & tracking → Other activity settings → + Add a setting'
}

interface Ctx { def: ActivityDefinition; rowOf?: string; opts: SheetOptions; count: { n: number } }

function keyName(v: string, c: Ctx): string {
  const n = names(c.def)
  if (c.rowOf && n.table(c.rowOf)?.columns?.some((x) => x.key === v)) return Q(n.column(c.rowOf, v))
  if (c.def.fields.some((f) => f.key === v)) return Q(n.field(v))
  if (v.includes('.')) { const [t, col] = v.split('.'); if (n.table(t)) return Q(`${n.field(t)} → ${n.column(t, col)}`) }
  const owner = c.def.fields.find((f) => f.columns?.some((x) => x.key === v))
  return owner ? Q(n.column(owner.key, v)) : Q(v)
}

/** A setting's value in words; nested settings as indented lines. */
function valueLines(kind: Kind, v: any, c: Ctx, propKey: string, indent: string): { inline?: string; lines?: string[] } {
  const n = names(c.def)
  if (propKey === 'timelineTemplate') {
    const t = v as { category: string; offsets: { milestoneId: string; subType: string; minusDays: number; endMinusDays?: number }[] }[]
    return { lines: t.map((e) => `${indent}  - **${e.category}**: ${e.offsets.map((o) => `${o.milestoneId} ${o.subType ? `${o.subType} MRD` : 'milestone date'}, starts ${o.minusDays} days before, ends ${o.endMinusDays ?? 0} days before`).join('; ') || 'no milestone yet'}`) }
  }
  if (propKey === 'source' && typeof v === 'string') return { inline: Q(SOURCE_WORDS[v] ?? v) }
  if (propKey === 'type' && kind.t === 'select' && typeof v === 'string' && TYPE_ITEM[v]) return { inline: Q(TYPE_ITEM[v]) }
  if (propKey === 'scope' && kind.t === 'json') return { inline: v === 'fields' ? '“The form’s fields”' : `“Every row of “${n.field((v as { tableField: string }).tableField)}””` }
  if (propKey === 'closureReject') {
    const cr = v as { when: { column: string; equals: string[] }; clear: string[]; mark?: { column: string; value: string } }
    return { inline: `a rejected row where ${keyName(cr.when.column, c)} is one of ${cr.when.equals.map(Q).join(', ')} goes back with only ${cr.clear.map((k) => keyName(k, c)).join(', ')} emptied${cr.mark ? `, and marks ${keyName(cr.mark.column, c)} as ${Q(cr.mark.value)}` : ''}` }
  }
  switch (kind.t) {
    case 'bool': return { inline: v ? 'on' : 'off' }
    case 'text': case 'longText': return { inline: Q(String(v)) }
    case 'number': return { inline: String(v) }
    case 'select': return { inline: Q(kind.labels?.[v] ?? String(v)) }
    case 'multi': case 'texts': return { inline: (v as string[]).map((x) => (kind.t === 'texts' ? keyName(x, c) : Q(x))).join(', ') }
    case 'role': return { inline: role(v) }
    case 'roles': return { inline: (v as string[]).map(role).join(', ') }
    case 'field': return { inline: Q(n.field(v)) }
    case 'fields': return { inline: (v as string[]).map((x) => Q(n.field(x))).join(', ') }
    case 'column': case 'key': return { inline: keyName(v, c) }
    case 'columns': return { inline: (v as string[]).map((x) => keyName(x, c)).join(', ') }
    case 'masterList': return { inline: `the master list ${Q(c.opts.masterListName?.(v) ?? v)}` }
    case 'activity': return { inline: Q(c.opts.activityName?.(v) ?? v) }
    case 'condition': return { inline: conditionWords(v as ConditionNode, c.def, { rowOf: c.rowOf }) }
    case 'colCondition': return { inline: `${keyName(v.column, c)} is one of ${(v.equals as string[]).map(Q).join(', ')}` }
    case 'calc': return { lines: calcWords(v, c.def, { rowOf: c.rowOf }).map((l, i) => `${indent}   ${i + 1}. ${l}`) }
    case 'operand': return { inline: operandWords(v, c.def, { rowOf: c.rowOf }) }
    case 'map': return { inline: Object.entries(v as Record<string, unknown>).map(([a, b]) => `${Q(a)} → ${typeof b === 'string' ? Q(b) : String(b)}`).join('; ') }
    case 'obj': { const lines = objLines(kind.schema, v, c, `${indent}  `); return lines.length ? { lines } : { inline: 'add it (nothing inside to set)' } }
    case 'objs': return { lines: (v as object[]).flatMap((o, i) => [`${indent}  ${i + 1}.`, ...objLines(kind.schema, o, c, `${indent}     `)]) }
    case 'union': {
      const tag = v[kind.tag] as string
      const s = kind.variants[tag] as SchemaId | undefined
      const head = Q(kind.labels?.[tag] ?? tag)
      const rest = s ? objLines(s, v, c, `${indent}  `) : []
      return rest.length ? { inline: head, lines: rest } : { inline: head }
    }
    case 'json': return { inline: `\`${JSON.stringify(v)}\` (typed as text)` }
  }
}

/** Every setting of an object, in the schema's order, as "- Label: value" lines. */
function objLines(schema: SchemaId, o: any, c: Ctx, indent: string, skip: string[] = [], place?: (k: string) => string): string[] {
  const out: string[] = []
  for (const p of SCHEMAS[schema]) {
    const v = o?.[p.key]
    if (!present(v) || skip.includes(p.key) || STATE_KEYS[schema]?.includes(p.key)) continue
    c.count.n++
    const r = valueLines(p.kind, v, c, p.key, indent)
    const where = place ? ` _(${place(p.key)})_` : ''
    out.push(`${indent}- **${p.label}**${where}${r.inline !== undefined ? `: ${r.inline}` : ':'}`)
    if (r.lines) out.push(...r.lines)
  }
  // Anything the schema does not know (not expected): listed so nothing is left out.
  for (const k of Object.keys(o ?? {})) if (present(o[k]) && !SCHEMAS[schema].some((p) => p.key === k) && !STATE_KEYS[schema]?.includes(k) && !skip.includes(k)) {
    c.count.n++
    out.push(`${indent}- **${k}** (not in the settings list): \`${JSON.stringify(o[k])}\``)
  }
  return out
}

function scenarioLines(sc: TestScenario, def: ActivityDefinition): string[] {
  const n = names(def)
  const val = (k: string, v: unknown) => `${keyName(k, { def, opts: {}, count: { n: 0 } })} = ${typeof v === 'object' ? `\`${JSON.stringify(v)}\`` : Q(String(v))}`
  const out = [`- **${sc.name}**`]
  if (sc.mrd || sc.today) out.push(`  - MRD ${sc.mrd ?? '—'}, today ${sc.today ?? '—'}`)
  out.push(`  - Answers: ${Object.entries(sc.input).map(([k, v]) => val(k, v)).join('; ') || 'none'}`)
  const e = sc.expect
  if (e.values) out.push(`  - Expected values: ${Object.entries(e.values).map(([k, v]) => val(k, v)).join('; ')}`)
  if (e.visible?.length) out.push(`  - Shown: ${e.visible.map((k) => Q(n.field(k))).join(', ')}`)
  if (e.hidden?.length) out.push(`  - Hidden: ${e.hidden.map((k) => Q(n.field(k))).join(', ')}`)
  if (e.mandatory?.length) out.push(`  - Required: ${e.mandatory.map((k) => Q(n.field(k))).join(', ')}`)
  if (e.deviation !== undefined) out.push(`  - Deviation needed: ${e.deviation ? 'yes' : 'no'}`)
  return out
}

/** The build sheet (Markdown), with how many settings it lists and how many the activity has. */
export function buildSheet(def: ActivityDefinition, opts: SheetOptions = {}): { markdown: string; listed: number; total: number } {
  const n = names(def)
  const count = { n: 0 }
  const c: Ctx = { def, opts, count }
  const L: string[] = []
  const tables = def.fields.filter((f) => f.type === 'table')
  L.push(`# Build sheet: ${def.name}`, '')
  L.push('Every setting of this activity, in the order to set it in the Activity Configuration Studio, starting from **Start from scratch**. Generated from the activity’s configuration, so it lists exactly what the activity has. _Italics_ say where to click; field and column names are in quotes.', '')
  L.push('Build order: 1 workflow steps → 2 create every field and column (names first, so rules can refer to them) → 3 each field’s and column’s settings → 4 If–Then rules → 5 Status & tracking → 6 test scenarios → 7 check and publish.', '')

  // 1. Workflow
  L.push('## 1. Workflow steps', '', '_2 · Workflow & rules → pick “Vendor fills, PIC approves” (or any start), then click each step to set it; add steps with the + beside a step._', '')
  def.flow.steps.forEach((s, i) => {
    L.push(`### Step ${i + 1}: ${stepName(def, i)}`)
    L.push(...objLines('approvalStep', s, c, '', ['stepIndex', 'skipWhen']))
    if (s.skipWhen) L.push('- Skipped when: see section 4 (rule “Skip a step”).')
    L.push('')
  })

  // 2. Create fields and columns
  L.push('## 2. Create every field and column', '', '_1 · Form → click the item in the field library. Then set **Name on the form** and, under **More settings**, **Saved as** (while the field is new). For a table, add its columns with the + chips under Columns and set each column’s name, type and **Saved as** (cog → More column settings)._', '')
  L.push('| # | Library item | Name on the form | Saved as | Section | Filled in by |', '|---|---|---|---|---|---|')
  def.fields.forEach((f, i) => {
    const item = f.source === 'calculated' ? `Calculated (gives ${TYPE_ITEM[f.type] ?? f.type})` : f.type === 'button' || f.type === 'flag' || f.type === 'derived' ? `Short text, then Type → ${f.type}` : TYPE_ITEM[f.type] ?? f.type
    L.push(`| ${i + 1} | ${item} | ${f.label} | \`${f.key}\` | ${f.section ?? '—'} | ${role(f.enteredBy)} |`)
  })
  L.push('')
  for (const t of tables) {
    L.push(`**Columns of ${Q(n.field(t.key))}** (in this order; remove the starting “Description” column if not listed):`, '')
    L.push('| # | Column | Saved as | Type |', '|---|---|---|---|')
    ;(t.columns ?? []).forEach((col, i) => L.push(`| ${i + 1} | ${n.column(t.key, col.key)} | \`${col.key}\` | ${COL_TYPE[col.type] ?? col.type} |`))
    L.push('')
  }

  // 3. Settings of each field and column
  L.push('## 3. Settings of each field and column', '', '_Select the field on the form (hidden helpers are listed under the form, “Worked out by the system”). The rules that show, hide, require or lock it are in section 4._', '')
  for (const f of def.fields) {
    L.push(`### ${n.field(f.key)} \`${f.key}\``)
    const lines = objLines('field', f, c, '', ['key', 'label', 'columns', 'rules'], (k) => fieldPlace(k, f))
    // Counted as the coverage report counts them: the name (section 2), the columns list, and each rule's parts (section 4).
    count.n += 1
    if (f.columns?.length) count.n += 1 + f.columns.length * 2
    if (f.rules?.length) count.n += 1 + f.rules.reduce((s, r) => s + Object.values(r).filter(present).length, 0)
    L.push(...(lines.length ? lines : ['- (no further settings)']))
    for (const col of f.columns ?? []) {
      const cc: Ctx = { ...c, rowOf: f.key }
      L.push('', `#### Column ${Q(n.column(f.key, col.key))} \`${col.key}\``)
      const cl = objLines('column', col, cc, '', ['key', 'label', 'type'], columnPlace)
      L.push(...(cl.length ? cl : ['- (no further settings)']))
    }
    L.push('')
  }

  // 4. If–Then rules
  const stmts = readStatements(def)
  L.push('## 4. If–Then rules', '', '_2 · Workflow & rules → type each sentence into “Type a rule: IF … THEN …” and press Add, or use Add decision and the controls. Rules with “(detailed)” use a comparison set with the Edit controls of the check._', '')
  stmts.forEach((s, i) => {
    const x = sentence(s, def)
    const detailed = s.then.type !== 'reject' && !conditionEditable(s.when, def)
    L.push(`${i + 1}. IF ${x.ifText}, THEN ${x.thenText}.${detailed ? ' _(detailed: add the rule, then set the check with its Edit controls)_' : ''}`)
  })
  // The activity triggers written as rules here, counted as the coverage report does (the setting and its parts).
  if (def.sendBackWhen) count.n += 1 + Object.values(def.sendBackWhen).filter(present).length
  for (const k of ['approveWhen', 'lockWhen'] as const) if (def[k]) count.n++
  def.flow.steps.forEach((s) => { if (s.skipWhen) count.n++ })
  // The fields list, the flow and its steps' numbers (set by the Studio as steps are added).
  count.n += 1 + 1 + (def.flow.steps.length ? 1 : 0) + def.flow.steps.length
  L.push('')

  // 5. Activity settings
  L.push('## 5. Status & tracking and other activity settings', '')
  L.push(...objLines('activity', def, c, '', ['fields', 'flow', 'sendBackWhen', 'approveWhen', 'lockWhen', 'testScenarios', 'studio'], activityPlace))
  L.push('')

  // 6. Test scenarios
  if (def.testScenarios?.length) {
    count.n++
    L.push('## 6. Test scenarios', '', '_5 · Test & publish → Test scenarios: enter the answers, then save the case with what it must give._', '')
    for (const sc of def.testScenarios) L.push(...scenarioLines(sc, def))
    L.push('')
  }
  if (def.studio) count.n++

  // 7. Check
  const total = coverage(def).length
  L.push('## 7. Check and publish', '')
  L.push('- _5 · Test & publish → Checks_: no “Must fix” items.')
  L.push('- _Test scenarios_: run them all; the result must match what each says.')
  L.push(`- _Setup coverage_: the activity has ${total} settings in all (this sheet lists every one of them, nested settings included).`)
  L.push('- _Track it under_, a version note, **Publish activity**.')
  return { markdown: L.join('\n'), listed: count.n, total }
}
