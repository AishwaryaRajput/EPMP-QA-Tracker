import { ModelTimelineButton } from '../models/ModelTimeline'
import { TrialName } from '../trialLabel'
import { Icon as FbIcon } from '../../components/Icon'
import { toast } from '../../components/Toast'
import { picLabel } from '../../domain/people'
import { Fragment, useState, useEffect, useCallback, useMemo, useRef, type ReactNode } from 'react'
import type { ActivityDefinition, FieldDefinition, ActivityEntry, TemplateRow, PartRecord, GroupReview, FieldGrid } from '../../domain'
import type { RuleExtra } from '../../engine'
import { earlierRowOpen, resolveEnteredBy, stampFinalCells, stampSubmittedCells } from '../../engine/rules'
import { makeEntryId } from '../../domain'
import { MAIN_PART_CLS, bundledPartsOf, mainPartOf } from '../../domain/bundling'
import { showDate } from '../../components/showDate'
import { useQAStore } from '../../store/qaStore'
import { usePersonaStore } from '../../store/personaStore'
import type { PersonaId } from '../../store/personaStore'
import { fetchFromEnovia, fetchFromSap, fetchFromEdoc, fetchFromRegApp } from '../../mock'
import {
  evaluateRules,
  syncCarried,
  ruleContext,
  validateSave,
  overrideOptions,
  overrideRemovesDeviation,
  missingRequiredCells,
  resolveInstanceDates,
  resolveTrackedDates,
  getMilestoneMrd,
  enteredDates,
  getPicOn,
  taskOf,
  actionRyg,
  calculateRYG,
  isNotApplicable,
  mergeDerivedRows,
  withMasterLists,
  canEditField,
  deviationRequired,
  groupFieldKeys,
  edocStatusToOption,
  overrideAllowed,
  openLoopMessage,
  loopsSentWithForm,
  loopsAwaitingFiller,
  sendBackDue,
  rowsToStart,
  joinRows,
  openReviewLoops,
  pulledTableRows,
  rowsFromCount,
  startReview,
  decideRow,
  objectable,
  cellOwner,
  objectToRow,
  decisionStatus,
  hasReviewRows,
  returnOpenRows,
  reviewEntryState,
  reviewFields,
  rowWork,
  rowStage,
  unchangedSinceSendBack,
  newRowFor,
  clearChangedDependents,
  liveHostDates,
  canSendRow,
  halfFilledRow,
  rowRuleFor,
  approveAllowed,
  fillAfterAcceptOpen,
  entryCellsOpen,
  cellEditable,
  canAddReviewRows,
  logPendingEdits,
  submitLateCells,
  lateCellsMissing,
  deviationMissing,
  raisedAnswers,
  cascadeRisk,
  applyCalcFields,
  predecessorRisk,
  rygDetail,
  type CascadeRisk,
} from '../../engine'
import { RygButton } from '../../components/RygButton'
import { fmtDate, fieldVisibleToPersona, DEMO_TODAY, canMarkNotApplicable, canReverseNotApplicable, toRygStatus } from '../scope'
import { getFieldRenderer, ReadOnlyFieldBox, HideFieldLabels } from '../../components/FieldRenderer'
import { Button, SourceBadge, StatusPill, Modal, Tabs, ApplicabilityDialog, RygDot } from '../../components'
import { SapRecordsLink } from '../../components/SapRecordsLink'
import type { StatusValue } from '../../components/StatusPill'
import { PointsSummary } from '../../components/PointsSummary'
import { buildPointsSummary, pointRisks, PLAN_RESEND_DAYS, type PointRisk, type PointsSummaryModel } from '../../components/pointsSummaryModel'
import { PointWorkspace } from '../../components/PointWorkspace'
import { NgPointsReport } from '../../components/NgPointsReport'
import { FormReport } from './FormReport'
import { PlanChangeRequest } from './PlanChangeRequest'
import { pendencyOf } from '../../engine/pendency'
import { statusModel } from '../../engine/statusModel'
import { StatusHeader, type RiskReason, type StatusStep } from '../../components/StatusHeader'
import { NeedsYouGuide, jumpToNeedsYou, type GuideIdle } from '../../components/NeedsYouGuide'
import { APP_TODAY } from '../../domain/today'
import { NEEDS_YOU_CLS, OutsideViewContext } from '../../components/FieldExtras'
import { PersonaSwitcher } from '../../components/PersonaSwitcher'
import type { TabItem } from '../../components/Tabs'
import { DeviationPopup } from './DeviationPopup'
import { GroupReviewPanel } from './GroupReviewPanel'
import { HistoryTimeline } from './HistoryTimeline'
import { RoundStatusCounts } from '../../components/RowStatusCounts'
import { historyFor } from '../../engine/changeLog'
import { DelayReasonBlock } from '../delay/DelayReasonBlock'
import { DocumentsTab } from './DocumentsTab'
import { UploadReport } from '../excel/UploadReport'
import type { UploadSummary } from '../excel/UploadReport'
import { applyUpload, downloadFillTemplate } from '../excel/fillSheet'
import type { FillColumn, FillRow } from '../excel/fillSheet'
import { downloadBlob } from '../excel/xlsxIO'
import { excelFillable } from '../excel/cellValues'
import { delayStateOf, isResubmission, needsVendorReason, vendorHoldsDelay } from '../delay/delay'
import { FormPreviewContext, PREVIEW_WRITES, type FormPreview } from './formPreview'

interface PartDetailDrawerProps {
  activity: ActivityDefinition
  /** The template row (activity under a milestone for a section) this entry belongs to. */
  row: TemplateRow
  partNo: string
  onClose: () => void
  /** Render only this tab's content (no frame, header or footer), e.g. inside the Activity Update drawer. */
  embedTab?: string
  /**
   * The Activity Builder's preview: the real form on a sample part, as a persona, inside its container (no overlay);
   * nothing is saved (see ./formPreview).
   */
  preview?: FormPreview
}

type FetchEntry = { loading: boolean; error?: string; lastFetched?: string }

function isFetchedSource(source: string): boolean {
  return ['enovia', 'sap', 'edoc', 'regapp'].includes(source)
}

/** Store values changed under an open form: take them, except the fields this person edited since (their own edits stay). */
function followStore(before: Record<string, any>, next: Record<string, any>, local: Record<string, any>): Record<string, any> {
  const out = { ...next }
  for (const k of Object.keys(local)) {
    if (JSON.stringify(local[k] ?? null) !== JSON.stringify(before[k] ?? null)) out[k] = local[k]
  }
  return out
}

/**
 * A field waiting for the person viewing (client, Dec 8: wherever they must fill something): mandatory and still blank,
 * or the next step of a phase-wise entry — a date whose "fill … first" gate is open now.
 */
function needsYouField(f: FieldDefinition, editable: boolean, mandatory: boolean | undefined, v: unknown): boolean {
  if (f.type === 'table' || !editable || !(v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0))) return false
  return !!mandatory || (f.type === 'date' && (f.rules ?? []).some((r) => r.action === 'makeReadOnly' && !!r.message))
}

/**
 * The calculated value of a field, without undoing what was typed since the calculation was made from `based`: table
 * cells (and plain values) that changed since then keep the typed value.
 */
function keepTyped(prev: unknown, based: unknown, calc: unknown): unknown {
  if (!Array.isArray(calc)) return prev !== based && prev !== undefined ? prev : calc
  if (!Array.isArray(prev) || !Array.isArray(based) || prev.length !== calc.length) return calc
  return calc.map((row, i) => {
    const p = prev[i], b = based[i]
    if (!p || !row || typeof p !== 'object' || typeof row !== 'object' || p === b) return row
    let out = row
    for (const key of Object.keys(p)) if (p[key] !== b?.[key] && out[key] !== p[key]) out = { ...out, [key]: p[key] }
    return out
  })
}

/** Focus is in a box being typed into (text, number, date or a long text), not a button or a dropdown. */
function typingInBox(): boolean {
  const a = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null
  if (!a) return false
  if (a.tagName === 'TEXTAREA' || a.isContentEditable) return true
  return a.tagName === 'INPUT' && !['checkbox', 'radio', 'file', 'button', 'submit', 'reset', 'range', 'color'].includes((a as HTMLInputElement).type)
}

