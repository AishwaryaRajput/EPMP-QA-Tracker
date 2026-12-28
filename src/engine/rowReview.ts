/**
 * Row review: every row of a `table` field is decided stage by stage (e.g. PIC, then SIC, then DPM deciding on each
 * disagreed SOR point). Everything here is configuration-driven (see FieldDefinition.rowReview and TableColumn rules),
 * so any activity can use it. Pure functions, no store access.
 *
 * Reserved keys on a row:
 *   _stage   -1 / missing = with the Vendor, 0..n-1 = awaiting that stage, n = closed
 *   _outcome 'Accepted' | 'Rejected' once closed
 *   _note    { by, text } the reason a row was sent back (the Vendor sees it only when the row is back with the Vendor)
 *   _log     the row's history: every decision, send-back and (re)submission, dated (RowLogEntry; older rows hold text)
 */
import type { ActivityDefinition, ColumnCondition, ConditionNode, FieldDefinition, RowLogEntry, RowReview, RowReviewStage, TableColumn } from '../domain'
import type { PersonaId } from '../store/personaStore'

export type Row = Record<string, any>
/**
 * Evaluates a column's row rule (TableColumn.showRule / requiredRule) against one row. Supplied by the caller, which
 * knows the MRD, today and the activity settings (engine/rules.rowRuleFor). Without it, row rules are not applied.
 */
export type RowRule = (node: ConditionNode, row: Row) => boolean

const isBlank = (v: unknown) => v === undefined || v === null || v === '' || (typeof v === 'string' && v.trim() === '')
export const matches = (c: ColumnCondition, row: Row) => c.equals.includes(String(row?.[c.column] ?? ''))

/** Table fields of the activity that have a row review chain. */
export function reviewFields(def: Pick<ActivityDefinition, 'fields'>): FieldDefinition[] {
  return def.fields.filter((f) => f.type === 'table' && f.rowReview && f.rowReview.stages.length > 0)
}

/**
 * True when the activity has a review table that currently holds rows (so entry-level Approve / Send back do not apply).
 * A table that does not approve the form when every row is closed (rowReview.approveWhenClosed false) counts only while
 * some row is still open: then the reviewer approves or sends back the whole form as usual.
 */
export function hasReviewRows(def: Pick<ActivityDefinition, 'fields'>, values: Record<string, any> | undefined): boolean {
  return reviewFields(def).some((f) => {
    const rows: Row[] = Array.isArray(values?.[f.key]) ? values![f.key] : []
    if (rows.length === 0) return false
    return f.rowReview!.approveWhenClosed !== false || rows.some((r) => !isRowClosed(r, f.rowReview!))
  })
}

/** Every column a stage fills (decision, route, comment and its extra columns). */
export function stageColumnKeys(st: RowReviewStage): string[] {
  return [...new Set([st.decisionColumn, st.routeColumn, st.commentColumn, ...st.columns].filter((k): k is string => !!k))]
}

/** The stage's columns cleared when the row is sent back or sent again: all but its `keepColumns`. */
export function clearedStageKeys(st: RowReviewStage): string[] {
  return stageColumnKeys(st).filter((k) => !(st.keepColumns ?? []).includes(k))
}

/** Index of the stage that fills this column, or -1 when it is a Vendor (or plain) column. */
export function columnStage(rv: RowReview, key: string): number {
  return rv.stages.findIndex((s) => stageColumnKeys(s).includes(key))
}

/** -1 = with the Vendor, 0..n-1 = awaiting that stage, n = closed. */
export function rowStage(row: Row, rv: RowReview): number {
  const s = row?._stage
  if (typeof s !== 'number' || s < 0) return -1
  return Math.min(s, rv.stages.length)
}
export const isRowClosed = (row: Row, rv: RowReview) => rowStage(row, rv) >= rv.stages.length
const norm = (v: unknown) => (isBlank(v) ? '' : String(v).trim())
/** RowReview.mustChangeOnResend: the row was sent back and none of those cells has changed since. */
export function unchangedSinceSendBack(rv: RowReview, row: Row): boolean {
  const keys = rv.mustChangeOnResend
  if (!keys?.length || !row?._returned || rowStage(row, rv) >= 0) return false
  return keys.every((k) => norm(row[k]) === norm(row._returned[k]))
}
/**
 * Stage `i`'s decision can be given now: the row is at that stage, or (same go, client Dec 8) at the stage before it,
 * decided by the same role, whose decision is being set to accept right now (e.g. the PIC accepts the action plan and
 * closes the point together, once the vendor has marked it closed).
 */
/**
 * RowReviewStage.decideAnytime holds only until the reviewer has used it: once they sent the row back from that stage
 * (e.g. the point judged Open), the decision waits for the filler again (the vendor closing it anew).
 */
export const earlyDecision = (st: RowReviewStage, row: Row) => !!st.decideAnytime && !row?._note
export function decisionOpen(rv: RowReview, row: Row, i: number): boolean {
  const s = rowStage(row, rv)
  // At its stage: open unless it still waits for the filler (RowReviewStage.waitFor), short of an early decision.
  // (Only for stages that may be decided early; other waiting rows are held by isRowHeld as before.)
  if (s === i) { const st = rv.stages[i]; return !st?.decideAnytime || !st.waitFor || earlyDecision(st, row) || matches(st.waitFor, row) }
  if (s < 0 || i !== s + 1 || i >= rv.stages.length) return false
  const prev = rv.stages[s], st = rv.stages[i]
  if (prev.role !== st.role || String(row?.[prev.decisionColumn] ?? '') !== prev.acceptValue) return false
  return !st.waitFor || earlyDecision(st, row) || matches(st.waitFor, row)
}

/**
 * The approval workflow of a reviewed table, per stage role: rows pending that role's decision, and rows that role sent
 * back (to the filler or an earlier reviewer) that are not yet resubmitted. Roles come from the configured stages.
 */
export function reviewPipeline(field: Pick<FieldDefinition, 'rowReview'>, rows: unknown): { role: string; pending: number; returned: number }[] {
  const rv = field.rowReview
  if (!rv || !Array.isArray(rows)) return []
  return rv.stages.map((st, i) => ({
    role: st.role,
    pending: (rows as Row[]).filter((r) => rowStage(r, rv) === i).length,
    returned: (rows as Row[]).filter((r) => r?._note?.by === st.role && !isRowClosed(r, rv)).length
  }))
}

/**
 * "Whole set" (RowReview.wholeSet): a row that has reached stage s still waits while any row of the table is before s
 * (with the filler, or with an earlier reviewer). Without the setting no row is ever held.
 */
export function isRowHeld(rv: RowReview, rows: Row[], row: Row): boolean {
  const s0 = rowStage(row, rv)
  // RowReviewStage.waitFor: the stage waits for the filler (e.g. the closure approval for the action's closure).
  const wf = s0 >= 0 && s0 < rv.stages.length ? rv.stages[s0].waitFor : undefined
  if (wf && !matches(wf, row)) return true
  if (!rv.wholeSet) return false
  const s = rowStage(row, rv)
  if (s <= 0 || s >= rv.stages.length) return false
  return rows.some((r) => rowStage(r, rv) < s)
}

