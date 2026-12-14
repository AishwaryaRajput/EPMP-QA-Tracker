/**
 * Client, Dec 13: the points summary of a reviewed table (any table with a row review: NG points, SOR points, audit
 * observations, Non-OT / Non-OTOP reasons), as data. The Summary tab shows it (PointsSummary) and the Excel's Summary
 * sheet writes it. Read-only. Generic: the point number, round, observation and category columns come from the table's
 * configuration (see `pointColumns`), the closure from its review stages.
 */
import type { FieldDefinition, RowLogEntry, TableColumn } from '../domain'
import { isRowClosed, outsideLog, rowLog, rowStage, rowStatusLabel, type Row } from '../engine/rowReview'
import { APP_TODAY } from '../domain/today'
import { showDate } from './showDate'

export interface PointLine {
  key: string
  no: string
  cat: string
  obs: string
  status: string
  closed: boolean
  rounds: number
  planBack: number
  closureRejected: number
  revised: number
  beyond: boolean
  lastAt: string
  log: Array<RowLogEntry & { round: string }>
  /** Client, Dec 14 (risk): the point's latest dates the filler gave (timeline / target date), latest first. */
  dates: string[]
  /** Client, Dec 14 (risk): the point waits for the filler after a send-back, since this day (else ''). */
  sentBackOn: string
}

export interface PointsSummaryModel {
  field: FieldDefinition
  /** What one point is called, plural and capitalised for headings (e.g. "NG points"). */
  nounPlural: string
  noun: string
  obsLabel: string
  catLabel: string
  /** Which counts apply to this table (a table without rounds has no "Rounds so far"). */
  has: { rounds: boolean; closure: boolean; revised: boolean; beyond: boolean; overdue: boolean; dates: boolean }
  points: PointLine[]
  totals: { all: number; closed: number; open: number; overdue: number; rounds: number; sentBack: number; revised: number; closureRejected: number; beyond: number }
  /** The last RECENT_DAYS days, latest first: per day, "who did what" → point numbers. */
  days: [string, Map<string, string[]>][]
}

export const RECENT_DAYS = 7
const isBlank = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)
export const dayOf = (at: string) => at.slice(0, 10)
export const daysBefore = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** What an entry did, in a few words for the activity log. */
const WORDS: Record<string, string> = { Accept: 'accepted', Reject: 'sent back', 'Send back': 'sent back', Submitted: 'submitted', Resubmitted: 'resubmitted', Updated: 'updated' }
const wordOf = (action: string) => WORDS[action] ?? action.charAt(0).toLowerCase() + action.slice(1)
const text = (v: unknown) => (isBlank(v) ? '' : Array.isArray(v) ? v.join(', ') : String(v))

/**
 * The columns the summary reads, from the table's configuration:
 *  - point number: the numbered column filled from a form counter (not the round), else none (one point per row);
 *  - round: the column the rows are grouped by;
 *  - observation: the first required long text the filler (or the raiser) writes;
 *  - category: the nearest choice or text column before it, typed in (not stamped, not the status).
 */
const stageCols = (field: FieldDefinition) => new Set((field.rowReview?.stages ?? []).flatMap((s) => [s.decisionColumn, s.routeColumn, s.commentColumn, ...s.columns].filter(Boolean) as string[]))

export function pointColumns(field: FieldDefinition) {
  const cols = field.columns ?? []
  const reviewCols = stageCols(field)
  const round = cols.find((c) => c.key === field.groupRowsBy)
  const no = cols.find((c) => c.type === 'number' && c.autoFill?.from === 'field' && c.key !== field.groupRowsBy)
  const free = (c: TableColumn) => !reviewCols.has(c.key) && !c.autoFill && !c.calc && c.key !== field.rowStatus?.column && !(c.visibleTo?.length === 1 && c.visibleTo[0] === 'System')
  const oi = cols.findIndex((c) => c.type === 'longText' && c.required && c.enteredBy !== 'System' && free(c))
  const obs = oi >= 0 ? cols[oi] : cols.find((c) => (c.type === 'longText' || c.type === 'text') && free(c))
  const before = oi >= 0 ? cols.slice(0, oi).reverse() : []
  const cat = before.find((c) => (c.type === 'dropdown' || c.type === 'text') && free(c) && c !== no && c !== round)
  return { no, round, obs, cat }
}

