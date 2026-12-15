/**
 * SOR Adherence (MPP) — seed configuration only. Everything here is an ordinary Activity Builder setting:
 *  - Adherence summary: categories + Agreed / Disagreed totals pulled from the PP SOR activity (derivedRows 'activity',
 *    column map), the Vendor's split per category, two "A + B = Total" checks on every row.
 *  - Agreed points under implementation: generated from the vendor's count (derivedRows 'count').
 *  - Disagreed points: every disagreed point of the PP SOR pulled with its category, point, reason and PP classification
 *    (derivedRows 'activity'); the vendor marks Implemented / Under implementation / Not implemented (target date and
 *    remark only for Under implementation); the summary's "Disagreed at PP" split counts those statuses per category.
 *    MSIL sees the PP classification and may change it at MPP; the vendor sees neither.
 *  - Conversion snapshot: calculated tiles (CalcValue 'aggregate' / 'percent'), not shown to the Vendor, on dashboards.
 * The engine and screens never name this activity or its fields.
 */
import type { ActivityDefinition, CalcSpec, FieldDefinition, TableColumn } from '../domain'
import { AND, MRD, F, K, eq, gt, ne } from '../domain/ruleDsl'
import { PPVT_DEMO } from './ppvtDemo'

export const SOR_ADHERENCE_ID = 'mpp-12'
const PP_SOR = { activityId: 'pp-3', fieldKey: 'sor_categories' }

const base = { mandatory: false, source: 'manual', validatedBy: 'PIC', showOnDashboard: false } as const
const num = (key: string, label: string, group: string, pulled = false): TableColumn => ({
  key, label, type: 'number', group, ...(pulled ? { enteredBy: 'System' as const } : { required: true })
})
const category: TableColumn = { key: 'sor_category', label: 'SOR category', type: 'text', enteredBy: 'System' }
const point: TableColumn = { key: 'sor_point', label: 'SOR point', type: 'longText', required: true }
const delay: TableColumn = { key: 'delay_reason', label: 'Delay reason', type: 'longText', required: true }
const target: TableColumn = {
  key: 'target_date', label: 'Target date', type: 'date', required: true,
  warn: { when: gt(F('target_date'), MRD), message: 'Target date is after MRD' }
}
const STATUSES = ['Implemented', 'Under implementation', 'Not implemented']
const MPP_CLASSIFICATIONS = ['Ok As Is', 'Ok with Cost Up', 'Alt Control']
const UNDER = eq(F('status'), K('Under implementation'))
/** Disagreed points of this summary row's category with the given status (a summary row counts its own category). */
const statusCount = (status: string): CalcSpec => calc({ kind: 'aggregate', fn: 'count', sources: [{ table: 'disagreed_points' }], where: AND(eq(F('pp_category'), F('sor_category')), eq(F('status'), K(status))) })
const fromCount = (countColumn: string) => ({ from: 'count' as const, fieldKey: 'adherence_summary', countColumn, labelColumn: 'sor_category', targetLabelColumn: 'sor_category' })
const table = (key: string, label: string, columns: TableColumn[], extra: Partial<FieldDefinition> = {}): FieldDefinition => ({
  ...base, key, label, type: 'table', enteredBy: 'Vendor', section: label, mandatory: true, columns, ...extra
})
const calc = (v: CalcSpec['else']): CalcSpec => ({ rules: [], else: v })
const SNAPSHOT = 'Conversion snapshot'
const tile = (key: string, label: string, type: FieldDefinition['type'], c: CalcSpec, extra: Partial<FieldDefinition> = {}): FieldDefinition => ({
  ...base, key, label, type, enteredBy: 'System', source: 'calculated', validatedBy: null, section: SNAPSHOT, visibleToVendor: false,
  calc: c, tile: {}, showOnDashboard: true, ...extra
})

