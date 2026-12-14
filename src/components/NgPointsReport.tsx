/**
 * Client, Dec 10: the NG points report of a point table worked in rounds (FieldDefinition.pointsSummary), to read on
 * screen and download (Excel). One line per NG point: the observation, the action plan against it, its timeline, the
 * closure date with the closure comment, and how many rounds it took. The rounds above it: click one for its details
 * (its inspection and what happened to each point in it). Read-only: it never changes the form.
 */
import { Fragment, useMemo, useState } from 'react'
import type { FieldDefinition, RowLogEntry } from '../domain'
import { outsideLog, rowLog, type Row } from '../engine/rowReview'
import { pendingByPoint, stepWords } from '../engine/pointOwnership'
import { showDate } from './showDate'
import { writeSummaries, type PointsSummaryModel } from './pointsSummaryModel'

export interface NgReportInfo {
  partNo: string
  partName?: string
  model?: string
  vendor?: string
  pic?: string
  mrd?: string
  /** The case result (OK / NG) and state (Open / Closed). */
  result?: string
  caseStatus?: string
}

interface PointLine {
  no: string
  cat: string
  obs: string
  raisedBy: string
  raisedIn: number
  raisedOn: string
  plan: string
  planRevisions: string[]
  timeline: string
  revisedTimeline: string
  closedOn: string
  closureComment: string
  closureAccepted: boolean
  rounds: number[]
  status: string
  timesSentBack: number
  /** Who the point waits for now (one entry per open step), e.g. "Action plan: with MSIL for review". */
  pendingWith: string[]
  /** What happened to the point in each round it passed through, oldest first. */
  history: { round: number; what: string; log: string[] }[]
}

interface RoundInfo {
  no: number
  title: string
  target: string
  vendorDate: string
  picDate: string
  vendorStatus: string
  picStatus: string
  /** What happened to each point in this round, in words. */
  points: { no: string; obs: string; what: string }[]
}

const blank = (v: unknown) => v === undefined || v === null || v === ''
const txt = (v: unknown) => (blank(v) ? '' : String(v))
const day = (v: unknown) => (blank(v) ? '' : showDate(String(v).slice(0, 10)))

