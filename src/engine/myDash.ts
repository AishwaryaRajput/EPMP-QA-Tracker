/**
 * Dashboard maker (client, Dec 22): the numbers of a dashboard any user builds (domain MyDashboard). Pure functions over
 * the tracker's instances (getFilteredData): what each part's value is for a dimension, which parts a filter keeps, and
 * a tile's groups. Generic: no activity ids or field keys here.
 */
import type { DashColumn, DashDate, DashFilter, DashMeasure, DashTile, FieldDefinition, MyDashboard, ActivityDefinition } from '../domain'
import { dimensionGroup, instanceValues, NOT_ENTERED, type FilteredInstance } from './index'

export interface DashDim { id: string; label: string; group: 'Part' | 'Progress' | 'Fields' | 'Custom' }

const BUILT: DashDim[] = [
  { id: 'status', label: 'Status', group: 'Progress' },
  { id: 'applicable', label: 'Applicable / Not applicable', group: 'Progress' },
  { id: 'ryg', label: 'RYG', group: 'Progress' },
  { id: 'timeliness', label: 'Planned vs actual (on time / late …)', group: 'Progress' },
  { id: 'plannedMonth', label: 'Planned month', group: 'Progress' },
  { id: 'actualMonth', label: 'Actual month', group: 'Progress' },
  { id: 'activity', label: 'Activity', group: 'Progress' },
  { id: 'model', label: 'Model', group: 'Part' },
  { id: 'department', label: 'Department', group: 'Part' },
  { id: 'section', label: 'Section', group: 'Part' },
  { id: 'vendor', label: 'Vendor', group: 'Part' },
  { id: 'milestone', label: 'Trial / milestone', group: 'Part' },
  { id: 'type', label: 'New Part / ECN', group: 'Part' },
]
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

/** What a tile can group, split or filter by. */
export function dashDims(acts: ActivityDefinition[], columns: DashColumn[] = []): DashDim[] {
  const one = acts.length === 1
  return [
    ...BUILT.filter((d) => !(one && d.id === 'activity')),
    ...dashFields(acts).filter((f) => GROUPABLE.includes(f.type)).map((f) => ({ id: `field:${f.key}`, label: f.label, group: 'Fields' as const })),
    ...columns.map((c) => ({ id: `col:${c.id}`, label: c.name || 'Custom column', group: 'Custom' as const })),
  ]
}

/** The number fields sum / average / min / max can use. */
export function dashNumberFields(acts: ActivityDefinition[]): FieldDefinition[] {
  return dashFields(acts).filter((f) => NUMERIC.includes(f.type))
}

export interface DashCtx { dash: Pick<MyDashboard, 'columns' | 'dates'>; today: string }

const month = (iso: string | undefined) => {
  if (!iso || !/^\d{4}-\d{2}/.test(iso)) return { key: NOT_ENTERED, name: 'No date' }
  const key = iso.slice(0, 7)
  const d = new Date(`${key}-01T00:00:00Z`)
  return { key, name: d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }) }
}

/** The date a DashDate gives for a part (YYYY-MM-DD), if any. */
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

/** A part's group for a dimension (key + label). */
export function dashGroup(dim: string, inst: FilteredInstance, ctx: DashCtx, depth = 0): { key: string; name: string; color?: string } {
  switch (dim) {
    case 'applicable': return inst.notApplicable ? { key: 'N', name: 'Not applicable' } : { key: 'Y', name: 'Applicable' }
    case 'plannedMonth': return month(dashDate(ctx.dash.dates.planned, inst))
    case 'actualMonth': return month(dashDate(ctx.dash.dates.actual, inst))
    case 'timeliness': {
      if (inst.notApplicable) return TL.na
      const p = dashDate(ctx.dash.dates.planned, inst), a = dashDate(ctx.dash.dates.actual, inst)
      if (a) return p && a > p ? TL.late : TL.onTime
      if (!p) return TL.noPlan
      return p < ctx.today ? TL.overdue : TL.notDue
    }
  }
  if (dim.startsWith('col:')) {
    const c = ctx.dash.columns.find((x) => `col:${x.id}` === dim)
    if (!c || depth > 3) return { key: NOT_ENTERED, name: 'Not entered' }
    const hit = c.rules.find((r) => r.label && r.when.length && r.when.every((f) => matches(f, inst, ctx, depth + 1)))
    const label = hit?.label ?? c.else ?? ''
    return label ? { key: label, name: label } : { key: NOT_ENTERED, name: 'Not entered' }
  }
  if (dim.startsWith('field:')) {
    const key = dim.slice(6)
    const own = inst.activity.fields.find((f) => f.key === key)
    if (!own) return { key: NOT_ENTERED, name: 'Not entered' }
    if (own.type === 'text' || own.type === 'multiSelect' || own.type === 'derived' || own.type === 'number') {
      const v = instanceValues(inst)[key]
      if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return { key: NOT_ENTERED, name: 'Not entered' }
      const s = Array.isArray(v) ? v.join(', ') : String(v)
      return { key: s, name: s }
    }
  }
  return dimensionGroup(dim, inst)
}

