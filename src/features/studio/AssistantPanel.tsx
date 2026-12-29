/**
 * Configuration Assistant panel: describe the activity, review each proposed change, adjust it, accept it on its
 * own (or all). Nothing is applied until accepted and nothing is ever published from here.
 */
import { useState } from 'react'
import type { ActivityDefinition } from '../../domain'
import { Button, Icon } from '../../components'
import type { PersonaId } from '../../store/personaStore'
import { acceptItem, localAssistant } from './assistant'
import type { Proposal, ProposalArea } from './assistant'
import { OWNER_ROLES, ownerLabel } from './fieldKit'
import { Pill, inputCls, selectCls } from './ui'

type Edit = { label?: string; options?: string; role?: PersonaId | 'System' }
const AREA_TONE: Record<ProposalArea, 'accent' | 'success' | 'warning' | 'neutral'> = { Form: 'accent', Workflow: 'success', Rule: 'warning', Permission: 'neutral', Validation: 'neutral', Rounds: 'warning' }
const EXAMPLE = 'I need a part inspection form where the vendor records OK or NG. If NG, they must add defect details and a corrective action plan. PIC must approve the plan before closure. Unresolved defects should carry forward into subsequent inspection rounds.'

export function AssistantPanel({ def, setDef, onClose }: { def: ActivityDefinition; setDef: (d: ActivityDefinition) => void; onClose: () => void }) {
  const [text, setText] = useState('')
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const [accepted, setAccepted] = useState<Set<string>>(new Set())
  const [rejected, setRejected] = useState<Set<string>>(new Set())
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const [open, setOpen] = useState<string | null>(null)

  async function propose() {
    const p = await localAssistant.propose(text, def)
    setProposal(p); setAccepted(new Set()); setRejected(new Set()); setEdits({})
  }
  function accept(id: string) {
    if (!proposal) return
    const r = acceptItem(def, proposal.items, id, accepted, edits)
    if (!r.applied.length) return
    setDef(r.def)
    setAccepted(new Set([...accepted, ...r.applied]))
  }
  function acceptAll() {
    if (!proposal) return
    let d = def
    const done = new Set(accepted)
    for (const it of proposal.items) {
      if (done.has(it.id) || rejected.has(it.id) || it.skipped || it.requires.some((r) => rejected.has(r))) continue
      const r = acceptItem(d, proposal.items, it.id, done, edits)
      d = r.def; r.applied.forEach((a) => done.add(a))
    }
    setDef(d); setAccepted(done)
  }
  const pending = proposal?.items.filter((i) => !accepted.has(i.id) && !rejected.has(i.id) && !i.skipped) ?? []

  return (
    <aside className="fixed inset-y-0 right-0 z-[70] flex w-[460px] max-w-full flex-col border-l border-[var(--color-border)] bg-white shadow-2xl" aria-label="Configuration assistant">
      <div className="flex flex-shrink-0 items-center gap-2 border-b border-[var(--color-border)] px-4 py-3">
        <span className="text-[var(--color-accent)]"><Icon name="spark" size={18} /></span>
        <div className="flex-1"><div className="text-[13px] font-semibold">Configuration assistant</div><div className="text-[11px] text-[var(--color-muted)]">Suggests changes. You decide what is applied.</div></div>
        <button type="button" onClick={onClose} className="rounded p-1 text-[#475467] hover:bg-[#f2f4f7]" aria-label="Close assistant"><Icon name="close" size={16} /></button>
      </div>
      <div className="flex-shrink-0 space-y-2 border-b border-[var(--color-border)] p-4">
        <textarea className={`${inputCls} h-28 py-2`} value={text} onChange={(e) => setText(e.target.value)} placeholder="Describe the activity: who fills what, what happens on each result, who approves, what repeats…" aria-label="Describe the activity" />
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={propose} disabled={!text.trim()}>Suggest changes</Button>
          {!text && <button type="button" className="text-[11.5px] font-semibold text-[var(--color-accent)]" onClick={() => setText(EXAMPLE)}>Use an example</button>}
          <span className="ml-auto text-[10.5px] text-[var(--color-muted)]">{localAssistant.label}</span>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
        {!proposal && <div className="text-[12px] text-[var(--color-muted)]">The assistant reads your description and proposes form fields, workflow steps, If–Then rules, permissions and checks. Each one can be changed, accepted or left out. Your existing setup is never overwritten.</div>}
        {proposal && (
          <>
            <div className="flex items-center gap-2 text-[12px]"><span className="flex-1">{proposal.summary}</span>{pending.length > 0 && <Button size="sm" variant="secondary" onClick={acceptAll}>Accept all</Button>}</div>
            {proposal.unmatched.length > 0 && <div className="rounded-lg bg-[#fffaeb] px-2.5 py-2 text-[11.5px] text-[#b54708]"><b>Not understood:</b> {proposal.unmatched.map((u) => `“${u}”`).join(' ')} Add these by hand or reword them.</div>}
            {proposal.items.map((it) => {
              const done = accepted.has(it.id), no = rejected.has(it.id)
              const blocked = it.requires.some((r) => rejected.has(r))
              const e = edits[it.id] ?? {}
              return (
                <div key={it.id} className={`rounded-xl border p-2.5 ${done ? 'border-[#abefc6] bg-[#f6fef9]' : no || it.skipped ? 'border-[var(--color-border)] bg-[var(--color-surface)] opacity-60' : 'border-[var(--color-border)] bg-white'}`}>
                  <div className="flex items-start gap-2">
                    <Pill tone={AREA_TONE[it.area]}>{it.area}</Pill>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-semibold leading-snug">{it.title}</div>
                      <div className="text-[11.5px] text-[var(--color-ink-muted)]">{it.skipped ?? it.detail}</div>
                      {it.requires.length > 0 && !done && <div className="mt-0.5 text-[10.5px] text-[var(--color-muted)]">Needs: {it.requires.map((r) => proposal.items.find((x) => x.id === r)?.title).join('; ')}</div>}
                    </div>
                  </div>
                  {open === it.id && it.editable && !done && (
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <input className={`${inputCls} col-span-2`} value={e.label ?? it.editable.label} onChange={(ev) => setEdits({ ...edits, [it.id]: { ...e, label: ev.target.value } })} aria-label="Name" />
                      {it.editable.options !== undefined && <input className={`${inputCls} col-span-2`} value={e.options ?? it.editable.options} onChange={(ev) => setEdits({ ...edits, [it.id]: { ...e, options: ev.target.value } })} aria-label="Choices, comma separated" />}
                      {it.editable.role && <select className={`${selectCls} col-span-2`} value={e.role ?? it.editable.role} onChange={(ev) => setEdits({ ...edits, [it.id]: { ...e, role: ev.target.value as PersonaId } })} aria-label="Filled in by">{OWNER_ROLES.map((r) => <option key={r} value={r}>{ownerLabel(r)}</option>)}</select>}
                    </div>
                  )}
                  <div className="mt-2 flex items-center gap-1.5">
                    {done ? <Pill tone="success">Applied</Pill> : no ? <><Pill>Left out</Pill><button type="button" className="text-[11px] text-[var(--color-accent)]" onClick={() => { const n = new Set(rejected); n.delete(it.id); setRejected(n) }}>Undo</button></> : it.skipped ? <Pill>Already there</Pill> : (
                      <>
                        <Button size="sm" onClick={() => accept(it.id)} disabled={blocked} title={blocked ? 'Something it needs was left out' : undefined}>Accept</Button>
                        {it.editable && <Button size="sm" variant="secondary" onClick={() => setOpen(open === it.id ? null : it.id)}>{open === it.id ? 'Done' : 'Change'}</Button>}
                        <Button size="sm" variant="ghost" onClick={() => setRejected(new Set([...rejected, it.id]))}>Leave out</Button>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
            {proposal.items.length > 0 && pending.length === 0 && <div className="rounded-lg bg-[#ecfdf3] px-2.5 py-2 text-[12px] text-[#067647]">Done. Review the result in the Form and Workflow tabs. Nothing is published until you publish.</div>}
          </>
        )}
      </div>
    </aside>
  )
}
