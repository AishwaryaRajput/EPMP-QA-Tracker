import { useMemo, useState } from 'react'
import { PartAttrSelects, hasAttrValues, matchAttrValues } from '../partAttrFilters'
import type { PartAttrValues } from '../partAttrFilters'
import { PageHeader, Card, Tabs } from '../../components'
import { useSearchParams } from 'react-router-dom'
import { trialLabelOf } from '../trialLabel'
import { GanttChart } from './GanttChart'
import { useQAStore } from '../../store/qaStore'
import { useWorkParts } from '../../hooks/useWorkParts'
import { flowTasks, getFilteredData } from '../../engine'
import type { FilteredInstance, InstanceStatus } from '../../engine'
import { EMPTY_FILTERS } from '../dashboard/drill'
import { DEMO_TODAY, fmtDate } from '../scope'

const MS_ORDER = ['PP', 'MPP', 'SOP']

export type NodeKind = 'part' | 'milestone' | 'activity' | 'task'

export interface WbsNode {
  id: string            // WBS id, e.g. '100', '100.1', '100.1.1'
  kind: NodeKind
  label: string
  /** Rows under a milestone: its date (a milestone has one date, no start), drawn as a vertical line in the Gantt. */
  msDate?: string
  /** Earned-value weightage % (rolls up at parent level). */
  weight: number
  /** Planned effort in days (activity = date span; parent = sum). */
  effort: number
  start?: string
  end?: string
  status: string
  /** Task rows: this is the task the item waits at now (the Task column in My Work). */
  current?: boolean
  children?: WbsNode[]
  depth: number
}

const STATUS_STYLE: Record<string, string> = {
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Ongoing: 'bg-blue-50 text-blue-700 border-blue-200',
  Submitted: 'bg-blue-50 text-blue-700 border-blue-200',
  'Sent back': 'bg-amber-50 text-amber-800 border-amber-200',
  Open: 'bg-slate-50 text-slate-600 border-slate-200',
  'Not Started': 'bg-slate-50 text-slate-600 border-slate-200',
  NotStarted: 'bg-slate-50 text-slate-600 border-slate-200'
}

/** Map the instance status to a PM-friendly status word. */
function pmStatus(s: InstanceStatus): string {
  if (s === 'Approved') return 'Completed'
  if (s === 'Submitted' || s === 'Sent back') return 'Ongoing'
  return 'Open'
}

function daySpan(start?: string, end?: string): number {
  if (!start || !end) return 0
  const a = new Date(start).getTime()
  const b = new Date(end).getTime()
  return Math.max(0, Math.round((b - a) / 86400000))
}

