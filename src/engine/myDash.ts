/**
 * Dashboard maker (client, Dec 22): the numbers of a dashboard any user builds (domain MyDashboard). Pure functions over
 * the tracker's instances (getFilteredData), seen as rows of one of three kinds (DashSource):
 *  - partActivity: one part in one activity (status, RYG, planned vs actual, the activity's fields);
 *  - part:         one part, with every activity's status, timeliness and fields as its columns, and part measures
 *                  (readiness %, activities done / overdue, deviations);
 *  - deviation:    one deviation, raised anywhere (an activity's deviation check, or a raised deviation record).
 * Every kind has the part's own attributes (model, department, vendor, Part Intake columns …). Generic: no activity ids
 * or field keys here.
 */
import type { ActivityDefinition, DashColumn, DashDate, DashFilter, DashMeasure, DashSource, DashTile, FieldDefinition, KpiExpr, KpiRow, MyDashboard, PartRecord } from '../domain'
import { dimensionGroup, instanceValues, NOT_ENTERED, type FilteredInstance } from './index'

export interface DashDim { id: string; label: string; group: string }

/** One row of a tile. */
export interface DashRow {
  id: string
  part: PartRecord
  /** partActivity / deviation: the instance. */
  inst?: FilteredInstance
  /** part: its activities (of the dashboard); others: [inst]. */
  insts: FilteredInstance[]
  dev?: { kind: 'check' | 'record'; status: string; title: string; raisedOn?: string; decidedOn?: string; edoc?: string }
}

/** A part attribute the dashboards can use (Part Intake columns), given by the caller. */
export interface PartAttr { key: string; label: string }

export interface DashCtx {
  dash: Pick<MyDashboard, 'columns' | 'dates'>
  today: string
}

const NONE = { key: NOT_ENTERED, name: 'Not entered' }
const GROUPABLE = ['dropdown', 'yesNo', 'date', 'text', 'multiSelect', 'derived', 'number', 'percent']
const NUMERIC = ['number', 'percent', 'derived']

/** The activities a dashboard reads (all live ones when it names none). */
export function dashActivities(d: Pick<MyDashboard, 'activityIds'>, all: ActivityDefinition[]): ActivityDefinition[] {
  return d.activityIds.length ? all.filter((a) => d.activityIds.includes(a.id)) : all.filter((a) => a.published !== false)
}

/** Every field of those activities (one per key, the first label), the tables' left out. */
export function dashFields(acts: ActivityDefinition[]): FieldDefinition[] {
  const seen = new Map<string, FieldDefinition>()
  for (const a of acts) for (const f of a.fields) if (!seen.has(f.key) && f.label?.trim() && !['table', 'button', 'pivotSummary', 'comparison'].includes(f.type)) seen.set(f.key, f)
  return [...seen.values()]
}

const PART_DIMS: DashDim[] = [
  { id: 'model', label: 'Model', group: 'Part' },
  { id: 'department', label: 'Department', group: 'Part' },
  { id: 'section', label: 'Section', group: 'Part' },
  { id: 'vendor', label: 'Vendor', group: 'Part' },
  { id: 'type', label: 'New Part / ECN', group: 'Part' },
  { id: 'pic', label: 'PIC', group: 'Part' },
  { id: 'partNo', label: 'Part number', group: 'Part' },
]
const PROGRESS_DIMS: DashDim[] = [
  { id: 'status', label: 'Status', group: 'Progress' },
  { id: 'applicable', label: 'Applicable / Not applicable', group: 'Progress' },
  { id: 'ryg', label: 'RYG', group: 'Progress' },
  { id: 'timeliness', label: 'Planned vs actual (on time / late …)', group: 'Progress' },
  { id: 'plannedMonth', label: 'Planned month', group: 'Progress' },
  { id: 'actualMonth', label: 'Actual month', group: 'Progress' },
  { id: 'activity', label: 'Activity', group: 'Progress' },
  { id: 'milestone', label: 'Trial / milestone', group: 'Progress' },
]
const PARTROW_DIMS: DashDim[] = [
  { id: 'overall', label: 'Overall (all done / overdue / on track)', group: 'Progress' },
  { id: 'hasDeviation', label: 'Has an open deviation', group: 'Progress' },
]
const DEV_DIMS: DashDim[] = [
  { id: 'devStatus', label: 'Deviation status', group: 'Deviation' },
  { id: 'devKind', label: 'Deviation kind', group: 'Deviation' },
  { id: 'devTitle', label: 'Deviation', group: 'Deviation' },
  { id: 'devMonth', label: 'Raised month', group: 'Deviation' },
  { id: 'activity', label: 'Activity', group: 'Deviation' },
  { id: 'milestone', label: 'Trial / milestone', group: 'Deviation' },
]

