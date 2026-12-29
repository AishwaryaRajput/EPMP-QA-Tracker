/**
 * ReviewTable: the editor / viewer of a table whose rows are decided stage by stage (FieldDefinition.rowReview).
 * Everything it shows comes from the field's configuration: the columns, who owns each column, when a column shows or
 * is mandatory, and the review stages. It knows no activity id and no column key.
 *   - Rows are grouped under a banner when the table is derived from a count (derivedRows.targetLabelColumn).
 *   - Each persona sees the columns that are visible to them (engine/rowReview.columnVisible).
 *   - A reviewer picks a decision per row; nothing moves until they press "Submit decisions" in the drawer footer.
 */
import { MultiSelectCell, NEEDS_YOU_CLS } from './FieldExtras'
import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { showDate } from './showDate'
import { LatestFirst } from './LatestFirst'
import { jumpToNeedsYou } from './NeedsYouGuide'
import type { ColumnGroup, FieldDefinition, RowLogEntry, TableColumn } from '../domain'
import { canAddReviewRows, canSendRow, cellEditable, cellOwner, columnStage, columnVisible, decisionOpen, decisionStatus, earlyDecision, isRequired, unchangedSinceSendBack, isRowHeld, matches, missingRequiredCells, outsideLog, rowLog, rowStage, type Row, type RowRule } from '../engine/rowReview'

export function usesTableRules(field: FieldDefinition): boolean {
  return !!field.rowReview
}

interface Props {
  field: FieldDefinition
  value: any
  onChange?: (val: any) => void
  disabled?: boolean
  currentPersona?: string
  entryState?: string
  onDecideRow?: (rowIndex: number) => string | undefined
  readOnly?: boolean
  allValues?: Record<string, any>
  /** Evaluates the columns' row rules (show / mandatory per row). */
  rowRule?: RowRule
  /** Rows counted from another table (e.g. one row per disagreed point): add one more row to a group (raises its count). */
  onAddToGroup?: (groupName: string) => void
  /** derivedRows.rowsDeletable: the filler deletes one generated row (its count goes down by one). */
  onDeleteRow?: (rowIndex: number) => string | undefined
  /** A new row with the cells the system fills (who added it, the current round …). */
  newRow?: () => Row
  /** Shown under each group (FieldDefinition.groupRowsBy), e.g. that round's re-inspection. */
  afterGroup?: (groupValue: string) => ReactNode
  /** Only the rows of this group (e.g. one round inside its card); no group banner. */
  onlyGroup?: string
  /** No "+ Add" here (e.g. an earlier round's card). */
  hideAdd?: boolean
  /** RowReview.sendEachRow: send this one row to its first reviewer now ("Send to MSIL"). */
  onSendRow?: (rowIndexes: number[]) => void
  /** The reviewer sends its decisions on these rows now ("Send to Vendor", "Send all to Vendor"); the others wait. */
  onSendDecisions?: (rowIndexes: number[]) => void
  /** Only these rows (their indexes), e.g. the copies of one point. */
  onlyRows?: number[]
  /** 'card': each row as a short vertical form (one point at a time) instead of a table row. */
  layout?: 'table' | 'card'
}

/** Chip colours of FieldDefinition.rowStatus tones. */
export const TONE_CLASS: Record<string, string> = {
  neutral: 'bg-slate-100 text-slate-700',
  accent: 'bg-blue-50 text-blue-700',
  success: 'bg-emerald-50 text-emerald-700',
  warning: 'bg-amber-50 text-amber-800',
  danger: 'bg-rose-50 text-rose-700'
}

const PILL = 'inline-block px-2 py-0.5 rounded text-[11px] font-semibold'
const INPUT = 'w-full h-8 text-xs px-2.5 rounded border border-slate-300 bg-white focus:ring-1 focus:ring-blue-500'
const DASH = <span className="text-slate-400 font-mono">—</span>

