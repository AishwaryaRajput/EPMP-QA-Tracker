/**
 * Hand-configured PP activities from "epmp-activity-fields-export.json" (`purposeBuilt`: PP01–PP05, PP10, PP11).
 * The other PP activities come from the JSON catalogue via ./ppCatalogueFields.ts (generated).
 *
 * Mapping from the JSON: control dropdown → dropdown/yesNo, readonly → System-entered (calculated / SAP /
 * ENOVIA), editableBy Vendor|PIC → `by`, visibleWhen → `rules` (hide when the controlling value is not met),
 * repeating groups → `table` fields.
 */
import type { ActivityDefinition, ConditionNode, FieldDefinition, TestScenario, CalcSpec, ConditionalRule, DerivedRows, FieldOverride, FieldRule, NotifyOnChange, ReasonRemarkConfig, ActivityParameter, GroupReview, DeviationTrigger, PivotSummaryConfig, RowReview, ValidationRule, FieldSource, FieldType, TableColumn, TimelineTemplateEntry } from '../domain'
import type { PersonaId } from '../store/personaStore'
import { MPP1_CONFIG, PP9_CONFIG, CARRIED_ROW, CLOSURE_DECISION, PLAN_DECISION, liveCopy, livePoints, pointDecisionCol, unsettledRow } from './ppRuleConfig'
import { EPMP_ACTIVITIES } from './epmpFields'
import { AND, MRD, OFFSET, OR, TODAY, anyRow, blank, eq, filled, ge, gt, le, lt, F, K, ne, val } from '../domain/ruleDsl'

export interface PpFieldSpec {
  k: string
  l: string
  t?: FieldType
  o?: string[]
  cols?: TableColumn[]
  derived?: DerivedRows
  /** Each row of this table is decided by a chain of reviewers (see FieldDefinition.rowReview). */
  rowReview?: RowReview
  /** What one row is called in banners and empty states (e.g. "point"). */
  rowNoun?: string
  hideRowNumber?: boolean
  /** Table: at most this many rows (1 = a single row, ready to fill). */
  maxRows?: number
  /** Table: rows shown ready to type into (FieldDefinition.minRows). */
  minRows?: number
  pivotSummary?: PivotSummaryConfig
  by?: PersonaId | 'System'
  src?: FieldSource
  val?: boolean
  req?: boolean
  dash?: boolean
  list?: boolean
  /** Data-only: system-fed per part for dashboards, never on a form. */
  dataOnly?: boolean
  /** Calculated count of rows of a table of this activity (see FieldDefinition.countRows). */
  countRows?: { tableField: string; column: string; equals: string }
  /** Calculated total of a number column of a table of this activity (see FieldDefinition.sumRows). */
  sumRows?: { tableField: string; column: string }
  rules?: ConditionalRule[]
  /** C1 condition rules. */
  frules?: FieldRule[]
  /** C2 calculated value table. */
  calc?: CalcSpec
  notify?: NotifyOnChange
  override?: FieldOverride
  reasonRemark?: ReasonRemarkConfig
  section?: string
  alsoBy?: PersonaId[]
  optionsFrom?: string
  alwaysEditable?: boolean
  /** Client #242: filled from the vendor's approved plan (FieldDefinition.fromVendorPlan). */
  fromPlan?: 'start' | 'end'
  edocFrom?: string
  /** Table: start a new row when … (FieldDefinition.nextRow). */
  nextRow?: FieldDefinition['nextRow']
  rowStatus?: FieldDefinition['rowStatus']
  earlierRowsOpenUntilDone?: FieldDefinition['earlierRowsOpenUntilDone']
  /** Table: only the latest row can be edited. */
  lockEarlierRows?: boolean
  lockSubmittedCells?: boolean
  keepSubmittedOnSendBack?: boolean
  lockOnceSubmitted?: boolean
  /** Mandatory only to send the form on (FieldDefinition.requiredOnSubmit). */
  requiredOnSubmit?: boolean
  /** Table: rows under a heading per value of this column (FieldDefinition.groupRowsBy). */
  groupRowsBy?: string
  /** Table: its columns in collapsible named groups, round 1 and later rounds (FieldDefinition.columnGroups). */
  columnGroups?: FieldDefinition['columnGroups']
  /** Table: the read-only points summary above its rounds (FieldDefinition.pointsSummary). */
  pointsSummary?: boolean
  /** Table: the case's steps for the point-by-point view's progress bar (FieldDefinition.workspaceSteps). */
  workspaceSteps?: { label: string; doneWhen: ConditionNode }[]
  /** Table: rows shown inside the groups of that table (FieldDefinition.showUnderGroupsOf / groupOffset). */
  showUnderGroupsOf?: string
  groupOffset?: number
  /** Table whose rows are rounds: card titles (FieldDefinition.groupTitles). */
  groupTitles?: { first: string; next: string }
  /** Table shown inside another's rounds: the "Vendor | own values" switch (FieldDefinition.compareWith). */
  compareWith?: string
  /** Vendor can see this field (read-only) even though they do not enter it. */
  vendor?: boolean
  /** Planned / hidden from form (FieldDefinition.hiddenFromForm). */
  hidden?: boolean
  /** Fetched from its source when the form opens (FieldDefinition.autoFetch). */
  autoFetch?: boolean
  /** Findable with the header search (FieldDefinition.searchable). */
  search?: boolean
  /** Table: a history per row (FieldDefinition.logRows). */
  logRows?: boolean
  /** Table: 'form' = each row as a card of labelled fields (FieldDefinition.layout). */
  layout?: 'table' | 'form'
  /** Hidden from roles while a condition holds (FieldDefinition.hiddenFrom). */
  hiddenFrom?: FieldDefinition['hiddenFrom']
  /** Table: only these roles add rows (FieldDefinition.addRowsBy). */
  addRowsBy?: FieldDefinition['addRowsBy']
  /** Comparison field (FieldDefinition.compare). */
  compare?: FieldDefinition['compare']
  sapView?: FieldDefinition['sapView']
}

export interface PpActivityConfig {
  /** Display name, replacing the one from the EPMP field sheet. */
  name?: string
  /** Replace the activity's whole field list. */
  fields?: PpFieldSpec[]
  /** Sum-matching validation rules. */
  validationRules?: ValidationRule[]
  /** Cascading delay steps and downstream activities (ActivityDefinition.cascade). */
  cascade?: ActivityDefinition['cascade']
  /** How its RYG is worked out (ActivityDefinition.ryg). */
  ryg?: ActivityDefinition['ryg']
  /** Finish-to-start dependencies (ActivityDefinition.dependsOn). */
  dependsOn?: ActivityDefinition['dependsOn']
  /** Fields drawn as one table, one row per event (ActivityDefinition.fieldGrid). */
  fieldGrid?: ActivityDefinition['fieldGrid']
  /** The status shown at the top of the page (ActivityDefinition.headline). */
  headline?: ActivityDefinition['headline']
  /** Client #242: planned dates follow the vendor's approved plan (ActivityDefinition.followVendorPlan). Absent = on. */
  followVendorPlan?: boolean
  /** Allow the vendor to give a planned timeline for the activity. */
  vendorTimeline?: boolean
  /** PIC can mark a submission NG; resubmission rounds are tracked. */
  trackNgRounds?: boolean
  /** Show this part's NG / exceptions from other activities. */
  canReferenceOtherActivities?: boolean
  /** Sub-type-based timeline template (dates from the sub-type MRD per technical category). */
  timelineTemplate?: TimelineTemplateEntry[]
  parameters?: ActivityParameter[]
  groupReviews?: GroupReview[]
  deviation?: DeviationTrigger
  /** Send a submitted form back to the vendor when … (ActivityDefinition.sendBackWhen). */
  sendBackWhen?: { when: ConditionNode; comment: string }
  /** Approve only while … (ActivityDefinition.approveWhen). */
  approveWhen?: ConditionNode
  approveHint?: string
  /** ActivityDefinition.approveLabel (e.g. "Close activity"). */
  approveLabel?: string
  testScenarios?: TestScenario[]
  /** false = the generic "Reason for delay" pop-up is off (the activity has its own delay-reason field). */
  delayPopup?: boolean
  /** Applicability comes from the Applicability screen and is shown on the form (no applicability field). */
  showApplicability?: boolean
  /** The whole form is read-only once this holds (ActivityDefinition.lockWhen). */
  lockWhen?: ConditionNode
  /** The activity's approval flow (default: Vendor → PIC when the vendor fills a field, else PIC alone). */
  flow?: import('../domain').ApprovalFlow
}

/** Hide the field unless `key` equals `value` (several of these combine as AND). */
const onlyWhen = (key: string, value: string): ConditionalRule => ({
  dependsOn: key,
  operator: 'notEquals',
  value,
  action: 'hide'
})

// ── PP01 · Parts drawing confirmation in IBOM (PIC edits everything; Vendor read-only) ──────────────
const YES = onlyWhen('drawing_applicability', 'Y')
const PP1: PpFieldSpec[] = [
  { k: 'drawing_applicability', l: 'Drawing applicability', t: 'yesNo', by: 'PIC', req: true },
  { k: 'spec_drawing_availability', l: 'Spec drawing availability', t: 'dropdown', o: ['Available', 'Not Available'], by: 'PIC', src: 'mapping', req: true, dash: true, list: true, rules: [YES] },
  { k: 'final_drawing_availability', l: 'Final drawing availability', t: 'dropdown', o: ['Available', 'Not Available'], by: 'PIC', src: 'mapping', req: true, rules: [YES] },
  { k: 'part_classification', l: 'Part classification', t: 'dropdown', o: ['MSIL', 'Proprietary'], by: 'PIC', src: 'mapping', req: true, dash: true, list: true, rules: [YES] },
  { k: 'monitoring_required_reason', l: 'Monitoring required reason', t: 'dropdown', o: ['New Part', 'ECN Part'], by: 'PIC', src: 'sap', rules: [YES] },
  { k: 'target_date_msil_drawing', l: 'Target date – MSIL drawing', t: 'date', by: 'System', src: 'calculated', rules: [YES, onlyWhen('part_classification', 'MSIL')] },
  { k: 'target_date_proprietary_part', l: 'Target date – Proprietary part', t: 'date', by: 'System', src: 'enovia', rules: [YES, onlyWhen('part_classification', 'Proprietary')] }
]

// ── PP02 · Spec meeting confirmation (system feeds; the PIC enters only the planned finish date) ──────────────────
// Tech meeting status and Process meeting status come from ENOVIA. They decide the applicability, a status rather
// than a field of its own: both N → Not applicable, both blank → Data update pending, either Y → Applicable. The other
// fields show only while it is Applicable. One "Spec meeting status": the ENOVIA status when the part has one, else
// the SAP status, else "Data Pending Updating". All of it is a C2 calculation table plus C1 show rules (no code).
const ENOVIA_SPEC = 'enovia_spec_meeting_status'
const SAP_SPEC = 'sap_spec_meeting_status'
const fieldValue = (key: string) => ({ kind: 'operand' as const, operand: { kind: 'field' as const, key } })
const SPEC_APPLICABLE = eq(F('spec_meeting_applicability'), K('Applicable'))
const showWhen = (when: ReturnType<typeof AND> | ReturnType<typeof eq>): FieldRule[] => [{ when, action: 'show' }]
const PP2: PpFieldSpec[] = [
  { k: 'tech_meeting_status', l: 'Tech meeting status', t: 'yesNo', by: 'System', src: 'enovia', dash: true, list: true },
  { k: 'process_meeting', l: 'Process meeting status', t: 'yesNo', by: 'System', src: 'enovia', dash: true },
  {
    k: 'spec_meeting_applicability', l: 'Spec meeting applicability', t: 'dropdown', o: ['Applicable', 'Not applicable', 'Data update pending'],
    by: 'System', src: 'calculated', dash: true, list: true,
    calc: {
      rules: [
        { when: OR(eq(F('tech_meeting_status'), K('Y')), eq(F('process_meeting'), K('Y'))), value: val('Applicable') },
        { when: AND(eq(F('tech_meeting_status'), K('N')), eq(F('process_meeting'), K('N'))), value: val('Not applicable') }
      ],
      // Both blank, or one N with the other still blank: the data is not complete yet.
      else: val('Data update pending')
    }
  },
  {
    k: 'spec_meeting_status', l: 'Spec meeting status', t: 'dropdown',
    o: ['Not Initiated', 'Initiated', 'Pending', 'Pending For Approval', 'Approved', 'Data Pending Updating'],
    by: 'System', src: 'calculated', dash: true, list: true, frules: showWhen(SPEC_APPLICABLE),
    calc: { rules: [{ when: filled(F(ENOVIA_SPEC)), value: fieldValue(ENOVIA_SPEC) }, { when: filled(F(SAP_SPEC)), value: fieldValue(SAP_SPEC) }], else: { kind: 'const', value: 'Data Pending Updating' } }
  },
  // Data-only: the two system feeds behind the Spec meeting status above (blank = the part is not in that system).
  { k: SAP_SPEC, l: 'SAP spec meeting status', t: 'dropdown', o: ['Not Initiated', 'Initiated', 'Pending For Approval', 'Approved'], by: 'System', src: 'sap', dash: true, dataOnly: true },
  { k: ENOVIA_SPEC, l: 'Enovia spec meeting status', t: 'dropdown', o: ['Initiated', 'Pending', 'Approved'], by: 'System', src: 'enovia', dash: true, dataOnly: true },
  { k: 'planned_start_date', l: 'Planned start date', t: 'date', by: 'System', src: 'enovia', frules: showWhen(SPEC_APPLICABLE) },
  // MSIL PIC gives the target date to the vendor.
  { k: 'planned_finish_date', l: 'Planned finish date', t: 'date', by: 'PIC', fromPlan: 'end', frules: [...showWhen(SPEC_APPLICABLE), { when: SPEC_APPLICABLE, action: 'makeMandatory' }] },
  { k: 'actual_start_date', l: 'Actual start date', t: 'date', by: 'System', src: 'sap', frules: showWhen(SPEC_APPLICABLE) },
  { k: 'sap_actual_end_date', l: 'SAP actual end date', t: 'date', by: 'System', src: 'sap', frules: showWhen(SPEC_APPLICABLE) },
  { k: 'enovia_actual_end_date', l: 'Enovia actual end date', t: 'date', by: 'System', src: 'enovia', frules: showWhen(SPEC_APPLICABLE) },
  // Data-only: calculated from SAP for the dashboards; not on the input form.
  { k: 'spec_meeting_timeliness', l: 'Spec meeting timeliness (from SAP)', t: 'dropdown', o: ['On time', 'Delayed'], by: 'System', src: 'sap', dash: true, dataOnly: true }
]

