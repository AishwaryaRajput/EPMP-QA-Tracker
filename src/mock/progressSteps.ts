/**
 * Client, Dec 17: each activity's Progress Status is its own work stages (not the part handshake "PIC Release ›
 * Vendor Acknowledge"). "Closed" is added after the last one. A stage is done when its condition holds; besides the
 * form's values a condition may read `_state` (Draft / Submitted / Sent back / Approved) and `_step` (the flow step
 * the form is at, counted from 0; e.g. 3 = with the DPM on a PIC › PIC › SIC › DPM flow).
 * Editable per activity in the Activity Builder (ActivityDefinition.progressSteps).
 */
import type { ActivityDefinition, ConditionNode } from '../domain'
import { AND, F, K, OR, anyRow, eq, filled, ge } from '../domain/ruleDsl'

type Steps = NonNullable<ActivityDefinition['progressSteps']>
const s = (label: string, doneWhen: ConditionNode) => ({ label, doneWhen })
/** A Yes / No field answered No: it stores N (older entries may hold "No"). */
const isNo = (key: string) => OR(eq(F(key), K('N')), eq(F(key), K('No')))
const CLOSED = eq(F('_state'), K('Approved'))
/** With the SIC or later on a PIC › PIC › SIC › DPM flow; with the DPM or later. */
const PAST_PIC = OR(ge(F('_step'), K(2)), CLOSED)
const PAST_SIC = OR(ge(F('_step'), K(3)), CLOSED)
/** The vendor has sent its part (any later state). */
const VENDOR_SENT = OR(eq(F('_state'), K('Submitted')), CLOSED)
const MSIL_APPROVALS = [s('PIC approval', PAST_PIC), s('SIC approval', PAST_SIC), s('DPM approval', CLOSED)]

export const PROGRESS_STEPS: Record<string, Steps> = {
  'pp-1': [
    s('Drawing applicability', filled(F('drawing_applicability'))),
    s('Drawing availability', OR(isNo('drawing_applicability'), AND(filled(F('spec_drawing_availability')), filled(F('final_drawing_availability'))))),
    s('Part classification', OR(isNo('drawing_applicability'), filled(F('part_classification')))),
    ...MSIL_APPROVALS
  ],
  'pp-2': [
    s('Tech meeting', filled(F('tech_meeting_status'))),
    s('Process meeting', filled(F('process_meeting'))),
    s('Spec meeting', eq(F('spec_meeting_status'), K('Approved'))),
    ...MSIL_APPROVALS
  ],
  'pp-3': [
    s('SOR points confirmed by vendor', VENDOR_SENT),
    s('Disagreed points reviewed', CLOSED)
  ],
  'pp-4': [
    s('BOM upload planned', filled(F('planned_bom_upload_date'))),
    s('Tier-2 compilation', VENDOR_SENT),
    s('MSIL check', CLOSED)
  ],
  'pp-5': [s('Tier-2 assessment', OR(ge(F('_step'), K(1)), CLOSED)), ...MSIL_APPROVALS],
  'pp-6': [
    s('Newness assessment', AND(filled(F('newness_score')), filled(F('newness_type')))),
    s('Mizenboshi points', filled(F('count_of_mizenboshi_items'))),
    s('Engineering replies', AND(filled(F('count_of_mizenboshi_items')), eq(F('count_pending'), K(0)))),
    ...MSIL_APPROVALS
  ],
  'pp-9': [
    s('Tool go-ahead', OR(filled(F('msil_tool_go_ahead_date')), isNo('applicability_of_msil_tool_go_ahead'))),
    s('Tool cutting', filled(F('tool_cutting_actual_end_date'))),
    s('Tool assembly', filled(F('tool_assembly_actual_end_date'))),
    s('Tool trial', filled(F('tool_trial_actual_date'))),
    s('OT status', filled(F('ot_status'))),
    s('Non-OT rounds', OR(eq(F('ot_case_status'), K('Closed')), CLOSED))
  ],
  'pp-11': [
    s('Applicability', filled(F('inspection_applicability'))),
    s('First inspection', AND(filled(F('first_inspection.vendor_status')), OR(filled(F('first_inspection.msil_status')), eq(F('first_inspection.vendor_status'), K('NG'))))),
    s('Correcting NG points', OR(eq(F('case_status'), K('Closed')), CLOSED))
  ],
  'pp-16': [s('Parts list', OR(ge(F('_step'), K(1)), CLOSED)), ...MSIL_APPROVALS],
  'mpp-1': [
    s('OTOP dates', filled(F('otop_actual_end_date'))),
    s('OTOP status', filled(F('otop_status'))),
    s('Non-OTOP rounds', OR(eq(F('otop_case_status'), K('Closed')), CLOSED))
  ],
  'mpp-5': [
    s('Audit', filled(F('audit_actual_date'))),
    s('Audit result', filled(F('audit_status'))),
    s('Correcting observations', OR(eq(F('audit_status'), K('OK')), eq(F('audit_case_status'), K('Closed')), CLOSED))
  ],
  'mpp-7': [
    s('Applicability', AND(filled(F('homologation_applicable')), filled(F('regulatory_marking_applicable')))),
    s('Camera', OR(filled(F('camera_available')), isNo('regulatory_marking_applicable'))),
    s('Implementation verified', OR(eq(F('camera_case_status'), K('Closed')), isNo('regulatory_marking_applicable'), CLOSED))
  ],
  'mpp-12': [
    s('Adherence summary', VENDOR_SENT),
    s('Points under implementation', CLOSED)
  ],
  'sop-15d': [
    s('Scope', filled(F('scope'))),
    s('Vendor PPVT', anyRow('vendor_ppvt', filled(F('ppvt_actual_date')))),
    s('Action plans and closure', OR(eq(F('action_status'), K('All closed')), eq(F('all_ok'), K('Yes')), CLOSED)),
    s('Re-PPVT / verification', OR(eq(F('cycle_status'), K('Closed')), CLOSED))
  ]
}
