/**
 * Activity Builder → "All settings": every setting of an activity, a field or a table column (settings/schema), each
 * with its own control — yes / no, a choice, a list, a condition, a calculation, nested settings (e.g. a table's review
 * steps). Settings already given are listed; "Add a setting" offers the others. Nothing is hidden from the Admin: what
 * the engine can do, the Admin can set here, also for an activity built from scratch.
 */
import { useId, useState } from 'react'
import type { ActivityParameter, FieldDefinition, TableColumn } from '../../../domain'
import { PERSONAS } from '../../../store/personaStore'
import { useQAStore } from '../../../store/qaStore'
import { SCHEMAS, defaultFor, newObject, validateSetting } from './schema'
import type { Kind, PropSpec, SchemaId } from './schema'

export interface SettingsCtx {
  fields: FieldDefinition[]
  /** The table being edited (its columns are offered as "column"). */
  columns?: TableColumn[]
  masterLists: { id: string; name: string }[]
  activities: { id: string; name: string }[]
  parameters?: ActivityParameter[]
}
type Obj = Record<string, any>

const box = 'rounded border border-[var(--color-border)] bg-white px-1.5 py-0.5 text-[11px] text-[var(--color-text)] focus:outline-none focus:ring-1 focus:ring-[var(--color-accent)]'
const mini = 'rounded px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--color-accent)] hover:bg-[var(--color-secondary)]'

/** The collapsible "All settings" box of one object. */
export function SettingsPanel({ schema, value, onChange, ctx, title = 'All settings' }: { schema: SchemaId; value: Obj; onChange: (next: Obj) => void; ctx: SettingsCtx; title?: string }) {
  const [open, setOpen] = useState(false)
  const set = SCHEMAS[schema].filter((p) => !p.elsewhere && value[p.key] !== undefined && value[p.key] !== null).length
  return (
    <div className="rounded border border-dashed border-[var(--color-border)] bg-[var(--color-surface)]/40" data-all-settings={schema}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between px-2 py-1 text-left text-[11px] font-semibold text-[var(--color-text)]">
        <span>{title} <span className="font-normal text-[var(--color-muted)]">({set} set)</span></span>
        <span className="text-[var(--color-muted)]">{open ? '▲' : '▼'}</span>
      </button>
      {open && <div className="border-t border-[var(--color-border)] p-2"><SettingsBody schema={schema} value={value} onChange={onChange} ctx={ctx} searchable /></div>}
    </div>
  )
}

