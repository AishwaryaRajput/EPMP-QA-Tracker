/**
 * Every setting of an activity, in plain words (client, Dec 15: "everything of all activities configurable, also from
 * scratch in the Activity Builder").
 *
 * One entry per property of the configuration types (ActivityDefinition, FieldDefinition, TableColumn and what they
 * hold). The `Spec<T>` maps make the type check fail when a property is added to a type without an entry here, so the
 * Builder never falls behind the engine. `null` = not a setting (work state kept by the app, e.g. "inactive").
 *
 * The All settings panel (SettingsPanel) edits any setting from this list; `validateSetting` checks that a stored
 * configuration holds only settings the panel can show and edit (the rules tests run it on every shipped activity).
 */
import type {
  ActivityDefinition, FieldDefinition, TableColumn, RowReview, RowReviewStage, RowReviewRoute, ConditionalRule, FieldRule,
  NotifyOnChange, FieldOverride, ReasonRemarkConfig, PivotSummaryConfig, ValidationRule, ActivityParameter, GroupReview,
  GroupOnAccept, GroupRepeat, DeviationTrigger, ApprovalFlow, ApprovalStep, DerivedRows, FieldInsight
} from '../../../domain'
import { PERSONAS } from '../../../store/personaStore'

export type Kind =
  | { t: 'bool' } | { t: 'text' } | { t: 'longText' } | { t: 'number' }
  | { t: 'select'; options: string[]; labels?: Record<string, string> }
  | { t: 'multi'; options: string[] }
  /** A list of words, typed comma-separated. */
  | { t: 'texts' }
  | { t: 'role'; system?: boolean } | { t: 'roles'; system?: boolean }
  /** A field of the activity / several. */
  | { t: 'field' } | { t: 'fields' }
  /** A column of the table being edited / several. */
  | { t: 'column' } | { t: 'columns' }
  /** Any name a rule can read: a field, a column, "table.column". */
  | { t: 'key' }
  | { t: 'masterList' } | { t: 'activity' }
  /** A condition (AND / OR of comparisons on fields, row cells, today, MRD …). */
  | { t: 'condition' }
  /** "Column X of the same row is one of …". */
  | { t: 'colCondition' }
  /** IF / THEN calculation. */
  | { t: 'calc' }
  | { t: 'operand' }
  /** Word → value pairs (e.g. stored value → words shown). */
  | { t: 'map'; value: Kind }
  | { t: 'obj'; schema: SchemaId }
  | { t: 'objs'; schema: SchemaId }
  /** One of several shapes, told apart by `tag`. */
  | { t: 'union'; tag: string; variants: Record<string, SchemaId>; labels?: Record<string, string> }
  /** Shown and edited as text in JSON form (rare, structured values). */
  | { t: 'json' }

export type SchemaId =
  | 'activity' | 'field' | 'column' | 'rowReview' | 'stage' | 'route' | 'recordTo' | 'outsideView' | 'rowStatus' | 'nextRow' | 'carry' | 'copyRule'
  | 'syncRule' | 'hostPair' | 'dropNote' | 'hostLatest' | 'workspaceStep' | 'groupTitles' | 'hiddenFrom' | 'compare' | 'comparePair' | 'enteredByRule'
  | 'countRows' | 'sumRows' | 'pivotSummary' | 'fieldRule' | 'legacyRule' | 'notify' | 'override' | 'overrideNotify' | 'reasonRemark' | 'sapView'
  | 'sapAddTo' | 'sapMark' | 'tile' | 'pullFrom' | 'derivedSap' | 'derivedActivity' | 'derivedWhere' | 'derivedCount' | 'autoFillAuthor'
  | 'autoFillField' | 'insightResult' | 'insightNgCategory' | 'insightOnTime' | 'insightDeviation' | 'tag' | 'warn' | 'altLabel' | 'flow' | 'approvalStep'
  | 'sendBackWhen' | 'headline' | 'cascade' | 'cascadeStep' | 'fieldGrid' | 'fieldGridRow' | 'validationRule' | 'parameter' | 'groupReview' | 'groupOnAccept' | 'groupRepeat'
  | 'deviation' | 'raisedValues' | 'defaultWindow' | 'ryg' | 'rygDuration' | 'rygSingle' | 'rygQuality' | 'rygTable' | 'rygLimits' | 'dependency'

export interface PropSpec {
  key: string
  label: string
  help?: string
  kind: Kind
  /** Always present on its object (the type requires it): shown at once, filled with a default when the object is made. */
  req?: boolean
  /** Edited on another Builder screen (e.g. the fields list, the Timeline step): not offered in the panel. */
  elsewhere?: string
}
type Entry = Omit<PropSpec, 'key'> | null
/** One entry for every property of T (the type check fails when one is missing). */
type Spec<T> = { [K in keyof T]-?: Entry }

const ROLES = PERSONAS.map((p) => p.id as string)
const TONES = ['neutral', 'accent', 'success', 'warning', 'danger']
const b = (label: string, help?: string): Entry => ({ label, help, kind: { t: 'bool' } })
const tx = (label: string, help?: string, req?: boolean): Entry => ({ label, help, kind: { t: 'text' }, req })
const n = (label: string, help?: string, req?: boolean): Entry => ({ label, help, kind: { t: 'number' }, req })
const cond = (label: string, help?: string, req?: boolean): Entry => ({ label, help, kind: { t: 'condition' }, req })
const sel = (label: string, options: string[], help?: string, req?: boolean, labels?: Record<string, string>): Entry => ({ label, help, kind: { t: 'select', options, labels }, req })
const k = (kind: Kind, label: string, help?: string, req?: boolean): Entry => ({ label, help, kind, req })
const obj = (schema: SchemaId, label: string, help?: string, req?: boolean): Entry => ({ label, help, kind: { t: 'obj', schema }, req })
const objs = (schema: SchemaId, label: string, help?: string, req?: boolean): Entry => ({ label, help, kind: { t: 'objs', schema }, req })

type NextRow = NonNullable<FieldDefinition['nextRow']>
type Carry = NonNullable<NextRow['carry']>

