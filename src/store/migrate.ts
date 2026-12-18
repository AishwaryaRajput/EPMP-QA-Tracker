/**
 * Persisted-store migration. It replaces the old "drop everything" behaviour: entries, parts, audit and the Admin's
 * own (custom) activities are KEPT; old rules are converted; renamed keys are mapped. Pure, so tests can run it.
 *  v47 (this version):
 *   - ConditionalRule → FieldRule (same meaning),
 *   - pp-9: ot_status_pic_input → ot_status__override ("Non OT" → "Non-OT"); ot_status_vendor_input dropped with a history note;
 *     actual_ot_date_revised → actual_ot_date,
 *   - activities whose rule configuration moved into data (see RULE_CONFIG_IDS) take the new seed definition,
 *   - missing master lists are added; existing ones (possibly edited by the Admin) are kept.
 */
import type { ActivityDefinition, ActivityEntry, FieldDefinition, MasterList, TemplateRow } from '../domain'
import { legacyToRules, normalizeReasonRemark } from '../engine/rules'
import { generateDashboardConfig } from '../engine'
import { withDashboardExtras } from '../mock/dashboardExtras'

// v49: OT status (pp-9) corrections — new pp-9 definition (taken from the seed via RULE_CONFIG_IDS), plain-text reason +
// remark values turned into { reason, remark } (any activity), old pp-9 status words cleared, the Delay / Non-OT reason
// lists replaced unless an Admin had edited them.
export const STORE_VERSION = 226
// v226: client, Dec 18 — the other vendors' parts at every step (stage parts, NG / Non-OTOP cases, not started, not
// acknowledged); more deviations, actions, NG rounds and delay reasons; a sample audit log; a rejected history transfer.
// v225: client, Dec 18 — sample parts from four more vendors (Lessons learnt comparisons); sample deviation approval
// statuses of raised deviations in a realistic mix.
// v224: client, Dec 18 — Lessons learnt counts audit NG apart from inspection NG, OTOP by MSIL's judgement, and the
// deviations recorded on the forms (insight settings refreshed from the seed).
// v223: client, Dec 17 — PPVT C/M category asked only when MSIL accepts the plan.
// v222: client, Dec 17 — PPVT C/M categories show only once the vendor has given its action plan and target date.
// v221: client, Dec 17 — Progress Status is each activity's own work stages (ActivityDefinition.progressSteps).
// v220: client, Dec 16 — a rejected closure goes back alone (vendor comment + new date, close again; the accepted plan stays);
// a closure never goes without its plan; empty columns hidden; round by round first — activities refreshed.
// v219: client, Dec 17 — PPVT in table format (as Process audit); a form with the SIC / DPM is read-only for the PIC and the vendor
// v218: client, Dec 16 — the PIC's own forms are approved PIC → SIC → DPM (each at its own step); every sample case
// agrees with today's rules (dates in order, flow tables built by the flow, SOR points by their review, sums matching)
// v217: client, Dec 16 — RYG per activity from its configuration (duration / single-day / quality, worst wins, the reasons
// on click) and finish-to-start dependencies per trial for the cascading risk (OT → Part inspection in PP; OTOP → SOR
// adherence, Part inspection, Process audit, Homologation in MPP; OTOP → Part inspection, PPVT in SOP); Homologation:
// the PIC's answers hand a new form to the vendor (Send to vendor) or close it
// v216: client — OT dates table without the OT row (OT stays in the OT check)
// v215: client — OT status: the dates as one table, a row per event (go-ahead, tool cutting, assembly, trial, OT);
// each step's delay remark can be given whenever its dates can change
// v214: client — My Work "Approval workflow" (pending for SIC / DPM approval, sent back by SIC / DPM); an SOR
// confirmation example where the DPM sent a point back to the PIC
// v213: client, Dec 15 — SOR confirmation (PP SOR) examples: 10 e Vitara parts, one per step of the point review
// (vendor: not started / categories in / ready; PIC to decide / partly / one point sent back; SIC to decide / back to
// the PIC / back to the vendor; DPM to decide), the points' states made by the review steps themselves
// v212: client, Dec 15 — SOR Adherence examples: 10 e Vitara parts with a closed PP SOR (named categories, real
// disagreed points) and the SOR Adherence at each step (7 with the vendor, 2 with MSIL, 1 closed); the generic SOR
// Adherence sample rows (numbers that did not add up, blank disagreed points) are no longer seeded
// v211: client, Dec 13 — the PIC's inspection dates are typed by the PIC and owed before it sends the form on (Part
// inspection first inspection, OT and OTOP verification dates, Process audit actual date; a draft save goes without
// them); each point the PIC checks has its "PIC closed on" date (editable, kept) and an optional closure comment
// v210: client, Dec 15 — Process audit: a closure MSIL finds open asks the vendor for a new target date and a comment
// (the accepted plan stays); the rows tell the step and the title tag on shared screens; generic sample rows no longer
// seeded on shared screens (the Process audit examples stay)
// v209: client, Dec 13 — PPVT keeps the last status at the top while a new round waits for its judgment; Part
// Category "B" (sop-?, sop-17 and the part attributes)
// v208: client #242 — the form's planned-date fields (OTOP, Spec meeting, Tier-2, Mizenboshi, Process audit) are filled
// from the vendor's approved plan and locked (a change by date-change request)
// v207: client feedback #242–#255 — planned dates follow the vendor's approved plan (date-change request in the form);
// OTOP headline shows the Non-OTOP breakup and the OTOP check row its overall breakup; PPVT keeps a Re-PPVT's NG at
// the top until MSIL's PPVT and shows the latest round's values on the output screen
// v206: PPVT (client, Dec 11) — a Re-PPVT's measurements are owed (marked for the vendor) as soon as it opens
// v205: PPVT (client, Dec 11) — the PIC's MSIL PPVT entries and requirement final once saved; the Re-PPVT opens as soon
// as both actions are closed (no Submit needed)
// v204: PPVT (client, Dec 11) — MSIL's Accept / Send back final once saved; quality issue mandatory on MSIL's quality NG;
// a blank cell is never held as submitted (one letter no longer locks it); a sent-back plan must be changed to submit
// v203: PPVT (client, Dec 11) — no delay-reason dropdown (the reason in words); Re-PPVT opens once every action of the
// round is closed; C/M category locked while a plan is sent back; a sent-back plan marked for the vendor to change
// v202: PPVT (client, Dec 10) — no Revise date; each capacity / quality action shows its status first (as Process audit)
// v201: Part inspection (client, Dec 10) — "PIC review of Action Plan / Point Closure"; delay / beyond-MRD reason on the
// first inspection only when OK, none on re-inspections; round 1 PIC date auto-filled, PIC status NG by default;
// point-by-point view, progress steps, NG points report
// v200: PPVT — MSIL review of the plan as Accept / Send back buttons, before the C/M category (owed, marked)
// v199: PPVT — MSIL PPVT opens for the vendor's OK Re-PPVT when that round had none (MSIL scope); closure remarks typable in full
// v198: #239 — a rejected closure's PIC remark is not carried into the next decision (Process audit)
// v197: the PIC's re-inspection date — auto (last closure judged), editable by the PIC
// v196: the vendor's re-inspection date = the day the vendor last closed a point (whatever MSIL decided)
// v195: the vendor's re-inspection date is the system's only (latest closure), not editable
// v194: inspection — the PIC's date and status owed (marked) once the vendor's date is in; Add NG point marked when owed
// v193: feedback sheet 10 — headline status, start-delay risk, clickable summaries, full send history, half-done rows stay
// v192: inspection — reason dropdowns only on the first inspection; points and later rounds a remark
// v191: re-inspection vendor date follows each closure (vendor may change it); PIC keeps the strip under Fields I fill
// v190: OT rounds run as OTOP (livePoints)
// v189: first inspection asks the beyond-MRD reason only when not NG; "Send to MSIL" in the guide bar
// v188: an overdue point uses the same Revise date (tagged Timeline passed); nothing asked by itself
// v187: a carried point waits for the vendor (no PIC decision) until it is closed or given a new plan and timeline
// v186: PPVT — a closed action stays open for its closure remarks; "MSIL Review of … Plan & Target Date" wording
// v185: PPVT — Revise date beside Mark closed (marked as owed); accepted open actions send the form to the vendor
// v184: Revise date only on a plan MSIL accepted (inspection, OTOP)
// v183: PPVT actions as inspection — MSIL accepts / sends back each plan (requirement with it), Closed or Revise date; next round per action closed
// v182: one tagged "Reason" after the plan; no delay / revision remark; Revise date in the vendor action cell; no Sl on point tables
// v181: PPVT — no MSIL PPVT in a round the vendor declares NG; C/M category after plan and date; capacity NG issue required; closure date
// v180: one reason dropdown for a moved date (overdue, revised, beyond MRD); delay / revision remark and beyond-MRD remark kept
// v179: "Revise timeline" before a point's date (reason, remark, new plan and date for MSIL's decision)
// v178: an overdue point given a new plan and date is closed in the next round, not offered "Mark closed" in its old round
// v177: points still being listed in a round can be added after the next round opened; copies follow their point by number, a deleted point takes its untouched copy
// v176: re-inspection's MSIL date = the day the PIC last checked a closure of the round
// v175: OTOP: Non-OTOP reason (multi-select) next to each point's breakup
// v174: Part inspection as OTOP: the PIC's date and status open once the vendor's actual inspection date is in; carried copies follow the point
// v173: OTOP: the Non-OTOP reason counts each point once; carried copies follow the point's breakup
// v172: OTOP: point breakup Tool / Process Not Ready only; the form's Non-OTOP reason (Tool, Process, or both) from the points
// v171: OTOP: delay reasons for the actual start and the actual end in their own tables, "Delay in" filled by the system
// v170: OTOP: the PIC's OTOP status and verification date open once the vendor's actual end is in
// v169: OTOP delay reasons say which date they explain (actual start / actual end); each late date needs its own
// v168: PPVT: the vendor sees a round's MSIL PPVT only once MSIL has done it
// v167: PPVT: no re-verification fields (rounds only); the C/M categories open once the vendor's action plan is in
// v166: Process audit: Point Closure (Closed / Open) only once the vendor has closed the action
// v165: PPVT: quality block as capacity (issue, rejection %, C/M, plan beside date); requirement statuses optional, "Closed" closes the case
// v164: PPVT forms in blocks: capacity (status, issue, shortage, C/M category, plan, date) then quality, then the overall status
// v163: PPVT: the MSIL PPVT asks the C/M category and the vendor's plan + date only for an NG the vendor's own PPVT did not declare
// v162: PPVT (client, Dec 8): rounds in one card each (Vendor PPVT, MSIL PPVT, Requirement); MSIL PPVT form with the capacity block and the vendor's plans; requirement card with current status, NG case status and the vendor's target date
// v161: OTOP, OT and Part inspection: an action plan sent back goes again only once the vendor has changed it
// v160: Process audit: a plan sent back goes again only once the vendor has changed it
// v159: Process audit: Point Closure (Closed / Open) can be decided as soon as the plan is accepted
// v158: Process audit: a plan sent back opens the closure again too (Action Status back to "Mark closed")
// v153–v156 undone (client, Dec 8): PPVT Confirmation back to the version before the "PPVT 30 Nov" alignment; v157 reseeds it
// v152: OT: carried Non-OT reasons show the vendor's action plan (the accepted one) in later rounds; a new text on a carried point is a "Vendor comment" (as OTOP, Part inspection) — reseeded.
// v151 also: Process audit — a closure given again clears the PIC's earlier closure remark (kept in the log); the PIC sees what awaits their decision instead of an older send-back.
// v151: Part inspection (client, Dec 8): the vendor's first inspection stays as submitted, even when the form comes back; Inspection applicability locked once submitted (and once the first inspection is entered) — reseeded.
// v150: OT status: the tool dates and the actual OT date in phases, as OTOP (editable also while with MSIL, MSIL told of each date, a reason to change one already sent); delay reason editable then too — reseeded.
// v149: Part inspection: evidence uploads optional (client, Dec 8: company policy) — first inspection and re-inspection; a round closes on its points alone — reseeded.
// v148: OTOP and Part inspection (client, Dec 8): the vendor's cells lock once submitted (no edits while with MSIL; a decided closure stays as given); on a carried point the vendor's new text is a "Vendor comment" and the accepted action plan stays; the PIC can decide a closure in the same go as accepting its plan; review tables mark the cells waiting for the person — reseeded.
// v147: OTOP: MSIL declaring Non-OTOP against the vendor's status must add its Non-OTOP reason; "MSIL Verification Date" (was PIC Reverification Date); carried points show the vendor's action plan next to the vendor's judgment (also Part inspection) — reseeded.
// v146: OTOP: an actual start after the planned start also asks for the delay reason and remark (client, Dec 8) — reseeded.
// v145: OTOP and Part inspection: a point past its revised date can still be closed by the vendor (closed-on date and the reason it was late), or given a reason for delay and a new plan; "Overdue" until one is given — reseeded.
// v144: PIC decisions named as the client asked — "PIC decision for Action Plan" (Accept / Send back) and "PIC decision for Point Closure" (Closed / Open), stored as before (OTOP, OT, Part inspection, Process audit); OTOP status "System" shown as "Vendor"; PIC Reverification Date next to the PIC's OTOP status (required with it) — reseeded.
// v143: OTOP and Part inspection: a carried point's closure is owed only once its date has come — before that the vendor's Submit sends the form on to MSIL (it no longer comes straight back while a point is still within its date) — reseeded.
// v142: Part inspection as OTOP (client, Dec 8, hybrid): the re-inspection's actual date is the system's (the latest "Closed on" of its points), the vendor uploads its evidence; no PIC re-inspection date; only the actual makes a round delay; showcase of 18 e Vitara inspection parts — reseeded.
// v141: OTOP showcase: 12 more e Vitara parts to try things on (three each: new, Non-OTOP reason ready to send, round 2 open, vendor closed · plan pending) — reseeded.
// v140: OTOP showcase for the client — 12 parts of a new model (e Vitara, MPP MRD ahead), one per step of the OTOP flow, dated from today — reseeded.
// v139 also: OTOP back to the flow first agreed — the form returns to the vendor for the closure of each carried point; only the actual dates make a delay (never the plan dates).
// v139: Part inspection follows the OTOP point flow (client, Dec 8): the re-inspection opens when the vendor sends a plan (no wait for the PIC, no lock on the re-inspection); no Action Status on the plan's row — the point is closed (only "Closed") on its row in the next round, judged once the plan is accepted; a rejected plan sets the closure aside; overdue → new plan with a reason; status chips; PIC decisions named — reseeded.
// v138: OTOP: point status shows at once that the vendor closed a point ("Vendor closed", "… plan pending", "Closure rejected"), counted in the round header; a revised round's OTOP actual end is the system's (the latest Closed on of its points); no bounce back to the vendor for closures; the vendor's Submit on a form with MSIL also sends its finished points — reseeded.
// v137: OTOP: anything beyond the planned end is a delay (actual start after it, or the planned end passed without an actual end); the delay reason can be given while the form is with the PIC; the vendor's button on a form with MSIL is Submit — reseeded.
// v136: OTOP: no separate stage panels — the vendor enters each date when it happens and sends it with the form (also while with the PIC); MSIL is told of each date; a change after sending needs a reason; the PIC may judge Non-OTOP from the plan; machine installation date and "Source Selection Delay" removed — reseeded.
// v135: OTOP (client, Dec 8): dates sent to MSIL in stages (plan / actual start / actual end); the next round opens when the vendor sends a point's plan (no wait for the PIC); the closure is decided only after the plan is accepted, a rejected plan sets it aside; overdue or a rejected closure → new plan, next round; PIC decisions named for what they decide, Accept / Reject in words — reseeded.
// v134: PPVT: the vendor gives the actual dates of the capacity / quality C/M (asked with Re-PPVT / Counter Measure Verification, only for the action the round had); the MSIL PPVT stays locked until the vendor has submitted that round's PPVT / Re-PPVT — reseeded.
// v133: PPVT: only the PIC's requirement (scope + Re-PPVT / Counter Measure Verification) starts a new round; an NG round needs its requirement before Close activity; an MSIL PPVT NG asks the vendor for the action plan (back to the vendor, notified); the vendor sees the MSIL PPVT — reseeded.
// v132: PPVT examples restored (the stage parts had reset them) — reseeded.
// v131: 40 parts spread over every step of every activity (about 10 or more per step) — reseeded.
// v130: OTOP examples kept with the vendor — reseeded.
// v129: 10 more OTOP status examples with the vendor (Vendor submit); PPVT C/M categories open on every round — reseeded.
// v128: Process audit: PIC approves each action plan, then each closure (as in Part inspection) — reseeded.
// v127: PPVT: requirement optional, PIC "Close activity"; closing every action of the latest round opens the next Vendor PPVT round — reseeded.
// v126: PPVT: closure remarks (required) when the vendor closes a capacity / quality action — reseeded.
// v125: Part inspection: view-only link to the SAP defect history (lessons learnt) — reseeded.
// v124: Process audit: the PIC adds SAP counter measures as NG observations and ticks each defect Implemented / Not implemented — reseeded.
// v123: Process audit: an observation the PIC adds stays with the vendor until it has a plan (also after the PIC submits); the vendor can always work on it — reseeded.
// v122: Process audit: the SAP lessons-learnt link stays under "Fields I fill" (PIC only) — reseeded.
// v121: Process audit: the vendor gives Closure Remarks with the Closed action status — reseeded.
// v120: 20 more Process audit examples, all in PIC data entry (new Minda parts seeded for Process audit only) — reseeded.
// v119: Process Audit: PIC-first shared screen, no rounds; OK closes it; NG observations planned and closed by the vendor — reseeded.
// v118: Process Audit: link to the SAP defect report (latest 10 of the same part name, lessons-learnt columns) — reseeded.
// v117: Part inspection: Action Status (Closed) and Closure Date (submission time) after the action plan — reseeded.
// v116: PPVT: an action's Closed On date is written by the system when the vendor marks it Closed — reseeded.
// v115: PPVT: requirement and the MSIL PPVT quality C/M category per round — reseeded.
// v114: PPVT: Vendor scope has no MSIL PPVT; the requirement is asked when either PPVT is not OK — reseeded.
// v113: PPVT: no form-level Current Status — reseeded.
// v112: PPVT: the vendor's submitted entries stay as submitted (lockSubmittedCells); Requirement in its own cards after the MSIL PPVT, no Current Status — reseeded.
// v111: PPVT per the client's flow (Dec 2): MSIL PPVT always; both OK → PIC closes (no SIC); Re-PPVT both / CMV vendor only / OK As It Is → SIC — reseeded.
// v110: PPVT: C/M categories are the PIC's (Vendor PPVT, hidden from the vendor), none in the MSIL PPVT; no requirement when all PPVTs are OK — reseeded.
// v109: PPVT Confirmation: the vendor's cycle cards are "Vendor PPVT" / "Re-Vendor PPVT n" — reseeded.
// v108: PPVT action status for the PIC (part list column, notified on change) — reseeded.
// v107: PPVT actions: the vendor marks the capacity / quality action closed; late = delay with a reason (sample closures) — reseeded.
// v106: PPVT Confirmation from the client's second export (Dec 2): flow Vendor → PIC; one requirement table (PIC) in the MSIL PPVT cycles, else the Vendor PPVT cycles; a case-level Current Status — reseeded.
// v105: no Pilot trial (Pilot and SOP are the same): the milestones are PP, MPP, SOP; SOP takes the Jig / Weld / Engine / Transmission MRDs — reseeded.
// v104: PPVT Confirmation, MSIL scope: the requirement sits in the MSIL PPVT cycles (msil_requirement) — reseeded.
// v103: PPVT Confirmation as the client configured it in the Builder (Dec 2); the earlier PPVT confirmation (sop-15) is no longer seeded; new examples — reseeded.
// v102: calculated table columns (formula), e.g. Total volume = Current + Other model volume — reseeded.
// v101: PPVT Confirmation Demo (sop-15d) — verification cycles configured with Builder settings only; with sample cases — reseeded.
// v100: Part inspection — the PIC's decision on a point's action plan is headed "PIC Decision for Action Plan" (closure: "PIC Decision for Point Closure") — reseeded.
// v99: Part inspection — "PIC Decision for Point Closure" column label; the vendor's re-inspection cells wait until the PIC has approved every action plan of the round — reseeded.
// v98: PPVT (sop-15) per the client sheet of Nov 30 — volumes per model + shared line, capacity status from observed vs total, overall OK / Capacity NG / Quality NG / Both NG; the PIC's Re-PPVT or Countermeasure Verification starts the next cycle, OK As It Is ends it — reseeded.
// v97: every sample part is Minda's (V1001), so the Vendor persona sees all the examples — reseeded.
// v96: 10 more sample parts with PPVT confirmation under way and on time (Upcoming) — reseeded.
// v95: the app starts with the sample parts and their activity data (incl. worked PPVT cases); Load / Unload parts removed — reseeded.
// v91: Homologation — every camera column always on the card; the deviation answers also on the PIC's form (setup only).
// v94: rounds by timeline (client, Nov 28) — a new timeline accepted opens the next round at once, later ones join it, its target = the latest; each check's actual date closes its round (setup only).
// v93: live point closure — each point sent on its own, its status against its own timeline; carried points get their timelines (pointTimelines).
// v92: OT/OTOP dates open in order (every earlier planned + actual date first, with a message); inspection asks beyond MRD on the round only when no NG point explains it; homologation: Camera available Yes ends it, No opens the camera table (setup only).
// v90: Homologation — the vendor gets the form after the PIC's two answers; reason for delay as a choice + details;
// E-Doc approval status Pending → Under approval (client wording); setup reloaded.
// v89: client points 178–189 — newness type is New Technology / New Design / Both (New Technology/New Process → New
// Technology, New Technology/New Design → Both); Camera available is the vendor's; setup reloaded.
// v88: MSIL accepts / rejects each point's closure (its ✓ / ✕), and accepts every plan before the next round: a point's
// Closed / Not closed by MSIL becomes Accept / Reject; its closure remark moves to the PIC remark.
// v87: reloaded the Part inspection / OT / OTOP setup: any point without a plan goes back to the vendor; after an actual beyond
// MRD the reasons still go round until MSIL closes them (no data change).
// v86: Part inspection, OT, OTOP and Process audit close point by point (see pointClosure).
// v85: Homologation camera checks run in cycles (Round n · Camera check); forms approved while the camera was not verified reopen.
// v84: activities without a dashboard (SOR Adherence, Homologation camera inspection) get one.
// v83: Homologation marking confirmation (camera inspection, SOP) is configured again: added back with its rows and WBS object.
// v82: activities carry their planned window (Builder → Timeline) — reseeded.
// v81: mandatory fields added from the test sweep (SOR categories, drawing applicability, OTOP planned dates) — reseeded.
// v80: Approve only when the case is not open (Part inspection, OT, OTOP, PPVT); NG points / Non-OT(OP) reasons accepted on submit, the PIC may object.
// v79: Part inspection cases closed on accepted points with no re-inspection (vendor NG, PIC result not given) reopen.
// v78: only the prototype's configured activities stay (seeds.unconfigured is removed with its rows, work and dashboards).
// v77: OT / OTOP round cards are titled "Round n · OT check" / "Round n · OTOP check" (pp-9 and mpp-1 take the seed).
// v76: one consistent flow — the vendor sees every MSIL reviewer as "MSIL" on every activity (ActivityDefinition and
// RowReview outsideView), added once to stored activities that do not have it. OTOP (mpp-1) runs in rounds as OT: the
// PIC's override becomes the PIC status cell of round 1; the reasons become round-1 rows (the loop's decision kept);
// after an accepted PIC plan, the new actual end becomes Revised OTOP date 1.
// v75: SOR Adherence (mpp-12) — the disagreed points come from the PP SOR one by one with a status per point; the
// "Disagreed at PP" split is counted from those statuses. The two count-generated disagreed tables are removed (their
// rows were not tied to PP points).
// v74: MRD is the deciding date. Every activity with dates gets the "date beyond MRD" deviation step (the seed's, when a
// stored copy has none). "Deviation raised" has three answers: Yes / No (deviation pending) / Not applicable — stored
// Y / N answers become Yes / No and Yes/No-type "Deviation raised" fields become three-answer dropdowns. The seed
// template rows take the client's time plan (every plan ends before the MRD) where they still hold the old seed
// window (MRD − 23 … MRD + 3); rows an Admin changed are kept.
// v73: OT status (pp-9) in rounds — the Actual OT date and the PIC's Non-OT go into the OT check row; the system's and
// the PIC's Non-OT reasons become round-1 reason rows (target date per row, the PIC's ✓ / ✕); after an accepted loop the
// new actual is the Revised OT target date 1. Old loop fields and the PIC override are removed.
// v72: PPVT (sop-15) in rounds (PPVT, Re-PPVT 1, 2 …) — new definition from the seed; values are kept as they are.
// v71: Part inspection in round cards: the first inspection's delay reason moves into its row (reason / remark columns,
// like every re-inspection row); each re-inspection row gets its target date (its round's latest correction timeline).
// v70: …and a submitted form whose points still need the vendor (e.g. no action plan yet) goes back to the vendor.
// v69: Part inspection points left "with the vendor" on a form that was already submitted / approved are put where the
// form is: approved → accepted; submitted → completed points wait for the PIC's decision.
// v68: Part inspection (pp-11) correction rounds reviewed point by point (PIC decision + remark per row) and stacked by
// round: each NG point gets its round and "raised by"; earlier rounds (kept on the old review loop) become accepted
// rows of rounds 1, 2 …; the current round's points take the loop's state (accepted / with the PIC / with the vendor).
// v67: Part inspection (pp-11) definition refreshed from the seed (SAP evidence shown as Yes / No). No data change.
// v66: Part inspection (pp-11) rebuilt as tables with Vendor | PIC split columns: the old inspection date and status go
// into the vendor's side of the first-inspection row; re-verification goes into the PIC's side of the first re-inspection
// row; old NG rows are kept (their action plan and "raised by" are left for the vendor / PIC). New pp-11 from the seed.
// v65: PPVT (sop-15) rebuilt to the client's 7-stage flow: "PIC verification complete" moves into the PIC's (latest)
// MSIL verification row; the NG remark keeps any old OK / NG details; fields not considered for EPMP are dropped
// (PPVT NG category, broad quality c/m category, MSIL planned / actual dates). New sop-15 from the seed.
// v64: no E-Doc integration — every E-Doc number and deviation approval status is entered by the PIC; approval statuses
// are Approved / Pending / Rejected (old values mapped). OT reason tables gain an Action plan column (from the seed).
// v63: SOR sharing (pp-3) and SOR Adherence (mpp-12) take the current seed definition on upgrade (an older stored pp-3
// had other review columns, so the PIC saw no Accept / Send back). Old point columns are mapped (PIC "Reject" → "Send
// back", PIC remarks → PIC remark), and points of a submitted form that never entered the review start at the PIC.
// v62: Part inspection (pp-11) — NG details repeat as cycles: re-verification NG opens a new round of NG details (review
// loop setting "Run the loop again when"); re-verification opens once the PIC accepts the NG rows. New pp-11 from the seed.
// v61: Part inspection (pp-11) on the OT pattern — system fields fetched on open, delay reason table, NG rows reviewed by
// the PIC, deviation pop-up (raised? / E-Doc / fetched status), re-verification fields.
// v60: OTOP (mpp-1) aligned with OT — PIC review loops on the Non-OTOP reasons, PIC may set OTOP or Non-OTOP, delay
// reason as a table (plan past the target date too), "Deviation raised" in the pop-up; the client's option wording.
// v59: new seed activities (SOR Adherence, MPP) are added to stored data with their template row and archetype QA
// object — only those listed in ADDED_ACTIVITY_IDS, so an activity the Admin deleted is not brought back later.
// v58: what a field counts as in Lessons learnt is configuration (FieldDefinition.insight) — stored activities take it
// from the seed field with the same key, unless the Admin already set one.
// v57: PPVT re-verification cycles shared by the PIC and the Vendor (action on NG: Re-PPVT / Countermeasure
// verification / OK as it is; dates only for the first two) — new sop-15 definition from the seed.
// v56: PPVT happens once — the Vendor / MSIL-verification PPVT tables keep one record (the first); any later rows
// are written into the entry's history. Tables can show as a form (FieldDefinition.layout).
// v55: OTOP status (mpp-1) on the OT pattern — the single Non-OTOP answers become the first row of the reasons table.
// v54: SOR loop (+ Add point, row history), OT E-Doc hidden from the vendor, PPVT in the client's table layout (one row
// per cycle: Vendor self PPVT, MSIL verification), Homologation as a table of camera status rows (one row per cycle).
// v53: client review of Nov 20 — Mizenboshi remark optional, Process audit observations by the PIC, Homologation as a flow
// (E-Doc in the pop-up only), OT stage status on actual dates only, ready reason rows, back to OT after a new actual.
// v52: PPVT — the whole flow in sop-15 (sop-16 folded into it, data-only); old sop-15 values mapped to the new fields.
// v51: OT status (pp-9) per the client's walk-through — reason + remark fields become reason rows (several reasons, one
// remark each): ot_delay_reason, non_ot_reason_system, and pic_non_ot_reason + pic_non_ot_remark → pic_non_ot_reasons.
// v50: Mizenboshi (pp-6), Spec meeting (pp-2), Process audit (mpp-5) and Homologation (mpp-7, sop-9) per the client's
// field sheet — new definitions from the seed; saved values mapped onto the new fields (see migrateEntryValues)./** Seeded activities whose calculations / rules / loops now live in config; their stored copy is replaced by the seed. */
// v48: client corrections of Nov 2026 — pp-2 (one Spec meeting status), pp-4 / pp-5 / pp-16 / mpp-11 (input form trimmed),
// pp-6 (Mizenboshi counts + rejection rows), mpp-5 (NG observation rows reviewed by the PIC).
export const RULE_CONFIG_IDS = ['pp-1', 'pp-2', 'pp-3', 'mpp-12', 'pp-4', 'pp-5', 'pp-6', 'pp-9', 'pp-10', 'pp-11', 'pp-16', 'mpp-1', 'mpp-5', 'mpp-7', 'mpp-11', 'sop-1', 'sop-9', 'sop-15', 'sop-16']

