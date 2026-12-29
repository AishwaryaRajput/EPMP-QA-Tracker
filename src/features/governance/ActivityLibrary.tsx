/**
 * Governance → Activity Library (Admin). Every activity definition with where it is used, plus the admin actions:
 * edit in the Activity Builder, rename, make inactive / active, restore shipped fields, duplicate and delete. Moved here from the
 * Activities page so Parts Data Entry holds only work screens.
 */
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card } from '../../components'
import { useQAStore } from '../../store/qaStore'
import type { ActivityDefinition } from '../../domain'
import { activitiesForNewUse } from '../scope'
import { SEED_ACTIVITIES } from '../../mock'

export function ActivityLibrary() {
  const navigate = useNavigate()
  const { activities, templateRows, archetypes, entries, deleteActivity, addActivity, restoreActivityDefault, renameActivity, setActivityActive } = useQAStore()
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [show, setShow] = useState<'all' | 'active' | 'inactive'>('all')
  // Renaming: the activity whose name box is open, and what is typed.
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  // Deleted activities are gone from the library and from every screen.
  const library = useMemo(
    () => activitiesForNewUse(activities)
      .filter((a) => show === 'all' || (show === 'inactive' ? a.inactive : !a.inactive))
      .filter((a) => !search || a.name.toLowerCase().includes(search.toLowerCase())),
    [activities, search, show]
  )
  const taken = (id: string, name: string) => activities.some((a) => a.id !== id && !a.retired && a.name.trim().toLowerCase() === name.trim().toLowerCase())
  const commitRename = () => {
    if (!renaming) return
    if (renaming.name.trim() && !taken(renaming.id, renaming.name)) renameActivity(renaming.id, renaming.name)
    setRenaming(null)
  }
  const archetypeName = (id?: string) => archetypes.find((a) => a.id === id)?.name

  function handleDuplicate(act: ActivityDefinition) {
    // A copy is not tied to the archetype's WBS row (that row keeps the original).
    addActivity({ ...act, id: `copy-${act.id}-${Date.now()}`, name: `${act.name} (Copy)`, published: false, archetypeId: undefined, wbsObjectId: undefined })
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search activities…" aria-label="Search activities"
          className="h-9 w-64 max-w-full rounded-lg border border-[var(--color-border)] bg-white px-3 text-[11.5px] text-[#344054]" />
        <div className="inline-flex rounded-lg bg-[#eef0f4] p-0.5" role="group" aria-label="Show">
          {([['all', 'All'], ['active', 'Active'], ['inactive', 'Inactive']] as const).map(([id, l]) => (
            <button key={id} type="button" onClick={() => setShow(id)} aria-pressed={show === id}
              className={`rounded-md px-2.5 py-1 text-[10.5px] font-medium ${show === id ? 'bg-white text-[#101828] shadow-sm' : 'text-[#475467]'}`}>{l}</button>
          ))}
        </div>
        <span className="text-[11.5px] text-[var(--color-muted)]">{library.length} activit{library.length === 1 ? 'y' : 'ies'}</span>
        <Button size="sm" className="ml-auto" onClick={() => navigate('/studio')}>Open Activity Configuration Studio</Button>
      </div>
      <Card flush className="!overflow-visible">
        <div className="table-scroll cta-pin">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
                <th className="px-4 py-3 text-left font-medium text-[var(--color-muted)]">Activity</th>
                <th className="px-4 py-3 text-left font-medium text-[var(--color-muted)]">Archetype</th>
                <th className="px-4 py-3 text-left font-medium text-[var(--color-muted)]">Fields</th>
                <th className="px-4 py-3 text-left font-medium text-[var(--color-muted)]">Scope</th>
                <th className="px-4 py-3 text-left font-medium text-[var(--color-muted)]">Part N/A allowed</th>
                <th className="px-4 py-3 text-left font-medium text-[var(--color-muted)]">Used in</th>
                <th className="px-4 py-3 text-left font-medium text-[var(--color-muted)]">Status</th>
                <th className="px-4 py-3 text-left font-medium text-[var(--color-muted)]" title="Inactive: off every work screen; its setup and data are kept">Active</th>
                <th className="px-4 py-3 text-right font-medium text-[var(--color-muted)]">Actions</th>
              </tr>
            </thead>
            <tbody>
              {library.length === 0 ? (
                <tr><td colSpan={9} className="px-4 py-10 text-center text-[var(--color-muted)]">No activities match.</td></tr>
              ) : library.map((act) => {
                const uses = templateRows.filter((r) => r.activityId === act.id).length
                const work = entries.filter((e) => e.activityId === act.id && (Object.keys(e.values ?? {}).length > 0 || e.validationState !== 'Draft')).length
                const seed = SEED_ACTIVITIES.find((s) => s.id === act.id)
                return (
                  <tr key={act.id} className={`border-b border-[var(--color-border)] ${act.inactive ? 'bg-[var(--color-surface)]/70 text-[var(--color-muted)]' : ''}`} data-library-row={act.id}>
                    <td className="px-4 py-3 font-medium text-[var(--color-text)]">
                      {renaming?.id === act.id ? (
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-1.5">
                            <input autoFocus value={renaming.name} onChange={(e) => setRenaming({ id: act.id, name: e.target.value })}
                              onKeyDown={(e) => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') setRenaming(null) }}
                              aria-label="Activity name" maxLength={255}
                              className={`h-8 w-72 rounded border bg-white px-2 text-[12px] font-medium ${!renaming.name.trim() || taken(act.id, renaming.name) ? 'border-[#fca5a5]' : 'border-[var(--color-border)]'}`} />
                            <Button variant="primary" size="sm" disabled={!renaming.name.trim() || taken(act.id, renaming.name)} onClick={commitRename}>Save</Button>
                            <Button variant="secondary" size="sm" onClick={() => setRenaming(null)}>Cancel</Button>
                          </div>
                          <span className="text-[10.5px] font-normal text-[var(--color-muted)]">
                            {!renaming.name.trim() ? 'A name is required.' : taken(act.id, renaming.name) ? 'Another activity has this name.' : `Shown everywhere${act.archetypeId ? ', incl. the archetype’s WBS' : ''}; its data is kept.`}
                          </span>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          {act.name}
                          {act.inactive && <span className="rounded bg-[#f2f4f7] px-1.5 py-0.5 text-[10px] font-semibold text-[#475467]">Inactive</span>}
                          {/* A new version changed settings the Admin had changed too: it won; what was replaced is listed. */}
                          {!!act.mergeNotes?.length && (
                            <span className="rounded bg-[#fef3c7] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400e]" data-merge-notes
                              title={act.mergeNotes.map((n) => `${n.at.slice(0, 10)}: the new version replaced your change to ${n.replaced.join('; ')}`).join('\n')}>
                              Updated by new version ({act.mergeNotes.reduce((s, n) => s + n.replaced.length, 0)} of your changes replaced)
                            </span>
                          )}
                          <button type="button" onClick={() => setRenaming({ id: act.id, name: act.name })} aria-label={`Rename ${act.name}`} title="Rename"
                            className="rounded p-0.5 text-[var(--color-muted)] hover:bg-[var(--color-surface)] hover:text-[var(--color-accent)]">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                          </button>
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[11.5px] text-[var(--color-muted)]">{archetypeName(act.archetypeId) ?? '—'}</td>
                    <td className="px-4 py-3 text-[var(--color-text)]">{act.fields.length}</td>
                    <td className="px-4 py-3 text-[var(--color-muted)]">{act.scope === 'Both' ? 'New Part + ECN' : act.scope === 'NewPart' ? 'New Part' : 'ECN'}</td>
                    <td className="px-4 py-3 text-[var(--color-muted)]">{act.allowNotApplicable ? 'Yes' : 'No'}</td>
                    <td className="px-4 py-3 text-[var(--color-muted)]">{uses} template row{uses !== 1 ? 's' : ''}</td>
                    <td className="px-4 py-3 text-[var(--color-muted)]">{act.published === false ? 'Not configured' : 'Published'}</td>
                    <td className="px-4 py-3">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-[11px]" title={act.inactive ? 'Inactive: not on any work screen; its setup and data are kept' : 'Active: on the work screens'}>
                        <input type="checkbox" role="switch" checked={!act.inactive} onChange={(e) => setActivityActive(act.id, e.target.checked)} aria-label={`${act.name} active`} className="peer sr-only" />
                        <span className="relative h-4 w-7 rounded-full bg-[#d0d5dd] transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-3 after:w-3 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-[var(--color-accent)] peer-checked:after:translate-x-3" aria-hidden="true" />
                        <span className={act.inactive ? 'text-[var(--color-muted)]' : 'text-[var(--color-text)]'}>{act.inactive ? 'Inactive' : 'Active'}</span>
                      </label>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button variant="ghost" size="sm" onClick={() => navigate(`/builder/${act.id}?back=library`)}>Edit</Button>
                        <Button variant="ghost" size="sm" onClick={() => navigate(`/studio/a/${encodeURIComponent(act.id)}`)} title="Edit in the Activity Configuration Studio">Studio</Button>
                        {seed && JSON.stringify(seed.fields) !== JSON.stringify(act.fields) && (
                          <Button variant="secondary" size="sm" onClick={() => {
                            if (window.confirm(`Restore “${act.name}” to its shipped fields? Your edits to this activity’s fields are replaced.`)) restoreActivityDefault(act.id)
                          }}>Restore default</Button>
                        )}
                        <Button variant="secondary" size="sm" onClick={() => handleDuplicate(act)}>Duplicate</Button>
                        {deleteConfirm === act.id ? (
                          <>
                            <span className="max-w-[300px] text-left text-[10.5px] text-[var(--color-muted)]">
                              Delete “{act.name}”? It goes from every screen and from the archetype’s WBS{work ? `, with the work on ${work} part${work === 1 ? '' : 's'}` : ''}. This cannot be undone — to hide it for now, switch it to Inactive instead.
                            </span>
                            <Button variant="danger" size="sm" onClick={() => { deleteActivity(act.id); setDeleteConfirm(null) }}>Confirm delete</Button>
                            <Button variant="secondary" size="sm" onClick={() => setDeleteConfirm(null)}>Cancel</Button>
                          </>
                        ) : (
                          <Button variant="secondary" size="sm" onClick={() => setDeleteConfirm(act.id)}>Delete</Button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
