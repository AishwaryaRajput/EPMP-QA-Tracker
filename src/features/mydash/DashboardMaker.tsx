/**
 * Dashboard maker (client, Dec 22): a dashboard any role makes for their own reference (or shares), and MSIL's agreed
 * pages as editable dashboards. View: slicers, tabs, tiles (click to see the parts). Edit: the same page with every
 * tile's settings, the tabs, custom columns and what the dashboard reads.
 */
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { DashColumn, DashDate, DashFilter, DashMeasure, DashSource, DashTile, DashVisual, MyDashboard } from '../../domain'
import { computeTile, dashActivities, dashDims, dashFilter, dashFields, dashInstances, dashNumbers, dashRows, dashValues, partNumbers } from '../../engine/myDash'
import type { DashCtx, DashDim, DashRow } from '../../engine/myDash'
import { useQAStore } from '../../store/qaStore'
import { usePersonaStore } from '../../store/personaStore'
import { partInScope } from '../scope'
import { Modal } from '../../components'
import { TileView } from './TileView'
import { ComparatorEditor, ComparatorView } from './Comparator'
import type { ActivityDefinition } from '../../domain'
import type { PartAttr } from '../../engine/myDash'
import { newId, today, useAllInstances, usePartAttrs } from './data'

export const VISUALS: { id: DashVisual; label: string; hint: string }[] = [
  { id: 'cards', label: 'Number cards', hint: 'One card per value, plus Total' },
  { id: 'card', label: 'Single number', hint: 'One big number' },
  { id: 'gauge', label: 'Gauge', hint: 'A share out of 100%' },
  { id: 'bar', label: 'Column chart', hint: '' },
  { id: 'hbar', label: 'Bar chart (horizontal)', hint: '' },
  { id: 'stacked', label: 'Stacked columns', hint: 'Split each column' },
  { id: 'stacked100', label: '100% stacked columns', hint: 'Shares of each column' },
  { id: 'grouped', label: 'Clustered columns', hint: 'Side by side' },
  { id: 'line', label: 'Line chart', hint: '' },
  { id: 'area', label: 'Area chart', hint: '' },
  { id: 'pie', label: 'Pie', hint: '' },
  { id: 'donut', label: 'Donut', hint: '' },
  { id: 'funnel', label: 'Funnel', hint: '' },
  { id: 'treemap', label: 'Treemap', hint: '' },
  { id: 'radar', label: 'Radar', hint: '' },
  { id: 'table', label: 'Table', hint: 'Value per row' },
  { id: 'matrix', label: 'Matrix (pivot)', hint: 'Rows × columns' },
  { id: 'plannedActual', label: 'Planned vs Actual', hint: 'By month' },
  { id: 'comparator', label: 'Comparator (activities × models)', hint: 'MSIL comparator: one row per activity, its numbers per model' },
]
const MEASURES: { id: DashMeasure; label: string }[] = [
  { id: 'count', label: 'Number of rows (parts / deviations)' },
  { id: 'percent', label: '% of all rows' },
  { id: 'pctWhere', label: '% of each group where … (e.g. readiness %)' },
  { id: 'sum', label: 'Sum of a number field' },
  { id: 'avg', label: 'Average of a number field' },
  { id: 'min', label: 'Lowest of a number field' },
  { id: 'max', label: 'Highest of a number field' },
]
const SPLITTABLE: DashVisual[] = ['stacked', 'stacked100', 'grouped', 'hbar', 'line', 'area', 'radar', 'matrix']
const NO_GROUP: DashVisual[] = ['card', 'plannedActual']

const sel = 'w-full rounded-md border border-[var(--color-border)] bg-white px-2 py-1.5 text-sm'
const lbl = 'mb-1 block text-xs font-semibold text-[var(--color-muted)]'
const btn = 'rounded-md border border-[var(--color-border)] bg-white px-3 py-1.5 text-sm hover:bg-[var(--color-surface)]'
const primary = 'rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-sm font-medium text-white hover:opacity-90'

function DimSelect({ value, dims, onChange, none, label }: { value?: string; dims: DashDim[]; onChange: (v?: string) => void; none?: string; label: string }) {
  const groups = [...new Set(dims.map((d) => d.group))]
  return (
    <select className={sel} value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} aria-label={label}>
      {none !== undefined && <option value="">{none}</option>}
      {groups.map((g) => { const ds = dims.filter((d) => d.group === g); return ds.length ? <optgroup key={g} label={g === 'Fields' ? 'Activity fields' : g === 'Custom' ? 'Custom columns' : g === 'Part' ? 'Part (incl. Part Intake columns)' : g}>{ds.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</optgroup> : null })}
    </select>
  )
}

