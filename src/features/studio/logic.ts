/**
 * Activity Configuration Studio: the business logic of an activity as plain-language If–Then statements.
 *
 * There is NO second rule store. A statement is a *reading* of settings the activity already has (field rules, the
 * send-back and deviation triggers, step skipping, next-round carry-forward, row-review routes, approval gate, form
 * lock), and every edit is written straight back to those same settings. The visual workflow and the statement
 * list are both computed from the one ActivityDefinition, so they cannot disagree.
 */
import type { ActivityDefinition, ConditionNode, Condition, FieldDefinition, FieldRule, Operand, TableColumn } from '../../domain'
import { conditionUnset, isGroupNode } from '../../engine/rules'
import { conditionWords, names } from './words'
import type { WordCtx } from './words'
import { PERSONAS } from '../../store/personaStore'
import type { PersonaId } from '../../store/personaStore'

// ── Statement model ──────────────────────────────────────────────────────────────────────────────────────────────

export type FieldAction = 'show' | 'hide' | 'require' | 'optional' | 'lock' | 'unlock'
export type Target = { kind: 'field'; key: string } | { kind: 'section'; name: string }

export interface CarryConfig {
  /** The table whose open rows are carried (e.g. NG points). */
  table: string
  /** The column of that table holding the round a row belongs to. */
  roundColumn: string
  /** Which rows are carried (a row condition); absent = every row. */
  when?: ConditionNode
  /** The columns copied into the next round. */
  keep: string[]
  /** The column of the carried copy that says which round it came from. */
  fromColumn?: string
}

/** The carry-forward a table gets when it is picked: its round column, the cells people fill in, and its “carried” column. */
export function newCarry(t: FieldDefinition): CarryConfig {
  const cols = t.columns ?? []
  return { table: t.key, roundColumn: cols.find((c) => c.key === 'round')?.key ?? cols.find((c) => c.type === 'number')?.key ?? '', keep: cols.filter((c) => c.enteredBy !== 'System' && !c.autoFill).map((c) => c.key), fromColumn: cols.find((c) => c.key === 'carried')?.key }
}

export type Then =
  | { type: 'field'; action: FieldAction; target: Target; message?: string }
  | { type: 'sendBack'; comment: string }
  | { type: 'deviation' }
  | { type: 'allowApproval'; hint?: string }
  | { type: 'skipStep'; step: number }
  | { type: 'nextRound'; host: string; sendBack?: string; carry?: CarryConfig }
  | { type: 'lockForm' }
  | { type: 'reject'; table: string; stage: number; routeIndex: number }

export interface Statement {
  id: string
  /** The "IF" part. null for statements that react to a person's decision rather than to values (reject routes). */
  when: ConditionNode | null
  then: Then
}

export type StatementKind = Then['type']

export const FIELD_ACTION_LABEL: Record<FieldAction, string> = {
  show: 'Show', hide: 'Hide', require: 'Make required', optional: 'Make optional', lock: 'Make read-only', unlock: 'Allow editing'
}
const RULE_ACTION: Record<FieldAction, FieldRule['action']> = {
  show: 'show', hide: 'hide', require: 'makeMandatory', optional: 'makeOptional', lock: 'makeReadOnly', unlock: 'makeEditable'
}
const FROM_RULE_ACTION: Record<FieldRule['action'], FieldAction> = {
  show: 'show', hide: 'hide', makeMandatory: 'require', makeOptional: 'optional', makeReadOnly: 'lock', makeEditable: 'unlock'
}
const OPPOSITE: Partial<Record<FieldAction, FieldAction>> = { show: 'hide', hide: 'show', require: 'optional', optional: 'require', lock: 'unlock', unlock: 'lock' }

export const KIND_LABEL: Record<StatementKind, string> = {
  field: 'Form rule', sendBack: 'Send back', deviation: 'Deviation', allowApproval: 'Approval gate', skipStep: 'Skip a step',
  nextRound: 'Next round', lockForm: 'Lock form', reject: 'Rejection route'
}

export const roleLabel = (id: string): string => PERSONAS.find((p) => p.id === id)?.label ?? id
export const roleColour = (id: string): string => PERSONAS.find((p) => p.id === id)?.hex ?? '#98a2b3'

const json = (v: unknown) => JSON.stringify(v ?? null)
const same = (a: unknown, b: unknown) => json(a) === json(b)

