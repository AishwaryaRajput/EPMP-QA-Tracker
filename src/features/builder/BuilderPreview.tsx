/**
 * The Activity Builder's live preview: the real form (PartDetailDrawer in preview mode) on a sample part, as the vendor
 * or the PIC sees it, plus the logic tester. Three sizes, remembered in this browser: a thin strip, a side panel (drag
 * its left edge to resize) and an expanded view over the Builder. Nothing in the preview is ever saved to a part.
 */
import { Component, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react'
import type { ActivityDefinition, BuilderDraft, TemplateRow } from '../../domain'
import { makeEntryId } from '../../domain'
import { Tabs } from '../../components'
import { LogicTester } from '../../components/LogicTester'
import { useQAStore } from '../../store/qaStore'
import type { PersonaId } from '../../store/personaStore'
import { PartDetailDrawer } from '../workspace/PartDetailDrawer'
import type { FormPreview } from '../workspace/formPreview'
import { trialLabelOf } from '../trialLabel'

export type PreviewMode = 'collapsed' | 'side' | 'expanded'
const MODE_KEY = 'builder-preview'
const WIDTH_KEY = 'builder-preview-width'
const MIN_W = 360
const MAX_W = 960
const DEFAULT_W = 520

/** The preview's size, remembered in this browser (an older "open" / "closed" choice is read as side / strip). */
export function usePreviewMode(): [PreviewMode, (m: PreviewMode) => void, number, (w: number) => void] {
  const [mode, setModeState] = useState<PreviewMode>(() => {
    try {
      const v = localStorage.getItem(MODE_KEY)
      return v === 'closed' || v === 'collapsed' ? 'collapsed' : v === 'expanded' ? 'expanded' : 'side'
    } catch { return 'side' }
  })
  const [width, setWidthState] = useState(() => {
    try { const n = Number(localStorage.getItem(WIDTH_KEY)); return n >= MIN_W && n <= MAX_W ? n : DEFAULT_W } catch { return DEFAULT_W }
  })
  const setMode = (m: PreviewMode) => { setModeState(m); try { localStorage.setItem(MODE_KEY, m) } catch { /* storage blocked */ } }
  const setWidth = (w: number) => {
    const n = Math.round(Math.min(MAX_W, Math.max(MIN_W, w)))
    setWidthState(n)
    try { localStorage.setItem(WIDTH_KEY, String(n)) } catch { /* storage blocked */ }
  }
  return [mode, setMode, width, setWidth]
}

/** The draft as it was a moment after the last change: the form preview does not redraw on every keystroke. */
function useSettled<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}

/** A draft half-way through an edit may not draw yet: say so instead of breaking the Builder. */
class PreviewBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: string | null; key: string }> {
  state = { error: null as string | null, key: this.props.resetKey }
  static getDerivedStateFromError(e: Error) { return { error: e.message || String(e) } }
  static getDerivedStateFromProps(p: { resetKey: string }, s: { error: string | null; key: string }) {
    return p.resetKey !== s.key ? { error: null, key: p.resetKey } : null
  }
  componentDidCatch(e: Error, info: ErrorInfo) { console.warn('Builder preview:', e, info.componentStack) }
  render() {
    if (this.state.error) return (
      <div className="m-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900" data-preview-error>
        The preview cannot show this draft yet (finish the change in progress): {this.state.error}
      </div>
    )
    return this.props.children
  }
}

const PERSONAS: PersonaId[] = ['Vendor', 'PIC']

interface Props {
  draft: BuilderDraft
  mode: PreviewMode
  onMode: (m: PreviewMode) => void
  /** Saves changes to the draft (the logic tester keeps its scenarios on the activity). */
  onChange?: (updates: Partial<BuilderDraft>) => void
}

