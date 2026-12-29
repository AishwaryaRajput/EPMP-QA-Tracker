/** Editors for one workflow step and one If–Then rule (used by the Workflow & Rules tab). */
import { useState } from 'react'
import type { ActivityDefinition, ConditionNode } from '../../domain'
import { Button, Icon } from '../../components'
import { conditionUnset } from '../../engine/rules'
import type { PersonaId } from '../../store/personaStore'
import { moveStep, removeStep, toggleOutcome, updateStep } from './flowKit'
import type { Outcome } from './flowKit'
import { KIND_LABEL, readStatements, removeStatement, replaceStatement, roleLabel, sentence, setRejectRoute, stepName } from './logic'
import type { FieldAction, LogicIssue, Statement, Then } from './logic'
import { ConditionEditor, Disclosure, Field, Pill, RoleSelect, inputCls, selectCls } from './ui'
import { parseSentence } from './sentenceParser'
import { conditionEditable, sameCondition } from './words'

export type Selection = { kind: 'step'; index: number } | { kind: 'stmt'; id: string } | null

const OUTCOMES: Outcome[] = ['Submit', 'Approve', 'Send back', 'Edit']
const OUTCOME_HELP: Record<Outcome, string> = { Submit: 'Hands the form on', Approve: 'Accepts and moves on or closes', 'Send back': 'Returns it for correction', Edit: 'Can change values' }
export const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** What a rule does, for someone who has never seen the settings behind it. */
export function explain(s: Statement, def: ActivityDefinition): string {
  const t = s.then
  switch (t.type) {
    case 'field':
      return {
        show: 'The field or section stays out of sight until the condition is true, then appears.',
        hide: 'The field or section disappears while the condition is true.',
        require: 'Nobody can submit until the field is filled in while the condition is true.',
        optional: 'The field does not have to be filled in while the condition is true.',
        lock: 'The field cannot be changed while the condition is true.',
        unlock: 'The field can be changed again once the condition is true, even after submit.'
      }[t.action]
    case 'sendBack': return 'After a save, if the condition is true, the form goes back to the Vendor with your message to correct and resubmit.'
    case 'deviation': return 'When the condition is true a Deviation pop-up opens for the PIC: was a deviation raised, its E-Doc number and approval status. Approve waits until they are given.'
    case 'allowApproval': return 'The Approve button only appears while the condition is true. Until then the approver sees the hint.'
    case 'skipStep': return `While the condition is true the form passes “${stepName(def, t.step)}” without waiting for anyone.`
    case 'nextRound': return 'When the condition is true a new round (a new row) starts. Rows still unresolved are copied into it, so nothing is lost between rounds.'
    case 'lockForm': return 'Once the condition is true the whole form becomes read-only for everyone.'
    case 'reject': return 'What happens to a row when its reviewer rejects it.'
  }
}

export function defaultThen(type: string, def: ActivityDefinition): Then | null {
  const firstField = def.fields.find((f) => !f.dataOnly)
  switch (type) {
    case 'sendBack': return { type: 'sendBack', comment: 'Please correct the points raised and resubmit.' }
    case 'deviation': return { type: 'deviation' }
    case 'allowApproval': return { type: 'allowApproval' }
    case 'lockForm': return { type: 'lockForm' }
    case 'skipStep': return def.flow.steps.length > 1 ? { type: 'skipStep', step: 1 } : null
    case 'nextRound': {
      const host = def.fields.find((f) => f.type === 'table')
      const c = host?.nextRow?.carry
      return host ? { type: 'nextRound', host: host.key, ...(c ? { carry: { table: c.table, roundColumn: c.roundColumn, when: c.when, keep: c.keep, fromColumn: c.fromColumn } } : {}) } : null
    }
    default: return firstField ? { type: 'field', action: type as FieldAction, target: { kind: 'field', key: firstField.key } } : null
  }
}