const column: Spec<TableColumn> = {
  key: tx('Column key', 'The name rules use for this column (letters, digits, _).', true),
  label: tx('Column label', undefined, true),
  type: sel('Type', ['text', 'longText', 'number', 'date', 'dropdown', 'multiSelect', 'file'], undefined, true, { text: 'Text', longText: 'Long text', number: 'Number', date: 'Date', dropdown: 'Dropdown', multiSelect: 'Multi-select', file: 'File' }),
  options: k({ t: 'texts' }, 'Options'),
  optionsFrom: k({ t: 'masterList' }, 'Options from a master list'),
  enteredBy: k({ t: 'role', system: true }, 'Filled by', 'Absent = the table\'s role.'),
  ownerFrom: k({ t: 'column' }, 'Filled by the role named in column', 'E.g. the role that raised the point.'),
  autoFill: k({ t: 'union', tag: 'from', variants: { author: 'autoFillAuthor', field: 'autoFillField' }, labels: { author: 'The role adding the row', field: 'A field of the activity' } }, 'Filled by the system when a row is added'),
  calc: k({ t: 'calc' }, 'Calculated per row'),
  visibleTo: k({ t: 'roles', system: true }, 'Only these roles see it'),
  hiddenFromVendor: b('Never shown to the vendor'),
  visibleWhen: k({ t: 'colCondition' }, 'Visible only when (same row)'),
  showWhen: k({ t: 'colCondition' }, 'Shown only while column … is one of …', 'Hidden by the decision: its value is dropped when the decision is taken.'),
  showRule: cond('Shown on a row when'),
  required: b('Required on every row'),
  requiredWhen: k({ t: 'colCondition' }, 'Required while column … is one of …'),
  requiredRule: cond('Required on a row when'),
  mandatoryMode: sel('Mandatory mode', ['always', 'never', 'when']),
  requiredOnSubmit: b('Required only to send the form on', 'Owed by its own role; a draft save goes without it.'),
  lockRule: cond('Read-only on a row when'),
  lockMessage: tx('Message in a locked cell'),
  reopenWhen: cond('A submitted cell is editable again when'),
  fillAfterSubmit: b('Filled after the row was sent (e.g. Action status "Closed")'),
  fillAfterAccept: b('Filled only after the row was accepted'),
  openInEarlierRows: b('Stays editable on earlier rows'),
  finalOnSave: b('Final once its owner saves it'),
  clearWhenChanged: k({ t: 'columns' }, 'Cleared when any of these columns change'),
  clearWhen: cond('Cleared when'),
  stampDateWhen: cond('System writes today\'s date when', 'Kept from then on; cleared if the condition stops holding.'),
  stampFrom: k({ t: 'column' }, '…writing this column\'s value instead of today'),
  stampOnSubmitOf: k({ t: 'column' }, 'System writes the time when this column is sent'),
  keepEdit: b('A system value its owner may change (kept once changed)'),
  needsYouWhen: cond('Marked as owed by its owner when (even if filled)'),
  optionalAction: b('An action offered but never owed'),
  choiceButtons: b('Shown as one button per option'),
  shareCellWith: k({ t: 'column' }, 'Shown inside the cell of column'),
  group: tx('Header group', 'Adjacent columns with the same group share one header.'),
  altLabel: obj('altLabel', 'Other header on some rows'),
  // Client, Dec 29 (Part inspection): set in the activity's config, not in the builder.
  readAs: null,
  optionLabels: k({ t: 'map', value: { t: 'text' } }, 'Words shown for the options'),
  readLabels: k({ t: 'map', value: { t: 'text' } }, 'Words shown when read-only'),
  emptyText: tx('Shown while blank (read-only)'),
  chipTones: k({ t: 'map', value: { t: 'select', options: TONES } }, 'Shown as a coloured chip (colour per value)'),
  tags: objs('tag', 'Coloured tags above the cell'),
  warn: obj('warn', 'Red "!" with a message when'),
  halfWidth: b('Half width (form layout)'),
  startRow: b('Starts a new line (form layout)')
}

const field: Spec<FieldDefinition & { fetchedAttributeKey?: string }> = {
  key: tx('Field key', 'The name rules use for this field (letters, digits, _).', true),
  label: tx('Label', undefined, true),
  type: sel('Type', ['text', 'longText', 'number', 'percent', 'date', 'yesNo', 'dropdown', 'multiSelect', 'file', 'flag', 'button', 'derived', 'reasonRemark', 'table', 'pivotSummary', 'comparison'], undefined, true),
  options: k({ t: 'texts' }, 'Options'),
  optionsFrom: k({ t: 'masterList' }, 'Options from a master list'),
  source: sel('Source', ['manual', 'calculated', 'upload', 'dropdown', 'mapping', 'mail', 'enovia', 'sap', 'edoc', 'regapp'], undefined, true),
  fetchedAttributeKey: { label: 'Fetched attribute', kind: { t: 'text' }, elsewhere: 'Name / Attribute column' },
  autoFetch: b('Read from SAP / ENOVIA by itself as soon as the form opens'),
  enteredBy: k({ t: 'role', system: true }, 'Entered by', undefined, true),
  enteredByRule: obj('enteredByRule', 'Entered by, depending on a condition'),
  alsoEditableBy: k({ t: 'roles' }, 'Also editable by'),
  validatedBy: k({ t: 'role' }, 'Validated by'),
  mandatory: b('Mandatory'),
  requiredOnSubmit: b('Mandatory only to send the form on', 'A draft save goes without it.'),
  visibleToVendor: b('The vendor sees it'),
  hiddenFrom: obj('hiddenFrom', 'Hidden from roles (while …)'),
  dataOnly: b('Data only (never on a form)'),
  hiddenFromForm: b('Not shown on the form (a working value nobody types: see “Used by” on its row for what reads it)'),
  searchable: b('Found by the global search'),
  section: tx('Section / group'),
  rules: objs('fieldRule', 'Rules (show / hide / mandatory / read-only when …)'),
  conditionalRules: objs('legacyRule', 'Older one-condition rules'),
  calc: k({ t: 'calc' }, 'Calculated as (IF / THEN)'),
  countRows: obj('countRows', 'Count of table rows where a column is …'),
  sumRows: obj('sumRows', 'Total of a table column'),
  stampDateWhen: cond('System writes today\'s date when'),
  pullFrom: obj('pullFrom', 'Value from another activity'),
  override: obj('override', 'A role may override the calculated value'),
  notifyOnChange: obj('notify', 'Tell roles when it changes'),
  reasonRemark: obj('reasonRemark', 'Reason + remark settings'),
  lockOnceSubmitted: b('Locked once the form is submitted'),
  alwaysEditable: b('Editable by its role also after submit'),
  fromVendorPlan: sel('Filled from the vendor\'s approved plan', ['start', 'end']),
  sapView: obj('sapView', 'Link to SAP records'),
  edocFrom: k({ t: 'field' }, 'E-Doc number read from'),
  tile: obj('tile', 'Shown as a KPI tile'),
  showOnDashboard: b('On the dashboard'),
  kpiRole: sel('KPI role', ['status', 'date', 'count', 'percentage', 'category']),
  showInPartList: b('Column in the part list'),
  showInDrillList: b('Column in the drill-down list'),
  isDelayReason: b('Holds a delay reason (Lessons learnt)'),
  lateWhen: tx('Value that counts as late (Lessons learnt)'),
  insight: k({ t: 'union', tag: 'kind', variants: { result: 'insightResult', ngCategory: 'insightNgCategory', onTime: 'insightOnTime', deviation: 'insightDeviation' }, labels: { result: 'Inspection / audit result', ngCategory: 'NG category', onTime: 'On-time status', deviation: 'Deviation raised' } }, 'Counts in the vendor track record as'),
  // Tables
  columns: { label: 'Columns', kind: { t: 'objs', schema: 'column' }, elsewhere: 'Table columns' },
  derivedRows: k({ t: 'union', tag: 'from', variants: { sap: 'derivedSap', activity: 'derivedActivity', count: 'derivedCount' }, labels: { sap: 'Fetched from SAP', activity: 'Another activity\'s table', count: 'One row per count' } }, 'Rows come from'),
  rowNoun: tx('One row is called'),
  hideRowNumber: b('No serial-number column'),
  maxRows: n('At most rows'),
  minRows: n('Rows shown ready to fill'),
  addRowsBy: k({ t: 'roles' }, 'Only these roles add / remove rows'),
  logRows: b('Each row keeps a change history'),
  layout: sel('Layout', ['table', 'form'], undefined, false, { table: 'Grid', form: 'One card per row' }),
  rowReview: obj('rowReview', 'Each row reviewed (review steps)'),
  rowStatus: obj('rowStatus', 'Row status chip'),
  nextRow: obj('nextRow', "Rounds: every option (carrying open rows, the round row's dates …); switch rounds on with 'Runs in rounds'"),
  lockEarlierRows: b('Only the latest row can be edited'),
  earlierRowsOpenUntilDone: b('An earlier row stays editable until complete'),
  earlierRowsOpenWhile: cond('An earlier row stays editable while'),
  lockSubmittedCells: b('Sent cells stay as sent'),
  keepSubmittedOnSendBack: b('…also when the form is sent back'),
  groupRowsBy: k({ t: 'column' }, 'Rows grouped by column (e.g. round)'),
  pointsSummary: b('Points summary above the rounds'),
  workspaceSteps: objs('workspaceStep', 'Progress-bar steps'),
  showUnderGroupsOf: k({ t: 'field' }, 'Shown inside the groups of table'),
  showUnderGroupsOfElse: k({ t: 'field' }, '…else inside the groups of table'),
  groupOffset: n('Row n shown in group n + '),
  groupTitles: obj('groupTitles', 'Card titles of the rounds'),
  vendorSeesRowWhen: cond('The vendor sees a row when'),
  rowAppliesWhen: cond('A row belongs to its round when'),
  rowSkippedNote: tx('Note in a round without that row'),
  compareWith: k({ t: 'field' }, 'Compare with the row of table'),
  compare: obj('compare', 'Pairs shown side by side'),
  pivotSummary: obj('pivotSummary', 'Summary table settings'),
  addOwed: null,
  columnGroups: null
}