/** The settings of one object: the given ones with their controls, then "Add a setting". */
export function SettingsBody({ schema, value, onChange, ctx, searchable }: { schema: SchemaId; value: Obj; onChange: (next: Obj) => void; ctx: SettingsCtx; searchable?: boolean }) {
  const [q, setQ] = useState('')
  const props = SCHEMAS[schema].filter((p) => !p.elsewhere)
  const has = (p: PropSpec) => value[p.key] !== undefined && value[p.key] !== null
  const match = (p: PropSpec) => !q || `${p.label} ${p.key} ${p.help ?? ''}`.toLowerCase().includes(q.toLowerCase())
  const given = props.filter((p) => (has(p) || p.req) && match(p))
  const rest = props.filter((p) => !has(p) && !p.req)
  const put = (key: string, v: unknown) => { const o = { ...value }; if (v === undefined) delete o[key]; else o[key] = v; onChange(o) }
  return (
    <div className="space-y-1.5">
      {searchable && <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a setting…" aria-label="Find a setting" className={`${box} w-full`} />}
      {given.map((p) => {
        const problems = validateSetting(p.kind, value[p.key], p.label)
        return (
          <div key={p.key} className="grid grid-cols-[minmax(140px,220px)_1fr_auto] items-start gap-2" data-setting={p.key}>
            <label className="pt-0.5 text-[11px] text-[var(--color-text)]" title={p.help ? `${p.help} (${p.key})` : p.key}>{p.label}{p.req && <span className="text-rose-600"> *</span>}</label>
            <div className="min-w-0">
              <Editor kind={p.kind} value={value[p.key]} onChange={(v) => put(p.key, v)} ctx={ctx} label={p.label} />
              {problems.length > 0 && <div className="mt-0.5 text-[10px] text-rose-600">{problems[0]}</div>}
            </div>
            {!p.req ? <button type="button" onClick={() => put(p.key, undefined)} className="px-1 text-[12px] text-[var(--color-muted)] hover:text-rose-600" aria-label={`Remove ${p.label}`} title="Remove this setting">×</button> : <span />}
          </div>
        )
      })}
      {rest.length > 0 && (
        <select value="" onChange={(e) => { const p = rest.find((x) => x.key === e.target.value); if (p) put(p.key, defaultFor(p.kind)) }} className={`${box} text-[var(--color-accent)]`} aria-label="Add a setting">
          <option value="">+ Add a setting…</option>
          {rest.filter(match).map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
      )}
    </div>
  )
}

/** Names a rule can read: the fields, the table's columns, "table.column", and the row's own state. */
function keyOptions(ctx: SettingsCtx): { v: string; l: string }[] {
  const out = ctx.fields.map((f) => ({ v: f.key, l: f.label }))
  for (const c of ctx.columns ?? []) out.push({ v: c.key, l: `${c.label} (column)` })
  for (const f of ctx.fields) for (const c of f.columns ?? []) out.push({ v: `${f.key}.${c.key}`, l: `${f.label} › ${c.label}` })
  out.push({ v: '_stage', l: 'Row\'s review step (-1 = with the filler)' }, { v: '_note', l: 'Row sent back (note)' })
  return out
}

function KeyInput({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: { v: string; l: string }[]; label: string }) {
  const id = useId()
  return (
    <>
      <input list={id} value={value ?? ''} onChange={(e) => onChange(e.target.value)} className={`${box} w-full`} aria-label={label} />
      <datalist id={id}>{options.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}</datalist>
    </>
  )
}
function TextsInput({ value, onChange, label }: { value: string[]; onChange: (v: string[]) => void; label: string }) {
  const [raw, setRaw] = useState((value ?? []).join(', '))
  return <input value={raw} onChange={(e) => setRaw(e.target.value)} onBlur={() => onChange(raw.split(',').map((s) => s.trim()).filter(Boolean))} placeholder="comma-separated" className={`${box} w-full`} aria-label={label} />
}
function Toggles({ options, value, onChange }: { options: { v: string; l: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  const cur = value ?? []
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => {
        const on = cur.includes(o.v)
        return <button key={o.v} type="button" aria-pressed={on} onClick={() => onChange(on ? cur.filter((x) => x !== o.v) : [...cur, o.v])}
          className={`rounded-full border px-1.5 py-0.5 text-[10.5px] ${on ? 'border-[var(--color-accent)] bg-[var(--color-secondary)] text-[var(--color-accent)]' : 'border-[var(--color-border)] text-[var(--color-muted)]'}`}>{o.l}</button>
      })}
    </div>
  )
}
function JsonInput({ value, onChange, label }: { value: unknown; onChange: (v: unknown) => void; label: string }) {
  const [raw, setRaw] = useState(JSON.stringify(value ?? null, null, 1))
  const [err, setErr] = useState('')
  return (
    <div>
      <textarea value={raw} onChange={(e) => setRaw(e.target.value)} onBlur={() => { try { onChange(JSON.parse(raw)); setErr('') } catch { setErr('Not valid: check brackets and quotes.') } }} rows={3} className={`${box} w-full font-mono`} aria-label={label} />
      {err && <div className="text-[10px] text-rose-600">{err}</div>}
    </div>
  )
}

/** The control for one setting, by its kind. */
export function Editor({ kind, value, onChange, ctx, label }: { kind: Kind; value: any; onChange: (v: any) => void; ctx: SettingsCtx; label: string }) {
  const roleOpts = (system?: boolean) => [...(system ? [{ v: 'System', l: 'System' }] : []), ...PERSONAS.map((p) => ({ v: p.id as string, l: p.label }))]
  const colOpts = (ctx.columns ?? []).map((c) => ({ v: c.key, l: c.label || c.key }))
  const fieldOpts = ctx.fields.map((f) => ({ v: f.key, l: f.label || f.key }))
  const pick = (opts: { v: string; l: string }[], blank = true) => (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} className={`${box} w-full`} aria-label={label}>
      {blank && <option value="">—</option>}
      {opts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
      {value && !opts.some((o) => o.v === value) && <option value={value}>{value}</option>}
    </select>
  )
  switch (kind.t) {
    case 'bool': return <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
    case 'text': return <input value={value ?? ''} onChange={(e) => onChange(e.target.value)} className={`${box} w-full`} aria-label={label} />
    case 'longText': return <textarea value={value ?? ''} onChange={(e) => onChange(e.target.value)} rows={2} className={`${box} w-full`} aria-label={label} />
    case 'number': return <input type="number" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} className={`${box} w-28`} aria-label={label} />
    case 'select': return pick(kind.options.map((o) => ({ v: o, l: kind.labels?.[o] ?? o })), false)
    case 'multi': return <Toggles options={kind.options.map((o) => ({ v: o, l: o }))} value={value} onChange={onChange} />
    case 'texts': return <TextsInput value={value} onChange={onChange} label={label} />
    case 'role': return pick(roleOpts(kind.system))
    case 'roles': return <Toggles options={roleOpts(kind.system)} value={value} onChange={onChange} />
    case 'field': return pick(fieldOpts)
    case 'fields': return <Toggles options={fieldOpts} value={value} onChange={onChange} />
    case 'column': return colOpts.length ? pick(colOpts) : <KeyInput value={value} onChange={onChange} options={keyOptions(ctx)} label={label} />
    case 'columns': return colOpts.length ? <Toggles options={colOpts} value={value} onChange={onChange} /> : <TextsInput value={value} onChange={onChange} label={label} />
    case 'key': return <KeyInput value={value} onChange={onChange} options={keyOptions(ctx)} label={label} />
    case 'masterList': return pick(ctx.masterLists.map((m) => ({ v: m.id, l: m.name })))
    case 'activity': return pick(ctx.activities.map((a) => ({ v: a.id, l: a.name })))
    case 'condition': return <ConditionEditor node={value} onChange={onChange} ctx={ctx} />
    case 'colCondition': return (
      <div className="flex flex-wrap items-center gap-1 text-[11px]">
        <span className="text-[var(--color-muted)]">column</span>
        <span className="w-40"><Editor kind={{ t: 'column' }} value={value?.column} onChange={(c) => onChange({ column: c ?? '', equals: value?.equals ?? [] })} ctx={ctx} label={`${label}: column`} /></span>
        <span className="text-[var(--color-muted)]">is one of</span>
        <span className="w-48"><TextsInput value={value?.equals ?? []} onChange={(eq) => onChange({ column: value?.column ?? '', equals: eq })} label={`${label}: values`} /></span>
      </div>
    )
    case 'calc': return <CalcEditor calc={value} onChange={onChange} ctx={ctx} />
    case 'operand': return <OperandEditor op={value} onChange={onChange} ctx={ctx} />
    case 'map': return <MapEditor kind={kind.value} value={value ?? {}} onChange={onChange} ctx={ctx} label={label} />
    case 'obj': return <div className="rounded border border-[var(--color-border)] bg-white p-1.5"><SettingsBody schema={kind.schema} value={value ?? {}} onChange={onChange} ctx={ctx} /></div>
    case 'objs': return <ObjList schema={kind.schema} value={value ?? []} onChange={onChange} ctx={ctx} />
    case 'union': {
      const tagv = value?.[kind.tag] as string | undefined
      const s = tagv ? (kind.variants[tagv] as SchemaId | undefined) : undefined
      return (
        <div className="space-y-1">
          <select value={tagv ?? ''} onChange={(e) => onChange({ ...newObject(kind.variants[e.target.value] as SchemaId), [kind.tag]: e.target.value })} className={box} aria-label={label}>
            {Object.keys(kind.variants).map((v) => <option key={v} value={v}>{kind.labels?.[v] ?? v}</option>)}
          </select>
          {s && <div className="rounded border border-[var(--color-border)] bg-white p-1.5"><SettingsBody schema={s} value={value} onChange={onChange} ctx={ctx} /></div>}
        </div>
      )
    }
    case 'json': return <JsonInput value={value} onChange={onChange} label={label} />
  }
}

