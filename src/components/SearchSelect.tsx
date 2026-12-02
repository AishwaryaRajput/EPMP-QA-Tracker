/**
 * A one-value filter dropdown that can be searched: a drop-in for a plain <select> of filter values (Model, Vendor …).
 * Short lists (fewer than SEARCH_FROM values) stay a plain <select>; longer ones open a list with a search box.
 * The list is drawn over the page (fixed position), so a scrolling card does not clip it.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { SEARCH_FROM, matchesSearch } from '../features/ColumnFilter'

export interface SearchSelectOption { value: string; label?: string }

export function SearchSelect({ value, onChange, options, allLabel, allValue = 'All', ariaLabel, className = '', disabled }: {
  value: string
  onChange: (v: string) => void
  options: SearchSelectOption[]
  /** The "no filter" entry, e.g. "All Vendors" (its value is `allValue`). */
  allLabel?: string
  allValue?: string
  ariaLabel: string
  /** Classes of the plain <select> this replaces (the button looks the same). */
  className?: string
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null)
  const all: SearchSelectOption[] = allLabel ? [{ value: allValue, label: allLabel }, ...options] : options
  useEffect(() => { if (!open) setQ('') }, [open])
  useLayoutEffect(() => {
    if (!open || !btn.current) return
    const r = btn.current.getBoundingClientRect()
    const up = window.innerHeight - r.bottom < 300 && r.top > 300
    const width = Math.max(r.width, 220)
    setPos({ left: Math.min(r.left, window.innerWidth - width - 8), top: up ? r.top - 4 : r.bottom + 4, width, up })
  }, [open])
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => { const t = e.target as Node; if (!btn.current?.contains(t) && !pop.current?.contains(t)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    const scroll = (e: Event) => { if (!pop.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    window.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', scroll)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
      window.removeEventListener('scroll', scroll, true)
      window.removeEventListener('resize', scroll)
    }
  }, [open])

  // Short lists: the plain dropdown, as before.
  if (options.length < SEARCH_FROM) {
    return (
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={ariaLabel} disabled={disabled} className={className}>
        {all.map((o) => <option key={o.value} value={o.value}>{o.label ?? o.value}</option>)}
      </select>
    )
  }
  // While searching, only matching values (not the "All …" entry).
  const shown = q.trim() ? all.filter((o) => !(allLabel && o.value === allValue) && matchesSearch(o.label ?? o.value, q)) : all
  const current = all.find((o) => o.value === value)
  const pick = (v: string) => { onChange(v); setOpen(false) }
  return (
    <>
      <button ref={btn} type="button" disabled={disabled} onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open} aria-label={ariaLabel}
        data-search-select={ariaLabel} className={`inline-flex items-center justify-between gap-2 text-left ${className}`}>
        <span className="min-w-0 truncate">{current?.label ?? current?.value ?? value}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="flex-none opacity-70"><path d="M2 3.5 5 6.5 8 3.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && pos && createPortal(
        <div ref={pop} role="listbox" aria-label={`${ariaLabel} values`}
          className="fixed z-[80] max-h-72 overflow-auto rounded-lg border border-[var(--color-border)] bg-white p-1.5 text-xs text-[#344054] shadow-lg"
          style={{ left: pos.left, width: pos.width, ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}>
          <div className="sticky -top-1.5 z-10 -mx-1.5 -mt-1.5 mb-1 border-b border-[var(--color-border)] bg-white p-1.5">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder="Search…" aria-label={`Search ${ariaLabel}`}
              onKeyDown={(e) => { if (e.key === 'Enter' && shown.length) pick(shown[0].value) }}
              className="h-7 w-full rounded border border-[var(--color-border)] px-2 text-xs focus:border-[var(--color-accent)] focus:outline-none" />
          </div>
          {shown.length === 0 && <div className="px-2 py-1.5 text-[var(--color-muted)]">No match for “{q}”</div>}
          {shown.map((o) => (
            <button key={o.value} type="button" role="option" aria-selected={o.value === value} onClick={() => pick(o.value)}
              className={`block w-full rounded px-2 py-1.5 text-left hover:bg-[var(--color-surface)] ${o.value === value ? 'bg-[#eef4ff] font-semibold text-[var(--color-accent)]' : ''}`}>
              {o.label ?? o.value}
            </button>
          ))}
        </div>,
        document.body
      )}
    </>
  )
}