const rowReview: Spec<RowReview> = {
  stages: objs('stage', 'Review steps (in order)', 'Each row passes the steps one after the other.', true),
  sendEachRow: b('Each row is sent on its own when complete'),
  reviewerAddsRows: b('The reviewers add rows too (the filler completes them)'),
  mustChangeOnResend: k({ t: 'columns' }, 'A row sent back goes again only once one of these changed'),
  noteOnSubmit: b('Submit sends only the complete rows and says which stay with the filler'),
  compactStageColumns: b('A reviewer remark / date column shows only where a row uses it'),
  fillerEditsWhilePending: b('The filler keeps updating a row awaiting a decision'),
  approveWhenClosed: b('Every row closed approves the form', 'Off: the reviewer approves it.'),
  wholeSet: b('The whole set moves together from step to step'),
  outsideView: obj('outsideView', 'How outside roles see the reviewers'),
  acceptOnSubmit: b('Accepted on submit (the reviewer may still object)'),
  objectWhile: cond('The reviewer may object while'),
  reopenWhen: cond('An accepted row goes back to the filler when')
}
const stage: Spec<RowReviewStage> = {
  role: k({ t: 'role' }, 'Who decides', undefined, true),
  decisionColumn: k({ t: 'column' }, 'Decision column', undefined, true),
  acceptValue: tx('Accept value', 'The decision column\'s value that accepts.', true),
  rejectValue: tx('Reject value', undefined, true),
  columns: k({ t: 'columns' }, 'Other columns this step fills', undefined, true),
  commentColumn: k({ t: 'column' }, 'Comment column (sent back with the row)'),
  rejectTo: objs('route', 'Sent back to', undefined, true),
  routeColumn: k({ t: 'column' }, 'Column where the reviewer picks where it goes'),
  recordTo: obj('recordTo', 'Also write the decision into'),
  waitFor: k({ t: 'colCondition' }, 'Waits until column … is one of …'),
  decideAnytime: b('May be decided before that'),
  waitNote: tx('Shown while it waits'),
  reopenColumns: k({ t: 'columns' }, 'On reject only these filler columns go back'),
  clearOnReject: k({ t: 'columns' }, 'On reject these filler columns are cleared too'),
  keepColumns: k({ t: 'columns' }, 'Columns of this step kept when the row goes back'),
  closureReject: k({ t: 'json' }, 'A rejected closure goes back alone ({ when, clear, mark })')
}
const route: Spec<RowReviewRoute> = {
  label: tx('Button / choice', undefined, true),
  to: sel('Goes to', ['Close', ...ROLES], undefined, true, { Close: 'Closed (rejected)' })
}
const recordTo: Spec<NonNullable<RowReviewStage['recordTo']>> = {
  column: k({ t: 'column' }, 'Column', undefined, true),
  when: k({ t: 'colCondition' }, 'Only when column … is one of …'),
  dateColumn: k({ t: 'column' }, 'Also the day of the decision into')
}
const outsideView: Spec<NonNullable<RowReview['outsideView']>> = {
  roles: k({ t: 'roles' }, 'Roles', undefined, true),
  reviewersAs: tx('See every reviewer as', undefined, true)
}
const rowStatus: Spec<NonNullable<FieldDefinition['rowStatus']>> = {
  column: k({ t: 'column' }, 'Status column', undefined, true),
  tones: k({ t: 'map', value: { t: 'select', options: TONES } }, 'Colour per status'),
  onTime: tx('Status counted on time'),
  late: tx('Status counted late')
}
const nextRow: Spec<NextRow> = {
  when: cond('Start a new row when', undefined, true),
  sendBack: tx('…and send the form back with'),
  keepWhile: cond('A started empty row is withdrawn once this stops holding'),
  carry: obj('carry', 'Carry open items of another table into the next round')
}
const carry: Spec<Carry> = {
  table: k({ t: 'field' }, 'Items table', undefined, true),
  roundColumn: k({ t: 'key' }, 'Round column', undefined, true),
  when: cond('Item carried when'),
  keep: k({ t: 'texts' }, 'Columns copied', undefined, true),
  fromColumn: k({ t: 'key' }, 'Column holding the round it came from'),
  copy: objs('copyRule', 'Cells written into the copy'),
  join: b('Items ready later join that round'),
  hostTarget: obj('hostPair', 'Round row\'s column = latest of the items\''),
  sync: objs('syncRule', 'Kept up to date from the item'),
  dropWhenSourceLeaves: obj('dropNote', 'A copy goes again when its item no longer qualifies'),
  matchOn: k({ t: 'texts' }, 'Columns that identify an item across rounds'),
  hostLatest: obj('hostLatest', 'Round row\'s date = latest of its items\' (round done)'),
  hostLatestOf: objs('hostPair', 'More round-row cells = latest of the items\'')
}
const copyRule: Spec<NonNullable<Carry['copy']>[number]> = { to: k({ t: 'key' }, 'Into column', undefined, true), from: k({ t: 'texts' }, 'First filled of', undefined, true) }
const syncRule: Spec<NonNullable<Carry['sync']>[number]> = { to: k({ t: 'key' }, 'Copy\'s column', undefined, true), from: k({ t: 'key' }, 'Item\'s column', undefined, true) }
const hostPair: Spec<NonNullable<Carry['hostTarget']>> = { column: k({ t: 'key' }, 'Round row\'s column', undefined, true), from: k({ t: 'key' }, 'Items\' column', undefined, true) }
const dropNote: Spec<NonNullable<Carry['dropWhenSourceLeaves']>> = { note: tx('Note in the item\'s history', undefined, true) }
const hostLatest: Spec<NonNullable<Carry['hostLatest']>> = {
  column: k({ t: 'key' }, 'Round row\'s column', undefined, true),
  from: k({ t: 'key' }, 'Items\' column', undefined, true),
  when: cond('Items counted when', undefined, true),
  dateWhen: cond('Items whose date counts (default: as above)'),
  flag: k({ t: 'key' }, 'Column set to "Yes" once the round is done', undefined, true),
  asClosed: b('Follows each item at once (latest so far)')
}
const workspaceStep: Spec<NonNullable<FieldDefinition['workspaceSteps']>[number]> = { label: tx('Step', undefined, true), doneWhen: cond('Done when', undefined, true) }
const groupTitles: Spec<NonNullable<FieldDefinition['groupTitles']>> = { first: tx('Round 1', undefined, true), next: tx('Later rounds ({n} = number)', undefined, true) }
const hiddenFrom: Spec<NonNullable<FieldDefinition['hiddenFrom']>> = { roles: k({ t: 'roles' }, 'Roles', undefined, true), when: cond('While') }
const compare: Spec<NonNullable<FieldDefinition['compare']>> = { leftLabel: tx('Left heading', undefined, true), rightLabel: tx('Right heading', undefined, true), pairs: objs('comparePair', 'Pairs', undefined, true) }
const comparePair: Spec<NonNullable<FieldDefinition['compare']>['pairs'][number]> = { label: tx('Label', undefined, true), left: k({ t: 'field' }, 'Left field', undefined, true), right: k({ t: 'field' }, 'Right field', undefined, true) }
const enteredByRule: Spec<NonNullable<FieldDefinition['enteredByRule']>> = { when: cond('When', undefined, true), role: k({ t: 'role', system: true }, 'Entered by', undefined, true), otherwise: k({ t: 'role', system: true }, 'Otherwise') }
const countRows: Spec<NonNullable<FieldDefinition['countRows']>> = { tableField: k({ t: 'field' }, 'Table', undefined, true), column: k({ t: 'key' }, 'Column', undefined, true), equals: tx('Is', 'Blank = rows where it is blank.', true) }
const sumRows: Spec<NonNullable<FieldDefinition['sumRows']>> = { tableField: k({ t: 'field' }, 'Table', undefined, true), column: k({ t: 'key' }, 'Column', undefined, true) }
const pivotSummary: Spec<PivotSummaryConfig> = {
  sourceTableField: k({ t: 'field' }, 'Source table', undefined, true), categoryTableField: k({ t: 'field' }, 'Category table'), groupByColumn: k({ t: 'key' }, 'Rows by column', undefined, true),
  categoryColumn: k({ t: 'key' }, 'Category column'), pivotColumn: k({ t: 'key' }, 'Columns by', undefined, true), pivotValues: k({ t: 'texts' }, 'Column values', undefined, true),
  rejectedLabel: tx('Rejected label'), totalLabel: tx('Total label')
}
const fieldRule: Spec<FieldRule> = {
  action: sel('Then', ['show', 'hide', 'makeMandatory', 'makeOptional', 'makeReadOnly', 'makeEditable'], undefined, true, { show: 'Show', hide: 'Hide', makeMandatory: 'Make mandatory', makeOptional: 'Make optional', makeReadOnly: 'Make read-only', makeEditable: 'Make editable' }),
  when: cond('When', undefined, true),
  message: tx('Message (read-only)')
}
const legacyRule: Spec<ConditionalRule> = {
  dependsOn: k({ t: 'field' }, 'Field', undefined, true), operator: sel('Is', ['equals', 'notEquals', 'greaterThan', 'lessThan', 'contains'], undefined, true),
  value: k({ t: 'json' }, 'Value', undefined, true), action: sel('Then', ['show', 'hide', 'makeMandatory', 'makeOptional'], undefined, true)
}
const notify: Spec<NotifyOnChange> = { roles: k({ t: 'roles' }, 'Roles', undefined, true), requireReason: b('A reason is needed'), onEntry: b('Also on first entry'), reasonOnceSent: b('Reason only once the form was sent') }
const override: Spec<FieldOverride> = {
  role: k({ t: 'role' }, 'Role', undefined, true), when: cond('While'), options: k({ t: 'texts' }, 'Choices'), allowRemoveDeviation: b('May remove a deviation requirement'),
  fromValues: k({ t: 'texts' }, 'Only from system values'), sticky: b('Stays overridden'), notify: obj('overrideNotify', 'Tell roles'),
  releaseWhen: cond('Dropped again when'), systemLabel: tx('System value label'), label: tx('Role value label')
}
const overrideNotify: Spec<NonNullable<FieldOverride['notify']>> = { roles: k({ t: 'roles' }, 'Roles', undefined, true), includeFields: k({ t: 'fields' }, 'With the values of') }
const reasonRemark: Spec<ReasonRemarkConfig> = { listId: k({ t: 'masterList' }, 'Reasons from', undefined, true), remark: sel('Remark required', ['always', 'whenOthers', 'never'], undefined, true), reasonRequired: b('Reason required'), othersValue: tx('"Others" value') }
type Sap = NonNullable<FieldDefinition['sapView']>
const sapView: Spec<Sap> = {
  table: sel('SAP table', ['defect-report'], undefined, true), matchColumn: tx('Match column', undefined, true), matchPart: sel('…against the part\'s', ['partName', 'partNo'], undefined, true),
  dateColumn: tx('Newest first by'), limit: n('At most records'), idColumn: tx('Record id column'), addTo: obj('sapAddTo', 'Click a cell to add a row to'), mark: obj('sapMark', 'Tick per record')
}
const sapAddTo: Spec<NonNullable<Sap['addTo']>> = { table: k({ t: 'field' }, 'Table', undefined, true), column: k({ t: 'key' }, 'Column', undefined, true), fromColumns: k({ t: 'texts' }, 'From SAP columns', undefined, true), refColumn: k({ t: 'key' }, 'Reference column'), by: k({ t: 'role' }, 'By', undefined, true) }
const sapMark: Spec<NonNullable<Sap['mark']>> = { label: tx('Label', undefined, true), on: tx('Ticked', undefined, true), off: tx('Not ticked', undefined, true), by: k({ t: 'role' }, 'By', undefined, true) }
const tile: Spec<NonNullable<FieldDefinition['tile']>> = { secondary: k({ t: 'field' }, 'Shown small beside it'), suffix: tx('Suffix') }
const pullFrom: Spec<NonNullable<FieldDefinition['pullFrom']>> = { activityId: k({ t: 'activity' }, 'Activity', undefined, true), fieldKey: tx('Field key', undefined, true) }
const derivedSap: Spec<Extract<DerivedRows, { from: 'sap' }>> = { from: null }
const derivedActivity: Spec<Extract<DerivedRows, { from: 'activity' }>> = { from: null, activityId: k({ t: 'activity' }, 'Activity', undefined, true), fieldKey: tx('Its table key', undefined, true), where: obj('derivedWhere', 'Only rows where'), columns: k({ t: 'map', value: { t: 'text' } }, 'This column ← source column') }
const derivedWhere: Spec<NonNullable<Extract<DerivedRows, { from: 'activity' }>['where']>> = { column: tx('Column', undefined, true), equals: tx('Is', undefined, true) }
const derivedCount: Spec<Extract<DerivedRows, { from: 'count' }>> = { from: null, fieldKey: k({ t: 'field' }, 'Counted table', undefined, true), countColumn: k({ t: 'key' }, 'Count column', undefined, true), labelColumn: k({ t: 'key' }, 'Label column', undefined, true), targetLabelColumn: k({ t: 'column' }, 'Label into', undefined, true), rowsDeletable: b('Rows may be deleted') }
const autoFillAuthor: Spec<{ from: 'author' }> = { from: null }
const autoFillField: Spec<{ from: 'field'; key: string }> = { from: null, key: k({ t: 'field' }, 'Field', undefined, true) }
const insightResult: Spec<Extract<FieldInsight, { kind: 'result' }>> = { kind: null, ngValue: tx('NG value', undefined, true), group: sel('Counted as', ['inspection', 'audit'], undefined, false, { inspection: 'Inspection', audit: 'Audit' }) }
const insightNgCategory: Spec<Extract<FieldInsight, { kind: 'ngCategory' }>> = { kind: null, column: k({ t: 'column' }, 'Column') }
const insightOnTime: Spec<Extract<FieldInsight, { kind: 'onTime' }>> = { kind: null, onValue: tx('On-time value', undefined, true), missValue: tx('Missed value', undefined, true), pendingValue: tx('Not judged yet value') }
const insightDeviation: Spec<Extract<FieldInsight, { kind: 'deviation' }>> = {
  kind: null, raisedValue: tx('Value meaning a deviation was raised', undefined, true), statusFields: k({ t: 'fields' }, 'Approval status from (first with a value)'),
  approvedValue: tx('Approved value'), rejectedValue: tx('Rejected value')
}
const tag: Spec<NonNullable<TableColumn['tags']>[number]> = { label: tx('Tag', undefined, true), when: cond('When', undefined, true), tone: sel('Colour', ['danger', 'warning', 'accent']) }
const warn: Spec<NonNullable<TableColumn['warn']>> = { when: cond('When', undefined, true), message: tx('Message', undefined, true) }
const altLabel: Spec<NonNullable<TableColumn['altLabel']>> = { when: cond('On rows where', undefined, true), label: tx('Header', undefined, true), optionLabels: k({ t: 'map', value: { t: 'text' } }, 'Words shown there') }