/** The preview's contents (header, Form and Logic tester); the Builder places it as a side panel or expanded. */
export function BuilderPreview({ draft, mode, onMode, onChange }: Props) {
  const [tab, setTab] = useState('form')
  const btn = 'inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium'
  const on = 'border-[#bfdbfe] bg-secondary text-[var(--color-accent)]'
  const off = 'border-[var(--color-border)] bg-white text-[var(--color-text)] hover:bg-[var(--color-surface)]'
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden epmp-card" data-builder-preview={mode}>
      <div className="flex flex-shrink-0 flex-wrap items-center gap-2 border-b border-[var(--color-border)] px-3 pt-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">Live preview</span>
        <span className="rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-0.5 text-[10.5px] text-[var(--color-muted)]">Draft · nothing is saved</span>
        <div className="ml-auto flex items-center gap-1" role="group" aria-label="Preview size">
          <button type="button" className={`${btn} ${off}`} onClick={() => onMode('collapsed')} title="Fold the preview to a thin strip" data-preview-collapse>Fold</button>
          <button type="button" className={`${btn} ${mode === 'side' ? on : off}`} onClick={() => onMode('side')} aria-pressed={mode === 'side'} title="Show the preview beside the steps" data-preview-side>Side</button>
          <button type="button" className={`${btn} ${mode === 'expanded' ? on : off}`} onClick={() => onMode(mode === 'expanded' ? 'side' : 'expanded')} aria-pressed={mode === 'expanded'} title="Show the preview at full size" data-preview-expanded>
            {mode === 'expanded' ? 'Close full size' : 'Full size'}
          </button>
        </div>
        <div className="w-full"><Tabs items={[{ id: 'form', label: 'Form' }, { id: 'logic', label: 'Logic tester' }]} activeId={tab} onChange={setTab} size="sm" /></div>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        {tab === 'form'
          ? <RealFormPreview draft={draft} />
          : <div className="h-full overflow-y-auto p-4"><LogicTester draft={draft} onSaveScenarios={onChange ? (testScenarios) => onChange({ testScenarios }) : undefined} /></div>}
      </div>
    </div>
  )
}

