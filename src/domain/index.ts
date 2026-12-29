import type { PersonaId } from '../store/personaStore'

export type Scope = 'NewPart' | 'ECN' | 'Both'

export type FieldType =
  | 'text'
  | 'longText'
  | 'number'
  | 'percent'
  | 'date'
  | 'yesNo'
  | 'dropdown'
  | 'multiSelect'
  | 'file'
  | 'flag'
  | 'button'
  | 'derived'
  | 'reasonRemark' // a Reason dropdown (options from a master list) paired with a Remark text
  | 'table' // a repeating list of structured rows (e.g. SOR not-agreed points)
  | 'pivotSummary' // a read-only pivot / summary table calculated from another table
  | 'comparison' // read-only: pairs of fields side by side, mismatches highlighted, match % (FieldDefinition.compare)

/**
 * A column of a `table` field. The value of a table field is an array of row objects keyed by column key.
 * `enteredBy` lets a column be owned by a different persona than the field (e.g. the PIC fills
 * "Reason for acceptance" on rows the Vendor added); absent = same as the field's enteredBy.
 */
export interface TableColumn {
  /**
   * Its `required` / `requiredRule` is owed by its own role (`enteredBy`) whoever owns the table (e.g. the PIC's date in
   * the vendor's inspection row), and only to send the form on (Submit, Approve, decisions, a save while the form is
   * with that role); a draft save goes without it.
   */
  requiredOnSubmit?: boolean
  /**
   * A date the system writes: today's date as soon as this row condition holds (e.g. the action marked Closed), kept from
   * then on; cleared again if the condition stops holding (e.g. the closure undone before it was submitted).
   */
  stampDateWhen?: ConditionNode
  /** With stampDateWhen: the value written is this column's value at that moment (e.g. the target date before a revision), not today. */
  stampFrom?: string
  /** Cleared (and open again) when any of these columns of its row changes, e.g. the PIC's decision on a plan the vendor changes. */
  clearWhenChanged?: string[]
  /** A dropdown shown as one button per option (e.g. Accept / Send back), so the decision is visibly owed. */
  choiceButtons?: boolean
  /** Cleared (and open again) as soon as this row condition holds, e.g. a revision request once MSIL accepts the new date. */
  clearWhen?: ConditionNode
  /** FieldDefinition.lockSubmittedCells: a submitted cell is editable again while this row condition holds (e.g. a plan sent back). */
  reopenWhen?: ConditionNode
  /**
   * Filled after the row was submitted (open until it holds a value and that is submitted): with
   * FieldDefinition.lockSubmittedCells, and on a reviewed row (RowReview) even while it awaits or after its decision,
   * e.g. a point's Action status "Closed". Once submitted it cannot be changed.
   */
  fillAfterSubmit?: boolean
  /**
   * With FieldDefinition.lockEarlierRows: this column stays editable on earlier rows too (e.g. the PIC's countermeasure
   * category of every PPVT round, also after the vendor closed that round's action).
   */
  openInEarlierRows?: boolean
  /** Form layout: a long text that takes half the width, so the next cell sits beside it (e.g. an action plan and its target date). */
  /** A one-choice action that is offered but never owed (e.g. "Revise timeline"): not marked as needing input. */
  optionalAction?: boolean
  /** Read-only, the words shown for a stored value (e.g. "Accept" read as "Accepted"). */
  readLabels?: Record<string, string>
  /** Read-only and still blank: what it says instead of "—" (e.g. "Awaiting MSIL review"). */
  emptyText?: string
  /**
   * A value the system fills (e.g. carry.hostLatest) that its owner may change: once changed by hand it is kept (the system
   * no longer overwrites it); cleared, the system's value comes back.
   */
  keepEdit?: boolean
  /** Shown inside another column's cell (its key), under that column's control, instead of a column of its own (e.g. "Revise date" beside "Mark closed"). */
  shareCellWith?: string
  /** A status cell shown as a coloured chip, its colour by value (e.g. an action's status, as in Process audit). */
  chipTones?: Record<string, 'neutral' | 'accent' | 'success' | 'warning' | 'danger'>
  /** Marked as waiting for its owner while this row condition holds, even when filled (e.g. a plan MSIL sent back to change). */
  needsYouWhen?: ConditionNode
  /** Final once its owner saves it (e.g. MSIL's Accept / Send back of a plan): read-only after, unless cleared by clearWhenChanged. */
  finalOnSave?: boolean

