/**
 * Test & Publish: everything checked in one list, the real form on a sample part (the Builder's own preview), the
 * saved test scenarios (the Builder's Logic tester), where the activity is tracked, version history, and publishing
 * with a note. Publishing goes through the store's publishDraft, as in the Builder; part records are never touched.
 */
import { useMemo, useState } from 'react'
import type { ActivityDefinition, BuilderDraft } from '../../domain'
import { Button, Tabs } from '../../components'
import { LogicTester } from '../../components/LogicTester'
import { useQAStore } from '../../store/qaStore'
import { BuilderPreview } from '../builder/BuilderPreview'
import { validateDraft } from '../builder/steps/ReviewStep'
import { checkLogic } from './logic'
import { coverage } from './coverage'
import { buildSheet } from './buildSheet'
import { ScenarioEditor } from './ScenarioEditor'
import { Field, Pill, StudioBoundary, inputCls, selectCls } from './ui'

export interface Problem { severity: 'error' | 'warning'; message: string; where: 'form' | 'workflow' | 'publish' }

export function allProblems(def: BuilderDraft): Problem[] {
  return [
    ...validateDraft(def).map((m) => ({ ...m, where: /flow step|approval flow/i.test(m.message) ? 'workflow' as const : 'form' as const })),
    ...checkLogic(def).map((i) => ({ severity: i.severity, message: i.message, where: 'workflow' as const }))
  ]
}

function diffSummary(before: ActivityDefinition | undefined, after: ActivityDefinition): string[] {
  if (!before) return ['New activity.']
  const out: string[] = []
  const bk = new Map(before.fields.map((f) => [f.key, f]))
  const ak = new Map(after.fields.map((f) => [f.key, f]))
  const added = after.fields.filter((f) => !bk.has(f.key))
  const removed = before.fields.filter((f) => !ak.has(f.key))
  const changed = after.fields.filter((f) => bk.has(f.key) && JSON.stringify(bk.get(f.key)) !== JSON.stringify(f))
  if (added.length) out.push(`Fields added: ${added.map((f) => f.label).join(', ')}`)
  if (removed.length) out.push(`Fields removed: ${removed.map((f) => f.label).join(', ')}`)
  if (changed.length) out.push(`Fields changed: ${changed.map((f) => f.label).join(', ')}`)
  if (JSON.stringify(before.flow) !== JSON.stringify(after.flow)) out.push('Workflow steps changed')
  for (const k of ['sendBackWhen', 'deviation', 'approveWhen', 'lockWhen', 'validationRules'] as const) if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) out.push(`${{ sendBackWhen: 'Send-back rule', deviation: 'Deviation rule', approveWhen: 'Approval gate', lockWhen: 'Form lock', validationRules: 'Checks' }[k]} changed`)
  if (JSON.stringify(before.studio?.dashboard) !== JSON.stringify(after.studio?.dashboard)) out.push('Dashboard changed')
  if (before.name !== after.name) out.push(`Renamed to “${after.name}”`)
  return out.length ? out : ['No changes since the published version.']
}

function CoverageView({ def }: { def: ActivityDefinition }) {
  const items = useMemo(() => coverage(def), [def])
  const [show, setShow] = useState<'kept' | 'partly' | 'all'>('kept')
  const count = (s: string) => items.filter((i) => i.status === s).length
  const list = items.filter((i) => show === 'all' || i.status === show)
  const byWhere = [...new Set(list.map((i) => i.where))]
  return (
    <div className="h-full space-y-2 overflow-y-auto p-3">
      <div className="rounded-xl bg-[var(--color-surface)] px-3 py-2 text-[12px] leading-snug">
        Every setting of this activity, nested ones included, is saved exactly as it is unless you change it here. <b>{count('editable')}</b> can be changed in the Studio with its own controls,
        <b> {count('partly')}</b> only as structured text and <b>{count('kept')}</b> are kept as they are (change those in the Classic Builder).
      </div>
      <div className="inline-flex rounded-lg bg-[#eef0f4] p-0.5" role="group" aria-label="Show">
        {([['kept', `Kept as they are (${count('kept')})`], ['partly', `As structured text (${count('partly')})`], ['all', `All (${items.length})`]] as const).map(([id, l]) => (
          <button key={id} type="button" aria-pressed={show === id} onClick={() => setShow(id)} className={`rounded-md px-2.5 py-1 text-[10.5px] font-medium ${show === id ? 'bg-white text-[#101828] shadow-sm' : 'text-[#475467]'}`}>{l}</button>
        ))}
      </div>
      {byWhere.length === 0 && <div className="text-[12px] text-[var(--color-muted)]">Nothing here.</div>}
      {byWhere.map((w) => (
        <div key={w} className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-[12px]">
          <div className="font-semibold">{w}</div>
          <div className="mt-0.5 flex flex-wrap gap-1">{list.filter((i) => i.where === w).map((i, k) => <Pill key={k} tone={i.status === 'kept' ? 'neutral' : i.status === 'partly' ? 'warning' : 'success'}>{i.setting}</Pill>)}</div>
        </div>
      ))}
    </div>
  )
}

