/**
 * Field blocks: a set of fields (a table with the hidden counters and status fields that work it) saved once and
 * inserted into any activity. A block is plain FieldDefinitions; inserting it gives every field a new key so it never
 * clashes with the activity's own fields, and rewrites every reference between the block's fields to the new keys.
 * After insertion the fields are ordinary fields: every column, rule and calculation stays editable in the Builder.
 */
import type { ActivityDefinition, FieldDefinition } from '../domain'

/** The column keys of every table among `fields` (references to them are row-scoped and never renamed). */
function columnKeys(fields: FieldDefinition[]): Set<string> {
  return new Set(fields.flatMap((f) => (f.columns ?? []).map((c) => c.key)))
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Rewrites references to the keys in `map` inside any JSON-able value: an operand key ("old", "@old", "old.column",
 * "old-1.column"), a table / field name in a setting ("old"), and a formula reference ({old}).
 */
export function renameRefs<T>(value: T, map: Record<string, string>): T {
  const olds = Object.keys(map)
  if (!olds.length) return value
  // Longest first, so a key that is the start of a longer one never wins over it.
  const alt = olds.sort((a, b) => b.length - a.length).map(esc).join('|')
  const re = new RegExp(`(["{@])(${alt})(?=["}.]|-\\d)`, 'g')
  return JSON.parse(JSON.stringify(value).replace(re, (_m, pre: string, k: string) => `${pre}${map[k]}`)) as T
}

/** A key prefix not used by any of `fields` (ngp1_, ngp2_, …). */
export function freePrefix(fields: FieldDefinition[], stem: string): string {
  for (let n = 1; ; n++) {
    const p = `${stem}${n}_`
    if (!fields.some((f) => f.key.startsWith(p))) return p
  }
}

/**
 * The block's fields with new keys (`prefix` + old key) and every reference between them rewritten. Throws when a
 * field key of the block is also a column key of one of its tables (the rename could not tell them apart).
 */
export function rekeyBlock(fields: FieldDefinition[], prefix: string): { fields: FieldDefinition[]; map: Record<string, string> } {
  const cols = columnKeys(fields)
  const clash = fields.find((f) => cols.has(f.key))
  if (clash) throw new Error(`Block field "${clash.label}" has the same key as a table column`)
  const map = Object.fromEntries(fields.map((f) => [f.key, `${prefix}${f.key}`]))
  return { fields: renameRefs(structuredClone(fields), map), map }
}

/** The top-level field keys a value refers to (among `known`). */
export function referencedKeys(value: unknown, known: Set<string>): Set<string> {
  const s = JSON.stringify(value)
  const out = new Set<string>()
  for (const k of known) if (new RegExp(`["{@]${esc(k)}(?=["}.]|-\\d)`).test(s)) out.add(k)
  return out
}

/**
 * What "Save as block" saves for the field `rootKey`: the field, every field it refers to, and every hidden or
 * calculated field that refers to one of those (its counters and status fields), repeated until nothing new is found.
 */
export function collectBlock(fields: FieldDefinition[], rootKey: string): FieldDefinition[] {
  const byKey = new Map(fields.map((f) => [f.key, f]))
  const known = new Set(byKey.keys())
  const picked = new Set<string>([rootKey])
  let grew = true
  while (grew) {
    grew = false
    for (const k of [...picked]) {
      for (const r of referencedKeys({ ...byKey.get(k), key: undefined }, known)) if (!picked.has(r)) { picked.add(r); grew = true }
    }
    for (const f of fields) {
      if (picked.has(f.key)) continue
      const helper = f.hiddenFromForm || f.source === 'calculated' || f.enteredBy === 'System'
      if (!helper) continue
      const refs = referencedKeys({ ...f, key: undefined }, known)
      if ([...refs].some((r) => picked.has(r))) { picked.add(f.key); grew = true }
    }
  }
  return fields.filter((f) => picked.has(f.key))
}

/** Activity settings a built-in block may set; each is set only when the activity has none yet. */
export type BlockActivityPatch = Partial<Pick<ActivityDefinition,
  | 'sendBackWhen' | 'approveWhen' | 'approveHint' | 'approveLabel' | 'progressSteps' | 'deviation' | 'outsideView' | 'headline' | 'followVendorPlan'
  | 'delayPopup' | 'deviationFlow' | 'ryg' | 'allowNotApplicable' | 'canReferenceOtherActivities' | 'lockWhen' | 'showSectionTitles' | 'groupReviews'
  | 'cascade' | 'validationRules' | 'parameters' | 'showApplicability' | 'flow'>>

/** The patch without the settings the activity already has (and the names of those kept). */
export function patchIfEmpty(activity: Partial<ActivityDefinition>, patch: BlockActivityPatch): { patch: BlockActivityPatch; kept: string[] } {
  const out: BlockActivityPatch = {}
  const kept: string[] = []
  for (const [k, v] of Object.entries(patch) as [keyof BlockActivityPatch, unknown][]) {
    const cur = activity[k] as unknown
    // Not set yet: absent, off (a yes/no setting), an empty list, or a flow with no steps.
    const empty = cur === undefined || cur === null || cur === false || (Array.isArray(cur) && cur.length === 0) ||
      (k === 'flow' && !((cur as ActivityDefinition['flow'])?.steps?.length))
    if (empty) (out as Record<string, unknown>)[k] = v
    else kept.push(k)
  }
  return { patch: out, kept }
}
