/**
 * Studio helpers that build and change fields of an ActivityDefinition: the field library, new fields and columns,
 * the reviewer of a table's rows, and rounds with carry-forward. All of it writes the activity's existing settings
 * (FieldDefinition.columns, .rowReview, .nextRow, calculated fields); nothing here is a separate configuration.
 */
import type { ActivityDefinition, CalcSpec, ConditionNode, FieldDefinition, FieldType, RowReviewRoute, TableColumn } from '../../domain'
import type { PersonaId } from '../../store/personaStore'
import { F, K, cond, roleLabel } from './logic'

export interface PaletteItem { id: string; label: string; hint: string; type: FieldType | 'section'; group: 'basic' | 'choice' | 'repeat' | 'advanced'; source?: FieldDefinition['source'] }

/** The field library, in the words a business user knows. */
export const PALETTE: PaletteItem[] = [
  { id: 'text', label: 'Short text', hint: 'One line, e.g. a part name', type: 'text', group: 'basic' },
  { id: 'longText', label: 'Long text', hint: 'Remarks, observations', type: 'longText', group: 'basic' },
  { id: 'number', label: 'Number', hint: 'A count or measurement', type: 'number', group: 'basic' },
  { id: 'percent', label: 'Percentage', hint: '0 to 100 %', type: 'percent', group: 'basic' },
  { id: 'date', label: 'Date', hint: 'A calendar date', type: 'date', group: 'basic' },
  { id: 'file', label: 'File upload', hint: 'Photo, report, evidence', type: 'file', group: 'basic' },
  { id: 'yesNo', label: 'Yes / No', hint: 'A simple question', type: 'yesNo', group: 'choice' },
  { id: 'dropdown', label: 'Dropdown', hint: 'Pick one, e.g. OK or NG', type: 'dropdown', group: 'choice' },
  { id: 'multiSelect', label: 'Multiple choice', hint: 'Pick several', type: 'multiSelect', group: 'choice' },
  { id: 'reasonRemark', label: 'Reason + remark', hint: 'Reason from a list, plus a note', type: 'reasonRemark', group: 'choice' },
  { id: 'table', label: 'Repeatable table', hint: 'Rows the user adds, e.g. NG points', type: 'table', group: 'repeat' },
  { id: 'section', label: 'Section', hint: 'A titled group of fields', type: 'section', group: 'repeat' },
  { id: 'calculated', label: 'Calculated', hint: 'Worked out from other fields', type: 'number', group: 'advanced', source: 'calculated' },
  { id: 'comparison', label: 'Side-by-side check', hint: 'Compare two sets of answers', type: 'comparison', group: 'advanced' },
  { id: 'pivotSummary', label: 'Summary table', hint: 'A read-only roll-up of a table', type: 'pivotSummary', group: 'advanced' }
]

export const TYPE_LABEL: Record<string, string> = {
  text: 'Short text', longText: 'Long text', number: 'Number', percent: 'Percentage', date: 'Date', yesNo: 'Yes / No', dropdown: 'Dropdown',
  multiSelect: 'Multiple choice', file: 'File upload', flag: 'Flag', button: 'Link', derived: 'Calculated', reasonRemark: 'Reason + remark',
  table: 'Repeatable table', pivotSummary: 'Summary table', comparison: 'Side-by-side check'
}

export const COLUMN_TYPES: { id: TableColumn['type']; label: string }[] = [
  { id: 'text', label: 'Short text' }, { id: 'longText', label: 'Long text' }, { id: 'number', label: 'Number' }, { id: 'date', label: 'Date' },
  { id: 'dropdown', label: 'Dropdown' }, { id: 'multiSelect', label: 'Multiple choice' }, { id: 'file', label: 'File upload' }
]

/** The roles that can own a field or column. */
export const OWNER_ROLES: (PersonaId | 'System')[] = ['Vendor', 'PIC', 'SIC', 'DPM', 'ModelCoordinator', 'SectionAdmin', 'Admin', 'System']
export const ownerLabel = (r: string) => (r === 'System' ? 'System (automatic)' : roleLabel(r))

export function slug(label: string): string {
  const s = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  return s || 'field'
}

/** A key not used by any field or column of the activity. Keys never change once an activity is published. */
export function uniqueKey(def: Pick<ActivityDefinition, 'fields'>, label: string, extraTaken: string[] = []): string {
  const taken = new Set<string>(extraTaken)
  for (const f of def.fields) { taken.add(f.key); for (const c of f.columns ?? []) taken.add(c.key) }
  const base = slug(label).slice(0, 40)
  if (!taken.has(base)) return base
  let i = 2
  while (taken.has(`${base}_${i}`)) i++
  return `${base}_${i}`
}

