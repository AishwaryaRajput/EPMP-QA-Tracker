/**
 * Seed data: where each MSIL dashboard page gets its numbers. One list of the tracker fields every activity feeds to its
 * dashboard page(s), in plain words, so the Activity Builder (Dashboard step) and Governance (Dashboard map) can show it.
 *
 * This only DESCRIBES what src/mock/clientDashboardBuilders.ts reads; it does not change a number. A test checks that every
 * field named here exists in the activity's configuration, so the list cannot drift from the code.
 */
import { CLIENT_DASHBOARD_MENU, CLIENT_DASHBOARD_LINKED_PAGES } from './clientDashboardMap'
import type { ClientDashboardPage } from './clientDashboardMap'
import { PAGE_BUILDERS, PAGE_NOTES, SUMMARY_ACTIVITIES } from './clientDashboardBuilders'

/** One tracker field the dashboard reads. `column` = a column of the table field `field`. */
export interface DashboardFeed { field: string; column?: string; use: string }

/** Activity id → the fields its dashboard page(s) read. */
export const DASHBOARD_FEEDS: Record<string, DashboardFeed[]> = {
  'pp-1': [
    { field: 'drawing_applicability', use: 'N = the part is Not Applicable on the page' },
    { field: 'part_classification', use: 'MSIL or Proprietary (also used by every other dashboard for the MSIL / Proprietary filter)' },
    { field: 'final_drawing_availability', use: 'Drawing status; the Final drawing decides' },
    { field: 'spec_drawing_availability', use: 'Drawing status while the Final drawing is not given' },
    { field: 'target_date_msil_drawing', use: 'Planned date for an MSIL part' },
    { field: 'target_date_proprietary_part', use: 'Planned date for a Proprietary part' }
  ],
  'pp-2': [
    { field: 'tech_meeting_status', use: 'Technical meeting needed (Y) → Process + Tech' },
    { field: 'process_meeting', use: 'Process meeting needed (Y) → Process Only / Process + Tech' },
    { field: 'spec_meeting_applicability', use: 'Not applicable / Data update pending' },
    { field: 'spec_meeting_status', use: 'Meeting Approved / Pending / Not Initiated' },
    { field: 'planned_finish_date', use: 'Planned date' },
    { field: 'sap_actual_end_date', use: 'Actual date (from SAP)' },
    { field: 'enovia_actual_end_date', use: 'Actual date (from ENOVIA), when SAP has none' }
  ],
  'pp-3': [
    { field: 'sor_categories', column: 'total', use: 'SOR points raised' },
    { field: 'sor_categories', column: 'agree', use: 'Points agreed (as-is)' },
    { field: 'sor_categories', column: 'not_applicable', use: 'Points not applicable' },
    { field: 'disagreed_points', column: 'classification', use: 'Category of a disagreed point: Alt Control, Cost Up, Denial, Not Feasible' },
    { field: 'disagreed_points', column: 'pic_decision', use: 'A disagreed point is resolved once the PIC accepts it' }
  ],
  'pp-4': [
    { field: 'tier_2_suppliers', column: 'code', use: 'Tier-2 supplier code' },
    { field: 'tier_2_suppliers', column: 'name', use: 'Tier-2 supplier name' },
    { field: 'tier_2_suppliers', column: 'rag', use: 'Class Red / Yellow / Green (the worst class per part is shown)' },
    { field: 'tier_2_suppliers', column: 'others_status', use: 'Class New, when the supplier has no colour' }
  ],
  'pp-6': [
    { field: 'newness_score', use: 'Newness rank (a combined score ranks by its highest number)' },
    { field: 'count_of_mizenboshi_items', use: 'Mizenboshi points in total' },
    { field: 'count_accepted', use: 'Points accepted' },
    { field: 'count_rejected', use: 'Points rejected' },
    { field: 'count_pending', use: 'Points pending' },
    { field: 'mizenboshi_item_status', column: 'accepted', use: 'Accepted points, when the counts above are blank' }
  ],
  'pp-9': [
    { field: 'ot_msil_status', use: 'Non-OT only once MSIL (the PIC) has judged it so' },
    { field: 'ot_status', use: "The vendor's OT / Non-OT" },
    { field: 'ot_planned_date', use: 'Planned OT date' },
    { field: 'actual_ot_date', use: 'Actual OT date' },
    { field: 'ot_check', column: 'actual_date', use: 'Latest actual date, when the field above is blank' },
    { field: 'non_ot_rows', column: 'reason', use: 'Non-OT category' },
    { field: 'ot_delay_reason', column: 'reason', use: 'Reason for an OT delay (no reason counts under Others)' },
    { field: 'deviation_raised', use: 'Deviation raised (Yes / No) for a Non-OT part' },
    { field: 'applicability_of_msil_tool_go_ahead', use: 'OT Go Ahead page: applicable parts' }
  ],
  'pp-11': [
    { field: 'inspection_applicability', use: 'No = not applicable' },
    { field: 'first_inspection', column: 'target_date', use: 'Planned inspection date' },
    { field: 'first_inspection', column: 'msil_status', use: "MSIL's first result; blank = pending" },
    { field: 'first_inspection', column: 'msil_date', use: 'Actual inspection date' },
    { field: 'inspection_status', use: "Latest result: NG while a correction is open, OK once closed OK" },
    { field: 'ng_rows', column: 'cat', use: 'NG reason: Appearance, Dimension, Material, Performance, Regulation' },
    { field: 'ng_rows', column: 'obs', use: 'Concern shown for the open NG point' },
    { field: 'ng_rows', column: 'plan', use: 'Action plan of the open NG point' },
    { field: 'ng_rows', column: 'pt_due', use: 'Target date of the open NG point' },
    { field: 'ng_rows', column: 'pt_status', use: 'A point is closed once its status starts with Closed' },
    { field: 'deviation_raised', use: 'Route: Deviation (Yes) or Correction (No)' },
    { field: 'deviation_approval_status', use: 'Deviation Received once Approved, else Pending' }
  ],
  'pp-16': [
    { field: 'special_part_applicability', use: 'Special part (Y)' },
    { field: 'deviation_list', use: 'Deviation types: lab, inspection, sheet metal, OT (read from the text)' },
    { field: 'deviation_status', use: 'Approved = NG, Rejected = none, else Pending Approval' },
    { field: 'correction_timeline', use: 'Correction date, before / after the model\'s PP end' }
  ],
  'mpp-1': [
    { field: 'otop_msil_status', use: 'Non-OTOP only once MSIL has judged it so' },
    { field: 'otop_status', use: "The vendor's OTOP status (alignment check)" },
    { field: 'otop_planned_end_date', use: 'Planned OTOP end date' },
    { field: 'otop_actual_end_date', use: 'Actual OTOP end date' },
    { field: 'otop_latest_actual', use: 'Latest actual date, when the field above is blank' },
    { field: 'otop_delay_reason', column: 'reason', use: 'Delay reason' },
    { field: 'non_otop_reasons', column: 'due_to_ecn', use: 'ECN case (Y) or Non ECN' },
    { field: 'non_otop_reasons', column: 'breakup', use: 'Tool Not Ready / Process Not Ready' },
    { field: 'non_otop_reasons', column: 'nonotop_reason', use: 'Non-OTOP reason' },
    { field: 'otop_nonotop_reason', use: 'Readiness gap: Tool / Process / both' },
    { field: 'otop_next_target', use: 'Next target date (schedule)' },
    { field: 'deviation_approval_status', use: 'Deviation Approved / Pending / Rejected' }
  ],
  'mpp-5': [
    { field: 'audit_completed_pending', use: 'Audit Completed' },
    { field: 'audit_actual_date', use: 'Audit done on' },
    { field: 'ng_observations', column: 'observation', use: 'One NG observation each' },
    { field: 'ng_observations', column: 'target_date', use: 'Closure target' },
    { field: 'ng_observations', column: 'revised_target_date', use: 'Revised target, when given' },
    { field: 'ng_observations', column: 'pic_closure_decision', use: 'Closed once the PIC accepts the closure' },
    { field: 'ng_observations', column: 'pic_closed_on', use: 'Closed on (the day the PIC decided)' },
    { field: 'ng_observations', column: 'closure_date', use: 'Closed on, when the field above is blank' }
  ],
  'mpp-7': [
    { field: 'homologation_applicable', use: 'Homologation applicable (Y)' },
    { field: 'regulatory_marking_applicable', use: 'Marking applicable (Y)' },
    { field: 'camera_available', use: 'Camera in place (Y) or not (N)' },
    { field: 'camera_status', column: 'considered', use: 'Camera being put in (Yes) counts as available' },
    { field: 'camera_status', column: 'implemented', use: 'Implemented (Yes) = Completed' },
    { field: 'camera_status', column: 'msil_verification', use: 'MSIL verification: Implemented' },
    { field: 'camera_status', column: 'impl_target_date', use: 'Implementation target' },
    { field: 'camera_status', column: 'revised_target_date', use: 'Revised target, when given' },
    { field: 'camera_status', column: 'consider_target_date', use: 'Target to decide, when no other date' },
    { field: 'msil_verification_latest', use: "Latest MSIL verification" }
  ],
  'mpp-12': [
    { field: 'adherence_summary', column: 'sor_total', use: 'SOR points raised' },
    { field: 'adherence_summary', column: 'na_total', use: 'Points not applicable' },
    { field: 'adherence_summary', column: 'agreed_total', use: 'Points agreed' },
    { field: 'adherence_summary', column: 'agreed_impl', use: 'Agreed points implemented' },
    { field: 'adherence_summary', column: 'agreed_under', use: 'Agreed points under implementation' },
    { field: 'disagreed_points', column: 'pp_classification', use: 'Category of a disagreed point' },
    { field: 'disagreed_points', column: 'status', use: 'Implemented / Not implemented (Carry Forward) / In progress' }
  ],
  'sop-15d': [
    { field: 'scope', use: 'MSIL scope or Vendor scope (blank counts as Vendor)' },
    { field: 'vendor_ppvt', column: 'overall_status', use: "Vendor's PPVT result" },
    { field: 'vendor_ppvt', column: 'ppvt_actual_date', use: 'PPVT done on' },
    { field: 'vendor_ppvt', column: 'quality_target_date', use: 'Quality correction target' },
    { field: 'vendor_ppvt', column: 'capacity_target_date', use: 'Capacity correction target' },
    { field: 'msil_ppvt', column: 'overall_status', use: "MSIL's own PPVT result (MSIL scope)" },
    { field: 'msil_requirement', column: 'shown_status', use: "The result as MSIL has it (the page's result)" },
    { field: 'msil_requirement', column: 'requirement', use: 'MSIL requirement: Re-PPVT, Counter Measure Verification, OK As-Is' },
    { field: 'all_ok', use: 'All rounds OK = corrected' },
    { field: 'cycle_status', use: 'Closed = corrected' },
    { field: 'closure_date', use: 'Corrected on' }
  ]
}

