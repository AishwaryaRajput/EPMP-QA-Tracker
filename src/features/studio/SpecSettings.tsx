/**
 * Settings from the shared settings schema (features/builder/settings/schema: one plain-language entry for every
 * property the engine reads), drawn with the Studio's controls. Conditions and calculations use the Studio's editors;
 * nested settings and lists are drawn the same way; the rare kinds (a key typed by name, word → value pairs,
 * structured values) use the Builder's own controls. There is one configuration model: this writes the same
 * properties the engine runs and the Classic Builder edits.
 */
import { useState } from 'react'
import type { ActivityDefinition, ColumnCondition } from '../../domain'
import { Icon } from '../../components'
import { PERSONAS } from '../../store/personaStore'
import { conditionUnset } from '../../engine/rules'
import { Editor, useSettingsCtx } from '../builder/settings/SettingsPanel'
import { SCHEMAS, defaultFor, newObject } from '../builder/settings/schema'
import type { Kind, PropSpec, SchemaId } from '../builder/settings/schema'
import { CalcEditor } from './CalcEditor'
import { ConditionEditor } from './ConditionEditor'
import { inputCls, selectCls } from './styles'
import { names } from './words'

type Obj = Record<string, any>
export interface SpecCtx {
  def: ActivityDefinition
  /** The table whose columns "column" settings and row conditions refer to. */
  rowOf?: string
}

const ROLE_OPTS = (system?: boolean) => [...PERSONAS.map((p) => ({ v: p.id as string, l: p.label })), ...(system ? [{ v: 'System', l: 'System (automatic)' }] : [])]

function Chips({ options, value, onChange }: { options: { v: string; l: string }[]; value: string[] | undefined; onChange: (v: string[]) => void }) {
  const cur = value ?? []
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => {
        const on = cur.includes(o.v)
        return <button key={o.v} type="button" aria-pressed={on} onClick={() => onChange(on ? cur.filter((x) => x !== o.v) : [...cur, o.v])}
          className={`rounded-full border px-2 py-0.5 text-[11px] ${on ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]' : 'border-[var(--color-border)] bg-white'}`}>{o.l}</button>
      })}
      {cur.filter((x) => !options.some((o) => o.v === x)).map((x) => <span key={x} className="rounded-full border border-dashed border-[#d0d5dd] px-2 py-0.5 text-[11px]">{x}</span>)}
    </div>
  )
}
function Words({ value, onChange, label }: { value: string[] | undefined; onChange: (v: string[]) => void; label: string }) {
  const [raw, setRaw] = useState((value ?? []).join(', '))
  return <input className={inputCls} value={raw} aria-label={label} placeholder="comma-separated" onChange={(e) => setRaw(e.target.value)} onBlur={() => onChange(raw.split(',').map((s) => s.trim()).filter(Boolean))} />
}

/** Options for "column" settings: the columns of the table in context, or of every table. */
function columnOptions(c: SpecCtx): { v: string; l: string }[] {
  const n = names(c.def)
  const t = c.rowOf ? c.def.fields.find((f) => f.key === c.rowOf) : undefined
  if (t) return (t.columns ?? []).map((x) => ({ v: x.key, l: n.column(t.key, x.key) }))
  return c.def.fields.flatMap((f) => (f.columns ?? []).map((x) => ({ v: x.key, l: `${n.field(f.key)} → ${n.column(f.key, x.key)}` })))
}