// ── Names ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** key → readable name for fields, table columns ("table.column") and bare column keys. */
export function labelResolver(def: Pick<ActivityDefinition, 'fields'>): (key: string) => string {
  const m = new Map<string, string>()
  for (const f of def.fields) {
    m.set(f.key, f.label || f.key)
    for (const c of f.columns ?? []) {
      m.set(`${f.key}.${c.key}`, `${f.label || f.key} → ${c.label || c.key}`)
    }
  }
  for (const f of def.fields) for (const c of f.columns ?? []) if (!m.has(c.key)) m.set(c.key, c.label || c.key)
  return (k) => m.get(k) ?? k.replace(/^@/, '')
}

/** The step's name, "Step 2" when it has none. */
export const stepName = (def: Pick<ActivityDefinition, 'flow'>, i: number): string => def.flow.steps[i]?.label?.trim() || `Step ${i + 1}`

/** A condition in plain words (shared with the parser, see words.ts). */
export function describeWhen(node: ConditionNode | null | undefined, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx = {}): string {
  return conditionWords(node, def, ctx)
}

export function describeTarget(t: Target, def: Pick<ActivityDefinition, 'fields'>): string {
  return t.kind === 'section' ? `the section “${t.name}”` : `“${names(def).field(t.key)}”`
}

export function describeThen(then: Then, def: ActivityDefinition): string {
  switch (then.type) {
    case 'field': {
      const t = describeTarget(then.target, def)
      switch (then.action) {
        case 'show': return `show ${t}`
        case 'hide': return `hide ${t}`
        case 'require': return `make ${t} required`
        case 'optional': return `make ${t} optional`
        case 'lock': return `make ${t} read-only${then.message ? ` with the message “${then.message}”` : ''}`
        case 'unlock': return `allow ${t} to be edited`
      }
      return ''
    }
    case 'sendBack': return `send the form back to the Vendor${then.comment ? ` with the message “${then.comment}”` : ''}`
    case 'deviation': return 'start the Deviation process'
    case 'allowApproval': return 'allow Approve'
    case 'skipStep': return `skip the step “${stepName(def, then.step)}”`
    case 'nextRound': {
      const n = names(def)
      const carry = then.carry ? ` and carry the open rows of “${n.field(then.carry.table)}” forward` : ''
      return `start the next round in “${n.field(then.host)}”${carry}`
    }
    case 'lockForm': return 'lock the whole form'
    case 'reject': {
      const f = def.fields.find((x) => x.key === then.table)
      const st = f?.rowReview?.stages[then.stage]
      const r = st?.rejectTo[then.routeIndex]
      const to = !r ? '…' : r.to === 'Close' ? 'close it' : `send it back to ${roleLabel(r.to)}`
      return to
    }
  }
}

/** The whole statement as one sentence. */
export function sentence(s: Statement, def: ActivityDefinition): { ifText: string; thenText: string } {
  if (s.then.type === 'reject') {
    const t = s.then
    const table = def.fields.find((x) => x.key === t.table)
    const stage = table?.rowReview?.stages[t.stage]
    return { ifText: `${roleLabel(stage?.role ?? 'PIC')} rejects a row of “${table?.label ?? t.table}”`, thenText: describeThen(s.then, def) }
  }
  return { ifText: describeWhen(s.when, def), thenText: describeThen(s.then, def) }
}

// ── Reading statements out of the activity ───────────────────────────────────────────────────────────────────────

function sectionsOf(fields: FieldDefinition[]): Map<string, string[]> {
  const m = new Map<string, string[]>()
  for (const f of fields) if (f.section) m.set(f.section, [...(m.get(f.section) ?? []), f.key])
  return m
}