/** A list of filters: dimension, is / is not, and the values (ticked). */
function FilterList({ filters, onChange, dims, rows, ctx, add = '+ Add filter' }: { filters: DashFilter[]; onChange: (f: DashFilter[]) => void; dims: DashDim[]; rows: DashRow[]; ctx: DashCtx; add?: string }) {
  return (
    <div className="space-y-2">
      {filters.map((f, i) => {
        const vals = f.dim ? dashValues(f.dim, rows, ctx) : []
        const set = (u: Partial<DashFilter>) => onChange(filters.map((x, j) => (j === i ? { ...x, ...u } : x)))
        return (
          <div key={i} className="rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] p-2" data-filter-row>
            <div className="flex gap-1.5">
              <div className="flex-1"><DimSelect value={f.dim} dims={dims} onChange={(d) => set({ dim: d ?? '', values: [] })} label="Filter on" /></div>
              <select className={`${sel} w-24`} value={f.op} onChange={(e) => set({ op: e.target.value as DashFilter['op'] })} aria-label="is or is not"><option value="is">is</option><option value="isNot">is not</option></select>
              <button type="button" className="px-1.5 text-[var(--color-muted)] hover:text-red-600" onClick={() => onChange(filters.filter((_, j) => j !== i))} aria-label="Remove filter">✕</button>
            </div>
            <div className="mt-1.5 flex max-h-28 flex-wrap gap-x-3 gap-y-1 overflow-auto text-sm">
              {vals.map((v) => (
                <label key={v.key} className="flex items-center gap-1"><input type="checkbox" checked={f.values.includes(v.key)} onChange={(e) => set({ values: e.target.checked ? [...f.values, v.key] : f.values.filter((x) => x !== v.key) })} />{v.name}</label>
              ))}
              {!vals.length && <span className="text-xs text-[var(--color-muted)]">{f.dim ? 'No values in the data yet.' : 'Pick what to filter on.'}</span>}
            </div>
          </div>
        )
      })}
      <button type="button" className="text-sm text-[var(--color-accent)] hover:underline" onClick={() => onChange([...filters, { dim: dims[0]?.id ?? '', op: 'is', values: [] }])}>{add}</button>
    </div>
  )
}

