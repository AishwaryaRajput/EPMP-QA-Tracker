/**
 * PPVT Confirmation (SOP), as configured by the client in the Activity Builder (configuration exports of 2 Dec 2026,
 * kept in docs/config-exports/) and the client's flow of Dec 2, with readable keys. Only generic, Builder-editable
 * settings are used, so every part of it can be opened and changed in the Builder.
 *
 * Rounds, one card each (client, Dec 17: each PPVT as a table row, as in Process audit):
 *  1. The Vendor does its PPVT (Vendor PPVT); once submitted it stays as submitted (only cells not filled yet stay open): volumes, Total (calculated), capacity observed, date, Capacity status
 *     (calculated), Quality status, Overall PPVT status (calculated); NG → issue, action plan and target date, which the
 *     vendor later marks closed (late = delay with a reason). The PIC classifies the C/M categories (hidden from the vendor).
 *  2. The PIC marks the scope (mandatory); MSIL scope → the PIC does the MSIL PPVT (the same measurements, own cards).
 *  3. Every PPVT OK → the PIC puts closure comments and closes the activity; no SIC approval.
 *     MSIL PPVT NG where the vendor's was OK → the form goes back to the vendor for that action plan and target date.
 *     Either PPVT not OK → the PIC's requirement (mandatory; its own card per round, after the MSIL PPVT):
 *       - Re-PPVT → a new round of the Vendor PPVT and (MSIL scope) the MSIL PPVT;
 *       - Counter Measure Verification → a new round of the Vendor PPVT only;
 *       - OK As It Is → no new round; the PIC closes it with comments and it goes to the SIC for approval.
 * A new round starts only from the PIC's requirement (closing the vendor's actions does not start one).
 * The Vendor sees the MSIL PPVT (read-only); never the scope, the PIC's requirement and status, or the C/M categories.
 */
import type { ActivityDefinition, ConditionNode, FieldDefinition, TableColumn } from '../domain'
import { AND, F, K, OR, TODAY, anyRow, blank, eq, filled, gt, le, ne, oneOf, val } from '../domain/ruleDsl'

export const PPVT_DEMO_ID = 'sop-15d'

const OK_NG = ['OK', 'NG']
const ASKED: ConditionNode = OR(eq(F('round_ok'), K('No')), filled(F('requirement')))
const NEXT = 'next_cycle'
const base = { mandatory: false, source: 'manual' as const, validatedBy: null, showOnDashboard: false }
const formula = (expr: string, decimals = 2): TableColumn['calc'] => ({ rules: [], else: { kind: 'formula', expr, decimals } })
const CAP_NG = oneOf(F('capacity_status'), ['NG'])
const QUAL_NG = oneOf(F('quality_status'), ['NG'])
/** An action plan is owed for capacity / quality: the vendor's own PPVT is NG, or the MSIL PPVT of the same round is. */
// Client, Dec 8: an NG the MSIL PPVT finds gets its action plan and target date from the vendor in the MSIL PPVT form
// itself (shown to the vendor); the Vendor PPVT asks them only for the vendor's own NG.
const CAP_PLAN = CAP_NG
const QUAL_PLAN = QUAL_NG
const CAP_CM = ['1.Additional Facility Installed', '2.Additional Working Hours but not three shift', '3. Additional Shift - "Third SHIFT"', '4.Already working in Three Shift Working', '5. process optimisation', '6. Additional manpower deployed', '7.Vendor efficiency more than 80%', '8. Others']
const QUAL_CM = ['Part Correction', 'Process Correction', 'Both']

/**
 * A capacity / quality action (client, Dec 9 — as inspection): the vendor gives the action plan and target date; MSIL
 * accepts it or sends it back (choosing the round's requirement with the acceptance). Accepted, the vendor marks it
 * Closed (closure remarks; dated by the system). Client, Dec 10: no "Revise date". Closed after its target date: the
 * reason for delay. Its status (as in Process audit) shows first: where it stands and whose move it is.
 */
const ACTION_STATES = ['Open', 'Overdue', 'Closed on time', 'Closed late']
/**
 * Client, Dec 10 (as Process audit): where the action stands and whose move it is, shown first in the action's block.
 * The same words for the vendor and MSIL.
 */
