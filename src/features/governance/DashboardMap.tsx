/**
 * Governance → Dashboards (Admin): every MSIL dashboard page and where its numbers come from. Read-only; the fields are
 * edited in the activity's Dashboard step, and nothing here changes a number.
 */
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card } from '../../components'
import { useQAStore } from '../../store/qaStore'
import { DASHBOARD_FEEDS, DASHBOARD_PAGES, KIND_LABEL } from '../../mock/dashboardSources'
import type { PageKind } from '../../mock/dashboardSources'

const KIND_SHORT: Record<PageKind, string> = { tracker: 'Tracker data', summary: 'Summary', sample: 'Sample data' }
const KIND_TONE: Record<PageKind, string> = { tracker: 'bg-[#dcfce7] text-[#166534]', summary: 'bg-[#e0e7ff] text-[#3730a3]', sample: 'bg-[#f3f4f6] text-[#4b5563]' }

export function DashboardMap() {
  const activities = useQAStore((s) => s.activities)
  const [show, setShow] = useState<'all' | PageKind>('all')
  const [search, setSearch] = useState('')
  const nameOf = (id: string) => activities.find((a) => a.id === id)?.name ?? id
  const rows = useMemo(
    () => DASHBOARD_PAGES.filter((p) => (show === 'all' || p.kind === show) && (!search || `${p.label} ${p.group}`.toLowerCase().includes(search.toLowerCase()))),
    [show, search]
  )
  const count = (k: PageKind) => DASHBOARD_PAGES.filter((p) => p.kind === k).length

  return (
    <div>
      <p className="mb-3 max-w-3xl text-[12px] text-[var(--color-muted)]">
        Every dashboard page MSIL has agreed, and where its numbers come from today. To change a dashboard, open it under <strong>Dashboards</strong> and
        click <strong>Edit</strong> (MSIL's: Admin changes them for everyone; anyone else saves their own copy). Anyone can also make their own there with <strong>+ New</strong>.
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search dashboards…" aria-label="Search dashboards"
          className="h-9 w-64 max-w-full rounded-lg border border-[var(--color-border)] bg-white px-3 text-xs text-[#344054]" />
        <div className="inline-flex rounded-lg bg-[#eef0f4] p-0.5" role="group" aria-label="Show">
          {([['all', `All ${DASHBOARD_PAGES.length}`], ['tracker', `Tracker data ${count('tracker')}`], ['summary', `Summary ${count('summary')}`], ['sample', `Sample data ${count('sample')}`]] as const).map(([id, l]) => (
            <button key={id} type="button" onClick={() => setShow(id)} aria-pressed={show === id}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${show === id ? 'bg-white text-[#101828] shadow-sm' : 'text-[#475467]'}`}>{l}</button>
          ))}
        </div>
      </div>
      <Card flush className="!overflow-visible">
        <div className="table-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface)] text-left text-[var(--color-muted)]">
                <th className="px-4 py-2.5 font-medium">Dashboard</th>
                <th className="px-3 py-2.5 font-medium">Group</th>
                <th className="px-3 py-2.5 font-medium">Numbers from</th>
                <th className="px-3 py-2.5 font-medium">Fields read</th>
                <th className="px-3 py-2.5 font-medium">Still sample / to confirm</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const acts = p.kind === 'tracker' ? [p.activity!] : p.kind === 'summary' ? p.activities! : []
                const live = acts.filter((id) => activities.some((a) => a.id === id))
                return (
                  <tr key={`${p.group}-${p.file}`} className="border-b border-[var(--color-border)] align-top last:border-0">
                    <td className="px-4 py-2">
                      <Link to={`/dashboards?page=${encodeURIComponent(p.file)}`} className="font-medium text-[var(--color-accent)] hover:underline">{p.label}</Link>
                      <span className="ml-1.5 text-xs text-[var(--color-muted)]">{p.code}</span>
                    </td>
                    <td className="px-3 py-2 text-[12px] text-[var(--color-muted)]">{p.group}</td>
                    <td className="px-3 py-2 text-[12px]">
                      <span title={KIND_LABEL[p.kind]} className={`rounded px-1.5 py-0.5 text-xs font-semibold ${KIND_TONE[p.kind]}`}>{KIND_SHORT[p.kind]}</span>
                      {acts.length > 0 && (() => {
                        const list = acts.map((id) => (
                          live.includes(id)
                            ? <div key={id}><Link to={`/builder/${id}`} className="text-[var(--color-accent)] hover:underline" title="Open in the Activity Builder">{nameOf(id)}</Link></div>
                            : <div key={id} className="text-[var(--color-muted)]">{id} (not configured)</div>
                        ))
                        return p.kind === 'summary'
                          ? <details className="mt-1"><summary className="cursor-pointer text-[var(--color-muted)]">{acts.length} activities</summary><div className="mt-1 space-y-0.5">{list}</div></details>
                          : <div className="mt-1 space-y-0.5">{list}</div>
                      })()}
                    </td>
                    <td className="px-3 py-2 text-[12px] text-[var(--color-muted)]">
                      {p.kind === 'tracker' ? `${DASHBOARD_FEEDS[p.activity!]?.length ?? 0} fields` : p.kind === 'summary' ? `${acts.length} activities` : '—'}
                    </td>
                    <td className="px-3 py-2 text-xs text-[#92400e]">
                      {p.kind === 'sample' ? <span className="text-[var(--color-muted)]">All of it: the page’s own sample data</span>
                        : p.notes.length ? <ul className="m-0 list-disc pl-4">{p.notes.map((n) => <li key={n}>{n}</li>)}</ul>
                        : p.kind === 'summary' ? 'Activities not in the tracker (DMU, SES NR, Sheet Metal, MIS-P, Lab, BCF, Colour, New Tier-2): sample'
                        : <span className="text-[var(--color-muted)]">—</span>}
                    </td>
                  </tr>
                )
              })}
              {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-[var(--color-muted)]">No dashboards match.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