/** The role most new fields belong to: the first step's role (the Vendor in most activities). */
export const defaultRole = (def: Pick<ActivityDefinition, 'flow' | 'ownerPersona'>): PersonaId => def.flow.steps[0]?.role ?? def.ownerPersona ?? 'PIC'

export function newColumn(def: Pick<ActivityDefinition, 'fields'>, label: string, type: TableColumn['type'], owner: PersonaId | 'System', taken: string[] = []): TableColumn {
  return { key: uniqueKey(def, label, taken), label, type, enteredBy: owner, ...(type === 'dropdown' || type === 'multiSelect' ? { options: ['Option 1', 'Option 2'] } : {}) }
}

export function newField(def: ActivityDefinition, item: PaletteItem, opts: { label?: string; section?: string } = {}): FieldDefinition {
  const label = opts.label ?? (item.id === 'calculated' ? 'Calculated value' : `New ${item.label.toLowerCase()}`)
  const owner = defaultRole(def)
  const type = item.type === 'section' ? 'text' : item.type
  const f: FieldDefinition = {
    key: uniqueKey(def, label), label, type, mandatory: false, enteredBy: item.source === 'calculated' ? 'System' : owner, source: item.source ?? 'manual',
    validatedBy: null, showOnDashboard: false, kpiRole: null, ...(opts.section ? { section: opts.section } : {})
  }
  if (type === 'dropdown' || type === 'multiSelect') f.options = ['Option 1', 'Option 2']
  if (type === 'reasonRemark') f.reasonRemark = { listId: '', remark: 'whenOthers' }
  if (type === 'comparison') f.compare = { leftLabel: 'Vendor', rightLabel: 'PIC', pairs: [] }
  if (item.source === 'calculated') f.calc = { rules: [], else: { kind: 'blank' } } as CalcSpec
  if (type === 'table') {
    f.columns = [newColumn(def, 'Description', 'longText', owner, [f.key])]
    f.rowNoun = 'row'
  }
  return f
}

/** The rules every existing field of the section shares (show / hide): a new field in that section follows them. */
function sectionRules(fields: FieldDefinition[], section: string): FieldDefinition['rules'] {
  const members = fields.filter((f) => f.section === section)
  if (members.length < 2) return members[0]?.rules?.filter((r) => r.action === 'show' || r.action === 'hide')
  const first = (members[0].rules ?? []).filter((r) => r.action === 'show' || r.action === 'hide')
  return first.filter((r) => members.every((m) => (m.rules ?? []).some((x) => JSON.stringify(x) === JSON.stringify(r))))
}

/** Adds the field after `afterKey` (or at the end). It joins the section of the field it follows unless one is given. */
export function insertField(def: ActivityDefinition, field: FieldDefinition, afterKey?: string | null): ActivityDefinition {
  const idx = afterKey ? def.fields.findIndex((f) => f.key === afterKey) : -1
  const at = idx < 0 ? def.fields.length : idx + 1
  const section = field.section ?? (idx >= 0 ? def.fields[idx].section : undefined)
  const inherited = section ? sectionRules(def.fields, section) : undefined
  const f: FieldDefinition = { ...field, ...(section ? { section } : {}), ...(inherited?.length ? { rules: [...(field.rules ?? []), ...inherited] } : {}) }
  return { ...def, fields: [...def.fields.slice(0, at), f, ...def.fields.slice(at)] }
}

/** Moves a field to the place before `beforeKey` (null = the end), joining that place's section. */
export function moveField(def: ActivityDefinition, key: string, beforeKey: string | null, section?: string): ActivityDefinition {
  const f = def.fields.find((x) => x.key === key)
  if (!f || key === beforeKey) return def
  const rest = def.fields.filter((x) => x.key !== key)
  const idx = beforeKey ? rest.findIndex((x) => x.key === beforeKey) : -1
  const at = idx < 0 ? rest.length : idx
  const sec = section !== undefined ? section || undefined : beforeKey ? rest[at]?.section : rest[rest.length - 1]?.section
  const moved = { ...f, section: sec }
  if (!sec) delete moved.section
  return { ...def, fields: [...rest.slice(0, at), moved, ...rest.slice(at)] }
}

/** Does any saved record hold a value for this field? Then removing it would lose data, so it is hidden instead. */
export function hasData(fieldKey: string, entries: { activityId: string; values: Record<string, any> }[], activityId: string): boolean {
  return entries.some((e) => e.activityId === activityId && e.values && e.values[fieldKey] !== undefined && e.values[fieldKey] !== '' && !(Array.isArray(e.values[fieldKey]) && !e.values[fieldKey].length))
}

