/**
 * One table column's settings: name and type first; how it is filled, when it can be changed, who sees it, when it is
 * needed, folded below. Settings the Studio cannot change yet are listed as kept.
 */
import { useState } from 'react'
import type { ActivityDefinition, FieldDefinition, TableColumn } from '../../domain'
import { Icon } from '../../components'
import { conditionUnset } from '../../engine/rules'
import type { PersonaId } from '../../store/personaStore'
import { CalcEditor } from './CalcEditor'
import { autoKindOf, clearAuto, columnBehaviour, ensureRoundNumber, ensureRowNumber, lockedUntilFilled, setColumn, untilFilledKeys } from './cellKit'
import type { AutoKind } from './cellKit'
import { keptColumnSettings } from './coverage'
import { COLUMN_TYPES, OWNER_ROLES, ownerLabel } from './fieldKit'
import { ConditionEditor, Disclosure, Field, KeptNote, Pill, RoleChips, OptSwitch, inputCls, selectCls } from './ui'
import { names } from './words'
import { SpecRows } from './SpecSettings'
import { COLUMN_DEDICATED, COLUMN_LOOK, COLUMN_LOOK_LABELS } from './studioKeys'
import { keyLockReason, renameKey } from './keyRename'
import { useQAStore } from '../../store/qaStore'

const AUTO: { id: AutoKind; label: string }[] = [
  { id: 'none', label: 'No, a person fills it in' }, { id: 'author', label: 'The role of whoever adds the row' }, { id: 'round', label: 'The current round number' },
  { id: 'number', label: 'A running number (1, 2, 3 …)' }, { id: 'field', label: 'A copy of a form field' }, { id: 'today', label: 'Today’s date, when …' },
  { id: 'stampFrom', label: 'Keep another cell’s value, when …' }, { id: 'calc', label: 'Worked out from other cells' }
]

function OptionsBox({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join('\n'))
  return <textarea className={`${inputCls} h-20 py-1.5`} value={text} aria-label="Choices, one per line" onChange={(e) => { setText(e.target.value); onChange(e.target.value.split('\n').map((x) => x.trim()).filter(Boolean)) }} />
}

/** The saved name of a field or column: settable while new, then fixed (records and rules depend on it). */
export function KeyBox({ def, setDef, activityId, fieldKey, columnKey, onRenamed }: { def: ActivityDefinition; setDef: (d: ActivityDefinition) => void; activityId?: string; fieldKey: string; columnKey?: string; onRenamed?: (newKey: string) => void }) {
  const published = useQAStore((s) => s.activities.find((a) => a.id === activityId))
  const hasData = useQAStore((s) => s.entries.some((e) => e.activityId === activityId && e.values && e.values[fieldKey] !== undefined && e.values[fieldKey] !== ''))
  const key = columnKey ?? fieldKey
  const [text, setText] = useState(key)
  const [err, setErr] = useState('')
  const lock = keyLockReason(def, published, hasData, fieldKey, columnKey)
  if (lock) return <div className="text-[11px] text-[var(--color-muted)]">Saved as <code className="rounded bg-[#f2f4f7] px-1">{key}</code>. It no longer changes: {lock.toLowerCase()}</div>
  return (
    <div>
      <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">Saved as</span>
      <input className={`${inputCls} font-mono`} value={text} aria-label="Saved name" onChange={(e) => { setText(e.target.value); setErr('') }}
        onBlur={() => { if (text === key) return; const r = renameKey(def, fieldKey, text.trim(), columnKey); if (r.error) setErr(r.error); else { setDef(r.def); onRenamed?.(text.trim()) } }} />
      <div className="mt-0.5 text-[10.5px] text-[var(--color-muted)]">Can be set while it is new and unused; fixed once published or used.</div>
      {err && <div className="text-[11px] text-[#b42318]">{err}</div>}
    </div>
  )
}

