/**
 * Activity Configuration Studio (Admin). Create an activity from scratch, edit one, or clone one — through a visual
 * form designer, a workflow diagram kept in step with plain If–Then rules, a dashboard designer, an optional
 * assistant, and controlled publishing.
 *
 * It edits the same BuilderDraft as the classic Activity Builder (store.drafts, same draft id for an existing
 * activity) and publishes with the store's publishDraft, so both tools stay interchangeable.
 *
 * Routes: /studio (start), /studio/a/:id (edit an activity), /studio/d/:draftId (a new or cloned activity's draft).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { ActivityDefinition, BuilderDraft } from '../../domain'
import { Button, Icon, Tabs } from '../../components'
import { useQAStore } from '../../store/qaStore'
import { activitiesForNewUse } from '../scope'
import { AssistantPanel } from './AssistantPanel'
import { DashboardDesigner } from './DashboardDesigner'
import { FormDesigner } from './FormDesigner'
import { PublishPanel, allProblems } from './PublishPanel'
import { WorkflowEditor } from './WorkflowEditor'
import { TrackingPanel } from './TrackingPanel'
import type { Selection } from './WorkflowEditor'
import { Pill } from './ui'

type TabId = 'form' | 'workflow' | 'tracking' | 'dashboard' | 'publish'

const newDraftId = () => `act-${Date.now().toString(36)}`

function blankDraft(id: string): BuilderDraft {
  return { id, sourceId: null, name: '', scope: 'Both', ownerPersona: 'PIC', description: '', fields: [], flow: { steps: [] }, published: false }
}

/** A copy of an activity as a new draft: same setup, new identity, no history, not tied to the original's WBS row. */
export function cloneDraft(src: ActivityDefinition, id: string): BuilderDraft {
  const copy = structuredClone(src) as ActivityDefinition
  return { ...copy, id, sourceId: null, name: `${src.name} (copy)`, published: false, archetypeId: undefined, wbsObjectId: undefined, retired: undefined, inactive: undefined, mergeNotes: undefined, studio: { ...copy.studio, versions: undefined } }
}

// ── Start screen ─────────────────────────────────────────────────────────────────────────────────────────────────

