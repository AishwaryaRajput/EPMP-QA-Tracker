/**
 * Seed data (client, Dec 17–18): how each of MSIL's dashboard pages gets its own fields from the tracker's entries — one
 * builder per page, by the activity's field keys. Used by src/features/dashboard/realData.ts (which stays free of
 * activity field keys). Days are counted from today, as the pages do (0 = today, negative = past).
 *
 * Rules agreed with the client (Dec 17), used on every page:
 *   - the PIC's (MSIL's) result counts; where MSIL has not given its result yet, the part is pending;
 *   - "delayed" is against the model's MRD of the page's trial (PP / MPP / Pilot-SOP);
 *   - a correction counts as NG until MSIL closes it OK.
 * Where the field check (Dec 18) left a question open, the builder follows the suggested answer and says so (Qn = the
 * question's number in "Dashboard field check: tracker vs MSIL dashboards"); PAGE_NOTES lists them for the page.
 */
import type { ActivityEntry } from '../domain'
import type { FilteredInstance } from '../engine'
import { APP_TODAY } from '../domain/today'

type Part = Record<string, any>
type Get = (name: string) => any
/** What a builder knows besides the part: the page's own lists, the trial's MRD of the part's model (days from today). */
export interface BuildContext { get: Get; mrd: number | null; index: number }
/** A page's own fields for one part, from the tracker's instance (activity x part x trial). */
export type PageBuilder = (part: Part, inst: FilteredInstance, ctx: BuildContext) => void
/** Page-level work around the builders: before (e.g. emptying a list the page made from its sample data) and after. */
export interface PageHooks { before?: (get: Get) => void; after?: (parts: Part[], get: Get) => void }

const DAY = 86_400_000
/** Days from today (the pages' scale): 0 = today, negative = past. */
export const daysFromToday = (iso?: string): number | null => (iso ? Math.round((Date.parse(`${String(iso).slice(0, 10)}T00:00:00Z`) - Date.parse(`${APP_TODAY}T00:00:00Z`)) / DAY) : null)
const days = (iso: unknown): number | null => (typeof iso === 'string' && iso ? daysFromToday(iso) : null)
const blank = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)
/** The planned window of an instance (none while it waits for its MRD). */
const endOf = (i: FilteredInstance) => (i.dates.status === 'resolved' ? i.dates.end : undefined)
const rows = (v: unknown): Record<string, any>[] => (Array.isArray(v) ? v.filter((r) => r && typeof r === 'object') : [])
const vals = (i: FilteredInstance): Record<string, any> => i.entry?.values ?? {}
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(Number(v)) && v !== '' && v !== null && v !== undefined ? Number(v) : 0)
const flag = (b: unknown) => (b ? 1 : 0)
/** Sent to MSIL at least once (a draft the vendor has not sent counts as nothing yet). */
const sent = (i: FilteredInstance) => !!i.entry && i.entry.validationState !== 'Draft'
/** Matches a tracker word to one of the page's own labels (case, spaces and punctuation ignored; "X" matches "X Delay"). */
const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '')
function keyOf(list: unknown, text: unknown, label = 1): string | null {
  const t = norm(text)
  if (!t || !Array.isArray(list)) return null
  const hit = list.find((x) => Array.isArray(x) && norm(x[label]) === t) ?? list.find((x) => Array.isArray(x) && (norm(x[label]).startsWith(t) || t.startsWith(norm(x[label]))))
  return hit ? String(hit[0]) : null
}
/** When a field was last set to a value (its change history), else when the entry was last saved — if it holds the value now. */
function whenSet(e: ActivityEntry | undefined, key: string, value: string): string | undefined {
  if (!e || e.values?.[key] !== value) return undefined
  const h = (e.fieldHistory?.[key] ?? []).filter((c) => c.value === value).at(-1)
  return (h?.at ?? e.updatedAt)?.slice(0, 10)
}

// ── PP trial ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Parts Drawing Confirmation (pp-1): drawing status, planned and actual availability, MSIL / Proprietary. */
const partsDrawing: PageBuilder = (p, inst) => {
  const v = vals(inst)
  const app = !inst.notApplicable && v.drawing_applicability !== 'N'
  if (v.part_classification === 'MSIL' || v.part_classification === 'Proprietary') p.cat = v.part_classification
  // Q2 (suggested): the Final drawing decides; the Spec drawing only while the Final one is not given.
  const field = !blank(v.final_drawing_availability) ? 'final_drawing_availability' : 'spec_drawing_availability'
  const avail = v[field]
  p.status = !app ? 'Not Applicable' : avail === 'Available' ? 'Available' : avail === 'Not Available' ? 'Not Available' : 'TBC'
  p.planned = !app ? null : days(p.cat === 'Proprietary' ? v.target_date_proprietary_part : v.target_date_msil_drawing) ?? days(endOf(inst))
  // Q3: no actual-date field yet — the day the availability was set to Available (its change history).
  p.actual = p.status === 'Available' ? days(whenSet(inst.entry, field, 'Available')) ?? 0 : null
}

