/**
 * Plain words for conditions, both ways: one readable name per field and column, a describer and a parser that
 * use the same names, so the sentence the Studio writes reads back to the identical condition. The engine's own
 * condition model (ConditionNode, engine/rules) is used unchanged.
 *
 * Names: a field is its label; a column is "<group> – <label>" when it has a header group; duplicates get the section
 * or key in brackets. A table's latest row is "<table> → <column>". Values are in curly quotes; another field on the
 * right is "the field “…”".
 */
import type { ActivityDefinition, Condition, ConditionNode, FieldDefinition, Operand, TableColumn } from '../../domain'
import { conditionUnset, isGroupNode } from '../../engine/rules'

export const Q = (s: string) => `“${s}”`
const low = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()

// ── Names ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export type NameTarget =
  | { kind: 'field'; field: FieldDefinition }
  | { kind: 'column'; table: FieldDefinition; col: TableColumn }
  | { kind: 'latest'; table: FieldDefinition; col: TableColumn }
  | { kind: 'section'; name: string }

export interface Names {
  field: (key: string) => string
  column: (table: string, key: string) => string
  table: (key: string) => FieldDefinition | undefined
  /** A name typed or written in a sentence → what it is. `table`: inside "in any row of …"; `rowOf`: a row rule. */
  lookup: (name: string, ctx?: { table?: string; rowOf?: string }) => NameTarget | undefined
  tableByName: (name: string) => FieldDefinition | undefined
  /** Every name with what it stands for (longest first), for free-text matching. */
  all: { name: string; target: NameTarget }[]
}

const cache = new WeakMap<object, Names>()

export function names(def: Pick<ActivityDefinition, 'fields'>): Names {
  const hit = cache.get(def.fields)
  if (hit) return hit
  const fieldName = new Map<string, string>()
  const counts = new Map<string, number>()
  for (const f of def.fields) counts.set(low(f.label || f.key), (counts.get(low(f.label || f.key)) ?? 0) + 1)
  const used = new Set<string>()
  for (const f of def.fields) {
    let n = f.label || f.key
    if ((counts.get(low(n)) ?? 0) > 1) n = `${n} (${f.section && !used.has(low(`${n} (${f.section})`)) ? f.section : f.key})`
    if (used.has(low(n))) n = `${f.label || f.key} (${f.key})`
    used.add(low(n))
    fieldName.set(f.key, n)
  }
  const colName = new Map<string, string>()
  const colByName = new Map<string, Map<string, TableColumn>>()
  for (const t of def.fields) {
    if (!t.columns?.length) continue
    const base = (c: TableColumn) => (c.group ? `${c.group} – ${c.label || c.key}` : c.label || c.key)
    const cnt = new Map<string, number>()
    for (const c of t.columns) cnt.set(low(base(c)), (cnt.get(low(base(c))) ?? 0) + 1)
    const m = new Map<string, TableColumn>()
    for (const c of t.columns) {
      const n = (cnt.get(low(base(c))) ?? 0) > 1 ? `${base(c)} (${c.key})` : base(c)
      colName.set(`${t.key}\u0000${c.key}`, n)
      if (!m.has(low(n))) m.set(low(n), c)
    }
    colByName.set(t.key, m)
  }
  const fieldByName = new Map<string, FieldDefinition>()
  for (const f of def.fields) if (!fieldByName.has(low(fieldName.get(f.key)!))) fieldByName.set(low(fieldName.get(f.key)!), f)
  const latest = new Map<string, { table: FieldDefinition; col: TableColumn }>()
  for (const t of def.fields) for (const c of t.columns ?? []) latest.set(low(`${fieldName.get(t.key)} → ${colName.get(`${t.key}\u0000${c.key}`)}`), { table: t, col: c })
  const sections = new Map<string, string>()
  for (const f of def.fields) if (f.section && !sections.has(low(f.section))) sections.set(low(f.section), f.section)

  const all: Names['all'] = []
  for (const f of def.fields) all.push({ name: fieldName.get(f.key)!, target: { kind: 'field', field: f } })
  for (const [n, v] of latest) all.push({ name: n, target: { kind: 'latest', ...v } })
  for (const s of sections.values()) all.push({ name: s, target: { kind: 'section', name: s } })
  all.sort((a, b) => b.name.length - a.name.length)

  const out: Names = {
    field: (k) => fieldName.get(k) ?? k,
    column: (t, k) => colName.get(`${t}\u0000${k}`) ?? k,
    table: (k) => def.fields.find((f) => f.key === k && f.type === 'table'),
    tableByName: (n) => { const f = fieldByName.get(low(n)); return f?.type === 'table' ? f : undefined },
    lookup: (n, ctx = {}) => {
      const k = low(n)
      for (const t of [ctx.table, ctx.rowOf]) {
        if (!t) continue
        const c = colByName.get(t)?.get(k)
        const table = def.fields.find((f) => f.key === t)
        if (c && table) return { kind: 'column', table, col: c }
      }
      const f = fieldByName.get(k)
      if (f) return { kind: 'field', field: f }
      const l = latest.get(k)
      if (l) return { kind: 'latest', ...l }
      const s = sections.get(k)
      if (s) return { kind: 'section', name: s }
      return undefined
    },
    all
  }
  cache.set(def.fields, out)
  return out
}

