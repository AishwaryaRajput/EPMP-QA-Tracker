/**
 * Which settings each Studio panel shows with its own controls. Every other setting of the same object is offered
 * under that panel's "More settings" (so every setting of the shared schema can be reached). The tests check that.
 */

/** Field settings with their own controls in the field panel (any field). */
export const FIELD_DEDICATED = [
  'key', 'label', 'type', 'options', 'optionsFrom', 'mandatory', 'enteredBy', 'section', 'source', 'calc', 'hiddenFromForm', 'rules',
  'enteredByRule', 'visibleToVendor', 'hiddenFrom', 'alsoEditableBy', 'lockOnceSubmitted', 'alwaysEditable', 'requiredOnSubmit', 'stampDateWhen',
  'autoFetch', 'searchable', 'showOnDashboard', 'kpiRole', 'showInPartList', 'showInDrillList', 'sapView'
]
/** Table settings with their own controls (tables only). */
export const TABLE_DEDICATED = [
  'columns', 'rowNoun', 'minRows', 'maxRows', 'logRows', 'lockSubmittedCells', 'keepSubmittedOnSendBack', 'lockEarlierRows', 'earlierRowsOpenUntilDone',
  'addRowsBy', 'groupRowsBy', 'rowReview', 'nextRow'
]
/** Round cards, summary, progress bar and row status (tables only). */
export const TABLE_DISPLAY = [
  'showUnderGroupsOf', 'showUnderGroupsOfElse', 'groupOffset', 'groupTitles', 'pointsSummary', 'workspaceSteps', 'rowStatus', 'layout', 'hideRowNumber',
  'compareWith', 'vendorSeesRowWhen', 'rowAppliesWhen', 'rowSkippedNote', 'earlierRowsOpenWhile'
]
export const TABLE_DISPLAY_LABELS: Record<string, string> = {
  showUnderGroupsOf: 'Shown inside the round cards of', showUnderGroupsOfElse: '…or, when that table is not on the form, inside the cards of', groupOffset: 'Row n is shown in round n +',
  groupTitles: 'Round card titles', pointsSummary: 'Points summary above the rounds', workspaceSteps: 'Progress bar steps (points view)', rowStatus: 'Row status chip',
  layout: 'Rows shown as', hideRowNumber: 'No row number column', compareWith: 'Reviewer can compare with the row of', vendorSeesRowWhen: 'In a round card, the Vendor sees a row when',
  rowAppliesWhen: 'A row is part of its round when', rowSkippedNote: 'Note in a round without that row', earlierRowsOpenWhile: 'An earlier row also stays open while'
}

/** Column settings with their own controls. */
export const COLUMN_DEDICATED = [
  'key', 'label', 'type', 'options', 'group', 'choiceButtons', 'autoFill', 'calc', 'stampDateWhen', 'stampFrom', 'ownerFrom', 'enteredBy', 'lockRule', 'lockMessage',
  'fillAfterSubmit', 'openInEarlierRows', 'finalOnSave', 'reopenWhen', 'clearWhenChanged', 'hiddenFromVendor', 'visibleTo', 'showRule', 'showWhen', 'required',
  'requiredRule', 'requiredWhen', 'requiredOnSubmit'
]
/** How a column looks. */
export const COLUMN_LOOK = ['altLabel', 'optionLabels', 'readLabels', 'emptyText', 'chipTones', 'tags', 'warn', 'shareCellWith', 'halfWidth', 'startRow', 'optionalAction', 'needsYouWhen']
export const COLUMN_LOOK_LABELS: Record<string, string> = {
  altLabel: 'Another header on some rows', optionLabels: 'Words shown for the choices', readLabels: 'Words shown when read-only', emptyText: 'Shown while empty',
  chipTones: 'Shown as a coloured chip', tags: 'Tags above the cell', warn: 'Warning mark when', shareCellWith: 'Shown inside the cell of', halfWidth: 'Half width (card layout)',
  startRow: 'Starts a new line (card layout)', optionalAction: 'Offered, never owed', needsYouWhen: 'Marked as owed by its owner when'
}

/** Review step settings shown first (the rest are under "More"). */
export const STAGE_FIRST = ['role', 'decisionColumn', 'acceptValue', 'rejectValue', 'columns', 'commentColumn', 'rejectTo', 'routeColumn', 'recordTo', 'waitFor', 'decideAnytime', 'waitNote']
export const STAGE_LABELS: Record<string, string> = {
  role: 'Who decides', decisionColumn: 'Decision column', columns: 'Other columns this reviewer fills', commentColumn: 'Remark sent back with the row', rejectTo: 'Where a rejected row goes',
  routeColumn: 'Reviewer picks where it goes, in column', recordTo: 'Where the decision is also recorded', waitFor: 'Waits for the filler until', decideAnytime: '…but may decide before that',
  waitNote: 'Shown to the reviewer while it waits', reopenColumns: 'On reject, only these cells go back', clearOnReject: 'On reject, also empty', keepColumns: 'Kept when the row goes back',
  closureReject: 'A rejected closure goes back alone'
}
export const ROWREVIEW_DEDICATED = ['stages', 'sendEachRow', 'reviewerAddsRows', 'approveWhenClosed', 'mustChangeOnResend']
export const ROWREVIEW_LABELS: Record<string, string> = {
  fillerEditsWhilePending: 'The filler may keep editing a row while it waits', wholeSet: 'All rows move from reviewer to reviewer together', outsideView: 'How outside roles see the reviewers',
  acceptOnSubmit: 'Accepted on submit (the reviewer may still object)', objectWhile: 'The reviewer may object while', reopenWhen: 'An accepted row goes back to the filler when'
}

/** Rounds (the table's "start a new round" setting and what is carried). */
export const NEXTROW_LABELS: Record<string, string> = { sendBack: 'Message when the form goes back for the new round', keepWhile: 'A new round nobody has started is withdrawn once this stops holding' }
export const CARRY_LABELS: Record<string, string> = {
  roundColumn: 'Round column of the points', when: 'Points carried (still open) when', keep: 'Cells copied into the next round', fromColumn: 'Column saying which round a copy came from',
  copy: 'Cells written into each copy', join: 'Points that become ready later join the round already open', hostTarget: 'Round target date = latest of its points’',
  sync: 'Copies kept up to date from the original point', dropWhenSourceLeaves: 'A copy goes again when its original no longer qualifies', matchOn: 'Cells that identify a point across rounds',
  hostLatest: 'Round date = latest of its points’ (round done)', hostLatestOf: 'More round dates from its points'
}

/** Activity settings in the Status & tracking sections (the rest are under "Other activity settings"). */
export const TRACKING_KEYS = {
  headline: ['headline'],
  progress: ['progressSteps'],
  deviation: ['deviationFlow', 'deviation'],
  visibility: ['outsideView', 'delayPopup', 'mrdAlertRoles', 'canReferenceOtherActivities', 'showApplicability', 'formReport', 'pendencyBox'],
  planning: ['defaultWindow', 'followVendorPlan', 'allowVendorPlannedTimeline', 'plannedDateBy', 'cascade']
}
/** Activity settings edited on other Studio tabs. */
export const ACTIVITY_ELSEWHERE = ['name', 'scope', 'description', 'fields', 'flow', 'sendBackWhen', 'approveWhen', 'approveHint', 'approveLabel', 'lockWhen', 'allowNotApplicable', 'showSectionTitles', 'testScenarios', 'studio', 'ryg', 'dependsOn', 'timelineTemplate', 'defaultMilestoneId']
