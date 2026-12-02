/**
 * PPVT Confirmation (SOP), as configured by the client in the Activity Builder (configuration exports of 2 Dec 2026,
 * kept in docs/config-exports/), with readable keys. Only generic, Builder-editable settings are used, so every part
 * of it can be opened and changed in the Builder.
 *
 * Verification cycles, one card each. The Vendor and the PIC fill in parallel:
 *  - Vendor PPVT (Vendor): this model's volume, the other model's volume, Total volume (calculated), capacity observed,
 *    PPVT actual date, Capacity status (calculated: observed < total → NG), Quality status (OK / NG), Overall PPVT status
 *    (calculated: OK / Capacity NG / Quality NG / Both NG); Capacity NG → issue, shortage / day (calculated), c/m
 *    category, action plan, target date; Quality NG → issue, c/m category, action plan, rejection %, target date.
 *  - Scope (PIC): Vendor scope / MSIL scope. MSIL scope → the PIC's own MSIL PPVT (the same measurements), its own cards.
 *  - Re-PPVT / Countermeasure Verification / OK As It Is (each cycle, the PIC's only): requirement, current status and
 *    the actual dates of the capacity / quality countermeasure. One table for both scopes: inside the MSIL PPVT cards in
 *    MSIL scope, else inside the Vendor PPVT cards (FieldDefinition.showUnderGroupsOfElse).
 *  - Current Status (PIC): a remark for the case as a whole.
 *  - Each capacity / quality action (Vendor): marked Closed with its date; not closed by the target date (or closed
 *    after it) is a delay, and the vendor gives the reason for delay. Such a form goes back to the vendor (sendBackWhen),
 *    and an earlier cycle stays open for the vendor until its actions are closed (earlierRowsOpenWhile).
 * Next cycle (calculated, nothing while the requirement is blank): Vendor scope + Re-PPVT or Counter Measure
 * Verification → a new cycle for the Vendor (and MSIL); MSIL scope + Re-PPVT → a new cycle for MSIL only; anything else
 * → the cycle ends. Cycle status (Open / Closed, not on the form) feeds the part list, dashboards and approval.
 * Flow (client, Dec 2): Vendor entry → PIC validation.
 * The Vendor never sees the scope, the MSIL PPVT or the PIC's requirement and status.
 */
import type { ActivityDefinition, ConditionNode, FieldDefinition, TableColumn } from '../domain'
import { AND, F, K, OR, TODAY, blank, eq, filled, gt, le, ne, oneOf, val } from '../domain/ruleDsl'

export const PPVT_DEMO_ID = 'sop-15d'

const OK_NG = ['OK', 'NG']
const ASKED: ConditionNode = OR(ne(F('all_ok'), K('Yes')), filled(F('requirement')))
const NEXT = 'next_cycle'
const base = { mandatory: false, source: 'manual' as const, validatedBy: null, showOnDashboard: false }
const formula = (expr: string, decimals = 2): TableColumn['calc'] => ({ rules: [], else: { kind: 'formula', expr, decimals } })
const CAP_NG = oneOf(F('capacity_status'), ['NG'])
const QUAL_NG = oneOf(F('quality_status'), ['NG'])
const CAP_CM = ['1.Additional Facility Installed', '2.Additional Working Hours but not three shift', '3. Additional Shift - "Third SHIFT"', '4.Already working in Three Shift Working', '5. process optimisation', '6. Additional manpower deployed', '7.Vendor efficiency more than 80%', '8. Others']
const QUAL_CM = ['Part Correction', 'Process Correction', 'Both']

/**
 * A vendor action against its target date (capacity or quality countermeasure): the vendor marks it Closed with the date
 * it closed; the system shows where it stands (Open / Delayed / Closed on time / Closed late). Not closed by the target
 * date, or closed after it: a delay, and the vendor gives the reason for delay (with a remark).
 */
