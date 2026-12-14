/**
 * Client, Dec 14: the same eight part filters on every user input screen — Vendor code, Vendor name, Part number,
 * Part name, Part Category, Fuel Type, Dom/Export and Trial stage — all multi-selects (nothing ticked = all), with the
 * look of the Workspace filter bar. A screen hides the ones it already offers in its own way (e.g. its part picker).
 */
import { MultiSelect } from './intake/MultiSelect'
import { ALL_MARKETS, EMPTY_ATTR_SEL, MARKETS, PART_ATTR_FIELDS, hasAttrSel, isAllMarkets, matchMarket, matchPartAttrs, type PartAttrSel } from './partAttrFilters'
import { trialLabelOf } from './trialLabel'
import { useQAStore } from '../store/qaStore'

export type PartFilterKey = 'vendorCode' | 'vendorName' | 'partNo' | 'partName' | 'attrs' | 'market' | 'trial'

export interface PartFilterSel {
  vendorCode: string[]
  vendorName: string[]
  partNo: string[]
  partName: string[]
  /** Part Category / Fuel Type. */
  attrs: PartAttrSel
  /** Domestic / Export; both ticked = every part. */
  market: string[]
  /** Trial stage (milestone ids: PP, MPP, SOP …). */
  trial: string[]
}

export const EMPTY_PART_FILTER_SEL: PartFilterSel = { vendorCode: [], vendorName: [], partNo: [], partName: [], attrs: EMPTY_ATTR_SEL, market: ALL_MARKETS, trial: [] }

interface PartLike { partNo: string; partName: string; vendorCode: string; vendorName: string; attrs?: Record<string, string> }

/** The part-level filters in force (the trial is not one: it is matched on the activity row), except the skipped ones. */
export function partFiltersActive(s: PartFilterSel, skip: PartFilterKey[] = []): boolean {
  const on = (k: PartFilterKey) => !skip.includes(k)
  return (on('vendorCode') && s.vendorCode.length > 0) || (on('vendorName') && s.vendorName.length > 0) || (on('partNo') && s.partNo.length > 0)
    || (on('partName') && s.partName.length > 0) || (on('attrs') && hasAttrSel(s.attrs)) || (on('market') && !isAllMarkets(s.market))
}

/** How many filters are in force (for a "Clear" link). */
export function partFilterCount(s: PartFilterSel): number {
  return [s.vendorCode, s.vendorName, s.partNo, s.partName, s.trial].filter((v) => v.length > 0).length
    + Object.values(s.attrs).filter((v) => v.length > 0).length + (isAllMarkets(s.market) ? 0 : 1)
}

/** Does the part pass the part-level filters (all but the trial), except the skipped ones? */
export function matchPartFilters(p: PartLike, s: PartFilterSel, skip: PartFilterKey[] = []): boolean {
  const on = (k: PartFilterKey) => !skip.includes(k)
  if (on('vendorCode') && s.vendorCode.length && !s.vendorCode.includes(p.vendorCode)) return false
  if (on('vendorName') && s.vendorName.length && !s.vendorName.includes(p.vendorName)) return false
  if (on('partNo') && s.partNo.length && !s.partNo.includes(p.partNo)) return false
  if (on('partName') && s.partName.length && !s.partName.includes(p.partName)) return false
  if (on('attrs') && !matchPartAttrs(p, s.attrs)) return false
  if (on('market') && !matchMarket(p, s.market)) return false
  return true
}

/** Does an activity row of this trial pass the Trial stage filter? */
export const matchTrial = (milestoneId: string, s: PartFilterSel) => s.trial.length === 0 || s.trial.includes(milestoneId)

const uniq = <T,>(xs: T[]) => [...new Set(xs)]

export function PartFilterBar({ parts, value, onChange, hide = [], trials, fixedTrial, className = '' }: {
  /** The parts the options are taken from (the screen's parts in scope). */
  parts: PartLike[]
  value: PartFilterSel
  onChange: (next: PartFilterSel) => void
  /** Filters this screen offers in its own way. */
  hide?: PartFilterKey[]
  /** Trial stage options (milestone ids); default every trial. */
  trials?: string[]
  /** The screen is for one trial: shown as such, not as a filter. */
  fixedTrial?: string
  className?: string
}) {
  const milestones = useQAStore((s) => s.milestones)
  const show = (k: PartFilterKey) => !hide.includes(k)
  const byLabel = (a: { label?: string; value: string }, b: { label?: string; value: string }) => (a.label ?? a.value).localeCompare(b.label ?? b.value, undefined, { numeric: true })
  const vendorCodes = [...new Map(parts.filter((p) => p.vendorCode).map((p) => [p.vendorCode, p.vendorName])).entries()].map(([v, n]) => ({ value: v, label: `${v}: ${n}` })).sort(byLabel)
  const vendorNames = uniq(parts.map((p) => p.vendorName).filter(Boolean)).map((value) => ({ value })).sort(byLabel)
  const partNos = uniq(parts.map((p) => p.partNo)).map((no) => ({ value: no, label: `${no}: ${parts.find((p) => p.partNo === no)?.partName ?? ''}` })).sort(byLabel)
  const partNames = uniq(parts.map((p) => p.partName).filter(Boolean)).map((value) => ({ value })).sort(byLabel)
  const trialIds = trials ?? milestones.map((m) => m.id)
  const set = (patch: Partial<PartFilterSel>) => onChange({ ...value, ...patch })
  const count = partFilterCount({ ...value, ...(show('trial') && !fixedTrial ? {} : { trial: [] }) })
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`} data-testid="part-filter-bar">
      {show('vendorCode') && <MultiSelect label="Vendor code" options={vendorCodes} selected={value.vendorCode} onChange={(v) => set({ vendorCode: v })} />}
      {show('vendorName') && <MultiSelect label="Vendor name" options={vendorNames} selected={value.vendorName} onChange={(v) => set({ vendorName: v })} />}
      {show('partNo') && <MultiSelect label="Part number" options={partNos} selected={value.partNo} onChange={(v) => set({ partNo: v })} />}
      {show('partName') && <MultiSelect label="Part name" options={partNames} selected={value.partName} onChange={(v) => set({ partName: v })} />}
      {show('attrs') && PART_ATTR_FIELDS.map((f) => (
        <MultiSelect key={f.key} label={f.label} options={f.options.map((o) => ({ value: o }))} selected={value.attrs[f.key]}
          onChange={(v) => set({ attrs: { ...value.attrs, [f.key]: v } })} />
      ))}
      {show('market') && <MultiSelect label="Dom/Export" options={MARKETS.map((m) => ({ value: m }))} selected={value.market} onChange={(v) => set({ market: v })} />}
      {show('trial') && (fixedTrial
        ? <span className="inline-flex h-9 items-center rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-2.5 text-[12px] text-[#344054]" title="This screen is for one trial">Trial stage: <strong className="ml-1">{trialLabelOf(fixedTrial)}</strong></span>
        : <MultiSelect label="Trial stage" options={trialIds.map((id) => ({ value: id, label: trialLabelOf(id) }))} selected={value.trial} onChange={(v) => set({ trial: v })} />)}
      {count > 0 && (
        <button type="button" onClick={() => onChange({ ...EMPTY_PART_FILTER_SEL, trial: [] })} className="text-[12px] font-medium text-[var(--color-primary)] hover:underline" data-testid="part-filter-clear">
          Clear filters
        </button>
      )}
    </div>
  )
}
