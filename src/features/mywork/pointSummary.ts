import type { ActivityDefinition, ActivityEntry, PartRecord, TemplateRow, ModelRecord } from '../../domain'
import { applyCalcFields, getMilestoneMrd } from '../../engine'

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
export interface PointSummary {
  /** Rows per status value, over every table with a row status (FieldDefinition.rowStatus). */
  counts: { status: string; tone: Tone; n: number; closed: boolean }[]
  onTime: number
  late: number
  /** On time / late per vendor (closed rows only). */
  byVendor: { vendor: string; onTime: number; late: number }[]
}

/**
 * Row statuses across the activities in view (e.g. NG points: overdue, due this week, awaiting MSIL; closed on time
 * or late). Worked out for today, so a date passing turns a point overdue without anyone saving.
 */
export function pointSummary(
  instances: { activity: ActivityDefinition; entry: ActivityEntry | undefined; part: PartRecord; row: TemplateRow; model: ModelRecord | undefined }[],
  today: string
): PointSummary {
  const counts = new Map<string, { tone: Tone; n: number; order: number; closed: boolean }>()
  const vendors = new Map<string, { onTime: number; late: number }>()
  let onTime = 0
  let late = 0
  for (const i of instances) {
    const tables = i.activity.fields.filter((f) => f.type === 'table' && f.rowStatus)
    if (!tables.length || !i.entry || i.entry.notApplicable) continue
    const values = applyCalcFields(i.activity, structuredClone(i.entry.values ?? {}), { mrd: getMilestoneMrd(i.model, i.row.milestoneId), today, part: i.part as unknown as Record<string, any> })
    for (const f of tables) {
      const rs = f.rowStatus!
      const order = f.columns?.find((c) => c.key === rs.column)?.options ?? []
      const rows: Record<string, any>[] = Array.isArray(values[f.key]) ? values[f.key] : []
      // A row carried into a later round (nextRow.carry) counts once, at its latest round.
      const carry = i.activity.fields.find((h) => h.nextRow?.carry?.table === f.key)?.nextRow?.carry
      const superseded = (r: Record<string, any>) => !!carry?.fromColumn && rows.some((x) => x !== r && Number(x?.[carry.fromColumn!]) === Number(r?.[carry.roundColumn]) && carry.keep.every((k) => x?.[k] === r?.[k]))
      for (const r of rows) {
        if (superseded(r)) continue
        const s = r?.[rs.column]
        if (s === undefined || s === null || s === '') continue
        const k = String(s)
        const c = counts.get(k) ?? { tone: rs.tones?.[k] ?? 'neutral', n: 0, order: order.indexOf(k) + 1 || 99, closed: k === rs.onTime || k === rs.late }
        c.n++
        counts.set(k, c)
        if (k === rs.onTime || k === rs.late) {
          const v = vendors.get(i.part.vendorName) ?? { onTime: 0, late: 0 }
          if (k === rs.onTime) { onTime++; v.onTime++ } else { late++; v.late++ }
          vendors.set(i.part.vendorName, v)
        }
      }
    }
  }
  return {
    counts: [...counts.entries()].sort((a, b) => a[1].order - b[1].order).map(([status, c]) => ({ status, tone: c.tone, n: c.n, closed: c.closed })),
    onTime,
    late,
    byVendor: [...vendors.entries()].map(([vendor, v]) => ({ vendor, ...v })).sort((a, b) => a.vendor.localeCompare(b.vendor))
  }
}
