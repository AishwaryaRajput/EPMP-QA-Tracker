/**
 * The activity's journey as a diagram, computed from the ActivityDefinition (steps) and the same statements the
 * If–Then list shows. Nothing here is stored: change the activity and the diagram follows; change the diagram (which
 * edits the activity) and the list follows.
 */
import type { ActivityDefinition } from '../../domain'
import { describeWhen, readStatements, roleLabel, stepName } from './logic'
import type { Statement } from './logic'

export type NodeKind = 'start' | 'end' | 'step' | 'decision' | 'process'

export interface GraphNode {
  id: string
  kind: NodeKind
  x: number
  y: number
  w: number
  h: number
  title: string
  /** step: the step's index */
  step?: number
  role?: string
  /** decision: what it asks in words, and the statement behind it */
  question?: string
  statementId?: string
  outcomes?: string[]
  tatDays?: number
  /** Short facts shown on a step: reviews, gates, rule counts. */
  badges: { text: string; statementId?: string; tone?: 'info' | 'warn' }[]
}

export interface GraphEdge {
  id: string
  from: string
  to: string
  label?: string
  kind: 'next' | 'yes' | 'no' | 'back' | 'detour'
  path: string
  lx: number
  ly: number
  statementId?: string
}

export interface Graph { nodes: GraphNode[]; edges: GraphEdge[]; width: number; height: number; nodesOfStatement: Record<string, string[]>; statementsOfNode: Record<string, string[]> }

const STEP_W = 208
const STEP_H = 112
const DEC_W = 148
const DEC_H = 96
const TERM = 60
const GAP = 64
const SPINE_Y = 250