const activity: Spec<ActivityDefinition> = {
  name: tx('Activity name', undefined, true),
  scope: sel('Scope', ['NewPart', 'ECN', 'Both'], undefined, true),
  ownerPersona: k({ t: 'role' }, 'Owner persona', undefined, true),
  description: k({ t: 'longText' }, 'Description'),
  flow: obj('flow', 'Approval flow', undefined, true),
  approveWhen: cond('Approve / close offered only when'),
  approveHint: tx('Told to the approver until then'),
  approveLabel: tx('Approve button wording (e.g. "Close activity")'),
  progressSteps: objs('workspaceStep', 'Progress Status: the activity\'s work stages ("Closed" is added)'),
  sendBackWhen: obj('sendBackWhen', 'A submitted form goes back to the vendor when'),
  lockWhen: cond('The whole form is read-only when'),
  deviation: obj('deviation', 'E-Doc deviation'),
  deviationFlow: k({ t: 'roles' }, 'Deviation approval chain'),
  headline: obj('headline', 'Status at the top of the page'),
  validationRules: objs('validationRule', 'Checks on save / submit'),
  parameters: objs('parameter', 'Numbers rules can use'),
  groupReviews: objs('groupReview', 'Field-group review loops'),
  cascade: obj('cascade', 'Cascading delay steps'),
  fieldGrid: objs('fieldGrid', 'Fields drawn as a table, one row per event', 'Each cell names a field; the field keeps its own rules.'),
  outsideView: obj('outsideView', 'How outside roles see the reviewers'),
  allowNotApplicable: b('The PIC may mark parts Not applicable'),
  showApplicability: b('Show the part\'s applicability at the top'),
  showSectionTitles: b('Section titles on the form'),
  delayPopup: b('Generic "Reason for delay" pop-up'),
  mrdAlertRoles: k({ t: 'roles' }, 'Alerted when they pick a date after MRD'),
  allowVendorPlannedTimeline: b('The vendor may set a planned timeline'),
  plannedDateBy: sel('Planned date defined by', ['Vendor', 'PIC']),
  followVendorPlan: b('Planned dates follow the vendor\'s approved plan'),
  canReferenceOtherActivities: b('Show the part\'s NG and exceptions from other activities'),
  formReport: b('Report tab (default on)'),
  pendencyBox: b('"Pending with" box (default on)'),
  defaultWindow: obj('defaultWindow', 'Planned window (days from MRD)'),
  ryg: { label: 'RYG logic', kind: { t: 'obj', schema: 'ryg' }, elsewhere: 'Timeline step' },
  dependsOn: { label: 'Depends on (finish-to-start)', kind: { t: 'objs', schema: 'dependency' }, elsewhere: 'Timeline step' },
  fields: { label: 'Fields', kind: { t: 'objs', schema: 'field' }, elsewhere: 'Fields step' },
  timelineTemplate: { label: 'Timeline template', kind: { t: 'json' }, elsewhere: 'Timeline step' },
  testScenarios: { label: 'Saved test cases', kind: { t: 'json' }, elsewhere: 'Live preview' },
  id: null, published: null, retired: null, inactive: null, draftId: null, archetypeId: null, wbsObjectId: null, defaultMilestoneId: null, mergeNotes: null,
  // Retired from the Builder (Dec 21): NG is decided point by point now; kept in the type for old saved data.
  trackNgRounds: null
}
const flow: Spec<ApprovalFlow> = { steps: objs('approvalStep', 'Steps', undefined, true) }
const approvalStep: Spec<ApprovalStep> = {
  stepIndex: n('Step number', undefined, true), role: k({ t: 'role' }, 'Actor', undefined, true), label: tx('Step label', undefined, true),
  allowedOutcomes: k({ t: 'multi', options: ['Submit', 'Approve', 'Edit', 'Send back'] }, 'Allowed outcomes', undefined, true), skipWhen: cond('Skipped when')
}
const sendBackWhen: Spec<NonNullable<ActivityDefinition['sendBackWhen']>> = { when: cond('When', undefined, true), comment: tx('Comment', undefined, true) }
const headline: Spec<NonNullable<ActivityDefinition['headline']>> = { field: k({ t: 'field' }, 'Status field', undefined, true), label: tx('Put before it'), bad: k({ t: 'texts' }, 'Red values'), good: k({ t: 'texts' }, 'Green values'), detailField: k({ t: 'field' }, 'Detail after a red status') }
const cascade: Spec<NonNullable<ActivityDefinition['cascade']>> = { steps: objs('cascadeStep', 'Steps in order', undefined, true), downstream: k({ t: 'texts' }, 'Downstream activity ids') }
const fieldGrid: Spec<NonNullable<ActivityDefinition['fieldGrid']>[number]> = {
  id: tx('Id', undefined, true), title: tx('Title'), columns: k({ t: 'texts' }, 'Column headings', undefined, true),
  rows: objs('fieldGridRow', 'Rows (events)', undefined, true)
}
const fieldGridRow: Spec<NonNullable<ActivityDefinition['fieldGrid']>[number]['rows'][number]> = {
  label: tx('Event', undefined, true), cells: k({ t: 'json' }, 'Cells: one field key per column (null = —)', undefined, true), note: tx('Note under the row')
}
const cascadeStep: Spec<NonNullable<ActivityDefinition['cascade']>['steps'][number]> = { label: tx('Step', undefined, true), planned: k({ t: 'field' }, 'Planned date', undefined, true), actual: k({ t: 'field' }, 'Actual date', undefined, true) }
const validationRule: Spec<ValidationRule> = {
  id: tx('Rule id', undefined, true), type: sel('Check', ['sum', 'notFuture', 'compare', 'requires'], undefined, false, { sum: 'Sums match', notFuture: 'Date not in the future', compare: 'Compare', requires: 'Needs another field first' }),
  scope: k({ t: 'json' }, 'Scope ("fields" or { "tableField": … })', undefined, true), left: k({ t: 'texts' }, 'Left (sum of)', undefined, true), op: sel('Must be', ['=', '<=', '>=', '<', '>'], undefined, true),
  right: k({ t: 'texts' }, 'Right (sum of)', undefined, true), field: k({ t: 'field' }, 'Field'), compareTo: k({ t: 'operand' }, 'Compared with'), requiresField: k({ t: 'field' }, 'Needs'),
  when: cond('Only while'), severity: sel('If not', ['block', 'warn'], undefined, false, { block: 'Block the save', warn: 'Warn only' }), message: tx('Message')
}
const parameter: Spec<ActivityParameter> = { key: tx('Key', undefined, true), label: tx('Label', undefined, true), value: n('Value', undefined, true) }
const groupReview: Spec<GroupReview> = {
  id: tx('Loop id', undefined, true), label: tx('Label', undefined, true), section: tx('Section of its fields', undefined, true), fillerRole: k({ t: 'role' }, 'Filled by', undefined, true),
  reviewerRole: k({ t: 'role' }, 'Reviewed by', undefined, true), opensWhen: cond('Opens when'), lockOnAccept: b('Read-only once accepted'), rejectCommentRequired: b('Reject needs a comment'),
  separateSubmit: b('Its own submit button'), submitLabel: tx('Submit button wording'), escalateAfter: n('Escalate after rejections'), escalateTo: k({ t: 'role' }, 'Escalate to'),
  partialFields: k({ t: 'fields' }, 'Stay editable after accept (partial review)'), onAccept: obj('groupOnAccept', 'On accept'), repeat: obj('groupRepeat', 'Run again when')
}
const groupOnAccept: Spec<GroupOnAccept> = { openGroupId: tx('Open loop'), showFields: k({ t: 'fields' }, 'Show fields'), reopenFields: k({ t: 'fields' }, 'Re-open fields'), clearFields: k({ t: 'fields' }, 'Clear fields') }
const groupRepeat: Spec<GroupRepeat> = { when: cond('When', undefined, true), clearFields: k({ t: 'fields' }, 'Also clear') }
const deviation: Spec<DeviationTrigger> = {
  when: cond('Needed when', undefined, true), title: tx('Title', undefined, true), message: k({ t: 'longText' }, 'Message', undefined, true), edocField: k({ t: 'field' }, 'E-Doc number field', undefined, true),
  statusField: k({ t: 'field' }, 'Status field'), enteredBy: k({ t: 'role' }, 'Typed by'), fetchStatus: b('Fetch the status from E-Doc'), approvalChain: b('Through the approval chain'),
  raisedField: k({ t: 'field' }, '"Deviation raised" field'), raisedValues: obj('raisedValues', 'Stored answers'), statusOptions: k({ t: 'texts' }, 'Status choices'),
  manualStatus: b('Status may be picked by hand'), popupOnly: b('Answers only in the pop-up')
}
const raisedValues: Spec<NonNullable<DeviationTrigger['raisedValues']>> = { yes: tx('Yes', undefined, true), no: tx('No', undefined, true), notApplicable: tx('Not applicable') }
const defaultWindow: Spec<NonNullable<ActivityDefinition['defaultWindow']>> = { startOffset: n('Start (days from MRD)', undefined, true), endOffset: n('End (days from MRD)', undefined, true) }