// ── PP03 · SOR sharing (Vendor submits; every disagreed point is then decided by PIC → SIC → DPM) ──
// Each category's Disagree count generates that many point rows, so every disagreed point is captured separately.
// The review is configuration, not code: columns carry visibility / mandatory rules and `rowReview` lists the stages.
const SOR_CLASSIFICATIONS = ['Alt Control', 'Not Feasible', 'Denial', 'Cost Up']
const ACCEPT_REJECT = ['Accept', 'Reject']
const ACCEPT_SEND_BACK = ['Accept', 'Send back']
const PP3: PpFieldSpec[] = [
  {
    k: 'sor_categories', l: 'SOR categories', t: 'table', by: 'Vendor', val: true, req: true,
    cols: [
      { key: 'sor_category_name', label: 'SOR category', type: 'text', required: true },
      { key: 'total', label: 'Total', type: 'number', required: true },
      { key: 'agree', label: 'Agree', type: 'number', required: true },
      { key: 'disagree', label: 'Disagree', type: 'number', required: true },
      { key: 'not_applicable', label: 'Not applicable', type: 'number', required: true }
    ]
  },
  {
    k: 'disagreed_points', l: 'Disagreed points (one row per disagreed point)', t: 'table', by: 'Vendor', val: true,
    // The vendor may delete a point it now agrees to (client point 177): Disagree drops by one, the category total must
    // then be fixed (Agree / Not applicable + 1); deleted points stay on record.
    derived: { from: 'count', fieldKey: 'sor_categories', countColumn: 'disagree', labelColumn: 'sor_category_name', targetLabelColumn: 'category', rowsDeletable: true },
    rowNoun: 'point',
    cols: [
      // 1. SOR Category
      { key: 'category', label: 'SOR category', type: 'text', enteredBy: 'System' },
      // 2. Disagreed Point (SOR Requirement)
      { key: 'requirement', label: 'Disagreed point', type: 'longText', required: true },
      // 3. Disagree Reason
      { key: 'reason', label: 'Disagree reason', type: 'longText', required: true },
      // 4. PIC Decision
      { key: 'pic_decision', label: 'PIC decision', type: 'dropdown', options: ACCEPT_SEND_BACK, enteredBy: 'PIC', required: true },
      // 5. Classification (Accept only; the Vendor never sees it)
      { key: 'classification', label: 'Classification', type: 'dropdown', options: SOR_CLASSIFICATIONS, enteredBy: 'PIC', hiddenFromVendor: true, showWhen: { column: 'pic_decision', equals: ['Accept'] }, requiredWhen: { column: 'pic_decision', equals: ['Accept'] } },
      // 6. PIC remark: mandatory for both choices. Accept: stays with the reviewers. Send back: the Vendor sees it with the point.
      { key: 'pic_remark', label: 'PIC remark', type: 'longText', enteredBy: 'PIC', hiddenFromVendor: true, showWhen: { column: 'pic_decision', equals: ['Accept', 'Send back'] }, requiredWhen: { column: 'pic_decision', equals: ['Accept', 'Send back'] }, mandatoryMode: 'when' },
      // 8. SIC Decision
      { key: 'sic_decision', label: 'SIC decision', type: 'dropdown', options: ACCEPT_REJECT, enteredBy: 'SIC', hiddenFromVendor: true, showWhen: { column: 'pic_decision', equals: ['Accept'] }, requiredWhen: { column: 'pic_decision', equals: ['Accept'] } },
      // 9. Send back to (Vendor / PIC)
      { key: 'sic_route', label: 'Send back to', type: 'dropdown', options: ['Send back to Vendor', 'Send back to PIC'], enteredBy: 'SIC', hiddenFromVendor: true, showWhen: { column: 'sic_decision', equals: ['Reject'] }, requiredWhen: { column: 'sic_decision', equals: ['Reject'] } },
      // 10. SIC Comment (Optional if Accept, mandatory if Reject. Vendor sees only when SIC rejects AND sends back to Vendor)
      { key: 'sic_comment', label: 'SIC comment', type: 'longText', enteredBy: 'SIC', hiddenFromVendor: true, showWhen: { column: 'pic_decision', equals: ['Accept'] }, requiredWhen: { column: 'sic_decision', equals: ['Reject'] } },
      // 11. DPM Decision
      { key: 'dpm_decision', label: 'DPM decision', type: 'dropdown', options: ACCEPT_REJECT, enteredBy: 'DPM', hiddenFromVendor: true, showWhen: { column: 'sic_decision', equals: ['Accept'] }, requiredWhen: { column: 'sic_decision', equals: ['Accept'] } },
      // 12. DPM Comment (Optional if Accept, mandatory if Reject)
      { key: 'dpm_comment', label: 'DPM comment', type: 'longText', enteredBy: 'DPM', hiddenFromVendor: true, showWhen: { column: 'sic_decision', equals: ['Accept'] }, requiredWhen: { column: 'dpm_decision', equals: ['Reject'] } }
    ],
    rowReview: {
      stages: [
        { role: 'PIC', decisionColumn: 'pic_decision', acceptValue: 'Accept', rejectValue: 'Send back', columns: ['classification', 'pic_remark'], commentColumn: 'pic_remark', rejectTo: [{ label: 'Send back to Vendor', to: 'Vendor' }] },
        { role: 'SIC', decisionColumn: 'sic_decision', acceptValue: 'Accept', rejectValue: 'Reject', columns: ['sic_comment', 'sic_route'], commentColumn: 'sic_comment', routeColumn: 'sic_route', rejectTo: [{ label: 'Send back to Vendor', to: 'Vendor' }, { label: 'Send back to PIC', to: 'PIC' }] },
        { role: 'DPM', decisionColumn: 'dpm_decision', acceptValue: 'Accept', rejectValue: 'Reject', columns: ['dpm_comment'], commentColumn: 'dpm_comment', rejectTo: [{ label: 'Send back to PIC', to: 'PIC' }] }
      ],
      // The SOR moves as a whole: the SIC starts once the PIC has accepted every point, the DPM once the SIC has.
      wholeSet: true,
      // The vendor never sees an acceptance (only "Sent back"), and every MSIL reviewer shows as "MSIL".
      outsideView: { roles: ['Vendor'], reviewersAs: 'MSIL' }
    }
  }
]

// ── PP04 · Tier-2 compilation: the Vendor enters only the planned BOM upload date ────────────────────
// The Tier-2 supplier list comes from SAP and is data-only (dashboards), so it is not on the input form. Any field can
// be put back on the form, or new ones added, in the Activity Builder (untick "Data-only").
const PP4: PpFieldSpec[] = [
  { k: 'planned_bom_upload_date', l: 'Planned BOM upload date', t: 'date', by: 'Vendor', val: true, req: true, dash: true, list: true, fromPlan: 'end' },
  {
    k: 'tier_2_suppliers', l: 'Tier-2 suppliers', t: 'table', by: 'System', src: 'sap', dash: true, dataOnly: true,
    derived: { from: 'sap' },
    cols: [
      { key: 'code', label: 'Tier-2 supplier code', type: 'number', enteredBy: 'System' },
      { key: 'name', label: 'Tier-2 supplier name', type: 'text', enteredBy: 'System' },
      { key: 'rag', label: 'Tier-2 status (RYG; blank = Others)', type: 'dropdown', options: ['Red', 'Yellow', 'Green'], enteredBy: 'System' },
      { key: 'others_status', label: 'Others status (when Tier-2 status is blank)', type: 'dropdown', options: ['New (Unaudited)', 'Tier-1', 'Directed Tier-2', 'Overseas', 'Trader', 'RM', 'Catalogue Part', 'Consumables', 'Others'], enteredBy: 'System' },
      { key: 'special_process_approved', label: 'Special process approved', type: 'dropdown', options: ['Yes', 'No'], enteredBy: 'System' }
    ]
  },
  // Data-only counts for the dashboards: rows of the Tier-2 table by RYG status (blank = Others).
  ...(['Red', 'Yellow', 'Green', ''] as const).map((v): PpFieldSpec => ({
    k: `tier_2_${v ? v.toLowerCase() : 'others'}_count`,
    l: `Tier-2 ${v || 'Others'} count`,
    t: 'number', by: 'System', src: 'calculated', dash: true, dataOnly: true,
    countRows: { tableField: 'tier_2_suppliers', column: 'rag', equals: v }
  }))
]

// ── PP05 · New Tier-2 assessment: the PP04 rows whose Others status is "New (Unaudited)" ────────────
// No input form for now: the list is data-only (dashboards). Fields can be added to the form in the Activity Builder.
const PP5: PpFieldSpec[] = [
  {
    k: 'new_tier_2_vendors', l: 'New Tier-2 vendors', t: 'table', by: 'System', src: 'sap', dash: true, dataOnly: true,
    derived: { from: 'activity', activityId: 'pp-4', fieldKey: 'tier_2_suppliers', where: { column: 'others_status', equals: 'New (Unaudited)' } },
    cols: [
      { key: 'code', label: 'New Tier-2 vendor code', type: 'number', enteredBy: 'System' },
      { key: 'name', label: 'New Tier-2 vendor name', type: 'text', enteredBy: 'System' },
      { key: 'audit_status', label: 'Audit status', type: 'dropdown', options: ['Done', 'Not done'], enteredBy: 'System' }
    ]
  }
]

// ── PP10 · Sheet metal part accuracy (accuracy % = OK ÷ total × 100) ────────────────────────────────
const APPLIC = onlyWhen('sheet_metal_applicability', 'Y')
const PP10: PpFieldSpec[] = [
  { k: 'sheet_metal_applicability', l: 'Sheet metal applicability (only for Weld part)', t: 'yesNo', by: 'System', src: 'sap' },
  { k: 'total_parameters', l: 'Total parameters', t: 'number', by: 'System', src: 'sap', rules: [APPLIC] },
  { k: 'ok_parameters', l: 'OK parameters', t: 'number', by: 'Vendor', val: true, rules: [APPLIC] },
  { k: 'accuracy', l: 'Accuracy %', t: 'percent', by: 'System', src: 'calculated', dash: true, rules: [APPLIC] }
]

// ── PP11 · Part inspection with deviation status ─────────────────────────────────────────────────────────────────
// Every step is a table; where the vendor and the PIC judge the same thing the header is split Vendor | PIC.
// Vendor: applicability (Y / N, reason for N — the PIC approves or sends the form back). First inspection: target date
// (ENOVIA) and evidence (SAP) shown in the row; the vendor enters the date, the ECN and OK / NG; the PIC always inspects
// too and the PIC's judgment is final. Any NG opens a round: one row per NG point (who raised it and the round are
// filled by the system), the vendor's correction timeline and action plan, and the PIC's Accept / Reject on each row.
// The PIC can add points at any time; they go to the vendor for the timeline and plan. All points of the round
// accepted → that round's re-inspection row (vendor date, status, evidence uploaded in EPMP; PIC date and status),
// shown under the round. NG at re-inspection → the next round, and so on until the PIC says OK. Target date breached →
// the vendor's delay reason. A correction timeline beyond MRD → deviation (E-Doc number and approval status, the PIC).
const INSP_APPLIES = eq(F('inspection_applicability'), K('Y'))
const INSP = { when: INSP_APPLIES, action: 'show' as const }
const PIC_FIRST_NG = AND(INSP_APPLIES, eq(F('first_inspection.msil_status'), K('NG')))
const VENDOR_FIRST_NG = AND(INSP_APPLIES, eq(F('first_inspection.vendor_status'), K('NG')))
const IS_NG = OR(VENDOR_FIRST_NG, PIC_FIRST_NG)
const NG_BEYOND_MRD = AND(IS_NG, anyRow('ng_rows', gt(F('date'), MRD)))
/** Row: the inspection's target date is missed (inspected after it, or not inspected and today is past it). */
const ROW_LATE = AND(filled(F('target_date')), OR(gt(F('vendor_date'), F('target_date')), AND(blank(F('vendor_date')), gt(TODAY, F('target_date')))))
/** MRD is the deciding date: the vendor's inspection is after the MRD (or, not done yet, the MRD has passed). */
const ROW_BEYOND_MRD = AND(filled(MRD), OR(gt(F('vendor_date'), MRD), AND(blank(F('vendor_date')), filled(F('target_date')), gt(TODAY, MRD))))
const ROW_WITHIN_MRD = OR(blank(MRD), AND(filled(F('vendor_date')), le(F('vendor_date'), MRD)), AND(blank(F('vendor_date')), le(TODAY, MRD)))
/** Target date missed, still within MRD: a delay. */
const ROW_DELAY = AND(ROW_LATE, ROW_WITHIN_MRD)
/**
 * On an inspection row: a delay reason when its target date is missed within MRD; past the MRD the reason for going
 * beyond MRD instead (same reason list). One remark for either.
 */
const delayCols = (beyond: ConditionNode, delay: ConditionNode = ROW_DELAY): TableColumn[] => [
  { key: 'reason', label: 'Delay reason', type: 'dropdown', optionsFrom: 'delay-reasons', enteredBy: 'Vendor', showRule: delay, requiredRule: delay },
  { key: 'mrd_reason', label: 'Reason for beyond MRD', type: 'dropdown', optionsFrom: 'delay-reasons', enteredBy: 'Vendor', showRule: beyond, requiredRule: beyond },
  { key: 'remark', label: 'Remark', type: 'longText', enteredBy: 'Vendor', showRule: OR(delay, beyond), requiredRule: OR(delay, beyond) }
]
// Client, Dec 10: the first inspection's strip asks the beyond-MRD reason and remark only when the inspection is OK
// (explained once). When it is NG, every NG point explains its own beyond-MRD timeline, so the strip does not ask.
const STRIP_OK = AND(eq(F('vendor_status'), K('OK')), ne(F('msil_status'), K('NG')))
// Client, Dec 10: the same for a delay (target date missed within MRD): asked on the strip only for an OK inspection;
// an NG one is explained on its points.
const DELAY_COLS = delayCols(AND(ROW_BEYOND_MRD, STRIP_OK), AND(ROW_DELAY, STRIP_OK))
/**
 * Re-inspection: its target date is the round's latest correction timeline, so a target beyond MRD was already explained
 * on the NG points (their own reason for beyond MRD); the round asks only when no point explains it (inspected late).
 */
// Client, Dec 8 (as OTOP): only the actual makes a delay. The re-inspection's date is the system's (the latest "Closed on"
// of its points); until then an overdue point is asked on the point itself, never again on the round.
const REINSP_LATE = AND(filled(F('target_date')), filled(F('vendor_date')), gt(F('vendor_date'), F('target_date')))
const REINSP_BEYOND = AND(filled(MRD), filled(F('vendor_date')), gt(F('vendor_date'), MRD), OR(blank(F('target_date')), le(F('target_date'), MRD)))
const REINSP_DELAY = AND(REINSP_LATE, OR(blank(MRD), le(F('vendor_date'), MRD)))
// Client, Dec 10: no delay / beyond-MRD remark on a re-inspection strip. A re-inspection exists only for NG points,
// and each point gives its own reason when it is late (closed after its timeline, a revised timeline, beyond MRD).
// The column stays only to show a remark given earlier (old data), never asked.
void REINSP_DELAY
const REINSP_DELAY_COLS: TableColumn[] = [
  { key: 'remark', label: 'Delay remark', altLabel: { when: REINSP_BEYOND, label: 'Beyond MRD remark' }, type: 'longText', enteredBy: 'Vendor', showRule: filled(F('remark')) }
]
/**
 * The vendor's re-inspection cells wait for MSIL: while a point of the round being re-inspected still has its action
 * plan (or closure) with the PIC or back with the vendor, nothing can be entered on its re-inspection.
 */