export const ACTION_STEPS = ['Awaiting action plan', 'Plan awaiting MSIL', 'Plan sent back', 'Plan accepted: vendor to close', 'Overdue', 'Closed late: reason for delay owed', 'Closed on time', 'Closed late']
const STEP_TONES: Record<string, 'neutral' | 'accent' | 'success' | 'warning' | 'danger'> = {
  'Awaiting action plan': 'warning', 'Plan awaiting MSIL': 'accent', 'Plan sent back': 'warning', 'Plan accepted: vendor to close': 'accent',
  'Overdue': 'danger', 'Closed late: reason for delay owed': 'danger', 'Closed on time': 'success', 'Closed late': 'warning'
}
const actionFlow = (p: 'capacity' | 'quality', label: string, ng: ConditionNode, cm: TableColumn): TableColumn[] => {
  const plan = F(`${p}_action_plan`), target = F(`${p}_target_date`), status = F(`${p}_action_status`), closedOn = F(`${p}_closed_on`)
  const dec = F(`${p}_plan_decision`)
  const closed = eq(status, K('Closed'))
  const accepted = eq(dec, K('Accept'))
  const lateClosed = eq(F(`${p}_action_state`), K('Closed late'))
  const plain = (c: TableColumn): TableColumn => c
  return [
    // Client, Dec 10 (as Process audit): the action's status first, in words, with its colour.
    { key: `${p}_step`, label: `${label} Action — status`, type: 'dropdown', options: ACTION_STEPS, enteredBy: 'System', showRule: ng, startRow: true, chipTones: STEP_TONES,
      calc: { rules: [
        { when: AND(ng, closed, filled(target), filled(closedOn), le(closedOn, target)), value: val('Closed on time') },
        { when: AND(ng, closed, filled(target), filled(closedOn), blank(F(`${p}_delay_remark`))), value: val('Closed late: reason for delay owed') },
        { when: AND(ng, closed), value: val('Closed late') },
        { when: AND(ng, accepted, filled(target), gt(TODAY, target)), value: val('Overdue') },
        { when: AND(ng, accepted), value: val('Plan accepted: vendor to close') },
        { when: AND(ng, eq(dec, K('Send back'))), value: val('Plan sent back') },
        { when: AND(ng, filled(plan), filled(target)), value: val('Plan awaiting MSIL') },
        { when: ng, value: val('Awaiting action plan') }
      ], else: val('') } },
    plain({ key: `${p}_action_plan`, label: `${label} Action Plan`, type: 'longText', enteredBy: 'Vendor', halfWidth: true, startRow: true, showRule: ng, requiredRule: ng,
      needsYouWhen: eq(dec, K('Send back')), tags: [{ when: eq(dec, K('Send back')), label: 'Sent back: change the plan', tone: 'warning' }],
      lockRule: OR(closed, accepted), reopenWhen: AND(ne(status, K('Closed')), ne(dec, K('Accept'))) }),
    plain({ key: `${p}_target_date`, label: `${label} Action Target Date`, type: 'date', enteredBy: 'Vendor', showRule: ng, requiredRule: ng,
      needsYouWhen: eq(dec, K('Send back')), tags: [{ when: eq(dec, K('Send back')), label: 'Sent back: give a new date if needed', tone: 'warning' }],
      lockRule: OR(closed, accepted), reopenWhen: AND(ne(status, K('Closed')), ne(dec, K('Accept'))) }),
    // The first target date given, kept by the system; shown once the date has changed (e.g. a plan sent back and given again).
    { key: `${p}_first_target`, label: `${label} Original Target Date`, type: 'date', enteredBy: 'System', showRule: AND(ng, filled(F(`${p}_first_target`)), ne(F(`${p}_first_target`), target)), stampDateWhen: AND(ng, filled(target)), stampFrom: `${p}_target_date` },
    // MSIL's review of the plan and date: Accept, or Send back with a remark (client, Dec 10: no "Revise date").
    // Client, Dec 9: worded as MSIL's review of the plan and its target date (the vendor reads Accepted / Sent back /
    // Awaiting MSIL review).
    // Client, Dec 11: final once the PIC saves it (no turning an Accept into a Send back later); a new plan or date from the
    // vendor clears it (clearWhenChanged) for a new review.
    { key: `${p}_plan_decision`, finalOnSave: true, fillAfterSubmit: true, openInEarlierRows: true, label: `MSIL Review of ${label} Plan & Target Date`, type: 'dropdown', options: ['Accept', 'Send back'], choiceButtons: true, readLabels: { Accept: 'Accepted', 'Send back': 'Sent back' }, emptyText: 'Plan awaiting MSIL', enteredBy: 'PIC',
      showRule: AND(ng, filled(plan), filled(target)),
      requiredRule: AND(ng, filled(plan), filled(target)),
      clearWhenChanged: [`${p}_action_plan`, `${p}_target_date`] },
    { key: `${p}_plan_remark`, finalOnSave: true, fillAfterSubmit: true, openInEarlierRows: true, label: `MSIL Remark on ${label} Plan`, type: 'longText', enteredBy: 'PIC', showRule: AND(ng, eq(dec, K('Send back'))), requiredRule: AND(ng, eq(dec, K('Send back'))),
      clearWhenChanged: [`${p}_action_plan`, `${p}_target_date`] },
    // Client, Dec 10: then the PIC classifies the countermeasure (after its review of the plan), hidden from the vendor —
    // owed (marked) once the plan and date are in.
    // Client, Dec 11: locked, and not asked, while the plan is sent back (it is classified once a plan is accepted or awaits review).
    { ...cm, finalOnSave: true, requiredRule: AND(...(cm.showRule ? [cm.showRule] : []), filled(plan), filled(target), ne(dec, K('Send back'))),
      lockRule: cm.lockRule ? OR(cm.lockRule, eq(dec, K('Send back'))) : eq(dec, K('Send back')),
      lockMessage: 'Opens once the vendor gives the action plan and target date (and again after a plan sent back is given anew).' },
    // The vendor's action on an accepted plan: Mark closed (client, Dec 10: no "Revise date").
    { key: `${p}_action_status`, fillAfterSubmit: true, label: `${label} Action Status`, type: 'dropdown', options: ['Closed'], enteredBy: 'Vendor', showRule: AND(ng, OR(closed, accepted)) },
    // What was done to close it: given with the Closed status (required), fixed once submitted.
    { key: `${p}_closure_remarks`, fillAfterSubmit: true, label: `${label} Closure Remarks`, type: 'longText', enteredBy: 'Vendor', showRule: AND(ng, closed), requiredRule: AND(ng, closed) },
    // Dated by the system: the day the vendor marks the action Closed.
    { key: `${p}_closed_on`, label: `${label} Action Closed On`, type: 'date', enteredBy: 'System', showRule: AND(ng, closed), stampDateWhen: AND(ng, closed) },
    {
      key: `${p}_action_state`, label: `${label} Action Delay Status`, type: 'dropdown', options: ACTION_STATES, enteredBy: 'System', showRule: AND(ng, accepted, filled(target)),
      calc: {
        rules: [
          { when: AND(ng, filled(target), closed, filled(closedOn), le(closedOn, target)), value: val('Closed on time') },
          { when: AND(ng, filled(target), closed, filled(closedOn)), value: val('Closed late') },
          { when: AND(ng, filled(target), gt(TODAY, target)), value: val('Overdue') },
          { when: AND(ng, filled(target)), value: val('Open') }
        ],
        else: val('')
      }
    },
    // Closed after its target date: why, in the vendor's words (client, Dec 11: no delay-reason dropdown).
    { key: `${p}_delay_remark`, fillAfterSubmit: true, label: `${label} Reason for Delay`, type: 'longText', enteredBy: 'Vendor', showRule: AND(ng, lateClosed), requiredRule: AND(ng, lateClosed) }
  ]
}
/** The row still has a capacity / quality action that is not closed: its cycle stays open for the vendor. */
/**
 * Client, Dec 9: an action is not finished with its Closed mark alone — its closure remarks (and, closed late, the
 * reason for delay) are still owed, so the round stays open for them even once the next round has started.
 */
const actionUnfinished = (p: 'capacity' | 'quality', ng: ConditionNode) => OR(
  AND(ng, filled(F(`${p}_target_date`)), ne(F(`${p}_action_status`), K('Closed'))),
  AND(ng, eq(F(`${p}_action_status`), K('Closed')), blank(F(`${p}_closure_remarks`))),
  AND(ng, eq(F(`${p}_action_state`), K('Closed late')), blank(F(`${p}_delay_remark`)))
)
const ACTION_OPEN = OR(actionUnfinished('capacity', CAP_PLAN), actionUnfinished('quality', QUAL_PLAN))
/**
 * Client, Dec 11: the round's capacity (quality) action in table `t` (same round) is done: not NG there, or closed with its
 * closure remarks and, closed late, its reason for delay. An NG the vendor's own PPVT declared has its action there, not
 * in the MSIL PPVT.
 */
