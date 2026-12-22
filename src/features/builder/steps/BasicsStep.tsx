/**
 * Step 1: Basics
 * Name, scope, description, owner persona.
 *
 * Planned dates are NOT set here. Section Admins assign each activity to a
 * milestone and express start/end as MRD-day offsets in the Section Template
 * screen. The system then calculates concrete dates per part from the model's
 * milestone MRD.
 */

import type { BuilderDraft } from '../../../domain'
import type { Scope } from '../../../domain'
import { PERSONAS } from '../../../store/personaStore'
import { Link } from 'react-router-dom'
import { useQAStore } from '../../../store/qaStore'
import type { PersonaId } from '../../../store/personaStore'
import { useAdvanced } from '../advanced'
import { SettingsPanel, patchOf, useSettingsCtx } from '../settings/SettingsPanel'

interface BasicsStepProps {
  draft: BuilderDraft
  onChange: (updates: Partial<BuilderDraft>) => void
}

const SCOPES: { value: Scope; label: string }[] = [
  { value: 'NewPart', label: 'New Part' },
  { value: 'ECN', label: 'ECN' },
  { value: 'Both', label: 'Both (New Part + ECN)' },
]

function Label({ text, required }: { text: string; required?: boolean }) {
  return (
    <label className="block text-sm font-medium text-[var(--color-text)] mb-1">
      {text}
      {required && <span className="text-destructive ml-0.5">*</span>}
    </label>
  )
}

function inputCls(error?: boolean) {
  return `w-full border ${error ? 'border-ryg-red' : 'border-[var(--color-border)]'} rounded px-3 py-2 text-sm bg-white text-[var(--color-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]`
}