export function PartDetailDrawer({ activity: baseActivity, row, partNo, onClose, embedTab, preview }: PartDetailDrawerProps) {
  const store = useQAStore()
  const { entries, activities, models, templateRows, picAssignments, parts, partReleases, partAcks, delayReasons, documents, masterLists } = store
  // The Builder's preview: every write is a no-op (nothing it shows is saved).
  const { saveChecked, submitGroup, transitionEntryState, markEntryNg, logAudit, setNotApplicable, setVendorTimeline, addAction, updateAction, deleteAction, addDeviation, advanceDeviation, raiseConfiguredDeviation, setBundleOwn } = preview ? PREVIEW_WRITES : store
  const signedIn = usePersonaStore().currentPersona
  const currentPersona = preview ? preview.persona : signedIn

  const part = preview ? preview.part : parts.find((p) => p.partNo === partNo)
  const entryId = makeEntryId(row.id, partNo)
  // Bundling: a bundled part shows its main part's data (read-only here) until it is given its own.
  const mainNo = preview ? undefined : mainPartOf(part)
  const ownEntry = preview ? preview.entry : entries.find((e) => e.id === entryId)
  const following = !!mainNo && !ownEntry?.bundleOwn
  const storedEntry = following ? entries.find((e) => e.id === makeEntryId(row.id, mainNo!)) : ownEntry
  // A main part's bundled parts (the "+" in the header), and the one opened over this form.
  const bundled = useMemo(() => (part && !mainNo && !preview ? bundledPartsOf(part.partNo, parts).filter((b) => b.section === row.section) : []), [part, mainNo, parts, row.section, preview])
  const [bundleOpen, setBundleOpen] = useState(false)
  const [bundleForm, setBundleForm] = useState<string | null>(null)
  const ownOf = (no: string) => !!entries.find((e) => e.id === makeEntryId(row.id, no))?.bundleOwn

  // Milestone MRD of this part's model, and the planned dates resolved from the row's offsets
  const model = part ? models.find((m) => m.name === part.model) : undefined
  const milestoneMrd = getMilestoneMrd(model, row.milestoneId)
  const templateDates = resolveInstanceDates(row, model, baseActivity, part)
  // Tracked dates follow a vendor timeline when one is set (and the activity allows it).
  const dates = resolveTrackedDates(row, model, storedEntry, baseActivity, part)

  const [localValues, setLocalValues] = useState<Record<string, any>>(storedEntry?.values ?? {})
  // The open form always follows the stored record: when it changes (another role's decision, a loop that clears or
  // reopens fields, a new cycle, a send-back), every field this person has not edited takes the stored value; their own
  // unsaved edits stay. After their own save, or a switch of role, the form takes the stored values in full — so a
  // later save can never write old values back, and every role sees the current state.
  const storeValues = storedEntry?.values
  const [baseValues, setBaseValues] = useState(storeValues)
  const [adoptNext, setAdoptNext] = useState(false)
  const [seenPersona, setSeenPersona] = useState(currentPersona)
  if (currentPersona !== seenPersona) {
    setSeenPersona(currentPersona)
    setBaseValues(storeValues)
    setLocalValues(storeValues ?? {})
  } else if (storeValues !== baseValues) {
    const before = baseValues ?? {}
    setBaseValues(storeValues)
    setAdoptNext(false)
    setLocalValues((local) => (adoptNext ? (storeValues ?? {}) : followStore(before, storeValues ?? {}, local)))
  }
  // Switching between "follows main part" and "own data" reloads the form from the entry now in force.
  const lastSource = useRef(following)
  useEffect(() => {
    if (lastSource.current === following) return
    lastSource.current = following
    setLocalValues(storedEntry?.values ?? {})
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [following])
  const [fetchState, setFetchState] = useState<Record<string, FetchEntry>>({})
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [picComment, setPicComment] = useState('')
  const [showSendBackModal, setShowSendBackModal] = useState(false)
  const [sendBackComment, setSendBackComment] = useState('')
  const [showNgModal, setShowNgModal] = useState(false)
  const [ngReason, setNgReason] = useState('')
  const [ngTarget, setNgTarget] = useState('')
  const [showDeviation, setShowDeviation] = useState(false)
  const [activeTab, setActiveTab] = useState(embedTab ?? 'form')
  // Client, Dec 14: the list of risk reasons (opened from the "At risk" tag or a risk chip).
  const [riskOpen, setRiskOpen] = useState(false)
  // Client, Dec 16: the status lines can be folded away (kept across forms and sessions).
  const [statusHidden, setStatusHiddenState] = useState(() => { try { return localStorage.getItem('form-status-hidden') === '1' } catch { return false } })
  const setStatusHidden = (on: boolean) => { setStatusHiddenState(on); try { localStorage.setItem('form-status-hidden', on ? '1' : '0') } catch { /* private mode */ } }
  // Form filter: only the fields the signed-in role fills (kept across parts and sessions).
  const [myFieldsOnly, setMyFieldsOnlyState] = useState(() => { try { return localStorage.getItem('form-my-fields') === '1' } catch { return false } })
  const setMyFieldsOnly = (on: boolean) => { setMyFieldsOnlyState(on); try { localStorage.setItem('form-my-fields', on ? '1' : '0') } catch { /* private mode */ } }
  const [naDialog, setNaDialog] = useState<'mark' | 'reverse' | null>(null)
  const [delayOpenReq, setDelayOpenReq] = useState(0)
  const submitAfterReason = useRef(false)
  const doSubmitRef = useRef<() => void>(() => {})
  const [tlStart, setTlStart] = useState('')
  const [tlEnd, setTlEnd] = useState('')
  const [tlEditing, setTlEditing] = useState(false)
  const [newActionOpen, setNewActionOpen] = useState(false)
  const [naTitle, setNaTitle] = useState('')
  const [naDesc, setNaDesc] = useState('')
  const [naTarget, setNaTarget] = useState('')
  const [newDevOpen, setNewDevOpen] = useState(false)
  const [devTitle, setDevTitle] = useState('')
  const [devDesc, setDevDesc] = useState('')
  const [devEdoc, setDevEdoc] = useState('')
  const [devTarget, setDevTarget] = useState('')

  // Context every rule evaluator reads: MRD, planned dates, the part and the field-group review state.
  const extra = useMemo(() => ruleContext(baseActivity, row, part, storedEntry, model), [baseActivity, row, part, storedEntry, model])
  // Who fills each field for the values on screen (conditional "Entered by"): the whole form follows it.
  const activity = useMemo(() => resolveEnteredBy(baseActivity, localValues, extra), [baseActivity, localValues, extra])
  const formFields = useMemo(() => withMasterLists(activity.fields, masterLists), [activity.fields, masterLists])
  // Same order everywhere: calculations first, then visible / mandatory / read-only.
  // Carried copies follow what is on screen (carry.sync): e.g. an action plan just accepted lets its closure be decided in the same go.
  const evaluated = useMemo(() => evaluateRules(activity, liveHostDates(activity, syncCarried(activity, localValues), extra), part, extra), [activity, localValues, part, extra])
  const conditionalState = evaluated.states
  const calculatedValues = evaluated.values
  /** The values shown in the round cards: with the dates the system follows live (liveHostDates, client Dec 10). */
  const liveValues = useMemo(() => liveHostDates(activity, localValues, extra), [activity, localValues, extra])
  // The vendor's turn opens as soon as the form's own values hand it back (ActivityDefinition.sendBackWhen), e.g. the
  // Actual OT date just made the round Non-OT: the vendor fills that round's reasons now, with no save in between. It
  // stays open until the stored state changes (their save or submit returns the form first, see handOverToFiller).
  const vendorTurnNow = currentPersona === 'Vendor' && !!storedEntry && !storedEntry.notApplicable &&
    (storedEntry.validationState === 'Submitted' || storedEntry.validationState === 'Approved') && sendBackDue(activity, calculatedValues, extra)
  const turnKey = `${storedEntry?.validationState}|${storedEntry?.history?.filter((h) => h.action !== 'Saved').length ?? 0}|${currentPersona}`
  const [turnOpen, setTurnOpen] = useState<string | null>(null)
  if (vendorTurnNow && turnOpen !== turnKey) setTurnOpen(turnKey)
  const vendorTurn = turnOpen === turnKey && currentPersona === 'Vendor'
  const entry = useMemo(() => (vendorTurn && storedEntry ? { ...storedEntry, validationState: 'Sent back' as const } : storedEntry), [vendorTurn, storedEntry])
  /** Before the vendor's save / submit in that turn: the form goes back to them first (as the save would). */
  function handOverToFiller() {
    if (vendorTurn) transitionEntryState(entryId, 'Send back', activity.sendBackWhen?.comment, 'System')
  }
  const [storeIssues, setStoreIssues] = useState<string[]>([])

  // Sum-matching rules from the Builder: shown live, and they block Save / Submit while broken.
  const ruleViolations = useMemo(
    () => validateSave(activity, entry, localValues, part, extra, { persona: currentPersona, fieldVisible: (f) => fieldVisibleToPersona(f, currentPersona) }).issues,
    [activity, entry, localValues, part, currentPersona, extra]
  )

  useEffect(() => {
    // Client #242: planned dates filled from the vendor's approved plan are taken in as well (FieldDefinition.fromVendorPlan).
    const keys = activity.fields.filter((f) => f.source === 'calculated' || f.calc || f.columns?.some((c) => c.calc) || (f.fromVendorPlan && extra.vendorPlan?.[f.fromVendorPlan])).flatMap((f) => [f.key, `${f.key}__system`, `${f.key}__override`])
    setLocalValues((prev) => {
      const next = { ...prev }
      let changed = false
      for (const k of keys) {
        if (calculatedValues[k] !== undefined) {
          // Client, Dec 11: what was typed after this calculation was made (e.g. the next letters of a closure remark)
          // stays as typed; only the calculated cells are taken. It is recalculated with them on the next render.
          const cv = keepTyped(prev[k], localValues[k], calculatedValues[k])
          if (JSON.stringify(next[k]) !== JSON.stringify(cv)) { next[k] = cv; changed = true }
        } else if (k in next && (k.endsWith('__system') || k.endsWith('__override') || activity.fields.find((f) => f.key === k)?.calc)) {
          delete next[k]; changed = true
        }
      }
      return changed ? next : prev
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(calculatedValues)])

  // Tables derived from another table (PP03 disagreed points follow the Disagree counts) or another activity (e.g. PP05 lists the PP04 rows whose Others status is "New (Unaudited)")
  // follow that activity's rows for this part, keeping what has already been entered per row.
  const derivedSig = JSON.stringify(
    activity.fields.map((f) => {
      if (f.pullFrom) return entries.find((e) => e.activityId === f.pullFrom!.activityId && e.partNo === partNo)?.values[f.pullFrom.fieldKey] ?? null
      const d = f.derivedRows
      if (!d || d.from === 'sap') return null
      if (d.from === 'count') return localValues[d.fieldKey] ?? null
      return entries.find((e) => e.activityId === d.activityId && e.partNo === partNo)?.values[d.fieldKey] ?? null
    })
  )
  // Rows generated from a count that would lose what was typed in them wait for a confirmation (Keep restores the count).
  const [pendingDrop, setPendingDrop] = useState<null | { label: string; n: number; apply: Record<string, any>; revert: Record<string, any> }>(null)
  useEffect(() => {
    const patch: Record<string, any> = {}
    let pending: typeof pendingDrop = null
    for (const f of activity.fields) {
      // A field pulled from another activity's field (same part): its value follows the source.
      if (f.pullFrom) {
        const v = entries.find((e) => e.activityId === f.pullFrom!.activityId && e.partNo === partNo)?.values[f.pullFrom.fieldKey]
        if (v !== undefined && JSON.stringify(v) !== JSON.stringify(localValues[f.key])) patch[f.key] = v
        continue
      }
      const d = f.derivedRows
      if (!d || d.from === 'sap') continue
      if (d.from === 'count') {
        const keys = [d.targetLabelColumn, '_sl'].filter(Boolean)
        const next = mergeDerivedRows(localValues[f.key], rowsFromCount(localValues[d.fieldKey], d), keys)
        const old: Record<string, any>[] = Array.isArray(localValues[f.key]) ? localValues[f.key] : []
        const same = (a: Record<string, any>, b: Record<string, any>) => keys.every((k) => String(a?.[k] ?? '') === String(b?.[k] ?? ''))
        const filled = (r: Record<string, any>) => Object.entries(r ?? {}).some(([k, v]) => !k.startsWith('_') && k !== d.targetLabelColumn && v !== undefined && v !== null && String(v).trim() !== '')
        const lost = old.filter((o) => !next.some((n) => same(n, o)) && filled(o))
        if (lost.length && !pending && Array.isArray(localValues[d.fieldKey])) {
          // Keep = put each source row's count back to the number of rows it still has here.
          const src: Record<string, any>[] = localValues[d.fieldKey]
          const revertRows = src.map((r, i) => {
            const have = old.filter((o) => String(o?._sl ?? '').startsWith(`${i + 1}.`)).length
            return Number(r?.[d.countColumn] ?? 0) < have ? { ...r, [d.countColumn]: have } : r
          })
          pending = { label: f.label, n: lost.length, apply: { [f.key]: next }, revert: { [d.fieldKey]: revertRows } }
          continue
        }
        patch[f.key] = next
        continue
      }
      const src = entries.find((e) => e.activityId === d.activityId && e.partNo === partNo)?.values[d.fieldKey]
      const pulled = pulledTableRows(f, activities, src)
      patch[f.key] = mergeDerivedRows(localValues[f.key], pulled.rows, pulled.key)
    }
    const changed = Object.keys(patch).filter((k) => JSON.stringify(patch[k]) !== JSON.stringify(localValues[k] ?? []))
    if (changed.length > 0) setLocalValues((prev) => ({ ...prev, ...Object.fromEntries(changed.map((k) => [k, patch[k]])) }))
    if (pending) setPendingDrop(pending)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [derivedSig])
  // C8: the activity's configured deviation trigger (no field keys in code).
  const actualBeyondMrd = useMemo(() => deviationRequired(activity, localValues, extra), [activity, localValues, extra])
  // Nothing entered for the deviation yet: no "Deviation raised" answer (when the activity asks it), or a Yes without an E-Doc number.
  const devRaisedKey = activity.deviation?.raisedField
  const devAnswers = activity.deviation ? raisedAnswers(activity.deviation) : undefined
  const isBlankEdoc = !activity.deviation || (devRaisedKey
    ? !localValues[devRaisedKey] || (localValues[devRaisedKey] === devAnswers!.yes && !localValues[activity.deviation.edocField])
    : !localValues[activity.deviation.edocField])
  // Who enters the E-Doc number is the activity's setting (default PIC), not a fixed role.
  const devEnteredBy = activity.deviation?.enteredBy ?? 'PIC'

  useEffect(() => {
    if (actualBeyondMrd && currentPersona === devEnteredBy && !showDeviation && isBlankEdoc) {
      setShowDeviation(true)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actualBeyondMrd, currentPersona])

  // Set once the user edits a field, so values the form fills in by itself (derived rows) never trigger an auto-save.
  const editedRef = useRef(false)
  const handleFieldChange = useCallback((key: string, value: any) => {
    editedRef.current = true
    setLocalValues((prev) => ({ ...prev, [key]: value }))
    setFieldErrors((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
  }, [])

  // MRD is the deciding date: a role named in the activity's "MRD alert" setting (default the vendor) who picks a date
  // after the MRD is asked to keep it or change it, so a date beyond MRD is a conscious choice.
  const [mrdAlert, setMrdAlert] = useState<{ key: string; prev: any; date: string; days: number } | null>(null)
  const alertRoles = activity.mrdAlertRoles ?? ['Vendor']
  // Cascading delay (activity.cascade): a step date that makes the later ones late raises a risk call-out.
  const [cascadeAlert, setCascadeAlert] = useState<CascadeRisk | null>(null)
  const handleFieldChangeChecked = (key: string, rawValue: any) => {
    const prev = localValues[key]
    // TableColumn.clearWhenChanged: e.g. the PIC's decision on a plan the vendor has just changed is cleared.
    const tf = activity.fields.find((x) => x.key === key && x.type === 'table')
    const value = tf ? clearChangedDependents(tf, prev, rawValue) : rawValue
    handleFieldChange(key, value)
    if (activity.cascade?.steps.some((s) => s.actual === key || s.planned === key)) {
      const before = cascadeRisk(activity, applyCalcFields(activity, localValues, extra))
      const after = cascadeRisk(activity, applyCalcFields(activity, { ...localValues, [key]: value }, extra))
      if (after && after.days > (before?.days ?? 0)) setCascadeAlert(after)
    }
    if (!milestoneMrd || !alertRoles.includes(currentPersona as PersonaId)) return
    const f = activity.fields.filter((x) => x.key === key)
    const before = new Set(enteredDates(f, { [key]: prev }).map((d) => `${d.row ?? ''}|${d.column ?? ''}|${d.date}`))
    const added = enteredDates(f, { [key]: value }).filter((d) => !before.has(`${d.row ?? ''}|${d.column ?? ''}|${d.date}`) && d.date > milestoneMrd)
    if (added.length) {
      const date = added[0].date
      setMrdAlert({ key, prev, date, days: Math.round((Date.parse(date) - Date.parse(milestoneMrd)) / 86400000) })
    }
  }

  // Fields set to fetch on open (FieldDefinition.autoFetch): fetched once per open while still blank, retried if the
  // service does not answer (a feeder kept off the form has no Refresh button, so it gets more tries).
  const autoFetched = useRef<Set<string>>(new Set())
  useEffect(() => {
    for (const f of activity.fields) {
      if (!f.autoFetch || autoFetched.current.has(f.key)) continue
      // A feeder kept off the form (e.g. a target date shown inside a table row) is still fetched.
      if (conditionalState[f.key]?.visible === false && !f.hiddenFromForm) continue
      const v = localValues[f.key]
      if (v !== undefined && v !== null && v !== '') continue
      autoFetched.current.add(f.key)
      const tries = f.hiddenFromForm ? 4 : 2
      void (async () => { for (let i = 0; i < tries; i++) if (await handleFetchField(f)) return })()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activity, conditionalState])

  async function handleFetchField(field: FieldDefinition): Promise<boolean> {
    setFetchState((prev) => ({ ...prev, [field.key]: { loading: true } }))

    let result: { success: boolean; data?: any; error?: string }
    switch (field.source) {
      case 'enovia':
        result = await fetchFromEnovia(partNo)
        break
      case 'sap':
        result = await fetchFromSap(partNo)
        break
      case 'edoc':
        result = await fetchFromEdoc((field.edocFrom ? localValues[field.edocFrom] : '') || partNo)
        break
      case 'regapp':
        result = await fetchFromRegApp(partNo)
        break
      default:
        result = { success: false, error: 'Unknown source' }
    }

    const now = new Date().toISOString()
    if (result.success && result.data) {
      const dataKeys = Object.keys(result.data)
      // Match a returned attribute to the field by name, ignoring underscores (target_date_proprietary ~ targetDateProprietary).
      const flat = field.key.toLowerCase().replace(/_/g, '')
      const matched = dataKeys.find((k) => k.toLowerCase() === flat) ?? dataKeys.find((k) => flat.includes(k.toLowerCase()))
      const fetchedValue = field.source === 'edoc'
        ? edocStatusToOption(result.data.deviationStatus, field.options)
        : matched ? result.data[matched] : result.data[dataKeys[0]]
      setLocalValues((prev) => ({
        ...prev,
        // A derived table keeps what people already entered in each row (matched on the supplier code).
        [field.key]: field.derivedRows && Array.isArray(fetchedValue) ? mergeDerivedRows(prev[field.key], fetchedValue) : fetchedValue ?? prev[field.key]
      }))
      setFetchState((prev) => ({ ...prev, [field.key]: { loading: false, lastFetched: now } }))
      return true
    } else {
      setFetchState((prev) => ({
        ...prev,
        [field.key]: { loading: false, error: result.error ?? 'Not available', lastFetched: now }
      }))
      return false
    }
  }

  const inGroupKeys = useMemo(() => new Set((activity.groupReviews ?? []).flatMap((g) => groupFieldKeys(activity, g))), [activity])
  /** The shared validation step (mandatory, sums, field checks, change reason, override remark). */
  // Client, Dec 13: what is owed only to send the form on (requiredOnSubmit, e.g. the PIC's inspection date) does not
  // hold up a draft save; `submitRequiredOnly` checks just that, before the reviewer's decisions go.
  function validateForm(mode: { draft?: boolean; submitRequiredOnly?: boolean } = {}): boolean {
    const { issues } = validateSave(activity, entry, localValues, part, extra, { persona: currentPersona, mandatory: true, fieldVisible: (f) => fieldVisibleToPersona(f, currentPersona), ...mode })
    const errors: Record<string, string> = {}
    for (const i of issues) if (i.severity === 'block' && i.field && !errors[i.field]) errors[i.field] = i.message
    setFieldErrors(errors)
    // A block on a field that is not on the form (e.g. a count the system works out) is said at the top instead.
    const offForm = (k?: string) => { const f = k ? activity.fields.find((x) => x.key === k) : undefined; return !!f && (f.source === 'calculated' || !!f.hiddenFromForm) }
    // Before decisions go (submitRequiredOnly), what is owed is said at the top too: the decision buttons sit far from it.
    const unseen = issues.filter((i) => i.severity === 'block' && (mode.submitRequiredOnly || offForm(i.field))).map((i) => i.message)
    if (unseen.length) setStoreIssues(unseen)
    return !issues.some((i) => i.severity === 'block')
  }
  /** Saves through the store's checked path; returns false (and shows why) when a rule blocks it. */
  function persist(input: Record<string, any>, opts: { auto?: boolean } = {}): boolean {
    // A point updated while it waits for a decision says so in its history (RowReview.fillerEditsWhilePending).
    // … and cells filled after their row was submitted (e.g. Action status "Closed") are submitted, timestamped.
    // Client, Dec 11: decisions saved are final (TableColumn.finalOnSave, e.g. MSIL's Accept / Send back of a plan).
    // (Not on the system's own save that opens a round: only the person's save makes their entries final.)
    const late = submitLateCells(activity, logPendingEdits(activity, input, entry?.values, currentPersona), currentPersona, undefined, rowRuleFor(activity, calculatedValues, extra))
    const values = opts.auto ? late : stampFinalCells(activity, late, currentPersona)
    const issues = saveChecked(row.id, partNo, values, currentPersona)
    setStoreIssues(issues.map((i) => i.message))
    // Saved: the form takes what the store now holds (calculations, cleared fields, a new cycle).
    if (issues.length === 0) setAdoptNext(true)
    return issues.length === 0
  }

  /**
   * One step after another (client, Dec 8): when what the vendor has typed opens the next round (a new plan or vendor
   * comment with its date), it is kept as a draft at once, so the next round (with "Mark closed") shows straight away
   * instead of after a Submit.
   */
  const autoStartKey = useRef('')
  // Client, Dec 10: never while the vendor is still typing in a box (e.g. the first letter of a closure remark already
  // counts as given): the next round would start and lock that box after one letter. It waits until the box is left.
  const [leftBox, setLeftBox] = useState(0)
  useEffect(() => {
    const onOut = () => setLeftBox((n) => n + 1)
    document.addEventListener('focusout', onOut)
    return () => document.removeEventListener('focusout', onOut)
  }, [])
  useEffect(() => {
    if (following || isNotApplicable(entry) || !entry) return
    // Client, Dec 10: a round of a table the current role fills itself (e.g. the PIC's MSIL PPVT once the vendor's
    // Re-PPVT is OK) opens at once for that role, also on opening the form — no save needed first.
    const ownDue = rowsToStart(activity, calculatedValues, extra).filter((f) => f.enteredBy === currentPersona && currentPersona !== 'Vendor')
    if (currentPersona !== 'Vendor' && !ownDue.length) return
    if (currentPersona === 'Vendor' && !editedRef.current) return
    const due = currentPersona === 'Vendor' ? rowsToStart(activity, calculatedValues, extra) : ownDue
    // … and when a point joins the open next round or leaves it (added, made ready, or deleted while still being listed).
    const carried = activity.fields.map((f) => f.nextRow?.carry?.table).filter((t): t is string => !!t)
    const joined = carried.length ? joinRows(activity, calculatedValues, extra) : calculatedValues
    const moved = currentPersona !== 'Vendor' ? [] : carried.filter((t) => (Array.isArray(joined[t]) ? joined[t].length : 0) !== (Array.isArray(calculatedValues[t]) ? calculatedValues[t].length : 0))
    if (!due.length && !moved.length) return
    // Client, Dec 11: a round that carries nothing over (e.g. the Re-PPVT once both actions are closed) opens at once, also
    // while a box is being typed in — nothing typed is held or locked by it (blank cells are never held as submitted and
    // the typed text is kept). One that carries points over waits until the box is left, as before.
    const waitBox = moved.length > 0 || due.some((f) => !!f.nextRow?.carry)
    if (waitBox && typingInBox()) return
    const key = JSON.stringify([...due.map((f) => [f.key, Array.isArray(calculatedValues[f.key]) ? calculatedValues[f.key].length : 0]), ...moved.map((t) => [t, Array.isArray(joined[t]) ? joined[t].length : 0, Array.isArray(calculatedValues[t]) ? calculatedValues[t].length : 0])])
    if (autoStartKey.current === key) return
    const t = setTimeout(() => { if (waitBox && typingInBox()) return; autoStartKey.current = key; persist(localValues, { auto: true }) }, 600)
    return () => clearTimeout(t)
  }, [leftBox, currentPersona, following, entry, activity, calculatedValues, extra, localValues])

  // Auto-save on close: unsaved changes to the fields this role may edit are kept as a draft (rule checks still apply).
  const blankToNull = (v: unknown) => (v === undefined || v === '' || (Array.isArray(v) && v.length === 0) ? null : v)
  function closeForm() {
    const unsaved = !following && editedRef.current && !isNotApplicable(entry) && activity.fields
      .filter((f) => !f.dataOnly && (canEditField(f, currentPersona, entry, conditionalState[f.key], inGroupKeys.has(f.key)) || (!!f.rowReview?.fillerEditsWhilePending && f.enteredBy === currentPersona)))
      .some((f) => JSON.stringify(blankToNull(localValues[f.key])) !== JSON.stringify(blankToNull(entry?.values?.[f.key])))
    if (unsaved && !preview) {
      const issues = saveChecked(row.id, partNo, stampFinalCells(activity, submitLateCells(activity, logPendingEdits(activity, localValues, entry?.values, currentPersona), currentPersona, undefined, rowRuleFor(activity, calculatedValues, extra)), currentPersona), currentPersona)
      toast(issues.length === 0 ? `${activity.name} · ${partNo}: your changes were saved as a draft.` : `${activity.name} · ${partNo}: not saved, a rule blocks it (${issues[0].message}).`)
    }
    onClose()
  }

  /** `send`: the save sends the form on (Submit, Send to vendor), not only keeps it (Save draft / Save changes). */
  function handleSave(sendRows = false, send = sendRows): boolean {
    if (!validateForm({ draft: !send })) return false
    // A late cell given without the others it needs (e.g. Action Status Closed without its Closure Remarks): the
    // line under its table says what is missing.
    if (Object.keys(lateMissing).length) return false
    handOverToFiller()
    // A save while the form is with the reviewer goes to them at once: what it fills counts as submitted.
    const withReviewer = !!entry && entry.validationState !== 'Draft' && entry.validationState !== 'Sent back' && !vendorTurn
    // The vendor's Submit on a form already with MSIL also sends its finished rows (e.g. a point it has just closed).
    const vals = sendRows ? startReview(activity, localValues, entry?.values, undefined, undefined, rowRuleFor(activity, calculatedValues, extra)) : localValues
    if (!persist(withReviewer ? stampSubmittedCells(activity, vals, currentPersona) : vals)) return false
    // Once the form itself is submitted / approved there is no Submit left, so Save sends the role's loops instead.
    if (entry && entry.validationState !== 'Draft' && entry.validationState !== 'Sent back') sendLoopsWithForm()
    const ed = activity.deviation ? String(localValues[activity.deviation.edocField] ?? '').trim() : ''
    if (ed) raiseConfiguredDeviation(row.id, partNo, ed, currentPersona)
    return true
  }
  /**
   * The vendor's Submit on a form already with MSIL (staged dates, closures): saved and sent at once, so say so and close
   * the form, as after any submit (nothing on the form itself changes to show it went).
   */
  function submitUpdate() {
    // Nothing typed since the form went to MSIL: say so, instead of "submitted to MSIL" for a send that sends nothing.
    if (entry?.validationState === 'Submitted' && !editedRef.current) {
      toast(`${activity.name} · ${partNo}: nothing new to send — MSIL already has this form.`)
      return
    }
    // Unfinished rows of a table sent row by row stay with the vendor (they go once filled): say which.
    const kept = reviewFields(activity).filter((f) => f.rowReview?.sendEachRow).flatMap((f) => {
      const rows: Record<string, any>[] = Array.isArray(localValues[f.key]) ? localValues[f.key] : []
      const open = rows.filter((r) => rowStage(r, f.rowReview!) < 0)
      // The cell's name on that row (e.g. "Vendor comment" on a point carried into a later round, where the accepted plan stays as it is).
      const rr = rowRuleFor(activity, localValues, extra)
      const nameOf = (k: string, r: Record<string, any>) => { const c = f.columns?.find((x) => x.key === k); return c ? (c.altLabel && rr(c.altLabel.when, r) ? c.altLabel.label : c.label) : k }
      const same = open.filter((r) => unchangedSinceSendBack(f.rowReview!, r)).map((r) => `${f.label} · row ${r._sl ?? rows.indexOf(r) + 1}: update the ${(f.rowReview!.mustChangeOnResend ?? []).map((k) => nameOf(k, r)).join(' / ').toLowerCase()} (sent back)`)
      return [...missingRequiredCells(f, open, currentPersona, entry?.validationState, rowRuleFor(activity, localValues, extra)), ...same]
    })
    if (!handleSave(true)) return
    // E2E, Dec 16: the form came back for its rows (e.g. observations of the PIC's audit sent back) and every row is with
    // MSIL again: it is submitted again (not left "Sent back", with the old send-back banner still up).
    const after = useQAStore.getState().entries.find((e) => e.id === entryId)
    if (after?.validationState === 'Sent back' && reviewEntryState(activity, after.values) === 'Submitted') transitionEntryState(entryId, 'Submit', undefined, currentPersona)
    toast(`${activity.name} · ${partNo}: submitted to MSIL.${kept.length ? ` Kept with you until filled: ${kept.join('; ')}.` : ''}`)
    onClose()
  }
  /** Sends the review loops this role fills with the form (GroupReview.separateSubmit off) to their reviewer. */
  function sendLoopsWithForm() {
    for (const g of loopsSentWithForm(activity, calculatedValues, extra, currentPersona)) submitGroup(row.id, partNo, g.id, currentPersona)
  }
  /** RowReview.sendEachRow: the filler sends one finished row to its reviewer now (the form's other edits are saved with it). */
  function sendRowsNow(fieldKey: string, rowIndexes: number[]) {
    handOverToFiller()
    const values = startReview(activity, localValues, entry?.values, undefined, { field: fieldKey, rows: rowIndexes }, rowRuleFor(activity, calculatedValues, extra))
    if (persist(values)) setLocalValues(values)
  }
  /**
   * Client, Dec 9: finished rows the filler has not sent yet (RowReview.sendEachRow), sent from the guide bar in one click
   * instead of hunting for each row's "Send to MSIL".
   */
  const readyToSend = (() => {
    if (following || isNotApplicable(entry)) return undefined
    const rule = rowRuleFor(activity, calculatedValues, extra)
    const per = reviewFields(activity).filter((f) => f.rowReview?.sendEachRow && f.enteredBy === currentPersona).map((f) => {
      const rows: Array<Record<string, any>> = calculatedValues[f.key] ?? []
      return { f, idx: rows.flatMap((r, i) => (canSendRow(f, r, currentPersona, entry?.validationState, rule) ? [i] : [])) }
    }).filter((x) => x.idx.length)
    const count = per.reduce((n, x) => n + x.idx.length, 0)
    if (!count) return undefined
    const to = per[0].f.rowReview?.outsideView?.reviewersAs ?? activity.outsideView?.reviewersAs ?? per[0].f.rowReview!.stages[0].role
    return { count, noun: per[0].f.rowNoun ?? 'row', to, onSend: () => {
      handOverToFiller()
      let v = localValues
      for (const x of per) v = startReview(activity, v, entry?.values, undefined, { field: x.f.key, rows: x.idx }, rowRuleFor(activity, calculatedValues, extra))
      if (persist(v)) setLocalValues(v)
    } }
  })()
  /** Client #245: the summaries at the top take the person to the first place their input or decision is needed. */
  const goToFirstNeedsYou = () => {
    const el = document.querySelector<HTMLElement>('[data-needs-you]')
    if (el) jumpToNeedsYou(el)
  }
  /** Saves the form without the submit checks (used by the group-review panel). */
  function saveValuesOnly(values: Record<string, any>): boolean {
    return persist(values)
  }

  // Delay with the vendor: the activity is past its planned end and the vendor has not given an accepted-or-pending reason.
  const plannedEnd = dates.status === 'resolved' ? dates.end : ''
  const rygNow = calculateRYG(dates, entry?.validationState ?? 'Draft', DEMO_TODAY)
  /**
   * Client #250: the activity has not started (nothing saved or submitted yet) and its planned start has passed: the
   * days it is late to start, shown as "At risk" at the top.
   */
  const startDelay = (() => {
    if (dates.status !== 'resolved' || !dates.start || entry?.notApplicable || entry?.validationState === 'Approved') return 0
    const started = (entry?.history ?? []).length > 0 || Object.values(entry?.values ?? {}).some((v) => !(v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)))
    if (started) return 0
    const d = Math.round((Date.parse(APP_TODAY) - Date.parse(dates.start)) / 86400000)
    return d > 0 ? d : 0
  })()
  const naNow = isNotApplicable(entry)
  // Generic: any blocking rule (sum rules, field checks) or a required cell the current persona owns in a row-review table.
  // Open review loops (in review, rejected, or opened but not submitted) hold up Submit and Approve.
  const loopBlock = useMemo(() => openLoopMessage(activity, calculatedValues, extra), [activity, calculatedValues, extra])
  // "Approve only when …" (ActivityDefinition.approveWhen), e.g. not while the case is still open.
  const canApprove = useMemo(() => approveAllowed(activity, localValues, extra), [activity, localValues, extra])
  // A one-step flow of this role with an approval condition (ActivityDefinition.approveWhen): Submit = close it.
  const closesOnSubmit = activity.flow.steps.length === 1 && activity.flow.steps[0].role === currentPersona && !!activity.approveWhen && canApprove
  // For this role's own Submit: loops it sends with the form (and loops already with the reviewer) do not hold it up.
  const submitLoopBlock = useMemo(() => openLoopMessage(activity, calculatedValues, extra, currentPersona, true), [activity, calculatedValues, extra, currentPersona])
  // The vendor adding to a form already with MSIL (staged dates): what it must give now (e.g. a delay reason) before it goes.
  // Client, Dec 10: a row started and not finished (e.g. a point marked Closed with no closure comment or date) holds up
  // Submit, so nothing half-filled reaches the reviewer.
  const halfFilled = useMemo(() => {
    const rule = rowRuleFor(activity, calculatedValues, extra)
    for (const f of reviewFields(activity)) {
      if (conditionalState[f.key]?.visible === false) continue
      const m = halfFilledRow(f, Array.isArray(calculatedValues[f.key]) ? calculatedValues[f.key] : [], currentPersona, entry?.validationState, rule)
      if (m) return m
    }
    return ''
  }, [activity, calculatedValues, extra, conditionalState, currentPersona, entry])
  const vendorUpdateBlock = currentPersona === 'Vendor' && (entry?.validationState === 'Submitted' || reviewFields(activity).some((f) => f.rowReview?.sendEachRow))
    ? (halfFilled || (entry?.validationState === 'Submitted' ? validateSave(activity, entry, localValues, part, extra, { persona: currentPersona, mandatory: true, fieldVisible: (f) => fieldVisibleToPersona(f, currentPersona) }).issues.find((i) => i.severity === 'block')?.message : undefined) || undefined)
    : undefined
  const submitBlockReason = useMemo(() => {
    if (submitLoopBlock) return submitLoopBlock
    if (halfFilled) return halfFilled
    const blocking = ruleViolations.find((v) => v.severity === 'block' && !v.field)
    if (blocking) return blocking.message
    for (const f of reviewFields(activity)) {
      if (conditionalState[f.key]?.visible === false) continue
      // Rows sent one by one (e.g. Process audit): an unfinished row stays with its filler and does not hold up the rest.
      if (f.rowReview?.sendEachRow) continue
      const miss = missingRequiredCells(f, localValues[f.key] ?? [], currentPersona, entry?.validationState, rowRuleFor(activity, localValues, extra))
      if (miss.length) return miss[0]
    }
    // Every mandatory field this role fills: Submit stays disabled, and this line says what is still missing.
    const missing = validateSave(activity, entry, localValues, part, extra, { persona: currentPersona, mandatory: true, fieldVisible: (f) => fieldVisibleToPersona(f, currentPersona) }).issues.find((i) => i.severity === 'block')
    if (missing) return missing.message
    // A Submit carries something of this role's own (as the My Work grid asks): nothing entered yet → nothing to submit.
    const blank = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)
    const own = activity.fields.some((f) => {
      if (f.dataOnly || f.source === 'calculated' || conditionalState[f.key]?.visible === false || !fieldVisibleToPersona(f, currentPersona)) return false
      if (f.type === 'table') {
        const rows: Array<Record<string, any>> = Array.isArray(localValues[f.key]) ? localValues[f.key] : []
        return rows.some((r) => (f.columns ?? []).some((c) => !c.calc && !c.autoFill && cellOwner(f, c, r) === currentPersona && !blank(r[c.key])))
      }
      return (f.enteredBy === currentPersona || (f.alsoEditableBy ?? []).includes(currentPersona as never)) && !blank(localValues[f.key])
    })
    // (An activity with no input at all — its data comes from the system — is confirmed as it is.)
    if (!own && activity.fields.some((f) => !f.dataOnly && f.source !== 'calculated' && f.enteredBy === currentPersona)) {
      const anyOpen = activity.fields.some((f) => f.enteredBy === currentPersona && !f.dataOnly && conditionalState[f.key]?.visible !== false && fieldVisibleToPersona(f, currentPersona))
      return anyOpen ? 'Nothing entered yet: fill your part of the form first.' : 'Nothing for you to fill yet: waiting for MSIL / system data.'
    }
    return null
  }, [submitLoopBlock, halfFilled, activity, ruleViolations, conditionalState, localValues, currentPersona, entry, extra, part])
  // Sum checks on a table's rows are shown as one line under that table (not in the box at the top).
  const tableOfRule = (ruleId?: string) => {
    const s = (activity.validationRules ?? []).find((r) => r.id === ruleId)?.scope
    return typeof s === 'object' ? s.tableField : undefined
  }
  // A late cell (TableColumn.fillAfterSubmit) this role can still fill on some row, e.g. the vendor's Action Status.
  const fillAfterSubmitOpen = useMemo(() => {
    const rule = rowRuleFor(activity, calculatedValues, extra)
    return reviewFields(activity).some((f) => (Array.isArray(localValues[f.key]) ? localValues[f.key] : []).some((r: Record<string, any>) => (f.columns ?? []).some((c) => c.fillAfterSubmit && cellEditable(f, c, r, currentPersona, entry?.validationState, rule))))
  }, [activity, calculatedValues, extra, localValues, currentPersona, entry])
  // Late cells (TableColumn.fillAfterSubmit) given without another one they need on the same row.
  const lateMissing = useMemo(() => lateCellsMissing(activity, calculatedValues, rowRuleFor(activity, calculatedValues, extra)), [activity, calculatedValues, extra])
  const tableIssues = useMemo(() => {
    const out: Record<string, string[]> = Object.fromEntries(Object.entries(lateMissing).map(([k, v]) => [k, [...v]]))
    for (const v of ruleViolations) {
      const t = tableOfRule(v.ruleId)
      if (t) (out[t] ??= []).push(v.message)
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruleViolations, activity, lateMissing])
  const topViolations = ruleViolations.filter((v) => !tableOfRule(v.ruleId))

  // A resubmission after a send-back is never held up by the delay pop-up: the vendor already submitted once, and the
  // returned rows / values are what the reviewer is waiting for. (The delay banner still asks for a reason.)
  const vendorMustGiveReason =
    currentPersona === 'Vendor' && !isResubmission(entry) && vendorHoldsDelay(activity, entry, String(rygNow), naNow) && needsVendorReason(delayStateOf(entryId, delayReasons).state)
  function handleSubmit() {
    if (vendorMustGiveReason) {
      // The reason pop-up comes first; once the reason is given the submit carries on (no second click).
      submitAfterReason.current = true
      setDelayOpenReq((n) => n + 1)
      return
    }
    doSubmit()
  }
  function doSubmit() {
    if (submitBlockReason) return
    if (!validateForm()) return
    // The history of each row going (back) to review names what the filler changed since the stored values.
    handOverToFiller()
    // What this role fills is submitted now: those cells stay as submitted (FieldDefinition.lockSubmittedCells).
    const finalValues = stampSubmittedCells(activity, startReview(activity, localValues, entry?.values, undefined, undefined, rowRuleFor(activity, calculatedValues, extra)), currentPersona)
    if (!persist(finalValues)) return
    sendLoopsWithForm()
    // E2E, Dec 16: the save itself opened rows this role must fill (e.g. every PPVT action closed → the Re-PPVT round):
    // the form stays with it, not submitted with that round empty (MSIL would be told to review nothing).
    {
      const stored = useQAStore.getState().entries.find((e) => e.id === entryId)
      const opts = { persona: currentPersona, mandatory: true, fieldVisible: (f: FieldDefinition) => fieldVisibleToPersona(f, currentPersona) }
      const before = new Set(validateSave(activity, entry, finalValues, part, extra, opts).issues.filter((i) => i.severity === 'block').map((i) => i.message))
      // Only when nothing of it waits for MSIL's review (a plan sent now is reviewed first; its round's cells come later).
      const inReview = !!stored && reviewFields(activity).some((f) => (Array.isArray(stored.values?.[f.key]) ? stored.values[f.key] : []).some((r: Record<string, any>) => { const st = rowStage(r, f.rowReview!); return st >= 0 && st < f.rowReview!.stages.length }))
      const owed = stored && !inReview ? validateSave(activity, stored, stored.values, part, extra, opts).issues.find((i) => i.severity === 'block' && !before.has(i.message)) : undefined
      if (owed) {
        setLocalValues(stored!.values)
        toast(`Saved. A new round is open: fill it in and submit again (${owed.message}).`)
        return
      }
    }
    transitionEntryState(entryId, 'Submit', undefined, currentPersona)
    // One role fills and approves (e.g. Process audit): once it may be approved, its submit closes the activity.
    if (closesOnSubmit) transitionEntryState(entryId, 'Approve', 'Closed by the PIC', currentPersona)
    // The submit opened the next round for this role (e.g. every PPVT action closed): say so, the form stays with it.
    const after = useQAStore.getState().entries.find((e) => e.id === entryId)
    if (after?.validationState === 'Sent back') {
      const why = [...(after.history ?? [])].reverse().find((h) => h.action === 'Sent back')?.comment
      toast(`Submitted. ${why ?? 'A new round is open: fill it in and submit again.'}`)
    }
  }
  // The latest submit (fresh values and state) for the delay pop-up to call once the reason is given.
  useEffect(() => {
    doSubmitRef.current = doSubmit
  })

  // Row-review activities (PP-03): decisions are taken per point, never on the whole part.
  const reviewField = reviewFields(activity)[0]
  // An outside role (RowReview.outsideView, e.g. the Vendor on SOR) sees every reviewer under one name ("MSIL").
  const outsideAs = (activity.outsideView?.roles.includes(currentPersona as PersonaId) ? activity.outsideView.reviewersAs : undefined)
    ?? reviewFields(activity).find((f) => f.rowReview?.outsideView?.roles.includes(currentPersona as PersonaId))?.rowReview?.outsideView?.reviewersAs
  const rowReviewActive = hasReviewRows(activity, localValues)
  const decisionInfo = reviewField && rowReviewActive
    ? decisionStatus(reviewField, localValues[reviewField.key] ?? [], currentPersona)
    : { awaiting: [] as number[], missing: '', decided: [] as number[], undecided: [] as number[] }
  // Rows accepted on submit that the reviewer has now objected to (RowReview.acceptOnSubmit): they go back to the vendor.
  const objections = (() => {
    const rv = reviewField?.rowReview
    if (!reviewField || !rv?.acceptOnSubmit) return { rows: [] as number[], missing: '' }
    const st = rv.stages[rv.stages.length - 1]
    const rule = rowRuleFor(activity, calculatedValues, extra)
    const rows: Array<Record<string, any>> = localValues[reviewField.key] ?? []
    const idx = rows.flatMap((r, i) => (objectable(reviewField, r, currentPersona, rule) && r[st.decisionColumn] === st.rejectValue ? [i] : []))
    const err = idx.map((i) => objectToRow(reviewField, rows[i], currentPersona, rows[i]).error).find(Boolean)
    return { rows: idx, missing: err ?? '' }
  })()

  function syncReviewState(values: Record<string, any>) {
    const s = reviewEntryState(activity, values)
    // The save itself may already have returned the form (ActivityDefinition.sendBackWhen).
    if (s === 'Sent back' && useQAStore.getState().entries.find((e) => e.id === entryId)?.validationState === 'Sent back') return
    if (s === 'Sent back') transitionEntryState(entryId, 'Send back', 'Points sent back to the vendor', currentPersona)
    else if (s === 'Approved') transitionEntryState(entryId, 'Approve', undefined, currentPersona)
  }

  /**
   * The reviewer's one button on item reviews says what will happen: "Send back 2 points" when any item has ✕,
   * "Approve" when the decisions close the form, "Send to vendor" when they hand the form back (e.g. their own new
   * points), else "Accept 3 points".
   */
  const reviewOutcomeLabel = (() => {
    if (!reviewField || (decisionInfo.awaiting.length === 0 && objections.rows.length === 0)) return ''
    const rv = reviewField.rowReview!
    const nounOf = (n: number) => `${n} ${reviewField.rowNoun ?? 'item'}${n === 1 ? '' : 's'}`
    if (decisionInfo.awaiting.length === 0) return `Send back ${nounOf(objections.rows.length)}`
    if (!rv.stages.some((s) => s.role === currentPersona)) return ''
    const rows: Array<Record<string, any>> = localValues[reviewField.key] ?? []
    const noun = reviewField.rowNoun ?? 'item'
    const plural = (n: number) => `${n} ${noun}${n === 1 ? '' : 's'}`
    // Each row is decided at its own stage (a role may hold several stages, e.g. the plan, then the closure).
    const stOf = (r: Record<string, any> | undefined) => rv.stages[r ? rowStage(r, rv) : -1]
    const rejected = decisionInfo.awaiting.filter((i) => { const st = stOf(rows[i]); return !!st && rows[i]?.[st.decisionColumn] === st.rejectValue }).length + objections.rows.length
    if (rejected > 0) return `Send back ${plural(rejected)}`
    const next = rows.map((r, i) => (decisionInfo.decided.includes(i) ? decideRow(reviewField, r, currentPersona, r).row ?? r : r))
    const values = { ...calculatedValues, [reviewField.key]: next }
    if (reviewEntryState(activity, values) === 'Approved' && approveAllowed(activity, values, extra)) return 'Approve'
    if (sendBackDue(activity, values, extra)) return 'Send to vendor'
    // The decided points go on to the vendor now (e.g. their closure in the next round), the rest wait (client, Dec 9).
    if (reviewEntryState(activity, values) === 'Sent back') return `Send ${plural(decisionInfo.decided.length)} to vendor`
    // Neutral words: a decision may be an acceptance, a closure ("Closed") or a plan accepted (client, Dec 8).
    return `Submit ${decisionInfo.decided.length === 1 ? 'decision' : decisionInfo.decided.length === 0 ? 'decisions' : `${decisionInfo.decided.length} decisions`}`
  })()

  function handleSubmitDecisions() {
    if (!reviewField || decisionInfo.missing || objections.missing || (decisionInfo.awaiting.length === 0 && objections.rows.length === 0)) return
    const rv = reviewField.rowReview!
    if (!rv.stages.some((s) => s.role === currentPersona)) return
    if (!validateForm({ submitRequiredOnly: true })) return
    const rows: Array<Record<string, any>> = localValues[reviewField.key] ?? []
    // Only the rows awaiting this role (with "whole set", rows held for an earlier stage wait) that it has decided; the
    // others stay with it for later (client, Dec 9).
    const awaiting = new Set(decisionInfo.decided)
    const objected = new Set(objections.rows)
    const next = rows.map((r, i) => (objected.has(i) ? objectToRow(reviewField, r, currentPersona, r).row ?? r : awaiting.has(i) ? decideRow(reviewField, r, currentPersona, r).row ?? r : r))
    const values = { ...localValues, [reviewField.key]: next }
    if (!persist(values)) return
    setLocalValues(values)
    syncReviewState(values)
  }

  /**
   * Client, Dec 10: the reviewer sends its decisions on a few rows now ("Send to Vendor" on a row, or "Send all" under a
   * table), as the vendor sends its rows; the rows not chosen stay with the reviewer.
   */
  function sendDecisionsNow(fieldKey: string, rowIndexes: number[]) {
    const f = reviewFields(activity).find((x) => x.key === fieldKey)
    if (!f?.rowReview || !f.rowReview.stages.some((s) => s.role === currentPersona)) return
    const rows: Array<Record<string, any>> = localValues[fieldKey] ?? []
    const ready = new Set(decisionStatus(f, rows, currentPersona).decided.filter((i) => rowIndexes.includes(i)))
    if (!ready.size) return
    if (!validateForm({ submitRequiredOnly: true })) return
    let error = ''
    const next = rows.map((r, i) => {
      if (!ready.has(i)) return r
      const out = decideRow(f, r, currentPersona, r)
      if (out.error) error ||= out.error
      return out.row ?? r
    })
    if (error) { setStoreIssues([error]); return }
    const values = { ...localValues, [fieldKey]: next }
    if (!persist(values)) return
    setLocalValues(values)
    syncReviewState(values)
  }

  function handleApprove() {
    if (loopBlock || !canApprove) return
    // A deviation answered only in the pop-up (not form fields) must be complete before Approve.
    const devMiss = deviationMissing(activity, calculatedValues, extra)
    if (devMiss) { setStoreIssues([devMiss]); setShowDeviation(true); return }
    // The approver's own mandatory fields (e.g. an E-Doc number the deviation asks for) must be filled first.
    if (!validateForm()) { setStoreIssues(['Fill the required fields above before approving.']); return }
    // What the approver changed on the form (e.g. the verification result) is saved with the approval.
    if (!persist(localValues)) return
    transitionEntryState(entryId, 'Approve', picComment, currentPersona)
    setPicComment('')
  }

  /** Reviewer: saves its part (e.g. its NG points) and sends the form to the filler to complete the loop. */
  function handleSendToFiller(loops: GroupReview[]) {
    if (!validateForm()) return
    if (!persist(localValues)) return
    if (entry && entry.validationState !== 'Draft' && entry.validationState !== 'Sent back') {
      transitionEntryState(entryId, 'Send back', loops.map((g) => `${g.label}: ${g.fillerRole} to complete and submit to ${g.reviewerRole}`).join(' · '), currentPersona)
    }
  }
  function handleSendBack() {
    // A form with a row review (SOR points): the rows still open go back to the Vendor too, to be corrected and resubmitted.
    if (rowReviewActive) {
      const values = returnOpenRows(activity, localValues, currentPersona, sendBackComment.trim() || 'Sent back with the form')
      if (!persist(values)) return
      setLocalValues(values)
    } else if (JSON.stringify(localValues) !== JSON.stringify(storeValues ?? {})) {
      // What the PIC entered before sending back (e.g. MSIL verification: Not implemented) goes with it.
      saveValuesOnly(stampFinalCells(activity, localValues, currentPersona))
    }
    transitionEntryState(entryId, 'Send back', sendBackComment, currentPersona)
    setSendBackComment('')
    setShowSendBackModal(false)
  }

  function handlePicEdit() {
    if (!persist(localValues)) return
    transitionEntryState(entryId, 'Edit', picComment, currentPersona)
    setPicComment('')
  }

  function handleMarkNg() {
    if (!ngReason.trim()) return
    markEntryNg(entryId, ngReason.trim(), ngTarget || undefined, currentPersona)
    logAudit({
      persona: currentPersona,
      actorName: currentPersona === 'Vendor' ? part!.vendorName : effectivePicName,
      action: 'Submission marked NG',
      partNo,
      activityId: activity.id,
      templateRowId: row.id,
      detail: `Round ${(entry?.ngRounds?.length ?? 0) + 1}: ${ngReason.trim()}${ngTarget ? ` · next by ${ngTarget}` : ''}`
    })
    setShowNgModal(false)
    setNgReason('')
    setNgTarget('')
  }

  const entryState = entry?.validationState ?? 'Draft'
  const isNa = !!entry?.notApplicable
  // A Not-applicable part is frozen: no entering, submitting or validating until it is reversed
  // A bundled part following its main part takes no actions here (they happen on the main part).
  const isSubmitted = entryState === 'Submitted' && !isNa && !following
  const isPic = currentPersona === 'PIC' || currentPersona === 'SIC' || currentPersona === 'DPM'
  // Client, Dec 16: approvals go in the flow's order — the PIC first, then the SIC, then the DPM. A submitted form is
  // approved (or sent back) only by the role of the step it waits at.
  const atMyStep = currentPersona === 'Admin' || activity.flow.steps[entry?.currentStepIndex ?? 0]?.role === currentPersona
  // … and once the PIC has passed it on to the SIC / DPM, the PIC's and the vendor's fields are read-only until it comes
  // back (a send-back): the approvers decide on what the PIC approved (E2E, Dec 17).
  const pastPicStep = (currentPersona === 'PIC' || currentPersona === 'Vendor') && entry?.validationState === 'Submitted' && ['SIC', 'DPM'].includes(activity.flow.steps[entry?.currentStepIndex ?? 0]?.role ?? '')
  const canSubmit = (entryState === 'Draft' || entryState === 'Sent back') && !isNa && !following
  const isVendorActivity = activity.ownerPersona === 'Vendor' || activity.flow?.steps?.[0]?.role === 'Vendor'
  const isWaitingForVendor = isVendorActivity && canSubmit && currentPersona !== 'Vendor' && currentPersona !== 'Admin' && (!rowReviewActive || (entryState === 'Draft' && decisionInfo.awaiting.length === 0))
  const canVendorEdit = (currentPersona === 'Vendor' || currentPersona === 'Admin') && canSubmit && isVendorActivity
  // MSIL's entry (no vendor step): the role of the entry step (the PIC) fills and submits. The SIC / DPM have no field of
  // their own there, so a Submit of theirs would send the PIC's form on without the PIC's required fields and checks.
  const entryRole = activity.flow?.steps?.[0]?.role ?? 'PIC'
  const canPicEnter = (currentPersona === entryRole || currentPersona === 'Admin') && canSubmit && !isVendorActivity
  /** Some vendor field of the form is shown now (its turn has come, or it is filling already). */
  const vendorFieldsShown = activity.fields.some((f) => !f.dataOnly && f.enteredBy === 'Vendor' && conditionalState[f.key]?.visible !== false)
  /**
   * Client, Dec 16: a form still with the vendor (draft / sent back) on which MSIL answers first — the activity hands it to
   * the vendor by its own answers (sendBackWhen), e.g. Homologation's applicability before the vendor's camera.
   */
  const msilAnswersFirst = isPic && isVendorActivity && canSubmit && !!activity.sendBackWhen &&
    activity.fields.some((f) => !f.dataOnly && f.enteredBy === currentPersona && conditionalState[f.key]?.visible !== false)
  /** Nothing left for the vendor (e.g. not applicable): the PIC closes the form at once (submitted and approved). */
  function closeByMsil() {
    if (!validateForm()) return
    if (!persist(localValues)) return
    transitionEntryState(entryId, 'Submit', 'Answered by MSIL: nothing for the vendor', currentPersona)
    transitionEntryState(entryId, 'Approve', 'Closed by MSIL', currentPersona)
    toast(`${activity.name} · ${partNo}: closed.`)
  }
  const showMarkNa = !isNa && !following && activity.allowNotApplicable === true && canMarkNotApplicable(currentPersona)
  const showReverseNa = isNa && !following && canReverseNotApplicable(currentPersona)

  function handleNaConfirm(reason: string) {
    setNotApplicable(row.id, [partNo], naDialog === 'mark', currentPersona, reason)
    setNaDialog(null)
  }

  const actions = entry?.actions ?? []
  const ngRounds = entry?.ngRounds ?? []
  const openNgRound = ngRounds.find((r) => !r.resolvedAt)
  // Other activities of the same part: their NG rounds, deviations and open actions (for the References tab).
  const refs = useMemo(() => {
    if (!activity.canReferenceOtherActivities) return []
    return entries
      .filter((e) => e.partNo === partNo && e.activityId !== activity.id)
      .map((e) => {
        const act = activities.find((a) => a.id === e.activityId)
        return {
          activityName: act?.name ?? e.activityId,
          ngOpen: (e.ngRounds ?? []).filter((r) => !r.resolvedAt).length,
          ngTotal: (e.ngRounds ?? []).length,
          devs: (e.deviations ?? []).filter((d) => d.status !== 'Approved' && d.status !== 'Rejected').length,
          openActions: (e.actions ?? []).filter((a) => a.status !== 'Done').length
        }
      })
      .filter((r) => r.ngTotal > 0 || r.devs > 0 || r.openActions > 0)
  }, [activity.canReferenceOtherActivities, activity.id, entries, activities, partNo])
  // The point table worked in rounds (with its points summary), and the tables of its rounds' inspections.
  const reportField = activity.fields.find((f) => f.pointsSummary && f.rowReview && f.type === 'table')
  const reportHosts = reportField ? activity.fields.filter((f) => f.showUnderGroupsOf === reportField.key).sort((a, b) => (a.groupOffset ?? 0) - (b.groupOffset ?? 0)) : []
  // Client #253: what each role still has to do on this form (the "Pending with" box at the top).
  const flowTask = part ? taskOf({ activity, entry, part, status: entry ? entry.validationState : 'NotStarted', notApplicable: !!entry?.notApplicable }, { releases: partReleases, acks: partAcks }) : null
  // Client, Dec 16: MSIL answers first (sendBackWhen not yet due, no vendor field shown): the step is MSIL's entry, not the
  // vendor's submit (e.g. Homologation before the PIC's applicability answers).
  const msilRole = activity.flow.steps.find((s) => s.role !== 'Vendor')?.role ?? 'PIC'
  const headerTask = flowTask && /^Vendor (Submit|Resubmit)$/.test(flowTask) && activity.sendBackWhen && !vendorFieldsShown && !sendBackDue(activity, calculatedValues, extra)
    ? `${msilRole} Data Entry` : flowTask
  const pendency = useMemo(
    () => (activity.pendencyBox === false || !part || entry?.notApplicable ? [] : pendencyOf(activity, entry, localValues, part, extra, { task: headerTask, fieldVisible: (f, role) => fieldVisibleToPersona(f, role as PersonaId) })),
    [activity, entry, localValues, part, extra, headerTask]
  )
  // Client, Dec 13: the Summary tab (second, after Form) on every form: first the points summary of each reviewed table
  // with rows (NG points, SOR points, observations, Non-OT / Non-OTOP reasons), then the full report; all in the Excel.
  const hasSummaryTab = !!reportField || activity.formReport !== false
  const pointSummaries = useMemo(
    // (Also read by the risk reasons, so built whether or not the tab is shown.)
    () => reviewFields(activity)
      .filter((f) => fieldVisibleToPersona(f, currentPersona) && conditionalState[f.key]?.visible !== false)
      .map((f) => buildPointsSummary(f, Array.isArray(calculatedValues[f.key]) ? calculatedValues[f.key] : [], currentPersona))
      .filter((s): s is PointsSummaryModel => !!s),
    [activity, currentPersona, conditionalState, calculatedValues]
  )
  const allTabs: TabItem[] = [
    { id: 'form', label: 'Form' },
    ...(hasSummaryTab ? [{ id: 'summary', label: 'Summary' }] : []),
    ...(activity.trackNgRounds ? [{ id: 'ng', label: `NG rounds (${ngRounds.length})` }] : []),
    { id: 'documents', label: `Documents (${documents.filter((d) => d.entryId === entryId && (currentPersona !== 'Vendor' || d.uploadedBy === 'Vendor')).length})` },
    { id: 'actions', label: `Actions (${actions.length})` },
    { id: 'deviations', label: `Deviations (${(entry?.deviations ?? []).length})` },
    ...(activity.canReferenceOtherActivities ? [{ id: 'refs', label: `References (${refs.length})` }] : []),
    { id: 'history', label: `History (${historyFor(entry?.history ?? [], currentPersona).length})` },
  ]
  // The Builder's preview: the tabs that show the form itself (documents, actions and deviations are the part's own records).
  const tabs = preview ? allTabs.filter((t) => ['form', 'summary', 'ng', 'history'].includes(t.id)) : allTabs

  // ── Excel template for this part's form ──
  const [excelReport, setExcelReport] = useState<UploadSummary | null>(null)
  const [excelBusy, setExcelBusy] = useState(false)
  const excelInput = useRef<HTMLInputElement>(null)
  const effectivePicName = part ? getPicOn(part, picAssignments, DEMO_TODAY).name || currentPersona : currentPersona
  const excelColumns: FillColumn[] = activity.fields
    .filter((f) => excelFillable(f) && fieldVisibleToPersona(f, currentPersona) && f.enteredBy === currentPersona)
    .map((f) => ({ id: f.key, header: f.label, field: f }))
  const excelCanFill = !isNa && (canVendorEdit || canPicEnter)
  const excelMeta = { screen: 'part-form', activityId: activity.id, templateRowId: row.id, partNo, role: currentPersona }
  const excelRow: FillRow | null = part
    ? {
        partNo,
        section: part.section,
        partName: part.partName,
        model: part.model,
        editable: (id) => {
          const f = activity.fields.find((x) => x.key === id)
          return !!f && canEditField(f, currentPersona, entry, conditionalState[id], inGroupKeys.has(id)) && conditionalState[id]?.visible !== false
        },
        value: (id) => localValues[id]
      }
    : null
  async function downloadExcelTemplate() {
    if (!excelRow) return
    setExcelBusy(true)
    try {
      const blob = await downloadFillTemplate({
        title: `${activity.name} · ${partNo} · ${currentPersona}`,
        note: 'One row for this part. Fill your own fields.',
        meta: excelMeta,
        columns: excelColumns,
        rows: [excelRow]
      })
      downloadBlob(blob, `${activity.id}_${partNo}_${currentPersona}_template.xlsx`)
      logAudit({ persona: currentPersona, actorName: currentPersona === 'Vendor' ? part!.vendorName : effectivePicName, action: 'Excel template downloaded', partNo, activityId: activity.id, templateRowId: row.id, detail: `${activity.name}, part form` })
    } finally {
      setExcelBusy(false)
    }
  }
  async function uploadExcel(file: File | undefined) {
    if (!file || !excelRow) return
    setExcelBusy(true)
    try {
      const summary = await applyUpload(file, excelMeta, excelColumns, [excelRow], (_r, id, value) => handleFieldChange(id, value))
      setExcelReport(summary)
      logAudit({
        persona: currentPersona,
        actorName: currentPersona === 'Vendor' ? part!.vendorName : effectivePicName,
        action: 'Excel upload staged',
        partNo,
        activityId: activity.id,
        templateRowId: row.id,
        detail: `${file.name}: ${summary.cellsStaged} value${summary.cellsStaged !== 1 ? 's' : ''} staged on the form for review, ${summary.issues.length} left out`
      })
    } finally {
      setExcelBusy(false)
      if (excelInput.current) excelInput.current.value = ''
    }
  }
  const visibleFields = formFields.filter((f) => !f.dataOnly && conditionalState[f.key]?.visible !== false && !(conditionalState[f.key] as { hiddenFor?: string[] } | undefined)?.hiddenFor?.includes(currentPersona) && fieldVisibleToPersona(f, currentPersona))
  // Client, Dec 12: the one status strip at the top (StatusHeader) — what waits for the viewer, what is with the other
  // side and since when, what happened last, and the step bar. Read from pendencyOf, the history and the activity's
  // steps (FieldDefinition.workspaceSteps where a shown table has them, else the flow's tasks); it decides nothing.
  const statusNow = statusModel({ pending: pendency, role: currentPersona, history: historyFor(entry?.history ?? [], currentPersona), closed: entryState === 'Approved', notApplicable: isNa })
  const statusSteps: StatusStep[] = (() => {
    if (isNa || !part) return []
    // Client, Dec 17: the Progress Status is the activity's own work stages (ActivityDefinition.progressSteps, set in the
    // Activity Builder; else a table's workspaceSteps; else the form's sections; else its approval flow) — never the
    // part handshake (PIC Release / Vendor Acknowledge). "Closed" is added, done when the activity is closed.
    const closed = entryState === 'Approved'
    const ctxValues = { ...calculatedValues, _state: entryState, _step: entry?.currentStepIndex ?? 0 }
    const rule = rowRuleFor(activity, ctxValues, extra)
    const flowSteps = activity.flow.steps
    const sections = [...new Set(formFields.filter((f) => f.section && f.enteredBy !== 'System').map((f) => f.section!))]
    const list: { label: string; done: boolean }[] =
      activity.progressSteps?.length ? activity.progressSteps.map((st) => ({ label: st.label, done: rule(st.doneWhen, {}) }))
      : formFields.find((f) => f.workspaceSteps?.length) ? formFields.find((f) => f.workspaceSteps?.length)!.workspaceSteps!.filter((st) => st.label !== 'Closed').map((st) => ({ label: st.label, done: rule(st.doneWhen, {}) }))
      : sections.length > 1 ? sections.map((sec) => ({ label: sec.replace(/^\d+\s*·\s*/, ''), done: closed || formFields.some((f) => f.section === sec && f.enteredBy !== 'System' && ![undefined, null, ''].includes(calculatedValues[f.key]) && !(Array.isArray(calculatedValues[f.key]) && !calculatedValues[f.key].length)) }))
      : flowSteps.map((st, k) => ({ label: k === 0 ? `${st.role} entry` : `${st.role} approval`, done: closed || (entryState === 'Submitted' && (entry?.currentStepIndex ?? 0) > k) }))
    const steps = [...list, { label: 'Closed', done: closed }]
    const at = closed ? steps.length : steps.findIndex((x) => !x.done)
    return steps.map((x, i) => ({ label: x.label, state: at < 0 || i < at ? 'done' : i === at ? 'current' : 'pending' }))
  })()
  // Client, Dec 16: a finish-to-start predecessor of the same part running late, and the form's RYG (every logic that
  // applies, worst wins), from the values on screen.
  const predecessorNow = useMemo(() => (part && activity.dependsOn?.length && !isNa
    ? predecessorRisk(activity, row, part, dates.status === 'resolved' ? dates.start : undefined, { activities, entries, templateRows, models }, APP_TODAY)
    : undefined), [activity, row, part, dates, activities, entries, templateRows, models, isNa])
  const rygNowDetail = useMemo(() => (part ? rygDetail({
    def: activity, entry: storedEntry ? { ...storedEntry, values: calculatedValues } : undefined, dates, values: calculatedValues,
    today: APP_TODAY, mrd: milestoneMrd || extra.mrd, predecessor: predecessorNow
  }) : undefined), [activity, storedEntry, calculatedValues, dates, milestoneMrd, extra, predecessorNow, part])
  // Client 182 / 183 / Dec 14: a late step that pushes the later ones — this activity's own, or an upstream activity of
  // the same part (e.g. OT's tool steps for the Part inspection); shown in the "Pending with" line.
  const cascadeNow: { label: string; emphasis: string; title: string } | undefined = (() => {
    if (isNa || entryState === 'Approved' || !part) return undefined
    const mine = activity.cascade ? cascadeRisk(activity, applyCalcFields(activity, localValues, extra), activities.some((a) => a.dependsOn?.some((d) => d.activityId === activity.id))) : undefined
    const up = mine ? undefined : activities.filter((a) => a.cascade?.downstream?.includes(activity.id)).map((a) => {
      const e = entries.find((x) => x.activityId === a.id && x.partNo === partNo && !x.notApplicable)
      const r = e ? cascadeRisk(a, applyCalcFields(a, e.values ?? {}, { part: part as unknown as Record<string, any> })) : undefined
      return r ? { r, name: a.name } : undefined
    }).find(Boolean)
    const risk = mine ? { r: mine, name: '' } : up
    // Client, Dec 16: else a finish-to-start predecessor of this trial running late (ActivityDefinition.dependsOn).
    if (!risk && predecessorNow) {
      const p = predecessorNow
      return { label: p.activity, emphasis: `(${p.days} day${p.days === 1 ? '' : 's'})`, title: `At risk: ${p.activity} — ${p.from}; this activity may start ${p.days} day${p.days === 1 ? '' : 's'} after its planned start.` }
    }
    if (!risk) return undefined
    const moved = risk.r.impacted.length ? `; ${risk.r.impacted.map((i) => i.label).join(', ')} ${risk.r.impacted.length === 1 ? 'moves' : 'move'} with it` : ''
    return {
      label: `${risk.name ? `${risk.name} · ` : ''}${risk.r.from}`,
      emphasis: `(${risk.r.days} day${risk.r.days === 1 ? '' : 's'} overdue)`,
      title: `At risk: ${risk.name ? `${risk.name} — ` : ''}${risk.r.from} is ${risk.r.days} day${risk.r.days === 1 ? '' : 's'} late${moved}${risk.name ? '; this activity may slip too.' : '.'}`
    }
  })()
  /**
   * Client, Dec 14: the form is "At risk" when any one of these holds (none on a closed or not-applicable form):
   *  1. the activity started after its planned start (its first save or submission);
   *  2. an open NG point's timeline / closure is beyond the MRD, or it is still open once the MRD passed;
   *  3. an NG point sent back has no new plan PLAN_RESEND_DAYS days later;
   *  4. cascading risk (a late step pushes the later ones);
   *  5. the activity has not started and its planned start has passed.
   */
  const riskReasons: RiskReason[] = (() => {
    if (isNa || entryState === 'Approved' || !part) return []
    const out: RiskReason[] = []
    const plannedStart = dates.status === 'resolved' ? dates.start : ''
    const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`
    if (startDelay > 0) {
      out.push({ id: 'notStarted', icon: 'calendar', chip: `Delay: ${days(startDelay)}`, title: `Not started: the planned start ${showDate(plannedStart)} passed ${days(startDelay)} ago` })
    } else if (plannedStart) {
      const first = (entry?.history ?? []).map((h) => String(h.timestamp ?? '').slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()[0]
      const late = first ? Math.round((Date.parse(first) - Date.parse(plannedStart)) / 86400000) : 0
      if (late > 0) out.push({ id: 'startedLate', icon: 'calendar', chip: `Started ${days(late)} late`, title: `Started late: first entry on ${showDate(first)}, planned start ${showDate(plannedStart)} (${days(late)} late)` })
    }
    const pr = pointRisks(pointSummaries, milestoneMrd || extra.mrd, APP_TODAY)
    const seePoints = hasSummaryTab ? { label: 'See points', onClick: () => setActiveTab('summary') } : undefined
    const pointLine = (p: PointRisk) => `${p.table} · ${p.noun} #${p.no}: ${p.detail}`
    if (pr.beyondMrd.length) out.push({ id: 'beyondMrd', icon: 'flag', chip: `${pr.beyondMrd.length} NG beyond MRD`, title: `NG closure beyond MRD (MRD ${showDate(milestoneMrd || extra.mrd || '')})`, lines: pr.beyondMrd.map(pointLine), action: seePoints })
    if (pr.planOverdue.length) out.push({ id: 'planOverdue', icon: 'clock', chip: `${pr.planOverdue.length} plan${pr.planOverdue.length === 1 ? '' : 's'} not resent`, title: `Action plan not submitted within ${PLAN_RESEND_DAYS} days of being sent back`, lines: pr.planOverdue.map(pointLine), action: seePoints })
    // Shown in this order: the start, the cascading risk (it moves later steps), then the points.
    if (cascadeNow) out.splice(out.length - (pr.beyondMrd.length ? 1 : 0) - (pr.planOverdue.length ? 1 : 0), 0, { id: 'cascade', icon: 'link', chip: `Cascading: ${cascadeNow.label}`, emphasis: cascadeNow.emphasis, title: cascadeNow.title })
    return out
  })()
  /** Client, Dec 14: what the guide bar says when no place on the form waits for the viewer's input. */
  const guideIdle = (): GuideIdle => {
    if (isNa) return { tone: 'done', text: 'Not applicable: nothing to fill on this form.' }
    if (statusNow.tone === 'closed') return { tone: 'done', text: 'Closed: nothing pending on this form.' }
    const mine = statusNow.yours.items
    const withOthers = statusNow.others.filter((o) => o.items.length > 0).map((o) => `${statusName(o.role)} (${o.items.join(' · ')})`)
    // E2E, Dec 16: "Submit" is the viewer's step, but there is nothing to fill until MSIL gives its part (e.g. the PIC's
    // "Homologation applicable"): say whom it waits for, not "Submit" on a button that stays off.
    if (statusNow.tone === 'yours' && mine.length && mine.every((m) => /^Submit\b/.test(m)) && submitBlockReason?.startsWith('Nothing for you to fill yet'))
      return { tone: 'waiting', text: `Nothing needs your input now. ${withOthers.length ? `Waiting for ${withOthers.join(' and ')}` : 'Waiting for MSIL to give its part first'}.` }
    if (statusNow.tone === 'yours' && mine.length) return { tone: 'yours', text: `Your next step: ${mine.join(' · ')} (buttons at the bottom of the form).` }
    if (withOthers.length) return { tone: 'waiting', text: `Nothing needs your input now. Waiting for ${withOthers.join(' and ')}.` }
    return { tone: 'waiting', text: 'Nothing needs your input now.' }
  }
  /** How a role is named to the viewer: the vendor sees MSIL's roles as one name (outsideView), else "MSIL". */
  const statusName = (role: string, actor?: string) =>
    role === 'System' ? 'the system'
      : currentPersona === 'Vendor' && role !== 'Vendor' ? (outsideAs ?? 'MSIL')
        : role === 'Vendor' ? (actor || 'Vendor')
          : actor ? `${actor} (${role})` : role
  // Fields this role enters: its own, ones it may also edit, and tables with a column of its own (never calculated ones).
  const isMine = (f: FieldDefinition) => f.source !== 'calculated' && f.enteredBy !== 'System' && (
    f.enteredBy === currentPersona || !!f.alsoEditableBy?.includes(currentPersona as PersonaId) ||
    (f.type === 'table' && (f.columns ?? []).some((c) => !c.calc && (c.enteredBy ?? f.enteredBy) === currentPersona)))
  const mineKeys = new Set(visibleFields.filter(isMine).map((f) => f.key))
  // A cycle table stays when a table shown inside its cycles is this role's, so those cards still draw.
  for (const f of visibleFields) if (mineKeys.has(f.key)) for (const h of [f.showUnderGroupsOf, f.showUnderGroupsOfElse]) if (h && visibleFields.some((x) => x.key === h)) { mineKeys.add(h); break }
  // … and the tables shown in the cycles of a table of this role stay too (client, Dec 9: e.g. the PIC's NG points keep
  // the re-inspection strip of each round, though the PIC fills nothing in it).
  for (const f of visibleFields) if (!mineKeys.has(f.key) && [f.showUnderGroupsOf, f.showUnderGroupsOfElse].some((h) => !!h && mineKeys.has(h))) mineKeys.add(f.key)
  const canFilterMine = !!currentPersona && !isNa && mineKeys.size < visibleFields.length
  // Reference links (e.g. the SAP lessons-learnt records) stay with "Fields I fill": they help fill the form. So does a
  // dates table (ActivityDefinition.fieldGrid, e.g. OT's dates by event): the PIC checks the vendor's dates there.
  const inGrid = (f: FieldDefinition) => (activity.fieldGrid ?? []).some((g) => g.rows.some((r) => r.cells.includes(f.key)))
  const formShownFields = myFieldsOnly && canFilterMine ? visibleFields.filter((f) => mineKeys.has(f.key) || !!f.sapView || inGrid(f)) : visibleFields

  if (!part) {
    return (
      <>
        <div className="fixed inset-0 z-40 bg-black/30" onClick={onClose} />
        <div className="fixed top-0 right-0 z-50 h-full w-full max-w-2xl bg-white shadow-2xl flex items-center justify-center">
          <p className="text-[var(--color-muted)]">Part not found</p>
        </div>
      </>
    )
  }

  const currentPic = getPicOn(part, picAssignments, DEMO_TODAY)

  // Release / recall is done on Part Allocation, not on this form.

  // Vendor planned timeline. Shown only for activities the Admin opened for it.
  const vtAllowed = activity.allowVendorPlannedTimeline === true
  const vt = entry?.vendorTimeline
  const canEditTimeline =
    currentPersona === 'Vendor' || currentPersona === 'PIC' || currentPersona === 'SIC' || currentPersona === 'Admin'

  function openTimelineEditor() {
    setTlStart(vt?.current.start ?? (templateDates.status === 'resolved' ? templateDates.start : ''))
    setTlEnd(vt?.current.end ?? (templateDates.status === 'resolved' ? templateDates.end : ''))
    setTlEditing(true)
  }

  function saveTimeline() {
    if (!tlStart || !tlEnd || tlStart > tlEnd) return
    const actorName = currentPersona === 'Vendor' ? part!.vendorName : undefined
    setVendorTimeline(row.id, part!.partNo, tlStart, tlEnd, currentPersona, actorName)
    setTlEditing(false)
  }

  // Actions / recommendations.
  const canManageActions = currentPersona === 'PIC' || currentPersona === 'SIC' || currentPersona === 'Admin'
  const picActorName = currentPersona === 'PIC' ? currentPic.name || undefined : undefined

  function createAction() {
    if (!naTitle.trim()) return
    addAction(
      row.id,
      part!.partNo,
      { title: naTitle, description: naDesc, assignedTo: 'Vendor', assignedToName: part!.vendorName, targetDate: naTarget || undefined },
      currentPersona,
      picActorName
    )
    setNaTitle('')
    setNaDesc('')
    setNaTarget('')
    setNewActionOpen(false)
  }

  function changeActionStatus(actionId: string, status: 'Open' | 'In progress' | 'Done') {
    const actorName = currentPersona === 'Vendor' ? part!.vendorName : picActorName
    updateAction(row.id, part!.partNo, actionId, { status }, currentPersona, actorName)
  }

  function changeActionTarget(actionId: string, targetDate: string) {
    updateAction(row.id, part!.partNo, actionId, { targetDate }, currentPersona, picActorName)
  }

  // Deviations.
  const deviations = entry?.deviations ?? []
  function createDeviation() {
    if (!devTitle.trim()) return
    addDeviation(row.id, part!.partNo, { title: devTitle, description: devDesc, edocNumber: devEdoc, targetDate: devTarget || undefined }, currentPersona, picActorName)
    setDevTitle(''); setDevDesc(''); setDevEdoc(''); setDevTarget(''); setNewDevOpen(false)
  }
  function decideDeviation(id: string, action: 'Approve' | 'Reject' | 'Send back') {
    advanceDeviation(row.id, part!.partNo, id, action, currentPersona, picActorName)
  }

  const formDialogs = (
    <>
      {/* Generated rows with data about to be removed (their count was lowered) */}
      <Modal
        open={!!pendingDrop}
        onClose={() => { if (pendingDrop) setLocalValues((prev) => ({ ...prev, ...pendingDrop.revert })); setPendingDrop(null) }}
        title={`Remove ${pendingDrop?.n ?? 0} row${pendingDrop?.n === 1 ? '' : 's'} with data?`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => { if (pendingDrop) setLocalValues((prev) => ({ ...prev, ...pendingDrop.revert })); setPendingDrop(null) }}>Keep</Button>
            <Button variant="danger" size="sm" onClick={() => { if (pendingDrop) setLocalValues((prev) => ({ ...prev, ...pendingDrop.apply })); setPendingDrop(null) }}>Remove</Button>
          </>
        }
      >
        <p className="text-sm text-[var(--color-muted)]">{pendingDrop?.label}</p>
      </Modal>

      {cascadeAlert && (
        <Modal open onClose={() => setCascadeAlert(null)} title="Risk: cascading delay" size="sm"
          footer={<Button variant="primary" size="sm" onClick={() => setCascadeAlert(null)}>OK</Button>}>
          <div className="text-sm text-[var(--color-text)]" data-testid="cascade-alert">
            <p>{cascadeAlert.from} is {cascadeAlert.days} day{cascadeAlert.days === 1 ? '' : 's'} later than planned. The later steps move with it:</p>
            <ul className="mt-2 list-disc pl-5 text-[12px]">
              {cascadeAlert.impacted.map((i) => (
                <li key={i.label}>{i.label}{i.planned ? `: planned ${showDate(i.planned)} → now about ${showDate(i.expected ?? '')}` : ''}</li>
              ))}
              {(activity.cascade?.downstream ?? []).map((id) => activities.find((a) => a.id === id)).filter(Boolean).map((a) => (
                <li key={a!.id}>{a!.name} of this part</li>
              ))}
            </ul>
          </div>
        </Modal>
      )}
      {mrdAlert && (
        <Modal
          open
          onClose={() => setMrdAlert(null)}
          title="Date beyond MRD"
          size="sm"
          footer={
            <>
              <Button variant="secondary" size="sm" onClick={() => { handleFieldChange(mrdAlert.key, mrdAlert.prev); setMrdAlert(null) }}>Change date</Button>
              <Button variant="primary" size="sm" onClick={() => setMrdAlert(null)}>Keep date</Button>
            </>
          }
        >
          <p className="text-sm text-[var(--color-text)]" data-testid="mrd-alert">
            {showDate(mrdAlert.date)} is {mrdAlert.days} day{mrdAlert.days === 1 ? '' : 's'} after the MRD ({showDate(milestoneMrd ?? '')}). A date beyond MRD needs an MSIL deviation.
          </p>
        </Modal>
      )}
      {showDeviation && (
        <DeviationPopup
          partNo={partNo}
          mrd={milestoneMrd ?? ''}
          activityId={activity.id}
          initialEdocNumber={String(activity.deviation ? localValues[activity.deviation.edocField] ?? '' : '')}
          onClose={() => setShowDeviation(false)}
          title={activity.deviation?.title}
          message={activity.deviation?.message}
          fetchStatus={activity.deviation?.fetchStatus !== false}
          raisedAnswers={activity.deviation?.raisedField ? devAnswers : undefined}
          initialRaised={activity.deviation?.raisedField ? String(localValues[activity.deviation.raisedField] ?? '') : ''}
          statusOptions={activity.deviation?.manualStatus && activity.deviation.statusField ? activity.fields.find((f) => f.key === activity.deviation!.statusField)?.options ?? activity.deviation.statusOptions ?? ['Approved', 'Pending', 'Rejected'] : undefined}
          initialStatus={activity.deviation?.statusField ? String(localValues[activity.deviation.statusField] ?? '') : ''}
          onEdocSave={(edocNo, deviationStatus, raised) => {
            if (activity.deviation) {
              const dev = activity.deviation
              if (dev.raisedField && raised) handleFieldChange(dev.raisedField, raised)
              if (!dev.raisedField || raised === devAnswers?.yes) {
                handleFieldChange(dev.edocField, edocNo)
                // The approval status is stored when the E-Doc lookup is on or it is picked by hand.
                const statusKey = dev.fetchStatus !== false || dev.manualStatus ? dev.statusField : undefined
                const sf = statusKey ? activity.fields.find((f) => f.key === statusKey) : undefined
                if (statusKey && deviationStatus) handleFieldChange(statusKey, edocStatusToOption(deviationStatus, sf?.options))
              }
            }
            setShowDeviation(false)
          }}
        />
      )}
    </>
  )

  // Client, Dec 13 (space): the form's tools — applicability, Excel and the field filter — share the tab row instead of
  // taking a line of their own; Excel is one small menu (download the template, upload it).
  const showExcel = excelColumns.length > 0 && excelCanFill
  const closeMenu = (e: { currentTarget: HTMLElement }) => e.currentTarget.closest('details')?.removeAttribute('open')
  const formToolbar = activeTab === 'form' && ((activity.showApplicability && !isNa) || showExcel || (!(isNa && activity.showApplicability) && canFilterMine)) ? (
    <div className="flex flex-wrap items-center justify-end gap-2 text-[11px] text-[var(--color-muted)]" data-form-toolbar>
      {activity.showApplicability && !isNa && (
        <span className="inline-flex items-center gap-1" data-testid="applicability-line" title="Set on the Applicability screen">
          Applicability <span className="rounded-full bg-[#dcfce7] px-2 py-0.5 font-semibold text-[#166534]">Yes</span>
        </span>
      )}
      {showExcel && (
        <details className="relative" data-excel-menu>
          <summary className="cursor-pointer list-none rounded-md border border-[var(--color-border)] bg-white px-2 py-0.5 font-medium text-[var(--color-text)] hover:border-[var(--color-primary)] [&::-webkit-details-marker]:hidden"
            title="Fill this form from Excel: download the template, fill it in, upload it, then review and submit.">Excel ▾</summary>
          <div className="absolute right-0 z-30 mt-1 flex w-44 flex-col rounded-md border border-[var(--color-border)] bg-white p-1 text-[12px] text-[var(--color-text)] shadow-lg">
            <button type="button" disabled={excelBusy} onClick={(e) => { closeMenu(e); downloadExcelTemplate() }} className="rounded px-2 py-1 text-left hover:bg-[var(--color-surface)] disabled:opacity-50">Download template</button>
            <button type="button" disabled={excelBusy} onClick={(e) => { closeMenu(e); excelInput.current?.click() }} className="rounded px-2 py-1 text-left hover:bg-[var(--color-surface)] disabled:opacity-50">Upload Excel</button>
          </div>
        </details>
      )}
      {showExcel && <input ref={excelInput} type="file" accept=".xlsx" className="hidden" aria-label="Upload filled Excel template" onChange={(e) => uploadExcel(e.target.files?.[0])} />}
      {!(isNa && activity.showApplicability) && canFilterMine && (
        <span className="inline-flex items-center gap-1.5" data-my-fields-filter>
          Show
          <span role="group" aria-label="Fields shown" className="inline-flex overflow-hidden rounded-md border border-[var(--color-border)]">
            {([[false, `All fields (${visibleFields.length})`], [true, `Fields I fill (${mineKeys.size})`]] as const).map(([on, label]) => (
              <button key={String(on)} type="button" aria-pressed={myFieldsOnly === on} onClick={() => setMyFieldsOnly(on)}
                className={`px-2 py-0.5 ${myFieldsOnly === on ? 'bg-[var(--color-primary)] text-white' : 'bg-white text-[var(--color-text)] hover:bg-[var(--color-surface)]'}`}>
                {label}
              </button>
            ))}
          </span>
        </span>
      )}
    </div>
  ) : null

  // The content of the active tab (also used on its own when embedded in another drawer).
  const tabBody = (
    <>
          {activeTab === 'documents' && (
            <DocumentsTab
              entryId={entryId}
              templateRowId={row.id}
              activityId={activity.id}
              partNo={partNo}
              persona={currentPersona}
              actorName={currentPersona === 'Vendor' ? part.vendorName : effectivePicName}
              open={!isNa}
            />
          )}
          {/* The form's tools sit on the tab row (formToolbar); embedded, they stay above the form. */}
          {embedTab && formToolbar}
          {activeTab === 'form' && excelReport && <UploadReport summary={excelReport} onClose={() => setExcelReport(null)} />}
          {/* Where this person's input is needed, with a jump to each place (client, Dec 9: many points over many rounds). */}
          {/* Client, Dec 14: always there on the form, at every step, saying what to do or what happens next. */}
          {activeTab === 'form' && <NeedsYouGuide ready={isNa ? undefined : readyToSend} idle={guideIdle()} />}
          {activeTab === 'form' && activity.deviation && actualBeyondMrd && currentPersona === devEnteredBy && !isNa && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-[#fde68a] bg-[#fffbeb] px-3 py-2 text-xs text-[#92400e]">
              <span className="mr-auto" data-testid="deviation-banner">
                {activity.deviation.title ?? 'Deviation required'}
                {activity.deviation.raisedField && localValues[activity.deviation.raisedField] ? (localValues[activity.deviation.raisedField] === devAnswers?.no ? ' · Deviation pending' : ` · Deviation raised: ${localValues[activity.deviation.raisedField]}`) : ''}
                {localValues[activity.deviation.edocField] ? ` · E-Doc ${localValues[activity.deviation.edocField]}` : ''}
                {activity.deviation.statusField && localValues[activity.deviation.statusField] ? ` · ${localValues[activity.deviation.statusField]}` : ''}
              </span>
              <Button variant="secondary" size="sm" onClick={() => setShowDeviation(true)}>{localValues[activity.deviation.edocField] || (activity.deviation.raisedField && localValues[activity.deviation.raisedField]) ? 'Change deviation' : 'Enter deviation'}</Button>
            </div>
          )}
          {activeTab === 'form' && (canVendorEdit || canPicEnter || storeIssues.length > 0 || visibleFields.some((f) => canEditField(f, currentPersona, entry, conditionalState[f.key], inGroupKeys.has(f.key)))) && (topViolations.length > 0 || storeIssues.length > 0) && (
            <div role="alert" className="mb-3 rounded-lg border border-[#fcd34d] bg-[#fffbeb] px-3 py-2 text-xs text-[#78350f]">
              <div className="mb-1 font-semibold">{storeIssues.length > 0 ? 'Not saved: a rule blocks this' : 'Please correct these before saving or submitting'}</div>
              <ul className="list-disc space-y-0.5 pl-4">
                {(storeIssues.length > 0 ? storeIssues : topViolations.map((v) => v.message)).map((m, i) => <li key={i}>{m}</li>)}
              </ul>
            </div>
          )}
          {activeTab === 'form' && !(isNa && activity.showApplicability) && myFieldsOnly && canFilterMine && mineKeys.size === 0 && (
            <p className="mb-3 rounded-lg border border-dashed border-[var(--color-border)] px-3 py-4 text-center text-xs text-[var(--color-muted)]">
              No fields on this form are filled by {currentPersona}. Choose “All fields” to see the form.
            </p>
          )}
          {activeTab === 'form' && !(isNa && activity.showApplicability) && !(myFieldsOnly && canFilterMine && mineKeys.size === 0) && (
            <FormTab
              part={part}
              entry={entry}
              localValues={localValues}
              liveValues={liveValues}
              calcValues={calculatedValues}
              visibleFields={formShownFields}
              conditionalState={conditionalState}
              fetchState={fetchState}
              fieldErrors={fieldErrors}
              currentPersona={isNa ? '' : currentPersona}
              onFieldChange={handleFieldChangeChecked}
              following={following || pastPicStep}
              onFetchField={handleFetchField}
              activity={activity}
              templateRowId={row.id}
              partNo={partNo}
              extra={extra}
              inGroupKeys={inGroupKeys}
              saveValues={saveValuesOnly}
              sendRows={isNa ? undefined : sendRowsNow}
              sendDecisions={isNa ? undefined : sendDecisionsNow}
              tableIssues={tableIssues}
            />
          )}
          {/* Client, Dec 13: the Summary tab: the points summaries first, the full report below (one Excel with both). */}
          {activeTab === 'summary' && hasSummaryTab && (
            <div className="space-y-4" data-testid="summary-tab">
              {pointSummaries.map((s) => <PointsSummary key={s.field.key} summary={s} />)}
              {reportField ? (() => {
                const rowsOf = (k?: string): Record<string, any>[] => (k && Array.isArray(calculatedValues[k]) ? calculatedValues[k] : [])
                const first = reportHosts.find((f) => (f.groupOffset ?? 0) === 0)
                const later = reportHosts.find((f) => (f.groupOffset ?? 0) > 0)
                const headline = activity.headline ? String(calculatedValues[activity.headline.field] ?? '') : ''
                return (
                  <NgPointsReport
                    field={reportField}
                    rows={rowsOf(reportField.key)}
                    firstInspection={rowsOf(first?.key)[0]}
                    reinspections={rowsOf(later?.key)}
                    persona={currentPersona}
                    summaries={pointSummaries}
                    info={{ partNo, partName: part?.partName, model: part?.model, vendor: part?.vendorName, pic: currentPersona === 'Vendor' ? undefined : effectivePicName, mrd: extra.mrd, result: headline || undefined, caseStatus: calculatedValues.case_status ? String(calculatedValues.case_status) : undefined }}
                  />
                )
              })() : (
            <FormReport
              summaries={pointSummaries}
              activity={activity}
              values={calculatedValues}
              states={conditionalState}
              persona={currentPersona}
              reviewersAs={outsideAs}
              extra={extra}
              history={historyFor(entry?.history ?? [], currentPersona).map((h) => (outsideAs && h.persona !== currentPersona ? { ...h, persona: outsideAs as PersonaId, actorName: undefined } : h))}
              info={{
                partNo, partName: part?.partName, activity: activity.name, trial: row.milestoneId, model: part?.model, vendor: part?.vendorName,
                pic: currentPersona === 'Vendor' ? undefined : effectivePicName, mrd: milestoneMrd || undefined,
                planned: dates.status === 'resolved' ? `${fmtDate(dates.start)} → ${fmtDate(dates.end)}` : undefined,
                status: activity.headline ? String(calculatedValues[activity.headline.field] ?? '') || undefined : undefined,
                task: headerTask ?? undefined, formState: isNa ? 'Not applicable' : entryState
              }}
            />
              )}
            </div>
          )}
          {activeTab === 'history' && (
            <HistoryTimeline part={part} history={historyFor(entry?.history ?? [], currentPersona).map((h) => (outsideAs && h.persona !== currentPersona ? { ...h, persona: outsideAs as PersonaId, actorName: undefined } : h))} />
          )}
          {activeTab === 'ng' && (
            <div className="space-y-3">
              <p className="text-xs text-[var(--color-muted)]">
                Each time the PIC marks a submission NG, a round is recorded here and the part goes back to the vendor to
                submit again. A round closes when a later submission is approved.
              </p>
              {ngRounds.length === 0 ? (
                <div className="rounded border border-dashed border-[var(--color-border)] py-8 text-center text-xs text-[var(--color-muted)]">
                  No NG rounds. {isPic ? 'Use “Mark NG” on a submitted entry to record one.' : ''}
                </div>
              ) : (
                <ol className="space-y-2">
                  {ngRounds.map((r) => (
                    <li key={r.round} className={`rounded-lg border px-3 py-2 ${r.resolvedAt ? 'border-[var(--color-border)] bg-[var(--color-surface)]' : 'border-[#fca5a5] bg-[#fef2f2]'}`}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[var(--color-text)]">Round {r.round}</span>
                        <span className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium ${r.resolvedAt ? 'bg-[#dcfce7] text-[#166534]' : 'bg-[#fee2e2] text-[#b91c1c]'}`}>
                          {r.resolvedAt ? 'Cleared' : 'Open — awaiting resubmission'}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-[var(--color-text)]">{r.reason}</p>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[10.5px] text-[var(--color-muted)]">
                        <span>Marked by {r.byName} on {fmtDate(r.at.slice(0, 10))}</span>
                        {r.targetDate && <span>Next submission target: {fmtDate(r.targetDate)}</span>}
                        {r.resolvedAt && <span>Cleared on {fmtDate(r.resolvedAt.slice(0, 10))}</span>}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
          {activeTab === 'refs' && (
            <div className="space-y-3">
              <p className="text-xs text-[var(--color-muted)]">
                NG rounds, open deviations and open actions on <strong>{partNo}</strong> from other activities. Read-only.
              </p>
              {refs.length === 0 ? (
                <div className="rounded border border-dashed border-[var(--color-border)] py-8 text-center text-xs text-[var(--color-muted)]">
                  Nothing outstanding on this part in other activities.
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--color-border)] text-left text-[var(--color-muted)]">
                      <th className="py-1.5 pr-2 font-medium">Activity</th>
                      <th className="py-1.5 pr-2 font-medium">NG rounds</th>
                      <th className="py-1.5 pr-2 font-medium">Open deviations</th>
                      <th className="py-1.5 font-medium">Open actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {refs.map((r, i) => (
                      <tr key={i} className="border-b border-[var(--color-border)]">
                        <td className="py-2 pr-2 font-medium text-[var(--color-text)]">{r.activityName}</td>
                        <td className="py-2 pr-2">{r.ngTotal > 0 ? `${r.ngTotal}${r.ngOpen > 0 ? ` (${r.ngOpen} open)` : ''}` : '—'}</td>
                        <td className="py-2 pr-2">{r.devs || '—'}</td>
                        <td className="py-2">{r.openActions || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
          {activeTab === 'actions' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-[var(--color-muted)]">
                  Actions / recommendations raised on this activity, assigned to the vendor and tracked to a target date.
                </p>
                {canManageActions && !newActionOpen && (
                  <Button variant="primary" size="sm" onClick={() => setNewActionOpen(true)}>+ Add action</Button>
                )}
              </div>

              {/* New-action form */}
              {newActionOpen && (
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-3 space-y-2">
                  <input
                    value={naTitle}
                    onChange={(e) => setNaTitle(e.target.value)}
                    placeholder="Action title (e.g. Submit revised drawing)"
                    className="h-8 w-full rounded-lg border border-[var(--color-border)] bg-white px-2 text-[11.5px]"
                  />
                  <textarea
                    value={naDesc}
                    onChange={(e) => setNaDesc(e.target.value)}
                    placeholder="Details (optional)"
                    rows={2}
                    className="w-full rounded-lg border border-[var(--color-border)] bg-white px-2 py-1.5 text-[11.5px] resize-y"
                  />
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="block">
                      <span className="mb-1 block text-[10px] font-medium text-[var(--color-muted)]">Target date</span>
                      <input type="date" value={naTarget} onChange={(e) => setNaTarget(e.target.value)}
                        className="h-8 rounded-lg border border-[var(--color-border)] bg-white px-2 text-[10.5px]" />
                    </label>
                    <span className="text-[10.5px] text-[var(--color-muted)]">Assigned to <strong>Vendor</strong> ({part.vendorName})</span>
                    <div className="ml-auto flex gap-2">
                      <Button variant="secondary" size="sm" onClick={() => { setNewActionOpen(false); setNaTitle(''); setNaDesc(''); setNaTarget('') }}>Cancel</Button>
                      <Button variant="primary" size="sm" onClick={createAction} disabled={!naTitle.trim()}>Add</Button>
                    </div>
                  </div>
                </div>
              )}

              {/* Action list */}
              {actions.length === 0 && !newActionOpen ? (
                <div className="py-8 text-center text-sm text-[var(--color-muted)]">No actions raised yet.</div>
              ) : (
                <ul className="space-y-2">
                  {actions.map((a) => {
                    const ryg = toRygStatus(actionRyg(a, DEMO_TODAY))
                    const lastTarget = a.targetHistory && a.targetHistory.length > 0 ? a.targetHistory[a.targetHistory.length - 1].targetDate : undefined
                    const canAdvance = canManageActions || currentPersona === a.assignedTo
                    return (
                      <li key={a.id} className="rounded-lg border border-[var(--color-border)] bg-white p-3">
                        <div className="flex items-start gap-2">
                          <RygDot status={ryg} size={10} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[12px] font-medium text-[var(--color-text)]">{a.title}</span>
                              <span className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                                a.status === 'Done' ? 'bg-emerald-100 text-emerald-800'
                                : a.status === 'In progress' ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-600'}`}>{a.status}</span>
                            </div>
                            {a.description && <p className="mt-0.5 text-[10.5px] text-[var(--color-muted)]">{a.description}</p>}
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] text-[var(--color-muted)]">
                              <span>Assigned: <strong className="text-[var(--color-text)]">{a.assignedToName || a.assignedTo}</strong></span>
                              <span>
                                Target:{' '}
                                {lastTarget && <span className="text-[var(--color-muted)] line-through mr-1">{fmtDate(lastTarget)}</span>}
                                <strong className="text-[var(--color-text)]">{a.targetDate ? fmtDate(a.targetDate) : '—'}</strong>
                              </span>
                              {a.status === 'Done' && a.completedAt && <span>Done {fmtDate(a.completedAt.slice(0, 10))}</span>}
                            </div>

                            {/* Controls */}
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {canAdvance && a.status !== 'In progress' && a.status !== 'Done' && (
                                <Button variant="secondary" size="sm" onClick={() => changeActionStatus(a.id, 'In progress')}>Start</Button>
                              )}
                              {canAdvance && a.status !== 'Done' && (
                                <Button variant="primary" size="sm" onClick={() => changeActionStatus(a.id, 'Done')}>Mark done</Button>
                              )}
                              {canAdvance && a.status === 'Done' && (
                                <Button variant="secondary" size="sm" onClick={() => changeActionStatus(a.id, 'Open')}>Reopen</Button>
                              )}
                              {canManageActions && (
                                <label className="flex items-center gap-1 text-[10px] text-[var(--color-muted)]">
                                  Reschedule
                                  <input type="date" value={a.targetDate ?? ''} onChange={(e) => changeActionTarget(a.id, e.target.value)}
                                    className="h-7 rounded border border-[var(--color-border)] bg-white px-1.5 text-[10px]" />
                                </label>
                              )}
                              {canManageActions && (
                                <button onClick={() => deleteAction(row.id, part.partNo, a.id, currentPersona)}
                                  className="ml-auto text-[10px] text-[var(--color-destructive)] hover:underline">Delete</button>
                              )}
                            </div>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}

          {activeTab === 'deviations' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-[var(--color-muted)]">
                  Deviations move through this activity's approval chain ({(activity.deviationFlow && activity.deviationFlow.length ? activity.deviationFlow : ['PIC', 'SIC', 'DPM']).join(' → ')}).
                </p>
                {canManageActions && !newDevOpen && (
                  <Button variant="primary" size="sm" onClick={() => setNewDevOpen(true)}>+ Raise deviation</Button>
                )}
              </div>

              {newDevOpen && (
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-3 space-y-2">
                  <input value={devTitle} onChange={(e) => setDevTitle(e.target.value)} placeholder="Deviation title" className="h-8 w-full rounded-lg border border-[var(--color-border)] bg-white px-2 text-[11.5px]" />
                  <textarea value={devDesc} onChange={(e) => setDevDesc(e.target.value)} placeholder="Details (optional)" rows={2} className="w-full rounded-lg border border-[var(--color-border)] bg-white px-2 py-1.5 text-[11.5px] resize-y" />
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="block"><span className="mb-1 block text-[10px] font-medium text-[var(--color-muted)]">E-Doc no.</span>
                      <input value={devEdoc} onChange={(e) => setDevEdoc(e.target.value)} className="h-8 rounded-lg border border-[var(--color-border)] bg-white px-2 text-[10.5px]" /></label>
                    <label className="block"><span className="mb-1 block text-[10px] font-medium text-[var(--color-muted)]">Target date</span>
                      <input type="date" value={devTarget} onChange={(e) => setDevTarget(e.target.value)} className="h-8 rounded-lg border border-[var(--color-border)] bg-white px-2 text-[10.5px]" /></label>
                    <div className="ml-auto flex gap-2">
                      <Button variant="secondary" size="sm" onClick={() => { setNewDevOpen(false); setDevTitle(''); setDevDesc(''); setDevEdoc(''); setDevTarget('') }}>Cancel</Button>
                      <Button variant="primary" size="sm" onClick={createDeviation} disabled={!devTitle.trim()}>Raise</Button>
                    </div>
                  </div>
                </div>
              )}

              {deviations.length === 0 && !newDevOpen ? (
                <div className="py-8 text-center text-sm text-[var(--color-muted)]">No deviations raised.</div>
              ) : (
                <ul className="space-y-2">
                  {deviations.map((d) => {
                    const open = d.status === 'In progress' || d.status === 'Sent back'
                    const stageRole = open ? d.flow[d.currentStep] : ''
                    const canAct = open && (currentPersona === 'Admin' || stageRole === currentPersona)
                    const statusTone = d.status === 'Approved' ? 'bg-emerald-100 text-emerald-800'
                      : d.status === 'Rejected' ? 'bg-red-100 text-red-700'
                      : d.status === 'Sent back' ? 'bg-slate-100 text-slate-600'
                      : 'bg-amber-100 text-amber-800'
                    return (
                      <li key={d.id} className="rounded-lg border border-[var(--color-border)] bg-white p-3">
                        <div className="flex items-start gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[12px] font-medium text-[var(--color-text)]">{d.title}</span>
                              <span className={`whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium ${statusTone}`}>{d.status}</span>
                            </div>
                            {d.description && <p className="mt-0.5 text-[10.5px] text-[var(--color-muted)]">{d.description}</p>}
                            <div className="mt-1.5 flex items-center gap-1">
                              {d.flow.map((role, i) => {
                                const done = d.status === 'Approved' ? true : i < d.currentStep
                                const active = open && i === d.currentStep
                                return (
                                  <span key={role} className="flex items-center gap-1">
                                    <span className={`rounded px-1.5 py-0.5 text-[9px] font-medium ${done ? 'bg-emerald-100 text-emerald-700' : active ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300' : 'bg-slate-100 text-slate-500'}`}>{role}</span>
                                    {i < d.flow.length - 1 && <span className="text-[9px] text-[var(--color-muted)]">→</span>}
                                  </span>
                                )
                              })}
                            </div>
                            <div className="mt-1 flex flex-wrap gap-x-3 text-[10px] text-[var(--color-muted)]">
                              <span>raised by {d.raisedBy}</span>
                              {d.edocNumber && <span>E-Doc {d.edocNumber}</span>}
                              {d.targetDate && <span>target {fmtDate(d.targetDate)}</span>}
                            </div>
                            {canAct && (
                              <div className="mt-2 flex gap-1.5">
                                <Button variant="primary" size="sm" onClick={() => decideDeviation(d.id, 'Approve')}>Approve</Button>
                                <Button variant="secondary" size="sm" onClick={() => decideDeviation(d.id, 'Send back')}>Send back</Button>
                                <button onClick={() => decideDeviation(d.id, 'Reject')} className="text-[10px] text-[var(--color-destructive)] hover:underline">Reject</button>
                              </div>
                            )}
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}
    </>
  )
  if (embedTab) return <OutsideViewContext.Provider value={{ viewer: currentPersona, othersAs: outsideAs }}><div>{tabBody}</div></OutsideViewContext.Provider>

  return (
    <FormPreviewContext.Provider value={!!preview}>
    <OutsideViewContext.Provider value={{ viewer: currentPersona, othersAs: outsideAs }}>
    <>
      {!preview && <div className="fixed inset-0 z-40 bg-black/30" onClick={closeForm} />}

      <div className={preview ? 'relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-white' : 'fixed top-0 right-0 z-50 h-full w-full max-w-5xl lg:w-[75vw] bg-white shadow-2xl flex flex-col max-lg:h-[100dvh] max-lg:overflow-y-auto'} data-form-panel data-form-preview={preview ? '' : undefined}>
        {/* Header (mobile: scrolls away with the form): one title row and one meta line. */}
        <div className="relative z-30 border-b border-[var(--color-border)] bg-white px-4 py-2 flex-shrink-0 max-sm:px-3" data-form-header>
          <div className="flex items-center gap-2">
            <h2 className="flex min-w-0 flex-1 items-center gap-2.5 text-[18px] font-bold text-[var(--color-text)] max-sm:flex-wrap max-sm:gap-1.5" title={activity.name}>
              <span className="min-w-0 truncate max-sm:w-full">{activity.name}</span>
              <span className="flex-none rounded bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-primary"><TrialName id={row.milestoneId} /></span>
              {isNa && (
                <span className="inline-flex flex-none items-center gap-1.5 rounded-md border border-[#cbd5e1] bg-[#f1f5f9] px-2 py-0.5 text-[10px] font-medium text-[#475569]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#94a3b8]" />
                  Not applicable
                </span>
              )}
              {/* Client, Dec 10: a form worked point by point shows one tag only, its result (Part inspection NG / OK). */}
              {!isNa && !reportField && (() => {
                // Client, Dec 15: on a shared screen the rows tell where the form stands (rowWork), not the form's state.
                const rw = entryState === 'Approved' ? null : rowWork(activity, calculatedValues)
                const tag: [StatusValue, string | undefined] = !rw
                  ? [entryState === 'Submitted' ? 'Submitted' : entryState === 'Sent back' ? 'SentBack' : entryState === 'Approved' ? 'Approved' : 'Draft', undefined]
                  : rw.kind === 'filler' ? (rw.returned ? ['SentBack', `Sent back to ${rw.role.toLowerCase()}`] : ['Draft', `With ${rw.role.toLowerCase()}`])
                    : rw.kind === 'review' ? ['Submitted', rw.resent ? 'Resubmitted' : 'Submitted']
                      : ['Approved', 'Ready to close']
                return <span className="flex-none" data-testid="form-state-tag"><StatusPill status={tag[0]} label={tag[1]} size="sm" /></span>
              })()}
              {/* Client, Dec 16: the form's RYG (its logics, worst wins); click it for every reason, red first. */}
              {!isNa && rygNowDetail && rygNowDetail.ryg !== 'NA' && (
                <span className="flex-none" data-testid="form-ryg">
                  <RygButton status={toRygStatus(rygNowDetail.ryg)} reasons={rygNowDetail.reasons} title={`${activity.name} · ${partNo}`} size={12} label={rygNowDetail.ryg === 'Grey' ? 'Awaiting MRD' : rygNowDetail.ryg} />
                </span>
              )}
              {/* (The next step from the flow, once a "Task" chip here, is in the status strip below: client, Dec 12.) */}
              {/* Client #251: the activity's current status, Red / Yellow / Green (ActivityDefinition.headline). */}
              {activity.headline && !isNa && (() => {
                const h = activity.headline
                const v = String(calculatedValues[h.field] ?? '')
                if (!v) return null
                const tone = h.bad?.includes(v) ? 'Red' : h.good?.includes(v) ? 'Green' : String(rygNow) === 'Red' ? 'Red' : String(rygNow) === 'Yellow' ? 'Yellow' : 'Green'
                const cls = tone === 'Red' ? 'border-rose-200 bg-rose-50 text-rose-700' : tone === 'Yellow' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                return (
                  <span className={`inline-flex flex-none items-center gap-1.5 rounded-md border font-semibold ${reportField ? 'px-2.5 py-1 text-[13px]' : 'px-2 py-0.5 text-[10.5px]'} ${cls}`} data-testid="headline-status" title={`Current status (${tone})`}>
                    <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-full ${tone === 'Red' ? 'bg-rose-500' : tone === 'Yellow' ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                    {h.label ? `${h.label} ${v}` : v}
                    {/* Client #243: e.g. "Non-OTOP · Tool Not Ready" (ActivityDefinition.headline.detailField). */}
                    {h.detailField && h.bad?.includes(v) && String(calculatedValues[h.detailField] ?? '') ? ` · ${String(calculatedValues[h.detailField])}` : ''}
                  </span>
                )
              })()}
              {/* Client #250 / Dec 14: at risk in the title; its reasons (delay, cascading risk) in the line below. */}
              {/* Client, Dec 14: set automatically by any risk reason; click it for every reason. */}
              {riskReasons.length > 0 && (
                <button type="button" aria-expanded={riskOpen}
                  // Client, Dec 16: the reasons live in the status lines, which scroll and fold: show them, at the top.
                  onClick={() => { const open = statusHidden || !riskOpen; setStatusHidden(false); setRiskOpen(open); if (open) document.querySelector('[data-form-body]')?.scrollTo({ top: 0, behavior: 'smooth' }) }}
                  className="inline-flex flex-none items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-[12px] font-semibold text-orange-800 hover:border-orange-400"
                  data-testid="at-risk-chip" title={`${riskReasons.map((r) => r.title).join(' · ')} — click for details`}>
                  <span aria-hidden="true">☆</span>At risk{riskReasons.length > 1 ? ` (${riskReasons.length})` : ''}
                </button>
              )}
            </h2>
            {/* The Builder's preview has its own Vendor / PIC switch and frame (no sign-in switch, no close). */}
            {!preview && <div className="flex flex-shrink-0 items-center gap-2">
              <PersonaSwitcher />
              <button
                onClick={closeForm}
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-[var(--color-border)] bg-white text-[var(--color-text)] hover:bg-[var(--color-surface)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#bfdbfe]"
                aria-label="Close"
                title="Close"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>}
          </div>
          {/* Client, Dec 11: the part's details as a small table, each value under its name (Dec 16: wrapped, never cut off with "…"). */}
          <div className="mt-1.5 overflow-x-auto" data-form-meta>
            <table className="w-full min-w-[760px] table-fixed border-collapse overflow-hidden rounded-md border border-[var(--color-border)] text-[11px]">
              <thead>
                <tr className="bg-[var(--color-surface)] text-left text-[10px] font-medium uppercase tracking-wide text-[var(--color-muted)]">
                  {['Part name', 'Part no.', 'Part type', 'MRD', 'Planned', 'Model', 'Vendor', 'Dept / Section', 'PIC'].map((h, i) => (
                    <th key={h} className={`border-r border-[var(--color-border)] px-2 py-0.5 font-medium last:border-r-0 ${['w-[14%]', 'w-[11%]', 'w-[6%]', 'w-[9%]', 'w-[18%]', 'w-[7%]', 'w-[13%]', 'w-[9%]', 'w-[13%]'][i]}`}>
                      {h === 'MRD' ? <><TrialName id={row.milestoneId} /> MRD</> : h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="align-middle text-[var(--color-text)]">
                  <td className="break-words align-top border-r border-t border-[var(--color-border)] px-2 py-1 font-semibold" title={part.partName}>{part.partName}</td>
                  <td className="border-r border-t border-[var(--color-border)] px-2 py-1">
                    <span className="flex items-center gap-1">
                      <span className={`break-all font-mono ${bundled.length ? MAIN_PART_CLS : ''}`} title={part.partNo}>{part.partNo}</span>
                      {bundled.length > 0 && (
                        <button type="button" onClick={() => setBundleOpen((v) => !v)} aria-expanded={bundleOpen} data-bundle-toggle title={`Bundled (${bundled.length + 1})`}
                          className="flex-none rounded border border-[var(--color-border)] px-1 py-0 text-[10px] font-semibold text-[var(--color-accent)] hover:bg-[var(--color-surface)]">
                          {bundleOpen ? '−' : '+'}{bundled.length + 1}
                        </button>
                      )}
                    </span>
                  </td>
                  <td className="break-words align-top border-r border-t border-[var(--color-border)] px-2 py-1">{part.type === 'NewPart' ? 'New Part' : 'ECN'}</td>
                  <td className="break-words align-top border-r border-t border-[var(--color-border)] px-2 py-1 font-semibold">{milestoneMrd ? fmtDate(milestoneMrd) : 'Awaiting MRD'}</td>
                  <td className="break-words align-top border-r border-t border-[var(--color-border)] px-2 py-1 font-semibold" title={dates.status === 'resolved' ? `${fmtDate(dates.start)} → ${fmtDate(dates.end)}` : undefined}>
                    {dates.status === 'resolved' ? `${fmtDate(dates.start)} → ${fmtDate(dates.end)}` : 'Awaiting MRD'}
                  </td>
                  <td className="border-r border-t border-[var(--color-border)] px-2 py-1">
                    <span className="flex items-center gap-0.5"><span className="break-words font-semibold" title={part.model}>{part.model}</span><ModelTimelineButton model={part.model} /></span>
                  </td>
                  <td className="break-words align-top border-r border-t border-[var(--color-border)] px-2 py-1" title={part.vendorName}>{part.vendorName}</td>
                  <td className="break-words align-top border-r border-t border-[var(--color-border)] px-2 py-1" title={`${part.department} / ${part.section}`}>{part.department} / {part.section}</td>
                  <td className="break-words align-top border-t border-[var(--color-border)] px-2 py-1"
                    title={[currentPic.name ? picLabel(currentPic.name) : 'Unassigned', currentPic.assignment ? `assigned from ${fmtDate(currentPic.assignment.effectiveFrom)}` : ''].filter(Boolean).join(' · ')}>
                    {currentPic.name ? picLabel(currentPic.name) : 'Unassigned'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          {/* Client, Dec 16: the status strip is no longer frozen here; it scrolls with the form (statusBlock, in the body). */}
          {/* Bundling: a bundled part follows its main part (or has its own data); a main part lists its bundled parts. */}
          {mainNo && (
            <div className={`mt-1.5 flex flex-wrap items-center gap-2 rounded-md border px-2.5 py-1 text-[11px] ${following ? 'border-[#bfdbfe] bg-secondary text-primary' : 'border-amber-200 bg-amber-50 text-amber-900'}`} data-bundle-note>
              <span className="min-w-0 flex-1">
                Bundled with main part <strong className="font-mono">{mainNo}</strong>.{' '}
                {following ? 'It shows the main part\'s data, which applies to it automatically.' : 'It has its own data for this activity.'}
              </span>
              {following ? (
                <Button variant="secondary" size="sm" onClick={() => { setBundleOwn(row.id, partNo, true, currentPersona); toast(`${partNo} now has its own data for ${activity.name}, starting from ${mainNo}'s.`) }}>Edit for this part</Button>
              ) : (
                <Button variant="secondary" size="sm" onClick={() => { setBundleOwn(row.id, partNo, false, currentPersona); toast(`${partNo} follows main part ${mainNo} again.`) }}>Use main part's data</Button>
              )}
            </div>
          )}
          {bundled.length > 0 && bundleOpen && (
            <div className="mt-1.5 max-h-40 overflow-y-auto rounded-md border border-[var(--color-border)] text-[11px]" data-bundle-list>
              {bundleOpen && (
                <ul className="divide-y divide-[var(--color-border)] border-t border-[var(--color-border)]">
                  {/* The main part is one of its own bundled parts: listed first, in bold (it is this form). */}
                  <li className="flex flex-wrap items-center gap-2 px-3 py-1.5 font-bold" data-bundle-main>
                    <span className={`font-mono ${MAIN_PART_CLS}`}>{part.partNo}</span>
                    <span className="min-w-0 flex-1 truncate text-[#101828]">{part.partName}</span>
                    <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-800">Main part · this form</span>
                  </li>
                  {bundled.map((b) => {
                    const own = ownOf(b.partNo)
                    return (
                      <li key={b.partNo} className="flex flex-wrap items-center gap-2 px-3 py-1.5">
                        <span className="font-mono font-semibold text-[#101828]">{b.partNo}</span>
                        <span className="min-w-0 flex-1 truncate text-[var(--color-muted)]">{b.partName}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${own ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>{own ? 'Own data' : 'Same as main'}</span>
                        <button type="button" onClick={() => setBundleForm(b.partNo)} className="rounded-md border border-[var(--color-border)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--color-accent)] hover:bg-[var(--color-surface)]">
                          {own ? 'Open' : 'View / change'}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Body. Client, Dec 16: only the title and the part strip above stay frozen; the status strip (collapsible) and
            the tabs scroll away with the form, so the fields get the screen. */}
        <div className="flex-1 overflow-y-auto px-4 pt-2 pb-3 max-lg:flex-none max-lg:overflow-visible max-sm:px-3" data-form-body>
          <div data-form-status>
            <div className="flex items-center justify-end">
              <button type="button" onClick={() => setStatusHidden(!statusHidden)} aria-expanded={!statusHidden} data-testid="status-toggle"
                className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-[var(--color-accent)] hover:bg-[var(--color-surface)]"
                title={statusHidden ? 'Show what is pending, the risks and the progress' : 'Hide the status lines (kept hidden on every form until shown again)'}>
                {statusHidden ? '▸ Show status' : '▾ Hide status'}
              </button>
            </div>
            {!statusHidden && (
              <div className="-mt-1">
                <StatusHeader model={statusNow} viewer={currentPersona} nameOf={statusName} steps={statusSteps} today={APP_TODAY}
                  onGoToMine={statusNow.tone === 'yours' && !following ? goToFirstNeedsYou : undefined} showPending={activity.pendencyBox !== false}
                  risks={riskReasons} riskOpen={riskOpen} onRiskOpen={setRiskOpen}
                  // Client #242: the planned dates follow the vendor's approved plan; the vendor asks for a change, MSIL decides.
                  // Client, Dec 13 (space): in the status row, not on a line of its own.
                  aside={preview ? undefined : (
                    <PlanChangeRequest
                      activity={activity}
                      templateRowId={row.id}
                      partNo={following ? mainNo! : partNo}
                      entry={storedEntry}
                      persona={currentPersona}
                      dates={dates}
                      actorName={currentPersona === 'Vendor' ? part.vendorName : currentPersona === 'PIC' ? effectivePicName : undefined}
                      readOnly={following || isNa}
                      reviewersAs={outsideAs}
                    />
                  )} />
              </div>
            )}
          </div>
          {/* Tabs (scroll with the form; on phones they stay at the top while it scrolls). */}
          <div data-form-tabs className="-mx-4 mt-2 mb-2 px-4 pt-1 border-b border-[var(--color-border)] bg-white max-lg:sticky max-lg:top-0 max-lg:z-10 max-sm:-mx-3 max-sm:px-3">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1"><Tabs items={tabs} activeId={activeTab} onChange={setActiveTab} size="sm" className="max-lg:flex-nowrap" /></div>
              {formToolbar && <div className="flex-none pb-1">{formToolbar}</div>}
            </div>
          </div>
          {/* Release / recall lives on Part Allocation, not on the form. (Not in the Builder's preview: it reads and keeps the
              part's own delay reasons.) */}
          {!preview && <DelayReasonBlock
            activity={activity} row={row} partNo={partNo} partName={part?.partName ?? partNo} entry={entry}
            plannedEnd={plannedEnd} ryg={String(rygNow)} notApplicable={naNow} openRequest={delayOpenReq}
            onGiven={() => {
              if (!submitAfterReason.current) return
              submitAfterReason.current = false
              setTimeout(() => doSubmitRef.current(), 0)
            }}
          />}
          {/* Planned timeline (template vs vendor-set) */}
          {vtAllowed && (
            <div className="mb-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11.5px] font-semibold text-[var(--color-text)]">Planned timeline</span>
                {canEditTimeline && !tlEditing && (
                  <Button variant="secondary" size="sm" onClick={openTimelineEditor}>
                    {vt ? 'Update timeline' : 'Set vendor timeline'}
                  </Button>
                )}
              </div>

              {/* Template baseline */}
              <div className="flex items-center gap-2 text-xs">
                <span className="w-16 flex-none text-[var(--color-muted)]">Template</span>
                <span className={vt ? 'text-[var(--color-muted)] line-through' : 'font-medium text-[var(--color-text)]'}>
                  {templateDates.status === 'resolved'
                    ? `${fmtDate(templateDates.start)} → ${fmtDate(templateDates.end)}`
                    : 'Awaiting MRD'}
                </span>
                {!vt && <span className="text-[10px] text-[var(--color-muted)]">· tracking uses this</span>}
              </div>

              {/* Vendor current + superseded versions (strikethrough) */}
              {vt && (
                <div className="mt-1.5 space-y-1 text-xs">
                  {vt.history.map((h, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="w-16 flex-none text-[var(--color-muted)]">Vendor</span>
                      <span className="text-[var(--color-muted)] line-through">
                        {fmtDate(h.start)} → {fmtDate(h.end)}
                      </span>
                      <span className="text-[10px] text-[var(--color-muted)]">· {h.setBy}, {fmtDate(h.at.slice(0, 10))}</span>
                    </div>
                  ))}
                  <div className="flex items-center gap-2">
                    <span className="w-16 flex-none text-[var(--color-muted)]">Vendor</span>
                    <span className="font-medium text-[var(--color-text)]">
                      {fmtDate(vt.current.start)} → {fmtDate(vt.current.end)}
                    </span>
                    <span className="rounded-full bg-[#eff6ff] px-1.5 py-0.5 text-[10px] font-medium text-[#1d4ed8]">tracking uses this</span>
                  </div>
                </div>
              )}

              {/* Editor */}
              {tlEditing && (
                <div className="mt-2.5 flex flex-wrap items-end gap-2 border-t border-[var(--color-border)] pt-2.5">
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-medium text-[var(--color-muted)]">Start</span>
                    <input type="date" value={tlStart} onChange={(e) => setTlStart(e.target.value)}
                      className="h-8 rounded-lg border border-[var(--color-border)] bg-white px-2 text-[10.5px]" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-medium text-[var(--color-muted)]">End</span>
                    <input type="date" value={tlEnd} onChange={(e) => setTlEnd(e.target.value)}
                      className="h-8 rounded-lg border border-[var(--color-border)] bg-white px-2 text-[10.5px]" />
                  </label>
                  <Button variant="primary" size="sm" onClick={saveTimeline} disabled={!tlStart || !tlEnd || tlStart > tlEnd}>
                    Save
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setTlEditing(false)}>Cancel</Button>
                  {tlStart && tlEnd && tlStart > tlEnd && (
                    <span className="w-full text-[10px] text-red-600">Start must not be after end.</span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* (A cascading delay is in the "Pending with" line at the top: client, Dec 14.) */}
          {/* (The vendor's "where your points stand" and the PIC's "awaiting your decision" banners are in the status strip at
              the top now: client, Dec 12.) */}
          {activeTab === 'form' && entryState === 'Sent back' && !isNa && !(currentPersona !== 'Vendor' && reviewField && decisionInfo.awaiting.length > 0) && (() => {
            // Why the form came back: the last send-back, with its comment, so the correction can be made and resubmitted.
            // Handed back just now by the form's own values (ActivityDefinition.sendBackWhen): its configured reason.
            const sb = vendorTurn && storedEntry?.validationState !== 'Sent back'
              ? { persona: undefined, actorName: undefined, comment: activity.sendBackWhen?.comment }
              : [...(entry?.history ?? [])].reverse().find((h) => h.action === 'Sent back')
            return (
              <div className="mb-3 rounded-lg border border-[#fcd34d] bg-[#fffbeb] px-3 py-2 text-xs text-[#92400e]" data-testid="sent-back-banner">
                <span className="font-semibold">Sent back{sb?.persona ? ` by ${outsideAs ?? (sb.actorName || sb.persona)}` : ''}</span>{sb?.comment ? `: ${sb.comment}` : ''} — correct and submit again.
              </div>
            )
          })()}
          {activity.lockWhen && activeTab === 'form' && !isNa && Object.values(conditionalState).length > 0 && activity.fields.every((f) => (conditionalState[f.key] as { readOnly?: boolean } | undefined)?.readOnly) && (
            <div className="mb-3 rounded-lg border border-[#a7f3d0] bg-[#ecfdf5] px-3 py-2 text-xs font-medium text-[#065f46]" data-testid="locked-banner">
              Closed — this form is read-only.
            </div>
          )}
          {isNa && entry?.notApplicable && (
            <div className="mb-4 rounded-lg border border-[#cbd5e1] bg-[#f1f5f9] px-3 py-2.5 text-sm text-[#334155]" data-testid="applicability-no">
              <div className="font-medium">{activity.showApplicability ? 'Applicability: No — the other fields are not shown' : 'Not applicable for this part'}</div>
              <div className="mt-0.5 text-xs">
                Marked by <strong>{entry.notApplicable.by}</strong> on {fmtDate(entry.notApplicable.at.slice(0, 10))}
                {entry.notApplicable.reason ? <> — “{entry.notApplicable.reason}”</> : ' (no reason given)'}.
                The form is read-only and the part is excluded from completion %.
              </div>
            </div>
          )}
          {tabBody}
        </div>

        {/* Footer */}
        <div className="border-t border-[var(--color-border)] px-4 py-2 flex flex-shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 max-lg:sticky max-lg:bottom-0 max-lg:mt-auto max-lg:bg-white max-sm:px-3" data-form-footer>
          {/* The Builder's preview shows the buttons but disables them all (a disabled fieldset; display: contents keeps the layout). */}
          <fieldset disabled={!!preview} className="contents">
          {following && (
            <p className="w-full text-[11px] text-[var(--color-muted)]" data-bundle-footer>
              Follows main part <strong className="font-mono text-[var(--color-text)]">{mainNo}</strong>: work this activity there, or use <strong>Edit for this part</strong> above to give this part its own data.
            </p>
          )}
          {/* Reviewer decision submission (PIC, SIC, DPM) */}
          {(rowReviewActive || objections.rows.length > 0) && !isNa && !following && (currentPersona === 'PIC' || currentPersona === 'SIC' || currentPersona === 'DPM') && (
            <div className="flex flex-wrap items-center gap-2">
              {(decisionInfo.awaiting.length > 0 || objections.rows.length > 0) && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleSubmitDecisions}
                  disabled={!!decisionInfo.missing || !!objections.missing}
                  data-testid="review-submit"
                >
                  {reviewOutcomeLabel}
                </Button>
              )}
              {(decisionInfo.missing || objections.missing) && <p className="text-[10.5px] text-rose-600 font-medium">{decisionInfo.missing || objections.missing}</p>}
              {!decisionInfo.missing && decisionInfo.decided.length > 0 && decisionInfo.undecided.length > 0 && <p className="text-[10.5px] text-[var(--color-muted)]" data-testid="left-for-later">{decisionInfo.undecided.length} {reviewField?.rowNoun ?? 'item'}{decisionInfo.undecided.length === 1 ? '' : 's'} left to decide later</p>}
              {decisionInfo.awaiting.length === 0 && objections.rows.length === 0 && !reviewField?.rowReview?.acceptOnSubmit && (
                <p className="text-[10.5px] text-[var(--color-muted)]">No points are waiting for your decision.</p>
              )}
              {isSubmitted && isVendorActivity && reviewField?.rowReview?.stages[0]?.role === currentPersona && (
                <div>
                  <Button variant="danger" size="sm" onClick={() => setShowSendBackModal(true)}><FbIcon name="undo" size={14} className="mr-1" />Send whole form back to vendor</Button>
                </div>
              )}
            </div>
          )}
          {/* Also on a form with reviewed rows once nothing waits for a decision and its close condition holds (e.g. an OT
              case closed by the PIC's OT check after earlier Non-OT rounds): otherwise nothing could close it (E2E, Dec 16). */}
          {isPic && isSubmitted && atMyStep && objections.rows.length === 0 && (!rowReviewActive || (!!activity.approveWhen && canApprove && decisionInfo.awaiting.length === 0)) && (
            <div className="flex w-full flex-wrap items-center gap-2">
              <label htmlFor="pic-approve-comment" className="sr-only">Comment (optional)</label>
              <input
                id="pic-approve-comment"
                type="text"
                value={picComment}
                onChange={(e) => setPicComment(e.target.value)}
                placeholder="Comment (optional)…"
                className="h-8 min-w-[12rem] flex-1 border border-[var(--color-border)] rounded px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
              />
              <div className="flex flex-wrap gap-2">
                {canApprove && <Button variant="primary" size="sm" onClick={handleApprove} disabled={!!loopBlock}><FbIcon name="check" size={14} className="mr-1" />{activity.approveLabel ?? 'Approve'}</Button>}
                {!canApprove && activity.approveHint && <span className="w-full text-[10.5px] text-[var(--color-muted)]" data-testid="approve-hint">{activity.approveHint}</span>}
                <Button variant="secondary" size="sm" onClick={handlePicEdit}><FbIcon name="pen" size={14} className="mr-1" />Edit</Button>
                <Button variant="danger" size="sm" onClick={() => setShowSendBackModal(true)}><FbIcon name="undo" size={14} className="mr-1" />Send back</Button>
                {activity.trackNgRounds && (
                  <Button variant="danger" size="sm" onClick={() => setShowNgModal(true)} title="Reject this submission as NG and send it back for resubmission">
                    <FbIcon name="close" size={14} className="mr-1" />Mark NG
                  </Button>
                )}
              </div>
              {loopBlock && loopsAwaitingFiller(activity, calculatedValues, extra, currentPersona).length === 0 && <p className="w-full text-[10.5px] font-medium text-rose-600">Approve is blocked. {loopBlock}</p>}
            </div>
          )}
          {activity.trackNgRounds && openNgRound && entryState !== 'Approved' && !isNa && (
            <p className="w-full rounded-md bg-[#fef2f2] px-2.5 py-1 text-[10.5px] text-[#b91c1c]">
              NG round {openNgRound.round} open — vendor to resubmit{openNgRound.targetDate ? ` by ${fmtDate(openNgRound.targetDate)}` : ''}. “{openNgRound.reason}”
            </p>
          )}

          {/* (Waiting for the vendor is said once, in the status strip at the top: client, Dec 12.) */}

          {/* Vendor / entering persona actions */}
          {(canVendorEdit || canPicEnter) && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => handleSave()}>Save draft</Button>
                <Button variant="primary" size="sm" onClick={handleSubmit} disabled={!!submitBlockReason}>{closesOnSubmit ? 'Close activity' : 'Submit'}</Button>
              </div>
              {submitBlockReason && (
                <p className="text-[10.5px] text-rose-600 font-medium">{submitBlockReason}</p>
              )}
            </div>
          )}

          {/* With items to decide, the reviewer's one button above also saves what they typed (no second button). */}
          {!canVendorEdit && !canPicEnter && !isNa && !following && !pastPicStep && !(rowReviewActive && decisionInfo.awaiting.length > 0 && currentPersona !== 'Vendor') && ((!rowReviewActive && visibleFields.some((f) => canEditField(f, currentPersona, entry, conditionalState[f.key], inGroupKeys.has(f.key)))) ||
            // The reviewer's own columns of the filler's table (e.g. the PIC's side of a Vendor | PIC split).
            (currentPersona !== 'Vendor' && visibleFields.some((f) => f.type === 'table' && !f.rowReview && !conditionalState[f.key]?.readOnly && (f.columns ?? []).some((c) => c.enteredBy === currentPersona))) || fillAfterAcceptOpen(activity, localValues, currentPersona) || (rowReviewActive && entryCellsOpen(activity, localValues, currentPersona, entry?.validationState)) || (rowReviewActive && visibleFields.some((f) => f.type !== 'table' && canEditField(f, currentPersona, entry, conditionalState[f.key], inGroupKeys.has(f.key))))) && (
            <div>
              {/* A correction that goes back for review (a rejected or open loop this role fills) is a resubmission. */}
              {(() => {
                const resend = loopsSentWithForm(activity, calculatedValues, extra, currentPersona)
                const handOver = loopsAwaitingFiller(activity, calculatedValues, extra, currentPersona)
                if (handOver.length > 0) return <Button variant="primary" size="sm" onClick={() => handleSendToFiller(handOver)}>Send to {handOver[0].fillerRole === 'Vendor' ? 'vendor' : handOver[0].fillerRole}</Button>
                // Client, Dec 16: MSIL answers first on a form still with the vendor (draft / sent back), e.g. Homologation's
                // applicability: its answers hand the form to the vendor ("Send to vendor"), or — nothing left for the vendor
                // (e.g. not applicable) — the PIC closes it here.
                if (msilAnswersFirst) {
                  const due = sendBackDue(activity, calculatedValues, extra)
                  const closeNow = !due && canApprove && !vendorFieldsShown
                  return (
                    <span className="inline-flex flex-wrap items-center gap-2" data-testid="msil-first-actions">
                      <Button variant="secondary" size="sm" onClick={() => handleSave()}>Save changes</Button>
                      {closeNow && <Button variant="primary" size="sm" onClick={closeByMsil} data-testid="msil-close">{activity.approveLabel ?? 'Approve'}</Button>}
                      {!closeNow && (due || !vendorFieldsShown) && (
                        <Button variant="primary" size="sm" onClick={() => { if (handleSave(false, true)) toast(`${activity.name} · ${partNo}: sent to the vendor.`) }} disabled={!due} data-testid="msil-send-to-vendor"
                          title={due ? 'Save your answers and hand the form to the vendor' : 'Answer your fields first'}>Send to vendor</Button>
                      )}
                      {!due && !closeNow && !vendorFieldsShown && <span className="text-[10.5px] text-[var(--color-muted)]">Send to vendor opens once your answers are given.</span>}
                      {!due && !closeNow && vendorFieldsShown && <span className="text-[10.5px] text-[var(--color-muted)]" data-testid="msil-with-vendor">With the vendor: it submits its part next.</span>}
                    </span>
                  )
                }
                // This save returns the form to the vendor (e.g. the PIC's NG points need the vendor's plan).
                // (With decisions to take, "Submit decisions" sends them and the new points together.)
                if (currentPersona !== 'Vendor' && decisionInfo.awaiting.length === 0 && (entryState === 'Submitted' || entryState === 'Approved') && sendBackDue(activity, calculatedValues, extra)) return <Button variant="primary" size="sm" onClick={() => handleSave(false, true)}>Send to vendor</Button>
                if (resend.length > 0) return <Button variant="primary" size="sm" onClick={() => handleSave(false, true)}>Submit to {resend[0].reviewerRole}</Button>
                // The vendor adding to a form that is already with MSIL (e.g. the next date of a staged entry): it is sent
                // to MSIL as it is saved, so the button says Submit.
                // Rows sent one by one (e.g. Process audit): the vendor's Submit sends every finished row (client, Dec 8).
                if (currentPersona === 'Vendor' && (entryState === 'Submitted' || reviewFields(activity).some((f) => f.rowReview?.sendEachRow))) return (
                  <span className="inline-flex items-center gap-2">
                    <Button variant="primary" size="sm" onClick={submitUpdate} disabled={!!vendorUpdateBlock}>Submit</Button>
                    {vendorUpdateBlock && <span className="text-[10.5px] font-medium text-rose-600">{vendorUpdateBlock}</span>}
                  </span>
                )
                // The reviewer's send button is always in its place, greyed while there is nothing for the vendor (client, Dec 8).
                const showsSend = currentPersona !== 'Vendor' && (entryState === 'Submitted' || entryState === 'Approved') && reviewFields(activity).some((f) => f.rowReview?.reviewerAddsRows)
                return (
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <Button variant="secondary" size="sm" onClick={() => handleSave()}>Save changes</Button>
                    {showsSend && <Button variant="primary" size="sm" disabled title="Nothing for the vendor yet: raise a point or send one back first">Send to vendor</Button>}
                    {showsSend && <span className="text-[10.5px] text-[var(--color-muted)]">Send to vendor opens once a point needs the vendor.</span>}
                  </span>
                )
              })()}
            </div>
          )}
          {(showMarkNa || showReverseNa) && (
            <div className="ml-auto flex items-center gap-2">
              {showMarkNa && (
                <Button variant="secondary" size="sm" onClick={() => setNaDialog('mark')}>
                  Mark Not applicable
                </Button>
              )}
              {showReverseNa && (
                <Button variant="secondary" size="sm" onClick={() => setNaDialog('reverse')}>
                  Mark applicable again
                </Button>
              )}
            </div>
          )}

          {entryState === 'Approved' && !isNa && (
            <p className="text-xs text-[#047857] font-medium"><FbIcon name="check-circle" size={14} className="mr-1" />Entry approved</p>
          )}

          {!isWaitingForVendor && !isPic && !canVendorEdit && !canPicEnter && entryState !== 'Approved' && !showReverseNa && !entryCellsOpen(activity, localValues, currentPersona, entry?.validationState) && !fillAfterSubmitOpen && !visibleFields.some((f) => f.alwaysEditable && canEditField(f, currentPersona, entry, conditionalState[f.key], inGroupKeys.has(f.key))) && (
            <p className="text-xs text-[var(--color-muted)]">
              Read-only — you are viewing as <strong>{currentPersona}</strong>.
            </p>
          )}
          </fieldset>
          {preview && <p className="w-full text-[10.5px] text-[var(--color-muted)]" data-preview-note>Preview: the buttons are shown as on the real form; nothing is saved.</p>}
        </div>
      </div>


      {/* A bundled part's form, opened from the main part's "Bundled part numbers" list (closing returns here). */}
      {bundleForm && <PartDetailDrawer key={bundleForm} activity={baseActivity} row={row} partNo={bundleForm} onClose={() => setBundleForm(null)} />}
      <ApplicabilityDialog
        open={naDialog !== null}
        markNotApplicable={naDialog === 'mark'}
        subject={part.partName}
        onCancel={() => setNaDialog(null)}
        onConfirm={handleNaConfirm}
      />

      {/* Send-back modal */}
      <Modal
        open={showSendBackModal}
        onClose={() => setShowSendBackModal(false)}
        title="Send back to vendor"
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowSendBackModal(false)}>Cancel</Button>
            <Button variant="danger" size="sm" onClick={handleSendBack}>Send back</Button>
          </>
        }
      >
        <p className="text-sm text-[var(--color-muted)] mb-3">
          Provide a reason so the vendor knows what to correct.
        </p>
        <textarea
          rows={4}
          value={sendBackComment}
          onChange={(e) => setSendBackComment(e.target.value)}
          placeholder="Describe what needs to be fixed…"
          className="w-full border border-[var(--color-border)] rounded px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] resize-y"
        />
      </Modal>

      {/* Mark NG modal */}
      <Modal
        open={showNgModal}
        onClose={() => setShowNgModal(false)}
        title={`Mark NG — round ${(entry?.ngRounds?.length ?? 0) + 1}`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowNgModal(false)}>Cancel</Button>
            <Button variant="danger" size="sm" onClick={handleMarkNg} disabled={!ngReason.trim()}>Mark NG & send back</Button>
          </>
        }
      >
        <p className="text-sm text-[var(--color-muted)] mb-3">
          This rejects the vendor's submission as NG (no-go) and sends the part back to be submitted again. The round is
          recorded with the reason and (optionally) a target date for the next submission.
        </p>
        <label className="block text-xs font-medium text-[var(--color-muted)] mb-1">NG reason</label>
        <textarea
          rows={3}
          value={ngReason}
          onChange={(e) => setNgReason(e.target.value)}
          placeholder="What failed and what the vendor must correct…"
          className="w-full border border-[var(--color-border)] rounded px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] resize-y"
        />
        <label className="mt-3 block text-xs font-medium text-[var(--color-muted)] mb-1">Target date for next submission (optional)</label>
        <input
          type="date"
          value={ngTarget}
          onChange={(e) => setNgTarget(e.target.value)}
          className="w-full border border-[var(--color-border)] rounded px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
        />
      </Modal>

      {formDialogs}
    </>
    </OutsideViewContext.Provider>
    </FormPreviewContext.Provider>
  )
}

// ── FormTab ────────────────────────────────────────────────────────────────────

interface FormTabProps {
  part: PartRecord | undefined
  entry: ActivityEntry | undefined
  localValues: Record<string, any>
  /** localValues with the dates the system follows live (round cards). */
  liveValues: Record<string, any>
  visibleFields: FieldDefinition[]
  conditionalState: Record<string, { visible: boolean; mandatory: boolean; readOnly?: boolean; reopened?: boolean; lockNote?: string }>
  fetchState: Record<string, FetchEntry>
  fieldErrors: Record<string, string>
  currentPersona: string
  onFieldChange: (key: string, value: any) => void
  onFetchField: (field: FieldDefinition) => void
  activity: ActivityDefinition
  templateRowId: string
  partNo: string
  extra: RuleExtra
  inGroupKeys: Set<string>
  saveValues: (values: Record<string, any>) => boolean | void
  /** RowReview.sendEachRow: send one finished row of this table to its reviewer now. */
  sendRows?: (fieldKey: string, rowIndexes: number[]) => void
  /** The reviewer sends its decisions on these rows of this table now. */
  sendDecisions?: (fieldKey: string, rowIndexes: number[]) => void
  /** Sum-check messages per table, shown as one line under it. */
  tableIssues?: Record<string, string[]>
  /** The values with calculations applied (for cells the system fills on a new row, e.g. the current round). */
  calcValues?: Record<string, any>
  /** Bundled part following its main part: every field is read-only. */
  following?: boolean
}

function FormTab({
  part,
  entry,
  localValues,
  liveValues,
  visibleFields,
  conditionalState,
  fetchState,
  fieldErrors,
  currentPersona,
  onFieldChange,
  onFetchField,
  activity,
  templateRowId,
  partNo,
  extra,
  inGroupKeys,
  saveValues,
  sendRows,
  sendDecisions,
  tableIssues = {},
  calcValues,
  following = false,
}: FormTabProps) {
  const entryState = entry?.validationState ?? 'Draft'
  // Round cards: which rounds show the "Vendor | own values" comparison (per card, off by default).
  const [compareOn, setCompareOn] = useState<Record<string, boolean>>({})
  // Client, Dec 16: round by round is the primary view on every form; point by point is one click away. The choice is
  // remembered in this browser (a new key, so everyone starts on round by round).
  const [pointView, setPointView] = useState<'points' | 'rounds'>(() => {
    try { return window.localStorage.getItem('epmp.pointView.v3') === 'points' ? 'points' : 'rounds' } catch { return 'rounds' }
  })
  const choosePointView = (v: 'points' | 'rounds') => {
    setPointView(v)
    try { window.localStorage.setItem('epmp.pointView.v3', v) } catch { /* private mode: not remembered */ }
  }
  // Row rules of table columns (show / mandatory per row) read the row, the entry, the MRD and the activity settings.
  const rowRule = useMemo(() => rowRuleFor(activity, localValues, extra), [activity, localValues, extra])
  // A table shown inside another table's groups (row n under group n, e.g. re-inspection n under round n).
  // The first of its hosts on the form (FieldDefinition.showUnderGroupsOf, else showUnderGroupsOfElse).
  const nestedIn = (f: FieldDefinition) => [f.showUnderGroupsOf, f.showUnderGroupsOfElse].find((k) => !!k && visibleFields.some((h) => h.key === k))
  /** Disabled state of a table's editor: row-review tables gate per cell; others follow the field's edit rights. */
  const tableDisabled = (field: FieldDefinition) => {
    const fieldState = conditionalState[field.key]
    const isEditable = !following && canEditField(field, currentPersona, entry, fieldState, inGroupKeys.has(field.key))
    const tableOwnsAColumn = (field.columns ?? []).some((c) => (c.enteredBy ?? field.enteredBy) === currentPersona)
    // A role that owns a column of its own (e.g. the PIC's verification column) may fill that column. The Vendor fills
    // its own columns only in its window (draft / sent back, a re-opened field, an open loop).
    if (following) return true
    return field.rowReview ? !tableOwnsAColumn && !(field.columns ?? []).some((c) => c.ownerFrom) : !(isEditable || (!fieldState?.readOnly && (field.columns ?? []).some((c) => c.enteredBy === currentPersona) &&
      (currentPersona !== 'Vendor' || field.alwaysEditable || fieldState?.reopened || inGroupKeys.has(field.key) || entryState === 'Draft' || entryState === 'Sent back' || !entryState)))
  }
  /**
   * A grouped table with tables shown inside its groups (FieldDefinition.groupRowsBy + showUnderGroupsOf): one card per
   * group, e.g. "Round 2": that round's inspection row first, then its points. Earlier cards are closed; "+ Add" is in
   * the last card only when a new row would belong to it.
   */
  const roundCards = (host: FieldDefinition) => {
    const kids = visibleFields.filter((f) => nestedIn(f) === host.key)
    const gcol = host.groupRowsBy
    const rowsOf = (f: FieldDefinition): Record<string, any>[] => (Array.isArray(localValues[f.key]) ? localValues[f.key] : [])
    if (!gcol) return rowRoundCards(host, kids, rowsOf)
    const hostRows = rowsOf(host)
    const groups = hostRows.map((r) => Number(r?.[gcol])).filter((n) => Number.isFinite(n) && n > 0)
    const kidGroups = kids.map((k) => (rowsOf(k).length ? rowsOf(k).length + (k.groupOffset ?? 0) : 0))
    const last = Math.max(1, ...groups, ...kidGroups)
    const stamp = String(newRowFor(host, currentPersona, calcValues ?? localValues)[gcol] ?? '')
    const groupLabel = (host.columns ?? []).find((c) => c.key === gcol)?.label ?? ''
    const pointsLabel = host.rowNoun ? `${host.rowNoun}s` : host.label
    // Client, Dec 10: the point-by-point view (the round view below is the default).
    if (host.pointsSummary && host.rowReview && pointView === 'points') {
      const formRule = rowRuleFor(activity, calcValues ?? localValues, extra)
      const ownOpenInEarlier = (f: FieldDefinition) => (f.columns ?? []).some((c) => c.openInEarlierRows && (c.enteredBy ?? f.enteredBy) === currentPersona)
      // The rounds' inspection rows (first inspection, re-inspections): latest first, the earlier ones folded.
      const inspectionRows = kids.flatMap((k) => rowsOf(k).map((_, n) => ({ k, n, g: n + 1 + (k.groupOffset ?? 0) }))).sort((a, b) => b.g - a.g)
      const titleOf = (k: FieldDefinition, n: number) => (k.groupTitles ? (n === 0 ? k.groupTitles.first : k.groupTitles.next).replace('{n}', String(n + 1)) : `${k.label}${(k.groupOffset ?? 0) > 0 ? ` ${n + 1}` : ''}`)
      const inspections = inspectionRows.length > 0 && (
        <section className="rounded-xl border border-[var(--color-border)] bg-white p-3" data-testid="workspace-inspections">
          <h3 className="mb-2 text-[16px] font-semibold text-[var(--color-text)]">Inspections <span className="text-[13px] font-normal text-[var(--color-muted)]">· latest first, click an earlier one to open it</span></h3>
          <div className="space-y-2">
            {inspectionRows.map(({ k, n, g }, idx) => (
              <details key={`${k.key}-${n}`} open={idx === 0} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)]/30 px-3 py-2">
                <summary className="cursor-pointer text-[14px] font-semibold text-slate-800">{groupLabel} {g} · {titleOf(k, n)}</summary>
                <div className="mt-2" data-testid={`nested-${k.key}-${n + 1}`}>
                  {getFieldRenderer('table').editor({
                    field: { ...k, label: titleOf(k, n) },
                    hideLabel: true,
                    value: liveValues[k.key],
                    onChange: (v) => onFieldChange(k.key, v),
                    disabled: tableDisabled(k) || (g < last && !earlierRowOpen(k, rowsOf(k)[n], rowRule) && !ownOpenInEarlier(k)),
                    currentPersona,
                    entryState,
                    allValues: localValues,
                    rowRule,
                    onlyRow: n,
                  })}
                  {fieldErrors[k.key] && n === rowsOf(k).length - 1 && <p className="mt-0.5 text-xs text-destructive">{fieldErrors[k.key]}</p>}
                </div>
              </details>
            ))}
          </div>
        </section>
      )
      const canAdd = !tableDisabled(host) && canAddReviewRows(host, currentPersona, entryState)
      return (
        <PointWorkspace
          field={host}
          rows={hostRows}
          persona={currentPersona}
          entryState={entryState}
          rowRule={rowRule}
          formRule={(c) => formRule(c, {})}
          inspections={inspections || undefined}
          onAdd={canAdd ? () => {
            const next = [...hostRows, newRowFor(host, currentPersona, calcValues ?? localValues)]
            onFieldChange(host.key, next)
            return next.length - 1
          } : undefined}
          onSendRows={sendRow(host)}
          onSendDecisions={sendDecisions && !following ? (idx) => sendDecisions(host.key, idx) : undefined}
          onClassic={() => choosePointView('rounds')}
          hideSteps
          renderPoint={(idx) => getFieldRenderer('table').editor({
            field: { ...host, label: pointsLabel },
            hideLabel: true,
            value: localValues[host.key],
            onChange: (v) => onFieldChange(host.key, v),
            disabled: tableDisabled(host),
            currentPersona,
            entryState,
            allValues: localValues,
            rowRule,
            onSendRow: sendRow(host),
            onSendDecisions: sendDecisions && !following ? (i: number[]) => sendDecisions(host.key, i) : undefined,
            onlyRows: idx,
            layout: 'card',
            hideAdd: true,
          })}
        />
      )
    }
    return (
      <div className="space-y-3">
        {host.pointsSummary && host.rowReview && (
          <div className="flex items-center justify-end gap-2 text-[11px]">
            <span className="text-[var(--color-muted)]">View:</span>
            <span className="rounded-md bg-[var(--color-primary)] px-2.5 py-1 text-[13px] font-semibold text-white">Round by round</span>
            <button type="button" onClick={() => choosePointView('points')} className="rounded-md border border-[var(--color-border)] bg-white px-2.5 py-1 text-[13px] font-medium text-[var(--color-primary)] hover:border-[var(--color-primary)]" data-testid="switch-point-view">Point by point</button>
          </div>
        )}
        {/* Client, Dec 13: the points summary moved to the Summary tab (not on the form). */}
        {Array.from({ length: last }, (_, i) => i + 1).map((g) => {
          const inside = kids
            .map((k) => ({ k, n: g - 1 - (k.groupOffset ?? 0) }))
            .filter(({ k, n }) => n >= 0 && rowsOf(k).length > n)
          const hasPoints = hostRows.some((r) => String(r?.[gcol] ?? '') === String(g))
          // Client, Dec 9: while the person is still listing this round's points (one of theirs not sent yet), they can add
          // more here although the next round has already opened (each joins it once its plan and date are in).
          const listing = g < last && hostRows.some((r) => String(r?.[gcol] ?? '') === String(g) && !r?.carried && !r?._carry && host.rowReview && rowStage(r, host.rowReview) < 0 && !(Array.isArray(r?._log) && r._log.length > 0))
          const canAddHere = (g === last && stamp === String(g)) || listing
          // An earlier round is done: its rows are a record (read-only). An approved form closes the last one too.
          const closed = g < last || entryState === 'Approved'
          // The table at the top of the card names it: its round titles ("{n}" = its row number), else its label (+ number).
          const top = inside[0]
          const title = !top ? '' : top.k.groupTitles ? (top.n === 0 ? top.k.groupTitles.first : top.k.groupTitles.next).replace('{n}', String(top.n + 1)) : `${top.k.label}${(top.k.groupOffset ?? 0) > 0 ? ` ${top.n + 1}` : ''}`
          return (
            <section key={g} className={`rounded-xl border ${closed ? 'border-[var(--color-border)] bg-[var(--color-surface)]/40' : 'border-[var(--color-accent)]/40 bg-white'} p-3`} data-testid={`round-${g}`}>
              <header className="mb-2 flex items-center gap-2">
                <h3 className="text-sm font-semibold text-[var(--color-text)]">{groupLabel} {g}{title ? ` · ${title}` : ''}</h3>
                <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${closed ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{closed ? 'Closed' : 'Open'}</span>
                <RoundStatusCounts field={host} rows={hostRows.filter((r) => String(r?.[gcol] ?? '') === String(g))} />
              </header>
              <div className="space-y-3">
                {inside.map(({ k, n }) => (
                  <div key={k.key} data-testid={`nested-${k.key}-${n + 1}`}>
                    {getFieldRenderer('table').editor({
                      // A title that repeats on every round ("OT check") would give round n the same field names as round 1.
                      field: { ...k, label: title && k === inside[0].k && !(k.groupTitles && !k.groupTitles.next.includes('{n}') && (k.groupOffset ?? 0) > 0) ? title : k.label },
                      hideLabel: k === inside[0].k,
                      value: liveValues[k.key],
                      onChange: (v) => onFieldChange(k.key, v),
                      // An earlier round's check stays open while it is not done (FieldDefinition.earlierRowsOpenUntilDone).
                      disabled: tableDisabled(k) || (g < last && !earlierRowOpen(k, rowsOf(k)[n], rowRule) && !(k.columns ?? []).some((c) => c.openInEarlierRows && (c.enteredBy ?? k.enteredBy) === currentPersona)),
                      currentPersona,
                      entryState,
                      allValues: localValues,
                      rowRule,
                      onlyRow: n,
                    })}
                    {/* What still blocks the save is shown in the card of the row it is about (the latest one). */}
                    {fieldErrors[k.key] && n === rowsOf(k).length - 1 && <p className="mt-0.5 text-xs text-destructive">{fieldErrors[k.key]}</p>}
                  </div>
                ))}
                {(hasPoints || canAddHere) && getFieldRenderer('table').editor({
                  // Client, Dec 9: mandatory and nothing listed yet → its "+ Add" is marked (and counted in the guide).
                  field: { ...host, label: pointsLabel, addOwed: !!conditionalState[host.key]?.mandatory && hostRows.length === 0 },
                  value: localValues[host.key],
                  onChange: (v) => onFieldChange(host.key, v),
                  disabled: tableDisabled(host),
                  currentPersona,
                  entryState,
                  allValues: localValues,
                  rowRule,
                  // A point added in an earlier round (still being listed) belongs to that round.
                  newRow: () => ({ ...newRowFor(host, currentPersona, calcValues ?? localValues), [gcol]: g }),
                  onSendRow: sendRow(host),
                  onSendDecisions: sendDecisions && !following ? (idx: number[]) => sendDecisions(host.key, idx) : undefined,
                  onlyGroup: String(g),
                  hideAdd: !canAddHere,
                })}
              </div>
            </section>
          )
        })}
      </div>
    )
  }
  /**
   * Rounds that are the rows of the host table (no groupRowsBy), e.g. PPVT: round n = the host's row n, then row n of each
   * table shown inside it. A table with `compareWith` the host lets its role switch on "Vendor | own values": the host's
   * row is then shown as a comparison, and hidden while the switch is off (the role first sees only its own values).
   */
  const rowRoundCards = (host: FieldDefinition, kids: FieldDefinition[], rowsOf: (f: FieldDefinition) => Record<string, any>[]) => {
    const has = (f: FieldDefinition, n: number) => rowsOf(f).length > n || (n === 0 && f.maxRows === 1)
    // A table whose rows carry their round (a round_no column, e.g. the MSIL PPVT, absent in a Counter Measure
    // Verification round) is matched by round; others by position.
    const byRound = (k: FieldDefinition) => (k.columns ?? []).some((c) => c.key === 'round_no')
    const rowOf = (k: FieldDefinition, g: number) => {
      if (!byRound(k)) return g - 1 - (k.groupOffset ?? 0)
      const rows = rowsOf(k)
      const i = rows.findIndex((r, idx) => (Number(r?.round_no) || idx + 1) === g)
      return i >= 0 ? i : -1
    }
    const last = Math.max(1, rowsOf(host).length, ...kids.filter((k) => !byRound(k)).map((k) => (rowsOf(k).length ? rowsOf(k).length + (k.groupOffset ?? 0) : 0)))
    const titleOf = (g: number) => (host.groupTitles ? (g === 1 ? host.groupTitles.first : host.groupTitles.next.replace('{n}', String(g - 1))) : `${host.label} ${g}`)
    const shown = (v: unknown) => (v === undefined || v === null || v === '' ? '—' : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? showDate(String(v)) : String(v))
    // An earlier row of a table that keeps only its latest row open (lockEarlierRows) is history in its card: read-only,
    // except this role's columns that stay open there (TableColumn.openInEarlierRows; the table gates each cell).
    const ownOpenInEarlier = (f: FieldDefinition) => (f.columns ?? []).some((c) => c.openInEarlierRows && (c.enteredBy ?? f.enteredBy) === currentPersona)
    /** A table inside a round, under its own title (same size for each), with whose it is (Vendor / MSIL). */
    const blockTitled = (f: FieldDefinition, title: string, body: ReactNode) => {
      const vendor = f.enteredBy === 'Vendor'
      return (
        <div className={`rounded-lg border-l-4 pl-3 ${vendor ? 'border-l-blue-500' : 'border-l-violet-500'}`}>
          <h4 className="mb-2 flex flex-wrap items-center gap-2 text-[15px] font-semibold text-[var(--color-text)]" data-testid={`block-title-${f.key}`}>
            {title}
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${vendor ? 'bg-blue-50 text-blue-700' : 'bg-violet-50 text-violet-700'}`}>{vendor ? 'Vendor' : f.enteredBy === 'PIC' ? 'MSIL (PIC)' : String(f.enteredBy ?? '')}</span>
          </h4>
          {body}
        </div>
      )
    }
    const editor = (f: FieldDefinition, n: number, label: string, hideLabel: boolean) =>
      getFieldRenderer('table').editor({ field: { ...f, label }, hideLabel, value: liveValues[f.key], onChange: (v) => onFieldChange(f.key, v), disabled: tableDisabled(f) || (!!f.lockEarlierRows && n < rowsOf(f).length - 1 && !earlierRowOpen(f, rowsOf(f)[n], rowRule) && !ownOpenInEarlier(f)), currentPersona, entryState, allValues: localValues, rowRule, onlyRow: n })
    return (
      <div className="space-y-3">
        {Array.from({ length: last }, (_, i) => i + 1).map((g) => {
          const n = g - 1
          // An earlier round whose actions are still open (FieldDefinition.earlierRowsOpenWhile) reads Open, not Closed.
          const closed = (g < last && !(host.earlierRowsOpenWhile && rowRule(host.earlierRowsOpenWhile, rowsOf(host)[g - 1] ?? {}))) || entryState === 'Approved'
          const inside = kids.map((k) => ({ k, m: rowOf(k, g) })).filter(({ k, m }) => m >= 0 && has(k, m))
            // FieldDefinition.vendorSeesRowWhen: e.g. the MSIL PPVT of a round only once MSIL has done it.
            .filter(({ k, m }) => currentPersona !== 'Vendor' || !k.vendorSeesRowWhen || rowRule(k.vendorSeesRowWhen, rowsOf(k)[m] ?? {}))
          // FieldDefinition.rowAppliesWhen: e.g. no MSIL PPVT in a round the vendor declared NG (its note shown instead).
          const skipped = inside.filter(({ k, m }) => k.rowAppliesWhen && !rowRule(k.rowAppliesWhen, rowsOf(k)[m] ?? {})).map(({ k }) => k)
          if (skipped.length) inside.splice(0, inside.length, ...inside.filter(({ k }) => !skipped.includes(k)))
          // A table whose row in this round has no column to show yet (e.g. the requirement before the round is judged): no empty box.
          const colShown = (k: FieldDefinition, row: Record<string, any>) => (k.columns ?? []).some((c) => !(c.visibleTo && !c.visibleTo.includes(currentPersona as never)) && !(c.hiddenFromVendor && currentPersona === 'Vendor') && (!c.showRule || rowRule(c.showRule, row)))
          inside.splice(0, inside.length, ...inside.filter(({ k, m }) => colShown(k, rowsOf(k)[m] ?? {})))
          // A round with nothing to show (no table inside, every column of its row hidden by its rule, e.g. a round all OK
          // asks no requirement): no card.
          const hostRowShown = (host.columns ?? []).some((c) => !(c.visibleTo && !c.visibleTo.includes(currentPersona as never)) && (!c.showRule || rowRule(c.showRule, rowsOf(host)[n] ?? {})))
          if (inside.length === 0 && !hostRowShown) return null
          const cmp = inside.find(({ k }) => k.compareWith === host.key)
          const on = !!compareOn[`${host.key}-${g}`]
          const hostRow: Record<string, any> = rowsOf(host)[n] ?? {}
          const kidRow: Record<string, any> = cmp ? rowsOf(cmp.k)[cmp.m] ?? {} : {}
          const filledIn = (v: unknown) => v !== undefined && v !== null && v !== ''
          const pairs = cmp ? (host.columns ?? []).filter((c) => !c.hiddenFromVendor && (filledIn(hostRow[c.key]) || filledIn(kidRow[c.key]))) : []
          return (
            <section key={g} className={`rounded-xl border ${closed ? 'border-[var(--color-border)] bg-[var(--color-surface)]/40' : 'border-[var(--color-accent)]/40 bg-white'} p-3`} data-testid={`round-${g}`}>
              <header className="mb-2 flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[var(--color-text)]">Round {g} · {titleOf(g)}</h3>
                <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${closed ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{closed ? 'Closed' : 'Open'}</span>
                {cmp && (
                  <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-[var(--color-muted)]">
                    <input type="checkbox" role="switch" checked={on} onChange={(e) => setCompareOn((s) => ({ ...s, [`${host.key}-${g}`]: e.target.checked }))} aria-label={`Show the ${String(host.enteredBy ?? 'Vendor')}'s values, round ${g}`} />
                    Show {String(host.enteredBy ?? 'Vendor').toLowerCase()}'s values
                  </label>
                )}
              </header>
              <div className="space-y-3">
                {cmp && on && (
                  <div className="overflow-x-auto rounded border border-[var(--color-border)]" data-testid={`compare-${g}`}>
                    <table className="w-full text-xs">
                      <thead><tr className="bg-[var(--color-surface)] text-[var(--color-muted)]"><th className="px-2 py-1 text-left font-medium"></th><th className="px-2 py-1 text-left font-medium">{host.enteredBy}</th><th className="px-2 py-1 text-left font-medium">{cmp.k.enteredBy}</th><th className="px-2 py-1 text-left font-medium">Match</th></tr></thead>
                      <tbody>
                        {pairs.map((c) => {
                          const inKid = (cmp.k.columns ?? []).some((x) => x.key === c.key)
                          const a = hostRow[c.key], b = kidRow[c.key]
                          const both = inKid && filledIn(a) && filledIn(b)
                          return (
                            <tr key={c.key} className="border-t border-[var(--color-border)]">
                              <td className="px-2 py-1 text-[var(--color-muted)]">{c.label}</td>
                              <td className="px-2 py-1">{shown(a)}</td>
                              <td className="px-2 py-1">{inKid ? shown(b) : '—'}</td>
                              <td className={`px-2 py-1 font-semibold ${both ? (String(a) === String(b) ? 'text-emerald-700' : 'text-rose-700') : 'text-[var(--color-muted)]'}`}>{both ? (String(a) === String(b) ? '✓' : '✕') : ''}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                {has(host, n) && !cmp && <div data-testid={`nested-${host.key}-${g}`}>{inside.length || skipped.length ? blockTitled(host, titleOf(g), editor(host, n, titleOf(g), true)) : editor(host, n, titleOf(g), true)}</div>}
                {skipped.filter((k) => k.rowSkippedNote).map((k) => (
                  <p key={k.key} className="rounded border border-dashed border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-muted)]" data-testid={`skipped-${k.key}-${g}`}>{k.rowSkippedNote}</p>
                ))}
                {inside.map(({ k, m }) => (
                  <div key={k.key} data-testid={`nested-${k.key}-${m + 1}`}>
                    {/* Client, Dec 11: each table of the round (e.g. Vendor PPVT, MSIL PPVT) titled alike, same size, whose it is. */}
                    {blockTitled(k, k.groupTitles ? (g === 1 ? k.groupTitles.first : k.groupTitles.next.replace('{n}', String(g - 1))) : k.label, editor(k, m, k.label, true))}
                    {fieldErrors[k.key] && m === rowsOf(k).length - 1 && <p className="mt-0.5 text-xs text-destructive">{fieldErrors[k.key]}</p>}
                  </div>
                ))}
                {fieldErrors[host.key] && n === rowsOf(host).length - 1 && <p className="mt-0.5 text-xs text-destructive">{fieldErrors[host.key]}</p>}
              </div>
            </section>
          )
        })}
      </div>
    )
  }
  /** Where a set of round cards is drawn: at the first of its fields on the form (the host or a table shown inside it). */
  const roundHost = (f: FieldDefinition) => {
    // A host: a table with tables shown inside it, or one whose rows are rounds (round titles), even before any is inside.
    const host = nestedIn(f) ? visibleFields.find((h) => h.key === nestedIn(f)) : visibleFields.some((k) => nestedIn(k) === f.key) || (f.type === 'table' && f.groupTitles) ? f : undefined
    if (!host) return undefined
    const first = visibleFields.find((x) => x.key === host.key || nestedIn(x) === host.key)
    return { host, here: first?.key === f.key }
  }
  // Rows counted from another table (DerivedRows from 'count'): "+ Add point" raises that group's count by one, and the
  // total of any "A + B + … = Total" check on that table by one too, so the counts stay consistent.
  const addToGroup = (field: FieldDefinition) => {
    const d = field.derivedRows
    if (!d || d.from !== 'count' || !d.labelColumn) return undefined
    return (groupName: string) => {
      const src: Record<string, any>[] = Array.isArray(localValues[d.fieldKey]) ? localValues[d.fieldKey] : []
      const i = src.findIndex((r) => String(r?.[d.labelColumn!] ?? '').trim() === groupName)
      if (i < 0) return
      const totals = (activity.validationRules ?? [])
        .filter((r) => r.op === '=' && typeof r.scope === 'object' && r.scope?.tableField === d.fieldKey && r.left.includes(d.countColumn) && r.right.length === 1)
        .map((r) => r.right[0])
      const bump = (x: unknown) => (Number(x) || 0) + 1
      onFieldChange(d.fieldKey, src.map((r, j) => (j === i ? { ...r, [d.countColumn]: bump(r[d.countColumn]), ...Object.fromEntries(totals.map((t) => [t, bump(r[t])])) } : r)))
    }
  }
  // derivedRows.rowsDeletable: the filler deletes one generated row. Its group's count goes down by one (the source
  // row's totals then need the filler to move that item, e.g. to Agree / Not applicable); the deleted row is kept, with
  // who and when, in `<field>__deleted`, and the rows after it in the group are renumbered.
  /** RowReview.sendEachRow: the filler sends one finished row to its reviewer now (the form's other edits are saved with it). */
  const sendRow = (field: FieldDefinition) => (field.rowReview?.sendEachRow && sendRows ? (rowIndexes: number[]) => sendRows(field.key, rowIndexes) : undefined)
  const deleteRow = (field: FieldDefinition) => {
    const d = field.derivedRows
    if (!d || d.from !== 'count' || !d.rowsDeletable || !d.labelColumn) return undefined
    return (rowIndex: number) => {
      const rows: Record<string, any>[] = Array.isArray(localValues[field.key]) ? localValues[field.key] : []
      const row = rows[rowIndex]
      if (!row) return
      const group = String(row[d.targetLabelColumn] ?? '').trim()
      const src: Record<string, any>[] = Array.isArray(localValues[d.fieldKey]) ? localValues[d.fieldKey] : []
      const si = src.findIndex((r) => String(r?.[d.labelColumn] ?? '').trim() === group)
      if (si < 0) return
      let n = 0
      const rest = rows.filter((_, i) => i !== rowIndex).map((r) => (String(r[d.targetLabelColumn] ?? '').trim() === group ? { ...r, _sl: `${si + 1}.${++n}` } : r))
      const left = Math.max(0, (Number(src[si]?.[d.countColumn]) || 0) - 1)
      const deletedKey = `${field.key}__deleted`
      const log = Array.isArray(localValues[deletedKey]) ? localValues[deletedKey] : []
      const kept = Object.fromEntries(Object.entries(row).filter(([k]) => !k.startsWith('_') || k === '_sl' || k === '_log'))
      onFieldChange(deletedKey, [...log, { ...kept, _deletedAt: new Date().toISOString(), _deletedBy: currentPersona }])
      onFieldChange(d.fieldKey, src.map((r, j) => (j === si ? { ...r, [d.countColumn]: left } : r)))
      onFieldChange(field.key, rest)
      const countLabel = activity.fields.find((f) => f.key === d.fieldKey)?.columns?.find((c) => c.key === d.countColumn)?.label ?? d.countColumn
      return `${row._sl ?? ''} deleted. ${countLabel} for ${group} is now ${left}: add 1 to another column of ${group} (e.g. Agree or Not applicable) so its total matches again. The deletion is recorded in History when you save.`
    }
  }
  // Overrides that would remove the deviation requirement need a remark (or are refused, per the field's setting).
  const removing = useMemo(() => new Set(overrideRemovesDeviation(activity, localValues, extra).map((f) => f.key)), [activity, localValues, extra])
  const openLoopIds = useMemo(() => new Set(openReviewLoops(activity, localValues, extra).map((o) => o.group.id)), [activity, localValues, extra])
  const sentBackFields = useMemo(() => {
    if (!entry?.fieldMeta) return {} as Record<string, string>
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(entry.fieldMeta)) {
      if (v.status === 'Send back' && v.comment) out[k] = v.comment
    }
    return out
  }, [entry])

  // Client, Dec 11 (space): short fields (dates, dropdowns, numbers, short text) sit side by side, two or three to a
  // row as the width allows; tables, long text and cards take the whole row. Order and behaviour are unchanged.
  const COMPACT_TYPES = new Set(['text', 'number', 'percent', 'date', 'yesNo', 'dropdown', 'multiSelect', 'flag', 'derived', 'file'])
  const drawField = (field: FieldDefinition, fieldIdx: number, cell = false): ReactNode => {
      // Round cards: drawn once, where the first of their tables sits on the form.
      const rounds = roundHost(field)
      if (rounds) {
        if (!rounds.here) return null
        return (
          <div key={`rounds-${rounds.host.key}`} className="col-span-full">
            {roundCards(rounds.host)}
            {fieldErrors[rounds.host.key] && <p className="text-xs text-destructive mt-0.5">{fieldErrors[rounds.host.key]}</p>}
            {(tableIssues[rounds.host.key] ?? []).length > 0 && <p role="alert" className="mt-0.5 text-xs font-medium text-rose-600">{tableIssues[rounds.host.key].join(' · ')}</p>}
          </div>
        )
      }
      // A link to records pulled from SAP for this part (FieldDefinition.sapView).
      if (field.sapView) {
        const add = field.sapView.addTo
        const tf = add ? activity.fields.find((f) => f.key === add.table) : undefined
        const addBlocked = !tf ? undefined
          : conditionalState[tf.key]?.visible === false ? `Set the audit status to NG to add ${tf.rowNoun ?? 'row'}s from here.`
          : !canAddReviewRows(tf, currentPersona, entryState) ? `${tf.label} cannot be added to now.` : undefined
        return (
          <div key={field.key} className="col-span-full">
            <SapRecordsLink field={field} part={part as unknown as Record<string, any>} values={localValues}
              onChange={onFieldChange} persona={currentPersona} readOnly={following || !currentPersona || entryState === 'Approved'}
              newRow={tf ? () => newRowFor(tf, currentPersona, calcValues ?? localValues) : undefined} addBlocked={addBlocked} />
          </div>
        )
      }
      const fieldState = conditionalState[field.key]
      const isMandatory = fieldState?.mandatory ?? field.mandatory
      const isEditable = !following && canEditField(field, currentPersona, entry, fieldState, inGroupKeys.has(field.key))
      // C6: the review panel of a field group sits above the group's first visible field.
      // Several loops may share a section (e.g. system value vs PIC override): the open one is shown.
      const groupsHere = (activity.groupReviews ?? []).filter((g) => g.section === field.section && visibleFields.findIndex((f) => f.section === g.section) === fieldIdx)
      const groupHere = groupsHere.find((g) => openLoopIds.has(g.id)) ?? groupsHere[0]
      const history = entry?.fieldHistory?.[field.key] ?? []
      const canOverride = !!field.override && field.override.role === currentPersona && overrideAllowed(field, localValues, { ...extra, def: activity })
      const sysVal = localValues[`${field.key}__system`]
      const ovVal = localValues[`${field.key}__override`]
      const notifyReasonNeeded = !!field.notifyOnChange?.requireReason && !(field.notifyOnChange.reasonOnceSent && (entry?.validationState ?? 'Draft') === 'Draft') && entry?.values[field.key] !== undefined && entry?.values[field.key] !== '' && JSON.stringify(entry?.values[field.key]) !== JSON.stringify(localValues[field.key])
      const renderer = getFieldRenderer(field.type)
      // A table not typed into yet shows its first row as calculated (e.g. a "Delay in" the system fills).
      const value = (() => {
        const local = localValues[field.key]
        const calc = calcValues?.[field.key]
        if (field.type !== 'table' || !Array.isArray(calc) || !(field.columns ?? []).some((c) => c.calc)) return local
        if (!Array.isArray(local) || local.length === 0) return (field.minRows ?? 0) >= 1 ? calc : local
        // The calculated cells as they stand now (e.g. a "Delay in" the system fills), the rest as typed.
        const calcKeys = (field.columns ?? []).filter((c) => c.calc).map((c) => c.key)
        return local.map((r: Record<string, any>, i: number) => (calc[i] ? { ...r, ...Object.fromEntries(calcKeys.filter((k) => calc[i][k] !== undefined).map((k) => [k, calc[i][k]])) } : r))
      })()
      const fs = fetchState[field.key]
      const error = fieldErrors[field.key]
      const sentBackComment = sentBackFields[field.key]

      // A table field can have columns owned by different personas (e.g. Vendor rows + PIC "Reason for
      // acceptance"), so always render its editor and let it gate per column. It is fully disabled only
      // when the entry is locked for everyone (Not applicable), handled by canPersonaEdit on scalar fields.
      const isTable = field.type === 'table'
      const tableOwnsAColumn =
        isTable && (field.columns ?? []).some((c) => (c.enteredBy ?? field.enteredBy) === currentPersona)
      // Section title above a section's first field (activity setting).
      const prev = visibleFields[fieldIdx - 1]
      const title = !cell && activity.showSectionTitles && field.section && field.section !== prev?.section
        ? <h3 className="mb-2 mt-2 border-b border-[var(--color-border)] pb-1 text-sm font-semibold text-[var(--color-text)]">{field.section}</h3>
        : null
      // KPI tiles: a run of tile fields is drawn as one row of tiles, at the run's first field.
      if (field.tile) {
        if (prev?.tile && prev.section === field.section && !title) return null
        const run: FieldDefinition[] = []
        for (let j = fieldIdx; j < visibleFields.length && visibleFields[j].tile && (j === fieldIdx || visibleFields[j].section === field.section); j++) run.push(visibleFields[j])
        // Tiles have no field label of their own: the run carries its section as title (in the field-label style).
        return (
          <div key={field.key} className="col-span-full">
            {title ?? (field.section ? <div className="mb-1 text-xs font-medium uppercase tracking-wide text-[var(--color-muted)]">{field.section}</div> : null)}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="kpi-tiles">
              {run.map((t) => {
                const v = localValues[t.key]
                const sec = t.tile?.secondary ? localValues[t.tile.secondary] : undefined
                return (
                  <div key={t.key} className="rounded-xl border border-[var(--color-border)] bg-white p-3" data-testid={`tile-${t.key}`}>
                    <div className="text-xs text-[var(--color-muted)]">{t.label}</div>
                    <div className={`mt-1 font-semibold text-[var(--color-text)] ${typeof v === 'number' || v === undefined ? 'text-2xl' : 'text-sm'}`}>
                      {v === undefined || v === '' ? '—' : String(v)}
                      {sec !== undefined && sec !== '' && <span className="ml-2 text-sm font-medium text-[var(--color-muted)]">{String(sec)}{t.tile?.suffix ?? ''}</span>}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )
      }

      // A short field shares its row; a table, long text, a review panel or a field with extra lines takes the row.
      const compact = COMPACT_TYPES.has(field.type) && !field.pivotSummary && !(groupHere && !following) && !field.override && !notifyReasonNeeded
      return (
        <Fragment key={field.key}>
        {title && <div className="col-span-full">{title}</div>}
        <div className={`${compact || cell ? '' : 'col-span-full'} min-w-0 ${isMandatory ? 'req-field' : ''}`} data-grid-cell={cell ? field.key : undefined}>
          {groupHere && !following && (
            <GroupReviewPanel g={groupHere} activity={activity} entry={entry} templateRowId={templateRowId} partNo={partNo} persona={currentPersona} localValues={localValues} conditionalState={conditionalState as any} saveValues={saveValues} part={part} extra={extra} />
          )}
          {sentBackComment && (
            <div className="mb-1 px-2 py-1 bg-[#fffbeb] border border-[#fde68a] rounded text-xs text-[#b45309]">
              <FbIcon name="exclamation-circle" size={14} className="mr-1" />Sent back: {sentBackComment}
            </div>
          )}

          <HideFieldLabels.Provider value={cell}>
          <div className={error ? 'ring-1 ring-ryg-red rounded p-1' : needsYouField(field, isEditable, isMandatory, value) ? `${NEEDS_YOU_CLS} p-1.5` : ''} data-needs-you={(!error && needsYouField(field, isEditable, isMandatory, value)) || undefined} data-needs-you-label={field.label}>
            {isTable || field.type === 'pivotSummary' || field.pivotSummary
              ? renderer.editor({
                  field: { ...field, mandatory: isMandatory },
                  value,
                  onChange: (v) => onFieldChange(field.key, v),
                  // Row-review tables gate per column and row; any other table follows the field's own edit rights
                  // (owner / also-editable-by, the vendor's draft window, review-loop locks).
                  // (A role that owns a column of its own, e.g. the PIC's verification column, may fill that column.)
                  // The Vendor fills its own columns only in its window (draft / sent back, a re-opened field, an open loop).
                  disabled: following || (isTable ? tableDisabled(field) : !tableOwnsAColumn),
                  currentPersona,
                  entryState,
                  allValues: localValues,
                  rowRule,
                  onAddToGroup: addToGroup(field),
                  onDeleteRow: deleteRow(field),
                  onSendRow: sendRow(field),
                  onSendDecisions: field.rowReview && sendDecisions && !following ? (idx: number[]) => sendDecisions(field.key, idx) : undefined,
                  newRow: () => newRowFor(field, currentPersona, calcValues ?? localValues),
                })
              : isEditable
              ? renderer.editor({
                  field: { ...field, mandatory: isMandatory },
                  value,
                  onChange: (v) => onFieldChange(field.key, v),
                  currentPersona,
                  entryState,
                  allValues: localValues,
                })
              : <ReadOnlyFieldBox>{renderer.preview({ field, value, currentPersona, entryState, allValues: localValues, rowRule })}</ReadOnlyFieldBox>}
          </div>
          </HideFieldLabels.Provider>

          {error && <p className="text-xs text-destructive mt-0.5">{error}</p>}
          {fieldState?.readOnly && fieldState.lockNote && field.enteredBy === currentPersona && (
            <p className="mt-0.5 text-[10.5px] italic text-amber-700" data-testid={`lock-note-${field.key}`}>{fieldState.lockNote}</p>
          )}
          {(tableIssues[field.key] ?? []).length > 0 && <p role="alert" className="mt-0.5 text-xs font-medium text-rose-600" data-testid={`table-issues-${field.key}`}>{tableIssues[field.key].join(' · ')}</p>}

          {history.length > 0 && (
            <p className="mt-0.5 text-[10.5px] text-[var(--color-muted)]" data-testid={`history-${field.key}`}>
              Earlier: {history.map((h, i) => (
                <span key={i} className="mr-2" title={`${h.by} · ${new Date(h.at).toLocaleString()}${h.reason ? ' · ' + h.reason : ''}`}>
                  <s>{typeof h.value === 'object' ? JSON.stringify(h.value) : String(h.value)}</s>
                </span>
              ))}
            </p>
          )}
          {notifyReasonNeeded && (
            <div className="mt-1">
              <input
                value={String(localValues[`${field.key}__reason`] ?? '')}
                onChange={(e) => onFieldChange(`${field.key}__reason`, e.target.value)}
                placeholder={`Reason for changing ${field.label} (required)`}
                aria-label={`Reason for changing ${field.label}`}
                className="w-full rounded border border-[var(--color-border)] px-2 py-1 text-xs"
              />
              {fieldErrors[`${field.key}__reason`] && <p className="text-xs text-destructive mt-0.5">{fieldErrors[`${field.key}__reason`]}</p>}
            </div>
          )}
          {field.override && (sysVal !== undefined || ovVal) && (
            <div className="mt-1 rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-[10.5px]" data-testid={`override-${field.key}`}>
              <span>{field.override.systemLabel ?? 'System value'}: <strong>{String(sysVal ?? '—')}</strong></span>
              {!!ovVal && <span className="ml-3">{field.override.label ?? `Overridden by ${field.override.role}`}: <strong>{String(ovVal)}</strong></span>}
              <span className="ml-3">Final: <strong>{String(localValues[field.key] ?? '—')}</strong></span>
            </div>
          )}
          {canOverride && (
            <div className="mt-1 flex items-center gap-2 text-[10.5px]">
              <label className="font-medium text-[var(--color-muted)]">{field.override!.label ?? `Override by ${field.override!.role}`}</label>
              <select
                aria-label={`Override ${field.label}`}
                value={String(ovVal ?? '')}
                onChange={(e) => onFieldChange(`${field.key}__override`, e.target.value)}
                className="rounded border border-[var(--color-border)] bg-white px-1.5 py-1"
              >
                <option value="">— keep system value —</option>
                {overrideOptions(field).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </div>
          )}
          {field.override && removing.has(field.key) && (
            field.override.allowRemoveDeviation === false
              ? <p className="mt-1 text-[10.5px] font-medium text-rose-600">This override would remove the deviation requirement and is not allowed.</p>
              : (
                <div className="mt-1">
                  <input
                    value={String(localValues[`${field.key}__override_remark`] ?? '')}
                    onChange={(e) => onFieldChange(`${field.key}__override_remark`, e.target.value)}
                    placeholder="Remark (required): this override removes the deviation requirement"
                    aria-label={`Remark for overriding ${field.label}`}
                    className="w-full rounded border border-[var(--color-border)] px-2 py-1 text-xs"
                  />
                  {fieldErrors[`${field.key}__override_remark`] && <p className="text-xs text-destructive mt-0.5">{fieldErrors[`${field.key}__override_remark`]}</p>}
                </div>
              )
          )}

          {/* Where a value comes from: shown only when it is not typed in (calculated / fetched). */}
          {field.source && field.source !== 'manual' && !(cell && !isFetchedSource(field.source)) && (
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <SourceBadge source={field.source as any} size="sm" />

            {isFetchedSource(field.source) && (
              <div className="flex items-center gap-1.5 ml-auto">
                {fs?.lastFetched && !fs.loading && (
                  <span className="text-[10px] text-[var(--color-muted)]">
                    Fetched {new Date(fs.lastFetched).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
                {fs?.error && (
                  <span className="text-[10px] text-[#b45309]"><FbIcon name="exclamation-circle" size={12} className="mr-1" />Not available</span>
                )}
                <button
                  type="button"
                  onClick={() => onFetchField(field)}
                  disabled={fs?.loading}
                  className={`text-[10px] px-1.5 py-0.5 rounded border border-[var(--color-border)] text-[var(--color-muted)] hover:text-[var(--color-accent)] hover:border-[var(--color-accent)] transition-colors ${fs?.loading ? 'opacity-50 cursor-wait' : ''}`}
                >
                  <><FbIcon name="refresh" size={12} className="mr-1" />{fs?.loading ? 'Fetching…' : 'Refresh'}</>
                </button>
              </div>
            )}
          </div>
          )}

          {isFetchedSource(field.source) && fs?.error && (
            <p className="text-[10.5px] text-[var(--color-muted)] mt-0.5 italic">
              Not available in {field.source.toUpperCase()} — enter the target date manually if needed.
            </p>
          )}
        </div>
        </Fragment>
      )
  }
  // Client (OT): fields drawn as one table, a row per event (ActivityDefinition.fieldGrid). Each cell is the field's own
  // editor (drawField) with every rule it has; a field its rules hide shows "—", one kept as data shows its value.
  const gridOf = new Map<string, FieldGrid>()
  for (const g of activity.fieldGrid ?? []) for (const r of g.rows) for (const c of r.cells) if (c) gridOf.set(c, g)
  const drawGrid = (g: FieldGrid) => (
    <div key={`grid-${g.id}`} className="col-span-full" data-testid={`field-grid-${g.id}`}>
      {g.title && <div className="mb-1 text-xs font-medium uppercase tracking-wide text-[var(--color-muted)]">{g.title}</div>}
      <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
        <table className="w-full min-w-[880px] table-fixed border-collapse text-sm">
          {/* Dates and status take what they need; the remark gets the rest. */}
          <colgroup>
            <col className="w-[112px]" />
            {g.columns.map((c, ci) => <col key={c} className={ci === g.columns.length - 1 ? '' : 'w-[128px]'} />)}
          </colgroup>
          <thead>
            <tr className="bg-[var(--color-surface)] text-left text-[11px] uppercase tracking-wide text-[var(--color-muted)]">
              <th className="px-2 py-1.5 font-medium">Event</th>
              {g.columns.map((c) => <th key={c} className="px-2 py-1.5 font-medium">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {g.rows.map((r) => (
              <tr key={r.label} className="border-t border-[var(--color-border)] align-top" data-grid-row={r.label}>
                <th scope="row" className="bg-white px-2 py-2 text-left font-medium text-[var(--color-text)]">
                  {r.label}
                  {r.note && <div className="mt-0.5 text-[10.5px] font-normal text-[var(--color-muted)]">{r.note}</div>}
                </th>
                {g.columns.map((_, ci) => {
                  const key = r.cells[ci]
                  const f = key ? activity.fields.find((x) => x.key === key) : undefined
                  const at = f ? visibleFields.findIndex((x) => x.key === f.key) : -1
                  const kept = f && at < 0 && (f.dataOnly || f.hiddenFromForm) && fieldVisibleToPersona(f, currentPersona)
                  const v = f ? (calcValues?.[f.key] ?? localValues[f.key]) : undefined
                  return (
                    <td key={ci} className="bg-white px-1.5 py-2">
                      {f && at >= 0 ? drawField(f, at, true)
                        : kept && v !== undefined && v !== '' ? (
                          <HideFieldLabels.Provider value>
                            <ReadOnlyFieldBox>{getFieldRenderer(f.type).preview({ field: f, value: v, currentPersona, entryState, allValues: localValues })}</ReadOnlyFieldBox>
                          </HideFieldLabels.Provider>
                        )
                        : <span className="text-[var(--color-muted)]" aria-label={f ? `${f.label}: not applicable now` : undefined}>—</span>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-3" data-form-fields>
      {visibleFields.map((field, fieldIdx) => {
        const g = gridOf.get(field.key)
        if (g) return visibleFields.findIndex((f) => gridOf.get(f.key) === g) === fieldIdx ? drawGrid(g) : null
        return drawField(field, fieldIdx)
      })}

      {visibleFields.length === 0 && (
        activity.fields.length > 0 && activity.fields.every((f) => f.dataOnly) ? (
          <div className="col-span-full rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-6 text-center">
            <p className="text-sm font-medium text-[var(--color-text)]">No input needed for this activity</p>
            <p className="mt-1 text-xs text-[var(--color-muted)]">Its data comes from the system (SAP / ENOVIA / E-Doc) and is shown on the activity dashboard. Input fields can be added in the Activity Builder.</p>
          </div>
        ) : (
          <p className="col-span-full text-sm text-[var(--color-muted)] text-center py-8">No fields applicable for this entry.</p>
        )
      )}
    </div>
  )
}