function ObjList({ schema, value, onChange, ctx }: { schema: SchemaId; value: Obj[]; onChange: (v: Obj[]) => void; ctx: SettingsCtx }) {
  const move = (i: number, d: -1 | 1) => { const n = [...value]; [n[i], n[i + d]] = [n[i + d], n[i]]; onChange(n) }
  return (
    <div className="space-y-1">
      {value.map((o, i) => (
        <div key={i} className="rounded border border-[var(--color-border)] bg-white p-1.5">
          <div className="mb-1 flex items-center justify-between text-[10.5px] text-[var(--color-muted)]">
            <span>#{i + 1}{typeof o.label === 'string' && o.label ? ` · ${o.label}` : ''}</span>
            <span className="flex gap-1">
              <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="disabled:opacity-30" aria-label="Move up">▲</button>
              <button type="button" disabled={i === value.length - 1} onClick={() => move(i, 1)} className="disabled:opacity-30" aria-label="Move down">▼</button>
              <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="hover:text-rose-600" aria-label="Remove">×</button>
            </span>
          </div>
          <SettingsBody schema={schema} value={o} onChange={(x) => onChange(value.map((y, j) => (j === i ? x : y)))} ctx={ctx} />
        </div>
      ))}
      <button type="button" onClick={() => onChange([...value, newObject(schema)])} className={mini}>+ Add</button>
    </div>
  )
}

