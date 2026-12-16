/**
 * Client, Dec 10: who a point is with now, and for what. A point worked in rounds has a copy in every round it passed
 * through, and two things can be open on it at the same time: its action plan with MSIL for review (in one round) and
 * its closure with the vendor (in the next). So the answer is a list, one item per open step, never a single "With
 * vendor". Read-only: it only reads the rows.
 */
import type { FieldDefinition } from '../domain'
import { decisionOpen, isRowHeld, matches, rowStage, type Row } from './rowReview'

export type PendingWhat = 'plan-review' | 'closure-review' | 'timeline-review' | 'plan' | 'plan-again' | 'plan-with-closure' | 'closure-rejected' | 'closure' | 'new-timeline'

export interface PendingStep {
  /** The row (copy) the step is on. */
  index: number
  round: number
  /** The role it waits for (a review stage's role, e.g. PIC; or the table's filler, e.g. Vendor). */
  role: string
  what: PendingWhat
  /** A review stage still waiting for the filler first (e.g. a closure before its plan is accepted): not owed yet. */
  waiting: boolean
}

const blank = (v: unknown) => v === undefined || v === null || v === ''

/** The open step on one copy of a point, if any. */
export function pendingStepOf(field: FieldDefinition, rows: Row[], index: number): PendingStep | null {
  const rv = field.rowReview
  const r = rows[index]
  if (!rv || !r) return null
  // Closed by MSIL: nothing left on this point.
  if (r.pic_judgment === 'Accept') return null
  const carried = !blank(r.carried)
  const s = rowStage(r, rv)
  const round = Number(r.round) || 1
  if (s >= 0 && s < rv.stages.length) {
    const st = rv.stages[s]
    // A closure MSIL rejected comes back with a new plan: that is a plan to review, not the closure again.
    const what: PendingWhat = carried && r.pic_judgment === 'Reject' ? 'plan-review'
      : carried && r.vendor_judgment === 'Closed' ? 'closure-review'
        : carried && r.revise === 'Revise timeline' ? 'timeline-review' : 'plan-review'
    const waiting = (!!st.waitFor && !matches(st.waitFor, r)) || isRowHeld(rv, rows, r) || !decisionOpen(rv, r, s)
    return { index, round, role: st.role, what, waiting }
  }
  if (s >= rv.stages.length) return null
  // With the filler (the vendor).
  const filler = field.enteredBy ?? 'Vendor'
  // E2E, Dec 16: a closure MSIL rejected is named so (the shared "Closure rejected"), not a plan sent back.
  // Client, Dec 16: a closure given while its action plan is not sent yet waits for that plan (they go together).
  if (carried && r.vendor_judgment === 'Closed' && r.plan_ok !== 'Accept') return { index, round, role: filler, what: 'plan-with-closure', waiting: false }
  if (r.pt_status === 'Closure rejected') return { index, round, role: filler, what: 'closure-rejected', waiting: false }
  if (r._note) return { index, round, role: filler, what: 'plan-again', waiting: false }
  if (!carried) return { index, round, role: filler, what: 'plan', waiting: false }
  // A carried copy: its closure (or a new timeline) is the vendor's; a closure rejected asks a new plan.
  if (r.pic_judgment === 'Reject') return { index, round, role: filler, what: 'plan', waiting: false }
  if (r.revise === 'Revise timeline') return { index, round, role: filler, what: 'new-timeline', waiting: false }
  return { index, round, role: filler, what: 'closure', waiting: false }
}

/** Every open step of every point, by point number (its copies taken together), oldest round first. */
export function pendingByPoint(field: FieldDefinition, rows: Row[]): Map<string, PendingStep[]> {
  const out = new Map<string, PendingStep[]>()
  rows.forEach((r, i) => {
    const k = blank(r?.point_no) ? `row-${i}` : `p-${r.point_no}`
    if (!out.has(k)) out.set(k, [])
    const p = pendingStepOf(field, rows, i)
    if (p) out.get(k)!.push(p)
  })
  for (const list of out.values()) list.sort((a, b) => a.round - b.round)
  return out
}

/** Words for a step, for the person looking (`mine`) or about another role. */
export function stepWords(p: PendingStep, mine: boolean): string {
  // A closure given before its plan was accepted: MSIL reviews it once the plan is accepted.
  if (p.waiting && p.what === 'closure-review') return 'Closure: given, reviewed after the plan'
  if (mine) {
    switch (p.what) {
      case 'plan-review': return 'You: review the action plan'
      case 'closure-review': return 'You: review the closure'
      case 'timeline-review': return 'You: review the revised timeline'
      case 'plan': return 'You: give the action plan'
      case 'plan-again': return 'You: revise the action plan (sent back)'
      case 'closure-rejected': return 'You: closure rejected: comment, new date, close again'
      case 'plan-with-closure': return 'You: send the action plan (the closure goes with it)'
      case 'closure': return 'You: close the point'
      case 'new-timeline': return 'You: give the new timeline'
    }
  }
  switch (p.what) {
    case 'plan-review': return 'Action plan: with MSIL for review'
    case 'closure-review': return 'Closure: with MSIL for review'
    case 'timeline-review': return 'Revised timeline: with MSIL for review'
    case 'plan': return 'Action plan: with vendor'
    case 'plan-again': return 'Action plan: sent back to vendor'
    case 'closure-rejected': return 'Closure rejected: with vendor'
    case 'plan-with-closure': return 'Closure given, action plan not sent yet'
    case 'closure': return 'Closure: with vendor'
    case 'new-timeline': return 'New timeline: with vendor'
  }
}

/** Is this step on the person looking (their role, and owed now)? */
export const isMine = (p: PendingStep, persona: string) => p.role === persona && !p.waiting

/**
 * The counts for the top of the form: points with a step on the person looking, and points with a step on the other
 * side, split by kind (reviews / closures / plans). A point counts once on each side.
 */
export function pendingCounts(field: FieldDefinition, rows: Row[], persona: string) {
  const byPoint = pendingByPoint(field, rows)
  const mine = { points: 0, reviews: 0, closures: 0, plans: 0, nos: [] as string[] }
  const theirs = { points: 0, reviews: 0, closures: 0, plans: 0, nos: [] as string[] }
  for (const [k, steps] of byPoint) {
    const no = k.startsWith('p-') ? k.slice(2) : 'new'
    const m = steps.filter((s) => isMine(s, persona))
    const t = steps.filter((s) => s.role !== persona)
    const add = (side: typeof mine, list: PendingStep[]) => {
      if (!list.length) return
      side.points++
      side.nos.push(no)
      for (const s of list) {
        if (s.what.endsWith('review')) side.reviews++
        else if (s.what === 'closure' || s.what === 'new-timeline') side.closures++
        else side.plans++
      }
    }
    add(mine, m)
    add(theirs, t)
  }
  return { mine, theirs }
}
