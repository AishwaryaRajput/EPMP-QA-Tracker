/**
 * Seed data (client, Dec 22): MSIL's agreed dashboard pages as editable dashboards (Dashboard maker). One per page that
 * the tracker has the activity for, plus the four summary pages at MSIL level. Built from the activity's own fields; the
 * page's original stays one click away. Kept here (seed data) so no activity id or field key is written in UI code.
 */
import type { DashColumn, DashDate, DashFilter, DashTile, MyDashboard } from '../domain'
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

function modelComparison(file: string, name: string): MyDashboard {
  const tiles: DashTile[] = [
    T('cards', { title: 'Models', visual: 'cards', measure: 'count', rows: 'overall', size: 4, source: 'part' }),
    T('ready', { title: 'Average readiness % by model', visual: 'bar', measure: 'avg', field: 'num:readiness', rows: 'model', size: 2, source: 'part' }),
    T('overdue', { title: 'Overdue activities by model', visual: 'bar', measure: 'sum', field: 'num:overdue', rows: 'model', size: 2, source: 'part' }),
    T('grid', { title: 'Readiness % by model and activity', visual: 'matrix', measure: 'pctWhere', where: approved, rows: 'activity', cols: 'model', filters: applicable, size: 4, source: 'partActivity' }),
    T('track', { title: 'Parts on track / overdue by model', visual: 'stacked100', measure: 'count', rows: 'model', cols: 'overall', size: 2, source: 'part' }),
    T('radar', { title: 'Model profile: readiness by department', visual: 'radar', measure: 'avg', field: 'num:readiness', rows: 'department', cols: 'model', size: 2, source: 'part' }),
  ]
  return {
    id: `msil-${file.replace(/\.html$/, '')}`, name, owner: 'MSIL', shared: true, source: 'part', activityIds: KEY_ACTIVITIES, trial: 'PP',
    slicers: ['model', 'department', 'part:fuel_type'], tabs: [{ id: 'all', name: 'All models', filters: [] }], columns: [], tiles, dates: PLAN, basedOn: file, updatedAt: '2026-12-22T00:00:00.000Z',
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