export interface MigrationSeeds {
  activities: ActivityDefinition[]
  masterLists: MasterList[]
  templateRows?: ({ id: string; activityId: string } & Partial<Pick<TemplateRow, 'startOffset' | 'endOffset'>>)[]
  archetypes?: { id: string; wbs: { activityId?: string }[] }[]
  /** Library activities / template rows the prototype no longer configures: dropped once from stored data (v78). */
  unconfigured?: { activityIds: string[]; rowIds: string[] }
}
/** Seed activities added after release (by store version): added once, with their template row and WBS object. */
export const ADDED_ACTIVITY_IDS: Record<number, string[]> = { 59: ['mpp-12'], 83: ['sop-9'] }

const note = (action: string) => ({ timestamp: new Date().toISOString(), persona: 'Admin' as any, action })

/** The Delay / Non-OT reason lists as shipped before v49: replaced by the new seed lists unless an Admin changed them. */
const OLD_SEED_LISTS: Record<string, string[]> = {
  'delay-reasons': ['ECN case', 'Tool maker selection delay', 'Tool go-ahead delay (MSIL)', 'Tool go-ahead delay (Vendor)', 'Design finalization delay (Vendor internal)', 'Tool maturation delay', 'OT plan date > system defined target date', 'Others'],
  'non-ot-reasons': ['Tool not ready', 'Process not ready', 'Design change (ECN)', 'Tool go-ahead delay (MSIL)', 'Tool maker delay', 'Others']
}

