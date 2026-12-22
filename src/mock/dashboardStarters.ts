/**
 * Seed data (client, Dec 22): MSIL's agreed dashboard pages as editable dashboards (Dashboard maker). One per page that
 * the tracker has the activity for, plus the four summary pages at MSIL level. Built from the activity's own fields; the
 * page's original stays one click away. Kept here (seed data) so no activity id or field key is written in UI code.
 */
import type { DashColumn, DashDate, DashFilter, DashTile, KpiExpr, KpiLine, KpiRow, MyDashboard } from '../domain'
import SAMPLE from './comparatorSample.json'
import { CLIENT_DASHBOARD_MENU } from './clientDashboardMap'
import { SUMMARY_ACTIVITIES } from './clientDashboardBuilders'

const trialOf = (group: string) => (group === 'MPP' ? 'MPP' : group === 'Pilot/SOP Trial' ? 'SOP' : 'PP')

interface PageSpec {
  /** The field the page counts parts by (else the column, else the tracker's status). */
  field?: string
  column?: DashColumn
  /** Tabs: one per value of this field (plus "Total parts"). */
  tabField?: { key: string; values: string[]; names?: string[] }
  /** A second field shown split by the first (e.g. case open / closed). */
  second?: string
  actual?: DashDate
}

const is = (dim: string, ...values: string[]): DashFilter => ({ dim, op: 'is', values })

/** Per page file: what it counts by. */
const SPECS: Record<string, PageSpec> = {
  'parts-drawing-confirmation_1.html': {
    // The page's rule (Q2): the Final drawing decides; the Spec drawing only while the Final one is not given.
    column: { id: 'drawing', name: 'Drawing status', else: 'Status Not Updated', rules: [
      { when: [is('applicable', 'N')], label: 'Not Applicable' },
      { when: [is('field:drawing_applicability', 'N')], label: 'Not Applicable' },
      { when: [is('field:final_drawing_availability', 'Available')], label: 'Available' },
      { when: [is('field:final_drawing_availability', 'Not Available')], label: 'Not Available' },
      { when: [is('field:spec_drawing_availability', 'Available')], label: 'Available' },
      { when: [is('field:spec_drawing_availability', 'Not Available')], label: 'Not Available' },
    ] },
    tabField: { key: 'part_classification', values: ['Proprietary', 'MSIL'], names: ['Proprietary Parts', 'MSIL Drawing Parts'] },
    actual: { kind: 'whenSet', key: 'final_drawing_availability', value: 'Available' },
  },
  'spec-meeting-confirmation_1.html': { field: 'spec_meeting_status', second: 'spec_meeting_applicability' },
  'newness-mizenboshi-status.html': { field: 'newness_score', second: 'newness_type' },
  'otop-status.html': { field: 'ot_status', second: 'tool_trial_status' },
  'part-inspection-deviation-status.html': { field: 'inspection_status', second: 'case_status' },
  'part-inspection-deviation-status-mpp.html': { field: 'inspection_status', second: 'case_status' },
  'process-audit.html': { field: 'audit_status', second: 'audit_case_status' },
  'homologation-marking-confirmation.html': { field: 'msil_verification_latest', second: 'camera_case_status' },
  'otop-status-mpp.html': { field: 'otop_msil_status', second: 'otop_case_status' },
  'ppvt-confirmation.html': { field: 'latest_overall', tabField: { key: 'scope', values: ['Vendor scope', 'MSIL scope'] }, second: 'action_status' },
}

const tile = (id: string, t: Omit<DashTile, 'id' | 'tab' | 'filters'> & Partial<Pick<DashTile, 'filters'>>): DashTile => ({ id, tab: 'all', filters: [], ...t })
const PLAN: { planned: DashDate; actual: DashDate } = { planned: { kind: 'planned' }, actual: { kind: 'approved' } }

