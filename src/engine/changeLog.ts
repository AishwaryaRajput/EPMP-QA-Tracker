/**
 * The History tab's line items: what one save changed, compared field by field and row by row with the stored values.
 * Only what people enter is listed (calculated fields and columns, system-filled cells and reserved `_` keys are not).
 * Everything comes from the activity's configuration (fields, columns, row review stages), so it works on every screen.
 * Pure functions, no store access.
 */
import type { ActivityDefinition, FieldDefinition, HistoryChange, HistoryLog, TableColumn } from '../domain'
import { rowStage, stageColumnKeys } from './rowReview'

type Row = Record<string, any>

const NOT_ENTERED: string[] = ['derived', 'pivotSummary', 'comparison', 'button']

/** Fields a person fills (and so can change). */
function enteredField(f: FieldDefinition): boolean {
  return !f.calc && f.source !== 'calculated' && !f.dataOnly && f.enteredBy !== 'System' && !NOT_ENTERED.includes(f.type)
}
function enteredColumn(c: TableColumn): boolean {
  return !c.calc && c.enteredBy !== 'System'
}

/** A value as one short line of text ('' = blank). */
export function showValue(v: unknown): string {
  if (v === undefined || v === null) return ''
  if (Array.isArray(v)) return v.map(showValue).filter(Boolean).join(', ')
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (typeof v === 'object') return Object.entries(v as Row).filter(([k]) => !k.startsWith('_')).map(([, x]) => showValue(x)).filter(Boolean).join(' · ')
  return String(v).trim()
}

/** A label without its help text in brackets ("Disagreed points (one row per point)" → "Disagreed points"). */
const short = (s: string) => s.replace(/\s*\([^)]*\)\s*$/, '').trim() || s
const colLabel = (c: TableColumn) => (c.group ? `${c.group} · ${c.label}` : c.label)

/** What a row says, in a few words (its first entered cells). */
function rowSummary(f: FieldDefinition, r: Row): string {
  return (f.columns ?? []).filter(enteredColumn).map((c) => showValue(r?.[c.key])).filter(Boolean).slice(0, 3).join(' · ')
}

/** How a row is named in History: its serial number / first text cell, else "<noun> n". */
function rowName(f: FieldDefinition, r: Row, i: number): string {
  const first = (f.columns ?? [])[0]
  const v = first && (first.type === 'text' || first.type === 'dropdown') ? showValue(r?.[first.key]) : ''
  const sl = r?._sl ? String(r._sl) : ''
  const noun = f.rowNoun ? f.rowNoun.charAt(0).toUpperCase() + f.rowNoun.slice(1) : 'Row'
  const named = v && v.length <= 40 ? v : ''
  if (sl && named) return `${sl} ${named}`
  return sl || named || `${noun} ${i + 1}`
}

const cellsKey = (f: FieldDefinition, r: Row) => JSON.stringify((f.columns ?? []).filter(enteredColumn).map((c) => r?.[c.key] ?? ''))

/** Pairs the stored rows with the saved ones: removed rows are found by their content, new rows are at the end. */
function alignRows(f: FieldDefinition, before: Row[], after: Row[]): { pairs: [number, number][]; deleted: number[]; added: number[] } {
  const pairs: [number, number][] = []
  const deleted: number[] = []
  let i = 0
  let j = 0
  let extra = before.length - after.length
  while (i < before.length && j < after.length) {
    if (extra > 0 && cellsKey(f, before[i]) !== cellsKey(f, after[j])) {
      // A row was removed here when a later stored row matches this saved row.
      let k = 1
      while (k <= extra && i + k < before.length && cellsKey(f, before[i + k]) !== cellsKey(f, after[j])) k++
      if (k <= extra && i + k < before.length) {
        for (let d = 0; d < k; d++) deleted.push(i + d)
        i += k
        extra -= k
        continue
      }
    }
    pairs.push([i, j])
    i++
    j++
  }
  while (i < before.length) deleted.push(i++)
  const added: number[] = []
  while (j < after.length) added.push(j++)
  return { pairs, deleted, added }
}

