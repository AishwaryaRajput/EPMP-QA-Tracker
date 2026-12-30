/**
 * The visual condition builder: checks ("field · is · value") in groups that match all or any of their checks, groups
 * inside groups, and comparisons with values, other fields, the MRD, today and planned dates (± days). Below it the
 * same condition reads as a sentence. It edits the engine's ConditionNode directly; a check it cannot show as
 * controls (e.g. one made in the classic Builder with an override value) is shown in words and kept exactly as it is.
 */
import { useState } from 'react'
import { ConditionEditor as ClassicCondition, useSettingsCtx } from '../builder/settings/SettingsPanel'
import type { ActivityDefinition, Condition, ConditionGroup, ConditionNode, Operand } from '../../domain'
import { Icon } from '../../components'
import { isGroupNode } from '../../engine/rules'
import { cond, K, optionsOf, readableOf, readables } from './logic'
import type { Readable } from './logic'
import { inputCls, selectCls } from './styles'
import { DATE_OP_WORDS, OP_WORDS, conditionWords, leafEditable } from './words'

// Groups can go 5 levels deep: the deepest conditions of the configured activities need 5 (Part inspection's point counts).
const MAX_GROUP_DEPTH = 5

type Ctx = { rowOf?: string; hostRowOf?: string }

const YN: Record<string, string> = { Y: 'Yes', N: 'No' }
const showOpt = (o: string, opts: string[]) => (opts.join() === 'Y,N' ? YN[o] ?? o : o)

const isDateReadable = (r: Readable | undefined) => r?.special === 'latestDate' || r?.special === 'today' || r?.special === 'mrd' || r?.column?.type === 'date' || r?.field?.type === 'date'
const isNumberReadable = (r: Readable | undefined) => r?.column?.type === 'number' || r?.field?.type === 'number' || r?.field?.type === 'percent'

function opsFor(r: Readable | undefined): Condition['op'][] {
  if (r?.special === 'rowsExist') return []
  if (isDateReadable(r)) return ['>', '<', '>=', '<=', '=', '!=', 'filled', 'blank']
  if (optionsOf(r)) return ['=', '!=', 'oneOf', 'filled', 'blank']
  if (isNumberReadable(r)) return ['=', '!=', '>', '<', '>=', '<=', 'filled', 'blank']
  return ['=', '!=', 'contains', 'filled', 'blank']
}

/** What the right-hand side is: a typed value, another field, or a date of the part (with ± days). */
type RightKind = 'value' | 'field' | 'mrd' | 'today' | 'plannedStart' | 'plannedEnd' | 'latestDate'
const DATE_BASES: { id: RightKind; label: string }[] = [{ id: 'value', label: 'a date' }, { id: 'mrd', label: 'the MRD' }, { id: 'today', label: 'today' }, { id: 'plannedStart', label: 'the planned start' }, { id: 'plannedEnd', label: 'the planned end' }, { id: 'field', label: 'another field' }]
function rightParts(o: Operand | undefined): { kind: RightKind; days: number; base?: Operand } {
  if (!o) return { kind: 'value', days: 0 }
  if (o.kind === 'offset') { const b = rightParts(o.base); return { ...b, days: typeof o.days === 'number' ? o.days : 0 } }
  if (o.kind === 'const') return { kind: 'value', days: 0 }
  if (o.kind === 'field') return { kind: 'field', days: 0, base: o }
  return { kind: o.kind as RightKind, days: 0 }
}
function makeRight(kind: RightKind, days: number, base?: Operand): Operand {
  const b: Operand = kind === 'value' ? K('') : kind === 'field' ? (base ?? { kind: 'field', key: '' }) : ({ kind } as Operand)
  return days && kind !== 'value' ? { kind: 'offset', base: b, days } : b
}