const DATE_SRC = 'Field keys, or "table.column" (latest date in the column), "@firstEntry" (first save / submit), "@closed" (the day the form was closed). The first with a date counts.'
const ryg: Spec<NonNullable<ActivityDefinition['ryg']>> = {
  duration: obj('rygDuration', 'Duration activity (actual start and end)'),
  singleDay: obj('rygSingle', 'Single-day activity (done within the planned window)'),
  quality: obj('rygQuality', 'Quality (NG points closed on time and before MRD)'),
  limits: obj('rygLimits', 'Percentages')
}
const rygDuration: Spec<NonNullable<NonNullable<ActivityDefinition['ryg']>['duration']>> = { actualStart: k({ t: 'texts' }, 'Actual start from', DATE_SRC, true), actualEnd: k({ t: 'texts' }, 'Actual end from', DATE_SRC, true) }
const rygSingle: Spec<NonNullable<NonNullable<ActivityDefinition['ryg']>['singleDay']>> = { done: k({ t: 'texts' }, 'Done date from', DATE_SRC, true) }
const rygQuality: Spec<NonNullable<NonNullable<ActivityDefinition['ryg']>['quality']>> = { tables: objs('rygTable', 'NG tables', undefined, true) }
const rygTable: Spec<NonNullable<NonNullable<ActivityDefinition['ryg']>['quality']>['tables'][number]> = {
  table: k({ t: 'field' }, 'NG points table', undefined, true),
  planned: k({ t: 'texts' }, 'Planned closure date columns', 'The latest over a point\'s rows counts (e.g. a revised timeline).', true),
  closedOn: k({ t: 'texts' }, 'Closed-on date columns', undefined, true)
}
const rygLimits: Spec<NonNullable<NonNullable<ActivityDefinition['ryg']>['limits']>> = {
  startYellowPct: n('Late start: Yellow above (% of planned duration)', 'Default 10'), startRedPct: n('Late start: Red above (%)', 'Default 20'),
  windowYellowPct: n('Window passed: Yellow above (%)', 'Default 70'), windowRedPct: n('Window passed: Red above (%)', 'Default 90')
}
const dependency: Spec<NonNullable<ActivityDefinition['dependsOn']>[number]> = {
  activityId: k({ t: 'activity' }, 'Predecessor activity', undefined, true),
  type: sel('Type', ['FS'], undefined, true, { FS: 'Finish to start' }),
  lagDays: n('Lag (days)', undefined, true),
  trials: k({ t: 'texts' }, 'For the trials', 'Milestone ids, e.g. PP, MPP, SOP. Blank = every trial.')
}

