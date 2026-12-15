/**
 * Client, Dec 16: the RYG colour as a button. Clicking it lists why the colour is what it is: every logic that applies
 * (duration, single-day, quality, cascading), red first, with the details (e.g. each NG point concerned).
 */
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { RygDot, RYG_HEX, type RygStatus } from './RygDot'
import type { RygReason } from '../engine/ryg'

const WORD: Record<RygStatus, string> = { red: 'Red', yellow: 'Yellow', green: 'Green', grey: 'Awaiting MRD', na: 'Not applicable' }
const TONE: Record<RygReason['level'], RygStatus> = { Red: 'red', Yellow: 'yellow', Green: 'green' }

export function RygButton({ status, reasons, title, size = 8, label }: { status: RygStatus; reasons?: RygReason[]; title?: string; size?: number; label?: string }) {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!at) return
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setAt(null) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAt(null) }
    const gone = () => setAt(null)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    window.addEventListener('scroll', gone, true)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); window.removeEventListener('scroll', gone, true) }
  }, [at])
  if (!reasons?.length) return <RygDot status={status} size={size} label={label} />
  const open = (e: ReactMouseEvent) => {
    e.stopPropagation()
    if (at) { setAt(null); return }
    const r = btn.current!.getBoundingClientRect()
    const w = 360
    setAt({ left: Math.max(8, Math.min(window.innerWidth - w - 8, r.left - 12)), top: Math.min(r.bottom + 6, window.innerHeight - 120) })
  }
  return (
    <>
      <button ref={btn} type="button" onClick={open} aria-expanded={!!at} data-testid="ryg-button"
        className="inline-flex items-center gap-1.5 rounded-full p-0.5 hover:ring-2 hover:ring-[var(--color-accent)]/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
        title={`${WORD[status]}: ${reasons[0].text} — click for every reason`}>
        <RygDot status={status} size={size} label={label} />
      </button>
      {at && createPortal(
        <div ref={box} role="dialog" aria-label="Why this colour" data-testid="ryg-reasons" onClick={(e) => e.stopPropagation()}
          className="fixed z-[80] w-[360px] max-w-[calc(100vw-16px)] rounded-xl border border-[var(--color-border)] bg-white p-3 text-[12px] text-[var(--color-text)] shadow-xl"
          style={{ left: at.left, top: at.top, maxHeight: 'min(60vh, 420px)', overflowY: 'auto' }}>
          <div className="mb-2 flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: RYG_HEX[status] }} aria-hidden="true" />
            <span className="font-semibold">{WORD[status]}</span>
            {title && <span className="min-w-0 truncate text-[11px] text-[var(--color-muted)]">· {title}</span>}
            <button type="button" onClick={() => setAt(null)} className="ml-auto rounded px-1.5 text-[11px] font-semibold text-[var(--color-accent)] hover:bg-[var(--color-surface)]">Close</button>
          </div>
          <ol className="space-y-1.5">
            {reasons.map((r, i) => (
              <li key={i} className="flex gap-2 rounded-lg border border-[var(--color-border)] px-2 py-1.5" data-testid={`ryg-reason-${r.level.toLowerCase()}`}>
                <span className="mt-1 flex-none"><RygDot status={TONE[r.level]} size={8} /></span>
                <div className="min-w-0 flex-1">
                  <div><span className="font-semibold">{r.logic}:</span> {r.text}</div>
                  {r.lines && r.lines.length > 0 && (
                    <ul className="mt-0.5 space-y-0.5 text-[11px] text-slate-700">
                      {r.lines.slice(0, 10).map((l, j) => <li key={j}>{l}</li>)}
                      {r.lines.length > 10 && <li className="text-[var(--color-muted)]">and {r.lines.length - 10} more</li>}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>,
        document.body
      )}
    </>
  )
}