/** Columns a reviewer decides in (row review stages, the recorded decision). */
function decisionKeys(f: FieldDefinition): Set<string> {
  const rv = f.rowReview
  if (!rv) return new Set()
  return new Set(rv.stages.flatMap((s) => [...stageColumnKeys(s), ...(s.recordTo ? [s.recordTo.column] : [])]).filter((k) => {
    const st = rv.stages.find((s) => s.commentColumn === k)
    return !st
  }))
}

/** The name an outside role (e.g. the Vendor) knows the reviewers by (RowReview.outsideView). */
const outsideName = (rv: NonNullable<FieldDefinition['rowReview']>, actor: string) => (rv.outsideView?.roles.includes(actor as never) ? rv.outsideView.reviewersAs : undefined)
const vendorSeesColumn = (c: TableColumn) => !c.hiddenFromVendor && (!c.visibleTo || c.visibleTo.includes('Vendor'))

/**
 * The line items of one save by `actor`: every entered field and table cell that changed, rows added and deleted, and
 * row decisions (accepted at a stage, sent back with the reason). The Vendor sees all of their own lines, and of other
 * people's only the rows sent back to them (with the cells on them the Vendor can see).
 */
export function diffEntry(def: Pick<ActivityDefinition, 'fields'>, before: Row | undefined, after: Row, actor: string): HistoryChange[] {
  const out: HistoryChange[] = []
  const own = actor === 'Vendor'
  for (const f of def.fields) {
    if (!enteredField(f) || f.hiddenFromForm) continue
    const a = after?.[f.key]
    const b = before?.[f.key]
    if (f.type === 'table') {
      const rowsA: Row[] = Array.isArray(a) ? a : []
      const rowsB: Row[] = Array.isArray(b) ? b : []
      if (JSON.stringify(rowsA) === JSON.stringify(rowsB)) continue
      const cols = (f.columns ?? []).filter(enteredColumn)
      const fl = short(f.label)
      const decided = decisionKeys(f)
      const rv = f.rowReview
      // Rows deleted with the ✕ are on record (<field>__deleted): those are the deleted ones; the rest is aligned by content.
      const logA: Row[] = Array.isArray(after?.[`${f.key}__deleted`]) ? after[`${f.key}__deleted`] : []
      const logB: Row[] = Array.isArray(before?.[`${f.key}__deleted`]) ? before![`${f.key}__deleted`] : []
      const gone: number[] = []
      for (const d of logA.slice(logB.length)) {
        const k = rowsB.findIndex((r, i) => !gone.includes(i) && cellsKey(f, r) === cellsKey(f, d))
        if (k >= 0) gone.push(k)
      }
      const keptB = rowsB.map((r, i) => ({ r, i })).filter((x) => !gone.includes(x.i))
      const al = alignRows(f, keptB.map((x) => x.r), rowsA)
      const pairs: [number, number][] = al.pairs.map(([i, j]) => [keptB[i].i, j])
      const deleted = [...gone, ...al.deleted.map((i) => keptB[i].i)].sort((x, y) => x - y)
      const added = al.added
      for (const i of deleted) {
        out.push({ label: `${fl} · ${rowName(f, rowsB[i], i)}`, op: 'deleted', from: rowSummary(f, rowsB[i]), kind: 'change', vendor: own })
      }
      for (const j of added) {
        const summary = rowSummary(f, rowsA[j])
        if (!summary) continue // an empty row the system started (logged as such)
        out.push({ label: `${fl} · ${rowName(f, rowsA[j], j)}`, op: 'added', to: summary, kind: 'change', vendor: own })
      }
      for (const [i, j] of pairs) {
        const rb = rowsB[i] ?? {}
        const ra = rowsA[j] ?? {}
        const name = `${fl} · ${rowName(f, ra, j)}`
        const noteNew = !!rv && !!ra._note && JSON.stringify(ra._note) !== JSON.stringify(rb._note ?? null)
        // Back with the Vendor after this save: the Vendor sees what the reviewer wrote on that row.
        const backWithVendor = !!rv && rowStage(ra, rv) < 0 && !!ra._note
        for (const c of cols) {
          const from = showValue(rb[c.key])
          const to = showValue(ra[c.key])
          if (from === to) continue
          const kind = decided.has(c.key) ? 'decision' : c.type === 'longText' ? 'comment' : 'change'
          const isNote = !!rv && rv.stages.some((s) => s.commentColumn === c.key)
          if (isNote && noteNew && to === showValue(ra._note.text)) continue // said once, on the "Sent back" line
          out.push({ label: `${name} · ${colLabel(c)}`, op: 'set', from, to, kind: isNote ? 'comment' : kind, vendor: own || (backWithVendor && (vendorSeesColumn(c) || isNote)) })
        }
        if (!rv) continue
        const noteA = ra._note ? JSON.stringify(ra._note) : ''
        const noteB = rb._note ? JSON.stringify(rb._note) : ''
        if (noteA && noteA !== noteB) {
          out.push({ label: name, op: 'set', to: `Sent back${ra._note.text ? `: ${ra._note.text}` : ''}`, kind: 'decision', vendor: rowStage(ra, rv) < 0 })
        } else if (ra._outcome && ra._outcome !== rb._outcome) {
          out.push({ label: name, op: 'set', to: String(ra._outcome), kind: 'decision', vendor: own })
        } else if (rowStage(rb, rv) < 0 && rowStage(ra, rv) === 0) {
          // Sent on its own (RowReview.sendEachRow), ahead of the rest of the form.
          out.push({ label: name, op: 'set', to: `Sent to ${outsideName(rv, actor) ?? rv.stages[0].role}`, kind: 'decision', vendor: own })
        } else if (rowStage(rb, rv) >= 0 && rowStage(ra, rv) > rowStage(rb, rv)) {
          out.push({ label: name, op: 'set', to: `Accepted by ${actor}`, kind: 'decision', vendor: own })
        }
      }
      continue
    }
    const from = showValue(b)
    const to = showValue(a)
    if (from === to) continue
    const kind = f.type === 'longText' || f.type === 'reasonRemark' ? 'comment' : 'change'
    out.push({ label: short(f.label), op: 'set', from, to, kind, vendor: own })
  }
  return out
}

