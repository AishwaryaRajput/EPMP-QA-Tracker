/**
 * Client, Dec 17: MSIL's dashboards show the tracker's real data for the activities it has configured. Dec 22: what each
 * page reads is configuration (Governance → Dashboard Builder, DashboardSet), worked out by the dashboard formulas.
 *
 * Each page (public/client-dashboards, see scripts/sync-client-dashboards.mjs) builds a list of parts from sample data
 * and works everything out from it. The tracker steps in at two points (epmp-embed.js → realDataFor):
 *   - 'base': right after the page builds its shared part list — the parts become the tracker's parts of that activity
 *     and trial, each with the set's common values (DashboardSet.base: part no, name, model, department, PIC, vendor,
 *     MSIL / Proprietary …), and the page's lists of models, departments and PICs and the days to each model's MRD
 *     become the tracker's;
 *   - 'page': just before the page first draws — the page's own values for each part (DashPage.feeds), after its set-up.
 * Summary pages take every part of their trial and, for each activity of theirs the tracker has, its status per part
 * (DashboardSet.summary); their other activities keep the sample values.
 * A page without values, or whose activity is not configured, keeps its sample data. Days are counted from today, as the
 * pages do (0 = today, negative = past).
 */
import type { QAStoreState } from '../../store/qaStore'
import type { DashboardSet, DashGroup, DashPage } from '../../domain/dashboards'
import { getFilteredData, getMilestoneMrd, type FilteredInstance } from '../../engine'
import { dashFacts, daysFrom, fieldSetOn, runFeeds, runSteps, type DashIssue } from '../../engine/dashboardData'
import { evalDashFormula, type DashScope } from '../../engine/dashFormula'
import { APP_TODAY } from '../../domain/today'
import { CLIENT_DASHBOARD_SET } from '../../mock/clientDashboardSet'

type Part = Record<string, any>
type Get = (name: string) => any
type State = Pick<QAStoreState, 'entries' | 'activities' | 'parts' | 'templateRows' | 'models'> & { dashboardSet?: DashboardSet }

const ALL_FILTERS = { milestone: 'All', section: 'All', model: 'All', vendor: 'All', type: 'All' } as const
const days = daysFrom(APP_TODAY)

/** The set in force: the Admin's (Dashboard Builder), else the shipped one. */
export const dashboardSetOf = (state: { dashboardSet?: DashboardSet }): DashboardSet => state.dashboardSet ?? CLIENT_DASHBOARD_SET

/** Every page with its group: the menu's, then the pages opened from links. */
export function dashboardPages(set: DashboardSet): (DashPage & { group: DashGroup })[] {
  return set.groups.flatMap((g) => [...g.pages, ...(g.linked ?? [])].map((p) => ({ ...p, group: g })))
}

/** The activities whose dashboard shows the tracker's data: configured in the tracker, and with values set for the page. */
export function liveActivityIds(state: Pick<QAStoreState, 'activities'> & { dashboardSet?: DashboardSet }): Set<string> {
  return new Set(dashboardPages(dashboardSetOf(state)).filter((p) => p.activity && p.feeds?.length && state.activities.some((a) => a.id === p.activity)).map((p) => p.activity!))
}

/** What the page shows from sample data or by a rule still to be confirmed — only while it shows the tracker's data. */
export function pageNotes(state: Pick<QAStoreState, 'activities'> & { dashboardSet?: DashboardSet }, file: string): string[] {
  const set = dashboardSetOf(state)
  const page = dashboardPages(set).find((p) => p.file === file)
  if (!page) return []
  if (page.group.summary) return set.summary.activities.some((a) => state.activities.some((x) => x.id === a.activity)) && set.summary.note ? [set.summary.note] : []
  return page.activity && liveActivityIds(state).has(page.activity) ? page.notes ?? [] : []
}

const instancesOf = (state: State, activityId: string, trial: string) =>
  getFilteredData(state.entries, state.activities, state.parts, state.templateRows, state.models, { ...ALL_FILTERS }, activityId, APP_TODAY)
    .filter((i) => i.row.milestoneId === trial && !i.bundledTo)

/** Per page window: the tracker's instance behind each part (set at 'base', used at 'page'). */
const pageState = new WeakMap<object, { byId: Map<string, FilteredInstance>; perAct?: Map<string, Map<string, FilteredInstance>> }>()

/** The problems met while working the last page out (for the Dashboard Builder). */
export const lastIssues = new Map<string, DashIssue[]>()

