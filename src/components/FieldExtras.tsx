import { columnVisible } from '../engine/rowReview'
/** Extra read-only pieces used by FieldRenderer: a table row's history and the side-by-side comparison field. */
import { cellText, showDate } from './showDate'
import { LatestFirst } from './LatestFirst'
import type { FieldRendererProps } from './FieldRenderer'
import type { ConditionNode, FieldDefinition } from '../domain'
import type { RowRule } from '../engine/rowReview'
import { earlierRowOpen } from '../engine/rules'
import type { ReactNode } from 'react'
import { createContext, useContext } from 'react'

/** Who is looking, and how others' names show to them (ActivityDefinition.outsideView: the vendor sees "MSIL"). */
export const OutsideViewContext = createContext<{ viewer?: string; othersAs?: string }>({})

/** Same look as FieldRenderer's field label wrapper. */
function FieldWrapper({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <label className="text-xs font-medium text-[var(--color-muted)] uppercase tracking-wide">{label}</label>
      <div>{children}</div>
    </div>
  )
}

/** A row's history (FieldDefinition.logRows): who changed which cells, when. */
export function RowLog({ row }: { row: Record<string, any> }) {
  const { viewer, othersAs } = useContext(OutsideViewContext)
  const log: { at: string; by: string; cells: string[] }[] = (Array.isArray(row?._log) ? row._log : []).map((l: { at: string; by: string; cells: string[] }) => (othersAs && l.by !== viewer ? { ...l, by: othersAs } : l))
  if (!log.length) return <span className="text-[var(--color-muted)]">—</span>
  return (
    // Client, Dec 16: one short line per change (a long list of cells made the whole row hundreds of pixels tall); the
    // cells changed are in the tooltip.
    <LatestFirst items={log} className="space-y-0.5 whitespace-nowrap text-[10px] text-[var(--color-muted)]" render={(l) => (
      <span title={l.cells.join(', ')}>{l.at.slice(0, 10)} · <strong>{l.by}</strong>: {l.cells.length > 2 ? `${l.cells.length} cells` : l.cells.join(', ')}</span>
    )} />
  )
}

