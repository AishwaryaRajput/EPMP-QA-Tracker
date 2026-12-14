// Client #242: the planned dates of an activity follow the vendor's approved plan (Vendor Planning). In the form the
// vendor can ask to change them, with a mandatory reason; MSIL (the PIC) accepts (the new dates apply) or rejects with
// a comment (the dates approved before stay; the vendor proposes new ones or keeps them). Every step is in History.
// Generic: shown for any activity with ActivityDefinition.followVendorPlan.
import { useState, type ReactNode } from 'react'
import { approvedPlanDates, plannedDateOwner, type ActivityDefinition, type ActivityEntry, type ResolvedDates } from '../../domain'
import { useQAStore } from '../../store/qaStore'
import { Button, Modal } from '../../components'
import { fmtDate } from '../scope'
import { toast } from '../../components/Toast'

interface Props {
  activity: ActivityDefinition
  templateRowId: string
  /** The part whose record holds the plan (a bundled part following its main part: the main part). */
  partNo: string
  entry: ActivityEntry | undefined
  persona: string
  dates: ResolvedDates
  actorName?: string
  /** Nothing can be changed here (a bundled part following its main part, Not applicable). */
  readOnly?: boolean
  /** How the vendor sees MSIL's reviewers (ActivityDefinition.outsideView). */
  reviewersAs?: string
}

const range = (s?: string, e?: string) => `${s ? fmtDate(s) : '—'} → ${e ? fmtDate(e) : '—'}`

