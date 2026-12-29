/**
 * Dashboard Builder: works a page's configured values out for one part (DashboardSet, src/domain/dashboards). Every
 * value is a dashboard formula (./dashFormula) over the part's activity values and the facts below; nothing here knows
 * an activity or a field.
 */
import type { ActivityEntry } from '../domain'
import type { DashFeed } from '../domain/dashboards'
import { evalDashFormula, type DashScope } from './dashFormula'
import type { FilteredInstance } from './index'

const DAY = 86_400_000
/** Days from `today` (the pages' scale): 0 = today, negative = past. */
export const daysFrom = (today: string) => (iso: string): number | null =>
  iso ? Math.round((Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY) : null

/** When a field was last set to a value (its change history), else when the entry was last saved — if it holds the value now. */
export function fieldSetOn(e: ActivityEntry | undefined, key: string, value: string): string | undefined {
  if (!e || e.values?.[key] !== value) return undefined
  const h = (e.fieldHistory?.[key] ?? []).filter((c) => c.value === value).at(-1)
  return (h?.at ?? e.updatedAt)?.slice(0, 10)
}

/** The facts a formula reads as {#name} for one part's activity (none: the part does not have the activity). */
export function dashFacts(inst: FilteredInstance | undefined, extra: { mrd: number | null; index: number; part: Record<string, any>; trialLabel: string }): Record<string, unknown> {
  const resolved = inst?.dates.status === 'resolved' ? inst.dates : undefined
  return {
    exists: !!inst,
    notApplicable: !!inst?.notApplicable,
    entry: !!inst?.entry,
    sent: !!inst?.entry && inst.entry.validationState !== 'Draft',
    status: inst?.status ?? null,
    plannedStart: resolved?.start ?? null,
    plannedEnd: resolved?.end ?? null,
    mrd: extra.mrd,
    index: extra.index,
    part: extra.part,
    partNo: inst?.part.partNo ?? null,
    partName: inst?.part.partName ?? null,
    model: inst?.part.model ?? null,
    section: inst?.part.section ?? null,
    pic: inst?.part.pic ?? null,
    vendorCode: inst?.part.vendorCode ?? null,
    vendorName: inst?.part.vendorName ?? null,
    trial: extra.trialLabel,
  }
}

/** A problem worked out while running a page's configuration (shown in the Dashboard Builder, never breaks the page). */
export interface DashIssue { where: string; message: string }

const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
function setPath(target: Record<string, any>, key: string, value: unknown) {
  const segs = key.split('.')
  let o = target
  for (const k of segs.slice(0, -1)) { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; o = o[k] }
  o[segs[segs.length - 1]] = value
}

/** Runs the feeds in order on the page's part `scope.part` (steps of the working go to scope.locals). */
export function runFeeds(feeds: DashFeed[], scope: DashScope, issues?: DashIssue[]): void {
  const locals = scope.locals ?? (scope.locals = {})
  for (const f of feeds) {
    try {
      if (f.when && !evalDashFormula(f.when, scope)) continue
      const put = (key: string, value: unknown) => (key.startsWith('_') ? (locals[key.slice(1)] = value) : setPath(scope.part, key, value))
      if (f.each) {
        for (const item of asList(evalDashFormula(f.each, scope))) {
          const key = f.key.replace(/\{(\d+)\}/g, (_, i) => String((item as any)?.[Number(i)])).replace(/\{\.\}/g, String(item))
          put(key, evalDashFormula(f.formula, { ...scope, item }))
        }
      } else put(f.key, evalDashFormula(f.formula, scope))
    } catch (e) {
      issues?.push({ where: f.key, message: (e as Error).message })
    }
  }
}

/** Runs set-up / after formulas once (their results are not kept). */
export function runSteps(steps: string[] | undefined, scope: DashScope, issues?: DashIssue[]): void {
  for (const s of steps ?? []) {
    try { evalDashFormula(s, scope) } catch (e) { issues?.push({ where: 'set-up', message: (e as Error).message }) }
  }
}
