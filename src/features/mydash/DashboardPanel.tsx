/**
 * Dashboard maker: one dashboard with its header — who made it, shared or private, Edit / Save / Cancel, Duplicate,
 * Delete, and for MSIL's pages the original page. Editing works on a copy: nothing changes until Save.
 * Who may change what: your own dashboards; MSIL's in place only as Admin (anyone else saves their own copy).
 */
import { useEffect, useState } from 'react'
import type { MyDashboard } from '../../domain'
import { useQAStore } from '../../store/qaStore'
import { DashboardMaker } from './DashboardMaker'
import { newId } from './data'

const btn = 'rounded-md border border-[var(--color-border)] bg-white px-3 py-1.5 text-sm hover:bg-[var(--color-surface)]'
const primary = 'rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-sm font-medium text-white hover:opacity-90'

export function DashboardPanel({ dash, persona, isStarter, starter, onOpen, onOriginal, startEditing }: {
  dash: MyDashboard
  persona: string
  /** One of MSIL's (it has a standard version). */
  isStarter: boolean
  /** MSIL's standard version (to reset to). */
  starter?: MyDashboard
  onOpen: (id: string) => void
  onOriginal?: () => void
  startEditing?: boolean
}) {
  const save = useQAStore((s) => s.saveMyDashboard)
  const remove = useQAStore((s) => s.deleteMyDashboard)
  const stored = useQAStore((s) => s.myDashboards) ?? []
  const [draft, setDraft] = useState<MyDashboard | null>(startEditing ? dash : null)
  const [confirm, setConfirm] = useState<'delete' | 'reset' | null>(null)
  useEffect(() => { setDraft(startEditing ? dash : null); setConfirm(null) }, [dash.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const own = dash.owner === persona
  const inPlace = own || (dash.owner === 'MSIL' && persona === 'Admin')
  const changedMsil = isStarter && stored.some((d) => d.id === dash.id)
  const shown = draft ?? dash

  const saveDraft = () => {
    if (!draft) return
    if (inPlace) { save(draft); setDraft(null); return }
    // Not yours: your own private copy.
    const copy = { ...draft, id: newId('dash'), owner: persona, shared: false, name: draft.name === dash.name ? `${dash.name} (my copy)` : draft.name }
    save(copy); setDraft(null); onOpen(copy.id)
  }
  const duplicate = () => { const copy = { ...dash, id: newId('dash'), owner: persona, shared: false, name: `${dash.name} (copy)` }; save(copy); onOpen(copy.id) }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-[var(--color-border)] px-4 py-3">
        <div className="min-w-0 flex-1">
          {draft ? <input className="w-full max-w-md rounded-md border border-[var(--color-border)] px-2 py-1 text-lg font-semibold" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} aria-label="Dashboard name" />
            : <h2 className="m-0 truncate text-lg font-semibold">{dash.name}</h2>}
          <p className="m-0 text-xs text-[var(--color-muted)]">
            {dash.owner === 'MSIL' ? 'MSIL dashboard' : own ? 'Made by you' : `Made by ${dash.owner}`} · {dash.shared ? 'shared with everyone' : 'private (only you)'}
            {changedMsil && ' · changed by Admin'}
            {draft && !inPlace && <b className="text-amber-700"> · Save makes your own copy (only {dash.owner === 'MSIL' ? 'Admin' : dash.owner} can change this one)</b>}
          </p>
        </div>
        {draft ? (
          <>
            {own && <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={draft.shared} onChange={(e) => setDraft({ ...draft, shared: e.target.checked })} />Share with everyone</label>}
            <button type="button" className={btn} onClick={() => setDraft(null)}>Cancel</button>
            <button type="button" className={primary} onClick={saveDraft} data-dash-save>{inPlace ? 'Save' : 'Save as my copy'}</button>
          </>
        ) : (
          <>
            {onOriginal && <button type="button" className={btn} onClick={onOriginal} title="MSIL's agreed page, as it was given">MSIL original page</button>}
            <button type="button" className={btn} onClick={duplicate}>Duplicate</button>
            {own && !isStarter && (confirm === 'delete'
              ? <span className="flex items-center gap-1 text-sm">Delete it?<button type="button" className="rounded-md bg-red-600 px-2 py-1 text-white" onClick={() => { remove(dash.id); setConfirm(null); onOpen('') }}>Delete</button><button type="button" className={btn} onClick={() => setConfirm(null)}>No</button></span>
              : <button type="button" className={btn} onClick={() => setConfirm('delete')}>Delete</button>)}
            {changedMsil && persona === 'Admin' && starter && (confirm === 'reset'
              ? <span className="flex items-center gap-1 text-sm">Back to MSIL's standard?<button type="button" className="rounded-md bg-red-600 px-2 py-1 text-white" onClick={() => { remove(dash.id); setConfirm(null) }}>Reset</button><button type="button" className={btn} onClick={() => setConfirm(null)}>No</button></span>
              : <button type="button" className={btn} onClick={() => setConfirm('reset')}>Reset to standard</button>)}
            <button type="button" className={primary} onClick={() => setDraft(dash)} data-dash-edit>Edit</button>
          </>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <DashboardMaker key={dash.id} dash={shown} editing={!!draft} onChange={(u) => draft && setDraft({ ...draft, ...u })} />
      </div>
    </div>
  )
}
