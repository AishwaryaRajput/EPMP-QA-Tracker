/**
 * Calculation editor: ordered IF / THEN steps and OTHERWISE, each giving a value (fixed, another field, a count of
 * rows, a total, a sum of two values, a formula …). The calculation is explained in words underneath and tried on
 * the answers typed into the form preview. It edits the engine's CalcSpec directly.
 */
import type { ActivityDefinition, CalcSpec, CalcValue, ConditionNode, Operand } from '../../domain'
import { Button, Icon } from '../../components'
import { conditionUnset } from '../../engine/rules'
import type { RuleExtra } from '../../engine/rules'
import { VALUE_KINDS, calcWords, kindOf, newValue, traceCalc } from './calcKit'
import type { ValueKind } from './calcKit'
import { readables } from './logic'
import { ConditionEditor } from './ConditionEditor'
import { inputCls, selectCls } from './styles'
import { names } from './words'
import { RoleChips } from './ui'
import { shownValue, typedValue } from './typedValues'

type Ctx = { rowOf?: string }

function OperandPicker({ def, ctx, value, onChange, allowNumber = true, label }: { def: Pick<ActivityDefinition, 'fields'>; ctx: Ctx; value: Operand; onChange: (o: Operand) => void; allowNumber?: boolean; label: string }) {
  // Today and the MRD have their own entries below
  const list = readables(def, ctx).filter((x) => !x.anyRowOf && x.special !== 'today' && x.special !== 'mrd')
  const groups = [...new Set(list.map((x) => x.group))]
  const id = value.kind === 'const' ? '__number' : value.kind === 'field' ? list.find((x) => x.operand.kind === 'field' && x.operand.key === value.key)?.id ?? '' : value.kind === 'latestDate' ? 'special:latestDate' : `__${value.kind}`
  return (
    <span className="inline-flex flex-1 items-center gap-1">
      <select className={`${selectCls} min-w-[140px] flex-1`} aria-label={label} value={id} onChange={(e) => {
        const v = e.target.value
        if (v === '__number') return onChange({ kind: 'const', value: 0 })
        if (v.startsWith('__')) return onChange({ kind: v.slice(2) } as Operand)
        const x = list.find((y) => y.id === v)
        if (x) onChange(x.operand)
      }}>
        {!id && <option value="">Choose…</option>}
        {allowNumber && <option value="__number">A number</option>}
        <option value="__today">Today</option><option value="__mrd">The MRD</option>
        {groups.map((g) => <optgroup key={g} label={g}>{list.filter((x) => x.group === g).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</optgroup>)}
      </select>
      {value.kind === 'const' && <input className={`${inputCls} w-20`} type="number" aria-label={`${label}: number`} value={String(value.value)} onChange={(e) => onChange({ kind: 'const', value: Number(e.target.value) || 0 })} />}
    </span>
  )
}

function ValueEditor({ def, ctx, value, onChange, options }: { def: Pick<ActivityDefinition, 'fields'>; ctx: Ctx; value: CalcValue; onChange: (v: CalcValue) => void; options?: string[] }) {
  const n = names(def)
  const tables = def.fields.filter((f) => f.type === 'table')
  const kind = kindOf(value)
  const numbers = def.fields.filter((f) => f.type === 'number' || f.type === 'percent')
  return (
    <div className="space-y-1.5">
      <select className={selectCls} value={kind} aria-label="The value" onChange={(e) => onChange(newValue(e.target.value as ValueKind, def, ctx.rowOf))}>
        {VALUE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
      </select>
      {value.kind === 'const' && (options?.length
        ? <select className={selectCls} aria-label="Fixed value" value={String(value.value)} onChange={(e) => onChange({ kind: 'const', value: e.target.value })}>{!options.includes(String(value.value)) && <option value="">Choose…</option>}{options.map((o) => <option key={o}>{o}</option>)}</select>
        : <input className={inputCls} aria-label="Fixed value" value={shownValue(value.value)} placeholder="e.g. Closed, 0, true" title="A number is kept as a number; true / false as yes / no; in quotes, as text"
          onChange={(e) => onChange({ kind: 'const', value: typedValue(e.target.value) ?? '' })} />)}
      {value.kind === 'operand' && <OperandPicker def={def} ctx={ctx} value={value.operand} allowNumber={false} label="Copy the value of" onChange={(operand) => onChange({ ...value, operand })} />}
      {value.kind === 'math' && (
        <div className="flex flex-wrap items-center gap-1">
          <OperandPicker def={def} ctx={ctx} value={value.left} label="First value" onChange={(left) => onChange({ ...value, left })} />
          <select className={`${selectCls} w-[110px]`} value={value.op} aria-label="Operation" onChange={(e) => onChange({ ...value, op: e.target.value as '+' })}><option value="+">plus</option><option value="-">minus</option><option value="*">times</option><option value="/">divided by</option></select>
          <OperandPicker def={def} ctx={ctx} value={value.right} label="Second value" onChange={(right) => onChange({ ...value, right })} />
        </div>
      )}
      {value.kind === 'percent' && (
        <div className="flex flex-wrap items-center gap-1 text-[12px]">
          <select className={`${selectCls} flex-1`} value={value.part} aria-label="Part" onChange={(e) => onChange({ ...value, part: e.target.value })}>{numbers.map((f) => <option key={f.key} value={f.key}>{n.field(f.key)}</option>)}</select>
          <span>out of</span>
          <select className={`${selectCls} flex-1`} value={value.total} aria-label="Total" onChange={(e) => onChange({ ...value, total: e.target.value })}>{numbers.map((f) => <option key={f.key} value={f.key}>{n.field(f.key)}</option>)}</select>
        </div>
      )}
      {value.kind === 'formula' && <input className={inputCls} value={value.expr} aria-label="Formula" placeholder="({ok_count} + {ng_count}) * 100 / {total}" onChange={(e) => onChange({ ...value, expr: e.target.value })} />}
      {value.kind === 'formula' && <div className="text-[11px] text-[var(--color-muted)]">Field names in braces, e.g. {'{'}{def.fields.find((f) => f.type === 'number')?.key ?? 'total'}{'}'}. Numbers, + − × ÷ and brackets; IF(…) and IFS(…) work too.</div>}
      {value.kind === 'matchPct' && (
        <div className="space-y-1">
          {value.pairs.map((p, i) => (
            <div key={i} className="flex items-center gap-1 text-[11.5px]">
              {[0, 1].map((side) => (
                <select key={side} className={`${selectCls} flex-1`} value={p[side]} aria-label={side ? 'Compared with' : 'Field'} onChange={(e) => onChange({ ...value, pairs: value.pairs.map((x, j) => (j === i ? (side ? [x[0], e.target.value] : [e.target.value, x[1]]) as [string, string] : x)) })}>
                  <option value="">Choose…</option>{def.fields.filter((f) => f.type !== 'table').map((f) => <option key={f.key} value={f.key}>{n.field(f.key)}</option>)}
                </select>
              ))}
              <button type="button" onClick={() => onChange({ ...value, pairs: value.pairs.filter((_, j) => j !== i) })} className="text-[#98a2b3] hover:text-[#b42318]" aria-label="Remove pair"><Icon name="close" size={12} /></button>
            </div>
          ))}
          <button type="button" className="text-[11px] font-semibold text-[var(--color-accent)]" onClick={() => onChange({ ...value, pairs: [...value.pairs, ['', '']] })}>+ A pair (e.g. Vendor’s answer and PIC’s answer)</button>
        </div>
      )}
      {(value.kind === 'percent' || value.kind === 'math' || value.kind === 'matchPct' || value.kind === 'formula') && (
        <label className="flex items-center gap-1.5 text-[11.5px] text-[var(--color-muted)]">
          Rounded to
          <input type="number" min={0} max={6} className={`${inputCls} w-16`} aria-label="Decimals" value={value.decimals ?? ''}
            placeholder={String({ percent: 1, math: 0, matchPct: 0, formula: 2 }[value.kind])}
            onChange={(e) => { const { decimals: _d, ...rest } = value; void _d; onChange(e.target.value === '' ? rest : { ...rest, decimals: Math.max(0, Math.round(Number(e.target.value))) }) }} />
          decimals <span className="text-[10.5px]">(empty: the usual {({ percent: 1, math: 0, matchPct: 0, formula: 2 })[value.kind]})</span>
        </label>
      )}
      {value.kind === 'aggregate' && (
        <div className="space-y-1.5 rounded-lg border border-[var(--color-border)] bg-white p-2">
          {value.fn === 'count'
            ? <RoleChips roles={tables.map((t) => t.key)} labelOf={(k) => n.field(k)} value={value.sources.map((s) => s.table)} onChange={(keys) => onChange({ ...value, sources: keys.map((table) => ({ table })) })} />
            : value.sources.map((s, i) => (
              <div key={i} className="flex items-center gap-1">
                <select className={`${selectCls} flex-1`} value={s.table} aria-label="Table" onChange={(e) => onChange({ ...value, sources: value.sources.map((x, k) => (k === i ? { table: e.target.value, column: tables.find((t) => t.key === e.target.value)?.columns?.[0]?.key } : x)) })}>{tables.map((t) => <option key={t.key} value={t.key}>{n.field(t.key)}</option>)}</select>
                <select className={`${selectCls} flex-1`} value={s.column ?? ''} aria-label="Column" onChange={(e) => onChange({ ...value, sources: value.sources.map((x, k) => (k === i ? { ...x, column: e.target.value } : x)) })}>{(tables.find((t) => t.key === s.table)?.columns ?? []).map((c) => <option key={c.key} value={c.key}>{n.column(s.table, c.key)}</option>)}</select>
                {value.sources.length > 1 && <button type="button" onClick={() => onChange({ ...value, sources: value.sources.filter((_, k) => k !== i) })} className="text-[#98a2b3] hover:text-[#b42318]" aria-label="Remove"><Icon name="close" size={13} /></button>}
              </div>
            ))}
          {value.fn !== 'count' && <button type="button" className="text-[11px] font-semibold text-[var(--color-accent)]" onClick={() => onChange({ ...value, sources: [...value.sources, { table: tables[0]?.key ?? '', column: tables[0]?.columns?.[0]?.key }] })}>+ Another column (tried in order)</button>}
          {value.sources[0] && (
            <div>
              <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">Only rows where</span>
              <ConditionEditor def={def} rowOf={value.sources[0].table} hostRowOf={ctx.rowOf} value={value.where} onChange={(w) => onChange({ ...value, where: conditionUnset(w) ? undefined : w })} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function CalcEditor({ def, calc, onChange, rowOf, options, fieldKey, sample }: {
  def: ActivityDefinition; calc: CalcSpec | undefined; onChange: (c: CalcSpec) => void; rowOf?: string; options?: string[]
  /** The calculated field itself (to try the calculation on the preview's answers). Absent for a column's calculation. */
  fieldKey?: string
  sample?: { answers: Record<string, any>; extra?: RuleExtra }
}) {
  const ctx: Ctx = { rowOf }
  const c: CalcSpec = calc ?? { rules: [], else: { kind: 'blank' } }
  const setRule = (i: number, r: { when: ConditionNode; value: CalcValue } | null) => onChange({ ...c, rules: r === null ? c.rules.filter((_, k) => k !== i) : c.rules.map((x, k) => (k === i ? r : x)) })
  const move = (i: number, d: -1 | 1) => { const rs = [...c.rules]; const j = i + d; if (j < 0 || j >= rs.length) return; [rs[i], rs[j]] = [rs[j], rs[i]]; onChange({ ...c, rules: rs }) }
  const trace = fieldKey && sample ? traceCalc(def, fieldKey, sample.answers, sample.extra) : null
  const show = (v: unknown) => (v === undefined || v === null || v === '' ? 'empty' : typeof v === 'object' ? JSON.stringify(v) : String(v))
  return (
    <div className="space-y-2" data-calc-editor>
      {c.rules.length === 0 && kindOf(c.else) === 'blank' && (
        <div className="flex flex-wrap gap-1">
          <span className="w-full text-[11px] text-[var(--color-muted)]">Start from:</span>
          <button type="button" className="rounded-full border border-[var(--color-border)] bg-white px-2 py-0.5 text-[11px] hover:border-[var(--color-accent)]" onClick={() => onChange({ rules: [], else: newValue('aggregate:count', def, rowOf) })}>Count rows of a table…</button>
          <button type="button" className="rounded-full border border-[var(--color-border)] bg-white px-2 py-0.5 text-[11px] hover:border-[var(--color-accent)]" onClick={() => onChange({ rules: [{ when: { op: 'AND', items: [] }, value: { kind: 'const', value: options?.[0] ?? '' } }], else: { kind: 'const', value: options?.[1] ?? '' } })}>A status from IF / THEN…</button>
          <button type="button" className="rounded-full border border-[var(--color-border)] bg-white px-2 py-0.5 text-[11px] hover:border-[var(--color-accent)]" onClick={() => onChange({ rules: [], else: newValue('math', def, rowOf) })}>Add two values…</button>
          <button type="button" className="rounded-full border border-[var(--color-border)] bg-white px-2 py-0.5 text-[11px] hover:border-[var(--color-accent)]" onClick={() => onChange({ rules: [], else: { kind: 'formula', expr: '' } })}>A formula…</button>
        </div>
      )}
      {c.rules.map((r, i) => (
        <div key={i} className={`rounded-xl border p-2 ${trace && trace.step === i ? 'border-[#32d583] bg-[#f6fef9]' : 'border-[var(--color-border)] bg-[var(--color-surface)]'}`}>
          <div className="mb-1 flex items-center gap-1">
            <span className="text-[10.5px] font-bold uppercase tracking-wide text-[#175cd3]">{i === 0 ? 'If' : 'Else if'}</span>
            {trace && trace.step === i && <span className="rounded-full bg-[#ecfdf3] px-1.5 text-[10px] font-semibold text-[#067647]">applies now</span>}
            <span className="ml-auto flex gap-0.5">
              <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="p-0.5 text-[#475467] disabled:opacity-30" aria-label="Move step up"><Icon name="chevron-up" size={13} /></button>
              <button type="button" disabled={i === c.rules.length - 1} onClick={() => move(i, 1)} className="p-0.5 text-[#475467] disabled:opacity-30" aria-label="Move step down"><Icon name="chevron-down" size={13} /></button>
              <button type="button" onClick={() => setRule(i, null)} className="p-0.5 text-[#98a2b3] hover:text-[#b42318]" aria-label="Remove step"><Icon name="close" size={13} /></button>
            </span>
          </div>
          <ConditionEditor def={def} rowOf={rowOf} value={r.when} showWords={false} onChange={(when) => setRule(i, { ...r, when })} />
          <div className="mt-1.5"><span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wide text-[#175cd3]">Then the value is</span>
            <ValueEditor def={def} ctx={ctx} value={r.value} options={options} onChange={(value) => setRule(i, { ...r, value })} /></div>
        </div>
      ))}
      <Button size="sm" variant="secondary" onClick={() => onChange({ ...c, rules: [...c.rules, { when: { op: 'AND', items: [] }, value: { kind: 'const', value: options?.[0] ?? '' } }] })}>+ Add an IF step</Button>
      <div className={`rounded-xl border p-2 ${trace && trace.step === 'else' && c.rules.length ? 'border-[#32d583] bg-[#f6fef9]' : 'border-[var(--color-border)] bg-[var(--color-surface)]'}`}>
        <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wide text-[#175cd3]">{c.rules.length ? 'Otherwise the value is' : 'The value is'}</span>
        <ValueEditor def={def} ctx={ctx} value={c.else ?? { kind: 'blank' }} options={options} onChange={(v) => onChange({ ...c, else: v })} />
      </div>
      <div className="rounded-lg bg-white px-2.5 py-2 text-[11.5px] leading-snug text-[var(--color-ink-muted)]">
        <b className="text-[var(--color-text)]">How it is worked out.</b>
        <ol className="m-0 mt-0.5 list-decimal space-y-0.5 pl-4">{calcWords(c, def, ctx).map((l, i) => <li key={i}>{l}</li>)}</ol>
      </div>
      {trace && (
        <div className={`rounded-lg px-2.5 py-1.5 text-[11.5px] ${trace.error ? 'bg-[#fef3f2] text-[#b42318]' : 'bg-[#eff4ff] text-[#1d3a8a]'}`} data-calc-trace>
          {trace.error ? `It cannot be worked out yet: ${trace.error}` : <>With the answers in the form preview now: <b>{show(trace.value)}</b>{c.rules.length ? <> ({trace.step === 'else' ? 'no IF step applies, so OTHERWISE' : `step ${(trace.step as number) + 1} applies`})</> : null}. Change the answers in the preview to try other cases.</>}
        </div>
      )}
    </div>
  )
}
