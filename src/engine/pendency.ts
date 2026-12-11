/**
 * Client #253: what each role still has to do on a form, for the "Pending with" box at the top (Vendor and PIC side by
 * side). Generic, from the activity's configuration:
 *  - the form's next step in its flow (the Task chip, e.g. "PIC Review"),
 *  - rows of a reviewed table awaiting the role's decision (RowReview stages),
 *  - rows with a required cell the role owns still blank (other than those decisions),
 *  - mandatory fields (and plain tables) of the role still blank,
 *  - a planned-date change waiting for the PIC, or rejected and back with the vendor (ActivityDefinition.followVendorPlan).
 */
import type { ActivityDefinition, ActivityEntry, FieldDefinition, PartRecord } from '../domain'
import { cellEditable, decisionStatus, isRequired, reviewFields } from './rowReview'
import { rowRuleFor, type RuleExtra } from './rules'
import { validateSave } from './saveRules'

export interface PendingItem {
  text: string
}
export interface PendingLine {
  role: string
  items: PendingItem[]
}

const blank = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0)
const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

/** The roles shown: the Vendor (when it works on the form), the PIC, and whoever holds the form's next step. */
export function pendencyRoles(activity: Pick<ActivityDefinition, 'flow' | 'fields'>, task?: string | null): string[] {
  const vendor = activity.flow.steps.some((s) => s.role === 'Vendor') ||
    activity.fields.some((f) => !f.dataOnly && (f.enteredBy === 'Vendor' || (f.columns ?? []).some((c) => c.enteredBy === 'Vendor')))
  const roles = [...(vendor ? ['Vendor'] : []), 'PIC']
  const holder = task ? task.split(' ')[0] : ''
  if (holder && !roles.includes(holder) && activity.flow.steps.some((s) => s.role === holder)) roles.push(holder)
  return roles
}

export function pendencyOf(
  activity: ActivityDefinition,
  entry: Pick<ActivityEntry, 'values' | 'validationState' | 'groupReviews' | 'vendorPlan'> | undefined,
  values: Record<string, any>,
  part: PartRecord | undefined,
  extra: RuleExtra,
  opts: { task?: string | null; fieldVisible?: (f: FieldDefinition, role: string) => boolean; roles?: string[] } = {}
): PendingLine[] {
  const roles = opts.roles ?? pendencyRoles(activity, opts.task)
  const state = entry?.validationState
  const review = reviewFields(activity)
  const reviewKeys = new Set(review.map((f) => f.key))
  return roles.map((role) => {
    const items: PendingItem[] = []
    // The form's next step (e.g. "PIC Review" → PIC: Review).
    if (opts.task && opts.task.startsWith(`${role} `)) items.push({ text: opts.task.slice(role.length + 1) })
    const checked = validateSave(activity, entry, values, part, extra, { persona: role, mandatory: true, fieldVisible: opts.fieldVisible ? (f) => opts.fieldVisible!(f, role) : undefined })
    const vals = checked.values
    const rule = rowRuleFor(activity, vals, extra)
    for (const f of review) {
      if (checked.states[f.key]?.visible === false || (opts.fieldVisible && !opts.fieldVisible(f, role))) continue
      const rows: Record<string, any>[] = Array.isArray(vals[f.key]) ? vals[f.key] : []
      if (!rows.length) continue
      const noun = f.rowNoun ?? 'row'
      const awaiting = new Set(decisionStatus(f, rows, role).awaiting)
      if (awaiting.size) items.push({ text: `${plural(awaiting.size, noun)} to decide` })
      const toUpdate = rows.filter((r, i) => !awaiting.has(i) && (f.columns ?? []).some((c) => isRequired(c, r, rule) && cellEditable(f, c, r, role, state, rule) && blank(r[c.key]))).length
      if (toUpdate) items.push({ text: `${plural(toUpdate, noun)} to update` })
    }
    const fieldsOwed = new Set(checked.issues.filter((i) => i.severity === 'block' && i.field && !reviewKeys.has(i.field)).map((i) => i.field!))
    if (fieldsOwed.size) items.push({ text: `${plural(fieldsOwed.size, 'field')} to fill` })
    // Client #242: a planned-date change.
    const plan = activity.followVendorPlan ? entry?.vendorPlan : undefined
    const planStatus = plan ? plan.status ?? 'Submitted' : undefined
    if (planStatus === 'Submitted' && role === 'PIC') items.push({ text: '1 date change to decide' })
    if (planStatus === 'Sent back' && role === 'Vendor') items.push({ text: 'date change rejected: propose new dates or keep them' })
    return { role, items }
  })
}
