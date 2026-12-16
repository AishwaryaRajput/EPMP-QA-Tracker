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
import { canSendRow, cellEditable, decisionStatus, isRequired, matches, reviewFields, rowStage } from './rowReview'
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
    // E2E, Dec 16: the step says what its button says ("Close activity", not "Approve", where the form names it so).
    if (opts.task && opts.task.startsWith(`${role} `)) { const t = opts.task.slice(role.length + 1); items.push({ text: t === 'Approve' && activity.approveLabel ? activity.approveLabel : t }) }
    const checked = validateSave(activity, entry, values, part, extra, { persona: role, mandatory: true, fieldVisible: opts.fieldVisible ? (f) => opts.fieldVisible!(f, role) : undefined })
    const vals = checked.values
    const rule = rowRuleFor(activity, vals, extra)
    for (const f of review) {
      if (checked.states[f.key]?.visible === false || (opts.fieldVisible && !opts.fieldVisible(f, role))) continue
      const rows: Record<string, any>[] = Array.isArray(vals[f.key]) ? vals[f.key] : []
      if (!rows.length) continue
      const noun = f.rowNoun ?? 'row'
      const awaiting = new Set(decisionStatus(f, rows, role).awaiting)
      if (awaiting.size) {
        // E2E, Dec 16: points to decide come first; "Approve" waits for them (there is no such button until then).
        const stepWord = (t: string) => t === 'Approve' || t === 'Review' || (!!activity.approveLabel && t === activity.approveLabel)
        for (let i = items.length - 1; i >= 0; i--) if (stepWord(items[i].text)) items.splice(i, 1)
        items.push({ text: `${plural(awaiting.size, noun)} to decide` })
      }
      // Client, Dec 15: how many rows and how many cells (not one per row): every required blank cell the role may fill,
      // and on a row whose decision waits for the role (RowReviewStage.waitFor, e.g. the vendor's Action Status) that cell.
      const rv = f.rowReview!
      let rowsOwed = 0, cellsOwed = 0
      // A reviewer's decision cells are counted as "to decide" (when the row awaits it), never as cells to fill: a row
      // that waits for something else (e.g. a closure sent before its plan) owes the reviewer nothing (E2E, Dec 16).
      const decisionCols = new Set(rv.stages.flatMap((st) => [st.decisionColumn, ...(st.columns ?? []), ...(st.routeColumn ? [st.routeColumn] : [])]))
      rows.forEach((r, i) => {
        if (awaiting.has(i)) return
        let n = (f.columns ?? []).filter((c) => !decisionCols.has(c.key) && isRequired(c, r, rule) && cellEditable(f, c, r, role, state, rule) && blank(r[c.key])).length
        const s = rowStage(r, rv)
        const wf = s >= 0 && s < rv.stages.length ? rv.stages[s].waitFor : undefined
        const wfCol = wf ? (f.columns ?? []).find((c) => c.key === wf.column) : undefined
        if (wf && wfCol && !matches(wf, r) && cellEditable(f, wfCol, r, role, state, rule)) n += 1
        if (n) { rowsOwed++; cellsOwed += n }
      })
      if (rowsOwed) items.push({ text: cellsOwed > rowsOwed ? `${plural(rowsOwed, noun)} · ${plural(cellsOwed, 'cell')} to fill` : `${plural(rowsOwed, noun)} to update` })
      // Rows the filler finished but has not sent yet, on a screen where rows go one by one while the form is MSIL's
      // (RowReview.sendEachRow, the flow not started by the filler: e.g. the vendor's observations in a PIC's audit).
      if (rv.sendEachRow && activity.flow.steps[0]?.role !== f.enteredBy) {
        const toSend = rows.filter((r) => canSendRow(f, r, role, state, rule)).length
        if (toSend) items.push({ text: `${plural(toSend, noun)} to send` })
      }
    }
    // E2E, Dec 16: a point still with the vendor (e.g. sent back, left untouched by its resubmit) holds the approval:
    // the reviewer's "Approve" is not its step until that point comes back.
    if (review.some((f) => { const rows: Record<string, any>[] = Array.isArray(vals[f.key]) ? vals[f.key] : []; return rows.some((r) => rowStage(r, f.rowReview!) < 0) })) {
      const stepWord = (t: string) => t === 'Approve' || t === 'Review' || (!!activity.approveLabel && t === activity.approveLabel)
      for (let i = items.length - 1; i >= 0; i--) if (stepWord(items[i].text)) items.splice(i, 1)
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
