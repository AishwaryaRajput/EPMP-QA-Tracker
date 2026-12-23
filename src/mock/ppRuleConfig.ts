/**
 * Rule configuration as DATA for activities that use the generic rule engine (src/engine/rules.ts):
 *  - the calculations that used to be hard-coded `if (def.id === …)` branches in the engine (pp-1, pp-2, pp-10, pp-11, mpp-1),
 *  - the E-Doc deviation trigger of sop-1 (formerly a hard-coded pop-up condition in the part drawer),
 *  - pp-9 (OT status), built with the stage macro plus C1–C8 rules.
 * Nothing here is logic: every entry is the same JSON the Activity Builder edits.
 */
import type { CalcSpec, ConditionNode, MasterList, RowReview, TableColumn, TestScenario } from '../domain'
import { DELAY_REASON_CATEGORIES } from '../domain'
import { AND, MRD, OFFSET, OR, TODAY, anyRow, blank, eq, filled, F, ge, gt, K, le, ne, val } from '../domain/ruleDsl'
import { buildStage } from '../domain/stageMacro'
import type { PpActivityConfig, PpFieldSpec } from './ppFieldConfig'

// ── Master lists (managed in Governance → Master lists) ───────────────────────────────────────────────────────────
/** OT status field sheet: reasons for a delay (slip past the vendor's own plan, still on or before MRD). */
export const OT_DELAY_REASONS = [
  'ECN case',
  'Tool maker selection delay',
  'Tool go-ahead delay (MSIL)',
  'Tool go-ahead delay (Vendor)',
  'Design finalization delay (Vendor internal)',
  'Tool maturation delay',
  'Others'
]
/** OT status field sheet: reasons for Non-OT (beyond MRD) — the delay reasons plus the system target-date case. */
/** Homologation marking: reasons for delay (the vendor or PIC also writes a free-text remark). */
export const HOMOLOG_DELAY_REASONS = ['Camera already planned but delay in implementation', 'SC approval pending', 'SC approved, vendor implementation pending']
export const NON_OT_REASONS = [...OT_DELAY_REASONS.slice(0, -1), 'OT plan date > system defined target date', 'Others']
export const SEED_MASTER_LISTS: MasterList[] = [
  { id: 'delay-reasons', name: 'Delay reasons', items: OT_DELAY_REASONS },
  { id: 'non-ot-reasons', name: 'Non-OT reasons', items: NON_OT_REASONS },
  { id: 'delay-categories', name: 'Delay categories (delay pop-up)', items: [...DELAY_REASON_CATEGORIES] },
  { id: 'homologation-delay-reasons', name: 'Homologation delay reasons', items: HOMOLOG_DELAY_REASONS }
]

/** Fields that hold a delay reason (Lessons → "top delay reason"). Config flag `isDelayReason` on the field, set here for the seeded sheet keys. */
// Part inspection's inspection tables carry a delay reason per row (a missed target date): their `reason` column counts.
export const DELAY_REASON_FIELD_KEYS = ['non_otop_reason', 'delay_reason', 'ot_delay_reason', 'otop_delay_reason', 'otop_start_delay_reason', 'first_inspection', 'reinspection']
/** Fields that feed the Lessons-learnt track record (FieldDefinition.insight), by seeded sheet key. */
export const INSIGHT_FIELDS: Record<string, import('../domain').FieldInsight> = {
  inspection_status: { kind: 'result', ngValue: 'NG' },
  status: { kind: 'result', ngValue: 'NG' },
  bcf_status: { kind: 'result', ngValue: 'NG' },
  // Dec 18: a process audit's NG is an audit finding, counted apart from inspections.
  audit_status: { kind: 'result', ngValue: 'NG', group: 'audit' },
  ng_dropdown: { kind: 'ngCategory' },
  ng_category: { kind: 'ngCategory' },
  ng_rows: { kind: 'ngCategory', column: 'cat' },
  // Dec 18: MSIL's judgement counts (as on the dashboards), not the vendor's own OTOP status.
  otop_msil_status: { kind: 'onTime', onValue: 'OTOP', missValue: 'Non-OTOP', pendingValue: 'Awaiting MSIL' },
  // Dec 18: deviations recorded on the form itself (OT, OTOP, Part Inspection, Homologation …).
  deviation_raised: { kind: 'deviation', raisedValue: 'Yes', statusFields: ['deviation_approval_status', 'e_doc_approval_status'], approvedValue: 'Approved', rejectedValue: 'Rejected' }
}
/** Fields whose value (compared as text) marks the part as late / beyond MRD. Config flag `lateWhen`. */
export const LATE_FIELD_VALUES: Record<string, string> = { actual_date_beyond_mrd: 'Y', correction_beyond_mrd: 'true' }

// ── Calculations moved out of the engine (identical behaviour) ───────────────────────────────────────────────────────
/** Field-level config merged onto the generated field list: activityId → field key → config. */
export const FIELD_CONFIG_OVERLAY: Record<string, Record<string, Partial<PpFieldSpec>>> = {
  // Target date – MSIL drawing = the milestone MRD; blank while the MRD is blank.
  'pp-1': { target_date_msil_drawing: { calc: { rules: [{ when: filled(MRD), value: { kind: 'operand', operand: MRD } }] } } },
  // Accuracy % = OK ÷ total × 100, one decimal; blank until total > 0 and OK is entered.
  'pp-10': { accuracy: { calc: { rules: [], else: { kind: 'percent', part: 'ok_parameters', total: 'total_parameters', decimals: 1 } } } },
  // A correction timeline later than the MRD is flagged.
  'pp-11': { correction_beyond_mrd: { calc: { rules: [{ when: AND(filled(MRD), anyRow('ng_rows', gt(F('date'), MRD))), value: val(true) }], else: val(false) } } },
}

/** Activity-level rule config for generated activities (deviation trigger of sop-1, previously a hard-coded pop-up). */
export const ACTIVITY_RULE_OVERLAY: Record<string, Pick<PpActivityConfig, 'deviation' | 'parameters' | 'groupReviews'>> = {
  'sop-1': {
    deviation: {
      when: AND(filled(F('actual_otop_date')), filled(MRD), gt(F('actual_otop_date'), MRD)),
      title: 'Deviation — Actual date beyond MRD',
      message: 'The actual date is beyond the MRD. A deviation E-Doc is required: enter the E-Doc number and the deviation approval status.',
      raisedField: 'deviation_raised_pop_up',
      edocField: 'e_doc_number',
      statusField: 'deviation_approval_status',
      enteredBy: 'PIC',
      fetchStatus: false,
      manualStatus: true
    }
  }
}

// ── pp-9 · OT status (configuration only) ─────────────────────────────────────────────────────────────────────────────
// Everything below is the same JSON the Activity Builder edits; the engine (src/engine/rules.ts) knows no OT field.
const S1 = '1 · Tool Go-Ahead'
const S2 = '2 · Tool Cutting'
const S3 = '3 · Tool Assembly'
const S4 = '4 · Tool Trial'
const S5 = '5 · OT status'
const S8 = '8 · Deviation'

const cutting = buildStage({ prefix: 'tool_cutting', label: 'Tool Cutting', kind: 'range', section: S2 })
const assembly = buildStage({ prefix: 'tool_assembly', label: 'Tool Assembly', kind: 'range', section: S3 })
const trial = buildStage({ prefix: 'tool_trial', label: 'Tool Trial', kind: 'single', section: S4 })

/** Stage-macro fields are FieldDefinitions; map them back to the config shape used by PP_FIELD_CONFIG. */
/**
 * A later date of a chain can't be entered until every step before it is done (client point 185, sanity rule): each
 * actual after the first is read-only while any earlier step is missing its planned or its actual date.
 */
/**
 * Dates given in phases (client, Dec 8 — OTOP, then OT): editable whenever, also while the form is with MSIL; MSIL is
 * told of each date entered; a change to a date already sent needs a reason.
 */
const STAGED_DATE_NOTIFY = { roles: ['PIC' as const], requireReason: true, onEntry: true, reasonOnceSent: true }
const staged = (s: PpFieldSpec): PpFieldSpec => (s.t === 'date' && s.by === 'Vendor' ? { ...s, alwaysEditable: true, notify: STAGED_DATE_NOTIFY }
  // A step's delay remark follows its dates: a date changed after the form was sent can be explained (it opens only when late).
  : s.by === 'Vendor' && s.k.endsWith('_delay_remark') ? { ...s, alwaysEditable: true } : s)
function gateChain(specs: PpFieldSpec[], chain: [actual: string, planned: string][]): PpFieldSpec[] {
  return specs.map((s) => {
    const i = chain.findIndex(([a]) => a === s.k)
    if (i <= 0) return s
    const prev = specs.find((x) => x.k === chain[i - 1][0])
    const upTo = prev ? prev.l.replace(/\s*Actual\s*/i, ' ').replace(/\s+/g, ' ').trim() : 'the step before'
    const message = `Enter every earlier date first (planned and actual), up to ${upTo}.`
    return { ...s, frules: [...(s.frules ?? []), { when: EARLIER_OPEN(chain.slice(0, i)), action: 'makeReadOnly' as const, message }] }
  })
}
/** Some step of these is missing its planned or its actual date. */
const EARLIER_OPEN = (steps: [string, string][]) => OR(...steps.flatMap(([actual, planned]) => [blank(F(planned)), blank(F(actual))]))
/** OT's actual dates in order (with their plans): tool cutting start → end → assembly start → end → tool trial (→ OT). */
const OT_ACTUAL_CHAIN: [string, string][] = [
  ['tool_cutting_actual_start_date', 'tool_cutting_planned_start_date'], ['tool_cutting_actual_end_date', 'tool_cutting_planned_end_date'],
  ['tool_assembly_actual_start_date', 'tool_assembly_planned_start_date'], ['tool_assembly_actual_end_date', 'tool_assembly_planned_end_date'],
  ['tool_trial_actual_date', 'tool_trial_planned_date']
]
/** Every date before OT (tool cutting, assembly, trial: planned and actual) is in. */
const OT_STEPS_DONE = AND(...OT_ACTUAL_CHAIN.flatMap(([actual, planned]) => [filled(F(planned)), filled(F(actual))]))
const toSpec = (f: ReturnType<typeof buildStage>['fields'][number]): PpFieldSpec => ({
  k: f.key, l: f.label, t: f.type, o: f.options, by: f.enteredBy, src: f.source, val: f.validatedBy === 'PIC', req: f.mandatory,
  vendor: f.visibleToVendor, frules: f.rules, calc: f.calc, notify: f.notifyOnChange, section: f.section
})

// The last date still counted as OT: MRD + the "ot_mrd_grace_days" setting (0 = on the MRD itself is OT).
const OT_LIMIT = OFFSET(MRD, { param: 'ot_mrd_grace_days' })
// The system-defined target date: MRD minus the "target_days" setting (default 14).
const TARGET = OFFSET(MRD, { param: 'target_days', negate: true })
const IS_NON_OT = eq(F('ot_status'), K('Non-OT'))
// The latest Actual OT date is beyond MRD: Non-OT for good (deviation), no further revised OT target date.
const LATE_ACTUAL = AND(filled(F('actual_ot_date')), gt(F('actual_ot_date'), OT_LIMIT))
const count = (table: string, where?: ConditionNode): CalcSpec => ({ rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table }], ...(where ? { where } : {}) } })
const fromField = (key: string): CalcSpec => ({ rules: [{ when: filled(F(key)), value: { kind: 'operand', operand: F(key) } }], else: val('') })
/**
 * Point-by-point closure (OT, OTOP; Part inspection has the same shape): each point (NG point / Non-OT reason) gets a
 * plan and target date; at the next check it is carried into the next round with the same number, where the vendor
 * gives a closure comment and judgment (Closed / Not closed); MSIL accepts (= closed) or rejects (= not closed) it with
 * its ✓ / ✕ on the row. A point not closed takes a new plan and target date, which MSIL accepts, and is carried again;
 * new points can be raised in any round. Every plan and target date is accepted by MSIL before the next check opens.
 * `plan` / `date` = the plan columns.
 */
export const CLOSED_NOT = ['Closed', 'Not closed']
export const CARRIED_ROW = filled(F('carried'))
/** MSIL accepted the point's closure. */
export const POINT_CLOSED = eq(F('pic_judgment'), K('Accept'))
export const NEEDS_PLAN_ROW = OR(blank(F('carried')), eq(F('vendor_judgment'), K('Not closed')), eq(F('pic_judgment'), K('Reject')))
/**
 * Live closure (client, Nov 26): each carried point is judged against its own timeline and closed on its own — the
 * vendor sends it to MSIL as soon as it is done (RowReview.sendEachRow); its status shows where it stands.
 */
export const POINT_STATUSES = ['Plan accepted: vendor to close', 'Due this week', 'Overdue', 'Closure awaiting MSIL', 'Closure rejected', 'Closed on time', 'Closed late']
const VENDOR_CLOSED = eq(F('vendor_judgment'), K('Closed'))
const CLOSED_LATE = AND(VENDOR_CLOSED, filled(F('closed_on')), filled(F('pt_due')), gt(F('closed_on'), F('pt_due')))
/** The point's status chip (RowStatus): closed on time / late against its original timeline, else where it stands. */
const pointStatusCalc: CalcSpec = {
  rules: [
    { when: AND(CARRIED_ROW, POINT_CLOSED, OR(blank(F('pt_first_due')), blank(F('closed_on')), le(F('closed_on'), F('pt_first_due')))), value: val('Closed on time') },
    { when: AND(CARRIED_ROW, POINT_CLOSED), value: val('Closed late') },
    { when: AND(CARRIED_ROW, OR(eq(F('pic_judgment'), K('Reject')), eq(F('vendor_judgment'), K('Not closed')))), value: val('Closure rejected') },
    { when: AND(CARRIED_ROW, VENDOR_CLOSED, ge(F('_stage'), K(0))), value: val('Closure awaiting MSIL') },
    { when: AND(CARRIED_ROW, filled(F('pt_due')), gt(TODAY, F('pt_due'))), value: val('Overdue') },
    { when: AND(CARRIED_ROW, filled(F('pt_due')), le(F('pt_due'), OFFSET(TODAY, 7))), value: val('Due this week') },
    { when: CARRIED_ROW, value: val('Plan accepted: vendor to close') }
  ],
  else: val('')
}
/** Carried into the next round: the original timeline (kept from the first round) and the timeline to meet now. */
export const liveCopy = (plan: string) => [{ to: 'pt_first_due', from: ['pt_first_due', plan] }, { to: 'pt_due', from: [plan] }]
/** The point table's status column, coloured and counted (round header, My Work). */
export const POINT_ROW_STATUS = {
  column: 'pt_status',
  tones: { 'Plan accepted: vendor to close': 'neutral', 'Due this week': 'warning', Overdue: 'danger', 'Closure awaiting MSIL': 'accent', 'Closure rejected': 'warning', 'Closed on time': 'success', 'Closed late': 'danger' } as Record<string, 'neutral' | 'accent' | 'success' | 'warning' | 'danger'>,
  onTime: 'Closed on time',
  late: 'Closed late'
}
/**
 * The PIC's two judgments on a point, named as the client asked (Dec 8): the action plan (Accept / Send back, a remark
 * required to send back) and the point's closure (Closed / Open). Stored as Accept / Reject; only the words differ.
 */