const roundActionDone = (t: 'vendor_ppvt' | 'msil_ppvt', p: 'capacity' | 'quality'): ConditionNode => {
  const c = (k: string) => F(`@${t}.${p}_${k}`)
  return OR(
    ne(c('status'), K('NG')),
    ...(t === 'msil_ppvt' ? [eq(F(`@vendor_ppvt.${p}_status`), K('NG'))] : []),
    AND(eq(c('action_status'), K('Closed')), filled(c('closure_remarks')), OR(ne(c('action_state'), K('Closed late')), filled(c('delay_remark'))))
  )
}
/** A capacity / quality action given and not closed yet. */
const CAP_OPEN = AND(CAP_PLAN, filled(F('capacity_target_date')), ne(F('capacity_action_status'), K('Closed')))
const QUAL_OPEN = AND(QUAL_PLAN, filled(F('quality_target_date')), ne(F('quality_action_status'), K('Closed')))
/** An action plan or target date the vendor still owes (e.g. for an NG the MSIL PPVT found). */
/**
 * Client, Dec 8: an NG the MSIL PPVT finds where the vendor's own PPVT of that round said OK. The vendor self-declaring
 * an NG gives everything in its own form; only an NG found by MSIL alone gets the PIC's C/M category and the vendor's
 * plan + target date in the MSIL PPVT form. (On a Vendor PPVT row the vendor_* cells are absent: its own NG.)
 */
const MSIL_CAP = AND(CAP_NG, ne(F('vendor_capacity'), K('NG')))
const MSIL_QUAL = AND(QUAL_NG, ne(F('vendor_quality'), K('NG')))
const PLAN_OWED = OR(
  AND(MSIL_CAP, OR(blank(F('capacity_action_plan')), blank(F('capacity_target_date')))),
  AND(MSIL_QUAL, OR(blank(F('quality_action_plan')), blank(F('quality_target_date'))))
)
/** A delayed action whose reason for delay is not given yet. */
const DELAY_REASON_OWED = OR(
  AND(eq(F('capacity_action_state'), K('Closed late')), blank(F('capacity_delay_remark'))),
  AND(eq(F('quality_action_state'), K('Closed late')), blank(F('quality_delay_remark')))
)
/** A plan (or a revised date) waiting for MSIL's decision. */
const PLAN_UNDECIDED = OR(
  AND(CAP_NG, filled(F('capacity_action_plan')), filled(F('capacity_target_date')), blank(F('capacity_plan_decision'))),
  AND(QUAL_NG, filled(F('quality_action_plan')), filled(F('quality_target_date')), blank(F('quality_plan_decision')))
)
/** An accepted action the vendor still has to close (or revise): their turn. */
const ACTION_WITH_VENDOR = OR(
  AND(CAP_NG, eq(F('capacity_plan_decision'), K('Accept')), ne(F('capacity_action_status'), K('Closed'))),
  AND(QUAL_NG, eq(F('quality_plan_decision'), K('Accept')), ne(F('quality_action_status'), K('Closed')))
)
/** A plan (or revised date) MSIL sent back: the form goes back to the vendor for it. */
const PLAN_SENT_BACK = OR(eq(F('capacity_plan_decision'), K('Send back')), eq(F('quality_plan_decision'), K('Send back')))

/** An MSIL PPVT cell (the PIC's): locked while the vendor's PPVT / Re-PPVT of the same round is still open (not submitted). */
const VENDOR_OPEN = ne(F('vendor_done'), K('Yes'))
/**
 * Client, Dec 9: MSIL judges only what the vendor declares OK. A round whose Vendor PPVT is NG has no MSIL PPVT (the PIC
 * asks for Re-PPVT / Counter Measure Verification straight away); MSIL checks a round the vendor declares OK.
 */
const VENDOR_NOT_NG = OR(blank(F('vendor_overall')), eq(F('vendor_overall'), K('OK')))
const ifVendorOk = (c: TableColumn): TableColumn => (c.enteredBy === 'System' && c.visibleTo ? c : {
  ...c, showRule: c.showRule ? AND(c.showRule, VENDOR_NOT_NG) : VENDOR_NOT_NG,
  ...(c.required || c.requiredRule ? { required: false, requiredRule: c.requiredRule ? AND(c.requiredRule, VENDOR_NOT_NG) : VENDOR_NOT_NG } : {})
})
/**
 * Client, Dec 11: what the PIC enters in the MSIL PPVT (measurements, issues, statuses, C/M categories, reviews) is final
 * once saved: the vendor works to it, so it is never changed later (TableColumn.finalOnSave).
 */
const picFinal = (c: TableColumn): TableColumn => (c.calc || c.autoFill || c.enteredBy === 'System' || (c.enteredBy ?? 'PIC') !== 'PIC' ? c : { ...c, finalOnSave: true })
const waitForVendor = (c: TableColumn): TableColumn =>
  (c.calc || c.enteredBy === 'System' ? c : { ...c, lockRule: c.lockRule ? OR(c.lockRule, VENDOR_OPEN) : VENDOR_OPEN, lockMessage: 'Waiting for the vendor: the MSIL PPVT opens once the vendor has submitted this round\'s PPVT / Re-PPVT.' })

/** The measurements, the same for the Vendor and the PIC, in blocks (client, Dec 8: capacity together, then quality). */
/**
 * Client, Dec 11: a later round (Re-PPVT) opens only once every action of the round before is closed, so its
 * measurements are owed (and marked for the vendor) from the moment it opens, before anything is typed into it.
 */
const volumeCols = (): TableColumn[] => [
  { key: 'current_volume', label: 'Current model volume / day', type: 'number', required: true },
  { key: 'other_volume', label: 'Other model volume / day (shared line)', type: 'number' },
  { key: 'total_volume', label: 'Total volume / day', type: 'number', enteredBy: 'System', calc: formula('{current_volume} + {other_volume}', 0) },
  { key: 'capacity_observed', label: 'Capacity observed / day', type: 'number', required: true, lockRule: eq(F('prev_cap_open'), K('Yes')), lockMessage: 'Opens once the capacity action of the previous round is closed.' },
  { key: 'ppvt_actual_date', label: 'PPVT Actual Date', type: 'date', required: true }
]
const capacityCols = (): TableColumn[] => [
  // Blank until the capacity observed is in (not NG before anything is measured).
  { key: 'capacity_status', label: 'Capacity Status', type: 'dropdown', options: ['NG', 'OK'], enteredBy: 'System', calc: formula('IFS({capacity_observed} = "", "", {capacity_observed} < {total_volume}, "NG", "OK")') },
  { key: 'capacity_issue', label: 'Capacity NG Issue', type: 'longText', showRule: CAP_NG, requiredRule: CAP_NG },
  { key: 'shortage', label: 'Shortage / Day', type: 'number', enteredBy: 'System', showRule: CAP_NG, calc: formula('{total_volume} - {capacity_observed}') }
]
const qualityStatusCol = (): TableColumn => ({ key: 'quality_status', label: 'Quality Status', type: 'dropdown', options: OK_NG, required: true, lockRule: eq(F('prev_qual_open'), K('Yes')), lockMessage: 'Opens once the quality action of the previous round is closed.' })
/**
 * Client, Dec 9: in the next round, the capacity (quality) re-check opens once the previous round's capacity (quality)
 * action is closed; the round is complete when both are in.
 */