const ACTION_STATES = ['Open', 'Delayed', 'Closed on time', 'Closed late']
const actionCols = (p: 'capacity' | 'quality', label: string, ng: ConditionNode): TableColumn[] => {
  const target = F(`${p}_target_date`), status = F(`${p}_action_status`), closedOn = F(`${p}_closed_on`)
  const closed = eq(status, K('Closed'))
  const delayed = oneOf(F(`${p}_action_state`), ['Delayed', 'Closed late'])
  return [
    { key: `${p}_action_status`, label: `${label} Action Status`, type: 'dropdown', options: ['Open', 'Closed'], showRule: AND(ng, filled(target)) },
    { key: `${p}_closed_on`, label: `${label} Action Closed On`, type: 'date', showRule: AND(ng, closed), requiredRule: AND(ng, closed) },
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
    { key: `${p}_delay_reason`, label: `${label} Reason for Delay`, type: 'dropdown', optionsFrom: 'delay-reasons', showRule: AND(ng, delayed), requiredRule: AND(ng, delayed) },
    { key: `${p}_delay_remark`, label: `${label} Delay Remark`, type: 'longText', showRule: AND(ng, delayed), requiredRule: AND(ng, delayed) }
  ]
}
/** The row still has a capacity / quality action that is not closed: its cycle stays open for the vendor. */
const ACTION_OPEN = OR(
  AND(CAP_NG, filled(F('capacity_target_date')), ne(F('capacity_action_status'), K('Closed'))),
  AND(QUAL_NG, filled(F('quality_target_date')), ne(F('quality_action_status'), K('Closed')))
)
/** A capacity / quality action given and not closed yet. */
const CAP_OPEN = AND(CAP_NG, filled(F('capacity_target_date')), ne(F('capacity_action_status'), K('Closed')))
const QUAL_OPEN = AND(QUAL_NG, filled(F('quality_target_date')), ne(F('quality_action_status'), K('Closed')))
/** A delayed action whose reason for delay is not given yet. */
const DELAY_REASON_OWED = OR(
  AND(oneOf(F('capacity_action_state'), ['Delayed', 'Closed late']), blank(F('capacity_delay_reason'))),
  AND(oneOf(F('quality_action_state'), ['Delayed', 'Closed late']), blank(F('quality_delay_reason')))
)

/** The measurements, the same for the Vendor and the PIC. */
const measureCols = (): TableColumn[] => [
  { key: 'current_volume', label: 'Current model volume / day', type: 'number', required: true },
  { key: 'other_volume', label: 'Other model volume / day (shared line)', type: 'number' },
  { key: 'total_volume', label: 'Total volume / day', type: 'number', enteredBy: 'System', calc: formula('{current_volume} + {other_volume}', 0) },
  { key: 'capacity_observed', label: 'Capacity observed / day', type: 'number', required: true },
  { key: 'ppvt_actual_date', label: 'PPVT Actual Date', type: 'date', required: true },
  // Blank until the capacity observed is in (not NG before anything is measured).
  { key: 'capacity_status', label: 'Capacity Status', type: 'dropdown', options: ['NG', 'OK'], enteredBy: 'System', calc: formula('IFS({capacity_observed} = "", "", {capacity_observed} < {total_volume}, "NG", "OK")') },
  { key: 'quality_status', label: 'Quality Status', type: 'dropdown', options: OK_NG, required: true },
  // Blank until both statuses are known (not OK before the quality status is given).
  { key: 'overall_status', label: 'Overall PPVT Status', type: 'dropdown', options: ['Both NG', 'Quality NG', 'Capacity NG', 'OK'], enteredBy: 'System',
    calc: formula('IFS(OR({capacity_status} = "", {quality_status} = ""), "", AND({capacity_status} = "NG", {quality_status} = "NG"), "Both NG", AND({capacity_status} = "OK", {quality_status} = "NG"), "Quality NG", AND({capacity_status} = "NG", {quality_status} = "OK"), "Capacity NG", "OK")') },
  { key: 'capacity_issue', label: 'Capacity NG Issue', type: 'longText', showRule: CAP_NG },
  { key: 'shortage', label: 'Shortage / Day', type: 'number', enteredBy: 'System', showRule: CAP_NG, calc: formula('{total_volume} - {capacity_observed}') }
]

