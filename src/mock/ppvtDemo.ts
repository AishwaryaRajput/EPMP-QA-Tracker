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
const CAP_PLAN = OR(CAP_NG, eq(F('msil_capacity_status'), K('NG')))
const QUAL_PLAN = OR(QUAL_NG, eq(F('msil_quality_status'), K('NG')))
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
const PLAN_OWED = OR(
  AND(CAP_PLAN, OR(blank(F('capacity_action_plan')), blank(F('capacity_target_date')))),
  AND(QUAL_PLAN, OR(blank(F('quality_action_plan')), blank(F('quality_target_date'))))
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

/** The measurements, the same for the Vendor and the PIC. */
const measureCols = (): TableColumn[] => [
  { key: 'current_volume', label: 'Current model volume / day', type: 'number', required: true },
  { key: 'other_volume', label: 'Other model volume / day (shared line)', type: 'number' },
  { key: 'total_volume', label: 'Total volume / day', type: 'number', enteredBy: 'System', calc: formula('{current_volume} + {other_volume}', 0) },
  { key: 'capacity_observed', label: 'Capacity observed / day', type: 'number', required: true },
  // PPVT 30 Nov sheet, col G: Done / Not Done, derived from the OK / NG statuses (no one picks it).
  { key: 'ppvt_status', label: 'PPVT Status', type: 'dropdown', options: ['Done', 'Not Done'], enteredBy: 'System',
    calc: { rules: [{ when: AND(filled(F('capacity_status')), filled(F('quality_status'))), value: val('Done') }], else: val('Not Done') } },
  // Col H: the date the PPVT was actually done (client, Dec 8: actual, not target).
  { key: 'ppvt_actual_date', label: 'PPVT Actual Date', type: 'date', required: true },
  // Blank until the capacity observed is in (not NG before anything is measured).
  { key: 'capacity_status', label: 'Capacity Status', type: 'dropdown', options: ['NG', 'OK'], enteredBy: 'System', calc: formula('IFS({capacity_observed} = "", "", {capacity_observed} < {total_volume}, "NG", "OK")') },
  { key: 'quality_status', label: 'Quality Status', type: 'dropdown', options: OK_NG, required: true },
  // Blank until both statuses are known (not OK before the quality status is given).
  { key: 'overall_status', label: 'Overall PPVT Status', type: 'dropdown', options: ['Both NG', 'Quality NG', 'Capacity NG', 'OK'], enteredBy: 'System',
    calc: formula('IFS(OR({capacity_status} = "", {quality_status} = ""), "", AND({capacity_status} = "NG", {quality_status} = "NG"), "Both NG", AND({capacity_status} = "OK", {quality_status} = "NG"), "Quality NG", AND({capacity_status} = "NG", {quality_status} = "OK"), "Capacity NG", "OK")') },
  { key: 'capacity_issue', label: 'Capacity NG Issue', type: 'longText', showRule: CAP_NG },
  { key: 'shortage', label: 'Shortage / Day', type: 'number', enteredBy: 'System', showRule: CAP_NG, calc: formula('{capacity_observed} - {total_volume}') }
]

/** Re-PPVT / Counter Measure Verification asked and the round had a capacity (quality) action: the vendor owes its actual date. */
const CAP_DATE_OWED = AND(acting(), filled(F('vendor_cap_action')))
const QUAL_DATE_OWED = AND(acting(), filled(F('vendor_qual_action')))
/** The round's requirement is given and the vendor has filled the next round's PPVT: the PIC gives the current status. */
const STATUS_DUE = AND(filled(F('requirement')), eq(F('next_round_done'), K('Yes')))
/** The PIC marked the PPVT NG case Open (pending): the vendor gives its target date. */
const CASE_PENDING = eq(F('ng_case_status'), K('Open'))

const fields: FieldDefinition[] = [
  // The PIC marks the scope (mandatory) once the vendor's PPVT is in.
  { ...base, key: 'scope', label: 'Scope', type: 'dropdown', options: ['Vendor scope', 'MSIL scope'], enteredBy: 'PIC', section: 'Setup', mandatory: true, showOnDashboard: true, kpiRole: 'category', showInPartList: true },
  // The Vendor's PPVT: one row per cycle; its rows are the cycle cards.
  {
    ...base, key: 'vendor_ppvt', label: 'Vendor PPVT', type: 'table', enteredBy: 'Vendor', visibleToVendor: true, section: 'Verification cycles',
    columns: [
      ...measureCols(),
      // The MSIL PPVT of the same round (not shown): its NG asks the vendor for the action plan too.
      { key: 'msil_capacity_status', label: 'MSIL capacity status (same round)', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [], else: { kind: 'operand', operand: F('@msil_ppvt.capacity_status') } } },
      { key: 'msil_quality_status', label: 'MSIL quality status (same round)', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [], else: { kind: 'operand', operand: F('@msil_ppvt.quality_status') } } },
      // The PIC classifies the countermeasures (the vendor does not see the categories).
      // Open on every round (also after the vendor closed its action); fixed once the PIC submits it.
      // Client, Dec 8: asked of the PIC only once the vendor's action plan is in.
      { key: 'capacity_cm_category', label: 'Capacity NG C/M Category', type: 'dropdown', options: CAP_CM, enteredBy: 'PIC', hiddenFromVendor: true, showRule: AND(CAP_PLAN, filled(F('capacity_action_plan'))), openInEarlierRows: true, fillAfterSubmit: true },
      { key: 'capacity_action_plan', label: 'Capacity Action Plan', type: 'longText', showRule: CAP_PLAN, requiredRule: CAP_PLAN },
      { key: 'capacity_target_date', label: 'Capacity Action Target Date', type: 'date', showRule: CAP_PLAN, requiredRule: CAP_PLAN },
      ...actionCols('capacity', 'Capacity', CAP_PLAN),
      { key: 'quality_issue', label: 'Quality Issue', type: 'longText', showRule: QUAL_NG, requiredRule: QUAL_NG },
      { key: 'quality_cm_category', label: 'Quality NG C/M Category', type: 'dropdown', options: QUAL_CM, enteredBy: 'PIC', hiddenFromVendor: true, showRule: AND(QUAL_NG, filled(F('quality_action_plan'))), openInEarlierRows: true, fillAfterSubmit: true },
      { key: 'quality_action_plan', label: 'Quality Action Plan', type: 'longText', showRule: QUAL_PLAN, requiredRule: QUAL_PLAN },
      { key: 'rejection_pct', label: 'Rejection %', type: 'number', showRule: QUAL_NG, requiredRule: QUAL_NG },
      { key: 'quality_target_date', label: 'Quality Action Target Date', type: 'date', showRule: QUAL_PLAN, requiredRule: QUAL_PLAN },
      ...actionCols('quality', 'Quality', QUAL_PLAN)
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
      ...([
        ...measureCols(),
        { key: 'quality_issue', label: 'Quality Issue', type: 'longText', showRule: QUAL_NG },
        { key: 'rejection_pct', label: 'Rejection %', type: 'number', showRule: QUAL_NG }
      ] as TableColumn[]).map(waitForVendor),
      // The vendor's quality status of the same round (not shown): the category is asked here only when the vendor's
      // PPVT did not already ask it (vendor quality OK, MSIL quality NG).
      { key: 'vendor_quality_plan', label: 'Vendor quality action plan (same round)', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [], else: { kind: 'operand', operand: F('@vendor_ppvt.quality_action_plan') } } },
      { key: 'vendor_quality', label: 'Vendor quality status (same round)', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [], else: { kind: 'operand', operand: F('@vendor_ppvt.quality_status') } } },
      waitForVendor({ key: 'quality_cm_category', label: 'Quality NG C/M Category', type: 'dropdown', options: QUAL_CM, enteredBy: 'PIC', hiddenFromVendor: true, showRule: AND(QUAL_NG, ne(F('vendor_quality'), K('NG')), filled(F('vendor_quality_plan'))), openInEarlierRows: true })
    ],
    maxRows: 1, layout: 'form', logRows: true, lockEarlierRows: true, rowNoun: 'MSIL PPVT', groupTitles: { first: 'MSIL PPVT', next: 'Re-MSIL PPVT {n}' },
    rules: [{ action: 'show', when: eq(F('scope'), K('MSIL scope')) }],
    // Re-PPVT only: a new round for MSIL too (Counter Measure Verification repeats the vendor's PPVT alone).
    nextRow: { when: AND(eq(F('scope'), K('MSIL scope')), eq(F(NEXT), K('Vendor and MSIL'))) }
  },
  // Each round: the PIC's requirement and countermeasure dates, in cards of its own after the MSIL PPVT.
  {
    ...base, key: 'msil_requirement', label: 'Re-PPVT/ Countermeasure Verification/ OK As it Is', type: 'table', enteredBy: 'PIC', visibleToVendor: true,
    section: 'Verification cycles', groupTitles: { first: 'Requirement', next: 'Requirement' },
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
            { when: AND(filled(F('scope')), eq(F('@vendor_ppvt.overall_status'), K('OK')), OR(ne(F('scope'), K('MSIL scope')), eq(F('@msil_ppvt.overall_status'), K('OK')), blank(F('@msil_ppvt._exists')))), value: val('Yes') }
          ],
          else: val('')
        }
      },
      // Mandatory for a round not OK, once the vendor has given its action plans (an MSIL NG goes to the vendor first).
      { key: 'requirement', label: 'Requirement', type: 'dropdown', options: ['Re-PPVT', 'Counter Measure Verification', 'OK As It Is'], enteredBy: 'PIC', hiddenFromVendor: true, showRule: ASKED, requiredRule: AND(eq(F('round_ok'), K('No')), eq(F('plans_owed'), K(0))) },
      // The vendor's PPVT of the next round is in (measured and submitted; not shown).
      { key: 'next_round_done', label: 'Next round PPVT submitted', type: 'text', enteredBy: 'System', visibleTo: ['System'],
        calc: { rules: [{ when: AND(filled(F('@vendor_ppvt+1.overall_status')), filled(F('@vendor_ppvt+1._sent'))), value: val('Yes') }], else: val('') } },
      // Col Z: the PIC's current status (description), e.g. "Verified and OK"; col AB: where the PPVT NG case stands.
      // Client, Dec 8: asked only once the vendor has filled the next round's PPVT (the round's card is closed by then).
      { key: 'current_status', label: 'Current Status (Description)', type: 'longText', enteredBy: 'PIC', showRule: STATUS_DUE, requiredRule: STATUS_DUE, openInEarlierRows: true },
      { key: 'ng_case_status', label: 'Current Status for PPVT NG case', type: 'dropdown', options: ['Open', 'Closed'], enteredBy: 'PIC', showRule: STATUS_DUE, requiredRule: STATUS_DUE, openInEarlierRows: true },
      // Col AA: the vendor's target date while the case is still Open (pending).
      { key: 'pending_target_date', label: 'Target Date if pending', type: 'date', enteredBy: 'Vendor', showRule: CASE_PENDING, requiredRule: CASE_PENDING },
      // The vendor's capacity / quality action of this round (not shown): its actual date is asked only when there was one.
      { key: 'vendor_cap_action', label: 'Capacity action this round', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [], else: { kind: 'operand', operand: F('@vendor_ppvt.capacity_target_date') } } },
      { key: 'vendor_qual_action', label: 'Quality action this round', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [], else: { kind: 'operand', operand: F('@vendor_ppvt.quality_target_date') } } },
      // The vendor gives the actual date of each countermeasure once the PIC asks for Re-PPVT / Counter Measure Verification.
      { key: 'capacity_cm_actual_date', label: 'Actual Date of Capacity NG C/M', type: 'date', enteredBy: 'Vendor', showRule: CAP_DATE_OWED, requiredRule: CAP_DATE_OWED },
      { key: 'quality_cm_actual_date', label: 'Actual Date of Quality NG C/M', type: 'date', enteredBy: 'Vendor', showRule: QUAL_DATE_OWED, requiredRule: QUAL_DATE_OWED }
    ],
    maxRows: 1, layout: 'form', logRows: true, lockEarlierRows: true, rowNoun: 'requirement',
    // The PIC's entries reach the vendor only once the PIC shares them (submit / send back / close), not while drafting.
    shareOnSubmit: true,
    // An earlier round's card stays open for the vendor until its countermeasure actual dates are in.
    earlierRowsOpenWhile: OR(AND(CAP_DATE_OWED, blank(F('capacity_cm_actual_date'))), AND(QUAL_DATE_OWED, blank(F('quality_cm_actual_date'))), AND(CASE_PENDING, blank(F('pending_target_date')))),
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
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }], where: PLAN_OWED } }
  },
  // NG cases the PIC left Open whose target date the vendor still owes: the form goes back to the vendor for it.
  {
    ...base, key: 'pending_dates_owed', label: 'Pending target dates owed', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'msil_requirement' }], where: AND(CASE_PENDING, blank(F('pending_target_date'))) } }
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
  sendBackWhen: { when: OR(gt(F('plans_owed'), K(0)), gt(F('delay_reasons_owed'), K(0)), gt(F('pending_dates_owed'), K(0))), comment: 'Action needed: give the action plan and target date for the NG found in the MSIL PPVT, the reason for delay of an action not closed by its target date, or the target date of an NG case still open.' },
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