export function ReviewTable({ field, value, onChange, disabled, currentPersona = 'PIC', entryState, readOnly, rowRule, onAddToGroup, onDeleteRow, newRow, afterGroup, onlyGroup, hideAdd, onSendRow, onSendDecisions, onlyRows, layout = 'table' }: Props) {
  const persona = currentPersona
  const rows: Row[] = Array.isArray(value) ? value : []
  const rv = field.rowReview
  const cols = field.columns ?? []
  const groupColumn = field.groupRowsBy ?? (field.derivedRows?.from === 'count' ? field.derivedRows.targetLabelColumn : undefined)
  const groupLabel = field.groupRowsBy ? cols.find((c) => c.key === field.groupRowsBy)?.label ?? '' : ''
  // Who added a row (a column the system fills with the author): only they may remove it before it is submitted.
  const authorCol = cols.find((c) => c.autoFill?.from === 'author')?.key
  const noun = field.rowNoun ?? 'row'
  const locked = !!disabled || !!readOnly

  const colOf = (k: string) => cols.find((c) => c.key === k)
  // Typed-in review tables (not derived): the owner of the entry columns (e.g. the Vendor) adds a row per item while
  // the entry is open to them. A row can be removed only before it was ever submitted (no review trail yet).
  const ownsEntryColumn = !!rv && cols.some((c) => columnStage(rv, c.key) < 0 && (c.enteredBy ?? field.enteredBy) === persona)
  // Counted rows: the entry-column owner adds one more row to a group (its count goes up by one).
  const canAddToGroup = !locked && !!onAddToGroup && ownsEntryColumn && (entryState === undefined || entryState === 'Draft' || entryState === 'Sent back')
  const [deleted, setDeleted] = useState<string | null>(null)
  const canDeleteRows = !locked && !!onDeleteRow && field.derivedRows?.from === 'count' && !!field.derivedRows.rowsDeletable && ownsEntryColumn && (entryState === undefined || entryState === 'Draft' || entryState === 'Sent back')
  // An outside role (RowReview.outsideView, e.g. the Vendor) sees no acceptance and every reviewer under one name.
  const outside = !!rv?.outsideView?.roles.includes(persona as never)
  // The row history: MSIL roles see every entry; an outside role sees its own entries and what was sent back to it.
  const trailOf = (r: Row): (RowLogEntry | string)[] => (!rv ? [] : outside ? outsideLog(rv, r, persona) ?? [] : rowLog(r))
  const showTrail = !!rv && (persona !== 'Vendor' || outside) && rows.some((r) => trailOf(r).length > 0)
  // Who a row sent on its own goes to, by the name the filler knows them by.
  const sendTo = (rv && (outside ? rv.outsideView?.reviewersAs : undefined)) ?? rv?.stages[0]?.role ?? ''
  /** "Whole set": a row that reached this stage waits while an earlier stage still has rows. */
  const held = (r: Row) => !!rv && isRowHeld(rv, rows, r)
  const canAddRows = !hideAdd && !locked && !field.derivedRows && !!onChange && (field.addRowsBy ? canAddReviewRows(field, persona, entryState) : ownsEntryColumn && (entryState === undefined || entryState === 'Draft' || entryState === 'Sent back')) && (!field.maxRows || rows.length < field.maxRows)
  const canRemoveRow = (r: Row) => canAddRows && !r._carry && rowStage(r, rv!) < 0 && !(Array.isArray(r._log) && r._log.length > 0) && (!authorCol || !r[authorCol] || r[authorCol] === persona)
  const addRow = () => onChange?.([...rows, newRow ? newRow() : {}])
  const removeRow = (i: number) => onChange?.(rows.filter((_, idx) => idx !== i))
  const setRowCell = (rowIndex: number, key: string, v: any) => {
    if (!onChange || locked) return
    const next: Row = { ...rows[rowIndex], [key]: v }
    // Choosing a decision clears what the earlier choice had asked for (e.g. a classification typed before switching to Send back).
    const si = rv ? columnStage(rv, key) : -1
    if (rv && si >= 0 && rv.stages[si].decisionColumn === key) {
      for (const k of [rv.stages[si].routeColumn, ...rv.stages[si].columns]) {
        const c = k ? colOf(k) : undefined
        if (k && c?.showWhen && !matches(c.showWhen, next)) delete next[k]
      }
    }
    onChange(rows.map((r, i) => (i === rowIndex ? next : r)))
  }

  // A reviewer sees the rows that have reached their stage (and not rows closed before it); everyone else sees all.
  const visibleItems = useMemo(() => {
    const idx = rv ? rv.stages.findIndex((s) => s.role === persona) : -1
    return rows
      .map((row, index) => ({ row, index }))
      .filter(({ row }) => onlyGroup === undefined || !groupColumn || String(row[groupColumn] ?? '').trim() === onlyGroup)
      .filter(({ index }) => !onlyRows || onlyRows.includes(index))
      .filter(({ row }) => {
        if (!rv || idx <= 0) return true // the Vendor, Admin and the first stage (also a role holding it and later ones) see every row
        const s = rowStage(row, rv)
        // A later stage sent it back past this one (e.g. the DPM to the PIC): this reviewer still sees it, with the note.
        const laterSentBack = s >= 0 && s < idx && !!row._note && rv.stages.findIndex((st) => st.role === row._note.by) > idx
        return s === idx || laterSentBack || (s > idx && String(row[rv.stages[idx].decisionColumn] ?? '') !== '')
      })
  }, [rows, rv, persona, onlyGroup, groupColumn, onlyRows])

  // "Send all": the rows shown here (e.g. one round's points) that are finished and can go to the reviewer now.
  const sendable = !locked && onSendRow ? visibleItems.filter(({ row }) => canSendRow(field, row, persona, entryState, rowRule)).map(({ index }) => index) : []
  // Client, Dec 10: the reviewer sends its decisions row by row too, as the vendor sends its rows ("Send to Vendor").
  // A row is ready once it awaits this reviewer, holds a decision, and the decision's required cells are in.
  const decisionReady = (r: Row) => {
    if (!rv || locked || !onSendDecisions || held(r)) return false
    const d = decisionStatus(field, [r], persona)
    return d.decided.length === 1 && d.missing === ''
  }
  const decidable = visibleItems.filter(({ row }) => decisionReady(row)).map(({ index }) => index)
  const decisionsTo = field.enteredBy ?? 'Vendor'

  // Columns for this persona: those visible on some row, plus the columns of the stage they decide at while rows await them.
  // A cell read as other words (TableColumn.readAs) while it is not being filled; with no words it reads "—" (blank).
  const readAsOn = (c: TableColumn, r: Row) => !!c.readAs && !!rowRule?.(c.readAs.when, r) && !(!locked && cellEditable(field, c, r, persona, entryState, rowRule))
  const allShown: TableColumn[] = useMemo(() => {
    return cols.filter((c) => {
      if (c.key === groupColumn) return false
      // A column shown inside another one's cell (TableColumn.shareCellWith) has no column of its own …
      if (c.shareCellWith) return false
      // … and keeps its host column on screen while it is shown.
      if (visibleItems.length && cols.some((x) => x.shareCellWith === c.key && visibleItems.some(({ row }) => columnVisible(field, x, row, persona, rowRule)))) return true
      // No rows yet: show the entry columns so the table reads as a form to fill.
      if (visibleItems.length === 0) return (!rv || columnStage(rv, c.key) < 0) && !c.showWhen && !c.showRule && !c.fillAfterAccept && (!c.visibleTo || c.visibleTo.includes(persona as never))
      // Client, Dec 16: a column only where some row uses it — a value in it, a cell the viewer may fill, or the row's
      // status — not a column of "—" taking space (and scrolling) on every row.
      const blankCell = (x: unknown) => x === undefined || x === null || x === '' || (Array.isArray(x) && x.length === 0)
      if (visibleItems.some(({ row }) => columnVisible(field, c, row, persona, rowRule) &&
        ((!blankCell(row[c.key]) && !(readAsOn(c, row) && !c.readAs!.text)) || (readAsOn(c, row) && !!c.readAs!.text) || field.rowStatus?.column === c.key || (!locked && cellEditable(field, c, row, persona, entryState, rowRule))))) return true
      const si = rv ? columnStage(rv, c.key) : -1
      return si >= 0 && rv!.stages[si].role === persona && (!rv!.compactStageColumns || c.key === rv!.stages[si].decisionColumn) && visibleItems.some(({ row }) => decisionOpen(rv!, row, si))
    })
  }, [cols, groupColumn, visibleItems, field, persona, rv, rowRule, locked, entryState])

  const groups = useMemo(() => {
    const map = new Map<string, Array<{ row: Row; index: number }>>()
    for (const it of visibleItems) {
      const key = groupColumn ? String(it.row[groupColumn] ?? 'Uncategorized').trim() : ''
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(it)
    }
    return Array.from(map.entries())
  }, [visibleItems, groupColumn])

  // A column's header follows its rows (TableColumn.altLabel): the other label where every row shown takes it, both when mixed.
  const labelOf = (c: TableColumn, r?: Row): string => {
    const alt = c.altLabel
    if (!alt || !rowRule) return c.label
    if (r) return rowRule(alt.when, r) ? alt.label : c.label
    const on = visibleItems.filter(({ row }) => columnVisible(field, c, row, persona, rowRule))
    const n = on.filter(({ row }) => rowRule(alt.when, row)).length
    if (on.length === 0 || n === on.length) return on.length === 0 ? c.label : alt.label
    if (n === 0) return c.label
    const common = (a: string, b: string) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(0, a.lastIndexOf(' ', i) + 1) }
    const head = common(alt.label, c.label)
    return head ? `${head}${alt.label.slice(head.length)} / ${c.label.slice(head.length)}` : `${alt.label} / ${c.label}`
  }

  // The words shown for a stored option (TableColumn.optionLabels; altLabel.optionLabels on the rows it applies to).
  const wordOf = (c: TableColumn, r: Row | undefined, o: string): string => {
    const alt = c.altLabel
    const map = alt?.optionLabels && r && rowRule && rowRule(alt.when, r) ? alt.optionLabels : c.optionLabels
    return map?.[o] ?? o
  }

  // The reviewer decides every row awaiting them at once: "Accept all" / "Reject all" in the decision column's header.
  const bulkFor = (c: TableColumn) => {
    const si = rv ? columnStage(rv, c.key) : -1
    const st = si >= 0 ? rv!.stages[si] : undefined
    if (!st || st.decisionColumn !== c.key || locked || !onChange) return null
    const mine = visibleItems.filter(({ row }) => rowStage(row, rv!) === si && st.role === persona && !held(row))
    if (mine.length < 2) return null
    const all = (o: string) => mine.every(({ row }) => row[c.key] === o)
    // Pressed again while every row holds it: every row is unselected (client, Dec 10), as one row's button does.
    const setAll = (o: string) => {
      const to = all(o) ? '' : o
      onChange(rows.map((r, i) => (mine.some((m) => m.index === i) ? { ...r, [c.key]: to } : r)))
    }
    // The rows' own words when they all read the same (e.g. every row a closure: "Closed all").
    const word = (o: string) => { const ws = new Set(mine.map(({ row }) => wordOf(c, row, o))); return ws.size === 1 ? [...ws][0] : o }
    return (
      <span className="mt-1 flex gap-1 whitespace-nowrap font-normal" role="group" aria-label={`${c.label} for every row`}>
        <button type="button" onClick={() => setAll(st.acceptValue)} aria-label={`${word(st.acceptValue)} all`} title={`${word(st.acceptValue)} all`} aria-pressed={all(st.acceptValue)} className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${all(st.acceptValue) ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-emerald-700 hover:border-emerald-500'}`}>{word(st.acceptValue)} all</button>
        <button type="button" onClick={() => setAll(st.rejectValue)} aria-label={`${word(st.rejectValue)} all`} title={`${word(st.rejectValue)} all`} aria-pressed={all(st.rejectValue)} className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${all(st.rejectValue) ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-300 bg-white text-rose-700 hover:border-rose-500'}`}>{word(st.rejectValue)} all</button>
      </span>
    )
  }


  /** May the current persona fill this cell now? */
  const canFill = (c: TableColumn, r: Row) => {
    const si = rv ? columnStage(rv, c.key) : -1
    return !locked && !(si >= 0 && si === rowStage(r, rv!) && held(r) && !earlyDecision(rv!.stages[si], r)) && columnVisible(field, c, r, persona, rowRule) && cellEditable(field, c, r, persona, entryState, rowRule)
  }
  /**
   * The cell waits for the current persona (client, Dec 8: an indicator where they must update or decide): a decision
   * still to give, or a required cell still blank.
   */
  const needsMe = (c: TableColumn, r: Row) => {
    if (!canFill(c, r)) return false
    const v = r[c.key]
    // Sent back and not changed yet: the cells to change (RowReview.mustChangeOnResend).
    if (rv && persona === field.enteredBy && rv.mustChangeOnResend?.includes(c.key) && unchangedSinceSendBack(rv, r)) return true
    if (!(v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0))) return false
    const si = rv ? columnStage(rv, c.key) : -1
    // (A decision that may be given early is not asked for while the row still waits for its filler.)
    if (si >= 0 && rv!.stages[si].decisionColumn === c.key) return decisionOpen(rv!, r, si) && !(rv!.stages[si].waitFor && !matches(rv!.stages[si].waitFor!, r))
    // A required cell, or the one action the row asks of this person (e.g. "Mark closed").
    return isRequired(c, r, rowRule) || (c.type === 'dropdown' && c.options?.length === 1 && !c.optionalAction)
  }
  // Client, Dec 29: the columns in named groups (FieldDefinition.columnGroups) — the first round's order, or the later
  // rounds' — each under a band the viewer may collapse (remembered per person). A collapsed group keeps its summary and
  // pinned columns; a group with a cell this person must fill stays open (and says how many).
  const layoutAll = field.columnGroups
  const firstGroup = groupColumn ? [...new Set(rows.map((r) => String(r[groupColumn] ?? '').trim()).filter(Boolean))].sort((a, b) => (Number(a) - Number(b)) || a.localeCompare(b))[0] : undefined
  const useLater = !!layoutAll?.later && onlyGroup !== undefined && onlyGroup !== firstGroup
  const layout_ = layoutAll ? (useLater ? layoutAll.later! : layoutAll.first) : undefined
  const storeKey = `epmp.colgroups.${field.key}.${persona}.${useLater ? 'later' : 'first'}`
  const readStored = (k: string): string[] => { try { const v = JSON.parse(localStorage.getItem(k) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [] } catch { return [] } }
  const [stored, setStored] = useState<{ k: string; v: string[] }>(() => ({ k: storeKey, v: readStored(storeKey) }))
  const collapsedNames = stored.k === storeKey ? stored.v : readStored(storeKey)
  const setCollapsedNames = (v: string[]) => { setStored({ k: storeKey, v }); try { localStorage.setItem(storeKey, JSON.stringify(v)) } catch { /* not kept */ } }
  type Band = { g: ColumnGroup; cols: TableColumn[]; open: boolean; toFill: number }
  let bands: Band[] | null = null
  if (layout_ && visibleItems.length) {
    const listed = new Set(layout_.flatMap((g) => g.keys))
    const owed = (c: TableColumn) => visibleItems.reduce((n, { row }) => n + (needsMe(c, row) || cols.some((x) => x.shareCellWith === c.key && needsMe(x, row)) ? 1 : 0), 0)
    const made: Band[] = []
    for (const g of layout_) {
      const all = g.keys.map((k) => allShown.find((c) => c.key === k)).filter((c): c is TableColumn => !!c)
      if (!g.history && all.length === 0) continue
      if (g.history && !showTrail) continue
      const toFill = all.reduce((n, c) => n + owed(c), 0)
      const open = toFill > 0 || !collapsedNames.includes(g.label)
      let keep = open ? all : all.filter((c) => g.pinned?.includes(c.key) || (g.summary ? g.summary.includes(c.key) : false))
      if (!open && !g.summary && all[0] && !keep.includes(all[0])) keep = [all[0], ...keep].sort((a, b) => all.indexOf(a) - all.indexOf(b))
      if (!open && keep.length === 0 && all[0]) keep = [all[0]]
      if (g.history) made.push({ g, cols: [], open, toFill: 0 })
      else made.push({ g, cols: keep, open, toFill })
    }
    const rest = allShown.filter((c) => !listed.has(c.key))
    if (rest.length) {
      const h = made.findIndex((b) => b.g.history)
      made.splice(h < 0 ? made.length : h, 0, { g: { label: '', keys: rest.map((c) => c.key) }, cols: rest, open: true, toFill: 0 })
    }
    bands = made
  }
  const shown: TableColumn[] = bands ? bands.flatMap((b) => b.cols) : allShown
  const historyBand = bands?.find((b) => b.g.history)
  const historyOpen = !historyBand || historyBand.open
  const bandStart = new Set(bands ? bands.filter((b, i) => i > 0 && b.cols.length).map((b) => b.cols[0].key) : [])
  const toggleBand = (label: string) => setCollapsedNames(collapsedNames.includes(label) ? collapsedNames.filter((x) => x !== label) : [...collapsedNames, label])
  // (Inline: the app's table style sets every header's background and border, unlayered.)
  const BAND_TONE: Record<string, { background: string; color: string }> = { neutral: { background: '#eef2f7', color: '#344054' }, vendor: { background: '#ffedd5', color: '#9a3412' }, pic: { background: '#dbe4ff', color: '#1e3a8a' } }
  const SEP = { borderLeft: '1px solid #dbe2ee' }
  const sepOf = (k: string) => (bandStart.has(k) ? SEP : undefined)
  const colSpan = shown.length + (field.hideRowNumber ? 0 : 1) + (canAddRows || canDeleteRows ? 1 : 0) + (showTrail ? 1 : 0)

  // The per-row Send button sits in the Status column when there is one, so it stays in view when the table scrolls sideways.
  const sendCol = Math.max(0, shown.findIndex((c) => c.key === field.rowStatus?.column))
  const waiting = visibleItems.filter(({ row }) => shown.some((c) => needsMe(c, row))).length

  function renderCell(c: TableColumn, r: Row, i: number) {
    const si = rv ? columnStage(rv, c.key) : -1
    const st = si >= 0 ? rv!.stages[si] : undefined
    const isDecision = !!st && st.decisionColumn === c.key
    const editable = canFill(c, r)
    const v = r[c.key]
    const empty = v === undefined || v === null || v === ''
    if (!editable && !columnVisible(field, c, r, persona, rowRule)) return DASH
    if (!editable && readAsOn(c, r)) return c.readAs!.text ? <span className={`${PILL} ${TONE_CLASS[c.readAs!.tone ?? 'neutral']}`} data-testid="cell-read-as">{c.readAs!.text}</span> : DASH
    // The row's status (FieldDefinition.rowStatus) as a coloured chip.
    if (field.rowStatus?.column === c.key && !empty) {
      return <span className={`${PILL} ${TONE_CLASS[field.rowStatus.tones?.[String(v)] ?? 'neutral']}`} data-testid="row-status">{String(v)}</span>
    }
    // Locked by its row rule until something else is entered (e.g. the earlier dates): its owner is told what.
    if (!editable && empty && !locked && c.lockMessage && c.lockRule && rowRule?.(c.lockRule, r) && cellOwner(field, c, r) === persona) {
      return <span className="text-[11px] italic text-amber-700" data-testid="cell-lock-note">{c.lockMessage}</span>
    }

    // Accept / Reject as two compact toggles, in words (client, Dec 8: no tick and cross).
    if (editable && isDecision && c.options?.length === 2 && c.options.includes(st!.acceptValue) && c.options.includes(st!.rejectValue)) {
      return (
        <div className="inline-flex gap-1" role="group" aria-label={labelOf(c, r)}>
          {[st!.acceptValue, st!.rejectValue].map((o) => {
            const on = v === o
            const yes = o === st!.acceptValue
            return (
              <button
                key={o}
                type="button"
                onClick={() => setRowCell(i, c.key, on ? '' : o)}
                aria-label={wordOf(c, r, o)}
                aria-pressed={on}
                title={wordOf(c, r, o)}
                className={`h-7 rounded-md border px-2 text-[11px] font-semibold leading-none transition-colors ${on ? (yes ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-rose-600 bg-rose-600 text-white') : yes ? 'border-slate-300 bg-white text-emerald-700 hover:border-emerald-500' : 'border-slate-300 bg-white text-rose-700 hover:border-rose-500'}`}
              >
                {wordOf(c, r, o)}
              </button>
            )
          })}
        </div>
      )
    }
    if (editable && isDecision && c.options?.length) {
      return (
        <div className="inline-flex rounded-md p-0.5 bg-slate-100 border border-slate-200" role="group" aria-label={c.label}>
          {c.options.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => setRowCell(i, c.key, o)}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-all ${v === o ? (o === st!.acceptValue ? 'bg-emerald-600 text-white' : 'bg-amber-600 text-white') : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'}`}
            >
              {wordOf(c, r, o)}
            </button>
          ))}
        </div>
      )
    }
    if (editable && c.type === 'multiSelect') {
      return <MultiSelectCell value={v} options={c.options ?? []} compact label={c.label} onChange={(x) => setRowCell(i, c.key, x)} />
    }
    // A single choice (e.g. Action status "Closed") is one button; pressed again before it is submitted, it is undone.
    if (editable && c.type === 'dropdown' && c.options?.length === 1) {
      const o = c.options[0]
      const on = v === o
      return (
        <button type="button" onClick={() => setRowCell(i, c.key, on ? '' : o)} aria-pressed={on} aria-label={`${labelOf(c, r)}: ${o}`} data-testid="single-choice"
          className={`whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-semibold ${on ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-emerald-700 hover:border-emerald-500'}`}>
          {on ? `✓ ${c.optionLabels?.[o] ?? o}` : c.optionLabels?.[o] ?? `Mark ${o.toLowerCase()}`}
        </button>
      )
    }
    // Client, Dec 17: a decision column (TableColumn.choiceButtons, e.g. the MSIL PPVT's Accept / Send back) as buttons —
    // the first option green, the others red; pressed again to undo.
    if (editable && c.type === 'dropdown' && c.choiceButtons) {
      return (
        <div role="group" aria-label={labelOf(c, r)} className="flex flex-nowrap gap-1.5" data-testid="choice-buttons">
          {(c.options ?? []).map((o, k) => {
            const on = v === o
            return (
              <button key={o} type="button" onClick={() => setRowCell(i, c.key, on ? '' : o)} aria-pressed={on} aria-label={`${labelOf(c, r)}: ${wordOf(c, r, o)}`}
                className={`whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-semibold ${on ? (k === 0 ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-red-600 bg-red-600 text-white') : k === 0 ? 'border-slate-300 bg-white text-emerald-700 hover:border-emerald-500' : 'border-slate-300 bg-white text-red-700 hover:border-red-500'}`}>
                {wordOf(c, r, o)}
              </button>
            )
          })}
        </div>
      )
    }
    if (editable && c.type === 'dropdown') {
      return (
        <select value={v ?? ''} onChange={(e) => setRowCell(i, c.key, e.target.value)} aria-label={labelOf(c, r)} className="w-full h-8 text-xs px-2 rounded border border-slate-300 bg-white font-medium focus:ring-1 focus:ring-blue-500">
          <option value="">Select…</option>
          {(c.options ?? []).map((o) => <option key={o} value={o}>{wordOf(c, r, o)}</option>)}
        </select>
      )
    }
    if (editable) {
      return (
        <input
          type={c.type === 'number' ? 'number' : c.type === 'date' ? 'date' : 'text'}
          value={v ?? ''}
          onChange={(e) => setRowCell(i, c.key, e.target.value)}
          aria-label={labelOf(c, r)}
          placeholder={`${labelOf(c, r)}${isRequired(c, r, rowRule) ? ' *' : ''}`}
          className={INPUT}
        />
      )
    }
    // An outside role never sees an acceptance: only "Sent back" shows.
    if (isDecision && outside && !(rowStage(r, rv!) < 0 && r._note)) return DASH
    if (isDecision && !empty) {
      const s = rowStage(r, rv!)
      if (s >= rv!.stages.length && st!.role === 'DPM') {
        return <span className={`${PILL} ${r._outcome === 'Rejected' ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}>{r._outcome === 'Rejected' ? 'Closed – Rejected' : 'Closed – Accepted'}</span>
      }
      // A decided row: the decision in words (Accept / Reject).
      return <span className={`${PILL} ${v === st!.acceptValue ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>{wordOf(c, r, String(v))}</span>
    }
    if (isDecision) {
      const s = rowStage(r, rv!)
      if (s >= rv!.stages.length) {
        return <span className={`${PILL} ${r._outcome === 'Rejected' ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}>{r._outcome === 'Rejected' ? 'Closed – Rejected' : 'Closed – Accepted'}</span>
      }
      // Only a row that was actually returned shows "Sent back" (a new row with the Vendor is just being filled).
      // (Not when it was the recorded decision that sent it back, e.g. a closure left open: its own column shows that.)
      if (s < 0 && r._note && (r._note.by === st!.role || persona === 'Vendor') && !(st!.recordTo && r[st!.recordTo.column] === st!.rejectValue)) return <span className={`${PILL} bg-amber-100 text-amber-800`}>Sent back</span>
      // RowReviewStage.waitNote: what the held row waits for (e.g. the PIC's decision on its action plan first).
      if (s === si && persona !== 'Vendor') return held(r) ? <span className={`${PILL} bg-slate-100 text-slate-500`} title={st!.waitNote ?? `Waits until every ${noun} has passed the earlier stages`}>{st!.waitNote ? 'Waiting' : 'Queued'}</span> : <span className={`${PILL} bg-slate-100 text-slate-500`}>Pending</span>
      return DASH
    }
    if (empty) return DASH
    if (c.type === 'multiSelect') return <span className="inline-flex flex-wrap gap-1">{(Array.isArray(v) ? v : [v]).map((x) => <span key={String(x)} className="inline-block px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-medium text-[11px]">{String(x)}</span>)}</span>
    if (c.type === 'dropdown') return <span className="inline-block px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-medium text-[11px]">{wordOf(c, r, String(v))}</span>
    if (c.type === 'date') return <span>{showDate(v)}</span>
    return <span>{String(v)}</span>
  }

  // Point-by-point view (client, Dec 10): one point as a short vertical form, same cells and rules as the table. Only
  // what the row holds or asks for is shown; the cells this person must fill come first, marked.
  if (layout === 'card') {
    const blankV = (x: unknown) => x === undefined || x === null || x === '' || (Array.isArray(x) && x.length === 0)
    return (
      <div className="space-y-3 text-[14px] leading-relaxed">
        {visibleItems.map(({ row: r, index: i }) => {
          const s = rv ? rowStage(r, rv) : -1
          const isDecisionCol = (c: TableColumn) => { const si = rv ? columnStage(rv, c.key) : -1; return si >= 0 && rv!.stages[si].decisionColumn === c.key }
          const fields = cols.filter((c) => c.key !== groupColumn && !c.shareCellWith && (canFill(c, r) || cols.some((x) => x.shareCellWith === c.key && canFill(x, r)) || (columnVisible(field, c, r, persona, rowRule) && (!blankV(r[c.key]) || isDecisionCol(c) || field.rowStatus?.column === c.key))))
          // "Your step now": the cells this person must give on this row. Chosen without looking at what is typed, so a
          // field does not jump to another box (and lose the cursor) as soon as its first letter is entered.
          const owes = (c: TableColumn) => canFill(c, r) && (isRequired(c, r, rowRule) || isDecisionCol(c) || (c.type === 'dropdown' && c.options?.length === 1 && !c.optionalAction))
          const mine = fields.filter((c) => owes(c) || cols.some((x) => x.shareCellWith === c.key && owes(x)))
          const rest = fields.filter((c) => !mine.includes(c))
          const noteForReviewer = rv && s >= 0 && s < rv.stages.length && r._note && persona !== 'Vendor'
          const cell = (c: TableColumn) => (
            <div key={c.key} className="grid grid-cols-1 items-start gap-1 py-1.5 sm:grid-cols-[190px_1fr] sm:gap-3" data-needs-you={needsMe(c, r) || undefined} data-needs-you-label={needsMe(c, r) ? `${noun} ${r.point_no ?? i + 1} · ${labelOf(c, r)}` : undefined}>
              <div className="pt-1 text-[13px] font-medium text-slate-600">{labelOf(c, r)}{isRequired(c, r, rowRule) && canFill(c, r) ? <span className="text-rose-600"> *</span> : ''}</div>
              <div>
                {(c.tags ?? []).some((tg) => rowRule?.(tg.when, r)) && (
                  <div className="mb-1 flex flex-wrap gap-1">{(c.tags ?? []).filter((tg) => rowRule?.(tg.when, r)).map((tg) => <span key={tg.label} className={`${PILL} ${TONE_CLASS[tg.tone ?? 'neutral']}`}>{tg.label}</span>)}</div>
                )}
                {(canFill(c, r) || columnVisible(field, c, r, persona, rowRule)) && <div className={needsMe(c, r) ? `${NEEDS_YOU_CLS} -m-1 p-1` : ''}>{renderCell(c, r, i)}</div>}
                {cols.filter((x) => x.shareCellWith === c.key && (canFill(x, r) || columnVisible(field, x, r, persona, rowRule))).map((x) => (
                  <div key={x.key} className={`mt-1.5 ${needsMe(x, r) ? `${NEEDS_YOU_CLS} -m-1 p-1` : ''}`}>{renderCell(x, r, i)}</div>
                ))}
              </div>
            </div>
          )
          return (
            <section key={i} className={`rounded-xl border bg-white p-4 ${mine.length ? 'border-amber-300' : 'border-[var(--color-border)]'}`} data-testid="point-card">
              {groupColumn && <div className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-slate-500">{groupLabel} {String(r[groupColumn] ?? '')}</div>}
              {noteForReviewer && <div className="mb-2 rounded-md bg-amber-50 px-3 py-2 text-[13px] text-amber-800">Returned by {r._note.by}: {r._note.text}</div>}
              {mine.length > 0 && (
                <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2">
                  <div className="mb-1 text-[14px] font-semibold text-amber-900">Your step now</div>
                  {mine.map(cell)}
                </div>
              )}
              <div className="divide-y divide-slate-100">{rest.map(cell)}</div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {!locked && onSendRow && canSendRow(field, r, persona, entryState, rowRule) && (
                  <button type="button" onClick={() => onSendRow([i])} className="rounded-lg border border-[var(--color-primary)] bg-[var(--color-primary)] px-4 py-1.5 text-[14px] font-semibold text-white hover:opacity-90" data-testid="send-row">Send to {sendTo}</button>
                )}
                {decisionReady(r) && (
                  <button type="button" onClick={() => onSendDecisions!([i])} className="rounded-lg border border-[var(--color-primary)] bg-[var(--color-primary)] px-4 py-1.5 text-[14px] font-semibold text-white hover:opacity-90" data-testid="send-decision">Send to {decisionsTo}</button>
                )}
                {canRemoveRow(r) && <button type="button" onClick={() => removeRow(i)} className="ml-auto text-[11px] text-[var(--color-destructive)] hover:underline">Remove this {noun}</button>}
              </div>
              {trailOf(r).length > 0 && (
                <div className="mt-2 border-t border-slate-100 pt-2">
                  <div className="mb-1 text-[13px] font-semibold text-slate-700">What happened</div>
                  <LatestFirst items={trailOf(r)} className="space-y-1 text-[13px] text-slate-600" hasDetail={(l) => typeof l !== 'string' && (!!l.changes?.length || !!l.text)} render={(l, _n, open) => (typeof l === 'string' ? l : <TrailEntry e={l} full={open} />)} />
                </div>
              )}
            </section>
          )
        })}
      </div>
    )
  }

  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-white shadow-sm overflow-hidden text-xs">
      {waiting > 0 && (
        <div className="flex items-center gap-1.5 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-900" data-testid="needs-you">
          <span aria-hidden="true" className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-white">!</span>
          Your input is needed on {waiting} {waiting === 1 ? noun : `${noun}s`}: the highlighted cells.
        </div>
      )}
      {bands && collapsedNames.some((n) => bands!.some((b) => b.g.label === n && !b.open)) && (
        <div className="flex items-center justify-end gap-2 border-b border-[var(--color-border)] bg-slate-50 px-3 py-1 text-[11px] text-slate-600">
          <span>Some column groups are collapsed.</span>
          <button type="button" onClick={() => setCollapsedNames([])} className="font-semibold text-[var(--color-primary)] hover:underline">Expand all</button>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            {bands && (
              <tr data-testid="column-bands">
                {!field.hideRowNumber && <th />}
                {bands.map((b) => {
                  const span = b.g.history ? 1 : b.cols.length
                  if (!span) return null
                  return (
                    <th key={b.g.label || 'other'} colSpan={span} scope="colgroup" className="px-2.5 py-1 text-left text-[10.5px] font-semibold uppercase tracking-wide" style={{ ...BAND_TONE[b.g.tone ?? 'neutral'], ...(bandStart.has(b.cols[0]?.key ?? '') || (b.g.history && shown.length) ? { borderLeft: '2px solid #fff' } : {}) }} data-band={b.g.label}>
                      <span className="flex items-center justify-between gap-2 whitespace-nowrap">
                        <span>{b.g.label}</span>
                        {b.g.label && (b.toFill > 0 ? (
                          <span className="rounded-full bg-amber-200 px-1.5 py-px text-[10px] normal-case tracking-normal text-amber-900" title="Stays open: a cell here waits for you">{b.toFill} to fill</span>
                        ) : (
                          <button type="button" onClick={() => toggleBand(b.g.label)} aria-expanded={b.open} aria-label={`${b.open ? 'Collapse' : 'Expand'} ${b.g.label}`} className="rounded bg-white/70 px-1.5 py-px text-[10.5px] font-semibold normal-case tracking-normal hover:bg-white">{b.open ? 'Collapse' : 'Expand'}</button>
                        ))}
                      </span>
                    </th>
                  )
                })}
                {(canAddRows || canDeleteRows) && <th />}
              </tr>
            )}
            <tr className="bg-[var(--color-surface)] text-[var(--color-muted)] font-medium border-b border-[var(--color-border)]">
              {!field.hideRowNumber && <th className="px-2.5 py-2 text-center w-12">Sl</th>}
              {shown.map((c) => (
                <th key={c.key} className={`px-3 py-2 text-left ${c.type === 'longText' ? 'min-w-[160px]' : 'min-w-[96px]'}`} style={sepOf(c.key)}>
                  {labelOf(c)}
                  {bulkFor(c)}
                </th>
              ))}
              {showTrail && <th className={`px-3 py-2 text-left ${historyOpen ? 'min-w-[180px]' : 'w-16'}`} style={bands ? SEP : undefined}>History</th>}
              {(canAddRows || canDeleteRows) && <th className="w-8" aria-label="Remove row" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {groups.map(([groupName, items]) => (
              <Fragment key={groupName || 'all'}>
                {groupColumn && onlyGroup === undefined && (
                  <tr className="bg-slate-100/90 text-slate-800 font-semibold border-y border-[var(--color-border)]">
                    <td colSpan={colSpan} className="px-3.5 py-1.5 text-xs font-semibold text-slate-900">
                      {groupLabel ? `${groupLabel} ${groupName}` : groupName} – {items.length} {items.length === 1 ? noun : `${noun}s`}
                      {canAddToGroup && (
                        <button type="button" onClick={() => onAddToGroup!(groupName)} className="ml-3 text-[11px] font-semibold text-[var(--color-accent)] hover:underline" aria-label={`Add ${noun} to ${groupName}`}>
                          + Add {noun}
                        </button>
                      )}
                    </td>
                  </tr>
                )}
                {items.map(({ row: r, index: i }) => {
                  const s = rv ? rowStage(r, rv) : -1
                  const noteForReviewer = rv && s >= 0 && s < rv.stages.length && r._note && persona !== 'Vendor'
                  return (
                    <tr key={i} className="hover:bg-slate-50/70 transition-colors align-top">
                      {!field.hideRowNumber && <td className="px-2.5 py-2 text-center font-mono font-medium text-slate-600">{r._sl || i + 1}</td>}
                      {shown.map((c, ci) => (
                        <td key={c.key} className="px-3 py-2 text-slate-800" style={sepOf(c.key)} data-needs-you={needsMe(c, r) || undefined} data-needs-you-label={needsMe(c, r) ? `${noun.charAt(0).toUpperCase()}${noun.slice(1)} ${r.point_no ?? r._sl ?? i + 1} · ${labelOf(c, r)}` : undefined}>
                          {/* Always the same wrapper (only its class changes): swapping it would re-create the input and lose the cursor while typing. */}
                          {/* Why the cell is asked (TableColumn.tags), e.g. "Beyond MRD" / "Timeline passed" over the reason. */}
                          {(c.tags ?? []).some((tg) => rowRule?.(tg.when, r)) && columnVisible(field, c, r, persona, rowRule) && (
                            <div className="mb-1 flex flex-wrap gap-1" data-testid="cell-tags">
                              {(c.tags ?? []).filter((tg) => rowRule?.(tg.when, r)).map((tg) => (
                                <span key={tg.label} className={`${PILL} ${TONE_CLASS[tg.tone ?? 'neutral']} whitespace-nowrap`}>{tg.label}</span>
                              ))}
                            </div>
                          )}
                          {/* (No "—" for a host cell hidden on this row while a column shown in it is there, e.g. only "Revise date".) */}
                          {!(cols.some((x) => x.shareCellWith === c.key && (canFill(x, r) || columnVisible(field, x, r, persona, rowRule))) && !canFill(c, r) && !columnVisible(field, c, r, persona, rowRule)) && (
                            <div className={needsMe(c, r) ? `${NEEDS_YOU_CLS} -m-1 p-1` : ''}>{renderCell(c, r, i)}</div>
                          )}
                          {/* Columns shown in this cell (TableColumn.shareCellWith), e.g. "Revise date" beside "Mark closed". */}
                          {cols.filter((x) => x.shareCellWith === c.key && (canFill(x, r) || columnVisible(field, x, r, persona, rowRule))).map((x) => (
                            <div key={x.key} className={`mt-1.5 first:mt-0 ${needsMe(x, r) ? `${NEEDS_YOU_CLS} -m-1 p-1` : ''}`} data-testid={`shared-${x.key}`}>{renderCell(x, r, i)}</div>
                          ))}
                          {rv && columnStage(rv, c.key) >= 0 && rv.stages[columnStage(rv, c.key)].decisionColumn === c.key && decisionReady(r) && (
                            // Decided: this one goes to the vendor now, the rest stay with the reviewer.
                            <button type="button" onClick={() => onSendDecisions!([i])} className="mt-1.5 block whitespace-nowrap rounded border border-[var(--color-primary)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-primary)] hover:bg-blue-50" data-testid="send-decision" aria-label={`Send ${noun} ${r.point_no ?? r._sl ?? i + 1} to ${decisionsTo}`}>
                              Send to {decisionsTo}
                            </button>
                          )}
                          {ci === 0 && noteForReviewer && (
                            <div className="mt-1 text-[11px] text-amber-700">Returned by {r._note.by}: {r._note.text}</div>
                          )}
                          {ci === sendCol && !locked && onSendRow && canSendRow(field, r, persona, entryState, rowRule) && (
                            // Done with this one: it goes to its reviewer now, the rest stays with the filler.
                            <button type="button" onClick={() => onSendRow([i])} className="mt-1.5 block whitespace-nowrap rounded border border-[var(--color-primary)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-primary)] hover:bg-blue-50" data-testid="send-row" aria-label={`Send ${noun} ${r.point_no ?? r._sl ?? i + 1} to ${sendTo}`}>
                              Send to {sendTo}
                            </button>
                          )}
                          {ci === sendCol && !locked && onSendRow && rv?.sendEachRow && s < 0 && field.enteredBy === persona && !canSendRow(field, r, persona, entryState, rowRule) && (
                            // Always there, greyed until the row is complete (client, Dec 8: no hunting for the button).
                            <button type="button" disabled title={unchangedSinceSendBack(rv!, r) ? `Update the ${(rv!.mustChangeOnResend ?? []).map((k) => (colOf(k) ? labelOf(colOf(k)!, r) : k)).join(' / ').toLowerCase()} to send it again` : missingRequiredCells(field, [r], persona, entryState, rowRule).join('; ') || 'Fill this row first'} className="mt-1.5 block cursor-not-allowed whitespace-nowrap rounded border border-slate-300 px-2 py-0.5 text-[11px] font-medium text-slate-400" data-testid="send-row-disabled" aria-label={`Send ${noun} ${r.point_no ?? r._sl ?? i + 1} to ${sendTo} (fill it first)`}>
                              Send to {sendTo}
                            </button>
                          )}
                          {/* The row's next step for this person, a click away (client, Dec 9): the cells still waiting for them. */}
                          {ci === sendCol && (() => {
                            const todo = shown.filter((x) => needsMe(x, r)).map((x) => labelOf(x, r))
                            if (!todo.length || (rv && unchangedSinceSendBack(rv, r))) return null
                            return (
                              <button type="button" data-testid="row-next-step" className="mt-1 block max-w-[180px] text-left text-[10.5px] font-medium leading-snug text-amber-700 hover:underline"
                                onClick={(e) => { const cell = (e.currentTarget.closest('tr') as HTMLElement | null)?.querySelector<HTMLElement>('[data-needs-you]'); if (cell) jumpToNeedsYou(cell) }}>
                                Next: {todo.join(', ')} ›
                              </button>
                            )
                          })()}
                          {ci === sendCol && persona === field.enteredBy && rv && unchangedSinceSendBack(rv, r) && (
                            <div className="mt-1 text-[10.5px] font-medium text-amber-700" data-testid="change-to-resend">Update the {(rv.mustChangeOnResend ?? []).map((k) => (colOf(k) ? labelOf(colOf(k)!, r) : k)).join(' / ').toLowerCase()} to send it again</div>
                          )}
                        </td>
                      ))}
                      {showTrail && (
                        <td className="px-3 py-2 align-top" style={bands ? SEP : undefined}>
                          {!historyOpen ? <span className="text-slate-400">…</span> : trailOf(r).length > 0 ? (
                            // Latest change first, one line each (client, Dec 10: two lines); the rest and the changed cells behind "Show more".
                            <LatestFirst items={trailOf(r)} className="space-y-1 text-[11px] text-slate-600" testId="row-trail" hasDetail={(l) => typeof l !== 'string' && (!!l.changes?.length || !!l.text)} render={(l, _i, open) => (typeof l === 'string' ? l : <TrailEntry e={l} full={open} />)} />
                          ) : DASH}
                        </td>
                      )}
                      {canDeleteRows && !canAddRows && (
                        <td className="px-2 py-2 text-center">
                          <button type="button" onClick={() => setDeleted(onDeleteRow!(i) ?? null)} className="text-[var(--color-destructive)] hover:underline text-xs" title={`Delete this ${noun} (its count goes down by one)`} aria-label={`Delete ${noun} ${r._sl || i + 1}`}>✕</button>
                        </td>
                      )}
                      {canAddRows && (
                        <td className="px-2 py-2 text-center">
                          {canRemoveRow(r) && (
                            <button type="button" onClick={() => removeRow(i)} className="text-[var(--color-destructive)] hover:underline text-xs" title={`Remove ${noun}`} aria-label={`Remove ${noun}`}>✕</button>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })}
                {afterGroup && groupName && (
                  <tr className="bg-white">
                    <td colSpan={colSpan} className="px-3 py-3 border-t border-[var(--color-border)]">{afterGroup(groupName)}</td>
                  </tr>
                )}
              </Fragment>
            ))}
            {visibleItems.length === 0 && (
              <tr>
                <td colSpan={colSpan} className="px-4 py-8 text-center text-slate-400">No {noun}s to display for {persona}.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {deleted && (
        <div role="status" className="border-t border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">{deleted}</div>
      )}
      {(canAddRows || sendable.length > 1 || decidable.length > 1) && (
        <div className="flex items-center gap-3 border-t border-[var(--color-border)] px-3 py-2">
          {/* Client, Dec 9: a mandatory table with no row yet marks its "+ Add" as the next step (FieldDefinition.addOwed). */}
          {canAddRows && (
            <span className={field.addOwed && rows.length === 0 ? `${NEEDS_YOU_CLS} px-1.5 py-0.5` : ''} data-needs-you={(field.addOwed && rows.length === 0) || undefined} data-needs-you-label={field.addOwed && rows.length === 0 ? `Add ${noun}` : undefined}>
              <button type="button" onClick={addRow} className="text-xs font-medium text-[var(--color-primary)] hover:underline">+ Add {noun}</button>
            </span>
          )}
          {sendable.length > 1 && (
            // Every finished row shown here goes to the reviewer at once; rows not finished stay with the filler.
            <button type="button" onClick={() => onSendRow!(sendable)} className="ml-auto whitespace-nowrap rounded border border-[var(--color-primary)] bg-[var(--color-primary)] px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90" data-testid="send-all-rows" title={`Send every finished ${noun} below to ${sendTo}`}>
              Send all to {sendTo} ({sendable.length})
            </button>
          )}
          {decidable.length > 1 && (
            // Every decided row shown here goes to the vendor at once; undecided rows stay with the reviewer.
            <button type="button" onClick={() => onSendDecisions!(decidable)} className="ml-auto whitespace-nowrap rounded border border-[var(--color-primary)] bg-[var(--color-primary)] px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90" data-testid="send-all-decisions" title={`Send every decided ${noun} below to ${decisionsTo}`}>
              Send all to {decisionsTo} ({decidable.length})
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** One history entry: date and time, who, what (with the comment), and the cells that changed (`full`; else one line). */
function TrailEntry({ e, full = true }: { e: RowLogEntry; full?: boolean }) {
  const when = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(e.at) ? `${showDate(e.at.slice(0, 10))}, ${new Date(e.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : e.at
  if (!full) {
    const line = `${when} · ${e.by} · ${e.action}${e.text ? ` – “${e.text}”` : ''}`
    return (
      <div className="max-w-[220px] truncate" title={line}>
        <span className="text-slate-400">{when}</span> · <span className="font-semibold text-slate-700">{e.by}</span> · {e.action}{e.text && <span> – “{e.text}”</span>}
      </div>
    )
  }
  return (
    <div>
      <span className="text-slate-400">{when}</span> · <span className="font-semibold text-slate-700">{e.by}</span> · {e.action}
      {e.text && <span> – “{e.text}”</span>}
      {e.changes?.map((c, i) => (
        <div key={i} className="pl-2 text-slate-500">{c.column}: <span className="line-through">{c.from}</span> → {c.to}</div>
      ))}
    </div>
  )
}
