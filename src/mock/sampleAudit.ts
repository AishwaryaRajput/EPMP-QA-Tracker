/**
 * Sample audit log (client, Dec 18): what the app itself would have logged for the sample data, so the Audit Log shows
 * each kind of entry from the start. Built from the sample data, never on its own: a history transfer request logs its
 * request (and the SIC's decision), each NG round on a form logs "Submission marked NG", and the Excel template
 * downloads / uploads are on activities and parts that have sample forms. Same wording as the live log (qaStore,
 * MyWorkGridPage, PartDetailDrawer). Documents are not in it: the sample has no uploaded files.
 */
import type { ActivityDefinition, ActivityEntry, AuditEntry, HistoryTransferRequest, PartRecord, TemplateRow } from '../domain'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function sampleAuditLog(d: { entries: ActivityEntry[]; parts: PartRecord[] }, activities: ActivityDefinition[], templateRows: TemplateRow[], transfers: HistoryTransferRequest[], vendorName: string): AuditEntry[] {
  const out: AuditEntry[] = []
  let n = 0
  const add = (e: Omit<AuditEntry, 'id'>) => out.push({ ...e, id: `aud-sample-${++n}` })
  const actName = (id: string) => activities.find((a) => a.id === id)?.name ?? id
  const rowOf = (e: ActivityEntry) => templateRows.find((r) => r.id === e.templateRowId)
  const partOf = (no: string) => d.parts.find((p) => p.partNo === no)

  // Excel: grid templates (all of a trial's forms of an activity) and one part's form, downloaded and uploaded.
  const grid = (persona: AuditEntry['persona'], actorName: string, activityId: string, milestoneId: string, at: string, upload?: { values: number; left: number }) => {
    const rows = d.entries.filter((e) => e.activityId === activityId && rowOf(e)?.milestoneId === milestoneId).length
    if (!rows) return
    add({ at, persona, actorName, action: 'Excel template downloaded', activityId, detail: `${actName(activityId)} (${milestoneId}), ${plural(rows, 'part row')}` })
    if (upload) {
      const r = Math.min(rows, Math.max(1, Math.round(upload.values / 2)))
      add({ at: at.replace('T09', 'T15'), persona, actorName, action: 'Excel upload staged', activityId,
        detail: `${activityId}_${milestoneId}_${persona}_entry_template.xlsx: ${plural(upload.values, 'value')} on ${plural(r, 'row')} staged for review, ${upload.left} left out` })
    }
  }
  grid('PIC', 'PIC', 'pp-1', 'PP', '2026-10-03T09:10:00Z', { values: 24, left: 1 })
  grid('Vendor', vendorName, 'pp-2', 'PP', '2026-10-06T09:40:00Z', { values: 18, left: 0 })
  grid('SIC', 'SIC', 'mpp-1', 'MPP', '2026-10-21T09:05:00Z')
  grid('PIC', 'PIC', 'pp-11', 'PP', '2026-11-04T09:30:00Z', { values: 12, left: 2 })
  grid('DPM', 'DPM', 'pp-3', 'PP', '2026-11-18T09:20:00Z')
  // One part's form, by the vendor (its own parts only).
  const own = d.entries.find((e) => e.activityId === 'pp-9' && partOf(e.partNo)?.vendorName === vendorName && e.validationState !== 'Approved')
  if (own) {
    add({ at: '2026-10-09T09:15:00Z', persona: 'Vendor', actorName: vendorName, action: 'Excel template downloaded', partNo: own.partNo, activityId: own.activityId, templateRowId: own.templateRowId, detail: `${actName(own.activityId)}, part ${own.partNo}` })
    add({ at: '2026-10-09T15:15:00Z', persona: 'Vendor', actorName: vendorName, action: 'Excel upload staged', partNo: own.partNo, activityId: own.activityId, templateRowId: own.templateRowId,
      detail: `${own.activityId}_${own.partNo}_Vendor_template.xlsx: 6 values staged on the form for review, 0 left out` })
  }

  // NG rounds: the PIC marked the submission NG (one line per round).
  for (const e of d.entries) for (const r of e.ngRounds ?? []) {
    add({ at: r.at, persona: 'PIC', actorName: r.byName, action: 'Submission marked NG', partNo: e.partNo, activityId: e.activityId, templateRowId: e.templateRowId,
      detail: `Round ${r.round}: ${r.reason}${r.targetDate ? ` · next by ${r.targetDate}` : ''}` })
  }

  // History transfers: the request, and the SIC's decision once given.
  for (const t of transfers) {
    const what = `${t.templateRowIds.length || 'all'} activit${t.templateRowIds.length === 1 ? 'y' : 'ies'} → ${plural(t.toPartNos.length, 'part')}`
    add({ at: t.requestedAt, persona: t.requestedBy, actorName: t.requestedByName, action: 'History transfer requested', partNo: t.fromPartNo, detail: `${what}${t.reason ? ` — ${t.reason}` : ''}` })
    if (t.status !== 'Pending' && t.decidedAt) {
      add({ at: t.decidedAt, persona: 'SIC', actorName: t.decidedBy ?? 'SIC', action: `History transfer ${t.status === 'Approved' ? 'approved' : 'rejected'}`, partNo: t.fromPartNo,
        detail: `by ${t.requestedByName}: ${t.templateRowIds.length || 'all'} activities → ${plural(t.toPartNos.length, 'part')}${t.decisionComment ? ` — ${t.decisionComment}` : ''}` })
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at))
}