/**
 * Generic: every reason + remark field of the entry's activity holds { reason, remark }. Plain text saved by older
 * versions (and objects already corrupted into one key per character) are converted; nothing else is touched.
 */
export function migrateReasonRemarks(entry: ActivityEntry, def: ActivityDefinition | undefined, lists: MasterList[]): ActivityEntry {
  if (!def) return entry
  let changed = false
  const v = { ...entry.values }
  for (const f of def.fields) {
    if (f.type !== 'reasonRemark' || !(f.key in v)) continue
    const raw = v[f.key]
    if (raw === undefined || raw === null || raw === '') continue
    const items = lists.find((l) => l.id === (f.reasonRemark?.listId ?? f.optionsFrom))?.items ?? f.options
    const norm = normalizeReasonRemark(raw, items)
    if (JSON.stringify(norm) !== JSON.stringify(raw)) {
      v[f.key] = norm
      changed = true
    }
  }
  return changed ? { ...entry, values: v } : entry
}

/** v50: an applicability field answered N on the old form becomes the Applicability-screen mark (the field is gone). */
function applicabilityToMark(entry: ActivityEntry, v: Record<string, any>, key: string, history: ActivityEntry['history']): ActivityEntry['notApplicable'] {
  if (!(key in v)) return entry.notApplicable
  const old = v[key]
  delete v[key]
  if (old !== 'N' || entry.notApplicable) return entry.notApplicable
  history.push(note('Migration: the applicability field (N) moved to the Applicability screen — marked Not applicable'))
  return { by: 'Migration', byRole: 'Admin' as any, at: new Date().toISOString(), reason: 'Applicability was N on the earlier form' }
}

