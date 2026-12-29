/**
 * Base building blocks for the Activity Configuration Studio ("Building blocks" in its field library). Each block is
 * taken from an activity the client already uses and asks a few questions before it is added; adding gives every
 * field a fresh key (engine/blocks), so a block can go into any activity, also twice. After it is added a block is
 * ordinary fields and rules: everything stays editable, and changing a block later does not touch activities that
 * already have it (a copy, not a link).
 */
import type { ActivityDefinition, ConditionNode, FieldDefinition, TableColumn } from '../domain'
import type { PersonaId } from '../store/personaStore'
import { AND, blank, eq, F, filled, gt, K, MRD, OR } from '../domain/ruleDsl'
import { freePrefix, rekeyBlock, renameRefs, type BlockActivityPatch } from '../engine/blocks'
import { NG_TRACKER_DEFAULTS, ngPointsTracker } from './fieldBlocks'
import { SEED_ACTIVITIES } from './index'

/** One question a block asks before it is added. */
export type BlockQuestion =
  | { id: string; label: string; kind: 'text'; default: string; hint?: string }
  | { id: string; label: string; kind: 'list'; default: string[]; hint?: string }
  | { id: string; label: string; kind: 'choice'; default: string; options: { value: string; label: string }[] }
  | { id: string; label: string; kind: 'yesNo'; default: boolean }

export type BlockAnswers = Record<string, string | string[] | boolean>

export interface BaseBlock {
  id: string
  label: string
  /** One line: what it adds. */
  hint: string
  /** Where it comes from, in the client's words. */
  from: string
  questions: BlockQuestion[]
  /** The block's fields with fresh keys for an activity that has `existing` fields, and the settings it brings. */
  build: (existing: FieldDefinition[], a: BlockAnswers) => { fields: FieldDefinition[]; patch: BlockActivityPatch }
}

const ROLES = [{ value: 'Vendor', label: 'Vendor' }, { value: 'PIC', label: 'PIC' }]
const str = (a: BlockAnswers, k: string, d: string) => (typeof a[k] === 'string' && (a[k] as string).trim() ? (a[k] as string).trim() : d)
const list = (a: BlockAnswers, k: string, d: string[]) => { const v = a[k]; const l = Array.isArray(v) ? v.map((x) => x.trim()).filter(Boolean) : d; return l.length ? l : d }
const yes = (a: BlockAnswers, k: string, d: boolean) => (typeof a[k] === 'boolean' ? (a[k] as boolean) : d)

const field = (key: string, label: string, type: FieldDefinition['type'], by: PersonaId | 'System', extra: Partial<FieldDefinition> = {}): FieldDefinition => ({
  key, label, type, mandatory: false, enteredBy: by, source: 'manual', validatedBy: by === 'Vendor' ? 'PIC' : null, showOnDashboard: false, ...extra
})
const showAndRequire = (when: ConditionNode) => [{ when, action: 'show' as const }, { when, action: 'makeMandatory' as const }]

/** Gives the block's fields fresh keys (`stem1_`, `stem2_` …) for an activity that has `existing` fields. */
function withKeys(existing: FieldDefinition[], stem: string, fields: FieldDefinition[], patch: BlockActivityPatch = {}) {
  const { fields: nf, map } = rekeyBlock(fields, freePrefix(existing, stem))
  return { fields: nf, patch: renameRefs(patch, map) }
}

function source(id: string): ActivityDefinition {
  const a = SEED_ACTIVITIES.find((x) => x.id === id)
  if (!a) throw new Error(`Building block: its source activity ${id} is missing`)
  return a
}

// ── Applicability (as Part inspection's "Inspection applicability" + "Reason (not applicable)") ───────────────────
const applicability: BaseBlock = {
  id: 'applicability',
  label: 'Applicability',
  hint: 'Yes / No question; a reason is required when No',
  from: 'Part inspection (inspection applicability)',
  questions: [
    { id: 'question', label: 'Question', kind: 'text', default: 'Applicable for this part?' },
    { id: 'by', label: 'Who answers', kind: 'choice', default: 'Vendor', options: ROLES },
    { id: 'reason', label: 'Name of the reason box', kind: 'text', default: 'Reason (not applicable)' }
  ],
  build: (existing, a) => {
    const by = str(a, 'by', 'Vendor') as PersonaId
    const q = field('applicable', str(a, 'question', 'Applicable for this part?'), 'yesNo', by, { mandatory: true })
    const r = field('reason_na', str(a, 'reason', 'Reason (not applicable)'), 'longText', by, { rules: showAndRequire(eq(F('applicable'), K('N'))) })
    return withKeys(existing, 'app', [q, r])
  }
}