/** Workflow actions sent to the Vendor (shown to them whoever took them). */
const TO_VENDOR = /sent back|send back|released to vendor|recalled from vendor/i

/** The History the persona may see: the Vendor gets their own actions and what was sent back to them, nothing internal. */
export function historyFor(history: HistoryLog[], persona: string): HistoryLog[] {
  if (persona !== 'Vendor') return history
  const out: HistoryLog[] = []
  for (const h of history) {
    const mine = h.persona === 'Vendor'
    const changes = (h.changes ?? []).filter((c) => mine || c.vendor)
    if (mine || TO_VENDOR.test(h.action)) out.push(h.changes ? { ...h, changes } : h)
    else if (changes.length > 0) out.push({ ...h, action: 'Sent back', changes })
  }
  return out
}

/**
 * A workflow action right after the same person's save (Save, then Submit / Approve / Send back) becomes one History
 * entry: the action, carrying what the save changed.
 */
export function foldSave(history: HistoryLog[], withinMs = 15000): HistoryLog[] {
  if (history.length < 2) return history
  const last = history[history.length - 1]
  const idx = history.length - 2
  const prev = history[idx]
  if (prev.action !== 'Saved' || prev.persona !== last.persona || last.changes) return history
  if (Math.abs(new Date(last.timestamp).getTime() - new Date(prev.timestamp).getTime()) > withinMs) return history
  return [...history.slice(0, idx), { ...last, actorName: last.actorName ?? prev.actorName, changes: prev.changes }]
}
