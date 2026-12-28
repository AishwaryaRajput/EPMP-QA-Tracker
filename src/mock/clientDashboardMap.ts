/**
 * Seed data: which client-provided HTML dashboard (public/client-dashboards) each seeded activity shows.
 * Kept with the other seed data so no activity id is written in UI code (see features/dashboard/clientDashboards.ts).
 */
export const CLIENT_DASHBOARD_BY_ACTIVITY: Record<string, string> = {
  // ── PP phase ──
  'pp-1': 'parts-drawing-confirmation_1.html',
  'pp-2': 'spec-meeting-confirmation_1.html',
  'pp-3': 'sor-status.html',
  'pp-4': 'tier-2-compilation.html',
  'pp-5': 'tier-2-compilation.html', // New Tier-2 shares the Tier-2 dashboard (New Tier 2 tab)
  'pp-6': 'newness-mizenboshi-status.html',
  'pp-7': 'dmu-status.html',
  'pp-8': 'ses-nr-status.html',
  'pp-9': 'ot-go-ahead.html',
  'pp-10': 'sheet-metal-parts-accuracy-status.html',
  'pp-11': 'part-inspection-deviation-status.html',
  'pp-12': 'mis-p-approval.html',
  'pp-13': 'lab-testing-status.html',
  'pp-14': 'bcf-status.html',
  'pp-15': 'colour-parts-check-status.html',
  'pp-16': 'part-list-deviation-special-parts.html',

  // ── MPP phase ──
  // (ids follow the current MPP list; SOR Adherence, mpp-12, uses the live configurable dashboard)
  'mpp-1': 'otop-status-mpp.html',
  'mpp-2': 'hinkai-monitoring-closure-status.html',
  'mpp-3': 'sor-adherence-confirmation.html',
  'mpp-4': 'lab-testing-status-mpp.html',
  'mpp-5': 'process-audit.html',
  'mpp-6': 'process-capability.html',
  'mpp-7': 'homologation-marking-confirmation.html',
  'mpp-8': 'set-parts-semi-finished-status.html',
  'mpp-9': 'misp-revision.html',
  'mpp-10': 'spare-kit-part-status.html',
  'mpp-11': 'part-list-deviation-special-parts-mpp.html'
}

/**
 * Client, Dec 17: the Dashboards section is MSIL's dashboard set (all pages), in their own menu order. `activity` names
 * the tracker activity a page shows, where the tracker has it: that page shows the tracker's real data once the
 * activity is configured; the others show the page's own sample data.
 */