/** v50: field changes of Mizenboshi, Process audit and Homologation. Idempotent: running it twice changes nothing more. */
function migrateV50(activityId: string, entry: ActivityEntry): ActivityEntry {
  const v = { ...entry.values }
  const history = [...entry.history]
  let notApplicable = entry.notApplicable
  if (activityId === 'pp-6') {
    notApplicable = applicabilityToMark(entry, v, 'applicability', history)
    // Accepted / Rejected counts → the single item-status row (Pending is new, left blank).
    if (!Array.isArray(v.mizenboshi_item_status) && (v.count_accepted !== undefined || v.count_rejected !== undefined)) {
      v.mizenboshi_item_status = [{ accepted: v.count_accepted ?? '', rejected: v.count_rejected ?? '', pending: '' }]
    }
    // One row per rejected item → the "Remark – reason for rejection" text.
    if (Array.isArray(v.rejected_items)) {
      const lines = v.rejected_items.filter((r: any) => r && (r.item || r.reason)).map((r: any) => `${r.item ?? ''}: ${r.reason ?? ''}`.trim())
      if (lines.length && !v.remark_reason_for_rejection) v.remark_reason_for_rejection = lines.join('\n')
      delete v.rejected_items
    }
    const types: Record<string, string> = { 'New Tech. / New Design': 'New Technology/New Design', 'New Process': 'New Technology/New Process' }
    if (types[v.newness_type]) v.newness_type = types[v.newness_type]
  }
  if (activityId === 'mpp-5') {
    notApplicable = applicabilityToMark(entry, v, 'applicability_part_wise', history)
    // The single delay reason now lives on the NG observation rows.
    if (typeof v.delay_reason === 'string') {
      const rows = Array.isArray(v.ng_observations) ? v.ng_observations : []
      const i = rows.findIndex((r: any) => !r?.delay_reason)
      if (v.delay_reason && i >= 0) v.ng_observations = rows.map((r: any, j: number) => (j === i ? { ...r, delay_reason: v.delay_reason } : r))
      else if (v.delay_reason) history.push(note(`Migration: removed the activity-level delay reason "${v.delay_reason}" — delay reasons are now per NG observation`))
      delete v.delay_reason
    }
  }
  if (activityId === 'mpp-7' || activityId === 'sop-9') {
    if ('verification_completed' in v) {
      if (!v.msil_verification && v.verification_completed) v.msil_verification = v.verification_completed === 'Y' ? 'Implemented' : 'Not implemented'
      delete v.verification_completed
    }
    if ('deviation_raised_pop_up' in v) {
      if (!v.deviation_raised) v.deviation_raised = v.deviation_raised_pop_up
      delete v.deviation_raised_pop_up
    }
    if ('target_date_remarks' in v) {
      if (!v.target_date) v.target_date = v.target_date_remarks
      delete v.target_date_remarks
    }
    // v54: the camera answers → the first row of the camera-status table (one row per cycle).
    const yn = (x: unknown) => (x === 'Y' ? 'Yes' : x === 'N' ? 'No' : undefined)
    const camKeys = ['camera_already_considered', 'target_date', 'remarks', 'camera_type', 'camera_implemented', 'msil_verification', 'reason_for_delay', 'revised_action_plan', 'revised_target_date']
    if (camKeys.some((k) => k in v) && !Array.isArray(v.camera_status)) {
      const notConsidered = v.camera_already_considered === 'N'
      const rd = v.reason_for_delay
      const reason = rd && typeof rd === 'object' ? [rd.reason, rd.remark].filter(Boolean).join(' — ') : rd
      const row: Record<string, any> = {
        considered: yn(v.camera_already_considered),
        consider_target_date: notConsidered ? v.target_date : undefined,
        consider_remarks: notConsidered ? v.remarks : undefined,
        camera_type: v.camera_type,
        implemented: yn(v.camera_implemented),
        impl_target_date: notConsidered ? undefined : v.target_date,
        msil_verification: v.msil_verification,
        reason_for_delay: reason || undefined,
        action_plan: v.revised_action_plan ?? (notConsidered ? undefined : v.remarks),
        revised_target_date: v.revised_target_date
      }
      const clean = Object.fromEntries(Object.entries(row).filter(([, x]) => x !== undefined && x !== ''))
      if (Object.keys(clean).length) v.camera_status = [clean]
    }
    for (const k of camKeys) delete v[k]
  }
  if (activityId === 'sop-15') {
    // v52: the old PPVT form's fields → the new flow's fields (nothing is dropped that has a new home).
    const moves: Record<string, string> = { ppvt_msil_scope: 'msil_scope', ppvt_ng_reason: 'ppvt_ng_remark', ppvt_msil_scope_volume: 'pic_ppvt_volume', ppvt_msil_scope_status: 'pic_ppvt_result' }
    for (const [from, to] of Object.entries(moves)) {
      if (!(from in v)) continue
      if (v[to] === undefined && v[from] !== '' && v[from] !== undefined) v[to] = v[from]
      delete v[from]
    }
  }
  if (activityId === 'pp-11') {
    // v61: the free-text delay reason becomes the first row of the delay table (reason + remark, as OT).
    if (typeof v.delay_reason === 'string') {
      if (v.delay_reason.trim()) v.delay_reason = [{ remark: v.delay_reason }]
      else delete v.delay_reason
    }
  }
  if (activityId === 'mpp-1') {
    // v55: Due to ECN / breakup / tool & process breakup / remarks → the first Non-OTOP reasons row.
    const keys = ['due_to_ecn', 'non_otop_breakup', 'tool_process_not_ready_breakup', 'remarks', 'due_to_ecn_2', 'remarks_2']
    if (keys.some((k) => k in v) && !Array.isArray(v.non_otop_reasons)) {
      const breakup: Record<string, string> = { 'Tool Not Ready': 'Tool not ready', 'Process Not ready': 'Process not ready', 'Tool & Process Not  Ready': 'Tool & process not ready' }
      const tp: Record<string, string> = { 'Process Maturation Delay': 'Process maturation delay', 'Software Readiness': 'Software readiness', Machine: 'Machine & facility delay', 'Facility Delay': 'Machine & facility delay', 'Source Selection Delay': 'Source selection delay' }
      const ecn = v.due_to_ecn ?? v.due_to_ecn_2
      const row: Record<string, any> = {
        due_to_ecn: ecn === 'Y' ? 'Yes' : ecn === 'N' ? 'No' : undefined,
        breakup: breakup[v.non_otop_breakup] ?? v.non_otop_breakup,
        tp_breakup: tp[v.tool_process_not_ready_breakup] ?? v.tool_process_not_ready_breakup,
        detail: [v.remarks, v.remarks_2].filter(Boolean).join(' / ') || undefined
      }
      const clean = Object.fromEntries(Object.entries(row).filter(([, x]) => x !== undefined && x !== ''))
      if (Object.keys(clean).length) v.non_otop_reasons = [clean]
    }
    for (const k of [...keys, 'actual_date_beyond_mrd', 'deviation_raised_pop_up']) delete v[k]
    if (typeof v.e_doc_number === 'number') v.e_doc_number = String(v.e_doc_number)
    // v60: the client's wording for the reasons table (Y / N, "Tool & Process Not Ready" …); the free-text delay reason
    // becomes the first row of the delay table (reason + remark, as OT).
    if (Array.isArray(v.non_otop_reasons)) {
      const ecn: Record<string, string> = { Yes: 'Y', No: 'N' }
      const br: Record<string, string> = { 'Tool not ready': 'Tool Not Ready', 'Process not ready': 'Process Not Ready', 'Tool & process not ready': 'Tool & Process Not Ready' }
      const tp: Record<string, string> = { 'Process maturation delay': 'Process Maturation Delay', 'Software readiness': 'Software Readiness', 'Machine & facility delay': 'Machine/Facility Delay', 'Source selection delay': 'Source Selection Delay' }
      v.non_otop_reasons = v.non_otop_reasons.map((r: Record<string, any>) => ({
        ...r,
        ...(r?.due_to_ecn in ecn ? { due_to_ecn: ecn[r.due_to_ecn] } : {}),
        ...(r?.breakup in br ? { breakup: br[r.breakup] } : {}),
        ...(r?.tp_breakup in tp ? { tp_breakup: tp[r.tp_breakup] } : {})
      }))
    }
    if (typeof v.otop_delay_reason === 'string') v.otop_delay_reason = v.otop_delay_reason.trim() ? [{ remark: v.otop_delay_reason }] : undefined
    if (v.otop_delay_reason === undefined) delete v.otop_delay_reason
  }
  if (activityId === 'sop-15') {
    // v54: scope as a dropdown, and the single PPVT values → the first row of the Vendor / MSIL-verification tables.
    if (v.msil_scope === 'Y') v.msil_scope = 'MSIL scope'
    else if (v.msil_scope === 'N') v.msil_scope = 'Vendor scope'
    const toRow = (map: Record<string, string>) => {
      const r: Record<string, any> = {}
      for (const [from, to] of Object.entries(map)) {
        if (v[from] !== undefined && v[from] !== '') r[to] = v[from]
        delete v[from]
      }
      return r
    }
    const self = toRow({ ppvt_volume: 'volume', ppvt_target_date: 'target_date', ppvt_result: 'result', ppvt_ng_type: 'ng_type', capacity_ng_issue: 'capacity_issue', capacity_observed: 'capacity_observed', capacity_action_plan: 'capacity_action_plan', capacity_target_date: 'capacity_target_date', quality_issue: 'quality_issue', quality_action_plan: 'quality_action_plan', rejection_pct: 'rejection_pct', quality_target_date: 'quality_target_date' })
    if (Object.keys(self).length && !Array.isArray(v.ppvt_self)) v.ppvt_self = [self]
    const pic = toRow({ pic_ppvt_volume: 'volume', pic_ppvt_result: 'result', pic_ng_type: 'ng_type', pic_capacity_observed: 'capacity_observed', pic_quality_issue: 'quality_issue', pic_rejection_pct: 'rejection_pct' })
    if (Object.keys(pic).length && !Array.isArray(v.ppvt_msil)) v.ppvt_msil = [pic]
    for (const k of ['ppvt_ng_remark', 'ppvt_ng_category', 'shortage_per_day', 'pic_shortage_per_day', 'pic_capacity_issue']) delete v[k]
    // v56: one PPVT record per table — the first stays; later rows (from the old "one row per cycle") go into the history.
    for (const k of ['ppvt_self', 'ppvt_msil']) {
      if (!Array.isArray(v[k]) || v[k].length <= 1) continue
      const extra = v[k].slice(1).map((r: Record<string, any>) => Object.entries(r).filter(([c, x]) => !c.startsWith('_') && x !== '' && x !== undefined).map(([c, x]) => `${c}: ${x}`).join(', '))
      history.push(note(`Migration: PPVT happens once — kept the first ${k === 'ppvt_self' ? 'Vendor' : 'MSIL verification'} PPVT record; later rows moved here: ${extra.map((x: string, i: number) => `[${i + 2}] ${x}`).join(' · ')}`))
      v[k] = [v[k][0]]
    }
  }
  if (JSON.stringify(v) === JSON.stringify(entry.values) && notApplicable === entry.notApplicable) return entry
  return { ...entry, values: v, history, notApplicable }
}

