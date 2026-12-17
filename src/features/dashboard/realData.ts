/**
 * Client, Dec 17: MSIL's dashboards show the tracker's real data for the activities it has configured.
 *
 * Each page (public/client-dashboards, see scripts/sync-client-dashboards.mjs) builds a list of parts from sample data
 * and works everything out from it. The tracker steps in at two points (epmp-embed.js → realDataFor):
 *   - 'base': right after the page builds its shared part list — the parts become the tracker's parts of that activity
 *     and trial (part no, name, model, department, PIC, vendor), and the page's lists of models, departments and PICs
 *     and the days to each model's MRD become the tracker's;
 *   - 'page': just before the page first draws — the page's own fields (e.g. inspection result, NG reason, deviation)
 *     are set from the tracker's entries by the page's builder (PAGE_BUILDERS).
 * A page without a builder, or whose activity is not configured, keeps its sample data. Days are counted from today,
 * as the pages do (0 = today, negative = past).
 */
import type { QAStoreState } from '../../store/qaStore'
import { CLIENT_DASHBOARD_MENU } from '../../mock/clientDashboardMap'
import { getFilteredData, getMilestoneMrd, type FilteredInstance } from '../../engine'
import { APP_TODAY } from '../../domain/today'


type Part = Record<string, any>
type Get = (name: string) => any

const startOf = (i: FilteredInstance) => (i.dates.status === 'resolved' ? i.dates.start : undefined)
const endOf = (i: FilteredInstance) => (i.dates.status === 'resolved' ? i.dates.end : undefined)

// The page builders are seed data (activity field keys): src/mock/clientDashboardBuilders.ts.
import { PAGE_BUILDERS, daysFromToday } from '../../mock/clientDashboardBuilders'
export { PAGE_BUILDERS }

// ── The two hook points ────────────────────────────────────────────────────────────────────────────────────────────

const MENU = CLIENT_DASHBOARD_MENU.flatMap((g) => g.pages.map((p) => ({ ...p, group: g.group })))
/** The trial (milestone) a page shows: its menu group. */
const trialOf = (group: string) => (group === 'MPP' ? 'MPP' : group === 'Pilot/SOP Trial' ? 'SOP' : 'PP')
const TRIAL_LABEL: Record<string, string> = { PP: 'PP', MPP: 'MPP', SOP: 'Pilot/SOP' }

/** The activities whose dashboard shows the tracker's data: configured in the tracker, and with a builder. */
export function liveActivityIds(state: Pick<QAStoreState, 'activities'>): Set<string> {
  return new Set(MENU.filter((p) => p.activity && PAGE_BUILDERS[p.file] && state.activities.some((a) => a.id === p.activity)).map((p) => p.activity!))
}

/** Per page window: the tracker's instance behind each part (set at 'base', used at 'page'). */
const instancesOf = new WeakMap<object, Map<string, FilteredInstance>>()

export function realDataFor(state: QAStoreState, file: string, stage: 'base' | 'page', parts: Part[], get: Get) {
  const page = MENU.find((p) => p.file === file)
  const build = PAGE_BUILDERS[file]
  if (!page?.activity || !build || !Array.isArray(parts) || !state.activities.some((a) => a.id === page.activity)) return
  if (stage === 'base') {
    const trial = trialOf(page.group)
    const all = getFilteredData(state.entries, state.activities, state.parts, state.templateRows, state.models,
      { milestone: 'All', section: 'All', model: 'All', vendor: 'All', type: 'All' }, page.activity, APP_TODAY)
    const insts = all.filter((i) => i.row.milestoneId === trial && !i.bundledTo)
    const byId = new Map<string, FilteredInstance>()
    const real = insts.map((inst, k) => {
      const id = `P-${String(k + 1).padStart(3, '0')}`
      byId.set(id, inst)
      const pt = inst.part as Record<string, any>
      return {
        id, no: inst.part.partNo, name: inst.part.partName, model: inst.part.model, dept: inst.part.section, pic: inst.part.pic,
        trial: TRIAL_LABEL[trial], vcode: inst.part.vendorCode, vname: inst.part.vendorName,
        cat: pt.attrs?.part_category === 'Proprietary' ? 'Proprietary' : 'MSIL',
        pcat: String(pt.attrs?.part_category ?? 'A'), ptime: 'Before PP',
        status: inst.status, planned: daysFromToday(startOf(inst)), actual: inst.status === 'Approved' ? daysFromToday(endOf(inst)) : null
      }
    })
    parts.length = 0
    parts.push(...real)
    instancesOf.set(parts, byId)
    // The page's lists: models, departments with their PICs, days to each model's MRD.
    const models = [...new Set(real.map((p) => p.model))].sort()
    const setList = (name: string, list: string[]) => { const a = get(name); if (Array.isArray(a)) { a.length = 0; a.push(...list) } }
    const setMap = (name: string, map: Record<string, any>) => { const o = get(name); if (o && typeof o === 'object') { for (const k of Object.keys(o)) delete o[k]; Object.assign(o, map) } }
    setList('MODELS', models)
    const depts = [...new Set(real.map((p) => p.dept))].sort()
    setList('DLIST', depts)
    setMap('DEPTS', Object.fromEntries(depts.map((d) => [d, [...new Set(real.filter((p) => p.dept === d).map((p) => p.pic))]])))
    const mrdDays = Object.fromEntries(models.map((m) => [m, daysFromToday(getMilestoneMrd(state.models.find((x) => x.name === m), 'PP')) ?? 0]))
    setMap('MODEL_MRD_DAYS', mrdDays)
    return
  }
  const byId = instancesOf.get(parts)
  if (!byId) return
  // Page-level lists the page builder reads (e.g. days to each model's MRD for this trial).
  const mrd = get('MODEL_MRD')
  if (mrd && typeof mrd === 'object') {
    const trial = trialOf(page.group)
    for (const k of Object.keys(mrd)) delete mrd[k]
    for (const p of parts) if (!(p.model in mrd)) mrd[p.model] = daysFromToday(getMilestoneMrd(state.models.find((x) => x.name === p.model), trial)) ?? 0
  }
  for (const p of parts) { const inst = byId.get(p.id); if (inst) build(p, inst, get) }
  // Client, Dec 17: Part Category and Part Timestamp are not in the tracker yet: their filters stay on the page but
  // filter nothing (the page's own "inert" filters, like Model Variant and Fuel Type).
  const inert = get('FINERT')
  if (inert && typeof inert.add === 'function') { inert.add('category'); inert.add('ptime') } // (a Set from the page's window)
}