function pageDashboard(file: string, label: string, activity: string, group: string): MyDashboard {
  const s = SPECS[file] ?? {}
  const main = s.column ? `col:${s.column.id}` : s.field ? `field:${s.field}` : 'status'
  const tabs = [{ id: 'all', name: 'Total parts', filters: [] as DashFilter[] }, ...(s.tabField?.values.map((v, i) => ({ id: `t${i}`, name: s.tabField!.names?.[i] ?? v, filters: [is(`field:${s.tabField!.key}`, v)] })) ?? [])]
  const tiles: DashTile[] = [
    tile('cards', { title: 'Parts', visual: 'cards', measure: 'count', rows: main, size: 4 }),
    tile('dept', { title: 'Department wise', visual: 'stacked', measure: 'count', rows: 'department', cols: main, size: 2 }),
    tile('model', { title: 'Model wise', visual: 'stacked', measure: 'count', rows: 'model', cols: main, size: 2 }),
    tile('pva', { title: 'Planned vs Actual', visual: 'plannedActual', measure: 'count', size: 2, cumulative: true }),
    tile('time', { title: 'On time / late', visual: 'donut', measure: 'count', rows: 'timeliness', size: 2 }),
    ...(s.second ? [tile('second', { title: 'Split', visual: 'matrix', measure: 'count', rows: main, cols: `field:${s.second}`, size: 2 })] : []),
    tile('vendor', { title: 'Vendor wise', visual: 'hbar', measure: 'count', rows: 'vendor', cols: main, size: 2, top: 10, sort: 'value' }),
  ]
  // Every tab shows the same tiles (narrowed to its parts).
  const all = tabs.flatMap((t) => tiles.map((x) => ({ ...x, id: `${t.id}-${x.id}`, tab: t.id })))
  return {
    id: `msil-${file.replace(/\.html$/, '')}`, name: label, owner: 'MSIL', shared: true, activityIds: [activity], trial: trialOf(group),
    slicers: ['model', 'department', 'vendor'], tabs, columns: s.column ? [s.column] : [], tiles: all,
    dates: { planned: { kind: 'planned' }, actual: s.actual ?? { kind: 'approved' } }, basedOn: file, updatedAt: '2026-12-22T00:00:00.000Z',
  }
}

// ── Summary pages and the deviation list: driven by parts and deviations, not by one activity ─────────────────────────

/** The key activities the summary pages read (the same as MSIL's pages: SUMMARY_ACTIVITIES). */
const KEY_ACTIVITIES = Object.values(SUMMARY_ACTIVITIES)
const PART_SLICERS = ['model', 'department', 'part:fuel_type', 'part:model_variant', 'part:part_category']
const approved: DashFilter[] = [is('status', 'Approved')]
const applicable: DashFilter[] = [is('applicable', 'Y')]
const T = (id: string, t: Omit<DashTile, 'id' | 'tab' | 'filters'> & Partial<Pick<DashTile, 'filters' | 'tab'>>): DashTile => ({ id, tab: 'all', filters: [], ...t })

function summary(file: string, name: string, rows: string, rowsLabel: string, opts: { allTrials?: boolean } = {}): MyDashboard {
  const tiles: DashTile[] = [
    T('cards', { title: 'Parts', visual: 'cards', measure: 'count', rows: 'overall', size: 4, source: 'part' }),
    T('ready', { title: 'Readiness % by activity (applicable parts approved)', visual: 'hbar', measure: 'pctWhere', where: approved, rows: 'activity', filters: applicable, size: 2, source: 'partActivity' }),
    T('byRows', { title: `${rowsLabel}: average readiness %`, visual: 'bar', measure: 'avg', field: 'num:readiness', rows, size: 2, source: 'part' }),
    T('status', { title: 'Activity status summary', visual: 'matrix', measure: 'count', rows: 'activity', cols: 'status', size: 2, source: 'partActivity' }),
    T('overall', { title: `${rowsLabel}: parts on track / overdue`, visual: 'stacked', measure: 'count', rows, cols: 'overall', size: 2, source: 'part' }),
    T('newness', { title: 'Parts by fuel type and variant', visual: 'matrix', measure: 'count', rows: 'part:fuel_type', cols: 'part:model_variant', size: 2, source: 'part' }),
    T('esc', { title: 'Escalations: deviations by status', visual: 'cards', measure: 'count', rows: 'devStatus', size: 2, source: 'deviation' }),
    T('risk', { title: 'Risk heat map: overdue activities', visual: 'matrix', measure: 'sum', field: 'num:overdue', rows: 'department', cols: 'model', size: 4, source: 'part' }),
    T('pva', { title: 'Planned vs Actual', visual: 'plannedActual', measure: 'count', size: 2, cumulative: true, source: 'partActivity' }),
    T('parts', { title: 'Part wise readiness', visual: 'table', measure: 'avg', field: 'num:readiness', rows: 'partNo', sort: 'value', size: 2, source: 'part' }),
  ]
  return {
    id: `msil-${file.replace(/\.html$/, '')}`, name, owner: 'MSIL', shared: true, source: 'part', activityIds: opts.allTrials ? [] : KEY_ACTIVITIES, trial: opts.allTrials ? undefined : 'PP',
    slicers: PART_SLICERS, tabs: [{ id: 'all', name: 'All parts', filters: [] }], columns: [], tiles, dates: PLAN, basedOn: file, updatedAt: '2026-12-22T00:00:00.000Z',
  }
}

