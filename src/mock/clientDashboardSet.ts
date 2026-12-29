/**
 * Seed data (client, Dec 17–18; as configuration, Dec 22): MSIL's dashboard set — its menu, the tracker activity each page
 * shows, and every value a page reads for a part, as dashboard formulas (src/engine/dashFormula). This is the default of
 * Governance → Dashboard Builder; every page can be set back to it there.
 *
 * Rules agreed with the client (Dec 17), on every page:
 *   - the PIC's (MSIL's) result counts; where MSIL has not given its result yet, the part is pending;
 *   - "delayed" is against the model's MRD of the page's trial (PP / MPP / Pilot-SOP);
 *   - a correction counts as NG until MSIL closes it OK.
 * Where the field check (Dec 18) left a question open, a page follows the suggested answer and says so in its notes.
 */
import type { DashboardSet, DashFeed, DashPage } from '../domain/dashboards'

const f = String.raw
/** A feed: key = formula (optionally `when` / `each` / a note). */
const v = (key: string, formula: string, more: Omit<DashFeed, 'key' | 'formula'> = {}): DashFeed => ({ key, formula, ...more })

// ── Shared pieces of formula ─────────────────────────────────────────────────────────────────────────────────────────
/** The tracker's SOR classifications → the pages' point categories. */
const SOR_CLASS = (x: string) => f`MAP(TEXT(${x}), "Alt Control", "alt", "Cost Up", "cost", "Denial", "vden", "Not Feasible", "nfeas")`

// ── PP trial ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Parts Drawing Confirmation (pp-1): drawing status, planned and actual availability, MSIL / Proprietary. */
const partsDrawing: DashFeed[] = [
  v('_app', f`AND(NOT({#notApplicable}), {drawing_applicability} != "N")`, { note: 'Applicable: not marked N/A and drawing applicability not N' }),
  v('cat', f`{part_classification}`, { when: f`OR({part_classification} = "MSIL", {part_classification} = "Proprietary")`, note: 'MSIL / Proprietary from Part classification' }),
  // Q2 (suggested): the Final drawing decides; the Spec drawing only while the Final one is not given.
  v('_field', f`IF(FILLED({final_drawing_availability}), "final_drawing_availability", "spec_drawing_availability")`),
  v('_avail', f`IF(FILLED({final_drawing_availability}), {final_drawing_availability}, {spec_drawing_availability})`, { note: 'Final drawing decides; the Spec drawing while the Final one is not given (Q2)' }),
  v('status', f`IFS(NOT({$_app}), "Not Applicable", {$_avail} = "Available", "Available", {$_avail} = "Not Available", "Not Available", "TBC")`),
  v('planned', f`IF(NOT({$_app}), NULL, COALESCE(DAYS(IF({$cat} = "Proprietary", {target_date_proprietary_part}, {target_date_msil_drawing})), DAYS({#plannedEnd})))`),
  // Q3: no actual-date field yet — the day the availability was set to Available (its change history).
  v('actual', f`IF({$status} = "Available", COALESCE(DAYS(SETON({$_field}, "Available")), 0), NULL)`, { note: 'The day the drawing was marked Available (Q3)' }),
]

/** Spec Meeting Confirmation (pp-2): meeting category and status. */
const specMeeting: DashFeed[] = [
  v('_tech', f`MATCHES({tech_meeting_status}, "^Y")`),
  v('_proc', f`{process_meeting} = "Y"`),
  v('_st', f`TEXT({spec_meeting_status})`),
  // Q5 (suggested): "Data Pending Updating" is the dashboard's Data Update Pending. Q4: a tech-only meeting counts as Process + Tech.
  v('specCat', f`IFS(OR({#notApplicable}, {spec_meeting_applicability} = "Not applicable"), "Not Applicable",
    OR({spec_meeting_applicability} = "Data update pending", {$_st} = "Data Pending Updating", NOT({#entry})), "Data Update Pending",
    OR({$_proc}, {$_tech}), IF(AND({$_proc}, NOT({$_tech})), "Process Only", "Process + Tech"), "Not Applicable")`),
  v('meeting', f`IF(OR({$specCat} = "Process + Tech", {$specCat} = "Process Only"), IFS({$_st} = "Approved", "Approved", OR(NOT({$_st}), {$_st} = "Not Initiated"), "Not Initiated", "Pending"), NULL)`),
  v('planned', f`DAYS(COALESCE({planned_finish_date}, {#plannedEnd}))`),
  v('actual', f`DAYS(COALESCE({sap_actual_end_date}, {enovia_actual_end_date}))`),
]

/** SOR Status (pp-3): points raised per part, resolved into one category each; open until resolved. */
const sorStatus: DashFeed[] = [
  ...['asis', 'alt', 'cost', 'vden', 'nfeas', 'spna'].map((k) => v(k, '0')),
  v('sorApp', f`NOT({#notApplicable})`),
  v('raised', f`IF({$sorApp}, SUM(ROWS({sor_categories}), NUM({.total})), 0)`),
  v('_go', f`AND({$sorApp}, {#sent})`),
  v('asis', f`IF({$_go}, SUM(ROWS({sor_categories}), NUM({.agree})), 0)`),
  v('spna', f`IF({$_go}, SUM(ROWS({sor_categories}), NUM({.not_applicable})), 0)`),
  // A disagreed point is resolved once MSIL (the PIC) has accepted it with its classification. Q6: Alternate Control counts as agreed.
  v('_acc', f`IF({$_go}, EACH(FILTER(ROWS({disagreed_points}), AND(${SOR_CLASS('{.classification}')} != NULL, {.pic_decision} = "Accept")), ${SOR_CLASS('{.classification}')}), LIST())`),
  ...['alt', 'cost', 'vden', 'nfeas'].map((k) => v(k, f`COUNT({$_acc}, {.} = "${k}")`)),
  v('_done', f`LEN({$_acc}) + {$asis} + {$spna}`),
  v('open', f`MAX(0, {$raised} - {$_done})`),
  v('review', f`IFS(NOT({$sorApp}), NULL, OR(NOT({#sent}), {$_done} = 0), "Pending", {$open} = 0, "Completed", "In Progress")`),
  v('agreed', f`{$asis} + {$alt}`),
  v('disagreed', f`{$cost} + {$vden} + {$nfeas}`),
  v('appPts', f`{$raised} - {$spna}`),
]

