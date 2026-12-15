/**
 * Client, Dec 16: RYG (Red / Yellow / Green) of an activity for one part, from its configuration (ActivityDefinition.ryg):
 *
 *  Duration activity (actual start + actual end against the planned start + end; D = planned duration in days):
 *   - not started:  Green before the planned start or up to 10% of D late; Yellow up to 20%; Red beyond, or planned end passed
 *   - started:      Green if started up to 10% of D late, Yellow if later (planned end not passed); Red once the planned end passed
 *   - completed:    Green on or before the planned end (even if it started late); Red after it
 *  Single-day activity (done on one day within the planned window):
 *   - not done:     Green up to 70% of the window passed; Yellow up to 90%; Red beyond, or the window has closed
 *   - done:         Green within the window; Red after it
 *  Quality (NG points of the configured tables):
 *   - Red while any NG point is open (client, Dec 16), or one was closed after its planned closure date, or on / after
 *     the MRD; Green when every point is closed on time and before the MRD. No points: not applicable.
 *  Cascading (a predecessor of the same part running late, ActivityDefinition.dependsOn): at least Yellow.
 *
 * The overall colour is the worst; every logic's reason is kept, red first. Generic: dates are read through the
 * configuration (field keys, "table.column", "@firstEntry", "@closed"); no activity or field is known here.
 */
import type { ActivityDefinition, ActivityEntry, FieldDefinition, ResolvedDates, RygDateSource } from '../domain'
import { isRowClosed, type Row } from './rowReview'

export type RygLevel = 'Green' | 'Yellow' | 'Red'
export interface RygReason {
  level: RygLevel
  logic: 'Duration' | 'Single-day' | 'Quality' | 'Cascading' | 'Timeline'
  /** One sentence, e.g. "Started 6 days late (12% of the 50-day plan)". */
  text: string
  /** Details, one per line (e.g. each NG point). */
  lines?: string[]
}
export interface RygDetail {
  ryg: RygLevel | 'Grey' | 'NA'
  reasons: RygReason[]
}
export interface PredecessorRisk {
  /** Days the predecessor's finish now falls after this activity's planned start (with the lag). */
  days: number
  /** The predecessor and why it is late, in words. */
  from: string
  activity: string
}

const DAY = 86400000
const iso = (v: unknown): string | undefined => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : undefined)
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY)
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const show = (d: string) => { const [y, m, dd] = d.split('-'); return `${dd}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m) - 1]}-${y}` }
const RANK: Record<RygLevel, number> = { Green: 0, Yellow: 1, Red: 2 }
export const worstLevel = (ls: RygLevel[]): RygLevel => ls.reduce<RygLevel>((w, l) => (RANK[l] > RANK[w] ? l : w), 'Green')
const isBlank = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)

/** The date a source names on this entry (see RygDateSource); undefined when it has none yet. */
export function rygDate(src: RygDateSource, values: Record<string, any>, entry: Pick<ActivityEntry, 'history' | 'validationState' | 'values'> | undefined): string | undefined {
  if (src === '@firstEntry') {
    const first = (entry?.history ?? []).map((h) => iso(h.timestamp)).filter((d): d is string => !!d).sort()[0]
    return first
  }
  if (src === '@closed') {
    if (entry?.validationState !== 'Approved') return undefined
    return (entry.history ?? []).filter((h) => h.action === 'Approved').map((h) => iso(h.timestamp)).filter((d): d is string => !!d).sort().pop()
  }
  const dot = src.indexOf('.')
  if (dot > 0 && Array.isArray(values[src.slice(0, dot)])) {
    const col = src.slice(dot + 1)
    return (values[src.slice(0, dot)] as Row[]).map((r) => iso(r?.[col])).filter((d): d is string => !!d).sort().pop()
  }
  return iso(values[src])
}
const firstDate = (srcs: RygDateSource[] | undefined, values: Record<string, any>, entry: Parameters<typeof rygDate>[2]) => {
  for (const s of srcs ?? []) { const d = rygDate(s, values, entry); if (d) return d }
  return undefined
}

