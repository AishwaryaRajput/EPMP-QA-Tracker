/**
 * Part Intake (client, Dec 22): add columns from an Excel / CSV file — e.g. the engineering special-parts list. The rows
 * are matched to parts by part number; each chosen column becomes a Part Intake column (kept on the part), usable as a
 * filter or grouping in any dashboard. Uploading the same column again refreshes it.
 */
import { useMemo, useState } from 'react'
import { Modal } from '../../components'
import { useQAStore } from '../../store/qaStore'

const sel = 'w-full rounded-md border border-[var(--color-border)] bg-white px-2 py-1.5 text-sm'
const btn = 'rounded-md border border-[var(--color-border)] bg-white px-3 py-1.5 text-sm hover:bg-[var(--color-surface)]'
const primary = 'rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-40'

/** A column's key from its heading (same heading = same column, so a new upload refreshes it). */
export const columnKey = (label: string) => `x_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'column'}`

/** CSV text → rows of cells (quotes and commas inside quotes handled). */
export function parseCsv(text: string): string[][] {
  const out: string[][] = []
  let row: string[] = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') q = false; else cell += c; continue }
    if (c === '"') q = true
    else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); out.push(row) }
  return out.filter((r) => r.some((x) => x.trim()))
}

async function readFile(file: File): Promise<string[][]> {
  if (/\.csv$|\.txt$/i.test(file.name)) return parseCsv(await file.text())
  const { Workbook } = await import('exceljs')
  const wb = new Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const ws = wb.worksheets[0]
  const rows: string[][] = []
  ws?.eachRow({ includeEmpty: false }, (r) => {
    const cells: string[] = []
    r.eachCell({ includeEmpty: true }, (c, n) => {
      const v = c.value as any
      const t = v === null || v === undefined ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'object' ? String(v.text ?? v.result ?? v.richText?.map((x: any) => x.text).join('') ?? '') : String(v)
      cells[n - 1] = t.trim()
    })
    rows.push(Array.from(cells, (x) => x ?? ''))
  })
  return rows.filter((r) => r.some((x) => x))
}