/** Tier 2 Compilation (pp-4): each part's Tier-2 supplier and its class. BOM status and new Tier-2 audits: not in the tracker (Q7, Q9). */
const T2_CLASS = (r: string) => f`IFS(OR(GET(${r}, "rag") = "Red", GET(${r}, "rag") = "Yellow", GET(${r}, "rag") = "Green"), GET(${r}, "rag"), MATCHES(GET(${r}, "others_status"), "^New"), "New", "Other")`
const tier2: DashFeed[] = [
  // Q8 (suggested): one row per part — the supplier with the worst class.
  v('_sup', f`FIRST(SORTBY(FILTER(ROWS({tier_2_suppliers}), OR(FILLED({.code}), FILLED({.name}))), INDEXOF(LIST("Red", "Yellow", "New", "Green", "Other"), ${T2_CLASS('{.}')})))`),
  v('_ok', f`AND({$_sup} != NULL, ISLIST(PAGE("T2")), PAGE("T2BY") != NULL)`),
  v('_code', f`"T2-" & TEXT(COALESCE(GET({$_sup}, "code"), GET({$_sup}, "name")))`, { when: f`{$_ok}` }),
  // The page's list of Tier-2 suppliers: one each, the first part to name it gives its class.
  v('_ven', f`REGISTER("T2", "T2BY", {$_code}, OBJ("code", {$_code}, "name", TEXT(COALESCE(GET({$_sup}, "name"), GET({$_sup}, "code"))), "cls", ${T2_CLASS('{$_sup}')}, "audit", NULL, "res", NULL, "model", {$model}, "dept", {$dept}))`, { when: f`{$_ok}` }),
  v('t2', f`IF({$_ok}, {$_code}, NULL)`),
  v('t2name', f`GET({$_ven}, "name")`),
  v('t2cls', f`GET({$_ven}, "cls")`),
  v('t2audit', f`GET({$_ven}, "audit")`),
  v('t2res', f`GET({$_ven}, "res")`),
]

/** Newness & Mizenboshi (pp-6): newness rank and Mizenboshi points (accepted / rejected / pending). */
const MZ = (c: string) => f`IF({$_go}, IF(ISBLANK({count_${c}}), SUM({$_mz}, NUM({.${c}})), NUM({count_${c}})), 0)`
const newness: DashFeed[] = [
  // Q10 (suggested): a combined score ranks by its highest number; a part without a score is not applicable.
  v('_ranks', f`FILTER(EACH(SPLIT(TEXT({newness_score}), "+"), NUM({.})), AND({.} >= 1, {.} <= 5))`),
  v('newApp', f`AND(NOT({#notApplicable}), LEN({$_ranks}) > 0)`),
  v('rank', f`IF({$newApp}, MAX({$_ranks}), NULL)`),
  v('_go', f`AND({$newApp}, {$rank} >= 3)`),
  v('_mz', f`ROWS({mizenboshi_item_status})`),
  v('acc', MZ('accepted')), v('rej', MZ('rejected')), v('pend', MZ('pending')),
  v('pts', f`IF({$_go}, MAX(NUM({count_of_mizenboshi_items}), {$acc} + {$rej} + {$pend}), 0)`),
  v('ptsNA', f`IF({$_go}, {$pts} - ({$acc} + {$rej} + {$pend}), 0)`),
  v('appPts', f`{$acc} + {$rej} + {$pend}`),
  v('accPct', f`IF({$appPts}, ROUND({$acc} / {$appPts} * 100), NULL)`),
  v('rankLabel', f`IFS(NOT({$newApp}), "Not applicable", {$rank} >= 3, "Rank " & {$rank}, "Rank 1–2")`),
]

/** OT Status (pp-9): OT / Non-OT, OT status, plan and actual dates, delay and Non-OT category, deviation. */
const OT_CAT = (table: string) => f`COALESCE(PAGEKEY("OCAT", GET(FIRST(ROWS({${table}}), FILLED({.reason})), "reason")), "oth")`
const otStatus: DashFeed[] = [
  v('mrd', f`{#mrd}`, { when: f`ISNUMBER({#mrd})` }),
  // Non-OT only once MSIL has judged it so; until then the part is OT, pending (rule: the PIC's result counts).
  v('ot', f`{ot_msil_status} != "Non-OT"`),
  v('otPlan', f`IF({$ot}, DAYS(COALESCE({ot_planned_date}, {#plannedEnd})), NULL)`),
  v('_actual', f`DAYS(COALESCE({actual_ot_date}, GET(LAST(ROWS({ot_check})), "actual_date")))`),
  v('otDate', f`IF(AND({$ot}, {ot_msil_status} = "OT", {$_actual} != NULL), {$_actual}, NULL)`),
  v('otSt', f`IF(NOT({$ot}), NULL, IFS(AND({ot_msil_status} = "OT", {$_actual} != NULL), "OT Completed", AND({ot_status} = "OT", {$_actual} != NULL), "Verification Pending", "Pending"))`),
  v('dev', f`AND(NOT({$ot}), {deviation_raised} = "Yes")`),
  v('otDelay', f`IF(NOT({$ot}), FALSE, AND(ISNUMBER({$mrd}), IF({$otSt} = "OT Completed", {$otDate} > {$mrd}, OR(IF({$otPlan} = NULL, FALSE, {$otPlan} > {$mrd}), {$mrd} < 0))))`),
  // A delay without a reason given yet counts under Others.
  v('oCat', f`IFS(NOT({$ot}), ${OT_CAT('non_ot_rows')}, {$otDelay}, ${OT_CAT('ot_delay_reason')}, NULL)`),
]
/** OT Go Ahead (pp-9, OT Status's first view): applicable parts = those needing MSIL's tool go-ahead. */
const otGoAhead: DashFeed[] = [
  ...otStatus,
  v('ot', f`AND(NOT({#notApplicable}), {applicability_of_msil_tool_go_ahead} != "N")`),
]
/** Q11 (suggested): the tracker's Non-OT reason "OT plan date > system defined target date" is a category of its own. */
const otSetup = [
  f`IF(COUNT(PAGE("OCAT"), GET({.}, 0) = "sys") = 0, INSERTAT("OCAT", 0 - 1, LIST("sys", "OT Plan Date > System Defined Target Date", "bad")), NULL)`,
  f`SETKEY("CATL", "sys", "OT Plan Date > System Defined Target Date")`,
]

