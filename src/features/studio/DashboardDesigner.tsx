/**
 * Dashboard tab: the activity's dashboard built from its own fields. Widgets are the existing dashboard engine's
 * (Widget / ChartProps) and are drawn by the existing WidgetRenderer on the tracker's current data, with this draft in
 * place of the published activity. Kept on the draft (studio.dashboard) and applied to the dashboard on publish.
 */
import { useMemo, useState } from 'react'
import type { ActivityDefinition, ChartProps, GlobalFilters, Widget } from '../../domain'
import { Button, Icon } from '../../components'
import { CHART_MEASURES, aggregateWidgetData, chartDimensions, chartMeasureFields, generateDashboardConfig } from '../../engine'
import { useQAStore } from '../../store/qaStore'
import { WidgetRenderer } from '../dashboard/WidgetRegistry'
import { DEMO_TODAY } from '../scope'
import { chartTitle } from '../dashboard/chartEditor'
import { Field, Pill, StudioBoundary, inputCls, selectCls } from './ui'

const ALL: GlobalFilters = { milestone: 'All', section: 'All', model: 'All', vendor: 'All', type: 'All' }
const DISPLAYS: { id: ChartProps['display']; label: string }[] = [{ id: 'bar', label: 'Bar' }, { id: 'stackedBar', label: 'Stacked bar' }, { id: 'donut', label: 'Donut' }, { id: 'table', label: 'Table' }, { id: 'kpi', label: 'Number tile' }]
const KPI_METRICS = [{ id: 'completionRate', label: 'Completion rate' }, { id: 'overdueCount', label: 'Overdue (Red)' }, { id: 'pendingValidationCount', label: 'Awaiting validation' }, { id: 'totalParts', label: 'Total parts' }]

export function widgetsOf(def: ActivityDefinition): Widget[] {
  return def.studio?.dashboard ?? generateDashboardConfig(def).widgets
}