/** v63: SOR points under the current review columns; a submitted form's points that never entered the review go to the PIC. */
function migrateSorPoints(entry: ActivityEntry): ActivityEntry {
  const rows = entry.values?.disagreed_points
  if (!Array.isArray(rows)) return entry
  const submitted = entry.validationState === 'Submitted'
  const next = rows.map((r0: Record<string, any>) => {
    const r = { ...r0 }
    if (r.pic_decision === 'Reject') r.pic_decision = 'Send back'
    const remark = [r.pic_reject_remark, r.classification_remark].filter((x) => typeof x === 'string' && x.trim()).join(' · ')
    if (remark && !r.pic_remark) r.pic_remark = remark
    delete r.pic_reject_remark
    delete r.classification_remark
    if (submitted && !(typeof r._stage === 'number' && r._stage >= 0) && !r._note) r._stage = 0
    return r
  })
  return { ...entry, values: { ...entry.values, disagreed_points: next } }
}

/** v65: PPVT values in the 7-stage shape. */
function migratePpvt(entry: ActivityEntry): ActivityEntry {
  const v = { ...(entry.values ?? {}) }
  const strip = (rows: unknown, drop: string[], rename: Record<string, string> = {}) =>
    Array.isArray(rows) ? rows.map((r0: Record<string, any>) => {
      const r = { ...r0 }
      for (const [from, to] of Object.entries(rename)) if (from in r) { if (r[to] === undefined || r[to] === '') r[to] = r[from]; delete r[from] }
      for (const k of drop) delete r[k]
      return r
    }) : rows
  v.ppvt_self = strip(v.ppvt_self, ['ng_category'], { ok_ng_details: 'ng_remark' })
  v.ppvt_msil = strip(v.ppvt_msil, ['ng_category', 'ok_ng_details', 'planned_date', 'actual_date'])
  v.reverification_cycles = strip(v.reverification_cycles, ['broad_quality_cm_category'])
  if ('pic_verification_done' in v) {
    const rows: Record<string, any>[] = Array.isArray(v.ppvt_msil) ? v.ppvt_msil : []
    if (rows.length && v.pic_verification_done) rows[rows.length - 1] = { ...rows[rows.length - 1], verification_done: v.pic_verification_done }
    delete v.pic_verification_done
  }
  for (const k of Object.keys(v)) if (v[k] === undefined) delete v[k]
  return { ...entry, values: v }
}

/** v66: Part inspection fields → the first-inspection / re-inspection rows (only when the old keys are still there). */
function migratePartInspection(entry: ActivityEntry): ActivityEntry {
  const v = { ...(entry.values ?? {}) }
  const has = (k: string) => v[k] !== undefined && v[k] !== null && v[k] !== ''
  const old = ['inspection_actual_date', 'inspection_completed', 'reverification_date', 'reverification_status']
  if (!old.some((k) => k in v) && !(has('inspection_status') && !Array.isArray(v.first_inspection))) return entry
  if (!Array.isArray(v.first_inspection) && (has('inspection_actual_date') || has('inspection_status'))) {
    const row: Record<string, any> = {}
    if (has('inspection_actual_date')) row.vendor_date = v.inspection_actual_date
    if (has('inspection_status')) row.vendor_status = v.inspection_status
    v.first_inspection = [row]
  }
  if (!Array.isArray(v.reinspection) && (has('reverification_date') || has('reverification_status'))) {
    const row: Record<string, any> = {}
    if (has('reverification_date')) row.msil_date = v.reverification_date
    if (has('reverification_status')) row.msil_status = v.reverification_status
    v.reinspection = [row]
  }
  for (const k of [...old, 'inspection_status']) delete v[k]
  return { ...entry, values: v }
}

/** v69: points still "with the vendor" on a submitted / approved form follow the form (approved → accepted; submitted → with the PIC). */
function alignCorrectionRows(entry: ActivityEntry): ActivityEntry {
  const rows: Record<string, any>[] = Array.isArray(entry.values?.ng_rows) ? entry.values.ng_rows : []
  const withVendor = (r: Record<string, any>) => !(typeof r._stage === 'number' && r._stage >= 0) && !r._note
  const filled = (x: unknown) => x !== undefined && x !== null && String(x).trim() !== ''
  let changed = false
  const next = rows.map((r) => {
    if (!withVendor(r)) return r
    if (entry.validationState === 'Approved') { changed = true; return { ...r, pic_decision: 'Accept', _stage: 1, _outcome: 'Accepted' } }
    if (entry.validationState === 'Submitted' && filled(r.date) && filled(r.plan) && filled(r.cat) && filled(r.obs)) { changed = true; return { ...r, _stage: 0 } }
    return r
  })
  // Points still needing the vendor on a submitted form: the form returns to the vendor to complete them.
  if (entry.validationState === 'Submitted' && next.some(withVendor)) {
    const comment = 'Correction round: give the correction timeline and action plan for each NG point, then submit.'
    return { ...entry, validationState: 'Sent back', currentStepIndex: 0, values: { ...entry.values, ng_rows: next }, history: [...(entry.history ?? []), { timestamp: new Date().toISOString(), persona: 'System' as any, action: 'Sent back', comment }] }
  }
  return changed ? { ...entry, values: { ...entry.values, ng_rows: next } } : entry
}

/** v71: the first-inspection delay reason into the first-inspection row; re-inspection target dates from their round. */
function migrateInspectionDelays(entry: ActivityEntry): ActivityEntry {
  const v = { ...(entry.values ?? {}) }
  let changed = false
  // Any shape it was kept in: rows of reason + remark, one reason + remark, or plain text.
  const d = v.delay_reason
  const old = Array.isArray(d) ? d[0] : typeof d === 'string' ? (d.trim() ? { remark: d } : undefined) : d && typeof d === 'object' ? d : undefined
  if ('delay_reason' in v) {
    const first = Array.isArray(v.first_inspection) && v.first_inspection.length ? v.first_inspection : [{}]
    if (old && (old.reason || old.remark) && !first[0].reason && !first[0].remark) {
      v.first_inspection = [{ ...first[0], ...(old.reason ? { reason: old.reason } : {}), ...(old.remark ? { remark: old.remark } : {}) }, ...first.slice(1)]
    }
    delete v.delay_reason
    changed = true
  }
  const points: Record<string, any>[] = Array.isArray(v.ng_rows) ? v.ng_rows : []
  if (Array.isArray(v.reinspection) && v.reinspection.some((r: Record<string, any>) => !r?.target_date)) {
    v.reinspection = v.reinspection.map((r: Record<string, any>, i: number) => {
      if (r?.target_date) return r
      const dates = points.filter((p) => Number(p?.round) === i + 1 && p?.date).map((p) => String(p.date)).sort()
      return dates.length ? { ...r, target_date: dates[dates.length - 1] } : r
    })
    changed = true
  }
  return changed ? { ...entry, values: v } : entry
}

/** v68: Part inspection NG points → rows with their round, who raised them and the PIC's decision (once: rows without a round). */
function migrateCorrectionRounds(entry: ActivityEntry): ActivityEntry {
  const v = entry.values ?? {}
  const rows: Record<string, any>[] = Array.isArray(v.ng_rows) ? v.ng_rows : []
  const loop = entry.groupReviews?.['ng-correction']
  const cycles = loop?.cycles ?? []
  if (!rows.some((r) => r && r.round === undefined) && !(rows.length === 0 && cycles.length > 0)) return entry
  const closed = (r: Record<string, any>, round: number) => ({ ...r, round, raised_by: r.raised_by || 'Vendor', pic_decision: 'Accept', _stage: 1, _outcome: 'Accepted' })
  const earlier = cycles.flatMap((c, i) => (Array.isArray(c.values?.ng_rows) ? c.values.ng_rows : []).map((r: Record<string, any>) => closed(r, i + 1)))
  const round = cycles.length + 1
  const lastRound = loop?.rounds?.[loop.rounds.length - 1]
  const current = rows.map((r) => {
    if (r.round !== undefined) return r
    if (loop?.status === 'accepted') return closed(r, round)
    const base = { ...r, round, raised_by: r.raised_by || 'Vendor' }
    if (loop?.status === 'inReview') return { ...base, _stage: 0 }
    if (loop?.status === 'rejected') return { ...base, _stage: -1, _note: { by: 'PIC', text: lastRound?.comment || 'Sent back' } }
    return base
  })
  return { ...entry, values: { ...v, ng_rows: [...earlier, ...current] } }
}

