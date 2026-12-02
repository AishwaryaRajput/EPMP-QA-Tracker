const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/**
 * A stored ISO date (yyyy-mm-dd) as the app shows dates elsewhere: "30 Nov 2026"; a stored timestamp
 * (yyyy-mm-ddThh:mm, UTC) with its local time: "30 Nov 2026, 14:35". Anything else is returned as is.
 */
export function showDate(v: unknown): any {
  if (typeof v !== 'string') return v
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  if (m) return `${parseInt(m[3], 10)} ${MONTHS[parseInt(m[2], 10) - 1]} ${m[1]}`
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) {
    const d = new Date(v.length === 16 ? `${v}:00Z` : v)
    if (!Number.isNaN(d.getTime())) return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  }
  return v
}

/** A cell value as text: a multi-select list joined with commas. */
export const cellText = (v: unknown): string => (Array.isArray(v) ? v.join(', ') : v === undefined || v === null ? '' : String(v))