/** Read-only side-by-side comparison (FieldDefinition.compare): mismatching rows highlighted, match % below. */
export function ComparisonView({ field, allValues }: FieldRendererProps) {
  const cfg = field.compare
  if (!cfg) return <></>
  const all = allValues ?? {}
  // "table.column" reads the table's latest row.
  const v = new Proxy(all, { get: (o, k: string) => (k in o || !k.includes('.') ? o[k] : (Array.isArray(o[k.split('.')[0]]) ? o[k.split('.')[0]].at(-1)?.[k.split('.')[1]] : undefined)) }) as Record<string, any>
  const blank = (x: unknown) => x === undefined || x === null || x === ''
  const show = (x: unknown) => (blank(x) ? '—' : String(x))
  const same = (a: unknown, b: unknown) => {
    if (blank(a) || blank(b)) return false
    const na = Number(a)
    const nb = Number(b)
    return Number.isFinite(na) && Number.isFinite(nb) ? na === nb : String(a).trim().toLowerCase() === String(b).trim().toLowerCase()
  }
  const rows = cfg.pairs.filter((p) => !(blank(v[p.left]) && blank(v[p.right])))
  const matches = rows.filter((p) => same(v[p.left], v[p.right])).length
  return (
    <FieldWrapper label={field.label}>
      <div className="overflow-x-auto rounded border border-[var(--color-border)]" data-testid={`compare-${field.key}`}>
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[var(--color-surface)] text-[var(--color-muted)]">
              <th className="px-2 py-1 text-left font-medium"> </th>
              <th className="px-2 py-1 text-left font-medium">{cfg.leftLabel}</th>
              <th className="px-2 py-1 text-left font-medium">{cfg.rightLabel}</th>
              <th className="px-2 py-1 text-left font-medium">Match</th>
            </tr>
          </thead>
          <tbody>
            {/* A row neither side filled (e.g. capacity rows on a Quality NG) is left out: only what applies is shown. */}
            {cfg.pairs.filter((p) => !(blank(v[p.left]) && blank(v[p.right]))).map((p) => {
              const a = v[p.left]
              const b = v[p.right]
              const compared = true
              const ok = same(a, b)
              return (
                <tr key={p.label} className={`border-t border-[var(--color-border)] ${compared && !ok ? 'bg-[#fef2f2]' : ''}`}>
                  <td className="px-2 py-1 font-medium">{p.label}</td>
                  <td className="px-2 py-1">{show(a)}</td>
                  <td className="px-2 py-1">{show(b)}</td>
                  <td className={`px-2 py-1 font-semibold ${!compared ? 'text-[var(--color-muted)]' : ok ? 'text-[#047857]' : 'text-[#b91c1c]'}`}>{!compared ? '—' : ok ? 'Match' : 'Mismatch'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-xs text-[var(--color-muted)]">
        {rows.length ? <>{matches} of {rows.length} match · <strong className="text-[var(--color-text)]">{Math.round((matches / rows.length) * 100)}%</strong></> : 'Nothing to compare yet.'}
      </p>
    </FieldWrapper>
  )
}


type Col = NonNullable<FieldDefinition['columns']>[number]
interface FormRowsProps {
  /** The person viewing: columns they may not see (e.g. System-only helpers) are left out. */
  persona?: string
  field: FieldDefinition
  rows: Record<string, any>[]
  /** Row rule evaluator (column showRule / requiredRule); absent = every column shows. */
  rowRule?: RowRule
  /** Editable cells; absent = read-only. */
  colEditable?: (c: Col) => boolean
  /** A cell its role already submitted (FieldDefinition.lockSubmittedCells): read-only. */
  cellSubmitted?: (c: Col, r: Record<string, any>, i: number) => boolean
  setCell?: (i: number, key: string, v: any) => void
  removeRow?: (i: number) => void
  /** Only this row (by index), e.g. one round inside its card: no "PPVT 2" heading of its own. */
  onlyRow?: number
}
/** Rows before the latest are read-only history (FieldDefinition.lockEarlierRows). */
/** lockEarlierRows, unless the row is still open (FieldDefinition.earlierRowsOpenUntilDone, e.g. its actual date not in yet). */
const rowLocked = (field: FieldDefinition, i: number, n: number, row?: Record<string, any>, rule?: (c: ConditionNode, r: Record<string, any>) => boolean) =>
  !!field.lockEarlierRows && i < n - 1 && !earlierRowOpen(field, row, rule)

/**
 * A table in the 'form' layout (FieldDefinition.layout): every row is a card of labelled fields, and only the columns
 * that apply to that row are shown (a column whose row rule does not hold is left out, not shown as "—"). Calculated
 * (System) columns read as values. Same aria-labels as the grid, so either layout is filled the same way.
 */
export const CHIP_TONES: Record<string, string> = {
  neutral: 'bg-slate-100 text-slate-700',
  accent: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
  success: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  warning: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  danger: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
}
/** Marks a cell or field waiting for the person viewing (client, Dec 8: shows where the next input goes). */
export const NEEDS_YOU_CLS = 'rounded-lg bg-amber-50/80 ring-1 ring-amber-300 shadow-[0_0_0_3px_rgba(251,191,36,0.18)]'
export function FormRows({ field, rows, rowRule, colEditable, cellSubmitted, setCell, removeRow, onlyRow, persona }: FormRowsProps) {
  const cols = field.columns ?? []
  const noun = field.rowNoun ? field.rowNoun[0].toUpperCase() + field.rowNoun.slice(1) : 'Row'
  const many = onlyRow === undefined && (field.maxRows !== 1 || rows.length > 1)
  const inputCls = 'w-full rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-sm disabled:bg-[var(--color-surface)] disabled:text-[var(--color-text)]'
  if (rows.length === 0) return <p className="text-xs text-[var(--color-muted)]">Nothing entered yet.</p>
  return (
    <div className="space-y-3">
      {rows.map((r, i) => {
        if (onlyRow !== undefined && i !== onlyRow) return null
        // Same column rules as the grid: the role's own columns only (visibleTo / hidden from vendor), and the row's show rule.
        const shown = cols.filter((c) => (persona === undefined ? !(c.showRule && rowRule && !rowRule(c.showRule, r)) : columnVisible(field, c, r, persona, rowRule)))
        const log: unknown[] = Array.isArray(r?._log) ? r._log : []
        return (
          <div key={i} className="rounded-xl border border-[var(--color-border)] bg-white p-3">
            {(many || removeRow) && (
              <div className="mb-2 flex items-center justify-between">
                {many && <span className="text-xs font-semibold text-[var(--color-text)]">{noun} {r._sl ?? i + 1}</span>}
                {removeRow && <button type="button" onClick={() => removeRow(i)} className="text-xs text-[var(--color-destructive)] hover:underline" aria-label="Remove row">Remove</button>}
              </div>
            )}
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              {/* Columns shown inside another column's cell (TableColumn.shareCellWith), e.g. "Revise date" beside "Mark closed". */}
              {cols.filter((c) => !c.shareCellWith && (shown.includes(c) || cols.some((x) => x.shareCellWith === c.key && shown.includes(x)))).map((host) => {
                const sharers = cols.filter((x) => x.shareCellWith === host.key && shown.includes(x))
                const parts = [...(shown.includes(host) ? [host] : []), ...sharers].map((c) => {
                  const label = `${field.label} · ${c.label} ${i + 1}`
                  const owner = c.enteredBy ?? field.enteredBy
                  const system = owner === 'System' || !!c.calc
                  // A cell's row lock (TableColumn.lockRule, e.g. the earlier dates are not in yet) keeps it read-only.
                  const cellLocked = !!c.lockRule && !!rowRule?.(c.lockRule, r)
                  const editable = !system && !!colEditable?.(c) && !!setCell && !(rowLocked(field, i, rows.length, r, rowRule) && !c.openInEarlierRows) && !cellLocked && !cellSubmitted?.(c, r, i)
                  const required = c.required || (c.requiredRule && rowRule?.(c.requiredRule, r))
                  const v = r[c.key]
                  const lockNote = cellLocked && !system && !!colEditable?.(c) && (v === undefined || v === null || v === '') ? c.lockMessage : undefined
                  const needsYou = editable && !!required && (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0))
                  // A one-choice action owed (e.g. Mark closed), as in the grids: marked unless it is optional (TableColumn.optionalAction).
                  const owedChoice = editable && c.type === 'dropdown' && c.options?.length === 1 && !c.optionalAction && (v === undefined || v === null || v === '')
                  // TableColumn.needsYouWhen: filled but theirs to change (e.g. a plan MSIL sent back).
                  const toChange = editable && !!c.needsYouWhen && !!rowRule?.(c.needsYouWhen, r)
                  return { c, label, editable, required, needsYou: needsYou || owedChoice || toChange, el: (
                    c.chipTones && !(v === undefined || v === null || v === '') ? (
                        // A status as a coloured chip (TableColumn.chipTones), e.g. "Awaiting MSIL review".
                        <span className={`inline-block rounded-md px-2.5 py-1 text-[13px] font-semibold ${CHIP_TONES[c.chipTones[String(v)] ?? 'neutral']}`} aria-label={label} data-testid="action-step">{String(v)}</span>
                      ) : system || !editable ? (
                        <div className={`min-h-[34px] rounded-lg px-2.5 py-1.5 text-sm ${system ? 'bg-[var(--color-surface)] font-medium' : 'bg-[var(--color-surface)]'} text-[var(--color-text)]`} aria-label={label}>
                          {lockNote ? <span className="text-[11px] italic text-amber-700" data-testid="cell-lock-note">{lockNote}</span> : v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0) ? <span className={c.emptyText ? 'text-[12px] italic text-[var(--color-muted)]' : 'text-[var(--color-muted)]'}>{c.emptyText ?? '—'}</span> : c.type === 'date' ? showDate(v) : c.readLabels?.[String(v)] ?? cellText(v)}
                        </div>
                      ) : c.type === 'multiSelect' ? (
                        <MultiSelectCell value={v} options={c.options ?? []} label={label} onChange={(x) => setCell!(i, c.key, x)} />
                      ) : c.type === 'dropdown' && c.options?.length === 1 ? (
                        // A single choice (e.g. "Closed", "Revise date") is one button; pressed again before it is submitted, it is undone.
                        <button type="button" aria-label={label} aria-pressed={v === c.options[0]} data-testid="single-choice" onClick={() => setCell!(i, c.key, v === c.options![0] ? '' : c.options![0])}
                          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${v === c.options[0] ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-emerald-700 hover:border-emerald-500'}`}>
                          {v === c.options[0] ? `✓ ${c.optionLabels?.[c.options[0]] ?? c.options[0]}` : c.optionLabels?.[c.options[0]] ?? `Mark ${c.options[0].toLowerCase()}`}
                        </button>
                      ) : c.type === 'dropdown' && c.choiceButtons ? (
                        // Client, Dec 10: a decision as buttons (first option green, the others red), pressed again to undo.
                        <div role="group" aria-label={label} className="flex flex-wrap gap-1.5" data-testid="choice-buttons">
                          {(c.options ?? []).map((o, k) => (
                            <button key={o} type="button" aria-label={`${label}: ${c.optionLabels?.[o] ?? o}`} aria-pressed={v === o} onClick={() => setCell!(i, c.key, v === o ? '' : o)}
                              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${v === o ? (k === 0 ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-red-600 bg-red-600 text-white') : k === 0 ? 'border-slate-300 bg-white text-emerald-700 hover:border-emerald-500' : 'border-slate-300 bg-white text-red-700 hover:border-red-500'}`}>
                              {c.optionLabels?.[o] ?? o}
                            </button>
                          ))}
                        </div>
                      ) : c.type === 'dropdown' ? (
                        <select value={v ?? ''} aria-label={label} onChange={(e) => setCell!(i, c.key, e.target.value)} className={inputCls}>
                          <option value="">Select…</option>
                          {(c.options ?? []).map((o) => <option key={o} value={o}>{c.optionLabels?.[o] ?? o}</option>)}
                        </select>
                      ) : c.type === 'file' ? (
                        <FileCell value={v} label={label} editable onPick={(n) => setCell!(i, c.key, n)} />
                      ) : c.type === 'longText' ? (
                        <textarea value={v ?? ''} aria-label={label} rows={2} onChange={(e) => setCell!(i, c.key, e.target.value)} className={inputCls} />
                      ) : (
                        <input type={c.type === 'number' ? 'number' : c.type === 'date' ? 'date' : 'text'} value={v ?? ''} aria-label={label} onChange={(e) => setCell!(i, c.key, e.target.value)} className={inputCls} />
                      )
                  ) }
                })
                const c = host
                const needsYou = parts.some((x) => x.needsYou)
                const required = parts.some((x) => x.required && x.editable)
                const anyChoiceSet = sharers.some((x) => { const v = r[x.key]; return !(v === undefined || v === null || v === '') })
                return (
                  <div key={c.key} className={`${c.type === 'longText' && !c.halfWidth ? 'sm:col-span-2' : ''} ${c.startRow ? 'sm:col-start-1' : ''} ${needsYou && !anyChoiceSet ? `${NEEDS_YOU_CLS} p-1.5` : ''}`} data-needs-you={(needsYou && !anyChoiceSet) || undefined} data-needs-you-label={needsYou && !anyChoiceSet ? `${field.label} · ${c.label}` : undefined}>
                    <div className="mb-1 flex flex-wrap items-center gap-1 text-xs font-medium text-[var(--color-muted)]">
                      <span>{c.label}{required ? <span className="text-rose-600"> *</span> : null}</span>
                      {/* Why the cell is asked (TableColumn.tags), e.g. "Timeline revised" / "Timeline passed". */}
                      {(c.tags ?? []).filter((tg) => rowRule?.(tg.when, r)).map((tg) => (
                        <span key={tg.label} data-testid="cell-tags" className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${tg.tone === 'danger' ? 'bg-rose-50 text-rose-700' : tg.tone === 'warning' ? 'bg-amber-50 text-amber-800' : tg.tone === 'accent' ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-700'}`}>{tg.label}</span>
                      ))}
                    </div>
                    {parts.length === 1 ? parts[0].el : <div className="flex flex-wrap items-center gap-2">{parts.map((x) => <div key={x.c.key}>{x.el}</div>)}</div>}
                  </div>
                )
              })}
            </div>
            {field.logRows && log.length > 0 && (
              <details className="mt-2 text-xs">
                <summary className="cursor-pointer text-[var(--color-muted)]">History ({log.length})</summary>
                <div className="mt-1"><RowLog row={r} /></div>
              </details>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** A file cell: the attached file's name; the owner picks a file (the name is kept on the row). */
export function FileCell({ value, label, editable, onPick }: { value: unknown; label: string; editable: boolean; onPick?: (name: string) => void }) {
  const name = typeof value === 'string' ? value : ''
  if (!editable) return <span className="text-xs text-[var(--color-text)]" aria-label={label}>{name || '—'}</span>
  return (
    <label className="flex cursor-pointer items-center gap-1.5 rounded border border-[var(--color-border)] bg-white px-1.5 py-1 text-xs hover:bg-[var(--color-surface)]">
      <input type="file" className="sr-only" aria-label={label} onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick?.(f.name) }} />
      <span className={name ? 'text-[var(--color-text)]' : 'text-[var(--color-muted)]'}>{name || 'Attach file'}</span>
    </label>
  )
}

/**
 * Header of a plain table: one row of column labels, or — when columns carry a `group` — two rows, where adjacent
 * columns of the same group share a group header above their own labels (e.g. "Agreed at PP": Total, Implemented …).
 */
export function TableHead({ cols, history, action }: { cols: Col[]; history?: boolean; action?: boolean }) {
  const th = 'px-2 py-1 text-left font-medium text-[var(--color-muted)]'
  const grouped = cols.some((c) => c.group)
  if (!grouped) {
    return (
      <thead>
        <tr className="bg-[var(--color-surface)]">
          <th className={`${th} w-12`}>Sl.</th>
          {cols.map((c) => <th key={c.key} className={`${th} max-md:min-w-[128px]`}>{c.label}</th>)}
          {history && <th className={th}>History</th>}
          {action && <th className="w-8" />}
        </tr>
      </thead>
    )
  }
  const runs: { group?: string; cols: Col[] }[] = []
  for (const c of cols) {
    const last = runs[runs.length - 1]
    if (last && c.group && last.group === c.group) last.cols.push(c)
    else runs.push({ group: c.group, cols: [c] })
  }
  return (
    <thead>
      <tr className="bg-[var(--color-surface)]">
        <th rowSpan={2} className={`${th} w-12 align-bottom`}>Sl.</th>
        {runs.map((r, i) =>
          r.group ? (
            <th key={i} colSpan={r.cols.length} className={`${th} border-b border-l border-[var(--color-border)] text-center font-semibold text-[var(--color-text)]`}>{r.group}</th>
          ) : (
            <th key={i} rowSpan={2} className={`${th} align-bottom max-md:min-w-[128px]`}>{r.cols[0].label}</th>
          )
        )}
        {history && <th rowSpan={2} className={`${th} align-bottom`}>History</th>}
        {action && <th rowSpan={2} className="w-8" />}
      </tr>
      <tr className="bg-[var(--color-surface)]">
        {runs.filter((r) => r.group).flatMap((r) => r.cols.map((c, j) => <th key={c.key} className={`${th} ${j === 0 ? 'border-l border-[var(--color-border)]' : ''} max-md:min-w-[96px]`}>{c.label}</th>))}
      </tr>
    </thead>
  )
}

/** The red "!" beside a cell whose column warning holds on this row (TableColumn.warn). */
export function CellWarn({ message }: { message: string }) {
  return (
    <span role="img" aria-label={message} title={message} className="ml-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--color-destructive)] text-[10px] font-bold text-white">!</span>
  )
}

/** A multi-select table cell: a compact button listing the picks; opens a check list of the column's options. */
export function MultiSelectCell({ value, options, onChange, label, disabled, compact }: { value: unknown; options: string[]; onChange: (v: string[]) => void; label: string; disabled?: boolean; compact?: boolean }) {
  const picked: string[] = Array.isArray(value) ? value.map(String) : value === undefined || value === null || value === '' ? [] : [String(value)]
  const toggle = (o: string) => onChange(picked.includes(o) ? picked.filter((x) => x !== o) : options.filter((x) => x === o || picked.includes(x)))
  return (
    <details className={`relative ${disabled ? 'pointer-events-none opacity-70' : ''}`} data-multiselect-cell>
      <summary aria-label={label} className={`flex cursor-pointer list-none items-center justify-between gap-1 rounded border border-[var(--color-border)] bg-white ${compact ? 'px-1.5 py-1 text-xs' : 'px-2.5 py-1.5 text-sm'} [&::-webkit-details-marker]:hidden`}>
        <span className={`min-w-0 truncate ${picked.length ? 'text-[var(--color-text)]' : 'text-[var(--color-muted)]'}`}>{picked.length ? picked.join(', ') : 'Select…'}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="flex-none"><path d="M2 3.5 5 6.5 8 3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </summary>
      <div className="absolute left-0 z-30 mt-1 max-h-56 min-w-full overflow-auto rounded-lg border border-[var(--color-border)] bg-white p-1 text-xs shadow-lg" role="listbox" aria-multiselectable="true">
        {options.length === 0 ? <div className="px-2 py-1 text-[var(--color-muted)]">No options</div> : options.map((o) => (
          <label key={o} className="flex cursor-pointer items-center gap-2 whitespace-nowrap rounded px-2 py-1 hover:bg-[var(--color-surface)]">
            <input type="checkbox" checked={picked.includes(o)} onChange={() => toggle(o)} />
            <span>{o}</span>
          </label>
        ))}
      </div>
    </details>
  )
}