export function ExcelColumnsDialog({ onClose }: { onClose: () => void }) {
  const parts = useQAStore((s) => s.parts)
  const existing = useQAStore((s) => s.intakeColumns) ?? []
  const importCols = useQAStore((s) => s.importIntakeColumns)
  const removeCol = useQAStore((s) => s.removeIntakeColumn)
  const [file, setFile] = useState<{ name: string; rows: string[][] } | null>(null)
  const [err, setErr] = useState('')
  const [partCol, setPartCol] = useState(0)
  const [chosen, setChosen] = useState<number[]>([])
  const [done, setDone] = useState('')
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null)
  const head = file?.rows[0] ?? []
  const body = file?.rows.slice(1) ?? []
  const known = useMemo(() => new Set(parts.map((p) => p.partNo.toUpperCase())), [parts])
  const nos = body.map((r) => (r[partCol] ?? '').trim().toUpperCase()).filter(Boolean)
  const matched = nos.filter((n) => known.has(n))
  const missing = [...new Set(nos.filter((n) => !known.has(n)))]

  const pick = async (f: File | undefined) => {
    setErr(''); setDone('')
    if (!f) return
    try {
      const rows = await readFile(f)
      if (rows.length < 2) { setErr('The file has no rows under its headings.'); return }
      const h = rows[0]
      const pc = Math.max(0, h.findIndex((x) => /part\s*(no|number|#)/i.test(x)))
      setFile({ name: f.name, rows }); setPartCol(pc); setChosen(h.map((_, i) => i).filter((i) => i !== pc && h[i]))
    } catch { setErr('Could not read this file. Use an .xlsx or .csv file with headings in the first row.') }
  }
  const doImport = () => {
    if (!file) return
    const byNo = new Map(parts.map((p) => [p.partNo.toUpperCase(), p.partNo]))
    const cols = chosen.map((i) => ({ key: columnKey(head[i]), label: head[i] }))
    const values: Record<string, Record<string, string>> = {}
    for (const r of body) {
      const no = byNo.get((r[partCol] ?? '').trim().toUpperCase())
      if (!no) continue
      values[no] = { ...(values[no] ?? {}), ...Object.fromEntries(chosen.map((i) => [columnKey(head[i]), (r[i] ?? '').trim()])) }
    }
    const n = importCols(cols, values, file.name)
    setDone(`Added ${cols.length} column${cols.length === 1 ? '' : 's'} to ${n} part${n === 1 ? '' : 's'}.`)
    setFile(null)
  }

  return (
    <Modal open onClose={onClose} title="Add columns from Excel" size="lg" footer={<div className="flex w-full justify-end gap-2"><button type="button" className={btn} onClick={onClose}>Close</button>{file && <button type="button" className={primary} disabled={!chosen.length || !matched.length} onClick={doImport} data-import-columns>Add {chosen.length} column{chosen.length === 1 ? '' : 's'}</button>}</div>}>
      <div className="space-y-4 text-sm" data-excel-columns>
        <p className="text-[var(--color-muted)]">For data that is not entered in the tracker, e.g. the engineering special-parts list. Each row is matched to a part by its part number; the columns you pick appear in Part Intake and can be used in any dashboard (filters, grouping). Uploading a column with the same heading again refreshes it.</p>
        <label className="block"><span className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">File (.xlsx or .csv, headings in the first row)</span>
          <input type="file" accept=".xlsx,.csv,.txt" onChange={(e) => pick(e.target.files?.[0])} aria-label="Excel or CSV file" /></label>
        {err && <p className="text-red-600">{err}</p>}
        {done && <p className="rounded-md bg-emerald-50 px-3 py-2 text-emerald-800" role="status">{done}</p>}
        {file && (
          <>
            <label className="block"><span className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">Which column has the part number?</span>
              <select className={sel} value={partCol} onChange={(e) => { const v = Number(e.target.value); setPartCol(v); setChosen((c) => c.filter((x) => x !== v)) }} aria-label="Part number column">
                {head.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
              </select></label>
            <p className={matched.length ? 'text-emerald-700' : 'text-red-600'}>{matched.length} of {nos.length} rows match a part{missing.length ? `; not found: ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? ` and ${missing.length - 8} more` : ''}` : ''}.</p>
            <div><span className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">Columns to add</span>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1">{head.map((h, i) => i === partCol || !h ? null : (
                <label key={i} className="flex items-center gap-1.5"><input type="checkbox" checked={chosen.includes(i)} onChange={(e) => setChosen((c) => (e.target.checked ? [...c, i] : c.filter((x) => x !== i)))} />{h}
                  {existing.some((x) => x.key === columnKey(h)) && <span className="text-xs text-amber-700">(refreshes the existing column)</span>}</label>
              ))}</div></div>
          </>
        )}
        {existing.length > 0 && (
          <div><span className="mb-1 block text-xs font-semibold text-[var(--color-muted)]">Columns added from files</span>
            <ul className="divide-y divide-[var(--color-border)] rounded-md border border-[var(--color-border)]">{existing.map((c) => (
              <li key={c.key} className="flex items-center gap-2 px-3 py-1.5">
                <span className="flex-1">{c.label} <span className="text-xs text-[var(--color-muted)]">· {c.fileName} · {c.addedAt.slice(0, 10)}</span></span>
                {confirmRemove === c.key
                  ? <span className="flex items-center gap-1">Remove it from every part?<button type="button" className="rounded-md bg-red-600 px-2 py-0.5 text-white" onClick={() => { removeCol(c.key); setConfirmRemove(null) }}>Remove</button><button type="button" className={btn} onClick={() => setConfirmRemove(null)}>No</button></span>
                  : <button type="button" className="text-red-600 hover:underline" onClick={() => setConfirmRemove(c.key)}>Remove</button>}
              </li>
            ))}</ul></div>
        )}
      </div>
    </Modal>
  )
}
