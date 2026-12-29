/**
 * Field library → "Building blocks": ready sets of fields and rules taken from activities already in use, and blocks
 * saved with "Save as block". Picking one asks its few questions, then adds it (blockKit.addBlock). Added fields are
 * ordinary fields: everything stays editable, and a later change to a block does not touch this activity (a copy).
 */
import { useState } from 'react'
import type { ActivityDefinition, SavedFieldBlock } from '../../domain'
import { Button, Icon } from '../../components'
import { useQAStore } from '../../store/qaStore'
import { BASE_BLOCKS, blockDefaults, type BaseBlock, type BlockAnswers } from '../../mock/baseBlocks'
import { BLOCK_SETTING_NAMES, addBlock, savedBlockFields } from './blockKit'

export type PickedBlock = { kind: 'base'; block: BaseBlock } | { kind: 'saved'; block: SavedFieldBlock }

/** The blocks, as a group of the field library. */
export function BlockList({ query, onPick }: { query: string; onPick: (b: PickedBlock) => void }) {
  const saved = useQAStore((s) => s.fieldBlocks ?? [])
  const q = query.toLowerCase()
  const base = BASE_BLOCKS.filter((b) => !q || `${b.label} ${b.hint}`.toLowerCase().includes(q))
  const mine = saved.filter((b) => !q || b.name.toLowerCase().includes(q))
  if (!base.length && !mine.length) return null
  const item = 'flex w-full items-start gap-2 rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-left hover:border-[var(--color-accent)] hover:bg-[#f5f8ff]'
  return (
    <div data-block-library>
      <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">Building blocks</div>
      <div className="space-y-1">
        {base.map((b) => (
          <button key={b.id} type="button" className={item} onClick={() => onPick({ kind: 'base', block: b })} data-block={b.id}>
            <span className="mt-0.5 text-[var(--color-accent)]"><Icon name="grid" size={14} /></span>
            <span><span className="block text-[12px] font-semibold leading-4">{b.label}</span><span className="block text-[10.5px] leading-4 text-[var(--color-muted)]">{b.hint}</span></span>
          </button>
        ))}
        {mine.map((b) => (
          <button key={b.id} type="button" className={item} onClick={() => onPick({ kind: 'saved', block: b })} data-saved-block={b.id}>
            <span className="mt-0.5 text-[var(--color-accent)]"><Icon name="star" size={14} /></span>
            <span><span className="block text-[12px] font-semibold leading-4">{b.name}</span><span className="block text-[10.5px] leading-4 text-[var(--color-muted)]">Saved block · {b.fields.length} fields{b.fromActivity ? ` · from ${b.fromActivity}` : ''}</span></span>
          </button>
        ))}
      </div>
    </div>
  )
}

const box = 'h-8 w-full rounded-lg border border-[var(--color-border)] bg-white px-2.5 text-[12.5px]'

/** The block's questions, then "Add to the form". */
export function BlockDialog({ picked, def, afterKey, onCancel, onAdded }: {
  picked: PickedBlock
  def: ActivityDefinition
  afterKey: string | null
  onCancel: () => void
  onAdded: (next: ActivityDefinition, message: string, firstKey?: string) => void
}) {
  const deleteFieldBlock = useQAStore((s) => s.deleteFieldBlock)
  const [a, setA] = useState<BlockAnswers>(() => (picked.kind === 'base' ? blockDefaults(picked.block) : {}))
  const [error, setError] = useState('')
  const title = picked.kind === 'base' ? picked.block.label : picked.block.name

  function add() {
    setError('')
    try {
      const built = picked.kind === 'base' ? picked.block.build(def.fields, a) : { fields: savedBlockFields(def, picked.block.fields), patch: {} }
      const { def: next, kept } = addBlock(def, built.fields, built.patch, afterKey)
      const onForm = built.fields.filter((f) => !f.hiddenFromForm).length
      onAdded(next,
        `Added “${title}”: ${built.fields.length} field${built.fields.length === 1 ? '' : 's'}` + (onForm < built.fields.length ? ` (${onForm} on the form, the rest worked out by the system)` : '') + '.' +
          (kept.length ? ` This activity's own ${kept.map((k) => BLOCK_SETTING_NAMES[k] ?? k).join(', ')} ${kept.length === 1 ? 'was' : 'were'} kept.` : ''),
        // the block's last field on the form: the next field or block goes after the whole block
        [...built.fields].reverse().find((f) => !f.hiddenFromForm)?.key)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The block could not be added.')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" role="dialog" aria-modal="true" aria-label={`Add ${title}`} onKeyDown={(e) => { if (e.key === 'Escape') onCancel() }}>
      <div className="w-full max-w-[520px] rounded-xl bg-white p-5 shadow-xl" data-block-dialog>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="m-0 text-[15px] font-semibold">Add a building block: {title}</h3>
            <p className="mt-1 text-[12px] text-[var(--color-muted)]">
              {picked.kind === 'base' ? <>{picked.block.hint}. Taken from {picked.block.from}.</> : <>Saved block · {picked.block.fields.length} fields{picked.block.fromActivity ? ` · from ${picked.block.fromActivity}` : ''}.</>}
              {' '}Added as ordinary fields you can change afterwards.
            </p>
          </div>
          <button type="button" onClick={onCancel} aria-label="Close" className="text-[var(--color-muted)] hover:text-[var(--color-text)]"><Icon name="close" size={14} /></button>
        </div>
        {picked.kind === 'base' && (
          <div className="mt-4 space-y-3">
            {picked.block.questions.map((q) => (
              <label key={q.id} className="block">
                {q.kind === 'yesNo' ? (
                  <span className="flex items-center gap-2 text-[12.5px]"><input type="checkbox" checked={a[q.id] === true} onChange={(e) => setA({ ...a, [q.id]: e.target.checked })} />{q.label}</span>
                ) : (
                  <>
                    <span className="mb-1 block text-[12px] font-medium text-[var(--color-text)]">{q.label}</span>
                    {q.kind === 'text' && <input className={box} value={String(a[q.id] ?? '')} onChange={(e) => setA({ ...a, [q.id]: e.target.value })} placeholder={q.hint} />}
                    {q.kind === 'list' && <input className={box} value={(Array.isArray(a[q.id]) ? (a[q.id] as string[]) : []).join(', ')} onChange={(e) => setA({ ...a, [q.id]: e.target.value.split(',').map((x) => x.trimStart()) })} placeholder="Separate with commas" />}
                    {q.kind === 'choice' && <select className={box} value={String(a[q.id] ?? '')} onChange={(e) => setA({ ...a, [q.id]: e.target.value })}>{q.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>}
                    {q.kind === 'text' && q.hint && <span className="mt-0.5 block text-[11px] text-[var(--color-muted)]">{q.hint}</span>}
                  </>
                )}
              </label>
            ))}
          </div>
        )}
        {error && <p className="mt-3 text-[12px] text-[#b42318]" role="alert">{error}</p>}
        <div className="mt-5 flex items-center justify-between gap-2">
          {picked.kind === 'saved'
            ? <button type="button" className="text-[12px] text-[#b42318] hover:underline" onClick={() => { deleteFieldBlock(picked.block.id); onCancel() }}>Delete this saved block</button>
            : <span />}
          <span className="flex gap-2"><Button variant="secondary" size="sm" onClick={onCancel}>Cancel</Button><Button size="sm" onClick={add}>Add to the form</Button></span>
        </div>
      </div>
    </div>
  )
}
