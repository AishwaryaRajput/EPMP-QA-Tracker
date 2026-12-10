/**
 * Client, Dec 10: a read-only summary of a point table worked in rounds (FieldDefinition.pointsSummary), for inspections
 * with tens of points. Shown above the rounds, to the PIC and the vendor:
 *  - A · counts (points, closed, open, overdue, rounds, plans sent back, timelines revised, closures rejected, beyond MRD);
 *  - B · quick filters (also by clicking a count);
 *  - C · one line per point (its copies in every round taken together) with what happened to it; click for its history;
 *  - D · what happened in the last 7 days, day by day.
 * It reads the rows and their history only; it never changes them.
 */
import { useMemo, useState, type ReactElement } from 'react'
import type { FieldDefinition, RowLogEntry } from '../domain'
import { outsideLog, rowLog, type Row } from '../engine/rowReview'
import { APP_TODAY } from '../domain/today'
import { showDate } from './showDate'
import { TONE_CLASS } from './ReviewTable'

type Filter = 'all' | 'open' | 'closed' | 'overdue' | 'sentBack' | 'sentBack2' | 'revised' | 'closureRejected' | 'beyond' | 'recent'

interface PointLine {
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
}

const RECENT_DAYS = 7
const LIST_SHOWN = 10
const DAYS_SHOWN = 3
const isBlank = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)
const dayOf = (at: string) => at.slice(0, 10)
const daysBefore = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() - n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const timeOf = (at: string) => (/T\d{2}:\d{2}/.test(at) ? new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '')
/** What an entry did, in a few words for the activity log. */
const WORDS: Record<string, string> = { Accept: 'accepted', Reject: 'sent back', Submitted: 'submitted', Resubmitted: 'resubmitted', Updated: 'updated' }
const wordOf = (action: string) => WORDS[action] ?? action.charAt(0).toLowerCase() + action.slice(1)