export interface ClientDashboardPage { file: string; code: string; label: string; activity?: string }
export const CLIENT_DASHBOARD_MENU: { group: string; pages: ClientDashboardPage[] }[] = [
  { group: 'Summary Dashboards', pages: [
    { file: 'new-product-development-trials.html', code: 'NPD', label: 'New Product Development Trials' },
    { file: 'management-summary.html', code: 'MGS', label: 'Management Summary' },
    { file: 'divisional-head-review.html', code: 'DVR', label: 'Divisional Status' },
    { file: 'department-head-review.html', code: 'DHR', label: 'Department Status' },
    { file: 'model-comparator.html', code: 'CMP', label: 'Model Comparison' }
  ] },
  { group: 'PP Trial Dashboards', pages: [
    { file: 'parts-drawing-confirmation_1.html', code: 'PDC', label: 'Parts Drawing Confirmation', activity: 'pp-1' },
    { file: 'spec-meeting-confirmation_1.html', code: 'SMC', label: 'Spec Meeting Confirmation', activity: 'pp-2' },
    { file: 'sor-status.html', code: 'SOR', label: 'SOR Status', activity: 'pp-3' },
    { file: 'tier-2-compilation.html', code: 'T2', label: 'Tier 2 Compilation', activity: 'pp-4' },
    { file: 'newness-mizenboshi-status.html', code: 'NMZ', label: 'Newness & Mizenboshi', activity: 'pp-6' },
    { file: 'newness-benchmarking.html', code: 'NCB', label: 'Newness Benchmarking' },
    { file: 'dmu-status.html', code: 'DMU', label: 'DMU' },
    { file: 'ses-nr-status.html', code: 'SES', label: 'SES NR' },
    { file: 'otop-status.html', code: 'OT', label: 'OT Status', activity: 'pp-9' },
    { file: 'sheet-metal-parts-accuracy-status.html', code: 'SMA', label: 'Sheet Metal & Parts Accuracy' },
    { file: 'part-inspection-deviation-status.html', code: 'PID', label: 'Part Inspection & Deviation', activity: 'pp-11' },
    { file: 'mis-p-approval.html', code: 'MIS', label: 'MIS-P Approval' },
    { file: 'lab-testing-status.html', code: 'LAB', label: 'Lab Testing Status' },
    { file: 'bcf-status.html', code: 'BCF', label: 'BCF Status' },
    { file: 'colour-parts-check-status.html', code: 'CPC', label: 'Colour Parts Check' },
    { file: 'part-list-deviation-special-parts.html', code: 'PLD', label: 'Part List With Deviation', activity: 'pp-16' }
  ] },
  { group: 'MPP', pages: [
    { file: 'sheet-metal-parts-accuracy-status-mpp.html', code: 'SMA', label: 'Sheet Metal & Parts Accuracy' },
    { file: 'part-inspection-deviation-status-mpp.html', code: 'PID', label: 'Part Inspection & Deviation', activity: 'pp-11' },
    { file: 'bcf-status-mpp.html', code: 'BCF', label: 'BCF Status' },
    { file: 'hinkai-monitoring-closure-status.html', code: 'HNK', label: 'PP Trial Hinkai Monitoring & Closure' },
    { file: 'sor-adherence-confirmation.html', code: 'SAC', label: 'SOR Adherence Confirmation', activity: 'mpp-12' },
    { file: 'lab-testing-status-mpp.html', code: 'LAB', label: 'Lab Testing Status' },
    { file: 'process-audit.html', code: 'PAU', label: 'Process Audit Status', activity: 'mpp-5' },
    { file: 'process-capability.html', code: 'PCP', label: 'Process Capability' },
    { file: 'homologation-marking-confirmation.html', code: 'HMC', label: 'Homologation Marking Confirmation', activity: 'mpp-7' },
    { file: 'set-parts-semi-finished-status.html', code: 'SET', label: 'Set Part Status' },
    { file: 'spare-kit-part-status.html', code: 'SPK', label: 'Spare Kit Part Status' },
    { file: 'misp-revision.html', code: 'MRV', label: 'MISP Revision' },
    { file: 'part-list-deviation-special-parts-mpp.html', code: 'PLD', label: 'Part List With Deviation & Special Parts List' },
    { file: 'otop-status-mpp.html', code: 'OTP', label: 'OTOP Status', activity: 'mpp-1' }
  ] },
  { group: 'Pilot/SOP Trial', pages: [
    { file: 'otop-status-ecn-cases.html', code: 'ECN', label: 'OTOP Status for ECN Cases' },
    { file: 'sheet-metal-parts-accuracy-status-sop.html', code: 'SMA', label: 'Sheet Metal & Parts Accuracy' },
    { file: 'part-inspection-deviation-status-sop.html', code: 'PID', label: 'Part Inspection & Deviation' },
    { file: 'mpp-trial-hinkai-monitoring-closure.html', code: 'HNK', label: 'MPP Trial Hinkai Monitoring & Closure' },
    { file: 'bcf-status-sop.html', code: 'BCF', label: 'BCF Status' },
    { file: 'ppap-file-approval-status.html', code: 'PPAP', label: 'PPAP File Approval Status' },
    { file: 'ppvt-confirmation.html', code: 'PPV', label: 'PPVT Confirmation', activity: 'sop-15d' },
    { file: 'lab-testing-status-sop.html', code: 'LAB', label: 'Lab Testing Status' },
    { file: 'homologation-status-sop.html', code: 'HMS', label: 'Homologation Status' },
    { file: 'list-of-limit-sample.html', code: 'LMS', label: 'List of Limit Sample' },
    { file: 'ifm-mail-initiation-checklist.html', code: 'IFM', label: 'IFM Mail Initiation & Checklist' },
    { file: 'sop-readiness.html', code: 'SOP', label: 'Are You Ready Confirmation' },
    { file: 'part-updation-regulatory-app.html', code: 'REG', label: 'Part Updation in Regulatory App' },
    { file: 'part-updation-smir-system.html', code: 'SMR', label: 'Part Updation in SMIR System' },
    { file: 'part-updation-cpm-system.html', code: 'CPM', label: 'Part Updation in CPM Portal' }
  ] }
]

/** Pages not in MSIL's menu but opened from a link inside a dashboard (their group: the trial they show). */
export const CLIENT_DASHBOARD_LINKED_PAGES: { group: string; pages: ClientDashboardPage[] }[] = [
  // OT Status's first view (its "OT Go Ahead" tab).
  { group: 'PP Trial Dashboards', pages: [{ file: 'ot-go-ahead.html', code: 'OT', label: 'OT Go Ahead', activity: 'pp-9' }] }
]