/** The row's history as entries (text entries from before dated history are kept as they are). */
export function rowLog(row: Row): (RowLogEntry | string)[] {
  return Array.isArray(row?._log) ? row._log : []
}
const pushLog = (row: Row, e: RowLogEntry) => { row._log = [...rowLog(row), e] }
const nowIso = () => new Date().toISOString()

/**
 * The history an outside role sees (RowReview.outsideView): its own entries and what was sent back to it, every
 * reviewer shown under one name; internal decisions (acceptances, routes between reviewers) are left out.
 */
export function outsideLog(rv: RowReview, row: Row, persona: string): (RowLogEntry | string)[] | null {
  const ov = rv.outsideView
  if (!ov || !ov.roles.includes(persona as PersonaId)) return null
  return rowLog(row).flatMap((e) => {
    if (typeof e === 'string') return []
    if (e.by === persona) return [e]
    if (e.to === persona) return [{ ...e, by: ov.reviewersAs }]
    return []
  })
}

/** Label for the status cell. The Vendor sees "Under review" instead of the internal stage names. */
export function rowStatusLabel(row: Row, rv: RowReview, persona: string, rows: Row[] = []): string {
  const s = rowStage(row, rv)
  if (persona !== 'Vendor' && isRowHeld(rv, rows, row)) return `Queued for ${rv.stages[s].role}`
  if (s < 0) return row?._note ? 'Returned to Vendor' : 'With Vendor'
  if (s >= rv.stages.length) return row?._outcome === 'Rejected' ? 'Closed – Rejected' : 'Closed – Accepted'
  if (persona === 'Vendor') return 'Under review'
  if (s === 0 && row?._note) return 'Returned to PIC'
  return `With ${rv.stages[s].role}`
}

export function isRequired(col: TableColumn, row: Row, rule?: RowRule): boolean {
  if (col.requiredRule && rule && rule(col.requiredRule, row)) return true
  if (col.mandatoryMode === 'never') return false
  if (col.mandatoryMode === 'always') return true
  if (col.mandatoryMode === 'when') return !!col.requiredWhen && matches(col.requiredWhen, row)
  return !!col.required || (!!col.requiredWhen && matches(col.requiredWhen, row))
}

/** Whether the column is shown on this row to this persona. */
export function columnVisible(field: FieldDefinition, col: TableColumn, row: Row, persona: string, rule?: RowRule): boolean {
  if (col.visibleTo && !col.visibleTo.includes(persona as any)) return false
  if (col.showRule && rule && !rule(col.showRule, row)) return false
  // "Fill after accept" columns appear once the row has been accepted.
  if (col.fillAfterAccept && field.rowReview && !(isRowClosed(row, field.rowReview) && row?._outcome !== 'Rejected')) return false
  const rv0 = field.rowReview
  if (persona === 'Vendor') {
    // A reviewer's comment is shown to the Vendor on the row that reviewer sent back to them (and only there).
    if (rv0 && rowStage(row, rv0) < 0 && row?._note && rv0.stages.some((s) => s.role === row._note.by && s.commentColumn === col.key)) return true
    if (col.hiddenFromVendor) return false
    if (col.visibleWhen && !matches(col.visibleWhen, row)) return false
  } else if (col.visibleWhen && !matches(col.visibleWhen, row)) {
    return false
  }
  if (col.showWhen && !matches(col.showWhen, row)) return false
  const rv = field.rowReview
  if (rv) {
    const i = columnStage(rv, col.key)
    if (i >= 0 && rowStage(row, rv) < i && persona !== 'Admin' && rowStage(row, rv) >= 0 && !(persona === rv.stages[i].role && decisionOpen(rv, row, i))) return false // that stage has not been reached yet (unless decided in the same go)
  }
  return true
}

/** Columns of the table that are visible on at least one row (used for the header). */
export function visibleColumns(field: FieldDefinition, rows: Row[], persona: string): TableColumn[] {
  const cols = field.columns ?? []
  return cols.filter((c) => {
    if (c.visibleTo && !c.visibleTo.includes(persona as any)) return false
    if (persona === 'Vendor' && c.hiddenFromVendor && !c.visibleWhen) return false
    if (rows.length === 0) return !c.showWhen && !c.visibleWhen
    return rows.some((r) => columnVisible(field, c, r, persona))
  })
}

/**
 * Whether `persona` may edit this cell now. A reviewer edits only the cells of the stage a row is awaiting them at.
 * The Vendor (or any other owner) edits while the entry is a draft or sent back, and only on rows not yet in review.
 * `entryState` is the entry's validation state ('Draft', 'Submitted', …).
 */
export function cellEditable(field: FieldDefinition, col: TableColumn, row: Row, persona: string, entryState: string | undefined, rule?: RowRule): boolean {
  if (!columnVisible(field, col, row, persona, rule)) return false
  if (col.lockRule && rule && rule(col.lockRule, row)) return false
  const rv = field.rowReview
  const i = rv ? columnStage(rv, col.key) : -1
  if (rv && i >= 0) return persona === rv.stages[i].role && (decisionOpen(rv, row, i) || (i === rv.stages.length - 1 && objectable(field, row, persona, rule)))
  if (col.autoFill) return false
  const owner = cellOwner(field, col, row)
  if (owner === 'System' || owner !== persona) return false
  // A reviewer's own row (e.g. the PIC's NG point) stays theirs to edit while it is not in review.
  // So do its own columns on another's row (e.g. MSIL's judgment of a point) while it may still object to that row.
  if (rv?.reviewerAddsRows && rv.stages.some((s) => s.role === persona)) return rowStage(row, rv) < 0 || objectable(field, row, persona, rule)
  // Filled by its owner after the row was accepted, whatever the entry's state (columnVisible checked the acceptance).
  if (col.fillAfterAccept) return true
  // Filled after the row was submitted (TableColumn.fillAfterSubmit): open, awaiting a decision or decided, until submitted.
  if (rv && col.fillAfterSubmit && rowStage(row, rv) >= 0) return !(Array.isArray(row._sent) && row._sent.includes(col.key))
  // With such columns, a row awaiting a decision keeps its other cells as submitted.
  if (rv?.fillerEditsWhilePending && rowStage(row, rv) >= 0 && (field.columns ?? []).some((c) => c.fillAfterSubmit)) return false
  // The Vendor's columns lock once the row is submitted, unless the table lets them keep updating a row still pending.
  if (rv && rowStage(row, rv) >= 0) return !!rv.fillerEditsWhilePending && rowStage(row, rv) < rv.stages.length
  // A shared screen (the reviewer adds rows, each row is sent on its own, e.g. Process audit): a row not yet sent is
  // the filler's to work on whatever the form's state (the PIC may have submitted the form already).
  if (rv?.reviewerAddsRows && rv.sendEachRow) return true
  return entryState === undefined || entryState === 'Draft' || entryState === 'Sent back'
}