/** Builds the report from the rows (the same data the form shows). Exported for the Excel download. */
export function buildNgReport(field: FieldDefinition, rows: Row[], firstInspection: Row | undefined, reinspections: Row[], persona: string) {
  const rv = field.rowReview
  const outside = !!rv?.outsideView?.roles.includes(persona as never)
  const logOf = (r: Row): RowLogEntry[] => (((rv && outside ? outsideLog(rv, r, persona) : rowLog(r)) ?? []) as (RowLogEntry | string)[]).filter((e): e is RowLogEntry => typeof e !== 'string')
  const reject = rv?.stages[0]?.rejectValue ?? 'Reject'

  const whatIn = (r: Row): string => {
    const carried = !blank(r.carried)
    if (r.pic_judgment === 'Accept') return `Closed on ${day(r.closed_on) || '—'}, closure accepted by MSIL`
    if (r.pic_judgment === 'Reject') return 'Closure rejected by MSIL: new plan owed'
    if (r.vendor_judgment === 'Closed') return `Closed by vendor on ${day(r.closed_on) || '—'}, awaiting MSIL review`
    if (r.revise === 'Revise timeline') return `Timeline revision asked${blank(r.date) ? '' : `: new timeline ${day(r.date)}`}`
    if (r._note) return 'Action plan sent back by MSIL'
    if (r.pic_decision === 'Accept' && !carried) return `Action plan accepted by MSIL (timeline ${day(r.date) || '—'})`
    if (!carried && !blank(r.plan)) return typeof r._stage === 'number' && r._stage >= 0 ? 'Action plan sent to MSIL for review' : 'Action plan being written by the vendor'
    if (!carried) return 'Raised, action plan owed by the vendor'
    return txt(r.pt_status) ? `${txt(r.pt_status)}: closure owed by the vendor` : 'Closure owed by the vendor'
  }
  const logLine = (e: RowLogEntry) => `${day(e.at)}${/T\d{2}:\d{2}/.test(e.at) ? `, ${new Date(e.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''} · ${e.by} · ${e.action}${e.text ? ` – “${e.text}”` : ''}`
  const pending = pendingByPoint(field, rows)
  const byPoint = new Map<string, Row[]>()
  rows.forEach((r, i) => {
    const k = blank(r?.point_no) ? `row-${i}` : `p-${r.point_no}`
    byPoint.set(k, [...(byPoint.get(k) ?? []), r])
  })
  const points: PointLine[] = [...byPoint.entries()].map(([key, rs]) => {
    const sorted = [...rs].sort((a, b) => Number(a.round ?? 0) - Number(b.round ?? 0))
    const first = sorted.find((r) => blank(r.carried)) ?? sorted[0]
    const last = sorted[sorted.length - 1]
    const closed = sorted.find((r) => r.pic_judgment === 'Accept')
    const vendorClosed = [...sorted].reverse().find((r) => r.vendor_judgment === 'Closed')
    const closure = closed ?? vendorClosed
    const revisions = sorted.filter((r) => r !== first && !blank(r.plan)).map((r) => `${txt(r.plan)}${blank(r.date) ? '' : ` (by ${day(r.date)})`}`)
    const revised = [...sorted].reverse().find((r) => r !== first && !blank(r.date))
    const log = sorted.flatMap(logOf)
    // Open points: their own state (e.g. Overdue, Due this week), else "Open"; who has what is in "Pending with".
    const status = closed ? txt(closed.pt_status) || 'Closed'
      : vendorClosed ? 'Closed by vendor, awaiting MSIL'
        : txt(last.pt_status) || 'Open'
    return {
      no: txt(first.point_no) || 'new',
      cat: txt(first.cat),
      obs: txt(first.obs),
      raisedBy: txt(first.raised_by) === 'PIC' ? 'MSIL (PIC)' : txt(first.raised_by),
      raisedIn: Number(first.round) || 1,
      raisedOn: log.length ? day(log[0].at) : '',
      plan: txt(first.plan),
      planRevisions: revisions,
      timeline: day(first.date),
      revisedTimeline: revised && revised.date !== first.date ? day(revised.date) : '',
      closedOn: closure ? day(closure.closed_on) : '',
      closureComment: closure ? txt(closure.vendor_closure) : '',
      closureAccepted: !!closed,
      rounds: [...new Set(sorted.map((r) => Number(r.round) || 1))].sort((a, b) => a - b),
      status,
      timesSentBack: log.filter((e) => e.action === reject).length,
      pendingWith: closed ? [] : (pending.get(key) ?? []).map((p) => stepWords(p, false)),
      history: sorted.map((r) => ({ round: Number(r.round) || 1, what: whatIn(r), log: logOf(r).map(logLine) }))
    }
  }).sort((a, b) => (Number(a.no) || 1e9) - (Number(b.no) || 1e9))

  const lastRound = Math.max(1, ...rows.map((r) => Number(r.round) || 1), reinspections.length + 1)
  const rounds: RoundInfo[] = Array.from({ length: lastRound }, (_, k) => {
    const no = k + 1
    const h = no === 1 ? firstInspection : reinspections[no - 2]
    return {
      no,
      title: no === 1 ? 'First inspection' : `Re-inspection ${no - 1}`,
      target: day(h?.target_date),
      vendorDate: day(h?.vendor_date),
      picDate: day(h?.msil_date),
      vendorStatus: txt(h?.vendor_status),
      picStatus: txt(h?.msil_status),
      points: rows.filter((r) => (Number(r.round) || 1) === no).map((r) => ({ no: txt(r.point_no) || 'new', obs: txt(r.obs), what: whatIn(r) }))
    }
  })
  // Client, Dec 13: the summary (on screen and the first sheet of the Excel): totals, points by status, by round.
  const closedN = points.filter((p) => p.closureAccepted).length
  const byStatus = new Map<string, number>()
  for (const p of points) byStatus.set(p.status, (byStatus.get(p.status) ?? 0) + 1)
  const pendingWith = new Map<string, number>()
  for (const p of points) for (const w of p.pendingWith) pendingWith.set(w, (pendingWith.get(w) ?? 0) + 1)
  const summary: [string, string][] = [
    ['NG points', String(points.length)],
    ['Closed (accepted by MSIL)', String(closedN)],
    ['Open', String(points.length - closedN)],
    ['Sent back at least once', String(points.filter((p) => p.timesSentBack > 0).length)],
    ['Rounds so far', String(rounds.length)],
    ...[...byStatus].map(([s, n]): [string, string] => [`Status: ${s}`, String(n)]),
    ...[...pendingWith].map(([w, n]): [string, string] => [`Pending: ${w}`, String(n)]),
    ...rounds.map((r): [string, string] => [`Round ${r.no} · ${r.title}`, [`${r.points.length} point${r.points.length === 1 ? '' : 's'}`, r.vendorStatus && `vendor ${r.vendorStatus}`, r.picStatus && `PIC ${r.picStatus}`].filter(Boolean).join(' · ')])
  ]
  return { points, rounds, summary }
}

/** The report as an Excel file: the NG points, then the rounds. */
export async function downloadNgReport(info: NgReportInfo, report: ReturnType<typeof buildNgReport>, firstInspection: Row | undefined, summaries: PointsSummaryModel[] = []) {
  const { Workbook } = await import('exceljs')
  const wb = new Workbook()
  const head = (ws: import('exceljs').Worksheet) => {
    ws.addRow([`NG points report · ${info.partNo}${info.partName ? ` ${info.partName}` : ''}`]).font = { bold: true, size: 14 }
    ws.addRow([[info.model && `Model ${info.model}`, info.vendor && `Vendor ${info.vendor}`, info.pic && `PIC ${info.pic}`, info.mrd && `MRD ${day(info.mrd)}`, info.result && `Result ${info.result}`, info.caseStatus && `Case ${info.caseStatus}`].filter(Boolean).join(' · ')])
    ws.addRow([`First inspection: vendor ${day(firstInspection?.vendor_date) || '—'} (${txt(firstInspection?.vendor_status) || '—'}) · PIC ${day(firstInspection?.msil_date) || '—'} (${txt(firstInspection?.msil_status) || '—'}) · Rounds so far ${report.rounds.length}`])
    ws.addRow([])
  }
  const style = (ws: import('exceljs').Worksheet, headerRow: number) => {
    const r = ws.getRow(headerRow)
    r.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    r.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } }
    ws.eachRow((row, n) => { if (n >= headerRow) row.alignment = { vertical: 'top', wrapText: true } })
  }
  // Client, Dec 13: the summary first.
  const wsum = wb.addWorksheet('Summary')
  head(wsum)
  wsum.addRow(['Summary', 'Value'])
  if (info.result) wsum.addRow(['Result', info.result])
  if (info.caseStatus) wsum.addRow(['Case', info.caseStatus])
  for (const [k, v] of report.summary) wsum.addRow([k, v])
  // Client, Dec 13: then the points summary (counts, one line per point, recent activity), as on the Summary tab.
  writeSummaries(wsum, summaries)
  wsum.columns.forEach((c, i) => { c.width = [40, 50, 40, 24, 36, 14][i] ?? 14 })
  style(wsum, 5)
  const ws = wb.addWorksheet('NG points')
  head(ws)
  ws.addRow(['#', 'Category', 'NG observation', 'Raised by', 'Raised in round', 'Raised on', 'Action plan', 'Revised plans / comments', 'Correction timeline', 'Revised timeline', 'Closure date', 'Closure comment', 'Closure accepted by MSIL', 'Rounds taken', 'Times sent back', 'Status', 'Pending with'])
  for (const p of report.points) ws.addRow([p.no, p.cat, p.obs, p.raisedBy, p.raisedIn, p.raisedOn, p.plan, p.planRevisions.join('\n'), p.timeline, p.revisedTimeline, p.closedOn, p.closureComment, p.closureAccepted ? 'Yes' : 'No', p.rounds.length, p.timesSentBack, p.status, p.pendingWith.join('\n') || '—'])
  ws.columns.forEach((c, i) => { c.width = [6, 14, 40, 12, 10, 12, 40, 36, 14, 14, 13, 40, 12, 10, 10, 22, 32][i] ?? 14 })
  style(ws, 5)
  // Each point's rounds: what happened to it in each round, with the dated history.
  const wh = wb.addWorksheet('Point history')
  head(wh)
  wh.addRow(['#', 'NG observation', 'Round', 'What happened in this round', 'History (date · who · what)'])
  for (const p of report.points) p.history.forEach((h, i) => wh.addRow([i === 0 ? p.no : '', i === 0 ? p.obs : '', h.round, h.what, h.log.join('\n')]))
  wh.columns.forEach((c, i) => { c.width = [6, 40, 8, 46, 60][i] ?? 14 })
  style(wh, 5)
  const wr = wb.addWorksheet('Rounds')
  head(wr)
  wr.addRow(['Round', 'Inspection', 'Target date', 'Vendor date', 'Vendor result', 'PIC date', 'PIC result', '#', 'NG observation', 'What happened in this round'])
  for (const r of report.rounds) {
    const base = [r.no, r.title, r.target, r.vendorDate, r.vendorStatus, r.picDate, r.picStatus]
    if (!r.points.length) wr.addRow([...base, '', '', 'No NG points in this round'])
    r.points.forEach((p, i) => wr.addRow([...(i === 0 ? base : ['', '', '', '', '', '', '']), p.no, p.obs, p.what]))
  }
  wr.columns.forEach((c, i) => { c.width = [8, 18, 12, 12, 10, 12, 10, 6, 40, 46][i] ?? 14 })
  style(wr, 5)
  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `NG-points-report_${info.partNo}_${new Date().toISOString().slice(0, 10)}.xlsx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function NgPointsReport({ field, rows, firstInspection, reinspections, persona, info, summaries = [] }: { field: FieldDefinition; rows: Row[]; firstInspection?: Row; reinspections: Row[]; persona: string; info: NgReportInfo; summaries?: PointsSummaryModel[] }) {
  const report = useMemo(() => buildNgReport(field, rows, firstInspection, reinspections, persona), [field, rows, firstInspection, reinspections, persona])
  const [round, setRound] = useState<number | null>(null)
  const [openPoint, setOpenPoint] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const open = round !== null ? report.rounds.find((r) => r.no === round) : undefined
  const closed = report.points.filter((p) => p.closureAccepted).length
  const tone = (s: string) => (/^Closed on time|^Closed$/.test(s) ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : /^Closed late|Overdue|rejected/i.test(s) ? 'bg-rose-50 text-rose-800 border-rose-200' : /awaiting|With MSIL/i.test(s) ? 'bg-blue-50 text-blue-800 border-blue-200' : 'bg-amber-50 text-amber-900 border-amber-200')
  const download = async () => {
    setBusy(true); setError('')
    try { await downloadNgReport(info, report, firstInspection, summaries) } catch (e) { setError(`Could not create the file: ${(e as Error).message}`) } finally { setBusy(false) }
  }
  const Fact = ({ label, value, strong }: { label: string; value: string; strong?: string }) => (
    <div className="min-w-[120px]">
      <div className="text-[12px] text-[var(--color-muted)]">{label}</div>
      <div className={`text-[15px] font-semibold ${strong ?? 'text-[var(--color-text)]'}`}>{value || '—'}</div>
    </div>
  )

  return (
    <div className="space-y-4 text-[14px] leading-relaxed text-[var(--color-text)]" data-testid="ng-report">
      <header className="flex flex-wrap items-start gap-3 rounded-xl border border-[var(--color-border)] bg-white p-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-semibold">Full report</h2>
          <p className="text-[13px] text-[var(--color-muted)]">{[info.partNo, info.partName, info.model, info.vendor && `Vendor ${info.vendor}`, info.pic && `PIC ${info.pic}`].filter(Boolean).join(' · ')}</p>
        </div>
        <button type="button" onClick={download} disabled={busy} className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-[14px] font-semibold text-white hover:opacity-90 disabled:opacity-60" data-testid="ng-report-download">
          {busy ? 'Preparing…' : 'Download report (Excel)'}
        </button>
        {error && <p className="w-full text-[13px] text-rose-700">{error}</p>}
        <div className="flex w-full flex-wrap gap-x-8 gap-y-3 border-t border-[var(--color-border)] pt-3">
          <Fact label="Result" value={info.result ?? ''} strong={info.result === 'OK' ? 'text-emerald-700' : info.result === 'NG' ? 'text-rose-700' : undefined} />
          <Fact label="First inspection (vendor)" value={[day(firstInspection?.vendor_date), txt(firstInspection?.vendor_status)].filter(Boolean).join(' · ')} />
          <Fact label="First inspection (PIC)" value={[day(firstInspection?.msil_date), txt(firstInspection?.msil_status)].filter(Boolean).join(' · ')} />
          <Fact label="Rounds so far" value={String(report.rounds.length)} />
          <Fact label="NG points" value={`${report.points.length} (${closed} closed)`} />
          {info.mrd && <Fact label="MRD" value={day(info.mrd)} />}
        </div>
      </header>

      {/* Client, Dec 13: the summary (also the first sheet of the Excel). */}
      <section className="rounded-xl border border-[var(--color-border)] bg-white p-4" data-testid="ng-report-summary">
        <h3 className="mb-2 text-[15px] font-semibold">{summaries.length ? 'Totals' : 'Summary'}</h3>
        <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {report.summary.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 border-b border-[var(--color-border)] py-1 text-[13px]">
              <span className="text-[var(--color-muted)]">{k}</span><span className="font-semibold">{v}</span>
            </div>
          ))}
        </div>
      </section>

      {/* The rounds: click one for its details. */}
      <section className="rounded-xl border border-[var(--color-border)] bg-white p-4">
        <h3 className="mb-2 text-[15px] font-semibold">Rounds <span className="font-normal text-[var(--color-muted)]">· click a round for its details</span></h3>
        <div className="flex flex-wrap gap-2">
          {report.rounds.map((r) => (
            <button key={r.no} type="button" onClick={() => setRound(round === r.no ? null : r.no)} aria-pressed={round === r.no}
              className={`rounded-lg border px-3 py-2 text-left ${round === r.no ? 'border-[var(--color-primary)] bg-blue-50' : 'border-[var(--color-border)] bg-white hover:border-[var(--color-primary)]'}`}>
              <div className="text-[14px] font-semibold">Round {r.no}</div>
              <div className="text-[12px] text-[var(--color-muted)]">{r.title}{r.vendorDate ? ` · ${r.vendorDate}` : ''} · {r.points.length} point{r.points.length === 1 ? '' : 's'}</div>
            </button>
          ))}
        </div>
        {open && (
          <div className="mt-3 rounded-lg border border-[var(--color-primary)]/40 bg-blue-50/40 p-3" data-testid="ng-report-round">
            <div className="mb-2 flex flex-wrap gap-x-8 gap-y-2">
              <Fact label={`Round ${open.no}`} value={open.title} />
              <Fact label="Target date" value={open.target} />
              <Fact label="Vendor inspected" value={[open.vendorDate, open.vendorStatus].filter(Boolean).join(' · ')} />
              <Fact label="PIC inspected" value={[open.picDate, open.picStatus].filter(Boolean).join(' · ')} />
            </div>
            {open.points.length === 0 ? <p className="text-[13px] text-[var(--color-muted)]">No NG points in this round.</p> : (
              <table className="w-full border-collapse text-[13.5px]">
                <thead><tr className="text-left text-[12.5px] text-[var(--color-muted)]"><th className="w-12 py-1.5">#</th><th className="py-1.5">NG observation</th><th className="py-1.5">What happened in this round</th></tr></thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {open.points.map((p, i) => <tr key={i} className="align-top"><td className="py-1.5 font-semibold">{p.no}</td><td className="py-1.5 pr-4">{p.obs || '—'}</td><td className="py-1.5">{p.what}</td></tr>)}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>

      {/* Client, Dec 10: one table, one row per NG point; "Rounds taken" opens the point's round-by-round history. */}
      <section className="rounded-xl border border-[var(--color-border)] bg-white">
        <h3 className="border-b border-[var(--color-border)] px-4 py-3 text-[15px] font-semibold">NG points <span className="font-normal text-[var(--color-muted)]">· click “Rounds taken” for a point’s history</span></h3>
        {report.points.length === 0 ? <p className="p-6 text-center text-[13px] text-[var(--color-muted)]">No NG points.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[13.5px]" data-testid="ng-report-table">
              <thead>
                <tr className="bg-[var(--color-surface)] text-left text-[12.5px] font-semibold text-slate-600">
                  <th className="w-12 px-3 py-2">#</th>
                  <th className="min-w-[200px] px-3 py-2">NG observation</th>
                  <th className="min-w-[200px] px-3 py-2">Action plan</th>
                  <th className="whitespace-nowrap px-3 py-2">Correction timeline</th>
                  <th className="min-w-[200px] px-3 py-2">Closure (date · comment)</th>
                  <th className="whitespace-nowrap px-3 py-2">Rounds taken</th>
                  <th className="min-w-[170px] px-3 py-2">Status · pending with</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {report.points.map((p) => (
                  <Fragment key={p.no}>
                    <tr className="align-top" data-testid="ng-report-point">
                      <td className="px-3 py-2.5 font-bold text-slate-700">{p.no}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium">{p.obs || '—'}</div>
                        <div className="text-[12px] text-[var(--color-muted)]">{[p.cat, p.raisedBy && `by ${p.raisedBy}`, p.raisedOn].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        {p.plan || '—'}
                        {p.planRevisions.length > 0 && <div className="mt-1 text-[12.5px] text-slate-600">{p.planRevisions.map((x, i) => <div key={i}>Later: {x}</div>)}</div>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">{p.timeline || '—'}{p.revisedTimeline && <div className="text-[12.5px] text-slate-600">revised: {p.revisedTimeline}</div>}</td>
                      <td className="px-3 py-2.5">
                        {p.closedOn ? <><div className="font-semibold">{p.closedOn}</div>{p.closureComment && <div className="text-slate-700">“{p.closureComment}”</div>}{!p.closureAccepted && <div className="text-[12px] text-blue-700">awaiting MSIL review</div>}</> : <span className="text-[var(--color-muted)]">Not closed yet</span>}
                      </td>
                      <td className="px-3 py-2.5">
                        <button type="button" onClick={() => setOpenPoint(openPoint === p.no ? null : p.no)} aria-expanded={openPoint === p.no} className="whitespace-nowrap rounded-md border border-[var(--color-border)] px-2 py-1 font-semibold text-[var(--color-primary)] hover:border-[var(--color-primary)]" data-testid="ng-report-rounds">
                          {p.rounds.length} round{p.rounds.length === 1 ? '' : 's'} {openPoint === p.no ? '▴' : '▾'}
                        </button>
                        {p.timesSentBack > 0 && <div className="mt-1 text-[12px] text-slate-600">sent back {p.timesSentBack}×</div>}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-block rounded-md border px-2 py-0.5 text-[12.5px] font-semibold ${tone(p.status)}`}>{p.status}</span>
                        {p.pendingWith.map((w, i) => <div key={i} className="mt-1 text-[12.5px] text-slate-700">{w}</div>)}
                      </td>
                    </tr>
                    {openPoint === p.no && (
                      <tr className="bg-blue-50/40" data-testid="ng-report-point-history">
                        <td />
                        <td colSpan={6} className="px-3 py-3">
                          <table className="w-full border-collapse text-[13px]">
                            <thead><tr className="text-left text-[12px] text-[var(--color-muted)]"><th className="w-20 py-1">Round</th><th className="py-1">What happened in this round</th><th className="py-1">History (date · who · what)</th></tr></thead>
                            <tbody className="divide-y divide-[var(--color-border)]">
                              {p.history.map((h, i) => (
                                <tr key={i} className="align-top">
                                  <td className="py-1.5 font-semibold">Round {h.round}</td>
                                  <td className="py-1.5 pr-4">{h.what}</td>
                                  <td className="py-1.5 text-slate-600">{h.log.length ? h.log.map((l, j) => <div key={j}>{l}</div>) : '—'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
