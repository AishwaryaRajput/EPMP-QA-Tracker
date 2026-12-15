/**
 * SOR Adherence showcase (client, Dec 15): 10 e Vitara parts, each with a closed PP SOR (named categories, real
 * disagreed points accepted by PIC, SIC and DPM with a classification) and an SOR Adherence form at one step:
 * seven with the vendor (not started → sent back), two with the PIC, one closed.
 *
 * The SOR Adherence tables are built exactly as the form builds them from the PP SOR (adherence summary: one row per
 * category; agreed points under implementation: one row per counted point; disagreed points: one row per PP disagreed
 * point, same Sl.), so every example opens without warnings and its numbers add up.
 */
import type { ActivityDefinition } from '../domain'
import { addDays, decideRow, reviewEntryState, startReview } from '../engine'

/** One SOR category of the PP SOR: its counts (agree + disagree + not applicable = total) and its disagreed points. */
interface SorCategory {
  name: string
  total: number
  agree: number
  notApplicable: number
  /** The disagreed points: requirement, the vendor's reason, MSIL's classification at PP. */
  points: { requirement: string; reason: string; classification: 'Alt Control' | 'Not Feasible' | 'Denial' | 'Cost Up' }[]
}

const MATERIAL: SorCategory = {
  name: 'Material specification', total: 6, agree: 4, notApplicable: 0,
  points: [
    { requirement: 'Bracket body in JIS G3141 SPCC-SD cold-rolled sheet, 2.0 mm.', reason: 'Proposing IS 513 CR2 (same yield strength, local mill, 6 weeks shorter lead time).', classification: 'Alt Control' },
    { requirement: 'Fasteners to be property class 10.9 with flange.', reason: 'Class 8.8 meets the joint load with 1.9 safety factor; 10.9 adds cost and lead time.', classification: 'Cost Up' }
  ]
}
const SURFACE: SorCategory = {
  name: 'Surface treatment', total: 5, agree: 3, notApplicable: 1,
  points: [
    { requirement: 'Zinc-nickel plating, 8 µm minimum on all faces.', reason: 'Our plating line holds 6 µm; 8 µm needs outsourced plating at an extra 4 days per lot.', classification: 'Cost Up' }
  ]
}
const DIMENSIONAL: SorCategory = {
  name: 'Dimensional tolerance', total: 7, agree: 5, notApplicable: 0,
  points: [
    { requirement: 'Mounting hole position ±0.10 mm to datum A.', reason: 'Present die gives ±0.15 mm; ±0.10 mm needs a CNC re-machining step.', classification: 'Alt Control' },
    { requirement: 'Flatness 0.2 mm over the full mounting face.', reason: 'Achievable only after a stress-relief step not in the current process.', classification: 'Not Feasible' }
  ]
}
const TESTING: SorCategory = {
  name: 'Testing & validation', total: 4, agree: 2, notApplicable: 1,
  points: [
    { requirement: 'Salt spray test 480 h on every lot.', reason: 'In-house chamber runs 240 h; propose 240 h per lot plus 480 h quarterly at an external lab.', classification: 'Alt Control' }
  ]
}
const PACKAGING: SorCategory = {
  name: 'Packaging & labelling', total: 3, agree: 2, notApplicable: 0,
  points: [
    { requirement: 'Returnable trolley with VCI cover from MPP.', reason: 'Trolley design awaits approval; corrugated box with VCI bag until then.', classification: 'Denial' }
  ]
}

/** What the vendor has done on the SOR Adherence form (the counts and statuses are kept consistent). */
interface Fill {
  /** Agreed points: how many of each category's agreed points are still under implementation (blank = not given). */
  agreedUnder?: number[]
  /** Status at MPP of each disagreed point, in Sl. order (missing = not marked yet). */
  status?: ('Implemented' | 'Under implementation' | 'Not implemented' | undefined)[]
  /** Leave the target date and remark of the first point under implementation blank (still to fill). */
  underIncomplete?: boolean
  /** Days from the MPP MRD for the target dates (negative = before the MRD). */
  targetOffset?: number
  /** MSIL's classification at MPP, per disagreed point (blank = still to give). */
  mppClassification?: (string | undefined)[]
}