  /** Small coloured tags above the cell, each where its row condition holds (e.g. why a reason is asked: "Beyond MRD"). */
  tags?: { when: ConditionNode; label: string; tone?: 'danger' | 'warning' | 'accent' }[]
  halfWidth?: boolean
  /** Form layout: starts a new line (with halfWidth, the next cell sits beside it, e.g. a plan and its target date). */
  startRow?: boolean
  /** A timestamp the system writes when the filler submits the column named here (e.g. Closure date ← Action status). */
  stampOnSubmitOf?: string
  key: string
  label: string
  /** 'file': the cell holds the name of a file attached in EPMP (e.g. re-inspection evidence). */
  /** 'multiSelect': several of `options` (the cell holds a list). */
  type: 'text' | 'longText' | 'number' | 'date' | 'dropdown' | 'multiSelect' | 'file'
  options?: string[] // for dropdown / multi-select columns
  /** Dropdown column: take the options from this master list (Governance → Master lists) instead of `options`. */
  optionsFrom?: string
  enteredBy?: PersonaId | 'System'
  /** Roles that can see this column. When omitted, all internal roles can see it, and Vendor sees it if hiddenFromVendor is false. */
  visibleTo?: (PersonaId | 'System')[]
  /** Header group: adjacent columns with the same group are drawn under one shared header (e.g. "Agreed at PP"). */
  group?: string
  /** A red "!" next to the cell while this row condition holds (e.g. target date after MRD), with `message` as tooltip. */
  warn?: { when: ConditionNode; message: string }
  /** Conditional visibility: column only visible if condition holds on the row (e.g. Vendor sees SIC Comment only when send-back target is Vendor). */
  visibleWhen?: ColumnCondition
  /** The Vendor never sees this column (e.g. the PIC's classification). */
  hiddenFromVendor?: boolean
  /** The column (and its value) appears on a row only while another column of the same row holds one of these values. */
  showWhen?: ColumnCondition
  /** The cell must be filled whenever the row is saved or decided by the column's owner. */
  required?: boolean
  /** The cell must be filled only while another column of the same row holds one of these values. */
  requiredWhen?: ColumnCondition
  /** Mandatory setting mode: always / never / when */
  mandatoryMode?: 'always' | 'never' | 'when'
  /**
   * Row rules (C1 conditions, checked per row): field operands read this row's cells first, then the entry's fields; the
   * MRD, today and the activity settings are available too. E.g. "show Delay reason when Target date > MRD".
   */
  showRule?: ConditionNode
  requiredRule?: ConditionNode
  /** The column's owner fills it only after the row was accepted (e.g. the actual closure date of an accepted plan). */
  fillAfterAccept?: boolean
  /** Read-only on a row where this holds (e.g. a point carried from the previous round keeps its observation). */
  lockRule?: ConditionNode
  /** Told to the cell's owner in a cell `lockRule` keeps locked (e.g. "Fill the tool dates above first"). */
  lockMessage?: string
  /**
   * The column's header on rows where `when` holds (e.g. the PIC's decision on a point's action plan, where `label` is
   * the decision on its closure). A table showing both kinds of row joins the two headers.
   */
  altLabel?: { when: ConditionNode; label: string; optionLabels?: Record<string, string> }
  /**
   * Display only: on rows where `when` holds and the cell is not being filled, the cell reads `text` (blank = "—") in
   * place of its value, which stays stored and in the history (e.g. a closure MSIL kept open reads "Closure rejected by
   * MSIL", its old comment and date blanked).
   */
  readAs?: { when: ConditionNode; text?: string; tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger' }
  /**
   * The words shown for this column's stored options (the stored values stay as they are), e.g. a closure decision whose
   * Accept / Reject shows as "Closed" / "Open". `altLabel.optionLabels` replaces them on the rows where its label applies.
   */
  optionLabels?: Record<string, string>
  /**
   * Filled by the system when a row is added (read-only): `author` = the role adding the row (e.g. "NG raised by"),
   * `field` = the current value of that field of the activity (e.g. the current round).
   */
  autoFill?: { from: 'author' } | { from: 'field'; key: string }
  /** This cell is filled by the role named in another column of the row (e.g. the role that raised the point). */
  ownerFrom?: string
  /** Calculated per row (read-only): field operands read this row's cells first, then the entry's fields — e.g. Shortage = Volume − Capacity observed. */
  calc?: CalcSpec
}

/** Config for a read-only Pivot/Summary table (e.g. Classification Summary). */
export interface PivotSummaryConfig {
  sourceTableField: string
  categoryTableField?: string
  groupByColumn: string
  categoryColumn?: string
  pivotColumn: string
  pivotValues: string[]
  rejectedLabel?: string
  totalLabel?: string
}

/** "Column `column` of the same row equals one of `equals`." */
export interface ColumnCondition {
  column: string
  equals: string[]
}

/**
 * One stage of a per-row review chain (e.g. PIC, then SIC, then DPM deciding on each disagreed SOR point).
 * The reviewer fills `columns` of the row and picks Accept / Reject in `decisionColumn`.
 */
export interface RowReviewStage {
  /** The persona who decides at this stage. */
  role: PersonaId
  /** Dropdown column holding the decision. */
  decisionColumn: string
  acceptValue: string
  rejectValue: string
  /** Columns this stage fills. They are cleared when the row is reopened at or before this stage. */
  columns: string[]
  /** Column whose text is carried back as the reason when the row is sent back (the Vendor sees it only if the row goes to the Vendor). */
  commentColumn?: string
  /** Where a rejected row can go. With one route it is automatic; with several the reviewer picks one in `routeColumn`. */
  rejectTo: RowReviewRoute[]
  /** Dropdown column whose options are the route labels; the reviewer picks the destination there. */
  routeColumn?: string
  /**
   * The decision is also written into `column` on a row where that column is still empty (and `when` holds): e.g. MSIL's
   * Accept / Reject of a point the vendor reports closed is kept as the point's closure decision.
   */
  /** dateColumn: also writes the day of that decision (e.g. when MSIL checked the vendor's closure). */
  recordTo?: { column: string; when?: ColumnCondition; dateColumn?: string }
  /**
   * The row reaches this stage but waits for the filler until this holds on it (e.g. the PIC's closure approval waits
   * for the vendor's Action Status "Closed"): only then is the decision offered.
   */
  waitFor?: ColumnCondition
  /**
   * The decision may be given before `waitFor` holds (client, Dec 8: the PIC closes or keeps open a point as soon as its
   * plan is accepted, whether or not the vendor has marked it closed). Until then it is not asked for.
   */
  decideAnytime?: boolean
  /** Shown to the reviewer while the row waits (`waitFor`), e.g. "Decide the action plan first". */
  waitNote?: string
  /**
   * Reject at this stage sends back only these filler columns (cleared, open again), e.g. the action's closure: the
   * row stays at this stage (earlier decisions kept) and waits again (`waitFor`). The comment stays in `commentColumn`.
   */
  reopenColumns?: string[]
  /** Filler cells cleared (and open again) when this stage sends the row back to the vendor, e.g. an action already marked Closed while its plan is sent back. */
  clearOnReject?: string[]
  /**
   * Columns of this stage kept when the row is sent back or sent again (the others are cleared to be decided anew),
   * e.g. the day the PIC checked a closure, needed later for the re-inspection date.
   */
  keepColumns?: string[]
  /**
   * Client, Dec 16: a rejected closure (the row matches `when`, e.g. the vendor had marked it Closed) goes back with only
   * its closure: these cells are cleared (the accepted plan stays), `mark` is set on the row (e.g. reclosing = Yes), and
   * the vendor gives a comment and new date and may close it again at once — no new plan for MSIL to accept.
   */
  closureReject?: { when: ColumnCondition; clear: string[]; mark?: { column: string; value: string } }
}

/** A destination for a rejected row: close it, return it to the Vendor, or return it to an earlier stage's role. */
export interface RowReviewRoute {
  label: string
  to: 'Close' | 'Vendor' | PersonaId
}

/** Each row of a `table` field is decided stage by stage. A row is Closed when its last stage accepts or a stage closes it. */
export interface RowReview {
  /** The filler sends each row to the first stage on its own, as soon as it is complete ("Send to MSIL"), without submitting the form. */
  sendEachRow?: boolean
  /** After a send-back to the filler, at least one of these cells must change before the row can go again (client, Dec 8: a rejected action plan is not resent as it was). */
  mustChangeOnResend?: string[]
  /**
   * With sendEachRow: the filler's Submit sends only the complete rows; it then says how many went and which rows stay
   * with the filler and what they still need — and is refused when it would send nothing at all (client, Dec 28).
   */
  noteOnSubmit?: boolean
  /**
   * A stage's own cells (remark, date …) get a column only where some row uses them — the decision column stays while
   * rows await the reviewer; a remark column appears once a row needs one (client, Dec 28: no empty columns).
   */
  compactStageColumns?: boolean
  /**
   * The filler keeps updating its cells on a row that awaits a decision (e.g. the vendor's action plan status while the
   * PIC has not yet approved it); the reviewer decides on the latest values and each update is logged on the row.
   * Once a row is decided (closed) its cells lock as usual.
   */
  fillerEditsWhilePending?: boolean
  stages: RowReviewStage[]
  /** false = every row closed does not approve the form (more follows, e.g. a re-inspection); the reviewer approves it. */
  approveWhenClosed?: boolean
  /** The reviewers may add their own rows at any time (e.g. the PIC's NG points); the vendor then completes them. */
  reviewerAddsRows?: boolean
  /**
   * The whole set moves together: a stage starts only once every row has passed the stages before it (e.g. the SIC
   * decides only when the PIC has accepted every point; the DPM only when the SIC has). A row sent back comes again
   * alone; the rows already accepted stay accepted.
   */
  wholeSet?: boolean
  /**
   * How these roles (e.g. the Vendor) see the review: never an acceptance (only "Sent back"), and every reviewer as one
   * name (e.g. "MSIL"), in the row history too.
   */
  outsideView?: { roles: PersonaId[]; reviewersAs: string }
  /**
   * The filler's submit counts as accepted at once (no reviewer click needed): the round closes and what follows opens
   * (e.g. the re-inspection). The reviewer of the last stage can still object (✕ with a remark) while `objectWhile`
   * holds for the row; the row then goes back to the filler.
   */
  acceptOnSubmit?: boolean
  /** Row condition (with the form's values) while the reviewer may still object to a row accepted on submit. */
  objectWhile?: ConditionNode
  /**
   * An accepted row where this holds goes back to the filler on save (e.g. MSIL judged a point "Not closed" and the
   * vendor owes a new plan and target date); their next submit accepts it again (acceptOnSubmit).
   */
  reopenWhen?: ConditionNode
}

/** One entry of a row's history: who, when, what (with the comment and the cells they changed). */
export interface RowLogEntry {
  at: string
  by: string
  action: string
  text?: string
  /** Where a send-back went (a role). */
  to?: string
  changes?: { column: string; from: string; to: string }[]
}

export type FieldSource =
  | 'manual'
  | 'calculated'
  | 'upload'
  | 'dropdown'
  | 'mapping'
  | 'mail'
  | 'enovia'
  | 'sap'
  | 'edoc'
  | 'regapp'

export type KpiRole = 'status' | 'date' | 'count' | 'percentage' | 'category' | null

/** Legacy single-condition rule. Still read (and migrated to a FieldRule on the fly) so old saved activities keep working. */
export interface ConditionalRule {
  dependsOn: string
  operator: 'equals' | 'notEquals' | 'greaterThan' | 'lessThan' | 'contains'
  value: any
  action: 'show' | 'hide' | 'makeMandatory' | 'makeOptional'
}

// ── Generic rule-engine configuration (C1–C8) ─────────────────────────────────────────────────────────────────────
// Everything below is plain data stored on ActivityDefinition / FieldDefinition and run by src/engine/rules.ts.

/** A value a condition or calculation can read. */
export type Operand =
  /** A field of the activity. `attr` reads the PIC/role override instead of the final value (see FieldOverride). */
  /**
   * A field of the activity. In a table column's calculation, "@table.column" reads that table's row of the same round
   * (its `round_no` cell, else its position), e.g. the MSIL PPVT row reading the Vendor PPVT of its round.
   */
  | { kind: 'field'; key: string; attr?: 'value' | 'isOverridden' | 'overrideValue' | 'systemValue' }
  | { kind: 'const'; value: string | number | boolean }
  | { kind: 'today' }
  /** The MRD of the part's milestone (sub-type aware). */
  | { kind: 'mrd' }
  /**
   * The latest date entered anywhere on the form: every date field and every date cell of its tables, leaving out
   * what the system calculates or fills. "Latest date > MRD" = the activity has a date beyond MRD.
   */
  | { kind: 'latestDate' }
  | { kind: 'plannedStart' }
  | { kind: 'plannedEnd' }
  /** A core part attribute, e.g. department, section, model. */
  | { kind: 'part'; attr: string }
  /** A number the Admin set on the activity (ActivityDefinition.parameters). */
  | { kind: 'param'; key: string }
  /** Where a field-group review stands: idle | filling | inReview | accepted | rejected. */
  | { kind: 'groupStatus'; groupId: string }
  /** `base` plus (or minus) a number of days: "MRD − 14", "Planned end + 3". */
  | { kind: 'offset'; base: Operand; days: number | { param: string; negate?: boolean } }

export type ConditionOp = 'filled' | 'blank' | '=' | '!=' | '>' | '<' | '>=' | '<=' | 'contains' | 'oneOf'

export interface Condition {
  left: Operand
  op: ConditionOp
  /** Right-hand side for every operator except filled / blank / oneOf. */
  right?: Operand
  /** For `oneOf`: the allowed values. */
  list?: string[]
  /** When set, `left` (a field operand) is read from each row of this table field; the condition holds if ANY row satisfies it. */
  anyRowOf?: string
}
/** AND / OR group of conditions (the Builder allows one level of nesting). */
export interface ConditionGroup {
  op: 'AND' | 'OR'
  items: ConditionNode[]
}
export type ConditionNode = Condition | ConditionGroup

/** C1: "when <condition> then <action> on this field". */
export interface FieldRule {
  when: ConditionNode
  action: 'show' | 'hide' | 'makeMandatory' | 'makeOptional' | 'makeReadOnly' | 'makeEditable'
  /** Read-only rule: told to the filler under the locked field (e.g. "Fill the Tool Trial dates first"). */
  message?: string
}

/** What a calculated field takes as its value. `blank` clears the field. */
export type CalcValue =
  | { kind: 'const'; value: string | number | boolean }
  | { kind: 'operand'; operand: Operand }
  /** part ÷ total × 100, rounded to `decimals` (default 1). */
  | { kind: 'percent'; part: string; total: string; decimals?: number }
  | { kind: 'blank' }
  /** left <op> right on two numbers, rounded to `decimals` (default 0); blank when either side is not a number. */
  | { kind: 'math'; op: '+' | '-' | '*' | '/'; left: Operand; right: Operand; decimals?: number }
  /** % of the pairs whose two fields hold the same value (pairs where both are blank are skipped); blank when none compared. */
  | { kind: 'matchPct'; pairs: [string, string][]; decimals?: number }
  /**
   * A typed formula, e.g. "({vol_a} + {vol_b}) * 0.8": field references as {key}, numbers, + - * / and brackets
   * (see engine/formula). Blank fields count as 0; blank while every referenced field is blank. Rounded to `decimals` (default 2).
   */
  | { kind: 'formula'; expr: string; decimals?: number }
  /**
   * Over the rows of one or more tables of this activity:
   *  - sum:     the total of the given columns (each `{ table, column }`) over all rows
   *  - count:   the number of rows (of each listed table) where `where` holds (a row rule; absent = every row)
   *  - countBy: "A 2 · B 1" — rows per value of `column`, over the listed tables (blank values skipped)
   *  - max:     the latest date / largest number in `column` over the rows (e.g. the latest correction timeline)
   *  - last:    the latest value given in `column` (the last matching row with one); the sources are tried in order,
   *             the first that has one wins (client, Dec 13: a round still waiting for its judgment keeps the last status)
   */
  | { kind: 'aggregate'; fn: 'sum' | 'count' | 'countBy' | 'max' | 'last'; sources: { table: string; column?: string }[]; where?: ConditionNode }

/** C2: ordered IF / THEN table. The first matching row wins; `else` is used when none match (default: blank). */
export interface CalcSpec {
  rules: { when: ConditionNode; value: CalcValue }[]
  else?: CalcValue
}

/** C4: tell these roles when the field changes after its first save. */
export interface NotifyOnChange {
  roles: PersonaId[]
  requireReason?: boolean
  /** Also tell the roles when the value is first entered (e.g. a date given in stages), not only when it changes. */
  onEntry?: boolean
  /** With requireReason: only once the form has been sent (a change while still a draft needs no reason). */
  reasonOnceSent?: boolean
}

/**
 * C5: a calculated field that one role may override (optionally only while a condition holds). Values are stored as
 * `<key>` = final value (override if present, else system), `<key>__system`, `<key>__override`.
 */
export interface FieldOverride {
  role: PersonaId
  when?: ConditionNode
  /** Choices for the override; defaults to the field's options minus the "pending" value. */
  options?: string[]
  /**
   * May the role override the value when that REMOVES a deviation requirement (e.g. Non-OT → OT)? Default true: it is
   * allowed, audited, and needs a remark (stored as `<key>__override_remark`). false = the save is blocked.
   */
  allowRemoveDeviation?: boolean
  /**
   * Direction of the override: it is offered only while the SYSTEM value is one of these (e.g. only "OT"). Together with
   * `options` (the values the role may set, e.g. only "Non-OT") this allows OT → Non-OT but never Non-OT → OT.
   * Absent = any system value.
   */
  fromValues?: string[]
  /**
   * "Stay overridden": once set, the override is kept (and stays final) even when `when` / `fromValues` stop holding,
   * e.g. the system later recalculates OT from a new actual date. It cannot then be changed or cleared by the role.
   */
  sticky?: boolean
  /** Tell these roles when the override is set or changed, with the values of `includeFields` (e.g. the reason and remark). */
  notify?: { roles: PersonaId[]; includeFields?: string[] }
  /** The override is dropped again (the calculated value counts) once this holds, e.g. a new actual date within MRD after the action plan was accepted. */
  releaseWhen?: ConditionNode
  /** Form wording: the calculated value (e.g. "OT status (Vendor)") and the role's value (e.g. "OT status (PIC)"). */
  systemLabel?: string
  label?: string
}

/** C7: Reason dropdown + Remark text. The value is `{ reason, remark }`. */
export interface ReasonRemarkConfig {
  /** MasterList.id the reasons come from. */
  listId: string
  /** When the Remark is mandatory. */
  remark: 'always' | 'whenOthers' | 'never'
  /** Whether the Reason itself is mandatory when the field is (default true). */
  reasonRequired?: boolean
  /** The list item that means "something else" (default "Others"). */
  othersValue?: string
}

/** A reusable list of choices managed in Governance (e.g. "Delay reasons"). */
export interface MasterList {
  id: string
  name: string
  items: string[]
  /** The items are a placeholder that the business still has to confirm (shown as a badge in Governance). */
  placeholder?: boolean
}

/** A number the Admin tunes per activity and rules can use (e.g. target-date days before MRD). */
export interface ActivityParameter {
  key: string
  label: string
  value: number
}

/**
 * C6: a group of fields (all fields sharing a Section label) that one role fills and another reviews with Accept / Reject.
 * The loop repeats without limit; every round is kept on the entry.
 */
export interface GroupReview {
  id: string
  label: string
  /** FieldDefinition.section shared by the fields in this group. */
  section: string
  fillerRole: PersonaId
  reviewerRole: PersonaId
  /** The group is hidden until this holds (or until it has been started). Absent = always open. */
  opensWhen?: ConditionNode
  /** After Accept the group's fields become read-only (except `partialFields`). */
  lockOnAccept: boolean
  /** Reject needs a comment. */
  rejectCommentRequired: boolean
  /**
   * The loop has its own "Submit to reviewer" button. Off (default): the filler's normal form Submit (or Save, once the
   * form is already submitted) sends the loop to the reviewer too, so there is no extra click.
   */
  separateSubmit?: boolean
  /** The label of that button (e.g. "Send plan dates to MSIL"). Default "Submit to <reviewer> for review". */
  submitLabel?: string
  /** After this many rejections the `escalateTo` role may also decide. */
  escalateAfter?: number
  escalateTo?: PersonaId
  /** After Accept these fields stay editable by the filler; changing one sends only that change to the reviewer (partial review). Fields may come from ANY section. */
  partialFields?: string[]
  /** What Accept opens next. Run by the engine (no code): another loop, fields to show, fields re-opened for editing. */
  onAccept?: GroupOnAccept
  /**
   * Run the loop again (a new cycle) when this holds after it was accepted — e.g. re-verification NG → new NG details.
   * The loop's fields and `clearFields` are kept as the closed cycle (read-only) and emptied for the new cycle.
   */
  repeat?: GroupRepeat
}
export interface GroupRepeat {
  when: ConditionNode
  /** Fields outside the loop that also start empty in the new cycle (e.g. the re-verification result). */
  clearFields?: string[]
}
/** A closed cycle of a repeating loop: its values and review rounds. */
export interface GroupCycle {
  cycle: number
  values: Record<string, any>
  rounds: GroupReviewRound[]
  closedAt: string
  closedBy: string
}
/** "On Accept, open …" setting of a review loop. */
export interface GroupOnAccept {
  /** Another review loop (GroupReview.id) that becomes open once this one is accepted. */
  openGroupId?: string
  /** Fields (any section) that are hidden until this loop is accepted. */
  showFields?: string[]
  /** Fields (any section) that become editable by their owner again once this loop is accepted, even after submit / approval. */
  reopenFields?: string[]
  /** Fields emptied when the loop is accepted (a full round), so the owner enters them afresh; the old value stays in the field's history. */
  clearFields?: string[]
}
export type GroupReviewStatus = 'idle' | 'filling' | 'inReview' | 'accepted' | 'rejected'
export interface GroupReviewRound {
  round: number
  submittedBy: string
  submittedAt: string
  /** The group's values at submission. */
  snapshot: Record<string, any>
  /** Set for a partial review: the fields whose change is being reviewed. */
  partialKeys?: string[]
  /** Partial review: values of partialKeys before the change (restored when the reviewer rejects). */
  before?: Record<string, any>
  decision?: 'Accept' | 'Reject'
  decidedBy?: string
  decidedAt?: string
  comment?: string
}
export interface GroupReviewState {
  status: Exclude<GroupReviewStatus, 'idle'>
  rounds: GroupReviewRound[]
  escalated?: boolean
  /** Closed cycles of a repeating loop (GroupReview.repeat), oldest first. */
  cycles?: GroupCycle[]
}

/** C8: when this holds, the activity needs an E-Doc deviation. */
export interface DeviationTrigger {
  when: ConditionNode
  title: string
  message: string
  /** Field the E-Doc number is typed into, and the field that receives the fetched approval status. */
  edocField: string
  statusField?: string
  /** Role that types the E-Doc number (default PIC). */
  enteredBy?: PersonaId
  /** Look up the deviation approval status in E-Doc and show it in `statusField`. Default on (absent = true). */
  fetchStatus?: boolean
  /** Raise a Deviation record that moves through the activity's approval chain (PIC → SIC → DPM). Default on. */
  approvalChain?: boolean
  /**
   * Field "Deviation raised". When set, the pop-up first asks whether a deviation was raised: Yes needs the E-Doc
   * number (and status); No leaves the deviation pending (the activity stays open for the PIC, shown as "Deviation
   * pending", until the E-Doc number is entered and the answer is Yes); Not applicable needs nothing.
   */
  raisedField?: string
  /** The stored answers for Yes / No / Not applicable (default "Yes", "No", "Not applicable"). */
  raisedValues?: { yes: string; no: string; notApplicable?: string }
  /** Approval status choices when the status is not a form field (pop-up only); default Approved / Pending / Rejected. */
  statusOptions?: string[]
  /** The approval status can also be picked by hand (from the status field's options), not only fetched. */
  manualStatus?: boolean
  /** The deviation answers live only in the pop-up (and the banner above the form), not as form fields; still required before Approve. */
  popupOnly?: boolean
}

/** One value kept when a notify-on-change field is changed after its first save (shown struck through). */
export interface FieldChange {
  value: any
  at: string
  by: string
  reason?: string
}

/** In-app notification pushed to roles (see NotificationBell). */
export interface AppNotification {
  id: string
  at: string
  roles: PersonaId[]
  partNo: string
  rowId: string
  activityId: string
  title: string
  detail: string
  /** Roles that opened it from the bell (it no longer shows for them). */
  readBy?: PersonaId[]
}

/**
 * Where a `table` field's rows come from when they are derived instead of typed in.
 *  - `sap`: the rows are fetched from SAP (one per record, e.g. Tier-2 suppliers).
 *  - `activity`: the rows are the rows of another activity's table for the same part, filtered by one column value.
 *  - `count`: the number of rows follows a count column of another table in this activity.
 * Derived tables have no Add / Remove row; only the columns owned by the current role can be edited.
 */
export type DerivedRows =
  | { from: 'sap' }
  /**
   * The rows of another activity's table for the same part (pulled, read-only in the source columns). `columns` maps
   * this table's column → the source column (absent = same keys); `where` keeps only matching source rows. Rows follow
   * the source; what was entered in the other columns stays with its row (matched on the first mapped column).
   */
  | { from: 'activity'; activityId: string; fieldKey: string; where?: { column: string; equals: string }; columns?: Record<string, string> }
  /**
   * One row per counted item of another table in the SAME activity — or, when `fieldKey` is a plain number field
   * (e.g. "Count of items rejected"), simply that many rows numbered 1..n (the column settings are then left blank).
   * For a source table: a source row whose `countColumn` is 3 yields
   * 3 rows carrying that row's `labelColumn` text. Rows get a nested serial number (row 2 of source → 2.1, 2.2, 2.3)
   * in a hidden `_sl` value that the table shows in its leading # column. Used for "one row per disagreed SOR point".
   */
  | {
      from: 'count'
      /** The table (same activity) whose rows are counted. */
      fieldKey: string
      /** Source column holding the count (e.g. "Disagree"). */
      countColumn: string
      /** Source column whose text labels the generated rows (e.g. "SOR category"). */
      labelColumn: string
      /** Column of THIS table that receives that label (linked, read-only). */
      targetLabelColumn: string
      /**
       * The filler may delete a generated row (e.g. a disagreed point the vendor now agrees to): its count goes down by
       * one, so the source row's totals no longer add up until the filler moves that item elsewhere (e.g. Agree or Not
       * applicable). Deleted rows are kept, with who and when, in `<field>__deleted`.
       */
      rowsDeletable?: boolean
    }

export interface FieldDefinition {
  /** A date field the system writes: today's date as soon as this condition holds (e.g. the activity closed), then kept. */
  stampDateWhen?: ConditionNode
  /** Mandatory only to send the form on (Submit, Approve, a save while the form is with its role); a draft save goes without it. */
  requiredOnSubmit?: boolean
  key: string
  label: string
  type: FieldType
  options?: string[]
  /** For a `table` field: the row columns (what the vendor/PIC fills per row). */
  columns?: TableColumn[]
  /** For a `table` field: rows derived from SAP or from another activity (see DerivedRows). */
  derivedRows?: DerivedRows
  /** A system-sourced field (ENOVIA / SAP / …) is fetched as soon as the form opens when it is still blank — no Refresh click. */
  autoFetch?: boolean
  /** Pull the value of another activity's field for the same part (read-only here). For tables use `derivedRows`. */
  pullFrom?: { activityId: string; fieldKey: string }
  /** Show this (calculated) field as a KPI tile; `secondary` = another field shown small beside it (with `suffix`). */
  tile?: { secondary?: string; suffix?: string }
  /** For a `table` field: each row is decided by a chain of reviewers (see RowReview). */
  rowReview?: RowReview
  /** What one row is called in banners and empty states (e.g. "point"). */
  rowNoun?: string
  /** Set by the form while showing it (not configured): the table is mandatory and has no row yet — its "+ Add" is marked as owed. */
  addOwed?: boolean
  /** Review tables: no "Sl" (serial) column, e.g. where a point number ("#") already identifies each row. */
  hideRowNumber?: boolean
  /** For a `table` field: at most this many rows (1 = a single row shown ready to fill, no Add row). */
  maxRows?: number
  /** For a `table` field: this many rows are shown ready to type into (no click on Add row first); more can be added. */
  minRows?: number
  /** For a `table` field: every row keeps a history of who changed which cells, and when (shown in a History column). */
  logRows?: boolean
  /**
   * For a `table` field: start a new (empty) row when this holds after a save — e.g. a cycle closed as "Open" starts the
   * next cycle. Checked on the values before any row is added, so one save adds at most one row. `sendBack` returns a
   * submitted form to its filler with that comment (e.g. "Re-PPVT: enter fresh PPVT results"). The rows count beyond maxRows.
   */
  nextRow?: {
    when: ConditionNode
    sendBack?: string
    /** A started row nobody has filled yet is withdrawn on save once this stops holding (e.g. a point was sent back). */
    keepWhile?: ConditionNode
    /**
     * Starting row n closes round n of another table's items (NG points, Non-OT reasons…): the items of round n still
     * open (`when`, a row condition) are carried into round n + 1 as new rows — `keep` columns copied, `fromColumn`
     * set to the item's number — so each is judged again (closure) in the next round.
     */
    /**
     * `copy`: cells written into another column of the carried copy — the first filled of `from` (e.g. the point's
     * original timeline: its own "Original timeline", else its target date; the timeline to meet: its target date).
     */
    carry?: {
      table: string; roundColumn: string; when?: ConditionNode; keep: string[]; fromColumn?: string; copy?: { to: string; from: string[] }[]
      /** Items of a round that meet `when` later (e.g. a new timeline accepted after the next round opened) join that next round too. */
      join?: boolean
      /** Each started row's `column` is the latest `from` of the items carried into its round (e.g. the re-inspection target = latest timeline). */
      hostTarget?: { column: string; from: string }
      /** Kept up to date on each carried copy from the item it came from (e.g. whether MSIL has accepted that item's action plan). */
      sync?: { to: string; from: string }[]
      /**
       * A carried copy goes again, filled or not, once the item it came from no longer meets `when` (e.g. its action plan
       * was rejected: the closure given on the copy is set aside and the item stays in its round). The note is written
       * into the item's history.
       */
      dropWhenSourceLeaves?: { note: string }
      /**
       * The cells that identify an item across rounds (default: keep). E.g. ['point_no']: correcting a point's observation
       * after its copy was made does not make a second copy; a copy whose item was deleted (never worked on) goes too.
       */
      matchOn?: string[]
      /**
       * Each started row's `column` is the latest `from` of its round's items that meet `when` (e.g. the round's OTOP actual
       * end = the latest "Closed on" of its points), filled once every item of the round meets `when` or the carry
       * condition (closed, or moved on to the next round); `flag` is then set to "Yes" (the round is done).
       */
      /** `asClosed`: the column follows each closure at once (latest so far), not only once the whole round is done. */
      hostLatest?: { column: string; from: string; when: ConditionNode; flag: string; asClosed?: boolean; /** The rows whose date counts (default `when`). */ dateWhen?: ConditionNode }
      /** More host cells: each the latest of that column over the round's carried rows (e.g. the day MSIL last checked a closure). */
      hostLatestOf?: { column: string; from: string }[]
    }
  }
  /** For a `table` field: only the latest row can be edited; earlier rows are kept read-only as history. */
  lockEarlierRows?: boolean
  /** With lockEarlierRows: an earlier row stays editable until every cell it requires is filled (e.g. an earlier round's re-inspection date and evidence). */
  earlierRowsOpenUntilDone?: boolean
  /**
   * With lockEarlierRows: an earlier row also stays editable while this row condition holds (e.g. a PPVT cycle whose
   * capacity / quality action is not closed yet: its closure and delay reason can still be entered).
   */
  earlierRowsOpenWhile?: ConditionNode
  /**
   * For a `table` field: what a role has submitted stays as submitted. On its submit (and on a save while the form is
   * with the reviewer) each row records that role's cells (`_sent`); they are then read-only for it, except on the latest
   * row while the form is back with it for correction. Columns marked `fillAfterSubmit` stay open until filled (e.g. an
   * action's closure and delay reason, given later).
   */
  lockSubmittedCells?: boolean
  /**
   * With lockSubmittedCells: what was submitted stays locked even when the form is sent back for correction (e.g. the
   * vendor's first inspection date, kept for traceability — client, Dec 8).
   */
  keepSubmittedOnSendBack?: boolean
  /**
   * A field locked once the form has been submitted, for everyone, also when the form comes back (e.g. Inspection
   * applicability: the later data depends on it — client, Dec 8).
   */
  lockOnceSubmitted?: boolean
  /**
   * For a `table` field: a column whose value is each row's status (e.g. "Overdue", "Closed on time"), shown as a
   * coloured chip and counted in each round's header and on My Work. `onTime` / `late` = the values the on-time %
   * counts. Tones: neutral / accent / success / warning / danger.
   */
  rowStatus?: { column: string; tones?: Record<string, 'neutral' | 'accent' | 'success' | 'warning' | 'danger'>; onTime?: string; late?: string }
  /**
   * For a `table` field: 'form' shows each row as a card of labelled fields (only the columns that apply to that row),
   * instead of a wide grid — for tables with many conditional columns, e.g. one PPVT record. Absent = 'table'.
   */
  layout?: 'table' | 'form'
  /** For a `table` field: only these roles may add / remove rows (absent = anyone who owns a column). */
  addRowsBy?: PersonaId[]
  /** For a `table` field: rows are shown under a heading per value of this column (e.g. "Round 1", "Round 2"). */
  groupRowsBy?: string
  /**
   * For a table shown round by round (groupRowsBy): its columns in named groups, each with a band above its columns that
   * the viewer can collapse (remembered per person). `first` for the first round, `later` for the rounds after it (absent
   * = `first`). A collapsed group keeps its `summary` columns (absent = its first column shown) and its `pinned` ones; a
   * group holding a cell the viewer must fill stays open. Columns in no group follow, in their own order.
   */
  columnGroups?: { first: ColumnGroup[]; later?: ColumnGroup[] }
  /**
   * For a point table worked in rounds (rowReview + point_no): a read-only summary above the rounds (client, Dec 10):
   * counts, quick filters, one line per point with what happened to it, and the recent activity. Changes nothing.
   */
  pointsSummary?: boolean
  /** With pointsSummary: the case's steps for the progress bar of the point-by-point view; the first not done is current. */
  workspaceSteps?: { label: string; doneWhen: ConditionNode }[]
  /**
   * For a `table` field: each row is shown inside a group of that table (e.g. a round), not on its own — row n in group
   * n + groupOffset, at the top of the group (e.g. the first inspection in round 1, re-inspection n in round n + 1).
   */
  showUnderGroupsOf?: string
  /**
   * When `showUnderGroupsOf` is not on the form (e.g. hidden by a rule), the rows are shown inside this table's groups
   * instead (e.g. the PIC's requirement in the MSIL PPVT cycles for MSIL scope, else in the Vendor PPVT cycles).
   */
  showUnderGroupsOfElse?: string
  /** Rows shown inside round cards: the Vendor sees a row only once this holds for it (e.g. the MSIL PPVT once MSIL has done it). */
  vendorSeesRowWhen?: ConditionNode
  /**
   * Rows shown inside round cards: a row this does not hold for is not part of its round, for everyone (e.g. no MSIL PPVT
   * in a round the vendor declared NG); `rowSkippedNote` says so in the round's card. Its columns hide by their own rules.
   */
  rowAppliesWhen?: ConditionNode
  rowSkippedNote?: string
  groupOffset?: number
  /**
   * For a `table` field whose rows are rounds (other tables shown inside it, no groupRowsBy): card titles — `first` for
   * round 1, `next` for later rounds with {n} = the repeat number (e.g. "PPVT", "Re-PPVT {n}").
   */
  groupTitles?: { first: string; next: string }
  /** For a `table` shown inside another's groups: the reviewer can switch on a Vendor | own-values comparison with that table's row. */
  compareWith?: string
  /** Hidden from these roles (while `when` holds; absent = always), e.g. the Vendor's values from the PIC until the PIC has entered their own. */
  hiddenFrom?: { roles: PersonaId[]; when?: ConditionNode }
  /** For a `comparison` field: the pairs shown side by side (e.g. Vendor vs PIC), with mismatches highlighted. */
  compare?: { leftLabel: string; rightLabel: string; pairs: { label: string; left: string; right: string }[] }
  mandatory: boolean
  enteredBy: PersonaId | 'System'
  /**
   * Who fills the field depends on the form's values: `role` while `when` holds, else `otherwise` (absent = `enteredBy`).
   * E.g. the PIC for MSIL-scope parts, else the Vendor. The Vendor never sees such a field while someone else fills it.
   */
  enteredByRule?: { when: ConditionNode; role: PersonaId | 'System'; otherwise?: PersonaId | 'System' }
  /**
   * Whether the Vendor can see this field (read-only). Vendors always see the fields they enter; for any other field
   * they see it only when this is true. PIC and other roles see every field.
   */
  visibleToVendor?: boolean
  /**
   * Data-only field: fed by the system (SAP / ENOVIA / calculated) per part and kept for the activity's dashboards and
   * lists. It is never shown on an input form, is never mandatory, and does not affect the part's status.
   */
  dataOnly?: boolean
  /**
   * Planned / hidden from form: the field stays in the configuration (e.g. planned for a later release) but is not shown
   * on any form, is never mandatory and is not checked. Untick it in the Builder to bring the field back.
   */
  hiddenFromForm?: boolean
  /** The value can be found with the global search in the header (e.g. an E-Doc number). */
  searchable?: boolean
  /**
   * For a calculated `number` field: the number of rows of a table field (same activity) whose `column` equals `equals`
   * (blank `equals` counts rows where the column is blank). E.g. Tier-2 suppliers whose status is Red.
   */
  countRows?: { tableField: string; column: string; equals: string }
  /** For a calculated `number` field: the total of a number column over all rows of a table field (same activity). */
  sumRows?: { tableField: string; column: string }
  /** For a `pivotSummary` field: configuration for the dynamic summary/pivot table. */
  pivotSummary?: PivotSummaryConfig
  source: FieldSource
  validatedBy: PersonaId | null
  showOnDashboard: boolean
  kpiRole?: KpiRole
  /** Admin choice: also show this field as a column in the Workspace part list. Absent = off. */
  showInPartList?: boolean
  /** Admin choice: also show this field as a column in the dashboard drill-down "View parts" list. Absent = off. */
  showInDrillList?: boolean
  /** Legacy single-condition rules (migrated on the fly into `rules`). */
  conditionalRules?: ConditionalRule[]
  /** C1: show / hide / mandatory / optional / read-only rules driven by conditions. */
  rules?: FieldRule[]
  /** C2: calculated value as an ordered IF / THEN table (the field is then always read-only). */
  calc?: CalcSpec
  /** C4: notify roles when the field changes after the first save. */
  notifyOnChange?: NotifyOnChange
  /** C5: a role may override the calculated value. */
  override?: FieldOverride
  /** C7: configuration of a `reasonRemark` field. */
  reasonRemark?: ReasonRemarkConfig
  /** Section / Group label. Fields with the same label are grouped in the form and can form a GroupReview. */
  section?: string
  /** Other roles that may edit this field besides `enteredBy` (e.g. the Vendor revising a PIC-entered reason). */
  alsoEditableBy?: PersonaId[]
  /**
   * A link on the form that opens records pulled from an SAP table (read-only), e.g. the defect report: the latest
   * `limit` records whose `matchColumn` equals the part's `matchPart` attribute, newest by `dateColumn` first; only the
   * table's lessons-learnt columns are shown.
   */
  sapView?: {
    table: 'defect-report'; matchColumn: string; matchPart: 'partName' | 'partNo'; dateColumn?: string; limit?: number
    /** The record's own id in the SAP table (default notification_number): what marks and added rows refer to. */
    idColumn?: string
    /**
     * Cells of `fromColumns` can be clicked by `by` to add a row to the form's table `table`, with the cell's text in
     * `column` and "<record id> · <column label>" in `refColumn` (e.g. a counter measure becomes an NG observation).
     */
    addTo?: { table: string; column: string; fromColumns: string[]; refColumn?: string; by: PersonaId }
    /** A checkbox after each record, ticked by `by`: `on` when ticked, else `off`. Kept in the form as `<field key>__marks`. */
    mark?: { label: string; on: string; off: string; by: PersonaId }
  }
  /** Editable by its role even after the form was submitted / approved (still subject to rules and group locks). */
  alwaysEditable?: boolean
  /**
   * Client #242: a planned-date field filled from the vendor's approved plan (Vendor Planning): its start or end. While
   * an approved plan exists the field shows those dates and is read-only (a change is asked for with "Request date
   * change"); without one it is entered as configured. Only on activities with followVendorPlan.
   */
  fromVendorPlan?: 'start' | 'end'
  /** C7: a dropdown / multi-select takes its options from this master list (MasterList.id) instead of `options`. */
  optionsFrom?: string
  /** Insights: this field holds a delay reason (text or { reason, remark }); the Lessons view groups delays by it. */
  isDelayReason?: boolean
  /** Insights: the value (compared as text, e.g. "Y" / "true") that counts the part as late / beyond MRD. */
  lateWhen?: string
  /** For an `edoc` field: the field holding the E-Doc number to look up. */
  edocFrom?: string
  /** Insights (Lessons learnt): what this field counts as in the vendor track record (absent = not used). */
  insight?: FieldInsight
}

/**
 * How a field feeds the Lessons-learnt track record:
 * - result: an inspection / audit result; `ngValue` (e.g. "NG") counts as NG, any other value as OK; `group` says
 *   which (inspection by default) — the two are counted apart.
 * - ngCategory: the NG category (a dropdown / multi-select, or `column` of a table: one category per row).
 * - onTime: an on-time status; `onValue` counts as on time, `missValue` as missed, `pendingValue` as not judged yet.
 * - deviation: `raisedValue` means a deviation was raised; its approval is the first of `statusFields` holding a value
 *   (`approvedValue` / `rejectedValue`).
 */
export type FieldInsight =
  | { kind: 'result'; ngValue: string; group?: 'inspection' | 'audit' }
  | { kind: 'ngCategory'; column?: string }
  | { kind: 'onTime'; onValue: string; missValue: string; pendingValue?: string }
  | { kind: 'deviation'; raisedValue: string; statusFields?: string[]; approvedValue?: string; rejectedValue?: string }

export type ValidationState = 'Draft' | 'Submitted' | 'Sent back' | 'Approved'

export interface ApprovalStep {
  stepIndex: number
  role: PersonaId
  label: string
  allowedOutcomes: ('Approve' | 'Edit' | 'Send back' | 'Submit')[]
  /**
   * The step is skipped when this holds on the form's values: the approval before it is final (e.g. PPVT goes to the
   * SIC only when the PIC closed it "OK As It Is"; all PPVTs OK is closed by the PIC alone).
   */
  skipWhen?: ConditionNode
}

export interface ApprovalFlow {
  steps: ApprovalStep[]
}

/**
 * A validation rule configured in the Builder: the sum of some numbers must equal / not exceed / reach the sum of others.
 *  - scope 'fields': operands are number field keys, or `tableKey.columnKey` meaning "total of that column over all rows".
 *  - scope { tableField }: operands are column keys of that table, checked separately for every row.
 * Blank operands count as 0; a rule is skipped while every operand is still blank.
 */
export interface ValidationRule {
  id: string
  scope: 'fields' | { tableField: string }
  left: string[]
  op: '=' | '<=' | '>=' | '<' | '>'
  right: string[]
  /** Optional custom message; otherwise one is generated from the labels and values. */
  message?: string
  /**
   * C3 field checks. Absent / 'sum' = the sum-matching rule above. Otherwise the rule checks `field`:
   *  - notFuture: the date is not after today
   *  - compare:   `field` <op> `compareTo` (another field, MRD, today, planned dates …)
   *  - requires:  `field` may only be filled once `requiresField` is filled
   */
  type?: 'sum' | 'notFuture' | 'compare' | 'requires'
  field?: string
  compareTo?: Operand
  requiresField?: string
  /** Check only while this holds. */
  when?: ConditionNode
  /** 'block' (default) stops Save / Submit; 'warn' only shows the message. */
  severity?: 'block' | 'warn'
}

/** A saved Live-preview case: inputs, the review rounds to play and the results that must hold. */
export interface TestScenario {
  id: string
  name: string
  /** Field values entered (including `<key>__override`). */
  input: Record<string, any>
  mrd?: string
  today?: string
  /** Review rounds to play before checking, in order. */
  rounds?: { groupId: string; decisions: ('Reject' | 'Accept')[]; /** leave the last submitted round undecided */ leaveOpen?: boolean }[]
  /** Final values after the rounds (e.g. changed fields entered after acceptance). */
  afterInput?: Record<string, any>
  expect: {
    values?: Record<string, any>
    deviation?: boolean
    groups?: Record<string, string>
    visible?: string[]
    hidden?: string[]
    mandatory?: string[]
    /** Fields that must carry a blocking check failure. */
    blocked?: string[]
  }
}

/** Fields drawn as one table (ActivityDefinition.fieldGrid). */
export interface FieldGrid {
  id: string
  title?: string
  /** Column headings after the row label (the first column is the event). */
  columns: string[]
  rows: { label: string; cells: (string | null)[]; note?: string }[]
}

export interface ActivityDefinition {
  id: string // e.g. 'pp-1'
  name: string
  scope: Scope // Applicability scope: NewPart, ECN, Both
  fields: FieldDefinition[]
  /**
   * Client #251: the activity's current status shown at the top of its page (e.g. "Non-OTOP", "Part inspection NG"),
   * coloured Red / Yellow / Green: `field` holds it; `label` is put before it; `bad` / `good` list its values for Red /
   * Green (others, or none yet, follow the schedule's colour).
   */
  headline?: {
    field: string; label?: string; bad?: string[]; good?: string[]
    /**
     * Client #243: a field whose value is put after a Red status (e.g. "Non-OTOP · Tool Not Ready"). Blank, or a
     * status not in `bad`: the status alone.
     */
    detailField?: string
  }
  /**
   * Client #242: the planned start / end follow the vendor's approved plan (Vendor Planning) instead of the system
   * window, and the vendor can ask for a change of those dates in the form (with a reason; the PIC accepts or rejects).
   */
  followVendorPlan?: boolean
  /**
   * Client #252: the form has a "Report" tab: everything entered (fields, every table row with its status and history)
   * with an Excel download. Absent = on; false = off.
   */
  formReport?: boolean
  /**
   * Client #253: the "Pending with" box at the top of the form (what each role still has to do). Absent = on; false = off.
   */
  pendencyBox?: boolean
  /**
   * Cascading delay (client points 182, 183): the activity's dated steps in order (e.g. tool cutting start → cutting end
   * → assembly … → OT). An actual later than its plan pushes every later step not yet done by the same number of days:
   * a risk pop-up lists them when the date is entered, and the activity — and the `downstream` activities of the same
   * part (e.g. Part inspection) not yet approved — count as "at risk".
   */
  cascade?: {
    steps: { label: string; planned: string; actual: string }[]
    downstream?: string[]
  }
  /**
   * Client, Dec 16: how the activity's RYG is worked out. Every logic given applies; the overall colour is the worst of
   * them, and each one's reason is listed (red first) when the colour is clicked. Absent = single-day, done the day the
   * form was closed.
   */
  ryg?: RygConfig
  /**
   * Client, Dec 16: finish-to-start dependencies (Activity Builder): this activity starts after `activityId` finishes
   * (+ `lagDays`), for the part's trials in `trials` (absent = every trial). A predecessor running late puts this activity
   * at risk (RYG at least Yellow, with the reason).
   */
  dependsOn?: ActivityDependsOn[]
  /**
   * Client (OT): fields drawn as one table, one row per event — e.g. OT's tool steps with their planned / actual dates,
   * status and delay remark. Each cell names a field (null = "—"); the field keeps every rule of its own (who fills it,
   * when it opens, required, locks, delay remark when late); only where it is drawn changes. A field not shown by its
   * rules shows its value read-only, or "—".
   */
  fieldGrid?: FieldGrid[]
  /** Sum-matching rules checked on Save / Submit (see ValidationRule). */
  validationRules?: ValidationRule[]
  /** Numbers rules can use, e.g. "days before MRD for the system target date". */
  parameters?: ActivityParameter[]
  /** C6: field groups filled by one role and reviewed by another (Accept / Reject loop). */
  groupReviews?: GroupReview[]
  /** C8: raise an E-Doc deviation when this condition holds. */
  deviation?: DeviationTrigger
  /** A submitted form goes back to the vendor, with this comment, when the condition holds after a save (e.g. NG points need the vendor's plan). */
  sendBackWhen?: { when: ConditionNode; comment: string }
  /** Approve is offered (and allowed) only while this holds, e.g. the case is not open. Absent = always. */
  approveWhen?: ConditionNode
  /** Shown to the approver while approveWhen does not hold (what is still missing before Approve appears). */
  approveHint?: string
  /** The label of the reviewer's Approve button (e.g. "Close activity"). Default "Approve". */
  approveLabel?: string
  /**
   * Client, Dec 17: the activity's own work stages, shown as its Progress Status (e.g. Part inspection: Applicability ›
   * First inspection › Correcting NG points; "Closed" is added, done when the activity is closed). A stage is done when
   * its condition holds on the form's values; the first one not done is the current one.
   */
  progressSteps?: { label: string; doneWhen: ConditionNode }[]
  /** Saved Live-preview test cases; re-run in the Builder with one click. */
  testScenarios?: TestScenario[]
  flow: ApprovalFlow
  ownerPersona: PersonaId
  description?: string
  /** When false, this definition is a draft and should not affect Workspace/Dashboards */
  published?: boolean
  /**
   * Admin-set. When true, a PIC may mark this activity Not applicable for an individual part
   * (a section template applies it to every part in the section by default). Default: false.
   */
  allowNotApplicable?: boolean
  /**
   * Show the part's applicability (set on the Applicability screen) at the top of the form; when it is No the form's
   * fields are not shown at all. The activity then has no applicability field of its own.
   */
  showApplicability?: boolean
  /** The form shows each field's section as a title above its first field. */
  showSectionTitles?: boolean
  /** When this holds the whole form is read-only for everyone (e.g. the case was closed). */
  lockWhen?: ConditionNode
  /**
   * Admin-set. The generic "Reason for delay" pop-up (activity past its planned end, vendor to explain) is on unless this
   * is false. Turn it off when the activity has its own delay-reason field (e.g. OT status).
   */
  delayPopup?: boolean
  /**
   * MRD is the deciding date: these roles are alerted when they pick a date after the MRD (so a date beyond MRD is a
   * conscious choice; it needs an MSIL deviation). Absent = the Vendor; empty = no alert.
   */
  mrdAlertRoles?: PersonaId[]
  /**
   * How these roles (e.g. the Vendor) see the activity's reviewers: every MSIL role under one name (e.g. "MSIL") in
   * send-back banners, delay-reason replies and the history. Item reviews take it too (RowReview.outsideView).
   */
  outsideView?: { roles: PersonaId[]; reviewersAs: string }
  /**
   * Admin-set. When true, the vendor may enter their own planned start/end for a part on this activity.
   * Once set, tracking (planned dates, RYG, overdue) follows the vendor timeline instead of the
   * template's MRD-offset dates. The vendor can update it; prior values are kept for the strikethrough view.
   */
  allowVendorPlannedTimeline?: boolean
  /**
   * Vendor Planning: who defines the planned date for this activity. 'Vendor' = the vendor submits it and the PIC
   * approves or sends it back; 'PIC' = the PIC sets it (no approval). Absent = the vendor when the flow starts with
   * the vendor, else the PIC (see plannedDateOwner).
   */
  plannedDateBy?: 'Vendor' | 'PIC'
  /**
   * Ordered chain of approver roles a deviation on this activity must pass through. Prebuilt activities
   * default to ['PIC','SIC','DPM']. Set in the Builder. Absent = use the default chain.
   */
  deviationFlow?: PersonaId[]
  /**
   * Admin-set. When true, the PIC can mark a vendor submission NG (no-go), which sends it back and counts a new
   * resubmission round. Each round's reason, result and timing is kept on the entry (see ActivityEntry.ngRounds).
   */
  trackNgRounds?: boolean
  /**
   * Admin-set. When true, this activity's form shows a "References" tab listing the same part's NG rounds, deviations
   * and open actions from OTHER activities, so the PIC has that context while working this one.
   */
  canReferenceOtherActivities?: boolean
  /**
   * Super-Admin-designed timeline template: which technical categories the activity applies to, and for each the
   * applicable "MRD − X" day offsets per milestone sub-type. Display/config only — does not drive date tracking yet.
   */
  timelineTemplate?: TimelineTemplateEntry[]
  /**
   * The planned window for an activity without technical categories: start / end as days from the MRD (negative =
   * before). Publishing places the activity in every section with it; Department Co-ordinators can adjust per section.
   */
  defaultWindow?: { startOffset: number; endOffset: number }
  /**
   * Set when Admin deletes the activity. A retired activity is hidden from the Activity library and cannot be used
   * for anything new (template rows, builder), but existing template rows, entries and dashboards keep working.
   * There is no restore.
   */
  retired?: boolean
  /**
   * Inactive (Admin): off the work screens (Workspace, My Work, Data Entry, Dashboards, Vendor Planning …) and not
   * offered for new template rows, while its setup, template rows and entries are kept; making it active brings it all back.
   */
  inactive?: boolean
  /** ID of the draft copy in the builder store while editing */
  draftId?: string
  /**
   * Set by a new version (store/configMerge): the Admin's changes the new version replaced because it changed the same
   * setting, with when. Shown in the Activity Library.
   */
  mergeNotes?: { at: string; replaced: string[] }[]
  /** Governance: the project archetype whose WBS template this activity comes from. */
  archetypeId?: string
  /** Governance: the WBS object (QA type) this activity configures. */
  wbsObjectId?: string
  /** Trial set on the WBS object; used to create the activity's template rows when it is first published. */
  defaultMilestoneId?: string
}

/** Technical category a timeline template applies to (Admin picks these when designing an activity). */
export type TechnicalCategory = 'Engine' | 'Weld' | 'RubberAssy' | 'PlasticAssy' | 'OtherAssy'

/**
 * A planned-date type under a milestone (e.g. 'Kani', 'Jig', 'Weld'). Defined per milestone in an archetype's WBS.
 * Empty string = the milestone's own date.
 */
export type MrdSubType = string

/** One "MRD − X" offset the Admin set for a (milestone, sub-type) pair within a technical category. */
export interface TimelineOffset {
  milestoneId: string // 'PP' | 'MPP' | 'SOP'
  subType: MrdSubType
  /** Days before the sub-type's MRD the activity should START (positive X in "MRD − X"). Start date = subTypeMRD − minusDays. */
  minusDays: number
  /**
   * Days before the sub-type's MRD the activity should END (positive X in "MRD − X"). End date = subTypeMRD − endMinusDays.
   * Omitted/undefined = 0, i.e. the activity ends on the sub-type MRD.
   */
  endMinusDays?: number
}

/** A technical category this activity applies to, with its MRD − X offsets. */
export interface TimelineTemplateEntry {
  category: TechnicalCategory
  offsets: TimelineOffset[]
}

/** The four standard precedence relationships between two activities. */
export type DependencyType = 'FS' | 'SS' | 'FF' | 'SF'

/**
 * Where an RYG logic reads a date: a field key; "table.column" (the latest date in that column over the table's rows);
 * "@firstEntry" (the day the form was first saved or submitted); "@closed" (the day the form was approved / closed).
 * A list = the first that has a date.
 */
export type RygDateSource = string
export interface RygConfig {
  /** Duration activity: an actual start and an actual end against the planned start and end. */
  duration?: { actualStart: RygDateSource[]; actualEnd: RygDateSource[] }
  /** Single-day activity: done on one day within the planned window (planned start → planned end). */
  singleDay?: { done: RygDateSource[] }
  /** Quality: the NG points of these tables, each closed by its planned closure date and before the MRD. */
  quality?: { tables: RygQualityTable[] }
  /** The percentages (defaults 10 / 20 for a late start, 70 / 90 of the window passed). */
  limits?: { startYellowPct?: number; startRedPct?: number; windowYellowPct?: number; windowRedPct?: number }
}
export interface RygQualityTable {
  /** The NG points table (a table with a row review). */
  table: string
  /** Its planned closure date columns (the latest over a point's rows counts, e.g. a revised timeline). */
  planned: string[]
  /** Its actual closure date columns. */
  closedOn: string[]
}
/** One finish-to-start dependency of an activity (ActivityDefinition.dependsOn). */
export interface ActivityDependsOn {
  /** The predecessor activity. */
  activityId: string
  type: 'FS'
  /** Days after the predecessor's finish this activity may start. */
  lagDays: number
  /** The trials (milestones) of this activity the dependency holds for; absent / empty = every trial. */
  trials?: string[]
}

/**
 * One activity-to-activity dependency within a technical category: activity `fromId` must relate to
 * `toId` by `type` (Finish-to-Start etc.) with an optional lag in days. Defined by the Admin /
 * Project Manager in the Activity Dependencies module.
 */
export interface ActivityDependency {
  id: string
  category: TechnicalCategory
  /** The dependent (successor) activity id. */
  fromId: string
  /** The predecessor activity id it depends on. */
  toId: string
  type: DependencyType
  /** Lag in days (can be 0). */
  lagDays: number
}

// ── Governance: project archetypes and their WBS templates ────────────────────

/**
 * Kind of WBS object. Only 'ActivityBuilder' objects become activities in the Activity Builder (built in detail:
 * fields, flow, timeline). The rest, QA included, stay WBS-only.
 */
export type WbsObjectType = 'General' | 'ActivityBuilder' | 'QA' | 'VCF' | 'RiskSphere' | 'ImportJira' | 'EAReview'

/** WBS levels, top to bottom. A child is always exactly one level below its parent; only Milestones are top-level. */
export type WbsLevel = 'Milestone' | 'Activity' | 'Task' | 'Subtask'

/** Whether a WBS object is built as an activity in the Activity Builder (Activity level, type Activity Builder). */
export const isBuildable = (o: { type: WbsObjectType; level?: WbsLevel }) =>
  o.type === 'ActivityBuilder' && (o.level ?? 'Activity') === 'Activity'

/** A planned date a milestone carries besides its own date (e.g. Kani MRD, Jig MRD). Entered per model. */
export interface MilestoneDateType {
  id: string
  label: string
  required?: boolean
}

/** One QA checklist item on a QA WBS object. Each becomes a Yes/No field on the object's activity. */
export interface WbsChecklistItem {
  id: string
  label: string
  mandatory: boolean
}

/** A WBS object's dependency on another object of the same archetype (the predecessor). */
export interface WbsDependency {
  /** The predecessor WBS object id. */
  onObjectId: string
  type: DependencyType
  lagDays: number
}

/** A WBS object's dependencies (the list, or the old single one). */
export function wbsDependencies(o: { dependency?: WbsDependency; dependencies?: WbsDependency[] }): WbsDependency[] {
  return o.dependencies ?? (o.dependency ? [o.dependency] : [])
}
/** One row of an archetype's WBS template. */
export interface WbsObject {
  id: string
  name: string
  level: WbsLevel
  /** Parent row (absent for Milestones). The activity's milestone is its parent Milestone row. */
  parentId?: string
  type: WbsObjectType
  /** Milestones: whether the milestone's own date must be entered on every model. */
  dateRequired?: boolean
  /** Milestones: further planned dates (MRD types) under this milestone. */
  dateTypes?: MilestoneDateType[]
  /** Old single dependency (read through wbsDependencies; new saves use `dependencies`). */
  dependency?: WbsDependency
  /** Predecessors: the object may depend on several WBS objects, each with its own type and lag. */
  dependencies?: WbsDependency[]
  /** QA objects: checklist items (Mandatory / Non-mandatory). */
  checklist?: WbsChecklistItem[]
  /** QA objects: "QA ownership to be with Release Manager". */
  qaOwnershipReleaseManager?: boolean
  /** The ActivityDefinition this QA object is configured as (set when the archetype is saved). */
  activityId?: string
}

/** Admin-defined project archetype: a reusable WBS template. Projects are initiated from one (Project Initiation). */
export interface ProjectArchetype {
  id: string // e.g. 'ARC-001'
  name: string
  description: string
  active: boolean
  wbs: WbsObject[]
}

/**
 * A builder draft: mirrors ActivityDefinition but is stored separately
 * and only promoted to the main activities store on publish.
 */
/** In use on the work screens: built (published), not made inactive, not deleted. */
export const isLiveActivity = (a: Pick<ActivityDefinition, 'published' | 'inactive' | 'retired'> | undefined): boolean => !!a && a.published !== false && !a.inactive && !a.retired

/** Activity Builder: fields saved as a reusable block ("Save as block"), inserted into other activities with new keys. */
export interface SavedFieldBlock {
  id: string
  name: string
  /** The fields as saved (keys as in the activity they came from; renamed when inserted). */
  fields: FieldDefinition[]
  /** The activity it was saved from. */
  fromActivity?: string
  savedAt: string
}

export interface BuilderDraft extends ActivityDefinition {
  /** The id of the published activity this draft is editing, or null for new */
  sourceId: string | null
  /** Dashboard step: the activity dashboard's tiles as changed in this draft (absent = unchanged); applied on Publish. */
  dashboardWidgets?: Widget[]
}

/** Mock attribute catalogue entry for fetched fields */
export interface AttributeCatalogueEntry {
  system: FieldSource
  key: string
  label: string
  type: FieldType
  /** Pick-list values for a `dropdown` attribute. */
  options?: string[]
}

/** A milestone whose MRD date is entered per model (e.g. PP, MPP, SOP, Jig...). */
export interface MilestoneDef {
  id: string // e.g. 'PP'
  label: string
  /** Mandatory milestones must have an MRD on every model and cannot be removed. */
  mandatory: boolean
}

/** A QA section that owns parts and a template (e.g. NP1..NP6). */
export interface Section {
  id: string // e.g. 'NP1'
  label: string
}

/** A vehicle model with its milestone MRD dates. */
export interface ModelRecord {
  name: string // unique; matches PartRecord.model
  /**
   * MRD dates keyed by milestone or milestone sub-type -> YYYY-MM-DD. A missing key = blank ("Awaiting MRD").
   * Top-level milestone dates use the plain milestone id (e.g. 'PP'). Sub-type MRD dates (Model Coordinator
   * screen) use the composite key '<milestoneId>:<subType>', e.g. 'PP:Weld', 'MPP:Engine', 'SOP:Weld'.
   */
  mrds: Record<string, string>
}

/**
 * Section Admin template row: apply an Admin-defined activity to a section
 * under a milestone, with start/end as calendar-day offsets from the model's MRD.
 * Resolved start = MRD + startOffset, end = MRD + endOffset (negative = before MRD).
 */
export interface TemplateRow {
  /** See makeTemplateRowId / makeTimelineRowId, e.g. 'tpl-NP1-pp-1-PP' or 'tpl-NP1-pp-11-PP-Weld' */
  id: string
  section: string // Section.id
  activityId: string // ActivityDefinition.id
  milestoneId: string // MilestoneDef.id
  /**
   * For activities with a timeline template, the milestone sub-type this row tracks (e.g. 'Weld'). The row's planned
   * dates then come from the model's '<milestoneId>:<subType>' MRD. Absent for ordinary (non-sub-type) rows.
   */
  subType?: MrdSubType
  startOffset: number
  endOffset: number
}

/** Result of resolving a template row for a part's model. */
export type ResolvedDates =
  | { status: 'resolved'; start: string; end: string; source?: TimelineSource } // YYYY-MM-DD
  | { status: 'awaitingMrd'; milestoneId: string }

/** Where a resolved planned timeline came from: the section template (MRD + offsets) or a vendor override. */
export type TimelineSource = 'template' | 'vendor'

/** One version of a vendor-set planned timeline. Kept in history so updates can show as a strikethrough. */
export interface VendorTimelineVersion {
  start: string // YYYY-MM-DD
  end: string // YYYY-MM-DD
  /** Named person who set it (the vendor), else the role. */
  setBy: string
  setByRole: PersonaId
  at: string // ISO date-time
  comment?: string
}

/**
 * A vendor-supplied planned timeline for one activity entry. When present and the activity allows it,
 * tracking (planned dates, RYG, overdue) uses `current` instead of the template (MRD-offset) dates.
 * `history` holds every superseded version, newest last, each with its own metadata, so the UI can
 * show the old dates struck through with who/when.
 */
/** Who defines an activity's planned date (Vendor Planning). */
/** Client #242: the vendor plan's dates in force: the last approved ones (undefined = none approved yet). */
export function approvedPlanDates(plan: VendorPlan | undefined): { start?: string; date: string } | undefined {
  if (!plan) return undefined
  if (plan.approved?.date) return plan.approved
  return plan.status === 'Approved' && plan.current.date ? { start: plan.current.start, date: plan.current.date } : undefined
}
export function plannedDateOwner(a: { plannedDateBy?: 'Vendor' | 'PIC'; flow: { steps: { role: string }[] } }): 'Vendor' | 'PIC' {
  return a.plannedDateBy ?? (a.flow.steps[0]?.role === 'Vendor' ? 'Vendor' : 'PIC')
}
/** One version of a vendor's planned dates (Vendor Planning): a start and an end. */
export interface VendorPlanVersion {
  /** Planned start (YYYY-MM-DD). Absent on older data, which had an end date only. */
  start?: string
  /** Planned end (YYYY-MM-DD). */
  date: string
  by: string
  byRole: PersonaId
  at: string // ISO date-time
  remark?: string
}
export interface VendorPlan {
  /**
   * Submitted = the vendor's date waits for the PIC; Approved = accepted (or set by the PIC itself);
   * Sent back = returned to the vendor with a comment (the vendor changes it and submits again).
   * Absent on older data = Submitted.
   */
  status?: 'Submitted' | 'Approved' | 'Sent back'
  /** The PIC's last decision. */
  decision?: { by: string; at: string; comment?: string }
  /**
   * The dates last approved (client #242): they stay in force while a change is waiting for the PIC or was rejected.
   * Absent on older data: `current` when the status is Approved.
   */
  approved?: { start?: string; date: string }
  current: VendorPlanVersion
  /** Earlier submissions, oldest first. */
  history: VendorPlanVersion[]
}
export interface VendorTimeline {
  current: VendorTimelineVersion
  history: VendorTimelineVersion[]
}

/** Build the canonical template row id: `tpl-<section>-<activityId>-<milestoneId>`. */
export const makeTemplateRowId = (section: string, activityId: string, milestoneId: string): string =>
  `tpl-${section}-${activityId}-${milestoneId}`

/** Build a sub-type-qualified template row id: `tpl-<section>-<activityId>-<milestoneId>-<subType>`. */
export const makeTimelineRowId = (section: string, activityId: string, milestoneId: string, subType: MrdSubType): string =>
  `tpl-${section}-${activityId}-${milestoneId}-${subType}`

/** Build the canonical entry id: `entry-<templateRowId>-<partNo>`. */
export const makeEntryId = (templateRowId: string, partNo: string): string =>
  `entry-${templateRowId}-${partNo}`

export interface PartRecord {
  partNo: string
  partName: string
  model: string // ModelRecord.name
  vendorCode: string
  vendorName: string
  department: string
  /** Technical category (Engine / Weld / Rubber Assy / Plastic Assy / Other Assy). Used by Lessons Learnt heat maps. */
  technicalCategory?: TechnicalCategory
  section: string // Section.id
  /** PIC name as ingested from SAP. Empty string = SAP has no PIC for this part (see PicAssignment). */
  pic: string
  type: 'NewPart' | 'ECN' // New Part vs ECN case
  /**
   * Where the part number came from. 'SAP' = ingested from the simulated SAP/ENOVIA master (default).
   * 'Manual' = a dummy/placeholder part added by the Department Co-ordinator, a PIC or Admin because SAP had no number yet.
   */
  origin?: 'SAP' | 'ENOVIA' | 'Manual'
  /**
   * Set after an ECN transfer: this (old) part has been superseded by the part number named here.
   * A superseded part is read-only and dropped from all tracking views; only the new part is tracked.
   */
  supersededBy?: string
  /** Set on the new part after an ECN transfer: the old part number whose history it inherited. */
  supersedes?: string
  /**
   * Set while SAP or ENOVIA reports the part as deleted (e.g. dropped during model development). A deleted part
   * leaves every work screen and shows under "Part Deleted"; its entries and history are kept. When the system
   * activates it again this is cleared and the part is back with all its previous data.
   */
  sourceDeleted?: { system: 'SAP' | 'ENOVIA'; at: string }
  /**
   * Further intake attributes (Model Variant, Fuel Type, Plant, Color…), keyed as in mock/partIntakeFields.ts.
   * The core fields above (part no, name, model, vendor, department, section, PIC) are not repeated here.
   */
  attrs?: Record<string, string>
  /** Date the part arrived in EPMP (from SAP / ENOVIA, or created by hand). The PIC releases it within 7 days. */
  receivedAt?: string
  /** Role that created a manual/placeholder part. */
  createdBy?: PersonaId
  /** ISO date-time a manual/placeholder part was created. */
  createdAt?: string
}

/**
 * A PIC's decision to release a part to the vendor. Until a part has a release record, the vendor does
 * not see any of its activities in their queue; the PIC can still review and do their own work on it.
 * Append-only: the latest record for a part wins, so a part can be released and (later) recalled.
 */
export interface PartRelease {
  id: string
  partNo: string
  /** true = released to vendor, false = recalled (hidden from the vendor again). */
  released: boolean
  by: string // named person (the PIC) or role
  byRole: PersonaId
  at: string // ISO date-time
  comment?: string
}

/** The vendor's response to a released part. */
export type VendorAckStatus = 'Acknowledged' | 'Returned'
/**
 * The vendor's acknowledgement (or return) of a part the PIC released. Append-only like PartRelease: a response
 * only counts if it is newer than the latest release record, so a fresh release re-opens the question.
 * A Returned part goes back to the PIC (with the vendor's reason) and is not worked on until released again.
 */
export interface PartAck {
  id: string
  partNo: string
  status: VendorAckStatus
  by: string // vendor name or role
  byRole: PersonaId
  at: string // ISO date-time
  /** Required when status is 'Returned'. */
  reason?: string
}
/**
 * Where a part is in the release handshake.
 * Pending = not released (or recalled); Released = with the vendor, awaiting acknowledgement;
 * Acknowledged = vendor accepted it and can work; Returned = vendor sent it back to the PIC.
 */
export type ReleaseState = 'Pending' | 'Released' | 'Acknowledged' | 'Returned'
/** Standard reasons a vendor can give when an activity is late. Shared by the pop-up and the PIC review. */
export const DELAY_REASON_CATEGORIES = [
  'Drawing or design change (ECN)',
  'MSIL input pending (approval, drawing, go-ahead)',
  'Tool or process not ready',
  'Material or sub-supplier (Tier-2) delay',
  'Capacity or manpower constraint',
  'Testing or lab delay',
  'Vendor internal delay',
  'Others'
] as const
/** The category that needs a written remark. */
export const DELAY_REASON_OTHERS = 'Others'
export type DelayReasonStatus = 'Submitted' | 'Accepted' | 'SentBack'
/**
 * The vendor’s reason for a delay on one activity of one part. Submitted by the vendor, then accepted by the PIC or
 * sent back with a comment. A send-back means the vendor must give a new reason (a new record); the latest record for
 * an entry decides where it stands.
 */
export interface DelayReason {
  id: string
  /** Entry id: `entry-<templateRowId>-<partNo>`. */
  entryId: string
  rowId: string
  partNo: string
  activityId: string
  category: string
  remark?: string
  /** The date the vendor now expects to finish. */
  revisedDate?: string
  by: string
  byRole: PersonaId
  at: string // ISO date-time
  /** Planned end date the activity was late against when the reason was given. */
  plannedEnd: string
  status: DelayReasonStatus
  decidedBy?: string
  decidedAt?: string
  decisionComment?: string
}
/**
 * Audit trail for a part-number event (manual creation or ECN transfer), surfaced in the Audit report.
 * Entry-level work history still lives on each ActivityEntry.history; this records part-identity changes.
 */
export interface PartEvent {
  id: string
  /**
   * 'Created' = a dummy/placeholder part was added; 'Transferred' = history moved from an old part to a new one;
   * 'Deleted' / 'Reactivated' = SAP or ENOVIA deleted the part or activated it again (see PartRecord.sourceDeleted).
   */
  kind: 'Created' | 'Transferred' | 'Deleted' | 'Reactivated'
  /** For Deleted / Reactivated: the system that reported it. */
  system?: 'SAP' | 'ENOVIA'
  partNo: string // the subject part (new part for a transfer, the created part for a creation)
  fromPartNo?: string // old part number, for a transfer
  /** Number of activity entries carried over, for a transfer. */
  entriesMoved?: number
  by: string // named person (PIC) or role
  byRole: PersonaId
  at: string // ISO date-time
  reason?: string
}

export interface FieldValue {
  value: any
  status: 'Approve' | 'Edit' | 'Send back' | 'Pending'
  comment?: string
  lastFetched?: string // ISO date-time
}

/**
 * A PIC assigned to a part by SIC/Admin, overriding the SAP value from `effectiveFrom` onwards.
 * The latest assignment in force on a date wins, so a later one replaces an earlier one from its own date forward.
 */
export interface PicAssignment {
  id: string
  partNo: string
  pic: string // person name
  effectiveFrom: string // YYYY-MM-DD
  reason?: string
  assignedBy: PersonaId
  assignedAt: string // ISO date-time
}

export interface HistoryLog {
  timestamp: string // ISO date-time
  persona: PersonaId | 'System'
  /** Named person behind a PIC action, stamped when it happened (the part's PIC on that date). */
  actorName?: string
  action: string // e.g., 'Submitted', 'Sent back', 'Approved', 'Edited field X'
  comment?: string
  /** What this save changed, line by line (engine/changeLog): shown in the History tab. */
  changes?: HistoryChange[]
}

/**
 * One line of a save in the History tab: a field or table cell changed (old → new), a row added or deleted (with what
 * it said), or a row decided / sent back. `kind` drives the History filter; `vendor` = the Vendor may see this line.
 */
export interface HistoryChange {
  label: string
  op: 'set' | 'added' | 'deleted'
  from?: string
  to?: string
  kind: 'change' | 'comment' | 'decision'
  vendor?: boolean
}

/** A vendor's location, used by manpower planning to group vendors a PIC can cover in one trip. */
export interface VendorInfo {
  vendorName: string
  /** City / industrial area the vendor sits in (e.g. "Manesar", "Pune"). */
  location: string
}

/** A planned or logged PIC visit to a vendor, used for manpower planning and opportunistic coverage. */
export interface VendorVisit {
  id: string
  pic: string // the visiting PIC (person name)
  vendorName: string
  date: string // YYYY-MM-DD
  purpose?: string
  status: 'Planned' | 'Done' | 'Cancelled'
  createdBy: PersonaId
  createdAt: string // ISO date-time
}

/** Status of an action / recommendation raised on an activity for a part. */
export type ActionStatus = 'Open' | 'In progress' | 'Done'

/** One version of an action's target date, kept so a changed timeline can be shown struck through. */
export interface ActionTargetVersion {
  targetDate: string // YYYY-MM-DD
  setBy: string
  setByRole: PersonaId
  at: string // ISO date-time
}

/** A log line in an action's own trail (raised, reassigned, status change, date change, comment). */
export interface ActionLog {
  at: string // ISO date-time
  by: string // named person or role
  byRole: PersonaId
  action: string
  comment?: string
}

/**
 * An action / recommendation on one activity entry (a part x activity). Typically raised by the PIC and
 * assigned to the vendor to carry out. Its `targetDate` is the monitored timeline; `targetHistory` keeps
 * superseded target dates for a strikethrough view. Lives on the ActivityEntry so it travels with transfers.
 */
export interface Action {
  id: string
  title: string
  description?: string
  /** Role the action is assigned to (usually 'Vendor'). */
  assignedTo: PersonaId
  /** Named assignee (e.g. the vendor name), if known. */
  assignedToName?: string
  /** Monitored due date. Absent = no timeline (shown grey). */
  targetDate?: string // YYYY-MM-DD
  targetHistory?: ActionTargetVersion[]
  status: ActionStatus
  createdBy: string
  createdByRole: PersonaId
  createdAt: string // ISO date-time
  completedAt?: string // ISO date-time, set when status becomes Done
  history: ActionLog[]
}

/** Status of a deviation as it moves through its approval chain. */
export type DeviationStatus = 'In progress' | 'Approved' | 'Rejected' | 'Sent back'

/** One step action in a deviation's approval trail. */
export interface DeviationLog {
  at: string // ISO date-time
  by: string // named person or role
  byRole: PersonaId
  action: string // e.g. 'Raised', 'Approved at PIC', 'Rejected at SIC', 'Sent back'
  comment?: string
}

/**
 * A deviation raised against one activity entry (a part x activity). It moves through an ordered chain of
 * approver roles (the activity's deviationFlow; prebuilt activities default to PIC → SIC → DPM). Each role in
 * turn approves (advances), rejects (ends), or sends back (returns to the first step). Lives on the
 * ActivityEntry so it travels with ECN transfers.
 */
export interface Deviation {
  id: string
  title: string
  description?: string
  /** Optional E-Doc reference and a target date for closure. */
  edocNumber?: string
  targetDate?: string // YYYY-MM-DD
  /** Snapshot of the approver role chain at raise time (e.g. ['PIC','SIC','DPM']). */
  flow: PersonaId[]
  /** Index into `flow` of the role whose decision is pending (while In progress). */
  currentStep: number
  status: DeviationStatus
  raisedBy: string
  raisedByRole: PersonaId
  raisedAt: string // ISO date-time
  decidedAt?: string // ISO date-time, set when Approved or Rejected
  history: DeviationLog[]
}

/** Marker on an entry: the PIC declared the activity not applicable to this part. */
export interface NotApplicableMark {
  reason?: string
  /** Named person who marked it (the part's PIC on that date), else the role. */
  by: string
  byRole: PersonaId
  at: string // ISO date-time
}

/**
 * One NG (no-go) round on an entry: the PIC marked a vendor submission as failed and (optionally) gave a target date
 * for the next submission. `round` is 1 for the first NG. `resolvedAt` is set once a later submission is approved.
 */
export interface NgRound {
  round: number
  reason: string
  by: PersonaId
  byName: string
  at: string // ISO date-time the submission was marked NG
  /** PIC's target date for the next (corrected) submission, if given. */
  targetDate?: string
  /** Set when a submission after this NG is approved — i.e. the round was cleared. */
  resolvedAt?: string
}

export interface ActivityEntry {
  /**
   * A new row the filler must fill started while the filler was still working (e.g. their own NG PPVT started the
   * Re-PPVT): their Submit then returns the form to them with this comment.
   */
  pendingSendBack?: string
  id: string // makeEntryId(templateRowId, partNo), e.g. 'entry-tpl-NP1-pp-1-PP-31100-M74LD0'
  templateRowId: string // TemplateRow.id (an activity can repeat under several milestones)
  activityId: string // denormalised: always equals the template row's activityId
  partNo: string
  values: Record<string, any>
  fieldMeta?: Record<string, FieldValue>
  /** C4: earlier values of notify-on-change fields, oldest first (the current value is in `values`). */
  fieldHistory?: Record<string, FieldChange[]>
  /** C6: review state of each field group, keyed by GroupReview.id. */
  groupReviews?: Record<string, GroupReviewState>
  validationState: ValidationState
  /** Present while the part is Not applicable for this template row. Reversing removes it (history keeps the trail). */
  notApplicable?: NotApplicableMark
  /**
   * Vendor-supplied planned timeline (only for activities with allowVendorPlannedTimeline). When set,
   * it overrides the template dates for tracking. `history` keeps superseded versions for the strikethrough view.
   */
  vendorTimeline?: VendorTimeline
  /**
   * Vendor Planning: the date the vendor commits to finish this activity for the part, against the system planned
   * window (MRD-based). Tracking still follows the planned window; the plan shows the vendor's commitment.
   */
  vendorPlan?: VendorPlan
  /**
   * Bundled part only (see domain/bundling): true = this part has its own data for the activity. Otherwise it follows
   * its main part's entry and this entry (if any) is ignored.
   */
  bundleOwn?: boolean
  /** Actions / recommendations raised on this activity for the part (often assigned to the vendor). */
  actions?: Action[]
  /** Deviations raised on this activity for the part, each moving through the activity's deviation flow. */
  deviations?: Deviation[]
  /**
   * NG (no-go) resubmission rounds, oldest first (only for activities with trackNgRounds). The PIC adds one when a
   * submission fails; the vendor then resubmits. The count of rounds is how many times the part was marked NG here.
   */
  ngRounds?: NgRound[]
  history: HistoryLog[]
  currentStepIndex: number
  updatedAt: string // ISO string
  updatedBy: PersonaId | 'System'
  /** Dashboard-only shell carrying fed (data-only) values; the part has no real form entry. Never stored. */
  feedOnly?: boolean
}

// Dashboards & Widgets
export type WidgetType =
  | 'kpi'
  | 'donut'
  | 'stackedBar'
  | 'barCategory'
  | 'trend'
  | 'table'
  | 'heatMap'
  | 'gauge'
  | 'chart' // general Admin-configured chart, see ChartProps

export interface Widget {
  id: string
  type: WidgetType
  title: string
  grid: {
    x: number
    y: number
    w: number
    h: number
  }
  props: Record<string, any>
}

/** How a general chart measures each group. 'average' / 'sum' need `measureField` (a number or percent field). */
export type MeasureId = 'count' | 'completionRate' | 'overdue' | 'awaitingValidation' | 'average' | 'sum'

/** How a general chart is drawn. Only the drawing changes; the data is the same. */
export type ChartDisplay = 'bar' | 'stackedBar' | 'donut' | 'table' | 'kpi'

/**
 * Props of a `chart` widget (the Admin's choices). `groupBy` / `splitBy` are dimension ids from the engine's
 * catalogue: a built-in ('status', 'ryg', 'model', 'department', 'vendor', 'section', 'milestone', 'type',
 * 'activity') or `field:<fieldKey>` of the dashboard's activity.
 */
export interface ChartProps {
  measure: MeasureId
  measureField?: string
  groupBy: string
  /** Splits each group into stacked parts; only for count-like measures. */
  splitBy?: string
  display: ChartDisplay
  /** Only the parts whose `dim` (a dimension id, as groupBy) is `value` (the group key) count in this chart. Absent = all. */
  where?: { dim: string; value: string }
}

export interface DashboardConfig {
  id: string
  activityId: string | 'overview'
  widgets: Widget[]
}

/** What a cross-activity widget plots for each compared activity (each activity×milestone is a series point). */
export type CrossPlot =
  | { kind: 'measure'; measure: 'completionRate' | 'count' | 'overdue' | 'awaitingValidation' | 'approved' }
  | { kind: 'status' } // stacked validation-state breakdown
  | { kind: 'ryg' } // stacked RYG breakdown
  | { kind: 'field'; fieldKey: string } // a shared activity field: categorical → stacked; numeric/percent → average

/** How a cross-activity widget is drawn. */
export type CrossDisplay = 'groupedBar' | 'stackedBar' | 'line' | 'table'

/** One comparison chart on a cross-activity dashboard. */
export interface CrossWidget {
  id: string
  title: string
  plot: CrossPlot
  display: CrossDisplay
}

/**
 * A user-built dashboard that compares several activities for ONE model or ONE part. It behaves like a
 * TEMPLATE: it fixes which activities to compare, whether the scope is a model or a part, and the charts;
 * the specific model/part is picked live from a dropdown on the dashboard and the charts re-populate.
 * Each compared activity (repeated per milestone it appears under) is a series. Persisted in the store.
 */
export interface CrossActivityDashboard {
  id: string
  name: string
  commonality: 'model' | 'part'
  /** Optional default model/part selected when the dashboard opens; the user can change it live. */
  defaultValue?: string
  activityIds: string[]
  widgets: CrossWidget[]
  createdBy: PersonaId
  createdAt: string // ISO date-time
}

export interface GlobalFilters {
  milestone: 'All' | string // MilestoneDef.id
  section: 'All' | string // Section.id
  model: 'All' | string
  vendor: 'All' | string
  type: 'All' | 'NewPart' | 'ECN'
  /**
   * The filters below are optional and set by a dashboard drill-down. Absent or 'All' = no filter.
   * `status`: 'NotStarted' | ValidationState | 'NA' (Not applicable). `ryg`: 'Green' | 'Yellow' | 'Red' | 'Grey' | 'NA'.
   */
  status?: 'All' | string
  ryg?: 'All' | string
  /** Leave out "Deviation pending" (deviations are MSIL-only; the vendor's views set this). */
  hideDeviations?: boolean
  department?: 'All' | string
  /** Part Intake attributes (PartRecord.attrs.part_category / fuel_type). */
  partCategory?: 'All' | string
  fuelType?: 'All' | string
  activityId?: 'All' | string
  /**
   * Activity fields at one value each (all must match), as the engine's field dimension reads them: the option
   * (`Available`), `Y`/`N`, a month (`2026-10`), a percent band (`<90%`), or `__none__` for empty.
   */
  fields?: { key: string; value: string }[]
  startDate?: string // YYYY-MM-DD
  endDate?: string // YYYY-MM-DD
}

/**
 * A document attached to one part's entry of an activity. Only the details live in the store; the file itself is
 * kept in the browser's IndexedDB (see store/docBlobs.ts), so uploads survive a reload without filling localStorage.
 */
export interface ActivityDocument {
  id: string
  /** makeEntryId(templateRowId, partNo) of the entry it belongs to. */
  entryId: string
  templateRowId: string
  activityId: string
  partNo: string
  name: string
  sizeBytes: number
  mimeType: string
  uploadedBy: PersonaId
  /** Named person: the vendor company for a Vendor, the part's PIC otherwise. */
  uploadedByName: string
  uploadedAt: string // ISO date-time
}

/**
 * A History Transfer request awaiting the SIC's decision. A PIC/Admin raises it; the SIC approves (the transfer then
 * runs) or rejects it. An SIC's own request is applied immediately and never appears here.
 */
export interface HistoryTransferRequest {
  id: string
  fromPartNo: string
  toPartNos: string[]
  /** Template row ids of the activities to transfer (empty = all of the source's). */
  templateRowIds: string[]
  keepSourceActive: boolean
  reason?: string
  requestedBy: PersonaId
  requestedByName: string
  requestedAt: string // ISO date-time
  status: 'Pending' | 'Approved' | 'Rejected'
  decidedBy?: string
  decidedAt?: string
  decisionComment?: string
}

/** One line of the audit log: who did what, when, on which part / activity. Append-only. */
export interface AuditEntry {
  id: string
  at: string // ISO date-time
  persona: PersonaId
  actorName: string
  /** e.g. 'Document uploaded', 'Document deleted', 'Document downloaded', 'Excel template downloaded', 'Excel upload staged' */
  action: string
  partNo?: string
  activityId?: string
  templateRowId?: string
  detail: string
}

// ── Dashboard maker (client, Dec 22): dashboards any user makes for their own reference, and MSIL's pages as editable ones ──

/** One filter of a dashboard maker tile, tab or custom column: the parts whose `dim` value is (or is not) one of `values`. */
export interface DashFilter {
  /** A dimension id (see engine/myDash: built-ins, `field:<key>`, `col:<id>`). */
  dim: string
  op: 'is' | 'isNot'
  /** Group keys of the dimension (as the value lists show them). */
  values: string[]
}

/** A custom column (a calculated column, as in Power BI): the first rule that matches gives the part its label. */
export interface DashColumn {
  id: string
  name: string
  rules: { when: DashFilter[]; label: string }[]
  else: string
}

/** Where a date of the planned-vs-actual comparison comes from. */
export type DashDate =
  | { kind: 'planned' }
  | { kind: 'approved' }
  | { kind: 'field'; key: string }
  /** The day the field was last set to this value (its change history). */
  | { kind: 'whenSet'; key: string; value: string }

export type DashVisual =
  | 'card' | 'cards' | 'gauge'
  | 'bar' | 'hbar' | 'stacked' | 'stacked100' | 'grouped'
  | 'line' | 'area' | 'pie' | 'donut' | 'funnel' | 'treemap' | 'radar'
  | 'table' | 'matrix' | 'plannedActual' | 'comparator'

/** count, % of the tile's rows, % of each group's rows that match `where`, or a number field's sum / average / min / max. */
export type DashMeasure = 'count' | 'percent' | 'pctWhere' | 'sum' | 'avg' | 'min' | 'max'

/**
 * What one row of a dashboard tile is (client, Dec 22): a part's activity (one part in one activity), a part (with every
 * activity's status and fields as its columns), or a deviation (raised anywhere, across activities).
 */
export type DashSource = 'partActivity' | 'part' | 'deviation'

/**
 * One number of a comparator line (client, Dec 22 — MSIL's "Comparator requirement"):
 *  - count:  the rows (a part's activity, or deviations) of the line's activity where the filters hold;
 *  - sum:    the sum over those rows of numbers — a number field key, `tbl:<table>` (its rows), `tbl:<table>:<col>` (a
 *            column's total) or `tbl:<table>:<col>=<v1>|<v2>` (its rows with those values); a leading "-" subtracts;
 *  - sample: MSIL's sample number from their prototype (for an activity the tracker does not have yet), summed over refs.
 */
export type KpiExpr =
  | { kind: 'count'; source?: DashSource; filters: DashFilter[] }
  | { kind: 'sum'; numbers: string[]; filters: DashFilter[] }
  | { kind: 'sample'; page: string; refs: { tab: string; label: string }[] }

/** One line of a comparator row: a value, "a / b", or a % (a ÷ b). */
export interface KpiLine { label?: string; num: KpiExpr; den?: KpiExpr; show: 'value' | 'ratio' | 'percent' }

/** One row of a comparator: an activity and the lines shown for it in each model's column. */
export interface KpiRow {
  id: string
  /** The heading it is listed under (e.g. "PP Trial"). */
  group: string
  label: string
  /** The tracker activity its counts and sums read (absent for sample-only rows). */
  activity?: string
  /** Only this trial / milestone of it (e.g. 'MPP'). */
  trial?: string
  /** The dashboard page clicking the activity opens (MSIL's page file). */
  page?: string
  lines: KpiLine[]
}

export interface DashTile {
  id: string
  tab: string
  title: string
  visual: DashVisual
  measure: DashMeasure
  /** The number for sum / average / min / max (a field key, or a part measure such as `num:readiness`). */
  field?: string
  /** pctWhere: the rows that count as "yes" (e.g. Status is Approved → readiness %). */
  where?: DashFilter[]
  /** What each row is, for this tile (absent = the dashboard's). */
  source?: DashSource
  /** comparator: its rows (activities) and their lines. */
  kpis?: KpiRow[]
  /** Group by (rows / axis / slices). Absent = one value for all parts. */
  rows?: string
  /** Split by (legend / columns). */
  cols?: string
  filters: DashFilter[]
  sort?: 'value' | 'name'
  /** Show only the top N groups. */
  top?: number
  /** Width in quarters of the page (1 – 4). */
  size: 1 | 2 | 3 | 4
  /** plannedActual: cumulative lines instead of monthly bars. */
  cumulative?: boolean
}

/** A column added to Part Intake from an Excel / CSV file (its values are kept on each part, PartRecord.attrs[key]). */
export interface IntakeColumn { key: string; label: string; fileName?: string; addedAt: string }

export interface MyDashboard {
  id: string
  name: string
  /** The role that made it ('MSIL' for MSIL's agreed pages). */
  owner: string
  /** Visible to everyone (else only to its owner). */
  shared: boolean
  /** What each row is (absent = a part's activity). Tiles may choose another. */
  source?: DashSource
  /** The activities it reads; empty = every activity (MSIL level). */
  activityIds: string[]
  /** Only this trial / milestone (e.g. 'PP'); absent = all. */
  trial?: string
  /** Filters shown at the top for the viewer (dimension ids). */
  slicers: string[]
  tabs: { id: string; name: string; filters: DashFilter[] }[]
  columns: DashColumn[]
  tiles: DashTile[]
  dates: { planned: DashDate; actual: DashDate }
  /** MSIL's page this one stands for (its original stays viewable). */
  basedOn?: string
  updatedAt: string
}

/** A named set of a table's columns (FieldDefinition.columnGroups), in the order shown. */
export interface ColumnGroup {
  label: string
  keys: string[]
  tone?: 'neutral' | 'vendor' | 'pic'
  /** Kept while the group is collapsed (absent = its first column shown). */
  summary?: string[]
  /** Never hidden, also when collapsed (e.g. the point number and observation). */
  pinned?: string[]
  /** The History column (the row's trail) belongs to this group. */
  history?: boolean
}
