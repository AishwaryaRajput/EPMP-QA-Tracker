/**
 * LivePreviewPanel
 *
 * Right-side preview rendered from a BuilderDraft.
 * Shows two tabs:
 *   1. "Form" — a lightweight workspace form preview using fieldRendererRegistry
 *   2. "Dashboard" — a basic dashboard tile preview from the draft's field roles
 *
 * This is an intentionally lightweight renderer.
 * Sub-task 4 (Workspace) and Sub-task 5 (Dashboards) will build full implementations.
 */

import { Fragment, useEffect, useMemo, useState } from 'react'
import type { ActivityDefinition, BuilderDraft, FieldSource, PartRecord } from '../domain'

/** A neutral sample part for the preview's calculations. */
const PREVIEW_PART = { partNo: 'PREVIEW', partName: 'Sample part', model: '', vendorCode: '', vendorName: '', department: '', section: '', pic: '', type: 'NewPart' } as unknown as PartRecord
import { Tabs } from './Tabs'
import { SourceBadge } from './SourceBadge'
import { getFieldRenderer } from './FieldRenderer'
import { evaluateCalculatedFields, mergeDerivedRows, rowsFromCount } from '../engine'
import { LogicTester } from './LogicTester'

interface LivePreviewPanelProps {
  draft: BuilderDraft
  /** Saves changes to the draft (the logic tester stores its saved scenarios on the activity). */
  onChange?: (updates: Partial<BuilderDraft>) => void
  /** Collapses the panel to a thin strip (the Builder keeps the choice). */
  onCollapse?: () => void
  /** Full screen on / off (the Builder keeps the state). */
  fullscreen?: boolean
  onFullscreen?: (on: boolean) => void
}

const PREVIEW_PERSONAS = [
  { id: 'Vendor', label: 'Vendor' },
  { id: 'PIC', label: 'PIC' },
  { id: 'SIC', label: 'SIC' },
  { id: 'DPM', label: 'DPM' },
  { id: 'Admin', label: 'Admin' },
] as const

const COMMON_FIELDS = [
  { label: 'Model', value: 'Swift' },
  { label: 'Part No.', value: '31100-M74LD0' },
  { label: 'Part Name', value: 'Starter Motor Assembly' },
  { label: 'Vendor', value: 'Minda Industries' },
  { label: 'Department', value: 'Electrical' },
  { label: 'Section', value: 'NP1' },
  { label: 'Milestone', value: 'PP · 2026-10-24' },
]

export function LivePreviewPanel({ draft, onChange, onCollapse, fullscreen, onFullscreen }: LivePreviewPanelProps) {
  const [activeTab, setActiveTab] = useState('form')

  const tabs = [
    { id: 'form', label: 'Form' },
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'logic', label: 'Logic tester' },
  ]

  return (
    <div className="flex flex-col h-full epmp-card overflow-hidden">
      {/* Header */}
      <div className="px-4 pt-3 pb-0 border-b border-[var(--color-border)]">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wide">Live Preview</span>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-[var(--color-muted)] bg-[var(--color-surface)] border border-[var(--color-border)] px-2 py-0.5 rounded">Draft</span>
            {onFullscreen && (
              <button type="button" onClick={() => onFullscreen(!fullscreen)} aria-label={fullscreen ? 'Exit full screen' : 'Full screen preview'} title={fullscreen ? 'Back to the side panel (Esc)' : 'Full screen: see the form as the user will'} data-preview-fullscreen
                className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-xs text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-text)]">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{fullscreen ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}</svg>
                {fullscreen ? 'Exit' : 'Full screen'}
              </button>
            )}
            {onCollapse && !fullscreen && (
              <button type="button" onClick={onCollapse} aria-label="Collapse live preview" title="Collapse live preview (more room for the fields)" data-preview-collapse
                className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-text)]">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M13 6l6 6-6 6M5 6l6 6-6 6" /></svg>
              </button>
            )}
          </div>
        </div>
        <Tabs items={tabs} activeId={activeTab} onChange={setActiveTab} />
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {activeTab === 'form' ? (
          <FormPreview draft={draft} />
        ) : activeTab === 'logic' ? (
          <LogicTester draft={draft} onSaveScenarios={onChange ? (testScenarios) => onChange({ testScenarios }) : undefined} />
        ) : (
          <DashboardPreview draft={draft} />
        )}
      </div>
    </div>
  )
}

// ── Form Preview ──────────────────────────────────────────────────────────────

