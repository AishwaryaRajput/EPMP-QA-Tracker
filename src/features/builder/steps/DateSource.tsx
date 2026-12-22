/**
 * Activity Builder: "Where does this date come from?" for a date field, and a one-line plain rule for a date column.
 * Each choice only writes the settings the engine already uses (source, calc, stampDateWhen); a date set some other way
 * (by a rule under Advanced) is shown in words and left untouched until the Admin picks another choice.
 */
import type { CalcValue, ConditionNode, FieldDefinition, TableColumn } from '../../../domain'
import { describeCondition } from '../../../engine/rules'
import { useState } from 'react'
import type { ReactNode } from 'react'

type Choice = 'typed' | 'system' | 'mrd' | 'latest' | 'decided' | 'other'

const sel = 'rounded border border-[var(--color-border)] bg-white px-1.5 py-1 text-xs'

function mrdDays(v: CalcValue | undefined): number | null {
  if (v?.kind !== 'operand') return null
  const o = v.operand
  if (o.kind === 'mrd') return 0
  if (o.kind === 'offset' && o.base.kind === 'mrd' && typeof o.days === 'number') return o.days
  return null
}

export function dateChoice(f: FieldDefinition): Choice {
  if (f.stampDateWhen) return 'decided'
  if (f.source === 'sap' || f.source === 'enovia') return 'system'
  if (f.source === 'calculated' || f.calc) {
    if (f.calc && !f.calc.rules.length && mrdDays(f.calc.else) !== null) return 'mrd'
    if (f.calc && !f.calc.rules.length && f.calc.else?.kind === 'aggregate' && f.calc.else.fn === 'max') return 'latest'
    return 'other'
  }
  return 'typed'
}

/** The date's rule in one plain line (shown on the field row and in the picker). */
export function dateRuleText(f: FieldDefinition, allFields: FieldDefinition[]): string {
  const label = (k: string) => allFields.find((x) => x.key === k)?.label || allFields.flatMap((x) => x.columns ?? []).find((c) => c.key === k)?.label || k
  const colLabel = (t: string, c?: string) => allFields.find((x) => x.key === t)?.columns?.find((x) => x.key === c)?.label || c || ''
  switch (dateChoice(f)) {
    case 'typed': return `Typed in by ${f.enteredBy && f.enteredBy !== 'System' ? f.enteredBy : 'the person filling the form'}`
    case 'system': return `Comes from ${f.source.toUpperCase()}`
    case 'mrd': { const n = mrdDays(f.calc!.else)!; return n === 0 ? 'Set by the system: the MRD' : `Set by the system: MRD ${n < 0 ? '−' : '+'} ${Math.abs(n)} days` }
    case 'latest': {
      const a = f.calc!.else as Extract<CalcValue, { kind: 'aggregate' }>
      const src = a.sources.map((s) => `“${colLabel(s.table, s.column)}” in “${label(s.table)}”`).join(' or ')
      return `Set by the system: the latest ${src}${a.where ? `, only rows where ${describeCondition(a.where, label)}` : ''}`
    }
    case 'decided': return `Set by the system: the day ${describeCondition(f.stampDateWhen, label)}`
    default: return 'Set by a rule (see Advanced settings)'
  }
}