function StudioStart() {
  const navigate = useNavigate()
  const { activities, drafts, saveDraft, deleteDraft } = useQAStore()
  const [q, setQ] = useState('')
  const list = activitiesForNewUse(activities).filter((a) => !q || a.name.toLowerCase().includes(q.toLowerCase()))
  const myDrafts = drafts.filter((d) => !d.sourceId && d.id.startsWith('act-'))
  const start = (d: BuilderDraft, assistant = false) => { saveDraft(d); navigate(`/studio/d/${d.id}${assistant ? '?assistant=1' : ''}`) }
  return (
    <div className="mx-auto max-w-5xl space-y-4 py-2">
      <div>
        <h2 className="m-0 text-[18px] font-semibold">Activity Configuration Studio</h2>
        <p className="mt-1 text-[12.5px] text-[var(--color-muted)]">Design an activity’s form, journey, rules and dashboard, test it, and publish it. Nothing changes for users until you publish.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <button type="button" onClick={() => start(blankDraft(newDraftId()))} className="epmp-card p-4 text-left hover:ring-2 hover:ring-[#bfdbfe]"><div className="mb-1 text-[var(--color-accent)]"><Icon name="circle-plus" size={20} /></div><div className="text-[13px] font-semibold">Start from scratch</div><div className="text-[11.5px] text-[var(--color-muted)]">An empty form and journey.</div></button>
        <button type="button" onClick={() => start(blankDraft(newDraftId()), true)} className="epmp-card p-4 text-left hover:ring-2 hover:ring-[#bfdbfe]"><div className="mb-1 text-[var(--color-accent)]"><Icon name="spark" size={20} /></div><div className="text-[13px] font-semibold">Describe it to the assistant</div><div className="text-[11.5px] text-[var(--color-muted)]">Get a proposal to review piece by piece.</div></button>
        <div className="epmp-card p-4"><div className="mb-1 text-[var(--color-accent)]"><Icon name="clipboard" size={20} /></div><div className="text-[13px] font-semibold">Edit or copy an existing one</div><div className="text-[11.5px] text-[var(--color-muted)]">Pick from the list below.</div></div>
      </div>
      {myDrafts.length > 0 && (
        <div className="epmp-card p-3">
          <div className="mb-2 text-[12.5px] font-semibold">Unpublished new activities</div>
          {myDrafts.map((d) => (
            <div key={d.id} className="flex items-center gap-2 border-t border-[var(--color-border)] py-1.5 text-[12px] first:border-0">
              <span className="flex-1">{d.name || 'Untitled activity'} <span className="text-[var(--color-muted)]">· {d.fields.length} fields · {d.flow.steps.length} steps</span></span>
              <Button size="sm" variant="secondary" onClick={() => navigate(`/studio/d/${d.id}`)}>Continue</Button>
              <Button size="sm" variant="ghost" className="!text-[#b42318]" onClick={() => { if (window.confirm(`Discard the draft “${d.name || 'Untitled activity'}”?`)) deleteDraft(d.id) }}>Discard</Button>
            </div>
          ))}
        </div>
      )}
      <div className="epmp-card p-3">
        <div className="mb-2 flex items-center gap-2"><span className="flex-1 text-[12.5px] font-semibold">Activities</span><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" aria-label="Search activities" className="h-8 w-56 rounded-lg border border-[var(--color-border)] px-2.5 text-[12px]" /></div>
        <div className="max-h-[50vh] overflow-y-auto">
          {list.map((a) => (
            <div key={a.id} className="flex items-center gap-2 border-t border-[var(--color-border)] py-1.5 text-[12px] first:border-0">
              <span className="flex-1">{a.name}{drafts.some((d) => d.sourceId === a.id) && <Pill tone="warning" className="ml-2">unpublished changes</Pill>}<span className="ml-2 text-[var(--color-muted)]">{a.fields.length} fields · {a.flow.steps.length} steps</span></span>
              <Button size="sm" variant="secondary" onClick={() => navigate(`/studio/a/${encodeURIComponent(a.id)}`)}>Edit</Button>
              <Button size="sm" variant="ghost" onClick={() => start(cloneDraft(a, newDraftId()))}>Copy</Button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ── Editor ───────────────────────────────────────────────────────────────────────────────────────────────────────

function StudioEditor({ initial, draftId, isNew }: { initial: BuilderDraft; draftId: string; isNew: boolean }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { saveDraft, deleteDraft, publishDraft, updateDashboard, logAudit, activities } = useQAStore()
  const [draft, setDraft] = useState<BuilderDraft>(initial)
  const [tab, setTab] = useState<TabId>('form')
  const [assistant, setAssistant] = useState(() => params.get('assistant') === '1')
  const [field, setField] = useState<string | null>(null)
  const [sel, setSel] = useState<Selection>(null)
  const [publishing, setPublishing] = useState(false)
  const [done, setDone] = useState<string | null>(() => params.get('published'))
  const [past, setPast] = useState<BuilderDraft[]>([])
  const [future, setFuture] = useState<BuilderDraft[]>([])
  const [saved, setSaved] = useState(true)

  // Autosave a moment after the last change (as the Builder does); pending saves go through on leaving.
  const pending = useRef<{ d: BuilderDraft; t: ReturnType<typeof setTimeout> } | null>(null)
  const flush = () => { const p = pending.current; if (!p) return; clearTimeout(p.t); pending.current = null; saveDraft(p.d); setSaved(true) }
  useEffect(() => () => flush(), []) // eslint-disable-line react-hooks/exhaustive-deps
  const commit = (next: BuilderDraft) => {
    setDraft(next)
    setSaved(false)
    if (pending.current) clearTimeout(pending.current.t)
    pending.current = { d: next, t: setTimeout(flush, 600) }
  }
  const setDef = (d: ActivityDefinition) => {
    const next: BuilderDraft = { ...d, id: draftId, sourceId: draft.sourceId, published: false }
    setPast((p) => [...p.slice(-49), draft]); setFuture([])
    commit(next)
  }
  const undo = () => { const prev = past[past.length - 1]; if (!prev) return; setFuture((f) => [draft, ...f]); setPast((p) => p.slice(0, -1)); commit(prev) }
  const redo = () => { const nx = future[0]; if (!nx) return; setPast((p) => [...p, draft]); setFuture((f) => f.slice(1)); commit(nx) }
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input,textarea,select,[contenteditable]')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo() }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo() }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })

  const problems = useMemo(() => allProblems(draft), [draft])
  const errs = problems.filter((p) => p.severity === 'error').length
  const activityId = draft.sourceId ?? draft.id
  const source = activities.find((a) => a.id === draft.sourceId)

  function publish(note: string) {
    flush()
    setPublishing(true)
    const now = new Date().toISOString()
    // Keep the version being replaced (its configuration only; part records are separate and untouched).
    let versions = draft.studio?.versions ?? []
    if (source) {
      const { studio: _s, ...cfg } = source
      void _s
      versions = [...versions, { version: versions.length + 1, at: now, by: 'Admin', note: note || 'Published from the Studio', snapshot: JSON.stringify(cfg) }]
    }
    const final: BuilderDraft = { ...draft, studio: { ...draft.studio, versions } }
    saveDraft(final)
    publishDraft(draftId)
    if (final.studio?.dashboard) updateDashboard(activityId, { id: activityId, activityId, widgets: final.studio.dashboard })
    logAudit({ persona: 'Admin', actorName: 'Admin', action: source ? 'Activity configuration published' : 'Activity created', activityId, detail: `${final.name}${note ? `: ${note}` : ''} (Activity Configuration Studio)` })
    setPublishing(false)
    setDone(final.name)
    setPast([]); setFuture([])
    setTab('form')
    // A new activity now lives under its own id: continue there (its draft is gone once published).
    if (!source) navigate(`/studio/a/${encodeURIComponent(activityId)}?published=${encodeURIComponent(final.name)}`, { replace: true })
  }

  const tabs = [
    { id: 'form', label: `1 · Form (${draft.fields.filter((f) => !f.dataOnly).length})` },
    { id: 'workflow', label: `2 · Workflow & rules (${draft.flow.steps.length})` },
    { id: 'tracking', label: '3 · Status & tracking' },
    { id: 'dashboard', label: '4 · Dashboard' },
    { id: 'publish', label: `5 · Test & publish${errs ? ` (${errs})` : ''}` }
  ]
  return (
    <div className="flex h-[calc(100vh-120px)] min-h-[560px] flex-col" data-studio>
      <div className="mb-2 flex flex-shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5">
        <Link to="/studio" className="text-[10.5px] text-[#596579] hover:underline">← Studio</Link>
        <input className="min-w-[200px] max-w-[360px] flex-1 rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-[16px] font-semibold hover:border-[var(--color-border)] focus:border-[var(--color-accent)] focus:outline-none" value={draft.name} placeholder="Name the activity" onChange={(e) => setDef({ ...draft, name: e.target.value })} aria-label="Activity name" />
        <Pill tone={source ? 'neutral' : 'accent'}>{source ? 'Editing a published activity' : isNew ? 'New activity' : 'Draft'}</Pill>
        <span className="text-[10.5px] text-[var(--color-muted)]">{saved ? 'Draft saved' : 'Saving…'}</span>
        <Tabs items={tabs} activeId={tab} onChange={(t) => setTab(t as TabId)} size="sm" className="ml-auto" />
        <div className="flex items-center gap-1">
          <Button size="sm" variant="secondary" onClick={undo} disabled={!past.length} title="Undo (Ctrl+Z)" aria-label="Undo"><Icon name="undo" size={14} /></Button>
          <Button size="sm" variant="secondary" onClick={redo} disabled={!future.length} title="Redo (Ctrl+Y)" aria-label="Redo"><Icon name="reply" size={14} className="-scale-x-100" /></Button>
          <Button size="sm" variant="secondary" onClick={() => setAssistant(true)}><Icon name="spark" size={14} />Assistant</Button>
          {source && <Button size="sm" variant="ghost" onClick={() => { flush(); navigate(`/builder/${encodeURIComponent(source.id)}?back=library`) }} title="The same draft in the classic Activity Builder (every setting)">Classic Builder</Button>}
          {source && <Button size="sm" variant="ghost" className="!text-[#b42318]" onClick={() => { if (window.confirm('Discard every unpublished change and go back to the published version?')) { if (pending.current) clearTimeout(pending.current.t); pending.current = null; deleteDraft(draftId); navigate('/studio') } }}>Discard changes</Button>}
          <Button size="sm" onClick={() => setTab('publish')}>Publish…</Button>
        </div>
      </div>
      {done && (
        <div className="mb-2 flex flex-shrink-0 items-center gap-2 rounded-xl border border-[#abefc6] bg-[#ecfdf3] px-3 py-2 text-[12.5px] text-[#067647]" role="status">
          <Icon name="check-circle" size={16} />“{done}” is published. Work screens and dashboards now use this version. Further changes stay in a draft until you publish again.
          <Link className="ml-auto font-semibold" to="/governance?tab=library">Activity Library</Link>
          <button type="button" onClick={() => setDone(null)} aria-label="Dismiss"><Icon name="close" size={14} /></button>
        </div>
      )}
      <div className="min-h-0 flex-1">
        {tab === 'form' && <FormDesigner def={draft} setDef={setDef} selected={field} setSelected={setField} activityId={activityId} onGoToRule={(id) => { setSel({ kind: 'stmt', id }); setTab('workflow') }} />}
        {tab === 'workflow' && <WorkflowEditor def={draft} setDef={setDef} sel={sel} setSel={setSel} openField={(k) => { setField(k); setTab('form') }} />}
        {tab === 'tracking' && <TrackingPanel def={draft} setDef={setDef} />}
        {tab === 'dashboard' && <DashboardDesigner def={draft} setDef={setDef} activityId={activityId} />}
        {tab === 'publish' && <PublishPanel draft={draft} setDef={setDef} onPublish={publish} publishing={publishing} />}
      </div>
      {assistant && <AssistantPanel def={draft} setDef={setDef} onClose={() => setAssistant(false)} />}
    </div>
  )
}

export function StudioPage() {
  const { id, draftId } = useParams<{ id?: string; draftId?: string }>()
  const { activities, drafts } = useQAStore()
  if (!id && !draftId) return <StudioStart />
  if (id) {
    const act = activities.find((a) => a.id === id)
    if (!act || act.retired) return <div className="py-24 text-center text-sm text-[var(--color-muted)]">This activity is not available. <Link className="text-[var(--color-accent)]" to="/studio">Back to the Studio</Link></div>
    // The same draft the classic Builder uses for this activity.
    const did = `draft-edit-${act.id}`
    const existing = drafts.find((d) => d.id === did)
    const initial: BuilderDraft = existing ?? { ...structuredClone(act), id: did, sourceId: act.id, published: false }
    return <StudioEditor key={did} initial={initial} draftId={did} isNew={false} />
  }
  const d = drafts.find((x) => x.id === draftId)
  if (!d) return <div className="py-24 text-center text-sm text-[var(--color-muted)]">This draft was published or discarded. <Link className="text-[var(--color-accent)]" to="/studio">Back to the Studio</Link></div>
  return <StudioEditor key={d.id} initial={d} draftId={d.id} isNew />
}
