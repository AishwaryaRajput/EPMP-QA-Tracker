/**
 * Dashboard maker: the list of dashboards a user sees (MSIL's, theirs, the ones others shared) and the tracker's parts
 * the dashboards read.
 */
import { useMemo } from 'react'
import type { MyDashboard } from '../../domain'
import { APP_TODAY } from '../../domain/today'
import { getFilteredData } from '../../engine'
import type { FilteredInstance } from '../../engine'
import { msilStarterDashboards } from '../../mock/dashboardStarters'
import { INTAKE_FIELDS } from '../../mock/partIntakeFields'
import type { PartAttr, SampleLookup } from '../../engine/myDash'
import COMPARATOR_SAMPLE from '../../mock/comparatorSample.json'
import { useQAStore } from '../../store/qaStore'

const ALL = { milestone: 'All', section: 'All', model: 'All', vendor: 'All', type: 'All' } as const

/** Every part × activity of the tracker (one list for all dashboards). */
export function useAllInstances(): FilteredInstance[] {
  const entries = useQAStore((s) => s.entries)
  const activities = useQAStore((s) => s.activities)
  const parts = useQAStore((s) => s.parts)
  const templateRows = useQAStore((s) => s.templateRows)
  const models = useQAStore((s) => s.models)
  return useMemo(() => getFilteredData(entries, activities, parts, templateRows, models, { ...ALL }, 'overview', APP_TODAY), [entries, activities, parts, templateRows, models])
}

/** MSIL's dashboards (with any saved change) and the users' own, as this role may see them. */
export function useDashboards(persona: string): { all: MyDashboard[]; msil: MyDashboard[]; mine: MyDashboard[]; shared: MyDashboard[] } {
  const activities = useQAStore((s) => s.activities)
  const stored = useQAStore((s) => s.myDashboards) ?? []
  return useMemo(() => {
    const ids = new Set(activities.map((a) => a.id))
    const starters = msilStarterDashboards(ids)
    const byId = new Map(stored.map((d) => [d.id, d]))
    const msil = starters.map((d) => byId.get(d.id) ?? d)
    const own = stored.filter((d) => !starters.some((s) => s.id === d.id))
    const mine = own.filter((d) => d.owner === persona)
    const shared = own.filter((d) => d.owner !== persona && d.shared)
    return { all: [...msil, ...mine, ...shared], msil, mine, shared }
  }, [activities, stored, persona])
}

export const today = APP_TODAY

export const newId = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** A new, empty dashboard for this role. */
export function blankDashboard(owner: string): MyDashboard {
  return {
    id: newId('dash'), name: 'My dashboard', owner, shared: false, activityIds: [], slicers: ['model', 'department'],
    tabs: [{ id: 'all', name: 'All parts', filters: [] }], columns: [],
    tiles: [
      { id: newId('t'), tab: 'all', title: 'Parts by status', visual: 'cards', measure: 'count', rows: 'status', filters: [], size: 4 },
      { id: newId('t'), tab: 'all', title: 'Department wise', visual: 'stacked', measure: 'count', rows: 'department', cols: 'status', filters: [], size: 2 },
      { id: newId('t'), tab: 'all', title: 'Planned vs Actual', visual: 'plannedActual', measure: 'count', filters: [], size: 2, cumulative: true },
    ],
    dates: { planned: { kind: 'planned' }, actual: { kind: 'approved' } }, updatedAt: new Date().toISOString(),
  }
}

/** The part attributes dashboards can use: Part Intake's columns (from SAP / ENOVIA) and the ones added from Excel. */
export function usePartAttrs(): PartAttr[] {
  const extra = useQAStore((s) => s.intakeColumns) ?? []
  return useMemo(() => [
    ...INTAKE_FIELDS.filter((f) => !f.core && !f.system && (f.filter || f.display) && !['main_part_number', 'bundling_part_number', 'remarks', 'status'].includes(f.key)).map((f) => ({ key: f.key, label: f.label })),
    ...extra.map((c) => ({ key: c.key, label: c.label })),
  ], [extra])
}

/**
 * MSIL's sample numbers (their prototype's comparator, src/mock/comparatorSample.json) for a tracker model: the
 * prototype's "Model 1 … 6" are given to the tracker's models in order (A → Z), as their pages do for pictures.
 */
export function useSampleLookup(): SampleLookup {
  const models = useQAStore((s) => s.models)
  return useMemo(() => {
    const names = [...new Set(models.map((m) => m.name))].sort()
    return (page, ref, model) => {
      const p = (COMPARATOR_SAMPLE as SampleFile)[page]
      if (!p) return undefined
      const keys = Object.keys(p.models)
      const i = names.indexOf(model)
      const key = keys[(i < 0 ? 0 : i) % keys.length]
      return p.models[key]?.[ref.tab]?.[ref.label]
    }
  }, [models])
}
export type SampleFile = Record<string, { tabs: Record<string, string>; models: Record<string, Record<string, Record<string, string>>> }>
export const SAMPLE_PAGES = COMPARATOR_SAMPLE as SampleFile
