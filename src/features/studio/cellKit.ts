/**
 * Cell behaviour of fields and table columns in business words, and the helpers that set it up. Everything here writes
 * the settings the form engine already runs (TableColumn.autoFill / ownerFrom / lockRule / reopenWhen …,
 * FieldDefinition.lockSubmittedCells / enteredByRule / hiddenFrom …); nothing is a new kind of setting.
 */
import type { ActivityDefinition, ConditionNode, FieldDefinition, TableColumn } from '../../domain'
import { conditionUnset } from '../../engine/rules'
import { calcCount, helperField } from './calcKit'
import { roleLabel } from './logic'
import { Q, conditionWords, names } from './words'

const F = (key: string) => ({ kind: 'field' as const, key })
const blank = (key: string): ConditionNode => ({ left: F(key), op: 'blank' })

export type AutoKind = 'none' | 'author' | 'field' | 'round' | 'number' | 'today' | 'calc' | 'stampFrom'

/** How a column is filled automatically, read from its settings. */
export function autoKindOf(c: TableColumn, def: Pick<ActivityDefinition, 'fields'>): AutoKind {
  if (c.calc) return 'calc'
  if (c.stampDateWhen) return c.stampFrom ? 'stampFrom' : 'today'
  if (c.autoFill?.from === 'author') return 'author'
  if (c.autoFill?.from === 'field') {
    const src = def.fields.find((f) => f.key === (c.autoFill as { key: string }).key)
    if (src && isRoundCounter(src)) return 'round'
    if (src?.calc?.else?.kind === 'math' && src.calc.else.op === '+' && src.calc.else.right.kind === 'const' && src.calc.else.right.value === 1 && /next|no|number/i.test(src.key)) return 'number'
    return 'field'
  }
  return 'none'
}

/** Clears every automatic fill of a column (before another one is chosen). */
export function clearAuto(c: TableColumn): TableColumn {
  const out = { ...c }
  delete out.autoFill; delete out.calc; delete out.stampDateWhen; delete out.stampFrom
  return out
}

/** A calculated "Current round" counter (made by "Run in rounds" or set up by hand), recognised by its name. */
export const isRoundCounter = (f: FieldDefinition) => f.source === 'calculated' && /^current round$/i.test(f.label.trim())

/**
 * The round each new row belongs to: a hidden "Current round" counter (rows of the rounds table, at least 1) and the
 * column filled from it. An existing "Current round" counter is reused.
 */
export function ensureRoundNumber(def: ActivityDefinition, tableKey: string, columnKey: string): ActivityDefinition {
  let out = def
  const host = out.fields.find((f) => f.nextRow?.carry?.table === tableKey) ?? out.fields.find((f) => f.nextRow)
  let counterKey = out.fields.find(isRoundCounter)?.key
  if (!counterKey) {
    counterKey = `${host?.key ?? tableKey}_current`
    const count = host ? `${host.key}_count` : undefined
    const fields = [...out.fields]
    if (host && !fields.some((f) => f.key === count)) fields.push(helperField(count!, `${host.label} (count)`, calcCount(host.key)))
    fields.push(helperField(counterKey, 'Current round', host
      ? { rules: [{ when: { left: F(count!), op: '>', right: { kind: 'const', value: 0 } }, value: { kind: 'operand', operand: F(count!) } }], else: { kind: 'const', value: 1 } }
      : { rules: [], else: { kind: 'const', value: 1 } }))
    out = { ...out, fields }
  }
  const key = counterKey
  return setColumn(out, tableKey, columnKey, (c) => ({ ...clearAuto(c), type: 'number', enteredBy: 'System', autoFill: { from: 'field', key } }))
}

/**
 * Numbers each new row 1, 2, 3 … (e.g. NG point numbers): hidden counters "<table> raised" (rows not carried from an
 * earlier round) and "Next <table> number", and the column filled from it. A carried row keeps its number: the column is
 * copied with it and identifies it across rounds.
 */
export function ensureRowNumber(def: ActivityDefinition, tableKey: string, columnKey: string): ActivityDefinition {
  const t = def.fields.find((f) => f.key === tableKey)
  if (!t) return def
  const host = def.fields.find((f) => f.nextRow?.carry?.table === tableKey)
  const fromCol = host?.nextRow?.carry?.fromColumn
  const raised = `${tableKey}_raised`
  const next = `${tableKey}_next_no`
  const fields = [...def.fields]
  if (!fields.some((f) => f.key === raised)) fields.push(helperField(raised, `${t.label} raised`, calcCount(tableKey, fromCol ? blank(fromCol) : undefined)))
  if (!fields.some((f) => f.key === next)) fields.push(helperField(next, `Next ${t.label} number`, { rules: [], else: { kind: 'math', op: '+', left: F(raised), right: { kind: 'const', value: 1 } } }))
  let out: ActivityDefinition = { ...def, fields: fields.map((f) => {
    if (f !== host || !f.nextRow?.carry) return f
    const c = f.nextRow.carry
    return { ...f, nextRow: { ...f.nextRow, carry: { ...c, keep: c.keep.includes(columnKey) ? c.keep : [columnKey, ...c.keep], matchOn: c.matchOn ?? [columnKey] } } }
  }) }
  out = setColumn(out, tableKey, columnKey, (c) => ({ ...clearAuto(c), type: 'number', enteredBy: 'System', autoFill: { from: 'field', key: next } }))
  return out
}