/** Part Inspection with Deviation Status (pp-11): first inspection, final result, NG reason, correction / deviation. */
const partInspection: DashFeed[] = [
  v('_first', f`COALESCE(FIRST(ROWS({first_inspection})), OBJ())`),
  v('_points', f`ROWS({ng_rows})`),
  v('iApp', f`AND(NOT({#notApplicable}), {inspection_applicability} != "No", {inspection_applicability} != "N")`),
  // Client, Dec 17: an inspection is done once MSIL (the PIC) has given its result; the vendor's alone leaves it pending.
  v('idone', f`AND({$iApp}, FILLED(GET({$_first}, "msil_status")))`),
  v('planned', f`DAYS(COALESCE(GET({$_first}, "target_date"), {#plannedEnd}))`),
  // Client, Dec 17: "delayed beyond MRD" is against the model's MRD of the page's trial (PP / MPP / Pilot-SOP).
  v('deadline', f`{#mrd}`),
  v('actual', f`IF({$idone}, DAYS(GET({$_first}, "msil_date")), NULL)`),
  // The PIC's latest result (NG while a correction is open, OK once closed OK), else its first-inspection result.
  v('_result', f`TEXT(COALESCE({inspection_status}, GET({$_first}, "msil_status")))`),
  v('res', f`IF({$idone}, IF(OR({$_result} = "OK", {$_result} = "NG"), {$_result}, NULL), NULL)`),
  v('first', f`AND({$idone}, GET({$_first}, "msil_status") = "OK")`),
  v('_firstNg', f`FIRST({$_points})`),
  v('reason', f`IF(AND({$idone}, NOT({$first}), {$_firstNg}), COALESCE(MAP(TEXT(GET({$_firstNg}, "cat")), "Appearance", "Appearance", "Dimension", "Dimension", "Dimensional", "Dimension", "Material", "Material", "Performance", "Performance", "Functional", "Performance", "Regulation", "Regulation", "Regulatory", "Regulation"), "Dimension"), NULL)`),
  v('route', f`IF(AND({$idone}, NOT({$first})), IF({deviation_raised} = "Yes", "Deviation", "Correction"), NULL)`),
  v('dev', f`IF({$route} = "Deviation", IF({deviation_approval_status} = "Approved", "Received", "Pending"), NULL)`),
  v('_open', f`LAST({$_points}, NOT(MATCHES({.pt_status}, "^Closed")))`),
  v('concern', f`IF(AND({$res} = "NG", {$_open}), TEXT(COALESCE(GET({$_open}, "obs"), GET({$_open}, "cat"))), NULL)`),
  v('action', f`IF(AND({$res} = "NG", {$_open}), EITHER(TEXT(GET({$_open}, "plan")), NULL), NULL)`),
  v('target', f`IF(AND({$res} = "NG", {$_open}), EITHER(TEXT(GET({$_open}, "pt_due")), NULL), NULL)`),
  v('inspDelayed', f`AND({$iApp}, NOT({$idone}), COALESCE({$deadline}, 1) < 0)`),
  v('corrDelayed', f`AND({$res} = "NG", {$route} = "Correction", COALESCE({$deadline}, 1) < 0)`),
  v('istat', f`IFS(NOT({$iApp}), "Not applicable", NOT({$idone}), "Pending", COALESCE({$res}, "Pending"))`),
]

/** Part List with Deviation & Special Parts (pp-16): deviations by type, special parts, corrected part. */
const partList: DashFeed[] = [
  v('special', f`{special_part_applicability} = "Y"`),
  // Q12: the tracker keeps the deviations as one text list — each type named in it is one deviation, with the part's status.
  v('_text', f`TEXT({deviation_list})`),
  v('_st', f`IFS({deviation_status} = "Approved", "NG", {deviation_status} = "Rejected", NULL, "Pending Approval")`),
  v('devs', f`IF(AND({$_st}, MATCHES({$_text}, "\S")), EACH(FILTER(LIST(LIST("lab", "lab"), LIST("ins", "inspect"), LIST("sma", "sheet\s*metal|accuracy"), LIST("ot", "\bOT\b|off[\s-]*tool")), MATCHES({$_text}, GET({.}, 1), "i")), OBJ("type", GET({.}, 0), "st", {$_st})), LIST())`),
  v('sup', f`COUNT({$devs}, GET({.}, "st") = "NG") > 0`),
  v('_end', f`GET(COALESCE(PAGE("PP_END"), OBJ()), {$model})`),
  v('corr', f`IF({$sup}, DAYS({correction_timeline}), NULL)`),
  v('corrWhen', f`IF(AND({$sup}, {$corr} != NULL, ISNUMBER({$_end})), IF({$corr} <= {$_end}, "Before", "After"), NULL)`),
  // Q13: no re-verification result in the tracker yet — pending.
  v('rv', f`IF({$sup}, "Pending", NULL)`),
]