export function readStatements(def: ActivityDefinition): Statement[] {
  const out: Statement[] = []
  const seen = new Map<string, number>()
  const push = (when: ConditionNode | null, then: Then) => {
    const base = `s_${hash(json([when, then]))}`
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    out.push({ id: n ? `${base}_${n}` : base, when, then })
  }

  // 1. Field rules, grouped: the same rule on every field of a section reads as one rule on the section.
  const groups = new Map<string, { action: FieldAction; when: ConditionNode; message?: string; keys: string[] }>()
  for (const f of def.fields) {
    for (const r of f.rules ?? []) {
      const k = json([r.action, r.when, r.message ?? ''])
      const g = groups.get(k) ?? { action: FROM_RULE_ACTION[r.action], when: r.when, message: r.message, keys: [] }
      g.keys.push(f.key)
      groups.set(k, g)
    }
  }
  const secs = sectionsOf(def.fields)
  for (const g of groups.values()) {
    let keys = g.keys
    for (const [name, members] of secs) {
      if (members.length >= 2 && members.every((m) => keys.includes(m))) {
        push(g.when, { type: 'field', action: g.action, target: { kind: 'section', name }, ...(g.message ? { message: g.message } : {}) })
        keys = keys.filter((k) => !members.includes(k))
      }
    }
    for (const key of keys) push(g.when, { type: 'field', action: g.action, target: { kind: 'field', key }, ...(g.message ? { message: g.message } : {}) })
  }

  // 2. Whole-activity triggers.
  if (def.sendBackWhen) push(def.sendBackWhen.when, { type: 'sendBack', comment: def.sendBackWhen.comment })
  if (def.deviation) push(def.deviation.when, { type: 'deviation' })
  if (def.approveWhen) push(def.approveWhen, { type: 'allowApproval', hint: def.approveHint })
  if (def.lockWhen) push(def.lockWhen, { type: 'lockForm' })

  // 3. Step skipping.
  def.flow.steps.forEach((st, i) => { if (st.skipWhen) push(st.skipWhen, { type: 'skipStep', step: i }) })

  // 4. Rounds and carry-forward, and what a reviewer's rejection does.
  for (const f of def.fields) {
    if (f.nextRow) {
      const c = f.nextRow.carry
      push(f.nextRow.when, {
        type: 'nextRound', host: f.key, ...(f.nextRow.sendBack ? { sendBack: f.nextRow.sendBack } : {}),
        ...(c ? { carry: { table: c.table, roundColumn: c.roundColumn, when: c.when, keep: c.keep, fromColumn: c.fromColumn } } : {})
      })
    }
    f.rowReview?.stages.forEach((st, si) => st.rejectTo.forEach((_, ri) => push(null, { type: 'reject', table: f.key, stage: si, routeIndex: ri })))
  }
  return out
}