/** Spec Meeting Confirmation (pp-2): meeting category and status. */
const specMeeting: PageBuilder = (p, inst) => {
  const v = vals(inst)
  const tech = /^Y/.test(String(v.tech_meeting_status ?? '')), proc = v.process_meeting === 'Y'
  const st = String(v.spec_meeting_status ?? '')
  // Q5 (suggested): "Data Pending Updating" is the dashboard's Data Update Pending. Q4: a tech-only meeting counts as Process + Tech.
  p.specCat = inst.notApplicable || v.spec_meeting_applicability === 'Not applicable' ? 'Not Applicable'
    : v.spec_meeting_applicability === 'Data update pending' || st === 'Data Pending Updating' || !inst.entry ? 'Data Update Pending'
      : proc || tech ? (proc && !tech ? 'Process Only' : 'Process + Tech') : 'Not Applicable'
  p.meeting = p.specCat === 'Process + Tech' || p.specCat === 'Process Only' ? (st === 'Approved' ? 'Approved' : !st || st === 'Not Initiated' ? 'Not Initiated' : 'Pending') : null
  p.planned = days(v.planned_finish_date ?? endOf(inst))
  p.actual = days(v.sap_actual_end_date ?? v.enovia_actual_end_date)
}

/** SOR Status (pp-3): points raised per part, resolved into one category each; open until resolved. */
const SOR_CLASS: Record<string, string> = { 'Alt Control': 'alt', 'Cost Up': 'cost', Denial: 'vden', 'Not Feasible': 'nfeas' }
function sorCounts(p: Part, inst: FilteredInstance, catRows: Record<string, any>[], cols: { total: string; agree: string; na: string }, points: Record<string, any>[], cls: string, resolved: (r: Record<string, any>) => boolean) {
  for (const f of ['asis', 'alt', 'cost', 'vden', 'nfeas', 'spna']) p[f] = 0
  p.sorApp = !inst.notApplicable
  p.raised = p.sorApp ? catRows.reduce((a, r) => a + num(r[cols.total]), 0) : 0
  let done = 0
  if (p.sorApp && sent(inst)) {
    p.asis = catRows.reduce((a, r) => a + num(r[cols.agree]), 0)
    p.spna = catRows.reduce((a, r) => a + num(r[cols.na]), 0)
    // Q6: Alternate Control counts as agreed (the dashboard's grouping), whatever the tracker files it under.
    for (const r of points) { const f = SOR_CLASS[String(r[cls] ?? '')]; if (f && resolved(r)) { p[f]++; done++ } }
    done += p.asis + p.spna
  }
  p.open = Math.max(0, p.raised - done)
  p.review = !p.sorApp ? null : !sent(inst) || done === 0 ? 'Pending' : p.open === 0 ? 'Completed' : 'In Progress'
  p.agreed = p.asis + p.alt
  p.disagreed = p.cost + p.vden + p.nfeas
  p.appPts = p.raised - p.spna
}
const sorStatus: PageBuilder = (p, inst) => {
  const v = vals(inst)
  // A disagreed point is resolved once MSIL (the PIC) has accepted it with its classification.
  sorCounts(p, inst, rows(v.sor_categories), { total: 'total', agree: 'agree', na: 'not_applicable' }, rows(v.disagreed_points), 'classification', (r) => r.pic_decision === 'Accept')
}

/** Tier 2 Compilation (pp-4): each part's Tier-2 supplier and its class. BOM status and new Tier-2 audits: not in the tracker (Q7, Q9). */
const T2_RANK = ['Red', 'Yellow', 'New', 'Green', 'Other']
const t2Class = (r: Record<string, any>) => (['Red', 'Yellow', 'Green'].includes(r.rag) ? r.rag : /^New/.test(String(r.others_status ?? '')) ? 'New' : 'Other')
const tier2: PageBuilder = (p, inst, { get }) => {
  const T2 = get('T2'), BY = get('T2BY')
  // Q8 (suggested): one row per part — the supplier with the worst class.
  const sup = rows(vals(inst).tier_2_suppliers).filter((r) => !blank(r.code) || !blank(r.name)).sort((a, b) => T2_RANK.indexOf(t2Class(a)) - T2_RANK.indexOf(t2Class(b)))[0]
  if (!sup || !Array.isArray(T2) || !BY) { p.t2 = null; p.t2name = null; p.t2cls = null; p.t2audit = null; p.t2res = null; return }
  const code = `T2-${String(sup.code ?? sup.name)}`
  let ven = BY[code]
  if (!ven) { ven = { code, name: String(sup.name ?? sup.code), cls: t2Class(sup), audit: null, res: null, model: p.model, dept: p.dept }; T2.push(ven); BY[code] = ven }
  p.t2 = code; p.t2name = ven.name; p.t2cls = ven.cls; p.t2audit = ven.audit; p.t2res = ven.res
}
const tier2Hooks: PageHooks = {
  before: (get) => { const T2 = get('T2'), BY = get('T2BY'); if (Array.isArray(T2)) T2.length = 0; if (BY && typeof BY === 'object') for (const k of Object.keys(BY)) delete BY[k] }
}

