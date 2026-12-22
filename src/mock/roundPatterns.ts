/**
 * Round patterns for the Activity Builder ("+ Add rounds"): a whole activity that runs in rounds, taken from a configured
 * activity of the prototype so that it looks and behaves exactly like it, with the Admin's names and choices.
 *
 *  - Inspection rounds (Part inspection): a first inspection by the Vendor and the PIC; an NG opens round 1 of NG
 *    points (plan, target date, closure, each accepted by the PIC); a re-inspection closes the round; points still open
 *    move to round 2, and so on until every point is closed. One round is defined once and repeats by itself.
 *  - Verification cycles (PPVT Confirmation): the Vendor's check and the PIC's own check (MSIL scope) in cards; NG → the
 *    PIC's requirement (repeat both / verify the countermeasure only / OK as it is) opens the next cycle, and so on.
 *
 * Every field gets a fresh key (engine/blocks), so a pattern never clashes with the activity's own fields and can be
 * added to any activity. Everything it adds stays an ordinary field or setting, editable afterwards. Kept here (seed
 * data) so no activity id or field key is written in the Builder's code.
 */
import type { ActivityDefinition, FieldDefinition, MyDashboard } from '../domain'
import { freePrefix, rekeyBlock, renameRefs, type BlockActivityPatch } from '../engine/blocks'
import { msilStarterDashboards } from './dashboardStarters'
import { SEED_ACTIVITIES } from './index'

export type RoundPatternId = 'inspection' | 'cycles'

export interface InspectionRoundsOptions {
  /** The first check (one row: dates, results of the Vendor and the PIC). */
  firstLabel: string
  /** The NG points table (one row per point, grouped by round). */
  pointsLabel: string
  /** The re-check that closes each round (one row per round). */
  recheckLabel: string
  /** The status shown at the top of the form. */
  headlineLabel: string
  /** The NG categories (the points' first choice). */
  categories: string[]
  /** Who may raise NG points. */
  raisedBy: 'Both' | 'PIC' | 'Vendor'
  /** Ask for a deviation (E-Doc) when a correction timeline is after the MRD. */
  deviation: boolean
}

export interface VerificationCyclesOptions {
  /** The check's name, used wherever the source says "PPVT" (e.g. "Vendor PPVT", "Re-PPVT"). */
  checkName: string
  /** Who checks and closes in MSIL scope: always the PIC in the source; kept as is. */
}

export interface RoundPattern<O> {
  id: RoundPatternId
  title: string
  /** Where it comes from, for the Admin ("Works exactly like …"). */
  like: string
  /** The steps of one round, in the Admin's words (shown as a small flow). */
  steps: string[]
  /** What repeats. */
  repeat: string
  defaults: O
}

const INSPECTION_SOURCE = 'pp-11'
const CYCLES_SOURCE = 'sop-15d'

export const INSPECTION_PATTERN: RoundPattern<InspectionRoundsOptions> = {
  id: 'inspection',
  title: 'Inspection rounds',
  like: 'Part inspection with deviation status',
  steps: ['First inspection (Vendor, then PIC)', 'NG → round 1 of NG points', 'Vendor: plan and target date per point', 'PIC accepts or sends back', 'Vendor closes, PIC accepts', 'Re-inspection'],
  repeat: 'Points still open after the re-inspection move to round 2, then 3 … until every point is closed. You set up one round; it repeats by itself.',
  defaults: {
    firstLabel: 'First inspection', pointsLabel: 'Correction rounds', recheckLabel: 'Re-inspection', headlineLabel: 'Part inspection',
    categories: ['Appearance', 'Dimension', 'Material', 'Performance', 'Regulation'], raisedBy: 'Both', deviation: true
  }
}