function hash(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

// ── Writing a statement back ─────────────────────────────────────────────────────────────────────────────────────

export interface Applied { def: ActivityDefinition; note?: string; error?: string }

const orMerge = (a: ConditionNode, b: ConditionNode): ConditionNode => {
  const items = [...(isGroupNode(a) && a.op === 'OR' ? a.items : [a]), ...(isGroupNode(b) && b.op === 'OR' ? b.items : [b])]
  return { op: 'OR', items }
}
const andMerge = (a: ConditionNode, b: ConditionNode): ConditionNode => {
  const items = [...(isGroupNode(a) && a.op === 'AND' ? a.items : [a]), ...(isGroupNode(b) && b.op === 'AND' ? b.items : [b])]
  return { op: 'AND', items }
}

export const emptyCondition = (): ConditionNode => ({ op: 'AND', items: [] })

/**
 * The table's "start the next round" setting with the statement's changes, keeping every other round setting it has
 * (withdrawing an untouched round, late-joining items, synced copies, dates from the round's items …).
 */
export function mergeNextRow(old: FieldDefinition['nextRow'], then: Extract<Then, { type: 'nextRound' }>, when: ConditionNode): NonNullable<FieldDefinition['nextRow']> {
  const out: NonNullable<FieldDefinition['nextRow']> = { ...(old ?? {}), when }
  if (then.sendBack !== undefined) out.sendBack = then.sendBack
  if (!then.carry) { delete out.carry; return out }
  const prev = old?.carry && old.carry.table === then.carry.table ? old.carry : undefined
  const carry: NonNullable<NonNullable<FieldDefinition['nextRow']>['carry']> = { ...(prev ?? {}), table: then.carry.table, roundColumn: then.carry.roundColumn, keep: then.carry.keep }
  if (then.carry.when) carry.when = then.carry.when; else delete carry.when
  if (then.carry.fromColumn) carry.fromColumn = then.carry.fromColumn
  out.carry = carry
  return out
}

function targetKeys(def: ActivityDefinition, t: Target): string[] {
  return t.kind === 'field' ? def.fields.filter((f) => f.key === t.key).map((f) => f.key) : def.fields.filter((f) => f.section === t.name).map((f) => f.key)
}

/** Adds the statement's settings to the activity (merging with an existing one where the activity allows only one). */
export function addStatement(def: ActivityDefinition, s: Pick<Statement, 'when' | 'then'>): Applied {
  const when = s.when ?? emptyCondition()
  const then = s.then
  switch (then.type) {
    case 'field': {
      const keys = targetKeys(def, then.target)
      if (!keys.length) return { def, error: 'Pick a field or section that exists on the form.' }
      const rule: FieldRule = { when, action: RULE_ACTION[then.action], ...(then.message ? { message: then.message } : {}) }
      return { def: { ...def, fields: def.fields.map((f) => (keys.includes(f.key) ? { ...f, rules: [...(f.rules ?? []), rule] } : f)) } }
    }
    case 'sendBack': {
      const cur = def.sendBackWhen
      if (!cur) return { def: { ...def, sendBackWhen: { when, comment: then.comment || 'Please correct and resubmit.' } } }
      return { def: { ...def, sendBackWhen: { when: orMerge(cur.when, when), comment: cur.comment } }, note: 'An activity has one send-back-to-Vendor condition, so this was added to it with “or”.' }
    }
    case 'deviation': {
      const base = ensureDeviationFields(def)
      const cur = base.deviation
      if (cur) return { def: { ...base, deviation: { ...cur, when: orMerge(cur.when, when) } }, note: 'An activity has one Deviation trigger, so this was added to it with “or”.' }
      return {
        def: {
          ...base,
          deviation: {
            when, title: 'Deviation required', message: 'A deviation is needed. Was one raised? Enter its E-Doc number and the approval status.',
            raisedField: DEVIATION_KEYS.raised, edocField: DEVIATION_KEYS.edoc, statusField: DEVIATION_KEYS.status, enteredBy: 'PIC', fetchStatus: false, manualStatus: true, approvalChain: false
          }
        }
      }
    }
    case 'allowApproval': {
      const cur = def.approveWhen
      return { def: { ...def, approveWhen: cur ? andMerge(cur, when) : when, approveHint: then.hint ?? def.approveHint }, ...(cur ? { note: 'Approve now needs both conditions (“and”).' } : {}) }
    }
    case 'lockForm': {
      const cur = def.lockWhen
      return { def: { ...def, lockWhen: cur ? orMerge(cur, when) : when } }
    }
    case 'skipStep': {
      const st = def.flow.steps[then.step]
      if (!st) return { def, error: 'Pick a step that exists.' }
      if (then.step === 0) return { def, error: 'The first step cannot be skipped.' }
      const steps = def.flow.steps.map((x, i) => (i === then.step ? { ...x, skipWhen: x.skipWhen ? orMerge(x.skipWhen, when) : when } : x))
      return { def: { ...def, flow: { steps } } }
    }
    case 'nextRound': {
      const host = def.fields.find((f) => f.key === then.host)
      if (!host) return { def, error: 'Pick the table that holds the rounds.' }
      const nextRow = mergeNextRow(host.nextRow, then, when)
      return { def: { ...def, fields: def.fields.map((f) => (f.key === then.host ? { ...f, nextRow } : f)) }, ...(host.nextRow ? { note: 'This table already had a next-round rule; it was updated (its other round settings are kept).' } : {}) }
    }
    case 'reject': {
      const f = def.fields.find((x) => x.key === then.table)
      if (!f?.rowReview?.stages[then.stage]) return { def, error: 'That table has no reviewer yet. Add one in the table settings.' }
      return { def }
    }
  }
}

/** Removes the settings a statement stands for. */
export function removeStatement(def: ActivityDefinition, s: Statement): ActivityDefinition {
  const then = s.then
  switch (then.type) {
    case 'field': {
      const keys = targetKeys(def, then.target)
      const ra = RULE_ACTION[then.action]
      return {
        ...def,
        fields: def.fields.map((f) => {
          if (!keys.includes(f.key) || !f.rules) return f
          let dropped = false
          const rules = f.rules.filter((r) => {
            if (!dropped && r.action === ra && same(r.when, s.when) && (r.message ?? '') === (then.message ?? '')) { dropped = true; return false }
            return true
          })
          return { ...f, rules: rules.length ? rules : undefined }
        })
      }
    }
    case 'sendBack': return { ...def, sendBackWhen: undefined }
    case 'deviation': return { ...def, deviation: undefined }
    case 'allowApproval': return { ...def, approveWhen: undefined, approveHint: undefined }
    case 'lockForm': return { ...def, lockWhen: undefined }
    case 'skipStep': return { ...def, flow: { steps: def.flow.steps.map((x, i) => (i === then.step ? { ...x, skipWhen: undefined } : x)) } }
    case 'nextRound': return { ...def, fields: def.fields.map((f) => (f.key === then.host ? { ...f, nextRow: undefined } : f)) }
    case 'reject': return {
      ...def,
      fields: def.fields.map((f) => {
        if (f.key !== then.table || !f.rowReview) return f
        const stages = f.rowReview.stages.map((st, si) => (si === then.stage ? { ...st, rejectTo: st.rejectTo.filter((_, ri) => ri !== then.routeIndex) } : st))
        return { ...f, rowReview: { ...f.rowReview, stages } }
      })
    }
  }
}

/** Replaces one statement by an edited version. The old settings are removed first, then the new ones written. */
export function replaceStatement(def: ActivityDefinition, old: Statement, next: Pick<Statement, 'when' | 'then'>): Applied {
  // Reject routes are changed in place (they have no condition).
  if (old.then.type === 'reject' || next.then.type === 'reject') return { def }
  const when = next.when ?? emptyCondition()
  const o = old.then, n = next.then
  // In place where possible: the rule keeps its position (with several rules on a field the order counts) and every
  // other setting next to it stays as it is.
  if (o.type === 'field' && n.type === 'field' && same(o.target, n.target)) {
    const keys = targetKeys(def, o.target)
    const ra = RULE_ACTION[o.action]
    const rule: FieldRule = { when, action: RULE_ACTION[n.action], ...(n.message ? { message: n.message } : {}) }
    return {
      def: {
        ...def,
        fields: def.fields.map((f) => {
          if (!keys.includes(f.key)) return f
          const rules = [...(f.rules ?? [])]
          const i = rules.findIndex((r) => r.action === ra && same(r.when, old.when) && (r.message ?? '') === (o.message ?? ''))
          if (i >= 0) rules[i] = rule; else rules.push(rule)
          return { ...f, rules }
        })
      }
    }
  }
  if (o.type === 'sendBack' && n.type === 'sendBack' && def.sendBackWhen) return { def: { ...def, sendBackWhen: { ...def.sendBackWhen, when, comment: n.comment } } }
  if (o.type === 'deviation' && n.type === 'deviation' && def.deviation) return { def: { ...def, deviation: { ...def.deviation, when } } }
  if (o.type === 'allowApproval' && n.type === 'allowApproval') return { def: { ...def, approveWhen: when } }
  if (o.type === 'lockForm' && n.type === 'lockForm') return { def: { ...def, lockWhen: when } }
  if (o.type === 'skipStep' && n.type === 'skipStep' && o.step === n.step) return { def: { ...def, flow: { steps: def.flow.steps.map((x, i) => (i === n.step ? { ...x, skipWhen: when } : x)) } } }
  if (o.type === 'nextRound' && n.type === 'nextRound' && o.host === n.host) {
    return { def: { ...def, fields: def.fields.map((f) => (f.key === n.host ? { ...f, nextRow: mergeNextRow(f.nextRow, n, when) } : f)) } }
  }
  const removed = removeStatement(def, old)
  const res = addStatement(removed, next)
  return res.error ? { def, error: res.error } : res
}

/** Sets where a rejection of a reviewed row goes. */
export function setRejectRoute(def: ActivityDefinition, table: string, stage: number, routeIndex: number, to: 'Close' | 'Vendor' | PersonaId): ActivityDefinition {
  return {
    ...def,
    fields: def.fields.map((f) => {
      if (f.key !== table || !f.rowReview) return f
      const stages = f.rowReview.stages.map((st, si) => (si !== stage ? st : { ...st, rejectTo: st.rejectTo.map((r, ri) => (ri === routeIndex ? { ...r, to, label: to === 'Close' ? 'Close' : roleLabel(to) } : r)) }))
      return { ...f, rowReview: { ...f.rowReview, stages } }
    })
  }
}

// ── Deviation support fields ─────────────────────────────────────────────────────────────────────────────────────

/** The deviation fields' labels; their keys are made from the labels, as for any field added in the Studio. */
const DEVIATION_LABELS = { raised: 'Deviation raised', edoc: 'E-Doc number', status: 'Deviation approval status' }
const keyFromLabel = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
export const DEVIATION_KEYS = { raised: keyFromLabel(DEVIATION_LABELS.raised), edoc: keyFromLabel(DEVIATION_LABELS.edoc), status: keyFromLabel(DEVIATION_LABELS.status) }

/** The three fields the Deviation process writes to (added once, the first time a deviation rule is made). */
export function ensureDeviationFields(def: ActivityDefinition): ActivityDefinition {
  const has = (k: string) => def.fields.some((f) => f.key === k)
  const base = { mandatory: false, enteredBy: 'PIC' as const, source: 'manual' as const, validatedBy: null, showOnDashboard: false, kpiRole: null, section: 'Deviation' }
  const add: FieldDefinition[] = []
  if (!has(DEVIATION_KEYS.raised)) add.push({ ...base, key: DEVIATION_KEYS.raised, label: DEVIATION_LABELS.raised, type: 'dropdown', options: ['Yes', 'No', 'Not applicable'], visibleToVendor: false })
  if (!has(DEVIATION_KEYS.edoc)) add.push({ ...base, key: DEVIATION_KEYS.edoc, label: DEVIATION_LABELS.edoc, type: 'text', searchable: true })
  if (!has(DEVIATION_KEYS.status)) add.push({ ...base, key: DEVIATION_KEYS.status, label: DEVIATION_LABELS.status, type: 'dropdown', options: ['Approved', 'Pending', 'Rejected'] })
  return add.length ? { ...def, fields: [...def.fields, ...add] } : def
}

// ── Building conditions (used by the editor, the sentence box and the assistant) ─────────────────────────────────────

export const K = (value: string | number | boolean): Operand => ({ kind: 'const', value })
export const F = (key: string): Operand => ({ kind: 'field', key })
export const cond = (left: Operand, op: Condition['op'], right?: Operand, extra?: Partial<Condition>): Condition => ({ left, op, ...(right ? { right } : {}), ...extra })
export const allOf = (...items: ConditionNode[]): ConditionNode => (items.length === 1 ? items[0] : { op: 'AND', items })

/** The fields a condition can read, for the pickers: plain fields, and the columns of each table ("any row"). */
export interface Readable { id: string; label: string; group: string; operand: Operand; anyRowOf?: string; field?: FieldDefinition; column?: TableColumn; special?: 'rowsExist' | 'latestDate' | 'today' | 'mrd' }

/**
 * What a condition can read, grouped for the picker: the form's fields (by section), the values the system works out
 * (calculated helpers, also hidden ones), the table rows ("any row", "the latest row", "has an entry") and dates.
 * `rowOf`: a row rule of that table, whose own cells come first ("this row").
 */
export function readables(def: Pick<ActivityDefinition, 'fields'>, opts: { rowOf?: string; hostRowOf?: string } = {}): Readable[] {
  const out: Readable[] = []
  const n = names(def)
  const t = opts.rowOf ? def.fields.find((x) => x.key === opts.rowOf) : undefined
  for (const c of t?.columns ?? []) out.push({ id: `c:${t!.key}:${c.key}`, label: n.column(t!.key, c.key), group: `This row of “${n.field(t!.key)}”`, operand: F(c.key), column: c })
  // A column's calculation over another table's rows: those rows also see the cells of the row being worked out
  // (e.g. count the points whose category is this row's category). A cell the counted rows have themselves is theirs.
  const host = opts.hostRowOf && opts.hostRowOf !== opts.rowOf ? def.fields.find((x) => x.key === opts.hostRowOf) : undefined
  for (const c of host?.columns ?? []) {
    if (t?.columns?.some((x) => x.key === c.key)) continue
    out.push({ id: `h:${host!.key}:${c.key}`, label: n.column(host!.key, c.key), group: `The row being worked out, of “${n.field(host!.key)}”`, operand: F(c.key), column: c })
  }
  for (const f of def.fields) {
    if (f.type === 'table' || f.type === 'pivotSummary' || f.type === 'comparison' || f.type === 'button') continue
    const system = f.source === 'calculated' || f.enteredBy === 'System'
    out.push({ id: `f:${f.key}`, label: n.field(f.key), group: system ? 'Worked out by the system' : f.section || 'Form', operand: F(f.key), field: f })
  }
  const withDates = def.fields.some((f) => f.type === 'date' || (f.columns ?? []).some((c) => c.type === 'date'))
  if (withDates) out.push({ id: 'special:latestDate', label: 'The latest date entered on the form', group: 'Dates', operand: { kind: 'latestDate' }, special: 'latestDate' })
  // Today and the part's MRD can be checked too (“Today is later than the target date”, “the MRD is blank”)
  if (withDates) out.push({ id: 'special:today', label: 'Today', group: 'Dates', operand: { kind: 'today' }, special: 'today' }, { id: 'special:mrd', label: 'The MRD', group: 'Dates', operand: { kind: 'mrd' }, special: 'mrd' })
  for (const t of def.fields.filter((x) => x.type === 'table' && (x.columns ?? []).length && x.key !== opts.rowOf)) {
    const tn = n.field(t.key)
    out.push({ id: `rows:${t.key}`, label: `“${tn}” has at least one entry`, group: `Table “${tn}”`, operand: F(t.columns![0].key), anyRowOf: t.key, special: 'rowsExist' })
    for (const c of t.columns!) {
      out.push({ id: `c:${t.key}:${c.key}`, label: `Any row: ${n.column(t.key, c.key)}`, group: `Table “${tn}”`, operand: F(c.key), anyRowOf: t.key, column: c })
      out.push({ id: `latest:${t.key}:${c.key}`, label: `Latest row: ${n.column(t.key, c.key)}`, group: `Table “${tn}”`, operand: F(`${t.key}.${c.key}`), column: c })
    }
  }
  return out
}

/** Which readable a single condition is about. */
export function readableOf(c: Condition, list: Readable[]): Readable | undefined {
  if (c.left.kind === 'latestDate') return list.find((r) => r.special === 'latestDate')
  if (c.left.kind === 'today' || c.left.kind === 'mrd') return list.find((r) => r.special === c.left.kind)
  if (c.left.kind !== 'field') return undefined
  const key = c.left.key
  if (c.anyRowOf) {
    const exists = c.op === 'filled' ? list.find((r) => r.special === 'rowsExist' && r.anyRowOf === c.anyRowOf && r.operand.kind === 'field' && r.operand.key === key) : undefined
    return exists ?? list.find((r) => r.anyRowOf === c.anyRowOf && !r.special && r.operand.kind === 'field' && r.operand.key === key)
  }
  return list.find((r) => !r.anyRowOf && !r.special && r.operand.kind === 'field' && r.operand.key === key)
}

/** A readable whose value is one of a fixed list (so the editor can offer the choices). */
export function optionsOf(r: Readable | undefined): string[] | undefined {
  if (!r) return undefined
  const o = r.column?.options ?? r.field?.options
  if (o?.length) return o
  // The form stores a Yes / No answer as Y / N.
  if (r.field?.type === 'yesNo') return ['Y', 'N']
  return undefined
}

// ── Checking the logic ───────────────────────────────────────────────────────────────────────────────────────────

export interface LogicIssue {
  severity: 'error' | 'warning'
  message: string
  /** The statement it is about, and the workflow step, so both views can point at it. */
  statementId?: string
  step?: number
  fieldKey?: string
}

function condKeys(n: ConditionNode | null | undefined, acc: { key: string; anyRowOf?: string }[] = []) {
  if (!n) return acc
  if (isGroupNode(n)) { n.items.forEach((i) => condKeys(i, acc)); return acc }
  for (const o of [n.left, n.right]) {
    if (o?.kind === 'field') acc.push({ key: o.key, anyRowOf: n.anyRowOf })
    if (o?.kind === 'offset' && o.base.kind === 'field') acc.push({ key: o.base.key, anyRowOf: n.anyRowOf })
  }
  return acc
}

/** Missing, conflicting and incomplete logic, in plain words. */
export function checkLogic(def: ActivityDefinition): LogicIssue[] {
  const issues: LogicIssue[] = []
  const stmts = readStatements(def)
  const keys = new Set(def.fields.map((f) => f.key))
  const columnKeys = new Set(def.fields.flatMap((f) => (f.columns ?? []).map((c) => c.key)))
  const text = (s: Statement) => { const x = sentence(s, def); return `IF ${x.ifText}, THEN ${x.thenText}` }

  for (const s of stmts) {
    if (s.then.type !== 'reject') {
      if (conditionUnset(s.when ?? undefined)) {
        issues.push({ severity: 'error', statementId: s.id, message: `A rule has no condition yet: “${text(s)}”. Say when it applies.` })
      } else {
        for (const k of condKeys(s.when)) {
          const ok = k.anyRowOf ? (def.fields.find((f) => f.key === k.anyRowOf)?.columns ?? []).some((c) => c.key === k.key) : keys.has(k.key) || k.key.includes('.') || k.key.startsWith('@')
          if (!ok && !columnKeys.has(k.key)) issues.push({ severity: 'error', statementId: s.id, message: `A condition refers to “${k.key}”, which is no longer on the form: “${text(s)}”.` })
        }
      }
    }
    if (s.then.type === 'field' && s.then.target.kind === 'field' && !keys.has(s.then.target.key)) issues.push({ severity: 'error', statementId: s.id, message: `A rule acts on a field that no longer exists (“${s.then.target.key}”).` })
    if (s.then.type === 'skipStep' && s.then.step >= def.flow.steps.length) issues.push({ severity: 'error', statementId: s.id, message: 'A rule skips a step that no longer exists.' })
    if (s.then.type === 'nextRound') {
      const c = s.then.carry
      if (c) {
        const t = def.fields.find((f) => f.key === c.table)
        if (!t) issues.push({ severity: 'error', statementId: s.id, message: 'Carry-forward points at a table that no longer exists.' })
        else {
          if (!t.columns?.some((x) => x.key === c.roundColumn)) issues.push({ severity: 'error', statementId: s.id, message: `Carry-forward needs a “Round” column in “${t.label}”.` })
          if (!c.keep.length) issues.push({ severity: 'warning', statementId: s.id, message: `Carry-forward from “${t.label}” copies no columns. Pick what each carried row keeps.` })
          if (!c.when) issues.push({ severity: 'warning', statementId: s.id, message: `Every row of “${t.label}” is carried to the next round. Say which rows are still unresolved.` })
        }
      } else issues.push({ severity: 'warning', statementId: s.id, message: 'A new round starts, but nothing is carried into it. Unresolved items would be lost.' })
    }
  }

  // Conflicts: the same condition showing and hiding / requiring and relaxing the same thing.
  const fieldStmts = stmts.filter((s) => s.then.type === 'field') as (Statement & { then: Extract<Then, { type: 'field' }> })[]
  for (let i = 0; i < fieldStmts.length; i++) for (let j = i + 1; j < fieldStmts.length; j++) {
    const a = fieldStmts[i], b = fieldStmts[j]
    if (OPPOSITE[a.then.action] === b.then.action && same(a.then.target, b.then.target) && same(a.when, b.when)) {
      issues.push({ severity: 'error', statementId: a.id, message: `Conflict: “${text(a)}” and “${text(b)}” both apply at the same time.` })
    }
  }
  // A field that is always hidden but also required.
  for (const f of def.fields) {
    const st = fieldStmts.filter((s) => s.then.target.kind === 'field' && s.then.target.key === f.key)
    if (f.mandatory && st.some((s) => s.then.action === 'hide' && conditionUnset(s.when ?? undefined))) issues.push({ severity: 'error', fieldKey: f.key, message: `“${f.label}” is required but always hidden.` })
  }

  // Flow checks.
  const steps = def.flow.steps
  if (!steps.length) issues.push({ severity: 'error', message: 'The workflow has no steps yet.' })
  steps.forEach((st, i) => {
    if (!st.allowedOutcomes.length) issues.push({ severity: 'error', step: i, message: `The step “${stepName(def, i)}” has no action (submit, approve, send back).` })
  })
  const lastApprover = [...steps].reverse().find((s) => s.allowedOutcomes.includes('Approve'))
  if (steps.length && !lastApprover) issues.push({ severity: 'warning', message: 'No step can approve, so the activity can never close.' })
  const roles = new Set(steps.map((s) => s.role))
  const entering = new Set(def.fields.filter((f) => !f.dataOnly && !f.hiddenFromForm).map((f) => f.enteredBy).filter((r) => r !== 'System'))
  for (const r of entering) if (!roles.has(r as PersonaId) && !def.fields.some((f) => f.alsoEditableBy?.includes(r as PersonaId))) issues.push({ severity: 'warning', message: `${roleLabel(r)} fills in fields but has no step in the workflow.` })
  if (def.sendBackWhen && !steps.some((s) => s.role === 'Vendor')) issues.push({ severity: 'warning', message: 'A rule sends the form back to the Vendor, but the Vendor has no step.' })
  if (def.deviation) {
    for (const k of [def.deviation.edocField, def.deviation.raisedField, def.deviation.statusField]) if (k && !keys.has(k)) issues.push({ severity: 'error', message: `The Deviation process needs the field “${k}”.` })
  }
  for (const f of def.fields) {
    if (f.rowReview && !steps.some((s) => f.rowReview!.stages.some((st) => st.role === s.role))) issues.push({ severity: 'warning', fieldKey: f.key, message: `“${f.label}” is reviewed by ${f.rowReview.stages.map((st) => roleLabel(st.role)).join(', ')}, who has no step in the workflow.` })
  }
  return issues
}