// ── Step ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export function StepEditor({ def, index, setDef, setSel, onAddSkip }: { def: ActivityDefinition; index: number; setDef: (d: ActivityDefinition) => void; setSel: (s: Selection) => void; onAddSkip: () => void }) {
  const st = def.flow.steps[index]
  if (!st) return null
  const n = def.flow.steps.length
  const iconBtn = 'rounded p-1 text-[#475467] hover:bg-white disabled:opacity-30'
  return (
    <div className="space-y-3 rounded-xl border border-[#b2ccff] bg-[#f5f8ff] p-3" data-testid="step-editor">
      <div className="flex items-center justify-between">
        <div className="text-[12px] font-semibold">Step {index + 1} of {n}</div>
        <div className="flex gap-1">
          <button type="button" className={iconBtn} disabled={index === 0} onClick={() => { setDef(moveStep(def, index, -1)); setSel({ kind: 'step', index: index - 1 }) }} title="Move earlier" aria-label="Move earlier"><Icon name="chevron-up" size={15} /></button>
          <button type="button" className={iconBtn} disabled={index === n - 1} onClick={() => { setDef(moveStep(def, index, 1)); setSel({ kind: 'step', index: index + 1 }) }} title="Move later" aria-label="Move later"><Icon name="chevron-down" size={15} /></button>
          <button type="button" className="rounded p-1 text-[#b42318] hover:bg-white" onClick={() => { setDef(removeStep(def, index)); setSel(null) }} title="Delete this step" aria-label="Delete this step"><Icon name="close" size={15} /></button>
        </div>
      </div>
      <Field label="Step name"><input className={inputCls} value={st.label} onChange={(e) => setDef(updateStep(def, index, { label: e.target.value }))} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Who does it"><RoleSelect value={st.role} onChange={(role: PersonaId) => setDef(updateStep(def, index, { role }))} /></Field>
        <Field label="Turnaround (days)"><input className={inputCls} type="number" min={0} placeholder="not set" value={st.tatDays ?? ''} onChange={(e) => setDef(updateStep(def, index, { tatDays: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) }))} /></Field>
      </div>
      <div>
        <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">What they can do</span>
        <div className="grid grid-cols-2 gap-1">
          {OUTCOMES.map((o) => {
            const on = st.allowedOutcomes.includes(o)
            return <button key={o} type="button" aria-pressed={on} onClick={() => setDef(toggleOutcome(def, index, o))} title={OUTCOME_HELP[o]}
              className={`rounded-lg border px-2 py-1.5 text-left text-[11.5px] ${on ? 'border-[var(--color-accent)] bg-white font-semibold text-[var(--color-accent)]' : 'border-[var(--color-border)] bg-white text-[#475467]'}`}>{on ? '✓ ' : ''}{o}</button>
          })}
        </div>
      </div>
      <Field label="Note for the team (optional)"><input className={inputCls} value={st.note ?? ''} placeholder="What happens at this step" onChange={(e) => setDef(updateStep(def, index, { note: e.target.value || undefined }))} /></Field>
      {index > 0 && !st.skipWhen && <button type="button" onClick={onAddSkip} className="text-[11.5px] font-semibold text-[var(--color-accent)]">+ Skip this step when… (adds a decision)</button>}
    </div>
  )
}

// ── THEN part ────────────────────────────────────────────────────────────────────────────────────────────────────

const THEN_CHOICES: { id: string; label: string; group: string }[] = [
  { id: 'show', label: 'Show a field or section', group: 'On the form' }, { id: 'hide', label: 'Hide a field or section', group: 'On the form' },
  { id: 'require', label: 'Make a field required', group: 'On the form' }, { id: 'optional', label: 'Make a field optional', group: 'On the form' },
  { id: 'lock', label: 'Make a field read-only', group: 'On the form' }, { id: 'unlock', label: 'Allow a field to be edited', group: 'On the form' },
  { id: 'sendBack', label: 'Send the form back to the Vendor', group: 'In the workflow' }, { id: 'deviation', label: 'Start the Deviation process', group: 'In the workflow' },
  { id: 'skipStep', label: 'Skip a step', group: 'In the workflow' }, { id: 'nextRound', label: 'Start the next round', group: 'In the workflow' },
  { id: 'allowApproval', label: 'Allow Approve', group: 'In the workflow' }, { id: 'lockForm', label: 'Lock the whole form', group: 'In the workflow' }
]
const thenId = (t: Then) => (t.type === 'field' ? t.action : t.type)