/** v76: OTOP in rounds (see STORE_VERSION). Once: an entry with the round-1 row is left alone. */
function migrateOtopRounds(entry: ActivityEntry): ActivityEntry {
  const v0 = entry.values ?? {}
  const OLD = ['otop_status', 'otop_status__override', 'otop_status__override_remark', 'otop_status__system']
  if (Array.isArray(v0.otop_check) || (!OLD.some((k) => k in v0) && !entry.groupReviews?.['otop-system-non-otop'] && !entry.groupReviews?.['otop-pic-plan'])) return entry
  const v: Record<string, any> = { ...v0 }
  const loops = entry.groupReviews ?? {}
  const override = v.otop_status__override
  const loop = loops[override === 'Non-OTOP' ? 'otop-pic-plan' : 'otop-system-non-otop']
  const accepted = loop?.status === 'accepted'
  const decided = (r: Record<string, any>) => {
    if (accepted) return { ...r, pic_decision: 'Accept', _stage: 1, _outcome: 'Accepted' }
    if (loop?.status === 'inReview') return { ...r, _stage: 0 }
    if (loop?.status === 'rejected') return { ...r, _stage: -1, _note: { by: 'PIC', text: loop.rounds?.[loop.rounds.length - 1]?.comment || 'Sent back' } }
    return r
  }
  const reasons = (Array.isArray(v.non_otop_reasons) ? v.non_otop_reasons : []).filter((r: any) => r && Object.values(r).some((c) => c !== '' && c != null))
  v.non_otop_reasons = reasons.map((r: Record<string, any>) => decided({ round: 1, raised_by: override === 'Non-OTOP' ? 'PIC' : 'Vendor', ...r }))
  if (!v.non_otop_reasons.length) delete v.non_otop_reasons
  v.otop_check = [override ? { pic_status: override } : {}]
  if (override === 'Non-OTOP' && accepted && v.otop_actual_end_date) {
    // The actual the PIC turned Non-OTOP was cleared after the plan was accepted; the one entered since is the revised one.
    const earlier = entry.fieldHistory?.otop_actual_end_date?.filter((c) => c.value).slice(-1)[0]?.value
    const due = reasons.map((r: any) => r.revised_otop_date).filter(Boolean).sort().slice(-1)[0]
    v.otop_revised = [{ ...(due ? { due_date: due } : {}), actual_end: v.otop_actual_end_date }]
    if (earlier) v.otop_actual_end_date = earlier
    else delete v.otop_actual_end_date
  }
  for (const k of OLD) delete v[k]
  const groupReviews = { ...loops }
  delete groupReviews['otop-system-non-otop']
  delete groupReviews['otop-pic-plan']
  return { ...entry, values: v, groupReviews, history: [...entry.history, note('Migration: OTOP status now runs in rounds (OTOP check, Non-OTOP reasons per round, Revised OTOP date)')] }
}

/** v75: SOR Adherence takes its disagreed points from PP (see STORE_VERSION); the count-generated tables go. Once. */
function migrateSorAdherencePoints(entry: ActivityEntry): ActivityEntry {
  const v0 = entry.values ?? {}
  if (!('disagreed_under_points' in v0) && !('disagreed_impl_points' in v0)) return entry
  const v = { ...v0 }
  delete v.disagreed_under_points
  delete v.disagreed_impl_points
  return { ...entry, values: v, history: [...entry.history, note('Migration: SOR Adherence now lists each disagreed point from PP with its status')] }
}

export function migrateEntryValues(activityId: string, entry0: ActivityEntry): ActivityEntry {
  const entry0b = activityId === 'mpp-1' ? migrateOtopRounds(entry0) : activityId === 'mpp-12' ? migrateSorAdherencePoints(entry0) : activityId === 'pp-3' ? migrateSorPoints(entry0) : activityId === 'sop-15' ? migratePpvt(entry0) : activityId === 'pp-11' ? migrateInspectionDelays(alignCorrectionRows(migrateCorrectionRounds(migratePartInspection(entry0)))) : entry0
  const entry = migrateV50(activityId, entry0b)
  if (activityId !== 'pp-9') return entry
  const v = { ...entry.values }
  const history = [...entry.history]
  // v51: one reason + remark → rows of { reason, remark } (plain text and per-character objects are read safely first).
  const toRows = (raw: unknown) => {
    if (Array.isArray(raw)) return raw
    if (raw === undefined || raw === null || raw === '') return undefined
    const r = normalizeReasonRemark(raw) as { reason?: string; remark?: string }
    return r.reason || r.remark ? [r] : undefined
  }
  for (const k of ['ot_delay_reason', 'non_ot_reason_system']) {
    if (!(k in v)) continue
    const rows = toRows(v[k])
    if (rows) v[k] = rows
    else delete v[k]
  }
  if ('pic_non_ot_reason' in v || 'pic_non_ot_remark' in v) {
    const reason = v.pic_non_ot_reason
    const remark = v.pic_non_ot_remark
    if (!v.pic_non_ot_reasons && (reason || remark)) v.pic_non_ot_reasons = [{ ...(reason ? { reason } : {}), ...(remark ? { remark } : {}) }]
    delete v.pic_non_ot_reason
    delete v.pic_non_ot_remark
  }
  // v49: status words. Stage status "Not Started" is now "Pending"; the OT status has no "Pending" (blank until decided).
  for (const k of ['tool_cutting_status', 'tool_assembly_status', 'tool_cutting_status__system', 'tool_assembly_status__system']) if (v[k] === 'Not Started') v[k] = 'Pending'
  for (const k of ['ot_status', 'ot_status__system']) if (v[k] === 'Pending') delete v[k]
  // v49: the PIC may no longer override Non-OT → OT; such an override is dropped (kept in the entry history).
  if (v.ot_status__override === 'OT') {
    history.push(note('Migration: removed the PIC override "OT" — only OT → Non-OT is allowed now'))
    delete v.ot_status__override
  }
  if ('ot_status_pic_input' in v) {
    const pic = v.ot_status_pic_input
    if (pic) v.ot_status__override = pic === 'Non OT' ? 'Non-OT' : pic
    delete v.ot_status_pic_input
  }
  if ('ot_status_vendor_input' in v) {
    history.push(note(`Migration: removed "OT status (vendor input)" (value "${String(v.ot_status_vendor_input ?? '')}") — the status is now calculated from the Actual OT date`))
    delete v.ot_status_vendor_input
  }
  if ('actual_ot_date_revised' in v) {
    if (!v.actual_ot_date && v.actual_ot_date_revised) v.actual_ot_date = v.actual_ot_date_revised
    delete v.actual_ot_date_revised
  }
  return migrateOtRounds({ ...entry, values: v, history })
}

/** v73: OT status in rounds (see STORE_VERSION). Runs once: an entry that has the OT check row is left alone. */
function migrateOtRounds(entry: ActivityEntry): ActivityEntry {
  const v0 = entry.values ?? {}
  const OLD = ['actual_ot_date', 'ot_status__override', 'ot_status__override_remark', 'ot_status__system', 'non_ot_reason_system', 'non_ot_target_date', 'pic_non_ot_reasons', 'revised_planned_ot_date', 'action_plan_remark']
  if (Array.isArray(v0.ot_check) || !OLD.some((k) => k in v0)) return entry
  const v: Record<string, any> = { ...v0 }
  const loops = entry.groupReviews ?? {}
  const override = v.ot_status__override === 'Non-OT'
  const loop = loops[override ? 'pic-override-plan' : 'system-non-ot']
  const accepted = loop?.status === 'accepted'
  const decided = (r: Record<string, any>) => {
    if (accepted) return { ...r, pic_decision: 'Accept', _stage: 1, _outcome: 'Accepted' }
    if (loop?.status === 'inReview') return { ...r, _stage: 0 }
    if (loop?.status === 'rejected') return { ...r, _stage: -1, _note: { by: 'PIC', text: loop.rounds?.[loop.rounds.length - 1]?.comment || 'Sent back' } }
    return r
  }
  const rows = (x: unknown) => (Array.isArray(x) ? x.filter((r) => r && typeof r === 'object' && Object.values(r).some((c) => c !== '' && c != null)) : []) as Record<string, any>[]
  const actual = v.actual_ot_date || undefined
  // The actual the PIC turned Non-OT was cleared after the vendor's plan was accepted; it is the last one in the history.
  const earlier = entry.fieldHistory?.actual_ot_date?.filter((c) => c.value).slice(-1)[0]?.value
  let reasons: Record<string, any>[] = []
  let check: Record<string, any> = {}
  let reot: Record<string, any>[] = []
  if (override) {
    const plan = v.action_plan_remark || undefined
    const target = v.revised_planned_ot_date || undefined
    reasons = rows(v.pic_non_ot_reasons).map((r) => decided({ round: 1, raised_by: 'PIC', ...r, ...(plan ? { action_plan: plan } : {}), ...(target ? { target_date: target } : {}) }))
    check = accepted ? { ...(earlier ? { actual_date: earlier } : {}), pic_status: 'Non-OT' } : { ...(actual ? { actual_date: actual } : {}), pic_status: 'Non-OT' }
    if (accepted) reot = [{ ...(target ? { due_date: target } : {}), ...(actual ? { actual_date: actual } : {}) }]
  } else {
    const target = v.non_ot_target_date || undefined
    reasons = rows(v.non_ot_reason_system).map((r) => decided({ round: 1, raised_by: 'Vendor', ...r, ...(target ? { target_date: target } : {}) }))
    // An accepted plan-based Non-OT: the actual entered afterwards is the Revised OT target date 1.
    const planBased = reasons.length > 0 && accepted
    check = !planBased && actual ? { actual_date: actual } : {}
    if (planBased) reot = [{ ...(target ? { due_date: target } : {}), ...(actual ? { actual_date: actual } : {}) }]
  }
  for (const k of OLD) delete v[k]
  delete v.ot_status
  v.ot_check = [check]
  if (reasons.length) v.non_ot_rows = reasons
  if (reot.length) v.reot = reot
  const groupReviews = { ...loops }
  delete groupReviews['system-non-ot']
  delete groupReviews['pic-override-plan']
  return { ...entry, values: v, groupReviews, history: [...entry.history, note('Migration: OT status now runs in rounds (OT check, Non-OT reasons with a target date each, Revised OT target date)')] }
}

const APPROVAL_STATUS_KEY = /approval_status|deviation_status/
/** v64: an E-Doc field on the form (not data-only) is entered by the PIC; approval statuses are Approved / Pending / Rejected. */
function manualEdocField(f: FieldDefinition): FieldDefinition {
  if (f.dataOnly || !(f.source === 'edoc' || f.edocFrom)) return f
  const approval = f.type === 'dropdown' && APPROVAL_STATUS_KEY.test(f.key)
  return { ...f, enteredBy: 'PIC', source: 'manual', edocFrom: undefined, ...(approval ? { options: ['Approved', 'Pending', 'Rejected'] } : {}) }
}
/** v64: old approval-status values in the three-value list. */
const OLD_APPROVAL: Record<string, string> = { 'Approved (OK with deviation)': 'Approved', 'Rejected (NG)': 'Rejected', 'In progress': 'Pending', 'Under approval': 'Pending', Accept: 'Approved', Reject: 'Rejected' }
function mapApprovalValues(e: ActivityEntry): ActivityEntry {
  const v = e.values ?? {}
  let changed = false
  const next = { ...v }
  for (const k of Object.keys(v)) {
    if (APPROVAL_STATUS_KEY.test(k) && typeof v[k] === 'string' && OLD_APPROVAL[v[k]]) { next[k] = OLD_APPROVAL[v[k]]; changed = true }
  }
  return changed ? { ...e, values: next } : e
}

export function migrateActivity(a: ActivityDefinition): ActivityDefinition {
  return {
    ...a,
    deviation: a.deviation ? { ...a.deviation, fetchStatus: false, manualStatus: true } : a.deviation,
    fields: a.fields.map((f0) => {
      const f = manualEdocField(f0)
      if (!f.conditionalRules?.length) return f
      const { conditionalRules: _legacy, ...rest } = f
      void _legacy
      return { ...rest, rules: [...legacyToRules(f), ...(f.rules ?? [])] }
    })
  }
}