export interface SoraShowcaseCase {
  partNo: string
  partName: string
  department: string
  categories: SorCategory[]
  fill: Fill
  state: 'Draft' | 'Submitted' | 'Sent back' | 'Approved'
  /** One line for the history: what this example shows. */
  note: string
  /** The PIC's send-back comment (Sent back). */
  sentBack?: string
}

export const SORA_SHOWCASE: SoraShowcaseCase[] = [
  {
    partNo: '71931-M99W10', partName: 'Front Bumper Bracket LH', department: 'Body', categories: [MATERIAL, SURFACE],
    fill: {}, state: 'Draft', note: 'not started: summary and disagreed points pulled from the PP SOR, the vendor fills the rest'
  },
  {
    partNo: '71932-M99W10', partName: 'Front Bumper Bracket RH', department: 'Body', categories: [MATERIAL, DIMENSIONAL],
    fill: { agreedUnder: [1, 2] }, state: 'Draft', note: 'agreed points split; disagreed points still to mark'
  },
  {
    partNo: '36610-M99W20', partName: 'Battery Harness Clamp', department: 'Electrical', categories: [DIMENSIONAL, TESTING],
    fill: { agreedUnder: [1, 0], status: ['Implemented', 'Under implementation', 'Not implemented'], underIncomplete: true },
    state: 'Draft', note: 'a point under implementation still needs its target date and remark'
  },
  {
    partNo: '36620-M99W20', partName: 'Motor Cable Bracket', department: 'Electrical', categories: [SURFACE, TESTING, PACKAGING],
    fill: { agreedUnder: [0, 1, 0], status: ['Implemented', 'Under implementation', 'Implemented'], targetOffset: -20 },
    state: 'Draft', note: 'complete, ready to submit'
  },
  {
    partNo: '13710-M99W30', partName: 'Coolant Pump Bracket', department: 'Engine', categories: [MATERIAL, DIMENSIONAL],
    fill: { agreedUnder: [2, 1], status: ['Implemented', 'Under implementation', 'Under implementation', 'Implemented'], targetOffset: 12 },
    state: 'Draft', note: 'complete, but target dates fall after the MPP MRD (warning)'
  },
  {
    partNo: '13720-M99W30', partName: 'Radiator Support Stay', department: 'Engine', categories: [MATERIAL, TESTING],
    fill: { agreedUnder: [1, 1], status: ['Implemented', 'Not implemented', 'Under implementation'], targetOffset: -10 },
    state: 'Sent back', note: 'sent back by MSIL: correct and resubmit',
    sentBack: 'Point 1.2 (class 10.9 fasteners) is marked Not implemented: give the plan to implement it, or mark it Under implementation with a target date. Point 2.1: share the 240 h salt spray report.'
  },
  {
    partNo: '84611-M99W40', partName: 'Door Mirror Base', department: 'Body', categories: [SURFACE, PACKAGING],
    fill: { agreedUnder: [0, 0], status: ['Implemented', 'Implemented'] },
    state: 'Draft', note: 'every disagreed point implemented (full conversion), ready to submit'
  },
  {
    partNo: '74811-M99W50', partName: 'Console Side Panel', department: 'Interior', categories: [MATERIAL, SURFACE],
    fill: { agreedUnder: [1, 0], status: ['Implemented', 'Under implementation', 'Implemented'], targetOffset: -15 },
    state: 'Submitted', note: 'submitted: MSIL to give the classification at MPP'
  },
  {
    partNo: '75311-M99W60', partName: 'Floor Carpet Clip', department: 'Interior', categories: [DIMENSIONAL, PACKAGING],
    fill: { agreedUnder: [1, 0], status: ['Implemented', 'Implemented', 'Under implementation'], targetOffset: -8, mppClassification: ['Ok As Is', 'Alt Control', undefined] },
    state: 'Submitted', note: 'submitted: MSIL has classified two of three points'
  },
  {
    partNo: '38711-M99W70', partName: 'Charging Socket Cover', department: 'Electrical', categories: [TESTING, PACKAGING],
    fill: { agreedUnder: [0, 0], status: ['Implemented', 'Implemented'], mppClassification: ['Alt Control', 'Ok with Cost Up'] },
    state: 'Approved', note: 'closed: approved by MSIL'
  }
]

const sl = (ci: number, p: number) => `${ci + 1}.${p}`