// ── Planned / actual date, with the delay reason and the beyond-MRD reason ─────────────────────────────────────────
const dates: BaseBlock = {
  id: 'dates',
  label: 'Planned and actual date',
  hint: 'Delay reason when done after the plan; a reason when beyond MRD',
  from: 'The timeline of every activity (delay reason, reason for beyond MRD)',
  questions: [
    { id: 'name', label: 'What is dated', kind: 'text', default: 'Completion', hint: 'e.g. Inspection, Trial, Submission' },
    { id: 'planBy', label: 'Who gives the planned date', kind: 'choice', default: 'PIC', options: ROLES },
    { id: 'actualBy', label: 'Who gives the actual date', kind: 'choice', default: 'Vendor', options: ROLES },
    { id: 'mrd', label: 'Ask for a reason when the date is beyond MRD', kind: 'yesNo', default: true }
  ],
  build: (existing, a) => {
    const n = str(a, 'name', 'Completion')
    const actualBy = str(a, 'actualBy', 'Vendor') as PersonaId
    const plan = field('planned_date', `${n} planned date`, 'date', str(a, 'planBy', 'PIC') as PersonaId, { mandatory: true })
    const actual = field('actual_date', `${n} actual date`, 'date', actualBy)
    const late = gt(F('actual_date'), F('planned_date'))
    const delay = field('delay_reason', `${n} delay reason`, 'longText', actualBy, { rules: showAndRequire(AND(filled(F('actual_date')), filled(F('planned_date')), late)) })
    const fields = [plan, actual, delay]
    if (yes(a, 'mrd', true)) {
      // The actual date once given, else the plan.
      const beyond = OR(AND(filled(F('actual_date')), gt(F('actual_date'), MRD)), AND(blank(F('actual_date')), filled(F('planned_date')), gt(F('planned_date'), MRD)))
      fields.push(field('mrd_reason', `${n}: reason for beyond MRD`, 'longText', actualBy, { rules: showAndRequire(beyond) }))
    }
    return withKeys(existing, 'dt', fields)
  }
}

// ── Evidence upload ─────────────────────────────────────────────────────────────────────────────────────────────────
const evidence: BaseBlock = {
  id: 'evidence',
  label: 'Evidence upload',
  hint: 'A file (photo, report) with an optional remark',
  from: 'Evidence attachments of Part inspection, OT and Lab testing',
  questions: [
    { id: 'label', label: 'Name of the upload', kind: 'text', default: 'Evidence' },
    { id: 'by', label: 'Who uploads', kind: 'choice', default: 'Vendor', options: ROLES },
    { id: 'required', label: 'Required', kind: 'yesNo', default: true }
  ],
  build: (existing, a) => {
    const by = str(a, 'by', 'Vendor') as PersonaId
    const label = str(a, 'label', 'Evidence')
    const file = field('evidence_file', label, 'file', by, { mandatory: yes(a, 'required', true) })
    const note = field('evidence_remark', `${label} remark`, 'longText', by)
    return withKeys(existing, 'ev', [file, note])
  }
}

// ── Deviation (as Part inspection's Deviation section) ──────────────────────────────────────────────────────────────
const DEVIATION_KEYS = ['deviation_raised', 'e_doc_number', 'deviation_approval_status']
const deviation: BaseBlock = {
  id: 'deviation',
  label: 'Deviation',
  hint: 'Deviation raised, E-Doc number, approval status',
  from: 'Part inspection (Deviation section)',
  questions: [
    { id: 'by', label: 'Who records it', kind: 'choice', default: 'PIC', options: ROLES },
    { id: 'section', label: 'Section title', kind: 'text', default: 'Deviation' }
  ],
  build: (existing, a) => {
    const src = source('pp-11')
    const by = str(a, 'by', 'PIC') as PersonaId
    const section = str(a, 'section', 'Deviation')
    const raisedYes = eq(F('deviation_raised'), K('Yes'))
    const fields = DEVIATION_KEYS.map((k) => {
      const f = structuredClone(src.fields.find((x) => x.key === k))
      if (!f) throw new Error(`Deviation block: source field ${k} is missing`)
      delete f.rules
      f.enteredBy = by
      f.section = section
      // Only this block's own status fields
      if (f.insight?.kind === 'deviation') f.insight = { ...f.insight, statusFields: (f.insight.statusFields ?? []).filter((s) => DEVIATION_KEYS.includes(s)) }
      if (k !== 'deviation_raised') f.rules = [{ when: raisedYes, action: 'show' }, ...(k === 'e_doc_number' ? [{ when: raisedYes, action: 'makeMandatory' as const }] : [])]
      return f
    })
    return withKeys(existing, 'dev', fields)
  }
}

