import { Icon as FbIcon } from '../../components/Icon'
import { useEffect, useRef, useState } from 'react'
import { SEARCH_FROM, matchesSearch } from '../ColumnFilter'

interface Props {
  label: string
  options: { value: string; label?: string }[]
  selected: string[]
  onChange: (next: string[]) => void
}

/** Filter dropdown that lets several values be ticked at once. Nothing ticked = no filter. Long lists can be searched. */
export function MultiSelect({ label, options, selected, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  useEffect(() => { if (!open) setQ('') }, [open])
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  const toggle = (v: string) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v])
  const searchable = options.length >= SEARCH_FROM
  const shown = q.trim() ? options.filter((o) => matchesSearch(o.label ?? o.value, q)) : options
  // Select all / deselect all: ticks every value shown (the search's matches), or clears them (cleared = no filter).
  const values = shown.map((o) => o.value)
  const allOn = values.length > 0 && values.every((v) => selected.includes(v))
  const someOn = !allOn && values.some((v) => selected.includes(v))
  const allRef = useRef<HTMLInputElement>(null)
  useEffect(() => { if (allRef.current) allRef.current.indeterminate = someOn }, [someOn, open])
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex h-9 min-w-[130px] items-center justify-between gap-2 rounded-lg border px-3 text-[10.5px] ${
          selected.length ? 'border-[var(--color-accent)] bg-[#eef4ff] text-[var(--color-accent)]' : 'border-[var(--color-border)] bg-[#f9fafb] text-[#344054]'
        }`}
      >
        <span className="truncate">
          {label}
          {selected.length > 0 && <strong> · {selected.length}</strong>}
        </span>
        <FbIcon name="chevron-down" size={14} />
      </button>
      {open && (
        <div role="listbox" aria-multiselectable="true" className="absolute z-30 mt-1 max-h-72 min-w-[220px] overflow-auto rounded-lg border border-[var(--color-border)] bg-white p-1.5 shadow-lg">
          {searchable && (
            <div className="sticky -top-1.5 z-10 -mx-1.5 -mt-1.5 mb-1 border-b border-[var(--color-border)] bg-white p-1.5">
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder={`Search ${label}…`} aria-label={`Search ${label}`}
                className="h-7 w-full rounded border border-[var(--color-border)] px-2 text-[10.5px] focus:border-[var(--color-accent)] focus:outline-none" />
            </div>
          )}
          {options.length === 0 && <div className="px-2 py-1.5 text-[10.5px] text-[var(--color-muted)]">No values</div>}
          {options.length > 0 && shown.length === 0 && <div className="px-2 py-1.5 text-[10.5px] text-[var(--color-muted)]">No match for “{q}”</div>}
          {shown.length > 1 && (
            <label className="mb-1 flex cursor-pointer items-center gap-2 rounded border-b border-[var(--color-border)] px-2 py-1 pb-1.5 text-[10.5px] font-semibold text-[#344054] hover:bg-[var(--color-surface)]">
              <input ref={allRef} type="checkbox" checked={allOn} aria-label={allOn ? `Deselect all ${label}` : `Select all ${label}`}
                onChange={() => onChange(allOn ? selected.filter((v) => !values.includes(v)) : [...new Set([...selected, ...values])])} />
              <span>{allOn ? 'Deselect all' : 'Select all'}{q.trim() ? ` (${shown.length} shown)` : ''}</span>
            </label>
          )}
          {shown.map((o) => (
            <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-[10.5px] hover:bg-[var(--color-surface)]">
              <input type="checkbox" checked={selected.includes(o.value)} onChange={() => toggle(o.value)} />
              <span>{o.label ?? o.value}</span>
            </label>
          ))}
          {selected.length > 0 && (
            <button type="button" onClick={() => onChange([])} className="mt-1 w-full rounded px-2 py-1 text-left text-[10.5px] font-medium text-[var(--color-accent)] hover:bg-[var(--color-surface)]">
              Clear
            </button>
          )}
        </div>
      )}
    </div>
  )
}