export function buildPointsSummary(field: FieldDefinition, rows: Row[], persona: string): PointsSummaryModel | null {
  const rv = field.rowReview
  if (!rv || !rows.length) return null
  const { no, round, obs, cat } = pointColumns(field)
  const keys = new Set((field.columns ?? []).map((c) => c.key))
  // The closure: a stage that records MSIL's judgment of the vendor's closure (RowReviewStage.recordTo), else a stage
  // that waits for the vendor's closure (RowReviewStage.waitFor), else the end of the review chain.
  const recordStage = rv.stages.find((s) => s.recordTo)
  const closureStage = recordStage ?? rv.stages.find((s) => s.waitFor)
  const rejectValues = new Set(rv.stages.map((s) => s.rejectValue))
  const statusCol = field.rowStatus?.column
  const closedRow = (r: Row) => (recordStage?.recordTo ? r[recordStage.recordTo.column] === recordStage.acceptValue : isRowClosed(r, rv) && r._outcome !== 'Rejected')
  const closureRejectedRow = (r: Row) => {
    if (recordStage?.recordTo) return r[recordStage.recordTo.column] === recordStage.rejectValue
    if (!closureStage || closedRow(r)) return false
    return r[closureStage.decisionColumn] === closureStage.rejectValue || (!!closureStage.commentColumn && !isBlank(r[closureStage.commentColumn]))
  }
  // The history this person may see: an outside role (the vendor) sees its own entries and what was sent back to it.
  const outside = !!rv.outsideView?.roles.includes(persona as never)
  const logOf = (r: Row): RowLogEntry[] => ((outside ? outsideLog(rv, r, persona) : rowLog(r)) ?? []).filter((e): e is RowLogEntry => typeof e !== 'string')
  const roundOf = (r: Row) => (round ? Number(r?.[round.key] ?? 0) : 0)
  // The dates the filler gives on a point (its timeline / target date): date columns not stamped by the system nor a
  // reviewer's, e.g. the correction timeline, the target date, the revised OTOP date.
  const fillerDateCols = (field.columns ?? []).filter((c) => c.type === 'date' && c.enteredBy !== 'System' && !c.autoFill && !c.calc && !stageCols(field).has(c.key) && !(c.visibleTo?.length === 1 && c.visibleTo[0] === 'System'))
  const byPoint = new Map<string, Row[]>()
  rows.forEach((r, i) => {
    const key = !no || isBlank(r?.[no.key]) ? `row-${i}` : `p${r[no.key]}`
    byPoint.set(key, [...(byPoint.get(key) ?? []), r])
  })
  const order = (k: string, rs: Row[]) => (no ? Number(rs[0]?.[no.key]) || 1e9 : Number(k.slice(4)) + 1)
  const points: PointLine[] = [...byPoint.entries()].map(([key, rs]) => {
    const sorted = [...rs].sort((a, b) => roundOf(a) - roundOf(b))
    const latest = sorted[sorted.length - 1]
    const closed = rs.some(closedRow)
    const log = sorted.flatMap((r) => logOf(r).map((e) => ({ ...e, round: round ? String(r[round.key] ?? '') : '' }))).sort((a, b) => a.at.localeCompare(b.at))
    const rejects = log.filter((e) => rejectValues.has(e.action)).length
    const closureRejected = rs.filter(closureRejectedRow).length
    const stage = rowStage(latest, rv)
    const own = statusCol ? text(latest[statusCol]) : ''
    // The table's own status where it has one; points closed by a recorded judgment read as before (client, Dec 10).
    const status = own ? own
      : !recordStage ? (closed ? 'Closed' : rowStatusLabel(latest, rv, persona, rows))
        : closed ? 'Closed'
          : latest._note ? 'Sent back'
            : stage >= rv.stages.length ? 'Plan accepted'
              : stage >= 0 ? 'With MSIL'
                : 'With vendor'
    const n = !no || isBlank(latest[no.key]) ? (no ? '—' : String(order(key, rs))) : String(latest[no.key])
    return {
      key,
      no: n,
      cat: cat ? text(sorted[0][cat.key]) : '',
      obs: obs ? text(sorted[0][obs.key]) : '',
      status,
      closed,
      rounds: round ? new Set(rs.map((r) => String(r[round.key] ?? ''))).size : 1,
      planBack: Math.max(0, rejects - closureRejected),
      closureRejected,
      revised: rs.filter((r) => r.revise === 'Revise timeline').length,
      beyond: rs.some((r) => !isBlank(r.mrd_remark)),
      lastAt: log.length ? log[log.length - 1].at : '',
      log,
      dates: fillerDateCols.map((c) => text(latest[c.key]).slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().reverse(),
      // Sent back and still with the filler: the day of the latest send-back in its full history (not the outside view).
      sentBackOn: !closed && stage < 0 && latest._note
        ? (rowLog(latest).filter((e): e is RowLogEntry => typeof e !== 'string' && (rejectValues.has(e.action) || e.action === 'Sent back')).map((e) => e.at).sort().pop() ?? '').slice(0, 10)
        : ''
    }
  }).sort((a, b) => (Number(a.no) || 1e9) - (Number(b.no) || 1e9))

  const totals = {
    all: points.length,
    closed: points.filter((p) => p.closed).length,
    open: points.filter((p) => !p.closed).length,
    overdue: points.filter((p) => p.status === 'Overdue').length,
    rounds: round ? Math.max(0, ...rows.map(roundOf)) : 0,
    sentBack: points.reduce((s, p) => s + p.planBack, 0),
    revised: points.reduce((s, p) => s + p.revised, 0),
    closureRejected: points.reduce((s, p) => s + p.closureRejected, 0),
    beyond: points.filter((p) => p.beyond).length
  }
  const recentFrom = daysBefore(APP_TODAY, RECENT_DAYS - 1)
  const m = new Map<string, Map<string, string[]>>()
  for (const p of points) {
    for (const e of p.log) {
      if (dayOf(e.at) < recentFrom) continue
      const d = dayOf(e.at)
      const what = `${e.by} ${wordOf(e.action)}`
      const day = m.get(d) ?? new Map<string, string[]>()
      const list = day.get(what) ?? []
      if (!list.includes(`#${p.no}`)) list.push(`#${p.no}`)
      day.set(what, list)
      m.set(d, day)
    }
  }
  const noun = field.rowNoun ?? 'point'
  const statusOptions = (field.columns ?? []).find((c) => c.key === statusCol)?.options ?? Object.keys(field.rowStatus?.tones ?? {})
  return {
    field,
    noun,
    nounPlural: `${noun.charAt(0).toUpperCase()}${noun.slice(1)}s`,
    obsLabel: obs?.label ?? 'Point',
    catLabel: cat?.label ?? '',
    has: { rounds: !!round, closure: !!closureStage, revised: keys.has('revise'), beyond: keys.has('mrd_remark'), overdue: statusOptions.includes('Overdue'), dates: fillerDateCols.length > 0 },
    points,
    totals,
    days: [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]))
  }
}

