/**
 * Dashboard step → "Your dashboard": the tiles of this activity's own dashboard. The Admin adds a tile, picks how it looks
 * (number / bar / stacked bar / donut / table), what it counts, which field it groups by, an optional "only parts where …"
 * filter and its size, and sees the result straight away on the tracker's real data. Reuses the chart editor controls and
 * widgets of the existing dashboard module. Tiles are kept in the draft (draft.dashboardWidgets) and reach the activity's
 * dashboard only on Publish, like the rest of the Builder; the preview reads the draft's own fields.
 */
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ActivityDefinition, BuilderDraft, ChartProps, Widget } from '../../../domain'
import { aggregateWidgetData, chartDimensions, dimensionGroup, generateDashboardConfig, getFilteredData, readChartProps } from '../../../engine'
import { useQAStore } from '../../../store/qaStore'
import { useWorkParts } from '../../../hooks/useWorkParts'
import { overlayFeed } from '../../../mock/feed'
import { DEMO_TODAY } from '../../scope'
import { ChartControls } from '../../dashboard/ChartControls'
import { WidgetRenderer } from '../../dashboard/WidgetRegistry'
import { EMPTY_FILTERS } from '../../dashboard/drill'
import { DEFAULT_CHART_PROPS, applyChartChange, chartTitle } from '../../dashboard/chartEditor'

const STARTS: { id: string; label: string; hint: string; props: ChartProps; w: number; h: number }[] = [
  { id: 'number', label: 'Number', hint: 'one big figure', props: { measure: 'count', groupBy: 'status', display: 'kpi' }, w: 3, h: 2 },
  { id: 'bar', label: 'Bar chart', hint: 'compare groups', props: { measure: 'count', groupBy: 'status', display: 'bar' }, w: 6, h: 4 },
  { id: 'stacked', label: 'Stacked bar', hint: 'groups, split into parts', props: { measure: 'count', groupBy: 'model', splitBy: 'status', display: 'stackedBar' }, w: 6, h: 4 },
  { id: 'donut', label: 'Donut', hint: 'share of the whole', props: { measure: 'count', groupBy: 'ryg', display: 'donut' }, w: 4, h: 4 },
  { id: 'table', label: 'Table', hint: 'figures in rows', props: { measure: 'count', groupBy: 'status', display: 'table' }, w: 6, h: 4 }
]
const SIZES = [{ label: 'Small', w: 3 }, { label: 'Medium', w: 6 }, { label: 'Large', w: 12 }]
const LEGACY: Record<string, string> = { kpi: 'Standard number tile', donut: 'Standard donut', stackedBar: 'Standard stacked bar', trend: 'Planned vs actual', table: 'Parts list', gauge: 'Accuracy bands', heatMap: 'Heat map', barCategory: 'Bar by category' }

const LABEL = 'block text-xs font-bold text-[var(--color-muted)] uppercase mb-1'
const SELECT = 'w-full border border-[var(--color-border)] rounded px-2.5 py-1.5 text-xs bg-white text-[var(--color-text)] focus:outline-none'

function useDashboardData(activityId: string, draftActivity: ActivityDefinition) {
  const { activities: published, entries, templateRows, models } = useQAStore()
  const parts = useWorkParts()
  // The draft stands in for its published activity, so a field added in this draft can be used in a tile straight away.
  const activities = useMemo(
    () => (published.some((a) => a.id === activityId) ? published.map((a) => (a.id === activityId ? draftActivity : a)) : [...published, draftActivity]),
    [published, activityId, draftActivity]
  )
  const data = useMemo(() => overlayFeed(entries, activities, parts, templateRows, models), [entries, activities, parts, templateRows, models])
  return { activities, parts, templateRows, models, entries: data, activityId }
}
type Data = ReturnType<typeof useDashboardData>

function Preview({ widget, data }: { widget: Widget; data: Data }) {
  const result = useMemo(
    () => aggregateWidgetData(widget, data.entries, data.activities, data.parts, data.templateRows, data.models, EMPTY_FILTERS, data.activityId, DEMO_TODAY),
    [widget, data]
  )
  const kpi = widget.type === 'kpi' || (widget.type === 'chart' && widget.props.display === 'kpi')
  return (
    <div className="overflow-hidden rounded border border-[var(--color-border)] bg-white p-2" style={{ height: kpi ? 130 : 270 }} aria-label={`Preview of ${widget.title}`}>
      <WidgetRenderer widget={widget} data={result} activityId={data.activityId} />
    </div>
  )
}

