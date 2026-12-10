/**
 * Client preview (Dec 10): a point table worked in rounds, shown point by point instead of round by round.
 *  - A progress bar for the case (FieldDefinition.workspaceSteps).
 *  - "n points need you" with "Go to next one".
 *  - Left: one line per point (its copies in every round taken together), with its step now in plain words, and filters.
 *  - Right: the chosen point as a short form (the same cells and rules as the table, via `renderPoint`), latest round first.
 *  - Under the list: send every ready point in one go.
 * It only arranges the screen: every edit, decision and send goes through the same functions as the round view.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ConditionNode, FieldDefinition } from '../domain'
import { canSendRow, decisionStatus, type Row, type RowRule } from '../engine/rowReview'
import { isMine, pendingByPoint, stepWords } from '../engine/pointOwnership'

type Filter = 'mine' | 'theirs' | 'open' | 'overdue' | 'closed' | 'all'
type Tone = 'mine' | 'waiting' | 'late' | 'done' | 'back'

interface Point {
  key: string
  no: string
  obs: string
  cat: string
  round: string
  copies: number[]
  /** The copy to open first: the one that needs this person, else the latest. */
  focus: number
  step: string
  tone: Tone
  /** Every open step (who it is with), e.g. the plan with MSIL and the closure with the vendor. */
  steps: { text: string; mine: boolean; tone: Tone; index: number; waiting: boolean }[]
  mine: boolean
  /** A step is with the other side (e.g. the vendor, for the PIC). */
  theirs: boolean
  closed: boolean
  overdue: boolean
}

const TONES: Record<Tone, string> = {
  mine: 'bg-amber-50 text-amber-900 border-amber-200',
  waiting: 'bg-blue-50 text-blue-700 border-blue-200',
  late: 'bg-rose-50 text-rose-700 border-rose-200',
  done: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  back: 'bg-orange-50 text-orange-800 border-orange-200'
}
const blank = (v: unknown) => v === undefined || v === null || v === ''

export interface PointWorkspaceProps {
  field: FieldDefinition
  rows: Row[]
  persona: string
  entryState?: string
  rowRule?: RowRule
  /** Evaluates a form-level condition (the progress bar's steps). */
  formRule?: (c: ConditionNode) => boolean
  /** The chosen point's copies (row indexes), shown as forms. */
  renderPoint: (indexes: number[]) => ReactNode
  /** The inspection rows of the rounds (dates, results, evidence), shown above the points. */
  inspections?: ReactNode
  /** Adds a point; returns its row index (to open it). */
  onAdd?: () => number | undefined
  onSendRows?: (indexes: number[]) => void
  onSendDecisions?: (indexes: number[]) => void
  /** The other layout. */
  onClassic: () => void
}