const SPECS = {
  ryg, rygDuration, rygSingle, rygQuality, rygTable, rygLimits, dependency,
  activity, field, column, rowReview, stage, route, recordTo, outsideView, rowStatus, nextRow, carry, copyRule, syncRule, hostPair, dropNote, hostLatest,
  workspaceStep, groupTitles, hiddenFrom, compare, comparePair, enteredByRule, countRows, sumRows, pivotSummary, fieldRule, legacyRule, notify, override,
  overrideNotify, reasonRemark, sapView, sapAddTo, sapMark, tile, pullFrom, derivedSap, derivedActivity, derivedWhere, derivedCount, autoFillAuthor,
  autoFillField, insightResult, insightNgCategory, insightOnTime, insightDeviation, tag, warn, altLabel, flow, approvalStep, sendBackWhen, headline, cascade, cascadeStep, fieldGrid, fieldGridRow,
  validationRule, parameter, groupReview, groupOnAccept, groupRepeat, deviation, raisedValues, defaultWindow
}
// Every schema has an entry (and only those): the type check fails otherwise.
const _allSchemas: Record<SchemaId, unknown> = SPECS
void _allSchemas

/** The settings of one kind of object, in the order above; `null` entries (work state) left out. */
export const SCHEMAS: Record<SchemaId, PropSpec[]> = Object.fromEntries(
  Object.entries(SPECS).map(([id, spec]) => [id, Object.entries(spec as Record<string, Entry>).filter((e): e is [string, Omit<PropSpec, 'key'>] => !!e[1]).map(([key, e]) => ({ key, ...e }))])
) as Record<SchemaId, PropSpec[]>
/** Keys of an object kept as they are (work state, or the tag of a union). */
export const STATE_KEYS: Record<SchemaId, string[]> = Object.fromEntries(
  Object.entries(SPECS).map(([id, spec]) => [id, Object.entries(spec as Record<string, Entry>).filter(([, e]) => !e).map(([key]) => key)])
) as Record<SchemaId, string[]>