export function DashboardDesigner({ def, setDef, activityId }: { def: ActivityDefinition; setDef: (d: ActivityDefinition) => void; activityId: string }) {
  const { entries, activities, parts, templateRows, models } = useQAStore()
  const widgets = widgetsOf(def)
  const [sel, setSel] = useState<string | null>(widgets[0]?.id ?? null)
  const [filters, setFilters] = useState<GlobalFilters>(ALL)
  const live = useMemo(() => {
    const me = { ...def, id: activityId, published: true }
    return activities.some((a) => a.id === activityId) ? activities.map((a) => (a.id === activityId ? me : a)) : [...activities, me]
  }, [activities, def, activityId])
  const dims = chartDimensions(def)
  const measureFields = chartMeasureFields(def)
  const setWidgets = (next: Widget[]) => {
    // Grid rows follow the order: two widgets a row, KPI tiles four a row.
    let x = 0, y = 0, rowH = 0
    const laid = next.map((w) => {
      const kpi = w.type === 'kpi' || (w.type === 'chart' && w.props.display === 'kpi')
      const width = kpi ? 3 : w.grid.w >= 12 ? 12 : 6, h = kpi ? 2 : 4
      if (x + width > 12) { x = 0; y += rowH; rowH = 0 }
      const g = { x, y, w: width, h }
      x += width; rowH = Math.max(rowH, h)
      return { ...w, grid: g }
    })
    setDef({ ...def, studio: { ...def.studio, dashboard: laid } })
  }
  const patch = (id: string, p: Partial<Widget>) => setWidgets(widgets.map((w) => (w.id === id ? { ...w, ...p, props: { ...w.props, ...(p.props ?? {}) } } : w)))
  const add = (w: Omit<Widget, 'id' | 'grid'>) => { const id = `w-${Date.now().toString(36)}`; setWidgets([...widgets, { ...w, id, grid: { x: 0, y: 0, w: 6, h: 4 } }]); setSel(id) }
  const move = (i: number, d: -1 | 1) => { const n = [...widgets]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; setWidgets(n) }
  const w = widgets.find((x) => x.id === sel)
  const fieldFilters = def.fields.filter((f) => (f.type === 'dropdown' || f.type === 'yesNo') && !f.dataOnly)
  const [fKey, setFKey] = useState('')
  const [fVal, setFVal] = useState('')
  const opts = (k: string) => { const f = def.fields.find((x) => x.key === k); return f?.type === 'yesNo' ? ['Y', 'N'] : f?.options ?? [] }

  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_320px] gap-3 max-lg:grid-cols-1">
      <section className="epmp-card flex min-h-0 flex-col overflow-hidden">
        <div className="flex flex-shrink-0 flex-wrap items-center gap-2 border-b border-[var(--color-border)] px-3 py-2">
          <h3 className="m-0 text-[12.5px] font-semibold">Dashboard preview</h3>
          <span className="text-[11px] text-[var(--color-muted)]">On the tracker’s current data. Applied to the activity’s dashboard when you publish.</span>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {fieldFilters.length > 0 && (
              <>
                <select className={`${selectCls} w-36`} value={fKey} onChange={(e) => { setFKey(e.target.value); setFVal('') }} aria-label="Filter by field"><option value="">Filter by field…</option>{fieldFilters.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select>
                {fKey && <select className={`${selectCls} w-28`} value={fVal} onChange={(e) => { setFVal(e.target.value); setFilters({ ...ALL, fields: e.target.value ? [{ key: fKey, value: e.target.value }] : undefined }) }} aria-label="Value"><option value="">Any</option>{opts(fKey).map((o) => <option key={o}>{o}</option>)}</select>}
              </>
            )}
            <Button variant="secondary" size="sm" onClick={() => setDef({ ...def, studio: { ...def.studio, dashboard: undefined } })} title="Go back to the standard dashboard made from the fields">Use standard layout</Button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--color-surface)] p-3">
          <div className="grid grid-cols-12 gap-3">
            {widgets.map((x) => {
              let data: unknown = null
              try { data = aggregateWidgetData(x, entries, live, parts, templateRows, models, filters, activityId, DEMO_TODAY) } catch { data = null }
              return (
                <button key={x.id} type="button" onClick={() => setSel(x.id)} className={`rounded-xl border bg-white p-3 text-left ${sel === x.id ? 'border-[var(--color-accent)] ring-2 ring-[#bfdbfe]' : 'border-[var(--color-border)]'}`} style={{ gridColumn: `span ${x.grid.w} / span ${x.grid.w}`, minHeight: x.grid.h * 56 }}>
                  <div className="mb-1 text-[12px] font-semibold">{x.title}</div>
                  <div className="pointer-events-none" style={{ height: x.grid.h * 56 - 36 }}>
                    <StudioBoundary resetKey={JSON.stringify(x)}><WidgetRenderer widget={x} data={data} activityId={activityId} /></StudioBoundary>
                  </div>
                </button>
              )
            })}
          </div>
          {widgets.length === 0 && <div className="rounded-xl border border-dashed border-[var(--color-border)] bg-white p-6 text-center text-[12px] text-[var(--color-muted)]">No widgets. Add one on the right.</div>}
        </div>
      </section>

      <section className="epmp-card flex min-h-0 flex-col overflow-hidden">
        <div className="flex-shrink-0 border-b border-[var(--color-border)] px-3 py-2"><h3 className="m-0 text-[12.5px] font-semibold">Widgets <span className="font-normal text-[var(--color-muted)]">· {widgets.length}</span></h3></div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
          <div className="flex flex-wrap gap-1">
            <Button size="sm" variant="secondary" onClick={() => add({ type: 'kpi', title: 'Completion rate', props: { metric: 'completionRate' } })}>+ KPI tile</Button>
            <Button size="sm" variant="secondary" onClick={() => { const p: ChartProps = { measure: 'count', groupBy: 'model', splitBy: dims.find((d) => d.id.startsWith('field:'))?.id ?? 'status', display: 'stackedBar' }; add({ type: 'chart', title: chartTitle(p, def), props: p }) }}>+ Chart</Button>
            <Button size="sm" variant="secondary" onClick={() => { const p: ChartProps = { measure: 'count', groupBy: dims.find((d) => d.id.startsWith('field:'))?.id ?? 'vendor', display: 'table' }; add({ type: 'chart', title: chartTitle(p, def), props: p }) }}>+ Table</Button>
          </div>
          <div className="space-y-1">
            {widgets.map((x, i) => (
              <div key={x.id} className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[12px] ${sel === x.id ? 'border-[var(--color-accent)] bg-[#f5f8ff]' : 'border-[var(--color-border)] bg-white'}`}>
                <button type="button" className="min-w-0 flex-1 truncate text-left" onClick={() => setSel(x.id)}>{x.title}</button>
                <Pill>{x.type === 'chart' ? x.props.display : x.type}</Pill>
                <button type="button" onClick={() => move(i, -1)} className="p-0.5 text-[#475467]" aria-label="Move up"><Icon name="chevron-up" size={13} /></button>
                <button type="button" onClick={() => move(i, 1)} className="p-0.5 text-[#475467]" aria-label="Move down"><Icon name="chevron-down" size={13} /></button>
                <button type="button" onClick={() => { setWidgets(widgets.filter((y) => y.id !== x.id)); if (sel === x.id) setSel(null) }} className="p-0.5 text-[#98a2b3] hover:text-[#b42318]" aria-label="Remove"><Icon name="close" size={13} /></button>
              </div>
            ))}
          </div>
          {w && (
            <div className="space-y-2 rounded-xl border border-[#b2ccff] bg-[#f5f8ff] p-3">
              <Field label="Title"><input className={inputCls} value={w.title} onChange={(e) => patch(w.id, { title: e.target.value })} /></Field>
              <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" checked={w.grid.w >= 12} onChange={(e) => patch(w.id, { grid: { ...w.grid, w: e.target.checked ? 12 : 6 } })} />Full width</label>
              {w.type === 'kpi' && <Field label="Shows"><select className={selectCls} value={w.props.metric} onChange={(e) => patch(w.id, { props: { metric: e.target.value } })}>{KPI_METRICS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select></Field>}
              {w.type === 'chart' && (() => {
                const p = w.props as ChartProps
                const set = (c: Partial<ChartProps>) => { const n = { ...p, ...c }; if (!CHART_MEASURES.find((m) => m.id === n.measure)?.splittable) delete n.splitBy; patch(w.id, { props: n, title: chartTitle(n, def) }) }
                return (
                  <>
                    <Field label="Measure"><select className={selectCls} value={p.measure} onChange={(e) => set({ measure: e.target.value as ChartProps['measure'] })}>{CHART_MEASURES.map((m) => <option key={m.id} value={m.id} disabled={m.needsField && !measureFields.length}>{m.label}</option>)}</select></Field>
                    {(p.measure === 'average' || p.measure === 'sum') && <Field label="Of the field"><select className={selectCls} value={p.measureField ?? ''} onChange={(e) => set({ measureField: e.target.value })}><option value="">Choose…</option>{measureFields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select></Field>}
                    <Field label="Grouped by"><select className={selectCls} value={p.groupBy} onChange={(e) => set({ groupBy: e.target.value })}>{dims.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></Field>
                    {CHART_MEASURES.find((m) => m.id === p.measure)?.splittable && <Field label="Split each group by"><select className={selectCls} value={p.splitBy ?? ''} onChange={(e) => set({ splitBy: e.target.value || undefined })}><option value="">No split</option>{dims.filter((d) => d.id !== p.groupBy).map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></Field>}
                    <Field label="Drawn as"><select className={selectCls} value={p.display} onChange={(e) => set({ display: e.target.value as ChartProps['display'] })}>{DISPLAYS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></Field>
                  </>
                )
              })()}
              {w.type !== 'kpi' && w.type !== 'chart' && <div className="text-[11.5px] text-[var(--color-muted)]">A standard widget. Its title and position can be changed here.</div>}
            </div>
          )}
          <div className="text-[11px] text-[var(--color-muted)]">Charts can group by any dropdown or Yes / No field of this activity. Turn on “Show on the activity dashboard” in a field’s settings to add its standard charts.</div>
        </div>
      </section>
    </div>
  )
}