// ── Describing ────────────────────────────────────────────────────────────────────────────────────────────────────

export interface WordCtx { rowOf?: string; table?: string; /** The table of the row a column's calculation works out (description only). */ host?: string }

const DATE_LIKE = new Set(['today', 'mrd', 'latestDate', 'plannedStart', 'plannedEnd', 'offset'])

function isDateOperand(o: Operand | undefined, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx): boolean {
  if (!o) return false
  if (DATE_LIKE.has(o.kind)) return true
  if (o.kind !== 'field') return false
  const n = names(def)
  if (o.key.includes('.')) { const [t, c] = o.key.split('.'); return n.table(t)?.columns?.find((x) => x.key === c)?.type === 'date' }
  for (const t of [ctx.table, ctx.rowOf]) { const col = t ? n.table(t)?.columns?.find((x) => x.key === o.key) : undefined; if (col) return col.type === 'date' }
  return def.fields.find((f) => f.key === o.key)?.type === 'date'
}

/** A field operand's name in context: a column of the row's table, a table's latest row, or a field. */
function fieldOperandName(key: string, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx): string {
  const n = names(def)
  if (key.startsWith('@') || key.startsWith('_')) return Q(key)
  if (key.includes('.') && !def.fields.some((f) => f.key === key)) {
    const [t, c] = key.split('.')
    return n.table(t) ? Q(`${n.field(t)} → ${n.column(t, c)}`) : Q(key)
  }
  for (const t of [ctx.table, ctx.rowOf]) if (t && n.table(t)?.columns?.some((c) => c.key === key)) return Q(n.column(t, key))
  // The row being worked out (a column's calculation over another table's rows).
  if (ctx.host && n.table(ctx.host)?.columns?.some((c) => c.key === key) && !def.fields.some((f) => f.key === key)) return `this row’s ${Q(n.column(ctx.host, key))}`
  // A form field with the same name as a column of the row being checked (e.g. "Inspection target date" as both) is
  // written "the form field “…”", so the sentence still says which one.
  const nm = n.field(key)
  const clash = [ctx.table, ctx.rowOf].some((t) => !!t && !!n.table(t)?.columns?.some((c) => low(n.column(t, c.key)) === low(nm)))
  return clash ? `the form field ${Q(nm)}` : Q(nm)
}