// Client, Dec 8 (as OTOP): the PIC is no gate — the re-inspection no longer waits for every action plan to be approved.
const waitForPlans = (c: TableColumn): TableColumn => c
/** A correction timeline after the MRD: the vendor says why (MRD is the deciding date). */
const TIMELINE_BEYOND_MRD = AND(filled(MRD), gt(F('date'), MRD))
const OK_NG = ['OK', 'NG']
const fromField = (key: string): CalcSpec => ({ rules: [{ when: filled(F(key)), value: { kind: 'operand', operand: F(key) } }], else: val('') })
/** Row: Yes when the vendor's status equals the PIC's, No when they differ (blank until the PIC has judged). */
const MATCH: CalcSpec = {
  rules: [
    { when: AND(filled(F('msil_status')), eq(F('vendor_status'), F('msil_status'))), value: val('Yes') },
    { when: filled(F('msil_status')), value: val('No') }
  ],
  else: val('')
}
/**
 * The result, from the points (the PIC's judgment on each is final): once re-inspected, OK when the PIC has closed
 * every point of the latest round, NG while any is open; before that, the PIC's first-inspection status.
 */
const FINAL_STATUS: CalcSpec = {
  rules: [
    // OK: every point closed (none still being decided in any round) and every re-inspection done (its date and evidence).
    { when: AND(gt(F('reinspection_rows'), K(0)), gt(F('round_points'), K(0)), eq(F('round_unclosed'), K(0)), eq(F('pending_any'), K(0)), eq(F('host_missing'), K(0))), value: val('OK') },
    { when: gt(F('reinspection_rows'), K(0)), value: val('NG') },
    { when: filled(F('first_inspection.msil_status')), value: { kind: 'operand', operand: F('first_inspection.msil_status') } },
    // Client, Dec 10: the tag is NG until everything is OK, also while the PIC has not judged the vendor's NG yet.
    { when: VENDOR_FIRST_NG, value: val('NG') }
  ],
  else: val('')
}
const count = (table: string, where?: ConditionNode): CalcSpec => ({ rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table }], ...(where ? { where } : {}) } })
const CURRENT_ROUND = eq(F('round'), F('current_round'))
const CASE_OPEN = eq(F('case_status'), K('Open'))
/**
 * A point carried from the previous round (it has a number there): the vendor's closure comment and judgment in this
 * round, then MSIL's Accept (closed) / Reject (not closed); a new plan and target date only when it is not closed.
 */
export const CARRIED = CARRIED_ROW
/** Live point rounds (client, Dec 8, as OTOP): see livePoints. */
// Client, Dec 28 (11 Dec flow): a closure MSIL keeps open is recorded "Closure rejected"; the accepted action plan stays,
// the vendor gives a vendor comment + new target date on that row, MSIL accepts or sends it back like any plan, and the
// point is closed in the next round.
const INSP_LIVE = livePoints({ plan: 'plan', date: 'date', overdueKey: 'overdue_row' })
/** A closure MSIL kept open (recorded on the row). */
const CLOSURE_KEPT_OPEN = AND(CARRIED, eq(F('pic_judgment'), K('Reject')))
const NEEDS_PLAN = INSP_LIVE.NEEDS
/** A point that holds its round up: not closed by MSIL, and its plan / closure not yet accepted. */
const UNSETTLED = unsettledRow('plan', 'date', NEEDS_PLAN)
/**
 * The next round (re-inspection n, round n + 1) opens as soon as a point of the current round has its plan accepted
 * (client, Nov 28); the vendor's re-inspection cells wait until every plan of the round is approved (REINSP_WAITS).
 */
const REINSPECTION_DUE = AND(CASE_OPEN, gt(F('round_ready'), K(0)))
/** Back to the vendor: a plan to give (a PIC point, or a point MSIL did not close), a closure to give, or a round with no points. */
const VENDOR_NEEDED = OR(
  AND(IS_NG, gt(F('pic_points_waiting'), K(0))),
  AND(IS_NG, gt(F('closure_waiting'), K(0))),
  AND(IS_NG, CASE_OPEN, eq(F('round_points'), K(0))),
  // Every point decided, a re-inspection still without its date / evidence (needed to close that round).
  AND(IS_NG, CASE_OPEN, eq(F('pending_any'), K(0)), gt(F('host_missing'), K(0)))
)
/**
 * One NG point per row, in the round it is worked in. Round 1: raised, plan + target (accepted by MSIL). Every later
 * round: the open points carried in (same number) get the vendor's closure comment and judgment, and MSIL's Accept
 * (closed) / Reject (not closed); a point not closed takes a new plan and target date; new points can be raised too.
 */