function MapEditor({ kind, value, onChange, ctx, label }: { kind: Kind; value: Record<string, any>; onChange: (v: Record<string, any>) => void; ctx: SettingsCtx; label: string }) {
  const [newKey, setNewKey] = useState('')
  const entries = Object.entries(value)
  return (
    <div className="space-y-1">
      {entries.map(([key, v]) => (
        <div key={key} className="flex items-center gap-1">
          <span className="min-w-[90px] rounded bg-[var(--color-surface)] px-1.5 py-0.5 text-[11px]">{key}</span>
          <span className="text-[var(--color-muted)]">→</span>
          <span className="flex-1"><Editor kind={kind} value={v} onChange={(x) => onChange({ ...value, [key]: x })} ctx={ctx} label={`${label}: ${key}`} /></span>
          <button type="button" onClick={() => { const o = { ...value }; delete o[key]; onChange(o) }} className="px-1 text-[var(--color-muted)] hover:text-rose-600" aria-label={`Remove ${key}`}>×</button>
        </div>
      ))}
      <div className="flex items-center gap-1">
        <input value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder="value / name" className={`${box} w-32`} aria-label={`${label}: new entry`} />
        <button type="button" disabled={!newKey.trim()} onClick={() => { onChange({ ...value, [newKey.trim()]: defaultFor(kind) }); setNewKey('') }} className={`${mini} disabled:opacity-40`}>+ Add</button>
      </div>
    </div>
  )
}

// ── Conditions ─────────────────────────────────────────────────────────────────────────────────────────────────────
const OP_WORDS: [string, string][] = [['=', 'is'], ['!=', 'is not'], ['>', '>'], ['>=', '≥'], ['<', '<'], ['<=', '≤'], ['contains', 'contains'], ['oneOf', 'is one of'], ['filled', 'is filled'], ['blank', 'is blank']]
const NO_RIGHT = ['filled', 'blank', 'oneOf']