const prevOpen = (p: 'capacity' | 'quality'): TableColumn => ({
  key: p === 'capacity' ? 'prev_cap_open' : 'prev_qual_open', label: `Previous round's ${p} action open`, type: 'text', enteredBy: 'System', visibleTo: ['System'],
  calc: { rules: [{ when: OR(
    AND(eq(F(`@vendor_ppvt-1.${p}_status`), K('NG')), ne(F(`@vendor_ppvt-1.${p}_action_status`), K('Closed'))),
    AND(eq(F(`@msil_ppvt-1.${p}_status`), K('NG')), ne(F(`@vendor_ppvt-1.${p}_status`), K('NG')), ne(F(`@msil_ppvt-1.${p}_action_status`), K('Closed')))
  ), value: val('Yes') }], else: val('') }
})
// Blank until both statuses are known (not OK before the quality status is given).
const overallCol = (): TableColumn => ({ key: 'overall_status', label: 'Overall PPVT Status', type: 'dropdown', options: ['Both NG', 'Quality NG', 'Capacity NG', 'OK'], enteredBy: 'System',
  calc: formula('IFS(OR({capacity_status} = "", {quality_status} = ""), "", AND({capacity_status} = "NG", {quality_status} = "NG"), "Both NG", AND({capacity_status} = "OK", {quality_status} = "NG"), "Quality NG", AND({capacity_status} = "NG", {quality_status} = "OK"), "Capacity NG", "OK")') })

/** Re-PPVT / Counter Measure Verification asked and the round had a capacity (quality) action: the vendor owes its actual date. */

/** Client #254: MSIL has done the PPVT of the vendor's latest round (MSIL scope): its values are the round's. */
const MSIL_LATEST = AND(eq(F('scope'), K('MSIL scope')), filled(F('msil_ppvt.overall_status')), eq(F('msil_ppvt.round_no'), F('vendor_rounds')))
const latestOf = (col: string): NonNullable<FieldDefinition['calc']> => ({
  rules: [{ when: MSIL_LATEST, value: { kind: 'operand', operand: F(`msil_ppvt.${col}`) } }],
  else: { kind: 'operand', operand: F(`vendor_ppvt.${col}`) }
})
/** Client #254: the latest round's PPVT values for the output screen (part list, dashboards, drill-down list). */
const outFields = (): FieldDefinition[] => {
  const out = (key: string, label: string, type: FieldDefinition['type'], calc: NonNullable<FieldDefinition['calc']>, options?: string[]): FieldDefinition => ({
    ...base, key, label, type, ...(options ? { options } : {}), enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    visibleToVendor: true, showOnDashboard: true, showInPartList: true, showInDrillList: true, calc
  })
  return [
    out('out_current_volume', 'PPVT · Current model volume / day', 'number', latestOf('current_volume')),
    out('out_other_volume', 'PPVT · Other model volume / day', 'number', latestOf('other_volume')),
    out('out_total_volume', 'PPVT · Total volume / day', 'number', latestOf('total_volume')),
    out('out_capacity_observed', 'PPVT · Capacity observed / day', 'number', latestOf('capacity_observed')),
    out('out_shortage', 'PPVT · Shortage / day', 'number', latestOf('shortage')),
    // Spare capacity as a share of the volume needed: how much the model's volume can grow before the capacity is NG.
    out('out_headroom_pct', 'PPVT · Capacity headroom %', 'number', { rules: [{ when: AND(filled(F('out_capacity_observed')), gt(F('out_total_volume'), K(0))), value: { kind: 'formula', expr: '({out_capacity_observed} - {out_total_volume}) / {out_total_volume} * 100', decimals: 1 } }], else: val('') }),
    out('out_capacity_status', 'PPVT · Capacity status', 'dropdown', latestOf('capacity_status'), OK_NG),
    out('out_quality_status', 'PPVT · Quality status', 'dropdown', latestOf('quality_status'), OK_NG),
    out('out_rejection_pct', 'PPVT · Rejection %', 'number', latestOf('rejection_pct')),
    out('out_overall', 'PPVT · Overall status', 'dropdown', { rules: [], else: { kind: 'operand', operand: F('latest_overall') } }, ['Both NG', 'Quality NG', 'Capacity NG', 'OK']),
    out('out_round', 'PPVT · Round', 'number', { rules: [], else: { kind: 'operand', operand: F('vendor_rounds') } })
  ]
}