export function WbsPage() {
  const { entries, activities, templateRows, models, milestones: msDefs, partReleases, partAcks } = useQAStore()
  const modelRec = (name: string) => models.find((m) => m.name === name)
  // ?tab=gantt opens the Gantt chart.
  const [params, setParams] = useSearchParams()
  const view: 'table' | 'gantt' = params.get('tab') === 'gantt' ? 'gantt' : 'table'
  const parts = useWorkParts()

  const modelNames = useMemo(() => models.map((m) => m.name), [models])
  const [model, setModel] = useState(modelNames[0] ?? '')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [attrFilter, setAttrFilter] = useState<PartAttrValues>({})

  const instances = useMemo<FilteredInstance[]>(
    () => getFilteredData(entries, activities, parts.filter((p) => matchAttrValues(p, attrFilter)), templateRows, models, { ...EMPTY_FILTERS, model: model || 'All' }, 'overview', DEMO_TODAY),
    [entries, activities, parts, templateRows, models, model, attrFilter]
  )

  // Build the tree: Part → Milestone (PP / MPP / SOP) → Activity → Task. A milestone has one date (the model's
  // date for that trial), so it has no start and shows as a dot / vertical line, not a bar.
  const tree = useMemo<WbsNode[]>(() => {
    const k = (id: string) => { const n = msDefs.findIndex((m) => m.id === id); return n >= 0 ? n : 50 + (MS_ORDER.indexOf(id) + 1 || 49) }
    const byPart = new Map<string, FilteredInstance[]>()
    for (const inst of instances) byPart.set(inst.part.partNo, [...(byPart.get(inst.part.partNo) ?? []), inst])
    const nodes: WbsNode[] = []
    const statusOf = (xs: WbsNode[]) => (xs.every((a) => a.status === 'Completed') ? 'Completed' : xs.some((a) => a.status === 'Ongoing' || a.status === 'Completed') ? 'Ongoing' : 'Open')
    Array.from(byPart.keys()).sort().forEach((pno, pi) => {
      const all = byPart.get(pno)!
      const part = all[0].part
      const partId = `${pi + 1}`
      const byMs = new Map<string, FilteredInstance[]>()
      for (const inst of all) byMs.set(inst.row.milestoneId, [...(byMs.get(inst.row.milestoneId) ?? []), inst])
      const msNodes: WbsNode[] = Array.from(byMs.keys()).sort((a, b) => k(a) - k(b)).map((ms, mi) => {
        const msId = `${partId}.${mi + 1}`
        const msDate = modelRec(part.model)?.mrds[ms] || undefined
        const insts = byMs.get(ms)!.sort((a, b) => a.activity.id.localeCompare(b.activity.id, undefined, { numeric: true }))
        const actNodes: WbsNode[] = insts.map((inst, ai) => {
          const start = inst.dates.status === 'resolved' ? inst.dates.start : undefined
          const end = inst.dates.status === 'resolved' ? inst.dates.end : undefined
          const actId = `${msId}.${ai + 1}`
          // Tasks from the activity's flow (e.g. Vendor Submit → PIC Approve), with where the item stands.
          const tasks: WbsNode[] = flowTasks(inst, { releases: partReleases, acks: partAcks }).map((t, ti) => ({
            id: `${actId}.${ti + 1}`, kind: 'task', label: t.label, weight: 0, effort: daySpan(t.start, t.end),
            start: t.start, end: t.end, depth: 3, msDate,
            status: t.state === 'done' ? 'Completed' : t.state === 'current' ? 'Ongoing' : t.state === 'na' ? 'Not applicable' : 'Open',
            current: t.state === 'current',
          }))
          return {
            id: actId, kind: 'activity', label: inst.activity.name, msDate,
            weight: 5, effort: daySpan(start, end), start, end,
            status: inst.notApplicable ? 'Open' : pmStatus(inst.status), depth: 2,
            children: tasks,
          }
        })
        return {
          id: msId, kind: 'milestone', label: `${trialLabelOf(ms)} milestone`, msDate,
          weight: actNodes.reduce((n, a) => n + a.weight, 0),
          effort: actNodes.reduce((n, a) => n + a.effort, 0),
          start: undefined, end: msDate,
          status: statusOf(actNodes), children: actNodes, depth: 1,
        }
      })
      const acts = msNodes.flatMap((m) => m.children ?? [])
      const starts = acts.map((a) => a.start).filter(Boolean).sort()
      const ends = acts.map((a) => a.end).filter(Boolean).sort()
      nodes.push({
        id: partId, kind: 'part', label: `${part.partNo} — ${part.partName}`,
        weight: acts.reduce((n, a) => n + a.weight, 0),
        effort: acts.reduce((n, a) => n + a.effort, 0),
        start: starts[0], end: ends[ends.length - 1],
        status: statusOf(acts),
        children: msNodes, depth: 0
      })
    })
    return nodes
  }, [instances, msDefs, partReleases, partAcks, models]) // eslint-disable-line react-hooks/exhaustive-deps

  // Flatten respecting collapse state.
  const flat = useMemo<WbsNode[]>(() => {
    const out: WbsNode[] = []
    const walk = (nodes: WbsNode[]) => {
      for (const n of nodes) {
        out.push(n)
        if (n.children && !collapsed.has(n.id)) walk(n.children)
      }
    }
    walk(tree)
    return out
  }, [tree, collapsed])

  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const kindTag: Record<NodeKind, string> = {
    part: 'bg-sky-100 text-sky-700',
    milestone: 'bg-indigo-100 text-indigo-700',
    activity: 'bg-slate-100 text-slate-600',
    task: 'bg-violet-100 text-violet-700'
  }

  return (
    <div>
      <PageHeader
        title="WBS Management"
        section="Project Execution"
        description="Work breakdown structure per model — Part → Milestone → Activity → Task (from the activity flow) — with planned effort, dates, dependency and status. A milestone has one date, shown as a dot in the Gantt chart and as an event in My Calendar."
      />

      <section className="epmp-card mb-4 flex flex-wrap items-center gap-3 px-4 py-3">
        <label className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
          Model
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="h-9 rounded-lg border border-[var(--color-border)] bg-[#f9fafb] px-3 text-[11.5px] font-normal normal-case text-[#344054]"
          >
            {modelNames.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <PartAttrSelects value={attrFilter} onChange={setAttrFilter} className="h-9 rounded-lg border border-[var(--color-border)] bg-[#f9fafb] px-3 text-[11.5px] text-[#344054]" />
        {hasAttrValues(attrFilter) && (
          <button onClick={() => setAttrFilter({})} className="text-[10.5px] font-medium text-[var(--color-accent)] hover:underline">Clear</button>
        )}
        <div className="ml-auto flex items-center gap-2 text-[10.5px]">
          <button onClick={() => setCollapsed(new Set())} className="rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1 font-medium text-[#344054] hover:border-[#bfdbfe]">Expand all</button>
          <button
            onClick={() => setCollapsed(new Set(tree.flatMap((p) => [p.id, ...(p.children ?? []).flatMap((m) => [m.id, ...(m.children ?? []).map((a) => a.id)])])))}
            className="rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1 font-medium text-[#344054] hover:border-[#bfdbfe]"
          >
            Collapse all
          </button>
        </div>
      </section>

      <Tabs className="mb-3" activeId={view} onChange={(id) => setParams(id === 'gantt' ? { tab: 'gantt' } : {}, { replace: true })}
        items={[{ id: 'table', label: 'WBS table' }, { id: 'gantt', label: 'Gantt chart' }]} />

      {flat.length === 0 ? (
        <Card><p className="py-10 text-center text-sm text-[var(--color-muted)]">No activities for this model yet.</p></Card>
      ) : view === 'gantt' ? (
        <GanttChart rows={flat} collapsed={collapsed} onToggle={toggle} today={DEMO_TODAY} />
      ) : (
        <Card flush>
          <div className="table-scroll">
            <table className="w-full text-[11.5px]">
              <thead>
                <tr className="border-b border-[var(--color-border)] bg-[#dce8fb] text-left text-[10.5px] font-medium text-[#344054]">
                  <th className="px-4 py-3 min-w-[110px]">WBS ID</th>
                  <th className="px-4 py-3 min-w-[280px]">Part / Milestone / Activity / Task</th>
                  <th className="px-4 py-3 text-right">EV Weightage (%)</th>
                  <th className="px-4 py-3 text-right">Planned Effort (d)</th>
                  <th className="px-4 py-3">Planned Start</th>
                  <th className="px-4 py-3">Planned End</th>
                  <th className="px-4 py-3">Dependency</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {flat.map((n) => {
                  const hasKids = !!n.children?.length
                  const isOpen = !collapsed.has(n.id)
                  return (
                    <tr key={n.id} className={`border-b border-[var(--color-border)] last:border-0 ${n.kind === 'part' ? 'bg-[#f5f7ff]' : n.kind === 'milestone' ? 'bg-[#f8f7ff]' : ''}`}>
                      <td className="px-4 py-2.5 font-mono text-[10.5px] text-[var(--color-muted)]">WBS-{n.id}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2" style={{ paddingLeft: `${n.depth * 20}px` }}>
                          {hasKids ? (
                            <button onClick={() => toggle(n.id)} className="flex h-4 w-4 flex-none items-center justify-center text-[var(--color-muted)]">
                              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ transform: isOpen ? 'rotate(90deg)' : 'none' }}><path d="M3.5 2.5 6.5 5 3.5 7.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                            </button>
                          ) : <span className="h-4 w-4 flex-none" />}
                          <span className={`flex-none rounded px-1.5 py-0.5 text-[9px] font-medium capitalize ${kindTag[n.kind]}`}>{n.kind}</span>
                          <span className={`${n.kind === 'part' ? 'font-semibold text-[#101828]' : n.kind === 'milestone' ? 'font-medium text-[#3730a3]' : 'text-[#344054]'}`}>{n.label}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{n.kind === 'task' ? '—' : n.weight}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{n.effort || '—'}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-[var(--color-muted)]">{n.start ? fmtDate(n.start) : '—'}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-[var(--color-muted)]">{n.end ? fmtDate(n.end) : '—'}</td>
                      <td className="px-4 py-2.5">
                        {n.kind === 'activity' || (n.kind === 'task' && !n.id.endsWith('.1'))
                          ? <span className="rounded-md bg-[#eef4ff] px-2 py-0.5 text-[10px] font-medium text-primary">Finish to Start (FS)</span>
                          : <span className="text-[var(--color-muted)]">—</span>}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${STATUS_STYLE[n.status] ?? STATUS_STYLE.Open}`}>{n.current ? 'Current task' : n.status}</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}
