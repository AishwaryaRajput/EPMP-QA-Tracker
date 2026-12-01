import { Icon as FbIcon } from '../../components/Icon'
import type { IconName } from '../../components/Icon'
import { useState } from 'react'
import type { HistoryChange, HistoryLog, PartRecord } from '../../domain'
import { actorOf } from '../../domain/people'
import { PERSONAS } from '../../store/personaStore'

interface HistoryTimelineProps {
  history: HistoryLog[]
  /** The part, to name who acted: vendor name + vendor code, PIC / SIC / DPM name + staff ID. */
  part?: PartRecord
}

function personaColor(persona: string): string {
  const found = PERSONAS.find((p) => p.id === persona)
  return found?.hex ?? '#9ca3af'
}

function actionIcon(action: string): IconName | null {
  const lower = action.toLowerCase()
  if (lower.includes('approved') || lower.includes('approve')) return 'check'
  if (lower.includes('sent back') || lower.includes('send back')) return 'undo'
  if (lower.includes('submitted') || lower.includes('submit')) return 'chevron-up'
  if (lower.includes('edit') || lower === 'saved') return 'pen'
  if (lower.includes('draft') || lower.includes('init')) return 'file-lines'
  return null
}

function actionColor(action: string): string {
  const lower = action.toLowerCase()
  if (lower.includes('approved') || lower.includes('approve')) return '#15803d'
  if (lower.includes('sent back') || lower.includes('send back')) return '#92400e'
  if (lower.includes('submitted') || lower.includes('submit')) return '#1d4ed8'
  if (lower.includes('edit')) return '#6366f1'
  return '#6b7280'
}

function formatTimestamp(ts: string): string {
  try {
    const d = new Date(ts)
    return d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ts
  }
}

type Filter = 'all' | 'changes' | 'comments'
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'changes', label: 'Changes' },
  { id: 'comments', label: 'Comments & decisions' },
]

/** A workflow step (not a plain save): submitted, sent back, approved, released … */
const isAction = (log: HistoryLog) => log.action !== 'Saved' && !log.action.includes(' changed: ')