const POINT_COLS: TableColumn[] = [
  { key: 'round', label: 'Round', type: 'number', enteredBy: 'System', autoFill: { from: 'field', key: 'current_round' } },
  { key: 'point_no', label: '#', type: 'number', enteredBy: 'System', autoFill: { from: 'field', key: 'next_point_no' } },
  { key: 'carried', label: 'Carried from round', type: 'number', enteredBy: 'System', visibleTo: ['System'] },
  { key: 'raised_by', label: 'NG raised by', type: 'text', enteredBy: 'System', autoFill: { from: 'author' } },
  { key: 'cat', label: 'NG category', type: 'dropdown', options: ['Appearance', 'Dimension', 'Material', 'Performance', 'Regulation'], required: true, ownerFrom: 'raised_by', lockRule: CARRIED },
  { key: 'obs', label: 'NG observation', type: 'longText', required: true, ownerFrom: 'raised_by', lockRule: CARRIED },
  // Client, Dec 28: a kept-open closure whose vendor comment and new date MSIL accepted shows "New target date given".
  ...INSP_LIVE.closureCols().map((c) => (c.key === 'pt_status' && c.calc ? { ...c, calc: { ...c.calc, rules: [...c.calc.rules.slice(0, 2), { when: AND(CLOSURE_KEPT_OPEN, eq(F('pic_decision'), K('Accept'))), value: val('New target date given') }, ...c.calc.rules.slice(2)] } } : c))
    // Client, Dec 29 (display only): a closure MSIL kept open reads as one cell, "Closure rejected by MSIL"; its old
    // comment, date and late reason are blanked on the row (kept in the history).
    .map((c) => (c.key === 'vendor_judgment' ? { ...c, readAs: { when: CLOSURE_KEPT_OPEN, text: 'Closure rejected by MSIL', tone: 'danger' as const } }
      : ['vendor_closure', 'closed_on', 'late_reason'].includes(c.key) ? { ...c, readAs: { when: CLOSURE_KEPT_OPEN } } : c)),
  { key: 'date', label: 'Correction timeline', altLabel: { when: CLOSURE_KEPT_OPEN, label: 'New target date' }, type: 'date', enteredBy: 'Vendor', showRule: NEEDS_PLAN, requiredRule: NEEDS_PLAN },
  // On a carried point the vendor's text is a comment; the accepted plan stays (client, Dec 8).
  { key: 'plan', label: 'Action plan', altLabel: { when: CARRIED, label: 'Vendor comment' }, type: 'longText', enteredBy: 'Vendor', showRule: NEEDS_PLAN, requiredRule: NEEDS_PLAN,
    tags: [
      { when: AND(INSP_LIVE.REVISING, INSP_LIVE.OVERDUE), label: 'Timeline passed', tone: 'warning' },
      { when: AND(INSP_LIVE.REVISING, OR(blank(F('pt_due')), le(TODAY, F('pt_due')))), label: 'New target date given', tone: 'accent' }
    ] },
  // (No Action Status on the plan's row: the vendor closes the point on its row in the next round — client, Dec 8.)
  // Client, Dec 9 (final): no reason dropdown on the NG points — the beyond-MRD remark where it applies, and the vendor
  // comment says why a timeline moved (tagged on it).
  { key: 'mrd_remark', label: 'Beyond MRD remark', type: 'longText', enteredBy: 'Vendor', showRule: AND(NEEDS_PLAN, TIMELINE_BEYOND_MRD), requiredRule: AND(NEEDS_PLAN, TIMELINE_BEYOND_MRD) , tags: [{ when: AND(NEEDS_PLAN, TIMELINE_BEYOND_MRD), label: 'Beyond MRD', tone: 'danger' }] },
  // One decision column: on a point's action plan and timeline (a new point, or one not closed) or on its closure.
  pointDecisionCol(NEEDS_PLAN),
  // Client, Dec 28: one "PIC remark" on a closure — optional when closed, required when kept open (pic_remark, below).
  // Client, Dec 28: … in the same "PIC remark" column (shown in its cell), not a second column of the same name.
  ...INSP_LIVE.picClosureCols().map((c) => (c.key === 'pic_closure_comment' ? { ...c, label: 'PIC remark', shareCellWith: 'pic_remark' } : c)),
  { key: 'pic_remark', label: 'PIC remark', type: 'longText', enteredBy: 'PIC', showWhen: { column: 'pic_decision', equals: ['Reject'] }, requiredWhen: { column: 'pic_decision', equals: ['Reject'] } }
]
const PP11: PpFieldSpec[] = [
  // SAP defect report (integrated table), view only (PIC): the latest 10 defects of parts with the same part name, lessons-learnt columns.
  { k: 'sap_defect_history', l: 'Defect history in SAP (lessons learnt)', t: 'button', by: 'System', src: 'sap', sapView: { table: 'defect-report', matchColumn: 'part_name', matchPart: 'partName', dateColumn: 'problem_date', limit: 10 } },
  // Locked once submitted (client, Dec 8): everything after depends on it; a "No" later would wipe the inspection data.
  { k: 'inspection_applicability', l: 'Inspection applicability (on basis of part applicable for PP trial)', t: 'yesNo', by: 'Vendor', val: true, req: true, lockOnceSubmitted: true,
    frules: [{ when: filled(F('first_inspection.vendor_date')), action: 'makeReadOnly', message: 'Locked: the first inspection is entered.' }] },
  {
    k: 'applicability_reason', l: 'Reason (not applicable)', t: 'longText', by: 'Vendor', val: true,
    frules: [{ when: eq(F('inspection_applicability'), K('N')), action: 'show' }, { when: eq(F('inspection_applicability'), K('N')), action: 'makeMandatory' }]
  },
  // Fetched for the first-inspection row (not shown on their own).
  { k: 'inspection_target_date', l: 'Inspection target date', t: 'date', by: 'System', src: 'enovia', autoFetch: true, hidden: true },
  { k: 'evidence_attachment', l: 'Evidence attachment', t: 'yesNo', by: 'System', src: 'sap', autoFetch: true, hidden: true },
  {
    // What the vendor submitted (date, ECN, status, evidence) stays as submitted, even when the form comes back (client, Dec 8: traceability).
    k: 'first_inspection', l: 'First inspection', t: 'table', by: 'Vendor', val: true, maxRows: 1, rowNoun: 'inspection', lockSubmittedCells: true, keepSubmittedOnSendBack: true,
    // Round 1's inspection (shown at the top of the Round 1 card once there is a round).
    showUnderGroupsOf: 'ng_rows', groupOffset: 0,
    cols: [
      { key: 'target_date', label: 'Inspection target date', type: 'date', enteredBy: 'System', calc: fromField('inspection_target_date') },
      { key: 'vendor_date', label: 'Vendor', group: 'Actual inspection date', type: 'date', enteredBy: 'Vendor', required: true },
      // The PIC's date and status open once the vendor's actual inspection date is in (client, Dec 8, as OTOP), unless already given.
      // Client, Dec 9: owed by the PIC (and marked) once the vendor has given its date.
      // Client, Dec 13: typed by the PIC (no longer filled by the system), editable, and owed before the PIC sends the
      // form on (a draft save goes without it); the PIC may change it, also once round 2 has opened.
      { key: 'msil_date', label: 'PIC (MSIL)', group: 'Actual inspection date', type: 'date', enteredBy: 'PIC', requiredRule: OR(filled(F('msil_status')), filled(F('vendor_date'))), requiredOnSubmit: true, lockRule: AND(blank(F('vendor_date')), blank(F('msil_date'))), lockMessage: 'Opens once the vendor gives the actual inspection date.',
        reopenWhen: filled(F('vendor_date')), openInEarlierRows: true },
      { key: 'ecn', label: 'ECN against which the part was checked', type: 'text', enteredBy: 'Vendor', required: true },
      { key: 'vendor_status', label: 'Vendor', group: 'Inspection status', type: 'dropdown', options: OK_NG, enteredBy: 'Vendor', required: true },
      // Client, Dec 10: NG by default as soon as round 1 has an NG point; it stays as the record of what the PIC found at
      // the first inspection (it does not turn OK later: the tag at the top follows the rounds). The PIC may change it by
      // hand at any time, also once round 2 has opened.
      { key: 'msil_status', label: 'PIC (MSIL)', group: 'Inspection status', type: 'dropdown', options: OK_NG, enteredBy: 'PIC', requiredRule: OR(filled(F('msil_date')), filled(F('vendor_date'))), lockRule: AND(blank(F('vendor_date')), blank(F('msil_status'))), lockMessage: 'Opens once the vendor gives the actual inspection date.', openInEarlierRows: true,
        stampDateWhen: OR(filled(F('msil_status')), gt(F('round1_points'), K(0))), stampFrom: 'pic_ng_default', reopenWhen: filled(F('vendor_date')) },
      { key: 'pic_ng_default', label: 'PIC status by default', type: 'text', enteredBy: 'System', visibleTo: ['System'], calc: { rules: [{ when: gt(F('round1_points'), K(0)), value: val('NG') }], else: val('') } },
      // SAP's Y / N, shown as Yes / No.
      { key: 'evidence', label: 'Evidence in SAP', type: 'text', enteredBy: 'System', calc: { rules: [{ when: eq(F('evidence_attachment'), K('Y')), value: val('Yes') }, { when: eq(F('evidence_attachment'), K('N')), value: val('No') }], else: val('') } },
      // Evidence can also be uploaded in the first round; it is needed once the vendor has inspected and SAP has none.
      // Optional (client, Dec 8: company policy may not allow uploads).
      { key: 'evidence_file', label: 'Upload evidence', type: 'file', enteredBy: 'Vendor' },
      { key: 'match', label: 'Vendor matches PIC', type: 'text', enteredBy: 'System', hiddenFromVendor: true, calc: MATCH },
      ...DELAY_COLS
    ],
    frules: [INSP, { when: INSP_APPLIES, action: 'makeMandatory' }]
  },
  // Rounds (calculated, not shown): NG found at re-inspection opens the next round; the current round's points and how
  // many of them are not accepted yet; how many re-inspection rows there are.
  // Round n + 1 starts with re-inspection n; its points are the ones carried from round n plus any new ones.
  { k: 'current_round', l: 'Current round', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: { rules: [], else: { kind: 'math', op: '+', left: F('reinspection_rows'), right: K(1) } } },
  { k: 'next_point_no', l: 'Next NG point number', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: { rules: [], else: { kind: 'math', op: '+', left: F('new_points'), right: K(1) } } },
  { k: 'new_points', l: 'NG points raised', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('ng_rows', blank(F('carried'))) },
  { k: 'round_points', l: 'NG points in the current round', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('ng_rows', CURRENT_ROUND) },
  { k: 'round_open', l: 'Points of the current round not settled', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('ng_rows', AND(CURRENT_ROUND, UNSETTLED)) },
  { k: 'round_unclosed', l: 'Points of the current round not closed by MSIL', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('ng_rows', AND(CURRENT_ROUND, ne(F('pic_judgment'), K('Accept')))) },
  { k: 'prev_round_open', l: 'Points of the round just re-inspected not settled', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('ng_rows', AND(eq(F('round'), F('reinspection_rows')), UNSETTLED)) },
  // Any round: a point of an earlier round can still be worked on after the next round opened.
  { k: 'pic_points_waiting', l: "Plans the vendor still owes", t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('ng_rows', AND(NEEDS_PLAN, OR(blank(F('plan')), blank(F('date'))))) },
  { k: 'closure_waiting', l: "Closure comments the vendor still owes", t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('ng_rows', INSP_LIVE.CLOSURE_OWED) },
  // A new timeline accepted opens the next round (client, Nov 28): ready points of the current / just-checked round,
  // points still being decided anywhere, and re-inspections without their actual date (needed to close the round).
  { k: 'round_ready', l: 'Points of the current round ready for the next', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('ng_rows', AND(CURRENT_ROUND, INSP_LIVE.READY)) },
  { k: 'prev_round_ready', l: 'Points of the round just re-inspected ready for the next', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('ng_rows', AND(eq(F('round'), F('reinspection_rows')), INSP_LIVE.READY)) },
  { k: 'pending_any', l: 'Points still being decided (any round)', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('ng_rows', AND(ne(F('pic_judgment'), K('Accept')), OR(ne(F('pic_decision'), K('Accept')), blank(F('plan')), blank(F('date'))))) },
  { k: 'host_missing', l: 'Re-inspections without their actual date', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('reinspection', blank(F('vendor_date'))) },
  // The next re-inspection is due on the latest correction timeline of the current round.
  { k: 'next_target', l: 'Next re-inspection target date', t: 'date', by: 'System', src: 'calculated', hidden: true, calc: { rules: [], else: { kind: 'aggregate', fn: 'max', sources: [{ table: 'ng_rows', column: 'date' }], where: AND(CURRENT_ROUND, ne(F('pic_judgment'), K('Accept'))) } } },
  { k: 'reinspection_rows', l: 'Re-inspection rows', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('reinspection') },
  // NG points listed in round 1: the PIC's first-inspection status is NG by default once there is one.
  { k: 'round1_points', l: 'Round 1 NG points', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('ng_rows', eq(F('round'), K(1))) },
  // Round 1 points the PIC has acted on (raised, or decided / is deciding): the day it does fills its first-inspection date.
  { k: 'pic_round1_acts', l: 'Round 1 points the PIC acted on', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: count('ng_rows', AND(eq(F('round'), K(1)), OR(eq(F('raised_by'), K('PIC')), filled(F('pic_decision')), ge(F('_stage'), K(1))))) },
  // The PIC's judgment is final: the latest one is the inspection status; OK closes the case.
  { k: 'inspection_status', l: 'Inspection status (PIC)', t: 'dropdown', o: OK_NG, by: 'System', src: 'calculated', dash: true, list: true, hidden: true, calc: FINAL_STATUS },
  { k: 'case_status', l: 'Case status', t: 'dropdown', o: ['Open', 'Closed'], by: 'System', src: 'calculated', dash: true, list: true, hidden: true, calc: { rules: [{ when: eq(F('inspection_status'), K('OK')), value: val('Closed') }, { when: eq(F('inspection_status'), K('NG')), value: val('Open') }, { when: VENDOR_FIRST_NG, value: val('Open') }], else: val('') } },
  // (the vendor's NG keeps the case open until the PIC gives his own result, so accepted points lead to the re-inspection)
  {
    k: 'ng_rows', l: 'Correction rounds', t: 'table', by: 'Vendor', val: true, addRowsBy: ['Vendor', 'PIC'], rowNoun: 'NG point', groupRowsBy: 'round', hideRowNumber: true, pointsSummary: true,
    // Client, Dec 10: the progress bar of the point-by-point view.
    workspaceSteps: [
      { label: 'Applicability', doneWhen: filled(F('inspection_applicability')) },
      { label: 'First inspection', doneWhen: AND(filled(F('first_inspection.vendor_status')), OR(filled(F('first_inspection.msil_status')), VENDOR_FIRST_NG)) },
      { label: 'Correcting NG points', doneWhen: eq(F('case_status'), K('Closed')) },
      { label: 'Closed', doneWhen: eq(F('case_status'), K('Closed')) }
    ],
    cols: POINT_COLS,
    // Client, Dec 29: the columns in groups the viewer can collapse; from round 2 the order follows the flow — the
    // vendor's closure, MSIL's review of it (with its date and remark), then the vendor's next step (new date, comment).
    columnGroups: {
      first: [
        { label: 'Point', keys: ['point_no', 'raised_by', 'cat', 'obs'], pinned: ['point_no', 'obs'] },
        { label: 'Vendor plan', tone: 'vendor', keys: ['date', 'plan', 'mrd_remark'] },
        { label: 'PIC review', tone: 'pic', keys: ['pic_decision', 'pic_judged_on', 'pic_remark'] },
        { label: 'History', keys: [], history: true }
      ],
      later: [
        { label: 'Point', keys: ['point_no', 'raised_by', 'cat', 'obs'], pinned: ['point_no', 'obs'] },
        { label: 'Status & plan', keys: ['pt_status', 'pt_first_due', 'pt_due', 'pt_plan'], summary: ['pt_status'] },
        { label: 'Vendor closure', tone: 'vendor', keys: ['vendor_judgment', 'vendor_closure', 'closed_on', 'late_reason'] },
        { label: 'PIC review', tone: 'pic', keys: ['pic_judgment', 'pic_decision', 'pic_judged_on', 'pic_remark'], summary: ['pic_judgment', 'pic_decision'] },
        { label: 'Vendor next step', tone: 'vendor', keys: ['date', 'plan', 'mrd_remark', 'reclose_comment', 'new_due'] },
        { label: 'History', keys: [], history: true }
      ]
    },
    rowReview: {
      // MSIL accepts each plan and target date; on a carried point the vendor reports closed, its ✓ / ✕ closes it or not.
      // Client, Dec 28 (11 Dec flow): no closureReject — a closure kept open is recorded on the row (pic_judgment Reject).
      stages: [(({ closureReject: _kept, ...st }) => st)(INSP_LIVE.stage())],
      // Accepted points lead to the re-inspection, not to approval; the PIC adds points at any time.
      approveWhenClosed: false,
      reviewerAddsRows: true,
      sendEachRow: true,
      // An action plan sent back goes again only once the vendor has changed it (client, Dec 8).
      mustChangeOnResend: ['plan'],
      // The vendor keeps updating a point (its plan, timeline, status) while it waits for MSIL's decision.
      fillerEditsWhilePending: false,
      // Client, Dec 28: Submit sends the complete points; it says which stay with the vendor (and what they still need).
      noteOnSubmit: true,
      // Client, Dec 28: "PIC closed on" / "PIC remark" columns only where a row uses them.
      compactStageColumns: true
    },
    rowStatus: INSP_LIVE.ROW_STATUS,
    frules: [{ when: IS_NG, action: 'show' }, { when: IS_NG, action: 'makeMandatory' }]
  },
  // Kept for Lessons learnt ("late when true"): a correction timeline beyond MRD.
  { k: 'correction_beyond_mrd', l: 'Correction beyond MRD', t: 'flag', by: 'System', src: 'calculated', hidden: true, calc: { rules: [{ when: NG_BEYOND_MRD, value: val(true) }], else: val(false) } },
  {
    // Re-inspection n opens round n + 1 (shown at the top of that round's card); it starts once a point of round n has its
    // plan accepted (client, Nov 28), due on that round's latest correction timeline. The vendor fills it only once the PIC
    // has approved every action plan of round n.
    k: 'reinspection', l: 'Re-inspection', t: 'table', by: 'Vendor', val: true, maxRows: 1, lockEarlierRows: true, alwaysEditable: true, rowNoun: 're-inspection',
    showUnderGroupsOf: 'ng_rows', groupOffset: 1,
    // Withdrawn again (still empty) when the PIC sends a point of the round back.
    // Starting re-inspection n carries round n's open points into round n + 1 for their closure.
    // A new timeline accepted opens it; points given a new timeline later join it; its target = the latest of them.
    nextRow: { when: REINSPECTION_DUE, keepWhile: gt(F('prev_round_ready'), K(0)), carry: { table: 'ng_rows', roundColumn: 'round', when: INSP_LIVE.READY, keep: ['point_no', 'raised_by', 'cat', 'obs'], matchOn: ['point_no'], fromColumn: 'carried', copy: liveCopy('date'), join: true, hostTarget: { column: 'target_date', from: 'pt_due' }, ...INSP_LIVE.carryLive,
      // Copies follow the point's category and observation if the vendor corrects them later (client, Dec 8, as OTOP).
      sync: [...INSP_LIVE.carryLive.sync, { to: 'cat', from: 'cat' }, { to: 'obs', from: 'obs' }],
      // The re-inspection's actual date is the system's: the latest "Closed on" of its points, once each is closed or moved on (client, Dec 8, as OTOP).
      // Client, Dec 10: the vendor's re-inspection date = the day the vendor last closed a point of the round (whatever
      // MSIL has decided), updated as each one closes; the round is done once every point is closed on an accepted plan.
      hostLatest: { column: 'vendor_date', from: 'closed_on', when: AND(INSP_LIVE.VENDOR_CLOSED, eq(F('plan_ok'), K('Accept')), ne(F('pic_judgment'), K('Reject'))), dateWhen: INSP_LIVE.VENDOR_CLOSED, flag: 'round_done', asClosed: true },
      // Client, Dec 9: MSIL's date is the day the PIC last checked a closure of the round (accepted or not).
      hostLatestOf: [{ column: 'msil_date', from: 'pic_judged_on' }] } },
    // An earlier round's re-inspection stays open until its actual date (and what else it asks) is in — needed to close that round.
    earlierRowsOpenUntilDone: true,
    cols: [
      { key: 'target_date', label: 'Re-inspection target date', type: 'date', enteredBy: 'System', autoFill: { from: 'field', key: 'next_target' } },
      // Done on its target date, when the points of the round are judged: owed once the target date has come.
      // The vendor's cells stay locked until the PIC has approved every action plan of the round (REINSP_WAITS).
      // Filled by the system: the latest "Closed on" of the round's points (carry.hostLatest) — client, Dec 8 (hybrid).
      // Client, Dec 10: the system's only — the latest "Closed on" of the round's points (on accepted plans); not editable.
      { key: 'vendor_date', label: 'Vendor', group: 'Actual re-inspection date', type: 'date', enteredBy: 'System' },
      // Client, Dec 10: filled by the system (the day the PIC last judged a closure of the round); the PIC may change it.
      { key: 'msil_date', label: 'PIC (MSIL)', group: 'Actual re-inspection date', type: 'date', enteredBy: 'PIC', keepEdit: true },
      { key: 'round_done', label: 'Round done', type: 'text', enteredBy: 'System', visibleTo: ['System'] },
      // The re-inspection's result comes from the points below (each closed or not), not from one status. The vendor
      // uploads one evidence file for it: owed once its target date has come or its points are all closed.
      // Optional (client, Dec 8: company policy may not allow uploads); the round closes on its points alone.
      waitForPlans({ key: 'evidence', label: 'Evidence attachment', type: 'file', enteredBy: 'Vendor' }),
      ...REINSP_DELAY_COLS.map(waitForPlans)
    ],
    frules: [{ when: AND(IS_NG, filled(F('reinspection'))), action: 'show' }]
  },
  // Deviation (correction beyond MRD): the PIC answers "raised?", then the E-Doc number and the approval status.
  { k: 'deviation_raised', l: 'Deviation raised', t: 'dropdown', o: ['Yes', 'No', 'Not applicable'], by: 'PIC', section: 'Deviation' },
  { k: 'e_doc_number', l: 'E-Doc number', t: 'text', by: 'PIC', section: 'Deviation', search: true },
  { k: 'deviation_approval_status', l: 'Deviation approval status', t: 'dropdown', o: ['Approved', 'Pending', 'Rejected'], by: 'PIC', section: 'Deviation', dash: true }
]

// ── PP06 · Newness confirmation – Mizenboshi status (PIC enters everything) ─────────────────────────────────────
// Applicability is set on the Applicability screen (shown on the form; No hides the rest). Item status is one table row:
// Accepted | Rejected by Engineering | Pending reply from Engineering, which must add up to the count of points.
const MIZ_TABLE = 'mizenboshi_item_status'
const anyRejected = anyRow(MIZ_TABLE, gt(F('rejected'), K(0)))
const PP6: PpFieldSpec[] = [
  { k: 'newness_score', l: 'Newness score', t: 'dropdown', o: ['3', '4', '5', '3+4', '3+5', '4+5', '3+4+5'], by: 'PIC', src: 'dropdown', req: true, dash: true, list: true },
  { k: 'newness_type', l: 'Newness type', t: 'dropdown', o: ['New Technology', 'New Design', 'Both'], by: 'PIC', src: 'dropdown', req: true, dash: true },
  { k: 'remark', l: 'Newness detail', t: 'longText', by: 'PIC' },
  { k: 'count_of_mizenboshi_items', l: 'Count of Mizenboshi points', t: 'number', by: 'PIC', req: true, dash: true, list: true },
  {
    k: MIZ_TABLE, l: 'Mizenboshi item status', t: 'table', by: 'PIC', maxRows: 1,
    cols: [
      { key: 'accepted', label: 'Accepted', type: 'number', required: true },
      { key: 'rejected', label: 'Rejected by Engineering', type: 'number', required: true },
      { key: 'pending', label: 'Pending reply from Engineering', type: 'number', required: true }
    ]
  },
  // Totals of the item-status row for the dashboards (not on the form).
  { k: 'count_accepted', l: 'Count of points accepted', t: 'number', by: 'System', src: 'calculated', dash: true, hidden: true, sumRows: { tableField: MIZ_TABLE, column: 'accepted' } },
  { k: 'count_rejected', l: 'Count of points rejected by Engineering', t: 'number', by: 'System', src: 'calculated', dash: true, hidden: true, sumRows: { tableField: MIZ_TABLE, column: 'rejected' } },
  { k: 'count_pending', l: 'Count of points pending reply from Engineering', t: 'number', by: 'System', src: 'calculated', dash: true, hidden: true, sumRows: { tableField: MIZ_TABLE, column: 'pending' } },
  // Optional: shown only when something was rejected.
  { k: 'remark_reason_for_rejection', l: 'Remark – reason for rejection', t: 'longText', by: 'PIC', frules: [{ when: anyRejected, action: 'show' }] },
  { k: 'planned_start_date', l: 'Planned start date', t: 'date', by: 'PIC', fromPlan: 'start' },
  { k: 'planned_end_date', l: 'Planned end date', t: 'date', by: 'PIC', fromPlan: 'end' },
  { k: 'actual_start_date', l: 'Actual start date', t: 'date', by: 'PIC' },
  { k: 'actual_end_date', l: 'Actual end date', t: 'date', by: 'PIC' }
]

