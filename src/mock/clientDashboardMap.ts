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