export function PublishPanel({ draft, setDef, onPublish, publishing }: { draft: BuilderDraft; setDef: (d: ActivityDefinition) => void; onPublish: (note: string) => void; publishing: boolean }) {
  const { activities, milestones, entries, masterLists } = useQAStore()
  const [tab, setTab] = useState('checks')
  const [note, setNote] = useState('')
  const [restore, setRestore] = useState<number | null>(null)
  const source = activities.find((a) => a.id === draft.sourceId)
  const problems = useMemo(() => allProblems(draft), [draft])
  const errors = problems.filter((p) => p.severity === 'error')
  const changes = useMemo(() => diffSummary(source, draft), [source, draft])
  const records = source ? entries.filter((e) => e.activityId === source.id).length : 0
  const versions = [...(draft.studio?.versions ?? [])].reverse()
  const tracked = !!draft.defaultMilestoneId || !!source

  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_380px] gap-3 max-lg:grid-cols-1">
      <section className="epmp-card flex min-h-0 flex-col overflow-hidden">
        <div className="flex-shrink-0 border-b border-[var(--color-border)] px-3 pt-2">
          <Tabs items={[{ id: 'checks', label: `Checks${problems.length ? ` (${problems.length})` : ''}` }, { id: 'form', label: 'Try the real form' }, { id: 'tests', label: 'Test scenarios' }, { id: 'coverage', label: 'Setup coverage' }, { id: 'history', label: `Versions (${versions.length})` }]} activeId={tab} onChange={setTab} size="sm" />
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">
          {tab === 'checks' && (
            <div className="h-full space-y-2 overflow-y-auto p-3">
              {problems.length === 0 && <div className="rounded-xl bg-[#ecfdf3] px-3 py-2 text-[12.5px] text-[#067647]">Everything checks out. The activity is ready to publish.</div>}
              {problems.map((p, i) => <div key={i} className={`flex items-start gap-2 rounded-lg px-3 py-2 text-[12px] ${p.severity === 'error' ? 'bg-[#fef3f2] text-[#b42318]' : 'bg-[#fffaeb] text-[#b54708]'}`}><Pill tone={p.severity === 'error' ? 'danger' : 'warning'}>{p.severity === 'error' ? 'Must fix' : 'Check'}</Pill><span className="flex-1">{p.message}</span><span className="text-[10.5px] opacity-70">{p.where === 'form' ? 'Form' : 'Workflow & rules'}</span></div>)}
            </div>
          )}
          {tab === 'form' && <StudioBoundary><BuilderPreview draft={draft} mode="side" onMode={() => undefined} onChange={(u) => setDef({ ...draft, ...u })} /></StudioBoundary>}
          {tab === 'tests' && (
            <div className="h-full space-y-4 overflow-y-auto p-3">
              <StudioBoundary><ScenarioEditor def={draft} setDef={setDef} /></StudioBoundary>
              <details className="rounded-lg border border-[var(--color-border)] bg-white p-2">
                <summary className="cursor-pointer text-[12px] font-semibold">Quick try (answers on the form’s own fields)</summary>
                <div className="mt-2"><StudioBoundary><LogicTester draft={draft} onSaveScenarios={(testScenarios) => setDef({ ...draft, testScenarios })} /></StudioBoundary></div>
              </details>
            </div>
          )}
          {tab === 'coverage' && <CoverageView def={draft} />}
          {tab === 'history' && (
            <div className="h-full space-y-2 overflow-y-auto p-3">
              {versions.length === 0 && <div className="text-[12px] text-[var(--color-muted)]">No versions yet. Each publish from the Studio keeps the version it replaces here.</div>}
              {versions.map((v) => (
                <div key={v.version} className="rounded-xl border border-[var(--color-border)] bg-white px-3 py-2 text-[12px]">
                  <div className="flex items-center gap-2"><b>Version {v.version}</b><span className="text-[var(--color-muted)]">{new Date(v.at).toLocaleString()} · {v.by}</span>
                    <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setRestore(v.version)}>Load into draft</Button></div>
                  <div className="text-[var(--color-ink-muted)]">{v.note || 'No note.'}</div>
                  {restore === v.version && (
                    <div className="mt-2 rounded-lg bg-[#fffaeb] p-2 text-[#b54708]">
                      Replace the draft with version {v.version}? Nothing is published until you press Publish, and saved part records are not touched.
                      <div className="mt-1.5 flex gap-1.5"><Button size="sm" onClick={() => { const snap = JSON.parse(v.snapshot) as ActivityDefinition; setDef({ ...snap, id: draft.id, studio: draft.studio }); setRestore(null) }}>Load it</Button><Button size="sm" variant="secondary" onClick={() => setRestore(null)}>Cancel</Button></div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="epmp-card flex min-h-0 flex-col overflow-hidden">
        <div className="flex-shrink-0 border-b border-[var(--color-border)] px-3 py-2"><h3 className="m-0 text-[12.5px] font-semibold">Publish</h3></div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
          <div>
            <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">What changes</span>
            <ul className="m-0 list-disc space-y-0.5 pl-4 text-[12px]">{changes.map((c) => <li key={c}>{c}</li>)}</ul>
          </div>
          {source && <div className="rounded-lg bg-[var(--color-surface)] px-2.5 py-2 text-[11.5px] text-[var(--color-ink-muted)]">{records} part record{records === 1 ? '' : 's'} already use this activity. They are kept as they are. Field names that records depend on never change, and removed fields are only hidden.</div>}
          {!source && (
            <div className="space-y-2">
              <Field label="Track it under" hint="Publishing places the activity in every section under this milestone, so parts start tracking it.">
                <select className={selectCls} value={draft.defaultMilestoneId ?? ''} onChange={(e) => setDef({ ...draft, defaultMilestoneId: e.target.value || undefined })}><option value="">Not yet (publish to the library only)</option>{milestones.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select>
              </Field>
              {draft.defaultMilestoneId && (
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Starts (days from MRD)"><input type="number" className={inputCls} value={draft.defaultWindow?.startOffset ?? -23} onChange={(e) => setDef({ ...draft, defaultWindow: { startOffset: Number(e.target.value), endOffset: draft.defaultWindow?.endOffset ?? 3 } })} /></Field>
                  <Field label="Ends (days from MRD)"><input type="number" className={inputCls} value={draft.defaultWindow?.endOffset ?? 3} onChange={(e) => setDef({ ...draft, defaultWindow: { startOffset: draft.defaultWindow?.startOffset ?? -23, endOffset: Number(e.target.value) } })} /></Field>
                </div>
              )}
            </div>
          )}
          <Field label="Note for this version"><textarea className={`${inputCls} h-16 py-1.5`} value={note} placeholder="What changed and why" onChange={(e) => setNote(e.target.value)} /></Field>
          {errors.length > 0 && <div className="rounded-lg bg-[#fef3f2] px-2.5 py-2 text-[12px] text-[#b42318]">Fix {errors.length} problem{errors.length === 1 ? '' : 's'} under Checks before publishing.</div>}
          {!tracked && <div className="text-[11.5px] text-[var(--color-muted)]">Without a milestone the activity is published to the Activity Library only. You can place it later in Section Template.</div>}
          <Button variant="secondary" size="sm" className="w-full" title="Every setting of this activity, in build order, with where to click" onClick={() => {
            const { markdown } = buildSheet(draft, { activityName: (x) => activities.find((a) => a.id === x)?.name ?? x, masterListName: (x) => masterLists.find((m) => m.id === x)?.name ?? x })
            const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' }))
            const a = document.createElement('a'); a.href = url; a.download = `${(draft.name || 'activity').replace(/[^\w-]+/g, '-')}-build-sheet.md`; a.click(); URL.revokeObjectURL(url)
          }}>Download build sheet</Button>
          <Button className="w-full" onClick={() => onPublish(note)} disabled={errors.length > 0 || publishing}>{publishing ? 'Publishing…' : source ? 'Publish new version' : 'Publish activity'}</Button>
          <div className="text-[11px] text-[var(--color-muted)]">Until you publish, your changes stay in this draft. Parts, work screens and dashboards keep using the published version.</div>
        </div>
      </section>
    </div>
  )
}
