/**
 * Built-in field blocks for the Activity Builder ("+ Add block"). The NG points tracker is taken from the configured
 * Part inspection activity (its NG table, its rounds table and the counters that run them), so it behaves exactly like
 * the engine OT, Part inspection and OTOP use. Its trigger is a Result field of its own (NG opens the points) instead of
 * Part inspection's first inspection; every key gets a fresh prefix when it is inserted (engine/blocks).
 */
import type { ActivityDefinition, ConditionNode, FieldDefinition } from '../domain'
import type { PersonaId } from '../store/personaStore'
import { AND, eq, F, filled, gt, K, ne } from '../domain/ruleDsl'
import { freePrefix, rekeyBlock, renameRefs, type BlockActivityPatch } from '../engine/blocks'
import { SEED_ACTIVITIES } from './index'

const SOURCE_ID = 'pp-11'
const TABLE = 'ng_rows'
const ROUNDS = 'reinspection'
/** The counters that run the rounds (Part inspection's own extras are left out). */
const COUNTERS = ['current_round', 'next_point_no', 'new_points', 'round_points', 'round_open', 'round_unclosed', 'pic_points_waiting', 'closure_waiting', 'round_ready', 'prev_round_ready', 'pending_any', 'host_missing', 'next_target', 'reinspection_rows']
const DEVIATION = ['deviation_raised', 'e_doc_number', 'deviation_approval_status']
const RESULT = 'ng_result'
const STATUS = 'ng_status'
const CASE = 'case_status'

export interface NgTrackerOptions {
  /** Name of the points table, e.g. "NG points", "Non-OT rounds". */
  tableLabel: string
  /** Name of the re-check table (one row per round), e.g. "Re-inspection". */
  roundsLabel: string
  /** The NG categories (the first column's choices). */
  categories: string[]
  /** Who raises NG points. */
  raisedBy: 'PIC' | 'Vendor' | 'Both'
  /** Who gives the first result (OK / NG). */
  resultBy: 'PIC' | 'Vendor'
  /** Ask for a deviation (E-Doc) when a point's timeline is after the MRD. */
  deviation: boolean
}

export const NG_TRACKER_DEFAULTS: NgTrackerOptions = {
  tableLabel: 'NG points',
  roundsLabel: 'Re-check',
  categories: ['Appearance', 'Dimension', 'Material', 'Performance', 'Regulation'],
  raisedBy: 'Both',
  resultBy: 'PIC',
  deviation: true
}

const val = (v: string | boolean) => ({ kind: 'const' as const, value: v })

/** The configured source activity (Part inspection) as shipped. */
function source(): ActivityDefinition {
  const a = SEED_ACTIVITIES.find((x) => x.id === SOURCE_ID)
  if (!a) throw new Error('NG points tracker: its source activity is missing')
  return a
}

/** Replaces every copy of `from` (a condition) inside `value` with `to`. */
function swapCondition<T>(value: T, from: ConditionNode, to: ConditionNode): T {
  return JSON.parse(JSON.stringify(value).split(JSON.stringify(from)).join(JSON.stringify(to))) as T
}

/**
 * The block's fields and the activity settings it brings (send back, approve, progress, deviation), with keys still
 * unprefixed. `trigger` = the result is NG.
 */