/** What a tile of this kind can group, split or filter by. */
export function dashDims(acts: ActivityDefinition[], columns: DashColumn[] = [], source: DashSource = 'partActivity', partAttrs: PartAttr[] = []): DashDim[] {
  const part = [...PART_DIMS, ...partAttrs.map((a) => ({ id: `part:${a.key}`, label: a.label, group: 'Part' }))]
  const custom = columns.map((c) => ({ id: `col:${c.id}`, label: c.name || 'Custom column', group: 'Custom' }))
  if (source === 'deviation') return [...DEV_DIMS, ...part, ...custom]
  if (source === 'part') {
    const perAct = acts.flatMap((a) => [
      { id: `act:${a.id}:status`, label: `${a.name}: status`, group: 'Activities' },
      { id: `act:${a.id}:timeliness`, label: `${a.name}: on time / late`, group: 'Activities' },
      ...a.fields.filter((f) => GROUPABLE.includes(f.type) && f.label?.trim()).map((f) => ({ id: `act:${a.id}:field:${f.key}`, label: `${a.name}: ${f.label}`, group: 'Activity fields' })),
    ])
    return [...PARTROW_DIMS, ...part, ...perAct, ...custom]
  }
  const one = acts.length === 1
  return [
    ...PROGRESS_DIMS.filter((d) => !(one && d.id === 'activity')),
    ...part,
    ...dashFields(acts).filter((f) => GROUPABLE.includes(f.type)).map((f) => ({ id: `field:${f.key}`, label: f.label, group: 'Fields' })),
    ...custom,
  ]
}

/** The numbers sum / average / min / max can use, for this kind of row. */
export function dashNumbers(acts: ActivityDefinition[], source: DashSource = 'partActivity'): { key: string; label: string }[] {
  if (source === 'deviation') return []
  if (source === 'part') return [
    { key: 'num:readiness', label: 'Readiness % (applicable activities approved)' },
    { key: 'num:done', label: 'Activities approved' },
    { key: 'num:applicable', label: 'Activities applicable' },
    { key: 'num:overdue', label: 'Activities overdue' },
    { key: 'num:deviations', label: 'Open deviations' },
    ...acts.flatMap((a) => a.fields.filter((f) => NUMERIC.includes(f.type) && f.label?.trim()).map((f) => ({ key: `act:${a.id}:${f.key}`, label: `${a.name}: ${f.label}` }))),
  ]
  return [...dashFields(acts).filter((f) => NUMERIC.includes(f.type)).map((f) => ({ key: f.key, label: f.label })), ...tableNumbers(acts)]
}

/** A table's numbers: its rows, and each number column's total (`tbl:<table>` / `tbl:<table>:<col>`). */
export function tableNumbers(acts: ActivityDefinition[]): { key: string; label: string }[] {
  const seen = new Set<string>(), out: { key: string; label: string }[] = []
  for (const a of acts) for (const f of a.fields) {
    if (f.type !== 'table' || seen.has(f.key)) continue
    seen.add(f.key)
    const name = f.label || f.key
    out.push({ key: `tbl:${f.key}`, label: `${name}: number of rows` })
    for (const c of f.columns ?? []) {
      if (c.type === 'number') out.push({ key: `tbl:${f.key}:${c.key}`, label: `${name}: total of ${c.label || c.key}` })
      else if (c.type === 'dropdown' || c.type === 'text') out.push({ key: `tbl:${f.key}:${c.key}`, label: `${name}: rows where ${c.label || c.key} is … (type the value)` })
    }
  }
  return out
}