// Client, Dec 10: the PIC reviews (accepts or sends back) a plan and a closure; it does not "decide" them.
export const PLAN_DECISION = { label: 'PIC review of Action Plan', optionLabels: { Accept: 'Accept', Reject: 'Send back' } }
export const CLOSURE_DECISION = { label: 'PIC review of Point Closure', optionLabels: { Accept: 'Closed', Reject: 'Open' } }
/** One decision column for both: the closure on a point the vendor closed, the plan on a point that needs one. */
export const pointDecisionCol = (needsPlan: ConditionNode): TableColumn => ({
  key: 'pic_decision', label: CLOSURE_DECISION.label, optionLabels: CLOSURE_DECISION.optionLabels,
  altLabel: { when: needsPlan, label: PLAN_DECISION.label, optionLabels: PLAN_DECISION.optionLabels },
  type: 'dropdown', options: ['Accept', 'Reject'], enteredBy: 'PIC', required: true
})
export const closureCols = (): TableColumn[] => [
  { key: 'pt_status', label: 'Point status', type: 'dropdown', options: POINT_STATUSES, enteredBy: 'System', showRule: CARRIED_ROW, calc: pointStatusCalc },
  { key: 'pt_first_due', label: 'Original timeline', type: 'date', enteredBy: 'System', showRule: CARRIED_ROW },
  { key: 'pt_due', label: 'Revised timeline', type: 'date', enteredBy: 'System', showRule: AND(CARRIED_ROW, filled(F('pt_due')), ne(F('pt_due'), F('pt_first_due'))) },
  { key: 'vendor_closure', label: 'Vendor closure comment', type: 'longText', enteredBy: 'Vendor', showRule: CARRIED_ROW, requiredRule: CARRIED_ROW },
  { key: 'vendor_judgment', label: 'Vendor judgment', type: 'dropdown', options: CLOSED_NOT, enteredBy: 'Vendor', showRule: CARRIED_ROW, requiredRule: CARRIED_ROW },
  { key: 'closed_on', label: 'Closed on', type: 'date', enteredBy: 'Vendor', showRule: AND(CARRIED_ROW, VENDOR_CLOSED), requiredRule: AND(CARRIED_ROW, VENDOR_CLOSED) },
  { key: 'late_reason', label: 'Reason closed after timeline', type: 'longText', enteredBy: 'Vendor', showRule: AND(CARRIED_ROW, CLOSED_LATE), requiredRule: AND(CARRIED_ROW, CLOSED_LATE) },
  // Written by MSIL's ✓ / ✕ on a point the vendor reports closed (RowReviewStage.recordTo).
  { key: 'pic_judgment', label: CLOSURE_DECISION.label, optionLabels: CLOSURE_DECISION.optionLabels, type: 'dropdown', options: ['Accept', 'Reject'], enteredBy: 'System', showRule: CARRIED_ROW },
  // The day MSIL checked the closure (accepted or not), client Dec 9: the re-inspection's MSIL date.
  { key: 'pic_judged_on', label: 'MSIL checked on', type: 'date', enteredBy: 'System', visibleTo: ['System'] }
]
/** MSIL's review of a point: its plan and target date, or (carried, vendor says closed) its closure. */
export const pointStage = (): RowReview['stages'][number] => ({
  role: 'PIC', decisionColumn: 'pic_decision', acceptValue: 'Accept', rejectValue: 'Reject', columns: ['pic_remark'], commentColumn: 'pic_remark',
  rejectTo: [{ label: 'Send back to Vendor', to: 'Vendor' }],
  recordTo: { column: 'pic_judgment', when: { column: 'vendor_judgment', equals: ['Closed'] }, dateColumn: 'pic_judged_on' }
})
/**
 * Live point rounds (client, Dec 8 — OTOP, then Part inspection), for a point table whose plan columns are `plan` / `date`:
 *  - The next round opens as soon as the vendor SENDS a point's plan and date (no wait for the PIC).
 *  - The PIC decides the plan (Accept / Reject) and, separately, the closure; the closure is decided only once the plan
 *    of that point is accepted. A rejected plan sets aside a closure already given: the point stays in its round.
 *  - Before its date the vendor can only close a point; once the date has passed without closure, or MSIL rejects the
 *    closure, the vendor gives a new plan and date (with the reason for the delay) and the point moves on.
 *  - Each carried point shows at once where it stands (e.g. "Vendor closed"), counted in its round's header.
 */