export function realDataFor(state: State, file: string, stage: 'base' | 'page', parts: Part[], get: Get) {
  const set = dashboardSetOf(state)
  const page = dashboardPages(set).find((p) => p.file === file)
  if (!page || !Array.isArray(parts)) return
  const summary = !!page.group.summary
  const configured = (a: string) => state.activities.some((x) => x.id === a)
  const summaryActs = set.summary.activities.filter((a) => configured(a.activity))
  if (summary ? !summaryActs.length : !page.activity || !page.feeds?.length || !configured(page.activity)) return
  const trial = page.group.trial
  const modelOf = (name: string) => state.models.find((x) => x.name === name)
  const trialMrd = (name: string) => { const d = getMilestoneMrd(modelOf(name), trial); return d ? days(d) : null }
  const issues: DashIssue[] = []
  lastIssues.set(file, issues)
  /** The value of another activity's field for the part (its last entry), e.g. MSIL / Proprietary from Parts Drawing. */
  const otherOf = (partNo: string) => (activityId: string, field: string) => {
    let out: unknown
    for (const e of state.entries) if (e.activityId === activityId && e.partNo === partNo) out = e.values?.[field]
    return out
  }
  const scopeFor = (inst: FilteredInstance | undefined, part: Part, index: number): DashScope => ({
    values: inst?.entry?.values ?? {},
    part,
    facts: dashFacts(inst, { mrd: inst ? trialMrd(inst.part.model) : null, index, part, trialLabel: page.group.trialLabel }),
    page: get,
    other: inst ? otherOf(inst.part.partNo) : undefined,
    setOn: (k, val) => fieldSetOn(inst?.entry, k, val),
    days,
  })

  if (stage === 'base') {
    // The parts: the activity's parts in the trial (summary pages: every part with any of their activities in the trial).
    const perAct = new Map<string, Map<string, FilteredInstance>>()
    let insts: FilteredInstance[]
    if (summary) {
      const seen = new Map<string, FilteredInstance>()
      for (const a of summaryActs) {
        const m = new Map<string, FilteredInstance>()
        for (const i of instancesOf(state, a.activity, trial)) { const key = `${i.part.model}|${i.part.partNo}`; m.set(key, i); if (!seen.has(key)) seen.set(key, i) }
        perAct.set(a.key, m)
      }
      insts = [...seen.values()]
    } else insts = instancesOf(state, page.activity!, trial)
    const byId = new Map<string, FilteredInstance>()
    const real = insts.map((inst, k) => {
      const part: Part = {}
      runFeeds(set.base, scopeFor(inst, part, k), issues)
      byId.set(part.id, inst)
      return part
    })
    parts.length = 0
    parts.push(...real)
    pageState.set(parts, { byId, perAct: summary ? perAct : undefined })
    // The page's lists: models, departments with their PICs, days to each model's MRD (the page's MRD timeline).
    const models = [...new Set(real.map((p) => p.model))].sort()
    const setList = (name: string, list: string[]) => { const a = get(name); if (Array.isArray(a)) { a.length = 0; a.push(...list) } }
    const setMap = (name: string, map: Record<string, any>) => { const o = get(name); if (o && typeof o === 'object') { for (const k of Object.keys(o)) delete o[k]; Object.assign(o, map) } }
    setList('MODELS', models)
    const depts = [...new Set(real.map((p) => p.dept))].sort()
    setList('DLIST', depts)
    setMap('DEPTS', Object.fromEntries(depts.map((d) => [d, [...new Set(real.filter((p) => p.dept === d).map((p) => p.pic))]])))
    setMap('MODEL_MRD_DAYS', Object.fromEntries(models.map((m) => { const d = getMilestoneMrd(modelOf(m), set.timelineTrial); return [m, (d ? days(d) : null) ?? 0] })))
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
    for (const [index, p] of parts.entries()) {
      if (!p.act || typeof p.act !== 'object') continue
      for (const a of summaryActs) {
        const inst = st.perAct?.get(a.key)?.get(`${p.model}|${p.no}`)
        const s = scopeFor(inst, p, index)
        try { p.act[a.key] = { st: evalDashFormula(set.summary.status, s), plan: evalDashFormula(set.summary.planned, s) } } catch (e) { issues.push({ where: a.key, message: (e as Error).message }) }
      }
    }
  } else {
    const pageScope = scopeFor(undefined, {}, 0)
    runSteps(page.setup, pageScope, issues)
    parts.forEach((p, index) => { const inst = st.byId.get(p.id); if (inst) runFeeds(page.feeds!, scopeFor(inst, p, index), issues) })
    runSteps(page.after, pageScope, issues)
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
  // Filters with no tracker data yet stay on the page but filter nothing (the page's own "inert" filters, like Model
  // Variant and Fuel Type).
  const inert = get('FINERT')
  if (inert && typeof inert.add === 'function') for (const k of set.inertFilters) inert.add(k) // (a Set from the page's window)
}