export function operandWords(o: Operand | undefined, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx, side: 'left' | 'right' = 'left'): string {
  if (!o) return '…'
  switch (o.kind) {
    case 'const': return typeof o.value === 'string' ? Q(o.value) : String(o.value)
    case 'today': return 'today'
    case 'mrd': return 'the MRD'
    case 'latestDate': return 'the latest date entered on the form'
    case 'plannedStart': return 'the planned start'
    case 'plannedEnd': return 'the planned end'
    case 'part': return `the part’s ${o.attr}`
    case 'param': return `the setting ${Q(o.key)}`
    case 'groupStatus': return `the review status of ${Q(o.groupId)}`
    case 'field': {
      const nm = fieldOperandName(o.key, def, ctx)
      if (o.attr === 'isOverridden') return `${nm} was overridden`
      if (o.attr === 'overrideValue') return `the override of ${nm}`
      if (o.attr === 'systemValue') return `the system value of ${nm}`
      return side === 'right' && !nm.startsWith('the form field') && !nm.startsWith('this row’s') ? `the field ${nm}` : nm
    }
    case 'offset': {
      const base = operandWords(o.base, def, ctx, 'right')
      if (typeof o.days === 'number') return o.days === 0 ? base : `${base} ${o.days < 0 ? '−' : '+'} ${Math.abs(o.days)} day${Math.abs(o.days) === 1 ? '' : 's'}`
      return `${base} ${o.days.negate ? '−' : '+'} the setting ${Q(o.days.param)} days`
    }
  }
}

const OPS: Record<Condition['op'], string> = { '=': 'is', '!=': 'is not', '>': 'is greater than', '<': 'is less than', '>=': 'is at least', '<=': 'is at most', contains: 'contains', filled: 'is filled in', blank: 'is empty', oneOf: 'is one of' }
const DATE_OPS: Partial<Record<Condition['op'], string>> = { '>': 'is later than', '<': 'is earlier than', '>=': 'is on or after', '<=': 'is on or before' }
export const OP_WORDS = OPS
export const DATE_OP_WORDS = DATE_OPS

export function isRowsExist(c: Condition, def: Pick<ActivityDefinition, 'fields'>): boolean {
  if (!c.anyRowOf || c.op !== 'filled' || c.left.kind !== 'field') return false
  const t = def.fields.find((f) => f.key === c.anyRowOf)
  return !!t?.columns?.length && t.columns[0].key === c.left.key
}

function leafWords(c: Condition, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx): string {
  const n = names(def)
  if (c.anyRowOf) {
    if (isRowsExist(c, def)) return `${Q(n.field(c.anyRowOf))} has at least one entry`
    return `in any row of ${Q(n.field(c.anyRowOf))}, ${leafWords({ ...c, anyRowOf: undefined }, def, { ...ctx, table: c.anyRowOf })}`
  }
  const left = operandWords(c.left, def, ctx, 'left')
  const date = isDateOperand(c.left, def, ctx) || isDateOperand(c.right, def, ctx)
  const op = (date && DATE_OPS[c.op]) || OPS[c.op]
  if (c.op === 'filled' || c.op === 'blank') return `${left} ${op}`
  if (c.op === 'oneOf') return `${left} is one of ${(c.list ?? []).map(Q).join(', ') || '…'}`
  return `${left} ${op} ${operandWords(c.right, def, ctx, 'right')}`
}

/** A condition in plain words. Nested groups are in brackets. */
export function conditionWords(node: ConditionNode | null | undefined, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx = {}): string {
  if (!node || conditionUnset(node)) return 'always'
  if (isGroupNode(node)) {
    return node.items.map((i) => (isGroupNode(i) && i.items.length > 1 ? `(${conditionWords(i, def, ctx)})` : conditionWords(i, def, ctx))).join(node.op === 'AND' ? ' and ' : ' or ')
  }
  return leafWords(node, def, ctx)
}

// ── What the visual builder can edit ──────────────────────────────────────────────────────────────────────────────