export function livePoints(o: {
  plan: string; date: string; overdueKey: string
  /**
   * Part inspection (client, Dec 23): a closure MSIL keeps open takes a new action plan (vendor comment) and target date
   * on its row, which MSIL accepts or sends back like any plan; the point is then closed in the NEXT round (round 3 …),
   * not again on the same row (also OT and OTOP, Dec 23). Off (the Dec 16 rule): the vendor comments, gives a new date and
   * may close again at once.
   */
  closureOpenNextRound?: boolean
}) {
  const VENDOR_CLOSED = eq(F('vendor_judgment'), K('Closed'))
  /** Client, Dec 16: MSIL left the closure open; the accepted plan stays, the vendor comments, gives a new date, closes again. */
  const RECLOSING = eq(F('reclosing'), K('Yes'))
  /** Dec 23 (closureOpenNextRound): the kept-open closure's new plan and date, reviewed by MSIL, then on to the next round. */
  const NEXT_ROUND = !!o.closureOpenNextRound
  const REOPENED = RECLOSING
  /** A carried point past its date and not closed: a new plan and date are owed. */
  const OVERDUE = AND(CARRIED_ROW, ne(F('vendor_judgment'), K('Closed')), filled(F('pt_due')), gt(TODAY, F('pt_due')))
  /**
   * Client, Dec 9: before its date the vendor may ask to revise an open point's timeline ("Revise timeline"), with the
   * reason and a remark; it then gives a new plan (vendor comment) and date, which MSIL accepts or sends back — as for an
   * overdue point, only earlier.
   */
  const REVISING = AND(CARRIED_ROW, eq(F('revise'), K('Revise timeline')))
  /** The point needs (a new) plan and date. */
  // Client, Dec 9: one way to move a date — Revise date, also once the timeline has passed (tagged "Timeline passed");
  // an overdue point no longer asks for a new plan and date by itself.
  const NEEDS = NEXT_ROUND ? OR(blank(F('carried')), eq(F('pic_judgment'), K('Reject')), REVISING, REOPENED) : OR(blank(F('carried')), eq(F('pic_judgment'), K('Reject')), REVISING)
  /** Sent to MSIL (awaiting or accepted), with its plan and date: ready for the next round. */
  // Client, Dec 8: one step after another — the next round opens as soon as the plan (or, after a closure left Open, the
  // vendor comment) and its date are in, not only once sent. A plan the PIC sent back counts only once it has changed.
  const READY = AND(ne(F('pic_judgment'), K('Accept')), NEEDS, OR(ge(F('_stage'), K(0)), blank(F('_note')), ne(F(o.plan), F(`_returned.${o.plan}`))), filled(F(o.plan)), filled(F(o.date)))
  /**
   * A carried point the vendor has not closed yet (and that is not overdue): its closure is owed, so the form comes back
   * to the vendor for it (as agreed first); past its date a new plan is owed instead.
   */
  // Owed only once its date has come (client, Dec 8): before that the vendor may close it whenever it is done, and its
  // Submit sends the form on to MSIL (it does not come back for a point still within its date).
  /** MSIL has decided the closure (Closed or Open): its cells stay as they were submitted. */
  const CLOSURE_DECIDED = filled(F('pic_judgment'))
  const CLOSURE_OWED = AND(CARRIED_ROW, blank(F('vendor_judgment')), ne(F(o.overdueKey), K('Yes')), filled(F('pt_due')), le(F('pt_due'), TODAY))
  const STATUSES = ['Closure awaiting MSIL', 'Closure awaiting MSIL · plan pending', 'Closure rejected', 'New target date given', 'New target date requested', 'Overdue', 'Due this week', 'Plan accepted: vendor to close', 'Closed on time', 'Closed late']
  const statusCalc: CalcSpec = {
    rules: [
      { when: AND(CARRIED_ROW, eq(F('pic_judgment'), K('Accept')), OR(blank(F('pt_first_due')), blank(F('closed_on')), le(F('closed_on'), F('pt_first_due')))), value: val('Closed on time') },
      { when: AND(CARRIED_ROW, eq(F('pic_judgment'), K('Accept'))), value: val('Closed late') },
      { when: AND(CARRIED_ROW, eq(F('pic_judgment'), K('Reject'))), value: val('Closure rejected') },
      { when: AND(CARRIED_ROW, VENDOR_CLOSED, ne(F('plan_ok'), K('Accept'))), value: val('Closure awaiting MSIL · plan pending') },
      // Dec 23 (closureOpenNextRound): its new plan and date accepted, the point is closed in the next round.
      ...(NEXT_ROUND ? [{ when: AND(CARRIED_ROW, REOPENED, eq(F('pic_decision'), K('Accept'))), value: val('New target date given') }] : []),
      // Client, Dec 16: a closure MSIL left open, not closed again yet.
      { when: AND(CARRIED_ROW, RECLOSING, blank(F('vendor_judgment'))), value: val('Closure rejected') },
      { when: AND(CARRIED_ROW, VENDOR_CLOSED), value: val('Closure awaiting MSIL') },
      { when: AND(REVISING, eq(F('pic_decision'), K('Accept'))), value: val('New target date given') },
      { when: REVISING, value: val('New target date requested') },
      { when: OVERDUE, value: val('Overdue') },
      { when: AND(CARRIED_ROW, filled(F('pt_due')), le(F('pt_due'), OFFSET(TODAY, 7))), value: val('Due this week') },
      { when: CARRIED_ROW, value: val('Plan accepted: vendor to close') }
    ],
    else: val('')
  }
  const ROW_STATUS = {
    column: 'pt_status',
    tones: { 'Closure awaiting MSIL': 'accent', 'Closure awaiting MSIL · plan pending': 'warning', 'Closure rejected': 'danger', 'New target date given': 'accent', 'New target date requested': 'warning', Overdue: 'danger', 'Due this week': 'warning', 'Plan accepted: vendor to close': 'neutral', 'Closed on time': 'success', 'Closed late': 'danger' } as Record<string, 'neutral' | 'accent' | 'success' | 'warning' | 'danger'>,
    onTime: 'Closed on time',
    late: 'Closed late'
  }
  /** The carried point's closure: only "Closed" (no "Not closed"), with its comment and date. */
  const closureColsLive = (): TableColumn[] => [
    { key: 'pt_status', label: 'Point status', type: 'dropdown', options: STATUSES, enteredBy: 'System', showRule: CARRIED_ROW, calc: statusCalc },
    ...closureCols().filter((c) => !['pt_status', 'vendor_closure', 'vendor_judgment', 'closed_on', 'late_reason', 'pic_judgment', 'pic_judged_on'].includes(c.key))
      // The timeline to meet follows the new date the vendor gives after a closure left open (client, Dec 16).
      .map((c) => (c.key === 'pt_due' ? { ...c, calc: { rules: [{ when: filled(F('new_due')), value: { kind: 'operand' as const, operand: F('new_due') } }], else: { kind: 'operand' as const, operand: F('pt_due') } } } : c)),
    { key: 'reclosing', label: 'Closure left open by MSIL', type: 'text', enteredBy: 'System', visibleTo: ['System'] },
    // Client, Dec 16: after a closure left open — a vendor comment and a new date (the accepted plan stays); the vendor
    // may close it again in the same submit.
    // (closureOpenNextRound: the point's own plan / date columns take the new plan and date instead.)
    { key: 'reclose_comment', label: 'Vendor comment', type: 'longText', enteredBy: 'Vendor', showRule: NEXT_ROUND ? AND(CARRIED_ROW, filled(F('reclose_comment'))) : AND(CARRIED_ROW, OR(RECLOSING, filled(F('reclose_comment')))), requiredRule: NEXT_ROUND ? undefined : AND(CARRIED_ROW, RECLOSING), lockRule: CLOSURE_DECIDED },
    { key: 'new_due', label: 'New target date', type: 'date', enteredBy: 'Vendor', showRule: NEXT_ROUND ? AND(CARRIED_ROW, filled(F('new_due'))) : AND(CARRIED_ROW, OR(RECLOSING, filled(F('new_due')))), requiredRule: NEXT_ROUND ? undefined : AND(CARRIED_ROW, RECLOSING), lockRule: CLOSURE_DECIDED },
    // Also once its date has passed (client, Dec 8): the vendor either closes it late (closed-on date and the reason it was
    // late) or gives the reason for delay with a new plan and date; "Overdue" shows until one of the two is given.
    // The action plan the vendor is closing against (from the point's previous round, carry.sync) — client, Dec 8.
    { key: 'pt_plan', label: 'Vendor action plan', type: 'longText', enteredBy: 'System', showRule: CARRIED_ROW },
    // Locked once submitted (client, Dec 8): a closure MSIL has decided (even left Open) is never edited again.
    // … and not offered once the point has moved on (client, Dec 9): past its date the vendor gave the reason for delay with
    // a new plan (vendor comment) and date, so its closure is given in the next round, not here.
    // Client, Dec 9: one "Vendor action" cell — Mark closed, or Revise date beside it (TableColumn.shareCellWith); while
    // the date is being revised, only the pressed Revise date shows.
    // closureOpenNextRound: no Mark closed on a closure MSIL kept open — it is closed in the next round.
    { key: 'vendor_judgment', label: 'Vendor action', type: 'dropdown', options: ['Closed'], enteredBy: 'Vendor', showRule: AND(CARRIED_ROW, OR(AND(ne(F('revise'), K('Revise timeline')), ...(NEXT_ROUND ? [ne(F('reclosing'), K('Yes'))] : [])), filled(F('vendor_judgment')))), lockRule: OR(CLOSURE_DECIDED, AND(blank(F('vendor_judgment')), REVISING), AND(blank(F('vendor_judgment')), OVERDUE, filled(F(o.plan)), filled(F(o.date)))), lockMessage: 'Moved on: closed in the next round, or the timeline is being revised.' },
    { key: 'vendor_closure', label: 'Vendor closure comment', type: 'longText', enteredBy: 'Vendor', showRule: AND(CARRIED_ROW, VENDOR_CLOSED), requiredRule: AND(CARRIED_ROW, VENDOR_CLOSED), lockRule: CLOSURE_DECIDED },
    { key: 'closed_on', label: 'Closed on', type: 'date', enteredBy: 'Vendor', showRule: AND(CARRIED_ROW, VENDOR_CLOSED), requiredRule: AND(CARRIED_ROW, VENDOR_CLOSED), lockRule: CLOSURE_DECIDED },
    ...closureCols().filter((c) => c.key === 'late_reason').map((c) => ({ ...c, lockRule: CLOSURE_DECIDED })),
    // Revise the timeline (client, Dec 9): offered on an open point not closed, not decided — before or after its date;
    // then the new date, the vendor comment (why) and the reason (tagged "Timeline revised") for MSIL's decision.
    { key: 'revise', label: 'Timeline revision', type: 'dropdown', options: ['Revise timeline'], optionLabels: { 'Revise timeline': 'Revise date' }, enteredBy: 'Vendor', optionalAction: true, shareCellWith: 'vendor_judgment',
      // Client, Dec 9: only on a plan MSIL has accepted (a timeline to revise); Mark closed does not wait for it.
      showRule: AND(CARRIED_ROW, OR(filled(F('revise')), AND(eq(F('plan_ok'), K('Accept')), blank(F('vendor_judgment')), blank(F('pic_judgment')), ne(F('reclosing'), K('Yes'))))),
      lockRule: OR(CLOSURE_DECIDED, filled(F('vendor_judgment')), AND(filled(F('revise')), ge(F('_stage'), K(0)))) },
    // The closure MSIL left open (the decision column then decides the new plan); a closed point shows it there.
    { key: 'pic_judgment', label: CLOSURE_DECISION.label, optionLabels: CLOSURE_DECISION.optionLabels, type: 'dropdown', options: ['Accept', 'Reject'], enteredBy: 'System', showRule: AND(CARRIED_ROW, eq(F('pic_judgment'), K('Reject'))) },
    // From the point's previous round (carry.sync): MSIL's decision on the plan this point carries.
    { key: 'plan_ok', label: 'Action plan accepted (previous round)', type: 'text', enteredBy: 'System', visibleTo: ['System'] },
    // The action plan a point carries on: its own plan where it was raised; on a carried point, the one it brought (a
    // later vendor comment never replaces the plan MSIL accepted — client, Dec 8).
    { key: 'plan_src', label: 'Action plan carried on', type: 'longText', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [{ when: NEXT_ROUND ? AND(CARRIED_ROW, ne(F('reclosing'), K('Yes'))) : CARRIED_ROW, value: { kind: 'operand', operand: F('pt_plan') } }], else: { kind: 'operand', operand: F(o.plan) } } },
    // (closureOpenNextRound: a closure kept open carries its NEW plan — the vendor comment MSIL accepted — into the next round.)
    { key: o.overdueKey, label: 'Overdue', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [{ when: OVERDUE, value: val('Yes') }], else: val('') } },
    // The PIC may decide now: a closure only after the plan it carries is accepted.
    { key: 'decide_ok', label: 'PIC may decide', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [
      { when: AND(CARRIED_ROW, VENDOR_CLOSED, blank(F('pic_judgment')), ne(F('plan_ok'), K('Accept'))), value: val('No') },
      // Client, Dec 9: nothing to decide on a carried point the vendor has not acted on yet (not closed, no new plan and
      // timeline), e.g. one whose timeline has passed.
      { when: AND(CARRIED_ROW, blank(F('pic_judgment')), blank(F('vendor_judgment')), OR(blank(F(o.plan)), blank(F(o.date)))), value: val('No') }
    ], else: val('Yes') } }
  ]
  /**
   * Client, Dec 13: as the vendor's "Closed on", the PIC gives the day it checked a closure (Closed or Open), filled with
   * today once a decision is chosen and editable while deciding, then kept (also when the point goes back to the vendor):
   * the re-inspection's PIC date is the latest of them (carry.hostLatestOf). A comment of its own on a closure it closes
   * (optional, shown only on Closed).
   */
  const CLOSURE_JUDGED = filled(F('pic_judgment'))
  const CLOSURE_BEING_DECIDED = AND(CARRIED_ROW, VENDOR_CLOSED, blank(F('pic_judgment')), filled(F('pic_decision')))
  const CLOSING = AND(CARRIED_ROW, VENDOR_CLOSED, eq(F('pic_decision'), K('Accept')), ne(F('pic_judgment'), K('Reject')))
  const picClosureCols = (): TableColumn[] => [
    { key: 'pic_judged_on', label: 'PIC closed on', altLabel: { when: OR(eq(F('pic_judgment'), K('Reject')), AND(blank(F('pic_judgment')), eq(F('pic_decision'), K('Reject')))), label: 'PIC checked on' },
      type: 'date', enteredBy: 'PIC', showRule: AND(CARRIED_ROW, OR(VENDOR_CLOSED, CLOSURE_JUDGED), OR(CLOSURE_JUDGED, filled(F('pic_decision')), filled(F('pic_judged_on')))),
      stampDateWhen: OR(filled(F('pic_judged_on')), CLOSURE_BEING_DECIDED), lockRule: CLOSURE_JUDGED },
    { key: 'pic_closure_comment', label: 'PIC closure comment', type: 'longText', enteredBy: 'PIC', showRule: CLOSING, showWhen: { column: 'pic_decision', equals: ['Accept'] } }
  ]
  /** A remark column beside them: not offered on a closure being closed (the closure comment is), unless already given. */
  const REMARK_SHOWN = OR(filled(F('pic_remark')), blank(F('carried')), ne(F('vendor_judgment'), K('Closed')), ne(F('pic_decision'), K('Accept')), eq(F('pic_judgment'), K('Reject')))
  /** MSIL's review: the closure waits for the plan's acceptance. */
  const stage = (): RowReview['stages'][number] => ({ ...pointStage(), columns: ['pic_remark', 'pic_judged_on', 'pic_closure_comment'], keepColumns: ['pic_judged_on'],
    closureReject: { when: { column: 'vendor_judgment', equals: ['Closed'] }, clear: ['vendor_judgment', 'vendor_closure', 'closed_on', 'late_reason', 'pic_judgment', 'pic_closure_comment', 'reclose_comment', 'new_due'], mark: { column: 'reclosing', value: 'Yes' } }, waitFor: { column: 'decide_ok', equals: ['Yes'] }, waitNote: 'Waiting: the vendor closes the point or gives a new plan and timeline; a closure after its action plan is accepted' })
  /** nextRow.carry settings: the copy follows its plan's decision; a rejected plan takes the copy (and any closure on it) back. */
  const carryLive = { sync: [{ to: 'plan_ok', from: 'pic_decision' }, { to: 'pt_plan', from: 'plan_src' }], dropWhenSourceLeaves: { note: 'Action plan rejected: the closure given in the next round is set aside; the point stays in this round.' } }
  /**
   * Why the point's date moves (client, Dec 9): ONE reason dropdown, whether its date passed, the vendor revises it, or
   * (`alsoWhen`, e.g. a new timeline beyond MRD) another case asks for a reason; and one remark for the date change
   * (overdue or revised). A beyond-MRD remark, where there is one, stays separate.
   */
  const changeCols = (also?: { when: ConditionNode; tag: string }): TableColumn[] => {
    const moved = REVISING
    const asked = also ? OR(moved, also.when) : moved
    // Client, Dec 9: one "Reason" column after the plan, tagged with why it is asked; the vendor comment says the rest
    // (no separate delay / revision remark).
    return [{
      key: 'overdue_reason', label: 'Reason', type: 'dropdown', optionsFrom: 'delay-reasons', enteredBy: 'Vendor', showRule: asked, requiredRule: asked,
      tags: [
        { when: AND(REVISING, OVERDUE), label: 'Timeline passed', tone: 'warning' },
        { when: AND(REVISING, OR(blank(F('pt_due')), le(TODAY, F('pt_due')))), label: 'New target date given', tone: 'accent' },
        ...(also ? [{ when: also.when, label: also.tag, tone: 'danger' as const }] : [])
      ]
    }]
  }
  return { VENDOR_CLOSED, OVERDUE, REVISING, NEEDS, READY, changeCols, CLOSURE_OWED, STATUSES, statusCalc, ROW_STATUS, closureCols: closureColsLive, picClosureCols, REMARK_SHOWN, stage, carryLive }
}
export const pointCols = (nextNoField: string): TableColumn[] => [
  { key: 'point_no', label: '#', type: 'number', enteredBy: 'System', autoFill: { from: 'field', key: nextNoField } },
  { key: 'carried', label: 'Carried from round', type: 'number', enteredBy: 'System', visibleTo: ['System'] }
]
/** A point holding its round up: not closed by MSIL, and its plan not yet given / accepted, or not yet judged. */
export const unsettledRow = (plan: string, date: string, needs: ConditionNode = NEEDS_PLAN_ROW) =>
  AND(ne(F('pic_judgment'), K('Accept')), OR(ne(F('pic_decision'), K('Accept')), AND(needs, OR(blank(F(plan)), blank(F(date))))))
/** The calculated round fields of a closure loop over `table` whose checks are the rows of `host`. */
/**
 * A point ready for the next round (client, Nov 28): not closed, and its new plan + timeline accepted by the PIC. The
 * first ready point of a round opens the next round; points ready later join it (nextRow.carry.join).
 */
export const READY_ROW = (plan: string, date: string) => AND(ne(F('pic_judgment'), K('Accept')), eq(F('pic_decision'), K('Accept')), filled(F(plan)), filled(F(date)))
/** Still being decided somewhere (any round): not closed and not ready for the next round. */
const PENDING_ROW = (plan: string, date: string) => AND(ne(F('pic_judgment'), K('Accept')), OR(ne(F('pic_decision'), K('Accept')), blank(F(plan)), blank(F(date))))
export function closureCalcs(o: {
  table: string; host: string; p: string; plan: string; date: string; round: ConditionNode; actual?: string
  /** Overrides (OTOP, Dec 8): when a point needs a new plan, when it is ready for the next round, when its closure is owed. */
  needs?: ConditionNode; ready?: ConditionNode; closureOwed?: ConditionNode
  /** A check row (host) still missing what closes its round; default: its actual date is blank. */
  hostMissing?: ConditionNode
}): PpFieldSpec[] {
  const needs = o.needs ?? NEEDS_PLAN_ROW
  const ready = o.ready ?? READY_ROW(o.plan, o.date)
  const cnt = (where?: ConditionNode): CalcSpec => ({ rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: o.table }], ...(where ? { where } : {}) } })
  const n = (k: string) => `${o.p}${k}`
  return [
    { k: n('host_rows'), l: 'Checks done', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: o.host }] } } },
    { k: n('current_round'), l: 'Current round', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: { rules: [], else: { kind: 'math', op: '+', left: F(n('host_rows')), right: K(1) } } },
    { k: n('new_points'), l: 'Points raised', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: cnt(blank(F('carried'))) },
    { k: n('next_point_no'), l: 'Next point number', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: { rules: [], else: { kind: 'math', op: '+', left: F(n('new_points')), right: K(1) } } },
    { k: n('round_points'), l: 'Points in the current round', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: cnt(o.round) },
    { k: n('round_open'), l: 'Points of the current round not settled', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: cnt(AND(o.round, unsettledRow(o.plan, o.date, needs))) },
    { k: n('round_unclosed'), l: 'Points of the current round not closed by MSIL', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: cnt(AND(o.round, ne(F('pic_judgment'), K('Accept')))) },
    { k: n('prev_round_open'), l: 'Points of the round just checked not settled', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: cnt(AND(eq(F('round'), F(n('host_rows'))), unsettledRow(o.plan, o.date, needs))) },
    // Any round: a point of an earlier round can still be worked on after the next round opened.
    { k: n('pic_waiting'), l: 'Plans the vendor still owes', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: cnt(AND(needs, OR(blank(F(o.plan)), blank(F(o.date))))) },
    { k: n('round_ready'), l: 'Points of the current round ready for the next (new timeline accepted)', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: cnt(AND(o.round, ready)) },
    { k: n('prev_round_ready'), l: 'Points of the round just checked ready for the next', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: cnt(AND(eq(F('round'), F(n('host_rows'))), ready)) },
    { k: n('pending_any'), l: 'Points still being decided (any round)', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: cnt(PENDING_ROW(o.plan, o.date)) },
    ...(o.actual ? [{ k: n('host_missing'), l: 'Checks without their actual date', t: 'number' as const, by: 'System' as const, src: 'calculated' as const, hidden: true, calc: { rules: [], else: { kind: 'aggregate' as const, fn: 'count' as const, sources: [{ table: o.host }], where: o.hostMissing ?? blank(F(o.actual)) } } }] : []),
    // From the point table alone (no dependency on the check rows, whose status uses it): open points of the latest round.
    { k: n('latest_round'), l: 'Latest round with points', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: { rules: [], else: { kind: 'aggregate', fn: 'max', sources: [{ table: o.table, column: 'round' }] } } },
    { k: n('latest_round_open'), l: 'Points of the latest round not accepted by MSIL', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: cnt(AND(eq(F('round'), F(n('latest_round'))), ne(F('pic_judgment'), K('Accept')))) },
    { k: n('closure_waiting'), l: 'Closures the vendor still owes', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: cnt(o.closureOwed ?? AND(CARRIED_ROW, blank(F('vendor_judgment')))) }
  ]
}

/**
 * Client, Dec 9: OT's rounds run as OTOP's (livePoints) — the next round opens as soon as the vendor sends a plan and
 * date; the vendor marks a point closed or revises its date whatever MSIL has decided yet; MSIL decides the plan, then
 * the closure.
 */