function TileEditor({ tile, onChange, onClose, onRemove, dims, numberFields, rows, ctx, defaultSource, cmp }: {
  tile: DashTile; onChange: (u: Partial<DashTile>) => void; onClose: () => void; onRemove: () => void
  dims: DashDim[]; numberFields: { key: string; label: string }[]; rows: DashRow[]; ctx: DashCtx; defaultSource: DashSource
  /** What the comparator editor needs. */
  cmp: { activities: ActivityDefinition[]; columns: DashColumn[]; partAttrs: PartAttr[]; rowsOf: (activityId?: string) => DashRow[]; dims: DashDim[] }
}) {
  const source = tile.source ?? defaultSource
  const needsField = ['sum', 'avg', 'min', 'max'].includes(tile.measure)
  return (
    <Modal open onClose={onClose} title="Tile settings" size="lg"
      footer={<div className="flex w-full justify-between"><button type="button" className="text-sm text-red-600 hover:underline" onClick={onRemove}>Remove tile</button><button type="button" className={primary} onClick={onClose}>Done</button></div>}>
      <div className="space-y-4" data-tile-editor>
        <div><label className={lbl} htmlFor="t-title">Title</label><input id="t-title" className={sel} value={tile.title} onChange={(e) => onChange({ title: e.target.value })} /></div>
        {tile.visual !== 'comparator' && <div><label className={lbl} htmlFor="t-source">Each row counted is</label>
          <select id="t-source" className={sel} value={source} onChange={(e) => onChange({ source: e.target.value as DashSource, rows: undefined, cols: undefined, filters: [], where: undefined, ...(['sum', 'avg', 'min', 'max'].includes(tile.measure) ? { measure: 'count' as const, field: undefined } : {}) })}>
            {SOURCES.map((x) => <option key={x.id} value={x.id}>{x.label} — {x.hint}</option>)}
          </select></div>}
        <div>
          <span className={lbl}>Show as</span>
          <div className="grid grid-cols-3 gap-1.5">
            {VISUALS.map((v) => (
              <button key={v.id} type="button" onClick={() => onChange({ visual: v.id })} aria-pressed={tile.visual === v.id} title={v.hint}
                className={`rounded-md border px-2 py-1.5 text-left text-sm ${tile.visual === v.id ? 'border-[var(--color-primary)] bg-[#eef2ff] font-medium' : 'border-[var(--color-border)] hover:bg-[var(--color-surface)]'}`}>{v.label}</button>
            ))}
          </div>
        </div>
        {tile.visual === 'comparator' ? (
          <div className="space-y-3">
            <div><span className={lbl}>Columns</span><DimSelect value={tile.cols ?? 'model'} dims={cmp.dims} onChange={(cols) => onChange({ cols })} label="Columns" /></div>
            <ComparatorEditor tile={tile} onChange={onChange} activities={cmp.activities} columns={cmp.columns} partAttrs={cmp.partAttrs} rowsOf={cmp.rowsOf} ctx={ctx} FilterList={FilterList} />
          </div>
        ) : tile.visual === 'plannedActual' ? (
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!tile.cumulative} onChange={(e) => onChange({ cumulative: e.target.checked })} />Running totals (lines) instead of monthly bars <span className="text-xs text-[var(--color-muted)]">· the dates come from the dashboard settings</span></label>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <div><label className={lbl} htmlFor="t-measure">Value</label>
              <select id="t-measure" className={sel} value={tile.measure} onChange={(e) => { const m = e.target.value as DashMeasure; onChange({ measure: m, field: ['sum', 'avg', 'min', 'max'].includes(m) ? (numberFields.some((f) => f.key === tile.field) ? tile.field : numberFields[0]?.key) : undefined, where: m === 'pctWhere' ? tile.where ?? [{ dim: dims[0]?.id ?? '', op: 'is', values: [] }] : tile.where }) }}>
                {MEASURES.map((m) => <option key={m.id} value={m.id} disabled={['sum', 'avg', 'min', 'max'].includes(m.id) && !numberFields.length}>{m.label}{['sum', 'avg', 'min', 'max'].includes(m.id) && !numberFields.length ? ' (no number fields)' : ''}</option>)}
              </select></div>
            {tile.measure === 'pctWhere' && <div className="col-span-2"><span className={lbl}>Counts as “yes” when</span><FilterList filters={tile.where ?? []} onChange={(where) => onChange({ where })} dims={dims} rows={rows} ctx={ctx} add="+ Add condition (e.g. Status is Approved)" /></div>}
            {needsField && <div><label className={lbl} htmlFor="t-field">Number field</label>
              <select id="t-field" className={sel} value={tile.field ?? ''} onChange={(e) => onChange({ field: e.target.value })}>{numberFields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select></div>}
            {!NO_GROUP.includes(tile.visual) && <div><span className={lbl}>{tile.visual === 'cards' ? 'One card per' : tile.visual === 'matrix' ? 'Rows' : 'Group by'}</span><DimSelect value={tile.rows} dims={dims} onChange={(rows) => onChange({ rows })} none={tile.visual === 'cards' ? undefined : '— (all parts together)'} label="Group by" /></div>}
            {SPLITTABLE.includes(tile.visual) && <div><span className={lbl}>{tile.visual === 'matrix' ? 'Columns' : 'Split by (colours)'}</span><DimSelect value={tile.cols} dims={dims.filter((d) => d.id !== tile.rows)} onChange={(cols) => onChange({ cols })} none="— (no split)" label="Split by" /></div>}
            {!NO_GROUP.includes(tile.visual) && tile.visual !== 'card' && <div><label className={lbl} htmlFor="t-sort">Order</label>
              <select id="t-sort" className={sel} value={tile.sort ?? 'name'} onChange={(e) => onChange({ sort: e.target.value as DashTile['sort'] })}><option value="name">By name (A → Z, months in order)</option><option value="value">Largest first</option></select></div>}
            {!NO_GROUP.includes(tile.visual) && <div><label className={lbl} htmlFor="t-top">Show only the top</label>
              <input id="t-top" type="number" min={0} className={sel} value={tile.top ?? ''} placeholder="All" onChange={(e) => onChange({ top: Math.max(0, Math.round(Number(e.target.value) || 0)) || undefined })} /></div>}
          </div>
        )}
        <div><span className={lbl}>Width</span>
          <div className="flex gap-1.5">{([1, 2, 3, 4] as const).map((n) => <button key={n} type="button" onClick={() => onChange({ size: n })} aria-pressed={tile.size === n} className={`rounded-md border px-3 py-1 text-sm ${tile.size === n ? 'border-[var(--color-primary)] bg-[#eef2ff]' : 'border-[var(--color-border)]'}`}>{['¼', '½', '¾', 'Full'][n - 1]}</button>)}</div></div>
        <div><span className={lbl}>Only these parts (filters for this tile)</span><FilterList filters={tile.filters} onChange={(filters) => onChange({ filters })} dims={dims} rows={rows} ctx={ctx} /></div>
      </div>
    </Modal>
  )
}