const fields: FieldDefinition[] = [
  // The PIC marks the scope (mandatory) once the vendor's PPVT is in.
  { ...base, key: 'scope', label: 'Scope', type: 'dropdown', options: ['Vendor scope', 'MSIL scope'], enteredBy: 'PIC', section: 'Setup', mandatory: true, showOnDashboard: true, kpiRole: 'category', showInPartList: true },
  // The Vendor's PPVT: one row per cycle; its rows are the cycle cards.
  {
    ...base, key: 'vendor_ppvt', label: 'Vendor PPVT', type: 'table', enteredBy: 'Vendor', visibleToVendor: true, section: 'Verification cycles',
    columns: [
      prevOpen('capacity'), prevOpen('quality'),
      { key: 'is_rerun', label: 'A later round', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [], else: { kind: 'operand', operand: F('@vendor_ppvt-1._exists') } } },
      ...volumeCols(),
      // Capacity, all together (client, Dec 8): status, issue, shortage, the PIC's C/M category, the vendor's plan and date, its closure.
      ...capacityCols(),
      // The PIC classifies the countermeasures (the vendor does not see the categories); open on every round, fixed once submitted.
      // Client, Dec 17: the C/M category shows only once the vendor has given its action plan and target date.
      ...actionFlow('capacity', 'Capacity', CAP_PLAN, { key: 'capacity_cm_category', label: 'Capacity NG C/M Category', type: 'dropdown', options: CAP_CM, enteredBy: 'PIC', hiddenFromVendor: true, showRule: OR(filled(F('capacity_cm_category')), AND(CAP_PLAN, filled(F('capacity_action_plan')), filled(F('capacity_target_date')))), openInEarlierRows: true, fillAfterSubmit: true, lockRule: OR(blank(F('capacity_action_plan')), blank(F('capacity_target_date'))), lockMessage: 'Opens once the vendor gives the capacity action plan and target date.' }),
      // Then quality, all together.
      qualityStatusCol(),
      // As capacity (client, Dec 8): issue, then its measure (rejection %), the C/M category, the plan beside its target date.
      { key: 'quality_issue', label: 'Quality Issue', type: 'longText', showRule: QUAL_NG, requiredRule: QUAL_NG },
      { key: 'rejection_pct', label: 'Rejection %', type: 'number', showRule: QUAL_NG, requiredRule: QUAL_NG },
      ...actionFlow('quality', 'Quality', QUAL_PLAN, { key: 'quality_cm_category', label: 'Quality NG C/M Category', type: 'dropdown', options: QUAL_CM, enteredBy: 'PIC', hiddenFromVendor: true, showRule: OR(filled(F('quality_cm_category')), AND(QUAL_NG, filled(F('quality_action_plan')), filled(F('quality_target_date')))), openInEarlierRows: true, fillAfterSubmit: true, lockRule: OR(blank(F('quality_action_plan')), blank(F('quality_target_date'))), lockMessage: 'Opens once the vendor gives the quality action plan and target date.' }),
      overallCol()
    ],
    maxRows: 1, layout: 'table', logRows: true, lockEarlierRows: true, rowNoun: 'Vendor PPVT', groupTitles: { first: 'Vendor PPVT', next: 'Re-Vendor PPVT {n}' },
    // An earlier cycle stays open for the vendor while its action is not closed (closure, delay reason); the vendor can
    // close an action whenever it is done, also while the form is with the PIC.
    earlierRowsOpenWhile: ACTION_OPEN,
    alwaysEditable: true,
    // Once submitted, the vendor's entries stay as submitted; only cells not filled yet stay open (closure, delay reason).
    lockSubmittedCells: true,
    // Only the PIC starts a new round: scope marked and Re-PPVT or Counter Measure Verification chosen (closing the
    // vendor's actions does not start one).
    // Client, Dec 11: the next round opens once every action of this round is closed (capacity and quality), with the
    // PIC's requirement chosen; the vendor, who closed them, fills it (no send-back of its own).
    nextRow: { when: AND(filled(F('scope')), oneOf(F(NEXT), ['Vendor and MSIL', 'Vendor only']), eq(F('msil_requirement.action_closed'), K('Yes'))) }
  },
  // The PIC's own PPVT (MSIL scope only), after the vendor's, in cards of its own. The Vendor sees it (read-only), so it
  // knows what an MSIL NG asks it to plan for; not the C/M category.
  {
    ...base, key: 'msil_ppvt', label: 'MSIL PPVT', type: 'table', enteredBy: 'PIC', visibleToVendor: true, section: 'Verification cycles',
    columns: ([
      // Its round (a Counter Measure Verification round has no MSIL PPVT, so rows and rounds can differ).
      { key: 'round_no', label: 'Round', type: 'number', enteredBy: 'System', visibleTo: ['System'], autoFill: { from: 'field', key: 'msil_next_round_no' } },
      // The vendor's PPVT of the same round is done: measured and submitted (not shown). Until then the MSIL PPVT is locked.
      { key: 'vendor_done', label: 'Vendor PPVT of this round submitted', type: 'text', enteredBy: 'System', visibleTo: ['System'],
        calc: { rules: [{ when: AND(filled(F('@vendor_ppvt.overall_status')), filled(F('@vendor_ppvt._sent'))), value: val('Yes') }], else: val('') } },
      // Client, Dec 8 (sheet "PPVT 30 Nov", MSIL scope row): the PIC measures and writes the issues, the C/M categories
      // and the rejection %; the vendor gives the action plan and target date of each NG here, in the same form —
      // for an NG the vendor's own PPVT of the round did not declare (MSIL_CAP / MSIL_QUAL).
      { key: 'vendor_overall', label: 'Vendor overall PPVT status (same round)', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [], else: { kind: 'operand', operand: F('@vendor_ppvt.overall_status') } } },
      { key: 'vendor_capacity', label: 'Vendor capacity status (same round)', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [], else: { kind: 'operand', operand: F('@vendor_ppvt.capacity_status') } } },
      { key: 'vendor_quality', label: 'Vendor quality status (same round)', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [], else: { kind: 'operand', operand: F('@vendor_ppvt.quality_status') } } },
      ...volumeCols().map(waitForVendor),
      // Capacity, all together: the PIC's status, issue, C/M category; the vendor's plan and date (an NG MSIL alone found).
      ...capacityCols().map(waitForVendor),
      ...actionFlow('capacity', 'Capacity', MSIL_CAP, { ...waitForVendor({ key: 'capacity_cm_category', label: 'Capacity NG C/M Category', type: 'dropdown', options: CAP_CM, enteredBy: 'PIC', hiddenFromVendor: true, showRule: OR(filled(F('capacity_cm_category')), AND(MSIL_CAP, filled(F('capacity_action_plan')), filled(F('capacity_target_date')))), openInEarlierRows: true, lockRule: OR(blank(F('capacity_action_plan')), blank(F('capacity_target_date'))) }), lockMessage: 'Opens once the vendor gives the capacity action plan and target date.' }),
      // Then quality: the PIC's status, issue, C/M category and rejection %; the vendor's plan and date.
      waitForVendor(qualityStatusCol()),
      // Client, Dec 11: MSIL's quality NG says what the issue is (mandatory), so the vendor knows what to plan for.
      waitForVendor({ key: 'quality_issue', label: 'Quality Issue', type: 'longText', showRule: QUAL_NG, requiredRule: QUAL_NG }),
      waitForVendor({ key: 'rejection_pct', label: 'Rejection %', type: 'number', showRule: QUAL_NG }),
      ...actionFlow('quality', 'Quality', MSIL_QUAL, { ...waitForVendor({ key: 'quality_cm_category', label: 'Quality NG C/M Category', type: 'dropdown', options: QUAL_CM, enteredBy: 'PIC', hiddenFromVendor: true, showRule: OR(filled(F('quality_cm_category')), AND(MSIL_QUAL, filled(F('quality_action_plan')), filled(F('quality_target_date')))), openInEarlierRows: true, lockRule: OR(blank(F('quality_action_plan')), blank(F('quality_target_date'))) }), lockMessage: 'Opens once the vendor gives the quality action plan and target date.' }),
      overallCol()
    ] as TableColumn[]).map(ifVendorOk).map(picFinal),
    // Each round's MSIL PPVT sits in that round's card, under the Vendor PPVT (client, Dec 8).
    showUnderGroupsOf: 'vendor_ppvt',
    // … shown to the vendor only once MSIL has done it (both statuses in), client Dec 8.
    vendorSeesRowWhen: filled(F('overall_status')),
    // … and none at all in a round the vendor declared NG (client, Dec 9): MSIL checks only what the vendor says is OK.
    rowAppliesWhen: VENDOR_NOT_NG,
    rowSkippedNote: 'No MSIL PPVT in this round: the vendor declared it NG. MSIL checks the PPVT once the vendor declares it OK.',
    // The vendor's plan and target date stay open on an earlier round until given.
    earlierRowsOpenWhile: OR(actionUnfinished('capacity', MSIL_CAP), actionUnfinished('quality', MSIL_QUAL), AND(MSIL_CAP, blank(F('capacity_action_plan'))), AND(MSIL_QUAL, blank(F('quality_action_plan')))),
    maxRows: 1, layout: 'table', logRows: true, lockEarlierRows: true, rowNoun: 'MSIL PPVT', groupTitles: { first: 'MSIL PPVT', next: 'Re-MSIL PPVT {n}' },
    rules: [{ action: 'show', when: eq(F('scope'), K('MSIL scope')) }],
    // Re-PPVT only: a new round for MSIL too (Counter Measure Verification repeats the vendor's PPVT alone).
    nextRow: { when: OR(
      AND(eq(F('scope'), K('MSIL scope')), eq(F(NEXT), K('Vendor and MSIL')), eq(F('msil_requirement.action_closed'), K('Yes'))),
      // Client, Dec 10: MSIL scope and the vendor's latest PPVT / Re-PPVT is OK, but that round has no MSIL PPVT yet (the
      // vendor was NG before, or MSIL scope was chosen after the Re-PPVT): MSIL now checks it — its MSIL PPVT opens.
      AND(eq(F('scope'), K('MSIL scope')), gt(F('vendor_rounds'), F('msil_rounds')), eq(F('vendor_ppvt.overall_status'), K('OK')), eq(F('cmv_rounds'), K(0)))
    ) }
  },
  // Each round: the PIC's requirement and countermeasure dates, in cards of its own after the MSIL PPVT.
  {
    ...base, key: 'msil_requirement', label: 'Re-PPVT/ Countermeasure Verification/ OK As it Is', type: 'table', enteredBy: 'PIC', visibleToVendor: false,
    section: 'Verification cycles', groupTitles: { first: 'Requirement', next: 'Requirement' },
    // Each round's requirement sits in that round's card, under its Vendor / MSIL PPVT (client, Dec 8).
    showUnderGroupsOf: 'vendor_ppvt',
    // Per round: asked only when that round's Vendor PPVT or (MSIL scope) MSIL PPVT is not OK; a round all OK has none.
    rules: [{ action: 'show', when: OR(anyRow('msil_requirement', eq(F('round_ok'), K('No'))), gt(F('requirements_given'), K(0))) }],
    columns: [
      // This round's result: No when either PPVT of the round is judged not OK; Yes when every PPVT it has is OK.
      {
        key: 'round_ok', label: 'Round OK', type: 'dropdown', options: ['Yes', 'No'], enteredBy: 'System', visibleTo: ['System'],
        calc: {
          rules: [
            { when: AND(filled(F('@vendor_ppvt.overall_status')), ne(F('@vendor_ppvt.overall_status'), K('OK'))), value: val('No') },
            { when: AND(eq(F('scope'), K('MSIL scope')), filled(F('@msil_ppvt.overall_status')), ne(F('@msil_ppvt.overall_status'), K('OK'))), value: val('No') },
            // A Counter Measure Verification round has no MSIL PPVT: the vendor's alone decides it.
            { when: AND(filled(F('scope')), eq(F('@vendor_ppvt.overall_status'), K('OK')), OR(ne(F('scope'), K('MSIL scope')), eq(F('@msil_ppvt.overall_status'), K('OK')), eq(F('@msil_requirement-1.requirement'), K('Counter Measure Verification')))), value: val('Yes') }
          ],
          else: val('')
        }
      },
      // Mandatory for a round not OK, once the vendor has given its action plans (an MSIL NG goes to the vendor first).
      // This round's plans accepted by MSIL / an NG found by MSIL / an action closed (same round's rows).
      { key: 'plan_accepted', label: 'A plan of this round accepted', type: 'text', enteredBy: 'System', visibleTo: ['System'],
        calc: { rules: [{ when: OR(eq(F('@vendor_ppvt.capacity_plan_decision'), K('Accept')), eq(F('@vendor_ppvt.quality_plan_decision'), K('Accept')), eq(F('@msil_ppvt.capacity_plan_decision'), K('Accept')), eq(F('@msil_ppvt.quality_plan_decision'), K('Accept'))), value: val('Yes') }], else: val('') } },
      { key: 'msil_ng', label: 'NG found by MSIL this round', type: 'text', enteredBy: 'System', visibleTo: ['System'],
        calc: { rules: [{ when: AND(eq(F('scope'), K('MSIL scope')), filled(F('@msil_ppvt.overall_status')), ne(F('@msil_ppvt.overall_status'), K('OK'))), value: val('Yes') }], else: val('') } },
      // Client, Dec 11: every action of this round closed (capacity and quality, with closure remarks and, closed late,
      // the reason for delay): only then does the Re-PPVT / Counter Measure Verification round open.
      { key: 'action_closed', label: 'Every action of this round closed', type: 'text', enteredBy: 'System', visibleTo: ['System'],
        calc: { rules: [{ when: AND(roundActionDone('vendor_ppvt', 'capacity'), roundActionDone('vendor_ppvt', 'quality'), roundActionDone('msil_ppvt', 'capacity'), roundActionDone('msil_ppvt', 'quality')), value: val('Yes') }], else: val('') } },
      // Client, Dec 9: one per round — chosen by the PIC when accepting the vendor's plan; for an NG MSIL found, at once.
      // Final once saved (client, Dec 11): the round goes on from it.
      // Client #255: the round's status for the top of the page. MSIL's PPVT of the round when done (MSIL scope), else
      // the vendor's NG; a vendor's OK in a Re-PPVT keeps the previous round's NG until MSIL has done its PPVT.
      {
        key: 'shown_status', label: 'Status shown for the round', type: 'text', enteredBy: 'System', visibleTo: ['System'],
        calc: {
          rules: [
            { when: AND(eq(F('scope'), K('MSIL scope')), filled(F('@msil_ppvt.overall_status'))), value: { kind: 'operand', operand: F('@msil_ppvt.overall_status') } },
            { when: AND(filled(F('@vendor_ppvt.overall_status')), ne(F('@vendor_ppvt.overall_status'), K('OK'))), value: { kind: 'operand', operand: F('@vendor_ppvt.overall_status') } },
            { when: AND(eq(F('scope'), K('MSIL scope')), eq(F('@msil_requirement-1.requirement'), K('Re-PPVT')), filled(F('@msil_ppvt-1.overall_status')), ne(F('@msil_ppvt-1.overall_status'), K('OK'))), value: { kind: 'operand', operand: F('@msil_ppvt-1.overall_status') } },
            { when: AND(eq(F('scope'), K('MSIL scope')), eq(F('@msil_requirement-1.requirement'), K('Re-PPVT')), filled(F('@vendor_ppvt-1.overall_status')), ne(F('@vendor_ppvt-1.overall_status'), K('OK'))), value: { kind: 'operand', operand: F('@vendor_ppvt-1.overall_status') } }
          ],
          else: { kind: 'operand', operand: F('@vendor_ppvt.overall_status') }
        }
      },
      { key: 'requirement', finalOnSave: true, label: 'Requirement', type: 'dropdown', options: ['Re-PPVT', 'Counter Measure Verification', 'OK As It Is'], enteredBy: 'PIC', hiddenFromVendor: true, showRule: ASKED, requiredRule: AND(eq(F('round_ok'), K('No')), OR(eq(F('plan_accepted'), K('Yes')), eq(F('msil_ng'), K('Yes')))) },
    ],
    // Client, Dec 8: no re-verification fields (current status, target date, C/M actual dates): rounds only — the vendor
    // declares, the PIC verifies; not OK → Re-PPVT / Counter Measure Verification opens the next round, until all is OK.
    maxRows: 1, layout: 'table', logRows: true, lockEarlierRows: true, rowNoun: 'requirement',
    // A new round has its own requirement card.
    nextRow: { when: AND(filled(F('scope')), oneOf(F(NEXT), ['Vendor and MSIL', 'Vendor only']), eq(F('msil_requirement.action_closed'), K('Yes'))) }
  },
  // The PIC's comments when closing the activity (all OK, or OK As It Is).
  {
    ...base, key: 'closure_comments', label: 'Closure comments', type: 'longText', enteredBy: 'PIC', section: 'Closure',
    rules: [{ action: 'show', when: eq(F('cycle_status'), K('Closed')) }, { action: 'makeMandatory', when: eq(F('cycle_status'), K('Closed')) }]
  },
  // The day the PIC closed it (client, Dec 9): dated by the system once the cycle is closed and the closure comments given.
  {
    ...base, key: 'closure_date', label: 'Closure date', type: 'date', enteredBy: 'System', section: 'Closure',
    stampDateWhen: AND(eq(F('cycle_status'), K('Closed')), filled(F('closure_comments'))),
    rules: [{ action: 'show', when: filled(F('closure_date')) }]
  },
  // The vendor's actions across the cycles, for the PIC's part list, dashboards and notifications (not on the form).
  { ...base, key: 'capacity_actions_open', label: 'Capacity actions open', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }], where: CAP_OPEN } } },
  { ...base, key: 'quality_actions_open', label: 'Quality actions open', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }], where: QUAL_OPEN } } },
  { ...base, key: 'actions_open', label: 'Actions open', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'math', op: '+', left: F('capacity_actions_open'), right: F('quality_actions_open') } } },
  { ...base, key: 'actions_delayed', label: 'Actions delayed', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }], where: OR(eq(F('capacity_action_state'), K('Overdue')), eq(F('quality_action_state'), K('Overdue'))) } } },
  { ...base, key: 'actions_given', label: 'Actions given', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }], where: OR(AND(CAP_NG, filled(F('capacity_target_date'))), AND(QUAL_NG, filled(F('quality_target_date')))) } } },
  // Where the vendor's actions stand: shown in the part list; the PIC is notified when it changes (e.g. all closed).
  {
    ...base, key: 'action_status', label: 'Action status', type: 'dropdown', options: ['Overdue', 'Open', 'All closed'], enteredBy: 'System', source: 'calculated',
    section: 'Result', hiddenFromForm: true, visibleToVendor: true, showInPartList: true, showOnDashboard: true, notifyOnChange: { roles: ['PIC'] },
    calc: {
      rules: [
        { when: gt(F('actions_delayed'), K(0)), value: val('Overdue') },
        { when: gt(F('actions_open'), K(0)), value: val('Open') },
        { when: gt(F('actions_given'), K(0)), value: val('All closed') }
      ],
      else: val('')
    }
  },
  // Action plans / target dates the vendor still owes (an NG the MSIL PPVT found): the form goes back to the vendor for them.
  // Plans waiting for MSIL's decision, and accepted actions the vendor still has to close: once MSIL has decided every plan,
  // the form goes to the vendor for those actions ("Send to vendor", client Dec 9).
  { ...base, key: 'plans_undecided', label: 'Action plans awaiting MSIL', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }, { table: 'msil_ppvt' }], where: PLAN_UNDECIDED } } },
  { ...base, key: 'actions_with_vendor', label: 'Accepted actions to close', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }, { table: 'msil_ppvt' }], where: ACTION_WITH_VENDOR } } },
  // Plans (or revised dates) MSIL sent back: the form goes back to the vendor for them.
  {
    ...base, key: 'plans_sent_back', label: 'Action plans sent back', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }, { table: 'msil_ppvt' }], where: PLAN_SENT_BACK } }
  },
  {
    ...base, key: 'plans_owed', label: 'Action plans owed', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }, { table: 'msil_ppvt' }], where: PLAN_OWED } }
  },
  // Delayed actions (any cycle) whose reason for delay the vendor still owes: the form goes back to the vendor for it.
  {
    ...base, key: 'delay_reasons_owed', label: 'Delay reasons owed', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }], where: DELAY_REASON_OWED } }
  },
  // The latest round's result (its Requirement row's Round OK): Yes → the PIC closes the activity; No → requirement.
  {
    ...base, key: 'all_ok', label: 'Latest round OK', type: 'dropdown', options: ['Yes', 'No'], enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'operand', operand: F('msil_requirement.round_ok') } }
  },
  // The latest round's overall status (the MSIL PPVT's when MSIL has judged it, else the vendor's): the page's headline.
  {
    ...base, key: 'latest_overall', label: 'PPVT status', type: 'dropdown', options: ['Both NG', 'Quality NG', 'Capacity NG', 'OK'], enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: {
      rules: [
        // Client #255: the latest round's status as the round sees it (an NG kept until MSIL's own PPVT confirms).
        { when: filled(F('msil_requirement.shown_status')), value: { kind: 'operand', operand: F('msil_requirement.shown_status') } },
        { when: filled(F('msil_ppvt.overall_status')), value: { kind: 'operand', operand: F('msil_ppvt.overall_status') } },
        { when: filled(F('vendor_ppvt.overall_status')), value: { kind: 'operand', operand: F('vendor_ppvt.overall_status') } }
      ],
      // Client, Dec 13: a new round not judged yet (e.g. the vendor's Re-PPVT or Counter Measure Verification still to
      // come) keeps the last status given — an NG stays NG until the new judgment.
      else: { kind: 'aggregate', fn: 'last', sources: [{ table: 'msil_requirement', column: 'shown_status' }, { table: 'msil_ppvt', column: 'overall_status' }, { table: 'vendor_ppvt', column: 'overall_status' }] }
    }
  },
  // Client #254: the latest round's PPVT values on the output screen (part list, dashboards, drill-down): MSIL's PPVT
  // when MSIL has done that round's, else the vendor's. They show the risk if the model's volume grows.
  ...outFields(),
  // The number a new round gets (the MSIL PPVT row of that round records it).
  {
    ...base, key: 'next_round_no', label: 'Next round number', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'math', op: '+', left: F('vendor_rounds'), right: K(1) } }
  },
  // The round a new MSIL PPVT row checks: the vendor's latest round when that one has none yet, else the next round.
  { ...base, key: 'msil_next_round_no', label: 'Next MSIL PPVT round', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [{ when: AND(gt(F('vendor_rounds'), F('msil_rounds')), eq(F('vendor_ppvt.overall_status'), K('OK'))), value: { kind: 'operand', operand: F('vendor_rounds') } }], else: { kind: 'math', op: '+', left: F('vendor_rounds'), right: K(1) } } },
  { ...base, key: 'msil_rounds', label: 'MSIL PPVT rounds', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'msil_ppvt' }] } } },
  // Counter Measure Verification rounds (they have no MSIL PPVT, so MSIL rows and vendor rounds differ from then on).
  { ...base, key: 'cmv_rounds', label: 'Counter Measure Verification rounds', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'msil_requirement' }], where: eq(F('requirement'), K('Counter Measure Verification')) } } },
  { ...base, key: 'vendor_rounds', label: 'Rounds', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }] } } },
  { ...base, key: 'requirements_given', label: 'Requirements given', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'msil_requirement' }], where: filled(F('requirement')) } } },
  // Who gets the next round, from the latest requirement (a formula, editable in the Builder): Re-PPVT → Vendor and
  // MSIL; Counter Measure Verification → Vendor only; OK As It Is (or none) → no new round.
  {
    ...base, key: NEXT, label: 'Next round', type: 'dropdown', options: ['Vendor and MSIL', 'Vendor only', 'None'], enteredBy: 'System', source: 'calculated',
    section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'formula', expr: 'IFS({msil_requirement.requirement} = "Re-PPVT", "Vendor and MSIL", {msil_requirement.requirement} = "Counter Measure Verification", "Vendor only", "None")' } }
  },
  // Open until all PPVTs are OK or the PIC's latest requirement ends the rounds (part list, dashboards, approval).
  {
    ...base, key: 'cycle_status', label: 'Cycle status', type: 'dropdown', options: ['Open', 'Closed'], enteredBy: 'System', source: 'calculated',
    section: 'Result', hiddenFromForm: true, showOnDashboard: true, kpiRole: 'status', showInPartList: true,
    calc: {
      rules: [
        { when: AND(eq(F('all_ok'), K('Yes')), blank(F('msil_requirement.requirement'))), value: val('Closed') },
        { when: eq(F('msil_requirement.requirement'), K('OK As It Is')), value: val('Closed') }
      ],
      else: val('Open')
    }
  }
]