/** Who fills this cell: the role named in the row's `ownerFrom` column, else the column's / table's owner. */
export function cellOwner(field: FieldDefinition, col: TableColumn, row: Row): string | undefined {
  const named = col.ownerFrom ? String(row?.[col.ownerFrom] ?? '') : ''
  return named || col.enteredBy || field.enteredBy
}

/** A new row of the table: cells the system fills when a row is added (who added it, the current value of a field). */
export function newRowFor(field: FieldDefinition, persona: string, values: Record<string, any> = {}): Row {
  const row: Row = {}
  for (const c of field.columns ?? []) {
    const a = c.autoFill
    if (!a) continue
    const v = a.from === 'author' ? persona : values[a.key]
    if (v !== undefined && v !== null && v !== '') row[c.key] = v
  }
  return row
}

/** May `persona` add rows to this review table now? */
export function canAddReviewRows(field: FieldDefinition, persona: string, entryState: string | undefined): boolean {
  const rv = field.rowReview
  if (!rv || field.derivedRows) return false
  const cols = field.columns ?? []
  const owns = cols.some((c) => columnStage(rv, c.key) < 0 && !c.autoFill && (c.enteredBy ?? field.enteredBy) === persona)
  const allowed = field.addRowsBy ? field.addRowsBy.includes(persona as never) : owns
  if (!allowed) return false
  if (rv.reviewerAddsRows && rv.stages.some((s) => s.role === persona)) return true
  return entryState === undefined || entryState === 'Draft' || entryState === 'Sent back'
}

/** Messages for required cells that `persona` owns on rows they can edit. Used before Save / Submit. */
export function missingRequiredCells(field: FieldDefinition, rows: Row[], persona: string, entryState: string | undefined, rule?: RowRule): string[] {
  const out: string[] = []
  const cols = field.columns ?? []
  rows.forEach((row, i) => {
    const miss = cols
      .filter((c) => isRequired(c, row, rule) && cellEditable(field, c, row, persona, entryState, rule) && isBlank(row[c.key]))
      .map((c) => c.label)
    if (miss.length) out.push(`${field.label} · row ${row._sl ?? i + 1}: fill ${miss.join(', ')}`)
  })
  return out
}

/**
 * RowReview.noteOnSubmit (client, Dec 28): what the filler's Submit did to a table sent row by row — the rows it sent
 * (with the filler before, in review after) and the rows kept with the filler with what they still need (by the cell's
 * name on that row). `before` / `after` are the same rows before and after startReview.
 */
export function submitNote(field: FieldDefinition, before: Row[], after: Row[], persona: string, entryState: string | undefined, rule?: RowRule): { sent: number; kept: string[]; text: string } | null {
  const rv = field.rowReview
  if (!rv?.noteOnSubmit) return null
  const noun = field.rowNoun ?? 'row'
  const nameOf = (c: TableColumn, r: Row) => (c.altLabel && rule && rule(c.altLabel.when, r) ? c.altLabel.label : c.label)
  const no = (r: Row, i: number) => String(r.point_no ?? r._sl ?? i + 1)
  // Counted by point (a point's plan and its closure in the next round sent together are one point).
  const sentPts = new Set<string>()
  const kept: string[] = []
  after.forEach((r, i) => {
    if (rowStage(r, rv) >= 0) { if (rowStage(before[i], rv) < 0) sentPts.add(no(r, i)); return }
    const miss = (field.columns ?? []).filter((c) => isRequired(c, r, rule) && (!c.showRule || !rule || rule(c.showRule, r)) && cellEditable(field, c, r, persona, entryState, rule) && isBlank(r[c.key])).map((c) => nameOf(c, r))
    if (miss.length) kept.push(`${noun} ${no(r, i)} still needs ${miss.join(' and ').toLowerCase()}`)
  })
  const sent = sentPts.size
  const plural = (n: number) => `${n} ${noun}${n === 1 ? '' : 's'}`
  const text = [sent ? `${plural(sent)} sent to MSIL.` : '', kept.length ? `With you: ${kept.join('; ')}.` : ''].filter(Boolean).join(' ')
  return { sent, kept, text }
}

/** True when `persona` can type into an entry cell (not a decision stage's) on some row, e.g. the PIC writing the observations. */
export function entryCellsOpen(def: Pick<ActivityDefinition, 'fields'>, values: Record<string, any> | undefined, persona: string, entryState: string | undefined): boolean {
  return reviewFields(def).some((f) => {
    const rows: Row[] = Array.isArray(values?.[f.key]) ? values![f.key] : []
    return (f.columns ?? []).some((c) => columnStage(f.rowReview!, c.key) < 0 && rows.some((r) => cellEditable(f, c, r, persona, entryState)))
  })
}

/** True when `persona` can fill a "fill after accept" cell on some accepted row of the activity (the form then offers Save). */
export function fillAfterAcceptOpen(def: Pick<ActivityDefinition, 'fields'>, values: Record<string, any> | undefined, persona: string): boolean {
  return reviewFields(def).some((f) => {
    const rows: Row[] = Array.isArray(values?.[f.key]) ? values![f.key] : []
    return (f.columns ?? []).some((c) => c.fillAfterAccept && rows.some((r) => cellEditable(f, c, r, persona, undefined)))
  })
}

const stageIndexOfRole = (rv: RowReview, role: string, before: number) => rv.stages.findIndex((s, i) => i < before && s.role === role)

/**
 * Takes the decision `persona` has entered on a row that is awaiting them. `edits` carries the cells they typed
 * (only this stage's columns are taken from it). Returns the row after the move, or an error message.
 */
