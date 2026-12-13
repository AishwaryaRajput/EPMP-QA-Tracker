/**
 * One status for the top of an activity screen (client, Dec 12): what do I have to do, who has the form, since when, and
 * what happened last. It replaces the separate chips, boxes and banners that each said part of this.
 *
 * It only reads what already exists: what each role still has to do (pendencyOf) and the entry's history. It changes no
 * flow rule, and names no activity or field.
 */
import type { HistoryLog } from '../domain'
import type { PendingLine } from './pendency'

/** yours: something waits for the viewer. waiting: nothing for the viewer, something with another role. clear: nothing for anyone. */
export type StatusTone = 'yours' | 'waiting' | 'clear' | 'closed' | 'na'

export interface StatusSide {
  role: string
  items: string[]
  /** When the form last came to this role (ISO). Absent when the history does not say. */
  since?: string
}

export interface StatusEvent {
  kind: 'submitted' | 'resubmitted' | 'sentBack' | 'approved' | 'reopened'
  /** The persona who took the action ('System' for an automatic one). */
  role: string
  name?: string
  at: string
  /** Only for a send-back: the reason (the vendor already sees it in the sent-back banner). */
  comment?: string
}

export interface StatusModel {
  tone: StatusTone
  /** What waits for the viewer. */
  yours: StatusSide
  /** What waits for each other role. */
  others: StatusSide[]
  last?: StatusEvent
}

const WORKFLOW = /^(Submitted|Resubmitted|Sent back|Approved|Reopened)$/
const kindOf = (action: string): StatusEvent['kind'] =>
  action === 'Sent back' ? 'sentBack' : action === 'Approved' ? 'approved' : action === 'Reopened' ? 'reopened' : 'submitted'
const ms = (iso: string) => {
  const n = Date.parse(iso)
  return Number.isFinite(n) ? n : 0
}

export function statusModel(args: {
  /** pendencyOf's result for the form. */
  pending: PendingLine[]
  /** The viewer: a role named in `pending` (Vendor, PIC, …). A role not named there has nothing waiting. */
  role: string
  history: HistoryLog[]
  /** The entry is Approved (closed). */
  closed?: boolean
  notApplicable?: boolean
}): StatusModel {
  const { pending, role } = args
  const flow = (args.history ?? []).filter((h) => WORKFLOW.test(h.action))

  // Who handed the form to a role last: the vendor gets it back by a send-back; the others get it by a submission.
  // It counts only if the role has not acted since.
  const sinceOf = (r: string): string | undefined => {
    const hand = [...flow].reverse().find((h) => (r === 'Vendor' ? h.action === 'Sent back' : /^(Submitted|Resubmitted)$/.test(h.action) && h.persona !== r))
    if (!hand) return undefined
    const own = [...flow].reverse().find((h) => h.persona === r)
    return !own || ms(hand.timestamp) > ms(own.timestamp) ? hand.timestamp : undefined
  }
  const side = (line: PendingLine | undefined, r: string): StatusSide => {
    const items = (line?.items ?? []).map((i) => i.text)
    return { role: r, items, ...(items.length ? { since: sinceOf(r) } : {}) }
  }

  const yours = side(pending.find((p) => p.role === role), role)
  const others = pending.filter((p) => p.role !== role).map((p) => side(p, p.role))

  // The last workflow action; a submission after a send-back (and no approval since) is a resubmission.
  let last: StatusEvent | undefined
  let sentBack = false
  for (const h of flow) {
    if (h.action === 'Sent back') sentBack = true
    else if (h.action === 'Approved' || h.action === 'Reopened') sentBack = false
    const kind = kindOf(h.action)
    last = {
      kind: kind === 'submitted' && sentBack ? 'resubmitted' : kind,
      role: h.persona,
      ...(h.actorName ? { name: h.actorName } : {}),
      at: h.timestamp,
      ...(kind === 'sentBack' && h.comment ? { comment: h.comment } : {})
    }
    if (kind === 'submitted') sentBack = false
  }

  const tone: StatusTone = args.notApplicable ? 'na' : args.closed ? 'closed' : yours.items.length ? 'yours' : others.some((o) => o.items.length) ? 'waiting' : 'clear'
  return { tone, yours, others, last }
}