/** A table number of one part's activity: rows, a column's total, or the rows whose column holds one of the values. */
function tableNumber(inst: FilteredInstance, spec: string): number | undefined {
  const m = spec.match(/^tbl:([^:]+)(?::([^=]+)(?:=(.*))?)?$/)
  if (!m) return undefined
  const rows = instanceValues(inst)[m[1]]
  if (!Array.isArray(rows)) return 0
  const live = rows.filter((r) => r && typeof r === 'object')
  if (!m[2]) return live.length
  if (m[3] !== undefined) { const vals = m[3].split('|'); return live.filter((r) => vals.includes(String(r[m[2]] ?? ''))).length }
  // A number column adds up; any other column counts the rows that have it filled.
  const ns = live.map((r) => r[m[2]]).filter((v) => v !== undefined && v !== null && v !== '')
  return ns.every((v) => num(v) !== undefined) ? ns.reduce((a: number, v) => a + (num(v) ?? 0), 0) : ns.length
}

const month = (iso: string | undefined) => {
  if (!iso || !/^\d{4}-\d{2}/.test(iso)) return { key: NOT_ENTERED, name: 'No date' }
  const key = iso.slice(0, 7)
  const d = new Date(`${key}-01T00:00:00Z`)
  return { key, name: d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }) }
}

/** The date a DashDate gives for a part's activity (YYYY-MM-DD), if any. */
export function dashDate(src: DashDate, inst: FilteredInstance): string | undefined {
  if (inst.notApplicable) return undefined
  const e = inst.entry && !inst.entry.feedOnly ? inst.entry : undefined
  switch (src.kind) {
    case 'planned': return inst.dates.status === 'resolved' ? inst.dates.end : undefined
    case 'approved': {
      if (!e || e.validationState !== 'Approved') return undefined
      const h = [...(e.history ?? [])].reverse().find((x) => /approv/i.test(x.action))
      return (h?.timestamp ?? e.updatedAt)?.slice(0, 10)
    }
    case 'field': {
      const v = instanceValues(inst)[src.key]
      return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : undefined
    }
    case 'whenSet': {
      if (!e || e.values?.[src.key] !== src.value) return undefined
      const h = (e.fieldHistory?.[src.key] ?? []).filter((c) => c.value === src.value).at(-1)
      return (h?.at ?? e.updatedAt)?.slice(0, 10)
    }
  }
}

export const TIMELINESS = [
  { key: 'onTime', name: 'Done on time', color: '#16a34a' },
  { key: 'late', name: 'Done late', color: '#f59e0b' },
  { key: 'overdue', name: 'Overdue', color: '#dc2626' },
  { key: 'notDue', name: 'Not due yet', color: '#94a3b8' },
  { key: 'noPlan', name: 'No planned date', color: '#cbd5e1' },
  { key: 'na', name: 'Not applicable', color: '#e2e8f0' },
]
const TL = Object.fromEntries(TIMELINESS.map((t) => [t.key, t]))
const OVERALL = [
  { key: 'done', name: 'All done', color: '#16a34a' },
  { key: 'onTrack', name: 'On track', color: '#2563eb' },
  { key: 'overdue', name: 'Something overdue', color: '#dc2626' },
  { key: 'na', name: 'Not applicable', color: '#e2e8f0' },
]
const OV = Object.fromEntries(OVERALL.map((t) => [t.key, t]))
const STATUS_NAME: Record<string, string> = { NotStarted: 'Not started', NA: 'Not applicable', DeviationPending: 'Deviation pending' }
const DEV_STAGE: Record<string, string> = { toRaise: 'To raise', approvalPending: 'Approval pending', approved: 'Approved', rejected: 'Rejected' }

function timeliness(inst: FilteredInstance, ctx: DashCtx) {
  if (inst.notApplicable) return TL.na
  const p = dashDate(ctx.dash.dates.planned, inst), a = dashDate(ctx.dash.dates.actual, inst)
  if (a) return p && a > p ? TL.late : TL.onTime
  if (!p) return TL.noPlan
  return p < ctx.today ? TL.overdue : TL.notDue
}

