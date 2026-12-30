/** Studio helpers that change the activity's steps (ActivityDefinition.flow.steps). */
import type { ActivityDefinition, ApprovalStep } from '../../domain'
import type { PersonaId } from '../../store/personaStore'
import { roleLabel } from './logic'

export type Outcome = ApprovalStep['allowedOutcomes'][number]

export const OUTCOME_WORDS: Record<Outcome, string> = { Submit: 'Submit', Approve: 'Approve', Edit: 'Edit', 'Send back': 'Send back' }

const reindex = (steps: ApprovalStep[]): ApprovalStep[] => steps.map((s, i) => ({ ...s, stepIndex: i }))

/** The two kinds of step most activities have: someone fills and submits, someone reviews and approves. */
export function stepTemplate(kind: 'fill' | 'review', role: PersonaId): ApprovalStep {
  return kind === 'fill'
    ? { stepIndex: 0, role, label: `${roleLabel(role)} submits`, allowedOutcomes: ['Submit'] }
    : { stepIndex: 0, role, label: `${roleLabel(role)} reviews`, allowedOutcomes: ['Approve', 'Send back'] }
}

export function insertStep(def: ActivityDefinition, after: number, step: Partial<ApprovalStep> & { role: PersonaId }): ActivityDefinition {
  const base = stepTemplate(step.allowedOutcomes?.includes('Submit') ? 'fill' : 'review', step.role)
  const next = { ...base, ...step }
  const steps = [...def.flow.steps]
  steps.splice(after + 1, 0, next)
  return { ...def, flow: { steps: reindex(steps) } }
}

export function updateStep(def: ActivityDefinition, i: number, patch: Partial<ApprovalStep>): ActivityDefinition {
  return { ...def, flow: { steps: def.flow.steps.map((s, k) => (k === i ? { ...s, ...patch } : s)) } }
}

export function removeStep(def: ActivityDefinition, i: number): ActivityDefinition {
  return { ...def, flow: { steps: reindex(def.flow.steps.filter((_, k) => k !== i)) } }
}

export function moveStep(def: ActivityDefinition, i: number, dir: -1 | 1): ActivityDefinition {
  const j = i + dir
  if (j < 0 || j >= def.flow.steps.length) return def
  const steps = [...def.flow.steps]
  ;[steps[i], steps[j]] = [steps[j], steps[i]]
  // The first step cannot be skipped.
  if (steps[0]?.skipWhen) steps[0] = { ...steps[0], skipWhen: undefined }
  return { ...def, flow: { steps: reindex(steps) } }
}

export function toggleOutcome(def: ActivityDefinition, i: number, o: Outcome): ActivityDefinition {
  const st = def.flow.steps[i]
  if (!st) return def
  const has = st.allowedOutcomes.includes(o)
  const next = has ? st.allowedOutcomes.filter((x) => x !== o) : [...st.allowedOutcomes, o]
  return next.length ? updateStep(def, i, { allowedOutcomes: next }) : def
}

/** Steps numbered in order (0, 1, 2 …), as a journey keeps them. */
const numbered = (steps: ApprovalStep[]): ApprovalStep[] => steps.map((st, i) => ({ ...st, stepIndex: i }))

/** Starting points: what the Admin picks first in a blank activity. */
export const FLOW_TEMPLATES: { id: string; label: string; hint: string; steps: (owner: PersonaId) => ApprovalStep[] }[] = [
  { id: 'vendor-pic', label: 'Vendor fills, PIC approves', hint: 'The most common journey.', steps: () => numbered([stepTemplate('fill', 'Vendor'), stepTemplate('review', 'PIC')]) },
  { id: 'vendor-pic-sic', label: 'Vendor fills, PIC reviews, SIC approves', hint: 'Two levels of approval.', steps: () => numbered([stepTemplate('fill', 'Vendor'), stepTemplate('review', 'PIC'), { ...stepTemplate('review', 'SIC'), label: 'SIC approves', allowedOutcomes: ['Approve', 'Send back'] }]) },
  // Client, Dec 29: the four-level journey (as SIC and DPM approve in PPVT and SOR)
  { id: 'vendor-pic-sic-dpm', label: 'Vendor fills, PIC reviews, SIC and DPM approve', hint: 'Three levels of approval.', steps: () => numbered([stepTemplate('fill', 'Vendor'), stepTemplate('review', 'PIC'), { ...stepTemplate('review', 'SIC'), label: 'SIC approves' }, { ...stepTemplate('review', 'DPM'), label: 'DPM approves' }]) },
  { id: 'pic-only', label: 'PIC fills and closes', hint: 'No vendor step.', steps: () => [{ stepIndex: 0, role: 'PIC', label: 'PIC enters and confirms', allowedOutcomes: ['Submit', 'Approve'] }] }
]
