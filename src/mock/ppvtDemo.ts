/**
 * PPVT Confirmation (Pilot / SOP), as configured by the client in the Activity Builder (configuration export of
 * 2 Dec 2026, kept in docs/config-exports/), with readable keys. Only generic, Builder-editable settings are used, so
 * every part of it can be opened and changed in the Builder.
 *
 * Verification cycles, one card each. The Vendor and the PIC fill in parallel:
 *  - Vendor PPVT (Vendor): this model's volume, the other model's volume, Total volume (calculated), capacity observed,
 *    PPVT actual date, Capacity status (calculated: observed < total → NG), Quality status (OK / NG), Overall PPVT status
 *    (calculated: OK / Capacity NG / Quality NG / Both NG); Capacity NG → issue, shortage / day (calculated), c/m
 *    category, action plan, target date; Quality NG → issue, c/m category, action plan, rejection %, target date.
 *  - Scope (PIC): Vendor scope / MSIL scope. MSIL scope → the PIC's own MSIL PPVT (the same measurements), its own cards.
 *  - Re-PPVT / Countermeasure Verification / OK As It Is (each cycle): the PIC's requirement and current status. Vendor
 *    scope: inside the Vendor PPVT cards, and the Vendor gives the actual dates of the capacity / quality countermeasure.
 *    MSIL scope: inside the MSIL PPVT cards (pic only), so a Re-PPVT opens a new MSIL card and no new Vendor card.
 * Next cycle (calculated): Vendor scope + Re-PPVT or Counter Measure Verification → a new cycle for the Vendor (and
 * MSIL); MSIL scope + Re-PPVT → a new cycle for MSIL only; anything else → the cycle ends (case closed).
 * The Vendor never sees the scope, the MSIL PPVT or the PIC's requirement and status.
 */
import type { ActivityDefinition, ConditionNode, FieldDefinition, TableColumn } from '../domain'
import { F, K, OR, eq, ne, oneOf } from '../domain/ruleDsl'

export const PPVT_DEMO_ID = 'sop-15d'

const OK_NG = ['OK', 'NG']
const NEXT = 'next_cycle'
const base = { mandatory: false, source: 'manual' as const, validatedBy: null, showOnDashboard: false }
const formula = (expr: string, decimals = 2): TableColumn['calc'] => ({ rules: [], else: { kind: 'formula', expr, decimals } })
const CAP_NG = oneOf(F('capacity_status'), ['NG'])
const QUAL_NG = oneOf(F('quality_status'), ['NG'])
const CAP_CM = ['1.Additional Facility Installed', '2.Additional Working Hours but not three shift', '3. Additional Shift - "Third SHIFT"', '4.Already working in Three Shift Working', '5. process optimisation', '6. Additional manpower deployed', '7.Vendor efficiency more than 80%', '8. Others']
const QUAL_CM = ['Part Correction', 'Process Correction', 'Both']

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
  { key: 'shortage', label: 'Shortage / Day', type: 'number', enteredBy: 'System', showRule: CAP_NG, calc: formula('{total_volume} - {capacity_observed}') },
  { key: 'capacity_cm_category', label: 'Capacity NG C/M Category', type: 'dropdown', options: CAP_CM, showRule: CAP_NG }
]

