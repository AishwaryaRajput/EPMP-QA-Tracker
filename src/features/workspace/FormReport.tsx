// Client #252: the form's consolidated report (Report tab): who / what / status at the top, every field entered, every
// table row (action plans, closure comments and dates, decisions, rounds…) with its status and history, and the form's
// history, each as this role may see it; with a download to Excel. Generic: built from the activity's configuration.
import { useMemo, useState } from 'react'
import type { HistoryLog as ActivityHistoryEntry, ActivityDefinition } from '../../domain'
import type { RuleExtra } from '../../engine'
import { Button } from '../../components'
import { downloadBlob } from '../excel/xlsxIO'
import { buildFormReport, type FormReportInfo, type FormReportModel } from './formReportModel'
import { writeSummaries, type PointsSummaryModel } from '../../components/pointsSummaryModel'

export type { FormReportInfo } from './formReportModel'

async function downloadFormReport(info: FormReportInfo, m: FormReportModel, summaries: PointsSummaryModel[]) {
  const { Workbook } = await import('exceljs')
  const wb = new Workbook()
  wb.creator = 'EPMP QA Tracker'
  // Client, Dec 13: the summary first.
  const sum = wb.addWorksheet('Summary')
  sum.addRow([`${info.activity} · summary · ${info.partNo}${info.partName ? ` ${info.partName}` : ''}`]).font = { bold: true, size: 14 }
  sum.addRow([])
  for (const [k, v] of m.head.filter(([k]) => ['Part', 'Activity', 'Model', 'Vendor', 'PIC', 'MRD', 'Planned', 'Report date'].includes(k))) { const r = sum.addRow([k, v]); r.getCell(1).font = { bold: true } }
  sum.addRow([])
  const sh = sum.addRow(['Summary', ''])
  sh.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  sh.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } } })
  for (const [k, v] of m.summary) { const r = sum.addRow([k, v]); r.getCell(1).font = { bold: true }; r.alignment = { wrapText: true, vertical: 'top' } }
  // Client, Dec 13: then each reviewed table's points summary (counts, one line per point, recent activity).
  writeSummaries(sum, summaries)
  sum.columns.forEach((c, i) => { c.width = [30, 60, 40, 24, 36, 14][i] ?? 14 })
  const ws = wb.addWorksheet('Report')
  ws.addRow([`${info.activity} · report · ${info.partNo}`]).font = { bold: true, size: 14 }
  ws.addRow([])
  for (const [k, v] of m.head) { const r = ws.addRow([k, v]); r.getCell(1).font = { bold: true } }
  const block = (title: string, columns: string[], rows: string[][]) => {
    ws.addRow([])
    ws.addRow([title]).font = { bold: true, size: 12 }
    const h = ws.addRow(columns)
    h.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    h.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } } })
    for (const r of rows) ws.addRow(r).alignment = { wrapText: true, vertical: 'top' }
  }
  if (m.fields.length) block('Fields', ['Field', 'Value'], m.fields)
  for (const t of m.tables) block(t.title, t.columns, t.rows)
  ws.columns.forEach((c, i) => { c.width = i === 0 ? 24 : 26 })
  // ("History" is a name Excel reserves: exceljs refuses it.)
  const hs = wb.addWorksheet('Form history')
  const hh = hs.addRow(['When', 'Who', 'Action', 'Comment'])
  hh.font = { bold: true }
  for (const r of m.history) hs.addRow(r)
  hs.columns.forEach((c, i) => { c.width = [20, 22, 50, 50][i] ?? 20 })
  const buf = await wb.xlsx.writeBuffer()
  downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${info.activity.replace(/[^\w-]+/g, '-')}-report_${info.partNo}_${new Date().toISOString().slice(0, 10)}.xlsx`)
}

interface Props {
  activity: ActivityDefinition
  values: Record<string, any>
  states: Record<string, { visible?: boolean } | undefined>
  persona: string
  info: FormReportInfo
  history: ActivityHistoryEntry[]
  extra?: RuleExtra
  reviewersAs?: string
  /** The points summaries shown above the report (Summary tab), also written to the Excel's Summary sheet. */
  summaries?: PointsSummaryModel[]
}

export function FormReport({ activity, values, states, persona, info, history, extra, reviewersAs, summaries = [] }: Props) {
  const m = useMemo(() => buildFormReport(activity, values, states, persona, info, history, extra, reviewersAs), [activity, values, states, persona, info, history, extra, reviewersAs])
  const [busy, setBusy] = useState(false)
  const cell = 'border border-[var(--color-border)] px-2 py-1 align-top'
  return (
    <div className="space-y-4 text-xs" data-testid="form-report">
      <div className="flex items-center gap-2">
        <p className="mr-auto text-[var(--color-muted)]">{summaries.length > 0 && <span className="mr-1.5 text-[13px] font-semibold text-[var(--color-text)]">Full report</span>}Everything entered on this form, row by row, with each row's status and history.</p>
        <Button variant="primary" size="sm" disabled={busy} data-testid="form-report-export"
          onClick={async () => { setBusy(true); try { await downloadFormReport(info, m, summaries) } finally { setBusy(false) } }}>
          {busy ? 'Preparing…' : 'Export to Excel'}
        </Button>
      </div>
      {/* Client, Dec 13: the summary (also the first sheet of the Excel). */}
      {m.summary.length > 0 && (
        <section data-testid="form-report-summary">
          <h3 className="mb-1 text-[13px] font-semibold">{summaries.length ? 'Totals' : 'Summary'}</h3>
          <table className="w-full border-collapse"><tbody>
            {m.summary.map(([k, v], i) => <tr key={i}><th className={`${cell} w-64 bg-blue-50 text-left font-semibold`}>{k}</th><td className={`${cell} font-medium`}>{v}</td></tr>)}
          </tbody></table>
        </section>
      )}
      <table className="w-full border-collapse"><tbody>
        {m.head.map(([k, v]) => <tr key={k}><th className={`${cell} w-40 bg-[var(--color-surface)] text-left font-semibold`}>{k}</th><td className={cell}>{v}</td></tr>)}
      </tbody></table>
      {m.fields.length > 0 && (
        <section>
          <h3 className="mb-1 text-[13px] font-semibold">Fields</h3>
          <table className="w-full border-collapse"><tbody>
            {m.fields.map(([k, v], i) => <tr key={i}><th className={`${cell} w-64 bg-[var(--color-surface)] text-left font-medium`}>{k}</th><td className={`${cell} whitespace-pre-wrap`}>{v}</td></tr>)}
          </tbody></table>
        </section>
      )}
      {m.tables.map((t) => (
        <section key={t.title}>
          <h3 className="mb-1 text-[13px] font-semibold">{t.title} <span className="font-normal text-[var(--color-muted)]">({t.rows.length})</span></h3>
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse">
              <thead><tr>{t.columns.map((c, i) => <th key={i} className={`${cell} whitespace-nowrap bg-[var(--color-surface)] text-left font-semibold`}>{c}</th>)}</tr></thead>
              <tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={`${cell} ${j === r.length - 1 ? 'min-w-[260px] whitespace-pre-wrap text-[var(--color-muted)]' : 'whitespace-pre-wrap'}`}>{v}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </section>
      ))}
      {m.fields.length === 0 && m.tables.length === 0 && <p className="rounded border border-dashed border-[var(--color-border)] py-6 text-center text-[var(--color-muted)]">Nothing entered yet.</p>}
    </div>
  )
}
