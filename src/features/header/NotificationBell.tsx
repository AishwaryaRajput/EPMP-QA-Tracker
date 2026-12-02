import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQAStore } from '../../store/qaStore'
import { useWorkParts } from '../../hooks/useWorkParts'
import { usePersonaStore } from '../../store/personaStore'
import { getReleaseState } from '../../engine'
import { fmtDate, partInScope } from '../scope'
import { useExceptionData } from '../exceptions/useExceptionData'
import { ACK_SLA_DAYS, PLAN_SLA_DAYS, RELEASE_SLA_DAYS, usePlanningSla } from '../vendorplanning/planningSla'

interface Note {
  /** A stored notification (AppNotification): opening it marks it read for this role. */
  id?: string
  key: string
  tag: string
  title: string
  sub: string
  to: string
}

const TAG_STYLE: Record<string, string> = {
  Deviation: 'bg-amber-100 text-amber-800',
  Action: 'bg-indigo-100 text-indigo-800',
  Delay: 'bg-red-100 text-red-800',
  Release: 'bg-blue-100 text-blue-800',
  Planning: 'bg-cyan-100 text-cyan-800',
  Timeline: 'bg-red-100 text-red-800',
  Update: 'bg-emerald-100 text-emerald-800'
}

/**
 * Bell in the header: what needs the current role right now (deviation decisions, actions, delay reasons and the
 * release handshake). It is a live in-app list, not a push or email notification.
 */
