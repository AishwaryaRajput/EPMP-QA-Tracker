/**
 * Status & tracking (activity level): the status headline, progress stages, RYG logic, dependencies on other
 * activities, the timeline template, the deviation approval chain, pop-ups and how outside roles see reviewers,
 * planning, and every other activity setting. Everything writes the activity's own settings (shared schema).
 */
import type { ReactNode } from 'react'
import type { ActivityDefinition, TechnicalCategory, TimelineOffset, TimelineTemplateEntry } from '../../domain'
import { Icon } from '../../components'
import { MILESTONE_SUBTYPES, SUBTYPE_LABEL, TECHNICAL_CATEGORIES, WELD_ONLY_SUBTYPES } from '../../domain/timelineCatalog'
import { useQAStore } from '../../store/qaStore'
import { SpecRows, SpecValue } from './SpecSettings'
import { inputCls, selectCls } from './styles'
import { Pill } from './ui'

import { ACTIVITY_ELSEWHERE, TRACKING_KEYS } from './studioKeys'

function Section({ title, hint, children, badge }: { title: string; hint?: string; children: ReactNode; badge?: ReactNode }) {
  return (
    <section className="epmp-card space-y-2 p-3">
      <div className="flex items-center gap-2"><h3 className="m-0 text-[12.5px] font-semibold">{title}</h3>{badge}</div>
      {hint && <p className="m-0 text-[11.5px] leading-snug text-[var(--color-muted)]">{hint}</p>}
      {children}
    </section>
  )
}

