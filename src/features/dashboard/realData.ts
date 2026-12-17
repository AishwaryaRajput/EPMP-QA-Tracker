/**
 * Client, Dec 17: MSIL's dashboards show the tracker's real data for the activities it has configured. Each page builds
 * its parts (sample data); realDataFor replaces them, just before the page first draws, with parts built from the
 * tracker's own entries in the same shape (one builder per page, PAGE_BUILDERS). A page without a builder, or whose
 * activity is not configured, keeps its sample data.
 */
import type { QAStoreState as QAStore } from '../../store/qaStore'
import { CLIENT_DASHBOARD_MENU } from '../../mock/clientDashboardMap'

type Parts = Record<string, any>[]
export type PageBuilder = (state: QAStore, activityId: string, ctx: Record<string, any>) => Parts | null

/** Page file → builder of its parts from the tracker's data (filled in activity by activity). */
export const PAGE_BUILDERS: Record<string, PageBuilder> = {}

const activityOf = (file: string) => CLIENT_DASHBOARD_MENU.flatMap((g) => g.pages).find((p) => p.file === file)?.activity

/** The activities whose dashboard shows the tracker's data: configured in the tracker, and with a builder. */
export function liveActivityIds(state: Pick<QAStore, 'activities'>): Set<string> {
  const pages = CLIENT_DASHBOARD_MENU.flatMap((g) => g.pages).filter((p) => p.activity && PAGE_BUILDERS[p.file])
  return new Set(pages.map((p) => p.activity!).filter((id) => state.activities.some((a) => a.id === id)))
}

export function realDataFor(state: QAStore, file: string, parts: unknown[], ctx: unknown) {
  const id = activityOf(file)
  const build = PAGE_BUILDERS[file]
  if (!id || !build || !state.activities.some((a) => a.id === id) || !Array.isArray(parts)) return
  const real = build(state, id, (ctx ?? {}) as Record<string, any>)
  if (!real) return
  parts.length = 0
  parts.push(...real)
}