export function decideRow(field: FieldDefinition, stored: Row, persona: string, edits?: Row, at: string = nowIso()): { row?: Row; error?: string } {
  const rv = field.rowReview
  if (!rv) return { error: 'This table has no review chain.' }
  const i = rowStage(stored, rv)
  const n = rv.stages.length
  if (i < 0 || i >= n) return { error: 'This row is not awaiting a decision.' }
  const st = rv.stages[i]
  if (st.role !== persona) return { error: `Waiting for ${st.role}.` }

  const cols = field.columns ?? []
  const colOf = (k: string) => cols.find((c) => c.key === k)
  let row: Row = { ...stored }
  if (edits) for (const k of stageColumnKeys(st)) if (k in edits) row[k] = edits[k]

  const decision = String(row[st.decisionColumn] ?? '')
  if (!decision) return { error: `Choose ${colOf(st.decisionColumn)?.label ?? 'a decision'}.` }
  if (decision !== st.acceptValue && decision !== st.rejectValue) return { error: `“${decision}” is not a valid decision.` }

  const missing = stageColumnKeys(st)
    .map(colOf)
    .filter((c): c is TableColumn => !!c && c.key !== st.decisionColumn)
    .filter((c) => (!c.showWhen || matches(c.showWhen, row)) && isRequired(c, row) && isBlank(row[c.key]))
    .map((c) => c.label)
  if (missing.length) return { error: `Fill: ${missing.join(', ')}.` }

  // Drop values of this stage's columns that are hidden by the decision (e.g. a classification typed before switching to Reject).
  for (const k of stageColumnKeys(st)) {
    const c = colOf(k)
    if (c?.showWhen && !matches(c.showWhen, row)) delete row[k]
  }

  if (st.recordTo && isBlank(row[st.recordTo.column]) && (!st.recordTo.when || matches(st.recordTo.when, row))) {
    row[st.recordTo.column] = decision
    // A date the reviewer typed (e.g. the day the PIC really checked the closure) is kept; else the day of the decision.
    if (st.recordTo.dateColumn && isBlank(row[st.recordTo.dateColumn])) row[st.recordTo.dateColumn] = at.slice(0, 10)
  }

  // Client #239: accepted, the remark of this stage's last rejection is history (kept in the row's log), not the
  // remark of the acceptance — e.g. "NG" from round 1 must not close the point as its closure remark.
  if (decision === st.acceptValue && st.commentColumn && !isBlank(row[st.commentColumn])) {
    const lastReject = [...rowLog(stored)].reverse().find((e): e is RowLogEntry => typeof e !== 'string' && e.by === st.role && e.action === st.rejectValue)
    if (lastReject && String(lastReject.text ?? '').trim() === String(row[st.commentColumn]).trim()) delete row[st.commentColumn]
  }
  const noteText = st.commentColumn && !isBlank(row[st.commentColumn]) ? String(row[st.commentColumn]) : ''
  const entry: RowLogEntry = { at, by: st.role, action: decision, ...(noteText ? { text: noteText } : {}) }
  delete row._note

  const clearFrom = (from: number) => {
    stageIndexList(rv, from).forEach((s) => {
      for (const k of clearedStageKeys(rv.stages[s])) delete row[k]
    })
  }

  if (decision === st.acceptValue) {
    pushLog(row, entry)
    row._stage = i + 1
    if (i + 1 >= n) row._outcome = 'Accepted'
    // The next stage decided in the same go (decisionOpen): apply it too.
    if (i + 1 < n && rv.stages[i + 1].role === persona) {
      const nx = rv.stages[i + 1]
      const given = edits && !isBlank(edits[nx.decisionColumn]) ? edits : !isBlank(row[nx.decisionColumn]) ? row : undefined
      if (given && (!nx.waitFor || earlyDecision(nx, row) || matches(nx.waitFor, row))) {
        const more = decideRow(field, row, persona, given, at)
        if (more.row) return more
        return { error: more.error }
      }
    }
    return { row }
  }

  // Reject: pick the route.
  let route = st.rejectTo.length === 1 ? st.rejectTo[0] : st.rejectTo.find((r) => r.label === String(row[st.routeColumn ?? ''] ?? ''))
  if (!route) return { error: `Choose where to send it${st.routeColumn ? ` (${colOf(st.routeColumn)?.label ?? 'route'})` : ''}.` }

  pushLog(row, { ...entry, to: route.to })
  if (route.to === 'Close') {
    row._stage = n
    row._outcome = 'Rejected'
    return { row }
  }
  const note = { by: st.role as string, text: noteText || '(no comment)' }
  // RowReviewStage.closureReject (client, Dec 16): a rejected closure goes back alone — the plan stays accepted, the
  // closure cells are cleared, and the vendor comments, gives a new date and may close again at once.
  if (route.to === 'Vendor' && st.closureReject && matches(st.closureReject.when, stored)) {
    clearFrom(0)
    for (const k of st.closureReject.clear) delete row[k]
    if (Array.isArray(row._sent)) row._sent = row._sent.filter((k: string) => !st.closureReject!.clear.includes(k))
    if (st.closureReject.mark) row[st.closureReject.mark.column] = st.closureReject.mark.value
    for (const k of st.keepColumns ?? []) if (!isBlank(stored[k])) row[k] = stored[k]
    row._stage = -1
    row._note = note
    if (st.commentColumn && noteText) row[st.commentColumn] = noteText
    delete row._outcome
    delete row._returned
    return { row }
  }
  // RowReview.mustChangeOnResend: what was sent back, to tell whether the filler changed it.
  if (route.to === 'Vendor' && rv.mustChangeOnResend?.length) row._returned = Object.fromEntries(rv.mustChangeOnResend.map((k) => [k, row[k] ?? null]))
  // RowReviewStage.reopenColumns: only those filler cells go back (cleared, open again); the row stays at this stage.
  if (route.to === 'Vendor' && st.reopenColumns?.length) {
    for (const k of clearedStageKeys(st)) if (k !== st.commentColumn) delete row[k]
    for (const k of st.reopenColumns) delete row[k]
    if (Array.isArray(row._sent)) row._sent = row._sent.filter((k: string) => !st.reopenColumns!.includes(k))
    if (st.commentColumn && noteText) row[st.commentColumn] = noteText
    row._note = note
    delete row._outcome
    return { row }
  }
  if (route.to === 'Vendor') {
    clearFrom(0) // the whole row is decided again after the Vendor resubmits; the trail stays in _log
    // RowReviewStage.clearOnReject: e.g. the action's closure goes too (Action Status back to "Mark closed").
    if (st.clearOnReject?.length) {
      for (const k of st.clearOnReject) delete row[k]
      if (Array.isArray(row._sent)) row._sent = row._sent.filter((k: string) => !st.clearOnReject!.includes(k))
    }
    row._stage = -1
    row._note = note
    if (st.commentColumn && noteText) {
      row[st.commentColumn] = noteText
    }
    delete row._outcome
    return { row }
  }
  const target = stageIndexOfRole(rv, route.to, i)
  if (target < 0) return { error: `${route.label} is not an earlier stage.` }
  clearFrom(target + 1)
  // The target stage decides again: keep what it typed, clear only its decision (and route).
  const t = rv.stages[target]
  delete row[t.decisionColumn]
  if (t.routeColumn) delete row[t.routeColumn]
  row._stage = target
  row._note = note
  delete row._outcome
  return { row }
}

function stageIndexList(rv: RowReview, from: number): number[] {
  const out: number[] = []
  for (let s = Math.max(0, from); s < rv.stages.length; s++) out.push(s)
  return out
}

/**
 * What `persona` still has to fill before submitting decisions on the rows awaiting them: a decision per row and that
 * decision's mandatory cells. Returns the rows awaiting and a one-line description of what is missing ('' when complete).
 */