/** Newness & Mizenboshi (pp-6): newness rank and Mizenboshi points (accepted / rejected / pending). */
const newness: PageBuilder = (p, inst) => {
  const v = vals(inst)
  const score = String(v.newness_score ?? '')
  // Q10 (suggested): a combined score ranks by its highest number; a part without a score is not applicable.
  const ranks = score.split('+').map(Number).filter((n) => n >= 1 && n <= 5)
  p.newApp = !inst.notApplicable && ranks.length > 0
  p.rank = p.newApp ? Math.max(...ranks) : null
  const mz = rows(v.mizenboshi_item_status)
  const tot = (c: string) => (blank(v[`count_${c}`]) ? mz.reduce((a, r) => a + num(r[c]), 0) : num(v[`count_${c}`]))
  p.acc = p.rej = p.pend = p.pts = p.ptsNA = 0
  if (p.newApp && p.rank >= 3) {
    p.acc = tot('accepted'); p.rej = tot('rejected'); p.pend = tot('pending')
    const items = num(v.count_of_mizenboshi_items)
    p.pts = Math.max(items, p.acc + p.rej + p.pend)
    p.ptsNA = p.pts - (p.acc + p.rej + p.pend)
  }
  p.appPts = p.acc + p.rej + p.pend
  p.accPct = p.appPts ? Math.round((p.acc / p.appPts) * 100) : null
  p.rankLabel = !p.newApp ? 'Not applicable' : p.rank >= 3 ? `Rank ${p.rank}` : 'Rank 1–2'
}

/** OT Status (pp-9): OT / Non-OT, OT status, plan and actual dates, delay and Non-OT category, deviation. */
const otStatus: PageBuilder = (p, inst, { get, mrd }) => {
  const v = vals(inst)
  const OCAT = get('OCAT')
  const cat = (r: unknown) => keyOf(OCAT, r) ?? 'oth'
  if (typeof mrd === 'number') p.mrd = mrd
  const msil = v.ot_msil_status, vendor = v.ot_status
  // Non-OT only once MSIL has judged it so; until then the part is OT, pending (rule: the PIC's result counts).
  p.ot = msil !== 'Non-OT'
  p.otPlan = p.otDate = p.otSt = p.oCat = null; p.dev = false; p.otDelay = false
  if (!p.ot) { p.oCat = cat(rows(v.non_ot_rows).find((r) => !blank(r.reason))?.reason); p.dev = v.deviation_raised === 'Yes'; return }
  p.otPlan = days(v.ot_planned_date ?? endOf(inst))
  const actual = days(v.actual_ot_date ?? rows(v.ot_check).at(-1)?.actual_date)
  if (msil === 'OT' && actual !== null) { p.otDate = actual; p.otSt = 'OT Completed' }
  else p.otSt = vendor === 'OT' && actual !== null ? 'Verification Pending' : 'Pending'
  const m = typeof p.mrd === 'number' ? p.mrd : null
  p.otDelay = m !== null && (p.otSt === 'OT Completed' ? p.otDate > m : (p.otPlan ?? -Infinity) > m || m < 0)
  // A delay without a reason given yet counts under Others.
  if (p.otDelay) p.oCat = cat(rows(v.ot_delay_reason).find((r) => !blank(r.reason))?.reason)
}
/** OT Go Ahead (pp-9, OT Status's first view): applicable parts = those needing MSIL's tool go-ahead. */
const otGoAhead: PageBuilder = (p, inst, ctx) => {
  otStatus(p, inst, ctx)
  p.ot = !inst.notApplicable && vals(inst).applicability_of_msil_tool_go_ahead !== 'N'
}
const otHooks: PageHooks = {
  // Q11 (suggested): the tracker's Non-OT reason "OT plan date > system defined target date" is a category of its own.
  before: (get) => {
    const OCAT = get('OCAT'), CATL = get('CATL')
    if (Array.isArray(OCAT) && !OCAT.some((x) => x[0] === 'sys')) OCAT.splice(OCAT.length - 1, 0, ['sys', 'OT Plan Date > System Defined Target Date', 'bad'])
    if (CATL && typeof CATL === 'object') CATL.sys = 'OT Plan Date > System Defined Target Date'
  }
}

