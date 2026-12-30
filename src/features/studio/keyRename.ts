/**
 * The saved name (key) of a field or column can be set while it is new: not in the published activity, holding no
 * saved values, and not yet used by anything else in the activity. After that it never changes, so saved records and
 * rules stay linked.
 */
import type { ActivityDefinition } from '../../domain'

export const validKey = (k: string) => /^[a-z][a-z0-9_]{0,59}$/.test(k)

/** Why the key cannot be changed now (empty = it can). */
export function keyLockReason(def: ActivityDefinition, published: ActivityDefinition | undefined, hasData: boolean, fieldKey: string, columnKey?: string): string {
  const key = columnKey ?? fieldKey
  if (published) {
    const pf = published.fields.find((f) => f.key === fieldKey)
    if (columnKey ? pf?.columns?.some((c) => c.key === columnKey) : pf) return 'It is in the published activity.'
  }
  if (hasData) return 'Saved records hold values for it.'
  // Used anywhere else in the activity (rules, calculations, other settings)?
  const rest = columnKey
    ? { ...def, fields: def.fields.map((f) => (f.key === fieldKey ? { ...f, columns: (f.columns ?? []).filter((c) => c.key !== columnKey) } : f)) }
    : { ...def, fields: def.fields.filter((f) => f.key !== fieldKey) }
  // Other fields' and columns' own names are left out: tables may share column names (e.g. "vendor_date" in two tables).
  // Only texts that can name a field or column count: not setting names (the activity's “description”) nor kinds,
  // operators, roles or wording (a field of the kind “date” does not use a column saved as “date”).
  const refs = referenceTexts(rest)
  if (refs.has(key) || (columnKey && [...refs].some((r) => r.endsWith(`.${key}`)))) return 'Something else in the activity already uses it.'
  return ''
}

/** Settings whose text values are never a field or column name. */
const NOT_A_NAME = new Set(['type', 'kind', 'op', 'source', 'enteredBy', 'ownerPersona', 'scope', 'role', 'roles', 'label', 'name', 'message', 'title',
  'description', 'hint', 'help', 'placeholder', 'unit', 'rowNoun', 'lockMessage', 'altLabel', 'emptyText', 'note', 'text', 'value', 'fn', 'tone', 'kpiRole', 'allowedOutcomes', 'id'])

function referenceTexts(x: unknown): Set<string> {
  const out = new Set<string>()
  const walk = (v: unknown, prop: string, holder: Record<string, unknown> | null) => {
    if (typeof v === 'string') { if (!NOT_A_NAME.has(prop)) out.add(v); return }
    if (Array.isArray(v)) { for (const y of v) walk(y, prop, holder); return }
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>
      for (const [k, y] of Object.entries(o)) {
        if (k === 'key' && 'label' in o && 'type' in o) continue   // a field's or column's own name
        walk(y, k, o)
      }
    }
  }
  walk(x, '', null)
  return out
}

export function renameKey(def: ActivityDefinition, fieldKey: string, next: string, columnKey?: string): { def: ActivityDefinition; error?: string } {
  if (!validKey(next)) return { def, error: 'Use lower-case letters, digits and _ (starting with a letter).' }
  // A field's name is unique among the fields; a column's within its own table (tables may share column names).
  const taken = columnKey
    ? new Set((def.fields.find((f) => f.key === fieldKey)?.columns ?? []).map((c) => c.key))
    : new Set(def.fields.map((f) => f.key))
  if ((columnKey ?? fieldKey) !== next && taken.has(next)) return { def, error: `“${next}” is already used${columnKey ? ' in this table' : ''}.` }
  return {
    def: {
      ...def,
      fields: def.fields.map((f) => {
        if (f.key !== fieldKey) return f
        if (!columnKey) return { ...f, key: next }
        return { ...f, columns: (f.columns ?? []).map((c) => (c.key === columnKey ? { ...c, key: next } : c)) }
      })
    }
  }
}
