/**
 * Dashboard maker: one tile drawn as its visual (cards, bars, lines, pie, table, matrix, planned vs actual …). A click on a
 * card, bar, slice or row opens the list of its parts.
 */
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, AreaChart, Area, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, FunnelChart, Funnel, LabelList, Treemap, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ComposedChart,
} from 'recharts'
import type { DashTile } from '../../domain'
import type { FilteredInstance } from '../../engine'
import type { DashGroupResult, DashTileResult } from '../../engine/myDash'

const PALETTE = ['#2153f5', '#16a34a', '#f59e0b', '#dc2626', '#8b5cf6', '#06b6d4', '#ec4899', '#64748b', '#14b8a6', '#a16207']
const colorAt = (c: string | undefined, i: number) => c ?? PALETTE[i % PALETTE.length]
/** Light colours make poor text: a darker grey instead. */
const textOn = (hex: string) => { const n = parseInt(hex.slice(1), 16); const l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return l > 0.72 ? '#475569' : hex }
const TT = { background: '#fff', border: '1px solid #e5e7eb', fontSize: 12, borderRadius: 6 }

export function fmt(v: number | null | undefined, tile: Pick<DashTile, 'measure'>): string {
  if (v === null || v === undefined) return '—'
  return tile.measure === 'percent' ? `${v}%` : Number.isInteger(v) ? String(v) : v.toFixed(1)
}

