/**
 * Activity Builder → Fields → "+ Add rounds": sets up an activity that runs in rounds from a proven pattern (one round
 * defined once, repeating by itself: round 2, 3 … n until it is closed). The Admin picks the pattern, names its parts
 * and answers a few questions; the pattern brings its fields and the activity settings that run the rounds (flow,
 * send-back, approval, progress stages, RYG, deviation), and optionally its dashboards. Everything stays editable.
 */
import { useState } from 'react'
import type { BuilderDraft } from '../../../domain'
import { useQAStore } from '../../../store/qaStore'
import { usePersonaStore } from '../../../store/personaStore'
import { Button } from '../../../components'
import { patchIfEmpty } from '../../../engine/blocks'
import {
  CYCLES_PATTERN, INSPECTION_PATTERN, patternDashboards, patternWords, roundPattern,
  type InspectionRoundsOptions, type RoundPattern, type RoundPatternId, type VerificationCyclesOptions
} from '../../../mock/roundPatterns'

const box = 'border border-[var(--color-border)] rounded px-2 py-1 text-xs bg-white text-[var(--color-text)] w-full'

/** What a setting is called, for the note after adding. */
const SETTING_NAMES: Record<string, string> = {
  flow: 'the approval flow', sendBackWhen: 'when the form goes back to the vendor', approveWhen: 'when Approve appears', approveHint: 'the approve hint',
  approveLabel: 'the approve button name', progressSteps: 'the progress stages', deviation: 'the deviation check', deviationFlow: 'the deviation approval chain',
  outsideView: 'how the vendor sees reviewers', headline: 'the status at the top', ryg: 'the RYG logic', followVendorPlan: 'planned dates from the vendor’s plan',
  delayPopup: 'the delay pop-up', allowNotApplicable: 'Not applicable', canReferenceOtherActivities: 'NG and exceptions from other activities',
  lockWhen: 'when the form locks', showSectionTitles: 'section titles'
}