/** Duration logic (see the top of this file). */
export function durationRyg(start: string, end: string, actualStart: string | undefined, actualEnd: string | undefined, today: string, lim: { y: number; r: number }): RygReason {
  const D = Math.max(1, days(start, end))
  const pct = (n: number) => Math.round((100 * n) / D)
  const plan = `the ${plural(D, 'day')} plan (${show(start)} → ${show(end)})`
  if (actualEnd) {
    const late = days(end, actualEnd)
    return late > 0
      ? { level: 'Red', logic: 'Duration', text: `Completed ${plural(late, 'day')} after the planned end: ${show(actualEnd)}, planned ${show(end)}` }
      : { level: 'Green', logic: 'Duration', text: `Completed on ${show(actualEnd)}, on or before the planned end ${show(end)}` }
  }
  if (actualStart) {
    const late = Math.max(0, days(start, actualStart))
    if (today > end) return { level: 'Red', logic: 'Duration', text: `Started ${show(actualStart)}, not completed and the planned end ${show(end)} has passed` }
    if (pct(late) > lim.y) return { level: 'Yellow', logic: 'Duration', text: `Started ${plural(late, 'day')} late (${pct(late)}% of ${plan}); not completed yet` }
    return { level: 'Green', logic: 'Duration', text: late > 0 ? `Started ${plural(late, 'day')} late (${pct(late)}% of ${plan}), within ${lim.y}%` : `Started on time (${show(actualStart)}); planned end ${show(end)}` }
  }
  if (today > end) return { level: 'Red', logic: 'Duration', text: `Not started and the planned end ${show(end)} has passed` }
  if (today <= start) return { level: 'Green', logic: 'Duration', text: `Not started; the planned start ${show(start)} is not reached yet` }
  const late = days(start, today)
  if (pct(late) > lim.r) return { level: 'Red', logic: 'Duration', text: `Not started, ${plural(late, 'day')} after the planned start ${show(start)} (${pct(late)}% of ${plan}, more than ${lim.r}%)` }
  if (pct(late) > lim.y) return { level: 'Yellow', logic: 'Duration', text: `Not started, ${plural(late, 'day')} after the planned start ${show(start)} (${pct(late)}% of ${plan})` }
  return { level: 'Green', logic: 'Duration', text: `Not started, ${plural(late, 'day')} after the planned start ${show(start)} (${pct(late)}% of ${plan}, within ${lim.y}%)` }
}

/** Single-day logic (see the top of this file). */
export function singleDayRyg(start: string, end: string, done: string | undefined, today: string, lim: { y: number; r: number }): RygReason {
  const win = `the window ${show(start)} → ${show(end)}`
  if (done) {
    return done > end
      ? { level: 'Red', logic: 'Single-day', text: `Done on ${show(done)}, ${plural(days(end, done), 'day')} after ${win}` }
      : { level: 'Green', logic: 'Single-day', text: `Done on ${show(done)}, within ${win}` }
  }
  if (today > end) return { level: 'Red', logic: 'Single-day', text: `Not done and ${win} has closed (${plural(days(end, today), 'day')} ago)` }
  if (today <= start) return { level: 'Green', logic: 'Single-day', text: `Not done; ${win} has not started` }
  const W = Math.max(1, days(start, end))
  const pct = Math.round((100 * days(start, today)) / W)
  if (pct > lim.r) return { level: 'Red', logic: 'Single-day', text: `Not done, ${pct}% of ${win} has passed (more than ${lim.r}%)` }
  if (pct > lim.y) return { level: 'Yellow', logic: 'Single-day', text: `Not done, ${pct}% of ${win} has passed` }
  return { level: 'Green', logic: 'Single-day', text: `Not done, ${pct}% of ${win} has passed (within ${lim.y}%)` }
}