const fields: FieldDefinition[] = [
  { ...base, key: 'scope', label: 'Scope', type: 'dropdown', options: ['Vendor scope', 'MSIL scope'], enteredBy: 'PIC', section: 'Setup', showOnDashboard: true, kpiRole: 'category', showInPartList: true },
  // The Vendor's PPVT: one row per cycle; its rows are the cycle cards.
  {
    ...base, key: 'vendor_ppvt', label: 'Vendor PPVT', type: 'table', enteredBy: 'Vendor', visibleToVendor: true, section: 'Verification cycles',
    columns: [
      ...measureCols(),
      { key: 'capacity_action_plan', label: 'Capacity Action Plan', type: 'longText', showRule: CAP_NG, requiredRule: CAP_NG },
      { key: 'capacity_target_date', label: 'Capacity Action Target Date', type: 'date', showRule: CAP_NG, requiredRule: CAP_NG },
      { key: 'quality_issue', label: 'Quality Issue', type: 'longText', showRule: QUAL_NG, requiredRule: QUAL_NG },
      { key: 'quality_cm_category', label: 'Quality NG C/M Category', type: 'dropdown', options: QUAL_CM, showRule: QUAL_NG, requiredRule: QUAL_NG },
      { key: 'quality_action_plan', label: 'Quality Action Plan', type: 'longText', showRule: QUAL_NG, requiredRule: QUAL_NG },
      { key: 'rejection_pct', label: 'Rejection %', type: 'number', showRule: QUAL_NG, requiredRule: QUAL_NG },
      { key: 'quality_target_date', label: 'Quality Action Target Date', type: 'date', showRule: QUAL_NG, requiredRule: QUAL_NG }
    ],
    maxRows: 1, layout: 'form', logRows: true, lockEarlierRows: true, rowNoun: 'PPVT', groupTitles: { first: 'PPVT', next: 'Re-PPVT {n}' },
    nextRow: { when: eq(F(NEXT), K('Vendor and MSIL')), sendBack: 'Next verification cycle: repeat the PPVT and enter the fresh results.' }
  },
  // The PIC's own PPVT (MSIL scope only), in cards of its own. Never shown to the Vendor.
  {
    ...base, key: 'msil_ppvt', label: 'MSIL PPVT', type: 'table', enteredBy: 'PIC', section: 'Verification cycles',
    columns: [
      ...measureCols(),
      { key: 'quality_issue', label: 'Quality Issue', type: 'longText', showRule: QUAL_NG },
      { key: 'quality_cm_category', label: 'Quality NG C/M Category', type: 'dropdown', options: QUAL_CM, showRule: QUAL_NG },
      { key: 'rejection_pct', label: 'Rejection %', type: 'number', showRule: QUAL_NG }
    ],
    maxRows: 1, layout: 'form', logRows: true, lockEarlierRows: true, rowNoun: 'MSIL PPVT', groupTitles: { first: 'MSIL PPVT', next: 'Re-MSIL PPVT {n}' },
    rules: [{ action: 'show', when: eq(F('scope'), K('MSIL scope')) }],
    nextRow: { when: OR(eq(F(NEXT), K('Vendor and MSIL')), eq(F(NEXT), K('MSIL only'))) }
  },
  // Each cycle: the PIC's requirement and status (internal), the Vendor's countermeasure dates (once an action is asked).
  // Vendor scope: inside the Vendor PPVT cycles. MSIL scope: inside the MSIL PPVT cycles (only MSIL repeats there).
  requirementTable('pic_requirement', 'vendor_ppvt', 'Vendor scope', eq(F(NEXT), K('Vendor and MSIL'))),
  requirementTable('msil_requirement', 'msil_ppvt', 'MSIL scope', eq(F(NEXT), K('MSIL only'))),
  // Who gets the next cycle, from the scope and the latest requirement (a formula, editable in the Builder).
  {
    ...base, key: NEXT, label: 'Next cycle', type: 'dropdown', options: ['Vendor and MSIL', 'MSIL only', 'None'], enteredBy: 'System', source: 'calculated',
    section: 'Result', hiddenFromForm: true,
    calc: { rules: [], else: { kind: 'formula', expr: 'IFS(AND({scope} != "MSIL scope", OR({pic_requirement.requirement} = "Re-PPVT", {pic_requirement.requirement} = "Counter Measure Verification")), "Vendor and MSIL", AND({scope} = "MSIL scope", {msil_requirement.requirement} = "Re-PPVT"), "MSIL only", "None")' } }
  },
  {
    ...base, key: 'cycle_status', label: 'Cycle status', type: 'dropdown', options: ['Open', 'Closed'], enteredBy: 'System', source: 'calculated',
    section: 'Result', visibleToVendor: true, showOnDashboard: true, kpiRole: 'status', showInPartList: true,
    calc: { rules: [], else: { kind: 'formula', expr: 'IFS(AND({scope} = "MSIL scope", {msil_requirement.requirement} = ""), "Open", AND({scope} != "MSIL scope", {pic_requirement.requirement} = ""), "Open", {next_cycle} = "None", "Closed", "Open")' } }
  }
]

/** The requirement table of one scope, shown inside the cycles of `host`. */
function requirementTable(key: string, host: string, scope: string, next: ConditionNode): FieldDefinition {
  const msil = scope === 'MSIL scope'
  const notActing: ConditionNode = { op: 'AND', items: [ne(F(`${key}.requirement`), K('Re-PPVT')), ne(F(`${key}.requirement`), K('Counter Measure Verification'))] }
  // Vendor scope: the Vendor gives its countermeasure dates (and sees the table only then). MSIL scope: the PIC's alone.
  const dateBy = msil ? 'PIC' as const : 'Vendor' as const
  return {
    ...base, key, label: 'Re-PPVT/ Countermeasure Verification/ OK As it Is', type: 'table', enteredBy: 'PIC',
    ...(msil ? {} : { alsoEditableBy: ['Vendor' as const], visibleToVendor: true, hiddenFrom: { roles: ['Vendor' as const], when: notActing } }),
    section: 'Verification cycles', showUnderGroupsOf: host, groupOffset: 0,
    rules: [{ action: 'show', when: msil ? eq(F('scope'), K(scope)) : ne(F('scope'), K('MSIL scope')) }],
    columns: [
      { key: 'requirement', label: 'Requirement', type: 'dropdown', options: ['Re-PPVT', 'Counter Measure Verification', 'OK As It Is'], enteredBy: 'PIC', required: true, hiddenFromVendor: true },
      { key: 'current_status', label: 'Current Status', type: 'longText', enteredBy: 'PIC', required: true, hiddenFromVendor: true },
      { key: 'capacity_cm_actual_date', label: 'Actual Date of Capacity NG C/M', type: 'date', enteredBy: dateBy, showRule: acting(), requiredRule: acting() },
      { key: 'quality_cm_actual_date', label: 'Actual Date of Quality NG C/M', type: 'date', enteredBy: dateBy, showRule: acting(), requiredRule: acting() }
    ],
    maxRows: 1, layout: 'form', logRows: true, lockEarlierRows: true, rowNoun: 'requirement',
    nextRow: { when: next }
  }
}

/** The row's requirement asks for an action (Re-PPVT / Counter Measure Verification): the Vendor owes its dates. */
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
  // Approve once the cycles have ended.
  approveWhen: ne(F('cycle_status'), K('Open')),
  flow: {
    steps: [
      { stepIndex: 0, role: 'Vendor', label: 'Vendor Entry', allowedOutcomes: ['Submit'] },
      { stepIndex: 1, role: 'PIC', label: 'PIC Validation', allowedOutcomes: ['Approve', 'Edit', 'Send back', 'Submit'] },
      { stepIndex: 2, role: 'SIC', label: 'Step 3', allowedOutcomes: ['Submit', 'Approve', 'Edit', 'Send back'] }
    ]
  }
}