/** The closed PP SOR for a showcase part: categories and every disagreed point accepted by PIC, SIC and DPM. */
export function soraPpSorValues(c: SoraShowcaseCase, ppMrd: string): Record<string, any> {
  const day = (d: number, hh: string) => `${addDays(ppMrd, d)}T${hh}:00Z`
  return {
    sor_categories: c.categories.map((k) => ({ sor_category_name: k.name, total: k.total, agree: k.agree, disagree: k.points.length, not_applicable: k.notApplicable })),
    disagreed_points: c.categories.flatMap((k, ci) => k.points.map((pt, pi) => ({
      _sl: sl(ci, pi + 1), category: k.name, requirement: pt.requirement, reason: pt.reason,
      pic_decision: 'Accept', classification: pt.classification, pic_remark: 'Accepted: alternative reviewed with the design team.',
      sic_decision: 'Accept', sic_comment: '', dpm_decision: 'Accept', dpm_comment: '',
      _stage: 3,
      _log: [
        { at: day(-70, '10:00'), by: 'Vendor', action: 'Sent' },
        { at: day(-66, '11:30'), by: 'PIC', action: 'Accept' },
        { at: day(-63, '15:00'), by: 'SIC', action: 'Accept' },
        { at: day(-60, '12:00'), by: 'DPM', action: 'Accept' }
      ]
    })))
  }
}

const AGREED_UNDER_TEXT = [
  { point: 'Weld nut torque check added to the control plan.', delay: 'Torque tool on order; delivery due before MPP.' },
  { point: 'Part marking with date code on the non-visible face.', delay: 'Marking pin for the new die in manufacture.' },
  { point: 'Gauge for hole position at the end of line.', delay: 'Gauge design approved; tool room slot booked.' }
]

/** The SOR Adherence form values for a showcase part, built as the form builds them from the PP SOR. */
export function soraValues(c: SoraShowcaseCase, mppMrd: string): Record<string, any> {
  const f = c.fill
  const target = addDays(mppMrd, f.targetOffset ?? -20)
  // Disagreed points: one row per PP disagreed point, same Sl.
  let firstUnder = true
  let k = 0
  const disagreed = c.categories.flatMap((cat, ci) => cat.points.map((pt, pi) => {
    const status = f.status?.[k]
    const mpp = f.mppClassification?.[k]
    k++
    const row: Record<string, any> = { _sl: sl(ci, pi + 1), pp_category: cat.name, sor_point: pt.requirement, disagree_reason: pt.reason, pp_classification: pt.classification }
    if (status) row.status = status
    if (status === 'Under implementation') {
      const blank = f.underIncomplete && firstUnder
      firstUnder = false
      if (!blank) {
        row.target_date = target
        row.remark = 'Change approved; parts from the corrected process from the MPP lot onwards.'
      }
    }
    if (mpp) row.mpp_classification = mpp
    return row
  }))
  const count = (cat: SorCategory, s: string) => {
    const ci = c.categories.indexOf(cat)
    return disagreed.filter((r) => r.pp_category === cat.name && r._sl.startsWith(`${ci + 1}.`) && r.status === s).length
  }
  // Adherence summary: one row per PP category; the vendor splits the agreed points, the disagreed split is counted.
  const summary = c.categories.map((cat, ci) => {
    const under = f.agreedUnder?.[ci]
    const row: Record<string, any> = {
      sor_category: cat.name, sor_total: cat.total, na_total: cat.notApplicable, agreed_total: cat.agree, disagreed_total: cat.points.length,
      disagreed_impl: count(cat, 'Implemented'), disagreed_under: count(cat, 'Under implementation'), disagreed_not_impl: count(cat, 'Not implemented')
    }
    if (under !== undefined) {
      row.agreed_under = under
      row.agreed_impl = cat.agree - under
    }
    return row
  })
  // Agreed points under implementation: one row per counted point.
  const agreedUnder = c.categories.flatMap((cat, ci) => Array.from({ length: f.agreedUnder?.[ci] ?? 0 }, (_, p) => ({
    sor_category: cat.name, _sl: sl(ci, p + 1),
    sor_point: AGREED_UNDER_TEXT[(ci + p) % AGREED_UNDER_TEXT.length].point,
    delay_reason: AGREED_UNDER_TEXT[(ci + p) % AGREED_UNDER_TEXT.length].delay,
    target_date: target
  })))
  return { adherence_summary: summary, agreed_under_points: agreedUnder, disagreed_points: disagreed }
}

