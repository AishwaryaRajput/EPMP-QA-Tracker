/**
 * Workflow & Rules: the journey as a diagram and as plain If–Then sentences, side by side. Both are drawn from the
 * same ActivityDefinition (logic.ts), so an edit in either shows in the other at once, and selecting something in
 * one highlights its counterpart in the other.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ActivityDefinition } from '../../domain'
import { Button, Icon } from '../../components'
import { conditionUnset } from '../../engine/rules'
import { buildGraph } from './flowGraph'
import type { GraphEdge, GraphNode } from './flowGraph'
import { FLOW_TEMPLATES, insertStep } from './flowKit'
import { addStatement, checkLogic, emptyCondition, readStatements, roleColour, roleLabel, sentence } from './logic'
import type { LogicIssue, Statement, Then } from './logic'
import { applyCandidate, parseSentence } from './sentenceParser'
import { RuleRow, StatementEditor, StepEditor, defaultThen, same } from './RuleEditors'
import type { Selection } from './RuleEditors'
import { Disclosure, Field, OptSwitch, Pill, RoleDot, inputCls } from './ui'

export type { Selection }

function NodeView({ n, selected, linked, issue, onSelect, onAddAfter }: { n: GraphNode; selected: boolean; linked: boolean; issue: boolean; onSelect: () => void; onAddAfter?: () => void }) {
  const ring = selected ? 'ring-2 ring-[var(--color-accent)]' : linked ? 'ring-2 ring-[#93b4ff]' : ''
  if (n.kind === 'start' || n.kind === 'end') {
    return <div className="absolute flex items-center justify-center rounded-full border border-[var(--color-border)] bg-white text-[11px] font-semibold text-[var(--color-muted)]" style={{ left: n.x, top: n.y, width: n.w, height: n.h }}>{n.kind === 'start' ? 'Start' : 'Closed'}</div>
  }
  if (n.kind === 'process') {
    return <button type="button" onClick={onSelect} className={`absolute rounded-xl border border-dashed border-[#f79009] bg-[#fffaeb] px-3 text-center text-[11.5px] font-semibold text-[#b54708] ${ring}`} style={{ left: n.x, top: n.y, width: n.w, height: n.h }}>{n.title}</button>
  }
  if (n.kind === 'decision') {
    const stroke = selected ? '#2153f5' : linked ? '#93b4ff' : issue ? '#f79009' : '#b2ccff'
    return (
      <div className="absolute" style={{ left: n.x, top: n.y, width: n.w, height: n.h }}>
        <button type="button" onClick={onSelect} aria-label={n.question} title={n.question} className="relative h-full w-full">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
            <polygon points="50,2 98,50 50,98 2,50" fill={issue ? '#fffaeb' : '#eff4ff'} stroke={stroke} strokeWidth={selected ? 3 : 2} strokeDasharray={issue ? '5 3' : undefined} vectorEffect="non-scaling-stroke" />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center px-5 text-center text-[11.5px] font-semibold leading-tight text-[#1d3a8a]">{n.title}</span>
        </button>
        <div className="mt-1 w-[190px] -translate-x-[21px] text-center text-[10.5px] leading-snug text-[var(--color-muted)]">{n.question}</div>
      </div>
    )
  }
  return (
    <div className={`group absolute rounded-xl border bg-white text-left shadow-sm ${selected ? 'border-[var(--color-accent)]' : 'border-[var(--color-border)]'} ${ring}`} style={{ left: n.x, top: n.y, width: n.w, minHeight: n.h }}>
      <button type="button" onClick={onSelect} className="block w-full rounded-xl text-left" aria-label={`Step ${n.title}`}>
        <div className="h-1.5 rounded-t-xl" style={{ background: roleColour(n.role ?? '') }} />
        <div className="px-3 pb-2 pt-2">
          <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
            <RoleDot role={n.role ?? ''} />{roleLabel(n.role ?? '')}
            {typeof n.tatDays === 'number' && <span className="ml-auto inline-flex items-center gap-0.5 normal-case tracking-normal text-[var(--color-ink-muted)]" title="Turnaround time"><Icon name="calendar-month" size={11} />{n.tatDays}d</span>}
          </div>
          <div className="mt-0.5 text-[13px] font-semibold leading-tight">{n.title}</div>
          <div className="mt-1.5 flex flex-wrap gap-1">{(n.outcomes ?? []).map((o) => <span key={o} className="rounded bg-[#f2f4f7] px-1.5 py-0.5 text-[10px] font-medium text-[#475467]">{o}</span>)}</div>
          {n.badges.length > 0 && <div className="mt-1.5 space-y-0.5">{n.badges.map((b, i) => <div key={i} className="truncate text-[10.5px] text-[#175cd3]" title={b.text}>• {b.text}</div>)}</div>}
        </div>
      </button>
      {onAddAfter && (
        <button type="button" onClick={onAddAfter} title="Add a step after this one" aria-label="Add a step after this one"
          className="absolute -right-[34px] top-1/2 z-10 hidden h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--color-border)] bg-white text-[var(--color-accent)] shadow group-hover:flex focus:flex">
          <Icon name="circle-plus" size={16} />
        </button>
      )}
    </div>
  )
}

function EdgeView({ e, hot }: { e: GraphEdge; hot: boolean }) {
  const kind = hot ? 'hot' : e.kind === 'back' ? 'back' : e.kind === 'yes' || e.kind === 'detour' ? 'yes' : 'plain'
  const colour = { hot: '#2153f5', back: '#d92d20', yes: '#f79009', plain: '#98a2b3' }[kind]
  return (
    <g>
      <path d={e.path} fill="none" stroke={colour} strokeWidth={hot ? 2.5 : 1.6} strokeDasharray={e.kind === 'back' || e.kind === 'detour' ? '5 4' : undefined} markerEnd={`url(#arrow-${kind})`} />
      {e.label && <text x={e.lx} y={e.ly} textAnchor="middle" fontSize="10.5" fill={colour} fontWeight={600} stroke="white" strokeWidth={4} paintOrder="stroke">{e.label}</text>}
    </g>
  )
}

function Diagram({ def, sel, setSel, issues, onAddStep, zoom }: { def: ActivityDefinition; sel: Selection; setSel: (s: Selection) => void; issues: LogicIssue[]; onAddStep: (after: number) => void; zoom: number }) {
  const g = useMemo(() => buildGraph(def), [def])
  const selStmt = sel?.kind === 'stmt' ? sel.id : null
  const linkedNodes = new Set<string>(selStmt ? g.nodesOfStatement[selStmt] ?? [] : [])
  const issueStmts = new Set(issues.filter((i) => i.statementId).map((i) => i.statementId!))
  return (
    <div style={{ width: g.width * zoom, height: g.height * zoom }}>
      <div className="relative" style={{ width: g.width, height: g.height, transform: `scale(${zoom})`, transformOrigin: '0 0' }} onClick={() => setSel(null)}>
        <svg className="absolute inset-0" width={g.width} height={g.height} aria-hidden>
          <defs>
            {([['plain', '#98a2b3'], ['yes', '#f79009'], ['back', '#d92d20'], ['hot', '#2153f5']] as const).map(([id, c]) => (
              <marker key={id} id={`arrow-${id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill={c} /></marker>
            ))}
          </defs>
          {g.edges.map((e) => <EdgeView key={e.id} e={e} hot={!!selStmt && e.statementId === selStmt} />)}
        </svg>
        <div onClick={(ev) => ev.stopPropagation()}>
          {g.nodes.map((n) => (
            <NodeView key={n.id} n={n}
              selected={(sel?.kind === 'step' && n.id === `step:${sel.index}`) || (!!selStmt && n.statementId === selStmt)}
              linked={linkedNodes.has(n.id)}
              issue={!!n.statementId && issueStmts.has(n.statementId)}
              onSelect={() => setSel(n.kind === 'step' ? { kind: 'step', index: n.step! } : n.statementId ? { kind: 'stmt', id: n.statementId } : null)}
              onAddAfter={n.kind === 'step' ? () => onAddStep(n.step!) : undefined} />
          ))}
        </div>
      </div>
    </div>
  )
}

function exampleSentences(def: ActivityDefinition): string[] {
  const dd = def.fields.find((f) => (f.type === 'dropdown' || f.type === 'yesNo') && f.options?.length)
  const opt = dd?.options?.[dd.options.length - 1] ?? 'Yes'
  const sec = def.fields.find((f) => f.section)?.section ?? def.fields.find((f) => f.type === 'table')?.label ?? def.fields[1]?.label
  const out: string[] = []
  if (dd && sec) out.push(`IF ${dd.label} is ${opt}, THEN show ${sec}`)
  if (dd) out.push(`IF ${dd.label} is ${opt}, THEN send it back to the Vendor`)
  if (def.fields.some((f) => f.type === 'date' || f.columns?.some((c) => c.type === 'date'))) out.push('IF the latest date extends beyond MRD, THEN initiate the Deviation process')
  return out
}

interface Props { def: ActivityDefinition; setDef: (next: ActivityDefinition) => void; sel: Selection; setSel: (s: Selection) => void; openField?: (key: string) => void }

export function WorkflowEditor({ def, setDef, sel, setSel, openField }: Props) {
  const stmts = useMemo(() => readStatements(def), [def])
  const issues = useMemo(() => checkLogic(def), [def])
  const g = useMemo(() => buildGraph(def), [def])
  const [zoom, setZoom] = useState(1)
  const [typed, setTyped] = useState('')
  const [typedMsg, setTypedMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [menu, setMenu] = useState(false)
  const [notice, setNotice] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const selStmt = sel?.kind === 'stmt' ? stmts.find((s) => s.id === sel.id) : undefined

  // A rule picked on the diagram scrolls into view in the list.
  useEffect(() => {
    if (sel?.kind !== 'stmt') return
    listRef.current?.querySelector(`[data-rule="${sel.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [sel])

  const linkedIds = new Set<string>(sel?.kind === 'step' ? g.statementsOfNode[`step:${sel.index}`] ?? [] : [])
  const issuesFor = (id: string) => issues.filter((i) => i.statementId === id)
  const general = issues.filter((i) => !i.statementId)

  function add(then: Then | null, hint: string) {
    setMenu(false)
    if (!then) { setNotice(hint); return }
    const r = addStatement(def, { when: emptyCondition(), then })
    if (r.error) { setNotice(r.error); return }
    setNotice(r.note ?? '')
    setDef(r.def)
    const all = readStatements(r.def)
    const found = all.find((x) => same(x.then, then) && conditionUnset(x.when ?? undefined)) ?? all.find((x) => x.then.type === then.type)
    if (found) setSel({ kind: 'stmt', id: found.id })
  }

  function tryTyped(apply: boolean) {
    if (!typed.trim()) { setTypedMsg(null); return }
    const p = parseSentence(def, typed)
    if (!p.ok) { setTypedMsg({ ok: false, text: p.message }); return }
    const r = applyCandidate(def, p.candidate)
    if (r.error) { setTypedMsg({ ok: false, text: r.error }); return }
    const tmp: Statement = { id: 'tmp', when: p.candidate.when, then: p.candidate.then }
    if (!apply) {
      const x = p.candidate.then.type === 'reject' ? null : sentence(tmp, r.def)
      setTypedMsg({ ok: true, text: x ? `Understood: IF ${x.ifText}, THEN ${x.thenText}.${r.note ? ` ${r.note}` : ''}` : 'Understood: sets where a rejected row goes.' })
      return
    }
    setDef(r.def)
    setTyped('')
    setTypedMsg({ ok: true, text: `Added.${r.note ? ` ${r.note}` : ''}` })
    const added = readStatements(r.def).find((s) => !stmts.some((o) => o.id === s.id))
    if (added) setSel({ kind: 'stmt', id: added.id })
  }

  const empty = def.flow.steps.length === 0
  const decisions: [string, string, string][] = [
    ['Send back to the Vendor when…', 'sendBack', ''],
    ['Skip a step when…', 'skipStep', 'Add a second step first: the first step cannot be skipped.'],
    ['Start the Deviation process when…', 'deviation', ''],
    ['Start another round when…', 'nextRound', 'Add a table first: each row of it will be one round.'],
    ['Allow Approve only when…', 'allowApproval', ''],
    ['Lock the form when…', 'lockForm', '']
  ]
  const formRules: [string, string][] = [['Show a field when…', 'show'], ['Make a field required when…', 'require'], ['Make a field read-only when…', 'lock'], ['Hide a field when…', 'hide']]

  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_minmax(360px,440px)] gap-3 max-lg:grid-cols-1">
      <section className="epmp-card flex min-h-0 flex-col overflow-hidden" aria-label="Workflow diagram">
        <div className="flex flex-shrink-0 flex-wrap items-center gap-2 border-b border-[var(--color-border)] px-3 py-2">
          <h3 className="m-0 text-[12.5px] font-semibold">Journey</h3>
          <span className="text-[11px] text-[var(--color-muted)]">Click a step or decision to edit it. Hover a step to add one after it.</span>
          <div className="ml-auto flex items-center gap-1">
            <div className="relative">
              <Button variant="secondary" size="sm" onClick={() => setMenu(!menu)} aria-expanded={menu}><Icon name="circle-plus" size={14} />Add decision</Button>
              {menu && (
                <div className="absolute right-0 z-30 mt-1 w-72 rounded-xl border border-[var(--color-border)] bg-white p-1 shadow-lg" role="menu">
                  {decisions.map(([l, t, h]) => <button key={l} type="button" role="menuitem" className="block w-full rounded-lg px-3 py-2 text-left text-[12px] hover:bg-[var(--color-surface)]" onClick={() => add(defaultThen(t, def), h)}>{l}</button>)}
                  <div className="my-1 border-t border-[var(--color-border)]" />
                  {formRules.map(([l, t]) => <button key={l} type="button" role="menuitem" className="block w-full rounded-lg px-3 py-2 text-left text-[12px] hover:bg-[var(--color-surface)]" onClick={() => add(defaultThen(t, def), 'Add a field to the form first.')}>{l}</button>)}
                </div>
              )}
            </div>
            <Button variant="secondary" size="sm" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2)))} aria-label="Zoom out">−</Button>
            <span className="w-9 text-center text-[11px] text-[var(--color-muted)]">{Math.round(zoom * 100)}%</span>
            <Button variant="secondary" size="sm" onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2)))} aria-label="Zoom in">+</Button>
          </div>
        </div>
        {notice && <div className="border-b border-[var(--color-border)] bg-[#fffaeb] px-3 py-1.5 text-[11.5px] text-[#b54708]">{notice}</div>}
        <div className="min-h-0 flex-1 overflow-auto bg-[radial-gradient(#e4e7ec_1px,transparent_1px)] [background-size:18px_18px] p-4">
          {empty ? (
            <div className="mx-auto max-w-xl rounded-xl border border-dashed border-[var(--color-border)] bg-white p-6 text-center">
              <div className="text-[14px] font-semibold">Start with who does what</div>
              <p className="mx-auto mt-1 max-w-sm text-[12px] text-[var(--color-muted)]">Pick the closest journey. You can change every step afterwards.</p>
              <div className="mt-4 grid gap-2">
                {FLOW_TEMPLATES.map((t) => (
                  <button key={t.id} type="button" onClick={() => { setDef({ ...def, flow: { steps: t.steps(def.ownerPersona) } }); setSel({ kind: 'step', index: 0 }) }} className="rounded-xl border border-[var(--color-border)] bg-white p-3 text-left hover:border-[var(--color-accent)] hover:bg-[#f5f8ff]">
                    <div className="text-[12.5px] font-semibold">{t.label}</div><div className="text-[11.5px] text-[var(--color-muted)]">{t.hint}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <Diagram def={def} sel={sel} setSel={setSel} issues={issues} zoom={zoom}
              onAddStep={(after) => {
                const prevVendor = def.flow.steps[after]?.role === 'Vendor'
                setDef(insertStep(def, after, { role: prevVendor ? 'PIC' : 'Vendor', allowedOutcomes: prevVendor ? ['Approve', 'Send back'] : ['Submit'] }))
                setSel({ kind: 'step', index: after + 1 })
              }} />
          )}
        </div>
        <div className="flex flex-shrink-0 flex-wrap items-center gap-3 border-t border-[var(--color-border)] px-3 py-1.5 text-[10.5px] text-[var(--color-muted)]">
          <span className="inline-flex items-center gap-1"><span className="inline-block h-0.5 w-4 bg-[#98a2b3]" />normal path</span>
          <span className="inline-flex items-center gap-1"><span className="inline-block w-4 border-t-2 border-dashed border-[#f79009]" />branch</span>
          <span className="inline-flex items-center gap-1"><span className="inline-block w-4 border-t-2 border-dashed border-[#d92d20]" />goes back</span>
          {!empty && <Button variant="ghost" size="sm" className="ml-auto" onClick={() => { const last = def.flow.steps.length - 1; setDef(insertStep(def, last, { role: 'PIC', allowedOutcomes: ['Approve', 'Send back'] })); setSel({ kind: 'step', index: last + 1 }) }}>+ Add step at the end</Button>}
        </div>
      </section>

      <section className="epmp-card flex min-h-0 flex-col overflow-hidden" aria-label="If–Then rules">
        <div className="flex-shrink-0 border-b border-[var(--color-border)] px-3 py-2">
          <div className="flex items-center justify-between">
            <h3 className="m-0 text-[12.5px] font-semibold">If–Then rules <span className="font-normal text-[var(--color-muted)]">· {stmts.length}</span></h3>
            {issues.length > 0 ? <Pill tone={issues.some((i) => i.severity === 'error') ? 'danger' : 'warning'}>{issues.length} to check</Pill> : stmts.length > 0 ? <Pill tone="success">No problems found</Pill> : null}
          </div>
          <div className="mt-2 flex gap-1.5">
            <input className={inputCls} value={typed} placeholder="Type a rule: IF … THEN …" aria-label="Type a rule in words"
              onChange={(e) => { setTyped(e.target.value); setTypedMsg(null) }} onKeyDown={(e) => { if (e.key === 'Enter') tryTyped(true) }} />
            <Button size="sm" variant="secondary" onClick={() => tryTyped(false)}>Check</Button>
            <Button size="sm" onClick={() => tryTyped(true)} disabled={!typed.trim()}>Add</Button>
          </div>
          {typedMsg && <div className={`mt-1.5 rounded-lg px-2.5 py-1.5 text-[11.5px] ${typedMsg.ok ? 'bg-[#ecfdf3] text-[#067647]' : 'bg-[#fef3f2] text-[#b42318]'}`} role="status">{typedMsg.text}</div>}
          {!typed && exampleSentences(def).length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">{exampleSentences(def).map((e) => <button key={e} type="button" onClick={() => setTyped(e)} className="rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-0.5 text-left text-[10.5px] text-[#475467] hover:border-[var(--color-accent)]">{e}</button>)}</div>
          )}
        </div>
        <div ref={listRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {sel?.kind === 'step' && <StepEditor def={def} index={sel.index} setDef={setDef} setSel={setSel} onAddSkip={() => add({ type: 'skipStep', step: sel.index }, '')} />}
          {sel?.kind === 'step' && linkedIds.size > 0 && <div className="text-[11px] text-[var(--color-muted)]">Rules about this step are outlined below.</div>}
          {stmts.length === 0 && <div className="rounded-xl border border-dashed border-[var(--color-border)] p-4 text-center text-[12px] text-[var(--color-muted)]">No rules yet. Type one above, or use <b>Add decision</b>. Rules make the form and the journey react to the answers.</div>}
          {stmts.map((s) => (
            <div key={s.id}>
              <RuleRow s={s} def={def} selected={selStmt?.id === s.id} linked={linkedIds.has(s.id)} issues={issuesFor(s.id)} onSelect={() => setSel(selStmt?.id === s.id ? null : { kind: 'stmt', id: s.id })} />
              {selStmt?.id === s.id && <div className="mt-1.5"><StatementEditor def={def} s={s} setDef={setDef} setSel={setSel} openField={openField} issues={issuesFor(s.id)} /></div>}
            </div>
          ))}
          {general.length > 0 && (
            <Disclosure title="Other things to check" defaultOpen badge={<Pill tone="warning">{general.length}</Pill>}>
              {general.map((i, k) => (
                <div key={k} className={`rounded-lg px-2.5 py-1.5 text-[11.5px] ${i.severity === 'error' ? 'bg-[#fef3f2] text-[#b42318]' : 'bg-[#fffaeb] text-[#b54708]'}`}>
                  {i.step !== undefined ? <button type="button" className="text-left hover:underline" onClick={() => setSel({ kind: 'step', index: i.step! })}>{i.message}</button> : i.fieldKey && openField ? <button type="button" className="text-left hover:underline" onClick={() => openField(i.fieldKey!)}>{i.message}</button> : i.message}
                </div>
              ))}
            </Disclosure>
          )}
          <Disclosure title="Workflow settings">
            <OptSwitch value={def.allowNotApplicable} onChange={(v) => setDef({ ...def, allowNotApplicable: v })} label="The PIC may mark a part Not applicable" />
            <Field label="Approve button wording"><input className={inputCls} value={def.approveLabel ?? ''} placeholder="Approve" onChange={(e) => setDef({ ...def, approveLabel: e.target.value || undefined })} /></Field>
          </Disclosure>
        </div>
      </section>
    </div>
  )
}