/** A condition: one comparison, or an AND / OR group of them (groups inside groups). */
export function ConditionEditor({ node, onChange, ctx }: { node: any; onChange: (n: any) => void; ctx: SettingsCtx }) {
  const cur = node ?? { op: 'AND', items: [] }
  if (!('items' in cur)) {
    return (
      <div className="space-y-1">
        <Comparison c={cur} onChange={onChange} ctx={ctx} />
        <button type="button" onClick={() => onChange({ op: 'AND', items: [cur, newComparison()] })} className={mini}>+ and / or…</button>
      </div>
    )
  }
  const items: any[] = cur.items
  const setItem = (i: number, x: any) => onChange({ ...cur, items: items.map((y, j) => (j === i ? x : y)) })
  return (
    <div className="space-y-1 rounded border-l-2 border-[var(--color-accent)]/40 pl-1.5">
      <div className="flex items-center gap-1 text-[10.5px] text-[var(--color-muted)]">
        <select value={cur.op} onChange={(e) => onChange({ ...cur, op: e.target.value })} className={box} aria-label="All or any">
          <option value="AND">All of these hold</option>
          <option value="OR">Any of these holds</option>
        </select>
        {items.length === 0 && <span>(no condition yet: always true for "all", never for "any")</span>}
      </div>
      {items.map((x, i) => (
        <div key={i} className="flex items-start gap-1">
          <div className="min-w-0 flex-1">{'items' in x ? <ConditionEditor node={x} onChange={(y) => setItem(i, y)} ctx={ctx} /> : <Comparison c={x} onChange={(y) => setItem(i, y)} ctx={ctx} />}</div>
          <button type="button" onClick={() => onChange({ ...cur, items: items.filter((_, j) => j !== i) })} className="px-1 text-[var(--color-muted)] hover:text-rose-600" aria-label="Remove condition">×</button>
        </div>
      ))}
      <div className="flex gap-1">
        <button type="button" onClick={() => onChange({ ...cur, items: [...items, newComparison()] })} className={mini}>+ Condition</button>
        <button type="button" onClick={() => onChange({ ...cur, items: [...items, { op: cur.op === 'AND' ? 'OR' : 'AND', items: [newComparison()] }] })} className={mini}>+ Group</button>
      </div>
    </div>
  )
}
const newComparison = () => ({ left: { kind: 'field', key: '' }, op: 'filled' })