function Flow({ p }: { p: RoundPattern<unknown> }) {
  return (
    <div className="mt-2 rounded bg-[var(--color-surface)] px-2 py-2" data-round-flow>
      <div className="flex flex-wrap items-center gap-1">
        {p.steps.map((s, i) => (
          <span key={s} className="flex items-center gap-1">
            {i > 0 && <span className="text-[var(--color-muted)]" aria-hidden="true">→</span>}
            <span className="rounded-full border border-[var(--color-border)] bg-white px-2 py-0.5 text-[11px] text-[var(--color-text)]">{s}</span>
          </span>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-[var(--color-accent)]"><span aria-hidden="true">↻ </span>{p.repeat}</p>
    </div>
  )
}

export function RoundsPanel({ draft, onChange, onClose, onInserted }: {
  draft: BuilderDraft
  onChange: (u: Partial<BuilderDraft>) => void
  onClose: () => void
  onInserted: (message: string, firstKey?: string) => void
}) {
  const { saveMyDashboard } = useQAStore()
  const { currentPersona } = usePersonaStore()
  const [pick, setPick] = useState<RoundPatternId>('inspection')
  const [insp, setInsp] = useState<InspectionRoundsOptions>(INSPECTION_PATTERN.defaults)
  const [cats, setCats] = useState(INSPECTION_PATTERN.defaults.categories.join(', '))
  const [cyc, setCyc] = useState<VerificationCyclesOptions>(CYCLES_PATTERN.defaults)
  const [withDash, setWithDash] = useState(true)
  const [error, setError] = useState('')
  // The published activity this draft becomes (absent for a brand-new one until it is published).
  const activityId = draft.sourceId

  function add() {
    setError('')
    try {
      let o: InspectionRoundsOptions | VerificationCyclesOptions
      if (pick === 'inspection') {
        const categories = cats.split(',').map((x) => x.trim()).filter(Boolean)
        const names = [insp.firstLabel, insp.pointsLabel, insp.recheckLabel, insp.headlineLabel].map((x) => x.trim())
        if (names.some((x) => !x)) return setError('Give every part a name.')
        if (new Set(names.slice(0, 3).map((x) => x.toLowerCase())).size < 3) return setError('The first check, the points table and the re-check need different names.')
        if (!categories.length) return setError('Give at least one NG category.')
        o = { ...insp, firstLabel: names[0], pointsLabel: names[1], recheckLabel: names[2], headlineLabel: names[3], categories }
      } else {
        const checkName = cyc.checkName.trim()
        if (!checkName) return setError('Give the check a name.')
        o = { checkName }
      }
      const r = pick === 'inspection' ? roundPattern('inspection', draft.fields, o as InspectionRoundsOptions) : roundPattern('cycles', draft.fields, o as VerificationCyclesOptions)
      // On an activity with no fields yet the pattern sets the activity up as its source is (flow, approvals, RYG …);
      // on one that has fields, only what is not set yet, so nothing the Admin already chose is overwritten.
      const { patch, kept } = draft.fields.length === 0 ? { patch: r.patch, kept: [] as string[] } : patchIfEmpty(draft, r.patch)
      onChange({ fields: [...draft.fields, ...r.fields], ...patch })
      let dashNote = ''
      if (withDash) {
        if (activityId) {
          const dashes = patternDashboards(pick, activityId, draft.name, r.map, currentPersona, patternWords(pick, o))
          dashes.forEach(saveMyDashboard)
          dashNote = ` Added ${dashes.length} dashboard${dashes.length === 1 ? '' : 's'} for it under Dashboards → My dashboards (shared).`
        } else {
          dashNote = ' Dashboards: publish the activity first, then add them under Dashboards → My dashboards.'
        }
      }
      const shown = r.fields.filter((f) => !f.hiddenFromForm).length
      const set = Object.keys(patch).map((k) => SETTING_NAMES[k]).filter(Boolean)
      onInserted(
        `Added ${pick === 'inspection' ? INSPECTION_PATTERN.title : CYCLES_PATTERN.title}: ${r.fields.length} fields (${shown} on the form, ${r.fields.length - shown} working values the system fills).` +
          (set.length ? ` Also set: ${set.join(', ')}.` : '') +
          (kept.length ? ` Kept what this activity already had for ${kept.map((k) => SETTING_NAMES[k] ?? k).join(', ')}.` : '') +
          dashNote,
        r.fields[0]?.key
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The rounds could not be added.')
    }
  }

  const card = (id: RoundPatternId, p: RoundPattern<unknown>, body: React.ReactNode) => (
    <div className={`rounded border bg-white p-3 ${pick === id ? 'border-[var(--color-accent)] ring-1 ring-[var(--color-accent)]' : 'border-[var(--color-border)]'}`} data-round-pattern={id}>
      <label className="flex cursor-pointer items-start gap-2">
        <input type="radio" name="round-pattern" checked={pick === id} onChange={() => setPick(id)} className="mt-0.5" aria-label={p.title} />
        <span>
          <span className="block text-sm font-semibold text-[var(--color-text)]">{p.title}</span>
          <span className="block text-[11px] text-[var(--color-muted)]">Works exactly like <b>{p.like}</b>: the same screens, rounds, approvals and dashboards.</span>
        </span>
      </label>
      <Flow p={p} />
      {pick === id && <div className="mt-2">{body}</div>}
    </div>
  )

  return (
    <div className="mb-2 rounded-lg border border-[var(--color-accent)] bg-[var(--color-surface)] p-3 text-xs" data-rounds-panel>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-sm font-semibold text-[var(--color-text)]">Add rounds</span>
        <button type="button" onClick={onClose} className="text-[var(--color-muted)] hover:underline">Close</button>
      </div>
      <p className="mb-2 text-[var(--color-muted)]">
        For an activity that runs in rounds. Pick how one round works and name its parts: you set up <b>one round</b>, and it
        repeats by itself (round 2, 3 … n) until the activity is closed. On a new activity it also sets the flow, approvals,
        progress stages and RYG as in the activity it copies; on one that already has fields, only what is not set yet.
        Everything added appears in the fields list below and stays editable.
      </p>
      <div className="grid gap-2 lg:grid-cols-2">
        {card('inspection', INSPECTION_PATTERN as RoundPattern<unknown>, (
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5"><span className="block text-[var(--color-muted)]">First check (one row)</span>
              <input className={box} value={insp.firstLabel} onChange={(e) => setInsp({ ...insp, firstLabel: e.target.value })} aria-label="First check name" /></label>
            <label className="space-y-0.5"><span className="block text-[var(--color-muted)]">NG points table (grouped by round)</span>
              <input className={box} value={insp.pointsLabel} onChange={(e) => setInsp({ ...insp, pointsLabel: e.target.value })} aria-label="NG points table name" /></label>
            <label className="space-y-0.5"><span className="block text-[var(--color-muted)]">Re-check that closes each round</span>
              <input className={box} value={insp.recheckLabel} onChange={(e) => setInsp({ ...insp, recheckLabel: e.target.value })} aria-label="Re-check name" /></label>
            <label className="space-y-0.5"><span className="block text-[var(--color-muted)]">Status shown at the top of the form</span>
              <input className={box} value={insp.headlineLabel} onChange={(e) => setInsp({ ...insp, headlineLabel: e.target.value })} aria-label="Status name" /></label>
            <label className="col-span-2 space-y-0.5"><span className="block text-[var(--color-muted)]">NG categories (comma separated)</span>
              <input className={box} value={cats} onChange={(e) => setCats(e.target.value)} aria-label="Round NG categories" /></label>
            <label className="space-y-0.5"><span className="block text-[var(--color-muted)]">Who raises NG points</span>
              <select className={box} value={insp.raisedBy} onChange={(e) => setInsp({ ...insp, raisedBy: e.target.value as InspectionRoundsOptions['raisedBy'] })} aria-label="Who raises NG points in rounds">
                <option value="Both">Vendor and PIC</option><option value="PIC">PIC only</option><option value="Vendor">Vendor only</option>
              </select></label>
            <label className="flex items-center gap-2 pt-4"><input type="checkbox" checked={insp.deviation} onChange={(e) => setInsp({ ...insp, deviation: e.target.checked })} />
              <span>Ask for a deviation (E-Doc) when a correction date is after the MRD</span></label>
          </div>
        ))}
        {card('cycles', CYCLES_PATTERN as RoundPattern<unknown>, (
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-0.5"><span className="block text-[var(--color-muted)]">Name of the check</span>
              <input className={box} value={cyc.checkName} onChange={(e) => setCyc({ checkName: e.target.value })} aria-label="Check name" /></label>
            <p className="self-end text-[11px] text-[var(--color-muted)]">
              Used everywhere the check is named: “Vendor {cyc.checkName || '…'}”, “MSIL {cyc.checkName || '…'}”, “Re-{cyc.checkName || '…'}”, the cards’ titles and the status at the top.
            </p>
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={withDash} onChange={(e) => setWithDash(e.target.checked)} />
          <span>Also add its dashboards (the same tiles as {pick === 'inspection' ? INSPECTION_PATTERN.like : CYCLES_PATTERN.like}’s)</span>
        </label>
        <Button size="sm" onClick={add}>Add {pick === 'inspection' ? INSPECTION_PATTERN.title.toLowerCase() : CYCLES_PATTERN.title.toLowerCase()}</Button>
        {error && <span className="text-destructive" role="alert">{error}</span>}
      </div>
    </div>
  )
}