export function decisionStatus(field: FieldDefinition, rows: Row[], persona: string): { awaiting: number[]; missing: string; decided: number[]; undecided: number[] } {
  // rowsAwaiting leaves out rows held by "whole set" (an earlier stage still has rows).
  const rv = field.rowReview
  const awaiting = rowsAwaiting(field, rows, persona)
  if (!rv || awaiting.length === 0) return { awaiting, missing: '', decided: [], undecided: [] }
  const cols = field.columns ?? []
  const colOf = (k: string) => cols.find((c) => c.key === k)
  const noDecision: string[] = []
  const incomplete: string[] = []
  const decided: number[] = [], undecided: number[] = []
  for (const i of awaiting) {
    const r = rows[i]
    // The row's own stage (a role may hold several, e.g. the plan, then the closure).
    const st = rv.stages[rowStage(r, rv)]
    const sl = String(r._sl ?? i + 1)
    if (isBlank(r[st.decisionColumn])) { noDecision.push(sl); undecided.push(i); continue }
    decided.push(i)
    const bad = stageColumnKeys(st)
      .map(colOf)
      .filter((c): c is TableColumn => !!c && c.key !== st.decisionColumn && (!c.showWhen || matches(c.showWhen, r)) && isRequired(c, r) && isBlank(r[c.key]))
    if (bad.length) incomplete.push(sl)
  }
  // Client, Dec 9: the reviewer may submit the rows decided so far and leave the others for later; only a decided row
  // without its required cells (or no decision at all) holds the submit back.
  const parts: string[] = []
  if (!decided.length) parts.push(`no decision on ${noDecision.join(', ')}`)
  if (incomplete.length) parts.push(`required cells missing on ${incomplete.join(', ')}`)
  return { awaiting, missing: parts.length ? `Missing: ${parts.join('; ')}.` : '', decided, undecided }
}

/**
 * On the filler's Submit: every row still with them enters stage 0, with a dated "Submitted" / "Resubmitted" entry in
 * its history naming the cells they changed since `prev` (the values before this round, when given). Returns new
 * values (unchanged object when nothing applies).
 */
/**
 * RowReview.acceptOnSubmit: a row accepted on submit that the last stage's reviewer may still object to (while the
 * table's `objectWhile` holds for it). `rule` evaluates the condition with the form's values.
 */
export function objectable(field: FieldDefinition, row: Row, persona: string, rule?: RowRule): boolean {
  const rv = field.rowReview
  if (!rv?.acceptOnSubmit || !row?._auto || !isRowClosed(row, rv) || row._outcome !== 'Accepted') return false
  if (rv.stages[rv.stages.length - 1]?.role !== persona) return false
  return !rv.objectWhile || !rule || rule(rv.objectWhile, row)
}

/** RowReview.reopenWhen: accepted rows that go back to the filler now (the decision cleared, logged). */
export function reopenRows(def: Pick<ActivityDefinition, 'fields'>, values: Record<string, any>, rule: RowRule, at: string = nowIso()): Record<string, any> {
  let out = values
  for (const f of def.fields) {
    const rv = f.rowReview
    if (!rv?.reopenWhen || !Array.isArray(values[f.key])) continue
    let changed = false
    const rows = (values[f.key] as Row[]).map((r) => {
      if (!isRowClosed(r, rv) || !rule(rv.reopenWhen!, r)) return r
      changed = true
      const o: Row = { ...r, _stage: -1 }
      delete o._outcome
      delete o._auto
      for (const st of rv.stages) delete o[st.decisionColumn]
      pushLog(o, { at, by: rv.stages[rv.stages.length - 1].role, action: 'Sent back', text: 'Not closed: new plan and target date needed', to: f.enteredBy === 'System' ? 'Vendor' : (f.enteredBy as string) })
      return o
    })
    if (changed) out = { ...out, [f.key]: rows }
  }
  return out
}

/** The reviewer objects to a row accepted on submit (its decision set to the reject value, with the remark). */
export function objectToRow(field: FieldDefinition, stored: Row, persona: string, edits: Row, at: string = nowIso()): { row?: Row; error?: string } {
  const rv = field.rowReview!
  const idx = rv.stages.length - 1
  const st = rv.stages[idx]
  const reopened: Row = { ...stored, _stage: idx }
  delete reopened._outcome
  delete reopened._auto
  return decideRow(field, reopened, persona, { ...edits, [st.decisionColumn]: st.rejectValue }, at)
}

export function startReview(def: Pick<ActivityDefinition, 'fields'>, values: Record<string, any>, prev?: Record<string, any>, at: string = nowIso(), only?: { field: string; rows: number[] }, rule?: RowRule): Record<string, any> {
  const fields = reviewFields(def)
  if (fields.length === 0) return values
  const next = { ...values }
  const show = (v: unknown) => (isBlank(v) ? '—' : String(v))
  for (const f of fields) {
    const rv = f.rowReview!
    if (!Array.isArray(next[f.key])) continue
    const before: Row[] = Array.isArray(prev?.[f.key]) ? prev![f.key] : []
    const entryCols = (f.columns ?? []).filter((c) => columnStage(rv, c.key) < 0 && c.enteredBy !== 'System' && !c.calc && !c.autoFill)
    // The filler's own entry columns (not the late ones, e.g. Action Status, filled after the row is submitted).
    const fillerCols = entryCols.filter((c) => (c.enteredBy ?? f.enteredBy) === f.enteredBy && !c.fillAfterSubmit && !c.fillAfterAccept)
    // Rows going (back) to review start clean: the reviewers decide again; the history stays in _log.
    if (only && only.field !== f.key) continue
    next[f.key] = next[f.key].map((r: Row, i: number) => {
      if (rowStage(r, rv) >= 0) return r
      if (only && !only.rows.includes(i)) return r
      // A row carried into a new round that nobody has worked on yet stays with its filler (nothing to review).
      if (r._carry && entryCols.every((c) => (Array.isArray(r._kept) && r._kept.includes(c.key)) || isBlank(r[c.key]))) return r
      // A row the reviewer added (RowReview.reviewerAddsRows, e.g. the PIC's NG observation) waits for its filler: it
      // goes to review only once the filler has given its part (e.g. the vendor's action plan), never on the
      // reviewer's own submit.
      if (rv.reviewerAddsRows && fillerCols.length && fillerCols.every((c) => isBlank(r[c.key]))) return r
      // Rows sent one by one (RowReview.sendEachRow, e.g. Process audit): a row not complete yet stays with its filler
      // (client, Dec 8: the PIC is never asked to decide a plan without its target date); it goes once it is filled.
      // (Client, Dec 9: with the row rules too — e.g. Revise date pressed without the new timeline never goes.)
      if (rv.sendEachRow && fillerCols.some((c) => isRequired(c, r, rule) && (!c.showRule || !rule || rule(c.showRule, r)) && isBlank(r[c.key]))) return r
      // Sent back and not changed (RowReview.mustChangeOnResend): it stays with the filler.
      if (unchangedSinceSendBack(rv, r)) return r
      const o: Row = submitLate(f, { ...r, _stage: 0 }, at)
      delete o._returned
      for (const st of rv.stages) for (const k of clearedStageKeys(st)) delete o[k]
      const again = rowLog(r).length > 0 || !!r._note
      // Changes against what was last sent (client, Dec 9: a date changed then saved as a draft before sending was missed
      // when compared with the last save); rows sent before this snapshot existed fall back to the last save.
      // (a first send lists every cell filled — an earlier draft save must not hide one, client Dec 9 #244)
      const old = again ? r._sentVals ?? before[i] : undefined
      // Client, Dec 9 (#244): every change the vendor sends is in the history — on a first send, every cell it filled.
      const changes = old
        ? entryCols.filter((c) => show(old[c.key]) !== show(r[c.key])).map((c) => ({ column: c.label, from: show(old[c.key]), to: show(r[c.key]) }))
        : entryCols.filter((c) => !isBlank(r[c.key])).map((c) => ({ column: c.label, from: '', to: show(r[c.key]) }))
      o._sentVals = Object.fromEntries(entryCols.map((c) => [c.key, r[c.key] ?? null]))
      pushLog(o, { at, by: f.enteredBy, action: only ? (again ? 'Sent again' : 'Sent') : again ? 'Resubmitted' : 'Submitted', ...(changes.length ? { changes } : {}) })
      delete o._note
      // Accepted on submit: closed at once; the reviewer may still object (objectable).
      if (rv.acceptOnSubmit) {
        for (const st of rv.stages) o[st.decisionColumn] = st.acceptValue
        o._stage = rv.stages.length
        o._outcome = 'Accepted'
        o._auto = true
      }
      return o
    })
    // Client, Dec 16: a point's closure (its carried copy) never goes to MSIL without its action plan: while the row it
    // was carried from is still with the vendor (plan not sent), the copy stays too. Sent in the same submit, both go.
    const carry = (def.fields ?? []).map((x) => x.nextRow?.carry).find((c) => c && c.table === f.key && c.fromColumn)
    if (carry) {
      const sent: Row[] = next[f.key]
      const orig: Row[] = values[f.key]
      const ids = carry.matchOn ?? carry.keep
      next[f.key] = sent.map((r, i) => {
        if (isBlank(r[carry.fromColumn!]) || rowStage(r, rv) < 0 || rowStage(orig[i], rv) >= 0) return r
        const round = Number(r[carry.roundColumn]) || 0
        const src = sent.filter((x) => x !== r && ids.every((k) => String(x[k] ?? '') === String(r[k] ?? '')) && (Number(x[carry.roundColumn]) || 0) < round)
          .sort((a, b) => (Number(b[carry.roundColumn]) || 0) - (Number(a[carry.roundColumn]) || 0))[0]
        return src && rowStage(src, rv) < 0 ? orig[i] : r
      })
    }
  }
  return next
}

