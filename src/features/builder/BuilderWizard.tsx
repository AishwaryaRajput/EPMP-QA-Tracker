import { Icon as FbIcon } from '../../components/Icon'
/**
 * BuilderWizard
 *
 * 4-step wizard: Basics → Fields → Flow → Review
 * Left side: step content   Right side: live preview panel
 *
 * URL params:
 *   /builder/new       — create new activity
 *   /builder/:id       — edit existing published activity (creates a draft copy)
 */

import { useState, useEffect, useRef } from 'react'
import { useParams, useNavigate, Navigate, useSearchParams } from 'react-router-dom'
import { useQAStore } from '../../store/qaStore'
import type { BuilderDraft } from '../../domain'
import { Button } from '../../components'
import { LivePreviewPanel } from '../../components/LivePreviewPanel'
import { BasicsStep } from './steps/BasicsStep'
import { FieldsStep } from './steps/FieldsStep'
import { FlowStep } from './steps/FlowStep'
import { TimelineStep } from './steps/TimelineStep'
import { DashboardStep } from './steps/DashboardStep'
import { setAdvanced, useAdvanced } from './advanced'
import { ReviewStep, validateDraft } from './steps/ReviewStep'

type StepId = 'basics' | 'fields' | 'flow' | 'timeline' | 'dashboard' | 'review'

interface WizardStep {
  id: StepId
  label: string
  number: number
}

const STEPS: WizardStep[] = [
  { id: 'basics', label: 'Basics', number: 1 },
  { id: 'fields', label: 'Fields', number: 2 },
  { id: 'flow', label: 'Flow', number: 3 },
  { id: 'timeline', label: 'Timeline', number: 4 },
  { id: 'dashboard', label: 'Dashboard', number: 5 },
  { id: 'review', label: 'Review', number: 6 },
]

function emptyDraft(id: string, sourceId: string | null): BuilderDraft {
  return {
    id,
    sourceId,
    name: '',
    scope: 'Both',
    ownerPersona: 'PIC',
    description: '',
    fields: [],
    flow: { steps: [] },
    published: false,
  }
}

