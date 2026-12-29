/**
 * Calculated values in plain words, and a way to try them. A calculation is the engine's own CalcSpec (ordered
 * IF / THEN steps and an OTHERWISE), run by engine/rules (applyCalcFields / evalCalcValue) exactly as on a real form.
 */
import type { ActivityDefinition, CalcSpec, CalcValue, ConditionNode, FieldDefinition, Operand } from '../../domain'
import { applyCalcFields, buildRuleCtx, conditionUnset, evalCondition } from '../../engine/rules'
import type { RuleExtra } from '../../engine/rules'
import { Q, conditionWords, names, operandWords } from './words'
import type { WordCtx } from './words'

export type ValueKind = CalcValue['kind'] | 'aggregate:count' | 'aggregate:sum' | 'aggregate:max' | 'aggregate:last' | 'aggregate:countBy'

/** The kinds of value a step can give, in the words the editor shows. */
export const VALUE_KINDS: { id: ValueKind; label: string; hint: string }[] = [
  { id: 'const', label: 'A fixed value', hint: 'e.g. Closed, NG, 0' },
  { id: 'operand', label: 'The value of another field', hint: 'copied as it is' },
  { id: 'blank', label: 'Nothing (empty)', hint: 'clears the value' },
  { id: 'aggregate:count', label: 'Count the rows of a table', hint: 'optionally only rows that match' },
  { id: 'aggregate:sum', label: 'Total of a column', hint: 'adds the numbers in a column' },
  { id: 'aggregate:max', label: 'Latest date / highest number in a column', hint: 'e.g. the latest target date' },
  { id: 'aggregate:last', label: 'Latest value given in a column', hint: 'the last row that has one' },
  { id: 'aggregate:countBy', label: 'Count per value of a column', hint: 'e.g. “Dimension 2 · Material 1”' },
  { id: 'math', label: 'A sum of two values', hint: 'plus, minus, times, divided by' },
  { id: 'percent', label: 'A percentage', hint: 'part ÷ total × 100' },
  { id: 'formula', label: 'A formula', hint: 'e.g. ({ok} + {ng}) * 2' },
  { id: 'matchPct', label: 'How many pairs match (%)', hint: 'two lists of answers compared' }
]
export const kindOf = (v: CalcValue | undefined): ValueKind => (!v ? 'blank' : v.kind === 'aggregate' ? (`aggregate:${v.fn}` as ValueKind) : v.kind)

const MATH_WORDS: Record<string, string> = { '+': 'plus', '-': 'minus', '*': 'times', '/': 'divided by' }
/** ", rounded to N decimals" when the calculation sets its own rounding (also 0). */
const rounded = (d: number | undefined) => (d === undefined ? '' : `, rounded to ${d} decimal${d === 1 ? '' : 's'}`)

/** A step's value in words. `ctx.rowOf`: a column's calculation, which reads its own row first. */
export function valueWords(v: CalcValue | undefined, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx = {}): string {
  if (!v) return 'nothing'
  const n = names(def)
  const op = (o: Operand) => operandWords(o, def, ctx, 'left')
  switch (v.kind) {
    case 'const': return typeof v.value === 'string' ? Q(v.value) : String(v.value)
    case 'operand': return `the value of ${op(v.operand)}`
    case 'blank': return 'nothing (empty)'
    case 'math': return `${op(v.left)} ${MATH_WORDS[v.op]} ${op(v.right)}${rounded(v.decimals)}`
    case 'percent': return `${Q(n.field(v.part))} as a percentage of ${Q(n.field(v.total))}${rounded(v.decimals)}`
    case 'formula': return `the formula ${v.expr}${rounded(v.decimals)}`
    case 'matchPct': return `the percentage of ${v.pairs.length} pairs that match${rounded(v.decimals)}`
    case 'aggregate': {
      const tables = v.sources.map((s) => Q(n.field(s.table)))
      const col = (s: { table: string; column?: string }) => (s.column ? Q(`${n.field(s.table)} → ${n.column(s.table, s.column)}`) : Q(n.field(s.table)))
      const where = v.where && !conditionUnset(v.where) ? ` where ${conditionWords(v.where, def, { rowOf: v.sources[0]?.table, host: ctx.rowOf })}` : ''
      const many = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0] ?? '…')
      switch (v.fn) {
        case 'count': return `the number of rows in ${many(tables)}${where}`
        case 'sum': return `the total of ${many(v.sources.map(col))}${where}`
        case 'max': return `the latest / highest ${many(v.sources.map(col))}${where}`
        case 'last': return `the latest value given in ${many(v.sources.map(col))}${where}`
        case 'countBy': return `the number of rows per value of ${many(v.sources.map(col))}${where}`
      }
    }
  }
  return '…'
}