function matches(f: DashFilter, inst: FilteredInstance, ctx: DashCtx, depth = 0): boolean {
  if (!f.values.length) return true
  const hit = f.values.includes(dashGroup(f.dim, inst, ctx, depth).key)
  return f.op === 'isNot' ? !hit : hit
}

/** The parts every filter keeps. */
export function dashFilter(insts: FilteredInstance[], filters: DashFilter[], ctx: DashCtx): FilteredInstance[] {
  const fs = filters.filter((f) => f.dim && f.values.length)
  return fs.length ? insts.filter((i) => fs.every((f) => matches(f, i, ctx))) : insts
}

/** The values a dimension takes over these parts (for filter and slicer lists), in a stable order. */
export function dashValues(dim: string, insts: FilteredInstance[], ctx: DashCtx): { key: string; name: string }[] {
  const m = new Map<string, string>()
  for (const i of insts) { const g = dashGroup(dim, i, ctx); if (!m.has(g.key)) m.set(g.key, g.name) }
  if (dim === 'timeliness') return TIMELINESS.filter((t) => m.has(t.key))
  return [...m.entries()].map(([key, name]) => ({ key, name })).sort((a, b) => (a.key === NOT_ENTERED ? 1 : b.key === NOT_ENTERED ? -1 : a.key.localeCompare(b.key, undefined, { numeric: true })))
}

function num(v: unknown): number | undefined {
  if (v === undefined || v === null || v === '') return undefined
  const n = parseFloat(String(v).replace('%', ''))
  return Number.isNaN(n) ? undefined : n
}

/** The measure over a set of parts (`all` = the tile's parts, the base of a percent). */
export function dashMeasure(m: DashMeasure, field: string | undefined, insts: FilteredInstance[], all: number): number | null {
  if (m === 'count') return insts.length
  if (m === 'percent') return all ? Math.round((insts.length / all) * 1000) / 10 : 0
  const ns = insts.map((i) => num(instanceValues(i)[field ?? ''])).filter((n): n is number => n !== undefined)
  if (!ns.length) return null
  const r = m === 'sum' ? ns.reduce((a, b) => a + b, 0) : m === 'avg' ? ns.reduce((a, b) => a + b, 0) / ns.length : m === 'min' ? Math.min(...ns) : Math.max(...ns)
  return Math.round(r * 10) / 10
}

export interface DashGroupResult { key: string; name: string; color?: string; value: number | null; count: number; parts: Record<string, number | null>; insts: FilteredInstance[] }
export interface DashTileResult {
  overall: number | null
  total: number
  groups: DashGroupResult[]
  splitKeys: { key: string; name: string; color?: string }[]
  /** plannedActual: per month, planned and actual counts (and running totals). */
  months?: { key: string; name: string; planned: number; actual: number; plannedCum: number; actualCum: number }[]
}

const STATUS_COLORS: Record<string, string> = { Approved: '#16a34a', Submitted: '#2563eb', Draft: '#94a3b8', NotStarted: '#cbd5e1', Rejected: '#dc2626', 'Sent back': '#f59e0b', NA: '#e2e8f0' }
const RYG_COLORS: Record<string, string> = { Green: '#16a34a', Yellow: '#f59e0b', Red: '#dc2626', Grey: '#cbd5e1', NA: '#e2e8f0' }
/** A colour that reads right for common status words (Available = green, NG = red, Not applicable = grey …). */
function wordColor(label: string): string | undefined {
  const w = label.toLowerCase().trim()
  if (/^(not applicable|n\/?a|na)$/.test(w)) return '#94a3b8'
  if (/not available|^ng\b|ng$|overdue|reject|non-?ot|not implemented|fail|delay/.test(w)) return '#dc2626'
  if (/not updated|pending|open|awaiting|in progress|initiated|not started/.test(w)) return '#f59e0b'
  if (/^(available|ok|closed|done|approved|completed|implemented|yes|otop|ot|all closed|on time)\b/.test(w)) return '#16a34a'
  return undefined
}
function colorOf(dim: string | undefined, key: string): string | undefined {
  if (dim === 'status') return STATUS_COLORS[key]
  if (dim === 'ryg') return RYG_COLORS[key]
  if (dim === 'timeliness') return TL[key]?.color
  if (key === NOT_ENTERED) return '#cbd5e1'
  return wordColor(key)
}