export function BuilderWizard() {
  const advanced = useAdvanced()
  const { id: routeId } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { activities, drafts, saveDraft, publishDraft } = useQAStore()
  // Live preview open / collapsed: remembered on this browser across activities.
  const [previewOpen, setPreviewOpen] = useState(() => { try { return localStorage.getItem('builder-preview') !== 'closed' } catch { return true } })
  const setPreview = (open: boolean) => { setPreviewOpen(open); try { localStorage.setItem('builder-preview', open ? 'open' : 'closed') } catch { /* storage blocked */ } }
  // Its width (drag the left edge, 260 – 760 px) and full screen (Esc closes).
  const [previewW, setPreviewW] = useState(() => { try { const n = Number(localStorage.getItem('builder-preview-w')); return n >= 260 && n <= 760 ? n : 340 } catch { return 340 } })
  const setPreviewWidth = (w: number) => { const n = Math.round(Math.min(760, Math.max(260, w))); setPreviewW(n); try { localStorage.setItem('builder-preview-w', String(n)) } catch { /* storage blocked */ } }
  const [previewFull, setPreviewFull] = useState(false)
  useEffect(() => {
    if (!previewFull) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setPreviewFull(false) }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [previewFull])
  // Opened from an archetype's WBS row ("Build activity") → go back to that archetype; otherwise the Builder list.
  const [params] = useSearchParams()
  const fromArc = params.get('from')
  const fromLibrary = params.get('back') === 'library'
  const backTo = fromArc ? `/governance/${encodeURIComponent(fromArc)}` : fromLibrary ? '/governance?tab=library' : '/governance?tab=builder'
  const backLabel = fromArc ? 'Back to Archetype' : fromLibrary ? 'Back to Activity Library' : 'Back to Activity Builder'

  const [currentStep, setCurrentStep] = useState<StepId>('basics')
  const [publishing, setPublishing] = useState(false)
  const [published, setPublished] = useState(false)

  // Determine if editing an existing activity
  const isNew = routeId === 'new'
  const sourceActivity = isNew ? null : activities.find((a) => a.id === routeId) ?? null

  // Draft id: stable for the editing session
  const draftId = isNew ? `draft-new` : `draft-edit-${routeId}`

  // Load draft from store or initialize
  const existingDraft = drafts.find((d) => d.id === draftId)
  const [draft, setDraftLocal] = useState<BuilderDraft>(() => {
    if (existingDraft) return existingDraft
    if (sourceActivity) {
      return { ...sourceActivity, id: draftId, sourceId: sourceActivity.id, published: false }
    }
    return emptyDraft(draftId, null)
  })

  // Keep local state in sync when the store draft changes from outside
  useEffect(() => {
    if (existingDraft && existingDraft !== draft) {
      // only sync on initial mount — local state is authoritative during editing
    }
  }, [])

  // Auto-save the draft to the store a moment after the last change (client, Dec 21: saving on every keystroke wrote
  // the whole store to the browser each time, about 1.5 s a letter). Pending saves go through on leaving the page.
  const pendingSave = useRef<{ draft: BuilderDraft; timer: ReturnType<typeof setTimeout> } | null>(null)
  const flushSave = () => {
    const p = pendingSave.current
    if (!p) return
    clearTimeout(p.timer)
    pendingSave.current = null
    saveDraft(p.draft)
  }
  useEffect(() => () => flushSave(), []) // eslint-disable-line react-hooks/exhaustive-deps
  function updateDraft(updates: Partial<BuilderDraft>) {
    const next = { ...draft, ...updates }
    setDraftLocal(next)
    if (pendingSave.current) clearTimeout(pendingSave.current.timer)
    pendingSave.current = { draft: next, timer: setTimeout(flushSave, 600) }
  }

  function handlePublish() {
    setPublishing(true)
    // Simulate a brief async delay for UX
    setTimeout(() => {
      // The draft is only autosaved on edits; save it now so publishing an untouched activity still works.
      if (pendingSave.current) { clearTimeout(pendingSave.current.timer); pendingSave.current = null }
      saveDraft(draft)
      publishDraft(draftId)
      setPublishing(false)
      setPublished(true)
      setTimeout(() => navigate(backTo), 1500)
    }, 600)
  }

  const stepIdx = STEPS.findIndex((s) => s.id === currentStep)

  function goNext() {
    if (stepIdx < STEPS.length - 1) setCurrentStep(STEPS[stepIdx + 1].id)
  }

  function goBack() {
    if (stepIdx > 0) setCurrentStep(STEPS[stepIdx - 1].id)
  }

  const validationMessages = validateDraft(draft)
  const hasErrors = validationMessages.some((m) => m.severity === 'error')

  // New activities start as QA objects in a project archetype's WBS (Governance), not here.
  if (isNew) return <Navigate to="/governance" replace />

  if (sourceActivity?.retired) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <h2 className="mb-2 text-xl font-semibold text-[var(--color-text)]">This activity is no longer available</h2>
        <p className="mb-4 max-w-md text-sm text-[var(--color-muted)]">
          It was deleted. Its existing template rows, entries and dashboards keep working, but it cannot be edited or used for anything new.
        </p>
        <Button variant="secondary" onClick={() => navigate(backTo)}>
          {backLabel}
        </Button>
      </div>
    )
  }

  if (published) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <div className="mb-4 text-[#059669]"><FbIcon name="check-circle" size={40} /></div>
        <h2 className="text-xl font-semibold text-[var(--color-text)] mb-2">Activity Published!</h2>
        <p className="text-sm text-[var(--color-muted)]">Redirecting…</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full min-h-0" data-tour="builder-wizard">
      {/* Header on one line: back link, title, the step tabs, auto-saved. */}
      <div className="mb-2 flex flex-shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5">
        <div className="flex min-w-0 items-baseline gap-2">
          <button onClick={() => navigate(backTo)} className="flex-none text-[10.5px] text-[#596579] hover:underline" title={`Back to ${backLabel}`}>
            ← {backLabel}
          </button>
          <h2 className="m-0 truncate text-[16px] font-semibold leading-6 tracking-[-0.2px] text-[var(--color-text)]">
            {isNew ? 'New Activity' : `Edit: ${sourceActivity?.name ?? 'Activity'}`}
          </h2>
        </div>
        <div className="epmp-card flex flex-wrap items-center gap-0.5 p-1" role="tablist" aria-label="Builder steps">
          {STEPS.map((step, i) => {
            const isActive = step.id === currentStep
            const isDone = STEPS.findIndex((s) => s.id === currentStep) > i
            return (
              <button
                key={step.id}
                role="tab"
                aria-selected={isActive}
                onClick={() => setCurrentStep(step.id)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus:outline-none ${
                  isActive
                    ? 'border-[#bfdbfe] bg-secondary text-[var(--color-accent)]'
                    : isDone
                    ? 'border-transparent text-[#059669] hover:bg-surface'
                    : 'border-transparent text-[var(--color-muted)] hover:bg-surface hover:text-[var(--color-text)]'
                }`}
              >
                <span
                  className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                    isActive
                      ? 'bg-[var(--color-accent)] text-white'
                      : isDone
                      ? 'bg-ryg-green text-white'
                      : 'bg-[var(--color-border)] text-[var(--color-muted)]'
                  }`}
                >
                  {isDone ? <FbIcon name="check" size={11} /> : step.number}
                </span>
                {step.label}
              </button>
            )
          })}
        </div>
        <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-[var(--color-muted)]" title="Shows the full lists of settings ('All settings of …') for experts. Switching changes nothing in the activity.">
          <input type="checkbox" checked={advanced} onChange={(e) => setAdvanced(e.target.checked)} aria-label="Advanced settings" />
          Advanced settings
        </label>
        <span className="rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-0.5 text-xs text-[var(--color-muted)]">
          Auto-saved
        </span>
      </div>

      {/* Main content: step + preview */}
      <div className="flex gap-5 flex-1 min-h-0">
        {/* Step content */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="pb-8">
            {currentStep === 'basics' && (
              <BasicsStep draft={draft} onChange={updateDraft} />
            )}
            {currentStep === 'fields' && (
              <FieldsStep draft={draft} onChange={updateDraft} />
            )}
            {currentStep === 'flow' && (
              <FlowStep draft={draft} onChange={updateDraft} />
            )}
            {currentStep === 'timeline' && (
              <TimelineStep draft={draft} onChange={updateDraft} />
            )}
            {currentStep === 'dashboard' && (
              <DashboardStep draft={draft} onChange={updateDraft} />
            )}
            {currentStep === 'review' && (
              <ReviewStep draft={draft} onPublish={handlePublish} publishing={publishing} />
            )}
          </div>
        </div>

        {/* Live preview panel: collapsible to a thin strip (remembered), giving the step the width. */}
        {previewFull ? (
          <div className="fixed inset-0 z-50 flex bg-black/40 p-6" onClick={(e) => { if (e.target === e.currentTarget) setPreviewFull(false) }} data-preview-overlay>
            <div className="mx-auto h-full w-full max-w-5xl">
              <LivePreviewPanel draft={draft} fullscreen onFullscreen={setPreviewFull} />
            </div>
          </div>
        ) : previewOpen ? (
          <div className="relative flex-shrink-0 h-full min-h-0 sticky top-0" style={{ width: previewW }} data-preview-side>
            {/* Drag the left edge to make the preview wider or narrower (remembered). */}
            <div role="separator" aria-orientation="vertical" aria-label="Resize live preview" title="Drag to resize" data-preview-resize
              onMouseDown={(e) => {
                e.preventDefault()
                const x0 = e.clientX, w0 = previewW
                const move = (ev: MouseEvent) => setPreviewWidth(w0 + (x0 - ev.clientX))
                const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
                window.addEventListener('mousemove', move); window.addEventListener('mouseup', up)
              }}
              className="absolute -left-3 top-0 z-10 h-full w-2 cursor-col-resize rounded hover:bg-[var(--color-accent)]/30" />
            <LivePreviewPanel draft={draft} onCollapse={() => setPreview(false)} onFullscreen={setPreviewFull} />
          </div>
        ) : (
          <button type="button" onClick={() => setPreview(true)} aria-label="Show live preview" title="Show live preview" data-preview-expand
            className="epmp-card flex w-9 flex-shrink-0 flex-col items-center gap-2 self-stretch py-3 text-[var(--color-muted)] hover:text-[var(--color-accent)]">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 18l-6-6 6-6M19 18l-6-6 6-6" /></svg>
            <span className="text-[10.5px] font-semibold uppercase tracking-wide [writing-mode:vertical-rl] rotate-180">Live preview</span>
          </button>
        )}
      </div>

      {/* Bottom navigation */}
      <div className="flex items-center justify-between pt-4 mt-4 border-t border-[var(--color-border)] flex-shrink-0">
        <Button
          variant="secondary"
          size="md"
          onClick={goBack}
          disabled={stepIdx === 0}
        >
          ← Previous
        </Button>
        <div className="flex items-center gap-3">
          {hasErrors && currentStep === 'review' && (
            <span className="text-xs text-destructive">
              {validationMessages.filter((m) => m.severity === 'error').length} error(s) must be fixed
            </span>
          )}
          {currentStep !== 'review' ? (
            <Button variant="primary" size="md" onClick={goNext}>
              Next: {STEPS[stepIdx + 1]?.label} →
            </Button>
          ) : (
            <Button
              variant="primary"
              size="md"
              onClick={handlePublish}
              disabled={hasErrors || publishing}
            >
              {publishing ? 'Publishing…' : 'Publish Activity'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