function template(o: NgTrackerOptions): { fields: FieldDefinition[]; patch: BlockActivityPatch } {
  const src = source()
  const byKey = new Map(src.fields.map((f) => [f.key, f]))
  const pick = (k: string) => {
    const f = byKey.get(k)
    if (!f) throw new Error(`NG points tracker: source field ${k} is missing`)
    return structuredClone(f)
  }
  const table = pick(TABLE)
  // The source's own trigger (first inspection NG) is the show rule of its points table.
  const oldTrigger = table.rules?.find((r) => r.action === 'show')?.when
  if (!oldTrigger) throw new Error('NG points tracker: the source table has no show rule')
  const trigger: ConditionNode = eq(F(RESULT), K('NG'))

  const raisers: PersonaId[] = o.raisedBy === 'Both' ? ['Vendor', 'PIC'] : [o.raisedBy]
  table.label = o.tableLabel
  table.addRowsBy = raisers
  if (table.rowReview) table.rowReview = { ...table.rowReview, reviewerAddsRows: o.raisedBy !== 'Vendor' }
  table.columns = (table.columns ?? []).map((c) => (c.key === 'cat' ? { ...c, options: [...o.categories] } : c))
  table.workspaceSteps = [
    { label: 'Result', doneWhen: filled(F(RESULT)) },
    { label: `Correcting ${o.tableLabel}`, doneWhen: eq(F(CASE), K('Closed')) },
    { label: 'Closed', doneWhen: eq(F(CASE), K('Closed')) }
  ]
  delete (table as { insight?: unknown }).insight

  const rounds = pick(ROUNDS)
  rounds.label = o.roundsLabel
  rounds.columns = (rounds.columns ?? []).map((c) => (c.key === 'target_date' ? { ...c, label: `${o.roundsLabel} target date` } : c))

  const counters = COUNTERS.map((k) => {
    const f = pick(k)
    f.label = f.label.replace(/re-inspection/gi, o.roundsLabel).replace(/re-inspected/gi, 'checked').replace(/NG points/g, o.tableLabel)
    return f
  })

  const result: FieldDefinition = {
    key: RESULT, label: 'Result', type: 'dropdown', options: ['OK', 'NG'], mandatory: false, enteredBy: o.resultBy,
    source: 'manual', validatedBy: o.resultBy === 'Vendor' ? 'PIC' : null, showOnDashboard: false
  }
  const status: FieldDefinition = {
    key: STATUS, label: 'Status', type: 'dropdown', options: ['OK', 'NG'], mandatory: false, enteredBy: 'System', source: 'calculated', validatedBy: null,
    hiddenFromForm: true, showOnDashboard: true, showInPartList: true,
    calc: {
      rules: [
        { when: AND(gt(F('reinspection_rows'), K(0)), gt(F('round_points'), K(0)), eq(F('round_unclosed'), K(0)), eq(F('pending_any'), K(0)), eq(F('host_missing'), K(0))), value: val('OK') },
        { when: gt(F('reinspection_rows'), K(0)), value: val('NG') },
        { when: filled(F(RESULT)), value: { kind: 'operand', operand: F(RESULT) } }
      ],
      else: val('')
    }
  }
  const caseStatus: FieldDefinition = {
    key: CASE, label: 'Case status', type: 'dropdown', options: ['Open', 'Closed'], mandatory: false, enteredBy: 'System', source: 'calculated', validatedBy: null,
    hiddenFromForm: true, showOnDashboard: true, showInPartList: true,
    calc: { rules: [{ when: eq(F(STATUS), K('OK')), value: val('Closed') }, { when: eq(F(STATUS), K('NG')), value: val('Open') }], else: val('') }
  }

  let fields: FieldDefinition[] = [result, table, rounds, ...counters, status, caseStatus]
  if (o.deviation) fields = [...fields, ...DEVIATION.map((k) => pick(k))]
  fields = swapCondition(fields, oldTrigger, trigger)

  const sendBack = src.sendBackWhen && {
    when: swapCondition(src.sendBackWhen.when, oldTrigger, trigger),
    comment: `Give the target date and action plan for each open point (add your own too), or your closure for each carried one, then submit.`
  }
  const patch: BlockActivityPatch = {
    ...(sendBack ? { sendBackWhen: sendBack } : {}),
    approveWhen: ne(F(CASE), K('Open')),
    progressSteps: [
      { label: 'Result', doneWhen: filled(F(RESULT)) },
      { label: `Correcting ${o.tableLabel}`, doneWhen: eq(F(CASE), K('Closed')) }
    ],
    outsideView: { roles: ['Vendor'], reviewersAs: 'MSIL' },
    ...(o.deviation && src.deviation ? { deviation: { ...swapCondition(src.deviation, oldTrigger, trigger), title: 'Deviation — timeline beyond MRD' } } : {})
  }
  return { fields, patch }
}

/** Every field key the tracker's fields and settings refer to that is not one of its own (should be none). */
export function strayRefs(fields: FieldDefinition[], patch: BlockActivityPatch, own: string[]): string[] {
  const src = source()
  const others = src.fields.map((f) => f.key).filter((k) => !own.includes(k))
  const s = JSON.stringify({ fields, patch })
  return others.filter((k) => new RegExp(`["{@]${k}(?=["}.]|-\\d)`).test(s))
}

/**
 * The NG points tracker for an activity that already has `existing` fields: its fields with fresh keys and the
 * activity settings it brings (to be applied only where the activity has none).
 */
export function ngPointsTracker(existing: FieldDefinition[], o: NgTrackerOptions): { fields: FieldDefinition[]; patch: BlockActivityPatch } {
  const t = template(o)
  const prefix = freePrefix(existing, 'ngp')
  const { fields, map } = rekeyBlock(t.fields, prefix)
  return { fields, patch: renameRefs(t.patch, map) }
}

/** The tracker's own unprefixed keys (for tests). */
export const NG_TRACKER_KEYS = [RESULT, TABLE, ROUNDS, ...COUNTERS, STATUS, CASE, ...DEVIATION]
/** For tests: the unprefixed template. */
export const ngTrackerTemplate = template
