/**
 * Seed data (client, Dec 17): how each of MSIL's dashboard pages gets its own fields from the tracker's entries — one
 * builder per page, by the activity's field keys. Used by src/features/dashboard/realData.ts (which stays free of
 * activity field keys). Days are counted from today, as the pages do (0 = today, negative = past).
 */
import type { FilteredInstance } from '../engine'
import { APP_TODAY } from '../domain/today'

type Part = Record<string, any>
type Get = (name: string) => any
/** A page's own fields for one part, from the tracker's instance (activity x part x trial). */
export type PageBuilder = (part: Part, inst: FilteredInstance, get: Get) => void

const DAY = 86_400_000
/** Days from today (the pages' scale): 0 = today, negative = past. */
export const daysFromToday = (iso?: string): number | null => (iso ? Math.round((Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`) - Date.parse(`${APP_TODAY}T00:00:00Z`)) / DAY) : null)
const blank = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)
/** The planned window of an instance (none while it waits for its MRD). */
const endOf = (i: FilteredInstance) => (i.dates.status === 'resolved' ? i.dates.end : undefined)
const rows = (v: unknown): Record<string, any>[] => (Array.isArray(v) ? v : [])


/** Part Inspection with Deviation Status (pp-11): first inspection, final result, NG reason, correction / deviation. */
const NG_REASON: Record<string, string> = { Appearance: 'Appearance', Dimension: 'Dimension', Dimensional: 'Dimension', Material: 'Material', Performance: 'Performance', Functional: 'Performance', Regulation: 'Regulation', Regulatory: 'Regulation' }
const partInspection: PageBuilder = (p, inst, get) => {
  const v = inst.entry?.values ?? {}
  const first = rows(v.first_inspection)[0] ?? {}
  const points = rows(v.ng_rows)
  const mrdDays = (get('MODEL_MRD') ?? {})[p.model]
  p.iApp = !inst.notApplicable && v.inspection_applicability !== 'No' && v.inspection_applicability !== 'N'
  const firstDone = !blank(first.msil_status) || !blank(first.vendor_status)
  p.idone = p.iApp && firstDone
  p.planned = daysFromToday(first.target_date ?? v.inspection_target_date ?? endOf(inst))
  p.deadline = daysFromToday(endOf(inst)) ?? (typeof mrdDays === 'number' ? mrdDays : null)
  p.actual = daysFromToday(first.msil_date ?? first.vendor_date)
  const result = String(v.inspection_status ?? first.msil_status ?? first.vendor_status ?? '')
  p.res = p.idone ? (result === 'OK' || result === 'NG' ? result : null) : null
  p.first = p.idone && (first.msil_status ?? first.vendor_status) === 'OK'
  const firstNg = points[0]
  p.reason = firstNg ? NG_REASON[String(firstNg.cat ?? '')] ?? (firstNg.cat ? 'Dimension' : null) : null
  const dev = v.deviation_raised === 'Yes'
  p.route = p.idone && !p.first ? (dev ? 'Deviation' : 'Correction') : null
  p.dev = dev ? (v.deviation_approval_status === 'Approved' ? 'Received' : 'Pending') : null
  const open = points.filter((r) => !/^Closed/.test(String(r.pt_status ?? ''))).at(-1)
  p.concern = p.res === 'NG' && open ? String(open.obs ?? open.cat ?? '') : null
  p.action = p.res === 'NG' && open ? String(open.plan ?? '') || null : null
  p.target = p.res === 'NG' && open ? String(open.pt_due ?? '') || null : null
  p.inspDelayed = p.iApp && !p.idone && (p.deadline ?? 1) < 0
  p.corrDelayed = p.res === 'NG' && p.route === 'Correction' && (p.deadline ?? 1) < 0
  p.istat = !p.iApp ? 'Not applicable' : !p.idone ? 'Pending' : p.res ?? 'Pending'
}

/** Page file → its builder (filled in activity by activity). */
export const PAGE_BUILDERS: Record<string, PageBuilder> = {
  'part-inspection-deviation-status.html': partInspection,
  'part-inspection-deviation-status-mpp.html': partInspection
}

