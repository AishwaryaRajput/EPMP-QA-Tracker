/**
 * Form Designer: field library (left), the live form (centre), the selected field's settings (right).
 * The centre is a working form: type answers into it and the activity's own rules (engine/rules) show, hide and
 * require fields as they would for a real part. Click a field to edit it; drag to reorder; drag from the library to add.
 */
import { useMemo, useState } from 'react'
import type { DragEvent, ReactNode } from 'react'
import type { ActivityDefinition, FieldDefinition } from '../../domain'
import { Button, Icon, getFieldRenderer } from '../../components'
import { evaluateFieldStates, rowRuleFor, withMasterLists } from '../../engine/rules'
import { cellEditable, cellOwner, columnVisible, newRowFor } from '../../engine/rowReview'
import { evaluateCalculatedFields } from '../../engine'
import { useQAStore } from '../../store/qaStore'
import type { PersonaId } from '../../store/personaStore'
import { PALETTE, TYPE_LABEL, insertField, moveField, newField, ownerLabel } from './fieldKit'
import type { PaletteItem } from './fieldKit'
import { FieldInspector } from './FieldInspector'
import { readStatements } from './logic'
import { OptSwitch, Pill, RoleDot, StudioBoundary, Switch } from './ui'
import { BlockDialog, BlockList, type PickedBlock } from './BlockLibrary'

const GROUPS: { id: PaletteItem['group']; label: string }[] = [{ id: 'basic', label: 'Basic' }, { id: 'choice', label: 'Choices' }, { id: 'repeat', label: 'Structure' }, { id: 'advanced', label: 'Advanced' }]
const DT_PALETTE = 'application/x-studio-palette'
const DT_FIELD = 'application/x-studio-field'