/** The real form on a sample part, as the chosen persona; the draft follows a moment after the last change. */
function RealFormPreview({ draft }: { draft: BuilderDraft }) {
  const parts = useQAStore((s) => s.parts)
  const templateRows = useQAStore((s) => s.templateRows)
  const entries = useQAStore((s) => s.entries)
  const milestones = useQAStore((s) => s.milestones)
  const settled = useSettled(draft, 400)
  const activityId = draft.sourceId ?? draft.id
  const activity = useMemo(() => ({ ...settled, id: activityId }) as unknown as ActivityDefinition, [settled, activityId])

  const [persona, setPersona] = useState<PersonaId>('PIC')
  const [partNo, setPartNo] = useState<string>('')
  const [rowId, setRowId] = useState<string>('')
  const [useSaved, setUseSaved] = useState(true)

  const live = useMemo(() => parts.filter((p) => !p.supersededBy && !p.sourceDeleted), [parts])
  const rowsOfActivity = useMemo(() => templateRows.filter((r) => r.activityId === activityId), [templateRows, activityId])
  // Sample parts: those this activity is tracked on (its template rows' sections), the ones with data for it first.
  const candidates = useMemo(() => {
    const sections = new Set(rowsOfActivity.map((r) => r.section))
    const inScope = sections.size ? live.filter((p) => sections.has(p.section)) : live
    const withData = new Set(entries.filter((e) => e.activityId === activityId).map((e) => e.partNo))
    return [...inScope].sort((a, b) => Number(withData.has(b.partNo)) - Number(withData.has(a.partNo)) || a.partNo.localeCompare(b.partNo))
  }, [live, rowsOfActivity, entries, activityId])
  const part = candidates.find((p) => p.partNo === partNo) ?? candidates[0]
  // The activity's rows for the part's section (a trial, or a sub-type of it); a new activity gets a sample row.
  const rowsHere = useMemo(() => (part ? rowsOfActivity.filter((r) => r.section === part.section) : []), [rowsOfActivity, part])
  const row: TemplateRow | undefined = useMemo(() => {
    if (!part) return undefined
    const found = rowsHere.find((r) => r.id === rowId) ?? rowsHere[0]
    if (found) return found
    return {
      id: `preview-${activityId}`, section: part.section, activityId,
      milestoneId: settled.defaultMilestoneId ?? milestones[0]?.id ?? '',
      startOffset: settled.defaultWindow?.startOffset ?? -23, endOffset: settled.defaultWindow?.endOffset ?? 3,
    }
  }, [part, rowsHere, rowId, activityId, settled.defaultMilestoneId, settled.defaultWindow, milestones])
  // A copy of the part's saved data for this activity (read only), or a new, empty form.
  const saved = useMemo(() => (row && part ? entries.find((e) => e.id === makeEntryId(row.id, part.partNo)) : undefined), [entries, row, part])
  const preview: FormPreview | undefined = useMemo(() => (part ? { part, persona, entry: useSaved && saved ? structuredClone(saved) : undefined } : undefined),
    [part, persona, useSaved, saved])

  const sel = 'h-7 rounded-md border border-[var(--color-border)] bg-white px-1.5 text-[11.5px] text-[var(--color-text)]'
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-[11.5px]" data-preview-controls>
        <span className="inline-flex items-center gap-1">
          <span className="text-[var(--color-muted)]">Show as</span>
          <span className="inline-flex rounded-md bg-[#eef0f4] p-0.5" role="group" aria-label="Show the form as">
            {PERSONAS.map((p) => (
              <button key={p} type="button" onClick={() => setPersona(p)} aria-pressed={persona === p} data-preview-persona={p}
                className={`rounded px-2 py-0.5 text-[11px] font-medium ${persona === p ? 'bg-white text-[#101828] shadow-sm' : 'text-[#475467]'}`}>{p}</button>
            ))}
          </span>
        </span>
        <label className="inline-flex items-center gap-1">
          <span className="text-[var(--color-muted)]">Sample part</span>
          <select className={`${sel} max-w-[220px]`} value={part?.partNo ?? ''} onChange={(e) => { setPartNo(e.target.value); setRowId('') }} data-preview-part>
            {candidates.map((p) => <option key={p.partNo} value={p.partNo}>{p.partNo} · {p.partName}</option>)}
          </select>
        </label>
        {rowsHere.length > 1 && (
          <label className="inline-flex items-center gap-1">
            <span className="text-[var(--color-muted)]">Trial</span>
            <select className={sel} value={row?.id ?? ''} onChange={(e) => setRowId(e.target.value)} data-preview-row>
              {rowsHere.map((r) => <option key={r.id} value={r.id}>{trialLabelOf(r.milestoneId)}{r.subType ? ` · ${r.subType}` : ''}</option>)}
            </select>
          </label>
        )}
        <label className="inline-flex items-center gap-1">
          <span className="text-[var(--color-muted)]">Data</span>
          <select className={sel} value={useSaved && saved ? 'saved' : 'empty'} onChange={(e) => setUseSaved(e.target.value === 'saved')} disabled={!saved} data-preview-data
            title={saved ? 'Start from this part\'s saved data (a copy) or from an empty form' : 'This part has no saved data for this activity yet'}>
            <option value="saved">This part's data</option>
            <option value="empty">Empty form</option>
          </select>
        </label>
      </div>
      <div className="min-h-0 flex-1">
        {!part || !row ? (
          <p className="px-4 py-8 text-center text-[12px] text-[var(--color-muted)]">No parts to preview the form on yet.</p>
        ) : (
          <PreviewBoundary resetKey={JSON.stringify([settled.fields?.length, row.id, part.partNo, persona])}>
            <PartDetailDrawer key={`${row.id}|${part.partNo}|${persona}|${useSaved && saved ? 'saved' : 'empty'}`}
              activity={activity} row={row} partNo={part.partNo} onClose={() => {}} preview={preview} />
          </PreviewBoundary>
        )}
      </div>
    </div>
  )
}

/** The left-edge grip of the side panel: drag to resize. */
export function ResizeGrip({ width, onWidth }: { width: number; onWidth: (w: number) => void }) {
  const start = useRef<{ x: number; w: number } | null>(null)
  useEffect(() => {
    const move = (e: PointerEvent) => { if (start.current) onWidth(start.current.w + (start.current.x - e.clientX)) }
    const up = () => { start.current = null; document.body.style.userSelect = '' }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
  }, [onWidth])
  return (
    <div role="separator" aria-orientation="vertical" aria-label="Resize the preview" tabIndex={0} title="Drag to resize the preview"
      data-preview-grip
      onPointerDown={(e) => { start.current = { x: e.clientX, w: width }; document.body.style.userSelect = 'none' }}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft') onWidth(width + 40); if (e.key === 'ArrowRight') onWidth(width - 40) }}
      className="group flex w-2 flex-shrink-0 cursor-col-resize items-center justify-center self-stretch">
      <span className="h-10 w-1 rounded-full bg-[var(--color-border)] group-hover:bg-[var(--color-accent)]" />
    </div>
  )
}
