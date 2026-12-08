/**
 * PPVT Confirmation (SOP), as configured by the client in the Activity Builder (configuration exports of 2 Dec 2026,
 * kept in docs/config-exports/) and the client's flow of Dec 2, with readable keys. Only generic, Builder-editable
 * settings are used, so every part of it can be opened and changed in the Builder.
 *
 * Rounds, one card each:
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
 * A vendor action against its target date (capacity or quality countermeasure): blank while open; the vendor marks it Closed with the date
 * it closed; the system shows where it stands (Open / Delayed / Closed on time / Closed late). Not closed by the target
 * date, or closed after it: a delay, and the vendor gives the reason for delay (with a remark). Closing it asks for closure remarks.
 */
const ACTION_STATES = ['Open', 'Delayed', 'Closed on time', 'Closed late']
const actionCols = (p: 'capacity' | 'quality', label: string, ng: ConditionNode): TableColumn[] => {
  const target = F(`${p}_target_date`), status = F(`${p}_action_status`), closedOn = F(`${p}_closed_on`)
  const closed = eq(status, K('Closed'))
  const delayed = oneOf(F(`${p}_action_state`), ['Delayed', 'Closed late'])
  return [
    { key: `${p}_action_status`, fillAfterSubmit: true, label: `${label} Action Status`, type: 'dropdown', options: ['Closed'], showRule: AND(ng, filled(target)) },
    // What was done to close it: given with the Closed status (required), fixed once submitted.
    { key: `${p}_closure_remarks`, fillAfterSubmit: true, label: `${label} Closure Remarks`, type: 'longText', showRule: AND(ng, closed), requiredRule: AND(ng, closed) },
    // Dated by the system: the day the vendor marks the action Closed.
    { key: `${p}_closed_on`, label: `${label} Action Closed On`, type: 'date', enteredBy: 'System', showRule: AND(ng, closed), stampDateWhen: AND(ng, closed) },
    {
      key: `${p}_action_state`, label: `${label} Action Delay Status`, type: 'dropdown', options: ACTION_STATES, enteredBy: 'System', showRule: AND(ng, filled(target)),
      calc: {
        rules: [
          { when: AND(ng, filled(target), closed, filled(closedOn), le(closedOn, target)), value: val('Closed on time') },
          { when: AND(ng, filled(target), closed, filled(closedOn)), value: val('Closed late') },
          { when: AND(ng, filled(target), gt(TODAY, target)), value: val('Delayed') },
          { when: AND(ng, filled(target)), value: val('Open') }
        ],
        else: val('')
      }
    },
    { key: `${p}_delay_reason`, fillAfterSubmit: true, label: `${label} Reason for Delay`, type: 'dropdown', optionsFrom: 'delay-reasons', showRule: AND(ng, delayed), requiredRule: AND(ng, delayed) },
    { key: `${p}_delay_remark`, fillAfterSubmit: true, label: `${label} Delay Remark`, type: 'longText', showRule: AND(ng, delayed), requiredRule: AND(ng, delayed) }
  ]
}
/** The row still has a capacity / quality action that is not closed: its cycle stays open for the vendor. */
const ACTION_OPEN = OR(
  AND(CAP_PLAN, filled(F('capacity_target_date')), ne(F('capacity_action_status'), K('Closed'))),
  AND(QUAL_PLAN, filled(F('quality_target_date')), ne(F('quality_action_status'), K('Closed')))
)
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
  AND(oneOf(F('capacity_action_state'), ['Delayed', 'Closed late']), blank(F('capacity_delay_reason'))),
  AND(oneOf(F('quality_action_state'), ['Delayed', 'Closed late']), blank(F('quality_delay_reason')))
)

/** An MSIL PPVT cell (the PIC's): locked while the vendor's PPVT / Re-PPVT of the same round is still open (not submitted). */
const VENDOR_OPEN = ne(F('vendor_done'), K('Yes'))
const waitForVendor = (c: TableColumn): TableColumn =>
  (c.calc || c.enteredBy === 'System' ? c : { ...c, lockRule: c.lockRule ? OR(c.lockRule, VENDOR_OPEN) : VENDOR_OPEN, lockMessage: 'Waiting for the vendor: the MSIL PPVT opens once the vendor has submitted this round\'s PPVT / Re-PPVT.' })

