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

/**
 * Client, Dec 14: one reason the form is at risk (activity not started / started late, NG beyond MRD, plan not sent
 * again in time, cascading risk). Shown as a chip in the Risk segment; all of them in the list it opens.
 */
export interface RiskReason {
  /** Stable id (also the chip's test id: risk-<id>). */
  id: string
  /** Short words in the chip, e.g. "Delay: 15 days". */
  chip: string
  /** The bold part shown in red, e.g. "(2 days overdue)". */
  emphasis?: string
  /** The reason in one sentence (the list's heading for it). */
  title: string
  /** The details, one per line (e.g. each NG point concerned). */
  lines?: string[]
  icon: 'calendar' | 'link' | 'flag' | 'clock'
  /** Where to see it (e.g. the Summary tab for the points). */
  action?: { label: string; onClick: () => void }
}

const ICON_PATH: Record<RiskReason['icon'], ReactNode> = {
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
  link: <><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></>,
  flag: <><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>
}
const RiskIcon = ({ name }: { name: RiskReason['icon'] }) => (
  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="flex-none">{ICON_PATH[name]}</svg>
)
/** Chips shown in the Risk segment before "+N more" (the rest are in the list). */
const RISK_CHIPS_SHOWN = 2
/** Old test ids kept for the delay and cascading-risk chips. */
const RISK_TESTID: Record<string, string> = { notStarted: 'delay-chip', cascade: 'cascade-chip' }