/** v58: a stored field without an `insight` takes the seed field's (same key); the Admin's own setting is kept. */
function withSeedInsights(a: ActivityDefinition, seed: ActivityDefinition | undefined): ActivityDefinition {
  if (!seed) return a
  let changed = false
  const fields = a.fields.map((f) => {
    const s = seed.fields.find((x) => x.key === f.key)
    if (f.insight || !s?.insight) return f
    changed = true
    return { ...f, insight: s.insight }
  })
  return changed ? { ...a, fields } : a
}

/** The template's planned window before v74 (MRD − 23 … MRD + 3, a few activities shifted). */
const OLD_SEED_WINDOW: Record<string, { startOffset: number; endOffset: number }> = {
  'pp-1': { startOffset: -23, endOffset: -4 },
  'pp-2': { startOffset: -23, endOffset: 1 },
  'pp-3': { startOffset: -23, endOffset: 2 },
  'pp-10': { startOffset: -23, endOffset: 7 }
}
/** v76: the vendor sees MSIL as one (activity and its item reviews), once on upgrade. */
function withMsilView(a: ActivityDefinition, from: number): ActivityDefinition {
  if (from >= 76) return a
  const view = { roles: ['Vendor' as const], reviewersAs: 'MSIL' }
  return {
    ...a,
    outsideView: a.outsideView ?? view,
    fields: a.fields.map((f) => (f.rowReview && !f.rowReview.outsideView ? { ...f, rowReview: { ...f.rowReview, outsideView: view } } : f))
  }
}
/** v74: a stored activity without a deviation step takes the seed's ("a date beyond MRD"). Once, on upgrade. */
function withSeedDeviation(a: ActivityDefinition, seed: ActivityDefinition | undefined, from: number): ActivityDefinition {
  return from < 74 && !a.deviation && seed?.deviation ? { ...a, deviation: seed.deviation } : a
}
const RAISED_OPTIONS = ['Yes', 'No', 'Not applicable']
/** v74: the "Deviation raised" field answers Yes / No / Not applicable (a Yes/No-type field becomes a dropdown). */
function withRaisedAnswers(a: ActivityDefinition): ActivityDefinition {
  const k = a.deviation?.raisedField
  if (!k || !a.fields.some((f) => f.key === k && f.type === 'yesNo')) return a
  return { ...a, fields: a.fields.map((f) => (f.key === k ? { ...f, type: 'dropdown', options: RAISED_OPTIONS } : f)) }
}
/** v74: a stored "Deviation raised" answer Y / N becomes Yes / No. */
function migrateRaisedAnswer(e: ActivityEntry, def: ActivityDefinition | undefined): ActivityEntry {
  const k = def?.deviation?.raisedField
  const v = k ? e.values?.[k] : undefined
  if (!k || (v !== 'Y' && v !== 'N')) return e
  return { ...e, values: { ...e.values, [k]: v === 'Y' ? 'Yes' : 'No' } }
}

export function migrateStore(persisted: unknown, _from: number, seeds: MigrationSeeds): Record<string, any> {
  const s = (persisted ?? {}) as Record<string, any>
  const stored: ActivityDefinition[] = Array.isArray(s.activities) ? s.activities : []
  const seedById = new Map(seeds.activities.map((a) => [a.id, a]))
  const activities: ActivityDefinition[] = stored.map((a) =>
    RULE_CONFIG_IDS.includes(a.id) && seedById.has(a.id) ? seedById.get(a.id)! : withMsilView(withRaisedAnswers(withSeedDeviation(withSeedInsights(migrateActivity(a), seedById.get(a.id)), seedById.get(a.id), _from)), _from)
  )
  for (const seed of seeds.activities) if (!activities.some((a) => a.id === seed.id) && !stored.length) activities.push(seed)
  // Activities added in a later version: into stored data once (when upgrading from before that version).
  const added = Object.entries(ADDED_ACTIVITY_IDS).filter(([v]) => _from < Number(v)).flatMap(([, ids]) => ids)
  let templateRows = Array.isArray(s.templateRows) ? s.templateRows : undefined
  let archetypes = Array.isArray(s.archetypes) ? s.archetypes : undefined
  for (const id of added) {
    const seed = seedById.get(id)
    if (!seed || !stored.length) continue
    if (!activities.some((a) => a.id === id)) activities.push(seed)
    const rows = (seeds.templateRows ?? []).filter((r) => r.activityId === id)
    if (templateRows) templateRows = [...templateRows, ...rows.filter((r) => !templateRows!.some((x: { id: string }) => x.id === r.id))]
    if (archetypes) {
      archetypes = archetypes.map((arc: any) => {
        const seedArc = (seeds.archetypes ?? []).find((x) => x.id === arc.id)
        const obj = seedArc?.wbs.find((o) => o.activityId === id)
        return obj && !(arc.wbs ?? []).some((o: any) => o.activityId === id) ? { ...arc, wbs: [...(arc.wbs ?? []), obj] } : arc
      })
    }
  }
  if (templateRows && _from < 74) {
    const seedRow = new Map((seeds.templateRows ?? []).map((r) => [r.id, r]))
    templateRows = templateRows.map((r: TemplateRow) => {
      const seed = seedRow.get(r.id)
      const old = OLD_SEED_WINDOW[r.activityId] ?? { startOffset: -23, endOffset: 3 }
      return seed?.startOffset !== undefined && seed.endOffset !== undefined && !r.subType && r.startOffset === old.startOffset && r.endOffset === old.endOffset ? { ...r, startOffset: seed.startOffset, endOffset: seed.endOffset } : r
    })
  }
  const lists0: MasterList[] = Array.isArray(s.masterLists) ? s.masterLists : []
  // Shipped lists the Admin never edited (still the old seed, or flagged as a placeholder) take the new seed items.
  const lists = lists0.map((l) => {
    const seed = seeds.masterLists.find((m) => m.id === l.id)
    const old = OLD_SEED_LISTS[l.id]
    if (!seed || !(l.placeholder || (old && JSON.stringify(l.items) === JSON.stringify(old)))) return l
    return { ...l, items: seed.items, placeholder: seed.placeholder }
  })
  const masterLists = [...lists, ...seeds.masterLists.filter((m) => !lists.some((l) => l.id === m.id))]
  const defOf = (id: string) => activities.find((a) => a.id === id) ?? seedById.get(id)
  const entries: ActivityEntry[] = (Array.isArray(s.entries) ? s.entries : []).map((e: ActivityEntry) =>
    migrateRaisedAnswer(mapApprovalValues(migrateReasonRemarks(migrateEntryValues(e.activityId, e), defOf(e.activityId), masterLists)), defOf(e.activityId))
  )
  // Nothing stored (fresh browser or very old shape): let the store start from its seeds.
  if (!stored.length && !entries.length) return {}
  const out = { ...s, activities: stored.length ? activities : s.activities, entries, masterLists, ...(templateRows ? { templateRows } : {}), ...(archetypes ? { archetypes } : {}) }
  const out2 = _from < 78 && seeds.unconfigured ? dropUnconfigured(out, seeds.unconfigured) : out
  const out3a: Record<string, any> = _from < 79 && Array.isArray(out2.entries) ? { ...out2, entries: out2.entries.map(reopenStuckInspection) } : out2
  const out3b: Record<string, any> = _from < 85 && Array.isArray(out3a.entries) ? { ...out3a, entries: out3a.entries.map(reopenOpenCamera) } : out3a
  const out3c: Record<string, any> = _from < 86 && Array.isArray(out3b.entries) ? { ...out3b, entries: out3b.entries.map(pointClosure) } : out3b
  const out3d: Record<string, any> = _from < 88 && Array.isArray(out3c.entries) ? { ...out3c, entries: out3c.entries.map(closureDecision) } : out3c
  const out3e: Record<string, any> = _from < 89 && Array.isArray(out3d.entries) ? { ...out3d, entries: out3d.entries.map(newnessType) } : out3d
  // v89: OT / OTOP plan vs actual widgets on their dashboards (client point 186).
  const out3f: Record<string, any> = _from < 89 && Array.isArray(out3e.dashboards) ? { ...out3e, dashboards: out3e.dashboards.map((d: any) => (Array.isArray(d?.widgets) ? withDashboardExtras(d) : d)) } : out3e
  const out3g: Record<string, any> = _from < 90 && Array.isArray(out3f.entries) ? { ...out3f, entries: out3f.entries.map(homologEdocStatus) } : out3f
  const out3: Record<string, any> = _from < 93 && Array.isArray(out3g.entries) ? { ...out3g, entries: out3g.entries.map(pointTimelines) } : out3g
  // v84: every activity has its dashboard (activities added by a migration had none).
  if (_from < 84 && Array.isArray(out3.dashboards) && Array.isArray(out3.activities)) {
    const missing = (out3.activities as ActivityDefinition[]).filter((a) => !a.retired && !out3.dashboards.some((d: { activityId: string }) => d.activityId === a.id))
    if (missing.length) return { ...out3, dashboards: [...out3.dashboards, ...missing.map((a) => generateDashboardConfig(a))] }
  }
  return out3
}

/**
 * v79: a Part inspection approved while its case was still open — the vendor found NG, the PIC accepted the NG points
 * without giving his own result, so the re-inspection never started. It goes back to Submitted; opening it starts the
 * re-inspection (the vendor's NG now keeps the case open until the PIC gives his result).
 */
/** v86: the point-closure activities: their point table, check table, the columns a carried point keeps, its plan columns. */
const CLOSURE_LOOPS: Record<string, { table: string; host?: string; keep: string[]; plan: string; date: string; judge?: (h: any) => [unknown, unknown]; drop?: string[]; status?: string; actual?: string }> = {
  'pp-11': { table: 'ng_rows', host: 'reinspection', keep: ['point_no', 'raised_by', 'cat', 'obs'], plan: 'plan', date: 'date', judge: (h) => [h.vendor_status, h.msil_status], drop: ['vendor_status', 'msil_status', 'match'] },
  'pp-9': { table: 'non_ot_rows', host: 'reot', keep: ['point_no', 'raised_by', 'reason', 'remark'], plan: 'action_plan', date: 'target_date', judge: (h) => [h.system_status, h.pic_status || h.system_status], status: 'ot_status', actual: 'actual_date' },
  'mpp-1': { table: 'non_otop_reasons', host: 'otop_revised', keep: ['point_no', 'raised_by', 'due_to_ecn', 'breakup', 'detail'], plan: 'action_plan', date: 'revised_otop_date', judge: (h) => [h.system_status, h.pic_status || h.system_status], status: 'otop_status', actual: 'actual_end' },
  'mpp-5': { table: 'ng_observations', keep: ['point_no', 'raised_by', 'observation'], plan: 'action_plan', date: 'target_date' }
}
/**
 * v86: Part inspection, OT, OTOP and Process audit close point by point. Points are numbered in order; for each check k
 * already done, round k's points are carried into round k + 1 with that check's result as their judgment (OK / OT /
 * OTOP → Closed, NG / Non-… → Not closed; a point not closed keeps its old plan, accepted, so nobody owes new work for
 * the past). A check without a result leaves its carried points for the vendor's closure and MSIL's judgment.
 */