// ── Model comparison: MSIL's comparator (client, Dec 22 — "Comparator requirement") ──────────────────────────────────

type SampleFile = Record<string, { tabs: Record<string, string>; models: Record<string, Record<string, Record<string, string>>> }>
const SMP = SAMPLE as SampleFile
/** MSIL's sample number: a page's tile by its label (in the named tab, else the first tab that has it). */
function X(page: string, ...labels: string[]): KpiExpr {
  const p = SMP[page]
  const first = p ? Object.values(p.models)[0] : {}
  const refs = labels.map((l) => {
    const [tabLabel, label] = l.includes('::') ? l.split('::') : [undefined, l]
    const tab = Object.keys(first).find((k) => (!tabLabel || p.tabs[k] === tabLabel) && label in (first[k] ?? {}))
    if (!tab) throw new Error(`Comparator sample: ${page} has no "${l}"`)
    return { tab, label }
  })
  return { kind: 'sample', page, refs }
}
const C = (...filters: DashFilter[]): KpiExpr => ({ kind: 'count', filters })
const S = (numbers: string[], ...filters: DashFilter[]): KpiExpr => ({ kind: 'sum', numbers, filters })
const APP = is('applicable', 'Y')
const ratio = (num: KpiExpr, den: KpiExpr, label?: string): KpiLine => ({ label, num, den, show: 'ratio' })
const pct = (num: KpiExpr, den: KpiExpr, label?: string): KpiLine => ({ label, num, den, show: 'percent' })
const val = (num: KpiExpr, label?: string): KpiLine => ({ label, num, show: 'value' })
let kpiN = 0
const K = (group: string, label: string, lines: KpiLine[], o: { activity?: string; trial?: string; page?: string } = {}): KpiRow => ({ id: `k${++kpiN}`, group, label, lines, ...o })
/** The drawing rule of the Parts Drawing page (the same custom column as its own dashboard). */
const DRAWING = SPECS['parts-drawing-confirmation_1.html'].column!

