/**
 * Client, Dec 10 / Dec 13: a read-only summary of a reviewed point table, at the top of the Summary tab, for the PIC
 * and the vendor (any table with a row review: NG points, SOR points, audit observations, Non-OT / Non-OTOP reasons):
 *  - A · counts (points, closed, open, overdue, rounds, plans sent back, timelines revised, closures rejected, beyond MRD,
 *    those that apply to the table);
 *  - B · quick filters (also by clicking a count);
 *  - C · one line per point (its copies in every round taken together) with what happened to it; click for its history;
 *  - D · what happened in the last 7 days, day by day.
 * It reads the rows and their history only (see pointsSummaryModel); it never changes them.
 */
import { useState, type ReactElement } from 'react'
import { TONE_CLASS } from './ReviewTable'
import { showDate } from './showDate'
import { RECENT_DAYS, dayOf, daysBefore, whatHappened, type PointLine, type PointsSummaryModel } from './pointsSummaryModel'
import { APP_TODAY } from '../domain/today'

type Filter = 'all' | 'open' | 'closed' | 'overdue' | 'sentBack' | 'sentBack2' | 'revised' | 'closureRejected' | 'beyond' | 'recent'

const LIST_SHOWN = 10
const DAYS_SHOWN = 3
const timeOf = (at: string) => (/T\d{2}:\d{2}/.test(at) ? new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '')

export function PointsSummary({ summary }: { summary: PointsSummaryModel }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [openPoint, setOpenPoint] = useState<string | null>(null)
  const [allPoints, setAllPoints] = useState(false)
  const [allDays, setAllDays] = useState(false)
  const [hidden, setHidden] = useState(false)
  const { field, points, totals, days, has, noun, nounPlural } = summary
  const tones = field.rowStatus?.tones ?? {}
  const recentFrom = daysBefore(APP_TODAY, RECENT_DAYS - 1)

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
  const sentBackLabel = has.closure ? 'Plans sent back' : 'Sent back'

  return (
    <section className="rounded-xl border border-[var(--color-border)] bg-white p-3 text-xs" data-testid="points-summary">
      <header className="mb-2 flex items-center gap-2">
        <h3 className="text-sm font-semibold text-[var(--color-text)]">{nounPlural} · summary</h3>
        <span className="text-[10.5px] text-[var(--color-muted)]">Read-only. Click a number or a filter to narrow the list.</span>
        <button type="button" onClick={() => setHidden(!hidden)} className="ml-auto text-[11px] font-medium text-[var(--color-primary)] hover:underline" aria-expanded={!hidden}>{hidden ? 'Show summary' : 'Hide summary'}</button>
      </header>
      {!hidden && (
        <div className="space-y-3">
          {/* A · counts */}
          <div className="flex flex-wrap gap-1 rounded-lg bg-[var(--color-surface)]/60 p-1">
            <Count n={totals.all} label={nounPlural} tone="text-slate-900" f="all" />
            <Count n={totals.closed} label="Closed" tone="text-emerald-700" f="closed" />
            <Count n={totals.open} label="Open" tone={totals.open ? 'text-rose-700' : 'text-slate-900'} f="open" />
            {has.overdue && <Count n={totals.overdue} label="Overdue" tone={totals.overdue ? 'text-rose-700' : 'text-slate-900'} f="overdue" />}
            {has.rounds && <div className="min-w-[84px] px-2.5 py-1.5"><div className="text-lg font-bold leading-tight text-slate-900">{totals.rounds}</div><div className="text-[10.5px] text-[var(--color-muted)]">Rounds so far</div></div>}
            <Count n={totals.sentBack} label={sentBackLabel} tone={totals.sentBack ? 'text-amber-700' : 'text-slate-900'} f="sentBack" />
            {has.revised && <Count n={totals.revised} label="Timelines revised" tone={totals.revised ? 'text-blue-700' : 'text-slate-900'} f="revised" />}
            {has.closure && <Count n={totals.closureRejected} label="Closures rejected" tone={totals.closureRejected ? 'text-rose-700' : 'text-slate-900'} f="closureRejected" />}
            {has.beyond && <Count n={totals.beyond} label="Beyond MRD" tone={totals.beyond ? 'text-rose-700' : 'text-slate-900'} f="beyond" />}
          </div>

          {/* B · quick filters */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip f="all" label="All" />
            <Chip f="open" label="Open" />
            {has.overdue && <Chip f="overdue" label="Overdue" />}
            <Chip f="sentBack2" label="Sent back 2+ times" />
            {has.beyond && <Chip f="beyond" label="Beyond MRD" />}
            <Chip f="recent" label={`Changed in the last ${RECENT_DAYS} days`} />
          </div>

          {/* C · one line per point */}
          <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-[var(--color-surface)] text-left text-[var(--color-muted)]">
                  <th className="w-10 px-2.5 py-1.5">#</th>
                  <th className="px-2.5 py-1.5">{summary.obsLabel}</th>
                  <th className="px-2.5 py-1.5">Now</th>
                  <th className="px-2.5 py-1.5">What happened</th>
                  <th className="px-2.5 py-1.5 whitespace-nowrap">Last change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {shown.map((p) => (
                  <PointRow key={p.key} p={p} what={whatHappened(p, summary)} open={openPoint === p.key} onToggle={() => setOpenPoint(openPoint === p.key ? null : p.key)} tone={TONE_CLASS[tones[p.status] ?? (p.closed ? 'success' : 'neutral')]} Badge={Badge} />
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

const BADGE_CLS = (t: string) => (/^Timeline/.test(t) ? 'bg-blue-50 text-blue-700' : /^Closure|^Beyond/.test(t) ? 'bg-rose-50 text-rose-700' : /round/.test(t) ? 'bg-slate-100 text-slate-700' : 'bg-amber-50 text-amber-800')

function PointRow({ p, what, open, onToggle, tone, Badge }: { p: PointLine; what: string[]; open: boolean; onToggle: () => void; tone: string; Badge: (x: { text: string; cls: string }) => ReactElement }) {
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
            {what.map((t) => <Badge key={t} text={t} cls={BADGE_CLS(t)} />)}
            {what.length === 0 && <span className="text-[var(--color-muted)]">—</span>}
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
