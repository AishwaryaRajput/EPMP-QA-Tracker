import { PROGRESS_STEPS } from './progressSteps'
import { makeTemplateRowId, makeTimelineRowId } from '../domain'
import { MILESTONE_SUBTYPES, SUBTYPE_LABEL, subTypeMrdKey } from '../domain/timelineCatalog'
import { deriveMilestones } from '../domain/wbsTree'
import type {
  PicAssignment,
  ActivityDefinition,
  PartRecord,
  PartEvent,
  PartRelease,
  PartAck,
  DelayReason,
  VendorInfo,
  VendorVisit,
  ActivityEntry,
  MilestoneDef,
  ModelRecord,
  Section,
  TemplateRow,
  ProjectArchetype
} from '../domain'
import { ACTIVITY_MILESTONE, ALL_BLUEPRINTS } from './ppActivities'
import type { Project } from '../domain/projects'

/** Configurable section list. */
export const SEED_SECTIONS: Section[] = ['NP1', 'NP2', 'NP3', 'NP4', 'NP5', 'NP6'].map((id) => ({ id, label: id }))

/**
 * Seeds every PP/MPP/SOP sub-type MRD from the milestone's base date: each sub-type sits a few days around the
 * base so activities configured against a sub-type have a real date. (The plain keys are kept too so activities
 * without a timeline template still resolve.)
 */