function comparatorRows(): KpiRow[] {
  kpiN = 0
  const PP = 'PP Trial', MPP = 'MPP Trial', PL = 'Pilot Trial'
  const acc = (page: string) => [val(X(page, 'Applicable Parts Count'), 'Total parts'), val(X(page, 'New Parts Accuracy Breakup::100% Accuracy Achieved', 'ECN Parts Accuracy Breakup::100% Accuracy Achieved'), '100%'), val(X(page, 'New Parts Accuracy Breakup::90-99% Accuracy Achieved', 'ECN Parts Accuracy Breakup::90-99% Accuracy Achieved'), '90-99%'), val(X(page, 'New Parts Accuracy Breakup::< 90% Accuracy Achieved', 'ECN Parts Accuracy Breakup::< 90% Accuracy Achieved'), '<90%')]
  const lab = (page: string) => [val(X(page, 'OK'), 'OK'), val(X(page, 'NG'), 'NG'), val(X(page, 'Test Performed'), 'Total')]
  const bcf = (page: string) => [ratio(X(page, 'BCF NG'), X(page, 'Total Applicable Parts'))]
  const hinkai = (page: string) => [val(X(page, 'P Hinkai Raised'), 'P-Hinkai'), val(X(page, 'E Hinkai Raised'), 'E-Hinkai')]
  const camera = (page: string) => [ratio(X(page, 'Camera Available'), X(page, 'Homologation Marking Applicable'))]
  const NG_PI = [ratio(C(is('field:inspection_status', 'NG')), C(APP))]
  return [
    K(PP, 'Parts drawing confirmation in IBOM', [ratio(C(is('col:drawing', 'Available')), C({ dim: 'col:drawing', op: 'isNot', values: ['Not Applicable'] }))], { activity: 'pp-1', trial: 'PP', page: 'parts-drawing-confirmation_1.html' }),
    K(PP, 'Spec meeting confirmation (OE & accessory parts)', [ratio(C(is('field:spec_meeting_status', 'Approved')), C(APP, { dim: 'field:spec_meeting_applicability', op: 'isNot', values: ['Not applicable'] }))], { activity: 'pp-2', trial: 'PP', page: 'spec-meeting-confirmation_1.html' }),
    K(PP, 'SOR sharing and confirmation of SOR points', [pct(S(['tbl:sor_categories:agree']), S(['tbl:sor_categories:agree', 'tbl:sor_categories:disagree']), 'Agreed'), pct(S(['tbl:sor_categories:disagree']), S(['tbl:sor_categories:agree', 'tbl:sor_categories:disagree']), 'Disagreed')], { activity: 'pp-3', trial: 'PP', page: 'sor-status.html' }),
    K(PP, 'Tier 2 compilation (Red and New assessment check)', [val(S(['tbl:tier_2_suppliers:rag=Red|Yellow|Green']), 'Existing'), val(S(['tbl:tier_2_suppliers:rag=Red']), 'R'), val(S(['tbl:tier_2_suppliers:rag=Yellow']), 'Y'), val(S(['tbl:tier_2_suppliers:rag=Green']), 'G'), val(S(['tbl:tier_2_suppliers:others_status=New (Unaudited)']), 'New Tier-2')], { activity: 'pp-4', trial: 'PP', page: 'tier-2-compilation.html' }),
    // The tracker keeps New Tier-2 audits as Done / Not done (no R / Y / G yet).
    K(PP, 'New Tier 2 assessment confirmation', [val(S(['tbl:new_tier_2_vendors']), 'Total'), val(S(['tbl:new_tier_2_vendors:audit_status=Done']), 'Audit done')], { activity: 'pp-5', trial: 'PP', page: 'tier-2-compilation.html' }),
    K(PP, 'Newness confirmation: Mizenboshi and benchmarking', [val(S(['count_of_mizenboshi_items']), 'Total points'), pct(S(['count_accepted']), S(['count_of_mizenboshi_items']), 'Acceptance')], { activity: 'pp-6', trial: 'PP', page: 'newness-mizenboshi-status.html' }),
    K(PP, 'DMU data study status (ECR status)', [val(X('dmu-status.html', 'DMU Applicable Parts'), 'Applicable'), val(X('dmu-status.html', 'Observations'), 'Observations'), pct(X('dmu-status.html', 'Observations Closed'), X('dmu-status.html', 'Observations'), 'Closure')], { page: 'dmu-status.html' }),
    K(PP, 'SES NR status (drawing study + ECR initiation)', [val(X('ses-nr-status.html', 'SES NR Applicable Count'), 'Applicable'), val(X('ses-nr-status.html', 'Points of ECR Raised'), 'Observations'), pct(X('ses-nr-status.html', 'Points of ECR Accepted'), X('ses-nr-status.html', 'Points of ECR Raised'), 'Closure')], { page: 'ses-nr-status.html' }),
    K(PP, 'OT status', [ratio(C(is('field:ot_status', 'Non-OT')), C(APP), 'Non OT')], { activity: 'pp-9', trial: 'PP', page: 'otop-status.html' }),
    K(PP, 'Sheet metal part accuracy status', acc('sheet-metal-parts-accuracy-status.html'), { page: 'sheet-metal-parts-accuracy-status.html' }),
    K(PP, 'Part inspection with deviation status', NG_PI.map((l) => ({ ...l, label: 'NG' })), { activity: 'pp-11', trial: 'PP', page: 'part-inspection-deviation-status.html' }),
    K(PP, 'MIS-P approval & uploading status', [ratio(X('mis-p-approval.html', 'No. of MIS-P Approved'), X('mis-p-approval.html', 'Total Parts'), 'Approved')], { page: 'mis-p-approval.html' }),
    K(PP, 'Lab testing status', lab('lab-testing-status.html'), { page: 'lab-testing-status.html' }),
    K(PP, 'BCF status', bcf('bcf-status.html'), { page: 'bcf-status.html' }),
    K(PP, 'Colour parts check status (spec confirmation as per IBOM)', lab('colour-parts-check-status.html').slice(0, 2), { page: 'colour-parts-check-status.html' }),
    K(PP, 'Parts list with deviations & special parts', [val(S(['count_of_deviations']), 'Deviations')], { activity: 'pp-16', trial: 'PP', page: 'part-list-deviation-special-parts.html' }),

    K(MPP, 'OTOP status', [ratio(C(is('field:otop_msil_status', 'Non-OTOP')), C(APP), 'Non OTOP')], { activity: 'mpp-1', trial: 'MPP', page: 'otop-status-mpp.html' }),
    K(MPP, 'Sheet metal part accuracy status', acc('sheet-metal-parts-accuracy-status-mpp.html'), { page: 'sheet-metal-parts-accuracy-status-mpp.html' }),
    K(MPP, 'Part inspection with deviation status', NG_PI.map((l) => ({ ...l, label: 'NG' })), { activity: 'pp-11', trial: 'MPP', page: 'part-inspection-deviation-status-mpp.html' }),
    K(MPP, 'BCF status', bcf('bcf-status-mpp.html'), { page: 'bcf-status-mpp.html' }),
    K(MPP, 'PP Hinkai trial closure status (QAND & Prodn)', hinkai('hinkai-monitoring-closure-status.html'), { page: 'hinkai-monitoring-closure-status.html' }),
    K(MPP, 'SOR adherence confirmation', [pct(S(['tbl:adherence_summary:agreed_impl', 'tbl:adherence_summary:disagreed_impl']), S(['tbl:adherence_summary:agreed_total', 'tbl:adherence_summary:disagreed_total']), 'Adherence')], { activity: 'mpp-12', trial: 'MPP', page: 'sor-adherence-confirmation.html' }),
    K(MPP, 'Lab testing status', lab('lab-testing-status-mpp.html'), { page: 'lab-testing-status-mpp.html' }),
    K(MPP, 'Process audit status', [val(C(is('field:audit_completed_pending', 'Completed')), 'Audits'), val(S(['audit_obs_count']), 'NG concerns'), pct(S(['audit_obs_count', '-audit_obs_open']), S(['audit_obs_count']), 'Closure')], { activity: 'mpp-5', trial: 'MPP', page: 'process-audit.html' }),
    K(MPP, 'Process capability (applicable parts)', [val(X('process-capability.html', 'Applicable Parts'), 'Applicable')], { page: 'process-capability.html' }),
    K(MPP, 'Homologation marking confirmation', [ratio(C(is('field:camera_available', 'Y')), C(is('field:regulatory_marking_applicable', 'Y')), 'Camera')], { activity: 'mpp-7', trial: 'MPP', page: 'homologation-marking-confirmation.html' }),
    K(MPP, 'Set part status', [ratio(X('set-parts-semi-finished-status.html', 'F Drawing Available'), X('set-parts-semi-finished-status.html', 'Total No. of Set Parts'), 'F-Drawing')], { page: 'set-parts-semi-finished-status.html' }),
    K(MPP, 'Spare kit part status', [val(X('spare-kit-part-status.html', 'Total No. of Spare Kit Parts'), 'Spare kit parts')], { page: 'spare-kit-part-status.html' }),
    K(MPP, 'Parts list with deviations & special parts', [val(X('part-list-deviation-special-parts-mpp.html', 'Total Deviations'), 'Deviations')], { page: 'part-list-deviation-special-parts-mpp.html' }),

    K(PL, 'OTOP status (ECN cases)', [ratio(X('otop-status-ecn-cases.html', 'Non OTOP Parts'), X('otop-status-ecn-cases.html', 'Total Parts'), 'Non OTOP')], { page: 'otop-status-ecn-cases.html' }),
    K(PL, 'Sheet metal part accuracy status', acc('sheet-metal-parts-accuracy-status-sop.html'), { page: 'sheet-metal-parts-accuracy-status-sop.html' }),
    K(PL, 'Part inspection with deviation status (ECN cases)', [ratio(X('part-inspection-deviation-status-sop.html', 'Inspection Summary::Inspection NG'), X('part-inspection-deviation-status-sop.html', 'Total Parts'), 'NG')], { page: 'part-inspection-deviation-status-sop.html' }),
    K(PL, 'MPP trial Hinkai closure status (QAND & Prodn)', hinkai('mpp-trial-hinkai-monitoring-closure.html'), { page: 'mpp-trial-hinkai-monitoring-closure.html' }),
    K(PL, 'BCF status', bcf('bcf-status-sop.html'), { page: 'bcf-status-sop.html' }),
    K(PL, 'PPVT confirmation', [ratio(C(is('field:latest_overall', 'Both NG', 'Quality NG', 'Capacity NG')), C(APP), 'NG')], { activity: 'sop-15d', trial: 'SOP', page: 'ppvt-confirmation.html' }),
    K(PL, 'PPAP file approval status', [ratio(X('ppap-file-approval-status.html', 'PPAP Approved'), X('ppap-file-approval-status.html', 'Total Number of Parts'), 'Approved')], { page: 'ppap-file-approval-status.html' }),
    K(PL, 'Lab testing status', lab('lab-testing-status-sop.html'), { page: 'lab-testing-status-sop.html' }),
    K(PL, 'Homologation status (camera inspection)', camera('homologation-status-sop.html').map((l) => ({ ...l, label: 'Camera' })), { page: 'homologation-status-sop.html' }),
    K(PL, 'List of limit sample (applicable parts)', [ratio(X('list-of-limit-sample.html', 'Approved'), X('list-of-limit-sample.html', 'Applicable Parts'), 'Approved')], { page: 'list-of-limit-sample.html' }),
    K(PL, 'IFM mail initiation and checklist completion', [], { page: 'ifm-mail-initiation-checklist.html' }),
    K(PL, 'Are you ready confirmation for A/AR/F parts', [], { page: 'sop-readiness.html' }),
    K(PL, 'Are you ready mail for all parts', [], { page: 'sop-readiness.html' }),
    K(PL, 'Part updation in Regulatory app', [ratio(X('part-updation-regulatory-app.html', 'Update Done'), X('part-updation-regulatory-app.html', 'Regulatory Marking Applicable Parts'), 'Done')], { page: 'part-updation-regulatory-app.html' }),
    K(PL, 'Part updation in SMIR system', [ratio(X('part-updation-smir-system.html', 'Update Done'), X('part-updation-smir-system.html', 'Applicable Parts'), 'Done')], { page: 'part-updation-smir-system.html' }),
    K(PL, 'Part updation in CPM portal', [ratio(X('part-updation-cpm-system.html', 'Update Done'), X('part-updation-cpm-system.html', 'Applicable Parts'), 'Done')], { page: 'part-updation-cpm-system.html' }),
  ]
}

