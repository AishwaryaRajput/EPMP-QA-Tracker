/**
 * Activity Builder (client, Dec 22: "how will someone new ever know a hidden field exists and what it does?"):
 * where a field or a table column is used — every other field, column and activity setting that reads it, named in
 * plain words (the setting's own label). Shown on every field row and in the configuration deck, so nothing works
 * unseen.
 */
import type { ActivityDefinition, FieldDefinition } from '../../domain'
import { SCHEMAS, type PropSpec, type SchemaId } from './settings/schema'

export interface Usage {
  /** Where: "Field “Case status”", "Table “First inspection” › column “Target date”", "Activity setting". */
  where: string
  /** Which of its settings reads it: "Calculated as", "Rules (show / hide …)", "Send back when" … */
  setting: string
}

const label = (schema: SchemaId, key: string) => (SCHEMAS[schema] as PropSpec[]).find((p) => p.key === key)?.label ?? key

/** True when `v` (any part of a stored setting) reads the name `k` (a field key or "table.column"). */
function reads(v: unknown, keys: string[]): boolean {
  if (v === null || v === undefined) return false
  if (typeof v === 'string') {
    return keys.some((k) => v === k || v === `@${k}` || v.startsWith(`${k}.`) || v.startsWith(`@${k}.`) || v.includes(`{${k}}`) || v.includes(`[${k}]`) || v.endsWith(`.${k}`) && k.includes('.'))
  }
  if (Array.isArray(v)) return v.some((x) => reads(x, keys))
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>
    if (o.kind === 'field' && typeof o.key === 'string' && keys.includes(o.key)) return true
    return Object.values(o).some((x) => reads(x, keys))
  }
  return false
}

function scan(where: string, schema: SchemaId, obj: Record<string, unknown>, keys: string[], skip: string[], out: Usage[]) {
  for (const [p, v] of Object.entries(obj)) {
    if (skip.includes(p)) continue
    if (reads(v, keys)) out.push({ where, setting: label(schema, p) })
  }
}

/** Every place of the activity that reads field `key` (its own settings left out). */
export function fieldUsages(def: Pick<ActivityDefinition, 'fields'> & Partial<ActivityDefinition>, key: string): Usage[] {
  const out: Usage[] = []
  const keys = [key]
  for (const f of def.fields) {
    if (f.key !== key) scan(`Field “${f.label || f.key}”`, 'field', f as unknown as Record<string, unknown>, keys, ['key', 'label', 'columns', 'options', 'section'], out)
    for (const c of f.columns ?? []) scan(`Table “${f.label || f.key}” › column “${c.label || c.key}”`, 'column', c as unknown as Record<string, unknown>, keys, ['key', 'label', 'options'], out)
  }
  scan('Activity setting', 'activity', def as unknown as Record<string, unknown>, keys, ['fields', 'id', 'name', 'description', 'testScenarios'], out)
  const self = def.fields.find((f) => f.key === key)
  if (self?.showOnDashboard) out.push({ where: 'This activity’s own dashboard', setting: 'ticked “Dashboard” on its row' })
  if (self?.showInPartList) out.push({ where: 'Parts list (My parts)', setting: 'shown as a column' })
  if (self?.showInDrillList) out.push({ where: 'Dashboard part lists', setting: 'shown as a column' })
  if (self?.lateWhen !== undefined) out.push({ where: 'Lessons learnt', setting: `counts the part as late when it is “${self.lateWhen}”` })
  if (self?.isDelayReason) out.push({ where: 'Lessons learnt', setting: 'read as a delay reason' })
  if (self?.insight) out.push({ where: 'Lessons learnt', setting: label('field', 'insight') })
  if (self?.kpiRole) out.push({ where: 'Dashboard numbers', setting: `KPI role: ${self.kpiRole}` })
  return dedupe(out)
}

