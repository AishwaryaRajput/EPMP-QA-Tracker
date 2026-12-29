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
import { BuilderPreview, ResizeGrip, usePreviewMode, type PreviewMode } from './BuilderPreview'
import { BasicsStep } from './steps/BasicsStep'
import { FieldsStep } from './steps/FieldsStep'
import { FlowStep } from './steps/FlowStep'
import { TimelineStep } from './steps/TimelineStep'
import { ReviewStep, validateDraft } from './steps/ReviewStep'

type StepId = 'basics' | 'fields' | 'flow' | 'timeline' | 'review'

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
  { id: 'review', label: 'Review', number: 5 },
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

/** The preview at full size, over the Builder. */
function ExpandedPreview({ draft, onMode }: { draft: BuilderDraft; onMode: (m: PreviewMode) => void }) {
  useEffect(() => {
    // Esc closes the full size view, unless a dialog of the form is open (it closes first).
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[role="dialog"]')) onMode('side') }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onMode])
  return (
    <div className="fixed inset-0 z-[60] flex bg-black/40 p-4 max-sm:p-0" data-preview-overlay>
      <div className="mx-auto flex h-full w-full max-w-[1400px] min-h-0 flex-col">
        <BuilderPreview draft={draft} mode="expanded" onMode={onMode} />
      </div>
    </div>
  )
}

export function BuilderWizard() {
  const { id: routeId } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { activities, drafts, saveDraft, publishDraft } = useQAStore()
  // Live preview: a thin strip, a side panel (resizable) or full size; remembered on this browser across activities.
  const [previewMode, setPreviewMode, previewWidth, setPreviewWidth] = usePreviewMode()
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
        <span className="ml-auto rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-0.5 text-[10.5px] text-[var(--color-muted)]">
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
            {currentStep === 'review' && (
              <ReviewStep draft={draft} onPublish={handlePublish} publishing={publishing} />
            )}
          </div>
        </div>

        {/* Live preview: the real form beside the steps (drag its edge to resize), folded to a thin strip, or full size. */}
        {previewMode === 'side' ? (
          <div className="flex h-full min-h-0 flex-shrink-0 sticky top-0" style={{ width: previewWidth }}>
            <ResizeGrip width={previewWidth} onWidth={setPreviewWidth} />
            <div className="min-w-0 flex-1"><BuilderPreview draft={draft} mode="side" onMode={setPreviewMode} /></div>
          </div>
        ) : (
          <button type="button" onClick={() => setPreviewMode('side')} aria-label="Show live preview" title="Show live preview" data-preview-expand
            className="epmp-card flex w-9 flex-shrink-0 flex-col items-center gap-2 self-stretch py-3 text-[var(--color-muted)] hover:text-[var(--color-accent)]">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 18l-6-6 6-6M19 18l-6-6 6-6" /></svg>
            <span className="text-[10.5px] font-semibold uppercase tracking-wide [writing-mode:vertical-rl] rotate-180">Live preview</span>
          </button>
        )}
      </div>

      {/* Full size: the preview over the Builder (Esc or "Close full size" returns to the side panel). */}
      {previewMode === 'expanded' && <ExpandedPreview draft={draft} onMode={setPreviewMode} />}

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