function modelComparison(file: string, name: string): MyDashboard {
  const rows = comparatorRows()
  const byGroup = (g: string) => rows.filter((r) => r.group === g)
  const tiles: DashTile[] = [
    T('pp', { tab: 'pp', title: 'PP Trial detail', visual: 'comparator', measure: 'count', cols: 'model', kpis: byGroup('PP Trial'), size: 4 }),
    T('mpp', { tab: 'mpp', title: 'MPP Trial detail', visual: 'comparator', measure: 'count', cols: 'model', kpis: byGroup('MPP Trial'), size: 4 }),
    T('pilot', { tab: 'pilot', title: 'Pilot Trial detail', visual: 'comparator', measure: 'count', cols: 'model', kpis: byGroup('Pilot Trial'), size: 4 }),
    T('ready', { tab: 'ready', title: 'Average readiness % by model', visual: 'bar', measure: 'avg', field: 'num:readiness', rows: 'model', size: 2, source: 'part' }),
    T('overdue', { tab: 'ready', title: 'Overdue activities by model', visual: 'bar', measure: 'sum', field: 'num:overdue', rows: 'model', size: 2, source: 'part' }),
    T('track', { tab: 'ready', title: 'Parts on track / overdue by model', visual: 'stacked100', measure: 'count', rows: 'model', cols: 'overall', size: 4, source: 'part' }),
  ]
  return {
    id: `msil-${file.replace(/\.html$/, '')}`, name, owner: 'MSIL', shared: true, source: 'partActivity', activityIds: [],
    slicers: ['model', 'department', 'part:fuel_type'], columns: [DRAWING],
    tabs: [{ id: 'pp', name: 'PP Trial', filters: [] }, { id: 'mpp', name: 'MPP Trial', filters: [] }, { id: 'pilot', name: 'Pilot Trial', filters: [] }, { id: 'ready', name: 'Readiness', filters: [] }],
    tiles, dates: PLAN, basedOn: file, updatedAt: '2026-12-22T00:00:00.000Z',
  }
}