/** Days a plan may stay unsent after a send-back before the point is a risk (client, Dec 14). */
export const PLAN_RESEND_DAYS = 7
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000)

export interface PointRisk { table: string; noun: string; no: string; detail: string }
/**
 * Client, Dec 14: the point risks of a form, from its points summaries.
 *  - beyondMrd: an open point whose timeline / target / closure date is after the MRD, or still open once the MRD passed;
 *  - planOverdue: a point sent back and still without a new plan PLAN_RESEND_DAYS days later.
 */
export function pointRisks(summaries: PointsSummaryModel[], mrd: string | undefined, today: string): { beyondMrd: PointRisk[]; planOverdue: PointRisk[] } {
  const beyondMrd: PointRisk[] = []
  const planOverdue: PointRisk[] = []
  const m = (mrd ?? '').slice(0, 10)
  for (const s of summaries) {
    for (const p of s.points) {
      if (p.closed) continue
      const base = { table: s.field.label, noun: s.noun, no: p.no }
      // Only point tables worked to a timeline / target date (NG points, observations, reasons), not e.g. SOR points.
      if (s.has.dates && /^\d{4}-\d{2}-\d{2}$/.test(m)) {
        const late = p.dates.find((d) => d > m)
        if (late) beyondMrd.push({ ...base, detail: `${showDate(late)} is after the MRD ${showDate(m)}` })
        else if (today > m) beyondMrd.push({ ...base, detail: `still open, MRD ${showDate(m)} has passed` })
      }
      if (p.sentBackOn) {
        const days = daysBetween(p.sentBackOn, today)
        if (days > PLAN_RESEND_DAYS) planOverdue.push({ ...base, detail: `sent back on ${showDate(p.sentBackOn)}, no new plan for ${days} days` })
      }
    }
  }
  return { beyondMrd, planOverdue }
}