/** The measurements, the same for the Vendor and the PIC, in blocks (client, Dec 8: capacity together, then quality). */
const volumeCols = (): TableColumn[] => [
  { key: 'current_volume', label: 'Current model volume / day', type: 'number', required: true },
  { key: 'other_volume', label: 'Other model volume / day (shared line)', type: 'number' },
  { key: 'total_volume', label: 'Total volume / day', type: 'number', enteredBy: 'System', calc: formula('{current_volume} + {other_volume}', 0) },
  { key: 'capacity_observed', label: 'Capacity observed / day', type: 'number', required: true },
  { key: 'ppvt_actual_date', label: 'PPVT Actual Date', type: 'date', required: true }
]
const capacityCols = (): TableColumn[] => [
  // Blank until the capacity observed is in (not NG before anything is measured).
  { key: 'capacity_status', label: 'Capacity Status', type: 'dropdown', options: ['NG', 'OK'], enteredBy: 'System', calc: formula('IFS({capacity_observed} = "", "", {capacity_observed} < {total_volume}, "NG", "OK")') },
  { key: 'capacity_issue', label: 'Capacity NG Issue', type: 'longText', showRule: CAP_NG },
  { key: 'shortage', label: 'Shortage / Day', type: 'number', enteredBy: 'System', showRule: CAP_NG, calc: formula('{total_volume} - {capacity_observed}') }
]
const qualityStatusCol = (): TableColumn => ({ key: 'quality_status', label: 'Quality Status', type: 'dropdown', options: OK_NG, required: true })
// Blank until both statuses are known (not OK before the quality status is given).
const overallCol = (): TableColumn => ({ key: 'overall_status', label: 'Overall PPVT Status', type: 'dropdown', options: ['Both NG', 'Quality NG', 'Capacity NG', 'OK'], enteredBy: 'System',
  calc: formula('IFS(OR({capacity_status} = "", {quality_status} = ""), "", AND({capacity_status} = "NG", {quality_status} = "NG"), "Both NG", AND({capacity_status} = "OK", {quality_status} = "NG"), "Quality NG", AND({capacity_status} = "NG", {quality_status} = "OK"), "Capacity NG", "OK")') })

/** Re-PPVT / Counter Measure Verification asked and the round had a capacity (quality) action: the vendor owes its actual date. */
const CAP_DATE_OWED = AND(acting(), filled(F('vendor_cap_action')))
const QUAL_DATE_OWED = AND(acting(), filled(F('vendor_qual_action')))