/** The calculation as sentences, one per step, then "otherwise". */
export function calcWords(calc: CalcSpec | undefined, def: Pick<ActivityDefinition, 'fields'>, ctx: WordCtx = {}): string[] {
  if (!calc) return ['Not set up yet.']
  const out = calc.rules.map((r, i) => `${i === 0 ? 'IF' : 'ELSE IF'} ${conditionWords(r.when, def, ctx)}, THEN ${valueWords(r.value, def, ctx)}`)
  const otherwise = valueWords(calc.else ?? { kind: 'blank' }, def, ctx)
  out.push(calc.rules.length ? `OTHERWISE ${otherwise}` : `Always ${otherwise}`)
  return out
}

/** Runs the calculation on sample answers, as the form would: the value, and which step gave it. */
export function traceCalc(def: ActivityDefinition, key: string, answers: Record<string, any>, extra: RuleExtra = {}): { value: any; step: number | 'else'; error?: string } {
  const f = def.fields.find((x) => x.key === key)
  if (!f?.calc) return { value: undefined, step: 'else' }
  try {
    const values = applyCalcFields(def, { ...answers }, { ...extra, groupReviews: def.groupReviews, deviation: def.deviation })
    const ctx = buildRuleCtx(def, values, extra)
    const step = f.calc.rules.findIndex((r) => !conditionUnset(r.when) && evalCondition(r.when, ctx))
    return { value: values[key], step: step < 0 ? 'else' : step }
  } catch (e) {
    return { value: undefined, step: 'else', error: e instanceof Error ? e.message : String(e) }
  }
}

// ── Building calculations (the editor's quick starts, and the tests) ──────────────────────────────────────────────

export const calcCount = (table: string, where?: ConditionNode): CalcSpec => ({ rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table }], ...(where ? { where } : {}) } })
export const calcSteps = (rules: { when: ConditionNode; value: CalcValue }[], otherwise: CalcValue = { kind: 'blank' }): CalcSpec => ({ rules, else: otherwise })
export const calcPlus = (left: Operand, right: Operand, op: '+' | '-' | '*' | '/' = '+'): CalcSpec => ({ rules: [], else: { kind: 'math', op, left, right } })

/** A new value of a kind, with sensible first choices from the activity. */
export function newValue(kind: ValueKind, def: Pick<ActivityDefinition, 'fields'>, rowOf?: string): CalcValue {
  const table = def.fields.find((f) => f.type === 'table' && f.key !== rowOf) ?? def.fields.find((f) => f.type === 'table')
  const col = table?.columns?.[0]?.key
  const num = def.fields.find((f) => f.type === 'number')?.key ?? ''
  switch (kind) {
    case 'const': return { kind: 'const', value: '' }
    case 'operand': return { kind: 'operand', operand: { kind: 'field', key: def.fields[0]?.key ?? '' } }
    case 'blank': return { kind: 'blank' }
    case 'math': return { kind: 'math', op: '+', left: { kind: 'field', key: num }, right: { kind: 'const', value: 1 } }
    case 'percent': return { kind: 'percent', part: num, total: num, decimals: 1 }
    case 'formula': return { kind: 'formula', expr: '' }
    case 'matchPct': return { kind: 'matchPct', pairs: [] }
    case 'aggregate:count': return { kind: 'aggregate', fn: 'count', sources: table ? [{ table: table.key }] : [] }
    default: return { kind: 'aggregate', fn: kind.split(':')[1] as 'sum' | 'max' | 'last' | 'countBy', sources: table ? [{ table: table.key, column: col }] : [] }
  }
}

/** A calculated helper field (hidden from the form, worked out by the system), for counters such as "points in the current round". */
export function helperField(key: string, label: string, calc: CalcSpec, type: FieldDefinition['type'] = 'number', options?: string[]): FieldDefinition {
  return { key, label, type, ...(options ? { options } : {}), mandatory: false, enteredBy: 'System', source: 'calculated', validatedBy: null, showOnDashboard: false, kpiRole: null, hiddenFromForm: true, calc }
}
