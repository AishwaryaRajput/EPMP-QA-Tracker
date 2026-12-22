/**
 * Activity Builder: "Used by" on every field and column, and a plain "Not on the form" note on the ones nobody types
 * (client, Dec 22): nothing works unseen — each row says what reads it, and why a working value is not on the form.
 */
import { createContext, useContext, useMemo, useState } from 'react'
import type { ActivityDefinition, FieldDefinition } from '../../../domain'
import { columnUsages, dashboardUsages, fieldUsages, hiddenWhy, type Usage } from '../usedBy'
import { useQAStore } from '../../../store/qaStore'
import { msilStarterDashboards } from '../../../mock/dashboardStarters'
import { CLIENT_DASHBOARD_MENU } from '../../../mock/clientDashboardMap'
import { PAGE_BUILDERS } from '../../../mock/clientDashboardBuilders'
import { DASHBOARD_FEEDS } from '../../../mock/dashboardSources'

/** MSIL's pages with the text of their counting code (to find the fields they read). */
const PAGES = CLIENT_DASHBOARD_MENU.flatMap((g) => g.pages).map((p) => ({ name: p.label, activity: p.activity, code: PAGE_BUILDERS[p.file]?.toString() }))
/** Every dashboard a field can feed: MSIL's (with saved changes) and the users' own. */
function useAllDashboards() {
  const stored = useQAStore((s) => s.myDashboards) ?? []
  const activities = useQAStore((s) => s.activities)
  return useMemo(() => {
    const starters = msilStarterDashboards(new Set(activities.map((a) => a.id)))
    const byId = new Map(stored.map((d) => [d.id, d]))
    return [...starters.map((d) => byId.get(d.id) ?? d), ...stored.filter((d) => !starters.some((s) => s.id === d.id))].map((d) => ({ name: d.name, activityIds: d.activityIds, json: { tiles: d.tiles, tabs: d.tabs, columns: d.columns, dates: d.dates } }))
  }, [stored, activities])
}

/** The activity being built (for what reads a field). */
export const DraftContext = createContext<(Pick<ActivityDefinition, 'fields'> & Partial<ActivityDefinition>) | null>(null)

function List({ uses, testId }: { uses: Usage[]; testId: string }) {
  const [open, setOpen] = useState(false)
  if (!uses.length) return <span className="text-[var(--color-muted)]">Used by: nothing (no rule, calculation, setting or dashboard reads it)</span>
  const first = uses[0]
  return (
    <span data-used-by={testId}>
      <button type="button" onClick={(e) => { e.stopPropagation(); setOpen((o) => !o) }} className="text-left text-[var(--color-accent)] hover:underline" aria-expanded={open}>
        Used by {uses.length} place{uses.length === 1 ? '' : 's'}{!open && <span className="text-[var(--color-muted)]"> — {first.where} ({first.setting}){uses.length > 1 ? ' …' : ''}</span>}
      </button>
      {open && <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[var(--color-text)]">{uses.map((u, i) => <li key={i}>{u.where} → <span className="text-[var(--color-muted)]">{u.setting}</span></li>)}</ul>}
    </span>
  )
}

export function FieldUsedBy({ field }: { field: FieldDefinition }) {
  const draft = useContext(DraftContext)
  const dashes = useAllDashboards()
  const actId = (draft as { sourceId?: string | null } | null)?.sourceId || draft?.id || ''
  const uses = useMemo(() => (draft ? [...fieldUsages(draft, field.key), ...dashboardUsages(actId, field.key, dashes, PAGES, DASHBOARD_FEEDS[actId])] : []), [draft, field.key, dashes, actId])
  if (!draft) return null
  return (
    <div className="mt-1 space-y-0.5 text-xs" onClick={(e) => e.stopPropagation()}>
      {field.hiddenFromForm && (
        <div className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-900" data-hidden-note>
          <b>Not on the form.</b> {(() => { const t = hiddenWhy(field, uses).replace(/^Not shown on the form: /, ''); return t.charAt(0).toUpperCase() + t.slice(1) })()}
        </div>
      )}
      {(uses.length > 0 || field.hiddenFromForm) && <List uses={uses} testId={field.key} />}
    </div>
  )
}

export function ColumnUsedBy({ table, col }: { table: string; col: string }) {
  const draft = useContext(DraftContext)
  const actId = (draft as { sourceId?: string | null } | null)?.sourceId || draft?.id || ''
  const uses = useMemo(() => (draft ? [...columnUsages(draft, table, col), ...dashboardUsages(actId, table, [], [], DASHBOARD_FEEDS[actId], col)] : []), [draft, table, col, actId])
  if (!draft || !uses.length) return null
  return <div className="mt-0.5 text-xs"><List uses={uses} testId={`${table}.${col}`} /></div>
}