const fields: FieldDefinition[] = [
  // The PIC marks the scope (mandatory) once the vendor's PPVT is in.
  { ...base, key: 'scope', label: 'Scope', type: 'dropdown', options: ['Vendor scope', 'MSIL scope'], enteredBy: 'PIC', section: 'Setup', mandatory: true, showOnDashboard: true, kpiRole: 'category', showInPartList: true },
  // The Vendor's PPVT: one row per cycle; its rows are the cycle cards.
  {
    ...base, key: 'vendor_ppvt', label: 'Vendor PPVT', type: 'table', enteredBy: 'Vendor', visibleToVendor: true, section: 'Verification cycles',
    columns: [
      // Client, Dec 8: a new round (Re-PPVT / Counter Measure Verification) is due on the target date the vendor gave in
      // the previous round's requirement card.
      { key: 'round_target_date', label: 'Round target date', type: 'date', enteredBy: 'System', showRule: filled(F('round_target_date')), calc: { rules: [], else: { kind: 'operand', operand: F('@msil_requirement-1.pending_target_date') } } },
      ...volumeCols(),
      // Capacity, all together (client, Dec 8): status, issue, shortage, the PIC's C/M category, the vendor's plan and date, its closure.
      ...capacityCols(),
      // The PIC classifies the countermeasures (the vendor does not see the categories); open on every round, fixed once submitted.
      { key: 'capacity_cm_category', label: 'Capacity NG C/M Category', type: 'dropdown', options: CAP_CM, enteredBy: 'PIC', hiddenFromVendor: true, showRule: CAP_PLAN, openInEarlierRows: true, fillAfterSubmit: true },
      { key: 'capacity_action_plan', label: 'Capacity Action Plan', type: 'longText', halfWidth: true, startRow: true, showRule: CAP_PLAN, requiredRule: CAP_PLAN },
      { key: 'capacity_target_date', label: 'Capacity Action Target Date', type: 'date', showRule: CAP_PLAN, requiredRule: CAP_PLAN },
      ...actionCols('capacity', 'Capacity', CAP_PLAN),
      // Then quality, all together.
      qualityStatusCol(),
      // As capacity (client, Dec 8): issue, then its measure (rejection %), the C/M category, the plan beside its target date.
      { key: 'quality_issue', label: 'Quality Issue', type: 'longText', showRule: QUAL_NG, requiredRule: QUAL_NG },
      { key: 'rejection_pct', label: 'Rejection %', type: 'number', showRule: QUAL_NG, requiredRule: QUAL_NG },
      { key: 'quality_cm_category', label: 'Quality NG C/M Category', type: 'dropdown', options: QUAL_CM, enteredBy: 'PIC', hiddenFromVendor: true, showRule: QUAL_NG, openInEarlierRows: true, fillAfterSubmit: true },
      { key: 'quality_action_plan', label: 'Quality Action Plan', type: 'longText', halfWidth: true, startRow: true, showRule: QUAL_PLAN, requiredRule: QUAL_PLAN },
      { key: 'quality_target_date', label: 'Quality Action Target Date', type: 'date', showRule: QUAL_PLAN, requiredRule: QUAL_PLAN },
      ...actionCols('quality', 'Quality', QUAL_PLAN),
      overallCol()
    ],
    maxRows: 1, layout: 'form', logRows: true, lockEarlierRows: true, rowNoun: 'Vendor PPVT', groupTitles: { first: 'Vendor PPVT', next: 'Re-Vendor PPVT {n}' },
    // An earlier cycle stays open for the vendor while its action is not closed (closure, delay reason); the vendor can
    // close an action whenever it is done, also while the form is with the PIC.
    earlierRowsOpenWhile: ACTION_OPEN,
    alwaysEditable: true,
    // Once submitted, the vendor's entries stay as submitted; only cells not filled yet stay open (closure, delay reason).
    lockSubmittedCells: true,
    // Only the PIC starts a new round: scope marked and Re-PPVT or Counter Measure Verification chosen (closing the
    // vendor's actions does not start one).
    nextRow: { when: AND(filled(F('scope')), oneOf(F(NEXT), ['Vendor and MSIL', 'Vendor only'])), sendBack: 'Next verification round: repeat the PPVT and enter the fresh results (capacity and quality).' }
  },
  // The PIC's own PPVT (MSIL scope only), after the vendor's, in cards of its own. The Vendor sees it (read-only), so it
  // knows what an MSIL NG asks it to plan for; not the C/M category.
  {
    ...base, key: 'msil_ppvt', label: 'MSIL PPVT', type: 'table', enteredBy: 'PIC', visibleToVendor: true, section: 'Verification cycles',
    columns: [
      // Its round (a Counter Measure Verification round has no MSIL PPVT, so rows and rounds can differ).
      { key: 'round_no', label: 'Round', type: 'number', enteredBy: 'System', visibleTo: ['System'], autoFill: { from: 'field', key: 'next_round_no' } },
      // The vendor's PPVT of the same round is done: measured and submitted (not shown). Until then the MSIL PPVT is locked.
      { key: 'vendor_done', label: 'Vendor PPVT of this round submitted', type: 'text', enteredBy: 'System', visibleTo: ['System'],
        calc: { rules: [{ when: AND(filled(F('@vendor_ppvt.overall_status')), filled(F('@vendor_ppvt._sent'))), value: val('Yes') }], else: val('') } },
      // Client, Dec 8 (sheet "PPVT 30 Nov", MSIL scope row): the PIC measures and writes the issues, the C/M categories
      // and the rejection %; the vendor gives the action plan and target date of each NG here, in the same form —
      // for an NG the vendor's own PPVT of the round did not declare (MSIL_CAP / MSIL_QUAL).
      { key: 'vendor_capacity', label: 'Vendor capacity status (same round)', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [], else: { kind: 'operand', operand: F('@vendor_ppvt.capacity_status') } } },
      { key: 'vendor_quality', label: 'Vendor quality status (same round)', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [], else: { kind: 'operand', operand: F('@vendor_ppvt.quality_status') } } },
      ...volumeCols().map(waitForVendor),
      // Capacity, all together: the PIC's status, issue, C/M category; the vendor's plan and date (an NG MSIL alone found).
      ...capacityCols().map(waitForVendor),
      waitForVendor({ key: 'capacity_cm_category', label: 'Capacity NG C/M Category', type: 'dropdown', options: CAP_CM, enteredBy: 'PIC', hiddenFromVendor: true, showRule: MSIL_CAP, openInEarlierRows: true }),
      { key: 'capacity_action_plan', label: 'Capacity Action Plan', type: 'longText', halfWidth: true, startRow: true, enteredBy: 'Vendor', showRule: MSIL_CAP, requiredRule: MSIL_CAP },
      { key: 'capacity_target_date', label: 'Capacity Action Target Date', type: 'date', enteredBy: 'Vendor', showRule: MSIL_CAP, requiredRule: MSIL_CAP },
      // Then quality: the PIC's status, issue, C/M category and rejection %; the vendor's plan and date.
      waitForVendor(qualityStatusCol()),
      waitForVendor({ key: 'quality_issue', label: 'Quality Issue', type: 'longText', showRule: QUAL_NG }),
      waitForVendor({ key: 'rejection_pct', label: 'Rejection %', type: 'number', showRule: QUAL_NG }),
      waitForVendor({ key: 'quality_cm_category', label: 'Quality NG C/M Category', type: 'dropdown', options: QUAL_CM, enteredBy: 'PIC', hiddenFromVendor: true, showRule: MSIL_QUAL, openInEarlierRows: true }),
      { key: 'quality_action_plan', label: 'Quality Action Plan', type: 'longText', halfWidth: true, startRow: true, enteredBy: 'Vendor', showRule: MSIL_QUAL, requiredRule: MSIL_QUAL },
      { key: 'quality_target_date', label: 'Quality Action Target Date', type: 'date', enteredBy: 'Vendor', showRule: MSIL_QUAL, requiredRule: MSIL_QUAL },
      overallCol()
    ],
    // Each round's MSIL PPVT sits in that round's card, under the Vendor PPVT (client, Dec 8).
    showUnderGroupsOf: 'vendor_ppvt',
    // The vendor's plan and target date stay open on an earlier round until given.
    earlierRowsOpenWhile: OR(AND(MSIL_CAP, OR(blank(F('capacity_action_plan')), blank(F('capacity_target_date')))), AND(MSIL_QUAL, OR(blank(F('quality_action_plan')), blank(F('quality_target_date'))))),
    maxRows: 1, layout: 'form', logRows: true, lockEarlierRows: true, rowNoun: 'MSIL PPVT', groupTitles: { first: 'MSIL PPVT', next: 'Re-MSIL PPVT {n}' },
    rules: [{ action: 'show', when: eq(F('scope'), K('MSIL scope')) }],
    // Re-PPVT only: a new round for MSIL too (Counter Measure Verification repeats the vendor's PPVT alone).
    nextRow: { when: AND(eq(F('scope'), K('MSIL scope')), eq(F(NEXT), K('Vendor and MSIL'))) }
  },
  // Each round: the PIC's requirement and countermeasure dates, in cards of its own after the MSIL PPVT.
  {
    ...base, key: 'msil_requirement', label: 'Re-PPVT/ Countermeasure Verification/ OK As it Is', type: 'table', enteredBy: 'PIC', visibleToVendor: true,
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
      { key: 'requirement', label: 'Requirement', type: 'dropdown', options: ['Re-PPVT', 'Counter Measure Verification', 'OK As It Is'], enteredBy: 'PIC', hiddenFromVendor: true, showRule: ASKED, requiredRule: AND(eq(F('round_ok'), K('No')), eq(F('plans_owed'), K(0))) },
      // Client, Dec 8 (sheet cols Z, AB): the PIC's current status (description) and where the PPVT NG case stands.
      // Not mandatory (client, Dec 8): the PIC updates them later, e.g. once the vendor has done it all; "Closed" closes the case.
      { key: 'current_status', label: 'Current Status (Description)', type: 'longText', enteredBy: 'PIC', showRule: filled(F('requirement')), openInEarlierRows: true },
      { key: 'ng_case_status', label: 'Current Status for PPVT NG case', type: 'dropdown', options: ['Open', 'Closed'], enteredBy: 'PIC', showRule: filled(F('requirement')), openInEarlierRows: true },
      // Col AA: the vendor's target date for the Re-PPVT / Counter Measure Verification; the next round is due on it.
      { key: 'pending_target_date', label: 'Target Date if pending', type: 'date', enteredBy: 'Vendor', showRule: acting(), requiredRule: acting() },
      // The capacity / quality action of this round (not shown; the vendor's own NG or the MSIL PPVT's): its actual date is asked only when there was one.
      { key: 'vendor_cap_action', label: 'Capacity action this round', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [{ when: filled(F('@vendor_ppvt.capacity_target_date')), value: { kind: 'operand', operand: F('@vendor_ppvt.capacity_target_date') } }], else: { kind: 'operand', operand: F('@msil_ppvt.capacity_target_date') } } },
      { key: 'vendor_qual_action', label: 'Quality action this round', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [{ when: filled(F('@vendor_ppvt.quality_target_date')), value: { kind: 'operand', operand: F('@vendor_ppvt.quality_target_date') } }], else: { kind: 'operand', operand: F('@msil_ppvt.quality_target_date') } } },
      // The vendor gives the actual date of each countermeasure once the PIC asks for Re-PPVT / Counter Measure Verification.
      { key: 'capacity_cm_actual_date', label: 'Actual Date of Capacity NG C/M', type: 'date', enteredBy: 'Vendor', showRule: CAP_DATE_OWED, requiredRule: CAP_DATE_OWED },
      { key: 'quality_cm_actual_date', label: 'Actual Date of Quality NG C/M', type: 'date', enteredBy: 'Vendor', showRule: QUAL_DATE_OWED, requiredRule: QUAL_DATE_OWED }
    ],
    maxRows: 1, layout: 'form', logRows: true, lockEarlierRows: true, rowNoun: 'requirement',
    // An earlier round's card stays open for the vendor until its countermeasure actual dates are in.
    earlierRowsOpenWhile: OR(AND(CAP_DATE_OWED, blank(F('capacity_cm_actual_date'))), AND(QUAL_DATE_OWED, blank(F('quality_cm_actual_date'))), AND(acting(), blank(F('pending_target_date')))),
    // A new round has its own requirement card.
    nextRow: { when: AND(filled(F('scope')), oneOf(F(NEXT), ['Vendor and MSIL', 'Vendor only'])) }
  },
  // The PIC's comments when closing the activity (all OK, or OK As It Is).
  {
    ...base, key: 'closure_comments', label: 'Closure comments', type: 'longText', enteredBy: 'PIC', section: 'Closure',
    rules: [{ action: 'show', when: eq(F('cycle_status'), K('Closed')) }, { action: 'makeMandatory', when: eq(F('cycle_status'), K('Closed')) }]
  },
  // The vendor's actions across the cycles, for the PIC's part list, dashboards and notifications (not on the form).
  { ...base, key: 'capacity_actions_open', label: 'Capacity actions open', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }], where: CAP_OPEN } } },
  { ...base, key: 'quality_actions_open', label: 'Quality actions open', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }], where: QUAL_OPEN } } },
  { ...base, key: 'actions_open', label: 'Actions open', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'math', op: '+', left: F('capacity_actions_open'), right: F('quality_actions_open') } } },
  { ...base, key: 'actions_delayed', label: 'Actions delayed', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }], where: OR(eq(F('capacity_action_state'), K('Delayed')), eq(F('quality_action_state'), K('Delayed'))) } } },
  { ...base, key: 'actions_given', label: 'Actions given', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }], where: OR(AND(CAP_NG, filled(F('capacity_target_date'))), AND(QUAL_NG, filled(F('quality_target_date')))) } } },
  // Where the vendor's actions stand: shown in the part list; the PIC is notified when it changes (e.g. all closed).
  {
    ...base, key: 'action_status', label: 'Action status', type: 'dropdown', options: ['Delayed', 'Open', 'All closed'], enteredBy: 'System', source: 'calculated',
    section: 'Result', hiddenFromForm: true, visibleToVendor: true, showInPartList: true, showOnDashboard: true, notifyOnChange: { roles: ['PIC'] },
    calc: {
      rules: [
        { when: gt(F('actions_delayed'), K(0)), value: val('Delayed') },
        { when: gt(F('actions_open'), K(0)), value: val('Open') },
        { when: gt(F('actions_given'), K(0)), value: val('All closed') }
      ],
      else: val('')
    }
  },
  // Action plans / target dates the vendor still owes (an NG the MSIL PPVT found): the form goes back to the vendor for them.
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
  // The number a new round gets (the MSIL PPVT row of that round records it).
  {
    ...base, key: 'next_round_no', label: 'Next round number', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'math', op: '+', left: F('vendor_rounds'), right: K(1) } }
  },
  { ...base, key: 'vendor_rounds', label: 'Rounds', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }] } } },
  { ...base, key: 'requirements_given', label: 'Requirements given', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'msil_requirement' }], where: filled(F('requirement')) } } },
  // Who gets the next round, from the latest requirement (a formula, editable in the Builder): Re-PPVT → Vendor and
  // MSIL; Counter Measure Verification → Vendor only; OK As It Is (or none) → no new round.
  {
    ...base, key: NEXT, label: 'Next round', type: 'dropdown', options: ['Vendor and MSIL', 'Vendor only', 'None'], enteredBy: 'System', source: 'calculated',
    section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'formula', expr: 'IFS({msil_requirement.ng_case_status} = "Closed", "None", {msil_requirement.requirement} = "Re-PPVT", "Vendor and MSIL", {msil_requirement.requirement} = "Counter Measure Verification", "Vendor only", "None")' } }
  },
  // Open until all PPVTs are OK or the PIC's latest requirement ends the rounds (part list, dashboards, approval).
  {
    ...base, key: 'cycle_status', label: 'Cycle status', type: 'dropdown', options: ['Open', 'Closed'], enteredBy: 'System', source: 'calculated',
    section: 'Result', hiddenFromForm: true, showOnDashboard: true, kpiRole: 'status', showInPartList: true,
    calc: {
      rules: [
        { when: AND(eq(F('all_ok'), K('Yes')), blank(F('msil_requirement.requirement'))), value: val('Closed') },
        { when: eq(F('msil_requirement.requirement'), K('OK As It Is')), value: val('Closed') },
        // The PIC marked the PPVT NG case Closed (any round): the whole case is closed (client, Dec 8).
        { when: anyRow('msil_requirement', eq(F('ng_case_status'), K('Closed'))), value: val('Closed') }
      ],
      else: val('Open')
    }
  }
]