// ── MPP05 · Process audit status (client, Dec 2): one shared screen, no rounds ────────────────────────────────────
// The PIC fills the audit (planned and actual date, OK / NG). OK: the PIC closes the activity; the vendor is not
// involved. NG: the PIC adds the observations (each one goes to the vendor at once); the vendor gives each its action
// plan and target date and sends it to MSIL; the PIC approves or rejects the plan (rejected: back to the vendor). The
// vendor then marks the action Closed with its closure remarks (the closure date is the time it is submitted) and the
// PIC approves or rejects the closure (rejected: only the closure goes back, the approved plan stays) — the same
// plan → closure approvals as Part inspection, on one screen without rounds. Once every observation has its closure
// approved, the PIC closes the activity.
/** An observation is addressed: its plan and its closure approved by the PIC. */
const OBS_ADDRESSED = AND(eq(F('pic_decision'), K('Accept')), eq(F('pic_closure_decision'), K('Accept')))
/**
 * Client, Dec 15: MSIL found the point still open (closure rejected, its remark not yet answered): the vendor gives a
 * new target date and a comment (the accepted action plan stays), with or before closing it again.
 */
const OBS_CLOSURE_REJECTED = AND(eq(F('pic_decision'), K('Accept')), filled(F('pic_closure_remark')), blank(F('pic_closure_decision')))
// Client, Dec 17: the same words as PPVT, Part inspection, OT and OTOP (one vocabulary for action points).
const OBS_STATUSES = ['Awaiting action plan', 'Plan sent back', 'Plan awaiting MSIL', 'Plan accepted: vendor to close', 'Closure awaiting MSIL', 'Closure rejected', 'New target date given', 'Closed on time', 'Closed late']
const MPP5: PpFieldSpec[] = [
  // SAP defect report (integrated table): the latest 10 defects of parts with the same part name, lessons-learnt columns.
  { k: 'sap_defect_history', l: 'Defect history in SAP (lessons learnt)', t: 'button', by: 'System', src: 'sap', sapView: {
    table: 'defect-report', matchColumn: 'part_name', matchPart: 'partName', dateColumn: 'problem_date', limit: 10,
    // The PIC clicks a counter measure to raise it as an NG observation, and ticks each defect's counter measures as
    // implemented at this vendor (or not).
    addTo: { table: 'ng_observations', column: 'observation', fromColumns: ['counter_measure_occurrence', 'countermeasure_outflow'], refColumn: 'sap_ref', by: 'PIC' },
    mark: { label: 'Implemented', on: 'Implemented', off: 'Not implemented', by: 'PIC' }
  } },
  { k: 'audit_planned_date', l: 'Audit planned date', t: 'date', by: 'PIC', vendor: true, fromPlan: 'end' },
  // Client, Dec 13: the PIC's audit date is owed before the PIC submits (a draft save goes without it).
  { k: 'audit_actual_date', l: 'Audit actual date', t: 'date', by: 'PIC', vendor: true, req: true, requiredOnSubmit: true },
  {
    k: 'audit_completed_pending', l: 'Audit completed / pending', t: 'dropdown', o: ['Completed', 'Pending'], by: 'System', src: 'calculated', vendor: true, dash: true, list: true,
    calc: { rules: [{ when: filled(F('audit_actual_date')), value: val('Completed') }], else: val('Pending') }
  },
  { k: 'audit_status', l: 'Audit status', t: 'dropdown', o: ['OK', 'NG'], by: 'PIC', vendor: true, dash: true, list: true },
  // Observations: how many, how many addressed; the next observation number.
  { k: 'audit_obs_count', l: 'Observations', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'ng_observations' }] } } },
  { k: 'audit_obs_open', l: 'Observations not addressed', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: { rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table: 'ng_observations' }], where: { op: 'OR', items: [ne(F('pic_decision'), K('Accept')), ne(F('pic_closure_decision'), K('Accept'))] } } } },
  { k: 'audit_next_point_no', l: 'Next observation number', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: { rules: [], else: { kind: 'math', op: '+', left: F('audit_obs_count'), right: K(1) } } },
  // OK, or NG with every observation addressed: Closed (the PIC closes the activity); NG otherwise: Open.
  {
    k: 'audit_case_status', l: 'Audit case status', t: 'dropdown', o: ['Open', 'Closed'], by: 'System', src: 'calculated', vendor: true, dash: true, list: true, hidden: true,
    calc: { rules: [{ when: eq(F('audit_status'), K('OK')), value: val('Closed') }, { when: AND(eq(F('audit_status'), K('NG')), gt(F('audit_obs_count'), K(0)), eq(F('audit_obs_open'), K(0))), value: val('Closed') }, { when: eq(F('audit_status'), K('NG')), value: val('Open') }], else: val('') }
  },
  {
    k: 'ng_observations', l: 'NG observations', t: 'table', by: 'Vendor', val: true, addRowsBy: ['PIC'],
    frules: [{ when: eq(F('audit_status'), K('NG')), action: 'show' }, { when: eq(F('audit_status'), K('NG')), action: 'makeMandatory' }],
    rowNoun: 'observation',
    cols: [
      { key: 'point_no', label: '#', type: 'number', enteredBy: 'System', autoFill: { from: 'field', key: 'audit_next_point_no' } },
      { key: 'raised_by', label: 'Raised by', type: 'text', enteredBy: 'System', autoFill: { from: 'author' } },
      { key: 'obs_status', label: 'Status', type: 'dropdown', options: OBS_STATUSES, enteredBy: 'System',
        calc: { rules: [
          // Closed on time: by its target date (the new one, when MSIL asked for one); else late.
          { when: AND(OBS_ADDRESSED, OR(blank(F('closure_date')), lt(F('closure_date'), OFFSET(F('revised_target_date'), 1)), AND(blank(F('revised_target_date')), lt(F('closure_date'), OFFSET(F('target_date'), 1))))), value: val('Closed on time') },
          { when: OBS_ADDRESSED, value: val('Closed late') },
          { when: AND(eq(F('pic_decision'), K('Accept')), eq(F('action_status'), K('Closed'))), value: val('Closure awaiting MSIL') },
          { when: AND(eq(F('pic_decision'), K('Accept')), filled(F('pic_closure_remark'))), value: val('Closure rejected') },
          { when: AND(eq(F('pic_decision'), K('Accept')), filled(F('revised_target_date'))), value: val('New target date given') },
          { when: eq(F('pic_decision'), K('Accept')), value: val('Plan accepted: vendor to close') },
          { when: ge(F('_stage'), K(0)), value: val('Plan awaiting MSIL') },
          { when: filled(F('pic_remark')), value: val('Plan sent back') }
        ], else: val('Awaiting action plan') } },
      { key: 'observation', label: 'NG observation', type: 'longText', required: true, enteredBy: 'PIC' },
      // Raised from the SAP defect history: the notification and the counter measure it came from (PIC only).
      { key: 'sap_ref', label: 'From SAP', type: 'text', enteredBy: 'System', hiddenFromVendor: true, showRule: filled(F('sap_ref')) },
      { key: 'action_plan', label: 'Action plan', type: 'longText', enteredBy: 'Vendor', required: true },
      { key: 'target_date', label: 'Target date', type: 'date', enteredBy: 'Vendor', required: true },
      // Only when the target date is after the MRD.
      { key: 'delay_reason', label: 'Delay reason (target date after MRD)', type: 'longText', enteredBy: 'Vendor', showRule: gt(F('target_date'), MRD), requiredRule: gt(F('target_date'), MRD) },
      // The vendor closes the action whenever it is done, also while the PIC decides the plan; fixed once submitted.
      { key: 'action_status', label: 'Action Status', type: 'dropdown', options: ['Closed'], enteredBy: 'Vendor', fillAfterSubmit: true },
      // What was done to close it: given with the Closed status, fixed once submitted.
      { key: 'closure_remarks', label: 'Closure Remarks', type: 'longText', enteredBy: 'Vendor', fillAfterSubmit: true, showRule: eq(F('action_status'), K('Closed')), requiredRule: eq(F('action_status'), K('Closed')) },
      { key: 'closure_date', label: 'Closure Date', type: 'date', enteredBy: 'System', showRule: eq(F('action_status'), K('Closed')), stampOnSubmitOf: 'action_status' },
      // Client, Dec 15: MSIL found the point still open → the vendor's new target date and its comment (the accepted
      // action plan stays); given with or before closing it again, then kept (cleared again by a further rejection).
      { key: 'revised_target_date', label: 'New target date', type: 'date', enteredBy: 'Vendor', fillAfterSubmit: true, showRule: OR(OBS_CLOSURE_REJECTED, filled(F('revised_target_date'))), requiredRule: OBS_CLOSURE_REJECTED },
      { key: 'vendor_comment', label: 'Vendor comment', type: 'longText', enteredBy: 'Vendor', fillAfterSubmit: true, showRule: OR(OBS_CLOSURE_REJECTED, filled(F('vendor_comment'))), requiredRule: OBS_CLOSURE_REJECTED },
      { key: 'pic_decision', label: PLAN_DECISION.label, optionLabels: PLAN_DECISION.optionLabels, type: 'dropdown', options: ACCEPT_REJECT, enteredBy: 'PIC', required: true },
      { key: 'pic_remark', label: 'PIC remark', type: 'longText', enteredBy: 'PIC', showWhen: { column: 'pic_decision', equals: ['Reject'] }, requiredWhen: { column: 'pic_decision', equals: ['Reject'] } },
      // Then the closure: once the vendor marks the action Closed (with remarks), the PIC approves or rejects it.
      { key: 'pic_closure_decision', label: CLOSURE_DECISION.label, optionLabels: CLOSURE_DECISION.optionLabels, type: 'dropdown', options: ACCEPT_REJECT, enteredBy: 'PIC', required: true, showRule: OR(eq(F('action_status'), K('Closed')), filled(F('pic_closure_decision'))) },
      // Client, Dec 13: the day the PIC checked the closure, filled with today once Closed / Open is chosen, editable
      // while deciding; and its comment, also on Closed (optional there, required on Open).
      { key: 'pic_closed_on', label: 'PIC closed on', altLabel: { when: eq(F('pic_closure_decision'), K('Reject')), label: 'PIC checked on' }, type: 'date', enteredBy: 'PIC', showRule: filled(F('pic_closure_decision')), stampDateWhen: filled(F('pic_closure_decision')) },
      { key: 'pic_closure_remark', label: 'PIC closure comment', type: 'longText', enteredBy: 'PIC', showRule: OR(filled(F('pic_closure_decision')), filled(F('pic_closure_remark'))), clearWhenChanged: ['pic_closure_decision'], requiredWhen: { column: 'pic_closure_decision', equals: ['Reject'] } }
    ],
    rowReview: {
      stages: [
        // 1. The action plan and target date.
        // Sent back: an action the vendor already marked Closed opens again too (client, Dec 8: back to "Mark closed").
        { role: 'PIC', decisionColumn: 'pic_decision', acceptValue: 'Accept', rejectValue: 'Reject', columns: ['pic_remark'], commentColumn: 'pic_remark', rejectTo: [{ label: 'Send back to Vendor', to: 'Vendor' }], clearOnReject: ['action_status', 'closure_remarks', 'closure_date'] },
        // 2. The closure: waits for the vendor's Action Status Closed; rejected → only the closure goes back to the vendor.
        { role: 'PIC', decisionColumn: 'pic_closure_decision', acceptValue: 'Accept', rejectValue: 'Reject', columns: ['pic_closed_on', 'pic_closure_remark'], commentColumn: 'pic_closure_remark', rejectTo: [{ label: 'Send back to Vendor', to: 'Vendor' }], waitFor: { column: 'action_status', equals: ['Closed'] }, reopenColumns: ['action_status', 'closure_remarks', 'closure_date', 'revised_target_date', 'vendor_comment'] }
      ],
      // The PIC closes the activity once every observation is addressed (not on the plans alone).
      approveWhenClosed: false,
      reviewerAddsRows: true,
      sendEachRow: true,
      // A plan sent back goes again only once the vendor has changed it (client, Dec 8).
      mustChangeOnResend: ['action_plan'],
      fillerEditsWhilePending: true
    },
    rowStatus: { column: 'obs_status', tones: { 'Awaiting action plan': 'neutral', 'Plan sent back': 'warning', 'Plan awaiting MSIL': 'accent', 'Plan accepted: vendor to close': 'accent', 'Closure awaiting MSIL': 'accent', 'Closure rejected': 'warning', 'New target date given': 'accent', 'Closed on time': 'success', 'Closed late': 'warning' } }
  }
]

// ── MPP07 / SOP · Homologation marking confirmation (a flow; camera status as a table, one row per cycle) ─────────
// PIC fields: Homologation applicable → Regulatory marking applicable; the Vendor's: Camera available.
// Camera status table (Vendor, the PIC verifies), one row per update / verification cycle, columns appear as they apply:
//   Camera already considered? No → target date (to consider) + remarks.
//   Camera type (OCR / Image) only when the camera is available (PIC) and considered; then Camera implemented?
//   Implemented No → implementation target date. MSIL verification (PIC) once "implemented" is answered.
//   A target date passed without the camera being implemented, or verification "Not implemented" → reason for delay,
//   action plan and revised target date (the loop: the next row records the next attempt). Every row keeps a history
//   of who changed what, so earlier statuses stay visible.
// E-Doc deviation — a pop-up only (PIC; never shown to the vendor): on the latest row, not considered and no target
//   date by the MRD (OTOP), or not implemented and verification Not implemented, or still not implemented after the MRD.
const HOMOLOG_APPLICABLE = eq(F('homologation_applicable'), K('Y'))
const REG_MARKING = AND(HOMOLOG_APPLICABLE, eq(F('regulatory_marking_applicable'), K('Y')))
const CAM = 'camera_status'
/** Camera available = No: the camera journey (the status table) applies. Yes ends it there. */
const CAM_NEEDED = AND(REG_MARKING, eq(F('camera_available'), K('N')))
const YES_NO = ['Yes', 'No']
const rConsideredNo = eq(F('considered'), K('No'))
const rTypeShown = eq(F('considered'), K('Yes'))
const rImplNo = eq(F('implemented'), K('No'))
const rDelayed = OR(
  eq(F('msil_verification'), K('Not implemented')),
  AND(rImplNo, filled(F('impl_target_date')), lt(F('impl_target_date'), TODAY)),
  AND(rConsideredNo, filled(F('consider_target_date')), lt(F('consider_target_date'), TODAY))
)
const last = (col: string) => F(`${CAM}.${col}`)
export const HOMOLOG_DEVIATION_WHEN = AND(
  CAM_NEEDED,
  OR(
    AND(eq(last('considered'), K('No')), OR(blank(last('consider_target_date')), gt(last('consider_target_date'), MRD))),
    AND(eq(last('implemented'), K('No')), eq(last('msil_verification'), K('Not implemented'))),
    // The MRD (OTOP) has passed and the camera is still not verified as implemented.
    AND(filled(F(CAM)), gt(TODAY, MRD), ne(last('msil_verification'), K('Implemented')))
  )
)
const homShow = (when: ConditionNode): FieldRule[] => [{ when, action: 'show' }, { when, action: 'makeMandatory' }]
// The implementation cycle, as rounds: a cycle that is not done (not considered, not implemented, or MSIL verification
// Not implemented) gets the vendor's reason, action plan and revised target date — that opens the next cycle at once.
/** Open while marking applies, a cycle exists and the camera is not verified Implemented (nor closed by a deviation). */
const CAM_OPEN = AND(CAM_NEEDED, filled(F(CAM)), ne(last('msil_verification'), K('Implemented')), OR(blank(F('deviation_raised')), eq(F('deviation_raised'), K('No'))))
const CAM_NEXT_CYCLE = AND(CAM_NEEDED, filled(last('revised_target_date')), ne(last('msil_verification'), K('Implemented')))
/** MSIL found it not implemented and the vendor has not yet given the revised plan. */
const CAM_NOT_IMPLEMENTED = AND(CAM_NEEDED, eq(last('msil_verification'), K('Not implemented')), blank(last('revised_target_date')))
/**
 * The vendor's turn: the PIC marked homologation and regulatory marking applicable and the vendor has not yet said
 * whether the camera is available / considered, or MSIL found it not implemented (the vendor owes the revised plan).
 */