// ── SOR confirmation (PP SOR, pp-3) showcase: one part per step of its point review (client, Dec 15) ─────────────────
// The vendor lists its categories and the points it disagrees with; MSIL decides each point, PIC → SIC → DPM, the whole
// set moving together; a point sent back goes to the vendor (or from the SIC back to the PIC). The points' states are
// made by the app's own review steps (startReview / decideRow), so each example is exactly what the flow produces.

type SorStep =
  | 'empty' | 'categories' | 'ready' // with the vendor, before the first send
  | 'pic' | 'picPartly' | 'picSentBack' // the PIC decides each point; one sent back to the vendor
  | 'sic' | 'sicToPic' | 'sicToVendor' // the SIC decides; one point back to the PIC / to the vendor
  | 'dpm' // the DPM decides
  | 'dpmToPic' // the DPM sent a point back to the PIC
  | 'approved' // every point accepted by the PIC, the SIC and the DPM

/** Category sets for the other sample parts' SOR confirmation (client, Dec 16: real points, not "Disagreed point 1"). */
export const SOR_CATEGORY_SETS: SorCategory[][] = [[MATERIAL, SURFACE], [DIMENSIONAL, TESTING], [MATERIAL, PACKAGING], [SURFACE, DIMENSIONAL], [TESTING, PACKAGING]]

export interface SorConfCase {
  partNo: string
  partName: string
  department: string
  categories: SorCategory[]
  step: SorStep
  note: string
}

export const SOR_CONF_SHOWCASE: SorConfCase[] = [
  { partNo: '71941-M99X10', partName: 'Rear Bumper Bracket LH', department: 'Body', categories: [MATERIAL, SURFACE], step: 'empty', note: 'not started: the vendor lists its SOR categories' },
  { partNo: '71942-M99X10', partName: 'Rear Bumper Bracket RH', department: 'Body', categories: [MATERIAL, DIMENSIONAL], step: 'categories', note: 'categories in: the disagreed points to describe' },
  { partNo: '36630-M99X20', partName: 'DC-DC Converter Bracket', department: 'Electrical', categories: [DIMENSIONAL, TESTING], step: 'ready', note: 'complete, ready to send to MSIL' },
  { partNo: '36640-M99X20', partName: 'Junction Box Cover', department: 'Electrical', categories: [SURFACE, TESTING, PACKAGING], step: 'pic', note: 'sent: the PIC decides each point' },
  { partNo: '13730-M99X30', partName: 'Motor Mount Stay', department: 'Engine', categories: [MATERIAL, DIMENSIONAL], step: 'picPartly', note: 'the PIC has decided one point, the rest to decide' },
  { partNo: '13740-M99X30', partName: 'Reducer Cover Plate', department: 'Engine', categories: [MATERIAL, TESTING], step: 'picSentBack', note: 'one point sent back to the vendor by MSIL' },
  { partNo: '84621-M99X40', partName: 'Door Mirror Cover', department: 'Body', categories: [SURFACE, PACKAGING], step: 'sic', note: 'every point accepted by the PIC: the SIC decides' },
  { partNo: '74821-M99X50', partName: 'Console Rear Panel', department: 'Interior', categories: [MATERIAL, SURFACE], step: 'sicToPic', note: 'the SIC sent one point back to the PIC' },
  { partNo: '75321-M99X60', partName: 'Floor Mat Hook', department: 'Interior', categories: [DIMENSIONAL, PACKAGING], step: 'sicToVendor', note: 'the SIC sent one point back to the vendor' },
  { partNo: '38721-M99X70', partName: 'Charging Lid Hinge', department: 'Electrical', categories: [TESTING, PACKAGING], step: 'dpm', note: 'accepted by the PIC and the SIC: the DPM decides' },
  { partNo: '38731-M99X80', partName: 'Charging Lid Spring', department: 'Electrical', categories: [MATERIAL, TESTING], step: 'dpmToPic', note: 'the DPM sent one point back to the PIC' }
]