/** A part's measures over its activities (part rows). */
export function partNumbers(row: DashRow, ctx: DashCtx) {
  const app = row.insts.filter((i) => !i.notApplicable)
  const done = app.filter((i) => i.status === 'Approved').length
  const overdue = app.filter((i) => timeliness(i, ctx).key === 'overdue').length
  const deviations = row.insts.filter((i) => i.deviationStage === 'toRaise' || i.deviationStage === 'approvalPending').length
    + row.insts.reduce((n, i) => n + (i.entry?.deviations?.filter((d) => d.status !== 'Approved' && d.status !== 'Rejected').length ?? 0), 0)
  return { applicable: app.length, done, overdue, deviations, readiness: app.length ? Math.round((done / app.length) * 1000) / 10 : null }
}

function partGroup(dim: string, part: PartRecord): { key: string; name: string } | null {
  switch (dim) {
    case 'model': return { key: part.model, name: part.model }
    case 'department': { const d = part.department || 'Other'; return { key: d, name: d } }
    case 'section': return { key: part.section, name: part.section }
    case 'vendor': return { key: part.vendorName, name: part.vendorName }
    case 'type': return { key: part.type, name: part.type === 'NewPart' ? 'New Part' : 'ECN' }
    case 'pic': return part.pic ? { key: part.pic, name: part.pic } : NONE
    case 'partNo': return { key: part.partNo, name: `${part.partNo} ${part.partName ?? ''}`.trim() }
  }
  if (dim.startsWith('part:')) { const v = part.attrs?.[dim.slice(5)]; return v ? { key: v, name: v } : NONE }
  return null
}

function fieldValueGroup(inst: FilteredInstance, key: string): { key: string; name: string } {
  const own = inst.activity.fields.find((f) => f.key === key)
  if (!own) return NONE
  if (own.type === 'text' || own.type === 'multiSelect' || own.type === 'derived' || own.type === 'number') {
    const v = instanceValues(inst)[key]
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return NONE
    const s = Array.isArray(v) ? v.join(', ') : String(v)
    return { key: s, name: s }
  }
  return dimensionGroup(`field:${key}`, inst)
}

/** A row's group for a dimension (key + label). */
export function dashGroup(dim: string, row: DashRow, ctx: DashCtx, depth = 0): { key: string; name: string; color?: string } {
  const p = partGroup(dim, row.part)
  if (p) return p
  if (dim.startsWith('col:')) {
    const c = ctx.dash.columns.find((x) => `col:${x.id}` === dim)
    if (!c || depth > 3) return NONE
    const hit = c.rules.find((r) => r.label && r.when.length && r.when.every((f) => matches(f, row, ctx, depth + 1)))
    const label = hit?.label ?? c.else ?? ''
    return label ? { key: label, name: label } : NONE
  }
  // Deviation rows.
  if (row.dev) {
    switch (dim) {
      case 'devStatus': return { key: row.dev.status, name: row.dev.status }
      case 'devKind': return row.dev.kind === 'check' ? { key: 'check', name: 'Date beyond MRD (deviation check)' } : { key: 'record', name: 'Raised deviation' }
      case 'devTitle': return { key: row.dev.title, name: row.dev.title }
      case 'devMonth': return month(row.dev.raisedOn)
    }
  }
  // Part rows: per-activity columns and the part's overall state.
  if (!row.inst) {
    if (dim === 'overall') {
      const n = partNumbers(row, ctx)
      return !n.applicable ? OV.na : n.done === n.applicable ? OV.done : n.overdue ? OV.overdue : OV.onTrack
    }
    if (dim === 'hasDeviation') return partNumbers(row, ctx).deviations ? { key: 'Y', name: 'Yes' } : { key: 'N', name: 'No' }
    if (dim.startsWith('act:')) {
      const m = dim.match(/^act:(.+?):(status|timeliness|field:(.+))$/)
      const inst = m ? row.insts.find((i) => i.activity.id === m[1]) : undefined
      if (!m || !inst) return { key: '__out', name: 'Not in scope' }
      if (m[2] === 'status') { const k = inst.notApplicable ? 'NA' : inst.status; return { key: k, name: STATUS_NAME[k] ?? k } }
      if (m[2] === 'timeliness') return timeliness(inst, ctx)
      return fieldValueGroup(inst, m[3])
    }
    return NONE
  }
  const inst = row.inst
  switch (dim) {
    case 'applicable': return inst.notApplicable ? { key: 'N', name: 'Not applicable' } : { key: 'Y', name: 'Applicable' }
    case 'plannedMonth': return month(dashDate(ctx.dash.dates.planned, inst))
    case 'actualMonth': return month(dashDate(ctx.dash.dates.actual, inst))
    case 'timeliness': return timeliness(inst, ctx)
  }
  if (dim.startsWith('field:')) return fieldValueGroup(inst, dim.slice(6))
  return dimensionGroup(dim, inst)
}