const CAM_VENDOR_NEEDED = OR(AND(REG_MARKING, blank(F('camera_available'))), AND(CAM_NEEDED, blank(last('considered'))), CAM_NOT_IMPLEMENTED)
/** Approve: not applicable (homologation or marking N), the camera is available, or the camera case is closed (verified, or by a deviation). */
const HOMOLOG_DONE = OR(eq(F('homologation_applicable'), K('N')), AND(HOMOLOG_APPLICABLE, eq(F('regulatory_marking_applicable'), K('N'))), AND(REG_MARKING, eq(F('camera_available'), K('Y'))), eq(F('camera_case_status'), K('Closed')))
const DELAY_REASONS = ['Camera already planned but delay in implementation', 'SC approval pending', 'SC approved, vendor implementation pending']
const HOMOLOG: PpFieldSpec[] = [
  { k: 'homologation_applicable', l: 'Homologation applicable', t: 'yesNo', by: 'PIC', req: true, vendor: true, dash: true, list: true },
  { k: 'regulatory_marking_applicable', l: 'Regulatory marking applicable', t: 'yesNo', by: 'PIC', vendor: true, frules: homShow(HOMOLOG_APPLICABLE) },
  // The vendor's (client point 189), answered after the PIC's two answers — also on a form already submitted.
  { k: 'camera_available', l: 'Camera available', t: 'yesNo', by: 'Vendor', val: true, vendor: true, frules: [...homShow(REG_MARKING), { when: REG_MARKING, action: 'makeEditable' }] },
  {
    k: CAM, l: 'Camera status', t: 'table', by: 'Vendor', val: true, minRows: 1, maxRows: 1, logRows: true, rowNoun: 'cycle',
    // One card per cycle (Round n · Camera check); earlier cycles locked; the next opens on the vendor's revised plan.
    lockEarlierRows: true, groupTitles: { first: 'Camera check', next: 'Camera check' },
    nextRow: { when: CAM_NEXT_CYCLE },
    // The vendor keeps updating rows after submission (each change is logged per row).
    // Only when the camera is not available (Yes ends the journey at "Camera available").
    frules: [...homShow(CAM_NEEDED), { when: CAM_NEEDED, action: 'makeEditable' }],
    cols: [
      // Each column appears (and is mandatory) once its condition applies: considered No → target date + remarks;
      // Yes → camera type → implemented; implemented No → its target date; MSIL verification only once implemented is
      // Yes (client, Nov 26); not implemented / a target date passed → reason for delay, action plan, revised target date.
      { key: 'considered', label: 'Camera already considered', type: 'dropdown', options: YES_NO, required: true },
      { key: 'consider_target_date', label: 'Target date', type: 'date', showRule: rConsideredNo, requiredRule: rConsideredNo },
      { key: 'consider_remarks', label: 'Remarks', type: 'text', showRule: rConsideredNo },
      { key: 'camera_type', label: 'Camera type', type: 'dropdown', options: ['OCR', 'Image'], showRule: rTypeShown, requiredRule: rTypeShown },
      { key: 'implemented', label: 'Camera implemented', type: 'dropdown', options: YES_NO, showRule: filled(F('camera_type')), requiredRule: filled(F('camera_type')) },
      { key: 'impl_target_date', label: 'Target date (implementation)', type: 'date', showRule: rImplNo, requiredRule: rImplNo },
      { key: 'msil_verification', label: 'MSIL verification completed', type: 'dropdown', options: ['Implemented', 'Not implemented'], enteredBy: 'PIC', showRule: eq(F('implemented'), K('Yes')) },
      { key: 'delay_category', label: 'Reason for delay', type: 'dropdown', options: DELAY_REASONS, showRule: rDelayed, requiredRule: rDelayed },
      { key: 'reason_for_delay', label: 'Reason for delay (details)', type: 'text', showRule: rDelayed },
      { key: 'action_plan', label: 'Action plan', type: 'text', showRule: rDelayed, requiredRule: rDelayed },
      { key: 'revised_target_date', label: 'Revised target date', type: 'date', showRule: rDelayed, requiredRule: rDelayed }
    ]
  },
  { k: 'camera_case_status', l: 'Camera case status', t: 'dropdown', o: ['Open', 'Closed'], by: 'System', src: 'calculated', vendor: true, dash: true, list: true, hidden: true, calc: { rules: [{ when: CAM_OPEN, value: val('Open') }, { when: AND(CAM_NEEDED, filled(F(CAM))), value: val('Closed') }], else: val('') } },
  // Latest verification, for lists and dashboards.
  { k: 'msil_verification_latest', l: 'MSIL verification (latest)', t: 'dropdown', o: ['Implemented', 'Not implemented'], by: 'System', src: 'calculated', vendor: true, dash: true, list: true, hidden: true, calc: { rules: [], else: { kind: 'operand', operand: last('msil_verification') } } },
  // Deviation answers: PIC only, entered in the pop-up (DeviationTrigger.popupOnly) and never shown to the vendor.
  { k: 'deviation_raised', l: 'Deviation raised', t: 'dropdown', o: ['Yes', 'No', 'Not applicable'], by: 'PIC' },
  { k: 'e_doc_number', l: 'E-Doc number', t: 'text', by: 'PIC', search: true },
  { k: 'e_doc_approval_status', l: 'E-Doc approval status', t: 'dropdown', o: ['Approved', 'Under approval', 'Rejected'], by: 'PIC', dash: true }
]
const HOMOLOG_CONFIG: PpActivityConfig = {
  fields: HOMOLOG,
  // No Approve while the camera is not verified (or marking applicability not answered); the vendor gets the form back
  // whenever it is the vendor's turn (camera availability / status, or a revised plan after "Not implemented").
  approveWhen: HOMOLOG_DONE,
  approveHint: 'Approve appears once marking is not applicable, the camera is available, or MSIL verification says Implemented (or the deviation is answered).',
  sendBackWhen: { when: CAM_VENDOR_NEEDED, comment: 'Homologation marking: give camera available and the camera status (or, after "Not implemented", the reason for delay, action plan and revised target date), then submit.' },
  // The camera table carries its own reason for delay.
  delayPopup: false,
  deviation: {
    when: HOMOLOG_DEVIATION_WHEN,
    title: 'Deviation — homologation camera',
    message: 'The camera is not considered with a target date by the MRD, or it is not implemented and MSIL verification says Not implemented, or it is still not implemented after the MRD. Was a deviation raised? If Yes, enter the E-Doc number and its approval status.',
    edocField: 'e_doc_number',
    statusField: 'e_doc_approval_status',
    raisedField: 'deviation_raised',
    manualStatus: true,
    fetchStatus: false,
    // On the form too (PIC only, hidden from the vendor), as well as in the pop-up.
    popupOnly: false,
    approvalChain: false,
    enteredBy: 'PIC'
  }
}

