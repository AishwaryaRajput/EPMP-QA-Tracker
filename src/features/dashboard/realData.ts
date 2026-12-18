/**
 * Client, Dec 17: MSIL's dashboards show the tracker's real data for the activities it has configured.
 *
 * Each page (public/client-dashboards, see scripts/sync-client-dashboards.mjs) builds a list of parts from sample data
 * and works everything out from it. The tracker steps in at two points (epmp-embed.js → realDataFor):
 *   - 'base': right after the page builds its shared part list — the parts become the tracker's parts of that activity
 *     and trial (part no, name, model, department, PIC, vendor, MSIL / Proprietary), and the page's lists of models,
 *     departments and PICs and the days to each model's MRD become the tracker's;
 *   - 'page': just before the page first draws — the page's own fields (e.g. inspection result, NG reason, deviation)
 *     are set from the tracker's entries by the page's builder (PAGE_BUILDERS).
 * Summary pages (NPD, Divisional, Department, Model Comparison) take every part of the PP trial and, for each activity of
 * theirs the tracker has, its status per part (SUMMARY_ACTIVITIES); their other activities keep the sample values.
 * A page without a builder, or whose activity is not configured, keeps its sample data. Days are counted from today,
 * as the pages do (0 = today, negative = past).
 */
import type { QAStoreState } from '../../store/qaStore'
import { CLIENT_DASHBOARD_LINKED_PAGES, CLIENT_DASHBOARD_MENU } from '../../mock/clientDashboardMap'
import { getFilteredData, getMilestoneMrd, type FilteredInstance } from '../../engine'
import { APP_TODAY } from '../../domain/today'
// The page builders are seed data (activity field keys): src/mock/clientDashboardBuilders.ts.
import { PAGE_BUILDERS, PAGE_HOOKS, PAGE_NOTES, PART_CLASSIFICATION, SUMMARY_ACTIVITIES, daysFromToday, summaryPlanned, summaryStatus } from '../../mock/clientDashboardBuilders'
export { PAGE_BUILDERS }

type Part = Record<string, any>
type Get = (name: string) => any

const startOf = (i: FilteredInstance) => (i.dates.status === 'resolved' ? i.dates.start : undefined)
const endOf = (i: FilteredInstance) => (i.dates.status === 'resolved' ? i.dates.end : undefined)

const MENU = [...CLIENT_DASHBOARD_MENU, ...CLIENT_DASHBOARD_LINKED_PAGES].flatMap((g) => g.pages.map((p) => ({ ...p, group: g.group })))
const SUMMARY_GROUP = 'Summary Dashboards'
/** The trial (milestone) a page shows: its menu group (summary pages: PP). */
const trialOf = (group: string) => (group === 'MPP' ? 'MPP' : group === 'Pilot/SOP Trial' ? 'SOP' : 'PP')
const TRIAL_LABEL: Record<string, string> = { PP: 'PP', MPP: 'MPP', SOP: 'Pilot/SOP' }
const ALL_FILTERS = { milestone: 'All', section: 'All', model: 'All', vendor: 'All', type: 'All' } as const

/** The activities whose dashboard shows the tracker's data: configured in the tracker, and with a builder. */
export function liveActivityIds(state: Pick<QAStoreState, 'activities'>): Set<string> {
  return new Set(MENU.filter((p) => p.activity && PAGE_BUILDERS[p.file] && state.activities.some((a) => a.id === p.activity)).map((p) => p.activity!))
}

/** What the page shows from sample data or by a rule still to be confirmed — only while it shows the tracker's data. */
export function pageNotes(state: Pick<QAStoreState, 'activities'>, file: string): string[] {
  const page = MENU.find((p) => p.file === file)
  if (!page) return []
  if (page.group === SUMMARY_GROUP) {
    const live = Object.values(SUMMARY_ACTIVITIES).filter((a) => state.activities.some((x) => x.id === a))
    return live.length ? ['Activities the tracker has: its data; the others (DMU, SES NR, Sheet Metal, MIS-P, Lab, BCF, Colour, New Tier-2): sample'] : []
  }
  return page.activity && liveActivityIds(state).has(page.activity) ? PAGE_NOTES[file] ?? [] : []
}

const instancesOf = (state: QAStoreState, activityId: string, trial: string) =>
  getFilteredData(state.entries, state.activities, state.parts, state.templateRows, state.models, { ...ALL_FILTERS }, activityId, APP_TODAY)
    .filter((i) => i.row.milestoneId === trial && !i.bundledTo)

/** Per page window: the tracker's instance behind each part (set at 'base', used at 'page'). */
const pageState = new WeakMap<object, { byId: Map<string, FilteredInstance>; perAct?: Map<string, Map<string, FilteredInstance>> }>()