/** "Column … is one of …". */
function ColumnIs({ c, value, onChange }: { c: SpecCtx; value: ColumnCondition | undefined; onChange: (v: ColumnCondition) => void }) {
  const opts = columnOptions(c)
  const col = c.def.fields.flatMap((f) => f.columns ?? []).find((x) => x.key === value?.column)
  return (
    <div className="flex flex-wrap items-center gap-1 text-[11.5px]">
      <select className={`${selectCls} w-auto min-w-[150px]`} value={value?.column ?? ''} aria-label="Column" onChange={(e) => onChange({ column: e.target.value, equals: value?.equals ?? [] })}>
        <option value="">Choose a column…</option>{opts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
      </select>
      <span className="text-[var(--color-muted)]">is one of</span>
      {col?.options?.length
        ? <Chips options={col.options.map((o) => ({ v: o, l: o }))} value={value?.equals} onChange={(eq) => onChange({ column: value?.column ?? '', equals: eq })} />
        : <span className="w-48"><Words value={value?.equals} label="Values" onChange={(eq) => onChange({ column: value?.column ?? '', equals: eq })} /></span>}
    </div>
  )
}

/** One setting's control, by its kind. */
export function SpecValue({ kind, value, onChange, c, label, propKey }: { kind: Kind; value: any; onChange: (v: any) => void; c: SpecCtx; label: string; propKey?: string }) {
  const ctx = useSettingsCtx(c.def.fields, c.def.parameters, c.rowOf ? c.def.fields.find((f) => f.key === c.rowOf)?.columns : undefined)
  const n = names(c.def)
  const fieldOpts = c.def.fields.map((f) => ({ v: f.key, l: n.field(f.key) }))
  // A rejected closure: which rows, the cells cleared, and an optional mark (PP-11's closure check).
  if (propKey === 'closureReject') {
    const v = (value ?? { when: { column: '', equals: [] }, clear: [] }) as { when: ColumnCondition; clear: string[]; mark?: { column: string; value: string } }
    return (
      <div className="space-y-1.5 rounded-lg border border-[var(--color-border)] bg-white p-2">
        <div className="text-[11px] text-[var(--color-muted)]">A rejected row where</div>
        <ColumnIs c={c} value={v.when} onChange={(when) => onChange({ ...v, when })} />
        <div className="text-[11px] text-[var(--color-muted)]">goes back with only these cells emptied</div>
        <Chips options={columnOptions(c)} value={v.clear} onChange={(clear) => onChange({ ...v, clear })} />
        <div className="flex flex-wrap items-center gap-1 text-[11px]"><span className="text-[var(--color-muted)]">and marks</span>
          <select className={`${selectCls} w-auto`} value={v.mark?.column ?? ''} aria-label="Mark column" onChange={(e) => onChange(e.target.value ? { ...v, mark: { column: e.target.value, value: v.mark?.value ?? 'Yes' } } : { when: v.when, clear: v.clear })}>
            <option value="">nothing</option>{columnOptions(c).map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
          </select>
          {v.mark && <><span className="text-[var(--color-muted)]">as</span><input className={`${inputCls} w-28`} value={v.mark.value} aria-label="Mark value" onChange={(e) => onChange({ ...v, mark: { ...v.mark!, value: e.target.value } })} /></>}
        </div>
      </div>
    )
  }
  // A check's scope: the form's own fields, or every row of one table (e.g. Agree + Disagree + N/A = Total per row).
  if (propKey === 'scope' && kind.t === 'json') {
    const tables = c.def.fields.filter((f) => f.type === 'table')
    const cur = value === 'fields' ? 'fields' : (value as { tableField?: string } | undefined)?.tableField ? `t:${(value as { tableField: string }).tableField}` : ''
    return (
      <select className={selectCls} value={cur} aria-label={label} onChange={(e) => { const v = e.target.value; onChange(v === 'fields' ? 'fields' : v.startsWith('t:') ? { tableField: v.slice(2) } : undefined) }}>
        <option value="">Choose…</option>
        <option value="fields">The form’s fields</option>
        {tables.map((t) => <option key={t.key} value={`t:${t.key}`}>Every row of “{n.field(t.key)}”</option>)}
      </select>
    )
  }
  switch (kind.t) {
    // On or off, kept as given (off is a choice where the default is on, e.g. the delay pop-up); × removes the setting.
    case 'bool': return (
      <label className="inline-flex items-center gap-2 text-[12px]">
        <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={!!value} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
        {value === undefined ? 'not set (default)' : value ? 'on' : 'off'}
      </label>
    )
    case 'text': return <input className={inputCls} value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)} />
    case 'longText': return <textarea className={`${inputCls} h-16 py-1.5`} value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)} />
    case 'number': return <input type="number" className={`${inputCls} w-28`} value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
    case 'select': return (
      <select className={selectCls} value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value || undefined)}>
        {!kind.options.includes(value) && <option value="">Choose…</option>}{kind.options.map((o) => <option key={o} value={o}>{kind.labels?.[o] ?? o}</option>)}
      </select>
    )
    case 'multi': return <Chips options={kind.options.map((o) => ({ v: o, l: o }))} value={value} onChange={onChange} />
    case 'roles': return <Chips options={ROLE_OPTS(kind.system)} value={value} onChange={(v) => onChange(v.length ? v : undefined)} />
    case 'role': return <select className={selectCls} value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value || undefined)}><option value="">—</option>{ROLE_OPTS(kind.system).map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}</select>
    case 'field': return <select className={selectCls} value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value || undefined)}><option value="">—</option>{fieldOpts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}{value && !fieldOpts.some((o) => o.v === value) && <option value={value}>{value}</option>}</select>
    case 'fields': return <Chips options={fieldOpts} value={value} onChange={(v) => onChange(v.length ? v : undefined)} />
    case 'column': { const o = columnOptions(c); return <select className={selectCls} value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value || undefined)}><option value="">—</option>{o.map((x) => <option key={x.v} value={x.v}>{x.l}</option>)}{value && !o.some((x) => x.v === value) && <option value={value}>{value}</option>}</select> }
    case 'columns': return <Chips options={columnOptions(c)} value={value} onChange={(v) => onChange(v.length ? v : undefined)} />
    case 'texts': return <Words value={value} label={label} onChange={(v) => onChange(v.length ? v : undefined)} />
    case 'condition': return <ConditionEditor def={c.def} rowOf={c.rowOf} value={value} onChange={(w) => onChange(conditionUnset(w) ? { op: 'AND', items: [] } : w)} />
    case 'calc': return <CalcEditor def={c.def} rowOf={c.rowOf} calc={value} onChange={onChange} />
    case 'colCondition': return <ColumnIs c={c} value={value} onChange={onChange} />
    case 'obj': return <div className="rounded-lg border border-[var(--color-border)] bg-white p-2"><SpecRows schema={kind.schema} value={value ?? {}} onChange={onChange} c={c} addable /></div>
    case 'objs': return <SpecList schema={kind.schema} value={value ?? []} onChange={(v) => onChange(v.length ? v : undefined)} c={c} />
    case 'union': {
      const tagv = value?.[kind.tag] as string | undefined
      const s = tagv ? (kind.variants[tagv] as SchemaId | undefined) : undefined
      return (
        <div className="space-y-1">
          <select className={selectCls} value={tagv ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value ? { ...newObject(kind.variants[e.target.value] as SchemaId), [kind.tag]: e.target.value } : undefined)}>
            <option value="">—</option>{Object.keys(kind.variants).map((v) => <option key={v} value={v}>{kind.labels?.[v] ?? v}</option>)}
          </select>
          {s && SCHEMAS[s].length > 0 && <div className="rounded-lg border border-[var(--color-border)] bg-white p-2"><SpecRows schema={s} value={value} onChange={onChange} c={c} addable /></div>}
        </div>
      )
    }
    // Typed names, word → value pairs, operands, master lists, activities, structured values: the Builder's controls.
    default: return <div className="text-[12px]"><Editor kind={kind} value={value} onChange={onChange} ctx={ctx} label={label} /></div>
  }
}

