/**
 * Extra widgets for an activity's seeded dashboard (client point 186): plan vs actual per month on two date fields.
 * They are ordinary `trend` widgets; the dashboard editor can change their date fields or remove them.
 */
import type { Widget } from '../domain'

export const DASHBOARD_EXTRAS: Record<string, Widget[]> = {
  'pp-9': [{ id: 'widget-plan-actual-pp-9', type: 'trend', title: 'OT plan vs actual (OT planned date vs actual OT date)', grid: { x: 0, y: 30, w: 12, h: 4 }, props: { metric: 'timeline', plannedField: 'ot_planned_date', actualField: 'actual_ot_date' } }],
  'mpp-1': [{ id: 'widget-plan-actual-mpp-1', type: 'trend', title: 'OTOP plan vs actual (planned end vs actual end)', grid: { x: 0, y: 30, w: 12, h: 4 }, props: { metric: 'timeline', plannedField: 'otop_planned_end_date', actualField: 'otop_actual_end_date' } }]
}

/** The dashboard with its activity's extra widgets added (each once). */
export function withDashboardExtras<T extends { activityId: string; widgets: Widget[] }>(d: T): T {
  const extra = (DASHBOARD_EXTRAS[d.activityId] ?? []).filter((w) => !d.widgets.some((x) => x.id === w.id))
  return extra.length ? { ...d, widgets: [...d.widgets, ...extra] } : d
}