export function realDataFor(state: QAStoreState, file: string, stage: 'base' | 'page', parts: Part[], get: Get) {
  const page = MENU.find((p) => p.file === file)
  if (!page || !Array.isArray(parts)) return
  const summary = page.group === SUMMARY_GROUP
  const build = PAGE_BUILDERS[file]
  const configured = (a: string) => state.activities.some((x) => x.id === a)
  const summaryActs = Object.entries(SUMMARY_ACTIVITIES).filter(([, a]) => configured(a))
  if (summary ? !summaryActs.length : !page.activity || !build || !configured(page.activity)) return
  const trial = trialOf(page.group)
  const modelOf = (name: string) => state.models.find((x) => x.name === name)
  const trialMrd = (name: string) => daysFromToday(getMilestoneMrd(modelOf(name), trial))

  if (stage === 'base') {
    // The parts: the activity's parts in the trial (summary pages: every part with any of their activities in the PP trial).
    const perAct = new Map<string, Map<string, FilteredInstance>>()
    let insts: FilteredInstance[]
    if (summary) {
      const seen = new Map<string, FilteredInstance>()
      for (const [k, a] of summaryActs) {
        const m = new Map<string, FilteredInstance>()
        for (const i of instancesOf(state, a, trial)) { const key = `${i.part.model}|${i.part.partNo}`; m.set(key, i); if (!seen.has(key)) seen.set(key, i) }
        perAct.set(k, m)
      }
      insts = [...seen.values()]
    } else insts = instancesOf(state, page.activity!, trial)
    // MSIL / Proprietary: Part classification in Parts Drawing Confirmation (Q1), where the part has it.
    const cls = new Map(state.entries.filter((e) => e.activityId === PART_CLASSIFICATION.activity).map((e) => [e.partNo, e.values?.[PART_CLASSIFICATION.field]]))
    const byId = new Map<string, FilteredInstance>()
    const real = insts.map((inst, k) => {
      const id = `P-${String(k + 1).padStart(3, '0')}`
      byId.set(id, inst)
      return {
        id, no: inst.part.partNo, name: inst.part.partName, model: inst.part.model, dept: inst.part.section, pic: inst.part.pic,
        trial: TRIAL_LABEL[trial], vcode: inst.part.vendorCode, vname: inst.part.vendorName,
        cat: cls.get(inst.part.partNo) === 'Proprietary' ? 'Proprietary' : 'MSIL',
        // Part Category and Part Timestamp: not in the tracker yet (their filters filter nothing, see 'page').
        pcat: 'A', ptime: 'Before PP',
        status: inst.status, planned: daysFromToday(startOf(inst)), actual: inst.status === 'Approved' ? daysFromToday(endOf(inst)) : null
      }
    })
    parts.length = 0
    parts.push(...real)
    pageState.set(parts, { byId, perAct: summary ? perAct : undefined })
    // The page's lists: models, departments with their PICs, days to each model's PP MRD (the page's MRD timeline).
    const models = [...new Set(real.map((p) => p.model))].sort()
    const setList = (name: string, list: string[]) => { const a = get(name); if (Array.isArray(a)) { a.length = 0; a.push(...list) } }
    const setMap = (name: string, map: Record<string, any>) => { const o = get(name); if (o && typeof o === 'object') { for (const k of Object.keys(o)) delete o[k]; Object.assign(o, map) } }
    setList('MODELS', models)
    const depts = [...new Set(real.map((p) => p.dept))].sort()
    setList('DLIST', depts)
    setMap('DEPTS', Object.fromEntries(depts.map((d) => [d, [...new Set(real.filter((p) => p.dept === d).map((p) => p.pic))]])))
    setMap('MODEL_MRD_DAYS', Object.fromEntries(models.map((m) => [m, daysFromToday(getMilestoneMrd(modelOf(m), 'PP')) ?? 0])))
    return
  }

  const st = pageState.get(parts)
  if (!st) return
  // Page-level lists the page reads (days to each model's MRD for this trial).
  const mrd = get('MODEL_MRD')
  if (mrd && typeof mrd === 'object') {
    for (const k of Object.keys(mrd)) delete mrd[k]
    for (const p of parts) if (!(p.model in mrd)) mrd[p.model] = trialMrd(p.model) ?? 0
  }
  if (summary) {
    // Each activity the tracker has: its status per part (OK / NG / U/I / Not Ready) and whether it was due by today.
    for (const p of parts) {
      if (!p.act || typeof p.act !== 'object') continue
      for (const [k] of summaryActs) {
        const inst = st.perAct?.get(k)?.get(`${p.model}|${p.no}`)
        p.act[k] = { st: summaryStatus(inst), plan: summaryPlanned(inst) }
      }
    }
  } else {
    const hooks = PAGE_HOOKS[file]
    hooks?.before?.(get)
    parts.forEach((p, index) => { const inst = st.byId.get(p.id); if (inst) build!(p, inst, { get, mrd: trialMrd(p.model), index }) })
    hooks?.after?.(parts, get)
  }
  // Filters the page preselects (summary pages: a model, a department) name its sample models: the tracker's model in
  // the same place in the list, and its first department where the sample one is not the tracker's.
  const models: string[] = get('MODELS') ?? [], depts: string[] = get('DLIST') ?? []
  const fix = (k: string, v: string) => k === 'model' && models.length && !models.includes(v) ? models[Math.max(0, (parseInt(v.replace(/\D/g, ''), 10) || 1) - 1) % models.length]
    : k === 'dept' && depts.length && !depts.includes(v) ? depts[0] : v
  for (const sel of [get('FDEF'), get('S')?.F]) {
    if (!sel || typeof sel !== 'object') continue
    for (const k of ['model', 'dept']) if (Array.isArray(sel[k])) sel[k].splice(0, sel[k].length, ...new Set(sel[k].map((v: string) => fix(k, String(v)))))
  }
  // Client, Dec 17: Part Category and Part Timestamp are not in the tracker yet: their filters stay on the page but
  // filter nothing (the page's own "inert" filters, like Model Variant and Fuel Type).
  const inert = get('FINERT')
  if (inert && typeof inert.add === 'function') { inert.add('category'); inert.add('ptime') } // (a Set from the page's window)
}