/**
 * TableColumn.fillAfterSubmit on a reviewed row: its filled cells are submitted now (kept in `_sent`, then read-only),
 * with the system's timestamp in the columns stamping them (TableColumn.stampOnSubmitOf) and a line in the row's history.
 */
function submitLate(f: FieldDefinition, row: Row, at: string, rule?: RowRule): Row {
  const cols = f.columns ?? []
  const late = cols.filter((c) => c.fillAfterSubmit && !isBlank(row[c.key]) && !(Array.isArray(row._sent) && row._sent.includes(c.key)))
  if (!late.length) return row
  // Submitted together: while a required fill-after-submit cell is still blank, none of them is submitted yet.
  if (lateBlank(f, row, rule).length) return row
  const o: Row = { ...row, _sent: [...(Array.isArray(row._sent) ? row._sent : []), ...late.map((c) => c.key)] }
  for (const c of cols) if (c.stampOnSubmitOf && late.some((l) => l.key === c.stampOnSubmitOf) && isBlank(o[c.key])) o[c.key] = at.slice(0, 16)
  return o
}
/** Fill-after-submit columns required on this row (TableColumn.requiredRule etc.), not submitted and still blank. */
function lateBlank(f: FieldDefinition, row: Row, rule?: RowRule): TableColumn[] {
  return (f.columns ?? []).filter((c) => c.fillAfterSubmit && !(Array.isArray(row._sent) && row._sent.includes(c.key)) && isBlank(row[c.key]) && isRequired(c, row, rule) && (!c.showRule || !rule || rule(c.showRule, row)))
}
/**
 * Rows where fill-after-submit cells are being given (e.g. Action Status "Closed") while another required one is
 * still blank (e.g. its Closure Remarks): they cannot be submitted yet. One message per row, keyed by table field.
 */
export function lateCellsMissing(def: Pick<ActivityDefinition, 'fields'>, values: Record<string, any>, rule?: RowRule): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const f of reviewFields(def)) {
    const rv = f.rowReview!
    const rows: Row[] = Array.isArray(values[f.key]) ? values[f.key] : []
    rows.forEach((r, i) => {
      if (rowStage(r, rv) < 0) return
      const given = (f.columns ?? []).some((c) => c.fillAfterSubmit && !isBlank(r[c.key]) && !(Array.isArray(r._sent) && r._sent.includes(c.key)))
      const miss = given ? lateBlank(f, r, rule) : []
      if (miss.length) (out[f.key] ??= []).push(`${f.label} · row ${r._sl ?? i + 1}: fill ${miss.map((c) => c.label).join(', ')}`)
    })
  }
  return out
}
/**
 * On save: cells filled after their row was submitted (TableColumn.fillAfterSubmit) on rows awaiting or past their
 * decision are submitted now (timestamped, logged). Returns the same object when nothing applies.
 */
export function submitLateCells(def: Pick<ActivityDefinition, 'fields'>, values: Record<string, any>, persona: string, at: string = nowIso(), rule?: RowRule): Record<string, any> {
  let out = values
  for (const f of reviewFields(def)) {
    const rv = f.rowReview!
    if (!Array.isArray(values[f.key]) || !(f.columns ?? []).some((c) => c.fillAfterSubmit)) continue
    let changed = false
    const rows = (values[f.key] as Row[]).map((r) => {
      if (rowStage(r, rv) < 0) return r
      const o = submitLate(f, r, at, rule)
      if (o === r) return r
      changed = true
      const names = (f.columns ?? []).filter((c) => c.fillAfterSubmit && o._sent.includes(c.key) && !(Array.isArray(r._sent) && r._sent.includes(c.key)))
      pushLog(o, { at, by: persona, action: 'Submitted', text: names.map((c) => `${c.label}: ${String(o[c.key])}`).join('; ') })
      // Given again after the reviewer sent them back (RowReviewStage.reopenColumns): that stage's earlier remark is
      // history now (kept in the row's log), not the remark of the next decision (client, Dec 8).
      for (const st of rv.stages) {
        if (!st.reopenColumns?.some((k) => names.some((c) => c.key === k))) continue
        if (st.commentColumn) delete o[st.commentColumn]
        if (o._note?.by === st.role) delete o._note
      }
      return o
    })
    if (changed) out = { ...out, [f.key]: rows }
  }
  return out
}

/**
 * RowReview.fillerEditsWhilePending: on save, a row still awaiting a decision whose filler cells changed since `prev`
 * (the stored values) gets an "Updated" entry naming the cells, so the reviewer sees what changed before deciding.
 * Returns new values (the same object when nothing applies).
 */