export const CYCLES_PATTERN: RoundPattern<VerificationCyclesOptions> = {
  id: 'cycles',
  title: 'Verification cycles',
  like: 'PPVT Confirmation',
  steps: ['PIC marks the scope', 'Vendor check (one card per cycle)', 'MSIL scope: PIC’s own check', 'NG: action plan per NG, PIC accepts, Vendor closes', 'PIC’s requirement: repeat / verify countermeasure / OK as it is'],
  repeat: 'A repeat or a countermeasure verification opens the next cycle (Re-… 1, 2, 3 …) with the same cards. You set up one cycle; it repeats by itself.',
  defaults: { checkName: 'PPVT' }
}

/**
 * The activity settings a pattern brings with it (each only where the activity has none yet). Identity, timeline and
 * dependencies are the activity's own (Basics, Timeline).
 */
const CARRIED: (keyof ActivityDefinition)[] = [
  'headline', 'followVendorPlan', 'delayPopup', 'deviationFlow', 'ryg', 'deviation', 'sendBackWhen', 'approveWhen', 'approveHint', 'approveLabel',
  'outsideView', 'progressSteps', 'allowNotApplicable', 'canReferenceOtherActivities', 'lockWhen', 'showSectionTitles', 'groupReviews', 'cascade',
  'validationRules', 'parameters', 'showApplicability', 'flow'
]

function source(id: string): ActivityDefinition {
  const a = SEED_ACTIVITIES.find((x) => x.id === id)
  if (!a) throw new Error(`Round pattern: its source activity ${id} is missing`)
  return a
}