const SIMPLE_KINDS = new Set(['today', 'mrd', 'latestDate', 'plannedStart', 'plannedEnd'])
function simpleField(o: Operand, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx): boolean {
  if (o.kind !== 'field' || o.attr || o.key.startsWith('@') || o.key.startsWith('_')) return false
  if (def.fields.some((f) => f.key === o.key)) return true
  for (const t of [ctx.table, ctx.rowOf, ctx.host]) if (t && def.fields.find((f) => f.key === t)?.columns?.some((c) => c.key === o.key)) return true
  if (o.key.includes('.')) { const [t, c] = o.key.split('.'); return !!def.fields.find((f) => f.key === t)?.columns?.some((x) => x.key === c) }
  return false
}
function simpleOperand(o: Operand | undefined, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx, side: 'left' | 'right'): boolean {
  if (!o) return side === 'right'
  if (SIMPLE_KINDS.has(o.kind)) return true
  if (o.kind === 'field') return simpleField(o, def, ctx)
  if (side === 'right' && o.kind === 'const') return true
  if (side === 'right' && o.kind === 'offset') return typeof o.days === 'number' && (SIMPLE_KINDS.has(o.base.kind) || simpleField(o.base, def, ctx))
  return false
}
/** True when the visual builder can show and change this single check; other checks are kept as they are. */
export function leafEditable(c: Condition, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx = {}): boolean {
  if (c.anyRowOf && !def.fields.some((f) => f.key === c.anyRowOf && f.type === 'table')) return false
  const inner = c.anyRowOf ? { ...ctx, table: c.anyRowOf } : ctx
  return simpleOperand(c.left, def, inner, 'left') && simpleOperand(c.right, def, inner, 'right')
}
export function conditionEditable(node: ConditionNode | null | undefined, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx = {}): boolean {
  if (!node) return true
  return isGroupNode(node) ? node.items.every((i) => conditionEditable(i, def, ctx)) : leafEditable(node, def, ctx)
}

// ── Parsing ───────────────────────────────────────────────────────────────────────────────────────────────────────

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string }
const okv = <T,>(value: T): Parsed<T> => ({ ok: true, value })
const err = <T,>(error: string): Parsed<T> => ({ ok: false, error })

/** Straight quotes become curly ones, so typed and generated sentences read the same. */
export function normQuotes(s: string): string {
  // Straight quotes inside a curly-quoted value (e.g. a message mentioning "Not implemented") stay as they are.
  let out = '', curly = false, straight = false
  for (const ch of s) {
    if (!straight && ch === '“') curly = true
    else if (!straight && ch === '”') curly = false
    if (ch === '"' && !curly) { out += straight ? '”' : '“'; straight = !straight; continue }
    out += ch
  }
  return out.replace(/\s+/g, ' ').trim()
}

/** Splits at a word (and / or) outside brackets and quotes. */
function splitTop(s: string, word: 'and' | 'or'): string[] {
  const parts: string[] = []
  let depth = 0, inQ = false, start = 0
  const re = new RegExp(`^\\s${word}\\s`, 'i')
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === '“') inQ = true
    else if (ch === '”') inQ = false
    else if (!inQ && ch === '(') depth++
    else if (!inQ && ch === ')') depth--
    else if (!inQ && depth === 0 && re.test(s.slice(i, i + word.length + 2))) {
      // "is on or before" / "is on or after" is one comparison, not two checks.
      if (word === 'or' && /\bon$/i.test(s.slice(0, i)) && /^(before|after)\b/i.test(s.slice(i + word.length + 2))) continue
      parts.push(s.slice(start, i)); i += word.length + 1; start = i + 1
    }
  }
  parts.push(s.slice(start))
  return parts.map((p) => p.trim()).filter(Boolean)
}
function wrapped(s: string): boolean {
  if (!s.startsWith('(') || !s.endsWith(')')) return false
  let depth = 0, inQ = false
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === '“') inQ = true; else if (ch === '”') inQ = false
    else if (!inQ && ch === '(') depth++
    else if (!inQ && ch === ')') { depth--; if (depth === 0 && i < s.length - 1) return false }
  }
  return true
}

const F = (key: string): Operand => ({ kind: 'field', key })
const K = (value: string | number | boolean): Operand => ({ kind: 'const', value })

interface LeftInfo { operand: Operand; options?: string[]; date?: boolean; anyRowOf?: string }