// Client, Dec 23: as Part inspection — a closure MSIL keeps open gets a new plan + date (reviewed), then closes in the next round.
const OT_LIVE = livePoints({ plan: 'action_plan', date: 'target_date', overdueKey: 'ot_overdue_row', closureOpenNextRound: true })
const CURRENT_ROUND = eq(F('round'), F('current_round'))
/** Every reason of the current round accepted, the latest actual not beyond MRD, and that round's revised OT target date not there yet. */
// Also after an actual beyond MRD: the OT stays Non-OT, but its reasons still go round until MSIL closes each one.
// … and once the revised OT of this round is done (its actual date): one check at the end of each round.
// A new timeline accepted for a reason opens the next round (client, Nov 28); reasons given one later join it.
const REOT_DUE = AND(IS_NON_OT, gt(F('round_ready'), K(0)))
/** Back to the vendor: a plan to give, a closure to give, or a Non-OT round with no open reason. */
const VENDOR_NEEDED = OR(AND(IS_NON_OT, gt(F('pic_points_waiting'), K(0))), AND(IS_NON_OT, gt(F('closure_waiting'), K(0))), AND(IS_NON_OT, eq(F('ot_case_status'), K('Open')), eq(F('round_points'), K(0))), AND(IS_NON_OT, eq(F('pending_any'), K(0)), gt(F('host_missing'), K(0))))
/** Revised OT target date row: the actual OT is after that date (or not done and the due date is past), still within MRD. */
const REOT_LATE = AND(
  filled(F('due_date')),
  OR(gt(F('actual_date'), F('due_date')), AND(blank(F('actual_date')), gt(TODAY, F('due_date')))),
  OR(blank(F('actual_date')), le(F('actual_date'), OT_LIMIT))
)
/** Row status: the system's (beyond MRD = Non-OT; before an actual, a plan beyond MRD = Non-OT) and the PIC's, who may turn the system's OT into Non-OT. */
const STATUS_COLS: TableColumn[] = [
  {
    key: 'system_status', label: 'System', group: 'OT status', type: 'text', enteredBy: 'System',
    calc: {
      rules: [
        { when: AND(filled(F('actual_date')), gt(F('actual_date'), OT_LIMIT)), value: val('Non-OT') },
        { when: filled(F('actual_date')), value: val('OT') },
        { when: AND(filled(F('planned_date')), gt(F('planned_date'), OT_LIMIT)), value: val('Non-OT') }
      ],
      else: val('')
    }
  },
  // MSIL's judgment is required on an OT (client point 187): the dashboards show "Awaiting MSIL" until it is given.
  { key: 'pic_status', label: 'PIC (MSIL)', group: 'OT status', type: 'dropdown', options: ['OT', 'Non-OT'], enteredBy: 'PIC', showRule: eq(F('system_status'), K('OT')), requiredRule: eq(F('system_status'), K('OT')) },
  // Client, Dec 13: the day MSIL verified the OT (as OTOP), owed by the PIC before it sends the form on.
  { key: 'pic_verify_date', label: 'MSIL Verification Date', group: 'OT status', type: 'date', enteredBy: 'PIC', showRule: eq(F('system_status'), K('OT')), requiredRule: eq(F('system_status'), K('OT')), requiredOnSubmit: true }
]
/** A revised OT check: Non-OT while a reason of its round is not yet accepted by MSIL, whatever the date. */
const REVISED_STATUS_COLS: TableColumn[] = [
  { ...STATUS_COLS[0], calc: { ...STATUS_COLS[0].calc!, rules: [{ when: AND(gt(F('latest_round'), K(1)), gt(F('latest_round_open'), K(0))), value: val('Non-OT') }, ...STATUS_COLS[0].calc!.rules] } },
  STATUS_COLS[1],
  STATUS_COLS[2]
]
// Delay ≠ Non-OT: the vendor slipped past their own plan (or the plan is past the system target date) but is still
// within MRD. Never shown together with Non-OT, so a delay and a deviation cannot both be asked for.
// Round 1 only (a revised OT target date row asks for its own delay reason).
const R1_ACTUAL = F('ot_check.actual_date')
const needsDelayReason = AND(
  ne(F('ot_status'), K('Non-OT')),
  eq(F('reot_rows'), K(0)),
  OR(
    AND(gt(F('ot_planned_date'), TARGET), le(F('ot_planned_date'), OT_LIMIT), OR(blank(R1_ACTUAL), le(R1_ACTUAL, OT_LIMIT))),
    AND(filled(R1_ACTUAL), gt(R1_ACTUAL, F('ot_planned_date')), le(R1_ACTUAL, OT_LIMIT))
  )
)
const goAheadApplicable = eq(F('applicability_of_msil_tool_go_ahead'), K('Y'))
/** Reason rows: a reason from a master list and a remark per row; the user adds as many rows as there are reasons. */
const reasonRows = (listId: string, o: { reasonRequired: boolean; remarkBy?: 'PIC' | 'Vendor'; actionPlan?: boolean }): TableColumn[] => [
  { key: 'reason', label: 'Reason', type: 'dropdown', optionsFrom: listId, required: o.reasonRequired },
  { key: 'remark', label: 'Remark', type: 'longText', required: true, enteredBy: o.remarkBy },
  // OT: the vendor's action plan for each reason.
  ...(o.actionPlan ? [{ key: 'action_plan', label: 'Action plan', type: 'longText', required: true, enteredBy: 'Vendor' } as TableColumn] : [])
]

const PP9: PpFieldSpec[] = [
  // Stage 1 · MSIL tool go-ahead: from ENOVIA. The date and the vendor's optional remark only when it applies.
  { k: 'applicability_of_msil_tool_go_ahead', l: 'MSIL tool go-ahead applicability', t: 'yesNo', by: 'System', src: 'enovia', vendor: true, section: S1 },
  { k: 'msil_tool_go_ahead_date', l: 'MSIL tool go-ahead date', t: 'date', by: 'System', src: 'enovia', vendor: true, section: S1, frules: [{ when: goAheadApplicable, action: 'show' }] },
  { k: 'tool_go_ahead_remark', l: 'Tool go-ahead remark (Vendor)', t: 'longText', by: 'Vendor', val: true, section: S1, frules: [{ when: goAheadApplicable, action: 'show' }] },
  // The tool dates in phases, as OTOP (client, Dec 8): each date when it happens, also once the form is with MSIL.
  ...gateChain([...cutting.fields, ...assembly.fields, ...trial.fields].map(toSpec), OT_ACTUAL_CHAIN).map(staged),
  // Stage 5 · OT in rounds. Round 1 is the OT check: the plan (ENOVIA), the vendor's Actual OT date, the OT status the
  // system works out (beyond MRD = Non-OT) and the PIC's OT status (the PIC may turn the system's OT into Non-OT). Non-OT
  // opens the round's reasons: one row per reason (who raised it and the round filled by the system), its remark, the
  // vendor's action plan and target date, and the PIC's ✓ / ✕ on each row. Every reason of the round accepted → the
  // A revised OT target date row (due on the round's latest target date) starts the next round, until the OT status is OT. An actual beyond
  // MRD stays Non-OT: no further revised OT target date, the case closes with the E-Doc deviation.
  { k: 'ot_planned_date', l: 'OT planned date', t: 'date', by: 'System', src: 'enovia', vendor: true, section: S5, notify: { roles: ['PIC'] }, hidden: true },
  {
    // The actual OT date too, whenever it happens (phases, client Dec 8).
    k: 'ot_check', l: 'OT check', t: 'table', by: 'Vendor', val: true, maxRows: 1, rowNoun: 'OT check', section: S5, vendor: true, alwaysEditable: true,
    showUnderGroupsOf: 'non_ot_rows', groupOffset: 0,
    cols: [
      { key: 'planned_date', label: 'OT planned date', type: 'date', enteredBy: 'System', calc: fromField('ot_planned_date') },
      // Not asked while the plan is beyond MRD (the system already says Non-OT; the vendor's target date comes first).
      // Not open before the tool trial's actual date (client point 185).
      { key: 'actual_date', label: 'Actual OT date', type: 'date', enteredBy: 'Vendor', requiredRule: AND(OR(blank(F('planned_date')), le(F('planned_date'), OT_LIMIT)), OT_STEPS_DONE), lockRule: EARLIER_OPEN(OT_ACTUAL_CHAIN), lockMessage: 'Enter the tool cutting, assembly and trial dates (planned and actual) first.' },
      ...STATUS_COLS
    ]
  },
  // Rounds (calculated, not shown): a Non-OT revised OT target date opens the next round; the current round's reasons, how many are not
  // accepted yet, the PIC's reasons still waiting for the vendor's plan, and the latest target date of the round.
  { k: 'reot_rows', l: 'Revised OT target date rows', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('reot') },
  { k: 'non_ot_found', l: 'Revised OT target dates with Non-OT', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('reot', OR(eq(F('system_status'), K('Non-OT')), eq(F('pic_status'), K('Non-OT')))) },
  // Round n + 1 starts with revised OT target date n; it holds the reasons carried from round n (closure) and new ones.
  ...closureCalcs({ table: 'non_ot_rows', host: 'reot', p: '', plan: 'action_plan', date: 'target_date', round: CURRENT_ROUND, actual: 'actual_date', needs: OT_LIVE.NEEDS, ready: OT_LIVE.READY, closureOwed: OT_LIVE.CLOSURE_OWED }).filter((s) => s.k !== 'host_rows' && s.k !== 'pic_waiting'),
  { k: 'host_rows', l: 'Checks done', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('reot') },
  { k: 'pic_points_waiting', l: 'Plans the vendor still owes', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('non_ot_rows', AND(OT_LIVE.NEEDS, OR(blank(F('action_plan')), blank(F('target_date'))))) },
  { k: 'next_target', l: 'Next revised OT target date', t: 'date', by: 'System', src: 'calculated', hidden: true, calc: { rules: [], else: { kind: 'aggregate', fn: 'max', sources: [{ table: 'non_ot_rows', column: 'target_date' }], where: AND(CURRENT_ROUND, ne(F('pic_judgment'), K('Accept'))) } } },
  // The latest round's Actual OT date (kept under its old key for the delay, deviation and dashboards).
  {
    k: 'actual_ot_date', l: 'Actual OT date', t: 'date', by: 'System', src: 'calculated', hidden: true,
    calc: { rules: [{ when: filled(F('reot.actual_date')), value: { kind: 'operand', operand: F('reot.actual_date') } }, { when: filled(F('ot_check.actual_date')), value: { kind: 'operand', operand: F('ot_check.actual_date') } }], else: val('') }
  },
  {
    // The latest round decides: the system's Non-OT, else the PIC's status, else the system's; a revised OT target date not done yet is Non-OT.
    k: 'ot_status', l: 'OT status', t: 'dropdown', o: ['OT', 'Non-OT'], by: 'System', src: 'calculated', vendor: true, list: true, hidden: true,
    calc: {
      rules: [
        { when: eq(F('reot.system_status'), K('Non-OT')), value: val('Non-OT') },
        // A reason MSIL has not closed yet keeps it Non-OT.
        // … or a reason still being decided in any round, or a revised OT not done yet (needed to close its round).
        { when: AND(filled(F('reot')), OR(gt(F('round_unclosed'), K(0)), gt(F('pending_any'), K(0)), gt(F('host_missing'), K(0)))), value: val('Non-OT') },
        { when: filled(F('reot.pic_status')), value: { kind: 'operand', operand: F('reot.pic_status') } },
        { when: filled(F('reot.system_status')), value: { kind: 'operand', operand: F('reot.system_status') } },
        { when: filled(F('reot')), value: val('Non-OT') },
        { when: eq(F('ot_check.system_status'), K('Non-OT')), value: val('Non-OT') },
        { when: filled(F('ot_check.pic_status')), value: { kind: 'operand', operand: F('ot_check.pic_status') } },
        { when: filled(F('ot_check.system_status')), value: { kind: 'operand', operand: F('ot_check.system_status') } }
      ],
      else: val('')
    }
  },
  // For the dashboards (client point 187): MSIL's judgment — "Awaiting MSIL" while the vendor's OT is not yet judged
  // (a Non-OT counts at once) — dated with the vendor's actual OT date.
  {
    k: 'ot_msil_status', l: 'OT status (MSIL)', t: 'dropdown', o: ['OT', 'Non-OT', 'Awaiting MSIL'], by: 'System', src: 'calculated', vendor: true, dash: true, list: true, hidden: true,
    calc: {
      rules: [
        { when: eq(F('ot_status'), K('Non-OT')), value: val('Non-OT') },
        { when: AND(filled(F('reot')), filled(F('reot.pic_status'))), value: { kind: 'operand', operand: F('reot.pic_status') } },
        { when: AND(filled(F('reot')), eq(F('ot_status'), K('OT'))), value: val('Awaiting MSIL') },
        { when: filled(F('ot_check.pic_status')), value: { kind: 'operand', operand: F('ot_check.pic_status') } },
        { when: eq(F('ot_status'), K('OT')), value: val('Awaiting MSIL') }
      ],
      else: val('')
    }
  },
  { k: 'ot_status_date', l: 'OT status date (vendor)', t: 'date', by: 'System', src: 'calculated', vendor: true, dash: true, list: true, hidden: true, calc: { rules: [], else: { kind: 'operand', operand: F('actual_ot_date') } } },
  {
    k: 'ot_case_status', l: 'OT case status', t: 'dropdown', o: ['Open', 'Closed'], by: 'System', src: 'calculated', vendor: true, dash: true, list: true, hidden: true,
    calc: {
      rules: [
        { when: eq(F('ot_status'), K('OT')), value: val('Closed') },
        { when: AND(IS_NON_OT, LATE_ACTUAL, gt(F('round_points'), K(0)), eq(F('round_open'), K(0)), gt(F('host_rows'), K(0)), eq(F('round_unclosed'), K(0)), eq(F('pending_any'), K(0)), eq(F('host_missing'), K(0)), OR(eq(F('deviation_raised'), K('Not applicable')), AND(eq(F('deviation_raised'), K('Yes')), filled(F('e_doc_number')), filled(F('deviation_approval_status'))))), value: val('Closed') },
        { when: IS_NON_OT, value: val('Open') }
      ],
      else: val('')
    }
  },
  {
    // Given whenever the delay shows up, also while the form is with the PIC (dates in phases).
    k: 'ot_delay_reason', l: 'Delay reason, remark and action plan', t: 'table', by: 'Vendor', alsoBy: ['PIC'], val: true, section: S5, minRows: 1, alwaysEditable: true,
    cols: reasonRows('delay-reasons', { reasonRequired: true, actionPlan: true }),
    frules: [{ when: needsDelayReason, action: 'show' }, { when: needsDelayReason, action: 'makeMandatory' }]
  },
  {
    k: 'non_ot_rows', l: 'Non-OT rounds', t: 'table', by: 'Vendor', val: true, addRowsBy: ['Vendor', 'PIC'], rowNoun: 'Non-OT reason', groupRowsBy: 'round', section: S5, vendor: true, hideRowNumber: true,
    cols: [
      { key: 'round', label: 'Round', type: 'number', enteredBy: 'System', autoFill: { from: 'field', key: 'current_round' } },
      ...pointCols('next_point_no'),
      { key: 'raised_by', label: 'Raised by', type: 'text', enteredBy: 'System', autoFill: { from: 'author' } },
      { key: 'reason', label: 'Non-OT reason', type: 'dropdown', optionsFrom: 'non-ot-reasons', required: true, ownerFrom: 'raised_by', lockRule: CARRIED_ROW },
      { key: 'remark', label: 'Remark', type: 'longText', required: true, ownerFrom: 'raised_by', lockRule: CARRIED_ROW },
      // The action plan the point carries (the one MSIL accepted), shown on each later round — client, Dec 8.
      ...OT_LIVE.closureCols(),
      { key: 'action_plan', label: 'Action plan', altLabel: { when: CARRIED_ROW, label: 'Vendor comment' }, type: 'longText', enteredBy: 'Vendor', showRule: OT_LIVE.NEEDS, requiredRule: OT_LIVE.NEEDS },
      { key: 'target_date', label: 'Target date', altLabel: { when: eq(F('reclosing'), K('Yes')), label: 'New target date' }, type: 'date', enteredBy: 'Vendor', showRule: OT_LIVE.NEEDS, requiredRule: OT_LIVE.NEEDS },
      ...OT_LIVE.changeCols(),
      pointDecisionCol(OT_LIVE.NEEDS),
      ...OT_LIVE.picClosureCols(),
      { key: 'pic_remark', label: 'PIC remark', type: 'longText', enteredBy: 'PIC', showRule: OT_LIVE.REMARK_SHOWN, showWhen: { column: 'pic_decision', equals: ['Accept', 'Reject'] }, requiredWhen: { column: 'pic_decision', equals: ['Reject'] } }
    ],
    rowStatus: OT_LIVE.ROW_STATUS,
    rowReview: {
      stages: [OT_LIVE.stage()],
      // Accepted reasons lead to the revised OT target date, not to approval; the PIC adds reasons at any time.
      approveWhenClosed: false,
      reviewerAddsRows: true,
      sendEachRow: true,
      mustChangeOnResend: ['action_plan'],
      // The vendor keeps updating a point (its plan, timeline, status) while it waits for MSIL's decision.
      fillerEditsWhilePending: false,
      // The vendor's plan and target date close the round at once; the PIC objects only if he disagrees.
    },
    frules: [{ when: OR(IS_NON_OT, filled(F('non_ot_rows'))), action: 'show' }, { when: IS_NON_OT, action: 'makeMandatory' }]
  },
  {
    // Revised OT target date n opens round n + 1 (at the top of that round's card); it starts once every reason of round n is accepted,
    // due on that round's latest target date. Missing the due date (still within MRD) asks for a delay reason.
    k: 'reot', l: 'Revised OT target date', t: 'table', by: 'Vendor', val: true, maxRows: 1, lockEarlierRows: true, alwaysEditable: true, rowNoun: 'revised OT target date', section: S5, vendor: true,
    groupTitles: { first: 'OT check', next: 'OT check' },
    showUnderGroupsOf: 'non_ot_rows', groupOffset: 1,
    // Starting revised OT target date n carries round n's open reasons into round n + 1 for their closure.
    nextRow: { when: REOT_DUE, keepWhile: gt(F('prev_round_ready'), K(0)), carry: { table: 'non_ot_rows', roundColumn: 'round', when: OT_LIVE.READY, keep: ['point_no', 'raised_by', 'reason', 'remark'], matchOn: ['point_no'], fromColumn: 'carried', copy: liveCopy('target_date'), join: true, hostTarget: { column: 'due_date', from: 'pt_due' }, ...OT_LIVE.carryLive } },
    // An earlier revised OT stays open until its actual date (and what else it asks) is in — needed to close that round.
    earlierRowsOpenUntilDone: true,
    cols: [
      { key: 'due_date', label: 'Revised OT target date', type: 'date', enteredBy: 'System', autoFill: { from: 'field', key: 'next_target' } },
      // Done on its target date: owed once that date has come.
      { key: 'actual_date', label: 'Actual OT date', type: 'date', enteredBy: 'Vendor', requiredRule: AND(filled(F('due_date')), le(F('due_date'), TODAY)) },
      ...REVISED_STATUS_COLS,
      { key: 'reason', label: 'Delay reason', type: 'dropdown', optionsFrom: 'delay-reasons', enteredBy: 'Vendor', showRule: REOT_LATE, requiredRule: REOT_LATE },
      { key: 'remark', label: 'Delay remark', type: 'longText', enteredBy: 'Vendor', showRule: REOT_LATE, requiredRule: REOT_LATE }
    ],
    frules: [{ when: filled(F('reot')), action: 'show' }]
  },
  // Stage 8 · Deviation (Non-OT beyond MRD): raised? (Yes / No = pending / Not applicable), then the E-Doc number
  // (searchable) and its approval status. MSIL only: the vendor never sees them.
  { k: 'deviation_raised', l: 'Deviation raised', t: 'dropdown', o: ['Yes', 'No', 'Not applicable'], by: 'PIC', section: S8 },
  { k: 'e_doc_number', l: 'E-Doc number', t: 'text', by: 'PIC', section: S8, search: true },
  { k: 'deviation_approval_status', l: 'Deviation approval status', t: 'dropdown', o: ['Approved', 'Pending', 'Rejected'], by: 'PIC', section: S8, dash: true }
]