export function logPendingEdits(def: Pick<ActivityDefinition, 'fields'>, values: Record<string, any>, prev: Record<string, any> | undefined, persona: string, at: string = nowIso()): Record<string, any> {
  let out = values
  const show = (v: unknown) => (isBlank(v) ? '—' : String(v))
  for (const f of reviewFields(def)) {
    const rv = f.rowReview!
    if (!rv.fillerEditsWhilePending || !Array.isArray(values[f.key])) continue
    const before: Row[] = Array.isArray(prev?.[f.key]) ? prev![f.key] : []
    const cols = (f.columns ?? []).filter((c) => columnStage(rv, c.key) < 0 && c.enteredBy !== 'System' && !c.calc && !c.autoFill)
    let changed = false
    const rows = (values[f.key] as Row[]).map((r, i) => {
      const old = before[i]
      const s = rowStage(r, rv)
      // Only a row that was already pending when stored (not one being sent now) and is still pending.
      if (!old || s < 0 || s >= rv.stages.length || rowStage(old, rv) !== s) return r
      const changes = cols.filter((c) => cellOwner(f, c, r) === persona && show(old[c.key]) !== show(r[c.key])).map((c) => ({ column: c.label, from: show(old[c.key]), to: show(r[c.key]) }))
      if (!changes.length) return r
      changed = true
      const o: Row = { ...r }
      pushLog(o, { at, by: persona, action: 'Updated', text: `while awaiting ${rv.outsideView?.reviewersAs ?? rv.stages[s].role}`, changes })
      return o
    })
    if (changed) out = { ...out, [f.key]: rows }
  }
  return out
}

/**
 * RowReview.sendEachRow: may `persona` send this row to the first stage on its own now? It is with them (not in review),
 * they fill its entry cells, it is complete for them, and it holds their work (a carried row nobody touched does not).
 */
export function canSendRow(field: FieldDefinition, row: Row, persona: string, entryState: string | undefined, rule?: RowRule): boolean {
  const rv = field.rowReview
  if (!rv?.sendEachRow || rowStage(row, rv) >= 0 || field.enteredBy !== persona) return false
  const own = (field.columns ?? []).filter((c) => columnStage(rv, c.key) < 0 && c.enteredBy !== 'System' && !c.calc && !c.autoFill && cellOwner(field, c, row) === persona)
  if (!own.some((c) => !isBlank(row[c.key]) && !(Array.isArray(row._kept) && row._kept.includes(c.key)))) return false
  if (unchangedSinceSendBack(rv, row)) return false
  return missingRequiredCells(field, [row], persona, entryState, rule).length === 0
}

/**
 * RowReview.sendEachRow: a row `persona` has started but not finished (client, Dec 10), e.g. a point marked Closed with
 * no closure comment or date. Submitting it as it is would leave the reviewer nothing to decide on, so Submit waits for
 * it. Returns what is missing on the first such row, or '' when there is none. A row nobody has touched yet (e.g. a
 * point carried into this round) does not count.
 */
export function halfFilledRow(field: FieldDefinition, rows: Row[], persona: string, entryState: string | undefined, rule?: RowRule): string {
  const rv = field.rowReview
  // RowReview.noteOnSubmit (client, Dec 28): such a row does not hold the Submit up — it stays with the filler, open, and
  // the Submit's note names what it still needs.
  if (!rv?.sendEachRow || rv.noteOnSubmit) return ''
  for (const [i, row] of rows.entries()) {
    if (rowStage(row, rv) >= 0) continue
    const own = (field.columns ?? []).filter((c) => columnStage(rv, c.key) < 0 && c.enteredBy !== 'System' && !c.calc && !c.autoFill && cellOwner(field, c, row) === persona && cellEditable(field, c, row, persona, entryState, rule))
    if (!own.some((c) => !isBlank(row[c.key]) && !(Array.isArray(row._kept) && row._kept.includes(c.key)))) continue
    const miss = missingRequiredCells(field, [row], persona, entryState, rule)
    if (!miss.length) continue
    const what = miss[0].slice(miss[0].indexOf(': ') + 2)
    return `${field.rowNoun ?? 'Row'} ${row.point_no ?? row._sl ?? i + 1}${row.round ? ` (round ${row.round})` : ''}: ${what} — finish it or clear it before you submit.`
  }
  return ''
}

/**
 * The whole form sent back to the Vendor (e.g. the category counts are wrong): every row not yet closed returns to the
 * Vendor with the reviewer's note, so the Vendor corrects it and submits again; closed rows stay closed.
 */
export function returnOpenRows(def: Pick<ActivityDefinition, 'fields'>, values: Record<string, any>, by: string, text: string, at: string = nowIso()): Record<string, any> {
  const next = { ...values }
  for (const f of reviewFields(def)) {
    const rv = f.rowReview!
    if (!Array.isArray(next[f.key])) continue
    next[f.key] = next[f.key].map((r: Row) => {
      if (isRowClosed(r, rv) || rowStage(r, rv) < 0) return r
      const o: Row = { ...r, _stage: -1, _note: { by, text } }
      pushLog(o, { at, by, action: 'Sent back', text, to: f.enteredBy })
      return o
    })
  }
  return next
}

/**
 * The entry's state implied by its rows once the Vendor has submitted: Sent back while any row has been returned to the
 * Vendor (so the Vendor can fix it while other rows stay in review), Submitted while any row awaits a reviewer,
 * Approved when every row is closed. Null when the activity has no rows to review.
 */
export function reviewEntryState(def: Pick<ActivityDefinition, 'fields'>, values: Record<string, any> | undefined): 'Approved' | 'Submitted' | 'Sent back' | null {
  const fields = reviewFields(def)
  let any = false, inReview = false, withVendor = false
  for (const f of fields) {
    const rv = f.rowReview!
    const rows: Row[] = Array.isArray(values?.[f.key]) ? values![f.key] : []
    for (const r of rows) {
      any = true
      const s = rowStage(r, rv)
      if (s < 0) withVendor = true
      else if (s < rv.stages.length) inReview = true
    }
  }
  if (!any) return null
  if (withVendor) return 'Sent back'
  // Every row closed approves the form, unless the table says more follows (the reviewer then approves it).
  return inReview || fields.some((f) => f.rowReview!.approveWhenClosed === false) ? 'Submitted' : 'Approved'
}

/**
 * Client, Dec 15: where the rows stand on a shared screen — a reviewed table filled by a role that does not start the
 * form's flow (e.g. the vendor's observations in an audit the PIC runs), whose rows go back and forth on their own:
 *  - 'filler': some row waits for its filler (new, sent back, or its decision waiting for the filler, e.g. a closure);
 *  - 'review': none does, and some row awaits a reviewer (`role`);
 *  - 'done': every row is decided.
 * `returned`: a row is back with the filler after a reviewer sent it back; `resent`: a row was sent again after that.
 * Null when the activity has no such table or it has no rows (the form's own state then tells).
 */