export function NotificationBell() {
  const { partReleases, partAcks, entries, notifications, activities, readNotification } = useQAStore()
  const parts = useWorkParts()
  const { currentPersona } = usePersonaStore()
  const { attention } = useExceptionData()
  const slaRows = usePlanningSla()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [])

  const notes = useMemo<Note[]>(() => {
    const out: Note[] = []
    const live = parts.filter((p) => !p.supersededBy && partInScope(p, currentPersona))
    const states = live.map((p) => getReleaseState(p.partNo, partReleases, partAcks))
    if (currentPersona === 'Vendor') {
      const n = states.filter((s) => s === 'Released').length
      if (n) out.push({ key: 'rel-v', tag: 'Release', title: `${n} part${n === 1 ? '' : 's'} released to you`, sub: 'Acknowledge or return them', to: '/mywork' })
    } else if (currentPersona === 'PIC' || currentPersona === 'SIC' || currentPersona === 'DPM') {
      const n = states.filter((s) => s === 'Returned').length
      if (n) out.push({ key: 'rel-p', tag: 'Release', title: `${n} part${n === 1 ? '' : 's'} returned by the vendor`, sub: 'Fix the details and release again', to: '/mywork' })
    }
    // Timelines: release within 7 d, acknowledgement within 3 d, vendor planned dates within ack + 15 d.
    {
      const mine = new Set(live.map((p) => p.partNo))
      const s = slaRows.filter((x) => mine.has(x.part.partNo))
      const n = (f: (x: (typeof s)[number]) => boolean) => s.filter(f).length
      const plural = (k: number) => `${k} part${k === 1 ? '' : 's'}`
      if (currentPersona === 'Vendor') {
        const ack = n((x) => x.ackOverdue), late = n((x) => x.planExceeded), soon = n((x) => x.planPending && !x.planExceeded && (x.planDaysLeft ?? 99) <= 5)
        if (ack) out.push({ key: 'tl-ack-v', tag: 'Timeline', title: `${plural(ack)} not acknowledged within ${ACK_SLA_DAYS} days`, sub: 'Acknowledge or return them in Part Allocation', to: '/mywork?view=actions' })
        if (late) out.push({ key: 'tl-plan-v', tag: 'Timeline', title: `Planned dates overdue for ${plural(late)}`, sub: `Due within ${PLAN_SLA_DAYS} days of acknowledgement`, to: '/vendor-planning' })
        if (soon) out.push({ key: 'tl-plan-soon', tag: 'Planning', title: `Planned dates due soon for ${plural(soon)}`, sub: 'Within 5 days', to: '/vendor-planning' })
      } else if (currentPersona === 'PIC' || currentPersona === 'SIC' || currentPersona === 'Admin' || currentPersona === 'DPM') {
        const rel = n((x) => x.releaseOverdue), ack = n((x) => x.ackOverdue), late = n((x) => x.planExceeded)
        if (rel) out.push({ key: 'tl-rel', tag: 'Timeline', title: `${plural(rel)} pending release for over ${RELEASE_SLA_DAYS} days`, sub: 'Validate and release in Part Allocation', to: '/mywork?view=actions' })
        if (ack) out.push({ key: 'tl-ack', tag: 'Timeline', title: `${plural(ack)} not acknowledged by the vendor within ${ACK_SLA_DAYS} days`, sub: 'Follow up with the vendor', to: '/mywork?view=actions' })
        if (late) out.push({ key: 'tl-plan', tag: 'Timeline', title: `Vendor planned dates not filled in time for ${plural(late)}`, sub: `Past acknowledgement + ${PLAN_SLA_DAYS} days`, to: '/vendor-planning' })
      }
    }
    // Vendor planned dates outside the system window wait for the PIC's approval (Vendor Planning).
    if (currentPersona === 'PIC' || currentPersona === 'SIC' || currentPersona === 'Admin') {
      const mine = new Set(live.map((p) => p.partNo))
      const waiting = entries.filter((e) => mine.has(e.partNo) && e.vendorPlan && (e.vendorPlan.status ?? 'Submitted') === 'Submitted')
      if (waiting.length) {
        const partsN = new Set(waiting.map((e) => e.partNo)).size
        out.push({ key: 'plan-p', tag: 'Planning', title: `${waiting.length} vendor planned date${waiting.length === 1 ? '' : 's'} outside the window`, sub: `${partsN} part${partsN === 1 ? '' : 's'} · approve or send back in Vendor Planning`, to: '/vendor-planning' })
      }
    } else if (currentPersona === 'Vendor') {
      const back = entries.filter((e) => e.vendorPlan?.status === 'Sent back').length
      if (back) out.push({ key: 'plan-v', tag: 'Planning', title: `${back} planned date${back === 1 ? '' : 's'} sent back by the PIC`, sub: 'Change and resubmit in Vendor Planning', to: '/vendor-planning' })
    }
    // What changed on a part for this role (e.g. the vendor closed an action), newest first, until opened.
    {
      const mine = new Set(live.map((p) => p.partNo))
      const unread = notifications.filter((n) => n.roles.includes(currentPersona as never) && !(n.readBy ?? []).includes(currentPersona as never) && mine.has(n.partNo))
      for (const n of [...unread].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8)) {
        const act = activities.find((a) => a.id === n.activityId)?.name ?? n.activityId
        out.push({ id: n.id, key: n.id, tag: 'Update', title: `${n.partNo} · ${n.title}`, sub: `${act} · ${n.detail} · ${fmtDate(n.at.slice(0, 10))}`, to: `/activities/${n.rowId}?part=${encodeURIComponent(n.partNo)}` })
      }
    }
    for (const a of attention.slice(0, 8)) {
      out.push({
        key: a.type + a.key, tag: a.type, title: a.title, sub: `${a.note}${a.due ? ' · ' + fmtDate(a.due) : ''}`,
        to: a.rowId && a.partNo ? `/activities/${a.rowId}?part=${encodeURIComponent(a.partNo)}` : `/exceptions?tab=${a.tab}`
      })
    }
    return out
  }, [parts, partReleases, partAcks, currentPersona, attention, entries, slaRows, notifications, activities])
  const count = notes.length + Math.max(0, attention.length - 8)

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications, ${count} waiting`}
        aria-expanded={open}
        className="relative flex h-10 w-10 items-center justify-center rounded-full border border-white bg-white/80 shadow-[0_4px_14px_rgba(80,90,160,.10)] hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#bfdbfe]"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#344054" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#ef4444] px-1 text-[10px] font-bold text-white">{count > 99 ? '99+' : count}</span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-[46px] z-50 w-[360px] max-w-[92vw] rounded-2xl border border-[var(--color-border)] bg-white p-2 shadow-xl">
          <div className="flex items-center justify-between px-2 pb-1 pt-1">
            <span className="text-[12px] font-semibold text-[var(--color-text)]">Needs your attention</span>
            <Link to="/exceptions" onClick={() => setOpen(false)} className="text-[10.5px] font-medium text-[var(--color-primary)] hover:underline">Exception Management ›</Link>
          </div>
          {notes.length === 0 ? (
            <p className="m-0 px-2 py-6 text-center text-[11.5px] text-[var(--color-muted)]">Nothing is waiting for you.</p>
          ) : (
            <div className="max-h-[360px] overflow-auto">
              {notes.map((n) => (
                <Link
                  key={n.key}
                  to={n.to}
                  onClick={() => { if (n.id) readNotification(n.id, currentPersona as never); setOpen(false) }}
                  className="flex items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-[var(--color-secondary)] focus:bg-[var(--color-secondary)] focus:outline-none"
                >
                  <span className={`whitespace-nowrap mt-0.5 flex-none rounded-full px-2 py-0.5 text-[9.5px] font-semibold ${TAG_STYLE[n.tag] ?? 'bg-slate-100 text-slate-700'}`}>{n.tag}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11.5px] font-medium text-[var(--color-text)]">{n.title}</span>
                    <span className="block truncate text-[10.5px] text-[var(--color-muted)]">{n.sub}</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