/** The source's fields and the settings it carries, unprefixed. */
function sourceTemplate(id: string): { fields: FieldDefinition[]; patch: BlockActivityPatch } {
  const a = structuredClone(source(id))
  const patch: Record<string, unknown> = {}
  for (const k of CARRIED) if (a[k] !== undefined && a[k] !== null) patch[k] = a[k]
  return { fields: a.fields, patch: patch as BlockActivityPatch }
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/**
 * Replaces words in the text of a value (labels, messages, titles, options and the conditions that compare with them,
 * so both stay the same). Keys are snake_case and never contain these words.
 */
function renameWords<T>(value: T, words: [string, string][]): T {
  let s = JSON.stringify(value)
  for (const [from, to] of words) if (from !== to && from) s = s.replace(new RegExp(esc(from), 'g'), to.replace(/\$/g, '$$$$'))
  return JSON.parse(s) as T
}
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

function inspectionTemplate(o: InspectionRoundsOptions): { fields: FieldDefinition[]; patch: BlockActivityPatch } {
  const d = INSPECTION_PATTERN.defaults
  let { fields, patch } = sourceTemplate(INSPECTION_SOURCE)
  // The NG points: categories and who may raise them.
  const raisers = o.raisedBy === 'Both' ? ['Vendor', 'PIC'] : [o.raisedBy]
  fields = fields.map((f) => {
    if (!f.rowReview || !f.columns?.some((c) => c.key === 'cat')) return f
    return {
      ...f,
      addRowsBy: raisers as FieldDefinition['addRowsBy'],
      rowReview: { ...f.rowReview, reviewerAddsRows: o.raisedBy !== 'Vendor' },
      columns: f.columns.map((c) => (c.key === 'cat' ? { ...c, options: [...o.categories] } : c))
    }
  })
  if (!o.deviation) {
    const devKeys = new Set(fields.filter((f) => /deviation|e_doc/.test(f.key)).map((f) => f.key))
    fields = fields.filter((f) => !devKeys.has(f.key))
    delete patch.deviation
    delete (patch as Record<string, unknown>).deviationFlow
  }
  // Names: longest phrases first, each in its capitalised and lower-case form.
  const words: [string, string][] = [
    [d.recheckLabel, o.recheckLabel], [lower(d.recheckLabel), lower(o.recheckLabel)],
    [d.firstLabel, o.firstLabel], [lower(d.firstLabel), lower(o.firstLabel)],
    [d.pointsLabel, o.pointsLabel]
  ]
  fields = renameWords(fields, words)
  patch = renameWords(patch, words)
  if (patch.headline) patch.headline = { ...patch.headline, label: o.headlineLabel }
  return { fields, patch }
}

function cyclesTemplate(o: VerificationCyclesOptions): { fields: FieldDefinition[]; patch: BlockActivityPatch } {
  const t = sourceTemplate(CYCLES_SOURCE)
  const words: [string, string][] = [[CYCLES_PATTERN.defaults.checkName, o.checkName]]
  return { fields: renameWords(t.fields, words), patch: renameWords(t.patch, words) }
}

export interface PatternResult {
  fields: FieldDefinition[]
  patch: BlockActivityPatch
  /** Old (source) key → new key, for the pattern's dashboards. */
  map: Record<string, string>
}

/** A pattern for an activity that already has `existing` fields: its fields with fresh keys and the settings it brings. */
export function roundPattern(id: 'inspection', existing: FieldDefinition[], o: InspectionRoundsOptions): PatternResult
export function roundPattern(id: 'cycles', existing: FieldDefinition[], o: VerificationCyclesOptions): PatternResult
export function roundPattern(id: RoundPatternId, existing: FieldDefinition[], o: InspectionRoundsOptions | VerificationCyclesOptions): PatternResult {
  const t = id === 'inspection' ? inspectionTemplate(o as InspectionRoundsOptions) : cyclesTemplate(o as VerificationCyclesOptions)
  const prefix = freePrefix(existing, id === 'inspection' ? 'insp' : 'cyc')
  const { fields, map } = rekeyBlock(t.fields, prefix)
  return { fields, patch: renameRefs(t.patch, map), map }
}

/** For tests: the unprefixed template (equal to the source with the default options). */
export function roundPatternTemplate(id: RoundPatternId, o?: InspectionRoundsOptions | VerificationCyclesOptions) {
  return id === 'inspection' ? inspectionTemplate((o as InspectionRoundsOptions) ?? INSPECTION_PATTERN.defaults) : cyclesTemplate((o as VerificationCyclesOptions) ?? CYCLES_PATTERN.defaults)
}
export const ROUND_PATTERN_SOURCES: Record<RoundPatternId, string> = { inspection: INSPECTION_SOURCE, cycles: CYCLES_SOURCE }

/**
 * The source activity's dashboards (MSIL's pages for it), made for the new activity: same tiles and filters, reading the
 * new activity and its renamed fields. Not tied to MSIL's original page.
 */
export function patternDashboards(id: RoundPatternId, activityId: string, activityName: string, map: Record<string, string>, owner: string, words: [string, string][] = []): MyDashboard[] {
  const src = ROUND_PATTERN_SOURCES[id]
  const srcName = source(src).name
  const olds = Object.keys(map).sort((a, b) => b.length - a.length).map(esc).join('|')
  const re = new RegExp(`(field:|tbl:|num:)(${olds})(?=["|:=])`, 'g')
  return msilStarterDashboards(new Set([src]))
    .filter((d) => d.activityIds.length === 1 && d.activityIds[0] === src)
    .map((d, i) => {
      const json = JSON.stringify({ ...d, basedOn: undefined }).replace(re, (_m, pre: string, k: string) => `${pre}${map[k]}`)
      const copy = renameWords(JSON.parse(json) as MyDashboard, words)
      const suffix = d.name.match(/\((MPP|Pilot\/SOP)\)$/)?.[0]
      return {
        ...copy,
        id: `dash-${activityId}-${i + 1}`,
        name: `${activityName || srcName}${suffix ? ` ${suffix}` : ''}`,
        owner, shared: true, activityIds: [activityId], updatedAt: new Date().toISOString()
      }
    })
}

/** The words a pattern's options rename, for its dashboards' titles. */
export function patternWords(id: RoundPatternId, o: InspectionRoundsOptions | VerificationCyclesOptions): [string, string][] {
  if (id === 'cycles') return [[CYCLES_PATTERN.defaults.checkName, (o as VerificationCyclesOptions).checkName]]
  const d = INSPECTION_PATTERN.defaults, x = o as InspectionRoundsOptions
  return [[d.recheckLabel, x.recheckLabel], [d.firstLabel, x.firstLabel], [d.pointsLabel, x.pointsLabel]]
}