const fields: FieldDefinition[] = [
  { ...base, key: 'scope', label: 'Scope', type: 'dropdown', options: ['Vendor scope', 'MSIL scope'], enteredBy: 'PIC', section: 'Setup', showOnDashboard: true, kpiRole: 'category', showInPartList: true },
  // The Vendor's PPVT: one row per cycle; its rows are the cycle cards.
  {
    ...base, key: 'vendor_ppvt', label: 'Vendor PPVT', type: 'table', enteredBy: 'Vendor', visibleToVendor: true, section: 'Verification cycles',
    columns: [
      ...measureCols(),
      // The PIC classifies the countermeasures (the vendor does not see the categories).
      { key: 'capacity_cm_category', label: 'Capacity NG C/M Category', type: 'dropdown', options: CAP_CM, enteredBy: 'PIC', hiddenFromVendor: true, showRule: CAP_NG },
      { key: 'capacity_action_plan', label: 'Capacity Action Plan', type: 'longText', showRule: CAP_NG, requiredRule: CAP_NG },
      { key: 'capacity_target_date', label: 'Capacity Action Target Date', type: 'date', showRule: CAP_NG, requiredRule: CAP_NG },
      ...actionCols('capacity', 'Capacity', CAP_NG),
      { key: 'quality_issue', label: 'Quality Issue', type: 'longText', showRule: QUAL_NG, requiredRule: QUAL_NG },
      { key: 'quality_cm_category', label: 'Quality NG C/M Category', type: 'dropdown', options: QUAL_CM, enteredBy: 'PIC', hiddenFromVendor: true, showRule: QUAL_NG },
      { key: 'quality_action_plan', label: 'Quality Action Plan', type: 'longText', showRule: QUAL_NG, requiredRule: QUAL_NG },
      { key: 'rejection_pct', label: 'Rejection %', type: 'number', showRule: QUAL_NG, requiredRule: QUAL_NG },
      { key: 'quality_target_date', label: 'Quality Action Target Date', type: 'date', showRule: QUAL_NG, requiredRule: QUAL_NG },
      ...actionCols('quality', 'Quality', QUAL_NG)
    ],
    maxRows: 1, layout: 'form', logRows: true, lockEarlierRows: true, rowNoun: 'Vendor PPVT', groupTitles: { first: 'Vendor PPVT', next: 'Re-Vendor PPVT {n}' },
    // An earlier cycle stays open for the vendor while its action is not closed (closure, delay reason); the vendor can
    // close an action whenever it is done, also while the form is with the PIC.
    earlierRowsOpenWhile: ACTION_OPEN,
    alwaysEditable: true,
    // Only once the PIC asked for it (a blank requirement starts nothing).
    nextRow: { when: eq(F(NEXT), K('Vendor and MSIL')), sendBack: 'Next verification cycle: repeat the PPVT and enter the fresh results.' }
  },
  // The PIC's own PPVT (MSIL scope only), in cards of its own. Never shown to the Vendor.
  {
    ...base, key: 'msil_ppvt', label: 'MSIL PPVT', type: 'table', enteredBy: 'PIC', section: 'Verification cycles',
    columns: [
      ...measureCols(),
      { key: 'quality_issue', label: 'Quality Issue', type: 'longText', showRule: QUAL_NG },
      { key: 'rejection_pct', label: 'Rejection %', type: 'number', showRule: QUAL_NG }
    ],
    maxRows: 1, layout: 'form', logRows: true, lockEarlierRows: true, rowNoun: 'MSIL PPVT', groupTitles: { first: 'MSIL PPVT', next: 'Re-MSIL PPVT {n}' },
    rules: [{ action: 'show', when: eq(F('scope'), K('MSIL scope')) }],
    nextRow: { when: OR(eq(F(NEXT), K('Vendor and MSIL')), eq(F(NEXT), K('MSIL only'))) }
  },
  // Each cycle: the PIC's requirement, status and countermeasure dates. In the MSIL PPVT cards (MSIL scope), else in
  // the Vendor PPVT cards (Vendor scope, where the MSIL PPVT is hidden).
  {
    ...base, key: 'msil_requirement', label: 'Re-PPVT/ Countermeasure Verification/ OK As it Is', type: 'table', enteredBy: 'PIC',
    section: 'Verification cycles', showUnderGroupsOf: 'msil_ppvt', showUnderGroupsOfElse: 'vendor_ppvt', groupOffset: 0,
    // Not asked when the cycle's PPVTs are all OK (Vendor PPVT, and the MSIL PPVT in MSIL scope); a requirement already
    // given in an earlier cycle stays shown.
    rules: [{ action: 'show', when: OR(ne(F('all_ok'), K('Yes')), gt(F('requirements_given'), K(0))) }],
    columns: [
      { key: 'requirement', label: 'Requirement', type: 'dropdown', options: ['Re-PPVT', 'Counter Measure Verification', 'OK As It Is'], enteredBy: 'PIC', hiddenFromVendor: true, showRule: ASKED, requiredRule: ASKED },
      { key: 'current_status', label: 'Current Status', type: 'longText', enteredBy: 'PIC', hiddenFromVendor: true, showRule: ASKED, requiredRule: ASKED },
      { key: 'capacity_cm_actual_date', label: 'Actual Date of Capacity NG C/M', type: 'date', enteredBy: 'PIC', showRule: acting(), requiredRule: acting() },
      { key: 'quality_cm_actual_date', label: 'Actual Date of Quality NG C/M', type: 'date', enteredBy: 'PIC', showRule: acting(), requiredRule: acting() }
    ],
    maxRows: 1, layout: 'form', logRows: true, lockEarlierRows: true, rowNoun: 'requirement',
    nextRow: { when: OR(eq(F(NEXT), K('Vendor and MSIL')), eq(F(NEXT), K('MSIL only'))) }
  },
  // The case's current status (PIC), added by the client on Dec 2.
  { ...base, key: 'pic_current_status', label: 'Current Status', type: 'text', enteredBy: 'PIC', section: 'Verification cycles' },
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
  // Delayed actions (any cycle) whose reason for delay the vendor still owes: the form goes back to the vendor for it.
  {
    ...base, key: 'delay_reasons_owed', label: 'Delay reasons owed', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'vendor_ppvt' }], where: DELAY_REASON_OWED } }
  },
  // The latest cycle's PPVTs are all OK (Vendor PPVT, and the MSIL PPVT in MSIL scope): no requirement, the cycles end.
  {
    ...base, key: 'all_ok', label: 'All PPVTs OK', type: 'dropdown', options: ['Yes', 'No'], enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'formula', expr: 'IF(AND({vendor_ppvt.overall_status} = "OK", OR({scope} != "MSIL scope", {msil_ppvt.overall_status} = "OK")), "Yes", "No")' } }
  },
  { ...base, key: 'requirements_given', label: 'Requirements given', type: 'number', enteredBy: 'System', source: 'calculated', section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'msil_requirement' }], where: filled(F('requirement')) } } },
  // Who gets the next cycle, from the scope and the latest requirement (a formula, editable in the Builder).
  {
    ...base, key: NEXT, label: 'Next cycle', type: 'dropdown', options: ['Vendor and MSIL', 'MSIL only', 'None'], enteredBy: 'System', source: 'calculated',
    section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'formula', expr: 'IFS(AND({scope} != "MSIL scope", OR({msil_requirement.requirement} = "Re-PPVT", {msil_requirement.requirement} = "Counter Measure Verification")), "Vendor and MSIL", AND({scope} = "MSIL scope", {msil_requirement.requirement} = "Re-PPVT"), "MSIL only", "None")' } }
  },
  // Open until the PIC's latest requirement ends the cycles (not on the form: part list, dashboards, approval).
  {
    ...base, key: 'cycle_status', label: 'Cycle status', type: 'dropdown', options: ['Open', 'Closed'], enteredBy: 'System', source: 'calculated',
    section: 'Result', hiddenFromForm: true, showOnDashboard: true, kpiRole: 'status', showInPartList: true,
    calc: { rules: [], else: { kind: 'formula', expr: 'IFS(AND({all_ok} = "Yes", {msil_requirement.requirement} = ""), "Closed", {msil_requirement.requirement} = "", "Open", {next_cycle} = "None", "Closed", "Open")' } }
  }
]