/** Part list with deviation & special parts: every deviation raised (any activity), and the special parts. */
function deviationList(file: string, name: string, special: { activity: string; field: string }): MyDashboard {
  const sp = [is(`field:${special.field}`, 'Y'), { dim: 'activity', op: 'is' as const, values: [special.activity] }]
  const tiles: DashTile[] = [
    T('cards', { title: 'Deviations', visual: 'cards', measure: 'count', rows: 'devStatus', size: 4, source: 'deviation' }),
    T('model', { title: 'Model wise', visual: 'stacked', measure: 'count', rows: 'model', cols: 'devStatus', size: 2, source: 'deviation' }),
    T('dept', { title: 'Department wise', visual: 'stacked', measure: 'count', rows: 'department', cols: 'devStatus', size: 2, source: 'deviation' }),
    T('act', { title: 'Raised in which activity', visual: 'hbar', measure: 'count', rows: 'activity', cols: 'devKind', size: 2, source: 'deviation' }),
    T('list', { title: 'Deviation breakup', visual: 'table', measure: 'count', rows: 'devTitle', sort: 'value', size: 2, source: 'deviation' }),
    T('sp', { tab: 'special', title: 'Special parts', visual: 'cards', measure: 'count', rows: 'model', filters: sp, size: 4, source: 'partActivity' }),
    T('spd', { tab: 'special', title: 'Special parts by department', visual: 'bar', measure: 'count', rows: 'department', filters: sp, size: 2, source: 'partActivity' }),
    T('spv', { tab: 'special', title: 'Special parts by vendor', visual: 'hbar', measure: 'count', rows: 'vendor', filters: sp, size: 2, top: 10, sort: 'value', source: 'partActivity' }),
  ]
  return {
    id: `msil-${file.replace(/\.html$/, '')}`, name, owner: 'MSIL', shared: true, source: 'deviation', activityIds: [], trial: 'PP',
    slicers: ['model', 'department', 'vendor'], tabs: [{ id: 'all', name: 'Deviations', filters: [] }, { id: 'special', name: 'Special parts', filters: [] }],
    columns: [], tiles, dates: PLAN, basedOn: file, updatedAt: '2026-12-22T00:00:00.000Z',
  }
}