/** What a dashboard page shows. */
export type PageKind = 'tracker' | 'summary' | 'sample'

export interface DashboardPageInfo {
  file: string
  code: string
  label: string
  group: string
  kind: PageKind
  /** The activity whose fields fill the page (summary pages: several). */
  activity?: string
  /** Summary pages: the activities that feed it. */
  activities?: string[]
  /** What the page still shows from its own sample data or by a rule MSIL has yet to confirm. */
  notes: string[]
}

const SUMMARY_GROUP = 'Summary Dashboards'
const ALL_GROUPS = [...CLIENT_DASHBOARD_MENU, ...CLIENT_DASHBOARD_LINKED_PAGES]

/** Every dashboard page with where its numbers come from. */
export const DASHBOARD_PAGES: DashboardPageInfo[] = ALL_GROUPS.flatMap((g) =>
  g.pages.map((p: ClientDashboardPage): DashboardPageInfo => {
    const summary = g.group === SUMMARY_GROUP
    const tracker = !summary && !!p.activity && !!PAGE_BUILDERS[p.file]
    return {
      file: p.file,
      code: p.code,
      label: p.label,
      group: g.group,
      kind: summary ? 'summary' : tracker ? 'tracker' : 'sample',
      activity: tracker ? p.activity : undefined,
      activities: summary ? Object.values(SUMMARY_ACTIVITIES) : undefined,
      notes: PAGE_NOTES[p.file] ?? []
    }
  })
)

/** The pages an activity feeds (own page, and the summary pages it appears on). */
export function pagesForActivity(activityId: string): DashboardPageInfo[] {
  return DASHBOARD_PAGES.filter((p) => p.activity === activityId || p.activities?.includes(activityId))
}

export const KIND_LABEL: Record<PageKind, string> = {
  tracker: "Tracker data (computed from the activity's fields)",
  summary: 'Summary of several activities (tracker data for 8, sample for the rest)',
  sample: "The page's own sample data (not linked to an activity yet)"
}