/** Part Inspection with Deviation Status (pp-11): first inspection, final result, NG reason, correction / deviation. */
const NG_REASON: Record<string, string> = { Appearance: 'Appearance', Dimension: 'Dimension', Dimensional: 'Dimension', Material: 'Material', Performance: 'Performance', Functional: 'Performance', Regulation: 'Regulation', Regulatory: 'Regulation' }
const partInspection: PageBuilder = (p, inst, { mrd }) => {
  const v = vals(inst)
  const first = rows(v.first_inspection)[0] ?? {}
  const points = rows(v.ng_rows)
  p.iApp = !inst.notApplicable && v.inspection_applicability !== 'No' && v.inspection_applicability !== 'N'
  // Client, Dec 17: an inspection is done once MSIL (the PIC) has given its result; the vendor's alone leaves it pending.
  p.idone = p.iApp && !blank(first.msil_status)
  p.planned = days(first.target_date ?? endOf(inst))
  // Client, Dec 17: "delayed beyond MRD" is against the model's MRD of the page's trial (PP / MPP / Pilot-SOP).
  p.deadline = mrd
  p.actual = p.idone ? days(first.msil_date) : null
  // The PIC's latest result (NG while a correction is open, OK once closed OK), else its first-inspection result.
  const result = String(v.inspection_status ?? first.msil_status ?? '')
  p.res = p.idone ? (result === 'OK' || result === 'NG' ? result : null) : null
  p.first = p.idone && first.msil_status === 'OK'
  const firstNg = points[0]
  p.reason = p.idone && !p.first && firstNg ? NG_REASON[String(firstNg.cat ?? '')] ?? 'Dimension' : null
  const dev = v.deviation_raised === 'Yes'
  p.route = p.idone && !p.first ? (dev ? 'Deviation' : 'Correction') : null
  p.dev = p.route === 'Deviation' ? (v.deviation_approval_status === 'Approved' ? 'Received' : 'Pending') : null
  const open = points.filter((r) => !/^Closed/.test(String(r.pt_status ?? ''))).at(-1)
  p.concern = p.res === 'NG' && open ? String(open.obs ?? open.cat ?? '') : null
  p.action = p.res === 'NG' && open ? String(open.plan ?? '') || null : null
  p.target = p.res === 'NG' && open ? String(open.pt_due ?? '') || null : null
  p.inspDelayed = p.iApp && !p.idone && (p.deadline ?? 1) < 0
  p.corrDelayed = p.res === 'NG' && p.route === 'Correction' && (p.deadline ?? 1) < 0
  p.istat = !p.iApp ? 'Not applicable' : !p.idone ? 'Pending' : p.res ?? 'Pending'
}

/** Part List with Deviation & Special Parts (pp-16): deviations by type, special parts, corrected part. */
const DEV_TYPES: [string, RegExp][] = [['lab', /lab/i], ['ins', /inspect/i], ['sma', /sheet\s*metal|accuracy/i], ['ot', /\bOT\b|off[\s-]*tool/i]]
const partList: PageBuilder = (p, inst, { get }) => {
  const v = vals(inst)
  p.special = v.special_part_applicability === 'Y'
  // Q12: the tracker keeps the deviations as one text list — each type named in it is one deviation, with the part's status.
  const text = String(v.deviation_list ?? '')
  const st = v.deviation_status === 'Approved' ? 'NG' : v.deviation_status === 'Rejected' ? null : 'Pending Approval'
  p.devs = st && text.trim() ? DEV_TYPES.filter(([, re]) => re.test(text)).map(([type]) => ({ type, st })) : []
  p.sup = p.devs.some((d: { st: string }) => d.st === 'NG')
  p.corr = p.corrWhen = p.rv = null
  if (p.sup) {
    const end = (get('PP_END') ?? {})[p.model]
    p.corr = days(v.correction_timeline)
    p.corrWhen = p.corr === null || typeof end !== 'number' ? null : p.corr <= end ? 'Before' : 'After'
    // Q13: no re-verification result in the tracker yet — pending.
    p.rv = 'Pending'
  }
}