/** Rules, fields and conditions that read the field: what would break if it went. */
export function usedBy(def: ActivityDefinition, key: string): string[] {
  const out: string[] = []
  const txt = (v: unknown) => JSON.stringify(v ?? null)
  for (const f of def.fields) {
    if (f.key === key) continue
    if ((f.rules ?? []).some((r) => txt(r.when).includes(`"key":"${key}"`))) out.push(`a rule on “${f.label}”`)
    if (f.calc && txt(f.calc).includes(`"${key}"`)) out.push(`the calculation of “${f.label}”`)
  }
  for (const c of [def.sendBackWhen?.when, def.deviation?.when, def.approveWhen, def.lockWhen, ...def.flow.steps.map((s) => s.skipWhen)]) if (c && txt(c).includes(`"key":"${key}"`)) { out.push('a workflow rule'); break }
  return [...new Set(out)]
}

// ── Reviewer of a table's rows ───────────────────────────────────────────────────────────────────────────────────

/**
 * "A role approves each row": adds the reviewer's Accept / Reject column and remark to the table and sets its review chain.
 * A rejected row goes back to the Vendor by default (change it in the If–Then list).
 */
export function addRowReviewer(def: ActivityDefinition, tableKey: string, role: PersonaId): ActivityDefinition {
  const t = def.fields.find((f) => f.key === tableKey)
  if (!t || t.type !== 'table') return def
  const stages = t.rowReview?.stages ?? []
  if (stages.some((s) => s.role === role)) return def
  const n = stages.length
  const pre = n ? `review${n + 1}_` : 'review_'
  const taken = (t.columns ?? []).map((c) => c.key)
  const dKey = taken.includes(`${pre}decision`) ? `${pre}decision_${n + 1}` : `${pre}decision`
  const rKey = taken.includes(`${pre}remark`) ? `${pre}remark_${n + 1}` : `${pre}remark`
  const who = roleLabel(role)
  const decision: TableColumn = { key: dKey, label: `${who} decision`, type: 'dropdown', options: ['Accept', 'Reject'], enteredBy: role, choiceButtons: true, hiddenFromVendor: false }
  const remark: TableColumn = { key: rKey, label: `${who} remark`, type: 'longText', enteredBy: role, showWhen: { column: dKey, equals: ['Reject'] }, requiredWhen: { column: dKey, equals: ['Reject'] } }
  const stage = { role, decisionColumn: dKey, acceptValue: 'Accept', rejectValue: 'Reject', columns: [dKey, rKey], commentColumn: rKey, rejectTo: [{ label: 'Vendor', to: 'Vendor' as const }] }
  return {
    ...def,
    fields: def.fields.map((f) => (f.key === tableKey ? { ...f, columns: [...(f.columns ?? []), decision, remark], rowReview: { ...(f.rowReview ?? {}), stages: [...stages, stage] } } : f))
  }
}

/**
 * A review step that uses columns the table already has (no new columns): the role's choice column is the decision
 * (its first two choices accept and reject), its other columns are the ones it fills. Rejected rows go nowhere until a
 * destination is added.
 */
export function addReviewStep(def: ActivityDefinition, tableKey: string, role: PersonaId): ActivityDefinition {
  const t = def.fields.find((f) => f.key === tableKey)
  if (!t || t.type !== 'table') return def
  const stages = t.rowReview?.stages ?? []
  if (stages.some((s) => s.role === role)) return def
  const mine = (t.columns ?? []).filter((c) => c.enteredBy === role)
  const decision = mine.find((c) => c.type === 'dropdown' && (c.options?.length ?? 0) >= 2)
  const stage = {
    role, decisionColumn: decision?.key ?? '', acceptValue: decision?.options?.[0] ?? 'Accept', rejectValue: decision?.options?.[1] ?? 'Reject',
    columns: mine.filter((c) => c !== decision).map((c) => c.key), rejectTo: [] as RowReviewRoute[]
  }
  return { ...def, fields: def.fields.map((f) => (f.key === tableKey ? { ...f, rowReview: { ...(f.rowReview ?? {}), stages: [...stages, stage] } } : f)) }
}

export function removeRowReviewer(def: ActivityDefinition, tableKey: string, role: PersonaId): ActivityDefinition {
  return {
    ...def,
    fields: def.fields.map((f) => {
      if (f.key !== tableKey || !f.rowReview) return f
      const st = f.rowReview.stages.find((s) => s.role === role)
      if (!st) return f
      const drop = new Set(st.columns)
      const stages = f.rowReview.stages.filter((s) => s !== st)
      return { ...f, columns: (f.columns ?? []).filter((c) => !drop.has(c.key)), rowReview: stages.length ? { ...f.rowReview, stages } : undefined }
    })
  }
}

// ── Rounds and carry-forward ─────────────────────────────────────────────────────────────────────────────────────

