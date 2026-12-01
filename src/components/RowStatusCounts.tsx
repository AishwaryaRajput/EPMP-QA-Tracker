import type { FieldDefinition } from '../domain'
import { TONE_CLASS } from './ReviewTable'

/** How many rows are in each status (FieldDefinition.rowStatus), e.g. "Closed on time 1 · Overdue 1", in the order the status options list them. */
export function RoundStatusCounts({ field, rows }: { field: FieldDefinition; rows: Record<string, any>[] }) {
  const rs = field.rowStatus
  if (!rs) return null
  const counts = new Map<string, number>()
  for (const r of rows) {
    const v = r?.[rs.column]
    if (v === undefined || v === null || v === '') continue
    counts.set(String(v), (counts.get(String(v)) ?? 0) + 1)
  }
  if (counts.size === 0) return null
  const order = field.columns?.find((c) => c.key === rs.column)?.options ?? []
  const keys = [...counts.keys()].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
  return (
    <span className="flex flex-wrap items-center gap-1" data-testid="round-status-counts">
      {keys.map((k) => (
        <span key={k} className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${TONE_CLASS[rs.tones?.[k] ?? 'neutral']}`}>{k} {counts.get(k)}</span>
      ))}
    </span>
  )
}