/** SOR confirmation values and state for a showcase part, `today` = the app's date (the review dated before it). */
export function sorConfEntry(def: ActivityDefinition, c: SorConfCase, today: string): { values: Record<string, any>; state: 'Draft' | 'Submitted' | 'Sent back' | 'Approved' } {
  if (c.step === 'empty') return { values: {}, state: 'Draft' }
  const field = def.fields.find((f) => f.key === 'disagreed_points')!
  const at = (d: number, hh: string) => `${addDays(today, d)}T${hh}:00.000Z`
  const categories = c.categories.map((k) => ({ sor_category_name: k.name, total: k.total, agree: k.agree, disagree: k.points.length, not_applicable: k.notApplicable }))
  const described = c.step !== 'categories'
  let rows: Record<string, any>[] = c.categories.flatMap((k, ci) => k.points.map((pt, pi) => ({
    category: k.name, _sl: sl(ci, pi + 1), ...(described ? { requirement: pt.requirement, reason: pt.reason } : {})
  })))
  if (c.step === 'categories' || c.step === 'ready') return { values: { sor_categories: categories, disagreed_points: rows }, state: 'Draft' }
  // Sent by the vendor: every point waits for the PIC.
  rows = startReview(def, { sor_categories: categories, disagreed_points: rows }, undefined, at(-6, '10:00')).disagreed_points
  const decide = (i: number, persona: string, edits: Record<string, any>, when: string) => {
    const r = decideRow(field, rows[i], persona, edits, when)
    if (!r.row) throw new Error(`SOR showcase ${c.partNo}: ${persona} on point ${i + 1}: ${r.error}`)
    rows[i] = r.row
  }
  const pt = (i: number) => c.categories.flatMap((k) => k.points)[i]
  const accept = (i: number, when = at(-4, '11:30')) => decide(i, 'PIC', { pic_decision: 'Accept', classification: pt(i).classification, pic_remark: 'Accepted: alternative reviewed with the design team.' }, when)
  const n = rows.length
  if (c.step === 'picPartly') accept(0)
  if (c.step === 'picSentBack') {
    accept(0)
    decide(1, 'PIC', { pic_decision: 'Send back', pic_remark: 'Give the joint calculation for class 8.8 and the torque audit result.' }, at(-3, '15:00'))
    for (let i = 2; i < n; i++) accept(i)
  }
  if (['sic', 'sicToPic', 'sicToVendor', 'dpm', 'dpmToPic'].includes(c.step)) for (let i = 0; i < n; i++) accept(i)
  if (c.step === 'sicToPic' || c.step === 'sicToVendor' || c.step === 'dpm' || c.step === 'dpmToPic') {
    for (let i = 0; i < n; i++) {
      if (i === 1 && c.step === 'sicToPic') decide(i, 'SIC', { sic_decision: 'Reject', sic_route: 'Send back to PIC', sic_comment: 'Classification should be Cost Up, not Alt Control: recheck with purchase.' }, at(-2, '12:00'))
      else if (i === 0 && c.step === 'sicToVendor') decide(i, 'SIC', { sic_decision: 'Reject', sic_route: 'Send back to Vendor', sic_comment: 'Share the tolerance study for the present die before we accept ±0.15 mm.' }, at(-2, '12:00'))
      else decide(i, 'SIC', { sic_decision: 'Accept', sic_comment: '' }, at(-2, '12:00'))
    }
  }
  if (c.step === 'dpmToPic') {
    for (let i = 0; i < n; i++) {
      if (i === 1) decide(i, 'DPM', { dpm_decision: 'Reject', dpm_comment: 'Class 8.8 is not accepted on the motor mount joint: keep 10.9 and give the cost impact.' }, at(-1, '17:00'))
      else decide(i, 'DPM', { dpm_decision: 'Accept', dpm_comment: '' }, at(-1, '17:00'))
    }
  }
  if (c.step === 'approved') {
    for (let i = 0; i < n; i++) accept(i)
    for (let i = 0; i < n; i++) decide(i, 'SIC', { sic_decision: 'Accept', sic_comment: '' }, at(-2, '12:00'))
    for (let i = 0; i < n; i++) decide(i, 'DPM', { dpm_decision: 'Accept', dpm_comment: '' }, at(-1, '17:00'))
  }
  const values = { sor_categories: categories, disagreed_points: rows }
  return { values, state: reviewEntryState(def, values) ?? 'Submitted' }
}
