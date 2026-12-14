import { useEffect, useRef, useState } from 'react'

/**
 * Client, Dec 9: with many points over many rounds, the person should see at once where their input is needed and get
 * there in one click. Reads the form's own markers ([data-needs-you], labelled by data-needs-you-label), so whatever a
 * table or field marks as "needs you" is listed here, in page order.
 */

/** Scroll a marked place into view, put the cursor in it and make it flash briefly. */
export function jumpToNeedsYou(el: HTMLElement) {
  el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  const target = el.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])')
  window.setTimeout(() => target?.focus({ preventScroll: true }), 350)
  el.classList.remove('needs-you-flash')
  void el.offsetWidth
  el.classList.add('needs-you-flash')
  window.setTimeout(() => el.classList.remove('needs-you-flash'), 1800)
}

type Item = { el: HTMLElement; label: string }

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  let p = el?.parentElement ?? null
  while (p && !/(auto|scroll)/.test(getComputedStyle(p).overflowY)) p = p.parentElement
  return p
}

function labelOf(el: HTMLElement): string {
  const own = el.dataset.needsYouLabel || el.querySelector('[aria-label]')?.getAttribute('aria-label') || 'Input'
  // The round card it sits in ("Round 2 · OTOP check"), when there is one.
  const card = el.closest<HTMLElement>('[data-testid^="round-"]')
  const round = card ? (card.innerText.split('\n').find((l) => /^Round \d+/.test(l.trim())) ?? '').split('·')[0].trim() : ''
  return round ? `${round} · ${own}` : own
}

/** Rows the person has finished and can send now (e.g. NG points to MSIL): one button in the guide bar (client, Dec 9). */
export type ReadyToSend = { count: number; noun: string; to: string; onSend: () => void }

/**
 * Client, Dec 14: the guide stays on every form, every step. With no place marked for the person's input it says what
 * happens next (the person's own step, e.g. "Approve", or who has the form), so it never disappears and comes back.
 */
export type GuideIdle = { text: string; tone: 'yours' | 'waiting' | 'done' }

export function NeedsYouGuide({ ready, idle }: { ready?: ReadyToSend; idle?: GuideIdle } = {}) {
  const ref = useRef<HTMLDivElement>(null)
  const [items, setItems] = useState<Item[]>([])
  const [open, setOpen] = useState(false)
  const next = useRef(0)

  useEffect(() => {
    const scope = scrollParent(ref.current) ?? document.body
    let timer = 0
    let last = ''
    let lastEls: HTMLElement[] = []
    let emptySince = 0
    const read = () => {
      const found = [...scope.querySelectorAll<HTMLElement>('[data-needs-you]')].filter((el) => el.offsetParent !== null)
      // Client, Dec 14: no flicker while the form re-renders (typing, a row redrawn): the list empties only once it has
      // stayed empty for a moment.
      if (found.length === 0 && lastEls.length > 0) {
        const now = Date.now()
        if (!emptySince) emptySince = now
        if (now - emptySince < 500) { window.clearTimeout(timer); timer = window.setTimeout(read, 520 - (now - emptySince)); return }
      }
      emptySince = 0
      const list = found.map((el) => ({ el, label: labelOf(el) }))
      const key = list.map((x) => x.label).join('|')
      if (key !== last || found.length !== lastEls.length || found.some((el, i) => el !== lastEls[i])) { last = key; lastEls = found; setItems(list) }
    }
    read()
    const obs = new MutationObserver(() => { window.clearTimeout(timer); timer = window.setTimeout(read, 150) })
    obs.observe(scope, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-needs-you'] })
    return () => { obs.disconnect(); window.clearTimeout(timer) }
  }, [])

  const go = (i: number) => {
    const it = items[i]
    if (!it) return
    next.current = (i + 1) % items.length
    jumpToNeedsYou(it.el)
  }

  const sendBtn = ready && ready.count > 0 && (
    <button type="button" data-testid="guide-send" onClick={ready.onSend}
      className="rounded-md bg-[var(--color-primary)] px-2.5 py-0.5 font-semibold text-white hover:opacity-90">
      Send {ready.count} {ready.noun}{ready.count === 1 ? '' : 's'} to {ready.to}
    </button>
  )
  return (
    <div ref={ref} className="sticky top-0 z-20 mb-3" data-testid="needs-you-guide">
      {items.length === 0 && sendBtn && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/95 px-3 py-2 text-xs text-blue-900 shadow-sm backdrop-blur">
          <span className="font-semibold">Ready to send:</span>
          <span>{ready!.count} finished {ready!.noun}{ready!.count === 1 ? '' : 's'} not sent to {ready!.to} yet.</span>
          {sendBtn}
        </div>
      )}
      {items.length === 0 && !sendBtn && idle && (
        <div data-testid="needs-you-idle" data-tone={idle.tone}
          className={`flex items-center gap-2.5 rounded-lg border px-3 py-1.5 text-[13px] shadow-sm backdrop-blur ${idle.tone === 'yours' ? 'border-amber-300 bg-amber-50/95 text-amber-900' : idle.tone === 'done' ? 'border-emerald-200 bg-emerald-50/95 text-emerald-900' : 'border-blue-200 bg-blue-50/95 text-blue-900'}`}>
          <span aria-hidden="true" className={`inline-flex h-5 w-5 flex-none items-center justify-center rounded-full border-2 text-[11px] font-bold ${idle.tone === 'yours' ? 'border-amber-500 text-amber-600' : idle.tone === 'done' ? 'border-emerald-500 text-emerald-600' : 'border-blue-400 text-blue-600'}`}>{idle.tone === 'done' ? '✓' : 'i'}</span>
          <span className="min-w-0 truncate font-medium" title={idle.text}>{idle.text}</span>
        </div>
      )}
      {items.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50/95 px-3 py-2 text-xs text-amber-900 shadow-sm backdrop-blur">
          {/* Client, Dec 14: the action first (Go to next), then how many places, the list at the right. */}
          <div className="flex flex-wrap items-center gap-3">
            <span aria-hidden="true" className="inline-flex h-5 w-5 items-center justify-center rounded-full border-2 border-amber-500 text-[11px] font-bold text-amber-600">i</span>
            <button type="button" data-testid="needs-you-next" onClick={() => go(next.current % items.length)}
              className="rounded-lg bg-orange-500 px-4 py-1 text-[13px] font-semibold text-white shadow-sm hover:bg-orange-600">
              Go to next ›
            </button>
            <span aria-hidden="true" className="h-5 w-px bg-amber-300" />
            <span className="text-[13px] font-semibold">Your input is needed in {items.length} {items.length === 1 ? 'place' : 'places'}</span>
            {sendBtn}
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="ml-auto text-[13px] font-semibold text-blue-700 hover:underline">
              {open ? 'Hide list' : 'Show list'}
            </button>
          </div>
          {open && (
            <ol className="mt-2 max-h-48 space-y-0.5 overflow-y-auto" data-testid="needs-you-list">
              {items.map((it, i) => (
                <li key={i}>
                  <button type="button" onClick={() => go(i)} className="w-full rounded px-1.5 py-0.5 text-left hover:bg-amber-100">
                    <span className="mr-1 text-amber-600">{i + 1}.</span>{it.label}
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  )
}