function targetOperand(t: NameTarget, ctx: WordCtx): LeftInfo | undefined {
  if (t.kind === 'field') return { operand: F(t.field.key), options: t.field.type === 'yesNo' ? ['Y', 'N'] : t.field.options, date: t.field.type === 'date' }
  if (t.kind === 'latest') return { operand: F(`${t.table.key}.${t.col.key}`), options: t.col.options, date: t.col.type === 'date' }
  if (t.kind === 'column') return { operand: F(t.col.key), options: t.col.options, date: t.col.type === 'date', ...(ctx.table && t.table.key === ctx.table && !ctx.rowOf ? { anyRowOf: t.table.key } : {}) }
  return undefined
}

const OP_PHRASES: [string, Condition['op']][] = [
  ['is not empty', 'filled'], ['is filled in', 'filled'], ['is filled', 'filled'], ['is entered', 'filled'], ['is given', 'filled'], ['is provided', 'filled'], ['has a value', 'filled'],
  ['is empty', 'blank'], ['is blank', 'blank'], ['is missing', 'blank'], ['is not filled in', 'blank'], ['is not filled', 'blank'], ['is not entered', 'blank'],
  ['is one of', 'oneOf'], ['is either', 'oneOf'],
  ['is not equal to', '!='], ['is not', '!='], ['isn’t', '!='], ["isn't", '!='], ['!=', '!='],
  ['is greater than', '>'], ['is more than', '>'], ['is later than', '>'], ['is after', '>'], ['is beyond', '>'], ['exceeds', '>'], ['extends beyond', '>'], ['goes beyond', '>'], ['>', '>'],
  ['is less than', '<'], ['is earlier than', '<'], ['is before', '<'], ['<', '<'],
  ['is at least', '>='], ['is on or after', '>='], ['>=', '>='],
  ['is at most', '<='], ['is on or before', '<='], ['is within', '<='], ['<=', '<='],
  ['contains', 'contains'], ['includes', 'contains'],
  ['is equal to', '='], ['equals', '='], ['is', '='], ['=', '='], ['are', '=']
]

function matchOptionValue(raw: string, options?: string[]): string {
  if (options?.join() === 'Y,N') { if (/^y(es)?$/i.test(raw)) return 'Y'; if (/^no?$/i.test(raw)) return 'N' }
  return options?.find((o) => o === raw) ?? options?.find((o) => low(o) === low(raw)) ?? raw
}

function parseValue(v: string, left: LeftInfo, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx): Parsed<Operand> {
  const s = v.trim().replace(/[.;]$/, '')
  let m: RegExpExecArray | null
  if ((m = /^“([^”]*)”$/.exec(s))) return okv(K(matchOptionValue(m[1], left.options)))
  const base = (b: string): Parsed<Operand> => {
    const t = low(b)
    if (t === 'the mrd' || t === 'mrd') return okv({ kind: 'mrd' })
    if (t === 'today') return okv({ kind: 'today' })
    if (t === 'the planned start' || t === 'planned start') return okv({ kind: 'plannedStart' })
    if (t === 'the planned end' || t === 'planned end') return okv({ kind: 'plannedEnd' })
    if (t === 'the latest date entered on the form' || t === 'the latest date on the form') return okv({ kind: 'latestDate' })
    const ff = /^the form field “([^”]+)”$/i.exec(b.trim())
    if (ff) {
      const tg = names(def).lookup(ff[1])
      return tg?.kind === 'field' ? okv(F(tg.field.key)) : err(`There is no form field called ${Q(ff[1])}.`)
    }
    const fm = /^the field “([^”]+)”$/i.exec(b.trim())
    if (fm) {
      const tg = names(def).lookup(fm[1], ctx)
      const op = tg && targetOperand(tg, { ...ctx, table: undefined })
      return op ? okv(op.operand) : err(`There is no field called ${Q(fm[1])}.`)
    }
    return err('')
  }
  if ((m = /^(.+?)\s*([+−-])\s*(\d+)\s*days?$/i.exec(s))) {
    const b = base(m[1])
    if (b.ok) return okv({ kind: 'offset', base: b.value, days: (m[2] === '+' ? 1 : -1) * Number(m[3]) })
  }
  const b = base(s)
  if (b.ok) return b
  if (!b.ok && b.error) return b
  if (/^-?\d+(\.\d+)?$/.test(s)) return okv(K(Number(s)))
  if (s === 'true' || s === 'false') return okv(K(s === 'true'))
  if (!s) return err('A value is missing.')
  return okv(K(matchOptionValue(s, left.options)))
}