export interface RoundsSetup {
  /** The table of rounds (created when absent). */
  hostLabel: string
  hostKey?: string
  /** The table of items carried between rounds. */
  itemsKey: string
  /** The result a round ends with when another is needed, e.g. NG. */
  resultColumn?: string
  resultOptions?: string[]
  repeatValue: string
  /** Which items are still open (a row condition). Default: Status is not Closed (a Status column is added when absent). */
  openWhen?: ConditionNode
}

/**
 * "Run in rounds": a table whose every row is one round (e.g. an inspection), a hidden "current round" counter, a Round
 * column on the items table, and the rule that starts the next round when `repeatValue` was the last result and carries
 * the items still open into it. Existing parts are reused when present.
 */
export function setupRounds(def: ActivityDefinition, s: RoundsSetup): { def: ActivityDefinition; hostKey: string; error?: string } {
  const items = def.fields.find((f) => f.key === s.itemsKey)
  if (!items || items.type !== 'table') return { def, hostKey: '', error: 'Pick the table whose open rows are carried forward.' }
  const owner = defaultRole(def)
  let out = def
  let host = s.hostKey ? out.fields.find((f) => f.key === s.hostKey) : undefined
  if (!host) {
    const key = uniqueKey(out, s.hostLabel)
    const resKey = uniqueKey(out, 'Result', [key])
    host = {
      key, label: s.hostLabel, type: 'table', mandatory: false, enteredBy: owner, source: 'manual', validatedBy: null, showOnDashboard: false, kpiRole: null, rowNoun: 'round', logRows: true,
      columns: [
        { key: resKey, label: 'Result', type: 'dropdown', options: s.resultOptions ?? ['OK', 'NG'], enteredBy: owner, required: true },
        { key: uniqueKey(out, 'Date', [key, resKey]), label: 'Date', type: 'date', enteredBy: owner }
      ]
    }
    out = { ...out, fields: [...out.fields, host] }
  }
  const resultCol = s.resultColumn ?? host.columns?.find((c) => c.type === 'dropdown')?.key
  if (!resultCol) return { def, hostKey: host.key, error: 'The table of rounds needs a result column (a dropdown).' }

  const hiddenCalc = (key: string, label: string, calc: CalcSpec): FieldDefinition => ({ key, label, type: 'number', mandatory: false, enteredBy: 'System', source: 'calculated', validatedBy: null, showOnDashboard: false, kpiRole: null, hiddenFromForm: false, dataOnly: true, calc })
  const countKey = `${host.key}_count`
  if (!out.fields.some((f) => f.key === countKey)) out = { ...out, fields: [...out.fields, hiddenCalc(countKey, `${host.label} (count)`, { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: host.key }] } })] }
  const roundKey = `${host.key}_current`
  if (!out.fields.some((f) => f.key === roundKey)) {
    out = { ...out, fields: [...out.fields, hiddenCalc(roundKey, 'Current round', { rules: [{ when: cond(F(countKey), '>', K(0)), value: { kind: 'operand', operand: F(countKey) } }], else: { kind: 'const', value: 1 } })] }
  }

  // The items table: a Round column (filled by the system), the carried-from column, and a Status column.
  const cols = [...(items.columns ?? [])]
  const add = (c: TableColumn) => { if (!cols.some((x) => x.key === c.key)) cols.push(c) }
  add({ key: 'round', label: 'Round', type: 'number', enteredBy: 'System', autoFill: { from: 'field', key: roundKey } })
  add({ key: 'carried', label: 'Carried from round', type: 'number', enteredBy: 'System', visibleTo: ['System'] })
  let openWhen = s.openWhen
  if (!openWhen) {
    let st = cols.find((c) => c.key === 'status')
    if (!st) { st = { key: 'status', label: 'Status', type: 'dropdown', options: ['Open', 'Closed'], enteredBy: 'PIC' }; cols.push(st) }
    openWhen = cond(F(st.key), '!=', K('Closed'))
  }
  const keep = cols.filter((c) => c.enteredBy !== 'System' && !c.calc && !c.autoFill && !c.stampDateWhen && !(items.rowReview?.stages ?? []).some((st) => st.columns.includes(c.key)) && c.key !== 'status').map((c) => c.key)
  out = {
    ...out,
    fields: out.fields.map((f) => {
      if (f.key === items.key) return { ...f, columns: cols }
      if (f.key === host!.key) {
        return { ...f, lockEarlierRows: true, nextRow: { when: cond(F(`${host!.key}.${resultCol}`), '=', K(s.repeatValue)), carry: { table: items.key, roundColumn: 'round', when: openWhen, keep, fromColumn: 'carried' } } }
      }
      return f
    })
  }
  return { def: out, hostKey: host.key }
}