function Palette({ onAdd, onBlock }: { onAdd: (item: PaletteItem) => void; onBlock: (b: PickedBlock) => void }) {
  const [q, setQ] = useState('')
  const items = PALETTE.filter((p) => !q || `${p.label} ${p.hint}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex-shrink-0 border-b border-[var(--color-border)] p-3">
        <h3 className="m-0 text-[12.5px] font-semibold">Field library</h3>
        <p className="mb-2 mt-0.5 text-[11px] text-[var(--color-muted)]">Click to add below the selected field, or drag onto the form.</p>
        <input type="search" className="h-8 w-full rounded-lg border border-[var(--color-border)] px-2.5 text-[12px]" placeholder="Search fields…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the field library" />
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {/* Client, Dec 29: ready blocks of fields and rules, taken from activities already in use */}
        <BlockList query={q} onPick={onBlock} />
        {GROUPS.map((g) => {
          const list = items.filter((p) => p.group === g.id)
          if (!list.length) return null
          return (
            <div key={g.id}>
              <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">{g.label}</div>
              <div className="space-y-1">
                {list.map((p) => (
                  <button key={p.id} type="button" draggable onDragStart={(e) => { e.dataTransfer.setData(DT_PALETTE, p.id); e.dataTransfer.effectAllowed = 'copy' }} onClick={() => onAdd(p)}
                    className="flex w-full cursor-grab items-start gap-2 rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-left hover:border-[var(--color-accent)] hover:bg-[#f5f8ff] active:cursor-grabbing">
                    <span className="mt-0.5 text-[var(--color-accent)]"><Icon name={p.type === 'table' ? 'table' : p.type === 'section' ? 'list' : p.type === 'date' ? 'calendar-month' : p.type === 'file' ? 'file-lines' : p.source === 'calculated' ? 'chart-mixed' : 'circle-plus'} size={14} /></span>
                    <span><span className="block text-[12px] font-semibold leading-4">{p.label}</span><span className="block text-[10.5px] leading-4 text-[var(--color-muted)]">{p.hint}</span></span>
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * A working table for the preview. It uses the form engine's own row logic: who may add rows, the cells the system
 * fills on a new row (round, number, author), who fills each cell (also from another column), locks, row rules.
 */
function TablePreview({ f, def, value, onChange, persona, allValues, mrd }: { f: FieldDefinition; def: ActivityDefinition; value: any; onChange: (v: any) => void; persona: PersonaId; allValues?: Record<string, any>; mrd: string }) {
  const rows: Record<string, any>[] = Array.isArray(value) ? value : []
  const rule = rowRuleFor(def, allValues ?? {}, { mrd })
  const cols = (f.columns ?? []).filter((c) => !(persona === 'Vendor' && c.hiddenFromVendor) && !(c.visibleTo && !c.visibleTo.includes(persona)))
  const shows = (c: (typeof cols)[number], r: Record<string, any>) => { try { return columnVisible(f, c, r, persona, rule) } catch { return true } }
  const editable = (c: (typeof cols)[number], r: Record<string, any>) => { try { return cellEditable(f, c, r, persona, 'Draft', rule) } catch { return false } }
  const set = (i: number, k: string, v: any) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  const canAdd = !f.addRowsBy || f.addRowsBy.includes(persona)
  const cell = 'h-7 w-full min-w-[90px] rounded border border-[var(--color-border)] bg-white px-1.5 text-[11.5px]'
  return (
    <div>
      <div className="mb-1 text-[12px] font-medium text-[var(--color-text)]">{f.label}{f.mandatory && <span className="text-[#d92d20]"> *</span>}</div>
      <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
        <table className="w-full text-[11.5px]">
          <thead><tr className="bg-[var(--color-table-head)]">{cols.map((c) => <th key={c.key} className="whitespace-nowrap px-2 py-1.5 text-left font-semibold text-[#344054]">{c.label}{c.required && <span className="text-[#d92d20]"> *</span>}<span className="ml-1 font-normal text-[var(--color-muted)]">· {ownerLabel(c.enteredBy ?? f.enteredBy)}</span></th>)}<th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={cols.length + 1} className="px-2 py-3 text-center text-[var(--color-muted)]">No {f.rowNoun ?? 'row'}s yet</td></tr>}
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-[var(--color-border)]">
                {cols.map((c) => {
                  if (!shows(c, r)) return <td key={c.key} className="px-2 py-1 text-[var(--color-muted)]">—</td>
                  const own = editable(c, r)
                  const sys = c.enteredBy === 'System' || !!c.autoFill || !!c.calc
                  const locked = !!c.lockRule && rule(c.lockRule, r)
                  return (
                    <td key={c.key} className="px-1.5 py-1" title={locked ? c.lockMessage ?? 'Locked for now' : !own && !sys ? `Filled in by ${ownerLabel(cellOwner(f, c, r) ?? f.enteredBy)}` : undefined}>
                      {sys ? <span className="text-[var(--color-muted)]">{r[c.key] === undefined || r[c.key] === '' ? 'auto' : String(r[c.key])}</span>
                        : c.type === 'dropdown' ? <select className={cell} disabled={!own} value={r[c.key] ?? ''} onChange={(e) => set(i, c.key, e.target.value)}><option value="">—</option>{(c.options ?? []).map((o) => <option key={o}>{o}</option>)}</select>
                          : <input className={cell} disabled={!own} type={c.type === 'date' ? 'date' : c.type === 'number' ? 'number' : 'text'} value={r[c.key] ?? ''} onChange={(e) => set(i, c.key, e.target.value)} />}
                    </td>
                  )
                })}
                <td className="px-1"><button type="button" className="text-[#98a2b3] hover:text-[#b42318]" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="Remove row"><Icon name="close" size={12} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canAdd
        ? <button type="button" className="mt-1 text-[11.5px] font-semibold text-[var(--color-accent)]" onClick={() => onChange([...rows, newRowFor(f, persona, allValues ?? {})])}>+ Add {f.rowNoun ?? 'row'}</button>
        : <div className="mt-1 text-[11px] text-[var(--color-muted)]">Rows are added by {f.addRowsBy!.map(ownerLabel).join(' and ')}.</div>}
    </div>
  )
}

function DropZone({ onDrop, label, active }: { onDrop: (e: DragEvent) => void; label?: string; active: boolean }) {
  const [over, setOver] = useState(false)
  if (!active) return <div className="h-1" />
  return (
    <div onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { setOver(false); onDrop(e) }}
      className={`my-0.5 flex items-center justify-center rounded-lg border-2 border-dashed text-[10.5px] transition-all ${over ? 'h-10 border-[var(--color-accent)] bg-[#f5f8ff] text-[var(--color-accent)]' : 'h-3 border-transparent text-transparent'}`}>
      {label ?? 'Drop here'}
    </div>
  )
}

export function FormDesigner({ def, setDef, selected, setSelected, onGoToRule, activityId }: { def: ActivityDefinition; setDef: (d: ActivityDefinition) => void; selected: string | null; setSelected: (k: string | null) => void; onGoToRule: (id: string) => void; activityId: string }) {
  const masterLists = useQAStore((s) => s.masterLists)
  const parts = useQAStore((s) => s.parts)
  const [values, setValues] = useState<Record<string, any>>({})
  const [persona, setPersona] = useState<PersonaId>('Vendor')
  const [showHidden, setShowHidden] = useState(true)
  const [dragging, setDragging] = useState(false)
  const [picked, setPicked] = useState<PickedBlock | null>(null)
  const [blockNote, setBlockNote] = useState('')
  const fields = useMemo(() => withMasterLists(def.fields, masterLists), [def.fields, masterLists])
  const ruleCount = useMemo(() => {
    const m: Record<string, number> = {}
    for (const s of readStatements(def)) if (s.then.type === 'field') { const t = s.then.target; for (const f of def.fields) if (t.kind === 'field' ? f.key === t.key : f.section === t.name) m[f.key] = (m[f.key] ?? 0) + 1 }
    return m
  }, [def])
  // Calculated values and the rules, on what was typed into the preview (a sample part, MRD 30 days from now).
  const [mrd] = useState(() => new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10))
  const { calcValues, states } = useMemo(() => {
    let v = values
    try { if (parts[0]) v = evaluateCalculatedFields({ ...def, fields }, values, parts[0], mrd) } catch { v = values }
    let st: ReturnType<typeof evaluateFieldStates> = {}
    try { st = evaluateFieldStates(fields, v, { def, mrd, deviation: def.deviation, groupReviews: def.groupReviews }) } catch { st = {} }
    return { calcValues: v, states: st }
  }, [def, fields, values, parts, mrd])

  const add = (item: PaletteItem, beforeKey?: string | null, section?: string) => {
    if (item.type === 'section') {
      const name = window.prompt('Name of the new section', 'New section')?.trim()
      if (!name) return
      const f = newField(def, PALETTE[0], { label: 'New field', section: name })
      setDef({ ...def, fields: [...def.fields, f] })
      setSelected(f.key)
      return
    }
    const f = newField(def, item, section ? { section } : {})
    let next: ActivityDefinition
    if (beforeKey !== undefined) next = moveField(insertField(def, f), f.key, beforeKey, section ?? (beforeKey ? def.fields.find((x) => x.key === beforeKey)?.section ?? '' : undefined))
    else next = insertField(def, f, selected)
    setDef(next)
    setSelected(f.key)
  }
  const dropAt = (beforeKey: string | null, section?: string) => (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const pid = e.dataTransfer.getData(DT_PALETTE)
    const fk = e.dataTransfer.getData(DT_FIELD)
    if (pid) { const item = PALETTE.find((p) => p.id === pid); if (item) add(item, beforeKey, section) }
    else if (fk) setDef(moveField(def, fk, beforeKey, section))
  }
  const renameSection = (from: string, to: string) => setDef({ ...def, fields: def.fields.map((f) => (f.section === from ? { ...f, section: to || undefined } : f)) })

  // Fields in order, grouped by section (a section appears where its first field is).
  // Hidden helpers the system works out (counters, statuses) are listed under the form, not in it.
  const isHelper = (f: FieldDefinition) => !!f.hiddenFromForm && (f.source === 'calculated' || f.enteredBy === 'System')
  const helpers = fields.filter((f) => !f.dataOnly && isHelper(f))
  const visibleFields = fields.filter((f) => !f.dataOnly && !isHelper(f))
  const groups: { section: string; fields: FieldDefinition[] }[] = []
  for (const f of visibleFields) {
    const s = f.section ?? ''
    const g = groups.find((x) => x.section === s)
    if (g) g.fields.push(f); else groups.push({ section: s, fields: [f] })
  }
  const dataOnly = fields.filter((f) => f.dataOnly)

  const renderField = (f: FieldDefinition): ReactNode => {
    const st = states[f.key]
    const hiddenByRule = st && !st.visible
    const hiddenForRole = persona === 'Vendor' && f.enteredBy !== 'Vendor' && !f.visibleToVendor
    const hidden = hiddenByRule || f.hiddenFromForm || hiddenForRole
    if (hidden && !showHidden) return null
    const own = f.enteredBy === persona || (f.alsoEditableBy ?? []).includes(persona)
    const sel = selected === f.key
    const req = st?.mandatory ?? f.mandatory
    // The tracker's own field editor, drawn as a component (some keep their own state).
    const Editor = getFieldRenderer(f.type).editor
    return (
      <div key={f.key}>
        <DropZone active={dragging} onDrop={dropAt(f.key, f.section ?? '')} />
        <div draggable onDragStart={(e) => { e.dataTransfer.setData(DT_FIELD, f.key); e.dataTransfer.effectAllowed = 'move'; setDragging(true) }} onDragEnd={() => setDragging(false)}
          onClick={(e) => { e.stopPropagation(); setSelected(f.key) }} data-field={f.key}
          className={`group relative rounded-xl border px-3 py-2.5 transition ${sel ? 'border-[var(--color-accent)] bg-[#f5f8ff] ring-2 ring-[#bfdbfe]' : 'border-transparent hover:border-[var(--color-border)] hover:bg-[#fcfcfd]'} ${hidden ? 'opacity-50' : ''}`}>
          <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[10.5px]">
            <span className="cursor-grab text-[#98a2b3]" title="Drag to move" aria-hidden>⋮⋮</span>
            <RoleDot role={f.enteredBy} size={7} /><span className="text-[var(--color-muted)]">{ownerLabel(f.enteredBy)}</span>
            <span className="text-[var(--color-muted)]">· {TYPE_LABEL[f.type] ?? f.type}</span>
            {req && <Pill tone="danger">required</Pill>}
            {ruleCount[f.key] ? <Pill tone="accent">{ruleCount[f.key]} rule{ruleCount[f.key] === 1 ? '' : 's'}</Pill> : null}
            {f.rowReview && <Pill tone="accent">reviewed by {f.rowReview.stages.map((s) => s.role).join(', ')}</Pill>}
            {f.nextRow && <Pill tone="warning">rounds</Pill>}
            {f.showOnDashboard && <Pill>dashboard</Pill>}
            {hiddenByRule && <Pill tone="warning">hidden by a rule now</Pill>}
            {hiddenForRole && !hiddenByRule && <Pill tone="neutral">Vendor cannot see</Pill>}
            {f.hiddenFromForm && <Pill tone="warning">hidden from form</Pill>}
          </div>
          <div onClick={(e) => { if ((e.target as HTMLElement).closest('input,select,textarea,button')) e.stopPropagation() }}>
            <StudioBoundary resetKey={JSON.stringify(f)}>
              {f.type === 'table'
                ? <TablePreview f={f} def={def} mrd={mrd} allValues={calcValues} persona={persona} value={values[f.key]} onChange={(v) => setValues({ ...values, [f.key]: v })} />
                : f.type === 'pivotSummary' ? <div className="text-[12px] text-[var(--color-muted)]">{f.label}: a summary table, filled automatically.</div>
                  : <Editor field={{ ...f, label: `${f.label}${req ? ' *' : ''}` }} value={calcValues[f.key]} onChange={(v) => setValues({ ...values, [f.key]: v })} disabled={!own || f.source === 'calculated'} currentPersona={persona} allValues={calcValues} />}
            </StudioBoundary>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-[220px_minmax(0,1fr)_340px] gap-3 max-xl:grid-cols-[200px_minmax(0,1fr)_300px] max-lg:grid-cols-1">
      <section className="epmp-card min-h-0 overflow-hidden" aria-label="Field library"><Palette onAdd={(p) => add(p)} onBlock={setPicked} /></section>
      {picked && <BlockDialog picked={picked} def={def} afterKey={selected} onCancel={() => setPicked(null)}
        onAdded={(next, message, first) => { setDef(next); setPicked(null); setBlockNote(message); if (first) setSelected(first) }} />}

      <section className="epmp-card flex min-h-0 flex-col overflow-hidden" aria-label="Form preview">
        <div className="flex flex-shrink-0 flex-wrap items-center gap-2 border-b border-[var(--color-border)] px-3 py-2">
          <h3 className="m-0 text-[12.5px] font-semibold">Form</h3>
          <span className="text-[11px] text-[var(--color-muted)]">Type answers to try the rules. Nothing here is saved to a part.</span>
          <div className="ml-auto flex items-center gap-2">
            <div className="inline-flex rounded-lg bg-[#eef0f4] p-0.5" role="group" aria-label="Preview as">
              {(['Vendor', 'PIC', 'SIC'] as PersonaId[]).map((p) => <button key={p} type="button" aria-pressed={persona === p} onClick={() => setPersona(p)} className={`rounded-md px-2.5 py-1 text-[10.5px] font-medium ${persona === p ? 'bg-white text-[#101828] shadow-sm' : 'text-[#475467]'}`}>as {p}</button>)}
            </div>
            <Switch checked={showHidden} onChange={setShowHidden} label="Show hidden" />
            <Button variant="secondary" size="sm" onClick={() => setValues({})}>Clear answers</Button>
          </div>
        </div>
        {blockNote && (
          <div role="status" className="flex flex-shrink-0 items-start gap-2 border-b border-[#abefc6] bg-[#ecfdf3] px-3 py-1.5 text-[11.5px] text-[#067647]" data-block-note>
            <span className="flex-1">{blockNote}</span>
            <button type="button" onClick={() => setBlockNote('')} aria-label="Dismiss" className="text-[#067647]"><Icon name="close" size={12} /></button>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--color-surface)] p-4" onClick={() => setSelected(null)}
          onDragOver={(e) => { if (e.dataTransfer.types.includes(DT_PALETTE)) { e.preventDefault(); setDragging(true) } }}>
          <div className="mx-auto max-w-3xl rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm">
            <div className="mb-3 border-b border-[var(--color-border)] pb-2">
              <div className="text-[15px] font-semibold">{def.name || 'Untitled activity'}</div>
              {def.description && <div className="text-[12px] text-[var(--color-muted)]">{def.description}</div>}
            </div>
            {visibleFields.length === 0 && (
              <div onDragOver={(e) => e.preventDefault()} onDrop={dropAt(null)} className="rounded-xl border-2 border-dashed border-[var(--color-border)] p-8 text-center text-[12px] text-[var(--color-muted)]">
                The form is empty. Click a field in the library, drag one here, or describe the activity to the assistant.
              </div>
            )}
            {groups.map((g) => (
              <div key={g.section || '__none'} className={g.section ? 'mb-3 mt-2 rounded-xl border border-[var(--color-border)] p-2' : 'mb-2'}>
                {g.section && (
                  <div className="mb-1 flex items-center gap-2 px-1">
                    <input className="flex-1 border-0 bg-transparent p-0 text-[13px] font-semibold text-[var(--color-text)] focus:outline-none focus:ring-0" defaultValue={g.section} key={g.section}
                      onBlur={(e) => { const v = e.target.value.trim(); if (v !== g.section) renameSection(g.section, v) }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} aria-label="Section name" onClick={(e) => e.stopPropagation()} />
                    <span className="text-[10.5px] text-[var(--color-muted)]">Section · {g.fields.length} field{g.fields.length === 1 ? '' : 's'}</span>
                  </div>
                )}
                {g.fields.map(renderField)}
                <DropZone active={dragging} label={g.section ? `Drop at the end of “${g.section}”` : undefined} onDrop={dropAt(def.fields[def.fields.findIndex((x) => x.key === g.fields[g.fields.length - 1].key) + 1]?.key ?? null, g.section)} />
              </div>
            ))}
            {helpers.length > 0 && (
              <div className="mt-3 rounded-xl border border-dashed border-[var(--color-border)] p-2" onClick={(e) => e.stopPropagation()}>
                <div className="mb-1 px-1 text-[11.5px] font-semibold text-[var(--color-ink-muted)]">Worked out by the system, not on the form · {helpers.length}</div>
                <div className="grid gap-1 sm:grid-cols-2">
                  {helpers.map((h) => (
                    <button key={h.key} type="button" onClick={() => setSelected(h.key)} data-field={h.key}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1 text-left text-[11.5px] ${selected === h.key ? 'border-[var(--color-accent)] bg-[#f5f8ff]' : 'border-[var(--color-border)] bg-white hover:bg-[var(--color-surface)]'}`}>
                      <span className="truncate">{h.label}</span>
                      <span className="flex-none font-mono text-[10.5px] text-[var(--color-muted)]">{calcValues[h.key] === undefined || calcValues[h.key] === '' ? '—' : String(calcValues[h.key])}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {dataOnly.length > 0 && <div className="mt-3 text-[11px] text-[var(--color-muted)]">{dataOnly.length} field{dataOnly.length === 1 ? ' is' : 's are'} kept for dashboards only (not on the form).</div>}
          </div>
        </div>
      </section>

      <section className="epmp-card flex min-h-0 flex-col overflow-hidden" aria-label="Field settings">
        <div className="flex-shrink-0 border-b border-[var(--color-border)] px-3 py-2"><h3 className="m-0 text-[12.5px] font-semibold">{selected ? 'Field settings' : 'Activity details'}</h3></div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {selected && def.fields.some((f) => f.key === selected)
            ? <FieldInspector key={selected} def={def} setDef={setDef} fieldKey={selected} activityId={activityId} onDeleted={() => setSelected(null)} onRenamed={(k) => setSelected(k)} onGoToRule={onGoToRule} sample={{ answers: values, extra: { mrd } }} />
            : <ActivityDetails def={def} setDef={setDef} />}
        </div>
      </section>
    </div>
  )
}

function ActivityDetails({ def, setDef }: { def: ActivityDefinition; setDef: (d: ActivityDefinition) => void }) {
  const box = 'h-8 w-full rounded-lg border border-[var(--color-border)] px-2.5 text-[12px]'
  return (
    <div className="space-y-3">
      <label className="block"><span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">Activity name</span><input className={box} value={def.name} onChange={(e) => setDef({ ...def, name: e.target.value })} /></label>
      <label className="block"><span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">Description</span><textarea className={`${box} h-20 py-1.5`} value={def.description ?? ''} onChange={(e) => setDef({ ...def, description: e.target.value || undefined })} /></label>
      <label className="block"><span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">Applies to</span>
        <select className={box} value={def.scope} onChange={(e) => setDef({ ...def, scope: e.target.value as ActivityDefinition['scope'] })}><option value="Both">New parts and ECN</option><option value="NewPart">New parts</option><option value="ECN">ECN</option></select>
      </label>
      <OptSwitch value={def.showSectionTitles} onChange={(v) => setDef({ ...def, showSectionTitles: v })} label="Show section titles on the form" />
      <p className="text-[11.5px] text-[var(--color-muted)]">Select a field on the form to change it.</p>
    </div>
  )
}
