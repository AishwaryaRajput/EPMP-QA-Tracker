/**
 * Mock of the SAP tables integrated into EPMP (read-only). A real build replaces this with the SAP extract. The defect
 * report holds the client's sample notifications; for the prototype, each seeded part also gets a few of them under its
 * own part name, so the form's link has something to show.
 */
import type { PartRecord } from '../domain'
import { SAP_DEFECT_COLUMNS, SAP_DEFECT_SAMPLE } from './sapDefects'
import type { SapColumn } from './sapDefectTypes'

export type { SapColumn }
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
const shift = (iso: string, days: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - days); return d.toISOString().slice(0, 10) }

/** The columns and records of an SAP table, for the parts of the prototype. */
export function sapTable(table: 'defect-report', parts: PartRecord[]): { columns: SapColumn[]; rows: Record<string, string>[] } {
  void table
  const rows: Record<string, string>[] = [...SAP_DEFECT_SAMPLE]
  const names = new Set<string>()
  for (const p of parts) {
    const name = (p.partName ?? '').trim()
    if (!name || names.has(name.toUpperCase())) continue
    names.add(name.toUpperCase())
    const h = hash(name)
    const n = 2 + (h % 11) // 2 to 12 records: some parts show the latest 10 of more
    for (let k = 0; k < n; k++) {
      const s = SAP_DEFECT_SAMPLE[(h + k * 7) % SAP_DEFECT_SAMPLE.length]
      rows.push({ ...s, part_name: name.toUpperCase(), notification_number: `ZE20000${String(2000 + ((h + k) % 7000)).padStart(5, '0')}`, problem_date: shift(s.problem_date ?? '2026-04-01', 20 * k + (h % 15)), vendor_code: p.vendorCode ?? '', vendor_name: p.vendorName ?? '' })
    }
  }
  return { columns: SAP_DEFECT_COLUMNS, rows }
}
