/**
 * FieldDefinition.sapView on a form: a link that opens the records pulled from an SAP table for this part, e.g. the
 * latest 10 defects of parts with the same part name, with the report's lessons-learnt columns only.
 * With `addTo`, a cell of the listed columns can be clicked to add it as a row of a form table (e.g. a counter measure
 * becomes an NG observation); with `mark`, each record gets a checkbox (e.g. Implemented / Not implemented).
 */
import { useMemo, useState } from 'react'
import type { FieldDefinition } from '../domain'
import { sapViewRecords } from '../engine/rules'
import { sapTable } from '../mock/sapTables'
import { useQAStore } from '../store/qaStore'
import { Modal } from './Modal'
import { showDate } from './showDate'

type Row = Record<string, any>
export interface SapRecordsLinkProps {
  field: FieldDefinition
  part: Record<string, any> | undefined
  /** The form's values (for the marks and the rows already added). */
  values?: Record<string, any>
  /** Sets a form value (the marks, the target table). Without it the records are read-only. */
  onChange?: (key: string, value: any) => void
  /** The current role. */
  persona?: string
  /** A new row of the target table (its auto-filled cells), or a reason it cannot be added now. */
  newRow?: () => Row
  addBlocked?: string
  /** The form is locked for this role (closed / not applicable / following a main part). */
  readOnly?: boolean
}