function Comparison({ c, onChange, ctx }: { c: any; onChange: (c: any) => void; ctx: SettingsCtx }) {
  const tables = ctx.fields.filter((f) => f.type === 'table')
  return (
    <div className="flex flex-wrap items-center gap-1 text-[11px]">
      <OperandEditor op={c.left} onChange={(left) => onChange({ ...c, left })} ctx={ctx} />
      <select value={c.op} onChange={(e) => { const op = e.target.value; const o: any = { ...c, op }; if (NO_RIGHT.includes(op)) delete o.right; else if (!o.right) o.right = { kind: 'const', value: '' }; if (op !== 'oneOf') delete o.list; else o.list ??= []; onChange(o) }} className={box} aria-label="Operator">
        {OP_WORDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {c.op === 'oneOf' ? <span className="w-48"><TextsInput value={c.list ?? []} onChange={(list) => onChange({ ...c, list })} label="Values" /></span>
        : !NO_RIGHT.includes(c.op) && <OperandEditor op={c.right} onChange={(right) => onChange({ ...c, right })} ctx={ctx} />}
      <select value={c.anyRowOf ?? ''} onChange={(e) => { const o = { ...c }; if (e.target.value) o.anyRowOf = e.target.value; else delete o.anyRowOf; onChange(o) }} className={`${box} text-[var(--color-muted)]`} aria-label="On any row of" title="The left side read from each row of a table: true if any row holds">
        <option value="">(on the form / this row)</option>
        {tables.map((t) => <option key={t.key} value={t.key}>on any row of {t.label}</option>)}
      </select>
    </div>
  )
}

const OPERAND_KINDS: [string, string][] = [['field', 'Field / column'], ['const', 'Value'], ['today', 'Today'], ['mrd', 'MRD'], ['offset', 'Date ± days'], ['latestDate', 'Latest date on the form'], ['plannedStart', 'Planned start'], ['plannedEnd', 'Planned end'], ['part', 'Part attribute'], ['param', 'Activity number'], ['groupStatus', 'Review loop status']]
function newOperand(kind: string): any {
  switch (kind) {
    case 'field': return { kind, key: '' }
    case 'const': return { kind, value: '' }
    case 'offset': return { kind, base: { kind: 'mrd' }, days: 0 }
    case 'part': return { kind, attr: '' }
    case 'param': return { kind, key: '' }
    case 'groupStatus': return { kind, groupId: '' }
    default: return { kind }
  }
}
/** What a condition or calculation reads: a field or row cell, a value, today, the MRD, a date ± days … */
export function OperandEditor({ op, onChange, ctx }: { op: any; onChange: (o: any) => void; ctx: SettingsCtx }) {
  const o = op ?? { kind: 'const', value: '' }
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <select value={o.kind} onChange={(e) => onChange(newOperand(e.target.value))} className={box} aria-label="Reads">
        {OPERAND_KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {o.kind === 'field' && <span className="w-40"><KeyInput value={o.key} onChange={(key) => onChange({ ...o, key })} options={keyOptions(ctx)} label="Field" /></span>}
      {o.kind === 'field' && (o.attr || ctx.fields.some((f) => f.key === o.key && f.override)) && (
        <select value={o.attr ?? 'value'} onChange={(e) => onChange({ ...o, attr: e.target.value === 'value' ? undefined : e.target.value })} className={box} aria-label="Which value">
          <option value="value">final value</option><option value="systemValue">system value</option><option value="overrideValue">override</option><option value="isOverridden">is overridden</option>
        </select>
      )}
      {o.kind === 'const' && (
        <>
          <select value={typeof o.value} onChange={(e) => onChange({ ...o, value: e.target.value === 'number' ? Number(o.value) || 0 : e.target.value === 'boolean' ? true : String(o.value) })} className={box} aria-label="Value type">
            <option value="string">text</option><option value="number">number</option><option value="boolean">yes / no</option>
          </select>
          {typeof o.value === 'boolean'
            ? <select value={String(o.value)} onChange={(e) => onChange({ ...o, value: e.target.value === 'true' })} className={box} aria-label="Value"><option value="true">yes</option><option value="false">no</option></select>
            : <input value={String(o.value)} type={typeof o.value === 'number' ? 'number' : 'text'} onChange={(e) => onChange({ ...o, value: typeof o.value === 'number' ? Number(e.target.value) : e.target.value })} className={`${box} w-28`} aria-label="Value" />}
        </>
      )}
      {o.kind === 'offset' && (
        <>
          <span className="text-[var(--color-muted)]">(</span><OperandEditor op={o.base} onChange={(base) => onChange({ ...o, base })} ctx={ctx} /><span className="text-[var(--color-muted)]">)</span>
          {typeof o.days === 'number'
            ? <input type="number" value={o.days} onChange={(e) => onChange({ ...o, days: Number(e.target.value) })} className={`${box} w-16`} aria-label="Days" title="Days; negative = before" />
            : <span className="inline-flex items-center gap-1"><select value={o.days.param} onChange={(e) => onChange({ ...o, days: { ...o.days, param: e.target.value } })} className={box} aria-label="Days from setting">{(ctx.parameters ?? []).map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}{!(ctx.parameters ?? []).some((p) => p.key === o.days.param) && <option value={o.days.param}>{o.days.param}</option>}</select>
              <label className="text-[10px]"><input type="checkbox" checked={!!o.days.negate} onChange={(e) => onChange({ ...o, days: { ...o.days, negate: e.target.checked || undefined } })} /> minus</label></span>}
          <button type="button" onClick={() => onChange({ ...o, days: typeof o.days === 'number' ? { param: ctx.parameters?.[0]?.key ?? '' } : 0 })} className={mini} title="Days typed, or from an activity number">{typeof o.days === 'number' ? 'days from a setting' : 'typed days'}</button>
          <span className="text-[var(--color-muted)]">days</span>
        </>
      )}
      {o.kind === 'part' && <input value={o.attr} onChange={(e) => onChange({ ...o, attr: e.target.value })} placeholder="e.g. department" className={`${box} w-32`} aria-label="Part attribute" />}
      {o.kind === 'param' && <select value={o.key} onChange={(e) => onChange({ ...o, key: e.target.value })} className={box} aria-label="Activity number"><option value="">—</option>{(ctx.parameters ?? []).map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}{o.key && !(ctx.parameters ?? []).some((p) => p.key === o.key) && <option value={o.key}>{o.key}</option>}</select>}
      {o.kind === 'groupStatus' && <input value={o.groupId} onChange={(e) => onChange({ ...o, groupId: e.target.value })} placeholder="loop id" className={`${box} w-28`} aria-label="Loop id" />}
    </span>
  )
}

// ── Calculations ───────────────────────────────────────────────────────────────────────────────────────────────────
const VALUE_KINDS: [string, string][] = [['const', 'Fixed value'], ['operand', 'Take a value'], ['formula', 'Formula'], ['math', 'Maths on two values'], ['percent', 'Percent of two fields'], ['matchPct', 'Match % of pairs'], ['aggregate', 'Over table rows'], ['blank', 'Blank']]
function newValue(kind: string): any {
  switch (kind) {
    case 'const': return { kind, value: '' }
    case 'operand': return { kind, operand: { kind: 'field', key: '' } }
    case 'formula': return { kind, expr: '' }
    case 'math': return { kind, op: '-', left: { kind: 'field', key: '' }, right: { kind: 'field', key: '' } }
    case 'percent': return { kind, part: '', total: '' }
    case 'matchPct': return { kind, pairs: [] }
    case 'aggregate': return { kind, fn: 'count', sources: [{ table: '' }] }
    default: return { kind: 'blank' }
  }
}
/** "When … then …" rows (the first that holds wins) and "otherwise …". */
export function CalcEditor({ calc, onChange, ctx }: { calc: any; onChange: (c: any) => void; ctx: SettingsCtx }) {
  const c = calc ?? { rules: [] }
  const rules: any[] = c.rules ?? []
  return (
    <div className="space-y-1">
      {rules.map((r, i) => (
        <div key={i} className="rounded border border-[var(--color-border)] bg-white p-1.5">
          <div className="mb-0.5 flex items-center justify-between text-[10.5px] text-[var(--color-muted)]"><span>When</span>
            <button type="button" onClick={() => onChange({ ...c, rules: rules.filter((_, j) => j !== i) })} className="hover:text-rose-600" aria-label="Remove case">×</button></div>
          <ConditionEditor node={r.when} onChange={(when) => onChange({ ...c, rules: rules.map((x, j) => (j === i ? { ...x, when } : x)) })} ctx={ctx} />
          <div className="mt-1 flex items-start gap-1 text-[11px]"><span className="pt-0.5 text-[var(--color-muted)]">then</span>
            <ValueEditor v={r.value} onChange={(value) => onChange({ ...c, rules: rules.map((x, j) => (j === i ? { ...x, value } : x)) })} ctx={ctx} /></div>
        </div>
      ))}
      <button type="button" onClick={() => onChange({ ...c, rules: [...rules, { when: { op: 'AND', items: [] }, value: { kind: 'const', value: '' } }] })} className={mini}>+ Case (when … then …)</button>
      <div className="flex items-start gap-1 text-[11px]"><span className="pt-0.5 text-[var(--color-muted)]">{rules.length ? 'otherwise' : 'value'}</span>
        <ValueEditor v={c.else ?? { kind: 'blank' }} onChange={(e) => onChange({ ...c, else: e })} ctx={ctx} /></div>
    </div>
  )
}
function ValueEditor({ v, onChange, ctx }: { v: any; onChange: (v: any) => void; ctx: SettingsCtx }) {
  const x = v ?? { kind: 'blank' }
  const dec = <input type="number" value={x.decimals ?? ''} onChange={(e) => onChange({ ...x, decimals: e.target.value === '' ? undefined : Number(e.target.value) })} placeholder="decimals" className={`${box} w-20`} aria-label="Decimals" />
  const tables = ctx.fields.filter((f) => f.type === 'table')
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <select value={x.kind} onChange={(e) => onChange(newValue(e.target.value))} className={box} aria-label="Value kind">
        {VALUE_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      {x.kind === 'const' && <OperandEditor op={{ kind: 'const', value: x.value }} onChange={(o) => onChange({ kind: 'const', value: o.kind === 'const' ? o.value : '' })} ctx={ctx} />}
      {x.kind === 'operand' && <OperandEditor op={x.operand} onChange={(operand) => onChange({ ...x, operand })} ctx={ctx} />}
      {x.kind === 'formula' && <><input value={x.expr} onChange={(e) => onChange({ ...x, expr: e.target.value })} placeholder="e.g. ({a} + {b}) * 0.8" className={`${box} w-56 font-mono`} aria-label="Formula" />{dec}</>}
      {x.kind === 'math' && <><OperandEditor op={x.left} onChange={(left) => onChange({ ...x, left })} ctx={ctx} />
        <select value={x.op} onChange={(e) => onChange({ ...x, op: e.target.value })} className={box} aria-label="Operation">{['+', '-', '*', '/'].map((o) => <option key={o}>{o}</option>)}</select>
        <OperandEditor op={x.right} onChange={(right) => onChange({ ...x, right })} ctx={ctx} />{dec}</>}
      {x.kind === 'percent' && <><span className="w-36"><KeyInput value={x.part} onChange={(part) => onChange({ ...x, part })} options={keyOptions(ctx)} label="Part" /></span><span className="text-[var(--color-muted)]">of</span><span className="w-36"><KeyInput value={x.total} onChange={(total) => onChange({ ...x, total })} options={keyOptions(ctx)} label="Total" /></span>{dec}</>}
      {x.kind === 'matchPct' && <><span className="w-64"><TextsInput value={(x.pairs ?? []).map((p: string[]) => p.join(' = '))} onChange={(l) => onChange({ ...x, pairs: l.map((s) => s.split('=').map((y) => y.trim()).slice(0, 2)).filter((p) => p.length === 2) })} label="Pairs (a = b, c = d)" /></span>{dec}</>}
      {x.kind === 'aggregate' && (
        <span className="inline-flex flex-wrap items-center gap-1">
          <select value={x.fn} onChange={(e) => onChange({ ...x, fn: e.target.value })} className={box} aria-label="Over rows">
            <option value="count">count of rows</option><option value="sum">total of</option><option value="max">latest / largest of</option><option value="last">last given</option><option value="countBy">count per value of</option>
          </select>
          {(x.sources ?? []).map((s: any, i: number) => (
            <span key={i} className="inline-flex items-center gap-1">
              <select value={s.table} onChange={(e) => onChange({ ...x, sources: x.sources.map((y: any, j: number) => (j === i ? { ...y, table: e.target.value } : y)) })} className={box} aria-label="Table"><option value="">table…</option>{tables.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
              {x.fn !== 'count' && <select value={s.column ?? ''} onChange={(e) => onChange({ ...x, sources: x.sources.map((y: any, j: number) => (j === i ? { ...y, column: e.target.value || undefined } : y)) })} className={box} aria-label="Column"><option value="">column…</option>{(tables.find((t) => t.key === s.table)?.columns ?? []).map((cc) => <option key={cc.key} value={cc.key}>{cc.label}</option>)}</select>}
              {x.sources.length > 1 && <button type="button" onClick={() => onChange({ ...x, sources: x.sources.filter((_: any, j: number) => j !== i) })} aria-label="Remove table">×</button>}
            </span>
          ))}
          <button type="button" onClick={() => onChange({ ...x, sources: [...(x.sources ?? []), { table: '' }] })} className={mini}>+ table</button>
          <span className="w-full pl-2 text-[10.5px] text-[var(--color-muted)]">only rows where:</span>
          <span className="w-full"><ConditionEditor node={x.where} onChange={(where) => onChange({ ...x, where: where && 'items' in where && !where.items.length ? undefined : where })} ctx={{ ...ctx, columns: tables.find((t) => t.key === x.sources?.[0]?.table)?.columns }} /></span>
        </span>
      )}
    </span>
  )
}

/** The lists the controls offer (master lists, activities) with the activity's fields, its numbers and the table's columns. */
export function useSettingsCtx(fields: FieldDefinition[], parameters?: ActivityParameter[], columns?: TableColumn[]): SettingsCtx {
  const masterLists = useQAStore((s) => s.masterLists)
  const activities = useQAStore((s) => s.activities)
  return {
    fields, columns, parameters,
    masterLists: masterLists.map((m) => ({ id: m.id, name: m.name })),
    activities: activities.filter((a) => !a.retired).map((a) => ({ id: a.id, name: a.name }))
  }
}
/** The change from `before` to `after` as a patch (removed settings as undefined), for editors that merge patches. */
export function patchOf<T extends object>(before: T, after: Obj): Partial<T> {
  const out: Obj = { ...after }
  for (const k of Object.keys(before)) if (!(k in after)) out[k] = undefined
  return out as Partial<T>
}
