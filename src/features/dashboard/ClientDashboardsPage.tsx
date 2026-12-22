/**
 * Client, Dec 17: the Dashboards section is MSIL's dashboard set (public/client-dashboards, copied from their repo by
 * scripts/sync-client-dashboards.mjs) in their own menu — Summary, PP Trial, MPP, Pilot/SOP. A page opens beside the
 * menu without its own side menu and top bar (epmp-embed.css). Where the tracker has the page's activity configured,
 * the page shows the tracker's real data (window.EPMP_DASHBOARDS.realData); the others show their sample data.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CLIENT_DASHBOARD_MENU, type ClientDashboardPage } from '../../mock/clientDashboardMap'
import { realDataFor, liveActivityIds, pageNotes } from './realData'
import { useQAStore } from '../../store/qaStore'
import { usePersonaStore } from '../../store/personaStore'
import { useDashboards, blankDashboard } from '../mydash/data'
import { DashboardPanel } from '../mydash/DashboardPanel'
import { msilStarterDashboards } from '../../mock/dashboardStarters'

const ALL = CLIENT_DASHBOARD_MENU.flatMap((g) => g.pages)
const DEFAULT = ALL[0].file

declare global {
  interface Window { EPMP_DASHBOARDS?: { opened: (file: string) => void; realData?: (file: string, stage: string, parts: unknown[], get: unknown) => void } }
}

export function ClientDashboardsPage() {
  const [params, setParams] = useSearchParams()
  const file = ALL.some((p) => p.file === params.get('page')) ? params.get('page')! : DEFAULT
  const page = ALL.find((p) => p.file === file)!
  const [open, setOpen] = useState<Record<string, boolean>>(() => Object.fromEntries(CLIENT_DASHBOARD_MENU.map((g) => [g.group, g.pages.some((p) => p.file === file) || g.group === 'Summary Dashboards'])))
  // What the frame loads: set by the menu (and the address); a link inside a dashboard moves the menu only, so the page
  // is not loaded twice.
  const [frameFile, setFrameFile] = useState(file)
  const frameMoved = useRef<string | null>(null)
  useEffect(() => {
    if (frameMoved.current === file) { frameMoved.current = null; return }
    setFrameFile(file)
  }, [file])
  // The open page's group stays unfolded (also when it is opened from the address or a link inside a dashboard).
  useEffect(() => {
    const g = CLIENT_DASHBOARD_MENU.find((x) => x.pages.some((p) => p.file === file))?.group
    if (g) setOpen((o) => (o[g] ? o : { ...o, [g]: true }))
  }, [file])
  const frame = useRef<HTMLIFrameElement>(null)
  // Client, Dec 17: the dashboard menu folds away for more room (remembered in this browser).
  const [menuOpen, setMenuOpen] = useState<boolean>(() => { try { return window.localStorage.getItem('epmp.dashMenu') !== 'closed' } catch { return true } })
  const toggleMenu = () => setMenuOpen((o) => { try { window.localStorage.setItem('epmp.dashMenu', o ? 'closed' : 'open') } catch { /* ignore */ } return !o })
  const state = useQAStore()
  const live = useMemo(() => liveActivityIds(state), [state])
  const notes = useMemo(() => pageNotes(state, frameFile), [state, frameFile])

  // The page's hook (epmp-embed.js) finds this: which page is open (links between dashboards keep the menu in step),
  // and the tracker's real data for configured activities.
  useEffect(() => {
    window.EPMP_DASHBOARDS = {
      opened: (f) => { if (f && f !== file && ALL.some((p) => p.file === f)) { frameMoved.current = f; setParams({ page: f }, { replace: true }) } },
      realData: (f, stage, parts, get) => realDataFor(useQAStore.getState(), f, stage as 'base' | 'page', parts as Record<string, any>[], get as (n: string) => any)
    }
    return () => { delete window.EPMP_DASHBOARDS }
  }, [file, setParams])

  // Dashboard maker (client, Dec 22): MSIL's pages open as editable dashboards (their original one click away); users'
  // own dashboards and the ones shared with them are listed above.
  const persona = usePersonaStore((s) => s.currentPersona)
  const lists = useDashboards(persona)
  const saveDash = useQAStore((s) => s.saveMyDashboard)
  const starters = useMemo(() => msilStarterDashboards(new Set(state.activities.map((a) => a.id))), [state.activities])
  const dashId = params.get('dash')
  const wantOriginal = params.get('original') === '1'
  const pageDash = !dashId && !wantOriginal ? lists.msil.find((d) => d.basedOn === file) : undefined
  const openDash = dashId ? lists.all.find((d) => d.id === dashId) : pageDash
  const [newEdit, setNewEdit] = useState<string | null>(null)
  const openById = (id: string) => (id ? setParams({ dash: id }) : setParams({}))
  const createNew = () => { const d = blankDashboard(persona); saveDash(d); setNewEdit(d.id); setParams({ dash: d.id }) }
  const choose = (p: ClientDashboardPage) => setParams({ page: p.file })
  const src = `${import.meta.env.BASE_URL}client-dashboards/${frameFile}`
  const isLive = (p: ClientDashboardPage) => !p.activity || live.has(p.activity)

  return (
    <div className="flex h-[calc(100vh-96px)] min-h-[560px] gap-3" data-testid="client-dashboards">
      {!menuOpen && (
        <aside className="epmp-card flex w-[44px] shrink-0 flex-col items-center gap-2 p-1.5 pt-2" aria-label="Dashboards">
          <button type="button" onClick={toggleMenu} title="Show the dashboard list" aria-label="Show the dashboard list" aria-expanded={false} data-testid="dash-menu-toggle"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--color-border)] text-[var(--color-primary)] hover:bg-[var(--color-surface)]">»</button>
          <span className="mt-1 text-[11px] font-bold text-[var(--color-primary)] [writing-mode:vertical-rl]" title={page.label}>{page.code} · {page.label}</span>
        </aside>
      )}
      {menuOpen && <aside className="epmp-card flex w-[260px] shrink-0 flex-col overflow-y-auto p-2" aria-label="Dashboards">
        <div className="flex items-center justify-between px-2 pb-1 pt-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">Dashboards</p>
          <button type="button" onClick={toggleMenu} title="Hide the dashboard list" aria-label="Hide the dashboard list" aria-expanded data-testid="dash-menu-toggle"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--color-border)] text-[var(--color-primary)] hover:bg-[var(--color-surface)]">«</button>
        </div>
        <div className="mb-2 rounded-lg bg-[var(--color-surface)] p-1.5" data-my-dashboards>
          <div className="flex items-center justify-between px-1.5 py-1">
            <span className="text-[13px] font-semibold text-[var(--color-text)]">My dashboards</span>
            <button type="button" onClick={createNew} className="rounded-md bg-[var(--color-primary)] px-2 py-0.5 text-xs font-medium text-white" data-new-dashboard>+ New</button>
          </div>
          {lists.mine.map((d) => (
            <button key={d.id} type="button" onClick={() => openById(d.id)} aria-current={openDash?.id === d.id ? 'page' : undefined}
              className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] ${openDash?.id === d.id ? 'bg-[var(--color-primary)] font-semibold text-white' : 'text-[var(--color-text)] hover:bg-white'}`}>
              <span className="min-w-0 flex-1 truncate">{d.name}</span>{d.shared && <span className="text-[10px] opacity-70">shared</span>}
            </button>
          ))}
          {!lists.mine.length && <p className="px-2 py-1 text-[11.5px] text-[var(--color-muted)]">Make a dashboard for your own reference: + New, or open any dashboard and Duplicate it.</p>}
          {lists.shared.length > 0 && <p className="px-2 pt-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">Shared by others</p>}
          {lists.shared.map((d) => (
            <button key={d.id} type="button" onClick={() => openById(d.id)} aria-current={openDash?.id === d.id ? 'page' : undefined}
              className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] ${openDash?.id === d.id ? 'bg-[var(--color-primary)] font-semibold text-white' : 'text-[var(--color-text)] hover:bg-white'}`}>
              <span className="min-w-0 flex-1 truncate">{d.name}</span><span className="text-[10px] opacity-70">{d.owner}</span>
            </button>
          ))}
        </div>
        {CLIENT_DASHBOARD_MENU.map((g) => (
          <div key={g.group} className="mb-1">
            <button type="button" onClick={() => setOpen((o) => ({ ...o, [g.group]: !o[g.group] }))} aria-expanded={!!open[g.group]}
              className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[13px] font-semibold text-[var(--color-text)] hover:bg-[var(--color-surface)]">
              {g.group}<span className="text-[var(--color-muted)]">{open[g.group] ? '▾' : '▸'}</span>
            </button>
            {open[g.group] && g.pages.map((p) => (
              <button key={p.file} type="button" onClick={() => choose(p)} aria-current={p.file === file && !dashId ? 'page' : undefined}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] ${p.file === file && !dashId ? 'bg-[var(--color-primary)] font-semibold text-white' : 'text-[var(--color-text)] hover:bg-[var(--color-surface)]'}`}>
                <span className={`w-9 shrink-0 text-[10.5px] font-bold ${p.file === file && !dashId ? 'text-white/80' : 'text-[var(--color-muted)]'}`}>{p.code}</span>
                <span className="min-w-0 flex-1">{p.label}</span>
                {p.activity && <span title={isLive(p) ? 'Shows this tracker\'s data' : 'Sample data until the activity is configured'} className={`h-2 w-2 shrink-0 rounded-full ${isLive(p) ? 'bg-emerald-500' : 'bg-slate-300'}`} />}
              </button>
            ))}
          </div>
        ))}
        <p className="mt-auto px-2 pb-12 pt-2 text-[11px] leading-4 text-[var(--color-muted)]"><span className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500" />this tracker's data · others: sample data until their activity is configured</p>
      </aside>}
      {openDash ? (
        <section className="epmp-card flex min-w-0 flex-1 flex-col overflow-hidden p-0" data-testid="dash-maker">
          <DashboardPanel dash={openDash} persona={persona} isStarter={openDash.owner === 'MSIL'} starter={starters.find((d) => d.id === openDash.id)}
            onOpen={openById} startEditing={newEdit === openDash.id}
            onOriginal={openDash.basedOn ? () => setParams({ page: openDash.basedOn!, original: '1' }) : undefined} />
        </section>
      ) : (
      <section className="epmp-card flex min-w-0 flex-1 flex-col overflow-hidden p-0">
        {wantOriginal && lists.msil.some((d) => d.basedOn === file) && (
          <p className="shrink-0 border-b border-[var(--color-border)] bg-[#eef2ff] px-3 py-1.5 text-[12px] text-[#1e3a8a]">
            MSIL's original page, as agreed. <button type="button" className="font-semibold underline" onClick={() => setParams({ page: file })}>Back to the editable dashboard</button>
          </p>
        )}
        {notes.length > 0 && (
          <p className="shrink-0 border-b border-[var(--color-border)] bg-amber-50 px-3 py-1.5 text-[11.5px] leading-4 text-amber-900" data-testid="dash-notes">
            <b className="mr-1">This tracker's data.</b>{notes.join(' · ')}
          </p>
        )}
        <iframe ref={frame} key={frameFile} src={src} title={page.label} className="min-h-0 w-full flex-1 border-0" data-testid="client-dashboard-frame" />
      </section>
      )}
    </div>
  )
}