// ── MPP ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** SOR Adherence Confirmation (mpp-12): agreed and disagreed SOR points followed up for implementation. */
const DIS_CAT = f`COALESCE(${SOR_CLASS('{.pp_classification}')}, "cost")`
const IMPL_ST = f`IFS({.status} = "Implemented", "Implemented", {.status} = "Not implemented", "Carry Forward", "In Progress")`
const PTS = (cond: string) => f`COUNT({$pts}, ${cond})`
const sorAdherence: DashFeed[] = [
  ...['asis', 'alt', 'cost', 'vden', 'nfeas', 'spna'].map((k) => v(k, '0')),
  v('_sum', f`ROWS({adherence_summary})`),
  v('_dis', f`ROWS({disagreed_points})`),
  v('sorApp', f`NOT({#notApplicable})`),
  // The SOR Status part of the page: the points per category, from the adherence summary (agreed, N/A) and the disagreed points (their PP classification).
  v('raised', f`IF({$sorApp}, SUM({$_sum}, NUM({.sor_total})), 0)`),
  v('spna', f`SUM({$_sum}, NUM({.na_total}))`),
  v('asis', f`SUM({$_sum}, NUM({.agreed_total}))`),
  v('_disCat', f`EACH({$_dis}, ${DIS_CAT})`),
  ...['alt', 'cost', 'vden', 'nfeas'].map((k) => v(k, f`COUNT({$_disCat}, {.} = "${k}")`)),
  v('agreed', f`{$asis} + {$alt}`),
  v('disagreed', f`{$cost} + {$vden} + {$nfeas}`),
  v('appPts', f`{$raised} - {$spna}`),
  v('open', f`MAX(0, {$appPts} - {$agreed} - {$disagreed})`),
  v('review', f`IFS(NOT({$sorApp}), NULL, NOT({#sent}), "Pending", {$open} = 0, "Completed", "In Progress")`),
  // Implementation: agreed points implemented / under implementation (summary counts); disagreed points by their status.
  // Q16 (suggested): "Not implemented" is the dashboard's Carry Forward From PP. Q17: no implementation date yet — a point
  // counts as implemented within MRD only while the MRD has not passed.
  v('_inMrd', f`AND(ISNUMBER({#mrd}), {#mrd} >= 0)`),
  v('pts', f`JOIN(
    REPEAT(SUM({$_sum}, NUM({.agreed_impl})), OBJ("cat", "asis", "grp", "Agreed", "st", "Implemented", "d", NULL, "ok", {$_inMrd})),
    REPEAT(SUM({$_sum}, NUM({.agreed_under})), OBJ("cat", "asis", "grp", "Agreed", "st", "In Progress", "d", NULL, "ok", FALSE)),
    EACH({$_dis}, OBJ("cat", ${DIS_CAT}, "grp", IF(${DIS_CAT} = "alt", "Agreed", "Disagreed"), "st", ${IMPL_ST}, "d", NULL, "ok", AND(${IMPL_ST} = "Implemented", {$_inMrd}))))`),
  ...([['asis', 'iAsis'], ['alt', 'iAlt'], ['cost', 'iCost'], ['nfeas', 'iNf'], ['vden', 'iVd']] as const).map(([c, k]) => v(k, PTS(f`AND({.cat} = "${c}", {.st} = "Implemented")`))),
  v('im', PTS(f`{.st} = "Implemented"`)),
  v('ip', PTS(f`{.st} = "In Progress"`)),
  v('cf', PTS(f`{.st} = "Carry Forward"`)),
  v('notIm', f`{$appPts} - {$im}`),
  v('aI', PTS(f`AND({.grp} = "Agreed", {.st} = "Implemented")`)),
  v('aP', PTS(f`AND({.grp} = "Agreed", {.st} = "In Progress")`)),
  v('dI', PTS(f`AND({.grp} = "Disagreed", {.st} = "Implemented")`)),
  v('dP', PTS(f`AND({.grp} = "Disagreed", {.st} = "In Progress")`)),
  v('dCF', f`{$cf}`),
  v('imW', PTS(f`AND({.st} = "Implemented", {.ok})`)),
  v('imB', f`{$im} - {$imW}`),
  v('dApp', f`{$cost} + {$vden} + {$nfeas}`),
  v('delta', f`{$iVd}`),
]

/** Process Audit Status (mpp-5): planned and done audits, NG observations with their closure against target. */
const NG_ST = f`IF(GET({.}, "c") != NULL, IF(OR(GET({.}, "t") = NULL, GET({.}, "c") <= GET({.}, "t")), "on", "late"), IF(OR(GET({.}, "t") = NULL, GET({.}, "t") >= 0), "open", "ovd"))`
const processAudit: DashFeed[] = [
  // Q14 (suggested): one audit per part.
  v('paPlan', f`IF({#notApplicable}, 0, 1)`),
  v('paAct', f`IF(AND({$paPlan}, OR({audit_completed_pending} = "Completed", FILLED({audit_actual_date}))), 1, 0)`),
  v('_raised', f`DAYS({audit_actual_date})`),
  // Closed once MSIL (the PIC) accepts the closure.
  v('_obs', f`EACH(FILTER(ROWS({ng_observations}), FILLED({.observation})), OBJ("t", DAYS(COALESCE({.revised_target_date}, {.target_date})), "c", IF({.pic_closure_decision} = "Accept", DAYS(COALESCE({.pic_closed_on}, {.closure_date})), NULL), "desc", TEXT({.observation})))`),
  // Each observation joins the page's list of every NG observation (numbered in order).
  v('ngs', f`EACH({$_obs}, APPEND("NGS", OBJ("id", "NG-" & PAD(LEN(PAGE("NGS")) + 1, 4), "p", {#part}, "raised", COALESCE({$_raised}, 0), "target", GET({.}, "t"), "closed", GET({.}, "c"), "st", ${NG_ST}, "desc", GET({.}, "desc"))))`),
  v('ngN', f`LEN({$ngs})`),
  v('ngOn', f`COUNT({$ngs}, {.st} = "on")`),
  v('ngLate', f`COUNT({$ngs}, {.st} = "late")`),
  v('ngOpen', f`COUNT({$ngs}, {.st} = "open")`),
  v('ngOvd', f`COUNT({$ngs}, {.st} = "ovd")`),
  v('ngCl', f`{$ngOn} + {$ngLate}`),
]