function SpecList({ schema, value, onChange, c }: { schema: SchemaId; value: Obj[]; onChange: (v: Obj[]) => void; c: SpecCtx }) {
  const move = (i: number, d: -1 | 1) => { const n = [...value]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; onChange(n) }
  return (
    <div className="space-y-1.5">
      {value.map((o, i) => (
        <div key={i} className="rounded-lg border border-[var(--color-border)] bg-white p-2">
          <div className="mb-1 flex items-center gap-1 text-[10.5px] text-[var(--color-muted)]">
            <span className="flex-1 truncate">#{i + 1}{typeof o.label === 'string' && o.label ? ` · ${o.label}` : ''}</span>
            <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="p-0.5 disabled:opacity-30" aria-label="Move up"><Icon name="chevron-up" size={12} /></button>
            <button type="button" disabled={i === value.length - 1} onClick={() => move(i, 1)} className="p-0.5 disabled:opacity-30" aria-label="Move down"><Icon name="chevron-down" size={12} /></button>
            <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="p-0.5 hover:text-[#b42318]" aria-label="Remove"><Icon name="close" size={12} /></button>
          </div>
          <SpecRows schema={schema} value={o} onChange={(x) => onChange(value.map((y, j) => (j === i ? x : y)))} c={c} addable />
        </div>
      ))}
      <button type="button" onClick={() => onChange([...value, newObject(schema)])} className="text-[11.5px] font-semibold text-[var(--color-accent)]">+ Add</button>
    </div>
  )
}