export function pointClosure(e: ActivityEntry): ActivityEntry {
  const cfg = CLOSURE_LOOPS[e.activityId]
  const v = e.values ?? {}
  if (!cfg || !Array.isArray(v[cfg.table]) || v[cfg.table].some((r: any) => r?.point_no !== undefined)) return e
  const judge = (s: unknown) => (s === 'OK' || s === 'OT' || s === 'OTOP' ? 'Closed' : s === 'NG' || s === 'Non-OT' || s === 'Non-OTOP' ? 'Not closed' : undefined)
  let no = 0
  const own: any[] = v[cfg.table].map((r: any) => ({ ...(cfg.host ? {} : { round: 1, raised_by: 'PIC' }), ...r, point_no: ++no }))
  const hosts: any[] = cfg.host && Array.isArray(v[cfg.host]) ? v[cfg.host] : []
  const out: any[] = []
  const rounds = Math.max(hosts.length + 1, ...own.map((r) => Number(r.round) || 1))
  for (let k = 1; k <= rounds; k++) {
    out.push(...own.filter((r) => (Number(r.round) || 1) === k))
    const h = hosts[k - 1]
    if (!h || !cfg.judge) continue
    let [vs, ps] = cfg.judge(h)
    // A status the system works out (not stored on the row): an earlier check led to another round, so it was not met;
    // the latest one takes the form's stored status, and is left to the system when it has an actual but no status.
    if (cfg.status && vs === undefined && ps === undefined) {
      if (k < hosts.length) vs = ps = 'NG'
      else if (v[cfg.status]) vs = ps = v[cfg.status]
      else if (cfg.actual && h[cfg.actual]) continue
    }
    const vj = judge(vs)
    const pj = judge(ps)
    const src = out.filter((r) => Number(r.round) === k && r.pic_judgment !== 'Closed')
    out.push(...src.map((r) => {
      const c: any = { ...Object.fromEntries(cfg.keep.filter((x) => r[x] !== undefined).map((x) => [x, r[x]])), round: k + 1, carried: k, _carry: `${cfg.host}:${k}`, _kept: cfg.keep }
      if (vj) { c.vendor_judgment = vj; c.vendor_closure = `Check ${k}: ${String(vs)}` }
      if (pj) c.pic_judgment = pj
      if (pj === 'Not closed') for (const x of [cfg.plan, cfg.date]) if (r[x] !== undefined) c[x] = r[x]
      if (pj) { c._stage = 1; c.pic_decision = 'Accept'; c._outcome = 'Accepted' }
      return c
    }))
  }
  const hostOut = cfg.host && Array.isArray(v[cfg.host]) && cfg.drop ? { [cfg.host]: hosts.map((r: any) => { const o = { ...r }; for (const d of cfg.drop!) delete o[d]; return o }) } : {}
  return { ...e, values: { ...v, [cfg.table]: out, ...hostOut } }
}

/** v90: Homologation's E-Doc approval status uses Under approval for Pending. */
/**
 * v93 (live closure): a point already carried gets its timelines — the original (its first plan date) and the one to
 * meet now (its plan date in the round it came from) — so its status can be shown. Nothing else changes.
 */
export function pointTimelines(e: ActivityEntry): ActivityEntry {
  const cfg = CLOSURE_LOOPS[e.activityId]
  const raw: Record<string, any>[] | undefined = cfg ? e.values?.[cfg.table] : undefined
  // Process audit's own "Actual closure date" is now the shared "Closed on".
  const rows: Record<string, any>[] | undefined = Array.isArray(raw) ? raw.map((r): Record<string, any> => (r && 'actual_closure_date' in r ? (({ actual_closure_date, ...rest }: Record<string, any>) => ({ ...rest, ...(rest.closed_on || !actual_closure_date ? {} : { closed_on: actual_closure_date }) }))(r) : r)) : raw
  if (!cfg || !Array.isArray(rows) || !rows.some((r, i) => (r?.carried && !r.pt_due) || r !== raw![i])) return e
  const plan = (no: unknown, round: unknown) => rows.find((r) => r?.point_no === no && Number(r?.round) === Number(round))?.[cfg.date]
  const first = (no: unknown) => rows.filter((r) => r?.point_no === no && r?.[cfg.date]).sort((a, b) => Number(a.round) - Number(b.round))[0]?.[cfg.date]
  const next = rows.map((r) => {
    if (!r?.carried || r.pt_due) return r
    const due = plan(r.point_no, r.carried)
    const orig = first(r.point_no) ?? due
    return { ...r, ...(due ? { pt_due: due } : {}), ...(orig ? { pt_first_due: orig } : {}) }
  })
  return { ...e, values: { ...e.values, [cfg.table]: next } }
}

export function homologEdocStatus(e: ActivityEntry): ActivityEntry {
  return (e.activityId === 'mpp-7' || e.activityId === 'sop-9') && e.values?.e_doc_approval_status === 'Pending' ? { ...e, values: { ...e.values, e_doc_approval_status: 'Under approval' } } : e
}

/** v89: the newness type options became New Technology / New Design / Both. */
const NEWNESS_V89: Record<string, string> = { 'New Technology/New Process': 'New Technology', 'New Technology/New Design': 'Both' }
export function newnessType(e: ActivityEntry): ActivityEntry {
  const t = e.values?.newness_type
  return typeof t === 'string' && NEWNESS_V89[t] ? { ...e, values: { ...e.values, newness_type: NEWNESS_V89[t] } } : e
}

/** v88: MSIL's Closed / Not closed on a point → Accept / Reject; its closure remark → the PIC remark (when empty). */
export function closureDecision(e: ActivityEntry): ActivityEntry {
  const cfg = CLOSURE_LOOPS[e.activityId]
  const v = e.values ?? {}
  if (!cfg || !Array.isArray(v[cfg.table]) || !v[cfg.table].some((r: any) => r?.pic_judgment === 'Closed' || r?.pic_judgment === 'Not closed' || r?.pic_closure_remark !== undefined)) return e
  const rows = v[cfg.table].map((r: any) => {
    const o = { ...r }
    if (o.pic_judgment === 'Closed') o.pic_judgment = 'Accept'
    else if (o.pic_judgment === 'Not closed') o.pic_judgment = 'Reject'
    if (o.pic_closure_remark !== undefined) {
      if (!o.pic_remark) o.pic_remark = o.pic_closure_remark
      delete o.pic_closure_remark
    }
    return o
  })
  return { ...e, values: { ...v, [cfg.table]: rows } }
}

/** v85: a homologation form approved while its camera was not yet verified Implemented (and no deviation closed it). */
export function reopenOpenCamera(e: ActivityEntry): ActivityEntry {
  const v = e.values ?? {}
  const rows: any[] = Array.isArray(v.camera_status) ? v.camera_status : []
  const lastRow = rows[rows.length - 1]
  const open = (e.activityId === 'mpp-7' || e.activityId === 'sop-9') && e.validationState === 'Approved' && v.homologation_applicable === 'Y' &&
    v.regulatory_marking_applicable === 'Y' && !!lastRow && lastRow.msil_verification !== 'Implemented' && (!v.deviation_raised || v.deviation_raised === 'No')
  if (!open) return e
  return { ...e, validationState: 'Submitted', history: [...(e.history ?? []), { timestamp: new Date().toISOString(), persona: 'System' as any, action: 'Reopened', comment: 'The camera is not verified as implemented yet: the cycle continues.' }] }
}

export function reopenStuckInspection(e: ActivityEntry): ActivityEntry {
  const v = e.values ?? {}
  const first = Array.isArray(v.first_inspection) ? v.first_inspection[0] : undefined
  const points: any[] = Array.isArray(v.ng_rows) ? v.ng_rows : []
  const stuck = e.activityId === 'pp-11' && e.validationState === 'Approved' && first?.vendor_status === 'NG' && !first?.msil_status &&
    !(Array.isArray(v.reinspection) && v.reinspection.length) && points.length > 0 && points.every((r) => r.pic_decision === 'Accept')
  if (!stuck) return e
  return { ...e, validationState: 'Submitted', history: [...(e.history ?? []), { timestamp: new Date().toISOString(), persona: 'System' as any, action: 'Reopened', comment: 'Re-inspection due: the NG points were accepted but the re-inspection had not started.' }] }
}

/**
 * v78: the activities and template rows the prototype no longer configures leave the stored data with everything that
 * hangs off them (entries, documents, delay records, notifications, dashboards, WBS objects). Activities an Admin built
 * themselves are never in the list, so they stay.
 */
export function dropUnconfigured(s: Record<string, any>, gone: { activityIds: string[]; rowIds: string[] }): Record<string, any> {
  const acts = new Set(gone.activityIds)
  const storedRows: TemplateRow[] | undefined = Array.isArray(s.templateRows) ? s.templateRows : undefined
  const rows = new Set([...gone.rowIds, ...(storedRows ?? []).filter((r) => acts.has(r.activityId)).map((r) => r.id)])
  const onRow = (id: unknown) => [...rows].some((r) => typeof id === 'string' && (id === r || id.startsWith(`entry-${r}-`)))
  const keep = (x: { activityId?: string; templateRowId?: string; rowId?: string; id?: string }) =>
    !(x.activityId && acts.has(x.activityId)) && !onRow(x.templateRowId) && !onRow(x.rowId)
  const arr = (k: string, f: (x: any) => boolean) => (Array.isArray(s[k]) ? { [k]: s[k].filter(f) } : {})
  return {
    ...s,
    ...arr('activities', (a) => !acts.has(a.id)),
    ...arr('templateRows', (r) => !rows.has(r.id)),
    ...arr('entries', keep),
    ...arr('documents', keep),
    ...arr('auditLog', keep),
    ...arr('delayReasons', keep),
    ...arr('notifications', keep),
    ...arr('dashboards', (d) => !acts.has(d.activityId)),
    ...arr('drafts', (d) => !d.sourceId || !acts.has(d.sourceId)),
    ...(Array.isArray(s.crossDashboards) ? { crossDashboards: s.crossDashboards.map((c: any) => ({ ...c, activityIds: (c.activityIds ?? []).filter((id: string) => !acts.has(id)) })) } : {}),
    ...(Array.isArray(s.historyTransferRequests) ? { historyTransferRequests: s.historyTransferRequests.map((h: any) => ({ ...h, templateRowIds: (h.templateRowIds ?? []).filter((id: string) => !rows.has(id)) })) } : {}),
    ...(Array.isArray(s.archetypes) ? { archetypes: s.archetypes.map((a: any) => ({ ...a, wbs: (a.wbs ?? []).filter((o: any) => !o.activityId || !acts.has(o.activityId)) })) } : {})
  }
}