function matches(f: DashFilter, row: DashRow, ctx: DashCtx, depth = 0): boolean {
  if (!f.values.length) return true
  const hit = f.values.includes(dashGroup(f.dim, row, ctx, depth).key)
  return f.op === 'isNot' ? !hit : hit
}

/** The rows every filter keeps. */
export function dashFilter(rows: DashRow[], filters: DashFilter[], ctx: DashCtx): DashRow[] {
  const fs = filters.filter((f) => f.dim && f.values.length)
  return fs.length ? rows.filter((r) => fs.every((f) => matches(f, r, ctx))) : rows
}

const byKey = (a: { key: string }, b: { key: string }) => (a.key === NOT_ENTERED ? 1 : b.key === NOT_ENTERED ? -1 : a.key.localeCompare(b.key, undefined, { numeric: true }))
const fixedOrder = (dim: string | undefined) => (dim === 'timeliness' || /:timeliness$/.test(dim ?? '') ? TIMELINESS : dim === 'overall' ? OVERALL : null)

/** The values a dimension takes over these rows (for filter and slicer lists), in a stable order. */
export function dashValues(dim: string, rows: DashRow[], ctx: DashCtx): { key: string; name: string }[] {
  const m = new Map<string, string>()
  for (const r of rows) { const g = dashGroup(dim, r, ctx); if (!m.has(g.key)) m.set(g.key, g.name) }
  const fixed = fixedOrder(dim)
  if (fixed) return fixed.filter((t) => m.has(t.key))
  return [...m.entries()].map(([key, name]) => ({ key, name })).sort(byKey)
}

function num(v: unknown): number | undefined {
  if (v === undefined || v === null || v === '') return undefined
  const n = parseFloat(String(v).replace('%', ''))
  return Number.isNaN(n) ? undefined : n
}

/** A row's number for sum / average / min / max. */
function rowNumber(row: DashRow, field: string | undefined, ctx: DashCtx): number | undefined {
  if (!field) return undefined
  if (field.startsWith('num:')) {
    const n = partNumbers(row, ctx)
    const v = ({ readiness: n.readiness, done: n.done, applicable: n.applicable, overdue: n.overdue, deviations: n.deviations } as Record<string, number | null>)[field.slice(4)]
    return v ?? undefined
  }
  if (field.startsWith('act:')) {
    const m = field.match(/^act:(.+?):(.+)$/)
    const inst = m ? row.insts.find((i) => i.activity.id === m[1]) : undefined
    return inst && m ? num(instanceValues(inst)[m[2]]) : undefined
  }
  if (field.startsWith('tbl:')) return row.inst ? tableNumber(row.inst, field) : undefined
  return row.inst ? num(instanceValues(row.inst)[field]) : undefined
}

/** The measure over a set of rows (`all` = the base of a percent). */
export function dashMeasure(m: DashMeasure, field: string | undefined, rows: DashRow[], all: number, ctx?: DashCtx, where?: DashFilter[]): number | null {
  if (m === 'count') return rows.length
  if (m === 'percent') return all ? Math.round((rows.length / all) * 1000) / 10 : 0
  if (m === 'pctWhere') return rows.length && ctx ? Math.round((dashFilter(rows, where ?? [], ctx).length / rows.length) * 1000) / 10 : null
  const ns = ctx ? rows.map((r) => rowNumber(r, field, ctx)).filter((n): n is number => n !== undefined) : []
  if (!ns.length) return null
  const r = m === 'sum' ? ns.reduce((a, b) => a + b, 0) : m === 'avg' ? ns.reduce((a, b) => a + b, 0) / ns.length : m === 'min' ? Math.min(...ns) : Math.max(...ns)
  return Math.round(r * 10) / 10
}