function FieldPicker({ list, value, onPick, label, allowSpecial = true }: { list: Readable[]; value: string; onPick: (id: string) => void; label: string; allowSpecial?: boolean }) {
  const items = allowSpecial ? list : list.filter((x) => !x.special && !x.anyRowOf)
  const groups = [...new Set(items.map((x) => x.group))]
  return (
    <select className={`${selectCls} min-w-[160px] flex-1`} value={value} onChange={(e) => onPick(e.target.value)} aria-label={label}>
      {!items.some((x) => x.id === value) && <option value="">Choose…</option>}
      {groups.map((g) => <optgroup key={g} label={g}>{items.filter((x) => x.group === g).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</optgroup>)}
    </select>
  )
}

function CheckRow({ def, ctx, c, onChange, onRemove }: { def: Pick<ActivityDefinition, 'fields'>; ctx: Ctx; c: Condition; onChange: (c: Condition) => void; onRemove: () => void }) {
  const list = readables(def, ctx)
  const r = readableOf(c, list)
  const date = isDateReadable(r)
  const ops = opsFor(r)
  const options = optionsOf(r)
  const pick = (id: string) => {
    const n = list.find((x) => x.id === id)
    if (!n) return
    if (n.special === 'rowsExist') return onChange(cond(n.operand, 'filled', undefined, { anyRowOf: n.anyRowOf }))
    if (n.special === 'mrd') return onChange(cond(n.operand, 'filled'))   // “the MRD is filled / blank” is the usual check
    const d = isDateReadable(n)
    onChange(cond(n.operand, d ? '>' : '=', d ? { kind: 'mrd' } : K(optionsOf(n)?.[0] ?? ''), n.anyRowOf ? { anyRowOf: n.anyRowOf } : undefined))
  }
  const needsValue = c.op !== 'filled' && c.op !== 'blank'
  const rp = rightParts(c.right)
  const fieldList = readables(def, ctx).filter((x) => !x.special && !x.anyRowOf)
  const rightField = rp.base?.kind === 'field' ? fieldList.find((x) => x.operand.kind === 'field' && x.operand.key === (rp.base as { key: string }).key) : undefined
  const setRight = (right?: Operand) => onChange({ ...c, right })
  const numeric = isNumberReadable(r)
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-white" data-check>
      <FieldPicker list={list} value={r?.id ?? ''} onPick={pick} label="What to check" />
      {r && r.special !== 'rowsExist' && (
        <>
          <select className={`${selectCls} w-[136px]`} value={c.op} aria-label="How to compare" onChange={(e) => {
            const op = e.target.value as Condition['op']
            if (op === 'oneOf') return onChange({ left: c.left, op, list: c.list ?? (options ? [options[0]] : []), ...(c.anyRowOf ? { anyRowOf: c.anyRowOf } : {}) })
            if (op === 'filled' || op === 'blank') return onChange({ left: c.left, op, ...(c.anyRowOf ? { anyRowOf: c.anyRowOf } : {}) })
            onChange({ left: c.left, op, right: c.right ?? (date ? { kind: 'mrd' } : K(options?.[0] ?? '')), ...(c.anyRowOf ? { anyRowOf: c.anyRowOf } : {}) })
          }}>
            {ops.map((o) => <option key={o} value={o}>{(date && DATE_OP_WORDS[o]) || OP_WORDS[o]}</option>)}
          </select>
          {needsValue && c.op === 'oneOf' && options && (
            <div className="flex flex-wrap gap-1">
              {options.map((o) => {
                const on = (c.list ?? []).includes(o)
                return <button key={o} type="button" aria-pressed={on} onClick={() => onChange({ ...c, list: on ? (c.list ?? []).filter((x) => x !== o) : [...(c.list ?? []), o] })}
                  className={`rounded-full border px-2 py-0.5 text-[11px] ${on ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]' : 'border-[var(--color-border)] bg-white text-[#475467]'}`}>{showOpt(o, options)}</button>
              })}
            </div>
          )}
          {needsValue && c.op === 'oneOf' && !options && <input className={`${inputCls} w-[180px]`} placeholder="values, comma separated" value={(c.list ?? []).join(', ')} onChange={(e) => onChange({ ...c, list: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} />}
          {needsValue && c.op !== 'oneOf' && (
            <>
              <select className={`${selectCls} w-[132px]`} value={rp.kind} aria-label="Compared with" onChange={(e) => {
                // “another field” starts on the first other field, so the check stays a simple check (an empty one became a detailed check)
                const kind = e.target.value as RightKind
                const firstOther = fieldList.find((x) => JSON.stringify(x.operand) !== JSON.stringify(c.left))
                setRight(makeRight(kind, rp.days, rp.base ?? (kind === 'field' ? firstOther?.operand : undefined)))
              }}>
                {(date ? DATE_BASES : [{ id: 'value' as RightKind, label: 'a value' }, { id: 'field' as RightKind, label: 'another field' }]).map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </select>
              {rp.kind === 'value' && (options
                ? <select className={`${selectCls} w-[130px]`} aria-label="Value" value={c.right?.kind === 'const' ? String(c.right.value) : ''} onChange={(e) => setRight(K(e.target.value))}>
                  {!options.includes(c.right?.kind === 'const' ? String(c.right.value) : '') && <option value="">Choose…</option>}
                  {options.map((o) => <option key={o} value={o}>{showOpt(o, options)}</option>)}
                </select>
                : <input className={`${inputCls} w-[140px]`} aria-label="Value" type={date ? 'date' : numeric ? 'number' : 'text'} placeholder={date ? '' : numeric ? 'e.g. 0' : 'e.g. NG'}
                  value={c.right?.kind === 'const' ? String(c.right.value) : ''} onChange={(e) => setRight(K(numeric && e.target.value !== '' ? Number(e.target.value) : e.target.value))} />)}
              {rp.kind === 'field' && <FieldPicker list={fieldList} allowSpecial={false} value={rightField?.id ?? ''} label="Other field" onPick={(id) => { const x = fieldList.find((y) => y.id === id); if (x) setRight(makeRight('field', rp.days, x.operand)) }} />}
              {date && rp.kind !== 'value' && (
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--color-muted)]">
                  <select className={`${selectCls} w-[56px] px-1`} value={rp.days < 0 ? '-' : '+'} aria-label="Plus or minus" onChange={(e) => setRight(makeRight(rp.kind, (e.target.value === '-' ? -1 : 1) * Math.abs(rp.days), rp.base))}><option value="+">+</option><option value="-">−</option></select>
                  <input className={`${inputCls} w-[58px]`} type="number" min={0} value={Math.abs(rp.days) || ''} placeholder="0" aria-label="Days" onChange={(e) => setRight(makeRight(rp.kind, (rp.days < 0 ? -1 : 1) * Math.max(0, Number(e.target.value) || 0), rp.base))} />days
                </span>
              )}
            </>
          )}
        </>
      )}
      <button type="button" onClick={onRemove} className="rounded p-1 text-[#98a2b3] hover:bg-[#f2f4f7] hover:text-[#b42318]" title="Remove this check" aria-label="Remove this check"><Icon name="close" size={14} /></button>
    </div>
  )
}

/**
 * A check that compares something the simple controls do not offer (an override value, a part attribute, an activity
 * number, a review loop's status, the same round of another table …): shown in words, and edited with the detailed
 * controls (the same ones the Classic Builder uses), so it is never only kept.
 */
function DetailedCheck({ def, ctx, c, onChange, onRemove, onReplace, onDone }: { def: Pick<ActivityDefinition, 'fields'>; ctx: Ctx; c: Condition; onChange: (c: Condition) => void; onRemove: () => void; onReplace: () => void; onDone?: () => void }) {
  // A new detailed check (nothing chosen yet) opens at once.
  const [open, setOpen] = useState(c.left.kind === 'field' && !c.left.key)
  const sctx = useSettingsCtx(def.fields, (def as Partial<ActivityDefinition>).parameters, ctx.rowOf ? def.fields.find((f) => f.key === ctx.rowOf)?.columns : undefined)
  return (
    <div className="rounded-lg border border-[#c7d7fe] bg-[#fcfcfd] px-2 py-1.5 text-[11.5px]" data-detailed-check>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="flex-1 text-[var(--color-ink-muted)]">{conditionWords(c, def, { ...ctx, host: ctx.hostRowOf })}</span>
        <button type="button" className="text-[11px] font-semibold text-[var(--color-accent)]" onClick={() => { if (open) onDone?.(); setOpen(!open) }} aria-expanded={open}>{open ? 'Done' : 'Edit'}</button>
        <button type="button" className="text-[11px] text-[var(--color-muted)] hover:text-[var(--color-accent)]" onClick={onReplace} title="Start again with a simple check">Simple check</button>
        <button type="button" onClick={onRemove} className="rounded p-1 text-[#98a2b3] hover:text-[#b42318]" aria-label="Remove this check"><Icon name="close" size={13} /></button>
      </div>
      {open && <div className="mt-1.5 rounded-md bg-white p-1.5"><ClassicCondition node={c} ctx={sctx} onChange={(n: ConditionNode) => { if (!isGroupNode(n)) onChange(n) }} /></div>}
    </div>
  )
}

function newCheck(def: Pick<ActivityDefinition, 'fields'>, ctx: Ctx): Condition | null {
  const first = readables(def, ctx).find((x) => !x.special)
  if (!first) return null
  const d = isDateReadable(first)
  return cond(first.operand, d ? '>' : '=', d ? { kind: 'mrd' } : K(optionsOf(first)?.[0] ?? ''), first.anyRowOf ? { anyRowOf: first.anyRowOf } : undefined)
}

function GroupBox({ def, ctx, g, onChange, onRemove, depth }: { def: Pick<ActivityDefinition, 'fields'>; ctx: Ctx; g: ConditionGroup; onChange: (g: ConditionGroup) => void; onRemove?: () => void; depth: number }) {
  // Checks being entered as detailed checks stay in the detailed editor until Done, also once what is typed is simple
  // (they used to turn into a simple check half-way through).
  const [detailed, setDetailed] = useState<number[]>([])
  const set = (i: number, n: ConditionNode | null) => {
    if (n === null) setDetailed((d) => d.filter((k) => k !== i).map((k) => (k > i ? k - 1 : k)))
    onChange({ ...g, items: n === null ? g.items.filter((_, k) => k !== i) : g.items.map((x, k) => (k === i ? n : x)) })
  }
  const add = (n: ConditionNode | null) => { if (n) onChange({ ...g, items: [...g.items, n] }) }
  const word = g.op === 'AND' ? 'and' : 'or'
  return (
    <div className={depth ? 'rounded-xl border border-[#c7d7fe] bg-[#f8faff] p-2' : ''} data-group={g.op}>
      {(g.items.length > 1 || depth > 0) && (
        <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px]">
          <span className="text-[var(--color-muted)]">Match</span>
          <div className="inline-flex rounded-md bg-[#eef0f4] p-0.5" role="group" aria-label="Match all or any">
            {(['AND', 'OR'] as const).map((o) => <button key={o} type="button" aria-pressed={g.op === o} onClick={() => onChange({ ...g, op: o })}
              className={`rounded px-2 py-0.5 text-[10.5px] font-semibold ${g.op === o ? 'bg-white text-[var(--color-accent)] shadow-sm' : 'text-[#475467]'}`}>{o === 'AND' ? 'all' : 'any'}</button>)}
          </div>
          <span className="text-[var(--color-muted)]">of these</span>
          {onRemove && <button type="button" onClick={onRemove} className="ml-auto text-[11px] text-[#98a2b3] hover:text-[#b42318]">Remove group</button>}
        </div>
      )}
      <div className="space-y-1">
        {g.items.length === 0 && <div className="text-[11.5px] text-[var(--color-muted)]">No checks yet: this always applies.</div>}
        {g.items.map((item, i) => (
          <div key={i}>
            {i > 0 && <button type="button" onClick={() => onChange({ ...g, op: g.op === 'AND' ? 'OR' : 'AND' })} title="Switch between and / or" className="my-0.5 ml-2 rounded px-1.5 text-[10.5px] font-bold uppercase text-[#175cd3] hover:bg-[#eff4ff]">{word}</button>}
            {isGroupNode(item)
              ? <GroupBox def={def} ctx={ctx} g={item} depth={depth + 1} onChange={(n) => set(i, n)} onRemove={() => set(i, null)} />
              : leafEditable(item, def, { ...ctx, host: ctx.hostRowOf }) && !detailed.includes(i)
                ? <CheckRow def={def} ctx={ctx} c={item} onChange={(n) => set(i, n)} onRemove={() => set(i, null)} />
                : <DetailedCheck def={def} ctx={ctx} c={item} onChange={(n) => set(i, n)} onRemove={() => set(i, null)} onReplace={() => { setDetailed((d) => d.filter((k) => k !== i)); set(i, newCheck(def, ctx)) }} onDone={() => setDetailed((d) => d.filter((k) => k !== i))} />}
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-3">
        <button type="button" onClick={() => add(newCheck(def, ctx))} className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--color-accent)]"><Icon name="circle-plus" size={14} />Add a check</button>
        {depth < MAX_GROUP_DEPTH && <button type="button" onClick={() => { const c = newCheck(def, ctx); if (c) add({ op: g.op === 'AND' ? 'OR' : 'AND', items: [c] }) }} className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--color-accent)]"><Icon name="circle-plus" size={14} />Add a group</button>}
        <button type="button" title="Compare something the simple check does not offer: an override value, a part attribute, an activity number, a review loop’s status, a row’s review step or state (e.g. _state, _stage) …"
          onClick={() => { setDetailed((d) => [...d, g.items.length]); add({ left: { kind: 'field', key: '' }, op: 'filled' }) }} className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--color-muted)] hover:text-[var(--color-accent)]"><Icon name="circle-plus" size={14} />Add a detailed check</button>
      </div>
    </div>
  )
}

