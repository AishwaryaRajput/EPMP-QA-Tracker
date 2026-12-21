/**
 * Activity Builder → Fields → "+ Add block": inserts a ready set of fields (a block) into the activity. The built-in
 * NG points tracker asks a few questions first; blocks the Admin saved ("Save as block" on a table row) are listed
 * below it. Inserted fields are ordinary fields with new keys: everything stays editable afterwards.
 */
import { useState } from 'react'
import type { BuilderDraft, FieldDefinition } from '../../../domain'
import { useQAStore } from '../../../store/qaStore'
import { Button } from '../../../components'
import { freePrefix, patchIfEmpty, rekeyBlock, collectBlock } from '../../../engine/blocks'
import { ngPointsTracker, NG_TRACKER_DEFAULTS, type NgTrackerOptions } from '../../../mock/fieldBlocks'

const box = 'border border-[var(--color-border)] rounded px-2 py-1 text-xs bg-white text-[var(--color-text)] w-full'
const SETTING_NAMES: Record<string, string> = {
  sendBackWhen: 'when the form goes back to the vendor',
  approveWhen: 'when Approve appears',
  approveHint: 'the approve hint',
  progressSteps: 'the progress stages',
  deviation: 'the deviation check',
  outsideView: 'how the vendor sees reviewers'
}

export function BlocksPanel({ draft, onChange, onClose, onInserted }: {
  draft: BuilderDraft
  onChange: (u: Partial<BuilderDraft>) => void
  onClose: () => void
  onInserted: (message: string, firstKey?: string) => void
}) {
  const { fieldBlocks, deleteFieldBlock } = useQAStore()
  const [o, setO] = useState<NgTrackerOptions>(NG_TRACKER_DEFAULTS)
  const [cats, setCats] = useState(NG_TRACKER_DEFAULTS.categories.join(', '))
  const [error, setError] = useState('')

  function insertTracker() {
    const categories = cats.split(',').map((x) => x.trim()).filter(Boolean)
    if (!o.tableLabel.trim() || !o.roundsLabel.trim()) return setError('Give both tables a name.')
    if (!categories.length) return setError('Give at least one NG category.')
    try {
      const b = ngPointsTracker(draft.fields, { ...o, tableLabel: o.tableLabel.trim(), roundsLabel: o.roundsLabel.trim(), categories })
      const { patch, kept } = patchIfEmpty(draft, b.patch)
      onChange({ fields: [...draft.fields, ...b.fields], ...patch })
      onInserted(
        `Added the NG points tracker: ${b.fields.length} fields (${b.fields.filter((f) => !f.hiddenFromForm).length} on the form, the rest hidden counters).` +
          (kept.length ? ` Kept this activity's own ${kept.map((k) => SETTING_NAMES[k] ?? k).join(', ')}.` : ''),
        b.fields[0]?.key
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The block could not be added.')
    }
  }

  function insertSaved(fields: FieldDefinition[], name: string) {
    try {
      const { fields: nf } = rekeyBlock(fields, freePrefix(draft.fields, 'blk'))
      onChange({ fields: [...draft.fields, ...nf] })
      onInserted(`Added the block "${name}": ${nf.length} fields.`, nf[0]?.key)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The block could not be added.')
    }
  }

  return (
    <div className="mb-2 rounded-lg border border-[var(--color-accent)] bg-[var(--color-surface)] p-3 text-xs" data-blocks-panel>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-sm font-semibold text-[var(--color-text)]">Add a block of fields</span>
        <button type="button" onClick={onClose} className="text-[var(--color-muted)] hover:underline">Close</button>
      </div>

      <div className="rounded border border-[var(--color-border)] bg-white p-3">
        <div className="font-medium text-[var(--color-text)]">NG points tracker</div>
        <p className="mt-0.5 text-[var(--color-muted)]">
          One row per NG point: the vendor gives a plan and a target date, the PIC accepts or sends it back, the vendor
          closes it and the PIC accepts the closure. Points not closed move to the next round. Adds a Result field, the
          points table, a re-check table (one row per round), the hidden counters and Status / Case status, all editable
          afterwards. Works the same way as Part inspection.
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-3">
          <label className="space-y-0.5"><span className="block text-[var(--color-muted)]">Points table name</span>
            <input className={box} value={o.tableLabel} onChange={(e) => setO({ ...o, tableLabel: e.target.value })} aria-label="Points table name" /></label>
          <label className="space-y-0.5"><span className="block text-[var(--color-muted)]">Re-check table name</span>
            <input className={box} value={o.roundsLabel} onChange={(e) => setO({ ...o, roundsLabel: e.target.value })} aria-label="Re-check table name" /></label>
          <label className="space-y-0.5"><span className="block text-[var(--color-muted)]">NG categories (comma separated)</span>
            <input className={box} value={cats} onChange={(e) => setCats(e.target.value)} aria-label="NG categories" /></label>
          <label className="space-y-0.5"><span className="block text-[var(--color-muted)]">Who raises NG points</span>
            <select className={box} value={o.raisedBy} onChange={(e) => setO({ ...o, raisedBy: e.target.value as NgTrackerOptions['raisedBy'] })} aria-label="Who raises NG points">
              <option value="Both">Vendor and PIC</option><option value="PIC">PIC only</option><option value="Vendor">Vendor only</option>
            </select></label>
          <label className="space-y-0.5"><span className="block text-[var(--color-muted)]">Who gives the result (OK / NG)</span>
            <select className={box} value={o.resultBy} onChange={(e) => setO({ ...o, resultBy: e.target.value as NgTrackerOptions['resultBy'] })} aria-label="Who gives the result">
              <option value="PIC">PIC</option><option value="Vendor">Vendor (PIC validates)</option>
            </select></label>
          <label className="flex items-center gap-2 pt-4"><input type="checkbox" checked={o.deviation} onChange={(e) => setO({ ...o, deviation: e.target.checked })} />
            <span>Ask for a deviation (E-Doc) when a target date is after the MRD</span></label>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <Button size="sm" onClick={insertTracker}>Add NG points tracker</Button>
          {error && <span className="text-destructive" role="alert">{error}</span>}
        </div>
      </div>

      <div className="mt-3">
        <div className="font-medium text-[var(--color-text)]">Saved blocks</div>
        {fieldBlocks.length === 0 ? (
          <p className="mt-0.5 text-[var(--color-muted)]">None yet. On a table row, use the bookmark icon to save that table with its counters as a block.</p>
        ) : (
          <ul className="mt-1 space-y-1">
            {fieldBlocks.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-2 rounded border border-[var(--color-border)] bg-white px-2 py-1">
                <span><span className="font-medium text-[var(--color-text)]">{b.name}</span> <span className="text-[var(--color-muted)]">· {b.fields.length} fields{b.fromActivity ? ` · from ${b.fromActivity}` : ''}</span></span>
                <span className="flex gap-2">
                  <button type="button" className="text-[var(--color-accent)] hover:underline" onClick={() => insertSaved(b.fields, b.name)}>Add</button>
                  <button type="button" className="text-destructive hover:underline" onClick={() => deleteFieldBlock(b.id)} aria-label={`Delete block ${b.name}`}>Delete</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

/** "Save as block" for a table field: the table with every field that works it. */
export function useSaveAsBlock(draft: BuilderDraft) {
  const { saveFieldBlock } = useQAStore()
  return (rootKey: string, name: string) => {
    const fields = collectBlock(draft.fields, rootKey)
    saveFieldBlock({ id: `blk-${Date.now()}`, name, fields: structuredClone(fields), fromActivity: draft.name || undefined, savedAt: new Date().toISOString() })
    return fields.length
  }
}