/** Homologation Marking Confirmation (mpp-7): applicability, camera, camera implementation and MSIL's verification. */
const homologation: DashFeed[] = [
  v('_last', f`LAST(ROWS({camera_status}))`),
  v('hApp', f`AND(NOT({#notApplicable}), {homologation_applicable} = "Y")`),
  v('mApp', f`AND({$hApp}, {regulatory_marking_applicable} = "Y")`),
  // Q22: "Camera Available" = a camera is in place (Camera available = Y) or one is being put in (considered = Yes).
  v('_planned', f`GET({$_last}, "considered") = "Yes"`),
  v('cam', f`IF(NOT({$hApp}), NULL, IFS(OR({camera_available} = "Y", {$_planned}), "Available", {camera_available} = "N", "Not Available", NULL))`),
  v('_direct', f`AND({$cam} = "Available", {camera_available} = "Y", NOT({$_planned}))`),
  v('_cycle', f`AND({$cam} = "Available", NOT({$_direct}))`),
  v('iTgt', f`IF({$_cycle}, COALESCE(DAYS(COALESCE(GET({$_last}, "revised_target_date"), GET({$_last}, "impl_target_date"), GET({$_last}, "consider_target_date"))), IF(ISNUMBER({#mrd}), {#mrd}, NULL)), NULL)`),
  v('iDate', 'NULL'),
  // The vendor's "implemented" completes it; MSIL's verification is the Verification Completed part of it. Q15: no implementation date yet.
  v('_done', f`GET({$_last}, "implemented") = "Yes"`),
  v('iVer', f`IFS({$_direct}, TRUE, {$_cycle}, AND({$_done}, OR(GET({$_last}, "msil_verification") = "Implemented", {msil_verification_latest} = "Implemented")), FALSE)`),
  v('iSt', f`IFS({$_direct}, "Completed", {$_cycle}, IFS({$_done}, "Completed", AND({$iTgt} != NULL, {$iTgt} < 0), "Overdue", "Pending"), NULL)`),
  v('hA', f`IF({$hApp}, 1, 0)`),
  v('mA', f`IF({$mApp}, 1, 0)`),
  v('camY', f`IF({$cam} = "Available", 1, 0)`),
  v('camN', f`IF({$cam} = "Not Available", 1, 0)`),
  v('iC', f`IF({$iSt} = "Completed", 1, 0)`),
  v('iP', f`IF(OR({$iSt} = "Pending", {$iSt} = "Overdue"), 1, 0)`),
  v('iO', f`IF({$iSt} = "Overdue", 1, 0)`),
  v('iV', f`IF({$iVer}, 1, 0)`),
  v('one', '1'),
]

/** OTOP Status (mpp-1): OTOP / Non-OTOP, delay cases, Non-OTOP readiness gap, reason, schedule and deviation. */
const NOT_OTOP = { when: f`NOT({$o.otop})` }
const IS_OTOP = { when: f`{$o.otop}` }
const otopMpp: DashFeed[] = [
  v('o', 'OBJ()'),
  // ECN: known from the Non-OTOP reasons ("due to ECN"); a part without one is Non ECN.
  v('ecnC', f`IF(COUNT(ROWS({non_otop_reasons}), {.due_to_ecn} = "Y") > 0, "ECN", "Non ECN")`),
  v('o.otop', f`{otop_msil_status} != "Non-OTOP"`),
  v('_m', f`IF(ISNUMBER({#mrd}), {#mrd}, 0)`),
  v('o.tgt', f`{$_m} - 14`),
  v('o.plan', f`DAYS(COALESCE({otop_planned_end_date}, {#plannedEnd}))`, IS_OTOP),
  v('o.dly', f`AND({$o.plan} != NULL, {$o.plan} > {$o.tgt}, {$o.plan} < {$_m})`, IS_OTOP),
  // Q18: the tracker's delay reasons map to the dashboard's by name; one it doesn't have is left out of the breakdown.
  v('o.dr', f`IF({$o.dly}, PAGEKEY("REASON", GET(FIRST(ROWS({otop_delay_reason}), FILLED({.reason})), "reason")), NULL)`, IS_OTOP),
  v('o.done', f`IF({otop_msil_status} = "OTOP", DAYS(COALESCE({otop_actual_end_date}, {otop_latest_actual})), NULL)`, IS_OTOP),
  v('_nr', f`TEXT({otop_nonotop_reason})`),
  v('_brk', f`EACH(ROWS({non_otop_reasons}), {.breakup})`),
  v('o.nrd', f`IFS(OR(MATCHES({$_nr}, "Tool & Process"), AND(COUNT({$_brk}, {.} = "Tool Not Ready") > 0, COUNT({$_brk}, {.} = "Process Not Ready") > 0)), "bnr",
    OR(MATCHES({$_nr}, "Process"), COUNT({$_brk}, {.} = "Process Not Ready") > 0), "pnr", "tnr")`, NOT_OTOP),
  v('_firstNr', f`GET(FIRST(ROWS({non_otop_reasons}), FILLED({.nonotop_reason})), "nonotop_reason")`),
  v('o.nr', f`PAGEKEY("REASON", IF(ISLIST({$_firstNr}), GET({$_firstNr}, 0), {$_firstNr}))`, NOT_OTOP),
  v('o.sched', f`DAYS({otop_next_target})`, NOT_OTOP),
  v('o.sna', f`{$o.sched} = NULL`, NOT_OTOP),
  v('o.devS', f`IF(OR({deviation_approval_status} = "Approved", {deviation_approval_status} = "Pending", {deviation_approval_status} = "Rejected"), {deviation_approval_status}, "Pending")`, NOT_OTOP),
  // OTOP Status Alignment: the vendor declared OTOP, MSIL judged Non-OTOP.
  v('o.vOtop', f`AND(NOT({$o.otop}), {otop_status} = "OTOP")`),
  v('_ec', f`{$ecnC} = "ECN"`),
  v('one', '1'),
  v('ecP', f`IF({$_ec}, 1, 0)`),
  v('necP', f`IF(NOT({$_ec}), 1, 0)`),
  v('eo', f`IF({$o.otop}, 1, 0)`),
  v('en', f`IF(NOT({$o.otop}), 1, 0)`),
  v('nE', f`IF(AND(NOT({$o.otop}), {$_ec}), 1, 0)`),
  v('nN', f`IF(AND(NOT({$o.otop}), NOT({$_ec})), 1, 0)`),
  v('edR', f`{$en}`),
  v('edA', f`IF({$o.devS} = "Approved", 1, 0)`),
  v('edP', f`IF({$o.devS} = "Pending", 1, 0)`),
  v('edJ', f`IF({$o.devS} = "Rejected", 1, 0)`),
  v('edy', f`IF({$o.dly}, 1, 0)`),
  v('{0}', f`IF(AND(NOT({$o.otop}), {$o.nrd} = GET({.}, 0)), 1, 0)`, { each: f`PAGE("NRD")`, note: 'One count per readiness gap of the page' }),
  v('esna', f`IF(AND(NOT({$o.otop}), {$o.sna}), 1, 0)`),
  v('esby', f`IF(AND(NOT({$o.otop}), NOT({$o.sna})), 1, 0)`),
  v('n_{0}', f`IF(AND(NOT({$o.otop}), {$o.nr} = GET({.}, 0)), 1, 0)`, { each: f`PAGE("REASON")`, note: 'Non-OTOP parts per reason of the page' }),
  v('d_{0}', f`IF(AND({$o.dly}, {$o.dr} = GET({.}, 0)), 1, 0)`, { each: f`PAGE("REASON")`, note: 'Delayed parts per reason of the page' }),
  v('evm', f`IF({$o.vOtop}, 1, 0)`),
]