export function BasicsStep({ draft, onChange }: BasicsStepProps) {
  const nameError = !draft.name.trim()
  const { archetypes, milestones } = useQAStore()
  const arc = archetypes.find((a) => a.id === draft.archetypeId)
  const trial = milestones.find((m) => m.id === draft.defaultMilestoneId)?.label ?? draft.defaultMilestoneId

  return (
    <>
    <div className="space-y-5 max-w-2xl">
      {/* Where this activity comes from (Governance → archetype WBS) */}
      {arc && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 text-sm">
          <span><span className="text-[var(--color-muted)]">Archetype </span><strong className="text-[var(--color-text)]">{arc.name}</strong> <span className="font-mono text-[10.5px] text-[var(--color-muted)]">{arc.id}</span></span>
          {trial && <span><span className="text-[var(--color-muted)]">Milestone </span><strong className="text-[var(--color-text)]">{trial}</strong></span>}
          <Link to={`/governance/${arc.id}`} className="ml-auto text-[11.5px] font-semibold text-[var(--color-accent)] hover:underline">Edit in WBS →</Link>
        </div>
      )}
      {/* Info banner about date assignment */}
      <div className="flex items-start gap-2 rounded border border-[#bfdbfe] bg-[#eff6ff] px-3 py-2.5 text-sm text-[#1e40af]">
        <span className="flex-shrink-0 font-bold">ℹ</span>
        <span>
          Planned dates are not set here. Department Co-ordinators assign this activity to a milestone and
          express start/end as <strong>MRD ± day offsets</strong> in the{' '}
          <strong>Section Template</strong> screen. The system calculates concrete dates per part
          from the model's milestone MRD.
        </span>
      </div>

      <div>
        <Label text="Activity Name" required />
        <input
          type="text"
          value={draft.name}
          onChange={(e) => onChange({ name: e.target.value })}
          placeholder="e.g. PP #1 Parts drawing confirmation in IBOM"
          // The archetype's WBS owns the name of an archetype activity; rename it there.
          readOnly={!!arc}
          className={`${inputCls(nameError && !draft.name.trim())} ${arc ? 'bg-[var(--color-surface)] text-[var(--color-muted)]' : ''}`}
        />
        {arc && <p className="mt-1 text-xs text-[var(--color-muted)]">Comes from the archetype’s WBS object — rename it in Governance → Activity Library (or in the WBS).</p>}
        {nameError && <p className="text-xs text-destructive mt-1">Name is required</p>}
      </div>

      <div>
        <Label text="Scope / Applicability" required />
        <select
          value={draft.scope}
          onChange={(e) => onChange({ scope: e.target.value as Scope })}
          className={inputCls()}
        >
          {SCOPES.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>

      <div>
        <Label text="Owner Persona" required />
        <select
          value={draft.ownerPersona}
          onChange={(e) => onChange({ ownerPersona: e.target.value as PersonaId })}
          className={inputCls()}
        >
          {PERSONAS.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
        <p className="text-xs text-[var(--color-muted)] mt-1">
          The persona responsible for managing and publishing this activity.
        </p>
      </div>

      <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3">
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.allowNotApplicable === true}
            onChange={(e) => onChange({ allowNotApplicable: e.target.checked })}
            className="mt-0.5 h-4 w-4 rounded"
          />
          <span>
            <span className="block text-sm font-medium text-[var(--color-text)]">
              Allow PIC to mark parts Not applicable
            </span>
            <span className="block text-xs text-[var(--color-muted)] mt-0.5">
              A Department Co-ordinator adds this activity to a whole section, so it applies to every part there by
              default. Tick this when some parts may not need it and only the PIC knows which. The PIC can then
              mark individual parts Not applicable (with an optional reason). These parts are counted
              separately on dashboards and excluded from completion %. Leave unticked if the activity always
              applies to every part.
            </span>
          </span>
        </label>
      </div>

      <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3">
        <span className="block text-sm font-medium text-[var(--color-text)]">Who sets the planned dates</span>
        <span className="mb-2 block text-xs text-[var(--color-muted)]">
          The system works out a planned window from the MRD (Section Template). In Vendor Planning the planned start and
          end are then given against that window, by the vendor (the PIC approves or sends them back) or by the PIC (no
          approval needed). The approved dates are the part's planned dates for tracking, RYG and overdue; a later change
          is asked for in the form with a reason.
        </span>
        {!draft.followVendorPlan && (
          <span className="mb-2 block text-xs text-[var(--color-muted)]">
            Not chosen yet for this activity: tracking uses the system window until you pick one.
          </span>
        )}
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Who sets the planned dates">
          {(['Vendor', 'PIC'] as const).map((r) => {
            const current = draft.followVendorPlan ? draft.plannedDateBy ?? (draft.flow?.steps?.[0]?.role === 'Vendor' ? 'Vendor' : 'PIC') : null
            return (
              <label key={r} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${current === r ? 'border-[var(--color-primary)] bg-white font-medium' : 'border-[var(--color-border)] bg-white'}`}>
                <input type="radio" name="plannedDateBy" checked={current === r} onChange={() => onChange({ plannedDateBy: r, followVendorPlan: true })} />
                {r === 'Vendor' ? 'Vendor (PIC approves)' : 'PIC'}
              </label>
            )
          })}
        </div>
      </div>
      <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3">
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={draft.canReferenceOtherActivities === true}
            onChange={(e) => onChange({ canReferenceOtherActivities: e.target.checked })}
            className="mt-0.5 h-4 w-4 rounded"
          />
          <span>
            <span className="block text-sm font-medium text-[var(--color-text)]">
              Show this part's NG and exceptions from other activities
            </span>
            <span className="block text-xs text-[var(--color-muted)] mt-0.5">
              Adds a "References" tab to this activity's form that lists the same part's NG rounds, deviations and
              open actions raised on other activities, so the PIC has that context while working this one. Read-only.
            </span>
          </span>
        </label>
      </div>

      <div>
        <Label text="Description" />
        <textarea
          value={draft.description ?? ''}
          onChange={(e) => onChange({ description: e.target.value })}
          rows={3}
          placeholder="Brief description of what this activity tracks and why it matters…"
          className={`${inputCls()} resize-y`}
        />
      </div>
    </div>
    {/* Everything else about the activity: when it may be closed, send-backs, deviation, review loops, headline … */}
    <div className="mt-5">
      <ActivityAllSettings draft={draft} onChange={onChange} />
    </div>
    </>
  )
}

/** The activity-level rules already set, in plain words (shown while Advanced settings is off). */
function settingsSummary(d: BuilderDraft): string[] {
  const out: string[] = []
  if (d.sendBackWhen) out.push('when the form goes back to the vendor')
  if (d.approveWhen) out.push('when Approve appears')
  if (d.headline) out.push('the status shown at the top')
  if (d.deviation) out.push('a deviation (E-Doc) check')
  if (d.progressSteps?.length) out.push('progress stages')
  if (d.validationRules?.length) out.push('checks on save')
  if (d.cascade) out.push('cascading delays')
  return out
}

function ActivityAllSettings({ draft, onChange }: BasicsStepProps) {
  const ctx = useSettingsCtx(draft.fields, draft.parameters)
  const advanced = useAdvanced()
  const set = settingsSummary(draft)
  if (!advanced) {
    return (
      <p className="rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2.5 text-xs text-[var(--color-muted)]">
        {set.length
          ? <>Also set for this activity: {set.join(' · ')}. To see or change these, tick <b>Advanced settings</b> at the top.</>
          : <>Rules such as when the form goes back to the vendor or when Approve appears are under <b>Advanced settings</b> at the top (the NG points tracker sets them for you).</>}
      </p>
    )
  }
  return <SettingsPanel schema="activity" value={draft as unknown as Record<string, unknown>} onChange={(next) => onChange(patchOf(draft, next))} ctx={ctx}
    title="All activity settings (close rule, send back, deviation, review loops, status at the top …)" />
}