function subTypeSeed(pp: string, mpp: string, sop: string): Record<string, string> {
  const base: Record<string, string> = { PP: pp, MPP: mpp, SOP: sop }
  const out: Record<string, string> = {}
  const offsets: Record<string, number> = { Kani: -6, Jig: -4, Weld: -2, Engine: 0, Transmission: 2, Assembly: 4, ActualQVDate: 6 }
  for (const ms of Object.keys(MILESTONE_SUBTYPES)) {
    for (const st of MILESTONE_SUBTYPES[ms]) {
      out[subTypeMrdKey(ms, st)] = addDaysLocal(base[ms], offsets[st] ?? 0)
    }
  }
  return out
}
function addDaysLocal(date: string, days: number): string {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/**
 * Seed models. SOP is filled on every model; PP/MPP/SOP carry sub-type MRDs (plus a plain base key kept for
 * backward compatibility). The optional milestones (Jig, Kani, Weld, Engine, Assembly) are filled on some models
 * and left blank on others so "Awaiting MRD" can be demonstrated.
 */
const BASE_MODELS: ModelRecord[] = [
  { name: 'Swift', mrds: { PP: '2026-10-24', MPP: '2026-11-05', SOP: '2026-12-15', Jig: '2026-10-30', Weld: '2026-11-10', ...subTypeSeed('2026-10-24', '2026-11-05', '2026-12-15') } },
  { name: 'Brezza', mrds: { PP: '2026-10-26', MPP: '2026-11-08', SOP: '2026-12-18', Engine: '2026-11-12', Assembly: '2026-11-20', ...subTypeSeed('2026-10-26', '2026-11-08', '2026-12-18') } },
  { name: 'Baleno', mrds: { PP: '2026-10-12', MPP: '2026-10-16', SOP: '2026-11-30', ...subTypeSeed('2026-10-12', '2026-10-16', '2026-11-30') } },
  {
    name: 'Grand Vitara',
    mrds: { PP: '2026-11-02', MPP: '2026-11-16', SOP: '2026-12-28', Jig: '2026-11-10', Kani: '2026-11-12', Weld: '2026-11-18', Engine: '2026-11-22', Assembly: '2026-12-01', ...subTypeSeed('2026-11-02', '2026-11-16', '2026-12-28') }
  },
  { name: 'Fronx', mrds: { PP: '2026-10-22', MPP: '2026-11-04', SOP: '2026-12-14', Jig: '2026-10-28', ...subTypeSeed('2026-10-22', '2026-11-04', '2026-12-14') } },
  { name: 'Dzire', mrds: { PP: '2026-10-20', MPP: '2026-11-02', SOP: '2026-12-12', Kani: '2026-11-05', ...subTypeSeed('2026-10-20', '2026-11-02', '2026-12-12') } },
  // OTOP showcase model (client demo): its MPP MRD is still ahead, so OTOP and Non-OTOP both show as they would live.
  { name: 'e Vitara', mrds: { PP: '2027-01-20', MPP: '2027-02-15', SOP: '2027-03-30', ...subTypeSeed('2027-01-20', '2027-02-15', '2027-03-30') } }
]
export const SEED_MODELS: ModelRecord[] = BASE_MODELS

/**
 * NP1 template rows, timed as in the client's "Development time plan" (NP1, except Engine / TM): start by and complete
 * by, in calendar days from the MRD of the activity's milestone (PP, MPP or SOP). MRD is the deciding date: every
 * plan ends before it (1 month = 30 days). IFM alone runs past it by design (complete by SOP + 3 months).
 */
const M = 30
export const PLAN_OFFSETS: Record<string, { startOffset: number; endOffset: number }> = {
  // PP
  'pp-1': { startOffset: -6 * M, endOffset: -5 * M }, // drawing received by vendor
  'pp-2': { startOffset: -6 * M, endOffset: -4 * M }, // spec meeting initiated … signed / E-Doc approval
  'pp-3': { startOffset: -6 * M, endOffset: -4 * M }, // SOR compliance: spec meeting + 1 month
  'pp-4': { startOffset: -3 * M, endOffset: -1 * M }, // Tier-2 audit and status
  'pp-5': { startOffset: -3 * M, endOffset: -1 * M },
  'pp-6': { startOffset: -8 * M, endOffset: -7 * M }, // Mizenboshi: spec meeting − 2 months
  'pp-7': { startOffset: -8 * M, endOffset: -6 * M }, // DMU data study
  'pp-8': { startOffset: -4 * M, endOffset: -3 * M }, // SES NR study
  'pp-9': { startOffset: -4 * M, endOffset: -2 * M }, // off tool condition
  'pp-10': { startOffset: -2 * M, endOffset: -1 * M }, // part inspection (vendor)
  'pp-11': { startOffset: -2 * M, endOffset: -20 }, // part inspection (MSIL)
  'pp-12': { startOffset: -5 * M, endOffset: -20 }, // MISP: spec meeting … MRD − 20 days
  'pp-13': { startOffset: -5 * M, endOffset: -1 * M }, // parts for MSIL lab testing
  'pp-14': { startOffset: -2 * M, endOffset: -20 }, // BCF
  'pp-15': { startOffset: -4 * M, endOffset: -20 }, // painted parts test
  'pp-16': { startOffset: -45, endOffset: -20 }, // special part list observation closure
  'pp-17': { startOffset: -8 * M, endOffset: -7 * M }, // process benchmarking
  'pp-18': { startOffset: -4 * M, endOffset: -20 },
  // MPP
  'mpp-1': { startOffset: -2 * M, endOffset: -1 * M }, // off tool – off process
  'mpp-2': { startOffset: -45, endOffset: -15 }, // PP Hinkai closure
  'mpp-3': { startOffset: -2 * M, endOffset: -20 }, // SOR observation closure
  'mpp-4': { startOffset: -3 * M, endOffset: -1 * M }, // lab testing (MPP)
  'mpp-5': { startOffset: -2 * M, endOffset: -1 * M }, // process audit
  'mpp-6': { startOffset: -1 * M, endOffset: -15 }, // process capability and MSA
  'mpp-7': { startOffset: -2 * M, endOffset: -1 * M }, // homologation marking check
  'mpp-8': { startOffset: -2 * M, endOffset: -1 * M },
  'mpp-9': { startOffset: -2 * M, endOffset: -20 },
  'mpp-10': { startOffset: -2 * M, endOffset: -1 * M }, // spare kit part development
  'mpp-11': { startOffset: -45, endOffset: -20 },
  'mpp-12': { startOffset: -2 * M, endOffset: -20 }, // SOR adherence (SOR observation closure)
  // SOP
  'sop-1': { startOffset: -2 * M, endOffset: -1 * M },
  'sop-2': { startOffset: -2 * M, endOffset: -1 * M },
  'sop-3': { startOffset: -2 * M, endOffset: -20 },
  'sop-4': { startOffset: -2 * M, endOffset: -20 },
  'sop-5': { startOffset: -45, endOffset: -15 }, // MPP Hinkai closure
  'sop-6': { startOffset: -2 * M, endOffset: -20 }, // BCF (SOP)
  'sop-7': { startOffset: -2 * M, endOffset: -1 * M }, // PPAP
  'sop-8': { startOffset: -2 * M, endOffset: -1 * M },
  'sop-9': { startOffset: -2 * M, endOffset: -1 * M },
  'sop-10': { startOffset: -2 * M, endOffset: -1 * M }, // limit sample approval
  'sop-11': { startOffset: -15, endOffset: 3 * M }, // IFM: SOP MRD − 15 days … SOP + 3 months
  'sop-12': { startOffset: -2 * M, endOffset: -1 * M },
  'sop-13': { startOffset: -2 * M, endOffset: -1 * M },
  'sop-14': { startOffset: -2 * M, endOffset: -1 * M },
  'sop-15': { startOffset: -70, endOffset: -10 }, // PPVT: MPP MRD − 1 month … MPP MRD + 1 month
  'sop-16': { startOffset: -70, endOffset: -10 },
  'sop-15d': { startOffset: -30, endOffset: -15 }, // PPVT Confirmation: SOP MRD − 30 … − 15 days (client's timeline, Dec 2)
  'sop-17': { startOffset: -2 * M, endOffset: -1 * M } // are-you-ready confirmation
}

/**
 * The activities this app is configured with (all their template rows): the 14 the client signed off. The rest of
 * the activity library (ALL_BLUEPRINTS, incl. sop-9) stays in code for reference but is not seeded; an Admin can
 * still build activities in the Builder.
 */
export const PROTOTYPE_ACTIVITY_IDS = ['pp-1', 'pp-2', 'pp-3', 'pp-4', 'pp-5', 'pp-6', 'pp-9', 'pp-11', 'pp-16', 'mpp-1', 'mpp-5', 'mpp-7', 'mpp-12', 'sop-15d']
const LIBRARY_TEMPLATE_ROWS: TemplateRow[] = ALL_BLUEPRINTS.flatMap((a) => {
  // Activities with a timeline template get one row per (milestone × sub-type) the template targets (across all
  // categories). Resolution uses each row's own sub-type MRD; getFilteredData only creates an instance for a part
  // when its model has that sub-type's MRD. Other activities keep a single row under their milestone.
  if (a.timelineTemplate && a.timelineTemplate.length > 0) {
    const seen = new Set<string>()
    const rows: TemplateRow[] = []
    for (const entry of a.timelineTemplate) {
      for (const off of entry.offsets) {
        const key = `${off.milestoneId}-${off.subType}`
        if (seen.has(key)) continue
        seen.add(key)
        rows.push({
          id: makeTimelineRowId('NP1', a.id, off.milestoneId, off.subType),
          section: 'NP1',
          activityId: a.id,
          milestoneId: off.milestoneId,
          subType: off.subType,
          // Offsets here are placeholders; the sub-type MRD − X comes from the activity's timeline template.
          startOffset: -off.minusDays,
          endOffset: -(off.endMinusDays ?? 0)
        })
      }
    }
    return rows
  }
  return [{
    id: makeTemplateRowId('NP1', a.id, ACTIVITY_MILESTONE[a.id] ?? 'PP'),
    section: 'NP1',
    activityId: a.id,
    milestoneId: ACTIVITY_MILESTONE[a.id] ?? 'PP',
    ...(PLAN_OFFSETS[a.id] ?? { startOffset: -2 * M, endOffset: -1 * M })
  }]
})
export const SEED_TEMPLATE_ROWS: TemplateRow[] = LIBRARY_TEMPLATE_ROWS.filter((r) => PROTOTYPE_ACTIVITY_IDS.includes(r.activityId))
const CONFIGURED = ALL_BLUEPRINTS.filter((a) => SEED_TEMPLATE_ROWS.some((r) => r.activityId === a.id))
/** Library activities / rows left out of the seed. */
export const UNCONFIGURED = {
  activityIds: ALL_BLUEPRINTS.filter((a) => !CONFIGURED.includes(a)).map((a) => a.id),
  rowIds: LIBRARY_TEMPLATE_ROWS.filter((r) => !PROTOTYPE_ACTIVITY_IDS.includes(r.activityId)).map((r) => r.id)
}
/**
 * Governance seed: one archetype whose WBS template holds every existing QA activity (one QA object each, in trial
 * order). New QA objects added to it (or to new archetypes) show up in the Activity Builder.
 */
export const SEED_ARCHETYPE_ID = 'ARC-001'
/** Seed milestones of the archetype, with their planned dates (own date + MRD types). SOP's own date is required. */
const SEED_MS: { id: string; required: boolean }[] = [
  { id: 'PP', required: false }, { id: 'MPP', required: false }, { id: 'SOP', required: true },
]
/** Client, Dec 23: "Parts drawing demo" — Parts drawing confirmation in IBOM fully configured, for live demos in the Builder. */
export const DEMO_OF = 'pp-1'
export const DEMO_ID = 'demo-pp-1'
export const DEMO_WBS_ID = 'wbs-demo-pp-1'
export const DEMO_NAME = 'Parts drawing demo'
export const SEED_ARCHETYPES: ProjectArchetype[] = [
  {
    id: SEED_ARCHETYPE_ID,
    name: 'Vehicle Development – QA',
    description: 'QA activities for a new vehicle model: Prototype (PP), Mass Pre-Production (MPP) and SOP trials.',
    active: true,
    // Milestone rows (ids = milestone ids, so model MRD keys like 'PP:Weld' resolve), each followed by its activities.
    wbs: SEED_MS.flatMap((ms) => [
      {
        id: ms.id, name: ms.id, level: 'Milestone' as const, type: 'General' as const, dateRequired: ms.required,
        dateTypes: (MILESTONE_SUBTYPES[ms.id] ?? []).map((st) => ({ id: st, label: SUBTYPE_LABEL[st] ?? st })),
      },
      ...CONFIGURED.map((a, i) => ({ a, i }))
        .filter(({ a }) => (ACTIVITY_MILESTONE[a.id] ?? 'PP') === ms.id)
        .flatMap(({ a, i }) => [{
          id: `wbs-${i + 1}`, name: a.name, level: 'Activity' as const, parentId: ms.id, type: 'ActivityBuilder' as const, activityId: a.id,
        },
        // Client, Dec 23: a ready-made copy right under it, to edit live in front of the client.
        ...(a.id === DEMO_OF ? [{ id: DEMO_WBS_ID, name: DEMO_NAME, level: 'Activity' as const, parentId: ms.id, type: 'ActivityBuilder' as const, activityId: DEMO_ID }] : [])]),
    ]),
  },
]
/** Shared milestone list (filters, dashboards, section templates) — derived from the archetypes. */
export const SEED_MILESTONES: MilestoneDef[] = deriveMilestones(SEED_ARCHETYPES)
/**
 * Seed project: the seed archetype initiated for every seed model, In Execution — so the work screens (which only
 * show parts of In Execution projects) have their data from the start.
 */
export const SEED_PROJECTS: Project[] = BASE_MODELS.map((m, i) => ({
  // One project per model (a project has exactly one model).
  no: `PRJ-${String(i + 1).padStart(4, '0')}`,
  name: m.name,
  archetypeId: SEED_ARCHETYPE_ID,
  master: 'Vehicle' as const,
  modelNames: [m.name],
  status: 'InExecution' as const,
  initiatedBy: 'ModelCoordinator' as const,
  initiatedAt: '2026-10-01T09:00:00.000Z',
}))

/** Seed activity definitions: the 14 configured activities (see ./ppActivities), linked to the seed archetype. */
const SEED_CONFIGURED: ActivityDefinition[] = CONFIGURED.map((a) => ({
  ...a,
  // Client, Dec 17: the activity's own work stages as its Progress Status.
  ...(PROGRESS_STEPS[a.id] && !a.progressSteps ? { progressSteps: PROGRESS_STEPS[a.id] } : {}),
  archetypeId: SEED_ARCHETYPE_ID,
  wbsObjectId: SEED_ARCHETYPES[0].wbs.find((o) => o.activityId === a.id)!.id,
  defaultMilestoneId: ACTIVITY_MILESTONE[a.id] ?? 'PP',
  // The planned window the Builder shows (Timeline step) for activities without technical categories.
  ...(a.timelineTemplate?.length ? {} : { defaultWindow: PLAN_OFFSETS[a.id] ?? { startOffset: -2 * M, endOffset: -1 * M } }),
}))
/** The demo copy (no parts, no sample data): every setting of its source, its own id, name and WBS row. */
export const DEMO_ACTIVITY: ActivityDefinition = (() => {
  const src = SEED_CONFIGURED.find((a) => a.id === DEMO_OF)!
  return { ...structuredClone(src), id: DEMO_ID, name: DEMO_NAME, wbsObjectId: DEMO_WBS_ID, testScenarios: undefined }
})()
export const SEED_ACTIVITIES: ActivityDefinition[] = [...SEED_CONFIGURED, DEMO_ACTIVITY]
/** Part master: empty. Parts are added by the Department Co-ordinator, a PIC or Admin. */
export const MOCK_PART_LIST: PartRecord[] = []
/** No PIC assignments until parts exist. */
export const SEED_PIC_ASSIGNMENTS: PicAssignment[] = []
export const SEED_VENDOR_INFO: VendorInfo[] = [
  { vendorName: 'Minda Industries', location: 'Manesar' },
  { vendorName: 'Denso India', location: 'Manesar' },
  { vendorName: 'Bosch India', location: 'Pune' },
  { vendorName: 'Subros Limited', location: 'Pune' },
  { vendorName: 'Sanden Vikas', location: 'Bawal' },
  { vendorName: 'Asahi Glass', location: 'Bawal' }
]
export const SEED_VENDOR_VISITS: VendorVisit[] = []
export const SEED_PART_EVENTS: PartEvent[] = []
export const SEED_PART_RELEASES: PartRelease[] = []
export const SEED_PART_ACKS: PartAck[] = []
export const SEED_DELAY_REASONS: DelayReason[] = []
const RAW_SEED_ENTRIES: ActivityEntry[] = []

/**
 * Simulates a delay using Promises.
 */
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Mock Service Fetchers:
 * Simulates calling external integrations with a 500ms network delay. Every fetched attribute comes back filled
 * (no simulated outages, no blank values), so fields pulled from a system are never left empty.
 */
export async function fetchFromEnovia(partNo: string): Promise<{ success: boolean; data?: any; error?: string }> {
  await delay(500)

  // Mock attributes, stable per part number (the part master lives in the store, so nothing is looked up here).
  const h = Array.from(partNo).reduce((n, c) => n + c.charCodeAt(0), 0)
  const day = (offset: number) => `2026-11-${String(1 + ((h + offset) % 27)).padStart(2, '0')}`
  const yn = (vals: string[]) => vals[h % vals.length]
  return {
    success: true,
    data: {
      drawingNo: `DRW-${partNo}-REV01`,
      cadModelAvailable: true,
      lastUpdated: new Date().toISOString(),
      // Keys are matched to activity fields by name, ignoring underscores (see PartDetailDrawer).
      targetDateProprietary: day(9),
      techMeetingStatus: yn(['Y', 'N', 'Y', 'Y']),
      processMeeting: yn(['N', 'Y', 'Y', 'Y']),
      specMeetingNotApplicable: false,
      dataUpdatePending: false,
      auditPlannedDate: day(6),
      auditActualDate: day(8),
      auditCompletedPending: ['Completed', 'Pending'][h % 2],
      auditStatus: ['OK', 'NG'][(h + 1) % 2],
      enoviaSpecMeetingStatus: ['Initiated', 'Pending', 'Approved'][h % 3],
      plannedStartDate: day(2),
      enoviaActualEndDate: day(16),
      applicabilityOfMsilToolGoAhead: yn(['Y', 'Y', 'N']),
      msilToolGoAheadDate: day(4),
      otPlannedDate: day(21),
      inspectionTargetDate: day(12),
      inspectionCompleted: yn(['Y', 'N', 'Y']),
      inspectionStatus: ['OK', 'NG'][h % 2],
      mispPrepared: yn(['Y', 'N', 'Y']),
      meetingClassification: partNo.endsWith('0') ? 'Tech meeting' : 'Process meeting'
    }
  }
}

/** SAP's Tier-2 supplier records for a part (mock, stable per part number). A blank RYG status means "Others". */
export function sapTier2Rows(partNo: string): Record<string, any>[] {
  const h = Array.from(partNo).reduce((n, c) => n + c.charCodeAt(0), 0)
  const rag = ['Red', 'Yellow', 'Green']
  return [0, 1, 2, 3].map((i) => {
    const r = i === 3 ? '' : rag[(h >> i) % 3]
    return {
      code: 7000 + ((h * (i + 3)) % 900),
      name: `Tier-2 Supplier ${String.fromCharCode(65 + ((h + i) % 20))}`,
      rag: r,
      // The last row is always an "Others" supplier that is New (Unaudited), so the PP05 list is never empty in the demo.
      others_status: r === '' ? 'New (Unaudited)' : ''
    }
  })
}
export async function fetchFromSap(partNo: string): Promise<{ success: boolean; data?: any; error?: string }> {
  await delay(500)

  // Mock attributes, stable per part number. Keys are matched to activity fields by name (see PartDetailDrawer).
  const h = Array.from(partNo).reduce((n, c) => n + c.charCodeAt(0), 0)
  const day = (offset: number) => `2026-10-${String(1 + ((h + offset) % 27)).padStart(2, '0')}`
  return {
    success: true,
    data: {
      specMeetingStatus: partNo.endsWith('0') ? 'Approved' : 'Pending',
      partCategory: ['A', 'AR', 'A/AR', 'G', 'F'][h % 5],
      uploadedInSmir: partNo.endsWith('2') || partNo.endsWith('0'),
      sapPostingDate: '2026-10-02',
      tier2Suppliers: sapTier2Rows(partNo),
      monitoringRequiredReason: h % 3 === 0 ? 'ECN Part' : 'New Part',
      sapSpecMeetingStatus: ['Not Initiated', 'Initiated', 'Pending For Approval', 'Approved'][h % 4],
      actualStartDate: day(3),
      sapActualEndDate: day(14),
      newTier2VendorCode: 5000 + (h % 900),
      newTier2VendorName: `New Tier-2 Vendor ${1 + (h % 9)}`,
      auditStatus: h % 2 === 0 ? 'Done' : 'Not done',
      newnessType: ['New Tech. / New Design', 'New Vendor', 'New Process', 'New Plant', 'New Material', 'Localization', 'Others'][h % 7],
      // Sheet metal applies only to weld parts; the mock treats every third part number as a weld part.
      sheetMetalApplicability: h % 3 === 0 ? 'Y' : 'N',
      totalParameters: 10 + (h % 15),
      inspectionActualDate: day(10),
      inspectionCompleted: ['Y', 'N', 'Y'][h % 3],
      evidenceAttachment: h % 2 === 0 ? 'Y' : 'N',
      tier2SupplierCode: 7000 + (h % 900),
      tier2SupplierName: `Tier-2 Supplier ${String.fromCharCode(65 + (h % 20))}`,
      ifTier2StatusIsBlank: 'New (Unaudited)',
      ppapStatus: ['Approved', 'Pending'][h % 2],
      pendingAt: ['PIC', 'SIC', 'DPM', 'DDVM', 'DVM', 'DVM-SMC'][h % 6],
      ifmCheckSheetStatus: ['Submitted by vendor', 'Approved by MSIL'][h % 2],
      applicabilityAArAArF: 'Y',
      uploadedInSapSmir: ['Y', 'N', 'Y'][h % 3],
      ppvtMsilScopeVolume: 100 + (h % 400),
      ppvtMsilScopeStatus: ['OK', 'NG'][h % 2],
      ppvtMsilScopePlannedDateActualDate: `${day(5)} / ${day(12)}`,
      specMeetingTimeliness: ['On time', 'Delayed'][h % 2]
    }
  }
}

export async function fetchFromEdoc(docNo: string): Promise<{ success: boolean; data?: any; error?: string }> {
  await delay(500)

  if (!docNo || docNo.trim() === '') {
    return { success: false, error: 'E-Doc tracking number cannot be empty.' }
  }

  // Generate plausible deviation info
  const idHash = docNo.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0)
  const statusOptions = ['Accept', 'Pending', 'Reject'] as const
  const finalStatus = statusOptions[idHash % 3]

  return {
    success: true,
    data: {
      eDocNumber: docNo,
      deviationStatus: finalStatus,
      raisedBy: 'PIC-AUTO',
      approvalDate: finalStatus === 'Accept' ? '2026-10-14' : null,
      notes: 'Automated lookup successful from E-Doc.'
    }
  }
}