/** The points of a reviewed table: one per point number (its rows across rounds), else one per row. */
function pointsOf(field: FieldDefinition, rows: Row[]) {
  const cols = field.columns ?? []
  const no = cols.find((c) => c.type === 'number' && c.autoFill?.from === 'field' && c.key !== field.groupRowsBy)
  const rv = field.rowReview
  const recordStage = rv?.stages.find((s) => s.recordTo)
  const closedRow = (r: Row) => !!rv && (recordStage?.recordTo ? r[recordStage.recordTo.column] === recordStage.acceptValue : isRowClosed(r, rv) && r._outcome !== 'Rejected')
  const byPoint = new Map<string, Row[]>()
  rows.forEach((r, i) => {
    const key = no && !isBlank(r?.[no.key]) ? String(r[no.key]) : `#${i + 1}`
    byPoint.set(key, [...(byPoint.get(key) ?? []), r])
  })
  return [...byPoint.entries()].map(([key, rs]) => ({ no: key.replace(/^#/, ''), rows: rs, closed: rs.some(closedRow) }))
}

/** Quality logic over the configured NG tables (see the top of this file); undefined while no table has a point. */
export function qualityRyg(def: Pick<ActivityDefinition, 'fields' | 'ryg'>, values: Record<string, any>, mrd: string | undefined): RygReason | undefined {
  const tables = def.ryg?.quality?.tables ?? []
  const open: string[] = [], late: string[] = [], beyond: string[] = []
  let total = 0
  const m = iso(mrd)
  for (const t of tables) {
    const f = def.fields.find((x) => x.key === t.table)
    const rows: Row[] = Array.isArray(values[t.table]) ? values[t.table] : []
    if (!f || !rows.length) continue
    const noun = f.rowNoun ?? 'NG point'
    for (const p of pointsOf(f, rows)) {
      total++
      const at = `${f.label} · ${noun} #${p.no}`
      const planned = p.rows.flatMap((r) => t.planned.map((c) => iso(r?.[c]))).filter((d): d is string => !!d).sort().pop()
      if (!p.closed) { open.push(`${at}: open${planned ? ` (planned closure ${show(planned)})` : ''}`); continue }
      const closedOn = p.rows.flatMap((r) => t.closedOn.map((c) => iso(r?.[c]))).filter((d): d is string => !!d).sort().pop()
      if (closedOn && planned && closedOn > planned) late.push(`${at}: closed ${show(closedOn)}, ${plural(days(planned, closedOn), 'day')} after its planned closure ${show(planned)}`)
      if (closedOn && m && closedOn >= m) beyond.push(`${at}: closed ${show(closedOn)}, not before the MRD ${show(m)}`)
    }
  }
  if (!total) return undefined
  const lines = [...open, ...late, ...beyond]
  if (lines.length) {
    const parts = [open.length ? `${plural(open.length, 'NG point')} open` : '', late.length ? `${late.length} closed after the planned closure date` : '', beyond.length ? `${beyond.length} closed on / after the MRD` : ''].filter(Boolean)
    return { level: 'Red', logic: 'Quality', text: parts.join(', '), lines }
  }
  return { level: 'Green', logic: 'Quality', text: `All ${plural(total, 'NG point')} closed on or before their planned closure date and before the MRD` }
}

/** The RYG of one activity instance with every reason (red first). */
export function rygDetail(o: {
  def: Pick<ActivityDefinition, 'fields' | 'ryg'>
  entry: Pick<ActivityEntry, 'history' | 'validationState' | 'values' | 'notApplicable'> | undefined
  dates: ResolvedDates
  /** The entry's values with its calculations. */
  values: Record<string, any>
  today: string
  mrd?: string
  predecessor?: PredecessorRisk
}): RygDetail {
  if (o.entry?.notApplicable) return { ryg: 'NA', reasons: [] }
  if (o.dates.status !== 'resolved') return { ryg: 'Grey', reasons: [{ level: 'Green', logic: 'Timeline', text: 'Awaiting the MRD: no planned dates yet' }] }
  const { start, end } = o.dates
  const cfg = o.def.ryg ?? { singleDay: { done: ['@closed'] } }
  const L = cfg.limits ?? {}
  const reasons: RygReason[] = []
  if (cfg.duration) {
    reasons.push(durationRyg(start, end, firstDate(cfg.duration.actualStart, o.values, o.entry), firstDate(cfg.duration.actualEnd, o.values, o.entry), o.today, { y: L.startYellowPct ?? 10, r: L.startRedPct ?? 20 }))
  }
  if (cfg.singleDay) reasons.push(singleDayRyg(start, end, firstDate(cfg.singleDay.done, o.values, o.entry), o.today, { y: L.windowYellowPct ?? 70, r: L.windowRedPct ?? 90 }))
  const q = cfg.quality ? qualityRyg(o.def, o.values, o.mrd) : undefined
  if (q) reasons.push(q)
  if (o.predecessor && o.predecessor.days > 0) reasons.push({ level: 'Yellow', logic: 'Cascading', text: `${o.predecessor.activity} runs late: ${o.predecessor.from}; this activity may start ${plural(o.predecessor.days, 'day')} after its planned start` })
  if (!reasons.length) reasons.push(singleDayRyg(start, end, rygDate('@closed', o.values, o.entry), o.today, { y: L.windowYellowPct ?? 70, r: L.windowRedPct ?? 90 }))
  reasons.sort((a, b) => RANK[b.level] - RANK[a.level])
  return { ryg: worstLevel(reasons.map((r) => r.level)), reasons }
}

/**
 * When the activity finishes, as far as its RYG logic knows: done (its actual end / done date), else the later of the
 * planned end and today once the planned end has passed. `late` = days after the planned end.
 */
export function expectedFinish(def: Pick<ActivityDefinition, 'ryg'>, entry: Parameters<typeof rygDate>[2], values: Record<string, any>, dates: ResolvedDates, today: string): { finish: string; late: number; done: boolean } | undefined {
  if (dates.status !== 'resolved') return undefined
  const cfg = def.ryg ?? { singleDay: { done: ['@closed'] } }
  const done = cfg.duration ? firstDate(cfg.duration.actualEnd, values, entry) : firstDate(cfg.singleDay?.done ?? ['@closed'], values, entry)
  if (done) return { finish: done, late: Math.max(0, days(dates.end, done)), done: true }
  const finish = today > dates.end ? today : dates.end
  return { finish, late: Math.max(0, days(dates.end, finish)), done: false }
}

/**
 * A finish-to-start predecessor's delay on this activity: its expected finish (+ lag) after this activity's planned start,
 * only when the predecessor runs late. `pushDays` = an extra push the predecessor already knows of (its own late steps).
 */
export function predecessorDelay(pred: { name: string; finish: { finish: string; late: number; done: boolean }; pushDays?: number; pushFrom?: string }, lagDays: number, start: string): PredecessorRisk | undefined {
  const late = Math.max(pred.finish.late, pred.pushDays ?? 0)
  if (late <= 0) return undefined
  const finish = pred.finish.done || !(pred.pushDays && pred.pushDays > pred.finish.late) ? pred.finish.finish : addDays(pred.finish.finish, (pred.pushDays ?? 0) - pred.finish.late)
  const over = days(start, addDays(finish, lagDays))
  if (over <= 0) return undefined
  const why = pred.pushDays && pred.pushDays >= pred.finish.late && pred.pushFrom ? `${pred.pushFrom} is ${plural(pred.pushDays, 'day')} late` : pred.finish.done ? `finished ${show(pred.finish.finish)}, ${plural(pred.finish.late, 'day')} after its plan` : `not finished, ${plural(pred.finish.late, 'day')} past its planned end`
  return { days: Math.min(over, late), from: why, activity: pred.name }
}