/** A tile's numbers over the dashboard's parts (already narrowed by its tab and slicers). */
export function computeTile(tile: DashTile, base: FilteredInstance[], ctx: DashCtx): DashTileResult {
  const insts = dashFilter(base, tile.filters, ctx)
  const total = insts.length
  const overall = dashMeasure(tile.measure, tile.field, insts, total)
  if (tile.visual === 'plannedActual') {
    const pm = new Map<string, number>(), am = new Map<string, number>(), names = new Map<string, string>()
    for (const i of insts) {
      const p = month(dashDate(ctx.dash.dates.planned, i)), a = month(dashDate(ctx.dash.dates.actual, i))
      if (p.key !== NOT_ENTERED) { pm.set(p.key, (pm.get(p.key) ?? 0) + 1); names.set(p.key, p.name) }
      if (a.key !== NOT_ENTERED) { am.set(a.key, (am.get(a.key) ?? 0) + 1); names.set(a.key, a.name) }
    }
    let pc = 0, ac = 0
    const months = [...names.keys()].sort().map((k) => { pc += pm.get(k) ?? 0; ac += am.get(k) ?? 0; return { key: k, name: names.get(k)!, planned: pm.get(k) ?? 0, actual: am.get(k) ?? 0, plannedCum: pc, actualCum: ac } })
    return { overall, total, groups: [], splitKeys: [], months }
  }
  const byRow = new Map<string, { name: string; color?: string; insts: FilteredInstance[] }>()
  for (const i of insts) {
    const g = tile.rows ? dashGroup(tile.rows, i, ctx) : { key: 'all', name: 'All' }
    const cur = byRow.get(g.key) ?? { name: g.name, color: g.color ?? colorOf(tile.rows, g.key), insts: [] }
    cur.insts.push(i); byRow.set(g.key, cur)
  }
  const splitMap = new Map<string, { name: string; color?: string }>()
  if (tile.cols) for (const i of insts) { const g = dashGroup(tile.cols, i, ctx); if (!splitMap.has(g.key)) splitMap.set(g.key, { name: g.name, color: g.color ?? colorOf(tile.cols, g.key) }) }
  const splitKeys = tile.cols === 'timeliness'
    ? TIMELINESS.filter((t) => splitMap.has(t.key))
    : [...splitMap.entries()].map(([key, v]) => ({ key, ...v })).sort((a, b) => (a.key === NOT_ENTERED ? 1 : b.key === NOT_ENTERED ? -1 : a.key.localeCompare(b.key, undefined, { numeric: true })))
  let groups: DashGroupResult[] = [...byRow.entries()].map(([key, g]) => {
    const parts: Record<string, number | null> = {}
    if (tile.cols) for (const s of splitKeys) parts[s.key] = dashMeasure(tile.measure, tile.field, g.insts.filter((i) => dashGroup(tile.cols!, i, ctx).key === s.key), tile.measure === 'percent' ? g.insts.length : total)
    return { key, name: g.name, color: g.color, value: dashMeasure(tile.measure, tile.field, g.insts, total), count: g.insts.length, parts, insts: g.insts }
  })
  if (tile.rows === 'timeliness') groups.sort((a, b) => TIMELINESS.findIndex((t) => t.key === a.key) - TIMELINESS.findIndex((t) => t.key === b.key))
  else if (tile.sort === 'value') groups.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity))
  else groups.sort((a, b) => (a.key === NOT_ENTERED ? 1 : b.key === NOT_ENTERED ? -1 : a.key.localeCompare(b.key, undefined, { numeric: true })))
  if (tile.top && tile.top > 0) groups = groups.slice(0, tile.top)
  return { overall, total, groups, splitKeys }
}

/** The dashboard's parts: its activities (and trial), one per part and activity (bundled parts follow their main part). */
export function dashInstances(d: Pick<MyDashboard, 'activityIds' | 'trial'>, all: FilteredInstance[]): FilteredInstance[] {
  return all.filter((i) => !i.bundledTo && (!d.activityIds.length || d.activityIds.includes(i.activity.id)) && (!d.trial || i.row.milestoneId === d.trial))
}