export const PP9_CONFIG: PpActivityConfig = {
  // Client #251: the current status at the top ("Non-OT"), Red / Green.
  headline: { field: 'ot_status', bad: ['Non-OT'], good: ['OT'] },
  fields: PP9,
  // A late tool step pushes the later ones, the OT date and the part's inspection (client points 182, 183).
  cascade: {
    steps: [
      { label: 'Tool cutting start', planned: 'tool_cutting_planned_start_date', actual: 'tool_cutting_actual_start_date' },
      { label: 'Tool cutting end', planned: 'tool_cutting_planned_end_date', actual: 'tool_cutting_actual_end_date' },
      { label: 'Tool assembly start', planned: 'tool_assembly_planned_start_date', actual: 'tool_assembly_actual_start_date' },
      { label: 'Tool assembly end', planned: 'tool_assembly_planned_end_date', actual: 'tool_assembly_actual_end_date' },
      { label: 'Tool trial', planned: 'tool_trial_planned_date', actual: 'tool_trial_actual_date' },
      { label: 'OT', planned: 'ot_planned_date', actual: 'actual_ot_date' }
    ]
    // (Client, Dec 16: what OT puts at risk comes from the finish-to-start dependencies of the later activities.)
  },
  // Client, Dec 16: a duration activity (tool cutting start → the OT date) with NG points (the Non-OT reasons).
  ryg: {
    duration: { actualStart: ['tool_cutting_actual_start_date'], actualEnd: ['actual_ot_date'] },
    quality: { tables: [{ table: 'non_ot_rows', planned: ['target_date', 'pt_due'], closedOn: ['closed_on'] }] }
  },
  // Client: the OT dates as one table, event by event (go-ahead → tool cutting → assembly → trial). Same fields,
  // same rules; one-date events sit under Planned end / Actual end. OT itself is in the OT check below (client, Dec 16:
  // no OT row in the table).
  fieldGrid: [{
    id: 'ot-dates', title: 'OT dates by event',
    columns: ['Planned start', 'Planned end', 'Actual start', 'Actual end', 'Status', 'Delay remark'],
    rows: [
      { label: 'Tool go-ahead (MSIL)', cells: [null, 'msil_tool_go_ahead_date', null, null, 'applicability_of_msil_tool_go_ahead', 'tool_go_ahead_remark'] },
      { label: 'Tool cutting', cells: ['tool_cutting_planned_start_date', 'tool_cutting_planned_end_date', 'tool_cutting_actual_start_date', 'tool_cutting_actual_end_date', 'tool_cutting_status', 'tool_cutting_delay_remark'] },
      { label: 'Tool assembly', cells: ['tool_assembly_planned_start_date', 'tool_assembly_planned_end_date', 'tool_assembly_actual_start_date', 'tool_assembly_actual_end_date', 'tool_assembly_status', 'tool_assembly_delay_remark'] },
      { label: 'Tool trial', cells: [null, 'tool_trial_planned_date', null, 'tool_trial_actual_date', 'tool_trial_status', 'tool_trial_delay_remark'] }
    ]
  }],
  // OT status has its own Delay reason field, so the generic "Reason for delay" pop-up is off.
  delayPopup: false,
  parameters: [
    // Time plan: off tool condition complete by PP MRD − 2 months.
    { key: 'target_days', label: 'System target date = MRD minus this many days', value: 60 },
    { key: 'ot_mrd_grace_days', label: 'Days after MRD still counted as OT (0 = an actual on the MRD is OT; −1 = it is Non-OT)', value: 0 }
  ],
  validationRules: [
    ...cutting.validationRules,
    ...assembly.validationRules,
    ...trial.validationRules
  ],
  // Approve once the case is closed and MSIL has judged the vendor's OT (client point 187).
  approveWhen: AND(ne(F('ot_case_status'), K('Open')), ne(F('ot_msil_status'), K('Awaiting MSIL'))),
  approveHint: 'Approve appears once the OT case is closed and you have given the OT status (PIC) on the latest OT check.',
  sendBackWhen: { when: VENDOR_NEEDED, comment: 'Non-OT: give the action plan and target date for each open Non-OT reason, or your closure comment and judgment for each carried one (add your own reasons too), then submit.' },
  deviation: {
    // Non-OT and a date beyond MRD (the latest actual, or a reason's target date). Never with a delay (that is within MRD).
    when: AND(IS_NON_OT, OR(LATE_ACTUAL, anyRow('non_ot_rows', gt(F('target_date'), OT_LIMIT)))),
    title: 'Deviation — Non-OT beyond MRD',
    message: 'The OT status is Non-OT and the target or actual OT date is beyond the MRD. Enter the E-Doc number of the deviation and its approval status.',
    raisedField: 'deviation_raised',
    edocField: 'e_doc_number',
    statusField: 'deviation_approval_status',
    enteredBy: 'PIC',
    // E-Doc number and approval status are both entered by the PIC (no E-Doc integration). No PIC → SIC → DPM chain for OT.
    fetchStatus: false,
    manualStatus: true,
    approvalChain: false
  },
  testScenarios: [
    {
      id: 'ts-1', name: '1 · On-plan OT → closed, no rounds', mrd: '2026-12-01', today: '2026-11-30', input: { ot_planned_date: '2026-08-11', ot_check: [{ actual_date: '2026-08-06' }] },
      expect: { values: { ot_status: 'OT', ot_case_status: 'Closed', 'ot_check.system_status': 'OT' }, deviation: false, hidden: ['ot_delay_reason', 'e_doc_number', 'non_ot_rows', 'reot'] }
    },
    {
      id: 'ts-2', name: '2 · Delay within MRD (actual after plan, on or before MRD) — a delay, not Non-OT', mrd: '2026-12-01', today: '2026-11-30', input: { ot_planned_date: '2026-09-26', ot_check: [{ actual_date: '2026-10-11' }] },
      expect: { values: { ot_status: 'OT' }, deviation: false, visible: ['ot_delay_reason'], mandatory: ['ot_delay_reason'], hidden: ['non_ot_rows', 'e_doc_number'] }
    },
    {
      id: 'ts-3', name: '3 · Plan beyond MRD → system Non-OT: round 1 reasons required', mrd: '2026-12-01', today: '2026-11-30', input: { ot_planned_date: '2026-12-10' },
      expect: { values: { ot_status: 'Non-OT', ot_case_status: 'Open', 'ot_check.system_status': 'Non-OT', current_round: 1 }, visible: ['non_ot_rows'], mandatory: ['non_ot_rows'], hidden: ['ot_delay_reason', 'reot'] }
    },
    {
      id: 'ts-3b', name: '3b · …a target date beyond MRD → deviation; raised = Yes → E-Doc + status', mrd: '2026-12-01', today: '2026-11-30',
      input: { ot_planned_date: '2026-12-10', non_ot_rows: [{ round: 1, raised_by: 'Vendor', reason: 'Tool maturation delay', remark: 'Second trial needed', action_plan: 'Trial 2', target_date: '2026-12-15' }], deviation_raised: 'Yes' },
      expect: { values: { ot_status: 'Non-OT' }, deviation: true, visible: ['e_doc_number', 'deviation_approval_status'], mandatory: ['e_doc_number', 'deviation_approval_status'] }
    },
    {
      id: 'ts-3c', name: '3c · Round 1 reasons all accepted → revised OT target date 1 = the latest target; actual within MRD → OT, closed', mrd: '2026-12-01', today: '2026-11-30',
      input: {
        ot_planned_date: '2026-12-10',
        non_ot_rows: [
          { round: 1, raised_by: 'Vendor', reason: 'Tool maker selection delay', remark: 'New tool maker', action_plan: 'Expedite', target_date: '2026-10-06', pic_decision: 'Accept' },
          { round: 1, raised_by: 'Vendor', reason: 'Tool maturation delay', remark: 'Trial 2', action_plan: 'Re-trial', target_date: '2026-10-11', pic_decision: 'Accept' }
        ],
        reot: [{ due_date: '2026-10-11', actual_date: '2026-10-10' }]
      },
      expect: { values: { ot_status: 'OT', ot_case_status: 'Closed', 'reot.due_date': '2026-10-11', 'reot.system_status': 'OT' }, deviation: false, visible: ['reot'], hidden: ['e_doc_number'] }
    },
    {
      id: 'ts-4', name: '4 · Actual beyond MRD → Non-OT + deviation, no delay reason', mrd: '2026-12-01', today: '2026-12-31', input: { ot_planned_date: '2026-09-26', ot_check: [{ actual_date: '2026-12-05' }] },
      expect: { values: { ot_status: 'Non-OT', ot_case_status: 'Open' }, deviation: true, visible: ['deviation_raised', 'non_ot_rows'], mandatory: ['deviation_raised'], hidden: ['ot_delay_reason', 'e_doc_number'] }
    },
    {
      id: 'ts-4b', name: '4b · …the reasons still go round: closed by MSIL in the next check, deviation entered → closed (still Non-OT)', mrd: '2026-12-01', today: '2026-12-31',
      input: {
        ot_planned_date: '2026-09-26', ot_check: [{ actual_date: '2026-12-05' }],
        non_ot_rows: [
          { round: 1, point_no: 1, raised_by: 'Vendor', reason: 'Tool maturation delay', remark: 'Late trial', action_plan: 'Process review', target_date: '2026-12-20', pic_decision: 'Accept' },
          { round: 2, point_no: 1, carried: 1, raised_by: 'Vendor', reason: 'Tool maturation delay', remark: 'Late trial', vendor_closure: 'Process reviewed', vendor_judgment: 'Closed', pic_judgment: 'Accept', pic_decision: 'Accept' }
        ],
        reot: [{ due_date: '2026-12-20', actual_date: '2026-12-05' }],
        deviation_raised: 'Yes', e_doc_number: 'ED-1', deviation_approval_status: 'Approved'
      },
      expect: { values: { ot_status: 'Non-OT', ot_case_status: 'Closed', actual_ot_date: '2026-12-05' }, visible: ['reot'] }
    },
    {
      id: 'ts-5a', name: '5a · PIC turns OT into Non-OT → round 1 (PIC reason) → revised OT target date 1 within MRD, PIC OT → closed', mrd: '2026-12-01', today: '2026-11-30',
      input: {
        ot_planned_date: '2026-09-26', ot_check: [{ actual_date: '2026-09-24', pic_status: 'Non-OT' }],
        non_ot_rows: [{ round: 1, raised_by: 'PIC', reason: 'Tool maturation delay', remark: 'Tool not ready at audit', action_plan: 'Re-trial on 27 Nov', target_date: '2026-10-14', pic_decision: 'Accept' }],
        reot: [{ due_date: '2026-10-14', actual_date: '2026-10-12', pic_status: 'OT' }]
      },
      expect: { values: { ot_status: 'OT', ot_case_status: 'Closed', 'ot_check.system_status': 'OT', non_ot_found: 0 }, deviation: false }
    },
    {
      id: 'ts-5b', name: '5b · …the PIC turns revised OT target date 1 Non-OT again → round 2 opens (reasons required)', mrd: '2026-12-01', today: '2026-11-30',
      input: {
        ot_planned_date: '2026-09-26', ot_check: [{ actual_date: '2026-09-24', pic_status: 'Non-OT' }],
        non_ot_rows: [{ round: 1, raised_by: 'PIC', reason: 'Tool maturation delay', remark: 'Tool not ready', action_plan: 'Re-trial', target_date: '2026-10-14', pic_decision: 'Accept' }],
        reot: [{ due_date: '2026-10-14', actual_date: '2026-10-13', pic_status: 'Non-OT' }]
      },
      expect: { values: { ot_status: 'Non-OT', ot_case_status: 'Open', current_round: 2, round_points: 0 }, mandatory: ['non_ot_rows'] }
    },
    {
      id: 'ts-5c', name: '5c · Actual OT after the revised OT target date (within MRD) → delay reason on that row', mrd: '2026-12-01', today: '2026-11-30',
      input: {
        ot_planned_date: '2026-12-10',
        non_ot_rows: [{ round: 1, raised_by: 'Vendor', reason: 'Tool maturation delay', remark: 'Trial 2', action_plan: 'Re-trial', target_date: '2026-10-06', pic_decision: 'Accept' }],
        reot: [{ due_date: '2026-10-06', actual_date: '2026-10-12' }]
      },
      expect: { values: { ot_status: 'OT' }, deviation: false }
    },
    {
      id: 'ts-6', name: '6 · Plan later than the system target date (MRD − 60) but within MRD → delay reason, status blank', mrd: '2026-12-01', today: '2026-11-01',
      input: { ot_planned_date: '2026-10-11' },
      expect: { values: { ot_status: '' }, deviation: false, visible: ['ot_delay_reason'], mandatory: ['ot_delay_reason'] }
    },
    {
      id: 'ts-7', name: '7 · Tool Cutting end before start → the save is blocked (status follows the actual dates only)', mrd: '2026-12-01', today: '2026-11-30',
      input: { tool_cutting_actual_start_date: '2026-08-26', tool_cutting_actual_end_date: '2026-08-21' },
      expect: { values: { tool_cutting_status: 'Completed' }, blocked: ['tool_cutting_actual_end_date'] }
    },
    {
      id: 'ts-8', name: '8 · Go-ahead not applicable → no go-ahead date or remark', mrd: '2026-12-01', today: '2026-11-30',
      input: { applicability_of_msil_tool_go_ahead: 'N' },
      expect: { hidden: ['msil_tool_go_ahead_date', 'tool_go_ahead_remark'] }
    }
  ] as TestScenario[]
}