function parseOpValue(rest: string, left: LeftInfo, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx): Parsed<Condition> {
  const r = rest.trim()
  const lr = low(r)
  for (const [phrase, op] of OP_PHRASES) {
    if (lr !== phrase && !lr.startsWith(`${phrase} `)) continue
    const value = r.slice(phrase.length).trim()
    const base: Condition = { left: left.operand, op, ...(left.anyRowOf ? { anyRowOf: left.anyRowOf } : {}) }
    if (op === 'filled' || op === 'blank') { if (value) continue; return okv(base) }
    if (!value) continue
    if (op === 'oneOf') {
      const items = value.split(/\s*,\s*|\s+or\s+/i).map((x) => x.trim().replace(/^“|”$/g, '')).filter(Boolean).map((x) => matchOptionValue(x, left.options))
      return okv({ ...base, list: items })
    }
    const p = parseValue(value, left, def, ctx)
    if (!p.ok) return err(p.error)
    return okv({ left: left.operand, op, right: p.value, ...(left.anyRowOf ? { anyRowOf: left.anyRowOf } : {}) })
  }
  return err(`I could not read “${r}”. Use words like is, is not, is greater than, is later than, is empty, is filled in, is one of.`)
}

const SUBJECTS: [RegExp, Operand][] = [
  [/^the latest date entered on the form\b/i, { kind: 'latestDate' }], [/^the latest date on the form\b/i, { kind: 'latestDate' }],
  [/^today\b/i, { kind: 'today' }], [/^the mrd\b/i, { kind: 'mrd' }], [/^the planned start\b/i, { kind: 'plannedStart' }], [/^the planned end\b/i, { kind: 'plannedEnd' }]
]

function parseLeaf(text: string, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx): Parsed<Condition> {
  const s = text.trim()
  const n = names(def)
  let m: RegExpExecArray | null
  if ((m = /^in any row of “([^”]+)”\s*,?\s*(.+)$/i.exec(s))) {
    const t = n.tableByName(m[1])
    if (!t) return err(`There is no table called ${Q(m[1])}.`)
    return parseLeaf(m[2], def, { ...ctx, table: t.key })
  }
  if ((m = /^“([^”]+)” has at least one (?:entry|row)$/i.exec(s))) {
    const t = n.tableByName(m[1])
    if (!t?.columns?.length) return err(`There is no table called ${Q(m[1])}.`)
    return okv({ left: F(t.columns[0].key), op: 'filled', anyRowOf: t.key })
  }
  if ((m = /^the form field “([^”]+)”\s+(.+)$/i.exec(s))) {
    const tg = n.lookup(m[1])
    if (tg?.kind !== 'field') return err(`There is no form field called ${Q(m[1])}.`)
    return parseOpValue(m[2], targetOperand(tg, {})!, def, ctx)
  }
  if ((m = /^“([^”]+)”\s+(.+)$/.exec(s))) {
    const tg = n.lookup(m[1], ctx)
    if (!tg) return err(`There is no field called ${Q(m[1])}.`)
    const left = targetOperand(tg, ctx)
    if (!left) return err(`${Q(m[1])} is a section; name one of its fields.`)
    return parseOpValue(m[2], left, def, ctx)
  }
  for (const [re, operand] of SUBJECTS) {
    const mm = re.exec(s)
    if (mm) return parseOpValue(s.slice(mm[0].length), { operand, date: true }, def, ctx)
  }
  return parseFree(s, def, ctx)
}