/** The condition as checks and groups, with its sentence. `value` stays a single check when it is one. */
export function ConditionEditor({ def, value, onChange, rowOf, hostRowOf, showWords = true }: {
  def: Pick<ActivityDefinition, 'fields'>; value: ConditionNode | null | undefined; onChange: (n: ConditionNode) => void; rowOf?: string
  /** For the rows of a column's calculation: the table of the row being worked out (its cells can be compared too). */
  hostRowOf?: string; showWords?: boolean
}) {
  const ctx: Ctx = { rowOf, hostRowOf }
  const hint = readables(def, ctx).length === 0
  const root: ConditionGroup = !value ? { op: 'AND', items: [] } : isGroupNode(value) ? value : { op: 'AND', items: [value] }
  const wrapped = !!value && !isGroupNode(value)
  const emit = (g: ConditionGroup) => onChange(wrapped && g.items.length === 1 && !isGroupNode(g.items[0]) ? g.items[0] : g)
  return (
    <div className="space-y-1.5">
      <GroupBox def={def} ctx={ctx} g={root} depth={0} onChange={emit} />
      {hint && <div className="text-[11px] text-[var(--color-muted)]">Add fields to the form first, then conditions can use them.</div>}
      {showWords && root.items.length > 0 && <div className="text-[11px] leading-snug text-[var(--color-muted)]"><b className="text-[#475467]">Reads as:</b> {conditionWords(value, def, { ...ctx, host: ctx.hostRowOf })}</div>}
    </div>
  )
}