export function rowWork(def: Pick<ActivityDefinition, 'fields' | 'flow'>, values: Record<string, any> | undefined): { kind: 'filler' | 'review' | 'done'; role: string; returned: boolean; resent: boolean } | null {
  const first = def.flow?.steps?.[0]?.role
  const fields = reviewFields(def).filter((f) => f.enteredBy && f.enteredBy !== first)
  let any = false, filler = '', reviewer = '', returned = false, resent = false
  for (const f of fields) {
    const rv = f.rowReview!
    const rows: Row[] = Array.isArray(values?.[f.key]) ? values![f.key] : []
    for (const r of rows) {
      any = true
      const s = rowStage(r, rv)
      const waiting = s >= 0 && s < rv.stages.length && !!rv.stages[s].waitFor && !matches(rv.stages[s].waitFor!, r)
      if (r?._note) returned = true
      if (s >= 0 && rowLog(r).some((e) => typeof e !== 'string' && (e.action === 'Resubmitted' || e.action === 'Sent again'))) resent = true
      if (s < 0 || waiting) filler ||= f.enteredBy!
      else if (s < rv.stages.length && !isRowHeld(rv, rows, r)) reviewer ||= rv.stages[s].role
    }
  }
  if (!any) return null
  if (filler) return { kind: 'filler', role: filler, returned, resent }
  if (reviewer) return { kind: 'review', role: reviewer, returned, resent }
  return { kind: 'done', role: first ?? '', returned, resent }
}

/** Roles that currently have rows to decide (for the My Work queues). */
export function waitingRoles(def: Pick<ActivityDefinition, 'fields'>, values: Record<string, any> | undefined): PersonaId[] {
  const out = new Set<PersonaId>()
  for (const f of reviewFields(def)) {
    const rv = f.rowReview!
    const rows: Row[] = Array.isArray(values?.[f.key]) ? values![f.key] : []
    for (const r of rows) {
      const s = rowStage(r, rv)
      if (s >= 0 && s < rv.stages.length && !isRowHeld(rv, rows, r)) out.add(rv.stages[s].role)
    }
  }
  return [...out]
}

/** Rows (indexes) in the table that are awaiting `persona`. */
export function rowsAwaiting(field: FieldDefinition, rows: Row[], persona: string): number[] {
  const rv = field.rowReview
  if (!rv) return []
  return rows.flatMap((r, i) => {
    const s = rowStage(r, rv)
    // A row waiting for its filler is still decided when its stage allows it anytime and the decision is given.
    const early = s >= 0 && s < rv.stages.length && earlyDecision(rv.stages[s], r) && !isBlank(r[rv.stages[s].decisionColumn])
    return s >= 0 && s < rv.stages.length && rv.stages[s].role === persona && (!isRowHeld(rv, rows, r) || early) ? [i] : []
  })
}

/**
 * Demo data: spreads the rows of a review table over the journey so every state is visible.
 * `state` is the entry's final state. Rows keep their Vendor columns; the reviewers' columns are filled to match.
 */
export function seedReviewRows(field: FieldDefinition, rows: Row[], state: 'Approved' | 'Submitted' | 'Draft' | 'Sent back', seed: number, day?: string): Row[] {
  const rv = field.rowReview
  if (!rv) return rows
  // A dated history for the sample (submitted on `day`, each stage a day later), when a day is given.
  const at = (d: number) => (day ? new Date(Date.parse(`${day}T09:30:00Z`) + d * 86400000).toISOString() : '')
  const log = (entries: RowLogEntry[]): Row => (day ? { _log: entries } : {})
  const cols = field.columns ?? []
  const optionsOf = (k: string) => cols.find((c) => c.key === k)?.options ?? []
  const clean = (r: Row): Row => {
    const o: Row = { ...r }
    for (const st of rv.stages) for (const k of stageColumnKeys(st)) delete o[k]
    delete o._stage; delete o._outcome; delete o._note; delete o._log
    return o
  }
  const accept = (r: Row, stage: number, k: number): Row => {
    const st = rv.stages[stage]
    const o: Row = { ...r, [st.decisionColumn]: st.acceptValue }
    for (const key of st.columns) {
      const c = cols.find((x) => x.key === key)
      if (!c || (c.showWhen && !matches(c.showWhen, o))) continue
      const opts = optionsOf(key)
      o[key] = c.type === 'dropdown' && opts.length ? opts[(seed + k) % opts.length] : `${c.label} noted`
    }
    if (st.commentColumn && !(st.commentColumn in o)) o[st.commentColumn] = 'Agreed.'
    return o
  }
  return rows.map((raw, k) => {
    let r = clean(raw)
    if (state === 'Draft' || state === 'Sent back') return r
    // Submitted: rows spread over the stages; with "whole set" every row is at the same stage.
    const reachable = state === 'Approved' ? rv.stages.length : rv.wholeSet ? seed % rv.stages.length : k % (rv.stages.length + 1)
    if (state === 'Approved' && k % 4 === 3) {
      // PIC rejects: the row closes straight away.
      const st = rv.stages[0]
      const rej = st.rejectTo[0]
      r = { ...r, [st.decisionColumn]: st.rejectValue }
      for (const key of st.columns) {
        const c = cols.find((x) => x.key === key)
        if (c?.showWhen && matches(c.showWhen, r)) r[key] = 'Not acceptable to MSIL.'
      }
      return { ...r, _stage: rej?.to === 'Close' ? rv.stages.length : 1, _outcome: 'Rejected', ...log([{ at: at(0), by: field.enteredBy, action: 'Submitted' }, { at: at(1), by: st.role, action: st.rejectValue, to: rej?.to }]) }
    }
    for (let s = 0; s < reachable; s++) r = accept(r, s, k)
    const stage = state === 'Approved' ? rv.stages.length : reachable
    const trail: RowLogEntry[] = [{ at: at(0), by: field.enteredBy, action: 'Submitted' }, ...Array.from({ length: reachable }, (_, s) => ({ at: at(s + 1), by: rv.stages[s].role, action: rv.stages[s].acceptValue }))]
    return { ...r, _stage: stage, ...(stage >= rv.stages.length ? { _outcome: 'Accepted' } : {}), ...log(trail) }
  })
}

/** Clears every reviewer's cells and the review state of all rows (used when an entry is reset to the Vendor). */
export function resetReview(def: Pick<ActivityDefinition, 'fields'>, values: Record<string, any>): Record<string, any> {
  const fields = reviewFields(def)
  if (fields.length === 0) return values
  const next = { ...values }
  for (const f of fields) {
    const rv = f.rowReview!
    if (!Array.isArray(next[f.key])) continue
    next[f.key] = next[f.key].map((r: Row) => {
      const o: Row = { ...r }
      for (const st of rv.stages) for (const k of stageColumnKeys(st)) delete o[k]
      delete o._stage; delete o._outcome; delete o._note; delete o._log
      return o
    })
  }
  return next
}