export interface DashGroupResult { key: string; name: string; color?: string; value: number | null; count: number; parts: Record<string, number | null>; rows: DashRow[] }
export interface DashTileResult {
  overall: number | null
  total: number
  groups: DashGroupResult[]
  splitKeys: { key: string; name: string; color?: string }[]
  /** plannedActual: per month, planned and actual counts (and running totals). */
  months?: { key: string; name: string; planned: number; actual: number; plannedCum: number; actualCum: number }[]
}

const STATUS_COLORS: Record<string, string> = { Approved: '#16a34a', Submitted: '#2563eb', Draft: '#94a3b8', NotStarted: '#cbd5e1', Rejected: '#dc2626', 'Sent back': '#f59e0b', NA: '#e2e8f0', __out: '#f1f5f9' }
const RYG_COLORS: Record<string, string> = { Green: '#16a34a', Yellow: '#f59e0b', Red: '#dc2626', Grey: '#cbd5e1', NA: '#e2e8f0' }
/** A colour that reads right for common status words (Available = green, NG = red, Not applicable = grey …). */
function wordColor(label: string): string | undefined {
  const w = label.toLowerCase().trim()
  if (/^(not applicable|n\/?a|na|not in scope)$/.test(w)) return '#94a3b8'
  if (/not available|^ng\b|\bng$|overdue|reject|non-?ot|not implemented|fail|delay|to raise/.test(w)) return '#dc2626'
  if (/not updated|pending|open|awaiting|in progress|initiated|not started|sent back/.test(w)) return '#f59e0b'
  if (/^(available|ok|closed|done|all done|approved|completed|implemented|yes|otop|ot|all closed|on time)\b/.test(w)) return '#16a34a'
  return undefined
}
function colorOf(dim: string | undefined, key: string, name: string): string | undefined {
  if (dim === 'status' || /:status$/.test(dim ?? '')) return STATUS_COLORS[key]
  if (dim === 'ryg') return RYG_COLORS[key]
  if (key === NOT_ENTERED) return '#cbd5e1'
  // Status-like values only (not names such as a department or an activity).
  return dim && /^(col:|field:|act:|part:|devStatus$|overall$|hasDeviation$|applicable$)/.test(dim) ? wordColor(name) : undefined
}