export function ColumnSettings({ def, setDef, table, col, first, last, onMove, onRemove, activityId, startOpen = false, onRenamed }: {
  def: ActivityDefinition; setDef: (d: ActivityDefinition) => void; table: FieldDefinition; col: TableColumn; first: boolean; last: boolean; onMove: (d: -1 | 1) => void; onRemove: () => void; activityId?: string
  /** Open at first (the column was just renamed). */
  startOpen?: boolean; onRenamed?: (newKey: string) => void
}) {
  const [open, setOpen] = useState(startOpen)
  const n = names(def)
  const patch = (fn: (c: TableColumn) => TableColumn) => setDef(setColumn(def, table.key, col.key, fn))
  const set = (p: Partial<TableColumn>) => patch((c) => {
    const out = { ...c, ...p }
    for (const k of Object.keys(p) as (keyof TableColumn)[]) if (p[k] === undefined) delete out[k]
    return out
  })
  const kind = autoKindOf(col, def)
  const system = col.enteredBy === 'System'
  const others = (table.columns ?? []).filter((c) => c.key !== col.key)
  const untilKeys = untilFilledKeys(col.lockRule)
  // “While a condition holds” stays chosen while its condition is still empty: an empty condition is not saved
  // (it would count as always true and lock the column for good), so the choice is remembered here until a check is added.
  const [lockWhile, setLockWhile] = useState(false)
  const savedMode: 'never' | 'until' | 'while' = !col.lockRule || conditionUnset(col.lockRule) ? 'never' : untilKeys ? 'until' : 'while'
  const lockMode: 'never' | 'until' | 'while' = savedMode === 'never' && lockWhile ? 'while' : savedMode
  const kept = keptColumnSettings(col)
  const colObj = col as unknown as Record<string, unknown>
  const replace = (v: Record<string, unknown>) => setDef(setColumn(def, table.key, col.key, () => v as unknown as TableColumn))
  const behaviour = columnBehaviour(col, table, def)
  const pickAuto = (k: AutoKind) => {
    if (k === 'round') return setDef(ensureRoundNumber(def, table.key, col.key))
    if (k === 'number') return setDef(ensureRowNumber(def, table.key, col.key))
    patch((c) => {
      const base = clearAuto(c)
      if (k === 'none') return { ...base, enteredBy: base.enteredBy === 'System' ? table.enteredBy : base.enteredBy }
      if (k === 'author') return { ...base, type: 'text', enteredBy: 'System', autoFill: { from: 'author' } }
      if (k === 'field') return { ...base, enteredBy: 'System', autoFill: { from: 'field', key: def.fields.find((f) => f.type !== 'table')?.key ?? '' } }
      if (k === 'today') return { ...base, type: 'date', stampDateWhen: { op: 'AND', items: [] } }
      if (k === 'stampFrom') return { ...base, stampDateWhen: { op: 'AND', items: [] }, stampFrom: others[0]?.key ?? '' }
      return { ...base, enteredBy: 'System', calc: { rules: [], else: { kind: 'blank' } } }
    })
  }
  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-white" data-column={col.key}>
      <div className="flex items-center gap-1 px-2 py-1.5">
        <input className={`${inputCls} h-7 flex-1`} value={col.label} onChange={(e) => set({ label: e.target.value })} aria-label="Column name" />
        <button type="button" onClick={() => setOpen(!open)} className={`rounded p-1 hover:bg-[#f2f4f7] ${open ? 'text-[var(--color-accent)]' : 'text-[#475467]'}`} aria-expanded={open} aria-label="Column settings" title="Column settings"><Icon name="cog" size={14} /></button>
        <button type="button" disabled={first} onClick={() => onMove(-1)} className="rounded p-1 text-[#475467] hover:bg-[#f2f4f7] disabled:opacity-30" aria-label="Move column up"><Icon name="chevron-up" size={13} /></button>
        <button type="button" disabled={last} onClick={() => onMove(1)} className="rounded p-1 text-[#475467] hover:bg-[#f2f4f7] disabled:opacity-30" aria-label="Move column down"><Icon name="chevron-down" size={13} /></button>
        <button type="button" onClick={onRemove} className="rounded p-1 text-[#98a2b3] hover:text-[#b42318]" aria-label="Remove column"><Icon name="close" size={13} /></button>
      </div>
      <div className="flex flex-wrap gap-1 px-2 pb-1.5 text-[10.5px] text-[var(--color-muted)]">
        <span>{COLUMN_TYPES.find((t) => t.id === col.type)?.label}</span>·<span>{col.ownerFrom ? `role in “${n.column(table.key, col.ownerFrom)}”` : ownerLabel(col.enteredBy ?? table.enteredBy)}</span>
        {col.required && <><span>·</span><span className="text-[#b42318]">required</span></>}
        {behaviour.length > 0 && <><span>·</span><span className="text-[#175cd3]">{behaviour.length} behaviour{behaviour.length === 1 ? '' : 's'}</span></>}
        {kept.length > 0 && <><span>·</span><span>{kept.length} kept</span></>}
      </div>
      {open && (
        <div className="space-y-2 border-t border-[var(--color-border)] p-2">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Type"><select className={selectCls} value={col.type} disabled={kind === 'round' || kind === 'number'} onChange={(e) => set({ type: e.target.value as TableColumn['type'], ...(e.target.value === 'dropdown' || e.target.value === 'multiSelect' ? { options: col.options?.length ? col.options : ['Option 1', 'Option 2'] } : {}) })}>{COLUMN_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></Field>
            <Field label="Header group"><input className={inputCls} value={col.group ?? ''} placeholder="none" onChange={(e) => set({ group: e.target.value || undefined })} /></Field>
          </div>
          {(col.type === 'dropdown' || col.type === 'multiSelect') && <Field label="Choices (one per line)"><OptionsBox value={col.options ?? []} onChange={(options) => set({ options })} /></Field>}
          {col.type === 'dropdown' && <OptSwitch value={col.choiceButtons} onChange={(v) => set({ choiceButtons: v })} label="Show the choices as buttons" hint="e.g. Accept / Reject, so the decision is visibly owed." />}

          <Disclosure title="Who fills it in" defaultOpen={kind !== 'none' || !!col.ownerFrom}>
            <Field label="Filled in automatically?">
              <select className={selectCls} value={kind} onChange={(e) => pickAuto(e.target.value as AutoKind)}>{AUTO.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
            </Field>
            {kind === 'field' && col.autoFill?.from === 'field' && (
              <Field label="Copied from"><select className={selectCls} value={col.autoFill.key} onChange={(e) => set({ autoFill: { from: 'field', key: e.target.value } })}>{def.fields.filter((f) => f.type !== 'table').map((f) => <option key={f.key} value={f.key}>{n.field(f.key)}</option>)}</select></Field>
            )}
            {(kind === 'today' || kind === 'stampFrom') && (
              <>
                {kind === 'stampFrom' && <Field label="The value of"><select className={selectCls} value={col.stampFrom ?? ''} onChange={(e) => set({ stampFrom: e.target.value })}>{others.map((c) => <option key={c.key} value={c.key}>{n.column(table.key, c.key)}</option>)}</select></Field>}
                <Field label="Written when (in this row)"><ConditionEditor def={def} rowOf={table.key} value={col.stampDateWhen} onChange={(w) => set({ stampDateWhen: w })} /></Field>
                <div className="text-[11px] text-[var(--color-muted)]">Kept from then on; cleared again if the condition stops holding before it is submitted.</div>
              </>
            )}
            {kind === 'calc' && <CalcEditor def={def} rowOf={table.key} calc={col.calc} options={col.options} onChange={(calc) => set({ calc })} />}
            {(kind === 'none' || kind === 'stampFrom') && (
              <Field label="Filled in by">
                <select className={selectCls} value={col.ownerFrom ? `col:${col.ownerFrom}` : col.enteredBy ?? table.enteredBy} onChange={(e) => {
                  const v = e.target.value
                  if (v.startsWith('col:')) set({ ownerFrom: v.slice(4), enteredBy: undefined })
                  else set({ ownerFrom: undefined, enteredBy: v as PersonaId | 'System' })
                }}>
                  {OWNER_ROLES.map((r) => <option key={r} value={r}>{ownerLabel(r)}</option>)}
                  {others.map((c) => <option key={c.key} value={`col:${c.key}`}>The role named in “{n.column(table.key, c.key)}”</option>)}
                </select>
              </Field>
            )}
            {system && kind === 'none' && <div className="text-[11px] text-[#b54708]">Filled by the system but nothing fills it. Choose how, or give it to a role.</div>}
          </Disclosure>

          <Disclosure title="When it can be changed" defaultOpen={lockMode !== 'never' || !!col.reopenWhen || !!col.fillAfterSubmit || !!col.finalOnSave}>
            <Field label="Locked">
              <select className={selectCls} value={lockMode} onChange={(e) => {
                const m = e.target.value
                setLockWhile(m === 'while')
                if (m === 'never') set({ lockRule: undefined, lockMessage: undefined })
                else if (m === 'until') set({ lockRule: lockedUntilFilled([others[0]?.key ?? '']), lockMessage: col.lockMessage ?? `Opens once “${others[0] ? n.column(table.key, others[0].key) : '…'}” is filled in.` })
                else set({ lockRule: undefined })
              }}>
                <option value="never">Never (open to its owner)</option><option value="until">Until another cell is filled in</option><option value="while">While a condition holds</option>
              </select>
            </Field>
            {lockMode === 'until' && untilKeys && (
              <RoleChips roles={[...others.map((c) => c.key), ...def.fields.filter((f) => f.type !== 'table').map((f) => f.key).filter((k) => !others.some((c) => c.key === k))]}
                labelOf={(k) => (others.some((c) => c.key === k) ? n.column(table.key, k) : n.field(k))} value={untilKeys} onChange={(ks) => set({ lockRule: ks.length ? lockedUntilFilled(ks) : undefined })} />
            )}
            {lockMode === 'while' && <ConditionEditor def={def} rowOf={table.key} value={conditionUnset(col.lockRule) ? undefined : col.lockRule} onChange={(w) => set({ lockRule: conditionUnset(w) ? undefined : w })} />}
            {lockMode !== 'never' && <Field label="Message shown while locked"><input className={inputCls} value={col.lockMessage ?? ''} placeholder="e.g. Fill the inspection date first" onChange={(e) => set({ lockMessage: e.target.value || undefined })} /></Field>}
            <OptSwitch value={col.fillAfterSubmit} onChange={(v) => set({ fillAfterSubmit: v })} label="Can still be filled in after the row is submitted" hint="e.g. a closure date given later." />
            <OptSwitch value={col.openInEarlierRows} onChange={(v) => set({ openInEarlierRows: v })} label="Stays editable in earlier rounds" />
            <OptSwitch value={col.finalOnSave} onChange={(v) => set({ finalOnSave: v })} label="Final once saved" hint="e.g. MSIL’s Accept / Send back." />
            <Field label="Can be changed again after submitting while" hint="Only for tables that keep what was submitted.">
              <ConditionEditor def={def} rowOf={table.key} value={col.reopenWhen} onChange={(w) => set({ reopenWhen: conditionUnset(w) ? undefined : w })} />
            </Field>
            <Field label="Emptied (to be given again) when these change">
              <RoleChips roles={others.map((c) => c.key)} labelOf={(k) => n.column(table.key, k)} value={col.clearWhenChanged ?? []} onChange={(ks) => set({ clearWhenChanged: ks.length ? ks : undefined })} />
            </Field>
          </Disclosure>

          <Disclosure title="Who can see it" defaultOpen={!!col.hiddenFromVendor || !!col.visibleTo?.length || !!col.showRule || !!col.showWhen}>
            <OptSwitch value={col.hiddenFromVendor} onChange={(v) => set({ hiddenFromVendor: v })} label="Hidden from the Vendor" />
            <Field label="Only these can see it" hint="None chosen: everyone who sees the table.">
              <RoleChips roles={OWNER_ROLES as string[]} labelOf={ownerLabel} value={col.visibleTo ?? []} onChange={(rs) => set({ visibleTo: rs.length ? (rs as (PersonaId | 'System')[]) : undefined })} />
            </Field>
            <Field label="Shown in a row only when"><ConditionEditor def={def} rowOf={table.key} value={col.showRule} onChange={(w) => set({ showRule: conditionUnset(w) ? undefined : w })} /></Field>
            {/* The decision-driven form ("shown only while column … is one of …"): its value is dropped when the decision is taken. */}
            <SpecRows schema="column" value={colObj} c={{ def, rowOf: table.key }} keys={['showWhen']} addable labels={{ showWhen: 'Shown only while a decision column is one of' }} onChange={replace} />
          </Disclosure>

          <Disclosure title="When it is needed" defaultOpen={!!col.required || !!col.requiredRule || !!col.requiredWhen}>
            <OptSwitch value={col.required} onChange={(v) => set({ required: v })} label="Required in every row" />
            <Field label="Required in a row only when"><ConditionEditor def={def} rowOf={table.key} value={col.requiredRule} onChange={(w) => set({ requiredRule: conditionUnset(w) ? undefined : w })} /></Field>
            <SpecRows schema="column" value={colObj} c={{ def, rowOf: table.key }} keys={['requiredWhen']} addable labels={{ requiredWhen: 'Required only while a decision column is one of' }} onChange={replace} />
            <OptSwitch value={col.requiredOnSubmit} onChange={(v) => set({ requiredOnSubmit: v })} label="Needed only to send the form on" hint="A draft can be saved without it." />
          </Disclosure>

          <Disclosure title="How it looks" defaultOpen={COLUMN_LOOK.some((k) => colObj[k] !== undefined)}>
            <SpecRows schema="column" value={colObj} c={{ def, rowOf: table.key }} keys={COLUMN_LOOK} addable labels={COLUMN_LOOK_LABELS} onChange={replace} />
          </Disclosure>
          <Disclosure title="More column settings" defaultOpen={startOpen}>
            <KeyBox def={def} setDef={setDef} activityId={activityId} fieldKey={table.key} columnKey={col.key} onRenamed={onRenamed} />
            <SpecRows schema="column" value={colObj} c={{ def, rowOf: table.key }} addable exclude={[...COLUMN_DEDICATED, ...COLUMN_LOOK]} onChange={replace} />
          </Disclosure>

          {behaviour.length > 0 && <div className="rounded-lg bg-[#f5f8ff] px-2.5 py-1.5 text-[11.5px] text-[#1d3a8a]"><b>In short:</b> {behaviour.join(' ')}</div>}
          {kept.length > 0 && <KeptNote>{kept.join(', ')}. <Pill>saved exactly as they are</Pill></KeptNote>}
        </div>
      )}
    </div>
  )
}
