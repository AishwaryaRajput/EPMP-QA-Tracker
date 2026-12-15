/**
 * A new version and the Admin's own changes, together (client, Dec 15).
 *
 * When a new version ships, every shipped activity takes the new version's configuration. What an Admin changed in an
 * activity (Activity Builder, Library, an imported configuration file) is carried over onto it: each change is a
 * setting that differs from the shipped version it was made on (`base`). A change the new version made too, to the
 * same setting, is a clash: the new version wins and the Admin's change is listed in the activity's `mergeNotes`.
 *
 * Settings are addressed by path. Lists of keyed items (fields and columns by `key`, rules and loops by `id`) are
 * matched by that key, so a change to one field is not lost when the new version adds another; other lists count as
 * one setting.
 */
import type { ActivityDefinition } from '../domain'

type Seg = string | { id: string }
/** One setting the Admin changed: its path, its value (absent = removed), the shipped value it was changed from. */
export interface LocalEdit {
  path: Seg[]
  value?: unknown
  present: boolean
  base?: unknown
  basePresent: boolean
  /** A keyed list's order (ids) changed. */
  order?: boolean
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const idProp = (a: unknown[]): 'key' | 'id' | null => {
  if (!a.length) return null
  for (const p of ['key', 'id'] as const) if (a.every((x) => isObj(x) && typeof x[p] === 'string')) return p
  return null
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Settings of `act` that differ from `base` (the shipped version they were made on). */
export function diffEdits(base: unknown, act: unknown, path: Seg[] = []): LocalEdit[] {
  if (same(base, act)) return []
  if (isObj(base) && isObj(act)) {
    const keys = new Set([...Object.keys(base), ...Object.keys(act)])
    return [...keys].flatMap((k) => {
      const b = base[k], a = act[k]
      if (b === undefined && a === undefined) return []
      if (b === undefined || a === undefined) return [{ path: [...path, k], value: a, present: a !== undefined, base: b, basePresent: b !== undefined }]
      return diffEdits(b, a, [...path, k])
    })
  }
  if (Array.isArray(base) && Array.isArray(act)) {
    const p = idProp([...base, ...act])
    if (p) {
      const ids = (xs: unknown[]) => xs.map((x) => (x as Record<string, string>)[p])
      const bIds = ids(base), aIds = ids(act)
      const out: LocalEdit[] = []
      for (const id of new Set([...bIds, ...aIds])) {
        const b = base.find((x) => (x as Record<string, string>)[p] === id)
        const a = act.find((x) => (x as Record<string, string>)[p] === id)
        if (b === undefined || a === undefined) out.push({ path: [...path, { id }], value: a, present: a !== undefined, base: b, basePresent: b !== undefined })
        else out.push(...diffEdits(b, a, [...path, { id }]))
      }
      if (!same(bIds, aIds)) out.push({ path, value: aIds, present: true, base: bIds, basePresent: true, order: true })
      return out
    }
  }
  return [{ path, value: act, present: act !== undefined, base, basePresent: base !== undefined }]
}

function get(root: unknown, path: Seg[]): { found: boolean; value?: unknown } {
  let cur: unknown = root
  for (const s of path) {
    if (typeof s === 'string') {
      if (!isObj(cur) || !(s in cur) || cur[s] === undefined) return { found: false }
      cur = cur[s]
    } else {
      if (!Array.isArray(cur)) return { found: false }
      const p = idProp(cur) ?? 'key'
      const hit = cur.find((x) => isObj(x) && x[p] === s.id)
      if (hit === undefined) return { found: false }
      cur = hit
    }
  }
  return { found: true, value: cur }
}

/** A copy of `root` with the setting at `path` set (or removed); missing parents are made. */
function put(root: unknown, path: Seg[], present: boolean, value: unknown): unknown {
  if (!path.length) return present ? value : undefined
  const [s, ...rest] = path
  if (typeof s === 'string') {
    const o: Record<string, unknown> = isObj(root) ? { ...root } : {}
    const next = put(o[s], rest, present, value)
    if (next === undefined) delete o[s]
    else o[s] = next
    return o
  }
  const arr = Array.isArray(root) ? [...root] : []
  const p = idProp(arr) ?? (isObj(value) && typeof value.id === 'string' && !('key' in value) ? 'id' : 'key')
  const i = arr.findIndex((x) => isObj(x) && x[p] === s.id)
  const next = put(i >= 0 ? arr[i] : undefined, rest, present, value)
  if (next === undefined) { if (i >= 0) arr.splice(i, 1) }
  else if (i >= 0) arr[i] = next
  else arr.push(next)
  return arr
}

/** Plain words for a path, e.g. "Field “Audit actual date” · Label". */
export function describePath(act: unknown, path: Seg[]): string {
  const words: string[] = []
  let cur: unknown = act
  for (const s of path) {
    if (typeof s === 'string') { words.push(s); cur = isObj(cur) ? cur[s] : undefined; continue }
    const hit = Array.isArray(cur) ? cur.find((x) => isObj(x) && (x.key === s.id || x.id === s.id)) : undefined
    const name = isObj(hit) && typeof hit.label === 'string' ? `“${hit.label}”` : `“${s.id}”`
    words[words.length - 1] = `${words[words.length - 1] ?? ''} ${name}`.trim()
    cur = hit
  }
  return words.join(' · ')
}

/**
 * The new version (`next`) with the Admin's changes put back on it. A change whose setting the new version also changed
 * (it no longer holds the `base` the Admin changed it from) is left out: the new version wins; it is listed in `clashes`.
 */
export function applyEdits<T>(next: T, edits: LocalEdit[]): { result: T; clashes: string[] } {
  let out: unknown = next
  const clashes: string[] = []
  for (const e of edits.filter((x) => !x.order)) {
    const cur = get(out, e.path)
    const unchanged = cur.found === e.basePresent && (!cur.found || same(cur.value, e.base))
    if (unchanged) out = put(out, e.path, e.present, e.value)
    else if (!(cur.found === e.present && (!cur.found || same(cur.value, e.value)))) clashes.push(describePath(next, e.path))
  }
  // Orders last: the Admin's order of the items, items only the new version has kept where it put them.
  for (const e of edits.filter((x) => x.order)) {
    const cur = get(out, e.path)
    if (!cur.found || !Array.isArray(cur.value)) continue
    const arr = cur.value as Record<string, unknown>[]
    const p = idProp(arr)
    if (!p) continue
    const wanted = (e.value as string[]).filter((id) => arr.some((x) => x[p] === id))
    const rest = arr.filter((x) => !wanted.includes(x[p] as string))
    const ordered: Record<string, unknown>[] = wanted.map((id) => arr.find((x) => x[p] === id)!)
    // An item only the new version has goes after the item it follows in the new version.
    for (const x of rest) {
      const at = arr.indexOf(x)
      const prev = arr.slice(0, at).reverse().find((y) => ordered.includes(y))
      ordered.splice(prev ? ordered.indexOf(prev) + 1 : 0, 0, x)
    }
    out = put(out, e.path, true, ordered)
  }
  return { result: out as T, clashes }
}

/** Activity settings that are the Admin's state, not configuration a version ships: never compared. */
const OWN_STATE = ['mergeNotes', 'draftId'] as const
const strip = (a: ActivityDefinition) => { const o: Record<string, unknown> = { ...a }; for (const k of OWN_STATE) delete o[k]; return o }

/**
 * On a new version: each shipped activity becomes the new version's, with the Admin's changes carried over (`bases` =
 * the shipped version each was changed on; without one the activity simply takes the new version). Activities the
 * Admin made (not shipped) stay as they are. A clash is noted on the activity (ActivityDefinition.mergeNotes).
 */
export function carryAdminEdits(stored: ActivityDefinition[], seeds: ActivityDefinition[], bases: Record<string, ActivityDefinition>, at: string): ActivityDefinition[] {
  const seedById = new Map(seeds.map((a) => [a.id, a]))
  const out: ActivityDefinition[] = []
  for (const s of seeds) {
    const mine = stored.find((a) => a.id === s.id)
    const base = bases[s.id]
    if (!mine || !base) { out.push(s); continue }
    const edits = diffEdits(strip(base), strip(mine))
    if (!edits.length) { out.push(s); continue }
    const { result, clashes } = applyEdits(s, edits)
    const notes = [...(mine.mergeNotes ?? []), ...(clashes.length ? [{ at, replaced: clashes }] : [])]
    out.push({ ...result, ...(notes.length ? { mergeNotes: notes } : {}) })
  }
  for (const a of stored) if (!seedById.has(a.id)) out.push(a)
  return out
}

/** For saving: the shipped version an activity was changed on, kept only for the activities that differ from it. */
export function editedBases(activities: ActivityDefinition[], bases: Record<string, ActivityDefinition>): Record<string, ActivityDefinition> {
  const out: Record<string, ActivityDefinition> = {}
  for (const a of activities) {
    const b = bases[a.id]
    if (b && !same(strip(b), strip(a))) out[a.id] = b
  }
  return out
}