// ── Pilot / SOP ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** PPVT Confirmation (sop-15d): scope, PPVT result, NG concern, MSIL's requirement and the NG correction. */
const ppvt: DashFeed[] = [
  // A part without a scope yet counts under Vendor scope (the vendor's PPVT comes first in both).
  v('_msil', f`{scope} = "MSIL scope"`),
  v('sc', f`IF({$_msil}, "MSIL", "Vendor")`),
  // The PPVT result as MSIL has it (rule: MSIL's result counts): the first round on MSIL's "Re-PPVT / Countermeasure
  // Verification / OK As it Is" list — its status once the round reached MSIL (both scopes). Pending until then.
  // A round without a requirement (OK) counts once MSIL has it: MSIL's own PPVT (MSIL scope), or the case closed by MSIL (Vendor scope).
  v('_judged', f`FIRST(ROWS({msil_requirement}), FILLED({.shown_status}))`),
  v('_ownRows', f`ROWS(IF({$_msil}, {msil_ppvt}, {vendor_ppvt}))`),
  v('_own', f`FIRST({$_ownRows}, FILLED({.overall_status}))`),
  v('_closed', f`OR({#status} = "Approved", {cycle_status} = "Closed")`),
  v('_ov', f`TEXT(COALESCE(GET({$_judged}, "shown_status"), IF(AND({$_own}, OR({$_msil}, AND({$_closed}, GET({$_own}, "overall_status") = "OK"))), GET({$_own}, "overall_status"), "")))`),
  v('_first', f`FIRST(ROWS(IF(AND({$_msil}, COUNT(ROWS({msil_ppvt}), FILLED({.ppvt_actual_date})) > 0), {msil_ppvt}, {vendor_ppvt})), FILLED({.ppvt_actual_date}))`),
  v('pvd', f`IF(AND({$_ov}, {$_first}), DAYS(GET({$_first}, "ppvt_actual_date")), NULL)`),
  v('st', f`IFS(NOT({$_ov}), NULL, {$_ov} = "OK", "OK", "NG")`),
  v('_ng', f`{$st} = "NG"`),
  // Q19 (suggested): "Both NG" counts under Quality and under Capacity.
  v('_q', f`AND({$_ng}, OR({$_ov} = "Quality NG", {$_ov} = "Both NG"))`),
  v('_cap', f`AND({$_ng}, OR({$_ov} = "Capacity NG", {$_ov} = "Both NG"))`),
  v('cat', f`IF({$_ng}, IFS(AND({$_q}, {$_cap}), "Quality & Capacity", {$_q}, "Quality", "Capacity"), NULL)`),
  v('cr', f`IF({$_ng}, MAP(TEXT(GET(LAST(ROWS({msil_requirement}), FILLED({.requirement})), "requirement")), "Re-PPVT", "Re-PPVT", "Counter Measure Verification", "Counter Measure Verification", "OK As It Is", "OK As-Is"), NULL)`),
  v('_tg', f`FILTER(LIST(DAYS(GET({$_first}, "quality_target_date")), DAYS(GET({$_first}, "capacity_target_date"))), {.} != NULL)`),
  v('tgt', f`IF(AND({$_ng}, LEN({$_tg}) > 0), MIN({$_tg}), NULL)`),
  // Corrected once the latest PPVT round is OK (or MSIL closed the cycle): on the closure date, else that round's date.
  v('cor', f`IF(AND({$_ng}, OR({all_ok} = "Yes", {cycle_status} = "Closed")), MIN(0, COALESCE(DAYS({closure_date}), DAYS(GET(LAST({$_ownRows}), "ppvt_actual_date")), 0)), NULL)`),
  v('one', '1'),
  v('ven', f`IF({$sc} = "Vendor", 1, 0)`),
  v('msil', f`IF({$sc} = "MSIL", 1, 0)`),
  v('ok', f`IF({$st} = "OK", 1, 0)`),
  v('ng', f`IF({$st} = "NG", 1, 0)`),
  v('q', f`IF({$_q}, 1, 0)`),
  v('c', f`IF({$_cap}, 1, 0)`),
  v('rp', f`IF({$cr} = "Re-PPVT", 1, 0)`),
  v('cmv', f`IF({$cr} = "Counter Measure Verification", 1, 0)`),
  v('oka', f`IF({$cr} = "OK As-Is", 1, 0)`),
  v('corr', f`IF(AND({$ng}, {$cor} != NULL), 1, 0)`),
  v('open', f`IF(AND({$ng}, {$cor} = NULL), 1, 0)`),
  v('ovd', f`IF(AND({$open}, {$tgt} != NULL, {$tgt} < 0), 1, 0)`),
  // No PPVT result yet: pending.
  v('dn', f`IF(OR({$ok}, {$corr}), 1, 0)`),
  v('pd', f`IF(NOT({$dn}), 1, 0)`),
  v('cmp', f`IF({$dn}, "Done", "Pending")`),
]