/** A tile's numbers over the dashboard's rows (already narrowed by its tab and slicers). */
export function computeTile(tile: DashTile, base: DashRow[], ctx: DashCtx): DashTileResult {
  const rows = dashFilter(base, tile.filters, ctx)
  const total = rows.length
  const measure = (rs: DashRow[], all: number) => dashMeasure(tile.measure, tile.field, rs, all, ctx, tile.where)
  const overall = measure(rows, total)
  if (tile.visual === 'plannedActual') {
    const pm = new Map<string, number>(), am = new Map<string, number>(), names = new Map<string, string>()
    for (const i of rows.flatMap((r) => (r.inst ? [r.inst] : r.insts))) {
      const p = month(dashDate(ctx.dash.dates.planned, i)), a = month(dashDate(ctx.dash.dates.actual, i))
      if (p.key !== NOT_ENTERED) { pm.set(p.key, (pm.get(p.key) ?? 0) + 1); names.set(p.key, p.name) }
      if (a.key !== NOT_ENTERED) { am.set(a.key, (am.get(a.key) ?? 0) + 1); names.set(a.key, a.name) }
    }
    let pc = 0, ac = 0
    const months = [...names.keys()].sort().map((k) => { pc += pm.get(k) ?? 0; ac += am.get(k) ?? 0; return { key: k, name: names.get(k)!, planned: pm.get(k) ?? 0, actual: am.get(k) ?? 0, plannedCum: pc, actualCum: ac } })
    return { overall, total, groups: [], splitKeys: [], months }
  }
  const byRow = new Map<string, { name: string; color?: string; rows: DashRow[] }>()
  for (const r of rows) {
    const g = tile.rows ? dashGroup(tile.rows, r, ctx) : { key: 'all', name: 'All' }
    const cur = byRow.get(g.key) ?? { name: g.name, color: g.color ?? colorOf(tile.rows, g.key, g.name), rows: [] }
    cur.rows.push(r); byRow.set(g.key, cur)
  }
  const splitMap = new Map<string, { name: string; color?: string }>()
  if (tile.cols) for (const r of rows) { const g = dashGroup(tile.cols, r, ctx); if (!splitMap.has(g.key)) splitMap.set(g.key, { name: g.name, color: g.color ?? colorOf(tile.cols, g.key, g.name) }) }
  const ordered = (dim: string | undefined, keys: string[]) => {
    const fixed = fixedOrder(dim)
    return fixed ? keys.sort((a, b) => fixed.findIndex((t) => t.key === a) - fixed.findIndex((t) => t.key === b)) : keys.sort((a, b) => byKey({ key: a }, { key: b }))
  }
  const splitKeys = ordered(tile.cols, [...splitMap.keys()]).map((key) => ({ key, ...splitMap.get(key)! }))
  let groups: DashGroupResult[] = [...byRow.entries()].map(([key, g]) => {
    const parts: Record<string, number | null> = {}
    if (tile.cols) for (const s of splitKeys) parts[s.key] = measure(g.rows.filter((r) => dashGroup(tile.cols!, r, ctx).key === s.key), tile.measure === 'percent' ? g.rows.length : total)
    return { key, name: g.name, color: g.color, value: measure(g.rows, total), count: g.rows.length, parts, rows: g.rows }
  })
  if (tile.sort === 'value') groups.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity))
  else { const order = ordered(tile.rows, groups.map((g) => g.key)); groups.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)) }
  if (tile.top && tile.top > 0) groups = groups.slice(0, tile.top)
  return { overall, total, groups, splitKeys }
}

/** The dashboard's part × activity instances: its activities (and trial); bundled parts follow their main part. */
export function dashInstances(d: Pick<MyDashboard, 'activityIds' | 'trial'>, all: FilteredInstance[]): FilteredInstance[] {
  return all.filter((i) => !i.bundledTo && (!d.activityIds.length || d.activityIds.includes(i.activity.id)) && (!d.trial || i.row.milestoneId === d.trial))
}

/** The rows of a kind, from the dashboard's instances. */
export function dashRows(source: DashSource, insts: FilteredInstance[]): DashRow[] {
  if (source === 'part') {
    const by = new Map<string, DashRow>()
    for (const i of insts) {
      const r = by.get(i.part.partNo) ?? { id: i.part.partNo, part: i.part, insts: [] }
      r.insts.push(i); by.set(i.part.partNo, r)
    }
    return [...by.values()]
  }
  if (source === 'deviation') {
    const out: DashRow[] = []
    for (const i of insts) {
      const base = { part: i.part, inst: i, insts: [i] }
      if (i.deviationStage && i.deviationStage !== 'notApplicable') {
        out.push({ ...base, id: `${i.row.id}|${i.part.partNo}|check`, dev: { kind: 'check', status: DEV_STAGE[i.deviationStage] ?? i.deviationStage, title: `${i.activity.name}: date beyond MRD` } })
      }
      for (const d of i.entry?.deviations ?? []) {
        out.push({ ...base, id: `${i.row.id}|${i.part.partNo}|${d.id}`, dev: { kind: 'record', status: d.status, title: d.title || 'Deviation', raisedOn: d.raisedAt?.slice(0, 10), decidedOn: d.decidedAt?.slice(0, 10), edoc: d.edocNumber } })
      }
    }
    return out
  }
  return insts.map((i) => ({ id: `${i.row.id}|${i.part.partNo}`, part: i.part, inst: i, insts: [i] }))
}

// ── Comparator (client, Dec 22: MSIL's "Comparator requirement") ─────────────────────────────────────────────────────