// ── SOP15 · PPVT confirmation — verification cycles (client sheet "PPVT", Nov 30) ──
// One card per cycle (PPVT, Re-PPVT 1, …). Every part is Vendor scope; the PIC marks selected parts MSIL scope (the
// Vendor never sees the scope).
// Step 1 (Vendor): this model's volume / day, the other model's volume / day (shared line), capacity observed / day,
//   PPVT target date, quality OK / NG. Total volume = this + other; capacity status = observed ≥ total ? OK : NG;
//   overall = OK / Capacity NG / Quality NG / Both NG; PPVT status Done / Not Done.
// Step 2 (Vendor): Capacity NG → issue, shortage / day (observed − total), action plan, target date. Quality NG → issue
//   (point-wise), action plan, rejection %, target date.
// MSIL scope: in parallel the PIC records the same measurements (volumes, capacity observed, quality OK / NG, issues,
//   rejection %); the PIC's result is final; the plans and target dates stay the Vendor's.
// PIC classification of an NG cycle: requirement (Re-PPVT / Countermeasure Verification / OK As It Is), current status,
//   capacity / quality NG c/m category, current status of the NG case (Open / Closed); the Vendor gives the target date
//   if pending and the actual dates of the c/m. Re-PPVT or Countermeasure Verification → the next cycle starts and the
//   Vendor repeats steps 1 and 2; OK As It Is → the case ends. Every cycle's data is kept.
const P1 = '1 · Part setup'
const P2 = '2 · Verification cycles'
const P5 = '3 · Result'
const NG_STATUSES = ['OK', 'Capacity NG', 'Quality NG', 'Both NG']
const CAP_CM = ['Additional facility installed', 'Additional working hours (not three shifts)', 'Additional shift ("third shift")', 'Already working in three shifts', 'Process optimisation', 'Additional manpower deployed', 'Vendor efficiency more than 80%', 'Others']
const QUAL_CM = ['Part correction', 'Process correction', 'Both']
const MSIL_SCOPE = eq(F('msil_scope'), K('MSIL scope'))
const SELF = 'ppvt_self'
const MSIL = 'ppvt_msil'
const CYCLES = 'reverification_cycles'
// The PIC's check is final for MSIL-scope parts once recorded for the cycle; otherwise the Vendor's. "table.column" = latest row.
const PIC_FINAL = AND(MSIL_SCOPE, filled(F(`${MSIL}.overall_status`)))
const finalOf = (col: string): CalcSpec => ({
  rules: [{ when: PIC_FINAL, value: { kind: 'operand', operand: F(`${MSIL}.${col}`) } }],
  else: { kind: 'operand', operand: F(`${SELF}.${col}`) }
})
const FINAL = F('final_ppvt_status')
const fNg = AND(filled(FINAL), ne(FINAL, K('OK')))
const fCap = OR(eq(FINAL, K('Capacity NG')), eq(FINAL, K('Both NG')))
const fQual = OR(eq(FINAL, K('Quality NG')), eq(FINAL, K('Both NG')))
// Row conditions (a field operand reads the row's own cell first).
const rCap = eq(F('capacity_status'), K('NG'))
const rQual = eq(F('quality_status'), K('NG'))
// The Vendor's row: its own NG, or the PIC's (MSIL scope) — the Vendor then owes the plan and target date.
const vCap = OR(rCap, AND(PIC_FINAL, fCap))
const vQual = OR(rQual, AND(PIC_FINAL, fQual))
const REQ = F(`${CYCLES}.requirement`)
const ACTING = OR(eq(F('requirement'), K('Re-PPVT')), eq(F('requirement'), K('Countermeasure Verification')))
// The latest cycle is classified (one classification row per cycle).
const CLASSIFIED = AND(filled(REQ), eq(F('cycle_rows'), F('ppvt_rows')))
// The Vendor has given the plans' target dates for the cycle's NG (also an NG only the PIC found).
const PLANS_GIVEN = AND(
  OR(AND(ne(FINAL, K('Capacity NG')), ne(FINAL, K('Both NG'))), filled(F(`${SELF}.capacity_target_date`))),
  OR(AND(ne(FINAL, K('Quality NG')), ne(FINAL, K('Both NG'))), filled(F(`${SELF}.quality_target_date`)))
)
// The PIC asked for a Re-PPVT or a countermeasure verification on the NG cycle → the next cycle.
const NEW_CYCLE = AND(fNg, PLANS_GIVEN, CLASSIFIED, OR(eq(REQ, K('Re-PPVT')), eq(REQ, K('Countermeasure Verification'))))
const CASE_CLOSED = eq(F('ppvt_case_status'), K('Closed'))
const show = (when: ConditionNode): FieldRule[] => [{ when, action: 'show' }]
const countOf = (table: string): CalcSpec => ({ rules: [], else: { kind: 'aggregate', fn: 'count', sources: [{ table }] } })
// The measurement columns, shared by the Vendor's row and the PIC's (MSIL scope).
const measureCols = (): TableColumn[] => [
  { key: 'volume_current', label: 'Volume / day — this model', type: 'number', required: true },
  { key: 'volume_other', label: 'Volume / day — other model (shared line)', type: 'number' },
  {
    key: 'volume_total', label: 'Total volume required / day', type: 'number', enteredBy: 'System',
    calc: { rules: [
      { when: AND(filled(F('volume_current')), filled(F('volume_other'))), value: { kind: 'math', op: '+', left: F('volume_current'), right: F('volume_other') } },
      { when: filled(F('volume_current')), value: { kind: 'operand', operand: F('volume_current') } }
    ] }
  },
  { key: 'capacity_observed', label: 'Capacity observed / day (actual volume / 16 hrs at 80% efficiency)', type: 'number', required: true },
  {
    key: 'capacity_status', label: 'Capacity status', type: 'dropdown', options: ['OK', 'NG'], enteredBy: 'System',
    calc: { rules: [
      { when: AND(filled(F('capacity_observed')), filled(F('volume_total')), ge(F('capacity_observed'), F('volume_total'))), value: val('OK') },
      { when: AND(filled(F('capacity_observed')), filled(F('volume_total'))), value: val('NG') }
    ] }
  },
  { key: 'quality_status', label: 'Quality status', type: 'dropdown', options: ['OK', 'NG'], required: true },
  {
    key: 'overall_status', label: 'Overall PPVT status', type: 'dropdown', options: NG_STATUSES, enteredBy: 'System',
    calc: { rules: [
      { when: AND(rCap, rQual), value: val('Both NG') },
      { when: AND(rCap, eq(F('quality_status'), K('OK'))), value: val('Capacity NG') },
      { when: AND(eq(F('capacity_status'), K('OK')), rQual), value: val('Quality NG') },
      { when: AND(eq(F('capacity_status'), K('OK')), eq(F('quality_status'), K('OK'))), value: val('OK') }
    ] }
  }
]
const shortageOf = (when: ConditionNode): TableColumn => ({
  key: 'shortage', label: 'Shortage / day (observed − total)', type: 'number', enteredBy: 'System', showRule: when,
  calc: { rules: [{ when: AND(filled(F('capacity_observed')), filled(F('volume_total'))), value: { kind: 'math', op: '-', left: F('capacity_observed'), right: F('volume_total') } }] }
})
// Steps 1–2 · the Vendor's PPVT, one row per cycle.
const SELF_COLS: TableColumn[] = [
  ...measureCols().slice(0, 4),
  { key: 'target_date', label: 'PPVT target date', type: 'date', required: true },
  ...measureCols().slice(4),
  { key: 'capacity_issue', label: 'Capacity NG issue', type: 'longText', showRule: vCap, requiredRule: rCap },
  shortageOf(vCap),
  { key: 'capacity_action_plan', label: 'Capacity action plan', type: 'longText', showRule: vCap, requiredRule: vCap },
  { key: 'capacity_target_date', label: 'Capacity target date', type: 'date', showRule: vCap, requiredRule: vCap },
  { key: 'quality_issue', label: 'Quality issue (point-wise)', type: 'longText', showRule: vQual, requiredRule: rQual },
  { key: 'quality_action_plan', label: 'Quality action plan', type: 'longText', showRule: vQual, requiredRule: vQual },
  { key: 'rejection_pct', label: 'Rejection %', type: 'number', showRule: vQual, requiredRule: rQual },
  { key: 'quality_target_date', label: 'Quality target date', type: 'date', showRule: vQual, requiredRule: vQual }
]
// MSIL scope · the PIC's own PPVT in the cycle; the plans and target dates stay the Vendor's.
const MSIL_COLS: TableColumn[] = [
  ...measureCols(),
  { key: 'capacity_issue', label: 'Capacity NG issue', type: 'longText', showRule: rCap, requiredRule: rCap },
  shortageOf(rCap),
  { key: 'quality_issue', label: 'Quality issue (point-wise)', type: 'longText', showRule: rQual, requiredRule: rQual },
  { key: 'rejection_pct', label: 'Rejection %', type: 'number', showRule: rQual, requiredRule: rQual }
]
const PPVT: PpFieldSpec[] = [
  // 1 · Part setup (PIC, part no., part name and vendor head the form).
  { k: 'qa_department', l: 'QA department', t: 'text', by: 'System', src: 'calculated', vendor: true, section: P1, calc: { rules: [], else: { kind: 'operand', operand: { kind: 'part', attr: 'section' } } } },
  { k: 'sc', l: 'SC', t: 'text', by: 'System', src: 'calculated', vendor: true, section: P1, calc: { rules: [], else: { kind: 'operand', operand: { kind: 'part', attr: 'attrs.supply_chain_dept' } } } },
  { k: 'msil_scope', l: 'MSIL scope or Vendor scope', t: 'dropdown', o: ['Vendor scope', 'MSIL scope'], by: 'PIC', section: P1, dash: true, list: true, hiddenFrom: { roles: ['Vendor'] } },
  // Cycles (calculated, not shown): how many cycles there are and how many are classified.
  { k: 'ppvt_rows', l: 'PPVT cycles', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: countOf(SELF) },
  { k: 'cycle_rows', l: 'Classified cycles', t: 'number', by: 'System', src: 'calculated', hidden: true, calc: countOf(CYCLES) },
  // Steps 1–2 · The Vendor's PPVT: one card per cycle.
  {
    k: SELF, l: 'PPVT details — Vendor', t: 'table', by: 'Vendor', val: true, section: P2, maxRows: 1, logRows: true, layout: 'form', rowNoun: 'PPVT',
    lockEarlierRows: true, groupTitles: { first: 'PPVT', next: 'Re-PPVT {n}' },
    nextRow: { when: NEW_CYCLE, sendBack: 'Next verification cycle: repeat the PPVT (steps 1 and 2) and enter the fresh results.' },
    cols: SELF_COLS
  },
  {
    k: 'ppvt_status', l: 'PPVT status', t: 'dropdown', o: ['Not Done', 'Done'], by: 'System', src: 'calculated', vendor: true, dash: true, list: true, section: P2,
    calc: { rules: [{ when: filled(F(`${SELF}.overall_status`)), value: val('Done') }], else: val('Not Done') }
  },
  // MSIL scope · The PIC's own PPVT in each cycle. Never shown to the Vendor.
  {
    k: MSIL, l: 'PPVT — MSIL PIC check', t: 'table', by: 'PIC', section: P2, maxRows: 1, logRows: true, layout: 'form', rowNoun: 'check',
    lockEarlierRows: true, nextRow: { when: AND(MSIL_SCOPE, NEW_CYCLE) }, showUnderGroupsOf: SELF, groupOffset: 0, compareWith: SELF,
    hiddenFrom: { roles: ['Vendor'] },
    frules: [...show(MSIL_SCOPE), { when: MSIL_SCOPE, action: 'makeEditable' }],
    cols: MSIL_COLS
  },
  // The PIC's classification of each NG cycle; the Vendor sees only the dates it gives.
  {
    k: CYCLES, l: 'PIC classification', t: 'table', by: 'PIC', alsoBy: ['Vendor'], vendor: true, section: P2, logRows: true, layout: 'form', rowNoun: 'classification', maxRows: 1,
    lockEarlierRows: true, showUnderGroupsOf: SELF, groupOffset: 0,
    // A row for every NG cycle (cycle n ↔ row n).
    nextRow: { when: AND(fNg, lt(F('cycle_rows'), F('ppvt_rows'))) },
    // The Vendor sees this table only for its dates, i.e. once the PIC asks for an action (not "OK As It Is").
    hiddenFrom: { roles: ['Vendor'], when: AND(ne(REQ, K('Re-PPVT')), ne(REQ, K('Countermeasure Verification'))) },
    frules: [...show(OR(fNg, filled(F(CYCLES)))), { when: OR(fNg, filled(F(CYCLES))), action: 'makeEditable' }],
    cols: [
      { key: 'requirement', label: 'Requirement (Re-PPVT / Countermeasure Verification / OK As It Is)', type: 'dropdown', options: ['Re-PPVT', 'Countermeasure Verification', 'OK As It Is'], enteredBy: 'PIC', hiddenFromVendor: true },
      { key: 'current_status', label: 'Current status (description)', type: 'longText', enteredBy: 'PIC', hiddenFromVendor: true },
      { key: 'capacity_cm_category', label: 'Capacity NG c/m category', type: 'dropdown', options: CAP_CM, enteredBy: 'PIC', hiddenFromVendor: true, showRule: fCap },
      { key: 'quality_concern_category', label: 'Quality NG c/m category', type: 'dropdown', options: QUAL_CM, enteredBy: 'PIC', hiddenFromVendor: true, showRule: fQual },
      { key: 'case_status', label: 'Current status for PPVT NG case', type: 'dropdown', options: ['Open', 'Closed'], enteredBy: 'PIC', hiddenFromVendor: true },
      { key: 'target_date_if_pending', label: 'Target date (if pending)', type: 'date', enteredBy: 'Vendor', showRule: ACTING },
      { key: 'capacity_impl_date', label: 'Actual date for capacity NG c/m', type: 'date', enteredBy: 'Vendor', showRule: AND(fCap, ACTING) },
      { key: 'quality_impl_date', label: 'Actual date for quality NG c/m', type: 'date', enteredBy: 'Vendor', showRule: AND(fQual, ACTING) }
    ]
  },
  {
    k: 'vendor_accuracy', l: 'Vendor accuracy %', t: 'percent', by: 'System', src: 'calculated', dash: true, section: P5, hiddenFrom: { roles: ['Vendor'] }, frules: show(PIC_FINAL),
    calc: { rules: [{ when: PIC_FINAL, value: { kind: 'matchPct', pairs: (['volume_current', 'volume_other', 'capacity_observed', 'capacity_status', 'quality_status', 'overall_status', 'shortage', 'rejection_pct'] as const).map((c) => [`${SELF}.${c}`, `${MSIL}.${c}`] as [string, string]) } }] }
  },
  // Final result of the latest cycle: the PIC's for MSIL-scope parts (once recorded), else the Vendor's. The Vendor sees
  // it only where the PIC found otherwise (then the Vendor plans against it).
  { k: 'final_ppvt_status', l: 'Final PPVT status', t: 'dropdown', o: NG_STATUSES, by: 'System', src: 'calculated', vendor: true, dash: true, list: true, section: P5, hiddenFrom: { roles: ['Vendor'], when: OR(blank(FINAL), eq(FINAL, F(`${SELF}.overall_status`))) }, calc: finalOf('overall_status') },
  {
    k: 'final_ppvt_result', l: 'Final PPVT result', t: 'dropdown', o: ['OK', 'NG'], by: 'System', src: 'calculated', dash: true, list: true, section: P5, hiddenFrom: { roles: ['Vendor'] },
    calc: { rules: [{ when: eq(FINAL, K('OK')), value: val('OK') }, { when: fNg, value: val('NG') }] }
  },
  { k: 'final_shortage_per_day', l: 'Final shortage / day', t: 'number', by: 'System', src: 'calculated', dash: true, section: P5, hiddenFrom: { roles: ['Vendor'] }, calc: finalOf('shortage'), frules: show(fCap) },
  // Closure: OK (for MSIL scope: the PIC's) closes the case, and so do "OK As It Is" or the PIC's "Closed" on the latest
  // NG cycle; otherwise it stays Open while cycles continue.
  {
    k: 'ppvt_case_status', l: 'PPVT case status', t: 'dropdown', o: ['Not done', 'Open', 'Closed'], by: 'System', src: 'calculated', vendor: true, dash: true, list: true, section: P5,
    calc: {
      rules: [
        { when: AND(eq(FINAL, K('OK')), OR(ne(F('msil_scope'), K('MSIL scope')), filled(F(`${MSIL}.overall_status`)))), value: val('Closed') },
        { when: AND(fNg, CLASSIFIED, eq(REQ, K('OK As It Is'))), value: val('Closed') },
        { when: AND(fNg, CLASSIFIED, eq(F(`${CYCLES}.case_status`), K('Closed'))), value: val('Closed') },
        { when: AND(blank(FINAL), lt(F('ppvt_rows'), K(2))), value: val('Not done') }
      ],
      else: val('Open')
    }
  }
]
const PPVT_CONFIG: PpActivityConfig = {
  name: 'PPVT confirmation',
  fields: PPVT,
  // A closed case is complete: the whole form becomes read-only.
  lockWhen: CASE_CLOSED,
  approveWhen: ne(F('ppvt_case_status'), K('Open')),
  // The PIC found an NG the Vendor has no plan for (MSIL scope): back to the Vendor for the plan and target date(s).
  sendBackWhen: {
    when: AND(PIC_FINAL, OR(AND(fCap, blank(F(`${SELF}.capacity_target_date`))), AND(fQual, blank(F(`${SELF}.quality_target_date`))))),
    comment: 'MSIL PPVT check found NG: give the action plan and target date(s), then submit.'
  },
  testScenarios: [
    { id: 'pv-1', name: '1 · Vendor scope, capacity and quality OK → Done and closed; no NG columns, no classification', mrd: '2027-01-15', today: '2026-11-30', input: { msil_scope: 'Vendor scope', ppvt_self: [{ volume_current: 675, volume_other: 100, capacity_observed: 800, target_date: '2026-11-20', quality_status: 'OK' }] }, expect: { values: { 'ppvt_self.volume_total': 775, 'ppvt_self.capacity_status': 'OK', 'ppvt_self.overall_status': 'OK', ppvt_status: 'Done', ppvt_case_status: 'Closed', final_ppvt_result: 'OK' }, hidden: ['reverification_cycles', 'ppvt_msil'] } },
    { id: 'pv-2', name: '2 · Capacity NG + quality NG → Both NG; shortage 600 − 775 = −175; classification opens; case Open', mrd: '2027-01-15', today: '2026-11-30', input: { ppvt_self: [{ volume_current: 675, volume_other: 100, capacity_observed: 600, quality_status: 'NG' }] }, expect: { values: { 'ppvt_self.capacity_status': 'NG', 'ppvt_self.overall_status': 'Both NG', 'ppvt_self.shortage': -175, ppvt_case_status: 'Open', final_ppvt_status: 'Both NG' }, visible: ['reverification_cycles'] } },
    { id: 'pv-3', name: '3 · Capacity NG, quality OK → Capacity NG', mrd: '2027-01-15', today: '2026-11-30', input: { ppvt_self: [{ volume_current: 675, volume_other: 100, capacity_observed: 600, quality_status: 'OK' }] }, expect: { values: { 'ppvt_self.overall_status': 'Capacity NG' } } },
    { id: 'pv-4', name: '4 · Capacity OK, quality NG → Quality NG', mrd: '2027-01-15', today: '2026-11-30', input: { ppvt_self: [{ volume_current: 675, volume_other: 100, capacity_observed: 800, quality_status: 'NG' }] }, expect: { values: { 'ppvt_self.overall_status': 'Quality NG', 'ppvt_self.capacity_status': 'OK' } } },
    { id: 'pv-5', name: '5 · No shared line: total = this model\'s volume', mrd: '2027-01-15', today: '2026-11-30', input: { ppvt_self: [{ volume_current: 675, capacity_observed: 675, quality_status: 'OK' }] }, expect: { values: { 'ppvt_self.volume_total': 675, 'ppvt_self.overall_status': 'OK' } } },
    { id: 'pv-6', name: '6 · MSIL scope: Vendor OK, PIC capacity NG → the PIC decides: Capacity NG, case Open', mrd: '2027-01-15', today: '2026-11-30', input: { msil_scope: 'MSIL scope', ppvt_self: [{ volume_current: 675, capacity_observed: 700, quality_status: 'OK' }], ppvt_msil: [{ volume_current: 675, capacity_observed: 600, quality_status: 'OK' }] }, expect: { values: { final_ppvt_status: 'Capacity NG', final_ppvt_result: 'NG', ppvt_case_status: 'Open' }, visible: ['reverification_cycles', 'ppvt_msil'] } },
    { id: 'pv-7', name: '7 · MSIL scope: Vendor quality NG, PIC OK → the PIC decides: closed', mrd: '2027-01-15', today: '2026-11-30', input: { msil_scope: 'MSIL scope', ppvt_self: [{ volume_current: 675, capacity_observed: 700, quality_status: 'NG' }], ppvt_msil: [{ volume_current: 675, capacity_observed: 700, quality_status: 'OK' }] }, expect: { values: { final_ppvt_status: 'OK', ppvt_case_status: 'Closed' } } },
    { id: 'pv-8', name: '8 · NG cycle, PIC: OK As It Is → the case ends (closed)', mrd: '2027-01-15', today: '2026-11-30', input: { ppvt_self: [{ volume_current: 675, capacity_observed: 800, quality_status: 'NG', quality_target_date: '2026-12-10' }], reverification_cycles: [{ requirement: 'OK As It Is' }] }, expect: { values: { final_ppvt_result: 'NG', ppvt_case_status: 'Closed' } } },
    { id: 'pv-9', name: '9 · Re-PPVT cycle OK → closed', mrd: '2027-01-15', today: '2026-11-30', input: { ppvt_self: [{ volume_current: 675, capacity_observed: 800, quality_status: 'NG', quality_target_date: '2026-12-10' }, { volume_current: 675, capacity_observed: 800, quality_status: 'OK' }], reverification_cycles: [{ requirement: 'Re-PPVT' }] }, expect: { values: { final_ppvt_result: 'OK', ppvt_case_status: 'Closed', ppvt_rows: 2 } } },
    { id: 'pv-10', name: '10 · Countermeasure verification cycle started, not done yet → case Open', mrd: '2027-01-15', today: '2026-11-30', input: { ppvt_self: [{ volume_current: 675, capacity_observed: 600, quality_status: 'OK', capacity_target_date: '2026-12-10' }, {}], reverification_cycles: [{ requirement: 'Countermeasure Verification' }] }, expect: { values: { ppvt_case_status: 'Open', ppvt_status: 'Not Done' } } }
  ] as TestScenario[]
}