// ── mpp-1 · OTOP status (same pattern as OT; configuration only) ──────────────────────────────────────────────────
// OTOP = on time, off tool AND off process. Vendor: OTOP planned / actual start and end dates (not from ENOVIA) and,
// last, the machine installation date. System: OTOP status — actual end beyond MRD = Non-OTOP, on or before = OTOP;
// before an actual, a planned end beyond MRD = Non-OTOP. The PIC may change it either way (OTOP ↔ Non-OTOP, a
// qualitative call) in the round's status cell. In rounds, as OT: Non-OTOP → reasons (Due to ECN, breakup, tool & process
// breakup, detail, action plan, revised OTOP date) with the PIC's ✓ / ✕ per reason → a revised OTOP date round, until OTOP. Delay ≠ Non-OTOP: a plan past the
// system target date (MRD − 14) or an actual past the plan, still within MRD → a delay reason (as OT). Non-OTOP beyond
// MRD → deviation pop-up (raised?, E-Doc number, approval status — PIC only), as OT.
const O1 = '1 · OTOP dates (Vendor)'
// Staged entry (client, Dec 8): the vendor enters each date on the day it happens and sends it with the form's usual
// Send to MSIL — also while the form is with the PIC (always editable). MSIL is informed of every date entered; changing
// a date already given needs a reason (kept in the field's history). The PIC can send the whole form back.
const OTOP_DATE_NOTIFY = STAGED_DATE_NOTIFY
const O2 = '2 · OTOP status'
const O4 = '4 · Deviation (Non-OTOP beyond MRD) — MSIL only'
const otopDates = buildStage({ prefix: 'otop', label: 'OTOP', kind: 'range', section: O1 })
const OTOP_PLAN = F('otop_planned_end_date')
const OTOP_ACTUAL = F('otop_actual_end_date')
const OTOP_LIMIT = OFFSET(MRD, { param: 'otop_mrd_grace_days' })
const isNonOtop = eq(F('otop_status'), K('Non-OTOP'))
// The latest actual OTOP end: the latest revised round's, else the vendor's first actual end.
const OTOP_LATEST = F('otop_latest_actual')
const otopLateActual = AND(filled(OTOP_LATEST), gt(OTOP_LATEST, OTOP_LIMIT))
// Delay (as OT, round 1 only): plan past the system target date, or actual past the plan — both still within MRD.
/** Client, Dec 8: which actual date is late — each one needs its own reason and remark. */
const OTOP_START_LATE = AND(ne(F('otop_status'), K('Non-OTOP')), eq(F('otop_revised_rows'), K(0)), filled(F('otop_actual_start_date')), filled(F('otop_planned_start_date')), gt(F('otop_actual_start_date'), F('otop_planned_start_date')), OR(blank(OTOP_ACTUAL), le(OTOP_ACTUAL, OTOP_LIMIT)))
const OTOP_END_LATE = AND(ne(F('otop_status'), K('Non-OTOP')), eq(F('otop_revised_rows'), K(0)), filled(OTOP_ACTUAL), gt(OTOP_ACTUAL, OTOP_PLAN), le(OTOP_ACTUAL, OTOP_LIMIT))
const DELAY_IN = ['Actual start', 'Actual end']
const OTOP_ROUND = eq(F('round'), F('otop_current_round'))
const OTOP_COUNT = (table: string, where?: ConditionNode): CalcSpec => ({ rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table }], ...(where ? { where } : {}) } })
/** Row status: the system's (actual end beyond MRD = Non-OTOP; before an actual, a plan beyond MRD = Non-OTOP) and the PIC's (either way). */
const OTOP_STATUS_COLS: TableColumn[] = [
  {
    // Worked out from the vendor's dates, so shown as the vendor's status (client, Dec 8).
    key: 'system_status', label: 'Vendor', group: 'OTOP status', type: 'text', enteredBy: 'System',
    calc: {
      rules: [
        { when: AND(filled(F('actual_end')), gt(F('actual_end'), OTOP_LIMIT)), value: val('Non-OTOP') },
        { when: filled(F('actual_end')), value: val('OTOP') },
        { when: AND(filled(F('planned_end')), gt(F('planned_end'), OTOP_LIMIT)), value: val('Non-OTOP') }
      ],
      else: val('')
    }
  },
  // The PIC changes the system's call either way — once the vendor's actual end is in (client, Dec 8: locked until then,
  // unless the PIC had already given it).
  { key: 'pic_status', label: 'PIC (MSIL)', group: 'OTOP status', type: 'dropdown', options: ['OTOP', 'Non-OTOP'], enteredBy: 'PIC', showRule: OR(filled(F('system_status')), filled(F('planned_end'))), requiredRule: eq(F('system_status'), K('OTOP')), lockRule: AND(blank(F('actual_end')), blank(F('pic_status'))), lockMessage: 'Opens once the vendor gives the OTOP actual end date.' },
  // The date MSIL verified it, given with the PIC's status (client, Dec 8).
  { key: 'pic_reverify_date', label: 'MSIL Verification Date', group: 'OTOP status', type: 'date', enteredBy: 'PIC', showRule: OR(filled(F('system_status')), filled(F('planned_end'))), requiredRule: OR(filled(F('pic_status')), filled(F('actual_end'))), requiredOnSubmit: true, lockRule: AND(blank(F('actual_end')), blank(F('pic_status'))), lockMessage: 'Opens once the vendor gives the OTOP actual end date.' }
]
const OTOP_REVISED_STATUS_COLS: TableColumn[] = [
  { ...OTOP_STATUS_COLS[0], calc: { ...OTOP_STATUS_COLS[0].calc!, rules: [{ when: AND(gt(F('otop_latest_round'), K(1)), gt(F('otop_latest_round_open'), K(0))), value: val('Non-OTOP') }, ...OTOP_STATUS_COLS[0].calc!.rules] } },
  { ...OTOP_STATUS_COLS[1], showRule: eq(F('system_status'), K('OTOP')) },
  { ...OTOP_STATUS_COLS[2], showRule: eq(F('system_status'), K('OTOP')) }
]
/**
 * OTOP point rounds (client, Dec 8):
 *  - The next round opens as soon as the vendor SENDS a point's action plan and revised OTOP date (no wait for the PIC).
 *  - The PIC decides the plan (Accept / Reject) and, separately, the closure; the closure is decided only once the plan
 *    of that point is accepted. A rejected plan sets aside a closure already given: the point stays in its round.
 *  - Before its revised OTOP date the vendor can only close a point; once the date has passed without closure, or MSIL
 *    rejects the closure, the vendor gives a new plan and date (with the reason for the delay) and the point moves on.
 */