export function buildGraph(def: ActivityDefinition): Graph {
  const stmts = readStatements(def)
  const steps = def.flow.steps
  const nodes: GraphNode[] = []
  const edges: GraphEdge[] = []
  const nodesOfStatement: Record<string, string[]> = {}
  const statementsOfNode: Record<string, string[]> = {}
  const link = (sid: string, nid: string) => {
    nodesOfStatement[sid] = [...(nodesOfStatement[sid] ?? []), nid]
    statementsOfNode[nid] = [...(statementsOfNode[nid] ?? []), sid]
  }

  const submitIdx = Math.max(0, steps.findIndex((s) => s.allowedOutcomes.includes('Submit')))
  const approveIdx = (() => { for (let i = steps.length - 1; i >= 0; i--) if (steps[i].allowedOutcomes.includes('Approve')) return i; return steps.length - 1 })()
  const sendBack = stmts.find((s) => s.then.type === 'sendBack')
  const deviation = stmts.find((s) => s.then.type === 'deviation')
  const rounds = stmts.filter((s) => s.then.type === 'nextRound')
  const skips = stmts.filter((s): s is Statement & { then: { type: 'skipStep'; step: number } } => s.then.type === 'skipStep')
  const gate = stmts.find((s) => s.then.type === 'allowApproval')
  const lock = stmts.find((s) => s.then.type === 'lockForm')

  // The spine, left to right.
  type Slot = { node: GraphNode }
  const spine: Slot[] = []
  const put = (n: Omit<GraphNode, 'x' | 'y' | 'badges'> & { badges?: GraphNode['badges'] }) => {
    const node: GraphNode = { badges: [], ...n, x: 0, y: 0 }
    nodes.push(node)
    spine.push({ node })
    return node
  }
  put({ id: 'start', kind: 'start', title: 'Start', w: TERM, h: TERM })

  steps.forEach((st, i) => {
    const sk = skips.find((s) => s.then.step === i)
    if (sk) {
      const d = put({ id: `d:${sk.id}`, kind: 'decision', title: 'Skip?', question: `Skip “${stepName(def, i)}” when ${describeWhen(sk.when, def)}`, statementId: sk.id, w: DEC_W, h: DEC_H })
      link(sk.id, d.id)
    }
    const n = put({ id: `step:${i}`, kind: 'step', step: i, role: st.role, title: stepName(def, i), outcomes: st.allowedOutcomes, tatDays: st.tatDays, w: STEP_W, h: STEP_H })
    if (i === approveIdx && gate) { n.badges.push({ text: 'Approve only when conditions are met', statementId: gate.id, tone: 'info' }); link(gate.id, n.id) }
    if (i === approveIdx && lock) { n.badges.push({ text: 'Form locks when…', statementId: lock.id, tone: 'info' }); link(lock.id, n.id) }
    // Table rows this role reviews.
    for (const f of def.fields) {
      f.rowReview?.stages.forEach((rs) => {
        if (rs.role !== st.role) return
        n.badges.push({ text: `Reviews each ${f.rowNoun ?? 'row'} in “${f.label}”`, tone: 'info' })
        stmts.filter((x) => x.then.type === 'reject' && x.then.table === f.key).forEach((x) => { link(x.id, n.id) })
      })
    }
    // Form rules owned by this role.
    const ownRules = stmts.filter((x) => {
      if (x.then.type !== 'field') return false
      const t = x.then.target
      const fs = t.kind === 'field' ? def.fields.filter((f) => f.key === t.key) : def.fields.filter((f) => f.section === t.name)
      return fs.some((f) => f.enteredBy === st.role)
    })
    ownRules.forEach((x) => link(x.id, n.id))
    if (ownRules.length) n.badges.push({ text: `${ownRules.length} form rule${ownRules.length === 1 ? '' : 's'}`, statementId: ownRules[0].id })

    if (i === submitIdx && sendBack) {
      const d = put({ id: `d:${sendBack.id}`, kind: 'decision', title: 'Send back?', question: `Back to the Vendor when ${describeWhen(sendBack.when, def)}`, statementId: sendBack.id, w: DEC_W, h: DEC_H })
      link(sendBack.id, d.id)
    }
    if (i === approveIdx - 1 && deviation && approveIdx > 0) {
      const d = put({ id: `d:${deviation.id}`, kind: 'decision', title: 'Deviation?', question: `Start the Deviation process when ${describeWhen(deviation.when, def)}`, statementId: deviation.id, w: DEC_W, h: DEC_H })
      link(deviation.id, d.id)
    }
  })
  if (deviation && approveIdx <= 0 && steps.length) {
    const d = put({ id: `d:${deviation.id}`, kind: 'decision', title: 'Deviation?', question: `Start the Deviation process when ${describeWhen(deviation.when, def)}`, statementId: deviation.id, w: DEC_W, h: DEC_H })
    link(deviation.id, d.id)
  }
  for (const r of rounds) {
    const d = put({ id: `d:${r.id}`, kind: 'decision', title: 'Another round?', question: `Start the next round when ${describeWhen(r.when, def)}`, statementId: r.id, w: DEC_W, h: DEC_H })
    link(r.id, d.id)
  }
  put({ id: 'end', kind: 'end', title: 'Closed', w: TERM, h: TERM })

  // Positions.
  let x = 24
  for (const s of spine) {
    s.node.x = x
    s.node.y = SPINE_Y - s.node.h / 2
    x += s.node.w + GAP
  }
  const width = x - GAP + 24
  const byId = (id: string) => nodes.find((n) => n.id === id)!
  const cx = (n: GraphNode) => n.x + n.w / 2
  const cy = (n: GraphNode) => n.y + n.h / 2
  const right = (n: GraphNode) => ({ x: n.x + n.w, y: cy(n) })
  const left = (n: GraphNode) => ({ x: n.x, y: cy(n) })

  let ei = 0
  const straight = (a: GraphNode, b: GraphNode, kind: GraphEdge['kind'], label?: string, statementId?: string) => {
    const p = right(a), q = left(b)
    edges.push({ id: `e${ei++}`, from: a.id, to: b.id, kind, label, path: `M${p.x},${p.y} L${q.x},${q.y}`, lx: (p.x + q.x) / 2, ly: p.y - 8, statementId })
  }
  // Consecutive nodes of the spine.
  for (let i = 0; i < spine.length - 1; i++) {
    const a = spine[i].node, b = spine[i + 1].node
    // A decision's "no" runs forward; its "yes" is drawn separately below.
    const label = a.kind === 'decision' ? 'no' : undefined
    // A skip decision: forward to the step is "no".
    straight(a, b, a.kind === 'decision' ? 'no' : 'next', label, a.statementId)
  }
  // Arcs below the spine (loops back) and above (detours), stacked by span so they do not overlap.
  let below = 0
  // An arc whose end is not drawn (e.g. a send-back rule while the journey has no steps yet) is left out.
  const arcBelow = (a: GraphNode | undefined, b: GraphNode | undefined, label: string, statementId?: string, kind: GraphEdge['kind'] = 'back') => {
    if (!a || !b) return
    const depth = 64 + below * 26
    below++
    const sx = cx(a), sy = a.y + a.h, tx = cx(b), ty = b.y + b.h
    const yy = Math.max(sy, ty) + depth
    edges.push({ id: `e${ei++}`, from: a.id, to: b.id, kind, label, statementId, path: `M${sx},${sy} C${sx},${yy} ${tx},${yy} ${tx},${ty}`, lx: (sx + tx) / 2, ly: yy - 6 })
  }
  let above = 0
  const arcAbove = (a: GraphNode | undefined, b: GraphNode | undefined, label: string, statementId?: string) => {
    if (!a || !b) return
    const depth = 58 + above * 26
    above++
    const sx = cx(a), sy = a.y, tx = cx(b), ty = b.y
    const yy = Math.min(sy, ty) - depth
    edges.push({ id: `e${ei++}`, from: a.id, to: b.id, kind: 'yes', label, statementId, path: `M${sx},${sy} C${sx},${yy} ${tx},${yy} ${tx},${ty}`, lx: (sx + tx) / 2, ly: yy + 12 })
  }

  const firstStep = steps.length ? byId('step:0') : undefined
  // Send back: the decision returns to the Vendor's step.
  if (sendBack) {
    const d = byId(`d:${sendBack.id}`)
    const vi = Math.max(0, steps.findIndex((s) => s.role === 'Vendor'))
    arcBelow(d, byId(`step:${vi}`), 'yes · back to Vendor', sendBack.id)
  }
  // Skip: "yes" jumps over the step.
  for (const sk of skips) {
    const d = byId(`d:${sk.id}`)
    const after = spine[spine.findIndex((s) => s.node === d) + 2]?.node
    if (after) arcAbove(d, after, 'yes · skip', sk.id)
  }
  // Deviation: "yes" goes through the Deviation process above the spine, then on to the next node.
  if (deviation && byId(`d:${deviation.id}`)) {
    const d = byId(`d:${deviation.id}`)
    const idx = spine.findIndex((s) => s.node === d)
    const nxt = spine[idx + 1]?.node
    const pw = 176, ph = 64
    const proc: GraphNode = { id: 'proc:deviation', kind: 'process', title: 'Deviation process (E-Doc, approvals)', w: pw, h: ph, x: cx(d) + (DEC_W / 2 + GAP + STEP_W / 2) - pw / 2, y: SPINE_Y - 190, badges: [], statementId: deviation.id }
    nodes.push(proc)
    link(deviation.id, proc.id)
    const sx = cx(d), sy = d.y
    edges.push({ id: `e${ei++}`, from: d.id, to: proc.id, kind: 'yes', label: 'yes', statementId: deviation.id, path: `M${sx},${sy} C${sx},${proc.y + ph / 2} ${sx},${proc.y + ph / 2} ${proc.x},${proc.y + ph / 2}`, lx: sx + 8, ly: sy - 40 })
    if (nxt) {
      const tx = cx(nxt), ty = nxt.y
      edges.push({ id: `e${ei++}`, from: proc.id, to: nxt.id, kind: 'detour', statementId: deviation.id, path: `M${proc.x + pw},${proc.y + ph / 2} C${tx},${proc.y + ph / 2} ${tx},${proc.y + ph / 2} ${tx},${ty}`, lx: tx, ly: proc.y + ph / 2 - 6 })
    }
  }
  // Rounds: "yes" returns to the step where the round's table is filled.
  for (const r of rounds) {
    if (r.then.type !== 'nextRound') continue
    const d = byId(`d:${r.id}`)
    const host = def.fields.find((f) => f.key === (r.then as { host: string }).host)
    const si = Math.max(0, steps.findIndex((s) => s.role === host?.enteredBy))
    arcBelow(d, byId(`step:${si}`), 'yes · next round', r.id)
  }
  // Steps that can send back, and rows a reviewer can reject.
  steps.forEach((st, i) => {
    if (i > 0 && st.allowedOutcomes.includes('Send back') && firstStep) arcBelow(byId(`step:${i}`), byId(`step:0`), 'send back')
  })
  for (const s of stmts.filter((x) => x.then.type === 'reject')) {
    if (s.then.type !== 'reject') continue
    const f = def.fields.find((x) => x.key === (s.then as { table: string }).table)
    const stage = f?.rowReview?.stages[(s.then as { stage: number }).stage]
    const route = stage?.rejectTo[(s.then as { routeIndex: number }).routeIndex]
    if (!stage || !route || route.to === 'Close') continue
    const from = steps.findIndex((x) => x.role === stage.role)
    const to = steps.findIndex((x) => x.role === route.to)
    if (from > 0 && to >= 0 && to < from) arcBelow(byId(`step:${from}`), byId(`step:${to}`), `rejected ${f?.rowNoun ?? 'row'} → ${roleLabel(route.to)}`, s.id)
  }

  const height = SPINE_Y + 150 + below * 26 + 40
  return { nodes, edges, width: Math.max(width, 480), height: Math.max(height, 420), nodesOfStatement, statementsOfNode }
}