function ThenEditor({ def, then, onChange, setDef }: { def: ActivityDefinition; then: Then; onChange: (t: Then) => void; setDef: (d: ActivityDefinition) => void }) {
  const sections = [...new Set(def.fields.map((f) => f.section).filter(Boolean) as string[])]
  const tables = def.fields.filter((f) => f.type === 'table')
  const groups = [...new Set(THEN_CHOICES.map((c) => c.group))]
  const carryTable = then.type === 'nextRound' ? def.fields.find((f) => f.key === then.carry?.table) : undefined
  return (
    <div className="space-y-2">
      <select className={selectCls} value={thenId(then)} onChange={(e) => { const t = defaultThen(e.target.value, def); if (t) onChange(t) }} aria-label="What happens">
        {groups.map((g) => <optgroup key={g} label={g}>{THEN_CHOICES.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>)}
      </select>
      {then.type === 'field' && (
        <>
          <select className={selectCls} aria-label="Which field or section" value={then.target.kind === 'section' ? `s:${then.target.name}` : `f:${then.target.key}`}
            onChange={(e) => onChange({ ...then, target: e.target.value.startsWith('s:') ? { kind: 'section', name: e.target.value.slice(2) } : { kind: 'field', key: e.target.value.slice(2) } })}>
            {sections.length > 0 && <optgroup label="Sections">{sections.map((s) => <option key={s} value={`s:${s}`}>Section: {s}</option>)}</optgroup>}
            <optgroup label="Fields">{def.fields.filter((f) => !f.dataOnly).map((f) => <option key={f.key} value={`f:${f.key}`}>{f.label || f.key}</option>)}</optgroup>
          </select>
          {then.action === 'lock' && <input className={inputCls} placeholder="Tell the person why (optional)" value={then.message ?? ''} onChange={(e) => onChange({ ...then, message: e.target.value || undefined })} />}
        </>
      )}
      {then.type === 'sendBack' && <Field label="Message to the Vendor"><input className={inputCls} value={then.comment} onChange={(e) => onChange({ ...then, comment: e.target.value })} /></Field>}
      {then.type === 'deviation' && def.deviation && (
        <>
          <Field label="Pop-up title"><input className={inputCls} value={def.deviation.title} onChange={(e) => setDef({ ...def, deviation: { ...def.deviation!, title: e.target.value } })} /></Field>
          <Field label="What the PIC is asked"><input className={inputCls} value={def.deviation.message} onChange={(e) => setDef({ ...def, deviation: { ...def.deviation!, message: e.target.value } })} /></Field>
        </>
      )}
      {then.type === 'allowApproval' && <Field label="Hint while Approve is not offered"><input className={inputCls} value={def.approveHint ?? ''} placeholder="e.g. Close all open points first" onChange={(e) => setDef({ ...def, approveHint: e.target.value || undefined })} /></Field>}
      {then.type === 'skipStep' && (
        <select className={selectCls} value={then.step} onChange={(e) => onChange({ type: 'skipStep', step: Number(e.target.value) })} aria-label="Step to skip">
          {def.flow.steps.map((s, i) => (i === 0 ? null : <option key={i} value={i}>{s.label || `Step ${i + 1}`}</option>))}
        </select>
      )}
      {then.type === 'nextRound' && (
        <>
          <Field label="Table where each row is a round">
            <select className={selectCls} value={then.host} onChange={(e) => onChange({ ...then, host: e.target.value })}>{tables.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
          </Field>
          <Field label="Carry forward rows of" hint="Rows still open when the round ends are copied into the next round.">
            <select className={selectCls} value={then.carry?.table ?? ''} onChange={(e) => {
              const t = tables.find((x) => x.key === e.target.value)
              onChange({ ...then, carry: t ? { table: t.key, roundColumn: t.columns?.find((c) => c.key === 'round')?.key ?? t.columns?.find((c) => c.type === 'number')?.key ?? '', keep: (t.columns ?? []).filter((c) => c.enteredBy !== 'System' && !c.autoFill).map((c) => c.key), fromColumn: t.columns?.find((c) => c.key === 'carried')?.key } : undefined })
            }}>
              <option value="">Nothing (start an empty round)</option>
              {tables.filter((t) => t.key !== then.host).map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </Field>
          {then.carry && carryTable && (
            <>
              <Field label="Which rows count as unresolved">
                <ConditionEditor def={def} rowOf={carryTable.key} value={then.carry.when} onChange={(n) => onChange({ ...then, carry: { ...then.carry!, when: conditionUnset(n) ? undefined : n } })} />
              </Field>
              <Disclosure title="Columns copied into the next round">
                {(carryTable.columns ?? []).filter((c) => c.enteredBy !== 'System').map((c) => (
                  <label key={c.key} className="flex items-center gap-2 text-[12px]"><input type="checkbox" checked={then.carry!.keep.includes(c.key)} onChange={(e) => onChange({ ...then, carry: { ...then.carry!, keep: e.target.checked ? [...then.carry!.keep, c.key] : then.carry!.keep.filter((k) => k !== c.key) } })} />{c.label}</label>
                ))}
              </Disclosure>
            </>
          )}
        </>
      )}
    </div>
  )
}

// ── One rule ─────────────────────────────────────────────────────────────────────────────────────────────────────

export function StatementEditor({ def, s, setDef, setSel, openField, issues }: { def: ActivityDefinition; s: Statement; setDef: (d: ActivityDefinition) => void; setSel: (x: Selection) => void; openField?: (key: string) => void; issues: LogicIssue[] }) {
  const [err, setErr] = useState('')
  const commit = (when: ConditionNode | null, then: Then) => {
    const r = replaceStatement(def, s, { when, then })
    if (r.error) { setErr(r.error); return }
    setErr('')
    setDef(r.def)
    const next = readStatements(r.def).find((x) => same(x.when, when) && same(x.then, then))
    if (next) setSel({ kind: 'stmt', id: next.id })
  }
  const targetKey = s.then.type === 'field' && s.then.target.kind === 'field' ? s.then.target.key : undefined
  const issueBox = (i: LogicIssue, k: number) => <div key={k} className={`rounded-lg px-2.5 py-1.5 text-[11.5px] ${i.severity === 'error' ? 'bg-[#fef3f2] text-[#b42318]' : 'bg-[#fffaeb] text-[#b54708]'}`}>{i.message}</div>

  if (s.then.type === 'reject') {
    const t = s.then
    const f = def.fields.find((x) => x.key === t.table)
    const stage = f?.rowReview?.stages[t.stage]
    const route = stage?.rejectTo[t.routeIndex]
    return (
      <div className="space-y-2 rounded-xl border border-[#b2ccff] bg-[#f5f8ff] p-3">
        <div className="text-[12px] text-[var(--color-ink-muted)]">When {roleLabel(stage?.role ?? 'PIC')} rejects a {f?.rowNoun ?? 'row'} of “{f?.label}”, it goes:</div>
        <select className={selectCls} value={route?.to ?? 'Vendor'} onChange={(e) => setDef(setRejectRoute(def, t.table, t.stage, t.routeIndex, e.target.value as 'Close' | 'Vendor' | PersonaId))}>
          <option value="Vendor">Back to the Vendor</option><option value="Close">Closed</option>
          {[...new Set(def.flow.steps.map((x) => x.role))].filter((r) => r !== 'Vendor' && r !== stage?.role).map((r) => <option key={r} value={r}>Back to {roleLabel(r)}</option>)}
        </select>
        {issues.map(issueBox)}
      </div>
    )
  }
  return (
    <div className="space-y-3 rounded-xl border border-[#b2ccff] bg-[#f5f8ff] p-3" data-testid="statement-editor">
      <WordsBox key={`${s.id}`} def={def} s={s} onApply={(when, then) => commit(when, then)} />
      <div>
        <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wide text-[#175cd3]">If</span>
        <ConditionEditor def={def} value={s.when} onChange={(n) => commit(n, s.then)} />
      </div>
      <div>
        <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wide text-[#175cd3]">Then</span>
        <ThenEditor def={def} then={s.then} onChange={(t) => commit(s.when, t)} setDef={setDef} />
      </div>
      <div className="rounded-lg bg-white/70 px-2.5 py-2 text-[11.5px] leading-snug text-[var(--color-ink-muted)]"><b className="text-[var(--color-text)]">What this does.</b> {explain(s, def)}</div>
      {issues.map(issueBox)}
      {err && <div className="rounded-lg bg-[#fef3f2] px-2.5 py-1.5 text-[11.5px] text-[#b42318]">{err}</div>}
      <div className="flex items-center justify-between">
        {targetKey && openField
          ? <button type="button" className="text-[11.5px] font-semibold text-[var(--color-accent)]" onClick={() => openField(targetKey)}>Open this field in the form designer</button>
          : <span />}
        <Button variant="ghost" size="sm" onClick={() => { setDef(removeStatement(def, s)); setSel(null) }} className="!text-[#b42318]">Delete rule</Button>
      </div>
    </div>
  )
}

/**
 * The rule as one editable sentence. It always shows the rule as it stands (edits in the controls below appear here at
 * once); a changed sentence is read back and applied, and only when it means something different.
 */
function WordsBox({ def, s, onApply }: { def: ActivityDefinition; s: Statement; onApply: (when: ConditionNode | null, then: Then) => void }) {
  const x = sentence(s, def)
  const current = `IF ${x.ifText}, THEN ${x.thenText}`
  const [text, setText] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const shown = text ?? current
  function apply() {
    if (text === null || text.trim() === current) { setText(null); return }
    const p = parseSentence(def, text)
    if (!p.ok) { setMsg({ ok: false, text: p.message }); return }
    if (p.candidate.then.type === 'reject') { setMsg({ ok: false, text: 'Change where a rejected row goes with the choice below.' }); return }
    if (sameCondition(p.candidate.when, s.when) && same(p.candidate.then, s.then)) { setText(null); setMsg({ ok: true, text: 'Same rule, nothing changed.' }); return }
    onApply(p.candidate.when, p.candidate.then)
    setText(null)
    setMsg({ ok: true, text: 'Updated from your sentence.' })
  }
  if (!conditionEditable(s.when, def)) {
    return <div className="rounded-lg bg-white/70 px-2.5 py-2 text-[12px] leading-snug"><b className="text-[#175cd3]">IF</b> {x.ifText}, <b className="text-[#175cd3]">THEN</b> {x.thenText}. <span className="text-[11px] text-[var(--color-muted)]">(Part of this condition is kept as it is, so it is edited with the controls below.)</span></div>
  }
  return (
    <div>
      <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wide text-[#175cd3]">In words</span>
      <textarea className={`${inputCls} h-auto min-h-[52px] py-1.5 leading-snug`} value={shown} aria-label="The rule in words"
        onChange={(e) => { setText(e.target.value); setMsg(null) }} onBlur={apply} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); apply() } if (e.key === 'Escape') { setText(null); setMsg(null) } }} />
      {text !== null && text !== current && <div className="mt-1 text-[11px] text-[var(--color-muted)]">Press Enter to apply, Esc to undo.</div>}
      {msg && <div className={`mt-1 rounded-lg px-2.5 py-1 text-[11.5px] ${msg.ok ? 'bg-[#ecfdf3] text-[#067647]' : 'bg-[#fef3f2] text-[#b42318]'}`}>{msg.text}</div>}
    </div>
  )
}

export function RuleRow({ s, def, selected, linked, issues, onSelect }: { s: Statement; def: ActivityDefinition; selected: boolean; linked: boolean; issues: LogicIssue[]; onSelect: () => void }) {
  const x = sentence(s, def)
  const incomplete = s.then.type !== 'reject' && conditionUnset(s.when ?? undefined)
  const err = issues.some((i) => i.severity === 'error')
  return (
    <button type="button" onClick={onSelect} aria-pressed={selected} data-rule={s.id}
      className={`block w-full rounded-xl border px-3 py-2 text-left transition ${selected ? 'border-[var(--color-accent)] bg-[#f5f8ff]' : linked ? 'border-[#93b4ff] bg-[#fafcff]' : 'border-[var(--color-border)] bg-white hover:bg-[var(--color-surface)]'}`}>
      <div className="mb-0.5 flex items-center gap-1.5">
        <Pill tone={err ? 'danger' : issues.length ? 'warning' : 'accent'}>{KIND_LABEL[s.then.type]}</Pill>
        {incomplete && <Pill tone="warning">needs a condition</Pill>}
        {issues.length > 0 && !incomplete && <Pill tone={err ? 'danger' : 'warning'}>{issues.length} to check</Pill>}
      </div>
      <div className="text-[12.5px] leading-snug text-[var(--color-text)]"><b className="text-[#175cd3]">IF</b> {x.ifText}, <b className="text-[#175cd3]">THEN</b> {x.thenText}.</div>
    </button>
  )
}
