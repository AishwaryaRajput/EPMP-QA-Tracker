/**
 * Dashboard maker — the Comparator tile (client, Dec 22: MSIL's "Comparator requirement"): one row per activity, one
 * column per model, each cell showing the activity's default numbers ("36 / 194", "82%", "R 3 · Y 5 · G 12").
 * Clicking an activity opens its dashboard; clicking a cell lists its parts. Every row and number is set in the editor.
 */
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { ActivityDefinition, DashColumn, DashFilter, DashTile, KpiExpr, KpiLine, KpiRow } from '../../domain'
import { computeComparator, dashDims, dashNumbers } from '../../engine/myDash'
import type { DashCtx, DashRow, PartAttr } from '../../engine/myDash'
import { CLIENT_DASHBOARD_MENU } from '../../mock/clientDashboardMap'
import { SAMPLE_PAGES, newId, useSampleLookup } from './data'

const sel = 'rounded-md border border-[var(--color-border)] bg-white px-2 py-1 text-sm'
const PAGES = CLIENT_DASHBOARD_MENU.flatMap((g) => g.pages.map((p) => ({ file: p.file, label: `${p.label} (${g.group.replace(' Dashboards', '').replace(' Trial', '')})` })))

export function ComparatorView({ tile, rows, devRows, ctx, onDrill }: { tile: DashTile; rows: DashRow[]; devRows: DashRow[]; ctx: DashCtx; onDrill: (title: string, rows: DashRow[]) => void }) {
  const sample = useSampleLookup()
  const navigate = useNavigate()
  const data = useMemo(() => computeComparator(tile, rows, devRows, ctx, sample), [tile, rows, devRows, ctx, sample])
  if (!tile.kpis?.length) return <p className="py-8 text-center text-sm text-[var(--color-muted)]">No activities yet. Click Edit, then Edit on this tile to add rows.</p>
  const anySample = data.groups.some((g) => g.rows.some((r) => Object.values(r.cells).some((c) => c.lines.some((l) => l.sample))))
  return (
    <div className="overflow-x-auto" data-comparator>
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead className="bg-[var(--color-surface)] text-left text-xs text-[var(--color-muted)]">
          <tr><th className="sticky left-0 bg-[var(--color-surface)] px-3 py-2" style={{ minWidth: 300, width: 300 }}>Activity</th>{data.cols.map((c) => <th key={c.key} className="px-3 py-2 text-right">{c.name}</th>)}</tr>
        </thead>
        <tbody>
          {data.groups.map((g) => (
            <FragmentRows key={g.group}>
              <tr><td colSpan={data.cols.length + 1} className="bg-[#eef2ff] px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-[#1e3a8a]">{g.group}</td></tr>
              {g.rows.map(({ row, cells }, i) => (
                <tr key={row.id} className="align-top">
                  <td className="sticky left-0 min-w-[280px] border-t border-[var(--color-border)] bg-white px-3 py-2">
                    <div className="flex items-baseline gap-1.5"><span className="text-xs text-[var(--color-muted)]">{i + 1}</span>
                    {row.page ? <button type="button" className="text-left font-medium text-[var(--color-accent)] hover:underline" onClick={() => navigate(`/dashboards?page=${encodeURIComponent(row.page!)}`)} title="Open this activity's dashboard">{row.label}</button> : <span className="font-medium">{row.label}</span>}</div>
                  </td>
                  {data.cols.map((c) => {
                    const cell = cells[c.key]
                    const click = cell?.rows.length ? () => onDrill(`${row.label} · ${c.name}`, cell.rows) : undefined
                    return (
                      <td key={c.key} onClick={click} className={`border-t border-[var(--color-border)] px-3 py-2 text-right tabular-nums ${click ? 'cursor-pointer hover:bg-[var(--color-surface)]' : ''}`}>
                        {!cell?.lines.length ? <span className="text-[var(--color-muted)]">—</span> : cell.lines.map((l, j) => (
                          <div key={j} className={`whitespace-nowrap ${l.sample ? 'italic text-[#64748b]' : 'text-[var(--color-text)]'}`}>
                            {l.label && <span className="mr-1 text-xs text-[var(--color-muted)] not-italic">{l.label}</span>}<span className={j === 0 ? 'font-semibold' : ''}>{l.text}</span>
                          </div>
                        ))}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </FragmentRows>
          ))}
        </tbody>
      </table>
      {anySample && <p className="mt-2 text-xs italic text-[#64748b]">Grey italic numbers: MSIL's sample data (from their prototype), for activities the tracker does not have yet.</p>}
    </div>
  )
}
function FragmentRows({ children }: { children: React.ReactNode }) { return <>{children}</> }

// ── Editor ───────────────────────────────────────────────────────────────────────────────────────────────────────────

function ExprEdit({ e, onChange, act, columns, partAttrs, rows, FilterList, ctx }: {
  e: KpiExpr; onChange: (e: KpiExpr) => void; act?: ActivityDefinition; columns: DashColumn[]; partAttrs: PartAttr[]; rows: DashRow[]; ctx: DashCtx
  FilterList: (p: { filters: DashFilter[]; onChange: (f: DashFilter[]) => void; dims: ReturnType<typeof dashDims>; rows: DashRow[]; ctx: DashCtx; add?: string }) => React.ReactElement
}) {
  const kind = e.kind === 'count' ? (e.source === 'deviation' ? 'devs' : 'count') : e.kind
  const numbers = act ? dashNumbers([act]) : []
  const pages = Object.keys(SAMPLE_PAGES)
  return (
    <div className="space-y-1.5 rounded-md bg-[var(--color-surface)] p-2">
      <select className={`${sel} w-full`} value={kind} aria-label="What to count" onChange={(ev) => {
        const k = ev.target.value
        onChange(k === 'count' ? { kind: 'count', filters: [] } : k === 'devs' ? { kind: 'count', source: 'deviation', filters: [] } : k === 'sum' ? { kind: 'sum', numbers: numbers[0] ? [numbers[0].key] : [], filters: [] } : { kind: 'sample', page: pages[0], refs: [] })
      }}>
        <option value="count" disabled={!act}>Number of parts (of this activity) where …</option>
        <option value="devs" disabled={!act}>Number of deviations (of this activity) where …</option>
        <option value="sum" disabled={!act}>Total of numbers (fields, table rows, table columns)</option>
        <option value="sample">MSIL's sample number (activity not in the tracker yet)</option>
      </select>
      {e.kind === 'count' && act && <FilterList filters={e.filters} onChange={(filters) => onChange({ ...e, filters })} dims={dashDims([act], columns, e.source === 'deviation' ? 'deviation' : 'partActivity', partAttrs)} rows={rows} ctx={ctx} add="+ Add condition (none = all)" />}
      {e.kind === 'sum' && (
        <div className="space-y-1">
          {e.numbers.map((n, i) => {
            const neg = n.startsWith('-'), key = neg ? n.slice(1) : n
            const base = key.split('=')[0]
            return (
              <div key={i} className="flex flex-wrap items-center gap-1.5">
                <select className={sel} value={neg ? '-' : '+'} onChange={(ev) => onChange({ ...e, numbers: e.numbers.map((x, j) => (j === i ? `${ev.target.value === '-' ? '-' : ''}${key}` : x)) })} aria-label="Add or subtract"><option value="+">+</option><option value="-">−</option></select>
                <select className={`${sel} min-w-0 flex-1`} value={base} onChange={(ev) => onChange({ ...e, numbers: e.numbers.map((x, j) => (j === i ? `${neg ? '-' : ''}${ev.target.value}` : x)) })} aria-label="Number">
                  {!numbers.some((x) => x.key === base) && <option value={base}>{base}</option>}
                  {numbers.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                </select>
                {/^tbl:[^:]+:[^:]+$/.test(base) || key.includes('=') ? (
                  <input className={`${sel} w-40`} placeholder="only rows where = (e.g. Red)" value={key.split('=')[1] ?? ''} aria-label="Only table rows with these values"
                    onChange={(ev) => onChange({ ...e, numbers: e.numbers.map((x, j) => (j === i ? `${neg ? '-' : ''}${base}${ev.target.value ? `=${ev.target.value}` : ''}` : x)) })} title="Count the rows whose column holds one of these values (separate with |) instead of adding the column up" />
                ) : null}
                <button type="button" className="px-1 text-[var(--color-muted)] hover:text-red-600" onClick={() => onChange({ ...e, numbers: e.numbers.filter((_, j) => j !== i) })} aria-label="Remove number">✕</button>
              </div>
            )
          })}
          <button type="button" className="text-sm text-[var(--color-accent)] hover:underline" onClick={() => onChange({ ...e, numbers: [...e.numbers, numbers[0]?.key ?? ''] })}>+ Add a number</button>
          <span className="block text-xs text-[var(--color-muted)]">Only parts where:</span>
          <FilterList filters={e.filters} onChange={(filters) => onChange({ ...e, filters })} dims={act ? dashDims([act], columns, 'partActivity', partAttrs) : []} rows={rows} ctx={ctx} add="+ Add condition (none = all)" />
        </div>
      )}
      {e.kind === 'sample' && (
        <div className="space-y-1">
          <select className={`${sel} w-full`} value={e.page} onChange={(ev) => onChange({ kind: 'sample', page: ev.target.value, refs: [] })} aria-label="MSIL page">
            {pages.map((p) => <option key={p} value={p}>{PAGES.find((x) => x.file === p)?.label ?? p}</option>)}
          </select>
          {e.refs.map((r, i) => {
            const tabs = SAMPLE_PAGES[e.page]?.tabs ?? {}
            const first = Object.values(SAMPLE_PAGES[e.page]?.models ?? {})[0] ?? {}
            return (
              <div key={i} className="flex items-center gap-1.5">
                {i > 0 && <span className="text-xs text-[var(--color-muted)]">+</span>}
                <select className={sel} value={r.tab} onChange={(ev) => onChange({ ...e, refs: e.refs.map((x, j) => (j === i ? { tab: ev.target.value, label: Object.keys(first[ev.target.value] ?? {})[0] ?? '' } : x)) })} aria-label="Tab">
                  {Object.keys(first).map((k) => <option key={k} value={k}>{tabs[k] ?? k}</option>)}
                </select>
                <select className={`${sel} min-w-0 flex-1`} value={r.label} onChange={(ev) => onChange({ ...e, refs: e.refs.map((x, j) => (j === i ? { ...x, label: ev.target.value } : x)) })} aria-label="Tile">
                  {Object.keys(first[r.tab] ?? {}).map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
                <button type="button" className="px-1 text-[var(--color-muted)] hover:text-red-600" onClick={() => onChange({ ...e, refs: e.refs.filter((_, j) => j !== i) })} aria-label="Remove">✕</button>
              </div>
            )
          })}
          <button type="button" className="text-sm text-[var(--color-accent)] hover:underline" onClick={() => {
            const first = Object.values(SAMPLE_PAGES[e.page]?.models ?? {})[0] ?? {}
            const tab = Object.keys(first)[0] ?? ''
            onChange({ ...e, refs: [...e.refs, { tab, label: Object.keys(first[tab] ?? {})[0] ?? '' }] })
          }}>+ Add a sample number</button>
        </div>
      )}
    </div>
  )
}

const SHOW: [KpiLine['show'], string][] = [['value', 'One number'], ['ratio', 'a / b'], ['percent', 'a ÷ b as %']]

export function ComparatorEditor({ tile, onChange, activities, columns, partAttrs, rowsOf, ctx, FilterList }: {
  tile: DashTile; onChange: (u: Partial<DashTile>) => void; activities: ActivityDefinition[]; columns: DashColumn[]; partAttrs: PartAttr[]
  rowsOf: (activityId?: string) => DashRow[]; ctx: DashCtx
  FilterList: (p: { filters: DashFilter[]; onChange: (f: DashFilter[]) => void; dims: ReturnType<typeof dashDims>; rows: DashRow[]; ctx: DashCtx; add?: string }) => React.ReactElement
}) {
  const kpis = tile.kpis ?? []
  const [open, setOpen] = useState<string | null>(null)
  const set = (next: KpiRow[]) => onChange({ kpis: next })
  const setRow = (id: string, u: Partial<KpiRow>) => set(kpis.map((k) => (k.id === id ? { ...k, ...u } : k)))
  const move = (i: number, by: number) => { const l = [...kpis]; const j = i + by; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; set(l) }
  return (
    <div className="space-y-2" data-comparator-editor>
      <p className="text-xs text-[var(--color-muted)]">One row per activity; each model gets a column. Rows are listed under their heading (e.g. PP Trial). The columns follow the tile's “Columns” choice (Model by default) and the filters at the top.</p>
      {kpis.map((k, i) => {
        const act = activities.find((a) => a.id === k.activity)
        return (
          <div key={k.id} className="rounded-lg border border-[var(--color-border)]" data-kpi-row>
            <div className="flex items-center gap-2 px-3 py-2">
              <span className="text-xs text-[var(--color-muted)]">{k.group}</span>
              <span className="flex-1 truncate text-sm font-medium">{k.label || 'New row'}</span>
              <span className="text-xs text-[var(--color-muted)]">{k.lines.length} line{k.lines.length === 1 ? '' : 's'}</span>
              <button type="button" className="px-1 text-[var(--color-muted)]" onClick={() => move(i, -1)} aria-label="Move up">▲</button>
              <button type="button" className="px-1 text-[var(--color-muted)]" onClick={() => move(i, 1)} aria-label="Move down">▼</button>
              <button type="button" className="text-sm text-[var(--color-accent)] hover:underline" onClick={() => setOpen(open === k.id ? null : k.id)}>{open === k.id ? 'Close' : 'Edit'}</button>
              <button type="button" className="text-sm text-red-600 hover:underline" onClick={() => set(kpis.filter((x) => x.id !== k.id))}>Remove</button>
            </div>
            {open === k.id && (
              <div className="space-y-2 border-t border-[var(--color-border)] p-3 text-sm">
                <div className="grid grid-cols-2 gap-2">
                  <label>Heading<input className={`${sel} w-full`} value={k.group} onChange={(e) => setRow(k.id, { group: e.target.value })} /></label>
                  <label>Activity name shown<input className={`${sel} w-full`} value={k.label} onChange={(e) => setRow(k.id, { label: e.target.value })} /></label>
                  <label>Tracker activity it reads
                    <select className={`${sel} w-full`} value={k.activity ?? ''} onChange={(e) => setRow(k.id, { activity: e.target.value || undefined })}>
                      <option value="">— none (MSIL sample numbers only)</option>
                      {activities.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select></label>
                  <label>Trial
                    <select className={`${sel} w-full`} value={k.trial ?? ''} onChange={(e) => setRow(k.id, { trial: e.target.value || undefined })}>
                      <option value="">All</option><option value="PP">PP</option><option value="MPP">MPP</option><option value="SOP">Pilot / SOP</option>
                    </select></label>
                  <label className="col-span-2">Clicking the activity opens
                    <select className={`${sel} w-full`} value={k.page ?? ''} onChange={(e) => setRow(k.id, { page: e.target.value || undefined })}>
                      <option value="">— nothing</option>{PAGES.map((p) => <option key={p.file} value={p.file}>{p.label}</option>)}
                    </select></label>
                </div>
                {k.lines.map((l, li) => {
                  const setLine = (u: Partial<KpiLine>) => setRow(k.id, { lines: k.lines.map((x, j) => (j === li ? { ...x, ...u } : x)) })
                  const rows = rowsOf(k.activity)
                  return (
                    <div key={li} className="rounded-md border border-[var(--color-border)] p-2" data-kpi-line>
                      <div className="mb-1.5 flex items-center gap-2">
                        <b className="text-xs">Line {li + 1}</b>
                        <input className={`${sel} flex-1`} placeholder="Label (optional, e.g. R:)" value={l.label ?? ''} onChange={(e) => setLine({ label: e.target.value || undefined })} aria-label="Line label" />
                        <select className={sel} value={l.show} onChange={(e) => { const show = e.target.value as KpiLine['show']; setLine({ show, den: show === 'value' ? undefined : l.den ?? { ...l.num } }) }} aria-label="Shown as">
                          {SHOW.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                        </select>
                        <button type="button" className="px-1 text-[var(--color-muted)] hover:text-red-600" onClick={() => setRow(k.id, { lines: k.lines.filter((_, j) => j !== li) })} aria-label="Remove line">✕</button>
                      </div>
                      <span className="text-xs text-[var(--color-muted)]">{l.show === 'value' ? 'The number' : 'a ='}</span>
                      <ExprEdit e={l.num} onChange={(num) => setLine({ num })} act={act} columns={columns} partAttrs={partAttrs} rows={rows} ctx={ctx} FilterList={FilterList} />
                      {l.den && <><span className="text-xs text-[var(--color-muted)]">b =</span><ExprEdit e={l.den} onChange={(den) => setLine({ den })} act={act} columns={columns} partAttrs={partAttrs} rows={rows} ctx={ctx} FilterList={FilterList} /></>}
                    </div>
                  )
                })}
                <button type="button" className="text-sm text-[var(--color-accent)] hover:underline" onClick={() => setRow(k.id, { lines: [...k.lines, { show: 'value', num: k.activity ? { kind: 'count', filters: [] } : { kind: 'sample', page: k.page && SAMPLE_PAGES[k.page] ? k.page : Object.keys(SAMPLE_PAGES)[0], refs: [] } }] })}>+ Add a line</button>
              </div>
            )}
          </div>
        )
      })}
      <button type="button" className="rounded-md border border-[var(--color-border)] bg-white px-3 py-1.5 text-sm hover:bg-[var(--color-surface)]" onClick={() => {
        const id = newId('k')
        set([...kpis, { id, group: kpis.at(-1)?.group ?? 'PP Trial', label: 'New activity', lines: [{ show: 'ratio', num: { kind: 'count', filters: [] }, den: { kind: 'count', filters: [] } }] }]); setOpen(id)
      }} data-add-kpi>+ Add activity row</button>
    </div>
  )
}
