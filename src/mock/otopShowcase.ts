// ── OTOP showcase (client demo): one part per step of the OTOP flow, on a model whose MPP MRD is still ahead ─────────
// Built by running the real engine steps (send, carry to the next round, decide, join), so each case is exactly what the
// app itself would produce. Dates are counted from the day the sample data is loaded, so the cases stay fresh.
import type { ActivityDefinition, PartRecord } from '../domain'
import { addDays, evaluateCalculatedFields } from '../engine'
import { carryRows, joinRows, ruleExtra, rowsToStart, type RuleExtra } from '../engine/rules'
import { decideRow, newRowFor, startReview } from '../engine/rowReview'

export interface OtopShowcaseCase {
  /** Shown in the history ("Showcase: …") and in the guide. */
  title: string
  values: Record<string, any>
  state: 'Draft' | 'Submitted' | 'Sent back' | 'None'
  sentBack?: string
  /** Who acts next and what they do (for the presenter). */
  next: string
}

/** The showcase cases for one part's MPP MRD. `today` = the app's today. */
export function otopShowcaseCases(def: ActivityDefinition, part: PartRecord | undefined, mrd: string, today: string): OtopShowcaseCase[] {
  const extra: RuleExtra = { ...ruleExtra(def, undefined, { mrd, today, part }), mrd, today }
  const d = (n: number) => addDays(today, n)
  const calc = (v: Record<string, any>) => evaluateCalculatedFields(def, v, part as PartRecord, mrd, today, extra)
  /** As the store does after a save: next rounds open and carry their points; late points join; calculations run. */
  const settle = (v: Record<string, any>) => {
    let x = calc(v)
    for (const host of rowsToStart(def, x, extra)) {
      x = { ...x, [host.key]: [...(Array.isArray(x[host.key]) ? x[host.key] : []), newRowFor(host, 'System', x)] }
      x = calc(carryRows(def, host, x, extra))
    }
    return calc(joinRows(def, x, extra))
  }
  const send = (v: Record<string, any>, prev?: Record<string, any>) => settle(startReview(def, v, prev, `${d(-1)}T10:00:00Z`))
  const reasons = def.fields.find((f) => f.key === 'non_otop_reasons')!
  const pic = (v: Record<string, any>, i: number, decision: 'Accept' | 'Reject', remark?: string) => {
    const rows = [...v.non_otop_reasons]
    rows[i] = decideRow(reasons, rows[i], 'PIC', { pic_decision: decision, ...(remark ? { pic_remark: remark } : {}) }, `${today}T09:00:00Z`).row ?? rows[i]
    return settle({ ...v, non_otop_reasons: rows })
  }
  const close = (v: Record<string, any>, i: number, on: string, comment: string) => {
    const rows = [...v.non_otop_reasons]
    rows[i] = { ...rows[i], vendor_judgment: 'Closed', vendor_closure: comment, closed_on: on }
    return send({ ...v, non_otop_reasons: rows }, v)
  }

  // Plans: within the system target (MRD − 30), or beyond the MRD (Non-OTOP).
  const onPlan = { otop_planned_start_date: d(-40), otop_planned_end_date: d(-10), otop_check: [{}] }
  const beyond = { otop_planned_start_date: d(-30), otop_planned_end_date: addDays(mrd, 10), otop_check: [{ pic_status: 'Non-OTOP' }] }
  const point = (extraCells: Record<string, any> = {}) => ({
    round: 1, point_no: 1, raised_by: 'Vendor', due_to_ecn: 'N', breakup: 'Tool Not Ready',
    detail: 'Die trial NG: 2 dimensions out on the flange; die correction needed.', action_plan: 'Die correction and re-trial with CMM report', revised_otop_date: d(12), ...extraCells
  })

  // Non-OTOP, plan sent: round 2 opens at once with the point (due on its revised date).
  const sent = send({ ...beyond, non_otop_reasons: [point()] })
  const closedPlanPending = close(sent, 1, d(-1), 'Die corrected; re-trial OK, CMM report attached.')
  const planAccepted = pic(closedPlanPending, 0, 'Accept')
  const closureAccepted = pic(planAccepted, 1, 'Accept')
  const closureRejected = pic(planAccepted, 1, 'Reject', 'CMM report shows one dimension still at the limit: re-check.')
  const planRejected = pic(sent, 0, 'Reject', 'Plan too general: give the die correction steps and the trial date.')
  const overdue = send({ ...beyond, non_otop_reasons: [point({ revised_otop_date: d(-3) })] })

  return [
    { title: '1 · New: plan to give', values: {}, state: 'None', next: 'Vendor enters the OTOP planned start and end dates.' },
    { title: '2 · On plan: done, MSIL to confirm', values: { ...onPlan, otop_actual_start_date: d(-39), otop_actual_end_date: d(-12) }, state: 'Submitted', next: 'PIC sets the OTOP status (PIC) and approves.' },
    { title: '3 · Finished after plan: delay reason given', values: { ...onPlan, otop_planned_end_date: d(-15), otop_actual_start_date: d(-39), otop_actual_end_date: d(-8), otop_delay_reason: [{ reason: 'Tool maturation delay', remark: 'Second trial needed for the flange flatness.' }] }, state: 'Submitted', next: 'PIC sees the delay reason, sets the OTOP status and approves.' },
    { title: '4 · Started after the planned end: delay reason owed', values: { ...onPlan, otop_planned_start_date: d(-30), otop_planned_end_date: d(-20), otop_actual_start_date: d(-18), otop_delay_reason: [{}] }, state: 'Draft', next: 'Vendor gives the delay reason and remark, then submits.' },
    { title: '5 · Non-OTOP: plan beyond MRD, reason to give', values: { ...beyond, otop_check: [{}] }, state: 'Draft', next: 'Vendor adds the Non-OTOP reason with its action plan and revised OTOP date, then submits.' },
    { title: '6 · Plan sent: round 2 open', values: sent, state: 'Submitted', next: 'PIC accepts or sends back the action plan; the vendor can already close the point in round 2.' },
    { title: '7 · Vendor closed · plan pending', values: closedPlanPending, state: 'Submitted', next: 'PIC decides the action plan first (round 1), then the closure (round 2).' },
    { title: '8 · Plan accepted: closure to decide', values: planAccepted, state: 'Submitted', next: 'PIC accepts the closure (point closed) or rejects it.' },
    { title: '9 · Closed: round 2 actual end set by the system', values: closureAccepted, state: 'Submitted', next: 'PIC sees the OTOP actual end filled from "Closed on" and closes the case.' },
    { title: '10 · Action plan sent back by MSIL', values: planRejected, state: 'Sent back', sentBack: 'Plan too general: give the die correction steps and the trial date.', next: 'Vendor revises the plan and date and sends it again (the point stays in round 1).' },
    { title: '11 · Closure rejected: new plan owed', values: closureRejected, state: 'Sent back', sentBack: 'CMM report shows one dimension still at the limit: re-check.', next: 'Vendor gives a new action plan and revised date; round 3 opens.' },
    { title: '12 · Overdue: revised date passed, not closed', values: overdue, state: 'Sent back', sentBack: 'The revised OTOP date has passed: give the reason for delay and a new plan.', next: 'Vendor gives the reason for delay, a new plan and date; the next round opens.' },
    // Parts to try things on (three of each starting point), so each path can be played without resetting the data.
    ...[1, 2, 3].map((n) => ({ title: `Try ${n} · New: plan to give`, values: {}, state: 'None' as const, next: 'Vendor: any path (on plan, late, or plan beyond MRD with reasons).' })),
    ...[1, 2, 3].map((n) => ({ title: `Try ${n} · Non-OTOP reason ready to send`, values: { ...beyond, otop_check: [{}], non_otop_reasons: [point()] }, state: 'Draft' as const, next: 'Vendor submits (or changes the plan and revised date first); round 2 opens.' })),
    ...[1, 2, 3].map((n) => ({ title: `Try ${n} · Round 2 open`, values: sent, state: 'Submitted' as const, next: 'Vendor: close the point, or wait. PIC: accept or send back the plan.' })),
    ...[1, 2, 3].map((n) => ({ title: `Try ${n} · Vendor closed · plan pending`, values: closedPlanPending, state: 'Submitted' as const, next: 'PIC: accept or reject the plan, then the closure.' }))
  ]
}