// Client, Dec 23: as Part inspection — a closure MSIL keeps open gets a new plan + date (reviewed), then closes in the next round.
const OTOP_LIVE = livePoints({ plan: 'action_plan', date: 'revised_otop_date', overdueKey: 'otop_overdue_row', closureOpenNextRound: true })
const OTOP_VENDOR_CLOSED = OTOP_LIVE.VENDOR_CLOSED
const OTOP_NEEDS = OTOP_LIVE.NEEDS
const OTOP_READY = OTOP_LIVE.READY
const OTOP_CLOSURE_OWED = OTOP_LIVE.CLOSURE_OWED
const OTOP_REVISED_DUE = AND(isNonOtop, gt(F('otop_round_ready'), K(0)))
const OTOP_VENDOR_NEEDED = OR(AND(isNonOtop, gt(F('otop_pic_waiting'), K(0))), AND(isNonOtop, gt(F('otop_closure_waiting'), K(0))), AND(isNonOtop, eq(F('otop_case_status'), K('Open')), eq(F('otop_round_points'), K(0))), AND(isNonOtop, eq(F('otop_pending_any'), K(0)), gt(F('otop_host_missing'), K(0))))
// Only the actual makes a delay (client, Dec 8): a revised date that has passed with the point still open is asked on
// the point itself ("Reason for delay (revised OTOP date passed)"), not again on the round.
const OTOP_REVISED_LATE = AND(filled(F('due_date')), filled(F('actual_end')), gt(F('actual_end'), F('due_date')), le(F('actual_end'), OTOP_LIMIT))
const OTOP_ROW_STATUS = OTOP_LIVE.ROW_STATUS
const otopClosureCols = OTOP_LIVE.closureCols
const TP_NOT_READY = 'Tool & Process Not Ready'
const TOOL_NR = 'Tool Not Ready'
const PROCESS_NR = 'Process Not Ready'
const MPP1: PpFieldSpec[] = [
  // The vendor's OTOP plan is mandatory; the actual dates follow it.
  ...gateChain(otopDates.fields.filter((f) => /_(planned|actual)_(start|end)_date$/.test(f.key)).map(toSpec).map((s) => (/_planned_/.test(s.k) ? { ...s, req: true } : s)), [['otop_actual_start_date', 'otop_planned_start_date'], ['otop_actual_end_date', 'otop_planned_end_date']])
    // Client #242: the planned start / end come from the vendor's approved plan (Vendor Planning) when there is one.
    .map((s) => ({ ...s, alwaysEditable: true, notify: OTOP_DATE_NOTIFY,
      ...(s.k === 'otop_planned_start_date' ? { fromPlan: 'start' as const } : s.k === 'otop_planned_end_date' ? { fromPlan: 'end' as const } : {}),
      ...(s.k === 'otop_actual_end_date' ? { frules: (s.frules ?? []).map((r) => (r.action === 'makeReadOnly' ? { ...r, message: 'Enter the OTOP actual start date first.' } : r)) } : {}),
      // The actual start waits for the plan dates (stage 1 before stage 2).
      ...(s.k === 'otop_actual_start_date' ? { frules: [...(s.frules ?? []), { when: OR(blank(F('otop_planned_start_date')), blank(OTOP_PLAN)), action: 'makeReadOnly' as const, message: 'Enter the OTOP planned start and end dates first.' }] } : {}) })),
  // Rounds, as OT: Round 1 · OTOP check (the vendor's plan and actual above, the status System | PIC), Non-OTOP
  // reasons per round with the PIC's ✓ / ✕, then a revised OTOP date round, until OTOP.
  // Client, Dec 8: the Non-OTOP reason of the part, next to its OTOP status — from the points' breakup: all Tool Not
  // Ready, all Process Not Ready, or both (Tool & Process Not Ready). Each point counted once, as raised (not its copies
  // carried into later rounds, which keep the breakup they had when carried).
  { k: 'otop_tool_points', l: 'Points: Tool Not Ready', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: OTOP_COUNT('non_otop_reasons', AND(blank(F('carried')), eq(F('breakup'), K(TOOL_NR)))) },
  { k: 'otop_process_points', l: 'Points: Process Not Ready', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: OTOP_COUNT('non_otop_reasons', AND(blank(F('carried')), eq(F('breakup'), K(PROCESS_NR)))) },
  {
    k: 'otop_nonotop_reason', l: 'Overall Non-OTOP breakup', t: 'dropdown', o: [TOOL_NR, PROCESS_NR, TP_NOT_READY], by: 'System', src: 'calculated', vendor: true, list: true, dash: true, section: O2,
    frules: [{ when: OR(isNonOtop, filled(F('non_otop_reasons'))), action: 'show' }],
    calc: { rules: [
      { when: AND(gt(F('otop_tool_points'), K(0)), gt(F('otop_process_points'), K(0))), value: val(TP_NOT_READY) },
      { when: gt(F('otop_tool_points'), K(0)), value: val(TOOL_NR) },
      { when: gt(F('otop_process_points'), K(0)), value: val(PROCESS_NR) }
    ], else: val('') }
  },
  {
    k: 'otop_check', l: 'OTOP check', t: 'table', by: 'Vendor', maxRows: 1, rowNoun: 'OTOP check', section: O2, vendor: true,
    showUnderGroupsOf: 'non_otop_reasons', groupOffset: 0,
    cols: [
      { key: 'planned_end', label: 'OTOP planned end', type: 'date', enteredBy: 'System', calc: { rules: [{ when: filled(OTOP_PLAN), value: { kind: 'operand', operand: OTOP_PLAN } }], else: val('') } },
      { key: 'actual_end', label: 'OTOP actual end', type: 'date', enteredBy: 'System', calc: { rules: [{ when: filled(OTOP_ACTUAL), value: { kind: 'operand', operand: OTOP_ACTUAL } }], else: val('') } },
      ...OTOP_STATUS_COLS,
      // Client #243: next to the status, the overall Non-OTOP breakup of the reasons (Tool / Process / Tool & Process Not Ready).
      { key: 'overall_breakup', label: 'Overall Non-OTOP breakup', type: 'text', enteredBy: 'System', calc: { rules: [{ when: filled(F('otop_nonotop_reason')), value: { kind: 'operand', operand: F('otop_nonotop_reason') } }], else: val('') } }
    ]
  },
  { k: 'otop_revised_rows', l: 'Revised OTOP rows', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: OTOP_COUNT('otop_revised') },
  { k: 'otop_round_new_points', l: 'Non-OTOP reasons raised in the current round', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: OTOP_COUNT('non_otop_reasons', AND(OTOP_ROUND, blank(F('carried')))) },
  { k: 'otop_non_otop_found', l: 'Revised OTOP rounds with Non-OTOP', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: OTOP_COUNT('otop_revised', OR(AND(eq(F('system_status'), K('Non-OTOP')), blank(F('pic_status'))), eq(F('pic_status'), K('Non-OTOP')))) },
  // Round n + 1 starts with revised OTOP date n; it holds the reasons carried from round n (closure) and new ones.
  ...closureCalcs({ table: 'non_otop_reasons', host: 'otop_revised', p: 'otop_', plan: 'action_plan', date: 'revised_otop_date', round: OTOP_ROUND, actual: 'actual_end', needs: OTOP_NEEDS, ready: OTOP_READY, closureOwed: OTOP_CLOSURE_OWED, hostMissing: blank(F('round_done')) }),
  { k: 'otop_next_target', l: 'Next revised OTOP date', t: 'date', by: 'System', src: 'calculated', hidden: true, calc: { rules: [], else: { kind: 'aggregate', fn: 'max', sources: [{ table: 'non_otop_reasons', column: 'revised_otop_date' }], where: AND(OTOP_ROUND, ne(F('pic_judgment'), K('Accept'))) } } },
  {
    k: 'otop_latest_actual', l: 'Latest OTOP actual end', t: 'date', by: 'System', src: 'calculated', hidden: true,
    calc: { rules: [{ when: filled(F('otop_revised.actual_end')), value: { kind: 'operand', operand: F('otop_revised.actual_end') } }, { when: filled(OTOP_ACTUAL), value: { kind: 'operand', operand: OTOP_ACTUAL } }], else: val('') }
  },
  {
    // The latest round decides: the PIC's status, else the system's; a revised round not done yet is Non-OTOP.
    k: 'otop_status', l: 'OTOP status', t: 'dropdown', o: ['OTOP', 'Non-OTOP'], by: 'System', src: 'calculated', vendor: true, list: true, hidden: true,
    calc: {
      rules: [
        // A reason MSIL has not closed yet keeps it Non-OTOP.
        { when: AND(filled(F('otop_revised')), OR(gt(F('otop_round_unclosed'), K(0)), gt(F('otop_pending_any'), K(0)), gt(F('otop_host_missing'), K(0)))), value: val('Non-OTOP') },
        { when: filled(F('otop_revised.pic_status')), value: { kind: 'operand', operand: F('otop_revised.pic_status') } },
        { when: filled(F('otop_revised.system_status')), value: { kind: 'operand', operand: F('otop_revised.system_status') } },
        { when: filled(F('otop_revised')), value: val('Non-OTOP') },
        { when: filled(F('otop_check.pic_status')), value: { kind: 'operand', operand: F('otop_check.pic_status') } },
        { when: filled(F('otop_check.system_status')), value: { kind: 'operand', operand: F('otop_check.system_status') } }
      ],
      else: val('')
    }
  },
  {
    k: 'otop_msil_status', l: 'OTOP status (MSIL)', t: 'dropdown', o: ['OTOP', 'Non-OTOP', 'Awaiting MSIL'], by: 'System', src: 'calculated', vendor: true, dash: true, list: true, hidden: true,
    calc: {
      rules: [
        { when: eq(F('otop_status'), K('Non-OTOP')), value: val('Non-OTOP') },
        { when: AND(filled(F('otop_revised')), filled(F('otop_revised.pic_status'))), value: { kind: 'operand', operand: F('otop_revised.pic_status') } },
        { when: AND(filled(F('otop_revised')), eq(F('otop_status'), K('OTOP'))), value: val('Awaiting MSIL') },
        { when: filled(F('otop_check.pic_status')), value: { kind: 'operand', operand: F('otop_check.pic_status') } },
        { when: eq(F('otop_status'), K('OTOP')), value: val('Awaiting MSIL') }
      ],
      else: val('')
    }
  },
  { k: 'otop_status_date', l: 'OTOP status date (vendor)', t: 'date', by: 'System', src: 'calculated', vendor: true, dash: true, list: true, hidden: true, calc: { rules: [], else: { kind: 'operand', operand: F('otop_latest_actual') } } },
  {
    k: 'otop_case_status', l: 'OTOP case status', t: 'dropdown', o: ['Open', 'Closed'], by: 'System', src: 'calculated', vendor: true, dash: true, list: true, hidden: true,
    calc: {
      rules: [
        { when: eq(F('otop_status'), K('OTOP')), value: val('Closed') },
        { when: AND(isNonOtop, otopLateActual, gt(F('otop_round_points'), K(0)), eq(F('otop_round_open'), K(0)), gt(F('otop_host_rows'), K(0)), eq(F('otop_round_unclosed'), K(0)), eq(F('otop_pending_any'), K(0)), eq(F('otop_host_missing'), K(0)), OR(eq(F('deviation_raised'), K('Not applicable')), AND(eq(F('deviation_raised'), K('Yes')), filled(F('e_doc_number')), filled(F('deviation_approval_status'))))), value: val('Closed') },
        { when: isNonOtop, value: val('Open') }
      ],
      else: val('')
    }
  },
  {
    // Given whenever the delay shows up, also while the form is with the PIC (staged dates).
    k: 'otop_delay_reason', l: 'Delay reason and remark (actual end)', t: 'table', by: 'Vendor', alsoBy: ['PIC'], val: true, section: O2, minRows: 1, alwaysEditable: true,
    // Client, Dec 8: the delay of the actual end; "Delay in" filled by the system; reason and remark mandatory.
    cols: [{ key: 'delay_in', label: 'Delay in', type: 'text', enteredBy: 'System', calc: { rules: [], else: val(DELAY_IN[1]) } }, ...reasonRows('delay-reasons', { reasonRequired: true })],
    frules: [{ when: OTOP_END_LATE, action: 'show' }, { when: OTOP_END_LATE, action: 'makeMandatory' }]
  },
  {
    // … and the delay of the actual start, its own rows (a late start and a late end are each explained).
    k: 'otop_start_delay_reason', l: 'Delay reason and remark (actual start)', t: 'table', by: 'Vendor', alsoBy: ['PIC'], val: true, section: O2, minRows: 1, alwaysEditable: true,
    cols: [{ key: 'delay_in', label: 'Delay in', type: 'text', enteredBy: 'System', calc: { rules: [], else: val(DELAY_IN[0]) } }, ...reasonRows('delay-reasons', { reasonRequired: true })],
    frules: [{ when: OTOP_START_LATE, action: 'show' }, { when: OTOP_START_LATE, action: 'makeMandatory' }]
  },
  {
    k: 'non_otop_reasons', l: 'Non-OTOP rounds', t: 'table', by: 'Vendor', val: true, vendor: true, section: O2, addRowsBy: ['Vendor', 'PIC'], rowNoun: 'Non-OTOP reason', groupRowsBy: 'round', hideRowNumber: true,
    frules: [{ when: OR(isNonOtop, filled(F('non_otop_reasons'))), action: 'show' }, { when: isNonOtop, action: 'makeMandatory' }],
    cols: [
      { key: 'round', label: 'Round', type: 'number', enteredBy: 'System', autoFill: { from: 'field', key: 'otop_current_round' } },
      ...pointCols('otop_next_point_no'),
      { key: 'raised_by', label: 'Raised by', type: 'text', enteredBy: 'System', autoFill: { from: 'author' } },
      { key: 'due_to_ecn', label: 'Due to ECN', type: 'dropdown', options: ['Y', 'N'], enteredBy: 'Vendor', required: true, lockRule: CARRIED_ROW },
      // Client, Dec 8: two options per point; the form's Non-OTOP reason says Tool, Process, or both (otop_nonotop_reason).
      { key: 'breakup', label: 'Non-OTOP breakup', type: 'dropdown', options: [TOOL_NR, PROCESS_NR], required: true, ownerFrom: 'raised_by', lockRule: CARRIED_ROW },
      // Client, Dec 9: the reason(s) behind the breakup, several may apply.
      { key: 'nonotop_reason', label: 'Non-OTOP reason', type: 'multiSelect', options: ['Process Maturation Delay', 'Software Readiness', 'Machine/Facility Delay'], required: true, ownerFrom: 'raised_by', lockRule: CARRIED_ROW },
      { key: 'detail', label: 'Non-OTOP details', type: 'longText', required: true, ownerFrom: 'raised_by', lockRule: CARRIED_ROW },
      ...otopClosureCols(),
      // On a carried point (closure left Open, or overdue) the vendor's text is a comment; the accepted plan stays (client, Dec 8).
      { key: 'action_plan', label: 'Action plan', altLabel: { when: CARRIED_ROW, label: 'Vendor comment' }, type: 'longText', enteredBy: 'Vendor', showRule: OTOP_NEEDS, requiredRule: OTOP_NEEDS },
      { key: 'revised_otop_date', label: 'Revised OTOP date', altLabel: { when: eq(F('reclosing'), K('Yes')), label: 'New target date' }, type: 'date', enteredBy: 'Vendor', showRule: OTOP_NEEDS, requiredRule: OTOP_NEEDS },
      ...OTOP_LIVE.changeCols(),
      // One PIC decision per step: on the action plan and revised OTOP date, or (a point the vendor closed) on the closure.
      pointDecisionCol(OTOP_NEEDS),
      ...OTOP_LIVE.picClosureCols(),
      { key: 'pic_remark', label: 'PIC remark', type: 'longText', enteredBy: 'PIC', showRule: OTOP_LIVE.REMARK_SHOWN, showWhen: { column: 'pic_decision', equals: ['Accept', 'Reject'] }, requiredWhen: { column: 'pic_decision', equals: ['Reject'] } }
    ],
    rowStatus: OTOP_ROW_STATUS,
    rowReview: {
      // The closure of a point is decided only once its action plan is accepted (as in Process audit).
      stages: [OTOP_LIVE.stage()],
      approveWhenClosed: false,
      reviewerAddsRows: true,
      sendEachRow: true,
      // An action plan sent back goes again only once the vendor has changed it (client, Dec 8).
      mustChangeOnResend: ['action_plan'],
      // The vendor keeps updating a point (its plan, timeline, status) while it waits for MSIL's decision.
      fillerEditsWhilePending: false,
    }
  },
  {
    k: 'otop_revised', l: 'Revised OTOP date', t: 'table', by: 'Vendor', val: true, maxRows: 1, lockEarlierRows: true, alwaysEditable: true, rowNoun: 'revised OTOP date', section: O2, vendor: true,
    showUnderGroupsOf: 'non_otop_reasons', groupOffset: 1,
    groupTitles: { first: 'OTOP check', next: 'OTOP check' },
    nextRow: { when: OTOP_REVISED_DUE, keepWhile: gt(F('otop_prev_round_ready'), K(0)), carry: { table: 'non_otop_reasons', roundColumn: 'round', when: OTOP_READY, keep: ['point_no', 'raised_by', 'due_to_ecn', 'breakup', 'nonotop_reason', 'detail'], matchOn: ['point_no'], fromColumn: 'carried', copy: liveCopy('revised_otop_date'), join: true, hostTarget: { column: 'due_date', from: 'pt_due' },
      // The copy knows whether MSIL has accepted the plan it carries; a rejected plan takes the copy (and any closure on it) back.
      ...OTOP_LIVE.carryLive,
      // … and follows the point's breakup if the vendor corrects it after the copy was made (client, Dec 8).
      sync: [...OTOP_LIVE.carryLive.sync, { to: 'breakup', from: 'breakup' }, { to: 'nonotop_reason', from: 'nonotop_reason' }],
      // The round's OTOP actual end = the latest "Closed on" of its points, once each is closed or moved on (client, Dec 8).
      hostLatest: { column: 'actual_end', from: 'closed_on', when: AND(OTOP_VENDOR_CLOSED, ne(F('pic_judgment'), K('Reject'))), flag: 'round_done' } } },
    earlierRowsOpenUntilDone: true,
    cols: [
      { key: 'due_date', label: 'Revised OTOP date', type: 'date', enteredBy: 'System', autoFill: { from: 'field', key: 'otop_next_target' } },
      // Filled by the system: the latest "Closed on" of the round's points (carry.hostLatest).
      { key: 'actual_end', label: 'OTOP actual end', type: 'date', enteredBy: 'System' },
      { key: 'round_done', label: 'Round done', type: 'text', enteredBy: 'System', visibleTo: ['System'] },
      ...OTOP_REVISED_STATUS_COLS,
      { key: 'reason', label: 'Delay reason', type: 'dropdown', optionsFrom: 'delay-reasons', enteredBy: 'Vendor', showRule: OTOP_REVISED_LATE, requiredRule: OTOP_REVISED_LATE },
      { key: 'remark', label: 'Remark', type: 'longText', enteredBy: 'Vendor', showRule: OTOP_REVISED_LATE, requiredRule: OTOP_REVISED_LATE }
    ],
    frules: [{ when: filled(F('otop_revised')), action: 'show' }]
  },
  { k: 'deviation_raised', l: 'Deviation raised', t: 'dropdown', o: ['Yes', 'No', 'Not applicable'], by: 'PIC', section: O4 },
  { k: 'e_doc_number', l: 'E-Doc number', t: 'text', by: 'PIC', section: O4, search: true },
  { k: 'deviation_approval_status', l: 'Deviation approval status', t: 'dropdown', o: ['Approved', 'Pending', 'Rejected'], by: 'PIC', section: O4, dash: true }
]