export function TileView({ tile, data, onDrill }: { tile: DashTile; data: DashTileResult; onDrill: (title: string, insts: FilteredInstance[]) => void }) {
  const { groups, splitKeys } = data
  const drill = (g: DashGroupResult | undefined) => g && onDrill(`${tile.title}: ${g.name}`, g.insts)
  const empty = !data.total
  if (empty) return <div className="flex h-full min-h-[120px] items-center justify-center text-sm text-[var(--color-muted)]">No parts match.</div>

  if (tile.visual === 'card') {
    return (
      <div className="flex h-full flex-col justify-center px-2">
        <div className="text-4xl font-bold text-[var(--color-primary)]">{fmt(data.overall, tile)}</div>
        <div className="mt-1 text-sm text-[var(--color-muted)]">{data.total} parts</div>
      </div>
    )
  }
  if (tile.visual === 'cards') {
    const all = groups.flatMap((g) => g.insts)
    return (
      <div className="flex flex-wrap gap-3">
        {tile.measure === 'count' && tile.rows && (
          <button type="button" onClick={() => onDrill(`${tile.title}: Total`, all)} className="min-w-[150px] flex-1 rounded-xl border border-[#c7d2fe] bg-[#eef2ff] px-4 py-3 text-left hover:shadow-sm">
            <div className="text-3xl font-bold text-[#1d4ed8]">{data.total}</div><div className="text-sm text-[var(--color-text)]">Total</div>
          </button>
        )}
        {groups.map((g, i) => {
          const c = colorAt(g.color, i)
          return (
            <button key={g.key} type="button" onClick={() => drill(g)} className="min-w-[150px] flex-1 rounded-xl border px-4 py-3 text-left hover:shadow-sm" style={{ borderColor: `${c}66`, background: `${c}14` }}>
              <div className="text-3xl font-bold" style={{ color: textOn(c) }}>{fmt(g.value, tile)}</div><div className="text-sm text-[var(--color-text)]">{g.name}</div>
            </button>
          )
        })}
      </div>
    )
  }
  if (tile.visual === 'gauge') {
    const pct = tile.measure === 'percent' ? (data.overall ?? 0) : data.total ? Math.round(((groups[0]?.count ?? 0) / data.total) * 100) : 0
    const v = Math.max(0, Math.min(100, pct))
    return (
      <div className="relative h-full min-h-[160px]">
        <ResponsiveContainer width="100%" height={170}>
          <PieChart><Pie data={[{ v }, { v: 100 - v }]} dataKey="v" startAngle={180} endAngle={0} cy="85%" innerRadius="60%" outerRadius="95%" stroke="none">
            <Cell fill="#2153f5" /><Cell fill="#e5e7eb" /></Pie></PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-x-0 bottom-3 text-center text-2xl font-bold">{v}%</div>
        {tile.measure !== 'percent' && groups[0] && <div className="text-center text-xs text-[var(--color-muted)]">{groups[0].name}: {groups[0].count} of {data.total}</div>}
      </div>
    )
  }
  if (tile.visual === 'table' || tile.visual === 'matrix') {
    const cols = tile.visual === 'matrix' ? splitKeys : []
    return (
      <div className="max-h-[340px] overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-[var(--color-surface)] text-left text-xs text-[var(--color-muted)]">
            <tr><th className="px-2 py-1.5">{tile.rows ? '' : ' '}</th>{cols.map((c) => <th key={c.key} className="px-2 py-1.5 text-right">{c.name}</th>)}<th className="px-2 py-1.5 text-right">{cols.length ? (tile.measure === 'percent' ? 'Share of all' : 'Total') : 'Value'}</th>{!cols.length && <th className="px-2 py-1.5 text-right">Parts</th>}</tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.key} className="cursor-pointer border-t border-[var(--color-border)] hover:bg-[var(--color-surface)]" onClick={() => drill(g)}>
                <td className="px-2 py-1.5">{g.name}</td>
                {cols.map((c) => <td key={c.key} className="px-2 py-1.5 text-right tabular-nums">{fmt(g.parts[c.key], tile)}</td>)}
                <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{fmt(g.value, tile)}</td>
                {!cols.length && <td className="px-2 py-1.5 text-right tabular-nums text-[var(--color-muted)]">{g.count}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }
  if (tile.visual === 'plannedActual') {
    const m = data.months ?? []
    if (!m.length) return <div className="flex h-full min-h-[120px] items-center justify-center text-sm text-[var(--color-muted)]">No planned or actual dates yet.</div>
    return (
      <ResponsiveContainer width="100%" height={260}>
        <ComposedChart data={m} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eef0f4" /><XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} allowDecimals={false} /><Tooltip contentStyle={TT} /><Legend itemSorter={null} wrapperStyle={{ fontSize: 12 }} />
          {tile.cumulative
            ? <><Line type="monotone" dataKey="plannedCum" name="Planned (running total)" stroke="#94a3b8" strokeWidth={2} strokeDasharray="5 4" /><Line type="monotone" dataKey="actualCum" name="Actual (running total)" stroke="#2153f5" strokeWidth={2.5} /></>
            : <><Bar dataKey="planned" name="Planned" fill="#cbd5e1" /><Bar dataKey="actual" name="Actual" fill="#2153f5" /></>}
        </ComposedChart>
      </ResponsiveContainer>
    )
  }

  // Charts with an axis: one row per group, one series per split value (or a single series).
  const series = splitKeys.length ? splitKeys.map((s, i) => ({ key: s.key, name: s.name, color: colorAt(s.color, i) })) : [{ key: '__v', name: 'Value', color: '#2153f5' }]
  const rows = groups.map((g) => ({ name: g.name, __v: g.value ?? 0, ...Object.fromEntries(Object.entries(g.parts).map(([k, v]) => [k, v ?? 0])) }))
  const click = (_: unknown, i: number) => drill(groups[i])
  const h = tile.visual === 'hbar' ? Math.max(220, groups.length * 28 + 60) : 280

  if (tile.visual === 'pie' || tile.visual === 'donut') {
    return (
      <ResponsiveContainer width="100%" height={260}>
        <PieChart>
          <Pie data={groups.map((g) => ({ name: g.name, value: g.value ?? 0 }))} dataKey="value" nameKey="name" innerRadius={tile.visual === 'donut' ? '55%' : 0} outerRadius="85%" onClick={click} label={{ fontSize: 11 }}>
            {groups.map((g, i) => <Cell key={g.key} fill={colorAt(g.color, i)} className="cursor-pointer" />)}
          </Pie>
          <Tooltip contentStyle={TT} /><Legend itemSorter={null} wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    )
  }
  if (tile.visual === 'funnel') {
    return (
      <ResponsiveContainer width="100%" height={260}>
        <FunnelChart><Tooltip contentStyle={TT} />
          <Funnel data={groups.map((g, i) => ({ name: g.name, value: g.value ?? 0, fill: colorAt(g.color, i) }))} dataKey="value" nameKey="name" onClick={click} isAnimationActive={false}>
            <LabelList position="right" fill="#334155" stroke="none" dataKey="name" fontSize={12} />
          </Funnel>
        </FunnelChart>
      </ResponsiveContainer>
    )
  }
  if (tile.visual === 'treemap') {
    return (
      <ResponsiveContainer width="100%" height={260}>
        <Treemap data={groups.map((g, i) => ({ name: `${g.name} (${fmt(g.value, tile)})`, size: Math.max(0, g.value ?? 0), fill: colorAt(g.color, i) }))} dataKey="size" nameKey="name" stroke="#fff" isAnimationActive={false}
          onClick={(n: any) => drill(groups.find((g) => n?.name?.startsWith(g.name)))} />
      </ResponsiveContainer>
    )
  }
  if (tile.visual === 'radar') {
    return (
      <ResponsiveContainer width="100%" height={280}>
        <RadarChart data={rows}><PolarGrid /><PolarAngleAxis dataKey="name" fontSize={11} /><PolarRadiusAxis fontSize={10} />
          {series.map((s) => <Radar key={s.key} dataKey={s.key} name={s.name} stroke={s.color} fill={s.color} fillOpacity={0.25} />)}
          <Tooltip contentStyle={TT} />{splitKeys.length > 0 && <Legend itemSorter={null} verticalAlign="top" wrapperStyle={{ fontSize: 12, paddingBottom: 6 }} />}
        </RadarChart>
      </ResponsiveContainer>
    )
  }
  if (tile.visual === 'line' || tile.visual === 'area') {
    const C = tile.visual === 'line' ? LineChart : AreaChart
    return (
      <ResponsiveContainer width="100%" height={h}>
        <C data={rows} margin={{ top: 8, right: 12, left: -12, bottom: 0 }} onClick={(e: any) => e?.activeTooltipIndex !== undefined && drill(groups[Number(e.activeTooltipIndex)])}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eef0f4" /><XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} /><Tooltip contentStyle={TT} />{splitKeys.length > 0 && <Legend itemSorter={null} verticalAlign="top" wrapperStyle={{ fontSize: 12, paddingBottom: 6 }} />}
          {series.map((s) => tile.visual === 'line'
            ? <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} />
            : <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} fill={s.color} fillOpacity={0.25} stackId={splitKeys.length ? 'a' : undefined} />)}
        </C>
      </ResponsiveContainer>
    )
  }
  // Bars: column, horizontal, stacked, 100% stacked, grouped.
  const horizontal = tile.visual === 'hbar'
  const stacked = tile.visual === 'stacked' || tile.visual === 'stacked100' || (horizontal && splitKeys.length > 0)
  return (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={rows} layout={horizontal ? 'vertical' : 'horizontal'} stackOffset={tile.visual === 'stacked100' ? 'expand' : undefined} margin={{ top: 8, right: 12, left: horizontal ? 8 : -12, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#eef0f4" />
        {horizontal ? <><XAxis type="number" fontSize={11} /><YAxis type="category" dataKey="name" width={Math.min(280, Math.max(90, Math.max(...rows.map((r) => String(r.name).length)) * 6.3))} fontSize={11} /></> : <><XAxis dataKey="name" fontSize={11} interval={0} angle={rows.length > 6 ? -25 : 0} textAnchor={rows.length > 6 ? 'end' : 'middle'} height={rows.length > 6 ? 60 : 30} /><YAxis fontSize={11} tickFormatter={tile.visual === 'stacked100' ? (v) => `${Math.round(v * 100)}%` : undefined} /></>}
        <Tooltip contentStyle={TT} />{splitKeys.length > 0 && <Legend itemSorter={null} verticalAlign="top" wrapperStyle={{ fontSize: 12, paddingBottom: 6 }} />}
        {series.map((s, si) => (
          <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} stackId={stacked ? 'a' : undefined} onClick={click} className="cursor-pointer">
            {!splitKeys.length && groups.map((g, i) => <Cell key={g.key} fill={g.color ?? (si === 0 ? '#2153f5' : s.color)} data-i={i} />)}
          </Bar>
        ))}
      </BarChart>
    </ResponsiveContainer>
  )
}
