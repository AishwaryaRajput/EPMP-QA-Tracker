/**
 * FieldDefinition.sapView on a form: a link that opens the records pulled from an SAP table for this part (read-only),
 * e.g. the latest 10 defects of parts with the same part name, with the report's lessons-learnt columns only.
 */
import { useMemo, useState } from 'react'
import type { FieldDefinition } from '../domain'
import { sapViewRecords } from '../engine/rules'
import { sapTable } from '../mock/sapTables'
import { useQAStore } from '../store/qaStore'
import { Modal } from './Modal'
import { showDate } from './showDate'

export function SapRecordsLink({ field, part }: { field: FieldDefinition; part: Record<string, any> | undefined }) {
  const [open, setOpen] = useState(false)
  const parts = useQAStore((s) => s.parts)
  const view = field.sapView!
  const data = useMemo(() => sapViewRecords(view, part, sapTable(view.table, parts)), [view, part, parts])
  const what = view.matchPart === 'partName' ? `part name “${String(part?.partName ?? '').trim()}”` : `part ${String(part?.partNo ?? '')}`
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-xs" data-testid="sap-view">
      <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">SAP</span>
      <button type="button" onClick={() => setOpen(true)} className="font-medium text-[var(--color-primary)] underline-offset-2 hover:underline" data-testid="sap-view-link">
        {field.label}
      </button>
      <span className="text-[var(--color-muted)]">{data.total ? `${Math.min(data.total, view.limit ?? 10)} latest of ${data.total} for ${what}` : `none for ${what}`}</span>
      <Modal open={open} onClose={() => setOpen(false)} title={field.label} size="xl">
        <p className="mb-2 text-xs text-[var(--color-muted)]">
          From the SAP defect report, read-only: the latest {view.limit ?? 10} records of {what}, newest first. Lessons-learnt columns only.
        </p>
        {data.rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--color-muted)]">No defects recorded in SAP for {what}.</p>
        ) : (
          <div className="max-h-[65vh] overflow-auto rounded border border-[var(--color-border)]">
            <table className="w-full min-w-[1400px] border-collapse text-xs" data-testid="sap-view-table">
              <thead className="sticky top-0 bg-[var(--color-surface)]">
                <tr>{data.columns.map((c) => <th key={c.key} className="border-b border-[var(--color-border)] px-2 py-1.5 text-left font-semibold text-[var(--color-muted)]">{c.label}</th>)}</tr>
              </thead>
              <tbody>
                {data.rows.map((r, i) => (
                  <tr key={i} className="align-top odd:bg-white even:bg-slate-50/60">
                    {data.columns.map((c) => <td key={c.key} className="border-b border-[var(--color-border)] px-2 py-1.5">{r[c.key] ? showDate(r[c.key]) : '—'}</td>)}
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