export function PointsSummary({ field, rows, persona }: { field: FieldDefinition; rows: Row[]; persona: string }) {
  const rv = field.rowReview
  const [filter, setFilter] = useState<Filter>('all')
  const [openPoint, setOpenPoint] = useState<string | null>(null)
  const [allPoints, setAllPoints] = useState(false)
  const [allDays, setAllDays] = useState(false)
  const [hidden, setHidden] = useState(false)
  const noun = field.rowNoun ?? 'point'
  const tones = field.rowStatus?.tones ?? {}
  const rejectValue = rv?.stages[0]?.rejectValue ?? 'Reject'
  const recentFrom = daysBefore(APP_TODAY, RECENT_DAYS - 1)

  const points = useMemo<PointLine[]>(() => {
    if (!rv) return []
    // The history this person may see: an outside role (the vendor) sees its own entries and what was sent back to it.
    const outside = !!rv.outsideView?.roles.includes(persona as never)
    const logOf = (r: Row): RowLogEntry[] => ((outside ? outsideLog(rv, r, persona) : rowLog(r)) ?? []).filter((e): e is RowLogEntry => typeof e !== 'string')
    const byPoint = new Map<string, Row[]>()
    rows.forEach((r, i) => {
      const key = isBlank(r?.point_no) ? `new-${i}` : `p${r.point_no}`
      byPoint.set(key, [...(byPoint.get(key) ?? []), r])
    })
    return [...byPoint.entries()].map(([key, rs]) => {
      const sorted = [...rs].sort((a, b) => Number(a.round ?? 0) - Number(b.round ?? 0))
      const latest = sorted[sorted.length - 1]
      const closed = rs.some((r) => r.pic_judgment === 'Accept')
      const log = sorted.flatMap((r) => logOf(r).map((e) => ({ ...e, round: String(r.round ?? '') }))).sort((a, b) => a.at.localeCompare(b.at))
      const rejects = log.filter((e) => e.action === rejectValue).length
      const closureRejected = rs.filter((r) => r.pic_judgment === 'Reject').length
      const stage = typeof latest._stage === 'number' ? latest._stage : -1
      const status = !isBlank(latest.pt_status) ? String(latest.pt_status)
        : closed ? 'Closed'
          : latest._note ? 'Sent back'
            : stage >= (rv.stages.length || 1) ? 'Plan accepted'
              : stage >= 0 ? 'With MSIL'
                : 'With vendor'
      return {
        key,
        no: isBlank(latest.point_no) ? '—' : String(latest.point_no),
        cat: String(sorted[0].cat ?? ''),
        obs: String(sorted[0].obs ?? ''),
        status,
        closed,
        rounds: new Set(rs.map((r) => String(r.round ?? ''))).size,
        planBack: Math.max(0, rejects - closureRejected),
        closureRejected,
        revised: rs.filter((r) => r.revise === 'Revise timeline').length,
        beyond: rs.some((r) => !isBlank(r.mrd_remark)),
        lastAt: log.length ? log[log.length - 1].at : '',
        log
      }
    }).sort((a, b) => (Number(a.no) || 1e9) - (Number(b.no) || 1e9))
  }, [rows, rv, persona, rejectValue])

  if (!rv || points.length === 0) return null

  const totals = {
    all: points.length,
    closed: points.filter((p) => p.closed).length,
    open: points.filter((p) => !p.closed).length,
    overdue: points.filter((p) => p.status === 'Overdue').length,
    rounds: Math.max(0, ...rows.map((r) => Number(r.round) || 0)),
    sentBack: points.reduce((n, p) => n + p.planBack, 0),
    revised: points.reduce((n, p) => n + p.revised, 0),
    closureRejected: points.reduce((n, p) => n + p.closureRejected, 0),
    beyond: points.filter((p) => p.beyond).length
  }
  const matches = (p: PointLine): boolean => {
    switch (filter) {
      case 'open': return !p.closed
      case 'closed': return p.closed
      case 'overdue': return p.status === 'Overdue'
      case 'sentBack': return p.planBack > 0
      case 'sentBack2': return p.planBack >= 2
      case 'revised': return p.revised > 0
      case 'closureRejected': return p.closureRejected > 0
      case 'beyond': return p.beyond
      case 'recent': return !!p.lastAt && dayOf(p.lastAt) >= recentFrom
      default: return true
    }
  }
  const listed = points.filter(matches)
  const shown = allPoints ? listed : listed.slice(0, LIST_SHOWN)

  // D · the last 7 days: per day, who did what to which points ("PIC sent back #3, #7").
  const days = (() => {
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
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]))
  })()
  const daysShown = allDays ? days : days.slice(0, DAYS_SHOWN)

  const Count = ({ n, label, tone, f }: { n: number; label: string; tone: string; f: Filter }) => (
    <button type="button" onClick={() => setFilter(filter === f ? 'all' : f)} aria-pressed={filter === f} title={`Show only: ${label.toLowerCase()}`}
      className={`min-w-[84px] rounded-lg border px-2.5 py-1.5 text-left transition-colors ${filter === f ? 'border-[var(--color-primary)] bg-blue-50' : 'border-transparent hover:border-[var(--color-border)]'}`}>
      <div className={`text-lg font-bold leading-tight ${tone}`}>{n}</div>
      <div className="text-[10.5px] text-[var(--color-muted)]">{label}</div>
    </button>
  )
  const Chip = ({ f, label }: { f: Filter; label: string }) => (
    <button type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${filter === f ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-white' : 'border-[var(--color-border)] bg-white text-slate-700 hover:border-[var(--color-primary)]'}`}>{label}</button>
  )
  const Badge = ({ text, cls }: { text: string; cls: string }) => <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-medium ${cls}`}>{text}</span>

  return (
    <section className="rounded-xl border border-[var(--color-border)] bg-white p-3 text-xs" data-testid="points-summary">
      <header className="mb-2 flex items-center gap-2">
        <h3 className="text-sm font-semibold text-[var(--color-text)]">{noun.charAt(0).toUpperCase()}{noun.slice(1)}s · summary</h3>
        <span className="text-[10.5px] text-[var(--color-muted)]">Read-only. Click a number or a filter to narrow the list.</span>
        <button type="button" onClick={() => setHidden(!hidden)} className="ml-auto text-[11px] font-medium text-[var(--color-primary)] hover:underline" aria-expanded={!hidden}>{hidden ? 'Show summary' : 'Hide summary'}</button>
      </header>
      {!hidden && (
        <div className="space-y-3">
          {/* A · counts */}
          <div className="flex flex-wrap gap-1 rounded-lg bg-[var(--color-surface)]/60 p-1">
            <Count n={totals.all} label={`${noun}s`} tone="text-slate-900" f="all" />
            <Count n={totals.closed} label="Closed" tone="text-emerald-700" f="closed" />
            <Count n={totals.open} label="Open" tone={totals.open ? 'text-rose-700' : 'text-slate-900'} f="open" />
            <Count n={totals.overdue} label="Overdue" tone={totals.overdue ? 'text-rose-700' : 'text-slate-900'} f="overdue" />
            <div className="min-w-[84px] px-2.5 py-1.5"><div className="text-lg font-bold leading-tight text-slate-900">{totals.rounds}</div><div className="text-[10.5px] text-[var(--color-muted)]">Rounds so far</div></div>
            <Count n={totals.sentBack} label="Plans sent back" tone={totals.sentBack ? 'text-amber-700' : 'text-slate-900'} f="sentBack" />
            <Count n={totals.revised} label="Timelines revised" tone={totals.revised ? 'text-blue-700' : 'text-slate-900'} f="revised" />
            <Count n={totals.closureRejected} label="Closures rejected" tone={totals.closureRejected ? 'text-rose-700' : 'text-slate-900'} f="closureRejected" />
            <Count n={totals.beyond} label="Beyond MRD" tone={totals.beyond ? 'text-rose-700' : 'text-slate-900'} f="beyond" />
          </div>

          {/* B · quick filters */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip f="all" label="All" />
            <Chip f="open" label="Open" />
            <Chip f="overdue" label="Overdue" />
            <Chip f="sentBack2" label="Sent back 2+ times" />
            <Chip f="beyond" label="Beyond MRD" />
            <Chip f="recent" label={`Changed in the last ${RECENT_DAYS} days`} />
          </div>

          {/* C · one line per point */}
          <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface)] text-left text-[var(--color-muted)]">
                  <th className="w-10 px-2.5 py-1.5">#</th>
                  <th className="px-2.5 py-1.5">NG observation</th>
                  <th className="px-2.5 py-1.5">Now</th>
                  <th className="px-2.5 py-1.5">What happened</th>
                  <th className="px-2.5 py-1.5 whitespace-nowrap">Last change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {shown.map((p) => (
                  <PointRow key={p.key} p={p} open={openPoint === p.key} onToggle={() => setOpenPoint(openPoint === p.key ? null : p.key)} tone={TONE_CLASS[tones[p.status] ?? (p.closed ? 'success' : 'neutral')]} Badge={Badge} />
                ))}
                {listed.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-center text-[var(--color-muted)]">No {noun}s match this filter.</td></tr>}
              </tbody>
            </table>
            {listed.length > LIST_SHOWN && (
              <button type="button" onClick={() => setAllPoints(!allPoints)} className="w-full border-t border-[var(--color-border)] py-1.5 text-[11px] font-medium text-[var(--color-primary)] hover:bg-[var(--color-surface)]" aria-expanded={allPoints}>
                {allPoints ? 'Show less' : `Show all ${listed.length} ${noun}s`}
              </button>
            )}
          </div>

          {/* D · recent activity */}
          <div>
            <div className="mb-1 text-[11px] font-semibold text-slate-700">Recent activity (last {RECENT_DAYS} days)</div>
            {days.length === 0 ? (
              <p className="text-[11px] text-[var(--color-muted)]">Nothing in the last {RECENT_DAYS} days.</p>
            ) : (
              <ol className="space-y-1" data-testid="points-recent">
                {daysShown.map(([d, acts]) => (
                  <li key={d} className="flex gap-3">
                    <span className="w-20 shrink-0 font-semibold text-slate-700">{showDate(d)}</span>
                    <span className="text-slate-700">{[...acts.entries()].map(([what, nos]) => `${what} ${nos.join(', ')}`).join(' · ')}</span>
                  </li>
                ))}
              </ol>
            )}
            {days.length > DAYS_SHOWN && (
              <button type="button" onClick={() => setAllDays(!allDays)} className="mt-1 text-[11px] font-medium text-[var(--color-primary)] hover:underline" aria-expanded={allDays}>{allDays ? 'Show less' : 'Show more'}</button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

function PointRow({ p, open, onToggle, tone, Badge }: { p: PointLine; open: boolean; onToggle: () => void; tone: string; Badge: (x: { text: string; cls: string }) => ReactElement }) {
  const times = (n: number) => (n > 1 ? ` ×${n}` : '')
  return (
    <>
      <tr className="cursor-pointer align-top hover:bg-slate-50/70" onClick={onToggle} aria-expanded={open} title="Click for this point's full history">
        <td className="px-2.5 py-1.5 font-mono font-medium text-slate-700">{p.no}</td>
        <td className="px-2.5 py-1.5 text-slate-800">
          <div className="max-w-[260px] truncate" title={p.obs}>{p.obs || '—'}</div>
          {p.cat && <div className="text-[10.5px] text-[var(--color-muted)]">{p.cat}</div>}
        </td>
        <td className="px-2.5 py-1.5"><span className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-semibold ${tone}`}>{p.status}</span></td>
        <td className="px-2.5 py-1.5">
          <div className="flex flex-wrap gap-1">
            {p.planBack > 0 && <Badge text={`Plan sent back${times(p.planBack)}`} cls="bg-amber-50 text-amber-800" />}
            {p.revised > 0 && <Badge text={`Timeline revised${times(p.revised)}`} cls="bg-blue-50 text-blue-700" />}
            {p.closureRejected > 0 && <Badge text={`Closure rejected${times(p.closureRejected)}`} cls="bg-rose-50 text-rose-700" />}
            {p.beyond && <Badge text="Beyond MRD" cls="bg-rose-50 text-rose-700" />}
            <Badge text={`${p.rounds} round${p.rounds === 1 ? '' : 's'}`} cls="bg-slate-100 text-slate-700" />
          </div>
        </td>
        <td className="whitespace-nowrap px-2.5 py-1.5 text-slate-600">{p.lastAt ? showDate(dayOf(p.lastAt)) : '—'}</td>
      </tr>
      {open && (
        <tr className="bg-slate-50/60">
          <td />
          <td colSpan={4} className="px-2.5 py-2">
            {p.log.length === 0 ? <span className="text-[var(--color-muted)]">No history yet.</span> : (
              <ol className="space-y-0.5 text-[11px] text-slate-600" data-testid="point-history">
                {[...p.log].reverse().map((e, i) => (
                  <li key={i}>
                    <span className="text-slate-400">{showDate(dayOf(e.at))}{timeOf(e.at) ? `, ${timeOf(e.at)}` : ''}</span>
                    {e.round && <span className="text-slate-400"> · Round {e.round}</span>} · <span className="font-semibold text-slate-700">{e.by}</span> · {e.action}{e.text && <span> – “{e.text}”</span>}
                  </li>
                ))}
              </ol>
            )}
          </td>
        </tr>
      )}
    </>
  )
}