export function setColumn(def: ActivityDefinition, tableKey: string, columnKey: string, fn: (c: TableColumn) => TableColumn): ActivityDefinition {
  return { ...def, fields: def.fields.map((f) => (f.key === tableKey ? { ...f, columns: (f.columns ?? []).map((c) => (c.key === columnKey ? fn(c) : c)) } : f)) }
}

/** "Locked until <these> are filled in": the lock condition for a column or a field. */
export const lockedUntilFilled = (keys: string[]): ConditionNode => (keys.length === 1 ? blank(keys[0]) : { op: 'OR', items: keys.map(blank) })
/** The keys of a "locked until filled" condition, when it is one. */
export function untilFilledKeys(n: ConditionNode | undefined): string[] | null {
  if (!n) return null
  const one = (x: ConditionNode): string | null => ('items' in x ? null : x.op === 'blank' && x.left.kind === 'field' && !x.anyRowOf ? x.left.key : null)
  if ('items' in n) { if (n.op !== 'OR' || !n.items.length) return null; const ks = n.items.map(one); return ks.every(Boolean) ? (ks as string[]) : null }
  const k = one(n)
  return k ? [k] : null
}

/** Everything a column does besides holding a value, in sentences (shown in its settings and the coverage list). */
export function columnBehaviour(c: TableColumn, table: FieldDefinition, def: ActivityDefinition): string[] {
  const n = names(def)
  const w = (x: ConditionNode | undefined) => conditionWords(x, def, { rowOf: table.key })
  const out: string[] = []
  const kind = autoKindOf(c, def)
  if (kind === 'author') out.push('Filled with the role of the person who adds the row.')
  if (kind === 'round') out.push('Filled with the current round number.')
  if (kind === 'number') out.push('Numbered automatically (1, 2, 3 …).')
  if (kind === 'field' && c.autoFill?.from === 'field') out.push(`Filled from ${Q(n.field(c.autoFill.key))} when the row is added.`)
  if (kind === 'today') out.push(`Today’s date is written when ${w(c.stampDateWhen)}.`)
  if (kind === 'stampFrom') out.push(`Keeps the value of ${Q(n.column(table.key, c.stampFrom!))} as it was when ${w(c.stampDateWhen)}.`)
  if (kind === 'calc') out.push('Worked out from other cells (calculation).')
  if (c.ownerFrom) out.push(`Filled in by the role named in ${Q(n.column(table.key, c.ownerFrom))}.`)
  if (c.lockRule && !conditionUnset(c.lockRule)) {
    const keys = untilFilledKeys(c.lockRule)
    out.push(keys ? `Locked until ${keys.map((k) => Q(n.column(table.key, k) !== k ? n.column(table.key, k) : n.field(k))).join(' and ')} ${keys.length > 1 ? 'are' : 'is'} filled in.` : `Locked while ${w(c.lockRule)}.`)
  }
  if (c.reopenWhen) out.push(`Can be changed again (after it was submitted) while ${w(c.reopenWhen)}.`)
  if (c.fillAfterSubmit) out.push('Can still be filled in after the row is submitted.')
  if (c.openInEarlierRows) out.push('Stays editable in earlier rounds.')
  if (c.finalOnSave) out.push('Final once saved.')
  if (c.clearWhenChanged?.length) out.push(`Emptied when ${c.clearWhenChanged.map((k) => Q(n.column(table.key, k))).join(' or ')} change${c.clearWhenChanged.length > 1 ? '' : 's'}.`)
  if (c.clearWhen) out.push(`Emptied when ${w(c.clearWhen)}.`)
  if (c.hiddenFromVendor) out.push('Hidden from the Vendor.')
  if (c.visibleTo?.length) out.push(`Seen only by ${c.visibleTo.map((r) => (r === 'System' ? 'the system' : roleLabel(r))).join(', ')}.`)
  if (c.requiredOnSubmit) out.push('Needed only to send the form on (a draft saves without it).')
  return out
}

/** The same for a table (how its rows behave). */
export function tableBehaviour(f: FieldDefinition, def: ActivityDefinition): string[] {
  const out: string[] = []
  if (f.lockSubmittedCells) out.push(`What each role submits stays as submitted${f.keepSubmittedOnSendBack ? ', also when the form is sent back' : ' (open again when sent back for correction)'}.`)
  if (f.lockEarlierRows) out.push(`Only the latest row can be changed${f.earlierRowsOpenUntilDone ? ' (an earlier row stays open until it is complete)' : ''}.`)
  if (f.addRowsBy?.length) out.push(`Rows are added by ${f.addRowsBy.map(roleLabel).join(' and ')}.`)
  if (f.groupRowsBy) out.push(`Rows are shown per ${Q(names(def).column(f.key, f.groupRowsBy))}.`)
  if (f.rowReview?.sendEachRow) out.push('Each row is sent to its reviewer on its own.')
  if (f.rowReview?.mustChangeOnResend?.length) out.push(`A rejected row goes again only after ${f.rowReview.mustChangeOnResend.map((k) => Q(names(def).column(f.key, k))).join(' or ')} is changed.`)
  if (f.rowReview?.reviewerAddsRows) out.push('Reviewers can add their own rows.')
  return out
}