const OPS = ['filled', 'blank', '=', '!=', '>', '<', '>=', '<=', 'contains', 'oneOf']
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)
const strs = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string')

export function validOperand(o: any, at: string): string[] {
  if (!isObj(o)) return [`${at}: not a value`]
  switch (o.kind) {
    case 'field': return typeof o.key === 'string' && (o.attr === undefined || ['value', 'isOverridden', 'overrideValue', 'systemValue'].includes(o.attr)) ? [] : [`${at}: field`]
    case 'const': return ['string', 'number', 'boolean'].includes(typeof o.value) ? [] : [`${at}: value`]
    case 'today': case 'mrd': case 'latestDate': case 'plannedStart': case 'plannedEnd': return []
    case 'part': return typeof o.attr === 'string' ? [] : [`${at}: part attribute`]
    case 'param': return typeof o.key === 'string' ? [] : [`${at}: setting`]
    case 'groupStatus': return typeof o.groupId === 'string' ? [] : [`${at}: loop`]
    case 'offset': return [...validOperand(o.base, `${at}.base`), ...(typeof o.days === 'number' || (isObj(o.days) && typeof o.days.param === 'string') ? [] : [`${at}: days`])]
    default: return [`${at}: unknown value kind ${o.kind}`]
  }
}
export function validCondition(c: any, at: string): string[] {
  if (!isObj(c)) return [`${at}: not a condition`]
  if ('items' in c) return (c.op === 'AND' || c.op === 'OR') && Array.isArray(c.items) ? c.items.flatMap((x: any, i: number) => validCondition(x, `${at}[${i}]`)) : [`${at}: group`]
  const extra = Object.keys(c).filter((x) => !['left', 'op', 'right', 'list', 'anyRowOf'].includes(x))
  return [
    ...validOperand(c.left, `${at}.left`),
    ...(OPS.includes(c.op) ? [] : [`${at}: operator ${c.op}`]),
    ...(c.right !== undefined ? validOperand(c.right, `${at}.right`) : []),
    ...(c.list !== undefined && !strs(c.list) ? [`${at}: list`] : []),
    ...(c.anyRowOf !== undefined && typeof c.anyRowOf !== 'string' ? [`${at}: any row of`] : []),
    ...extra.map((x) => `${at}: unknown "${x}"`)
  ]
}
export function validCalcValue(v: any, at: string): string[] {
  if (!isObj(v)) return [`${at}: not a value`]
  const dec = v.decimals === undefined || typeof v.decimals === 'number' ? [] : [`${at}: decimals`]
  switch (v.kind) {
    case 'const': return ['string', 'number', 'boolean'].includes(typeof v.value) ? [] : [`${at}: value`]
    case 'operand': return validOperand(v.operand, `${at}.operand`)
    case 'percent': return typeof v.part === 'string' && typeof v.total === 'string' ? dec : [`${at}: percent`]
    case 'blank': return []
    case 'math': return ['+', '-', '*', '/'].includes(v.op) ? [...validOperand(v.left, at), ...validOperand(v.right, at), ...dec] : [`${at}: maths`]
    case 'matchPct': return Array.isArray(v.pairs) && v.pairs.every((p: unknown) => strs(p) && (p as string[]).length === 2) ? dec : [`${at}: pairs`]
    case 'formula': return typeof v.expr === 'string' ? dec : [`${at}: formula`]
    case 'aggregate': return ['sum', 'count', 'countBy', 'max', 'last'].includes(v.fn) && Array.isArray(v.sources) && v.sources.every((s: any) => isObj(s) && typeof s.table === 'string' && (s.column === undefined || typeof s.column === 'string'))
      ? (v.where !== undefined ? validCondition(v.where, `${at}.where`) : []) : [`${at}: over rows`]
    default: return [`${at}: unknown kind ${v.kind}`]
  }
}
export function validCalc(c: any, at: string): string[] {
  if (!isObj(c) || !Array.isArray(c.rules)) return [`${at}: calculation`]
  return [...c.rules.flatMap((r: any, i: number) => [...validCondition(r?.when, `${at}.rules[${i}].when`), ...validCalcValue(r?.value, `${at}.rules[${i}].value`)]), ...(c.else !== undefined ? validCalcValue(c.else, `${at}.else`) : [])]
}