/** What the filter keeps of one entry (null = the entry is left out). */
function filtered(log: HistoryLog, f: Filter): HistoryLog | null {
  if (f === 'all') return log
  const changes = log.changes ?? []
  if (f === 'changes') {
    const keep = changes.filter((c) => c.kind === 'change')
    if (keep.length) return { ...log, changes: keep }
    return log.action.includes(' changed: ') ? log : null
  }
  const keep = changes.filter((c) => c.kind !== 'change')
  if (keep.length || log.comment || isAction(log)) return { ...log, changes: keep }
  return null
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
function fmtValue(v: string | undefined): string {
  if (!v) return ''
  if (DATE.test(v)) {
    const d = new Date(v + 'T00:00:00')
    if (!isNaN(d.getTime())) return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  }
  return v
}
function Clip({ text, className }: { text: string; className?: string }) {
  const t = fmtValue(text)
  return <span className={className} title={t.length > 80 ? t : undefined}>{t.length > 80 ? t.slice(0, 78) + '…' : t}</span>
}

function ChangeLine({ c }: { c: HistoryChange }) {
  return (
    <li className="text-xs leading-5" data-testid="history-change">
      <span className="text-[var(--color-muted)]">{c.label}</span>
      {c.op === 'added' && (<>: <span className="text-emerald-700 font-medium">added</span>{c.to ? <> — <Clip text={c.to} /></> : null}</>)}
      {c.op === 'deleted' && (<>: <span className="text-rose-700 font-medium">deleted</span>{c.from ? <> — <Clip text={c.from} className="line-through text-[var(--color-muted)]" /></> : null}</>)}
      {c.op === 'set' && (
        <>
          {': '}
          {c.from ? <><Clip text={c.from} className="line-through text-[var(--color-muted)]" />{' → '}</> : null}
          {c.to ? <Clip text={c.to} className="font-medium text-[var(--color-text)]" /> : <span className="italic text-[var(--color-muted)]">cleared</span>}
        </>
      )}
    </li>
  )
}

/** The lines of one entry: a few are shown at once, more open on click. */
function Changes({ changes }: { changes: HistoryChange[] }) {
  const [open, setOpen] = useState(false)
  if (changes.length === 0) return null
  const FEW = 3
  const shown = open || changes.length <= FEW ? changes : changes.slice(0, FEW)
  return (
    <div className="mt-1 rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1">
      <ul className="space-y-0.5">{shown.map((c, i) => <ChangeLine key={i} c={c} />)}</ul>
      {changes.length > FEW && (
        <button type="button" onClick={() => setOpen(!open)} className="text-xs font-medium text-[var(--color-primary,#2563eb)] hover:underline" aria-expanded={open}>
          {open ? 'Show less' : `Show all ${changes.length} changes`}
        </button>
      )}
    </div>
  )
}

export function HistoryTimeline({ history, part }: HistoryTimelineProps) {
  const [all, setAll] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  if (history.length === 0) {
    return (
      <div className="text-center py-12 text-[var(--color-muted)]">
        <p className="mb-2 text-[var(--color-muted)]"><FbIcon name="clipboard-list" size={28} /></p>
        <p className="text-sm">No history yet for this entry.</p>
      </div>
    )
  }

  // Most recent first; the filter keeps the entries (and lines) of its kind.
  const sorted = [...history]
    .map((h, i) => ({ h, i }))
    .sort((a, b) => new Date(b.h.timestamp).getTime() - new Date(a.h.timestamp).getTime() || b.i - a.i)
    .map((x) => filtered(x.h, filter))
    .filter((h): h is HistoryLog => !!h)

  // The latest changes first; the older to and fro opens with "Show n more".
  const SHOW = 5
  const shown = all ? sorted : sorted.slice(0, SHOW)
  return (
    <div className="space-y-1">
      <div className="mb-3 flex gap-1" role="tablist" aria-label="Show in history" data-testid="history-filter">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}
            className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${filter === f.id ? 'border-[var(--color-primary,#2563eb)] bg-[var(--color-primary,#2563eb)] text-white' : 'border-[var(--color-border)] text-[var(--color-muted)] hover:text-[var(--color-text)]'}`}>
            {f.label}
          </button>
        ))}
      </div>
      {sorted.length === 0 && <p className="py-6 text-center text-xs text-[var(--color-muted)]">Nothing of this kind yet.</p>}
      {shown.map((log, i) => {
        const color = personaColor(log.persona)
        const icon = actionIcon(log.action)
        const aColor = actionColor(log.action)
        const n = log.changes?.length ?? 0
        return (
          <div key={`${log.timestamp}-${i}`} className="flex gap-3" data-testid="history-entry">
            {/* Timeline spine */}
            <div className="flex flex-col items-center">
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0"
                style={{ backgroundColor: color }}
                title={String(log.persona)}
              >
                {String(log.persona).slice(0, 2).toUpperCase()}
              </div>
              {i < shown.length - 1 && (
                <div className="w-px flex-1 bg-[var(--color-border)] mt-1 mb-1" style={{ minHeight: 16 }} />
              )}
            </div>

            {/* Content */}
            <div className="pb-4 min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-medium" style={{ color: aColor }}>
                  {icon && <FbIcon name={icon} size={12} className="mr-1" />}{log.action}
                </span>
                {n > 0 && <span className="text-xs text-[var(--color-muted)]">{n} {filter === 'all' ? 'change' : 'line'}{n === 1 ? '' : 's'}</span>}
                <span
                  className="text-xs px-1.5 py-0.5 rounded font-medium"
                  style={{ backgroundColor: color + '20', color }}
                >
                  {log.persona}
                </span>
                {(() => {
                  const who = actorOf(log, part)
                  if (!who.name) return null
                  return (
                    <span className="text-xs font-medium text-[var(--color-text)]">
                      {who.name}
                      {who.id && <span className="ml-1 font-mono text-[10.5px] font-normal text-[var(--color-muted)]">({log.persona === 'Vendor' ? 'Vendor ID' : 'Staff ID'} {who.id})</span>}
                    </span>
                  )
                })()}
              </div>
              <p className="text-xs text-[var(--color-muted)] mt-0.5">{formatTimestamp(log.timestamp)}</p>
              {log.comment && (
                <p className="text-xs text-[var(--color-text)] mt-1 bg-[var(--color-surface)] border border-[var(--color-border)] rounded px-2 py-1 italic">
                  "{log.comment}"
                </p>
              )}
              <Changes changes={log.changes ?? []} />
            </div>
          </div>
        )
      })}
      {sorted.length > SHOW && (
        <button type="button" onClick={() => setAll(!all)} className="ml-10 text-xs font-medium text-[var(--color-primary,#2563eb)] hover:underline" aria-expanded={all}>
          {all ? 'Show less' : `Show ${sorted.length - SHOW} more`}
        </button>
      )}
    </div>
  )
}
