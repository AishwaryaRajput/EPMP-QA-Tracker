/**
 * Setup coverage: every setting an activity has (also the nested ones: a table's review steps, its round settings, a
 * column's tags …), as one of
 *  - editable: a Studio panel shows it and changes it with its own controls;
 *  - partly:   the Studio changes it, but only as structured text (a few rare settings);
 *  - kept:     the Studio does not change it; it is saved exactly as it is.
 * The settings are read against the shared settings schema (features/builder/settings/schema), which has one entry for
 * every property the engine reads. The Studio never removes a setting it does not edit: every edit copies the activity
 * and changes only what was touched.
 */
import type { ActivityDefinition, FieldDefinition, TableColumn } from '../../domain'
import { SCHEMAS, STATE_KEYS } from '../builder/settings/schema'
import type { Kind, SchemaId } from '../builder/settings/schema'
import { names } from './words'

export type Coverage = 'editable' | 'partly' | 'kept'
export interface CoverageItem { where: string; setting: string; status: Coverage; key: string }

/** Settings the schema edits on another screen, that the Studio edits on one of its own tabs. */
const STUDIO_ELSEWHERE: Partial<Record<SchemaId, string[]>> = {
  activity: ['fields', 'ryg', 'dependsOn', 'timelineTemplate', 'testScenarios', 'studio'],
  field: ['columns']
}
/** Structured-text settings that have their own Studio control. */
const STUDIO_STRUCTURED = new Set(['closureReject', 'timelineTemplate', 'testScenarios', 'studio', 'scope'])
/** Names that identify an object rather than set it (never changed, so not counted). */
const IDENTITY: Partial<Record<SchemaId, string[]>> = { field: ['key'], column: ['key'] }

const present = (v: unknown) => v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0)

function walk(schema: SchemaId, obj: unknown, where: string, out: CoverageItem[], def: ActivityDefinition, nested = true) {
  if (!obj || typeof obj !== 'object') return
  const n = names(def)
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (!present(v) || IDENTITY[schema]?.includes(k) || STATE_KEYS[schema]?.includes(k)) continue
    const spec = SCHEMAS[schema].find((p) => p.key === k)
    if (!spec) { out.push({ where, setting: k, status: 'kept', key: k }); continue }
    if (spec.elsewhere && !STUDIO_ELSEWHERE[schema]?.includes(k)) { out.push({ where, setting: spec.label, status: 'kept', key: k }); continue }
    out.push({ where, setting: spec.label, status: spec.kind.t === 'json' && !STUDIO_STRUCTURED.has(k) ? 'partly' : 'editable', key: k })
    if (!nested) continue
    // Into the nested settings.
    if (schema === 'activity' && k === 'fields') { for (const f of v as FieldDefinition[]) walk('field', f, `Field ${n.field(f.key)}`, out, def); continue }
    if (schema === 'field' && k === 'columns') {
      const f = obj as FieldDefinition
      for (const c of v as TableColumn[]) walk('column', c, `Column ${n.field(f.key)} → ${n.column(f.key, c.key)}`, out, def)
      continue
    }
    walkKind(spec.kind, v, `${where} · ${spec.label}`, out, def)
  }
}
function walkKind(kind: Kind, v: unknown, where: string, out: CoverageItem[], def: ActivityDefinition) {
  if (kind.t === 'obj') walk(kind.schema, v, where, out, def)
  else if (kind.t === 'objs' && Array.isArray(v)) v.forEach((x) => walk(kind.schema, x, where, out, def))
  else if (kind.t === 'union' && v && typeof v === 'object') {
    const s = kind.variants[(v as Record<string, string>)[kind.tag]] as SchemaId | undefined
    if (s) walk(s, v, where, out, def)
  }
}

/** Every setting of the activity with its coverage. */
export function coverage(def: ActivityDefinition): CoverageItem[] {
  const out: CoverageItem[] = []
  walk('activity', def, 'Activity', out, def)
  return out
}

export function coverageSummary(def: ActivityDefinition): Record<Coverage, number> {
  const s: Record<Coverage, number> = { editable: 0, partly: 0, kept: 0 }
  for (const i of coverage(def)) s[i.status]++
  return s
}

const notEditable = (items: CoverageItem[]) => [...new Set(items.filter((i) => i.status !== 'editable').map((i) => i.setting))]
/** A column's settings the Studio keeps (or edits only as text), by name. */
export function keptColumnSettings(c: TableColumn): string[] {
  const out: CoverageItem[] = []
  walk('column', c, 'Column', out, { id: '', name: '', scope: 'Both', ownerPersona: 'PIC', fields: [], flow: { steps: [] } })
  return notEditable(out)
}
/** A field's own settings (not its columns) the Studio keeps (or edits only as text), by name. */
export function keptFieldSettings(f: FieldDefinition): string[] {
  const out: CoverageItem[] = []
  const { columns: _c, ...own } = f
  void _c
  walk('field', own, 'Field', out, { id: '', name: '', scope: 'Both', ownerPersona: 'PIC', fields: [f], flow: { steps: [] } })
  return notEditable(out)
}