function Tile({ widget, activity, data, onChange, onRemove }: { widget: Widget; activity?: ActivityDefinition; data: Data; onChange: (w: Widget) => void; onRemove: () => void }) {
  const [title, setTitle] = useState(widget.title)
  const [open, setOpen] = useState(false)
  const chart = readChartProps(widget.props) ?? DEFAULT_CHART_PROPS
  const dims = chartDimensions(activity)
  const suggested = chartTitle(chart, activity)
  const whereValues = useMemo(() => {
    if (!open || !chart.where) return []
    const seen = new Map<string, string>()
    // The field's own choices first (Yes / No, the dropdown options), so a filter can be set before any part has data —
    // e.g. a new or demo activity (client, Dec 23); values found in the parts' data are added to them.
    const f = chart.where.dim.startsWith('field:') ? activity?.fields.find((x) => x.key === chart.where!.dim.slice(6)) : undefined
    if (f?.type === 'yesNo') { seen.set('Y', 'Yes'); seen.set('N', 'No') }
    else if (f?.type === 'dropdown') for (const o of f.options ?? []) seen.set(o, o)
    for (const inst of getFilteredData(data.entries, data.activities, data.parts, data.templateRows, data.models, EMPTY_FILTERS, data.activityId, DEMO_TODAY)) {
      const g = dimensionGroup(chart.where.dim, inst)
      seen.set(g.key, g.name)
    }
    return [...seen.entries()].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  }, [open, chart.where, data, activity])

  const change = (c: Partial<ChartProps>) => {
    const next = applyChartChange(chart, c, activity)
    // Keep the where-filter only while its dimension is still on offer.
    if (next.where && !dims.some((d) => d.id === next.where!.dim)) delete next.where
    // A title the Admin has not written by hand follows the settings.
    const follow = !widget.title || widget.title === suggested
    const nextTitle = follow ? chartTitle(next, activity) : widget.title
    setTitle(nextTitle)
    onChange({ ...widget, title: nextTitle, props: next })
  }
  const setWhere = (dim: string) => {
    const next = { ...chart }
    if (dim) next.where = { dim, value: '' }
    else delete next.where
    onChange({ ...widget, props: next })
  }
  const kpi = chart.display === 'kpi'

  if (widget.type !== 'chart') {
    return (
      <li className="rounded-lg border border-[var(--color-border)] bg-white p-3">
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{widget.title}</span>
          <span className="rounded bg-[#f3f4f6] px-1.5 py-0.5 text-xs text-[#4b5563]">{LEGACY[widget.type] ?? widget.type}</span>
          <button type="button" onClick={onRemove} className="text-xs text-[#b42318] hover:underline">Remove</button>
        </div>
      </li>
    )
  }
  return (
    <li className="rounded-lg border border-[var(--color-border)] bg-white p-3">
      <div className="flex items-center gap-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => title !== widget.title && onChange({ ...widget, title })}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} aria-label="Tile title"
          className="min-w-0 flex-1 rounded border border-transparent px-1.5 py-1 text-sm font-medium hover:border-[var(--color-border)] focus:border-[var(--color-accent)] focus:outline-none" />
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="rounded border border-[var(--color-border)] px-2 py-1 text-xs hover:bg-[var(--color-surface)]">{open ? 'Done' : 'Change'}</button>
        <button type="button" onClick={onRemove} className="text-xs text-[#b42318] hover:underline">Remove</button>
      </div>
      <p className="mb-2 px-1.5 text-xs text-[var(--color-muted)]">{chartTitle(chart, activity)}{chart.where ? ` — only parts where ${dims.find((d) => d.id === chart.where!.dim)?.label ?? chart.where.dim} is ${whereValues.find((v) => v.key === chart.where!.value)?.name ?? (chart.where.value || '…')}` : ''}</p>
      {open && (
        <div className="mb-3 grid gap-3 rounded-lg bg-[var(--color-surface)] p-3 sm:grid-cols-2">
          <div className="flex flex-col gap-3"><ChartControls chart={chart} activity={activity} onChange={change} /></div>
          <div className="flex flex-col gap-3">
            <div>
              <label className={LABEL} htmlFor={`w-${widget.id}`}>Only count parts where</label>
              <select id={`w-${widget.id}`} value={chart.where?.dim ?? ''} onChange={(e) => setWhere(e.target.value)} className={SELECT}>
                <option value="">All parts (no filter)</option>
                {dims.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </div>
            {chart.where && (
              <div>
                <label className={LABEL} htmlFor={`wv-${widget.id}`}>is</label>
                <select id={`wv-${widget.id}`} value={chart.where.value} onChange={(e) => onChange({ ...widget, props: { ...chart, where: { dim: chart.where!.dim, value: e.target.value } } })} className={SELECT}>
                  <option value="">Choose…</option>
                  {whereValues.map((v) => <option key={v.key} value={v.key}>{v.name}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className={LABEL} htmlFor={`s-${widget.id}`}>Size on the page</label>
              <select id={`s-${widget.id}`} value={SIZES.find((s) => s.w === widget.grid.w)?.w ?? 6} onChange={(e) => onChange({ ...widget, grid: { ...widget.grid, w: Number(e.target.value) } })} className={SELECT}>
                {SIZES.map((s) => <option key={s.w} value={s.w}>{s.label}</option>)}
              </select>
            </div>
          </div>
        </div>
      )}
      {chart.where && !chart.where.value ? <p className="rounded bg-[#fef3c7] px-2 py-1.5 text-xs text-[#92400e]">Choose a value for the filter to see this tile.</p> : <Preview widget={widget} data={data} />}
      {kpi && <p className="mt-1 px-1.5 text-xs text-[var(--color-muted)]">A number tile shows the overall value.</p>}
    </li>
  )
}

/** The activity as this draft would publish it (its own id: the published activity's, or the draft's for a new one). */
export function draftAsActivity(draft: BuilderDraft): ActivityDefinition {
  const { sourceId, dashboardWidgets, ...rest } = draft
  void dashboardWidgets
  return { ...rest, id: sourceId || draft.id }
}

export function DashboardTiles({ draft, onChange }: { draft: BuilderDraft; onChange: (u: Partial<BuilderDraft>) => void }) {
  const { dashboards } = useQAStore()
  const activity = useMemo(() => draftAsActivity(draft), [draft])
  const activityId = activity.id
  const data = useDashboardData(activityId, activity)
  const [confirmReset, setConfirmReset] = useState(false)
  // The tiles: the draft's own once changed here, else the published dashboard's, else the standard ones.
  const standard = () => generateDashboardConfig(activity).widgets
  const widgets: Widget[] = draft.dashboardWidgets ?? dashboards.find((d) => d.activityId === activityId)?.widgets ?? standard()
  const changed = draft.dashboardWidgets !== undefined
  const save = (next: Widget[]) => onChange({ dashboardWidgets: next })
  const add = (s: (typeof STARTS)[number]) => {
    const y = widgets.reduce((m, w) => Math.max(m, w.grid.y + w.grid.h), 0)
    save([...widgets, { id: `widget-add-${Date.now()}`, type: 'chart', title: chartTitle(s.props, activity), grid: { x: 0, y, w: s.w, h: s.h }, props: { ...s.props } }])
  }
  const resetDashboard = () => save(standard())
  const dash = { widgets }

  return (
    <section className="rounded-lg border border-[var(--color-border)]">
      <header className="flex flex-wrap items-center gap-2 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2">
        <span className="text-sm font-semibold">Your dashboard <span className="font-normal text-[var(--color-muted)]">({dash.widgets.length} tiles)</span></span>
        {changed && <span className="rounded bg-[#fef3c7] px-2 py-0.5 text-xs text-[#92400e]">Changed: goes live when you Publish</span>}
        <Link to={`/dashboards/activity?activity=${encodeURIComponent(activityId)}`} className="ml-auto text-xs text-[var(--color-accent)] hover:underline">Open the full dashboard</Link>
      </header>
      <div className="space-y-3 p-4">
        <div>
          <p className="mb-1.5 text-xs font-semibold">Add a tile</p>
          <div className="flex flex-wrap gap-2">
            {STARTS.map((s) => (
              <button key={s.id} type="button" onClick={() => add(s)} className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-left text-xs hover:border-[var(--color-accent)] hover:bg-[var(--color-surface)]">
                <span className="block font-semibold">+ {s.label}</span><span className="text-xs text-[var(--color-muted)]">{s.hint}</span>
              </button>
            ))}
          </div>
        </div>
        <ul className="m-0 list-none space-y-3 p-0">
          {dash.widgets.map((w) => (
            <Tile key={w.id} widget={w} activity={activity} data={data}
              onChange={(nw) => save(dash.widgets.map((x) => (x.id === w.id ? nw : x)))}
              onRemove={() => save(dash.widgets.filter((x) => x.id !== w.id))} />
          ))}
        </ul>
        <div className="flex items-center gap-2 border-t border-[var(--color-border)] pt-3 text-xs">
          {confirmReset ? (
            <>
              <span className="text-[#b42318]">Replace all tiles with the standard ones?</span>
              <button type="button" onClick={() => { resetDashboard(); setConfirmReset(false) }} className="rounded bg-[#b42318] px-2 py-1 font-medium text-white">Yes, reset</button>
              <button type="button" onClick={() => setConfirmReset(false)} className="rounded border border-[var(--color-border)] px-2 py-1">Cancel</button>
            </>
          ) : <button type="button" onClick={() => setConfirmReset(true)} className="text-[var(--color-muted)] hover:underline">Reset to the standard tiles</button>}
        </div>
      </div>
    </section>
  )
}