// ── MPP ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** SOR Adherence Confirmation (mpp-12): agreed and disagreed SOR points followed up for implementation. */
const sorAdherence: PageBuilder = (p, inst, { mrd }) => {
  const v = vals(inst)
  const sum = rows(v.adherence_summary)
  const dis = rows(v.disagreed_points)
  // The SOR Status part of the page: the points per category, from the adherence summary (agreed, N/A) and the disagreed points (their PP classification).
  for (const f of ['asis', 'alt', 'cost', 'vden', 'nfeas', 'spna']) p[f] = 0
  p.sorApp = !inst.notApplicable
  p.raised = p.sorApp ? sum.reduce((a, r) => a + num(r.sor_total), 0) : 0
  p.spna = sum.reduce((a, r) => a + num(r.na_total), 0)
  p.asis = sum.reduce((a, r) => a + num(r.agreed_total), 0)
  for (const r of dis) { const f = SOR_CLASS[String(r.pp_classification ?? '')] ?? 'cost'; p[f]++ }
  p.agreed = p.asis + p.alt; p.disagreed = p.cost + p.vden + p.nfeas; p.appPts = p.raised - p.spna
  p.open = Math.max(0, p.appPts - p.agreed - p.disagreed)
  p.review = !p.sorApp ? null : !sent(inst) ? 'Pending' : p.open === 0 ? 'Completed' : 'In Progress'
  // Implementation: agreed points implemented / under implementation (summary counts); disagreed points by their status.
  // Q16 (suggested): "Not implemented" is the dashboard's Carry Forward From PP. Q17: no implementation date yet — a point
  // counts as implemented within MRD only while the MRD has not passed.
  const inMrd = typeof mrd === 'number' && mrd >= 0
  const pts: Record<string, any>[] = []
  const push = (cat: string, grp: string, st: string) => pts.push({ cat, grp, st, d: null, ok: st === 'Implemented' && inMrd })
  const agrImpl = sum.reduce((a, r) => a + num(r.agreed_impl), 0), agrUnder = sum.reduce((a, r) => a + num(r.agreed_under), 0)
  for (let k = 0; k < agrImpl; k++) push('asis', 'Agreed', 'Implemented')
  for (let k = 0; k < agrUnder; k++) push('asis', 'Agreed', 'In Progress')
  for (const r of dis) {
    const f = SOR_CLASS[String(r.pp_classification ?? '')] ?? 'cost'
    push(f, f === 'alt' ? 'Agreed' : 'Disagreed', r.status === 'Implemented' ? 'Implemented' : r.status === 'Not implemented' ? 'Carry Forward' : 'In Progress')
  }
  p.pts = pts
  const c = (f: (t: Record<string, any>) => boolean) => pts.filter(f).length
  const IMPL: [string, string][] = [['asis', 'iAsis'], ['alt', 'iAlt'], ['cost', 'iCost'], ['nfeas', 'iNf'], ['vden', 'iVd']]
  for (const [f, m] of IMPL) p[m] = c((t) => t.cat === f && t.st === 'Implemented')
  p.im = c((t) => t.st === 'Implemented'); p.ip = c((t) => t.st === 'In Progress'); p.cf = c((t) => t.st === 'Carry Forward'); p.notIm = p.appPts - p.im
  p.aI = c((t) => t.grp === 'Agreed' && t.st === 'Implemented'); p.aP = c((t) => t.grp === 'Agreed' && t.st === 'In Progress')
  p.dI = c((t) => t.grp === 'Disagreed' && t.st === 'Implemented'); p.dP = c((t) => t.grp === 'Disagreed' && t.st === 'In Progress'); p.dCF = p.cf
  p.imW = c((t) => t.st === 'Implemented' && t.ok); p.imB = p.im - p.imW; p.dApp = p.cost + p.vden + p.nfeas
  p.delta = p.iVd
}

/** Process Audit Status (mpp-5): planned and done audits, NG observations with their closure against target. */
const processAudit: PageBuilder = (p, inst, { get }) => {
  const v = vals(inst)
  const NGS = get('NGS')
  // Q14 (suggested): one audit per part.
  p.paPlan = inst.notApplicable ? 0 : 1
  p.paAct = p.paPlan && (v.audit_completed_pending === 'Completed' || !blank(v.audit_actual_date)) ? 1 : 0
  p.ngs = []
  const raised = days(v.audit_actual_date)
  for (const r of rows(v.ng_observations)) {
    if (blank(r.observation)) continue
    const target = days(r.revised_target_date ?? r.target_date)
    // Closed once MSIL (the PIC) accepts the closure.
    const closed = r.pic_closure_decision === 'Accept' ? days(r.pic_closed_on ?? r.closure_date) : null
    const st = closed !== null ? (target === null || closed <= target ? 'on' : 'late') : target === null || target >= 0 ? 'open' : 'ovd'
    const g = { id: `NG-${String((Array.isArray(NGS) ? NGS.length : p.ngs.length) + 1).padStart(4, '0')}`, p, raised: raised ?? 0, target, closed, st, desc: String(r.observation) }
    if (Array.isArray(NGS)) NGS.push(g)
    p.ngs.push(g)
  }
  const c = (s: string) => p.ngs.filter((g: { st: string }) => g.st === s).length
  p.ngN = p.ngs.length; p.ngOn = c('on'); p.ngLate = c('late'); p.ngOpen = c('open'); p.ngOvd = c('ovd'); p.ngCl = p.ngOn + p.ngLate
}
const processAuditHooks: PageHooks = { before: (get) => { const NGS = get('NGS'); if (Array.isArray(NGS)) NGS.length = 0 } }