function DateSourceEdit({ value, onChange, label, fields, allowPlanned }: { value: DashDate; onChange: (d: DashDate) => void; label: string; fields: { key: string; label: string; type: string; options?: string[] }[]; allowPlanned?: boolean }) {
  const dates = fields.filter((f) => f.type === 'date'), cats = fields.filter((f) => f.type === 'dropdown' || f.type === 'yesNo')
  const cat = value.kind === 'whenSet' ? cats.find((f) => f.key === value.key) : undefined
  return (
    <div className="space-y-1.5">
      <span className={lbl}>{label}</span>
      <select className={sel} value={value.kind} aria-label={label} onChange={(e) => {
        const k = e.target.value as DashDate['kind']
        onChange(k === 'field' ? { kind: 'field', key: dates[0]?.key ?? '' } : k === 'whenSet' ? { kind: 'whenSet', key: cats[0]?.key ?? '', value: cats[0]?.options?.[0] ?? 'Y' } : { kind: k } as DashDate)
      }}>
        {allowPlanned && <option value="planned">The activity's planned end date</option>}
        <option value="approved">The day it was approved</option>
        <option value="field" disabled={!dates.length}>A date field</option>
        <option value="whenSet" disabled={!cats.length}>The day a field was set to a value</option>
      </select>
      {value.kind === 'field' && <select className={sel} value={value.key} onChange={(e) => onChange({ kind: 'field', key: e.target.value })} aria-label={`${label}: field`}>{dates.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select>}
      {value.kind === 'whenSet' && (
        <div className="flex gap-1.5">
          <select className={sel} value={value.key} onChange={(e) => { const f = cats.find((x) => x.key === e.target.value); onChange({ kind: 'whenSet', key: e.target.value, value: f?.options?.[0] ?? 'Y' }) }} aria-label={`${label}: field`}>{cats.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select>
          <select className={sel} value={value.value} onChange={(e) => onChange({ ...value, value: e.target.value })} aria-label={`${label}: value`}>{(cat?.type === 'yesNo' ? ['Y', 'N'] : cat?.options ?? []).map((o) => <option key={o} value={o}>{o === 'Y' ? 'Yes' : o === 'N' ? 'No' : o}</option>)}</select>
        </div>
      )}
    </div>
  )
}

function ColumnsEdit({ columns, onChange, dims, rows, ctx }: { columns: DashColumn[]; onChange: (c: DashColumn[]) => void; dims: DashDim[]; rows: DashRow[]; ctx: DashCtx }) {
  return (
    <div className="space-y-3">
      {columns.map((c, ci) => {
        const set = (u: Partial<DashColumn>) => onChange(columns.map((x, j) => (j === ci ? { ...x, ...u } : x)))
        const own = dims.filter((d) => !d.id.startsWith('col:'))
        return (
          <div key={c.id} className="rounded-lg border border-[var(--color-border)] p-3" data-custom-column>
            <div className="mb-2 flex gap-2"><input className={sel} value={c.name} onChange={(e) => set({ name: e.target.value })} aria-label="Column name" placeholder="Column name, e.g. Drawing status" />
              <button type="button" className="text-sm text-red-600 hover:underline" onClick={() => onChange(columns.filter((_, j) => j !== ci))}>Remove</button></div>
            <p className="mb-2 text-xs text-[var(--color-muted)]">Each part gets the label of the first rule that matches (top to bottom).</p>
            {c.rules.map((r, ri) => (
              <div key={ri} className="mb-2 rounded-md bg-[var(--color-surface)] p-2">
                <div className="mb-1 flex items-center gap-2 text-sm"><b>Rule {ri + 1}</b> · label
                  <input className={`${sel} flex-1`} value={r.label} onChange={(e) => set({ rules: c.rules.map((x, j) => (j === ri ? { ...x, label: e.target.value } : x)) })} aria-label={`Rule ${ri + 1} label`} />
                  <button type="button" className="text-[var(--color-muted)] hover:text-red-600" onClick={() => set({ rules: c.rules.filter((_, j) => j !== ri) })} aria-label="Remove rule">✕</button></div>
                <span className="text-xs text-[var(--color-muted)]">when all of these hold:</span>
                <FilterList filters={r.when} onChange={(when) => set({ rules: c.rules.map((x, j) => (j === ri ? { ...x, when } : x)) })} dims={own} rows={rows} ctx={ctx} add="+ Add condition" />
              </div>
            ))}
            <button type="button" className="text-sm text-[var(--color-accent)] hover:underline" onClick={() => set({ rules: [...c.rules, { when: [{ dim: own[0]?.id ?? 'status', op: 'is', values: [] }], label: '' }] })}>+ Add rule</button>
            <div className="mt-2 flex items-center gap-2 text-sm">Otherwise<input className={`${sel} flex-1`} value={c.else} onChange={(e) => set({ else: e.target.value })} aria-label="Otherwise label" /></div>
          </div>
        )
      })}
      <button type="button" className={btn} onClick={() => onChange([...columns, { id: newId('c'), name: 'New column', rules: [{ when: [{ dim: 'status', op: 'is', values: [] }], label: '' }], else: 'Other' }])}>+ Add custom column</button>
    </div>
  )
}

function SettingsEditor({ dash, onChange, onClose, rows, ctx, partAttrs }: { dash: MyDashboard; onChange: (u: Partial<MyDashboard>) => void; onClose: () => void; rows: DashRow[]; ctx: DashCtx; partAttrs: { key: string; label: string }[] }) {
  const activities = useQAStore((s) => s.activities).filter((a) => a.published !== false)
  const acts = dashActivities(dash, activities)
  const dims = dashDims(acts, dash.columns, dash.source ?? 'partActivity', partAttrs)
  const fields = dashFields(acts)
  const trials = [...new Set(useAllInstances().map((i) => i.row.milestoneId))].sort()
  const [tab, setTab] = useState<'data' | 'columns' | 'dates'>('data')
  return (
    <Modal open onClose={onClose} title="Dashboard settings" size="lg" footer={<button type="button" className={primary} onClick={onClose}>Done</button>}>
      <div className="mb-3 flex gap-1 border-b border-[var(--color-border)]">
        {([['data', 'Name & data'], ['columns', 'Custom columns'], ['dates', 'Planned / actual dates']] as const).map(([id, l]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={`-mb-px border-b-2 px-3 py-1.5 text-sm ${tab === id ? 'border-[var(--color-primary)] font-medium' : 'border-transparent text-[var(--color-muted)]'}`}>{l}</button>
        ))}
      </div>
      {tab === 'data' && (
        <div className="space-y-4" data-settings-data>
          <div><label className={lbl} htmlFor="d-name">Name</label><input id="d-name" className={sel} value={dash.name} onChange={(e) => onChange({ name: e.target.value })} /></div>
          <div>
            <span className={lbl}>Activities it reads</span>
            <label className="mb-1 flex items-center gap-2 text-sm"><input type="radio" checked={!dash.activityIds.length} onChange={() => onChange({ activityIds: [] })} />All activities (MSIL level summary)</label>
            <label className="mb-1 flex items-center gap-2 text-sm"><input type="radio" checked={!!dash.activityIds.length} onChange={() => onChange({ activityIds: activities.slice(0, 1).map((a) => a.id) })} />Only these:</label>
            {!!dash.activityIds.length && <div className="ml-6 grid max-h-48 grid-cols-2 gap-x-3 gap-y-1 overflow-auto text-sm">{activities.map((a) => (
              <label key={a.id} className="flex items-center gap-1.5"><input type="checkbox" checked={dash.activityIds.includes(a.id)} onChange={(e) => { const next = e.target.checked ? [...dash.activityIds, a.id] : dash.activityIds.filter((x) => x !== a.id); if (next.length) onChange({ activityIds: next }) }} />{a.name}</label>
            ))}</div>}
          </div>
          <div><label className={lbl} htmlFor="d-source">Each row counted is (new tiles; each tile can choose its own)</label>
            <select id="d-source" className={sel} value={dash.source ?? 'partActivity'} onChange={(e) => onChange({ source: e.target.value as DashSource })}>
              {SOURCES.map((x) => <option key={x.id} value={x.id}>{x.label} — {x.hint}</option>)}
            </select></div>
          <div><label className={lbl} htmlFor="d-trial">Trial / milestone</label>
            <select id="d-trial" className={sel} value={dash.trial ?? ''} onChange={(e) => onChange({ trial: e.target.value || undefined })}><option value="">All</option>{trials.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
          <div><span className={lbl}>Filters shown at the top for whoever views it</span>
            <div className="grid max-h-40 grid-cols-2 gap-x-3 gap-y-1 overflow-auto text-sm">{dims.filter((d) => !['plannedMonth', 'actualMonth'].includes(d.id)).map((d) => (
              <label key={d.id} className="flex items-center gap-1.5"><input type="checkbox" checked={dash.slicers.includes(d.id)} onChange={(e) => onChange({ slicers: e.target.checked ? [...dash.slicers, d.id] : dash.slicers.filter((x) => x !== d.id) })} />{d.label}</label>
            ))}</div></div>
        </div>
      )}
      {tab === 'columns' && (
        <div>
          <p className="mb-3 text-sm text-[var(--color-muted)]">Make your own grouping from the fields, e.g. “Drawing status” = Available when the Final drawing is Available, else the Spec drawing … Use it in any tile, tab or filter.</p>
          <ColumnsEdit columns={dash.columns} onChange={(columns) => onChange({ columns })} dims={dims} rows={rows} ctx={ctx} />
        </div>
      )}
      {tab === 'dates' && (
        <div className="grid grid-cols-2 gap-4">
          <DateSourceEdit label="Planned date" value={dash.dates.planned} onChange={(planned) => onChange({ dates: { ...dash.dates, planned } })} fields={fields} allowPlanned />
          <DateSourceEdit label="Actual date" value={dash.dates.actual} onChange={(actual) => onChange({ dates: { ...dash.dates, actual } })} fields={fields} />
          <p className="col-span-2 text-xs text-[var(--color-muted)]">Used by “Planned vs Actual”, “On time / late” and the planned / actual months. On time = actual on or before planned; Overdue = no actual and the planned date has passed.</p>
        </div>
      )}
    </Modal>
  )
}

function DrillList({ title, rows, onClose, ctx }: { title: string; rows: DashRow[]; onClose: () => void; ctx: DashCtx }) {
  const dev = rows.some((r) => r.dev), partRows = rows.length > 0 && rows.every((r) => !r.inst)
  const head = ['Part no.', 'Part name', 'Model', 'Department', 'Vendor', ...(partRows ? ['Activities approved', 'Readiness'] : ['Activity', dev ? 'Deviation' : 'Status', dev ? 'Deviation status' : 'Planned end'])]
  return (
    <Modal open onClose={onClose} title={`${title} (${rows.length})`} size="xl">
      <div className="max-h-[60vh] overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-[var(--color-surface)] text-left text-xs text-[var(--color-muted)]"><tr>{head.map((h) => <th key={h} className="px-2 py-1.5">{h}</th>)}</tr></thead>
          <tbody>{rows.slice(0, 500).map((r) => {
            const i = r.inst
            const n = partRows ? partNumbers(r, ctx) : null
            return (
              <tr key={r.id} className="border-t border-[var(--color-border)]">
                <td className="px-2 py-1.5">{i ? <Link className="text-[var(--color-accent)] hover:underline" to={`/activities/${i.row.id}`}>{r.part.partNo}</Link> : r.part.partNo}</td>
                <td className="px-2 py-1.5">{r.part.partName}</td><td className="px-2 py-1.5">{r.part.model}</td><td className="px-2 py-1.5">{r.part.department}</td>
                <td className="px-2 py-1.5">{r.part.vendorName}</td>
                {n ? <><td className="px-2 py-1.5">{n.done} of {n.applicable}</td><td className="px-2 py-1.5">{n.readiness === null ? '—' : `${n.readiness}%`}</td></>
                  : <><td className="px-2 py-1.5">{i?.activity.name}</td>
                    <td className="px-2 py-1.5">{r.dev ? r.dev.title : !i ? '' : i.notApplicable ? 'Not applicable' : i.status === 'NotStarted' ? 'Not started' : i.status}</td>
                    <td className="px-2 py-1.5">{r.dev ? r.dev.status : i?.dates.status === 'resolved' ? i.dates.end : 'Awaiting MRD'}</td></>}
              </tr>
            )
          })}</tbody>
        </table>
        {rows.length > 500 && <p className="p-2 text-xs text-[var(--color-muted)]">Showing the first 500.</p>}
      </div>
    </Modal>
  )
}

/** A dashboard: view, and (when `editing`) its editor on the same page. */
export function DashboardMaker({ dash, editing, onChange }: { dash: MyDashboard; editing: boolean; onChange: (u: Partial<MyDashboard>) => void }) {
  const activities = useQAStore((s) => s.activities)
  const all = useAllInstances()
  // A vendor sees only its own parts, on any dashboard (others' dashboards included).
  const persona = usePersonaStore((s) => s.currentPersona)
  const base = useMemo(() => dashInstances(dash, all).filter((i) => persona !== 'Vendor' || partInScope(i.part, persona)), [dash, all, persona])
  const acts = useMemo(() => dashActivities(dash, activities), [dash, activities])
  const partAttrs = usePartAttrs()
  const defaultSource: DashSource = dash.source ?? 'partActivity'
  // The rows of each kind (built when a tile asks for them) and what each kind can be grouped by.
  const rowsOf = useMemo(() => { const c = new Map<DashSource, DashRow[]>(); return (src: DashSource) => { if (!c.has(src)) c.set(src, dashRows(src, base)); return c.get(src)! } }, [base])
  const dimsOf = useMemo(() => { const c = new Map<DashSource, DashDim[]>(); return (src: DashSource) => { if (!c.has(src)) c.set(src, dashDims(acts, dash.columns, src, partAttrs)); return c.get(src)! } }, [acts, dash.columns, partAttrs])
  const dims = dimsOf(defaultSource)
  const ctx: DashCtx = useMemo(() => ({ dash, today }), [dash])
  const [tabId, setTabId] = useState<string | undefined>(dash.tabs[0]?.id)
  const tab = dash.tabs.find((t) => t.id === tabId) ?? dash.tabs[0]
  const [slice, setSlice] = useState<Record<string, string>>({})
  const [edit, setEdit] = useState<string | null>(null)
  const [settings, setSettings] = useState(false)
  const [drill, setDrill] = useState<{ title: string; rows: DashRow[] } | null>(null)
  const sliceFilters: DashFilter[] = Object.entries(slice).filter(([d, v]) => v && dash.slicers.includes(d)).map(([dim, v]) => ({ dim, op: 'is', values: [v] }))
  // A tab's filters and the slicers apply to every tile whose kind of row has that column (model, department … always).
  const viewRows = (src: DashSource) => {
    const ids = new Set(dimsOf(src).map((d) => d.id))
    return dashFilter(rowsOf(src), [...(tab?.filters ?? []), ...sliceFilters].filter((f) => ids.has(f.dim)), ctx)
  }
  const shownCount = viewRows(defaultSource).length
  const tiles = dash.tiles.filter((t) => t.tab === tab?.id)
  const setTile = (id: string, u: Partial<DashTile>) => onChange({ tiles: dash.tiles.map((t) => (t.id === id ? { ...t, ...u } : t)) })
  const addTile = () => {
    const t: DashTile = { id: newId('t'), tab: tab.id, title: 'New tile', visual: 'bar', measure: 'count', rows: 'department', filters: [], size: 2 }
    onChange({ tiles: [...dash.tiles, t] }); setEdit(t.id)
  }
  const move = (id: string, by: number) => {
    const list = [...dash.tiles], i = list.findIndex((t) => t.id === id)
    let j = i + by
    while (j >= 0 && j < list.length && list[j].tab !== list[i].tab) j += by
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]; onChange({ tiles: list })
  }
  const editing_tile = dash.tiles.find((t) => t.id === edit)
  const dimLabel = (id: string) => dims.find((d) => d.id === id)?.label ?? id

  return (
    <div className="space-y-3" data-dash={dash.id}>
      {/* Slicers */}
      {(dash.slicers.length > 0 || editing) && (
        <div className="flex flex-wrap items-end gap-3">
          {dash.slicers.filter((d) => dims.some((x) => x.id === d)).map((d) => (
            <label key={d} className="text-xs font-semibold text-[var(--color-muted)]">{dimLabel(d)}
              <select className="ml-0 mt-0.5 block min-w-[140px] rounded-md border border-[var(--color-border)] bg-white px-2 py-1 text-sm font-normal text-[var(--color-text)]" value={slice[d] ?? ''} onChange={(e) => setSlice({ ...slice, [d]: e.target.value })} aria-label={`Slicer ${dimLabel(d)}`}>
                <option value="">All</option>{dashValues(d, rowsOf(defaultSource), ctx).map((v) => <option key={v.key} value={v.key}>{v.name}</option>)}
              </select>
            </label>
          ))}
          {editing && <button type="button" className={btn} onClick={() => setSettings(true)} data-dash-settings>⚙ Dashboard settings (data, filters, custom columns, dates)</button>}
          <span className="ml-auto text-xs text-[var(--color-muted)]">{shownCount} {defaultSource === 'deviation' ? 'deviations' : defaultSource === 'part' ? 'parts' : "parts' activities"} · {acts.length === 1 ? acts[0].name : dash.activityIds.length ? `${acts.length} activities` : 'all activities'}{dash.trial ? ` · ${dash.trial}` : ''}</span>
        </div>
      )}
      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[var(--color-border)]">
        {dash.tabs.map((t) => (
          <div key={t.id} className={`-mb-px flex items-center border-b-2 ${t.id === tab?.id ? 'border-[var(--color-primary)]' : 'border-transparent'}`}>
            {editing && t.id === tab?.id
              ? <input className="w-40 rounded border border-[var(--color-border)] px-2 py-1 text-sm" value={t.name} onChange={(e) => onChange({ tabs: dash.tabs.map((x) => (x.id === t.id ? { ...x, name: e.target.value } : x)) })} aria-label="Tab name" />
              : <button type="button" onClick={() => setTabId(t.id)} className={`px-3 py-2 text-sm ${t.id === tab?.id ? 'font-semibold text-[var(--color-primary)]' : 'text-[var(--color-muted)]'}`}>{t.name}</button>}
          </div>
        ))}
        {editing && <button type="button" className="px-2 py-1 text-sm text-[var(--color-accent)] hover:underline" onClick={() => { const id = newId('tab'); onChange({ tabs: [...dash.tabs, { id, name: 'New tab', filters: [] }] }); setTabId(id) }}>+ Tab</button>}
      </div>
      {editing && tab && (
        <div className="rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] p-3">
          <div className="mb-1 flex items-center justify-between text-sm"><b>This tab shows only parts where …</b>
            {dash.tabs.length > 1 && <button type="button" className="text-sm text-red-600 hover:underline" onClick={() => { onChange({ tabs: dash.tabs.filter((x) => x.id !== tab.id), tiles: dash.tiles.filter((x) => x.tab !== tab.id) }); setTabId(dash.tabs.find((x) => x.id !== tab.id)?.id) }}>Delete this tab</button>}</div>
          <FilterList filters={tab.filters} onChange={(filters) => onChange({ tabs: dash.tabs.map((x) => (x.id === tab.id ? { ...x, filters } : x)) })} dims={dims} rows={rowsOf(defaultSource)} ctx={ctx} add="+ Add a tab filter (none = all rows)" />
        </div>
      )}
      {/* Tiles */}
      <div className="grid grid-cols-4 gap-3">
        {tiles.map((t) => (
          <section key={t.id} className="epmp-card min-w-0 p-4" style={{ gridColumn: `span ${t.size} / span ${t.size}` }} data-tile={t.id}>
            <div className="mb-2 flex items-center gap-2">
              <h3 className="m-0 flex-1 truncate text-base font-semibold text-[var(--color-text)]">{t.title}</h3>
              {editing && <>
                <button type="button" className="px-1 text-[var(--color-muted)] hover:text-[var(--color-text)]" onClick={() => move(t.id, -1)} aria-label="Move tile earlier" title="Move earlier">◀</button>
                <button type="button" className="px-1 text-[var(--color-muted)] hover:text-[var(--color-text)]" onClick={() => move(t.id, 1)} aria-label="Move tile later" title="Move later">▶</button>
                <button type="button" className={btn} onClick={() => setEdit(t.id)} data-tile-edit>Edit</button>
              </>}
            </div>
            {t.visual === 'comparator'
              ? <ComparatorView tile={t} rows={viewRows('partActivity')} devRows={viewRows('deviation')} ctx={ctx} onDrill={(title, rows) => setDrill({ title, rows })} />
              : <TileView tile={t} data={computeTile(t, viewRows(t.source ?? defaultSource), ctx)} onDrill={(title, rows) => setDrill({ title, rows })} />}
          </section>
        ))}
        {editing && <button type="button" onClick={addTile} className="col-span-2 flex min-h-[120px] items-center justify-center rounded-xl border-2 border-dashed border-[var(--color-border)] text-sm text-[var(--color-accent)] hover:bg-[var(--color-surface)]" data-add-tile>+ Add tile</button>}
        {!editing && !tiles.length && <p className="col-span-4 py-10 text-center text-sm text-[var(--color-muted)]">No tiles on this tab yet. Click Edit to add some.</p>}
      </div>
      {editing_tile && <TileEditor tile={editing_tile} onChange={(u) => setTile(editing_tile.id, u)} onClose={() => setEdit(null)} onRemove={() => { onChange({ tiles: dash.tiles.filter((x) => x.id !== editing_tile.id) }); setEdit(null) }}
        dims={dimsOf(editing_tile.source ?? defaultSource)} numberFields={dashNumbers(acts, editing_tile.source ?? defaultSource)} rows={rowsOf(editing_tile.visual === 'comparator' ? 'partActivity' : editing_tile.source ?? defaultSource)} ctx={ctx} defaultSource={defaultSource}
        cmp={{ activities: activities.filter((a) => a.published !== false), columns: dash.columns, partAttrs, dims: dimsOf('partActivity'), rowsOf: (id) => rowsOf('partActivity').filter((r) => !id || r.inst?.activity.id === id) }} />}
      {settings && <SettingsEditor dash={dash} onChange={onChange} onClose={() => setSettings(false)} rows={rowsOf(defaultSource)} ctx={ctx} partAttrs={partAttrs} />}
      {drill && <DrillList title={drill.title} rows={drill.rows} onClose={() => setDrill(null)} ctx={ctx} />}
    </div>
  )
}

export const SOURCES: { id: DashSource; label: string; hint: string }[] = [
  { id: 'partActivity', label: "A part's activity", hint: 'One part in one activity: status, on time / late, the activity\'s fields' },
  { id: 'part', label: 'A part', hint: 'One part, with every activity\'s status and fields as columns; readiness %' },
  { id: 'deviation', label: 'A deviation', hint: 'Every deviation raised, across all activities' },
]