/** Every place that reads column `col` of table `table`: its own table's other columns and settings, and anywhere as "table.column". */
export function columnUsages(def: Pick<ActivityDefinition, 'fields'> & Partial<ActivityDefinition>, table: string, col: string): Usage[] {
  const out: Usage[] = []
  const t = def.fields.find((f) => f.key === table)
  const dotted = [`${table}.${col}`]
  if (t) {
    for (const c of t.columns ?? []) if (c.key !== col) scan(`Column “${c.label || c.key}” (same table)`, 'column', c as unknown as Record<string, unknown>, [col, ...dotted], ['key', 'label', 'options'], out)
    scan(`Table “${t.label || t.key}” (its own settings)`, 'field', t as unknown as Record<string, unknown>, [col, ...dotted], ['key', 'label', 'columns', 'options', 'section'], out)
  }
  for (const f of def.fields) {
    if (f.key === table) continue
    scan(`Field “${f.label || f.key}”`, 'field', f as unknown as Record<string, unknown>, dotted, ['key', 'label', 'columns', 'options', 'section'], out)
    // A calculation over this table names the column on its own, next to the table.
    if (f.calc && JSON.stringify(f.calc).includes(`"table":"${table}"`) && JSON.stringify(f.calc).includes(`"column":"${col}"`)) out.push({ where: `Field “${f.label || f.key}”`, setting: label('field', 'calc') })
    if (f.countRows?.tableField === table && f.countRows.column === col) out.push({ where: `Field “${f.label || f.key}”`, setting: label('field', 'countRows') })
    if (f.sumRows?.tableField === table && f.sumRows.column === col) out.push({ where: `Field “${f.label || f.key}”`, setting: label('field', 'sumRows') })
    for (const c of f.columns ?? []) scan(`Table “${f.label || f.key}” › column “${c.label || c.key}”`, 'column', c as unknown as Record<string, unknown>, dotted, ['key', 'label', 'options'], out)
  }
  scan('Activity setting', 'activity', def as unknown as Record<string, unknown>, dotted, ['fields', 'id', 'name', 'description', 'testScenarios'], out)
  return dedupe(out)
}

function dedupe(u: Usage[]): Usage[] {
  const seen = new Set<string>()
  return u.filter((x) => { const k = `${x.where}|${x.setting}`; if (seen.has(k)) return false; seen.add(k); return true })
}

/** Why a field is not on the form, in plain words. */
export function hiddenWhy(f: Pick<FieldDefinition, 'source' | 'enteredBy' | 'calc' | 'hiddenFromForm'>, uses: Usage[]): string {
  const src = f.source === 'enovia' ? 'read from ENOVIA' : f.source === 'sap' ? 'read from SAP' : f.source === 'calculated' || f.calc ? 'worked out by the system' : f.enteredBy === 'System' ? 'kept by the system' : 'kept by the system'
  return `Not shown on the form: nobody types it — it is ${src} and used by ${uses.length ? `the ${uses.length} place${uses.length === 1 ? '' : 's'} listed under “Used by”` : 'nothing at present (nothing reads it, so it can be deleted)'}.`
}

/**
 * Dashboards that read a field of an activity: dashboard-maker dashboards reading that activity (any tile, filter,
 * custom column or comparator line naming the field), and MSIL's own pages whose counting reads it (`pageCode` = the
 * page's counting code as text).
 */
export function dashboardUsages(
  activityId: string,
  key: string,
  dashboards: { name: string; activityIds: string[]; json: unknown }[],
  pages: { name: string; activity?: string; code?: string }[],
  feeds: { field: string; column?: string; use: string }[] = [],
  column?: string,
): Usage[] {
  const out: Usage[] = []
  for (const f of feeds) if (f.field === key && (f.column ?? undefined) === column) out.push({ where: 'MSIL dashboard page', setting: f.use })
  if (column) return out
  const pats = [`field:${key}`, `act:${activityId}:field:${key}`, `act:${activityId}:${key}`]
  const hit = (v: unknown): boolean => {
    if (typeof v === 'string') return pats.includes(v) || v === key || v.startsWith(`tbl:${key}`) || v.startsWith(`-tbl:${key}`) || v === `-${key}` || (v.startsWith('whenSet') && v.includes(key))
    if (Array.isArray(v)) return v.some(hit)
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>
      if ((o.kind === 'whenSet' || o.kind === 'field') && o.key === key) return true
      return Object.values(o).some(hit)
    }
    return false
  }
  for (const d of dashboards) {
    if (d.activityIds.length && !d.activityIds.includes(activityId)) continue
    if (hit(d.json)) out.push({ where: `Dashboard “${d.name}”`, setting: 'a tile, filter or custom column' })
  }
  if (!out.some((u) => u.where === 'MSIL dashboard page')) for (const p of pages) if (p.activity === activityId && p.code && new RegExp(`\\b${key}\\b`).test(p.code)) out.push({ where: `MSIL page “${p.name}”`, setting: 'its own counting (original page)' })
  return out
}