/** Which planned dates each technical category runs against: one line per milestone, start and end as "MRD − days". */
function TimelineTemplateEditor({ def, setDef }: { def: ActivityDefinition; setDef: (d: ActivityDefinition) => void }) {
  const milestones = useQAStore((s) => s.milestones)
  const template = def.timelineTemplate ?? []
  const set = (t: TimelineTemplateEntry[]) => setDef(t.length ? { ...def, timelineTemplate: t } : (() => { const o = { ...def }; delete o.timelineTemplate; return o })())
  const entry = (cat: TechnicalCategory) => template.find((t) => t.category === cat)
  const setOffsets = (cat: TechnicalCategory, offsets: TimelineOffset[]) => set(template.map((t) => (t.category === cat ? { ...t, offsets } : t)))
  return (
    <div className="space-y-2">
      {TECHNICAL_CATEGORIES.map((c) => {
        const e = entry(c.id)
        return (
          <div key={c.id} className={`rounded-lg border p-2 ${e ? 'border-[#b2ccff] bg-[#f8faff]' : 'border-[var(--color-border)] bg-white'}`}>
            <label className="flex items-center gap-2 text-[12px] font-semibold">
              <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={!!e} onChange={(ev) => set(ev.target.checked ? [...template, { category: c.id, offsets: [] }] : template.filter((t) => t.category !== c.id))} />
              {c.label}
            </label>
            {e && (
              <div className="mt-1.5 space-y-1">
                {e.offsets.map((o, i) => {
                  const subs = (MILESTONE_SUBTYPES[o.milestoneId] ?? []).filter((s) => c.id === 'Weld' || !WELD_ONLY_SUBTYPES.includes(s))
                  const put = (p: Partial<TimelineOffset>) => setOffsets(c.id, e.offsets.map((x, j) => (j === i ? { ...x, ...p } : x)))
                  return (
                    <div key={i} className="flex flex-wrap items-center gap-1 text-[11.5px]">
                      <select className={`${selectCls} w-20`} value={o.milestoneId} aria-label="Milestone" onChange={(ev) => put({ milestoneId: ev.target.value })}>{milestones.map((m) => <option key={m.id} value={m.id}>{m.id}</option>)}{!milestones.some((m) => m.id === o.milestoneId) && <option value={o.milestoneId}>{o.milestoneId}</option>}</select>
                      <select className={`${selectCls} w-40`} value={o.subType} aria-label="Planned date" onChange={(ev) => put({ subType: ev.target.value })}><option value="">The milestone date</option>{subs.map((s) => <option key={s} value={s}>{SUBTYPE_LABEL[s] ?? s}</option>)}{o.subType && !subs.includes(o.subType) && <option value={o.subType}>{o.subType}</option>}</select>
                      <span>starts</span><input type="number" min={0} className={`${inputCls} w-16`} value={o.minusDays} aria-label="Start, days before" onChange={(ev) => put({ minusDays: Number(ev.target.value) || 0 })} />
                      <span>days before, ends</span><input type="number" min={0} className={`${inputCls} w-16`} value={o.endMinusDays ?? 0} aria-label="End, days before" onChange={(ev) => { const v = Number(ev.target.value) || 0; const x: TimelineOffset = { ...o, endMinusDays: v }; if (!v) delete x.endMinusDays; setOffsets(c.id, e.offsets.map((y, j) => (j === i ? x : y))) }} />
                      <span>days before</span>
                      <button type="button" onClick={() => setOffsets(c.id, e.offsets.filter((_, j) => j !== i))} className="text-[#98a2b3] hover:text-[#b42318]" aria-label="Remove line"><Icon name="close" size={12} /></button>
                    </div>
                  )
                })}
                <button type="button" className="text-[11px] font-semibold text-[var(--color-accent)]" onClick={() => setOffsets(c.id, [...e.offsets, { milestoneId: milestones[0]?.id ?? 'PP', subType: '', minusDays: 30 }])}>+ A milestone</button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function TrackingPanel({ def, setDef }: { def: ActivityDefinition; setDef: (d: ActivityDefinition) => void }) {
  const activities = useQAStore((s) => s.activities)
  const c = { def }
  const put = (next: Record<string, unknown>) => setDef(next as unknown as ActivityDefinition)
  const asObj = def as unknown as Record<string, unknown>
  const set = (k: keyof ActivityDefinition, v: unknown) => { const o = { ...def } as Record<string, unknown>; if (v === undefined) delete o[k]; else o[k] = v; put(o) }
  const self = def.id
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-6xl gap-3 pb-6 lg:grid-cols-2">
        <Section title="Status headline" hint="The status shown at the top of the form, coloured red or green by its value (e.g. “Part inspection NG”).">
          <SpecRows schema="activity" keys={TRACKING_KEYS.headline} value={asObj} onChange={put} c={c} labels={{ headline: 'Headline' }} />
        </Section>
        <Section title="Progress stages" hint="The activity’s own work stages, shown as its progress (the first not done is the current one; “Closed” is added).">
          <SpecRows schema="activity" keys={TRACKING_KEYS.progress} value={asObj} onChange={put} c={c} labels={{ progressSteps: 'Stages, in order' }} />
        </Section>
        <Section title="RYG logic" hint="Every logic set here applies; the colour shown is the worst of them, with every reason listed. None set: a single-day activity, done the day the form closes.">
          <SpecValue kind={{ t: 'obj', schema: 'ryg' }} value={def.ryg ?? {}} c={c} label="RYG logic" onChange={(v) => set('ryg', v && Object.keys(v).length ? v : undefined)} />
        </Section>
        <Section title="Depends on other activities" hint="This activity starts once each one below has finished (plus the lag). A predecessor running late puts this one at risk.">
          <SpecValue kind={{ t: 'objs', schema: 'dependency' }} value={def.dependsOn ?? []} c={c} label="Depends on" onChange={(v) => set('dependsOn', Array.isArray(v) && v.length ? v : undefined)} />
          {(def.dependsOn ?? []).some((d) => d.activityId === self) && <div className="text-[11px] text-[#b42318]">An activity cannot depend on itself.</div>}
          {(def.dependsOn ?? []).some((d) => !activities.some((a) => a.id === d.activityId)) && <div className="text-[11px] text-[#b54708]">A predecessor is not in the Activity Library.</div>}
        </Section>
        <Section title="Timeline template" hint="Which planned date each part category is planned against, per milestone. Start and end are days before that date." badge={def.timelineTemplate?.length ? <Pill tone="accent">{def.timelineTemplate.length} categories</Pill> : undefined}>
          <TimelineTemplateEditor def={def} setDef={setDef} />
        </Section>
        <Section title="Deviation" hint="Who approves a deviation, in order, and the details of the Deviation pop-up. When a deviation is needed is set in the If–Then rules.">
          <SpecRows schema="activity" keys={TRACKING_KEYS.deviation} value={asObj} onChange={put} c={c} addable labels={{ deviationFlow: 'Approval chain (in order)', deviation: 'Deviation pop-up' }} />
        </Section>
        <Section title="Pop-ups and what others see" hint="The generic delay-reason pop-up, alerts on dates after MRD, how the Vendor sees MSIL reviewers, and the boxes on the form.">
          <SpecRows schema="activity" keys={TRACKING_KEYS.visibility} value={asObj} onChange={put} c={c} addable />
        </Section>
        <Section title="Planning" hint="The planned window, who plans the dates, and cascading delays to later steps.">
          <SpecRows schema="activity" keys={TRACKING_KEYS.planning} value={asObj} onChange={put} c={c} addable />
        </Section>
        <div className="lg:col-span-2">
          <Section title="Other activity settings" hint="Numbers rules can use, field-group review loops, fields drawn as one table, and the rest.">
            <SpecRows schema="activity" value={asObj} onChange={put} c={c} addable exclude={[...Object.values(TRACKING_KEYS).flat(), ...ACTIVITY_ELSEWHERE]} />
          </Section>
        </div>
      </div>
    </div>
  )
}