export function SapRecordsLink({ field, part, values = {}, onChange, persona, newRow, addBlocked, readOnly }: SapRecordsLinkProps) {
  const [open, setOpen] = useState(false)
  const [added, setAdded] = useState<string | null>(null)
  const parts = useQAStore((s) => s.parts)
  const view = field.sapView!
  const data = useMemo(() => sapViewRecords(view, part, sapTable(view.table, parts)), [view, part, parts])
  const what = view.matchPart === 'partName' ? `part name “${String(part?.partName ?? '').trim()}”` : `part ${String(part?.partNo ?? '')}`
  const add = view.addTo
  const mark = view.mark
  const canAdd = !!add && !!onChange && !readOnly && persona === add.by
  const canMark = !!mark && !!onChange && !readOnly && persona === mark.by
  const marksKey = `${field.key}__marks`
  const marks: Record<string, string> = values[marksKey] && typeof values[marksKey] === 'object' ? values[marksKey] : {}
  const target: Row[] = add && Array.isArray(values[add.table]) ? values[add.table] : []
  const labelOf = (key: string) => data.columns.find((c) => c.key === key)?.label ?? key
  const refOf = (r: Row, key: string) => `${r._id} · ${labelOf(key)}`
  const isAdded = (r: Row, key: string) => !!add && target.some((t) => (add.refColumn && t[add.refColumn] === refOf(r, key)) || String(t[add.column] ?? '').trim() === String(r[key] ?? '').trim())
  function addCell(r: Row, key: string) {
    if (!add || !onChange || addBlocked || isAdded(r, key)) return
    const row: Row = { ...(newRow?.() ?? {}), [add.column]: String(r[key]).trim(), ...(add.refColumn ? { [add.refColumn]: refOf(r, key) } : {}) }
    onChange(add.table, [...target, row])
    setAdded(`Added as ${add.table === 'ng_observations' ? 'NG observation' : 'a row'}: “${String(r[key]).trim().slice(0, 80)}”`)
  }
  function setMark(id: string, on: boolean) {
    if (!mark || !onChange) return
    onChange(marksKey, { ...marks, [id]: on ? mark.on : mark.off })
  }
  const implemented = mark ? data.rows.filter((r) => marks[r._id] === mark.on).length : 0
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-xs" data-testid="sap-view">
      <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">SAP</span>
      <button type="button" onClick={() => { setAdded(null); setOpen(true) }} className="font-medium text-[var(--color-primary)] underline-offset-2 hover:underline" data-testid="sap-view-link">
        {field.label}
      </button>
      <span className="text-[var(--color-muted)]">
        {data.total ? `${Math.min(data.total, view.limit ?? 10)} latest of ${data.total} for ${what}` : `none for ${what}`}
        {mark && data.rows.length > 0 ? ` · ${implemented} of ${data.rows.length} ${mark.on.toLowerCase()}` : ''}
      </span>
      <Modal open={open} onClose={() => setOpen(false)} title={field.label} size="xl">
        <p className="mb-2 text-xs text-[var(--color-muted)]">
          From the SAP defect report: the latest {view.limit ?? 10} records of {what}, newest first. Lessons-learnt columns only.
          {canAdd && !addBlocked && ` Click a ${add!.fromColumns.map(labelOf).join(' or ')} to add it as an NG observation.`}
          {canMark && ` Tick ${mark!.label} when the counter measures are in place at this vendor.`}
        </p>
        {canAdd && addBlocked && <p className="mb-2 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-900" data-testid="sap-add-blocked">{addBlocked}</p>}
        {added && <p className="mb-2 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs text-emerald-800" role="status" data-testid="sap-added">{added}. It is on the form; save to keep it.</p>}
        {data.rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--color-muted)]">No defects recorded in SAP for {what}.</p>
        ) : (
          <div className="max-h-[65vh] overflow-auto rounded border border-[var(--color-border)]">
            <table className="w-full min-w-[1400px] border-collapse text-xs" data-testid="sap-view-table">
              <thead className="sticky top-0 z-[1] bg-[var(--color-surface)]">
                <tr>
                  {data.columns.map((c) => <th key={c.key} className="border-b border-[var(--color-border)] px-2 py-1.5 text-left font-semibold text-[var(--color-muted)]">{c.label}</th>)}
                  {mark && <th className="sticky right-0 border-b border-l border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1.5 text-left font-semibold text-[var(--color-muted)]">{mark.label}</th>}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r, i) => (
                  <tr key={i} className="align-top odd:bg-white even:bg-slate-50" data-testid="sap-row">
                    {data.columns.map((c) => {
                      const text = r[c.key] ? showDate(r[c.key]) : '—'
                      const clickable = canAdd && add!.fromColumns.includes(c.key) && !!String(r[c.key] ?? '').trim()
                      if (!clickable) return <td key={c.key} className="border-b border-[var(--color-border)] px-2 py-1.5">{text}</td>
                      const done = isAdded(r, c.key)
                      return (
                        <td key={c.key} className="border-b border-[var(--color-border)] px-1 py-1">
                          <button type="button" disabled={done || !!addBlocked} onClick={() => addCell(r, c.key)} data-testid="sap-add-cell"
                            title={done ? 'Already an NG observation' : addBlocked ?? 'Add as NG observation'}
                            className={`w-full rounded px-1 py-0.5 text-left ${done ? 'cursor-default bg-emerald-50 text-emerald-800' : addBlocked ? 'cursor-not-allowed' : 'text-[var(--color-primary)] hover:bg-sky-50 hover:underline'}`}>
                            {text}
                            <span className="mt-0.5 block text-[10px] font-semibold">{done ? '✓ Added as NG observation' : addBlocked ? '' : '+ Add as NG observation'}</span>
                          </button>
                        </td>
                      )
                    })}
                    {mark && (
                      <td className="sticky right-0 border-b border-l border-[var(--color-border)] bg-inherit px-2 py-1.5">
                        <label className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <input type="checkbox" checked={marks[r._id] === mark.on} disabled={!canMark} onChange={(e) => setMark(r._id, e.target.checked)}
                            aria-label={`${mark.label}: ${r._id}`} data-testid="sap-mark" />
                          <span className={marks[r._id] === mark.on ? 'font-semibold text-emerald-700' : 'text-[var(--color-muted)]'}>{marks[r._id] === mark.on ? mark.on : mark.off}</span>
                        </label>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  )
}
