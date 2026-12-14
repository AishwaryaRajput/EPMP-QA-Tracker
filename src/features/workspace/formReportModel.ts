// Client #252: the form's consolidated report, as data (the Report tab and its Excel download read it). Generic: built
// from the activity's configuration, as the role may see it.
import type { ActivityDefinition, HistoryLog as ActivityHistoryEntry, FieldDefinition, RowLogEntry } from '../../domain'
import { columnVisible, outsideLog, rowLog, rowStatusLabel, rowRuleFor, type RuleExtra } from '../../engine'
import { fieldVisibleToPersona, fmtDate } from '../scope'

export interface FormReportInfo {
  partNo: string
  partName?: string
  activity: string
  trial?: string
  model?: string
  vendor?: string
  pic?: string
  mrd?: string
  planned?: string
  status?: string
  task?: string
  formState?: string
}

export interface FormReportTable { title: string; columns: string[]; rows: string[][] }
export interface FormReportModel {
  /** Client, Dec 13: the summary at the top (and the first sheet of the Excel): where the form stands, rows per status. */
  summary: [string, string][]
  head: [string, string][]
  fields: [string, string][]
  tables: FormReportTable[]
  history: string[][]
}

const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}(T|$)/.test(v)
/** A cell or field value as text. */
export function reportText(v: unknown): string {
  if (v === undefined || v === null || v === '') return ''
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (isDate(v)) return String(v).length > 10 ? `${fmtDate(String(v).slice(0, 10))}, ${String(v).slice(11, 16)}` : fmtDate(String(v))
  if (Array.isArray(v)) return v.map(reportText).filter(Boolean).join(', ')
  if (typeof v === 'object') return Object.values(v as Record<string, unknown>).map(reportText).filter(Boolean).join(' · ')
  return String(v)
}

/** One history line of a row, as this role sees it (an outside role sees every reviewer under one name). */
function logLine(e: RowLogEntry | string | { at?: string; by?: string; cells?: string[] }, persona: string, reviewersAs?: string): string {
  if (typeof e === 'string') return e
  const by = persona === 'Vendor' && reviewersAs && e.by && e.by !== 'Vendor' ? reviewersAs : e.by
  const when = e.at ? reportText(e.at) : ''
  if ('cells' in e && Array.isArray(e.cells)) return [when, by, e.cells.length ? `changed ${e.cells.join(', ')}` : 'saved'].filter(Boolean).join(' · ')
  const r = e as RowLogEntry
  const changes = (r.changes ?? []).map((c) => `${c.column}: ${c.from || '—'} → ${c.to || '—'}`).join('; ')
  return [when, by, [r.action, r.text ? `“${r.text}”` : '', changes].filter(Boolean).join(' ')].filter(Boolean).join(' · ')
}

export function buildFormReport(
  activity: ActivityDefinition,
  values: Record<string, any>,
  states: Record<string, { visible?: boolean } | undefined>,
  persona: string,
  info: FormReportInfo,
  history: ActivityHistoryEntry[],
  extra: RuleExtra = {},
  reviewersAs?: string
): FormReportModel {
  const head: [string, string][] = ([
    ['Part', `${info.partNo}${info.partName ? ` · ${info.partName}` : ''}`],
    ['Activity', `${info.activity}${info.trial ? ` (${info.trial})` : ''}`],
    ['Model', info.model ?? ''],
    ['Vendor', info.vendor ?? ''],
    ['PIC', info.pic ?? ''],
    ['MRD', info.mrd ? fmtDate(info.mrd) : ''],
    ['Planned', info.planned ?? ''],
    ['Current status', info.status ?? ''],
    ['Form', [info.formState, info.task ? `Task: ${info.task}` : ''].filter(Boolean).join(' · ')],
    ['Report date', fmtDate(new Date().toISOString().slice(0, 10))]
  ] as [string, string][]).filter(([, v]) => !!v)
  const shown = (f: FieldDefinition) => !f.dataOnly && f.type !== 'button' && states[f.key]?.visible !== false && fieldVisibleToPersona(f, persona)
  const fields: [string, string][] = []
  const tables: FormReportTable[] = []
  const rule = rowRuleFor(activity, values, extra)
  for (const f of activity.fields) {
    if (!shown(f)) continue
    if (f.type !== 'table') {
      if (f.hiddenFromForm) continue
      const t = reportText(values[f.key])
      if (t) fields.push([f.label, t])
      continue
    }
    const rows: Record<string, any>[] = Array.isArray(values[f.key]) ? values[f.key] : []
    if (!rows.length) continue
    const cols = (f.columns ?? []).filter((c) => !(c.visibleTo && c.visibleTo.length === 1 && c.visibleTo[0] === 'System') && rows.some((r) => columnVisible(f, c, r, persona, rule)))
    const rv = f.rowReview
    const out = rows.map((r, i) => {
      const cells = cols.map((c) => (columnVisible(f, c, r, persona, rule) ? reportText(r[c.key]) : ''))
      const log = (rv ? outsideLog(rv, r, persona) : null) ?? rowLog(r)
      return [String(r._sl ?? i + 1), ...cells, ...(rv ? [rowStatusLabel(r, rv, persona, rows)] : []), log.map((e) => logLine(e as RowLogEntry, persona, reviewersAs)).join('\n')]
    })
    tables.push({ title: f.label, columns: ['#', ...cols.map((c) => (c.group ? `${c.group} · ${c.label}` : c.label)), ...(rv ? ['Status'] : []), 'History'], rows: out })
  }
  const hist = history.map((h) => [reportText(h.timestamp), h.actorName || h.persona, h.action, [h.comment ?? '', ...(h.changes ?? []).map((c) => c.label)].filter(Boolean).join('\n')])
  // Client, Dec 13: the summary — the form's status, then each table's rows by status (where its rows have one).
  const summary: [string, string][] = ([
    ['Current status', info.status ?? ''],
    ['Form', info.formState ?? ''],
    ['Next step', info.task ?? ''],
    ['Fields filled', String(fields.length)]
  ] as [string, string][]).filter(([, v]) => !!v)
  for (const t of tables) {
    const si = t.columns.indexOf('Status')
    const counts = new Map<string, number>()
    if (si >= 0) for (const r of t.rows) { const s = r[si] || 'No status'; counts.set(s, (counts.get(s) ?? 0) + 1) }
    summary.push([t.title, [`${t.rows.length} row${t.rows.length === 1 ? '' : 's'}`, ...[...counts].map(([s, n]) => `${s} ${n}`)].join(' · ')])
  }
  if (hist.length) summary.push(['History entries', String(hist.length)])
  return { summary, head, fields, tables, history: hist }
}
