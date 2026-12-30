/**
 * Form Designer, right panel: the selected field's settings. Common settings first; the rest folded away
 * (progressive disclosure). Every change is written to the field at once, so the preview follows as you type. Settings
 * the Studio cannot change yet are listed as kept (they are saved exactly as they are).
 */
import { useState } from 'react'
import { blockOf } from './blockKit'
import type { ActivityDefinition, FieldDefinition, TableColumn, ValidationRule } from '../../domain'
import { Button, Icon } from '../../components'
import { useQAStore } from '../../store/qaStore'
import type { PersonaId } from '../../store/personaStore'
import { conditionUnset } from '../../engine/rules'
import type { RuleExtra } from '../../engine/rules'
import { CalcEditor } from './CalcEditor'
import { ColumnSettings, KeyBox } from './ColumnSettings'
import { autoKindOf, ensureRoundNumber, ensureRowNumber, lockedUntilFilled, tableBehaviour } from './cellKit'
import { keptFieldSettings } from './coverage'
import { COLUMN_TYPES, OWNER_ROLES, TYPE_LABEL, addReviewStep, addRowReviewer, newColumn, ownerLabel, removeRowReviewer, setupRounds, usedBy } from './fieldKit'
import { addStatement, emptyCondition, readStatements, removeStatement, roleLabel, sentence } from './logic'
import type { FieldAction, Statement } from './logic'
import { ConditionEditor, Disclosure, Field, KeptNote, Pill, RoleChips, RoleSelect, OptSwitch, Switch, inputCls, selectCls } from './ui'
import { names } from './words'
import { SpecRows } from './SpecSettings'
import { CARRY_LABELS, FIELD_DEDICATED, NEXTROW_LABELS, ROWREVIEW_DEDICATED, ROWREVIEW_LABELS, STAGE_FIRST, STAGE_LABELS, TABLE_DEDICATED, TABLE_DISPLAY, TABLE_DISPLAY_LABELS } from './studioKeys'

const SOURCES: { id: FieldDefinition['source']; label: string }[] = [
  { id: 'manual', label: 'Typed in by a person' }, { id: 'calculated', label: 'Worked out by the system' }, { id: 'sap', label: 'Fetched from SAP' },
  { id: 'enovia', label: 'Fetched from ENOVIA' }, { id: 'edoc', label: 'Fetched from E-Doc' }, { id: 'regapp', label: 'Fetched from Regulatory App' }, { id: 'upload', label: 'Uploaded file' },
  { id: 'dropdown', label: 'Picked from a list' }, { id: 'mapping', label: 'Looked up from a mapping' }, { id: 'mail', label: 'Taken from a mail' }
]
const KPI: { id: string; label: string }[] = [{ id: '', label: 'Plain value' }, { id: 'status', label: 'Status (OK / NG …)' }, { id: 'count', label: 'Count' }, { id: 'percentage', label: 'Percentage' }, { id: 'date', label: 'Date / timeline' }, { id: 'category', label: 'Category for grouping' }]
const QUICK: { action: FieldAction; label: string }[] = [{ action: 'show', label: 'Show only when…' }, { action: 'require', label: 'Required when…' }, { action: 'lock', label: 'Read-only when…' }, { action: 'hide', label: 'Hide when…' }]
const CALC_TYPES: { id: FieldDefinition['type']; label: string }[] = [{ id: 'number', label: 'A number' }, { id: 'percent', label: 'A percentage' }, { id: 'dropdown', label: 'One of a list (a status)' }, { id: 'text', label: 'Text' }, { id: 'date', label: 'A date' }, { id: 'flag', label: 'Yes / no flag' }]
const ROLES = OWNER_ROLES.filter((r) => r !== 'System') as PersonaId[]

const linesToList = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)

