import { useState, type ReactNode } from 'react'

/**
 * A history list, latest first: the newest `show` entries are visible (client, Dec 10: two lines), the rest open with
 * "Show more" and close again with "Show less". `items` come oldest first, as they are stored.
 * `hasDetail`: an entry with more than its one line (e.g. the cells it changed). Its detail is shown only once the list
 * is opened, so "Show more" is offered for it too. `render` gets `open` to tell the short form from the full one.
 */
export function LatestFirst<T>({ items, show = 2, render, className, testId, hasDetail }: { items: T[]; show?: number; render: (item: T, i: number, open: boolean) => ReactNode; className?: string; testId?: string; hasDetail?: (item: T) => boolean }) {
  const [open, setOpen] = useState(false)
  const latest = [...items].reverse()
  const visible = open ? latest : latest.slice(0, show)
  const more = latest.length > show || (!!hasDetail && visible.some(hasDetail))
  return (
    <div>
      <ol className={className} data-testid={testId}>
        {visible.map((it, i) => <li key={i}>{render(it, i, open)}</li>)}
      </ol>
      {more && (
        <button type="button" onClick={() => setOpen(!open)} className="mt-0.5 text-[10px] font-medium text-[var(--color-primary,#2563eb)] hover:underline" aria-expanded={open}>
          {open ? 'Show less' : latest.length > show ? `Show more (${latest.length - show})` : 'Show more'}
        </button>
      )}
    </div>
  )
}