/** Client, Dec 14: every risk reason with its details; opened from the "At risk" tag or any risk chip. */
export function RiskList({ risks, onClose }: { risks: RiskReason[]; onClose: () => void }) {
  return (
    <div role="dialog" aria-label="Why this form is at risk" data-testid="risk-list"
      className="absolute left-3 right-3 top-full z-30 mt-1 rounded-xl border border-orange-200 bg-white p-3 text-[13px] shadow-lg">
      <div className="mb-2 flex items-center gap-2">
        <span className="font-semibold text-orange-800">☆ At risk</span>
        <span className="text-[12px] text-[var(--color-muted)]">{risks.length} reason{risks.length === 1 ? '' : 's'}</span>
        <button type="button" onClick={onClose} className="ml-auto rounded px-2 py-0.5 text-[12px] font-semibold text-[var(--color-primary)] hover:bg-blue-50" data-testid="risk-list-close">Close</button>
      </div>
      <ol className="space-y-2">
        {risks.map((r) => (
          <li key={r.id} className="flex gap-2 rounded-lg border border-[var(--color-border)] px-2.5 py-2" data-testid={`risk-item-${r.id}`}>
            <span className="mt-0.5 text-orange-700"><RiskIcon name={r.icon} /></span>
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-[var(--color-text)]">{r.title}</div>
              {r.lines && r.lines.length > 0 && (
                <ul className="mt-0.5 space-y-0.5 text-[12.5px] text-slate-700">
                  {r.lines.slice(0, 8).map((l, i) => <li key={i}>{l}</li>)}
                  {r.lines.length > 8 && <li className="text-[var(--color-muted)]">and {r.lines.length - 8} more</li>}
                </ul>
              )}
            </div>
            {r.action && (
              <button type="button" onClick={() => { r.action!.onClick(); onClose() }} className="h-fit flex-none rounded-md border border-[var(--color-primary)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--color-primary)] hover:bg-blue-50">{r.action.label}</button>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}

export function StatusHeader({ model, viewer, nameOf, steps, today, onGoToMine, showPending = true, aside, risks = [], riskOpen = false, onRiskOpen }: {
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
  /** At the right end of the pending line (e.g. the date-change request). */
  aside?: ReactNode
  /** Client, Dec 14: why the form is at risk (the Risk segment next to "Pending with"). */
  risks?: RiskReason[]
  /** The list of every reason is open. */
  riskOpen?: boolean
  onRiskOpen?: (open: boolean) => void
}) {
  const { tone, yours, others, last } = model
  const lastText = last
    ? `${VERB[last.kind]} by ${last.role === viewer ? 'you' : nameOf(last.role, last.name)} · ${shortDate(last.at)}${last.comment ? ` · “${last.comment}”` : ''}`
    : ''
  // Each side once, the viewer's own side first (client, Dec 16): MSIL first for the PIC / SIC / DPM, the vendor first
  // for the vendor — "MSIL: 1 NG point to decide", "Vendor: Nothing pending".
  const sideName = (role: string) => (role === 'Vendor' ? 'Vendor' : role === 'PIC' ? 'MSIL' : nameOf(role))
  const viewerIsVendor = viewer === 'Vendor'
  const sides = [...(['Vendor', 'PIC'].includes(viewer) || yours.items.length ? [yours] : []), ...others]
    .sort((x, y) => ((x.role === 'Vendor') === viewerIsVendor ? 0 : 1) - ((y.role === 'Vendor') === viewerIsVendor ? 0 : 1))
  // Client, Dec 16: nothing cut off with "…": a long line wraps inside its chip, and chips wrap onto the next line.
  const pill = 'inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1'
  return (
    // Client, Dec 14: two framed lines under the part details. Line 1: what is pending with whom, the risks, and the
    // date-change request at the right. Line 2: "Progress Status" — the flow, the current step marked.
    <div className="mt-2 space-y-2 text-[12.5px] tabular-nums" data-testid="status-header" data-tone={tone}>
      <div className="relative">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--color-border)] bg-white px-3 py-2" data-testid="status-pending-row">
        {showPending && (
          <>
            <span className="mr-0.5 flex-none whitespace-nowrap font-medium text-[var(--color-muted)]">Pending with</span>
            {tone === 'closed' || tone === 'na' ? (
              <span data-testid="status-yours" className={`${pill} border-emerald-200 bg-emerald-50 font-semibold text-emerald-800`}>
                ✓ {tone === 'closed' ? 'Closed: nothing pending' : 'Not applicable'}
              </span>
            ) : sides.map((o) => {
              const mine = o.role === viewer
              const open = o.items.length > 0
              const text = open ? o.items.join(' · ') : 'Nothing pending'
              const since = o.since ? sinceText(o.since, today) : ''
              const cls = open ? (mine ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-blue-200 bg-blue-50 text-blue-900') : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)]'
              return (
                <span key={o.role} data-testid={mine ? 'status-yours' : `status-with-${o.role}`} className={`${pill} ${cls}`} title={[text, since].filter(Boolean).join(' · ')}>
                  <strong className="whitespace-nowrap font-semibold">{sideName(o.role)}:</strong>
                  {mine && open && onGoToMine
                    ? <button type="button" onClick={onGoToMine} className="text-left font-medium underline decoration-1 underline-offset-2 hover:text-[var(--color-primary)]" title="Go to where your input is needed">{text}</button>
                    : <span>{text}</span>}
                  {open && since && <span className="whitespace-nowrap text-[12px] opacity-75">· {since}</span>}
                </span>
              )
            })}
          </>
        )}
        {/* Client, Dec 14: the Risk segment, next to "Pending with": a chip per reason (the first two, then "+N more");
            any chip opens the list of every reason. Closed / not applicable forms carry no risk. */}
        {tone !== 'closed' && tone !== 'na' && (
          <span className="flex min-w-0 flex-wrap items-center gap-2 border-l border-[var(--color-border)] pl-2.5" data-testid="status-risk-segment">
            <span className="flex-none whitespace-nowrap font-medium text-[var(--color-muted)]">Risk</span>
            {risks.length === 0 ? (
              <span className={`${pill} flex-none border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)]`} data-testid="risk-none">None</span>
            ) : (
              <>
                {risks.slice(0, RISK_CHIPS_SHOWN).map((r, i) => (
                  <button key={r.id} type="button" onClick={() => onRiskOpen?.(!riskOpen)} aria-expanded={riskOpen}
                    data-testid={RISK_TESTID[r.id] ?? `risk-${r.id}`} title={`${r.title} · click for every reason`}
                    className={`${pill} ${i === 0 ? 'flex-none' : ''} border-rose-200 bg-rose-50 text-rose-800 hover:border-rose-400`}>
                    <RiskIcon name={r.icon} />
                    <span className="text-left font-medium">{r.chip}{r.emphasis ? <strong className="ml-1 font-semibold text-rose-700">{r.emphasis}</strong> : null}</span>
                  </button>
                ))}
                {risks.length > RISK_CHIPS_SHOWN && (
                  <button type="button" onClick={() => onRiskOpen?.(!riskOpen)} aria-expanded={riskOpen} data-testid="risk-more"
                    className={`${pill} flex-none border-rose-200 bg-white font-semibold text-rose-800 hover:border-rose-400`}>
                    +{risks.length - RISK_CHIPS_SHOWN} more
                  </button>
                )}
              </>
            )}
          </span>
        )}
        {lastText && (
          <span data-testid="status-last" className="ml-auto min-w-0 text-right text-[12px] text-[var(--color-muted)]" title={lastText}>Last: <span className="text-[var(--color-text)]">{lastText}</span></span>
        )}
        {aside && <span className={`flex flex-none items-center ${lastText ? '' : 'ml-auto'}`}>{aside}</span>}
      </div>
      {riskOpen && risks.length > 0 && <RiskList risks={risks} onClose={() => onRiskOpen?.(false)} />}
      </div>
      {steps.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--color-surface)] px-3 py-2" data-testid="status-progress-row">
          <span className="flex-none whitespace-nowrap font-semibold text-[var(--color-text)]">Progress Status</span>
          <ol className="flex min-w-0 flex-1 flex-wrap items-center gap-y-1" aria-label="Progress of the case" data-testid="status-steps">
            {steps.map((s, i) => (
              <li key={`${s.label}-${i}`} className={`flex min-w-0 items-center ${s.state === 'current' ? 'flex-none' : 'shrink'}`} data-state={s.state} title={s.label}>
                <span className={`flex min-w-0 items-center gap-1.5 rounded-full px-2 py-1 ${s.state === 'current' ? 'bg-blue-100' : ''}`}>
                  <span aria-hidden="true" className={`inline-flex h-6 w-6 flex-none items-center justify-center rounded-full text-[12px] font-bold ${s.state === 'done' ? 'bg-emerald-500 text-white' : s.state === 'current' ? 'bg-[var(--color-primary)] text-white' : 'border border-slate-300 bg-white text-slate-600'}`}>{s.state === 'done' ? '✓' : i + 1}</span>
                  <span className={`${s.state === 'current' ? 'font-semibold text-[var(--color-primary)]' : s.state === 'done' ? 'text-[var(--color-text)]' : 'text-slate-500'}`}>{s.label}</span>
                </span>
                {i < steps.length - 1 && <span aria-hidden="true" className="mx-1 flex-none text-[15px] font-semibold text-slate-700">›</span>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}