/** The row's requirement asks for an action (Re-PPVT / Counter Measure Verification): its countermeasure dates are owed. */
function acting(): ConditionNode { return oneOf(F('requirement'), ['Re-PPVT', 'Counter Measure Verification']) }

export const PPVT_DEMO: ActivityDefinition = {
  id: PPVT_DEMO_ID,
  name: 'PPVT Confirmation',
  scope: 'Both',
  ownerPersona: 'PIC',
  description: 'PPVT in rounds: the Vendor\'s PPVT, then the PIC\'s MSIL PPVT. Both OK: the PIC closes it. Else the PIC\'s requirement: Re-PPVT (both again), Counter Measure Verification (the vendor again) or OK As It Is (closed, to the SIC).',
  allowNotApplicable: true,
  outsideView: { roles: ['Vendor'], reviewersAs: 'MSIL' },
  deviationFlow: ['PIC', 'SIC', 'DPM'],
  published: true,
  showSectionTitles: true,
  fields,
  // Back to the vendor (notified): an action plan owed for an NG the MSIL PPVT found, or a reason for a delayed action.
  sendBackWhen: { when: OR(gt(F('plans_owed'), K(0)), gt(F('delay_reasons_owed'), K(0))), comment: 'Action needed: give the action plan and target date for the NG found in the MSIL PPVT, or the reason for delay of an action not closed by its target date.' },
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