export const PPVT_DEMO: ActivityDefinition = {
  id: PPVT_DEMO_ID,
  name: 'PPVT Confirmation',
  scope: 'Both',
  ownerPersona: 'PIC',
  description: 'PPVT in rounds: the Vendor\'s PPVT, then the PIC\'s MSIL PPVT. Both OK: the PIC closes it. Else the PIC\'s requirement: Re-PPVT (both again), Counter Measure Verification (the vendor again) or OK As It Is (closed, to the SIC).',
  allowNotApplicable: true,
  // Client #251: the overall PPVT status of the latest round at the top.
  headline: { field: 'latest_overall', label: 'PPVT', bad: ['Both NG', 'Quality NG', 'Capacity NG'], good: ['OK'] },
  // Client #242: the vendor's approved plan dates are the planned dates.
  followVendorPlan: true,
  // Client, Dec 16: a duration activity (first entry → closed); starts after OTOP (Pilot = SOP).
  ryg: { duration: { actualStart: ['@firstEntry'], actualEnd: ['@closed'] } },
  dependsOn: [{ activityId: 'mpp-1', type: 'FS', lagDays: 0, trials: ['SOP'] }],
  outsideView: { roles: ['Vendor'], reviewersAs: 'MSIL' },
  deviationFlow: ['PIC', 'SIC', 'DPM'],
  published: true,
  showSectionTitles: true,
  fields,
  // Back to the vendor (notified): an action plan owed for an NG the MSIL PPVT found, or a reason for a delayed action.
  sendBackWhen: { when: OR(gt(F('plans_owed'), K(0)), gt(F('delay_reasons_owed'), K(0)), gt(F('plans_sent_back'), K(0)), AND(gt(F('actions_with_vendor'), K(0)), eq(F('plans_undecided'), K(0)))), comment: 'Action needed: close each accepted action, give the action plan and target date (or change the one MSIL sent back), or the reason for delay of an action closed after its target date.' },
  // The PIC closes the activity only once the cycles have ended: every PPVT OK, or OK As It Is (an NG round needs its requirement).
  approveWhen: ne(F('cycle_status'), K('Open')),
  approveHint: 'For a round that is not OK, choose the Requirement (Re-PPVT, Counter Measure Verification or OK As It Is) first.',
  approveLabel: 'Close activity',
  flow: {
    steps: [
      { stepIndex: 0, role: 'Vendor', label: 'Vendor PPVT', allowedOutcomes: ['Submit'] },
      { stepIndex: 1, role: 'PIC', label: 'PIC: MSIL PPVT and closure', allowedOutcomes: ['Approve', 'Send back', 'Submit'] },
      // Only a case closed "OK As It Is" goes to the SIC; all PPVTs OK is closed by the PIC alone.
      { stepIndex: 2, role: 'SIC', label: 'SIC approval', allowedOutcomes: ['Approve', 'Send back'], skipWhen: ne(F('msil_requirement.requirement'), K('OK As It Is')) }
    ]
  }
}