/** Homologation Marking Confirmation (mpp-7): applicability, camera, camera implementation and MSIL's verification. */
const homologation: PageBuilder = (p, inst, { mrd }) => {
  const v = vals(inst)
  const cams = rows(v.camera_status)
  const last = cams.at(-1)
  p.hApp = !inst.notApplicable && v.homologation_applicable === 'Y'
  p.mApp = p.hApp && v.regulatory_marking_applicable === 'Y'
  // Q22: "Camera Available" = a camera is in place (Camera available = Y) or one is being put in (considered = Yes).
  const planned = last?.considered === 'Yes'
  p.cam = !p.hApp ? null : v.camera_available === 'Y' || planned ? 'Available' : v.camera_available === 'N' ? 'Not Available' : null
  p.iTgt = null; p.iDate = null; p.iVer = false; p.iSt = null
  if (p.cam === 'Available') {
    if (v.camera_available === 'Y' && !planned) { p.iSt = 'Completed'; p.iVer = true }
    else {
      p.iTgt = days(last?.revised_target_date ?? last?.impl_target_date ?? last?.consider_target_date) ?? (typeof mrd === 'number' ? mrd : null)
      // The vendor's "implemented" completes it; MSIL's verification is the Verification Completed part of it.
      // Q15: no implementation date yet — Completed without a date.
      const done = last?.implemented === 'Yes'
      p.iVer = done && (last?.msil_verification === 'Implemented' || v.msil_verification_latest === 'Implemented')
      p.iSt = done ? 'Completed' : p.iTgt !== null && p.iTgt < 0 ? 'Overdue' : 'Pending'
    }
  }
  p.hA = +p.hApp; p.mA = +p.mApp; p.camY = +(p.cam === 'Available'); p.camN = +(p.cam === 'Not Available')
  p.iC = +(p.iSt === 'Completed'); p.iP = +(p.iSt === 'Pending' || p.iSt === 'Overdue'); p.iO = +(p.iSt === 'Overdue'); p.iV = +p.iVer
  p.one = 1
}

/** OTOP Status (mpp-1): OTOP / Non-OTOP, delay cases, Non-OTOP readiness gap, reason, schedule and deviation. */
const otopMpp: PageBuilder = (p, inst, { get, mrd }) => {
  const v = vals(inst)
  const REASON = get('REASON'), NRD = get('NRD')
  const m = typeof mrd === 'number' ? mrd : 0
  const reasons = rows(v.non_otop_reasons)
  const e: Record<string, any> = (p.o = {})
  // ECN: known from the Non-OTOP reasons ("due to ECN"); a part without one is Non ECN.
  p.ecnC = reasons.some((r) => r.due_to_ecn === 'Y') ? 'ECN' : 'Non ECN'
  const msil = v.otop_msil_status
  e.otop = msil !== 'Non-OTOP'
  e.tgt = m - 14
  if (e.otop) {
    e.plan = days(v.otop_planned_end_date ?? endOf(inst))
    e.dly = e.plan !== null && e.plan > e.tgt && e.plan < m
    // Q18: the tracker's delay reasons map to the dashboard's by name; one it doesn't have is left out of the breakdown.
    e.dr = e.dly ? keyOf(REASON, rows(v.otop_delay_reason).find((r) => !blank(r.reason))?.reason) : null
    e.done = msil === 'OTOP' ? days(v.otop_actual_end_date ?? v.otop_latest_actual) : null
  } else {
    const nr = String(v.otop_nonotop_reason ?? '')
    const brk = new Set(reasons.map((r) => r.breakup))
    e.nrd = /Tool & Process/.test(nr) || (brk.has('Tool Not Ready') && brk.has('Process Not Ready')) ? 'bnr' : /Process/.test(nr) || brk.has('Process Not Ready') ? 'pnr' : 'tnr'
    const first = reasons.find((r) => !blank(r.nonotop_reason))?.nonotop_reason
    e.nr = keyOf(REASON, Array.isArray(first) ? first[0] : first)
    e.sched = days(v.otop_next_target)
    e.sna = e.sched === null
    e.devS = ['Approved', 'Pending', 'Rejected'].includes(v.deviation_approval_status) ? v.deviation_approval_status : 'Pending'
  }
  // OTOP Status Alignment: the vendor declared OTOP, MSIL judged Non-OTOP.
  e.vOtop = !e.otop && v.otop_status === 'OTOP'
  const ec = p.ecnC === 'ECN'
  p.one = 1; p.ecP = flag(ec); p.necP = flag(!ec); p.eo = flag(e.otop); p.en = flag(!e.otop); p.nE = flag(!e.otop && ec); p.nN = flag(!e.otop && !ec)
  p.edR = p.en; p.edA = flag(e.devS === 'Approved'); p.edP = flag(e.devS === 'Pending'); p.edJ = flag(e.devS === 'Rejected'); p.edy = flag(e.dly)
  if (Array.isArray(NRD)) for (const [k] of NRD) p[k] = flag(!e.otop && e.nrd === k)
  p.esna = flag(!e.otop && e.sna); p.esby = flag(!e.otop && !e.sna)
  if (Array.isArray(REASON)) for (const [k] of REASON) { p[`n_${k}`] = flag(!e.otop && e.nr === k); p[`d_${k}`] = flag(e.dly && e.dr === k) }
  p.evm = flag(e.vOtop)
}