/** Everyday sentences without quotes: "inspection result is NG", "the correction extends beyond MRD", "NG points remain". */
function parseFree(s: string, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx): Parsed<Condition> {
  const n = names(def)
  const text = low(s).replace(/^(the|a|an|any)\s+/, '')
  // Date beyond MRD, in words.
  if (/\b(beyond|after|later than|past|exceeds?|exceeded)\b.*\bmrd\b|\bmrd\b.*\b(is )?exceeded\b/.test(text)) {
    const dated = n.all.find((x) => (x.target.kind === 'latest' ? x.target.col.type === 'date' : x.target.kind === 'field' && x.target.field.type === 'date') && text.includes(low(x.name)))
    const colHit = def.fields.flatMap((t) => (t.columns ?? []).filter((c) => c.type === 'date' && text.includes(low(c.label))).map((c) => ({ t, c })))[0]
    if (colHit) return okv({ left: F(colHit.c.key), op: '>', right: { kind: 'mrd' }, anyRowOf: colHit.t.key })
    if (dated?.target.kind === 'field') return okv({ left: F(dated.target.field.key), op: '>', right: { kind: 'mrd' } })
    if (def.fields.some((f) => f.type === 'date' || f.columns?.some((c) => c.type === 'date'))) return okv({ left: { kind: 'latestDate' }, op: '>', right: { kind: 'mrd' } })
    return err('This activity has no dates yet, so “beyond MRD” cannot be checked.')
  }
  // "NG points exist / remain / are open".
  const ex = /^(.*?)\s+(exists?|are present|is present|remains?|are (?:still )?(?:open|pending|unresolved)|is (?:still )?(?:open|pending|unresolved))$/.exec(text)
  if (ex) {
    const t = def.fields.find((f) => f.type === 'table' && f.columns?.length && (low(ex[1]).includes(low(f.label).replace(/s$/, '')) || low(f.label).includes(low(ex[1]).replace(/^(unresolved|open|pending|outstanding)\s+/, '').replace(/s$/, ''))))
    if (t) {
      const status = (t.columns ?? []).find((c) => c.type === 'dropdown' && /status|closure|closed|state/.test(`${c.key} ${low(c.label)}`))
      if (/unresolved|open|pending|remain|outstanding/.test(text) && status) return okv({ left: F(status.key), op: '!=', right: K('Closed'), anyRowOf: t.key })
      return okv({ left: F(t.columns![0].key), op: 'filled', anyRowOf: t.key })
    }
  }
  // A named field or column, then how it is compared.
  const cols = def.fields.flatMap((t) => (t.columns ?? []).map((c) => ({ name: low(c.label), t, c }))).sort((a, b) => b.name.length - a.name.length)
  const hitField = n.all.find((x) => x.target.kind !== 'section' && text.startsWith(low(x.name)))
    ?? n.all.find((x) => x.target.kind === 'field' && text.startsWith(low(x.target.field.label)))
  const scoped = ctx.table ?? ctx.rowOf
  const hitCol = cols.find((x) => (!scoped || x.t.key === scoped) && text.startsWith(x.name))
  let left: LeftInfo | undefined
  let rest = ''
  if (hitField && (!hitCol || low(hitField.name).length >= hitCol.name.length)) {
    left = targetOperand(hitField.target, ctx)
    rest = text.slice(low(hitField.target.kind === 'field' && !text.startsWith(low(hitField.name)) ? hitField.target.field.label : hitField.name).length)
  } else if (hitCol) {
    left = { operand: F(hitCol.c.key), options: hitCol.c.options, date: hitCol.c.type === 'date', ...(ctx.rowOf ? {} : { anyRowOf: hitCol.t.key }) }
    rest = text.slice(hitCol.name.length)
  } else {
    // A shorter name: "Result" for "Inspection result"; "deviation is manually raised" for "Deviation raised".
    const words = (x: string) => low(x).split(/[^a-z0-9]+/).filter((w) => w.length > 2)
    const subjectWords = words(text.split(/\s+(?:is|are|=|equals?|contains|has|was)\b/)[0])
    const cand = def.fields.find((f) => f.type !== 'table' && words(f.label).length && words(f.label).every((w) => words(text).includes(w)))
      ?? def.fields.find((f) => f.type !== 'table' && subjectWords.length && subjectWords.every((w) => words(f.label).includes(w)))
    if (!cand) {
      // A short name of a table column ("Result" for "Inspection result"): any row of that table.
      const col = cols.find((x) => (!scoped || x.t.key === scoped) && subjectWords.length && subjectWords.every((w) => words(x.c.label).includes(w)))
      if (!col) return err(`I could not find a field in “${s}”. Use its name as it appears on the form (in quotes is safest).`)
      const sub = text.split(/\s+(?=is\b|are\b|=|equals?\b|contains\b|was\b)/)
      return parseOpValue(sub.length > 1 ? text.slice(sub[0].length) : '', { operand: F(col.c.key), options: col.c.options, date: col.c.type === 'date', ...(ctx.rowOf ? {} : { anyRowOf: col.t.key }) }, def, ctx)
    }
    left = targetOperand({ kind: 'field', field: cand }, ctx)
    const sub = text.split(/\s+(?=is\b|are\b|=|equals?\b|contains\b|was\b)/)
    rest = sub.length > 1 ? text.slice(sub[0].length) : ''
    // "… is manually raised", "… is ticked": the Yes answer.
    const yes = cand.options?.find((o) => /^(yes|y)$/i.test(o)) ?? (cand.type === 'yesNo' ? 'Y' : undefined)
    if (yes && /\b(raised|ticked|checked|selected|marked|set|true|yes)\s*$/.test(rest) && !/\bnot\b/.test(rest)) return okv({ left: F(cand.key), op: '=', right: K(yes) })
  }
  if (!left) return err(`I could not read “${s}”.`)
  if (!rest.trim()) return err(`I found the field but not how to compare it. Try “${s} is …”.`)
  return parseOpValue(rest, left, def, ctx)
}

