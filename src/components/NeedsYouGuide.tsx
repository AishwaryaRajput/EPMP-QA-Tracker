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

export function NeedsYouGuide({ ready }: { ready?: ReadyToSend } = {}) {
  const ref = useRef<HTMLDivElement>(null)
  const [items, setItems] = useState<Item[]>([])
  const [open, setOpen] = useState(false)
  const next = useRef(0)

  useEffect(() => {
    const scope = scrollParent(ref.current) ?? document.body
    let timer = 0
    let last = ''
    let lastEls: HTMLElement[] = []
    const read = () => {
      const found = [...scope.querySelectorAll<HTMLElement>('[data-needs-you]')].filter((el) => el.offsetParent !== null)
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
      {items.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50/95 px-3 py-2 text-xs text-amber-900 shadow-sm backdrop-blur">
          <div className="flex flex-wrap items-center gap-2">
            <span aria-hidden="true" className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-white">!</span>
            <span className="font-semibold">Your input is needed in {items.length} {items.length === 1 ? 'place' : 'places'}</span>
            <button type="button" data-testid="needs-you-next" onClick={() => go(next.current % items.length)}
              className="rounded-md bg-amber-500 px-2 py-0.5 font-semibold text-white hover:bg-amber-600">
              Go to next ›
            </button>
            {sendBtn}
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="ml-auto font-medium text-amber-800 hover:underline">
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