// ── Pilot / SOP ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** PPVT Confirmation (sop-15d): scope, PPVT result, NG concern, MSIL's requirement and the NG correction. */
const REQ: Record<string, string> = { 'Re-PPVT': 'Re-PPVT', 'Counter Measure Verification': 'Counter Measure Verification', 'OK As It Is': 'OK As-Is' }
const ppvt: PageBuilder = (p, inst) => {
  const v = vals(inst)
  const msilScope = v.scope === 'MSIL scope'
  // A part without a scope yet counts under Vendor scope (the vendor's PPVT comes first in both).
  p.sc = msilScope ? 'MSIL' : 'Vendor'
  // The PPVT result as MSIL has it (rule: MSIL's result counts): the first round on MSIL's "Re-PPVT / Countermeasure
  // Verification / OK As it Is" list — its status once the round reached MSIL (both scopes). Pending until then.
  // A round without a requirement (OK) counts once MSIL has it: MSIL's own PPVT (MSIL scope), or the case closed by MSIL
  // (Vendor scope).
  const judged = rows(v.msil_requirement).find((r) => !blank(r.shown_status))
  const own = rows(msilScope ? v.msil_ppvt : v.vendor_ppvt).find((r) => !blank(r.overall_status))
  const closed = inst.status === 'Approved' || v.cycle_status === 'Closed'
  const ov = String(judged?.shown_status ?? (own && (msilScope || (closed && own.overall_status === 'OK')) ? own.overall_status : ''))
  const first = rows(msilScope && rows(v.msil_ppvt).some((r) => !blank(r.ppvt_actual_date)) ? v.msil_ppvt : v.vendor_ppvt).find((r) => !blank(r.ppvt_actual_date))
  p.pvd = ov && first ? days(first.ppvt_actual_date) : null
  p.st = !ov ? null : ov === 'OK' ? 'OK' : 'NG'
  p.cat = p.cr = p.tgt = p.cor = null
  let q = false, cap = false
  if (p.st === 'NG') {
    // Q19 (suggested): "Both NG" counts under Quality and under Capacity.
    q = ov === 'Quality NG' || ov === 'Both NG'; cap = ov === 'Capacity NG' || ov === 'Both NG'
    p.cat = q && cap ? 'Quality & Capacity' : q ? 'Quality' : 'Capacity'
    p.cr = REQ[String(rows(v.msil_requirement).filter((r) => !blank(r.requirement)).at(-1)?.requirement ?? '')] ?? null
    const tg = [first?.quality_target_date, first?.capacity_target_date].map(days).filter((d): d is number => d !== null)
    p.tgt = tg.length ? Math.min(...tg) : null
    // Corrected once the latest PPVT round is OK (or MSIL closed the cycle): on the closure date, else that round's date.
    if (v.all_ok === 'Yes' || v.cycle_status === 'Closed') { const d = days(v.closure_date) ?? days(rows(msilScope ? v.msil_ppvt : v.vendor_ppvt).at(-1)?.ppvt_actual_date) ?? 0; p.cor = Math.min(0, d) }
  }
  const o = flag
  p.one = 1; p.ven = o(p.sc === 'Vendor'); p.msil = o(p.sc === 'MSIL'); p.ok = o(p.st === 'OK'); p.ng = o(p.st === 'NG')
  p.q = o(q); p.c = o(cap); p.rp = o(p.cr === 'Re-PPVT'); p.cmv = o(p.cr === 'Counter Measure Verification'); p.oka = o(p.cr === 'OK As-Is')
  p.corr = o(p.ng && p.cor !== null); p.open = o(p.ng && p.cor === null); p.ovd = o(p.open && p.tgt !== null && p.tgt < 0)
  // No PPVT result yet: pending.
  p.dn = o(p.ok || p.corr); p.pd = o(!p.dn); p.cmp = p.dn ? 'Done' : 'Pending'
}