export async function fetchFromRegApp(partNo: string): Promise<{ success: boolean; data?: any; error?: string }> {
  await delay(500)

  return {
    success: true,
    data: {
      uploadedInRegulatoryApp: 'Y',
      certNo: `REG-CERT-${partNo}-2026`,
      status: 'Approved',
      validUntil: '2029-12-31',
      homologationRequired: true
    }
  }
}

/**
 * Seed entries, pruned to the current activity definitions. The blueprints are generated from the client's
 * field-validation spreadsheet and can change; any seeded value (or field meta) whose key no longer exists on
 * the entry's activity is dropped so stale keys never linger. Entry shells, states and history are kept so the
 * demo still shows Approved / Submitted / Sent back / Draft rows.
 */
function pruneEntryValues(entries: ActivityEntry[], defs: ActivityDefinition[]): ActivityEntry[] {
  const keysByActivity = new Map(defs.map((a) => [a.id, new Set(a.fields.map((f) => f.key))]))
  return entries.map((e) => {
    const keys = keysByActivity.get(e.activityId)
    if (!keys) return e
    const values = Object.fromEntries(Object.entries(e.values).filter(([k]) => keys.has(k)))
    const fieldMeta = e.fieldMeta ? Object.fromEntries(Object.entries(e.fieldMeta).filter(([k]) => keys.has(k))) : undefined
    return { ...e, values, ...(fieldMeta ? { fieldMeta } : {}) }
  })
}

export const SEED_ENTRIES: ActivityEntry[] = pruneEntryValues(RAW_SEED_ENTRIES, ALL_BLUEPRINTS)