/** MSIL's sample number of a page for a model (comparator rows of activities the tracker does not have yet). */
export type SampleLookup = (page: string, ref: { tab: string; label: string }, model: string) => string | undefined

export interface KpiCellLine { label?: string; text: string; sample: boolean }
export interface KpiCell { lines: KpiCellLine[]; rows: DashRow[] }
export interface ComparatorResult {
  cols: { key: string; name: string }[]
  groups: { group: string; rows: { row: KpiRow; cells: Record<string, KpiCell> }[] }[]
}

function exprValue(e: KpiExpr, rows: DashRow[], devRows: DashRow[], model: string, ctx: DashCtx, sample?: SampleLookup): { v: number | null; pct: boolean; sample: boolean; rows: DashRow[] } {
  if (e.kind === 'sample') {
    let total: number | null = null, pct = false
    for (const r of e.refs) {
      const t = sample?.(e.page, r, model)
      if (t === undefined) continue
      pct = pct || /%\s*$/.test(t)
      total = (total ?? 0) + (num(t) ?? 0)
    }
    return { v: total, pct, sample: true, rows: [] }
  }
  const pool = e.kind === 'count' && e.source === 'deviation' ? devRows : rows
  const kept = dashFilter(pool, e.filters, ctx)
  if (e.kind === 'count') return { v: kept.length, pct: false, sample: false, rows: kept }
  let total = 0
  for (const r of kept) for (const n of e.numbers) {
    const neg = n.startsWith('-'), key = neg ? n.slice(1) : n
    total += (neg ? -1 : 1) * (rowNumber(r, key, ctx) ?? 0)
  }
  return { v: Math.round(total * 10) / 10, pct: false, sample: false, rows: kept }
}

/**
 * The comparator: per row (activity) and column (model), its lines. Counts and sums read the activity's rows of that
 * model (a part's activity, or its deviations); sample lines read MSIL's sample numbers.
 */
export function computeComparator(tile: DashTile, base: DashRow[], devBase: DashRow[], ctx: DashCtx, sample?: SampleLookup, models?: string[]): ComparatorResult {
  const colDim = tile.cols ?? 'model'
  const rows = dashFilter(base, tile.filters, ctx)
  const cols = models ? models.map((m) => ({ key: m, name: m })) : dashValues(colDim, rows, ctx)
  const groups: ComparatorResult['groups'] = []
  for (const k of tile.kpis ?? []) {
    const mine = rows.filter((r) => (!k.activity || r.inst?.activity.id === k.activity) && (!k.trial || r.inst?.row.milestoneId === k.trial))
    const myDevs = devBase.filter((r) => (!k.activity || r.inst?.activity.id === k.activity) && (!k.trial || r.inst?.row.milestoneId === k.trial))
    const cells: Record<string, KpiCell> = {}
    for (const c of cols) {
      const inCol = mine.filter((r) => dashGroup(colDim, r, ctx).key === c.key)
      const devCol = myDevs.filter((r) => dashGroup(colDim, r, ctx).key === c.key)
      const used: DashRow[] = []
      const lines = k.lines.map((l) => {
        const a = exprValue(l.num, inCol, devCol, c.name, ctx, sample)
        const b = l.den ? exprValue(l.den, inCol, devCol, c.name, ctx, sample) : null
        if (!used.length && a.rows.length) used.push(...a.rows)
        const f = (x: number | null, pct: boolean) => (x === null ? '—' : `${Number.isInteger(x) ? x : x.toFixed(1)}${pct ? '%' : ''}`)
        const text = l.show === 'value' || !b ? f(a.v, a.pct)
          : l.show === 'ratio' ? `${f(a.v, a.pct)} / ${f(b.v, b.pct)}`
            : a.v === null || !b.v ? '—' : `${Math.round((a.v / b.v) * 1000) / 10}%`
        return { label: l.label, text, sample: a.sample || !!b?.sample }
      })
      cells[c.key] = { lines, rows: used }
    }
    const g = groups.find((x) => x.group === k.group) ?? (groups.push({ group: k.group, rows: [] }), groups[groups.length - 1])
    g.rows.push({ row: k, cells })
  }
  return { cols, groups }
}