// ── Page tables ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Page file → its builder. */
export const PAGE_BUILDERS: Record<string, PageBuilder> = {
  'parts-drawing-confirmation_1.html': partsDrawing,
  'spec-meeting-confirmation_1.html': specMeeting,
  'sor-status.html': sorStatus,
  'tier-2-compilation.html': tier2,
  'newness-mizenboshi-status.html': newness,
  'otop-status.html': otStatus,
  'ot-go-ahead.html': otGoAhead,
  'part-inspection-deviation-status.html': partInspection,
  'part-inspection-deviation-status-mpp.html': partInspection,
  'part-list-deviation-special-parts.html': partList,
  'sor-adherence-confirmation.html': sorAdherence,
  'process-audit.html': processAudit,
  'homologation-marking-confirmation.html': homologation,
  'otop-status-mpp.html': otopMpp,
  'ppvt-confirmation.html': ppvt
}
/** Page file → page-level work before / after its builder runs on every part. */
export const PAGE_HOOKS: Record<string, PageHooks> = {
  'tier-2-compilation.html': tier2Hooks,
  'otop-status.html': otHooks,
  'ot-go-ahead.html': otHooks,
  'process-audit.html': processAuditHooks
}

/** What a page still shows from its sample data, or counts by a rule the client has yet to confirm (shown above the page). */
export const PAGE_NOTES: Record<string, string[]> = {
  'parts-drawing-confirmation_1.html': ['Actual date: the day the drawing was marked Available (no actual-date field yet)'],
  'spec-meeting-confirmation_1.html': ['"Data Pending Updating" counts as Data Update Pending; a tech-only meeting as Process + Tech'],
  'sor-status.html': ['Alternate Control counts as agreed'],
  'tier-2-compilation.html': ['Sample: BOM status and New Tier-2 audit status / result (not in the tracker yet)', 'One supplier per part: the one with the worst class'],
  'newness-mizenboshi-status.html': ['A combined score ranks by its highest number; no score = not applicable'],
  'ot-go-ahead.html': ['Applicable = MSIL tool go-ahead applicable (blank counts as applicable)'],
  'otop-status.html': ['Not judged by MSIL yet = OT, pending; a delay without a reason counts under Others'],
  'part-list-deviation-special-parts.html': ['Deviation types read from the deviation list text; re-verification shown as Pending (not in the tracker yet)'],
  'sor-adherence-confirmation.html': ['No implementation dates yet: "within MRD" only while the MRD has not passed'],
  'process-audit.html': ['One audit per part'],
  'part-inspection-deviation-status.html': ['Done once MSIL has given its result; delayed against the trial\'s MRD'],
  'part-inspection-deviation-status-mpp.html': ['Done once MSIL has given its result; delayed against the trial\'s MRD'],
  'homologation-marking-confirmation.html': ['Camera available = in place or being put in; no implementation date yet'],
  'otop-status-mpp.html': ['ECN known only from Non-OTOP reasons; "Source Selection Delay" is not a tracker reason'],
  'ppvt-confirmation.html': ['Result = the first round as MSIL has it (its requirement list, MSIL\'s own PPVT, or an OK case MSIL closed); pending until then; no scope yet = Vendor scope; Both NG counts under Quality and Capacity']
}

// ── Summary dashboards ───────────────────────────────────────────────────────────────────────────────────────────────

/** Summary pages' activity keys (their ACTS list) → the tracker's activity, where it has one. */
export const SUMMARY_ACTIVITIES: Record<string, string> = { pdc: 'pp-1', spec: 'pp-2', sor: 'pp-3', t2: 'pp-4', new: 'pp-6', ot: 'pp-9', pid: 'pp-11', pld: 'pp-16' }
/** A summary page's status of one activity for one part: OK, NG, U/I (under way) or Not Ready (not started). */
export function summaryStatus(inst: FilteredInstance | undefined): 'OK' | 'NG' | 'U/I' | 'Not Ready' {
  if (!inst) return 'Not Ready'
  if (inst.notApplicable) return 'OK'
  const v = vals(inst)
  // NG on the summary: MSIL's NG result (inspection) or Non-OT judgement, whatever the form's state.
  if (v.inspection_status === 'NG' || v.ot_msil_status === 'Non-OT') return 'NG'
  if (inst.status === 'Approved') return 'OK'
  return !inst.entry || inst.status === 'NotStarted' || inst.status === 'Draft' ? 'Not Ready' : 'U/I'
}
/** Planned to be finished by today (its planned end has passed). */
export const summaryPlanned = (inst: FilteredInstance | undefined) => { const d = inst ? days(endOf(inst)) : null; return d !== null && d <= 0 }

/** Where every dashboard takes a part's MSIL / Proprietary from (Q1, suggested): Part classification in Parts Drawing Confirmation. */
export const PART_CLASSIFICATION = { activity: 'pp-1', field: 'part_classification' }