/** The row's requirement asks for an action (Re-PPVT / Counter Measure Verification): its countermeasure dates are owed. */
function acting(): ConditionNode { return oneOf(F('requirement'), ['Re-PPVT', 'Counter Measure Verification']) }

export const PPVT_DEMO: ActivityDefinition = {
  id: PPVT_DEMO_ID,
  name: 'PPVT Confirmation',
  scope: 'Both',
  ownerPersona: 'PIC',
  description: 'PPVT in verification cycles: the Vendor\'s PPVT and, for MSIL scope, the PIC\'s MSIL PPVT in parallel; the PIC\'s requirement decides the next cycle.',
  allowNotApplicable: true,
  outsideView: { roles: ['Vendor'], reviewersAs: 'MSIL' },
  deviationFlow: ['PIC', 'SIC', 'DPM'],
  published: true,
  showSectionTitles: true,
  fields,
  // An action past its target date without a reason for delay: back to the vendor (notified) to give it.
  sendBackWhen: { when: gt(F('delay_reasons_owed'), K(0)), comment: 'Capacity / quality action not closed by its target date: mark it closed or give the reason for delay.' },
  // Approve once the cycles have ended.
  approveWhen: ne(F('cycle_status'), K('Open')),
  flow: {
    steps: [
      { stepIndex: 0, role: 'Vendor', label: 'Vendor Entry', allowedOutcomes: ['Submit'] },
      { stepIndex: 1, role: 'PIC', label: 'PIC Validation', allowedOutcomes: ['Approve', 'Send back', 'Submit'] }
    ]
  }
}