const fields: FieldDefinition[] = [
  table('adherence_summary', 'Adherence summary', [
    category,
    // From the PP SOR: the category's total points and those not applicable (client point 178).
    num('sor_total', 'Total points', 'At PP', true),
    num('na_total', 'Not applicable', 'At PP', true),
    num('agreed_total', 'Total', 'Agreed at PP', true),
    num('agreed_impl', 'Implemented', 'Agreed at PP'),
    num('agreed_under', 'Under impl.', 'Agreed at PP'),
    num('disagreed_total', 'Total', 'Disagreed at PP', true),
    // Counted from the statuses the vendor marks on the disagreed points below.
    { ...num('disagreed_impl', 'Implemented', 'Disagreed at PP', true), calc: statusCount('Implemented') },
    { ...num('disagreed_under', 'Under impl.', 'Disagreed at PP', true), calc: statusCount('Under implementation') },
    { ...num('disagreed_not_impl', 'Not impl.', 'Disagreed at PP', true), calc: statusCount('Not implemented') }
  ], {
    derivedRows: { from: 'activity', ...PP_SOR, columns: { sor_category: 'sor_category_name', sor_total: 'total', na_total: 'not_applicable', agreed_total: 'agree', disagreed_total: 'disagree' } }
  }),
  table('agreed_under_points', 'Agreed points: under implementation', [category, point, delay, target], { derivedRows: fromCount('agreed_under'), rowNoun: 'point' }),
  table('disagreed_points', 'Disagreed points (from PP)', [
    { key: 'pp_category', label: 'SOR category', type: 'text', enteredBy: 'System' },
    { key: 'sor_point', label: 'Disagreed point', type: 'longText', enteredBy: 'System' },
    { key: 'disagree_reason', label: 'Disagree reason', type: 'longText', enteredBy: 'System' },
    { key: 'status', label: 'Status at MPP', type: 'dropdown', options: STATUSES, enteredBy: 'Vendor', required: true },
    { key: 'target_date', label: 'Target date', type: 'date', enteredBy: 'Vendor', showRule: UNDER, requiredRule: UNDER, warn: { when: gt(F('target_date'), MRD), message: 'Target date is after MRD' } },
    { key: 'remark', label: 'Remark', type: 'longText', enteredBy: 'Vendor', showRule: UNDER, requiredRule: UNDER },
    // MSIL only: the PP classification, and the classification at MPP (mandatory for the PIC, client point 179).
    { key: 'pp_classification', label: 'Classification at PP', type: 'text', enteredBy: 'System', hiddenFromVendor: true },
    { key: 'mpp_classification', label: 'Classification at MPP', type: 'dropdown', options: MPP_CLASSIFICATIONS, enteredBy: 'PIC', hiddenFromVendor: true, required: true }
  ], {
    derivedRows: { from: 'activity', activityId: 'pp-3', fieldKey: 'disagreed_points', columns: { _sl: '_sl', pp_category: 'category', sor_point: 'requirement', disagree_reason: 'reason', pp_classification: 'classification' } },
    rowNoun: 'point',
    groupRowsBy: 'pp_category'
  }),
  // Conversion snapshot (not the Vendor's): calculated live; helper totals are planned (hidden) fields.
  tile('converted_points', 'Disagreed → Agreed', 'number',
    calc({ kind: 'aggregate', fn: 'sum', sources: [{ table: 'adherence_summary', column: 'disagreed_impl' }, { table: 'adherence_summary', column: 'disagreed_under' }] }),
    { tile: { secondary: 'conversion_pct', suffix: '%' } }),
  tile('converted_by_classification', 'Converted points by classification', 'text',
    calc({ kind: 'aggregate', fn: 'countBy', sources: [{ table: 'disagreed_points', column: 'pp_classification' }], where: ne(F('status'), K('Not implemented')) }),
    { showOnDashboard: false }),
  tile('points_under_impl', 'Total points under implementation', 'number',
    calc({ kind: 'aggregate', fn: 'sum', sources: [{ table: 'adherence_summary', column: 'agreed_under' }, { table: 'adherence_summary', column: 'disagreed_under' }] })),
  tile('points_after_mrd', 'Points with target date after MRD', 'number',
    calc({ kind: 'aggregate', fn: 'count', sources: [{ table: 'agreed_under_points' }, { table: 'disagreed_points' }], where: gt(F('target_date'), MRD) })),
  tile('disagreed_total_all', 'Disagreed total', 'number',
    calc({ kind: 'aggregate', fn: 'sum', sources: [{ table: 'adherence_summary', column: 'disagreed_total' }] }),
    { tile: undefined, hiddenFromForm: true, showOnDashboard: false }),
  tile('conversion_pct', 'Disagreed → Agreed %', 'number',
    calc({ kind: 'percent', part: 'converted_points', total: 'disagreed_total_all', decimals: 0 }),
    { tile: undefined, hiddenFromForm: true, kpiRole: 'percentage' })
]

export const SOR_ADHERENCE: ActivityDefinition = {
  id: SOR_ADHERENCE_ID,
  name: 'SOR Adherence',
  scope: 'Both',
  ownerPersona: 'PIC',
  description: 'SOR Adherence at MPP: the PP SOR points, implemented / under implementation, and their conversion.',
  allowNotApplicable: true,
  // The vendor sees every MSIL reviewer as "MSIL".
  outsideView: { roles: ['Vendor'], reviewersAs: 'MSIL' },
  deviationFlow: ['PIC', 'SIC', 'DPM'],
  published: true,
  // Client #242: the vendor's approved plan dates are the planned dates.
  followVendorPlan: true,
  // Client, Dec 16: starts after OTOP (MPP).
  dependsOn: [{ activityId: 'mpp-1', type: 'FS', lagDays: 0, trials: ['MPP'] }],
  fields,
  validationRules: [
    { id: 'sora-agreed', scope: { tableField: 'adherence_summary' }, left: ['agreed_impl', 'agreed_under'], op: '=', right: ['agreed_total'], message: 'Agreed: Implemented + Under impl. ({left}) must equal Total ({right})' }
    // Disagreed at PP needs no check: it is counted from the status on each point (required).
  ],
  flow: {
    steps: [
      { stepIndex: 0, role: 'Vendor', label: 'Vendor Entry', allowedOutcomes: ['Submit'] },
      { stepIndex: 1, role: 'PIC', label: 'PIC Validation', allowedOutcomes: ['Approve', 'Edit', 'Send back'] }
    ]
  }
}
/** Activities configured outright (not from the EPMP field sheet), with the milestone they are tracked under. */
export const EXTRA_ACTIVITIES: { def: ActivityDefinition; milestone: string }[] = [{ def: SOR_ADHERENCE, milestone: 'MPP' }, { def: PPVT_DEMO, milestone: 'SOP' }]