// ── The set ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const page = (file: string, code: string, label: string, more: Partial<DashPage> = {}): DashPage => ({ file, code, label, ...more })
const PID_NOTE = ['Done once MSIL has given its result; delayed against the trial\'s MRD']

export const CLIENT_DASHBOARD_SET: DashboardSet = {
  groups: [
    { name: 'Summary Dashboards', trial: 'PP', trialLabel: 'PP', summary: true, pages: [
      page('new-product-development-trials.html', 'NPD', 'New Product Development Trials'),
      page('divisional-head-review.html', 'DVR', 'Divisional Status'),
      page('department-head-review.html', 'DHR', 'Department Status'),
      page('model-comparator.html', 'CMP', 'Model Comparison'),
    ] },
    { name: 'PP Trial Dashboards', trial: 'PP', trialLabel: 'PP', pages: [
      page('parts-drawing-confirmation_1.html', 'PDC', 'Parts Drawing Confirmation', { activity: 'pp-1', feeds: partsDrawing, notes: ['Actual date: the day the drawing was marked Available (no actual-date field yet)'] }),
      page('spec-meeting-confirmation_1.html', 'SMC', 'Spec Meeting Confirmation', { activity: 'pp-2', feeds: specMeeting, notes: ['"Data Pending Updating" counts as Data Update Pending; a tech-only meeting as Process + Tech'] }),
      page('sor-status.html', 'SOR', 'SOR Status', { activity: 'pp-3', feeds: sorStatus, notes: ['Alternate Control counts as agreed'] }),
      page('tier-2-compilation.html', 'T2', 'Tier 2 Compilation', { activity: 'pp-4', feeds: tier2, setup: [f`CLEAR("T2")`, f`CLEAR("T2BY")`], notes: ['Sample: BOM status and New Tier-2 audit status / result (not in the tracker yet)', 'One supplier per part: the one with the worst class'] }),
      page('newness-mizenboshi-status.html', 'NMZ', 'Newness & Mizenboshi', { activity: 'pp-6', feeds: newness, notes: ['A combined score ranks by its highest number; no score = not applicable'] }),
      page('newness-benchmarking.html', 'NCB', 'Newness Benchmarking'),
      page('dmu-status.html', 'DMU', 'DMU'),
      page('ses-nr-status.html', 'SES', 'SES NR'),
      page('otop-status.html', 'OT', 'OT Status', { activity: 'pp-9', feeds: otStatus, setup: otSetup, notes: ['Not judged by MSIL yet = OT, pending; a delay without a reason counts under Others'] }),
      page('sheet-metal-parts-accuracy-status.html', 'SMA', 'Sheet Metal & Parts Accuracy'),
      page('part-inspection-deviation-status.html', 'PID', 'Part Inspection & Deviation', { activity: 'pp-11', feeds: partInspection, notes: PID_NOTE }),
      page('mis-p-approval.html', 'MIS', 'MIS-P Approval'),
      page('lab-testing-status.html', 'LAB', 'Lab Testing Status'),
      page('bcf-status.html', 'BCF', 'BCF Status'),
      page('colour-parts-check-status.html', 'CPC', 'Colour Parts Check'),
      page('part-list-deviation-special-parts.html', 'PLD', 'Part List With Deviation', { activity: 'pp-16', feeds: partList, notes: ['Deviation types read from the deviation list text; re-verification shown as Pending (not in the tracker yet)'] }),
    ], linked: [
      // OT Status's first view (its "OT Go Ahead" tab).
      page('ot-go-ahead.html', 'OT', 'OT Go Ahead', { activity: 'pp-9', feeds: otGoAhead, setup: otSetup, notes: ['Applicable = MSIL tool go-ahead applicable (blank counts as applicable)'] }),
    ] },
    { name: 'MPP', trial: 'MPP', trialLabel: 'MPP', pages: [
      page('sheet-metal-parts-accuracy-status-mpp.html', 'SMA', 'Sheet Metal & Parts Accuracy'),
      page('part-inspection-deviation-status-mpp.html', 'PID', 'Part Inspection & Deviation', { activity: 'pp-11', feeds: partInspection, notes: PID_NOTE }),
      page('bcf-status-mpp.html', 'BCF', 'BCF Status'),
      page('hinkai-monitoring-closure-status.html', 'HNK', 'PP Trial Hinkai Monitoring & Closure'),
      page('sor-adherence-confirmation.html', 'SAC', 'SOR Adherence Confirmation', { activity: 'mpp-12', feeds: sorAdherence, notes: ['No implementation dates yet: "within MRD" only while the MRD has not passed'] }),
      page('lab-testing-status-mpp.html', 'LAB', 'Lab Testing Status'),
      page('process-audit.html', 'PAU', 'Process Audit Status', { activity: 'mpp-5', feeds: processAudit, setup: [f`CLEAR("NGS")`], notes: ['One audit per part'] }),
      page('process-capability.html', 'PCP', 'Process Capability'),
      page('homologation-marking-confirmation.html', 'HMC', 'Homologation Marking Confirmation', { activity: 'mpp-7', feeds: homologation, notes: ['Camera available = in place or being put in; no implementation date yet'] }),
      page('set-parts-semi-finished-status.html', 'SET', 'Set Part Status'),
      page('spare-kit-part-status.html', 'SPK', 'Spare Kit Part Status'),
      page('misp-revision.html', 'MRV', 'MISP Revision'),
      page('part-list-deviation-special-parts-mpp.html', 'PLD', 'Part List With Deviation & Special Parts List'),
      page('otop-status-mpp.html', 'OTP', 'OTOP Status', { activity: 'mpp-1', feeds: otopMpp, notes: ['ECN known only from Non-OTOP reasons; "Source Selection Delay" is not a tracker reason'] }),
    ] },
    { name: 'Pilot/SOP Trial', trial: 'SOP', trialLabel: 'Pilot/SOP', pages: [
      page('otop-status-ecn-cases.html', 'ECN', 'OTOP Status for ECN Cases'),
      page('sheet-metal-parts-accuracy-status-sop.html', 'SMA', 'Sheet Metal & Parts Accuracy'),
      page('part-inspection-deviation-status-sop.html', 'PID', 'Part Inspection & Deviation'),
      page('mpp-trial-hinkai-monitoring-closure.html', 'HNK', 'MPP Trial Hinkai Monitoring & Closure'),
      page('bcf-status-sop.html', 'BCF', 'BCF Status'),
      page('ppap-file-approval-status.html', 'PPAP', 'PPAP File Approval Status'),
      page('ppvt-confirmation.html', 'PPV', 'PPVT Confirmation', { activity: 'sop-15d', feeds: ppvt, notes: ['Result = the first round as MSIL has it (its requirement list, MSIL\'s own PPVT, or an OK case MSIL closed); pending until then; no scope yet = Vendor scope; Both NG counts under Quality and Capacity'] }),
      page('lab-testing-status-sop.html', 'LAB', 'Lab Testing Status'),
      page('homologation-status-sop.html', 'HMS', 'Homologation Status'),
      page('list-of-limit-sample.html', 'LMS', 'List of Limit Sample'),
      page('ifm-mail-initiation-checklist.html', 'IFM', 'IFM Mail Initiation & Checklist'),
      page('sop-readiness.html', 'SOP', 'Are You Ready Confirmation'),
      page('part-updation-regulatory-app.html', 'REG', 'Part Updation in Regulatory App'),
      page('part-updation-smir-system.html', 'SMR', 'Part Updation in SMIR System'),
      page('part-updation-cpm-system.html', 'CPM', 'Part Updation in CPM Portal'),
    ] },
  ],
  // Every page's part: the tracker's part of the page's activity and trial.
  base: [
    v('id', f`"P-" & PAD({#index} + 1, 3)`),
    v('no', f`{#partNo}`),
    v('name', f`{#partName}`),
    v('model', f`{#model}`),
    v('dept', f`{#section}`, { note: 'The department is the part\'s section (NP1–NP6)' }),
    v('pic', f`{#pic}`),
    v('trial', f`{#trial}`),
    v('vcode', f`{#vendorCode}`),
    v('vname', f`{#vendorName}`),
    // Q1 (suggested): MSIL / Proprietary from Part classification in Parts Drawing Confirmation.
    v('cat', f`IF(OTHER("pp-1", "part_classification") = "Proprietary", "Proprietary", "MSIL")`, { note: 'MSIL / Proprietary from Parts Drawing Confirmation (Q1)' }),
    // Part Category and Part Timestamp: not in the tracker yet (their filters filter nothing, see inertFilters).
    v('pcat', '"A"'),
    v('ptime', '"Before PP"'),
    v('status', f`{#status}`),
    v('planned', f`DAYS({#plannedStart})`),
    v('actual', f`IF({#status} = "Approved", DAYS({#plannedEnd}), NULL)`),
  ],
  summary: {
    // The summary pages' activity keys (their ACTS list) → the tracker's activity, where it has one.
    activities: [
      { key: 'pdc', activity: 'pp-1' }, { key: 'spec', activity: 'pp-2' }, { key: 'sor', activity: 'pp-3' }, { key: 't2', activity: 'pp-4' },
      { key: 'new', activity: 'pp-6' }, { key: 'ot', activity: 'pp-9' }, { key: 'pid', activity: 'pp-11' }, { key: 'pld', activity: 'pp-16' },
    ],
    // OK, NG (MSIL's NG result or Non-OT judgement, whatever the form's state), U/I (under way) or Not Ready (not started).
    status: f`IFS(NOT({#exists}), "Not Ready", {#notApplicable}, "OK", OR({inspection_status} = "NG", {ot_msil_status} = "Non-OT"), "NG", {#status} = "Approved", "OK",
      OR(NOT({#entry}), {#status} = "NotStarted", {#status} = "Draft"), "Not Ready", "U/I")`,
    // Planned to be finished by today (its planned end has passed).
    planned: f`IF({#exists}, COALESCE(DAYS({#plannedEnd}), 1) <= 0, FALSE)`,
    note: 'Activities the tracker has: its data; the others (DMU, SES NR, Sheet Metal, MIS-P, Lab, BCF, Colour, New Tier-2): sample',
  },
  timelineTrial: 'PP',
  inertFilters: ['category', 'ptime'],
}