/**
 * Takes an activity's fields off the input form but keeps them as data-only (system-fed, for the dashboards), so the
 * activity has no input screen. The Admin can put any of them back on the form, or add new ones, in the Builder.
 */
const asDataOnly = (specs: PpFieldSpec[]): PpFieldSpec[] =>
  specs.map((s) => ({ ...s, by: 'System', src: !s.src || s.src === 'manual' ? 'sap' : s.src, val: false, req: false, dash: true, dataOnly: true }))
const sheetFields = (id: string) => EPMP_ACTIVITIES.find((a) => a.id === id)?.fields ?? []

/** Mark which of the activity's fields the vendor can see ('all' or a list of keys); vendor-entered fields are always visible. */
const vendorSees = (specs: PpFieldSpec[], keys: string[] | 'all'): PpFieldSpec[] =>
  specs.map((s) => (keys === 'all' || keys.includes(s.k) ? { ...s, vendor: true } : s))

/** `end` must be on or after `start` (both date fields of the form). */
function endAfterStart(id: string, end: string, start: string, endLabel: string, startLabel: string, severity: 'block' | 'warn' = 'block'): ValidationRule {
  return { id, scope: 'fields', left: [], op: '>=', right: [], type: 'compare', field: end, compareTo: F(start), message: `${endLabel} must be on or after ${startLabel}`, severity }
}
export const PP_FIELD_CONFIG: Record<string, PpActivityConfig> = {
  'pp-9': PP9_CONFIG,
  // OTOP status: the OT pattern (vendor dates, system status, PIC may turn it Non-OTOP, reasons table, E-Doc).
  'mpp-1': MPP1_CONFIG,
  'pp-1': { fields: vendorSees(PP1, 'all') },
  // An end date is never before its start date (client point 181); system-fed actuals only warn.
  'pp-2': {
    name: 'Spec meeting confirmation', fields: PP2, vendorTimeline: true,
    validationRules: [
      endAfterStart('pp2-plan', 'planned_finish_date', 'planned_start_date', 'Planned finish date', 'Planned start date'),
      endAfterStart('pp2-sap', 'sap_actual_end_date', 'actual_start_date', 'SAP actual end date', 'Actual start date', 'warn'),
      endAfterStart('pp2-enovia', 'enovia_actual_end_date', 'actual_start_date', 'Enovia actual end date', 'Actual start date', 'warn')
    ]
  },
  // Agree + Disagree + Not applicable must equal Total for every SOR category.
  'pp-3': { fields: vendorSees(PP3, []), validationRules: [{ id: 'pp3-sum', scope: { tableField: 'sor_categories' }, left: ['agree', 'disagree', 'not_applicable'], op: '=', right: ['total'] }] },
  'pp-4': { fields: PP4 },
  'pp-5': { fields: vendorSees(PP5, 'all') },
  // Mizenboshi: Accepted + Rejected + Pending (the item-status row) must add up to the count of points.
  'pp-6': {
    fields: PP6,
    showApplicability: true,
    validationRules: [{
      // The message is generated with the numbers, e.g. "Accepted + Rejected by Engineering + Pending reply from Engineering (13) must equal Count of Mizenboshi points (14)".
      id: 'pp6-sum', scope: 'fields', left: [`${MIZ_TABLE}.accepted`, `${MIZ_TABLE}.rejected`, `${MIZ_TABLE}.pending`], op: '=', right: ['count_of_mizenboshi_items']
    },
    endAfterStart('pp6-plan', 'planned_end_date', 'planned_start_date', 'Planned end date', 'Planned start date'),
    endAfterStart('pp6-actual', 'actual_end_date', 'actual_start_date', 'Actual end date', 'Actual start date')]
  },
  // Parts list with deviations & special parts list: no input screen (data-only for now), PP and MPP.
  'pp-16': { fields: asDataOnly(sheetFields('pp-16')) },
  'mpp-11': { fields: asDataOnly(sheetFields('mpp-11')) },
  'mpp-5': {
    fields: MPP5, showApplicability: true,
    headline: { field: 'audit_status', label: 'Process audit', bad: ['NG'], good: ['OK'] },
    // The PIC fills the audit and closes the activity; the vendor works on the observations on the same screen.
    flow: { steps: [{ stepIndex: 0, role: 'PIC', label: 'PIC: audit and closure', allowedOutcomes: ['Approve', 'Edit'] }] },
    // OK, or NG with every observation's plan and closure approved.
    approveWhen: eq(F('audit_case_status'), K('Closed')),
    approveHint: 'Close it once the audit is OK, or every NG observation has its plan and its closure approved.',
    approveLabel: 'Close activity',
    // Client, Dec 16: single-day (the audit date) with NG points (the observations); starts after OTOP (MPP).
    ryg: {
      singleDay: { done: ['audit_actual_date'] },
      quality: { tables: [{ table: 'ng_observations', planned: ['target_date', 'revised_target_date'], closedOn: ['closure_date'] }] }
    },
    dependsOn: [{ activityId: 'mpp-1', type: 'FS', lagDays: 0, trials: ['MPP'] }]
  },
  // Homologation marking confirmation: same configuration under MPP and under SOP (camera inspection).
  // Client, Dec 16: it starts after OTOP (MPP). (The SOP "Homologation status", sop-9, is not configured yet.)
  'mpp-7': { ...HOMOLOG_CONFIG, dependsOn: [{ activityId: 'mpp-1', type: 'FS', lagDays: 0, trials: ['MPP'] }] },
  'sop-9': HOMOLOG_CONFIG,
  // PPVT: the whole flow lives in SOP15; SOP16 ("Vendor PPVT details") is folded into it, so it has no input form.
  'sop-15': PPVT_CONFIG,
  'sop-16': { fields: asDataOnly(sheetFields('sop-16')) },
  // OK parameters cannot exceed the total.
  'pp-10': { fields: vendorSees(PP10, 'all'), validationRules: [{ id: 'pp10-ok', scope: 'fields', left: ['ok_parameters'], op: '<=', right: ['total_parameters'] }] },
  'pp-11': {
    fields: vendorSees(PP11, ['first_inspection', 'ng_rows', 'reinspection']),
    // Client #251: the current status at the top ("Part inspection NG"), Red / Green.
    headline: { field: 'inspection_status', label: 'Part inspection', bad: ['NG'], good: ['OK'] },
    // Client, Dec 16: single-day (done when the case is closed) with NG points; after OT in PP, after OTOP in MPP and SOP.
    ryg: {
      singleDay: { done: ['@closed'] },
      quality: { tables: [{ table: 'ng_rows', planned: ['date', 'pt_due'], closedOn: ['closed_on'] }] }
    },
    dependsOn: [
      { activityId: 'pp-9', type: 'FS', lagDays: 0, trials: ['PP'] },
      { activityId: 'mpp-1', type: 'FS', lagDays: 0, trials: ['MPP', 'SOP'] }
    ],
    // Its own delay reason: the generic pop-up is off.
    delayPopup: false,
    sendBackWhen: { when: VENDOR_NEEDED, comment: 'Correction round: give the correction timeline and action plan for each NG point (add your own NG points too), then submit.' },
    // Not while the case is open (an NG still to be corrected and re-inspected).
    approveWhen: ne(F('case_status'), K('Open')),
    deviation: {
      when: NG_BEYOND_MRD,
      title: 'Deviation — NG correction beyond MRD',
      message: 'A correction timeline is beyond the MRD. Was a deviation raised? Enter its E-Doc number and the deviation approval status.',
      raisedField: 'deviation_raised',
      edocField: 'e_doc_number',
      statusField: 'deviation_approval_status',
      enteredBy: 'PIC',
      fetchStatus: false,
      manualStatus: true,
      approvalChain: false
    },
    testScenarios: [
      { id: 'pi-1', name: '1 · Not applicable → reason required, nothing else shown', mrd: '2026-12-01', today: '2026-11-20', input: { inspection_applicability: 'N' }, expect: { visible: ['applicability_reason'], mandatory: ['applicability_reason'], hidden: ['first_inspection', 'ng_rows', 'reinspection'] } },
      { id: 'pi-2', name: '2 · Vendor OK, PIC OK → case closed, no correction round', mrd: '2026-12-01', today: '2026-11-20', input: { inspection_applicability: 'Y', inspection_target_date: '2026-09-26', first_inspection: [{ vendor_date: '2026-09-24', ecn: 'ECN-1', vendor_status: 'OK', msil_date: '2026-09-25', msil_status: 'OK' }] }, expect: { hidden: ['ng_rows', 'reinspection', 'applicability_reason'], deviation: false, values: { inspection_status: 'OK', case_status: 'Closed', 'first_inspection.match': 'Yes' } } },
      { id: 'pi-4', name: '4 · Vendor NG, PIC OK → the PIC decides: case closed; the vendor\'s points kept', mrd: '2026-12-01', today: '2026-11-20', input: { inspection_applicability: 'Y', first_inspection: [{ vendor_date: '2026-09-24', vendor_status: 'NG', msil_date: '2026-09-25', msil_status: 'OK' }], ng_rows: [{ round: 1, raised_by: 'Vendor', cat: 'Dimension', obs: 'Hole offset', date: '2026-10-11', plan: 'Re-cut' }] }, expect: { visible: ['ng_rows'], hidden: ['reinspection'], values: { inspection_status: 'OK', case_status: 'Closed', 'first_inspection.match': 'No' } } },
      { id: 'pi-5', name: '5 · Vendor OK, PIC NG → round 1 opens (correction points required)', mrd: '2026-12-01', today: '2026-11-20', input: { inspection_applicability: 'Y', first_inspection: [{ vendor_date: '2026-09-24', vendor_status: 'OK', msil_date: '2026-09-25', msil_status: 'NG' }] }, expect: { visible: ['ng_rows'], mandatory: ['ng_rows'], hidden: ['reinspection'], values: { inspection_status: 'NG', case_status: 'Open', current_round: 1, round_points: 0 } } },
      { id: 'pi-6', name: '6 · Round 1: a point not yet accepted → no re-inspection yet', mrd: '2026-12-01', today: '2026-11-20', input: { inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'NG', msil_status: 'NG' }], ng_rows: [{ round: 1, raised_by: 'Vendor', cat: 'Dimension', obs: 'Hole offset', date: '2026-10-11', plan: 'Re-cut', pic_decision: 'Accept' }, { round: 1, raised_by: 'PIC', cat: 'Appearance', obs: 'Scratch', date: '2026-10-12', plan: 'Polish' }] }, expect: { hidden: ['reinspection'], values: { round_points: 2, round_open: 1, reinspection_rows: 0 } } },
      { id: 'pi-7', name: '7 · Re-inspection 1 NG → round 2 (new points go to round 2)', mrd: '2026-12-01', today: '2026-11-20', input: { inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'NG', msil_status: 'NG' }], ng_rows: [{ round: 1, raised_by: 'Vendor', cat: 'Dimension', obs: 'Hole offset', date: '2026-10-11', plan: 'Re-cut', pic_decision: 'Accept' }], reinspection: [{ vendor_date: '2026-10-12', vendor_status: 'OK', evidence: 'r1.pdf', msil_date: '2026-10-13', msil_status: 'NG' }] }, expect: { visible: ['ng_rows', 'reinspection'], values: { current_round: 2, round_points: 0, inspection_status: 'NG', case_status: 'Open', 'reinspection.match': 'No' } } },
      { id: 'pi-7b', name: '7b · Re-inspection 1: vendor NG, PIC OK → the PIC decides: case closed', mrd: '2026-12-01', today: '2026-11-20', input: { inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'NG', msil_status: 'NG' }], ng_rows: [{ round: 1, raised_by: 'Vendor', cat: 'Dimension', obs: 'Hole offset', date: '2026-10-11', plan: 'Re-cut', pic_decision: 'Accept' }], reinspection: [{ vendor_date: '2026-10-12', vendor_status: 'NG', evidence: 'r1.pdf', msil_date: '2026-10-13', msil_status: 'OK' }] }, expect: { values: { inspection_status: 'OK', case_status: 'Closed', 'reinspection.match': 'No' } } },
      { id: 'pi-8', name: '8 · A correction timeline beyond MRD → deviation pop-up (raised? first)', mrd: '2026-12-01', today: '2026-11-20', input: { inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'NG', msil_status: 'NG' }], ng_rows: [{ round: 1, raised_by: 'Vendor', cat: 'Dimension', obs: 'Hole offset', date: '2026-10-11', plan: 'Re-cut' }, { round: 1, raised_by: 'PIC', cat: 'Material', obs: 'Grade change', date: '2026-12-10', plan: 'New grade' }] }, expect: { deviation: true, visible: ['deviation_raised'], mandatory: ['deviation_raised'], hidden: ['e_doc_number'], values: { correction_beyond_mrd: true } } },
      { id: 'pi-8b', name: '8b · …deviation raised = Yes → E-Doc number and approval status required', mrd: '2026-12-01', today: '2026-11-20', input: { inspection_applicability: 'Y', first_inspection: [{ vendor_status: 'NG', msil_status: 'NG' }], ng_rows: [{ round: 1, raised_by: 'PIC', cat: 'Material', obs: 'Grade change', date: '2026-12-10', plan: 'New grade' }], deviation_raised: 'Yes' }, expect: { deviation: true, visible: ['e_doc_number', 'deviation_approval_status'], mandatory: ['e_doc_number', 'deviation_approval_status'] } }
    ] as TestScenario[],
    canReferenceOtherActivities: true,
    // Part inspection is timed off the sub-type MRD — once under PP and again under MPP — so it splits into a PP instance
    // and an MPP instance per part (Weld parts off the Weld MRD, Engine off Engine, others off Assembly). As in the
    // client's time plan: MSIL inspection from MRD − 2 months, done by MRD − 20 days.
    timelineTemplate: [
      { category: 'Weld', offsets: [{ milestoneId: 'PP', subType: 'Weld', minusDays: 60, endMinusDays: 20 }, { milestoneId: 'MPP', subType: 'Weld', minusDays: 60, endMinusDays: 20 }] },
      { category: 'Engine', offsets: [{ milestoneId: 'PP', subType: 'Engine', minusDays: 60, endMinusDays: 20 }, { milestoneId: 'MPP', subType: 'Engine', minusDays: 60, endMinusDays: 20 }] },
      { category: 'PlasticAssy', offsets: [{ milestoneId: 'PP', subType: 'Assembly', minusDays: 60, endMinusDays: 20 }, { milestoneId: 'MPP', subType: 'Assembly', minusDays: 60, endMinusDays: 20 }] },
      { category: 'RubberAssy', offsets: [{ milestoneId: 'PP', subType: 'Assembly', minusDays: 60, endMinusDays: 20 }, { milestoneId: 'MPP', subType: 'Assembly', minusDays: 60, endMinusDays: 20 }] },
      { category: 'OtherAssy', offsets: [{ milestoneId: 'PP', subType: 'Assembly', minusDays: 60, endMinusDays: 20 }, { milestoneId: 'MPP', subType: 'Assembly', minusDays: 60, endMinusDays: 20 }] }
    ]
  }
}

