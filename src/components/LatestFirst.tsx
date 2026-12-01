import { useState, type ReactNode } from 'react'

/**
 * A history list, latest first: the newest `show` entries are visible, the rest open with "+ n more" (and close again).
 * `items` come oldest first, as they are stored.
 */
export function LatestFirst<T>({ items, show = 1, render, className, testId }: { items: T[]; show?: number; render: (item: T, i: number) => ReactNode; className?: string; testId?: string }) {
  const [open, setOpen] = useState(false)
  const latest = [...items].reverse()
  const visible = open ? latest : latest.slice(0, show)
  const more = latest.length - show
  return (
    <div>
      <ol className={className} data-testid={testId}>
        {visible.map((it, i) => <li key={i}>{render(it, i)}</li>)}
      </ol>
      {more > 0 && (
        <button type="button" onClick={() => setOpen(!open)} className="mt-0.5 text-[10px] font-medium text-[var(--color-primary,#2563eb)] hover:underline" aria-expanded={open}>
          {open ? 'Show less' : `+ ${more} more`}
        </button>
      )}
    </div>
  )
}