function parseExpr(s: string, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx): Parsed<ConditionNode> {
  const t = s.trim()
  if (!t) return err('The condition is empty.')
  if (wrapped(t)) return parseExpr(t.slice(1, -1), def, ctx)
  for (const word of ['or', 'and'] as const) {
    const parts = splitTop(t, word)
    if (parts.length < 2) continue
    const items: ConditionNode[] = []
    for (const p of parts) {
      const r = parseExpr(p, def, ctx)
      if (!r.ok) {
        // "and" / "or" may be part of a value; read the whole as one check before giving up.
        const whole = parseLeaf(t, def, ctx)
        return whole.ok ? whole : r
      }
      items.push(r.value)
    }
    return okv({ op: word === 'or' ? 'OR' : 'AND', items })
  }
  return parseLeaf(t, def, ctx)
}

/** A condition in words → the condition. "always" = no condition. */
export function parseConditionWords(text: string, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx = {}): Parsed<ConditionNode> {
  const t = normQuotes(text)
  if (/^always$/i.test(t)) return okv({ op: 'AND', items: [] })
  return parseExpr(t, def, ctx)
}

// ── Comparing conditions by meaning ───────────────────────────────────────────────────────────────────────────────

/** The same condition in a standard shape: one-item groups opened up, "± 0 days" dropped, empty values left out. */
export function normalizeCondition(n: ConditionNode | null | undefined): unknown {
  if (!n) return null
  if (isGroupNode(n)) {
    const items = n.items.map(normalizeCondition)
    return items.length === 1 ? items[0] : { op: n.op, items }
  }
  const op = (o: Operand | undefined): unknown => (!o ? undefined : o.kind === 'offset' && o.days === 0 ? op(o.base) : o.kind === 'offset' ? { ...o, base: op(o.base) } : o)
  return JSON.parse(JSON.stringify({ left: op(n.left), op: n.op, right: op(n.right), list: n.list, anyRowOf: n.anyRowOf }))
}
export const sameCondition = (a: ConditionNode | null | undefined, b: ConditionNode | null | undefined) =>
  JSON.stringify(normalizeCondition(conditionUnset(a ?? undefined) ? null : a)) === JSON.stringify(normalizeCondition(conditionUnset(b ?? undefined) ? null : b))