function FormPreview({ draft }: { draft: BuilderDraft }) {
  const [currentPersona, setCurrentPersona] = useState<string>('PIC')
  const [values, setValues] = useState<Record<string, any>>(() => {
    // Neutral sample: one example row in every table that other rows are derived from, so the preview shows something.
    const init: Record<string, any> = {}
    for (const f of draft.fields) {
      const d = f.derivedRows
      if (d?.from === 'count') init[d.fieldKey] = draft.fields.find((s) => s.key === d.fieldKey)?.type === 'table' ? [{ [d.labelColumn]: 'Sample group', [d.countColumn]: 2 }] : 2
    }
    return init
  })

  const derivedSourceSig = JSON.stringify(draft.fields.map((f) => (f.derivedRows?.from === 'count' ? values[f.derivedRows.fieldKey] : null)))
  // Synchronize derived rows whenever source values change
  useEffect(() => {
    setValues((prev) => {
      let next = { ...prev }
      let changed = false
      for (const field of draft.fields) {
        if (field.derivedRows?.from === 'count') {
          const d = field.derivedRows
          const srcRows = next[d.fieldKey] ?? []
          const generated = rowsFromCount(srcRows, d)
          const merged = mergeDerivedRows(next[field.key], generated, [d.targetLabelColumn, '_sl'].filter(Boolean))
          if (JSON.stringify(merged) !== JSON.stringify(next[field.key])) {
            next[field.key] = merged
            changed = true
          }
        }
      }
      return changed ? next : prev
    })
  }, [draft.fields, derivedSourceSig])

  const setFieldValue = (key: string, val: any) => {
    setValues((prev) => {
      const next = { ...prev, [key]: val }
      // If a source count table changed, update derived tables immediately
      for (const field of draft.fields) {
        if (field.derivedRows?.from === 'count' && field.derivedRows.fieldKey === key) {
          const d = field.derivedRows
          const generated = rowsFromCount(val ?? [], d)
          next[field.key] = mergeDerivedRows(prev[field.key], generated, [d.targetLabelColumn, '_sl'].filter(Boolean))
        }
      }
      return next
    })
  }

  // Calculated fields (e.g. a formula) worked out from what is typed in the preview; they are read-only here.
  const shownValues = useMemo(() => {
    try { return evaluateCalculatedFields(draft as unknown as ActivityDefinition, { ...values }, PREVIEW_PART, undefined) } catch { return values }
  }, [draft, values])
  const isCalc = (f: BuilderDraft['fields'][number]) => !!f.calc || !!f.countRows || !!f.sumRows

  // Filter fields visible to current persona
  const visibleFields = draft.fields.filter((field) => {
    if (field.dataOnly) return false
    if (currentPersona === 'Vendor') {
      if (field.type === 'pivotSummary' || field.pivotSummary) return false
      if (field.enteredBy !== 'Vendor' && !field.visibleToVendor) return false
    }
    return true
  })

  return (
    <div className="space-y-4 text-sm">
      {/* Persona Switcher */}
      <div className="rounded border border-[var(--color-border)] bg-[var(--color-surface)] p-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-xs font-semibold text-[var(--color-text)]">Previewing as Persona:</span>
          <span className="text-[11px] text-[var(--color-muted)]">Switch to test visibility & permissions</span>
        </div>
        <div className="flex flex-wrap gap-1">
          {PREVIEW_PERSONAS.map((p) => {
            const active = currentPersona === p.id
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setCurrentPersona(p.id)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[var(--color-accent)] text-white shadow-sm'
                    : 'border border-[var(--color-border)] bg-white text-[var(--color-text)] hover:bg-[var(--color-surface)]'
                }`}
              >
                {p.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Activity header */}
      <div className="bg-[var(--color-surface)] rounded p-3 border border-[var(--color-border)]">
        <div className="font-semibold text-[var(--color-text)] mb-1">
          {draft.name || 'Untitled Activity'}
        </div>
        <div className="flex flex-wrap gap-2 text-xs text-[var(--color-muted)]">
          <span>{draft.scope === 'Both' ? 'New Part + ECN' : draft.scope === 'NewPart' ? 'New Part' : 'ECN'}</span>
          <span>·</span>
          <span className="italic">Dates set by Department Co-ordinator (MRD offsets)</span>
          {draft.allowNotApplicable && (
            <>
              <span>·</span>
              <span>PIC can mark parts Not applicable</span>
            </>
          )}
        </div>
      </div>

      {/* Common locked fields */}
      <div>
        <div className="text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wide mb-2">
          Common Part Fields <span className="normal-case font-normal">(always included)</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {COMMON_FIELDS.map((cf) => (
            <div key={cf.label} className="bg-[var(--color-surface)] rounded p-2 border border-[var(--color-border)] opacity-70">
              <div className="text-xs text-[var(--color-muted)]">{cf.label}</div>
              <div className="text-sm font-medium text-[var(--color-text)]">{cf.value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Defined fields */}
      {visibleFields.length === 0 ? (
        <div className="text-center py-6 text-[var(--color-muted)] text-xs">
          {draft.fields.length === 0 ? 'Add fields in the Fields step to see them here.' : 'No visible fields for this persona.'}
        </div>
      ) : (
        <div>
          <div className="text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wide mb-2">
            Activity Fields ({visibleFields.length})
          </div>
          <div className="space-y-3">
            {visibleFields.map((field, i) => {
              const renderer = getFieldRenderer(field.type)
              const val = shownValues[field.key]
              // Section title above each section's first field, as on the form.
              const title = draft.showSectionTitles && field.section && field.section !== visibleFields[i - 1]?.section ? field.section : null
              return (
                <Fragment key={field.key}>
                {title && <h3 className="!mt-4 border-b border-[var(--color-border)] pb-1 text-[12.5px] font-semibold text-[var(--color-text)]" data-preview-section>{title}</h3>}
                <div className="border border-[var(--color-border)] rounded p-2.5 bg-white">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-medium text-[var(--color-text)]">
                      {field.label}
                      {field.mandatory && <span className="text-destructive ml-0.5">*</span>}
                    </span>
                    <div className="flex items-center gap-1">
                      <SourceBadge source={field.source as FieldSource} size="sm" />
                      <span className="text-xs text-[var(--color-muted)] bg-[var(--color-surface)] border border-[var(--color-border)] px-1.5 py-0.5 rounded">
                        {field.enteredBy}
                      </span>
                    </div>
                  </div>
                  {renderer.editor({
                    field,
                    value: val,
                    onChange: (v) => setFieldValue(field.key, v),
                    currentPersona,
                    entryState: 'Submitted',
                    allValues: shownValues,
                    ...(isCalc(field) ? { disabled: true } : {}),
                  })}
                </div>
                </Fragment>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Dashboard Preview ─────────────────────────────────────────────────────────

function DashboardPreview({ draft }: { draft: BuilderDraft }) {
  const kpiFields = draft.fields.filter((f) => f.showOnDashboard && f.kpiRole)
  const statusFields = draft.fields.filter((f) => f.kpiRole === 'status')
  const dateFields = draft.fields.filter((f) => f.kpiRole === 'date')
  const percentFields = draft.fields.filter((f) => f.kpiRole === 'percentage')
  const countFields = draft.fields.filter((f) => f.kpiRole === 'count')

  return (
    <div className="space-y-4 text-sm">
      <div className="text-xs font-semibold text-[var(--color-muted)] uppercase tracking-wide">
        Auto-generated Dashboard
      </div>

      {/* KPI tiles */}
      <div className="grid grid-cols-2 gap-2">
        {[
          { label: 'Total Parts', value: '25', color: '#3b82d4' },
          { label: 'Completion %', value: '—', color: '#10b981' },
          { label: 'Overdue', value: '—', color: '#ef4444' },
          { label: 'Awaiting', value: '—', color: '#f59e0b' },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded border border-[var(--color-border)] p-2.5 text-center">
            <div className="text-xl font-bold" style={{ color: kpi.color }}>{kpi.value}</div>
            <div className="text-xs text-[var(--color-muted)] mt-0.5">{kpi.label}</div>
          </div>
        ))}
      </div>

      {/* RYG distribution mini chart */}
      <div className="border border-[var(--color-border)] rounded p-3">
        <div className="text-xs font-medium text-[var(--color-text)] mb-2">RYG Distribution</div>
        <div className="flex gap-1 h-8">
          {[
            { label: 'Green', pct: 60, color: '#10b981' },
            { label: 'Yellow', pct: 25, color: '#f59e0b' },
            { label: 'Red', pct: 15, color: '#ef4444' },
          ].map((seg) => (
            <div
              key={seg.label}
              className="rounded flex-shrink-0"
              style={{ width: `${seg.pct}%`, backgroundColor: seg.color, opacity: 0.8 }}
              title={`${seg.label}: ${seg.pct}%`}
            />
          ))}
        </div>
        <div className="flex gap-3 mt-1.5 text-xs text-[var(--color-muted)]">
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full inline-block bg-ryg-green" />Green 60%</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full inline-block bg-ryg-yellow" />Yellow 25%</span>
          <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full inline-block bg-ryg-red" />Red 15%</span>
        </div>
      </div>

      {/* KPI field roles summary */}
      {kpiFields.length > 0 ? (
        <div className="border border-[var(--color-border)] rounded p-3">
          <div className="text-xs font-medium text-[var(--color-text)] mb-2">
            Dashboard Widgets from Field Roles ({kpiFields.length})
          </div>
          <div className="space-y-1">
            {statusFields.length > 0 && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--color-muted)]">Status donut</span>
                <span className="text-[var(--color-text)]">{statusFields.map((f) => f.label).join(', ')}</span>
              </div>
            )}
            {dateFields.length > 0 && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--color-muted)]">Timeline chart</span>
                <span className="text-[var(--color-text)]">{dateFields.map((f) => f.label).join(', ')}</span>
              </div>
            )}
            {percentFields.length > 0 && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--color-muted)]">Gauge / band chart</span>
                <span className="text-[var(--color-text)]">{percentFields.map((f) => f.label).join(', ')}</span>
              </div>
            )}
            {countFields.length > 0 && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--color-muted)]">Count KPI tile</span>
                <span className="text-[var(--color-text)]">{countFields.map((f) => f.label).join(', ')}</span>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="text-center py-4 text-xs text-[var(--color-muted)]">
          Enable "Show on Dashboard" on fields and assign KPI roles to see widget mappings here.
        </div>
      )}
    </div>
  )
}