const SUMMARY_PAGES: Record<string, (file: string, label: string) => MyDashboard> = {
  'new-product-development-trials.html': (f, l) => {
    const d = summary(f, l, 'model', 'Model wise', { allTrials: true })
    // Every trial: readiness per model and trial.
    d.tiles.splice(1, 0, T('trials', { title: 'Readiness % by model and trial', visual: 'matrix', measure: 'pctWhere', where: approved, rows: 'model', cols: 'milestone', filters: applicable, size: 4, source: 'partActivity' }))
    return d
  },
  'divisional-head-review.html': (f, l) => summary(f, l, 'model', 'Model wise'),
  'department-head-review.html': (f, l) => summary(f, l, 'department', 'Department wise'),
  'model-comparator.html': (f, l) => modelComparison(f, l),
}
/** Pages not about one activity's form: the deviation list (and where its special-part answer is kept). */
const DEVIATION_PAGES: Record<string, { activity: string; field: string }> = {
  'part-list-deviation-special-parts.html': { activity: 'pp-16', field: 'special_part_applicability' },
}

/** MSIL's pages as editable dashboards: the summary pages, and each page whose activity the tracker has. */
export function msilStarterDashboards(activityIds: Set<string>): MyDashboard[] {
  const out: MyDashboard[] = []
  for (const g of CLIENT_DASHBOARD_MENU) for (const p of g.pages) {
    if (SUMMARY_PAGES[p.file]) out.push(SUMMARY_PAGES[p.file](p.file, p.label))
    else if (DEVIATION_PAGES[p.file] && activityIds.has(DEVIATION_PAGES[p.file].activity)) out.push(deviationList(p.file, p.label, DEVIATION_PAGES[p.file]))
    else if (p.activity && activityIds.has(p.activity)) out.push(pageDashboard(p.file, `${p.label}${g.group === 'MPP' ? ' (MPP)' : g.group.startsWith('Pilot') ? ' (Pilot/SOP)' : ''}`, p.activity, g.group))
  }
  return out
}