// ── Points with a multi-level review (as SOR: PIC → SIC → DPM, point by point) ─────────────────────────────────────
const LEVEL_COLS: Record<'SIC' | 'DPM', string[]> = { SIC: ['sic_decision', 'sic_route', 'sic_comment'], DPM: ['dpm_decision', 'dpm_comment'] }
const review: BaseBlock = {
  id: 'pointReview',
  label: 'Points with multi-level review',
  hint: 'One row per point; PIC, then SIC, then DPM accept or send back each',
  from: 'SOR sharing and confirmation (disagreed points)',
  questions: [
    { id: 'table', label: 'Table name', kind: 'text', default: 'Points' },
    { id: 'point', label: 'Name of a point', kind: 'text', default: 'Point' },
    { id: 'levels', label: 'Who reviews each point', kind: 'choice', default: '3', options: [{ value: '1', label: 'PIC' }, { value: '2', label: 'PIC, then SIC' }, { value: '3', label: 'PIC, then SIC, then DPM' }] },
    { id: 'classes', label: 'PIC classification choices (empty: no classification)', kind: 'list', default: ['Alt Control', 'Not Feasible', 'Denial', 'Cost Up'] }
  ],
  build: (existing, a) => {
    const src = source('pp-3')
    const t = structuredClone(src.fields.find((f) => f.key === 'disagreed_points'))
    if (!t || !t.rowReview) throw new Error('Points review block: the SOR points table is missing')
    const levels = Number(str(a, 'levels', '3'))
    const classes = Array.isArray(a.classes) ? (a.classes as string[]).map((x) => x.trim()).filter(Boolean) : list(a, 'classes', [])
    const point = str(a, 'point', 'Point')
    const drop = new Set<string>([...(levels < 3 ? LEVEL_COLS.DPM : []), ...(levels < 2 ? LEVEL_COLS.SIC : []), ...(classes.length ? [] : ['classification'])])
    // The rows are added by the vendor (in SOR they come from the category counts).
    delete t.derivedRows
    t.key = 'review_points'
    t.label = str(a, 'table', 'Points')
    t.rowNoun = point.toLowerCase()
    t.addRowsBy = ['Vendor']
    t.columns = (t.columns ?? []).filter((c) => !drop.has(c.key)).map((c): TableColumn => {
      if (c.key === 'category') return { key: 'category', label: 'Category', type: 'text', enteredBy: 'Vendor' }
      if (c.key === 'requirement') return { ...c, label: point }
      if (c.key === 'reason') return { ...c, label: 'Reason' }
      if (c.key === 'classification') return { ...c, options: classes }
      return c
    })
    const stages = t.rowReview.stages.slice(0, levels).map((s) => ({ ...s, columns: s.columns.filter((k) => !drop.has(k)) }))
    t.rowReview = { ...t.rowReview, stages }
    return withKeys(existing, 'pr', [t])
  }
}

// ── NG points tracker (the existing block: Part inspection's NG points with rounds) ───────────────────────────────
const ngTracker: BaseBlock = {
  id: 'ngTracker',
  label: 'NG points tracker',
  hint: 'NG points with plans, closures and rounds',
  from: 'Part inspection, OT and OTOP (NG points and rounds)',
  questions: [
    { id: 'tableLabel', label: 'Points table name', kind: 'text', default: NG_TRACKER_DEFAULTS.tableLabel },
    { id: 'roundsLabel', label: 'Re-check table name', kind: 'text', default: NG_TRACKER_DEFAULTS.roundsLabel },
    { id: 'categories', label: 'NG categories', kind: 'list', default: NG_TRACKER_DEFAULTS.categories },
    { id: 'raisedBy', label: 'Who raises NG points', kind: 'choice', default: NG_TRACKER_DEFAULTS.raisedBy, options: [{ value: 'Both', label: 'Vendor and PIC' }, { value: 'PIC', label: 'PIC only' }, { value: 'Vendor', label: 'Vendor only' }] },
    { id: 'resultBy', label: 'Who gives the result (OK / NG)', kind: 'choice', default: NG_TRACKER_DEFAULTS.resultBy, options: [{ value: 'PIC', label: 'PIC' }, { value: 'Vendor', label: 'Vendor (PIC validates)' }] },
    { id: 'deviation', label: 'Ask for a deviation (E-Doc) when a target date is after the MRD', kind: 'yesNo', default: NG_TRACKER_DEFAULTS.deviation }
  ],
  build: (existing, a) => ngPointsTracker(existing, {
    tableLabel: str(a, 'tableLabel', NG_TRACKER_DEFAULTS.tableLabel),
    roundsLabel: str(a, 'roundsLabel', NG_TRACKER_DEFAULTS.roundsLabel),
    categories: list(a, 'categories', NG_TRACKER_DEFAULTS.categories),
    raisedBy: str(a, 'raisedBy', NG_TRACKER_DEFAULTS.raisedBy) as typeof NG_TRACKER_DEFAULTS.raisedBy,
    resultBy: str(a, 'resultBy', NG_TRACKER_DEFAULTS.resultBy) as typeof NG_TRACKER_DEFAULTS.resultBy,
    deviation: yes(a, 'deviation', NG_TRACKER_DEFAULTS.deviation)
  })
}

/** The building blocks, in the order the Studio lists them. */
export const BASE_BLOCKS: BaseBlock[] = [applicability, dates, evidence, deviation, review, ngTracker]

/** A block's answers as its questions' defaults. */
export const blockDefaults = (b: BaseBlock): BlockAnswers => Object.fromEntries(b.questions.map((q) => [q.id, q.default]))