function OptionsEditor({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  // Kept as text while typing so a blank line can be added; written back as a list.
  const [text, setText] = useState(value.join('\n'))
  return <textarea className={`${inputCls} h-24 py-1.5`} value={text} onChange={(e) => { setText(e.target.value); onChange(linesToList(e.target.value)) }} aria-label="Choices, one per line" />
}

/** Sets keys, and removes the ones given as undefined (so nothing is left behind as an empty setting). */
function withPatch<T extends object>(x: T, p: Partial<T>): T {
  const out = { ...x, ...p }
  for (const k of Object.keys(p) as (keyof T)[]) if (p[k] === undefined) delete out[k]
  return out
}

function TableSettings({ def, f, patch, setDef, activityId }: { def: ActivityDefinition; f: FieldDefinition; patch: (p: Partial<FieldDefinition>) => void; setDef: (d: ActivityDefinition) => void; activityId: string }) {
  const n = names(def)
  const cols = f.columns ?? []
  // A column whose saved name just changed keeps its settings open under the new name.
  const [renamedCol, setRenamedCol] = useState<string | null>(null)
  const setCols = (next: TableColumn[]) => patch({ columns: next })
  const reviewers = f.rowReview?.stages ?? []
  const roles = [...new Set(def.flow.steps.map((s) => s.role))].filter((r) => r !== f.enteredBy && !reviewers.some((s) => s.role === r))
  const [reviewerRole, setReviewerRole] = useState<PersonaId>(roles[0] ?? 'PIC')
  const [roundsMsg, setRoundsMsg] = useState('')
  const isRoundHost = !!f.nextRow
  const carriedInto = def.fields.find((x) => x.nextRow?.carry?.table === f.key)
  const otherTables = def.fields.filter((x) => x.type === 'table' && x.key !== f.key)
  const [roundTable, setRoundTable] = useState(otherTables.find((x) => !x.nextRow)?.key ?? '')
  const rr = f.rowReview
  const setRR = (p: Partial<NonNullable<FieldDefinition['rowReview']>>) => rr && patch({ rowReview: withPatch(rr, p) })
  const hasRound = cols.some((c) => autoKindOf(c, def) === 'round')
  const hasNumber = cols.some((c) => autoKindOf(c, def) === 'number')
  const behaviour = tableBehaviour(f, def)
  const replace = (v: Record<string, unknown>) => setDef({ ...def, fields: def.fields.map((x) => (x.key === f.key ? (v as unknown as FieldDefinition) : x)) })
  const fObj = f as unknown as Record<string, unknown>
  return (
    <>
      <div>
        <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">Columns</span>
        <div className="space-y-1.5">
          {cols.map((c, i) => (
            <ColumnSettings key={c.key} def={def} setDef={setDef} table={f} col={c} first={i === 0} last={i === cols.length - 1} activityId={activityId}
              startOpen={c.key === renamedCol} onRenamed={setRenamedCol}
              onRemove={() => setCols(cols.filter((x) => x.key !== c.key))}
              onMove={(d) => { const m = [...cols]; const j = i + d; [m[i], m[j]] = [m[j], m[i]]; setCols(m) }} />
          ))}
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {COLUMN_TYPES.slice(0, 5).map((t) => <button key={t.id} type="button" className="rounded-full border border-[var(--color-border)] bg-white px-2 py-0.5 text-[11px] hover:border-[var(--color-accent)]" onClick={() => setCols([...cols, newColumn(def, t.label === 'Short text' ? 'New column' : t.label, t.id, f.enteredBy)])}>+ {t.label}</button>)}
          {!hasNumber && <button type="button" className="rounded-full border border-[var(--color-border)] bg-white px-2 py-0.5 text-[11px] hover:border-[var(--color-accent)]" title="e.g. NG point 1, 2, 3 …" onClick={() => { const c = newColumn(def, `${f.rowNoun ?? 'Row'} number`, 'number', 'System'); setDef(ensureRowNumber({ ...def, fields: def.fields.map((x) => (x.key === f.key ? { ...x, columns: [c, ...cols] } : x)) }, f.key, c.key)) }}>+ Automatic number</button>}
          {!hasRound && <button type="button" className="rounded-full border border-[var(--color-border)] bg-white px-2 py-0.5 text-[11px] hover:border-[var(--color-accent)]" onClick={() => { const c = newColumn(def, 'Round', 'number', 'System'); setDef(ensureRoundNumber({ ...def, fields: def.fields.map((x) => (x.key === f.key ? { ...x, columns: [c, ...cols] } : x)) }, f.key, c.key)) }}>+ Round number</button>}
        </div>
      </div>
      <Field label="One row is called" hint="Used in buttons and messages, e.g. “Add point”."><input className={inputCls} value={f.rowNoun ?? ''} placeholder="row" onChange={(e) => patch({ rowNoun: e.target.value || undefined })} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Rows ready to fill"><input type="number" min={0} className={inputCls} value={f.minRows ?? ''} placeholder="0" onChange={(e) => patch({ minRows: e.target.value ? Number(e.target.value) : undefined })} /></Field>
        <Field label="At most"><input type="number" min={1} className={inputCls} value={f.maxRows ?? ''} placeholder="no limit" onChange={(e) => patch({ maxRows: e.target.value ? Number(e.target.value) : undefined })} /></Field>
      </div>
      <OptSwitch value={f.logRows} onChange={(v) => patch({ logRows: v })} label="Keep a history of changes in every row" />

      <Disclosure title="How rows behave" defaultOpen={behaviour.length > 0} badge={behaviour.length ? <Pill tone="accent">{behaviour.length}</Pill> : undefined}>
        <OptSwitch value={f.lockSubmittedCells} onChange={(v) => patch({ lockSubmittedCells: v, ...(v ? {} : { keepSubmittedOnSendBack: undefined }) })} label="What each role submits stays as submitted" hint="Cells are read-only for their owner once sent; open again when the form comes back for correction." />
        {f.lockSubmittedCells && <OptSwitch value={f.keepSubmittedOnSendBack} onChange={(v) => patch({ keepSubmittedOnSendBack: v })} label="…also when the form is sent back" hint="e.g. the vendor’s first inspection date, kept for traceability." />}
        <OptSwitch value={f.lockEarlierRows} onChange={(v) => patch({ lockEarlierRows: v, ...(v ? {} : { earlierRowsOpenUntilDone: undefined }) })} label="Only the latest row can be changed" hint="Earlier rows (rounds) are kept as history." />
        {f.lockEarlierRows && <OptSwitch value={f.earlierRowsOpenUntilDone} onChange={(v) => patch({ earlierRowsOpenUntilDone: v })} label="…but an earlier row stays open until it is complete" />}
        <Field label="Who can add rows" hint="None chosen: anyone who fills a column."><RoleChips roles={ROLES} value={f.addRowsBy ?? []} onChange={(rs) => patch({ addRowsBy: rs.length ? (rs as PersonaId[]) : undefined })} /></Field>
        <Field label="Show rows under a heading per"><select className={selectCls} value={f.groupRowsBy ?? ''} onChange={(e) => patch({ groupRowsBy: e.target.value || undefined })}><option value="">No headings</option>{cols.map((c) => <option key={c.key} value={c.key}>{n.column(f.key, c.key)}</option>)}</select></Field>
      </Disclosure>

      <Disclosure title="Approval of each row" defaultOpen={reviewers.length > 0} badge={reviewers.length ? <Pill tone="accent">{reviewers.length}</Pill> : undefined}>
        {reviewers.map((s) => (
          <div key={s.role} className="flex items-center justify-between rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-[12px]">
            <span><b>{roleLabel(s.role)}</b> accepts or rejects each {f.rowNoun ?? 'row'}. Rejected → {s.rejectTo.map((r) => (r.to === 'Close' ? 'closed' : roleLabel(r.to))).join(' or ')}</span>
            <button type="button" className="text-[#98a2b3] hover:text-[#b42318]" onClick={() => setDef(removeRowReviewer(def, f.key, s.role))} aria-label={`Remove ${s.role} review`}><Icon name="close" size={13} /></button>
          </div>
        ))}
        <div className="flex gap-1.5">
          <RoleSelect value={reviewerRole} onChange={setReviewerRole} exclude={[f.enteredBy, ...reviewers.map((s) => s.role)]} />
          <Button size="sm" variant="secondary" onClick={() => setDef(addRowReviewer(def, f.key, reviewerRole))}>Add reviewer</Button>
          <Button size="sm" variant="ghost" onClick={() => setDef(addReviewStep(def, f.key, reviewerRole))} title="Uses the decision and remark columns already in the table (no new columns)">…using existing columns</Button>
        </div>
        {rr && (
          <>
            <OptSwitch value={rr.sendEachRow} onChange={(v) => setRR({ sendEachRow: v })} label="Each row is sent to the reviewer on its own" hint="No need to submit the whole form first." />
            <OptSwitch value={rr.reviewerAddsRows} onChange={(v) => setRR({ reviewerAddsRows: v })} label="Reviewers can add their own rows" hint="e.g. the PIC raises NG points; the vendor completes them." />
            <OptSwitch value={rr.approveWhenClosed} defaultOn onChange={(v) => setRR({ approveWhenClosed: v })} label="The form is approved once every row is accepted" hint="Off when more follows (e.g. a re-inspection)." />
            <Field label="A rejected row goes again only after changing"><RoleChips roles={cols.map((c) => c.key)} labelOf={(k) => n.column(f.key, k)} value={rr.mustChangeOnResend ?? []} onChange={(ks) => setRR({ mustChangeOnResend: ks.length ? ks : undefined })} /></Field>
            {rr.stages.map((st, si) => (
              <Disclosure key={si} title={`Review step ${si + 1}: ${roleLabel(st.role)}`} badge={<Pill>{Object.keys(st).length} settings</Pill>}>
                <SpecRows schema="stage" value={st} c={{ def, rowOf: f.key }} keys={STAGE_FIRST} addable labels={STAGE_LABELS}
                  onChange={(v) => setRR({ stages: rr.stages.map((x, j) => (j === si ? (v as typeof st) : x)) })} />
                <SpecRows schema="stage" value={st} c={{ def, rowOf: f.key }} addable exclude={STAGE_FIRST} labels={STAGE_LABELS}
                  onChange={(v) => setRR({ stages: rr.stages.map((x, j) => (j === si ? (v as typeof st) : x)) })} />
              </Disclosure>
            ))}
            <Disclosure title="More review settings">
              <SpecRows schema="rowReview" value={rr} c={{ def, rowOf: f.key }} addable exclude={ROWREVIEW_DEDICATED} labels={ROWREVIEW_LABELS} onChange={(v) => patch({ rowReview: v as NonNullable<FieldDefinition['rowReview']> })} />
            </Disclosure>
          </>
        )}
        <div className="text-[11px] text-[var(--color-muted)]">Change where rejected rows go in the If–Then rules.</div>
      </Disclosure>

      <Disclosure title="Rounds and carry-forward" defaultOpen={isRoundHost || !!carriedInto}>
        {isRoundHost && <div className="rounded-lg bg-[#f5f8ff] px-2.5 py-2 text-[12px]">Each row of this table is one round. {f.nextRow?.carry ? <>Open rows of “{n.field(f.nextRow.carry.table)}” carry into the next round.</> : 'Nothing is carried between rounds.'} When a round starts is set in the If–Then rules (“Next round”).</div>}
        {carriedInto && <div className="rounded-lg bg-[#f5f8ff] px-2.5 py-2 text-[12px]">Unresolved rows of this table move into the next round of “{n.field(carriedInto.key)}”. Its round settings are below.</div>}
        {(isRoundHost || carriedInto) && (() => {
          const host = isRoundHost ? f : carriedInto!
          const nr = host.nextRow!
          const setHost = (next: NonNullable<FieldDefinition['nextRow']>) => setDef({ ...def, fields: def.fields.map((x) => (x.key === host.key ? { ...x, nextRow: next } : x)) })
          return (
            <div className="space-y-2">
              <SpecRows schema="nextRow" value={nr} onChange={(v) => setHost(v as NonNullable<FieldDefinition['nextRow']>)} c={{ def, rowOf: host.key }} keys={['keepWhile', 'sendBack']} addable labels={NEXTROW_LABELS} />
              {nr.carry && (
                <div className="rounded-lg border border-[var(--color-border)] bg-white p-2">
                  <div className="mb-1.5 text-[11.5px] font-semibold">Points carried into the next round</div>
                  <SpecRows schema="carry" value={nr.carry} onChange={(v) => setHost({ ...nr, carry: v as NonNullable<NonNullable<FieldDefinition['nextRow']>['carry']> })} c={{ def, rowOf: nr.carry.table }} addable exclude={['table']} labels={CARRY_LABELS} />
                </div>
              )}
            </div>
          )
        })()}
        {!isRoundHost && !carriedInto && (
          <>
            <div className="text-[12px] text-[var(--color-ink-muted)]">Use when the work repeats (e.g. inspection, then re-inspection) and open items must follow into the next round.</div>
            <Field label="Rounds are recorded in">
              <select className={selectCls} value={roundTable} onChange={(e) => setRoundTable(e.target.value)}>
                <option value="">A new table “Inspection rounds”</option>
                {otherTables.filter((x) => !x.nextRow).map((x) => <option key={x.key} value={x.key}>{n.field(x.key)}</option>)}
              </select>
            </Field>
            <Button size="sm" variant="secondary" onClick={() => {
              const r = setupRounds(def, { hostLabel: 'Inspection rounds', hostKey: roundTable || undefined, itemsKey: f.key, repeatValue: 'NG' })
              if (r.error) setRoundsMsg(r.error); else { setRoundsMsg('Done: a new round starts when a round ends NG, and open rows are carried into it.'); setDef(r.def) }
            }}>Run this table in rounds</Button>
          </>
        )}
        {roundsMsg && <div className="text-[11.5px] text-[#067647]">{roundsMsg}</div>}
      </Disclosure>

      <Disclosure title="Round cards, summary and status" defaultOpen={TABLE_DISPLAY.some((k) => fObj[k] !== undefined)}>
        <div className="text-[11px] text-[var(--color-muted)]">How the rounds are shown: a card per round (with the inspection of that round inside it), a summary of the points above them, a progress bar, and a coloured status per row.</div>
        <SpecRows schema="field" value={fObj} c={{ def, rowOf: f.key }} keys={TABLE_DISPLAY} addable labels={TABLE_DISPLAY_LABELS} onChange={replace} />
      </Disclosure>
    </>
  )
}

export function FieldInspector({ def, setDef, fieldKey, onDeleted, onGoToRule, activityId, sample, onRenamed }: {
  def: ActivityDefinition; setDef: (d: ActivityDefinition) => void; fieldKey: string; onDeleted: () => void; onGoToRule: (id: string) => void; activityId: string
  /** The field's saved name changed: keep it selected under its new name. */
  onRenamed?: (newKey: string) => void
  /** The answers typed into the form preview, to try calculations on. */
  sample?: { answers: Record<string, any>; extra?: RuleExtra }
}) {
  const f = def.fields.find((x) => x.key === fieldKey)
  const masterLists = useQAStore((s) => s.masterLists)
  const entries = useQAStore((s) => s.entries)
  const published = useQAStore((s) => s.activities.some((a) => a.id === activityId))
  const [confirmDel, setConfirmDel] = useState(false)
  const [quick, setQuick] = useState<FieldAction | 'until' | null>(null)
  if (!f) return null
  const n = names(def)
  const patch = (p: Partial<FieldDefinition>) => setDef({ ...def, fields: def.fields.map((x) => (x.key === f.key ? withPatch(x, p) : x)) })
  const replaceField = (v: Record<string, unknown>) => setDef({ ...def, fields: def.fields.map((x) => (x.key === f.key ? (v as unknown as FieldDefinition) : x)) })
  const stmts = readStatements(def).filter((s) => s.then.type === 'field' && (s.then.target.kind === 'field' ? s.then.target.key === f.key : s.then.target.name === f.section))
  const readers = usedBy(def, f.key)
  const withData = entries.some((e) => e.activityId === activityId && e.values && e.values[f.key] !== undefined && e.values[f.key] !== '')
  const calc = f.source === 'calculated'
  const choice = f.type === 'dropdown' || f.type === 'multiSelect'
  const sections = [...new Set(def.fields.map((x) => x.section).filter(Boolean) as string[])]
  const rules = def.validationRules ?? []
  const vFuture = rules.find((r) => r.type === 'notFuture' && r.field === f.key)
  const vMrd = rules.find((r) => r.type === 'compare' && r.field === f.key && r.compareTo?.kind === 'mrd')
  const setValidation = (id: string, rule: ValidationRule | null) => setDef({ ...def, validationRules: [...rules.filter((r) => r.id !== id), ...(rule ? [rule] : [])] })
  const kept = keptFieldSettings(f)
  const others = def.fields.filter((x) => x.key !== f.key && x.type !== 'table' && !x.dataOnly)

  function addQuick(action: FieldAction, when = emptyCondition(), message?: string) {
    const r = addStatement(def, { when, then: { type: 'field', action, target: { kind: 'field', key: f!.key }, ...(message ? { message } : {}) } })
    if (!r.error) setDef(r.def)
    setQuick(null)
  }
  function remove() {
    // A field that already holds saved data, or that is in a published activity, is hidden from the form, not removed.
    if (withData || published) patch({ hiddenFromForm: true })
    else { setDef({ ...def, fields: def.fields.filter((x) => x.key !== f!.key) }); onDeleted() }
    setConfirmDel(false)
  }

  return (
    <div className="space-y-3" data-testid="field-inspector">
      <div className="flex flex-wrap items-center gap-1.5">
        <Pill tone="accent">{TYPE_LABEL[f.type] ?? f.type}{calc ? ' · worked out by the system' : ''}</Pill>
        {f.hiddenFromForm && <Pill tone="warning">Not on the form</Pill>}
        {kept.length > 0 && <Pill>{kept.length} kept as is</Pill>}
      </div>
      <Field label="Name on the form"><input className={inputCls} value={f.label} autoFocus onChange={(e) => patch({ label: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Filled in by"><select className={selectCls} value={f.enteredBy} onChange={(e) => patch({ enteredBy: e.target.value as PersonaId | 'System' })}>{OWNER_ROLES.map((r) => <option key={r} value={r}>{ownerLabel(r)}</option>)}</select></Field>
        <Field label="Section">
          <select className={selectCls} value={f.section ?? ''} onChange={(e) => { if (e.target.value === '__new') { const s = window.prompt('Name of the new section'); if (s?.trim()) patch({ section: s.trim() }) } else patch({ section: e.target.value || undefined }) }}>
            <option value="">No section</option>{sections.map((s) => <option key={s} value={s}>{s}</option>)}<option value="__new">New section…</option>
          </select>
        </Field>
      </div>
      {f.type !== 'table' && !calc && <Switch checked={f.mandatory} onChange={(v) => patch({ mandatory: v })} label="Required" hint="The form cannot be submitted without it." />}
      {f.type === 'table' && <Switch checked={f.mandatory} onChange={(v) => patch({ mandatory: v })} label="At least one row is required" />}
      {calc && f.type !== 'table' && (
        <Field label="Gives">
          <select className={selectCls} value={f.type} onChange={(e) => { const type = e.target.value as FieldDefinition['type']; patch({ type, ...(type === 'dropdown' && !f.options?.length ? { options: ['Open', 'Closed'] } : {}) }) }}>{CALC_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}{!CALC_TYPES.some((t) => t.id === f.type) && <option value={f.type}>{TYPE_LABEL[f.type] ?? f.type}</option>}</select>
        </Field>
      )}
      {!calc && f.type !== 'table' && (
        <Field label="Kind of field" hint={withData ? 'Entries already hold values for it; its kind is kept.' : undefined}>
          <select className={selectCls} value={f.type} disabled={withData} onChange={(e) => { const type = e.target.value as FieldDefinition['type']; patch({ type, ...((type === 'dropdown' || type === 'multiSelect') && !f.options?.length ? { options: ['Option 1', 'Option 2'] } : {}) }) }}>
            {Object.entries(TYPE_LABEL).filter(([t]) => t !== 'table').map(([t, l]) => <option key={t} value={t}>{l}</option>)}
            {!(f.type in TYPE_LABEL) && <option value={f.type}>{f.type}</option>}
          </select>
        </Field>
      )}
      {choice && !f.optionsFrom && <Field label={calc ? 'Possible values (one per line)' : 'Choices (one per line)'}><OptionsEditor key={f.key} value={f.options ?? []} onChange={(options) => patch({ options })} /></Field>}
      {choice && !calc && (
        <Field label="Or take the choices from a list" hint="Lists are kept in Governance → Master lists.">
          <select className={selectCls} value={f.optionsFrom ?? ''} onChange={(e) => patch({ optionsFrom: e.target.value || undefined })}><option value="">Use the choices above</option>{masterLists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
        </Field>
      )}
      {f.type === 'reasonRemark' && (
        <Field label="Reasons come from"><select className={selectCls} value={f.reasonRemark?.listId ?? ''} onChange={(e) => patch({ reasonRemark: { ...(f.reasonRemark ?? { remark: 'whenOthers' }), listId: e.target.value } })}><option value="">Choose a list…</option>{masterLists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
      )}
      {calc && f.type !== 'table' && (
        <div>
          <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">How it is worked out</span>
          <CalcEditor def={def} calc={f.calc} options={f.options} fieldKey={f.key} sample={sample} onChange={(c) => patch({ calc: c })} />
          <div className="mt-2"><Switch checked={!f.hiddenFromForm} onChange={(v) => patch({ hiddenFromForm: v ? undefined : true })} label="Show it on the form" hint="Off: a hidden helper, used by rules, other calculations, dashboards and lists." /></div>
        </div>
      )}

      {f.type === 'table' && <TableSettings def={def} f={f} patch={patch} setDef={setDef} activityId={activityId} />}

      <Disclosure title="When it shows, is required or is locked" defaultOpen={stmts.length > 0} badge={stmts.length ? <Pill tone="accent">{stmts.length}</Pill> : undefined}>
        {stmts.map((s: Statement) => { const x = sentence(s, def); return (
          <div key={s.id} className="flex items-start gap-1.5 rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-[12px]">
            <button type="button" className="flex-1 text-left hover:text-[var(--color-accent)]" onClick={() => onGoToRule(s.id)}><b className="text-[#175cd3]">IF</b> {x.ifText}, <b className="text-[#175cd3]">THEN</b> {x.thenText}</button>
            <button type="button" className="text-[#98a2b3] hover:text-[#b42318]" onClick={() => setDef(removeStatement(def, s))} aria-label="Remove rule"><Icon name="close" size={13} /></button>
          </div>
        ) })}
        {quick === 'until' ? <UntilRule def={def} others={others} onDone={(keys) => addQuick('lock', lockedUntilFilled(keys), `Opens once ${keys.map((k) => `“${n.field(k)}”`).join(' and ')} ${keys.length > 1 ? 'are' : 'is'} filled in.`)} onCancel={() => setQuick(null)} />
          : quick ? (
            <div className="space-y-2 rounded-lg border border-[#b2ccff] bg-[#f5f8ff] p-2">
              <div className="text-[11.5px] font-semibold">{QUICK.find((q) => q.action === quick)?.label}</div>
              <QuickRule def={def} onDone={(c) => addQuick(quick, c)} onCancel={() => setQuick(null)} />
            </div>
          ) : (
            <div className="flex flex-wrap gap-1">
              {QUICK.map((q) => <button key={q.action} type="button" onClick={() => setQuick(q.action)} className="rounded-full border border-[var(--color-border)] bg-white px-2 py-0.5 text-[11px] hover:border-[var(--color-accent)]">+ {q.label}</button>)}
              <button type="button" onClick={() => setQuick('until')} className="rounded-full border border-[var(--color-border)] bg-white px-2 py-0.5 text-[11px] hover:border-[var(--color-accent)]">+ Locked until another field is filled in…</button>
            </div>
          )}
      </Disclosure>

      <Disclosure title="Who fills it in, sees it and changes it" defaultOpen={!!(f.enteredByRule || f.hiddenFrom || f.lockOnceSubmitted)}>
        <Field label="Who fills it in depends on the answers?">
          {f.enteredByRule ? (
            <div className="space-y-1.5 rounded-lg border border-[var(--color-border)] bg-white p-2">
              <div className="flex items-center gap-1.5 text-[12px]"><select className={`${selectCls} w-40`} value={f.enteredByRule.role} onChange={(e) => patch({ enteredByRule: { ...f.enteredByRule!, role: e.target.value as PersonaId | 'System' } })}>{OWNER_ROLES.map((r) => <option key={r} value={r}>{ownerLabel(r)}</option>)}</select>fills it in when</div>
              <ConditionEditor def={def} value={f.enteredByRule.when} onChange={(w) => patch({ enteredByRule: { ...f.enteredByRule!, when: w } })} />
              <div className="flex items-center gap-1.5 text-[12px]">otherwise<select className={`${selectCls} w-40`} value={f.enteredByRule.otherwise ?? f.enteredBy} onChange={(e) => patch({ enteredByRule: { ...f.enteredByRule!, otherwise: e.target.value as PersonaId | 'System' } })}>{OWNER_ROLES.map((r) => <option key={r} value={r}>{ownerLabel(r)}</option>)}</select></div>
              <button type="button" className="text-[11px] text-[#b42318]" onClick={() => patch({ enteredByRule: undefined })}>Always the same role</button>
            </div>
          ) : <button type="button" className="text-[11.5px] font-semibold text-[var(--color-accent)]" onClick={() => patch({ enteredByRule: { when: emptyCondition(), role: f.enteredBy === 'PIC' ? 'Vendor' : 'PIC', otherwise: f.enteredBy } })}>+ A different role when…</button>}
        </Field>
        <OptSwitch value={f.visibleToVendor} checked={f.enteredBy === 'Vendor' || !!f.visibleToVendor} onChange={(v) => patch({ visibleToVendor: v })} label="The Vendor can see it" hint={f.enteredBy === 'Vendor' ? 'The Vendor fills it in, so they always see it.' : undefined} />
        <Field label="Hidden from these roles" hint="e.g. the vendor’s values from the PIC until the PIC has entered their own.">
          <RoleChips roles={ROLES} value={f.hiddenFrom?.roles ?? []} onChange={(rs) => patch({ hiddenFrom: rs.length ? { ...(f.hiddenFrom ?? {}), roles: rs as PersonaId[] } : undefined })} />
        </Field>
        {f.hiddenFrom && <Field label="…while"><ConditionEditor def={def} value={f.hiddenFrom.when} onChange={(w) => patch({ hiddenFrom: withPatch(f.hiddenFrom!, { when: conditionUnset(w) ? undefined : w }) })} /></Field>}
        <Field label="Others who may also change it"><RoleChips roles={ROLES.filter((r) => r !== f.enteredBy)} value={f.alsoEditableBy ?? []} onChange={(rs) => patch({ alsoEditableBy: rs.length ? (rs as PersonaId[]) : undefined })} /></Field>
        <OptSwitch value={f.lockOnceSubmitted} onChange={(v) => patch({ lockOnceSubmitted: v })} label="Locked for everyone once submitted, also when sent back" hint="e.g. Inspection applicability: what follows depends on it." />
        <OptSwitch value={f.alwaysEditable} onChange={(v) => patch({ alwaysEditable: v })} label="Can still be changed after approval" />
        <OptSwitch value={f.requiredOnSubmit} onChange={(v) => patch({ requiredOnSubmit: v })} label="Needed only to send the form on" hint="A draft can be saved without it." />
      </Disclosure>

      {f.type === 'date' && !calc && (
        <Disclosure title="Filled in automatically" defaultOpen={!!f.stampDateWhen}>
          <Switch checked={!!f.stampDateWhen} onChange={(v) => patch({ stampDateWhen: v ? emptyCondition() : undefined })} label="Today’s date is written when…" hint="e.g. the day the activity closed; kept from then on." />
          {f.stampDateWhen && <ConditionEditor def={def} value={f.stampDateWhen} onChange={(w) => patch({ stampDateWhen: w })} />}
        </Disclosure>
      )}

      {(f.type === 'date' || f.type === 'number' || f.type === 'percent') && !calc && (
        <Disclosure title="Checks" defaultOpen={!!(vFuture || vMrd)}>
          {f.type === 'date' && <Switch checked={!!vFuture} onChange={(v) => setValidation(`v-${f.key}-future`, v ? { id: `v-${f.key}-future`, scope: 'fields', left: [], op: '=', right: [], type: 'notFuture', field: f.key, severity: 'block' } : null)} label="Cannot be a future date" />}
          {f.type === 'date' && <Switch checked={!!vMrd} onChange={(v) => setValidation(`v-${f.key}-mrd`, v ? { id: `v-${f.key}-mrd`, scope: 'fields', left: [], op: '<=', right: [], type: 'compare', field: f.key, compareTo: { kind: 'mrd' }, severity: 'warn' } : null)} label="Warn when it is after the MRD" />}
          {f.type !== 'date' && <div className="text-[11.5px] text-[var(--color-muted)]">Totals that must match (e.g. OK + NG = Total) are set under Status &amp; tracking → Other activity settings → “Checks on save / submit”.</div>}
        </Disclosure>
      )}

      <Disclosure title="Where the value comes from">
        <Field label="Source"><select className={selectCls} value={f.source} onChange={(e) => { const source = e.target.value as FieldDefinition['source']; patch(source === 'calculated' ? { source, enteredBy: 'System', calc: f.calc ?? { rules: [], else: { kind: 'blank' } } } : { source }) }}>{SOURCES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></Field>
        {['sap', 'enovia', 'edoc', 'regapp'].includes(f.source) && <OptSwitch value={f.autoFetch} onChange={(v) => patch({ autoFetch: v })} label="Fetch it as soon as the form opens" />}
        <OptSwitch value={f.searchable} onChange={(v) => patch({ searchable: v })} label="Can be found with the search box in the header" />
      </Disclosure>

      <Disclosure title="Dashboard and lists">
        <Switch checked={f.showOnDashboard} onChange={(v) => patch({ showOnDashboard: v })} label="Show on the activity dashboard" />
        {f.showOnDashboard && <Field label="Counts as"><select className={selectCls} value={f.kpiRole ?? ''} onChange={(e) => patch({ kpiRole: (e.target.value || null) as FieldDefinition['kpiRole'] })}>{KPI.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></Field>}
        <OptSwitch value={f.showInPartList} onChange={(v) => patch({ showInPartList: v })} label="Column in the part list" />
        <OptSwitch value={f.showInDrillList} onChange={(v) => patch({ showInDrillList: v })} label="Column in the dashboard “View parts” list" />
      </Disclosure>

      {(f.type === 'button' || f.sapView) && (
        <Disclosure title="SAP records link" defaultOpen={!!f.sapView}>
          <div className="text-[11px] text-[var(--color-muted)]">A link on the form that opens records from SAP (read-only), e.g. the defect history of parts with the same name.</div>
          <SpecRows schema="field" value={f as unknown as Record<string, unknown>} c={{ def }} keys={['sapView']} labels={{ sapView: 'SAP records' }} onChange={replaceField} />
        </Disclosure>
      )}

      <Disclosure title="More settings" badge={kept.length ? <Pill tone="warning">{kept.length} kept</Pill> : undefined}>
        {!calc && <OptSwitch value={f.hiddenFromForm} onChange={(v) => patch({ hiddenFromForm: v })} label="Not on the form (kept for later, or for the system)" hint="Saved values are kept." />}
        <SpecRows schema="field" value={f as unknown as Record<string, unknown>} c={{ def, rowOf: f.type === 'table' ? f.key : undefined }} addable
          exclude={[...FIELD_DEDICATED, ...TABLE_DEDICATED, ...TABLE_DISPLAY]} onChange={replaceField} />
        {kept.length > 0 && <KeptNote>{kept.join(', ')}. These are saved exactly as they are.</KeptNote>}
        <KeyBox key={f.key} def={def} setDef={setDef} activityId={activityId} fieldKey={f.key} onRenamed={onRenamed} />
      </Disclosure>

      <SaveAsBlock def={def} fieldKey={f.key} label={f.label} />

      <div className="border-t border-[var(--color-border)] pt-3">
        {!confirmDel ? <Button variant="ghost" size="sm" className="!text-[#b42318]" onClick={() => setConfirmDel(true)}>Remove field</Button> : (
          <div className="space-y-2 rounded-lg bg-[#fef3f2] p-2.5 text-[12px] text-[#b42318]">
            {withData || published ? <div>This activity is in use{withData ? ' and parts already hold values for this field' : ''}. The field will be hidden from the form, and its saved values are kept.</div> : <div>Remove “{f.label}”?</div>}
            {readers.length > 0 && <div>It is used by {readers.join(', ')}. Those will need a new field.</div>}
            <div className="flex gap-1.5"><Button size="sm" variant="danger" onClick={remove}>{withData || published ? 'Hide it' : 'Remove'}</Button><Button size="sm" variant="secondary" onClick={() => setConfirmDel(false)}>Cancel</Button></div>
          </div>
        )}
      </div>
    </div>
  )
}

function QuickRule({ def, onDone, onCancel }: { def: ActivityDefinition; onDone: (n: ReturnType<typeof emptyCondition>) => void; onCancel: () => void }) {
  const [c, setC] = useState(emptyCondition())
  return (
    <>
      <ConditionEditor def={def} value={c} onChange={setC} />
      <div className="flex gap-1.5"><Button size="sm" onClick={() => onDone(c)} disabled={conditionUnset(c)}>Add rule</Button><Button size="sm" variant="secondary" onClick={onCancel}>Cancel</Button></div>
    </>
  )
}

function UntilRule({ def, others, onDone, onCancel }: { def: ActivityDefinition; others: FieldDefinition[]; onDone: (keys: string[]) => void; onCancel: () => void }) {
  const [keys, setKeys] = useState<string[]>([])
  const n = names(def)
  return (
    <div className="space-y-2 rounded-lg border border-[#b2ccff] bg-[#f5f8ff] p-2">
      <div className="text-[11.5px] font-semibold">Locked until these are filled in</div>
      <RoleChips roles={others.map((x) => x.key)} labelOf={(k) => n.field(k)} value={keys} onChange={setKeys} />
      <div className="flex gap-1.5"><Button size="sm" onClick={() => onDone(keys)} disabled={!keys.length}>Add rule</Button><Button size="sm" variant="secondary" onClick={onCancel}>Cancel</Button></div>
    </div>
  )
}

/**
 * "Save as block": keeps this field with every field that works it (its counters and statuses) in the block library,
 * to add to other activities (Field library → Building blocks). A copy: changing it later changes no activity.
 */
function SaveAsBlock({ def, fieldKey, label }: { def: ActivityDefinition; fieldKey: string; label: string }) {
  const saveFieldBlock = useQAStore((s) => s.saveFieldBlock)
  const [name, setName] = useState<string | null>(null)
  const [done, setDone] = useState('')
  if (name === null) {
    return (
      <div className="border-t border-[var(--color-border)] pt-3">
        <Button variant="ghost" size="sm" onClick={() => { setDone(''); setName(label) }}>Save as block</Button>
        {done && <span className="ml-2 text-[11.5px] text-[#067647]" role="status">{done}</span>}
      </div>
    )
  }
  const fields = blockOf(def, fieldKey)
  return (
    <div className="space-y-2 border-t border-[var(--color-border)] pt-3 text-[12px]">
      <div className="text-[var(--color-muted)]">Saves “{label}”{fields.length === 2 ? ' with the field that works it' : fields.length > 2 ? ` with the ${fields.length - 1} fields that work it` : ''}, to add to other activities from the Field library.</div>
      <input className="h-8 w-full rounded-lg border border-[var(--color-border)] px-2.5 text-[12.5px]" value={name} onChange={(e) => setName(e.target.value)} aria-label="Block name" />
      <div className="flex gap-1.5">
        <Button size="sm" onClick={() => {
          const n = name.trim() || label
          saveFieldBlock({ id: `blk-${Date.now()}`, name: n, fields, fromActivity: def.name || undefined, savedAt: new Date().toISOString() })
          setName(null); setDone(`Saved “${n}” (${fields.length} field${fields.length === 1 ? '' : 's'}).`)
        }}>Save</Button>
        <Button size="sm" variant="secondary" onClick={() => setName(null)}>Cancel</Button>
      </div>
    </div>
  )
}
