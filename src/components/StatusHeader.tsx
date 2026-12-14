/**
 * Client, Dec 12: the one status strip at the top of every activity screen. It answers, in fixed places and the same
 * words on every activity: where the case is (the step bar), what the viewer has to do, what is with the other side
 * and since when, and what happened last. It replaces the "Pending with" box, the Task chip and the "awaiting your
 * decision" / "where your points stand" banners. It only shows engine/statusModel's answer; it decides nothing.
 */
import type { ReactNode } from 'react'
import type { StatusEvent, StatusModel } from '../engine/statusModel'

export interface StatusStep {
  label: string
  state: 'done' | 'current' | 'pending'
}

const dayMs = 86400000
const shortDate = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
/** "since 9 Dec (3 days)". */
const sinceText = (iso: string | undefined, today: string) => {
  if (!iso) return ''
  const days = Math.floor((Date.parse(today) - Date.parse(iso.slice(0, 10))) / dayMs)
  const ago = days <= 0 ? 'today' : `${days} day${days === 1 ? '' : 's'}`
  return `since ${shortDate(iso)} (${ago})`
}
const VERB: Record<StatusEvent['kind'], string> = {
  submitted: 'Submitted', resubmitted: 'Resubmitted', sentBack: 'Sent back', approved: 'Approved', reopened: 'Reopened'
}

export function StatusHeader({ model, viewer, nameOf, steps, today, onGoToMine, showPending = true, aside, risk }: {
  model: StatusModel
  viewer: string
  /** How a role is named to the viewer (e.g. the vendor sees MSIL's roles as "MSIL"). */
  nameOf: (role: string, actorName?: string) => string
  steps: StatusStep[]
  today: string
  /** Jump to the first place the viewer's input is needed (the highlight the client likes). */
  onGoToMine?: () => void
  /** The activity shows what is pending (ActivityDefinition.pendencyBox, on unless false). */
  showPending?: boolean
  /** More of the same row (e.g. the date-change request), so it takes no line of its own. */
  aside?: ReactNode
  /** Client #250 / Dec 13: the at-risk status, in the same line (e.g. "start delayed by 24 days"). */
  risk?: string
}) {
  const { tone, yours, others, last } = model
  const lastText = last
    ? `${VERB[last.kind]} by ${last.role === viewer ? 'you' : nameOf(last.role, last.name)} · ${shortDate(last.at)}${last.comment ? ` · “${last.comment}”` : ''}`
    : ''
  const withOthers = others.filter((o) => o.items.length > 0)
  const chip = 'flex min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5'
  return (
    // Client, Dec 13: two tidy lines. Line 1: where the case is — the flow, every step named — with "At risk" and the
    // date change at its right end (the free space there). Line 2: what it needs now — your action, the other side —
    // and the last event at the right.
    <div className="mt-1.5 space-y-1 rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-[11.5px]" data-testid="status-header" data-tone={tone}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {steps.length > 0 && (
          <ol className="flex flex-wrap items-center gap-y-1" aria-label="Progress of the case" data-testid="status-steps">
            {steps.map((s, i) => (
              <li key={`${s.label}-${i}`} className="flex items-center" data-state={s.state} title={s.label}>
                <span className={`flex items-center gap-1 rounded-full px-1.5 py-0.5 ${s.state === 'current' ? 'bg-blue-50 ring-1 ring-blue-300' : ''}`}>
                  <span aria-hidden="true" className={`inline-flex h-4 w-4 flex-none items-center justify-center rounded-full text-[9.5px] font-bold ${s.state === 'done' ? 'bg-emerald-500 text-white' : s.state === 'current' ? 'bg-[var(--color-primary)] text-white' : 'border border-slate-300 bg-white text-slate-400'}`}>{s.state === 'done' ? '✓' : i + 1}</span>
                  <span className={`whitespace-nowrap ${s.state === 'done' ? 'text-emerald-800' : s.state === 'current' ? 'font-semibold text-[var(--color-primary)]' : 'text-slate-400'}`}>{s.label}</span>
                </span>
                {i < steps.length - 1 && <span aria-hidden="true" className={`mx-1 text-[10px] ${s.state === 'done' ? 'text-emerald-500' : 'text-slate-300'}`}>›</span>}
              </li>
            ))}
          </ol>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {risk && (
            <span data-testid="at-risk-chip" className={`${chip} border-orange-300 bg-orange-50 font-semibold text-orange-800`} title={`At risk: ${risk}`}>
              <span aria-hidden="true">⚠</span>
              <span className="whitespace-nowrap">At risk · {risk}</span>
            </span>
          )}
          {aside}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {showPending && (tone === 'yours' ? (
          <button type="button" onClick={onGoToMine} disabled={!onGoToMine} data-testid="status-yours"
            className={`${chip} border-amber-300 bg-amber-50 text-left text-amber-900 hover:border-amber-500 disabled:cursor-default`}
            title={onGoToMine ? 'Go to where your input is needed' : undefined}>
            <strong className="whitespace-nowrap font-semibold">Your action:</strong>
            <span>{yours.items.join(' · ')}</span>
            {yours.since && <span className="whitespace-nowrap text-amber-700">· {sinceText(yours.since, today)}</span>}
            {onGoToMine && <span aria-hidden="true" className="font-semibold">›</span>}
          </button>
        ) : (
          <span data-testid="status-yours" className={`${chip} ${tone === 'na' ? 'border-slate-200 bg-white text-slate-600' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
            <span aria-hidden="true">✓</span>
            <strong className="whitespace-nowrap font-semibold">{tone === 'closed' ? 'Closed: nothing pending' : tone === 'na' ? 'Not applicable' : 'Nothing needed from you'}</strong>
          </span>
        ))}
        {showPending && withOthers.map((o) => (
          <span key={o.role} data-testid={`status-with-${o.role}`} className={`${chip} border-blue-200 bg-blue-50 text-blue-900`}>
            <strong className="whitespace-nowrap font-semibold">With {nameOf(o.role)}:</strong>
            <span>{o.items.join(' · ')}</span>
            {o.since && <span className="whitespace-nowrap text-blue-700">· {sinceText(o.since, today)}</span>}
          </span>
        ))}
        {lastText && (
          <span data-testid="status-last" className="ml-auto flex min-w-0 items-center gap-1 text-[var(--color-muted)]" title={lastText}>
            <span className="whitespace-nowrap">Last:</span>
            <span className="max-w-[340px] truncate text-[var(--color-text)]">{lastText}</span>
          </span>
        )}
      </div>
    </div>
  )
}