export const MPP1_CONFIG: PpActivityConfig = {
  // Client #243: a Non-OTOP status shows its overall breakup, e.g. "Non-OTOP · Tool Not Ready".
  headline: { field: 'otop_status', bad: ['Non-OTOP'], good: ['OTOP'], detailField: 'otop_nonotop_reason' },
  name: 'OTOP status',
  fields: MPP1,
  // Client, Dec 9: a late OTOP start puts its end at risk (as OT's tool steps); OT's late steps show here too (OT downstream).
  cascade: {
    steps: [
      { label: 'OTOP start', planned: 'otop_planned_start_date', actual: 'otop_actual_start_date' },
      { label: 'OTOP end', planned: 'otop_planned_end_date', actual: 'otop_actual_end_date' }
    ]
  },
  // Client, Dec 16: a duration activity (OTOP actual start → end) with NG points (the Non-OTOP reasons).
  ryg: {
    duration: { actualStart: ['otop_actual_start_date'], actualEnd: ['otop_actual_end_date'] },
    quality: { tables: [{ table: 'non_otop_reasons', planned: ['revised_otop_date', 'pt_due'], closedOn: ['closed_on'] }] }
  },
  // The activity has its own delay reason.
  delayPopup: false,
  parameters: [
    // Time plan: off tool – off process complete by MPP MRD − 1 month.
    { key: 'target_days', label: 'System target date = MRD minus this many days', value: 30 },
    { key: 'otop_mrd_grace_days', label: 'Days after MRD still counted as OTOP (0 = an actual on the MRD is OTOP)', value: 0 }
  ],
  validationRules: [
    ...otopDates.validationRules,
    { id: 'otop-actual-future', scope: 'fields', left: [], right: [], op: '<=', type: 'notFuture', field: 'otop_actual_end_date', message: 'OTOP actual end date cannot be in the future' },
    // Client, Dec 8: MSIL declaring Non-OTOP (against the vendor's status) gives its Non-OTOP reason too.
    { id: 'otop-pic-nonotop-reason', scope: 'fields', left: [], right: [], op: '>=', type: 'compare', field: 'otop_round_new_points', compareTo: K(1),
      when: OR(
        AND(eq(F('otop_revised_rows'), K(0)), eq(F('otop_check.pic_status'), K('Non-OTOP')), ne(F('otop_check.system_status'), K('Non-OTOP'))),
        AND(gt(F('otop_revised_rows'), K(0)), eq(F('otop_revised.pic_status'), K('Non-OTOP')), ne(F('otop_revised.system_status'), K('Non-OTOP')))
      ),
      message: 'Non-OTOP declared by MSIL: add the Non-OTOP reason (breakup and details).' }
  ],
  approveWhen: AND(ne(F('otop_case_status'), K('Open')), ne(F('otop_msil_status'), K('Awaiting MSIL'))),
  approveHint: 'Approve appears once the OTOP case is closed and you have given the OTOP status (PIC) on the latest OTOP check.',
  sendBackWhen: { when: OTOP_VENDOR_NEEDED, comment: 'Non-OTOP: give the action plan and revised OTOP date for each open Non-OTOP reason, or your closure comment and judgment for each carried one (add your own reasons too), then submit.' },
  deviation: {
    // Non-OTOP and the actual (or the vendor's revised OTOP date) beyond MRD. Never together with a delay (within MRD).
    when: AND(isNonOtop, OR(otopLateActual, anyRow('non_otop_reasons', gt(F('revised_otop_date'), OTOP_LIMIT)))),
    title: 'Deviation — Non-OTOP beyond MRD',
    message: 'The OTOP status is Non-OTOP and the actual (or revised) OTOP date is beyond the MRD. Was a deviation raised? Enter its E-Doc number and approval status.',
    raisedField: 'deviation_raised',
    edocField: 'e_doc_number',
    statusField: 'deviation_approval_status',
    enteredBy: 'PIC',
    fetchStatus: false,
    manualStatus: true,
    approvalChain: false
  },
  // MPP MRD 15 Dec; the time plan has OTOP done by MRD − 1 month (system target 15 Nov).
  testScenarios: [
    {
      id: 'otop-1', name: '1 · Started and finished on plan → OTOP, closed; nothing else asked', mrd: '2026-12-15', today: '2026-11-23',
      input: { otop_planned_start_date: '2026-10-20', otop_planned_end_date: '2026-11-10', otop_actual_start_date: '2026-10-20', otop_actual_end_date: '2026-11-08' },
      expect: { values: { otop_status: 'OTOP', otop_case_status: 'Closed', 'otop_check.system_status': 'OTOP' }, deviation: false, hidden: ['otop_delay_reason', 'non_otop_reasons', 'otop_revised', 'e_doc_number', 'deviation_raised'] }
    },
    {
      id: 'otop-2', name: '2 · Actual after plan but well within MRD → OTOP with a delay reason (not Non-OTOP)', mrd: '2026-12-15', today: '2026-11-23',
      input: { otop_planned_start_date: '2026-10-20', otop_planned_end_date: '2026-11-10', otop_actual_start_date: '2026-10-21', otop_actual_end_date: '2026-11-14' },
      expect: { values: { otop_status: 'OTOP' }, deviation: false, visible: ['otop_delay_reason'], mandatory: ['otop_delay_reason'], hidden: ['non_otop_reasons'] }
    },
    {
      id: 'otop-2b', name: '2b · Plan dates alone (even after the system target date, within MRD) → no delay reason (client, Dec 8: only actuals make a delay)', mrd: '2026-12-15', today: '2026-12-01',
      input: { otop_planned_start_date: '2026-10-20', otop_planned_end_date: '2026-11-25' },
      expect: { values: { otop_status: '' }, deviation: false, hidden: ['otop_delay_reason'] }
    },
    {
      id: 'otop-3', name: '3 · Plan beyond MRD → Non-OTOP round 1; reason closed in round 2 on 27 Nov (its OTOP actual end, by the system) within MRD → OTOP, closed', mrd: '2026-12-15', today: '2026-11-30',
      input: { otop_planned_start_date: '2026-11-01', otop_planned_end_date: '2026-12-20', non_otop_reasons: [
        { round: 1, point_no: 1, raised_by: 'Vendor', due_to_ecn: 'N', breakup: PROCESS_NR, nonotop_reason: ['Software Readiness'], detail: 'PLC program late', action_plan: 'Vendor SW team on site', revised_otop_date: '2026-11-28', pic_decision: 'Accept', _stage: 1, _outcome: 'Accepted' },
        { round: 2, point_no: 1, carried: 1, raised_by: 'Vendor', due_to_ecn: 'N', breakup: PROCESS_NR, nonotop_reason: ['Software Readiness'], detail: 'PLC program late', pt_first_due: '2026-11-28', pt_due: '2026-11-28', plan_ok: 'Accept', vendor_judgment: 'Closed', vendor_closure: 'PLC program loaded, trial OK', closed_on: '2026-11-27', pic_decision: 'Accept', pic_judgment: 'Accept', _stage: 1, _outcome: 'Accepted' }
      ], otop_revised: [{ due_date: '2026-11-28', actual_end: '2026-11-27', round_done: 'Yes' }] },
      expect: { values: { otop_status: 'OTOP', otop_case_status: 'Closed' }, deviation: false, hidden: ['otop_delay_reason', 'e_doc_number'] }
    },
    {
      id: 'otop-4', name: '4 · Actual beyond MRD → Non-OTOP + deviation pop-up (raised? first); never a delay at the same time', mrd: '2026-12-15', today: '2026-12-31',
      input: { otop_planned_start_date: '2026-10-20', otop_planned_end_date: '2026-11-10', otop_actual_start_date: '2026-10-21', otop_actual_end_date: '2026-12-20' },
      expect: { values: { otop_status: 'Non-OTOP' }, deviation: true, visible: ['deviation_raised', 'non_otop_reasons'], mandatory: ['deviation_raised', 'non_otop_reasons'], hidden: ['otop_delay_reason', 'e_doc_number'] }
    },
    {
      id: 'otop-4b', name: '4b · …deviation raised = Yes → E-Doc number and approval status required (PIC only)', mrd: '2026-12-15', today: '2026-12-31',
      input: { otop_planned_start_date: '2026-10-20', otop_planned_end_date: '2026-11-10', otop_actual_start_date: '2026-10-21', otop_actual_end_date: '2026-12-20', deviation_raised: 'Yes' },
      expect: { values: { otop_status: 'Non-OTOP' }, deviation: true, visible: ['e_doc_number', 'deviation_approval_status'], mandatory: ['e_doc_number', 'deviation_approval_status'] }
    },
    {
      id: 'otop-5', name: '5 · System OTOP, PIC turns it Non-OTOP (own reason) → closed in round 2 within MRD (OTOP actual end by the system) → OTOP', mrd: '2026-12-15', today: '2026-11-30',
      input: { otop_planned_start_date: '2026-10-20', otop_planned_end_date: '2026-11-10', otop_actual_start_date: '2026-10-21', otop_actual_end_date: '2026-11-08', otop_check: [{ pic_status: 'Non-OTOP' }], non_otop_reasons: [
        { round: 1, point_no: 1, raised_by: 'PIC', due_to_ecn: 'N', breakup: 'Process Not Ready', nonotop_reason: ['Process Maturation Delay'], detail: 'Poka-yoke not working', action_plan: 'New sensor', revised_otop_date: '2026-11-20', pic_decision: 'Accept', _stage: 1, _outcome: 'Accepted' },
        { round: 2, point_no: 1, carried: 1, raised_by: 'PIC', due_to_ecn: 'N', breakup: 'Process Not Ready', nonotop_reason: ['Process Maturation Delay'], detail: 'Poka-yoke not working', pt_first_due: '2026-11-20', pt_due: '2026-11-20', plan_ok: 'Accept', vendor_judgment: 'Closed', vendor_closure: 'New sensor fitted', closed_on: '2026-11-19', pic_decision: 'Accept', pic_judgment: 'Accept', _stage: 1, _outcome: 'Accepted' }
      ], otop_revised: [{ due_date: '2026-11-20', actual_end: '2026-11-19', round_done: 'Yes' }] },
      expect: { values: { otop_status: 'OTOP', otop_case_status: 'Closed', 'otop_check.system_status': 'OTOP' }, deviation: false }
    },
    {
      id: 'otop-5b', name: '5b · PIC turns OTOP into Non-OTOP → the reasons open (the vendor gives the action plan and revised date)', mrd: '2026-12-15', today: '2026-11-23',
      input: { otop_planned_start_date: '2026-10-20', otop_planned_end_date: '2026-11-10', otop_actual_start_date: '2026-10-21', otop_actual_end_date: '2026-11-08', otop_check: [{ pic_status: 'Non-OTOP' }] },
      expect: { values: { otop_status: 'Non-OTOP' }, visible: ['non_otop_reasons'], mandatory: ['non_otop_reasons'], deviation: false }
    },
    {
      id: 'otop-5c', name: '5c · System Non-OTOP, PIC turns it OTOP (qualitative) → no reasons, no deviation', mrd: '2026-12-15', today: '2026-12-31',
      input: { otop_planned_start_date: '2026-10-20', otop_planned_end_date: '2026-11-10', otop_actual_start_date: '2026-10-21', otop_actual_end_date: '2026-12-20', otop_check: [{ pic_status: 'OTOP' }] },
      expect: { values: { otop_status: 'OTOP', 'otop_check.system_status': 'Non-OTOP' }, deviation: false, hidden: ['non_otop_reasons', 'e_doc_number', 'deviation_raised'] }
    },
    {
      id: 'otop-6', name: '6 · Actual end before start → blocked', mrd: '2026-12-15', today: '2026-11-30',
      input: { otop_actual_start_date: '2026-11-10', otop_actual_end_date: '2026-11-05' },
      expect: { blocked: ['otop_actual_end_date'] }
    }
  ] as TestScenario[]
}

