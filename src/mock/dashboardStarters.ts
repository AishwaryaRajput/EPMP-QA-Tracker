/**
 * Seed data (client, Dec 22): MSIL's agreed dashboard pages as editable dashboards (Dashboard maker). One per page that
 * the tracker has the activity for, plus the four summary pages at MSIL level. Built from the activity's own fields; the
 * page's original stays one click away. Kept here (seed data) so no activity id or field key is written in UI code.
 */
import type { DashColumn, DashDate, DashFilter, DashTile, MyDashboard } from '../domain'
import { CLIENT_DASHBOARD_MENU } from './clientDashboardMap'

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
  'part-list-deviation-special-parts.html': { field: 'deviation_status' },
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

/** The summary pages, at MSIL level (every activity). */
const SUMMARY_ROWS: Record<string, { rows: string; title: string }> = {
  'new-product-development-trials.html': { rows: 'milestone', title: 'Trial wise' },
  'divisional-head-review.html': { rows: 'model', title: 'Model wise' },
  'department-head-review.html': { rows: 'department', title: 'Department wise' },
  'model-comparator.html': { rows: 'model', title: 'Model comparison' },
}
function summaryDashboard(file: string, label: string): MyDashboard {
  const r = SUMMARY_ROWS[file] ?? { rows: 'department', title: 'Department wise' }
  const tiles: DashTile[] = [
    tile('cards', { title: 'All activities', visual: 'cards', measure: 'count', rows: 'timeliness', size: 4 }),
    tile('act', { title: 'Activity wise: on time / late', visual: 'hbar', measure: 'count', rows: 'activity', cols: 'timeliness', size: 4 }),
    tile('rows', { title: r.title, visual: 'stacked', measure: 'count', rows: r.rows, cols: 'timeliness', size: 2 }),
    tile('done', { title: `${r.title}: % approved`, visual: 'matrix', measure: 'percent', rows: r.rows, cols: 'status', size: 2 }),
    tile('pva', { title: 'Planned vs Actual', visual: 'plannedActual', measure: 'count', size: 4, cumulative: true }),
  ]
  return {
    id: `msil-${file.replace(/\.html$/, '')}`, name: label, owner: 'MSIL', shared: true, activityIds: [], slicers: ['model', 'department', 'activity'],
    tabs: [{ id: 'all', name: 'All parts', filters: [] }], columns: [], tiles, dates: PLAN, basedOn: file, updatedAt: '2026-12-22T00:00:00.000Z',
  }
}

/** MSIL's pages as editable dashboards: the summary pages, and each page whose activity the tracker has. */
export function msilStarterDashboards(activityIds: Set<string>): MyDashboard[] {
  const out: MyDashboard[] = []
  for (const g of CLIENT_DASHBOARD_MENU) for (const p of g.pages) {
    if (g.group === 'Summary Dashboards') out.push(summaryDashboard(p.file, p.label))
    else if (p.activity && activityIds.has(p.activity)) out.push(pageDashboard(p.file, `${p.label}${g.group === 'MPP' ? ' (MPP)' : g.group.startsWith('Pilot') ? ' (Pilot/SOP)' : ''}`, p.activity, g.group))
  }
  return out
}