/** The summary's counts, in the order shown (label, number). */
export function summaryCounts(s: PointsSummaryModel): [string, number][] {
  const t = s.totals
  return [
    [s.nounPlural, t.all],
    ['Closed', t.closed],
    ['Open', t.open],
    ...(s.has.overdue ? [['Overdue', t.overdue] as [string, number]] : []),
    ...(s.has.rounds ? [['Rounds so far', t.rounds] as [string, number]] : []),
    [s.has.closure ? 'Plans sent back' : 'Sent back', t.sentBack],
    ...(s.has.revised ? [['Timelines revised', t.revised] as [string, number]] : []),
    ...(s.has.closure ? [['Closures rejected', t.closureRejected] as [string, number]] : []),
    ...(s.has.beyond ? [['Beyond MRD', t.beyond] as [string, number]] : [])
  ]
}

/** "What happened" to a point, in words (the badges on screen, one cell in the Excel). */
export function whatHappened(p: PointLine, s: PointsSummaryModel): string[] {
  const times = (n: number) => (n > 1 ? ` ×${n}` : '')
  return [
    p.planBack > 0 ? `${s.has.closure ? 'Plan sent back' : 'Sent back'}${times(p.planBack)}` : '',
    p.revised > 0 ? `Timeline revised${times(p.revised)}` : '',
    p.closureRejected > 0 ? `Closure rejected${times(p.closureRejected)}` : '',
    p.beyond ? 'Beyond MRD' : '',
    s.has.rounds ? `${p.rounds} round${p.rounds === 1 ? '' : 's'}` : ''
  ].filter(Boolean)
}

/**
 * The summary as rows for an Excel sheet: a title, the counts, one line per point, then the recent activity.
 * `heads` lists the indexes (in the returned rows) of the header rows, for styling.
 */
export function summarySheetRows(s: PointsSummaryModel): { rows: (string | number)[][]; heads: number[]; titles: number[] } {
  const rows: (string | number)[][] = []
  const heads: number[] = []
  const titles: number[] = []
  titles.push(rows.length); rows.push([`${s.nounPlural} · summary (${s.field.label})`])
  for (const [k, n] of summaryCounts(s)) rows.push([k, n])
  rows.push([])
  heads.push(rows.length); rows.push(['#', ...(s.catLabel ? [s.catLabel] : []), s.obsLabel, 'Now', 'What happened', 'Last change'])
  for (const p of s.points) rows.push([p.no, ...(s.catLabel ? [p.cat] : []), p.obs, p.status, whatHappened(p, s).join(', '), p.lastAt ? showDate(dayOf(p.lastAt)) : '—'])
  rows.push([])
  titles.push(rows.length); rows.push([`Recent activity (last ${RECENT_DAYS} days)`])
  if (!s.days.length) rows.push([`Nothing in the last ${RECENT_DAYS} days.`])
  for (const [d, acts] of s.days) rows.push([showDate(d), [...acts.entries()].map(([what, nos]) => `${what} ${nos.join(', ')}`).join(' · ')])
  rows.push([])
  return { rows, heads, titles }
}

/** Writes the summaries at the end of a sheet (the Summary sheet of a report's Excel). */
export function writeSummaries(ws: import('exceljs').Worksheet, summaries: PointsSummaryModel[]) {
  for (const s of summaries) {
    ws.addRow([])
    const { rows, heads, titles } = summarySheetRows(s)
    rows.forEach((r, i) => {
      const row = ws.addRow(r)
      row.alignment = { vertical: 'top', wrapText: true }
      if (titles.includes(i)) row.font = { bold: true, size: 12 }
      if (heads.includes(i)) {
        row.font = { bold: true, color: { argb: 'FFFFFFFF' } }
        row.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } } })
      }
    })
  }
}