/** Problems with `value` as a setting of this kind ([] = the panel can show and edit it as it is). */
export function validateSetting(kind: Kind, value: unknown, at: string): string[] {
  if (value === undefined || value === null) return []
  switch (kind.t) {
    case 'bool': return typeof value === 'boolean' ? [] : [`${at}: yes / no`]
    case 'text': case 'longText': case 'field': case 'column': case 'key': case 'masterList': case 'activity': return typeof value === 'string' ? [] : [`${at}: text`]
    case 'number': return typeof value === 'number' ? [] : [`${at}: number`]
    case 'select': return typeof value === 'string' && kind.options.includes(value) ? [] : [`${at}: "${String(value)}" is not a choice`]
    case 'multi': return strs(value) && (value as string[]).every((x) => kind.options.includes(x)) ? [] : [`${at}: choices`]
    case 'texts': case 'fields': case 'columns': return strs(value) ? [] : [`${at}: list`]
    case 'role': return typeof value === 'string' && (ROLES.includes(value) || (!!kind.system && value === 'System')) ? [] : [`${at}: role "${String(value)}"`]
    case 'roles': return strs(value) && (value as string[]).every((x) => ROLES.includes(x) || (!!kind.system && x === 'System')) ? [] : [`${at}: roles`]
    case 'condition': return validCondition(value, at)
    case 'colCondition': return isObj(value) && typeof value.column === 'string' && strs(value.equals) && Object.keys(value).length === 2 ? [] : [`${at}: column condition`]
    case 'calc': return validCalc(value, at)
    case 'operand': return validOperand(value, at)
    case 'map': return isObj(value) ? Object.entries(value).flatMap(([x, v]) => validateSetting(kind.value, v, `${at}.${x}`)) : [`${at}: pairs`]
    case 'obj': return validateObject(kind.schema, value, at)
    case 'objs': return Array.isArray(value) ? value.flatMap((x, i) => validateObject(kind.schema, x, `${at}[${i}]`)) : [`${at}: list`]
    case 'union': {
      const tagv = isObj(value) ? value[kind.tag] : undefined
      const s = typeof tagv === 'string' ? kind.variants[tagv] : undefined
      return s ? validateObject(s as SchemaId, value, at) : [`${at}: unknown ${kind.tag} "${String(tagv)}"`]
    }
    case 'json': return []
  }
}
/** Problems with an object of this kind: settings without an entry above, values the panel cannot edit. */
export function validateObject(id: SchemaId, value: unknown, at: string): string[] {
  if (!isObj(value)) return [`${at}: not an object`]
  const props = SCHEMAS[id]
  const state = STATE_KEYS[id]
  return Object.entries(value).flatMap(([key, v]) => {
    if (state.includes(key)) return []
    const p = props.find((x) => x.key === key)
    if (!p) return [`${at}.${key}: no setting in the Builder for "${key}"`]
    return validateSetting(p.kind, v, `${at}.${key}`)
  })
}

/** A new value for a setting of this kind (what "Add setting" puts in first). */
export function defaultFor(kind: Kind): unknown {
  switch (kind.t) {
    case 'bool': return true
    case 'number': return 0
    case 'select': return kind.options[0]
    case 'multi': case 'texts': case 'fields': case 'columns': case 'roles': case 'objs': return []
    case 'role': return ROLES[0]
    case 'condition': return { op: 'AND', items: [] }
    case 'colCondition': return { column: '', equals: [] }
    case 'calc': return { rules: [], else: { kind: 'blank' } }
    case 'operand': return { kind: 'today' }
    case 'map': return {}
    case 'obj': return newObject(kind.schema)
    case 'union': { const [tagv, s] = Object.entries(kind.variants)[0]; return { ...(newObject(s as SchemaId) as object), [kind.tag]: tagv } }
    case 'json': return {}
    default: return ''
  }
}
/** A new object of this kind with its required settings filled with defaults. */
export function newObject(id: SchemaId): Record<string, unknown> {
  return Object.fromEntries(SCHEMAS[id].filter((p) => p.req).map((p) => [p.key, defaultFor(p.kind)]))
}
