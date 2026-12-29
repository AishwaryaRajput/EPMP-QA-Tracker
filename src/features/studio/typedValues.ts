/** How a value typed into a Studio box is stored, and how a stored value is shown so it types back the same. */

/** Typed text → the value stored: a number stays a number, true / false yes / no, "…" in quotes text, blank nothing. */
export function typedValue(t: string): string | number | boolean | undefined {
  if (t === '') return undefined
  // In quotes: kept as text, e.g. "3" for a choice called 3.
  if (/^".*"$/.test(t) && t.length >= 2) return t.slice(1, -1)
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t)
  if (t === 'true' || t === 'false') return t === 'true'
  return t
}

/** A value as it is typed back: text that would read as a number or yes / no is shown in quotes. */
export const shownValue = (v: unknown) => (v === undefined || v === null ? '' : typeof v === 'string' && v !== '' && typedValue(v) !== v ? `"${v}"` : String(v))