export function PlanChangeRequest({ activity, templateRowId, partNo, entry, persona, dates, actorName, readOnly, reviewersAs }: Props) {
  const submitVendorPlan = useQAStore((s) => s.submitVendorPlan)
  const decideVendorPlans = useQAStore((s) => s.decideVendorPlans)
  const [open, setOpen] = useState(false)
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [reason, setReason] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [comment, setComment] = useState('')
  if (!activity.followVendorPlan || readOnly || dates.status !== 'resolved') return null
  const plan = entry?.vendorPlan
  const status = plan ? plan.status ?? 'Submitted' : undefined
  const ok = approvedPlanDates(plan)
  const inForce = { start: ok?.start ?? dates.start, end: ok?.date ?? dates.end }
  const msil = reviewersAs ?? 'MSIL'
  const vendorPlans = plannedDateOwner(activity) === 'Vendor'
  const closed = entry?.validationState === 'Approved'
  const item = { templateRowId, partNo }

  const openRequest = () => { setStart(inForce.start); setEnd(inForce.end); setReason(''); setOpen(true) }
  const same = start === inForce.start && end === inForce.end
  const formError = !start || !end ? 'Give both dates.' : start > end ? 'The end cannot be before the start.' : same ? 'These are the planned dates already.' : !reason.trim() ? 'Give the reason for the change.' : ''
  const send = () => {
    if (formError) return
    // Always to MSIL for a decision, inside the system window or not.
    const n = submitVendorPlan({ items: [{ ...item, start, date: end, remark: reason.trim(), outside: true }], by: 'Vendor', actorName })
    if (n) { toast(`Date change sent to ${msil}: ${range(start, end)}.`); setOpen(false) }
  }
  const keep = () => {
    if (!ok?.start) return
    const n = submitVendorPlan({ items: [{ ...item, start: ok.start, date: ok.date, remark: 'Kept the approved planned dates', outside: true }], by: 'Vendor', actorName })
    if (n) toast('The approved planned dates are kept.')
  }
  const decide = (decision: 'Approve' | 'Send back') => {
    if (decision === 'Send back' && !comment.trim()) return
    const n = decideVendorPlans({ items: [item], decision, comment: comment.trim() || undefined, by: persona as 'PIC', actorName })
    if (n) { toast(decision === 'Approve' ? 'Date change accepted: the new planned dates apply.' : 'Date change rejected: the planned dates stay.'); setRejecting(false); setComment('') }
  }

  let body: ReactNode = null
  if (persona === 'Vendor' && vendorPlans && !closed) {
    if (status === 'Submitted' && plan) {
      body = (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] text-amber-900" data-testid="plan-change-pending">
          <span className="min-w-0 flex-1"><strong>Date change requested:</strong> {range(plan.current.start, plan.current.date)}{plan.current.remark ? ` (${plan.current.remark})` : ''}. Waiting for {msil}'s decision; the planned dates stay {range(inForce.start, inForce.end)} until then.</span>
        </div>
      )
    } else if (status === 'Sent back' && plan) {
      body = (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] text-rose-900" data-testid="plan-change-rejected">
          <span className="min-w-0 flex-1"><strong>{msil} rejected the date change</strong> {range(plan.current.start, plan.current.date)}{plan.decision?.comment ? `: ${plan.decision.comment}` : ''}. The planned dates stay {range(inForce.start, inForce.end)}: propose new dates, or keep them.</span>
          <Button variant="secondary" size="sm" onClick={openRequest} data-testid="plan-change-open">Propose new dates</Button>
          {ok?.start && <Button variant="secondary" size="sm" onClick={keep} data-testid="plan-change-keep">Keep the planned dates</Button>}
        </div>
      )
    } else {
      body = (
        <div className="flex items-center text-[11.5px]" title={ok ? 'Planned dates from your approved plan (Vendor Planning).' : 'Planned dates from the system plan.'}>
          <button type="button" onClick={openRequest} data-testid="plan-change-open" className="rounded-md border border-[var(--color-border)] bg-white px-2 py-0.5 font-medium text-[var(--color-primary)] hover:border-[var(--color-primary)]">Request date change</button>
        </div>
      )
    }
  } else if (persona !== 'Vendor' && ['PIC', 'SIC', 'Admin'].includes(persona) && status === 'Submitted' && plan && !closed) {
    body = (
      <div className="rounded-md border border-[#bfdbfe] bg-[#eff6ff] px-2.5 py-1.5 text-[11px] text-[#1e3a8a]" data-testid="plan-change-decide">
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1">
            <strong>The vendor asks to change the planned dates</strong> from {range(inForce.start, inForce.end)} to {range(plan.current.start, plan.current.date)}.
            {plan.current.remark ? <> Reason: <em>{plan.current.remark}</em></> : null}
          </span>
          {!rejecting && <Button variant="primary" size="sm" onClick={() => decide('Approve')} data-testid="plan-change-accept">Accept</Button>}
          {!rejecting && <Button variant="secondary" size="sm" onClick={() => setRejecting(true)} data-testid="plan-change-reject">Reject</Button>}
        </div>
        {rejecting && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Comment for the vendor (required)" aria-label="Rejection comment"
              className="min-w-[220px] flex-1 rounded border border-[var(--color-border)] bg-white px-2 py-1 text-xs" data-testid="plan-change-comment" />
            <Button variant="danger" size="sm" disabled={!comment.trim()} onClick={() => decide('Send back')} data-testid="plan-change-reject-confirm">Reject</Button>
            <Button variant="secondary" size="sm" onClick={() => { setRejecting(false); setComment('') }}>Cancel</Button>
          </div>
        )}
      </div>
    )
  }
  if (!body) return null
  return (
    <div className="min-w-0" data-plan-change>
      {body}
      <Modal open={open} onClose={() => setOpen(false)} title="Request a change of the planned dates" size="sm"
        footer={<>
          <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="primary" size="sm" disabled={!!formError} onClick={send} data-testid="plan-change-send">Send to {msil}</Button>
        </>}>
        <div className="space-y-3 text-sm">
          <p className="text-xs text-[var(--color-muted)]">Planned now: {range(inForce.start, inForce.end)}. {msil} accepts the new dates or rejects them (the planned dates then stay).</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-medium">New planned start
              <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="mt-1 w-full rounded border border-[var(--color-border)] px-2 py-1.5 text-sm" data-testid="plan-change-start" />
            </label>
            <label className="block text-xs font-medium">New planned end
              <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="mt-1 w-full rounded border border-[var(--color-border)] px-2 py-1.5 text-sm" data-testid="plan-change-end" />
            </label>
          </div>
          <label className="block text-xs font-medium">Reason for the change <span className="text-rose-600">*</span>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className="mt-1 w-full rounded border border-[var(--color-border)] px-2 py-1.5 text-sm" data-testid="plan-change-reason" />
          </label>
          {formError && <p className="text-xs text-rose-700">{formError}</p>}
        </div>
      </Modal>
    </div>
  )
}