export function DateSourcePicker({ field, onUpdate, allFields, conditionEditor }: {
  field: FieldDefinition
  onUpdate: (u: Partial<FieldDefinition>) => void
  allFields: FieldDefinition[]
  /** The Builder's condition editor (field + "is filled" / "is …"), for "the day … happens". */
  conditionEditor: (node: ConditionNode | undefined, onChange: (n: ConditionNode | undefined) => void) => ReactNode
}) {
  // "The day something happens" is shown at once but written only when its condition is set (an empty one would stamp today).
  const [pending, setPending] = useState<Choice | null>(null)
  const choice = pending ?? dateChoice(field)
  const tables = allFields.filter((f) => f.type === 'table' && (f.columns ?? []).some((c) => c.type === 'date'))
  const typedBy = field.enteredBy === 'System' ? undefined : field.enteredBy
  const pick = (c: Choice) => {
    const clear = { calc: undefined, stampDateWhen: undefined, countRows: undefined }
    setPending(c === 'decided' ? 'decided' : null)
    if (c === 'typed') onUpdate({ ...clear, source: 'manual', enteredBy: typedBy })
    else if (c === 'system') onUpdate({ ...clear, source: 'sap', enteredBy: 'System' })
    else if (c === 'mrd') onUpdate({ ...clear, source: 'calculated', enteredBy: 'System', calc: { rules: [], else: { kind: 'operand', operand: { kind: 'offset', base: { kind: 'mrd' }, days: -14 } } } })
    else if (c === 'latest') {
      const t = tables[0]; const col = t?.columns?.find((x) => x.type === 'date')
      onUpdate({ ...clear, source: 'calculated', enteredBy: 'System', calc: { rules: [], else: { kind: 'aggregate', fn: 'max', sources: t && col ? [{ table: t.key, column: col.key }] : [] } } })
    } else if (c === 'decided') onUpdate({ ...clear, source: 'manual', enteredBy: 'System' })
  }
  const opts: [Choice, string][] = [
    ['typed', 'Typed in by a person'],
    ['system', 'From SAP / ENOVIA'],
    ['mrd', 'MRD plus or minus some days'],
    ['latest', 'The latest date in a table column'],
    ['decided', 'The day something happens (e.g. a decision is given)'],
    ...(choice === 'other' ? [['other', 'Set by a rule (see Advanced settings)'] as [Choice, string]] : []),
  ]
  const agg = field.calc?.else?.kind === 'aggregate' ? field.calc.else : null
  const setSources = (sources: { table: string; column?: string }[]) => agg && onUpdate({ calc: { rules: [], else: { ...agg, sources } } })
  return (
    <div className="space-y-1.5 rounded-lg border border-[var(--color-border)] bg-white p-2.5" data-date-source>
      <div className="font-medium text-[var(--color-text)]">Where does this date come from?</div>
      <select className={`${sel} w-full`} value={choice} onChange={(e) => pick(e.target.value as Choice)} aria-label="Where does this date come from">
        {opts.map(([v, l]) => <option key={v} value={v} disabled={v === 'latest' && !tables.length}>{l}{v === 'latest' && !tables.length ? ' (add a table with a date column first)' : ''}</option>)}
      </select>
      {choice === 'typed' && <p className="text-xs text-[var(--color-muted)]">Who types it is set under “Entered by”.</p>}
      {choice === 'system' && (
        <label className="flex items-center gap-1.5 text-xs">System
          <select className={sel} value={field.source} onChange={(e) => onUpdate({ source: e.target.value as FieldDefinition['source'] })}>
            <option value="sap">SAP</option><option value="enovia">ENOVIA</option>
          </select>
          <span className="text-[var(--color-muted)]">— pick the attribute from the Name dropdown in the row.</span>
        </label>
      )}
      {choice === 'mrd' && (() => {
        const n = mrdDays(field.calc?.else) ?? 0
        const setN = (days: number) => onUpdate({ calc: { rules: [], else: { kind: 'operand', operand: days === 0 ? { kind: 'mrd' } : { kind: 'offset', base: { kind: 'mrd' }, days } } } })
        return (
          <div className="flex items-center gap-1.5 text-xs">MRD
            <select className={sel} value={n < 0 ? '-' : '+'} onChange={(e) => setN(Math.abs(n) * (e.target.value === '-' ? -1 : 1))} aria-label="Before or after MRD">
              <option value="-">minus</option><option value="+">plus</option>
            </select>
            <input type="number" min={0} className={`${sel} w-16`} value={Math.abs(n)} aria-label="Days"
              onChange={(e) => setN(Math.max(0, Math.round(Number(e.target.value) || 0)) * (n < 0 ? -1 : 1))} /> days
          </div>
        )
      })()}
      {choice === 'latest' && agg && (
        <div className="space-y-1 text-xs">
          {agg.sources.map((s, i) => {
            const t = tables.find((x) => x.key === s.table)
            return (
              <div key={i} className="flex flex-wrap items-center gap-1.5">
                {i > 0 && <span className="text-[var(--color-muted)]">or</span>}
                <select className={sel} value={s.table} aria-label="Table" onChange={(e) => {
                  const nt = tables.find((x) => x.key === e.target.value)
                  setSources(agg.sources.map((x, j) => (j === i ? { table: e.target.value, column: nt?.columns?.find((c) => c.type === 'date')?.key } : x)))
                }}>
                  {!t && <option value={s.table}>{s.table}</option>}
                  {tables.map((x) => <option key={x.key} value={x.key}>{x.label || x.key}</option>)}
                </select>
                <select className={sel} value={s.column ?? ''} aria-label="Date column" onChange={(e) => setSources(agg.sources.map((x, j) => (j === i ? { ...x, column: e.target.value } : x)))}>
                  {(t?.columns ?? []).filter((c) => c.type === 'date').map((c) => <option key={c.key} value={c.key}>{c.label || c.key}</option>)}
                </select>
                {agg.sources.length > 1 && <button type="button" className="text-[var(--color-muted)] hover:text-red-600" onClick={() => setSources(agg.sources.filter((_, j) => j !== i))} aria-label="Remove">✕</button>}
              </div>
            )
          })}
          <button type="button" className="text-[var(--color-accent)] hover:underline" onClick={() => {
            const t = tables[0]; setSources([...agg.sources, { table: t.key, column: t.columns?.find((c) => c.type === 'date')?.key }])
          }}>+ another table</button>
          {agg.where && <p className="text-[var(--color-muted)]">Only rows where {describeCondition(agg.where, (k) => allFields.find((f) => f.key === k)?.label || allFields.flatMap((f) => f.columns ?? []).find((c) => c.key === k)?.label || k)} (change under Advanced settings).</p>}
        </div>
      )}
      {choice === 'decided' && (
        <div className="space-y-1 text-xs">
          <p className="text-[var(--color-muted)]">The system writes that day's date by itself, once this holds:</p>
          {conditionEditor(field.stampDateWhen, (n) => onUpdate({ stampDateWhen: n }))}
        </div>
      )}
      {choice === 'decided' && !field.stampDateWhen && <p className="text-xs text-amber-700">Pick when above; until then no date is written.</p>}
      {choice !== 'typed' && (choice !== 'decided' || !!field.stampDateWhen) && <p className="text-xs text-[var(--color-muted)]">Now: {dateRuleText(field, allFields)}.</p>}
    </div>
  )
}