export function PointWorkspace({ field, rows, persona, entryState, rowRule, formRule, renderPoint, inspections, onAdd, onSendRows, onSendDecisions, onClassic }: PointWorkspaceProps) {
  const rv = field.rowReview!
  const noun = field.rowNoun ?? 'point'
  const filler = field.enteredBy
  const reviewer = rv.stages.some((s) => s.role === persona)
  const otherSide = persona === filler ? (rv.outsideView?.reviewersAs ?? 'MSIL') : (filler === 'Vendor' ? 'vendor' : filler ?? 'vendor')

  // Client, Dec 10: every open step of a point and who it is with (its plan may be with MSIL while its closure is with
  // the vendor), from the shared pendingByPoint (the same as the counts at the top of the form and the report).
  const points = useMemo<Point[]>(() => {
    const groups = new Map<string, number[]>()
    rows.forEach((r, i) => {
      const k = blank(r?.point_no) ? `row-${i}` : `p-${r.point_no}`
      groups.set(k, [...(groups.get(k) ?? []), i])
    })
    const pending = pendingByPoint(field, rows)
    return [...groups.entries()].map(([key, idx]) => {
      const copies = [...idx].sort((a, b) => Number(rows[b].round ?? 0) - Number(rows[a].round ?? 0))
      const latest = rows[copies[0]]
      const first = rows[copies[copies.length - 1]]
      const open = pending.get(key) ?? []
      const closed = copies.some((i) => rows[i].pic_judgment === 'Accept')
      const overdue = !closed && copies.some((i) => String(rows[i].pt_status ?? '') === 'Overdue')
      const steps = open.map((p) => {
        const mine = isMine(p, persona)
        const tone: Tone = mine ? 'mine' : p.what === 'plan-again' ? 'back' : 'waiting'
        // For the vendor, MSIL's reviewers go by "MSIL"; the words already say so.
        return { text: stepWords(p, mine), mine, tone, index: p.index, waiting: p.waiting }
      }) as Point['steps']
      const mineSteps = steps.filter((x) => x.mine)
      if (closed) steps.length = 0
      if (closed) steps.push({ text: String(copies.map((i) => rows[i].pt_status).find((x) => String(x ?? '').startsWith('Closed')) ?? 'Closed'), mine: false, tone: String(rows[copies[0]].pt_status ?? '') === 'Closed late' ? 'late' : 'done', index: copies[0], waiting: false })
      else if (overdue) steps.push({ text: 'Overdue', mine: false, tone: 'late', index: copies[0], waiting: false })
      if (!steps.length) steps.push({ text: 'Plan accepted', mine: false, tone: 'done', index: copies[0], waiting: false })
      return {
        key, copies, focus: mineSteps.length ? mineSteps[0].index : copies[0],
        no: blank(latest.point_no) ? 'new' : String(latest.point_no),
        obs: String(first.obs ?? ''), cat: String(first.cat ?? ''), round: String(latest.round ?? ''),
        step: steps[0].text, tone: steps[0].tone, steps, mine: mineSteps.length > 0, theirs: open.some((p) => p.role !== persona), closed, overdue
      }
    }).sort((a, b) => (a.no === 'new' ? 1e9 : Number(a.no)) - (b.no === 'new' ? 1e9 : Number(b.no)))
  }, [rows, persona, field])

  const mineCount = points.filter((p) => p.mine).length
  const [filter, setFilter] = useState<Filter>(mineCount > 0 ? 'mine' : 'all')
  const [selected, setSelected] = useState<string | null>(null)
  // The open point stays in the list while it is open, even once it no longer matches the filter (e.g. it stops
  // "needing you" as you finish it): otherwise the panel would jump to another point while you type.
  const listed = points.filter((p) => p.key === selected || filter === 'all' || (filter === 'mine' ? p.mine : filter === 'theirs' ? p.theirs : filter === 'open' ? !p.closed : filter === 'overdue' ? p.overdue : p.closed))
  const current = points.find((p) => p.key === selected) ?? listed[0] ?? points[0]
  // The point shown is pinned as the chosen one, so it never changes by itself.
  useEffect(() => {
    if (selected && !points.some((p) => p.key === selected)) setSelected(null)
    else if (!selected && current) setSelected(current.key)
  }, [points, selected, current])
  // The counts at the top of the form ("Pending on you" / "Pending on vendor") open the list on those points.
  useEffect(() => {
    const on = (e: Event) => {
      const f = (e as CustomEvent<string>).detail === 'theirs' ? 'theirs' : 'mine'
      const first = points.find((p) => (f === 'mine' ? p.mine : p.theirs))
      setFilter(f)
      if (first) setSelected(first.key)
      window.setTimeout(() => document.querySelector('[data-testid="point-workspace"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30)
    }
    window.addEventListener('epmp:points-filter', on)
    return () => window.removeEventListener('epmp:points-filter', on)
  }, [points])

  const goNext = () => {
    const mine = points.filter((p) => p.mine)
    if (!mine.length) return
    const at = mine.findIndex((p) => p.key === current?.key)
    setFilter('mine')
    setSelected(mine[(at + 1) % mine.length].key)
  }
  const addPoint = () => {
    const i = onAdd?.()
    if (i === undefined) return
    setFilter('all')
    setSelected(`row-${i}`)
  }

  // Everything ready to go in one click: the filler's finished points, the reviewer's decided ones.
  const readyRows = onSendRows ? rows.flatMap((r, i) => (canSendRow(field, r, persona, entryState, rowRule) ? [i] : [])) : []
  const decided = onSendDecisions && reviewer ? decisionStatus(field, rows, persona) : undefined
  const readyDecisions = decided && !decided.missing ? decided.decided : decided ? decided.decided.filter((i) => decisionStatus(field, [rows[i]], persona).missing === '') : []

  const steps = field.workspaceSteps ?? []
  const doneUpTo = steps.findIndex((s) => !(formRule?.(s.doneWhen) ?? false))
  const at = doneUpTo < 0 ? steps.length : doneUpTo

  const chip = (f: Filter, label: string, n: number) => (
    <button type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
      className={`rounded-full border px-2.5 py-0.5 text-[13px] font-medium ${filter === f ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-white' : 'border-[var(--color-border)] bg-white text-slate-700 hover:border-[var(--color-primary)]'}`}>{label} {n}</button>
  )

  return (
    <div className="space-y-3" data-testid="point-workspace">
      {/* Progress of the case, and the switch back to the round view. */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--color-border)] bg-white px-3 py-2">
        {steps.length > 0 && (
          <ol className="flex flex-wrap items-center gap-1.5 text-[13px]" aria-label="Progress of the case">
            {steps.map((s, i) => (
              <li key={s.label} className="flex items-center gap-1.5">
                <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[12px] font-bold ${i < at ? 'bg-emerald-500 text-white' : i === at ? 'bg-[var(--color-primary)] text-white' : 'border border-slate-300 bg-white text-slate-400'}`}>{i < at ? '✓' : i + 1}</span>
                <span className={i === at ? 'font-semibold text-[var(--color-primary)]' : i < at ? 'text-slate-700' : 'text-slate-400'}>{s.label}</span>
                {i < steps.length - 1 && <span className="mx-1 h-px w-5 bg-slate-300" aria-hidden="true" />}
              </li>
            ))}
          </ol>
        )}
        <div className="ml-auto flex items-center gap-2 text-[13px]">
          <span className="text-[var(--color-muted)]">View:</span>
          <button type="button" onClick={onClassic} className="rounded-md border border-[var(--color-border)] bg-white px-2 py-0.5 font-medium text-[var(--color-primary)] hover:border-[var(--color-primary)]" data-testid="switch-round-view">Round by round</button>
          <span className="rounded-md bg-[var(--color-primary)] px-2 py-0.5 font-semibold text-white">Point by point</span>
        </div>
      </div>

      {inspections}

      {/* What waits for this person. */}
      {mineCount > 0 ? (
        <div className="flex items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2" data-testid="workspace-needs-you">
          <span className="text-[16px] font-semibold text-amber-900">{mineCount} {mineCount === 1 ? `${noun} needs` : `${noun}s need`} you</span>
          <span className="text-[13px] text-amber-800">{[...new Set(points.flatMap((p) => p.steps.filter((s) => s.mine).map((s) => s.text.replace('You: ', ''))))].join(' · ')}</span>
          <button type="button" onClick={goNext} className="ml-auto rounded-md bg-[var(--color-primary)] px-3 py-1 text-[13px] font-semibold text-white hover:opacity-90">Go to next one →</button>
        </div>
      ) : points.length > 0 ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[14px] text-emerald-800">Nothing waits for you on the {noun}s right now.</div>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-[minmax(280px,380px)_1fr]">
        {/* One line per point. */}
        <section className="flex flex-col rounded-xl border border-[var(--color-border)] bg-white">
          <header className="border-b border-[var(--color-border)] px-3 py-2">
            <div className="mb-1.5 flex items-center">
              <h3 className="text-[16px] font-semibold text-[var(--color-text)]">{noun.charAt(0).toUpperCase()}{noun.slice(1)}s ({points.length})</h3>
              {onAdd && <button type="button" onClick={addPoint} className="ml-auto text-[13px] font-semibold text-[var(--color-primary)] hover:underline">+ Add {noun}</button>}
            </div>
            <div className="flex flex-wrap gap-1">
              {chip('mine', 'Pending on me', mineCount)}
              {chip('theirs', `Pending on ${otherSide}`, points.filter((p) => p.theirs).length)}
              {chip('open', 'Open', points.filter((p) => !p.closed).length)}
              {chip('overdue', 'Overdue', points.filter((p) => p.overdue).length)}
              {chip('closed', 'Closed', points.filter((p) => p.closed).length)}
              {chip('all', 'All', points.length)}
            </div>
          </header>
          <ul className="max-h-[520px] flex-1 divide-y divide-[var(--color-border)] overflow-y-auto">
            {listed.map((p) => (
              <li key={p.key}>
                <button type="button" onClick={() => setSelected(p.key)} aria-current={current?.key === p.key}
                  className={`block w-full px-3 py-2 text-left ${current?.key === p.key ? 'bg-blue-50/70 ring-1 ring-inset ring-[var(--color-primary)]' : 'hover:bg-slate-50'}`}>
                  {/* The observation in full, then (below it) where the point stands: easy to read, nothing cut off. */}
                  <div className="flex items-start gap-2">
                    <span className="mt-0.5 w-8 shrink-0 text-[13px] font-bold text-slate-500">#{p.no}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium leading-snug text-slate-900">{p.obs || `New ${noun}`}</span>
                      {/* Every open step and who it is with (e.g. the plan with MSIL and the closure with the vendor). */}
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        {p.steps.map((s, i) => <span key={i} className={`rounded-md border px-1.5 py-0.5 text-[12.5px] font-semibold ${TONES[s.tone]}`}>{s.text}</span>)}
                      </span>
                      <span className="mt-0.5 block text-[12.5px] text-[var(--color-muted)]">{[p.cat, p.round && `Latest round ${p.round}`].filter(Boolean).join(' · ')}</span>
                    </span>
                  </div>
                </button>
              </li>
            ))}
            {listed.length === 0 && <li className="px-3 py-6 text-center text-[14px] text-[var(--color-muted)]">{points.length ? `No ${noun}s here. Try "All".` : `No ${noun}s yet.`}</li>}
          </ul>
          {(readyRows.length > 0 || readyDecisions.length > 0) && (
            <footer className="space-y-1.5 border-t border-[var(--color-border)] p-2">
              {readyRows.length > 0 && (
                <button type="button" onClick={() => onSendRows!(readyRows)} className="w-full rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-[14px] font-semibold text-white hover:opacity-90" data-testid="workspace-send-rows">
                  Send {readyRows.length} ready {readyRows.length === 1 ? noun : `${noun}s`} to {rv.outsideView?.reviewersAs ?? rv.stages[0].role}
                </button>
              )}
              {readyDecisions.length > 0 && (
                <button type="button" onClick={() => onSendDecisions!(readyDecisions)} className="w-full rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-[14px] font-semibold text-white hover:opacity-90" data-testid="workspace-send-decisions">
                  Send {readyDecisions.length} {readyDecisions.length === 1 ? 'decision' : 'decisions'} to {filler === 'Vendor' ? 'vendor' : filler}
                </button>
              )}
            </footer>
          )}
        </section>

        {/* The chosen point. */}
        <section className="min-w-0 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)]/40 p-3">
          {current ? (
            <>
              <header className="mb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[16px] font-semibold text-[var(--color-text)]">#{current.no} · {current.obs || `New ${noun}`}</h3>
                  {current.steps.map((s, i) => <span key={i} className={`rounded-md border px-1.5 py-0.5 text-[12.5px] font-semibold ${TONES[s.tone]}`}>{s.text}</span>)}
                </div>
                {current.copies.length > 1 && <p className="mt-0.5 text-[13px] text-[var(--color-muted)]">In {current.copies.length} rounds, latest first. What needs you is marked "Your step now".</p>}
              </header>
              {/* A fixed order (latest round first): it never changes while you type. */}
              {renderPoint(current.copies)}
            </>
          ) : (
            <p className="py-10 text-center text-[14px] text-[var(--color-muted)]">{onAdd ? `No ${noun}s yet. Use "+ Add ${noun}" to raise one.` : `No ${noun}s yet.`}</p>
          )}
        </section>
      </div>
    </div>
  )
}