/**
 * Settings of one object. `keys`: which settings (in this order; default every one). Required and given settings show
 * their control; with `addable`, the others are offered under "+ Add a setting". `labels` gives a setting other words
 * where the Studio's context needs them. Removing a setting removes the property (nothing empty is left behind).
 */
export function SpecRows({ schema, value, onChange, c, keys, addable, labels = {}, exclude = [] }: {
  schema: SchemaId; value: Obj; onChange: (v: Obj) => void; c: SpecCtx; keys?: string[]; addable?: boolean; labels?: Record<string, string>; exclude?: string[]
}) {
  const all = SCHEMAS[schema].filter((p) => !p.elsewhere && !exclude.includes(p.key))
  const props: PropSpec[] = keys ? keys.map((k) => all.find((p) => p.key === k)).filter((p): p is PropSpec => !!p) : all
  const has = (p: PropSpec) => value?.[p.key] !== undefined && value?.[p.key] !== null
  const shown = props.filter((p) => has(p) || p.req || (keys && !addable))
  const rest = props.filter((p) => !shown.includes(p))
  const put = (k: string, v: unknown) => { const o = { ...(value ?? {}) }; if (v === undefined) delete o[k]; else o[k] = v; onChange(o) }
  const label = (p: PropSpec) => labels[p.key] ?? p.label
  return (
    <div className="space-y-2">
      {shown.map((p) => (
        <div key={p.key} data-setting={p.key}>
          <div className="mb-0.5 flex items-start gap-1">
            <span className="flex-1 text-[11.5px] font-medium text-[var(--color-text)]">{label(p)}{p.req && <span className="text-[#d92d20]"> *</span>}</span>
            {has(p) && !p.req && <button type="button" onClick={() => put(p.key, undefined)} className="text-[#98a2b3] hover:text-[#b42318]" aria-label={`Remove ${label(p)}`} title="Remove this setting"><Icon name="close" size={12} /></button>}
          </div>
          {p.help && <div className="mb-1 text-[10.5px] leading-snug text-[var(--color-muted)]">{p.help}</div>}
          <SpecValue kind={p.kind} value={value?.[p.key]} onChange={(v) => put(p.key, v)} c={c} label={label(p)} propKey={p.key} />
        </div>
      ))}
      {addable && rest.length > 0 && (
        <select className={`${selectCls} text-[var(--color-accent)]`} value="" aria-label="Add a setting" onChange={(e) => { const p = rest.find((x) => x.key === e.target.value); if (p) put(p.key, defaultFor(p.kind)) }}>
          <option value="">+ Add a setting…</option>
          {rest.map((p) => <option key={p.key} value={p.key}>{label(p)}</option>)}
        </select>
      )}
    </div>
  )
}

/** The keys of a schema the Studio shows somewhere (every setting of the shared schema that is not work state). */
export const schemaKeys = (schema: SchemaId): string[] => SCHEMAS[schema].map((p) => p.key)