/** A date column's rule in one plain line. */
export function columnDateRuleText(c: TableColumn, cols: TableColumn[]): string {
  const label = (k: string) => cols.find((x) => x.key === k)?.label || k
  if (c.stampDateWhen) return `System writes the date the day ${describeCondition(c.stampDateWhen, label)}${c.stampFrom ? ` (copying “${label(c.stampFrom)}”)` : ''}`
  if (c.calc) return 'Calculated by the system'
  return `Typed in by ${c.enteredBy ?? 'the person filling the row'}`
}

/**
 * A date column: typed in, or written by the system the day another column of the row is filled (e.g. "Judged on" =
 * the day the PIC gives the judgment). A more detailed rule (set under Advanced) is shown in words and kept.
 */
export function ColumnDateSource({ col, cols, onChange }: { col: TableColumn; cols: TableColumn[]; onChange: (u: Partial<TableColumn>) => void }) {
  const w = col.stampDateWhen
  const simple = w && !('items' in w) && w.op === 'filled' && w.left.kind === 'field' && !w.anyRowOf ? w.left.key : null
  const value = !w ? '' : simple ?? '__rule'
  const others = cols.filter((c) => c.key !== col.key && c.label.trim())
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs" data-col-date-source={col.key}>
      <span className="text-[var(--color-muted)]">“{col.label || 'Date'}” comes from:</span>
      <select className={sel} value={value} aria-label={`${col.label || 'Date'}: where the date comes from`} onChange={(e) => {
        const v = e.target.value
        if (v === '__rule') return
        onChange(v ? { stampDateWhen: { left: { kind: 'field', key: v }, op: 'filled' }, enteredBy: 'System', stampFrom: undefined } : { stampDateWhen: undefined, stampFrom: undefined, enteredBy: col.enteredBy === 'System' ? undefined : col.enteredBy })
      }}>
        <option value="">Typed in by a person</option>
        {others.map((c) => <option key={c.key} value={c.key}>The day “{c.label}” is filled</option>)}
        {value === '__rule' && <option value="__rule">A rule (see below)</option>}
      </select>
      {w && <span className="text-[var(--color-muted)]">→ {columnDateRuleText(col, cols)}{value === '__rule' ? ' (change under Advanced settings)' : ''}.</span>}
    </div>
  )
}
