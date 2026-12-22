/**
 * Dashboard step: which MSIL dashboard page(s) this activity feeds, and exactly which fields each number comes from.
 * The MSIL pages part is read-only: it shows today's mapping (src/mock/dashboardSources.ts) in plain words; nothing here changes a number.
 */
import { Link } from 'react-router-dom'
import type { BuilderDraft } from '../../../domain'
import { DASHBOARD_FEEDS, KIND_LABEL, pagesForActivity } from '../../../mock/dashboardSources'
import { DashboardTiles } from './DashboardTiles'
import { CLIENT_DASHBOARD_BY_ACTIVITY } from '../../../mock/clientDashboardMap'

interface Props {
  draft: BuilderDraft
  onChange: (u: Partial<BuilderDraft>) => void
}

export function DashboardStep({ draft, onChange }: Props) {
  const id = draft.sourceId ?? ''
  const pages = pagesForActivity(id)
  const feeds = DASHBOARD_FEEDS[id] ?? []
  const label = (key: string, column?: string) => {
    const f = draft.fields.find((x) => x.key === key)
    const c = column ? f?.columns?.find((x) => x.key === column) : undefined
    return { field: f?.label ?? key, column: column ? c?.label ?? column : undefined, missing: !f || (!!column && !c) }
  }
  const tracker = pages.filter((p) => p.kind === 'tracker')
  const summary = pages.filter((p) => p.kind === 'summary')

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h2 className="m-0 text-lg font-semibold text-[var(--color-text)]">Dashboard</h2>
        <p className="mt-1 text-xs text-[var(--color-muted)]">
          Design this activity’s own dashboard: add tiles, choose what each one counts, which field it groups by and how it looks.
          Each tile previews straight away on the tracker’s data; your changes go live when you Publish. Below it, you can see how MSIL’s own
          dashboard pages read the same fields.
        </p>
      </div>

      <DashboardTiles draft={draft} onChange={onChange} />

      <details className="rounded-lg border border-[var(--color-border)] bg-white" open={pages.length > 0 && !draft.sourceId}>
        <summary className="cursor-pointer px-4 py-2.5 text-sm font-semibold">
          MSIL dashboard pages that read this activity <span className="font-normal text-[var(--color-muted)]">({pages.length})</span>
        </summary>
        <div className="space-y-4 border-t border-[var(--color-border)] p-4">
      {pages.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-8 text-center text-xs text-[var(--color-muted)]">
          {CLIENT_DASHBOARD_BY_ACTIVITY[id]
            ? <>This activity is shown on an MSIL page that is filled from another activity’s fields, so the page keeps its own sample numbers for this one.</>
            : <>This activity does not feed an MSIL dashboard page yet. Its numbers appear in the activity’s own dashboard (Dashboards menu).</>}
        </p>
      ) : (
        <>
          <section className="rounded-lg border border-[var(--color-border)]">
            <header className="border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-semibold">Pages it appears on</header>
            <ul className="m-0 list-none divide-y divide-[var(--color-border)] p-0">
              {[...tracker, ...summary].map((p) => (
                <li key={p.file} className="px-4 py-2.5 text-sm">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <Link to={`/dashboards?page=${encodeURIComponent(p.file)}`} className="font-semibold text-[var(--color-accent)] hover:underline">{p.label}</Link>
                    <span className="text-xs text-[var(--color-muted)]">{p.group}</span>
                  </div>
                  <div className="text-xs text-[var(--color-muted)]">{KIND_LABEL[p.kind]}</div>
                  {p.notes.length > 0 && (
                    <ul className="mt-1 list-disc pl-5 text-xs text-[#92400e]">
                      {p.notes.map((n) => <li key={n}>{n}</li>)}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </section>

          {feeds.length > 0 && (
            <section className="rounded-lg border border-[var(--color-border)]">
              <header className="border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm font-semibold">
                Fields the dashboard reads <span className="font-normal text-[var(--color-muted)]">({feeds.length})</span>
              </header>
              <table className="w-full border-collapse text-[12px]">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-[var(--color-muted)]">
                    <th className="px-4 py-1.5 font-semibold">Field</th>
                    <th className="px-2 py-1.5 font-semibold">Column</th>
                    <th className="px-4 py-1.5 font-semibold">Used for</th>
                  </tr>
                </thead>
                <tbody>
                  {feeds.map((f, i) => {
                    const l = label(f.field, f.column)
                    return (
                      <tr key={`${f.field}-${f.column ?? ''}-${i}`} className="border-t border-[var(--color-border)] align-top">
                        <td className="px-4 py-1.5 font-medium">
                          {l.field}
                          {l.missing && <span className="ml-1 rounded bg-[#fef3c7] px-1 text-xs text-[#92400e]" title="This field or column was removed from the form; the dashboard can no longer read it.">removed</span>}
                        </td>
                        <td className="px-2 py-1.5 text-[var(--color-muted)]">{l.column ?? '—'}</td>
                        <td className="px-4 py-1.5 text-[var(--color-muted)]">{f.use}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </section>
          )}
          <p className="text-xs text-[var(--color-muted)]">
            MSIL’s own pages are fixed to the fields above: keep these fields (and their options) as they are, or those numbers change.
            Your own tiles above are free: they use any field you choose.
          </p>
        </>
      )}
        </div>
      </details>
    </div>
  )
}
