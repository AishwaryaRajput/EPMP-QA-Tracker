//#region src/domain/index.ts
/** Build the canonical template row id: `tpl-<section>-<activityId>-<milestoneId>`. */
const makeTemplateRowId = (section, activityId, milestoneId) => `tpl-${section}-${activityId}-${milestoneId}`;
/** Build a sub-type-qualified template row id: `tpl-<section>-<activityId>-<milestoneId>-<subType>`. */
const makeTimelineRowId = (section, activityId, milestoneId, subType) => `tpl-${section}-${activityId}-${milestoneId}-${subType}`;
/** Standard reasons a vendor can give when an activity is late. Shared by the pop-up and the PIC review. */
const DELAY_REASON_CATEGORIES = [
	"Drawing or design change (ECN)",
	"MSIL input pending (approval, drawing, go-ahead)",
	"Tool or process not ready",
	"Material or sub-supplier (Tier-2) delay",
	"Capacity or manpower constraint",
	"Testing or lab delay",
	"Vendor internal delay",
	"Others"
];
Object.fromEntries([
	{
		id: "Engine",
		label: "Engine"
	},
	{
		id: "Weld",
		label: "Weld"
	},
	{
		id: "RubberAssy",
		label: "Rubber Assy"
	},
	{
		id: "PlasticAssy",
		label: "Plastic Assy"
	},
	{
		id: "OtherAssy",
		label: "Other Assy"
	}
].map((c) => [c.id, c.label]));
const SUBTYPE_LABEL = {
	Kani: "Kani MRD",
	Jig: "Jig MRD",
	Weld: "Weld MRD",
	Engine: "Engine MRD",
	Transmission: "Transmission MRD",
	Assembly: "Assembly MRD",
	ActualQVDate: "Actual QV Date"
};
/**
* MRD sub-types that exist under each milestone, straight from the client's list.
* Kani/Jig are Weld-only (see WELD_ONLY_SUBTYPES) but still listed under the milestone that offers them.
*  PP    : Kani, Jig, Weld, Engine, Transmission, Assembly, Actual QV Date
*  MPP   : Jig, Weld, Engine, Transmission, Assembly, Actual QV Date   (no Kani)
*  SOP   : Jig (on basis of change content), Weld, Engine, Transmission
*/
const MILESTONE_SUBTYPES = {
	PP: [
		"Kani",
		"Jig",
		"Weld",
		"Engine",
		"Transmission",
		"Assembly",
		"ActualQVDate"
	],
	MPP: [
		"Jig",
		"Weld",
		"Engine",
		"Transmission",
		"Assembly",
		"ActualQVDate"
	],
	SOP: [
		"Jig",
		"Weld",
		"Engine",
		"Transmission"
	]
};
/** Composite key for a sub-type MRD date on ModelRecord.mrds, e.g. 'PP:Weld'. */
function subTypeMrdKey(milestoneId, subType) {
	return subType ? `${milestoneId}:${subType}` : milestoneId;
}
//#endregion
//#region src/domain/wbsTree.ts
/** Pre-order walk with WBS codes. A row whose parent is missing is treated as top-level. */
function wbsTree(wbs) {
	const ids = new Set(wbs.map((o) => o.id));
	const kids = /* @__PURE__ */ new Map();
	for (const o of wbs) {
		const p = o.parentId && ids.has(o.parentId) ? o.parentId : "";
		kids.set(p, [...kids.get(p) ?? [], o]);
	}
	const out = [];
	const walk = (parent, prefix, depth) => (kids.get(parent) ?? []).forEach((o, i) => {
		const n = prefix ? `${prefix}.${i + 1}` : `${i + 1}`;
		out.push({
			obj: o,
			code: `WBS-${n}`,
			depth
		});
		walk(o.id, n, depth + 1);
	});
	walk("", "", 0);
	return out;
}
const milestoneRows = (arc) => arc ? wbsTree(arc.wbs).map((n) => n.obj).filter((o) => o.level === "Milestone") : [];
/**
* The milestone list used by filters, dashboards and section templates: every archetype's milestones. Milestones
* are independent per archetype, so a name used by two archetypes is shown with the archetype id.
*/
function deriveMilestones(archetypes) {
	const rows = archetypes.flatMap((a) => milestoneRows(a).map((m) => ({
		a,
		m
	})));
	const count = /* @__PURE__ */ new Map();
	for (const { m } of rows) count.set(m.name.trim(), (count.get(m.name.trim()) ?? 0) + 1);
	const seen = /* @__PURE__ */ new Set();
	const out = [];
	for (const { a, m } of rows) {
		if (seen.has(m.id)) continue;
		seen.add(m.id);
		const name = m.name.trim() || m.id;
		out.push({
			id: m.id,
			label: (count.get(m.name.trim()) ?? 0) > 1 ? `${name} (${a.id})` : name,
			mandatory: !!m.dateRequired
		});
	}
	return out;
}
//#endregion
//#region src/domain/ruleDsl.ts
const F = (key, attr) => ({
	kind: "field",
	key,
	...attr ? { attr } : {}
});
const K = (value) => ({
	kind: "const",
	value
});
const TODAY = { kind: "today" };
const MRD = { kind: "mrd" };
/** The latest date entered on the form (see Operand 'latestDate'). */
const LATEST_DATE = { kind: "latestDate" };
const OFFSET = (base, days) => ({
	kind: "offset",
	base,
	days
});
const c = (op) => (left, right) => ({
	left,
	op,
	...right ? { right } : {}
});
const filled = (left) => c("filled")(left);
const blank = (left) => c("blank")(left);
const eq = c("=");
const ne = c("!=");
const gt = c(">");
const lt = c("<");
const ge = c(">=");
const le = c("<=");
const oneOf = (left, list) => ({
	left,
	op: "oneOf",
	list
});
const anyRow = (table, cond) => ({
	...cond,
	anyRowOf: table
});
const AND = (...items) => ({
	op: "AND",
	items
});
const OR = (...items) => ({
	op: "OR",
	items
});
const val = (value) => ({
	kind: "const",
	value
});
//#endregion
//#region src/domain/stageMacro.ts
const mk = (o) => ({
	type: "text",
	mandatory: false,
	enteredBy: "Vendor",
	source: "manual",
	validatedBy: null,
	showOnDashboard: false,
	...o
});
function buildStage(o) {
	const by = o.filler ?? "Vendor";
	const notify = o.notifyRoles ?? ["PIC"];
	const sec = o.section;
	const k = (s) => `${o.prefix}_${s}`;
	const date = (key, label, planned) => mk({
		key: k(key),
		label: `${o.label} ${label}`,
		type: "date",
		enteredBy: by,
		validatedBy: "PIC",
		section: sec,
		...planned ? { notifyOnChange: { roles: notify } } : {}
	});
	const ids = (s) => `${o.prefix}-${s}`;
	const rules = [];
	const base = {
		scope: "fields",
		left: [],
		right: []
	};
	const fields = [];
	if (o.kind === "range") {
		const words = o.statusWords ?? [
			"Pending",
			"Started",
			"Completed"
		];
		fields.push(date("planned_start_date", "Planned Start Date", true), date("planned_end_date", "Planned End Date", true), date("actual_start_date", "Actual Start Date", false), date("actual_end_date", "Actual End Date", false), mk({
			key: k("status"),
			label: `${o.label} Status`,
			type: "dropdown",
			options: words,
			enteredBy: "System",
			source: "calculated",
			section: sec,
			visibleToVendor: true,
			calc: {
				rules: [{
					when: AND(filled(F(k("actual_start_date"))), blank(F(k("actual_end_date")))),
					value: val(words[1])
				}, {
					when: AND(filled(F(k("actual_start_date"))), filled(F(k("actual_end_date")))),
					value: val(words[2])
				}],
				else: val(words[0])
			}
		}), mk({
			key: k("delay_remark"),
			label: `${o.label} Delay Remark`,
			type: "longText",
			enteredBy: by,
			validatedBy: "PIC",
			section: sec,
			rules: [{
				when: OR(gt(F(k("actual_start_date")), F(k("planned_start_date"))), gt(F(k("actual_end_date")), F(k("planned_end_date")))),
				action: "show"
			}, {
				when: OR(gt(F(k("actual_start_date")), F(k("planned_start_date"))), gt(F(k("actual_end_date")), F(k("planned_end_date")))),
				action: "makeMandatory"
			}]
		}));
		rules.push({
			...base,
			id: ids("plan-order"),
			op: ">=",
			type: "compare",
			field: k("planned_end_date"),
			compareTo: F(k("planned_start_date")),
			message: `${o.label}: Planned End must be on or after Planned Start`
		}, {
			...base,
			id: ids("as-future"),
			op: "<=",
			type: "notFuture",
			field: k("actual_start_date"),
			message: `${o.label}: Actual Start cannot be in the future`
		}, {
			...base,
			id: ids("ae-future"),
			op: "<=",
			type: "notFuture",
			field: k("actual_end_date"),
			message: `${o.label}: Actual End cannot be in the future`
		}, {
			...base,
			id: ids("ae-needs-as"),
			op: "=",
			type: "requires",
			field: k("actual_end_date"),
			requiresField: k("actual_start_date"),
			message: `${o.label}: enter Actual Start before Actual End`
		}, {
			...base,
			id: ids("ae-order"),
			op: ">=",
			type: "compare",
			field: k("actual_end_date"),
			compareTo: F(k("actual_start_date")),
			message: `${o.label}: Actual End must be on or after Actual Start`
		});
	} else {
		const words = o.statusWords ?? ["Pending", "Done"];
		fields.push(date("planned_date", "Planned Date", true), date("actual_date", "Actual Date", false), mk({
			key: k("status"),
			label: `${o.label} Status`,
			type: "dropdown",
			options: words,
			enteredBy: "System",
			source: "calculated",
			section: sec,
			visibleToVendor: true,
			calc: {
				rules: [{
					when: filled(F(k("actual_date"))),
					value: val(words[1])
				}],
				else: val(words[0])
			}
		}), mk({
			key: k("delay_remark"),
			label: `${o.label} Delay Remark`,
			type: "longText",
			enteredBy: by,
			validatedBy: "PIC",
			section: sec,
			rules: [{
				when: gt(F(k("actual_date")), F(k("planned_date"))),
				action: "show"
			}, {
				when: gt(F(k("actual_date")), F(k("planned_date"))),
				action: "makeMandatory"
			}]
		}));
		rules.push({
			...base,
			id: ids("a-future"),
			op: "<=",
			type: "notFuture",
			field: k("actual_date"),
			message: `${o.label}: Actual Date cannot be in the future`
		});
	}
	return {
		fields,
		validationRules: rules
	};
}
[...[
	"ECN case",
	"Tool maker selection delay",
	"Tool go-ahead delay (MSIL)",
	"Tool go-ahead delay (Vendor)",
	"Design finalization delay (Vendor internal)",
	"Tool maturation delay",
	"Others"
].slice(0, -1)];
[...DELAY_REASON_CATEGORIES];
/** Fields that hold a delay reason (Lessons → "top delay reason"). Config flag `isDelayReason` on the field, set here for the seeded sheet keys. */
const DELAY_REASON_FIELD_KEYS = [
	"non_otop_reason",
	"delay_reason",
	"ot_delay_reason",
	"otop_delay_reason",
	"otop_start_delay_reason",
	"first_inspection",
	"reinspection"
];
/** Fields that feed the Lessons-learnt track record (FieldDefinition.insight), by seeded sheet key. */
const INSIGHT_FIELDS = {
	inspection_status: {
		kind: "result",
		ngValue: "NG"
	},
	status: {
		kind: "result",
		ngValue: "NG"
	},
	bcf_status: {
		kind: "result",
		ngValue: "NG"
	},
	audit_status: {
		kind: "result",
		ngValue: "NG"
	},
	ng_dropdown: { kind: "ngCategory" },
	ng_category: { kind: "ngCategory" },
	ng_rows: {
		kind: "ngCategory",
		column: "cat"
	},
	otop_status: {
		kind: "onTime",
		onValue: "OTOP",
		missValue: "Non-OTOP"
	}
};
/** Fields whose value (compared as text) marks the part as late / beyond MRD. Config flag `lateWhen`. */
const LATE_FIELD_VALUES = {
	actual_date_beyond_mrd: "Y",
	correction_beyond_mrd: "true"
};
/** Field-level config merged onto the generated field list: activityId → field key → config. */
const FIELD_CONFIG_OVERLAY = {
	"pp-1": { target_date_msil_drawing: { calc: { rules: [{
		when: filled(MRD),
		value: {
			kind: "operand",
			operand: MRD
		}
	}] } } },
	"pp-10": { accuracy: { calc: {
		rules: [],
		else: {
			kind: "percent",
			part: "ok_parameters",
			total: "total_parameters",
			decimals: 1
		}
	} } },
	"pp-11": { correction_beyond_mrd: { calc: {
		rules: [{
			when: AND(filled(MRD), anyRow("ng_rows", gt(F("date"), MRD))),
			value: val(true)
		}],
		else: val(false)
	} } }
};
/** Activity-level rule config for generated activities (deviation trigger of sop-1, previously a hard-coded pop-up). */
const ACTIVITY_RULE_OVERLAY = { "sop-1": { deviation: {
	when: AND(filled(F("actual_otop_date")), filled(MRD), gt(F("actual_otop_date"), MRD)),
	title: "Deviation — Actual date beyond MRD",
	message: "The actual date is beyond the MRD. A deviation E-Doc is required: enter the E-Doc number and the deviation approval status.",
	raisedField: "deviation_raised_pop_up",
	edocField: "e_doc_number",
	statusField: "deviation_approval_status",
	enteredBy: "PIC",
	fetchStatus: false,
	manualStatus: true
} } };
const S1 = "1 · Tool Go-Ahead";
const S2 = "2 · Tool Cutting";
const S3 = "3 · Tool Assembly";
const S4 = "4 · Tool Trial";
const S5 = "5 · OT status";
const S8 = "8 · Deviation";
const cutting = buildStage({
	prefix: "tool_cutting",
	label: "Tool Cutting",
	kind: "range",
	section: S2
});
const assembly = buildStage({
	prefix: "tool_assembly",
	label: "Tool Assembly",
	kind: "range",
	section: S3
});
const trial = buildStage({
	prefix: "tool_trial",
	label: "Tool Trial",
	kind: "single",
	section: S4
});
/** Stage-macro fields are FieldDefinitions; map them back to the config shape used by PP_FIELD_CONFIG. */
/**
* A later date of a chain can't be entered until every step before it is done (client point 185, sanity rule): each
* actual after the first is read-only while any earlier step is missing its planned or its actual date.
*/
/**
* Dates given in phases (client, Dec 8 — OTOP, then OT): editable whenever, also while the form is with MSIL; MSIL is
* told of each date entered; a change to a date already sent needs a reason.
*/
const STAGED_DATE_NOTIFY = {
	roles: ["PIC"],
	requireReason: true,
	onEntry: true,
	reasonOnceSent: true
};
const staged = (s) => s.t === "date" && s.by === "Vendor" ? {
	...s,
	alwaysEditable: true,
	notify: STAGED_DATE_NOTIFY
} : s.by === "Vendor" && s.k.endsWith("_delay_remark") ? {
	...s,
	alwaysEditable: true
} : s;
function gateChain(specs, chain) {
	return specs.map((s) => {
		const i = chain.findIndex(([a]) => a === s.k);
		if (i <= 0) return s;
		const prev = specs.find((x) => x.k === chain[i - 1][0]);
		const message = `Enter every earlier date first (planned and actual), up to ${prev ? prev.l.replace(/\s*Actual\s*/i, " ").replace(/\s+/g, " ").trim() : "the step before"}.`;
		return {
			...s,
			frules: [...s.frules ?? [], {
				when: EARLIER_OPEN(chain.slice(0, i)),
				action: "makeReadOnly",
				message
			}]
		};
	});
}
/** Some step of these is missing its planned or its actual date. */
const EARLIER_OPEN = (steps) => OR(...steps.flatMap(([actual, planned]) => [blank(F(planned)), blank(F(actual))]));
/** OT's actual dates in order (with their plans): tool cutting start → end → assembly start → end → tool trial (→ OT). */
const OT_ACTUAL_CHAIN = [
	["tool_cutting_actual_start_date", "tool_cutting_planned_start_date"],
	["tool_cutting_actual_end_date", "tool_cutting_planned_end_date"],
	["tool_assembly_actual_start_date", "tool_assembly_planned_start_date"],
	["tool_assembly_actual_end_date", "tool_assembly_planned_end_date"],
	["tool_trial_actual_date", "tool_trial_planned_date"]
];
/** Every date before OT (tool cutting, assembly, trial: planned and actual) is in. */
const OT_STEPS_DONE = AND(...OT_ACTUAL_CHAIN.flatMap(([actual, planned]) => [filled(F(planned)), filled(F(actual))]));
const toSpec = (f) => ({
	k: f.key,
	l: f.label,
	t: f.type,
	o: f.options,
	by: f.enteredBy,
	src: f.source,
	val: f.validatedBy === "PIC",
	req: f.mandatory,
	vendor: f.visibleToVendor,
	frules: f.rules,
	calc: f.calc,
	notify: f.notifyOnChange,
	section: f.section
});
const OT_LIMIT = OFFSET(MRD, { param: "ot_mrd_grace_days" });
const TARGET = OFFSET(MRD, {
	param: "target_days",
	negate: true
});
const IS_NON_OT = eq(F("ot_status"), K("Non-OT"));
const LATE_ACTUAL = AND(filled(F("actual_ot_date")), gt(F("actual_ot_date"), OT_LIMIT));
const count$1 = (table, where) => ({
	rules: [],
	else: {
		kind: "aggregate",
		fn: "count",
		sources: [{ table }],
		...where ? { where } : {}
	}
});
const fromField$1 = (key) => ({
	rules: [{
		when: filled(F(key)),
		value: {
			kind: "operand",
			operand: F(key)
		}
	}],
	else: val("")
});
/**
* Point-by-point closure (OT, OTOP; Part inspection has the same shape): each point (NG point / Non-OT reason) gets a
* plan and target date; at the next check it is carried into the next round with the same number, where the vendor
* gives a closure comment and judgment (Closed / Not closed); MSIL accepts (= closed) or rejects (= not closed) it with
* its ✓ / ✕ on the row. A point not closed takes a new plan and target date, which MSIL accepts, and is carried again;
* new points can be raised in any round. Every plan and target date is accepted by MSIL before the next check opens.
* `plan` / `date` = the plan columns.
*/
const CLOSED_NOT = ["Closed", "Not closed"];
const CARRIED_ROW = filled(F("carried"));
/** MSIL accepted the point's closure. */
const POINT_CLOSED = eq(F("pic_judgment"), K("Accept"));
const NEEDS_PLAN_ROW = OR(blank(F("carried")), eq(F("vendor_judgment"), K("Not closed")), eq(F("pic_judgment"), K("Reject")));
/**
* Live closure (client, Nov 26): each carried point is judged against its own timeline and closed on its own — the
* vendor sends it to MSIL as soon as it is done (RowReview.sendEachRow); its status shows where it stands.
*/
const POINT_STATUSES = [
	"Plan accepted: vendor to close",
	"Due this week",
	"Overdue",
	"Closure awaiting MSIL",
	"Closure rejected",
	"Closed on time",
	"Closed late"
];
const VENDOR_CLOSED = eq(F("vendor_judgment"), K("Closed"));
const CLOSED_LATE = AND(VENDOR_CLOSED, filled(F("closed_on")), filled(F("pt_due")), gt(F("closed_on"), F("pt_due")));
/** The point's status chip (RowStatus): closed on time / late against its original timeline, else where it stands. */
const pointStatusCalc = {
	rules: [
		{
			when: AND(CARRIED_ROW, POINT_CLOSED, OR(blank(F("pt_first_due")), blank(F("closed_on")), le(F("closed_on"), F("pt_first_due")))),
			value: val("Closed on time")
		},
		{
			when: AND(CARRIED_ROW, POINT_CLOSED),
			value: val("Closed late")
		},
		{
			when: AND(CARRIED_ROW, OR(eq(F("pic_judgment"), K("Reject")), eq(F("vendor_judgment"), K("Not closed")))),
			value: val("Closure rejected")
		},
		{
			when: AND(CARRIED_ROW, VENDOR_CLOSED, ge(F("_stage"), K(0))),
			value: val("Closure awaiting MSIL")
		},
		{
			when: AND(CARRIED_ROW, filled(F("pt_due")), gt(TODAY, F("pt_due"))),
			value: val("Overdue")
		},
		{
			when: AND(CARRIED_ROW, filled(F("pt_due")), le(F("pt_due"), OFFSET(TODAY, 7))),
			value: val("Due this week")
		},
		{
			when: CARRIED_ROW,
			value: val("Plan accepted: vendor to close")
		}
	],
	else: val("")
};
/** Carried into the next round: the original timeline (kept from the first round) and the timeline to meet now. */
const liveCopy = (plan) => [{
	to: "pt_first_due",
	from: ["pt_first_due", plan]
}, {
	to: "pt_due",
	from: [plan]
}];
/**
* The PIC's two judgments on a point, named as the client asked (Dec 8): the action plan (Accept / Send back, a remark
* required to send back) and the point's closure (Closed / Open). Stored as Accept / Reject; only the words differ.
*/
const PLAN_DECISION = {
	label: "PIC review of Action Plan",
	optionLabels: {
		Accept: "Accept",
		Reject: "Send back"
	}
};
const CLOSURE_DECISION = {
	label: "PIC review of Point Closure",
	optionLabels: {
		Accept: "Closed",
		Reject: "Open"
	}
};
/** One decision column for both: the closure on a point the vendor closed, the plan on a point that needs one. */
const pointDecisionCol = (needsPlan) => ({
	key: "pic_decision",
	label: CLOSURE_DECISION.label,
	optionLabels: CLOSURE_DECISION.optionLabels,
	altLabel: {
		when: needsPlan,
		label: PLAN_DECISION.label,
		optionLabels: PLAN_DECISION.optionLabels
	},
	type: "dropdown",
	options: ["Accept", "Reject"],
	enteredBy: "PIC",
	required: true
});
const closureCols = () => [
	{
		key: "pt_status",
		label: "Point status",
		type: "dropdown",
		options: POINT_STATUSES,
		enteredBy: "System",
		showRule: CARRIED_ROW,
		calc: pointStatusCalc
	},
	{
		key: "pt_first_due",
		label: "Original timeline",
		type: "date",
		enteredBy: "System",
		showRule: CARRIED_ROW
	},
	{
		key: "pt_due",
		label: "Revised timeline",
		type: "date",
		enteredBy: "System",
		showRule: AND(CARRIED_ROW, filled(F("pt_due")), ne(F("pt_due"), F("pt_first_due")))
	},
	{
		key: "vendor_closure",
		label: "Vendor closure comment",
		type: "longText",
		enteredBy: "Vendor",
		showRule: CARRIED_ROW,
		requiredRule: CARRIED_ROW
	},
	{
		key: "vendor_judgment",
		label: "Vendor judgment",
		type: "dropdown",
		options: CLOSED_NOT,
		enteredBy: "Vendor",
		showRule: CARRIED_ROW,
		requiredRule: CARRIED_ROW
	},
	{
		key: "closed_on",
		label: "Closed on",
		type: "date",
		enteredBy: "Vendor",
		showRule: AND(CARRIED_ROW, VENDOR_CLOSED),
		requiredRule: AND(CARRIED_ROW, VENDOR_CLOSED)
	},
	{
		key: "late_reason",
		label: "Reason closed after timeline",
		type: "longText",
		enteredBy: "Vendor",
		showRule: AND(CARRIED_ROW, CLOSED_LATE),
		requiredRule: AND(CARRIED_ROW, CLOSED_LATE)
	},
	{
		key: "pic_judgment",
		label: CLOSURE_DECISION.label,
		optionLabels: CLOSURE_DECISION.optionLabels,
		type: "dropdown",
		options: ["Accept", "Reject"],
		enteredBy: "System",
		showRule: CARRIED_ROW
	},
	{
		key: "pic_judged_on",
		label: "MSIL checked on",
		type: "date",
		enteredBy: "System",
		visibleTo: ["System"]
	}
];
/** MSIL's review of a point: its plan and target date, or (carried, vendor says closed) its closure. */
const pointStage = () => ({
	role: "PIC",
	decisionColumn: "pic_decision",
	acceptValue: "Accept",
	rejectValue: "Reject",
	columns: ["pic_remark"],
	commentColumn: "pic_remark",
	rejectTo: [{
		label: "Send back to Vendor",
		to: "Vendor"
	}],
	recordTo: {
		column: "pic_judgment",
		when: {
			column: "vendor_judgment",
			equals: ["Closed"]
		},
		dateColumn: "pic_judged_on"
	}
});
/**
* Live point rounds (client, Dec 8 — OTOP, then Part inspection), for a point table whose plan columns are `plan` / `date`:
*  - The next round opens as soon as the vendor SENDS a point's plan and date (no wait for the PIC).
*  - The PIC decides the plan (Accept / Reject) and, separately, the closure; the closure is decided only once the plan
*    of that point is accepted. A rejected plan sets aside a closure already given: the point stays in its round.
*  - Before its date the vendor can only close a point; once the date has passed without closure, or MSIL rejects the
*    closure, the vendor gives a new plan and date (with the reason for the delay) and the point moves on.
*  - Each carried point shows at once where it stands (e.g. "Vendor closed"), counted in its round's header.
*/
function livePoints(o) {
	const VENDOR_CLOSED = eq(F("vendor_judgment"), K("Closed"));
	/** A carried point past its date and not closed: a new plan and date are owed. */
	const OVERDUE = AND(CARRIED_ROW, ne(F("vendor_judgment"), K("Closed")), filled(F("pt_due")), gt(TODAY, F("pt_due")));
	/**
	* Client, Dec 9: before its date the vendor may ask to revise an open point's timeline ("Revise timeline"), with the
	* reason and a remark; it then gives a new plan (vendor comment) and date, which MSIL accepts or sends back — as for an
	* overdue point, only earlier.
	*/
	const REVISING = AND(CARRIED_ROW, eq(F("revise"), K("Revise timeline")));
	/** The point needs (a new) plan and date. */
	const NEEDS = OR(blank(F("carried")), eq(F("pic_judgment"), K("Reject")), REVISING);
	/** Sent to MSIL (awaiting or accepted), with its plan and date: ready for the next round. */
	const READY = AND(ne(F("pic_judgment"), K("Accept")), NEEDS, OR(ge(F("_stage"), K(0)), blank(F("_note")), ne(F(o.plan), F(`_returned.${o.plan}`))), filled(F(o.plan)), filled(F(o.date)));
	/**
	* A carried point the vendor has not closed yet (and that is not overdue): its closure is owed, so the form comes back
	* to the vendor for it (as agreed first); past its date a new plan is owed instead.
	*/
	/** MSIL has decided the closure (Closed or Open): its cells stay as they were submitted. */
	const CLOSURE_DECIDED = filled(F("pic_judgment"));
	const CLOSURE_OWED = AND(CARRIED_ROW, blank(F("vendor_judgment")), ne(F(o.overdueKey), K("Yes")), filled(F("pt_due")), le(F("pt_due"), TODAY));
	const STATUSES = [
		"Closure awaiting MSIL",
		"Closure awaiting MSIL · plan pending",
		"Closure rejected",
		"New target date given",
		"New target date requested",
		"Overdue",
		"Due this week",
		"Plan accepted: vendor to close",
		"Closed on time",
		"Closed late"
	];
	const statusCalc = {
		rules: [
			{
				when: AND(CARRIED_ROW, eq(F("pic_judgment"), K("Accept")), OR(blank(F("pt_first_due")), blank(F("closed_on")), le(F("closed_on"), F("pt_first_due")))),
				value: val("Closed on time")
			},
			{
				when: AND(CARRIED_ROW, eq(F("pic_judgment"), K("Accept"))),
				value: val("Closed late")
			},
			{
				when: AND(CARRIED_ROW, eq(F("pic_judgment"), K("Reject"))),
				value: val("Closure rejected")
			},
			{
				when: AND(CARRIED_ROW, VENDOR_CLOSED, ne(F("plan_ok"), K("Accept"))),
				value: val("Closure awaiting MSIL · plan pending")
			},
			{
				when: AND(CARRIED_ROW, VENDOR_CLOSED),
				value: val("Closure awaiting MSIL")
			},
			{
				when: AND(REVISING, eq(F("pic_decision"), K("Accept"))),
				value: val("New target date given")
			},
			{
				when: REVISING,
				value: val("New target date requested")
			},
			{
				when: OVERDUE,
				value: val("Overdue")
			},
			{
				when: AND(CARRIED_ROW, filled(F("pt_due")), le(F("pt_due"), OFFSET(TODAY, 7))),
				value: val("Due this week")
			},
			{
				when: CARRIED_ROW,
				value: val("Plan accepted: vendor to close")
			}
		],
		else: val("")
	};
	const ROW_STATUS = {
		column: "pt_status",
		tones: {
			"Closure awaiting MSIL": "accent",
			"Closure awaiting MSIL · plan pending": "warning",
			"Closure rejected": "danger",
			"New target date given": "accent",
			"New target date requested": "warning",
			Overdue: "danger",
			"Due this week": "warning",
			"Plan accepted: vendor to close": "neutral",
			"Closed on time": "success",
			"Closed late": "danger"
		},
		onTime: "Closed on time",
		late: "Closed late"
	};
	/** The carried point's closure: only "Closed" (no "Not closed"), with its comment and date. */
	const closureColsLive = () => [
		{
			key: "pt_status",
			label: "Point status",
			type: "dropdown",
			options: STATUSES,
			enteredBy: "System",
			showRule: CARRIED_ROW,
			calc: statusCalc
		},
		...closureCols().filter((c) => ![
			"pt_status",
			"vendor_closure",
			"vendor_judgment",
			"closed_on",
			"late_reason",
			"pic_judgment",
			"pic_judged_on"
		].includes(c.key)),
		{
			key: "pt_plan",
			label: "Vendor action plan",
			type: "longText",
			enteredBy: "System",
			showRule: CARRIED_ROW
		},
		{
			key: "vendor_judgment",
			label: "Vendor action",
			type: "dropdown",
			options: ["Closed"],
			enteredBy: "Vendor",
			showRule: AND(CARRIED_ROW, OR(ne(F("revise"), K("Revise timeline")), filled(F("vendor_judgment")))),
			lockRule: OR(CLOSURE_DECIDED, AND(blank(F("vendor_judgment")), REVISING), AND(blank(F("vendor_judgment")), OVERDUE, filled(F(o.plan)), filled(F(o.date)))),
			lockMessage: "Moved on: closed in the next round, or the timeline is being revised."
		},
		{
			key: "vendor_closure",
			label: "Vendor closure comment",
			type: "longText",
			enteredBy: "Vendor",
			showRule: AND(CARRIED_ROW, VENDOR_CLOSED),
			requiredRule: AND(CARRIED_ROW, VENDOR_CLOSED),
			lockRule: CLOSURE_DECIDED
		},
		{
			key: "closed_on",
			label: "Closed on",
			type: "date",
			enteredBy: "Vendor",
			showRule: AND(CARRIED_ROW, VENDOR_CLOSED),
			requiredRule: AND(CARRIED_ROW, VENDOR_CLOSED),
			lockRule: CLOSURE_DECIDED
		},
		...closureCols().filter((c) => c.key === "late_reason").map((c) => ({
			...c,
			lockRule: CLOSURE_DECIDED
		})),
		{
			key: "revise",
			label: "Timeline revision",
			type: "dropdown",
			options: ["Revise timeline"],
			optionLabels: { "Revise timeline": "Revise date" },
			enteredBy: "Vendor",
			optionalAction: true,
			shareCellWith: "vendor_judgment",
			showRule: AND(CARRIED_ROW, OR(filled(F("revise")), AND(eq(F("plan_ok"), K("Accept")), blank(F("vendor_judgment")), blank(F("pic_judgment"))))),
			lockRule: OR(CLOSURE_DECIDED, filled(F("vendor_judgment")), AND(filled(F("revise")), ge(F("_stage"), K(0))))
		},
		{
			key: "pic_judgment",
			label: CLOSURE_DECISION.label,
			optionLabels: CLOSURE_DECISION.optionLabels,
			type: "dropdown",
			options: ["Accept", "Reject"],
			enteredBy: "System",
			showRule: AND(CARRIED_ROW, eq(F("pic_judgment"), K("Reject")))
		},
		{
			key: "plan_ok",
			label: "Action plan accepted (previous round)",
			type: "text",
			enteredBy: "System",
			visibleTo: ["System"]
		},
		{
			key: "plan_src",
			label: "Action plan carried on",
			type: "longText",
			enteredBy: "System",
			visibleTo: ["System"],
			calc: {
				rules: [{
					when: CARRIED_ROW,
					value: {
						kind: "operand",
						operand: F("pt_plan")
					}
				}],
				else: {
					kind: "operand",
					operand: F(o.plan)
				}
			}
		},
		{
			key: o.overdueKey,
			label: "Overdue",
			type: "text",
			enteredBy: "System",
			visibleTo: ["System"],
			calc: {
				rules: [{
					when: OVERDUE,
					value: val("Yes")
				}],
				else: val("")
			}
		},
		{
			key: "decide_ok",
			label: "PIC may decide",
			type: "text",
			enteredBy: "System",
			visibleTo: ["System"],
			calc: {
				rules: [{
					when: AND(CARRIED_ROW, VENDOR_CLOSED, blank(F("pic_judgment")), ne(F("plan_ok"), K("Accept"))),
					value: val("No")
				}, {
					when: AND(CARRIED_ROW, blank(F("pic_judgment")), blank(F("vendor_judgment")), OR(blank(F(o.plan)), blank(F(o.date)))),
					value: val("No")
				}],
				else: val("Yes")
			}
		}
	];
	/**
	* Client, Dec 13: as the vendor's "Closed on", the PIC gives the day it checked a closure (Closed or Open), filled with
	* today once a decision is chosen and editable while deciding, then kept (also when the point goes back to the vendor):
	* the re-inspection's PIC date is the latest of them (carry.hostLatestOf). A comment of its own on a closure it closes
	* (optional, shown only on Closed).
	*/
	const CLOSURE_JUDGED = filled(F("pic_judgment"));
	const CLOSURE_BEING_DECIDED = AND(CARRIED_ROW, VENDOR_CLOSED, blank(F("pic_judgment")), filled(F("pic_decision")));
	const CLOSING = AND(CARRIED_ROW, VENDOR_CLOSED, eq(F("pic_decision"), K("Accept")), ne(F("pic_judgment"), K("Reject")));
	const picClosureCols = () => [{
		key: "pic_judged_on",
		label: "PIC closed on",
		altLabel: {
			when: OR(eq(F("pic_judgment"), K("Reject")), AND(blank(F("pic_judgment")), eq(F("pic_decision"), K("Reject")))),
			label: "PIC checked on"
		},
		type: "date",
		enteredBy: "PIC",
		showRule: AND(CARRIED_ROW, OR(VENDOR_CLOSED, CLOSURE_JUDGED), OR(CLOSURE_JUDGED, filled(F("pic_decision")), filled(F("pic_judged_on")))),
		stampDateWhen: OR(filled(F("pic_judged_on")), CLOSURE_BEING_DECIDED),
		lockRule: CLOSURE_JUDGED
	}, {
		key: "pic_closure_comment",
		label: "PIC closure comment",
		type: "longText",
		enteredBy: "PIC",
		showRule: CLOSING,
		showWhen: {
			column: "pic_decision",
			equals: ["Accept"]
		}
	}];
	/** A remark column beside them: not offered on a closure being closed (the closure comment is), unless already given. */
	const REMARK_SHOWN = OR(filled(F("pic_remark")), blank(F("carried")), ne(F("vendor_judgment"), K("Closed")), ne(F("pic_decision"), K("Accept")), eq(F("pic_judgment"), K("Reject")));
	/** MSIL's review: the closure waits for the plan's acceptance. */
	const stage = () => ({
		...pointStage(),
		columns: [
			"pic_remark",
			"pic_judged_on",
			"pic_closure_comment"
		],
		keepColumns: ["pic_judged_on"],
		waitFor: {
			column: "decide_ok",
			equals: ["Yes"]
		},
		waitNote: "Waiting: the vendor closes the point or gives a new plan and timeline; a closure after its action plan is accepted"
	});
	/** nextRow.carry settings: the copy follows its plan's decision; a rejected plan takes the copy (and any closure on it) back. */
	const carryLive = {
		sync: [{
			to: "plan_ok",
			from: "pic_decision"
		}, {
			to: "pt_plan",
			from: "plan_src"
		}],
		dropWhenSourceLeaves: { note: "Action plan rejected: the closure given in the next round is set aside; the point stays in this round." }
	};
	/**
	* Why the point's date moves (client, Dec 9): ONE reason dropdown, whether its date passed, the vendor revises it, or
	* (`alsoWhen`, e.g. a new timeline beyond MRD) another case asks for a reason; and one remark for the date change
	* (overdue or revised). A beyond-MRD remark, where there is one, stays separate.
	*/
	const changeCols = (also) => {
		const moved = REVISING;
		const asked = also ? OR(moved, also.when) : moved;
		return [{
			key: "overdue_reason",
			label: "Reason",
			type: "dropdown",
			optionsFrom: "delay-reasons",
			enteredBy: "Vendor",
			showRule: asked,
			requiredRule: asked,
			tags: [
				{
					when: AND(REVISING, OVERDUE),
					label: "Timeline passed",
					tone: "warning"
				},
				{
					when: AND(REVISING, OR(blank(F("pt_due")), le(TODAY, F("pt_due")))),
					label: "New target date given",
					tone: "accent"
				},
				...also ? [{
					when: also.when,
					label: also.tag,
					tone: "danger"
				}] : []
			]
		}];
	};
	return {
		VENDOR_CLOSED,
		OVERDUE,
		REVISING,
		NEEDS,
		READY,
		changeCols,
		CLOSURE_OWED,
		STATUSES,
		statusCalc,
		ROW_STATUS,
		closureCols: closureColsLive,
		picClosureCols,
		REMARK_SHOWN,
		stage,
		carryLive
	};
}
const pointCols = (nextNoField) => [{
	key: "point_no",
	label: "#",
	type: "number",
	enteredBy: "System",
	autoFill: {
		from: "field",
		key: nextNoField
	}
}, {
	key: "carried",
	label: "Carried from round",
	type: "number",
	enteredBy: "System",
	visibleTo: ["System"]
}];
/** A point holding its round up: not closed by MSIL, and its plan not yet given / accepted, or not yet judged. */
const unsettledRow = (plan, date, needs = NEEDS_PLAN_ROW) => AND(ne(F("pic_judgment"), K("Accept")), OR(ne(F("pic_decision"), K("Accept")), AND(needs, OR(blank(F(plan)), blank(F(date))))));
/** The calculated round fields of a closure loop over `table` whose checks are the rows of `host`. */
/**
* A point ready for the next round (client, Nov 28): not closed, and its new plan + timeline accepted by the PIC. The
* first ready point of a round opens the next round; points ready later join it (nextRow.carry.join).
*/
const READY_ROW = (plan, date) => AND(ne(F("pic_judgment"), K("Accept")), eq(F("pic_decision"), K("Accept")), filled(F(plan)), filled(F(date)));
/** Still being decided somewhere (any round): not closed and not ready for the next round. */
const PENDING_ROW = (plan, date) => AND(ne(F("pic_judgment"), K("Accept")), OR(ne(F("pic_decision"), K("Accept")), blank(F(plan)), blank(F(date))));
function closureCalcs(o) {
	const needs = o.needs ?? NEEDS_PLAN_ROW;
	const ready = o.ready ?? READY_ROW(o.plan, o.date);
	const cnt = (where) => ({
		rules: [],
		else: {
			kind: "aggregate",
			fn: "count",
			sources: [{ table: o.table }],
			...where ? { where } : {}
		}
	});
	const n = (k) => `${o.p}${k}`;
	return [
		{
			k: n("host_rows"),
			l: "Checks done",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "count",
					sources: [{ table: o.host }]
				}
			}
		},
		{
			k: n("current_round"),
			l: "Current round",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: {
				rules: [],
				else: {
					kind: "math",
					op: "+",
					left: F(n("host_rows")),
					right: K(1)
				}
			}
		},
		{
			k: n("new_points"),
			l: "Points raised",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: cnt(blank(F("carried")))
		},
		{
			k: n("next_point_no"),
			l: "Next point number",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: {
				rules: [],
				else: {
					kind: "math",
					op: "+",
					left: F(n("new_points")),
					right: K(1)
				}
			}
		},
		{
			k: n("round_points"),
			l: "Points in the current round",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: cnt(o.round)
		},
		{
			k: n("round_open"),
			l: "Points of the current round not settled",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: cnt(AND(o.round, unsettledRow(o.plan, o.date, needs)))
		},
		{
			k: n("round_unclosed"),
			l: "Points of the current round not closed by MSIL",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: cnt(AND(o.round, ne(F("pic_judgment"), K("Accept"))))
		},
		{
			k: n("prev_round_open"),
			l: "Points of the round just checked not settled",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: cnt(AND(eq(F("round"), F(n("host_rows"))), unsettledRow(o.plan, o.date, needs)))
		},
		{
			k: n("pic_waiting"),
			l: "Plans the vendor still owes",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: cnt(AND(needs, OR(blank(F(o.plan)), blank(F(o.date)))))
		},
		{
			k: n("round_ready"),
			l: "Points of the current round ready for the next (new timeline accepted)",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: cnt(AND(o.round, ready))
		},
		{
			k: n("prev_round_ready"),
			l: "Points of the round just checked ready for the next",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: cnt(AND(eq(F("round"), F(n("host_rows"))), ready))
		},
		{
			k: n("pending_any"),
			l: "Points still being decided (any round)",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: cnt(PENDING_ROW(o.plan, o.date))
		},
		...o.actual ? [{
			k: n("host_missing"),
			l: "Checks without their actual date",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "count",
					sources: [{ table: o.host }],
					where: o.hostMissing ?? blank(F(o.actual))
				}
			}
		}] : [],
		{
			k: n("latest_round"),
			l: "Latest round with points",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "max",
					sources: [{
						table: o.table,
						column: "round"
					}]
				}
			}
		},
		{
			k: n("latest_round_open"),
			l: "Points of the latest round not accepted by MSIL",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: cnt(AND(eq(F("round"), F(n("latest_round"))), ne(F("pic_judgment"), K("Accept"))))
		},
		{
			k: n("closure_waiting"),
			l: "Closures the vendor still owes",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: cnt(o.closureOwed ?? AND(CARRIED_ROW, blank(F("vendor_judgment"))))
		}
	];
}
/**
* Client, Dec 9: OT's rounds run as OTOP's (livePoints) — the next round opens as soon as the vendor sends a plan and
* date; the vendor marks a point closed or revises its date whatever MSIL has decided yet; MSIL decides the plan, then
* the closure.
*/
const OT_LIVE = livePoints({
	plan: "action_plan",
	date: "target_date",
	overdueKey: "ot_overdue_row"
});
const CURRENT_ROUND$1 = eq(F("round"), F("current_round"));
/** Every reason of the current round accepted, the latest actual not beyond MRD, and that round's revised OT target date not there yet. */
const REOT_DUE = AND(IS_NON_OT, gt(F("round_ready"), K(0)));
/** Back to the vendor: a plan to give, a closure to give, or a Non-OT round with no open reason. */
const VENDOR_NEEDED$1 = OR(AND(IS_NON_OT, gt(F("pic_points_waiting"), K(0))), AND(IS_NON_OT, gt(F("closure_waiting"), K(0))), AND(IS_NON_OT, eq(F("ot_case_status"), K("Open")), eq(F("round_points"), K(0))), AND(IS_NON_OT, eq(F("pending_any"), K(0)), gt(F("host_missing"), K(0))));
/** Revised OT target date row: the actual OT is after that date (or not done and the due date is past), still within MRD. */
const REOT_LATE = AND(filled(F("due_date")), OR(gt(F("actual_date"), F("due_date")), AND(blank(F("actual_date")), gt(TODAY, F("due_date")))), OR(blank(F("actual_date")), le(F("actual_date"), OT_LIMIT)));
/** Row status: the system's (beyond MRD = Non-OT; before an actual, a plan beyond MRD = Non-OT) and the PIC's, who may turn the system's OT into Non-OT. */
const STATUS_COLS = [
	{
		key: "system_status",
		label: "System",
		group: "OT status",
		type: "text",
		enteredBy: "System",
		calc: {
			rules: [
				{
					when: AND(filled(F("actual_date")), gt(F("actual_date"), OT_LIMIT)),
					value: val("Non-OT")
				},
				{
					when: filled(F("actual_date")),
					value: val("OT")
				},
				{
					when: AND(filled(F("planned_date")), gt(F("planned_date"), OT_LIMIT)),
					value: val("Non-OT")
				}
			],
			else: val("")
		}
	},
	{
		key: "pic_status",
		label: "PIC (MSIL)",
		group: "OT status",
		type: "dropdown",
		options: ["OT", "Non-OT"],
		enteredBy: "PIC",
		showRule: eq(F("system_status"), K("OT")),
		requiredRule: eq(F("system_status"), K("OT"))
	},
	{
		key: "pic_verify_date",
		label: "MSIL Verification Date",
		group: "OT status",
		type: "date",
		enteredBy: "PIC",
		showRule: eq(F("system_status"), K("OT")),
		requiredRule: eq(F("system_status"), K("OT")),
		requiredOnSubmit: true
	}
];
/** A revised OT check: Non-OT while a reason of its round is not yet accepted by MSIL, whatever the date. */
const REVISED_STATUS_COLS = [
	{
		...STATUS_COLS[0],
		calc: {
			...STATUS_COLS[0].calc,
			rules: [{
				when: AND(gt(F("latest_round"), K(1)), gt(F("latest_round_open"), K(0))),
				value: val("Non-OT")
			}, ...STATUS_COLS[0].calc.rules]
		}
	},
	STATUS_COLS[1],
	STATUS_COLS[2]
];
const R1_ACTUAL = F("ot_check.actual_date");
const needsDelayReason = AND(ne(F("ot_status"), K("Non-OT")), eq(F("reot_rows"), K(0)), OR(AND(gt(F("ot_planned_date"), TARGET), le(F("ot_planned_date"), OT_LIMIT), OR(blank(R1_ACTUAL), le(R1_ACTUAL, OT_LIMIT))), AND(filled(R1_ACTUAL), gt(R1_ACTUAL, F("ot_planned_date")), le(R1_ACTUAL, OT_LIMIT))));
const goAheadApplicable = eq(F("applicability_of_msil_tool_go_ahead"), K("Y"));
/** Reason rows: a reason from a master list and a remark per row; the user adds as many rows as there are reasons. */
const reasonRows = (listId, o) => [
	{
		key: "reason",
		label: "Reason",
		type: "dropdown",
		optionsFrom: listId,
		required: o.reasonRequired
	},
	{
		key: "remark",
		label: "Remark",
		type: "longText",
		required: true,
		enteredBy: o.remarkBy
	},
	...o.actionPlan ? [{
		key: "action_plan",
		label: "Action plan",
		type: "longText",
		required: true,
		enteredBy: "Vendor"
	}] : []
];
const PP9_CONFIG = {
	headline: {
		field: "ot_status",
		bad: ["Non-OT"],
		good: ["OT"]
	},
	fields: [
		{
			k: "applicability_of_msil_tool_go_ahead",
			l: "MSIL tool go-ahead applicability",
			t: "yesNo",
			by: "System",
			src: "enovia",
			vendor: true,
			section: S1
		},
		{
			k: "msil_tool_go_ahead_date",
			l: "MSIL tool go-ahead date",
			t: "date",
			by: "System",
			src: "enovia",
			vendor: true,
			section: S1,
			frules: [{
				when: goAheadApplicable,
				action: "show"
			}]
		},
		{
			k: "tool_go_ahead_remark",
			l: "Tool go-ahead remark (Vendor)",
			t: "longText",
			by: "Vendor",
			val: true,
			section: S1,
			frules: [{
				when: goAheadApplicable,
				action: "show"
			}]
		},
		...gateChain([
			...cutting.fields,
			...assembly.fields,
			...trial.fields
		].map(toSpec), OT_ACTUAL_CHAIN).map(staged),
		{
			k: "ot_planned_date",
			l: "OT planned date",
			t: "date",
			by: "System",
			src: "enovia",
			vendor: true,
			section: S5,
			notify: { roles: ["PIC"] },
			hidden: true
		},
		{
			k: "ot_check",
			l: "OT check",
			t: "table",
			by: "Vendor",
			val: true,
			maxRows: 1,
			rowNoun: "OT check",
			section: S5,
			vendor: true,
			alwaysEditable: true,
			showUnderGroupsOf: "non_ot_rows",
			groupOffset: 0,
			cols: [
				{
					key: "planned_date",
					label: "OT planned date",
					type: "date",
					enteredBy: "System",
					calc: fromField$1("ot_planned_date")
				},
				{
					key: "actual_date",
					label: "Actual OT date",
					type: "date",
					enteredBy: "Vendor",
					requiredRule: AND(OR(blank(F("planned_date")), le(F("planned_date"), OT_LIMIT)), OT_STEPS_DONE),
					lockRule: EARLIER_OPEN(OT_ACTUAL_CHAIN),
					lockMessage: "Enter the tool cutting, assembly and trial dates (planned and actual) first."
				},
				...STATUS_COLS
			]
		},
		{
			k: "reot_rows",
			l: "Revised OT target date rows",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: count$1("reot")
		},
		{
			k: "non_ot_found",
			l: "Revised OT target dates with Non-OT",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: count$1("reot", OR(eq(F("system_status"), K("Non-OT")), eq(F("pic_status"), K("Non-OT"))))
		},
		...closureCalcs({
			table: "non_ot_rows",
			host: "reot",
			p: "",
			plan: "action_plan",
			date: "target_date",
			round: CURRENT_ROUND$1,
			actual: "actual_date",
			needs: OT_LIVE.NEEDS,
			ready: OT_LIVE.READY,
			closureOwed: OT_LIVE.CLOSURE_OWED
		}).filter((s) => s.k !== "host_rows" && s.k !== "pic_waiting"),
		{
			k: "host_rows",
			l: "Checks done",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: count$1("reot")
		},
		{
			k: "pic_points_waiting",
			l: "Plans the vendor still owes",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: count$1("non_ot_rows", AND(OT_LIVE.NEEDS, OR(blank(F("action_plan")), blank(F("target_date")))))
		},
		{
			k: "next_target",
			l: "Next revised OT target date",
			t: "date",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "max",
					sources: [{
						table: "non_ot_rows",
						column: "target_date"
					}],
					where: AND(CURRENT_ROUND$1, ne(F("pic_judgment"), K("Accept")))
				}
			}
		},
		{
			k: "actual_ot_date",
			l: "Actual OT date",
			t: "date",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: {
				rules: [{
					when: filled(F("reot.actual_date")),
					value: {
						kind: "operand",
						operand: F("reot.actual_date")
					}
				}, {
					when: filled(F("ot_check.actual_date")),
					value: {
						kind: "operand",
						operand: F("ot_check.actual_date")
					}
				}],
				else: val("")
			}
		},
		{
			k: "ot_status",
			l: "OT status",
			t: "dropdown",
			o: ["OT", "Non-OT"],
			by: "System",
			src: "calculated",
			vendor: true,
			list: true,
			hidden: true,
			calc: {
				rules: [
					{
						when: eq(F("reot.system_status"), K("Non-OT")),
						value: val("Non-OT")
					},
					{
						when: AND(filled(F("reot")), OR(gt(F("round_unclosed"), K(0)), gt(F("pending_any"), K(0)), gt(F("host_missing"), K(0)))),
						value: val("Non-OT")
					},
					{
						when: filled(F("reot.pic_status")),
						value: {
							kind: "operand",
							operand: F("reot.pic_status")
						}
					},
					{
						when: filled(F("reot.system_status")),
						value: {
							kind: "operand",
							operand: F("reot.system_status")
						}
					},
					{
						when: filled(F("reot")),
						value: val("Non-OT")
					},
					{
						when: eq(F("ot_check.system_status"), K("Non-OT")),
						value: val("Non-OT")
					},
					{
						when: filled(F("ot_check.pic_status")),
						value: {
							kind: "operand",
							operand: F("ot_check.pic_status")
						}
					},
					{
						when: filled(F("ot_check.system_status")),
						value: {
							kind: "operand",
							operand: F("ot_check.system_status")
						}
					}
				],
				else: val("")
			}
		},
		{
			k: "ot_msil_status",
			l: "OT status (MSIL)",
			t: "dropdown",
			o: [
				"OT",
				"Non-OT",
				"Awaiting MSIL"
			],
			by: "System",
			src: "calculated",
			vendor: true,
			dash: true,
			list: true,
			hidden: true,
			calc: {
				rules: [
					{
						when: eq(F("ot_status"), K("Non-OT")),
						value: val("Non-OT")
					},
					{
						when: AND(filled(F("reot")), filled(F("reot.pic_status"))),
						value: {
							kind: "operand",
							operand: F("reot.pic_status")
						}
					},
					{
						when: AND(filled(F("reot")), eq(F("ot_status"), K("OT"))),
						value: val("Awaiting MSIL")
					},
					{
						when: filled(F("ot_check.pic_status")),
						value: {
							kind: "operand",
							operand: F("ot_check.pic_status")
						}
					},
					{
						when: eq(F("ot_status"), K("OT")),
						value: val("Awaiting MSIL")
					}
				],
				else: val("")
			}
		},
		{
			k: "ot_status_date",
			l: "OT status date (vendor)",
			t: "date",
			by: "System",
			src: "calculated",
			vendor: true,
			dash: true,
			list: true,
			hidden: true,
			calc: {
				rules: [],
				else: {
					kind: "operand",
					operand: F("actual_ot_date")
				}
			}
		},
		{
			k: "ot_case_status",
			l: "OT case status",
			t: "dropdown",
			o: ["Open", "Closed"],
			by: "System",
			src: "calculated",
			vendor: true,
			dash: true,
			list: true,
			hidden: true,
			calc: {
				rules: [
					{
						when: eq(F("ot_status"), K("OT")),
						value: val("Closed")
					},
					{
						when: AND(IS_NON_OT, LATE_ACTUAL, gt(F("round_points"), K(0)), eq(F("round_open"), K(0)), gt(F("host_rows"), K(0)), eq(F("round_unclosed"), K(0)), eq(F("pending_any"), K(0)), eq(F("host_missing"), K(0)), OR(eq(F("deviation_raised"), K("Not applicable")), AND(eq(F("deviation_raised"), K("Yes")), filled(F("e_doc_number")), filled(F("deviation_approval_status"))))),
						value: val("Closed")
					},
					{
						when: IS_NON_OT,
						value: val("Open")
					}
				],
				else: val("")
			}
		},
		{
			k: "ot_delay_reason",
			l: "Delay reason, remark and action plan",
			t: "table",
			by: "Vendor",
			alsoBy: ["PIC"],
			val: true,
			section: S5,
			minRows: 1,
			alwaysEditable: true,
			cols: reasonRows("delay-reasons", {
				reasonRequired: true,
				actionPlan: true
			}),
			frules: [{
				when: needsDelayReason,
				action: "show"
			}, {
				when: needsDelayReason,
				action: "makeMandatory"
			}]
		},
		{
			k: "non_ot_rows",
			l: "Non-OT rounds",
			t: "table",
			by: "Vendor",
			val: true,
			addRowsBy: ["Vendor", "PIC"],
			rowNoun: "Non-OT reason",
			groupRowsBy: "round",
			section: S5,
			vendor: true,
			hideRowNumber: true,
			cols: [
				{
					key: "round",
					label: "Round",
					type: "number",
					enteredBy: "System",
					autoFill: {
						from: "field",
						key: "current_round"
					}
				},
				...pointCols("next_point_no"),
				{
					key: "raised_by",
					label: "Raised by",
					type: "text",
					enteredBy: "System",
					autoFill: { from: "author" }
				},
				{
					key: "reason",
					label: "Non-OT reason",
					type: "dropdown",
					optionsFrom: "non-ot-reasons",
					required: true,
					ownerFrom: "raised_by",
					lockRule: CARRIED_ROW
				},
				{
					key: "remark",
					label: "Remark",
					type: "longText",
					required: true,
					ownerFrom: "raised_by",
					lockRule: CARRIED_ROW
				},
				...OT_LIVE.closureCols(),
				{
					key: "action_plan",
					label: "Action plan",
					altLabel: {
						when: CARRIED_ROW,
						label: "Vendor comment"
					},
					type: "longText",
					enteredBy: "Vendor",
					showRule: OT_LIVE.NEEDS,
					requiredRule: OT_LIVE.NEEDS
				},
				{
					key: "target_date",
					label: "Target date",
					type: "date",
					enteredBy: "Vendor",
					showRule: OT_LIVE.NEEDS,
					requiredRule: OT_LIVE.NEEDS
				},
				...OT_LIVE.changeCols(),
				pointDecisionCol(OT_LIVE.NEEDS),
				...OT_LIVE.picClosureCols(),
				{
					key: "pic_remark",
					label: "PIC remark",
					type: "longText",
					enteredBy: "PIC",
					showRule: OT_LIVE.REMARK_SHOWN,
					showWhen: {
						column: "pic_decision",
						equals: ["Accept", "Reject"]
					},
					requiredWhen: {
						column: "pic_decision",
						equals: ["Reject"]
					}
				}
			],
			rowStatus: OT_LIVE.ROW_STATUS,
			rowReview: {
				stages: [OT_LIVE.stage()],
				approveWhenClosed: false,
				reviewerAddsRows: true,
				sendEachRow: true,
				mustChangeOnResend: ["action_plan"],
				fillerEditsWhilePending: false
			},
			frules: [{
				when: OR(IS_NON_OT, filled(F("non_ot_rows"))),
				action: "show"
			}, {
				when: IS_NON_OT,
				action: "makeMandatory"
			}]
		},
		{
			k: "reot",
			l: "Revised OT target date",
			t: "table",
			by: "Vendor",
			val: true,
			maxRows: 1,
			lockEarlierRows: true,
			alwaysEditable: true,
			rowNoun: "revised OT target date",
			section: S5,
			vendor: true,
			groupTitles: {
				first: "OT check",
				next: "OT check"
			},
			showUnderGroupsOf: "non_ot_rows",
			groupOffset: 1,
			nextRow: {
				when: REOT_DUE,
				keepWhile: gt(F("prev_round_ready"), K(0)),
				carry: {
					table: "non_ot_rows",
					roundColumn: "round",
					when: OT_LIVE.READY,
					keep: [
						"point_no",
						"raised_by",
						"reason",
						"remark"
					],
					matchOn: ["point_no"],
					fromColumn: "carried",
					copy: liveCopy("target_date"),
					join: true,
					hostTarget: {
						column: "due_date",
						from: "pt_due"
					},
					...OT_LIVE.carryLive
				}
			},
			earlierRowsOpenUntilDone: true,
			cols: [
				{
					key: "due_date",
					label: "Revised OT target date",
					type: "date",
					enteredBy: "System",
					autoFill: {
						from: "field",
						key: "next_target"
					}
				},
				{
					key: "actual_date",
					label: "Actual OT date",
					type: "date",
					enteredBy: "Vendor",
					requiredRule: AND(filled(F("due_date")), le(F("due_date"), TODAY))
				},
				...REVISED_STATUS_COLS,
				{
					key: "reason",
					label: "Delay reason",
					type: "dropdown",
					optionsFrom: "delay-reasons",
					enteredBy: "Vendor",
					showRule: REOT_LATE,
					requiredRule: REOT_LATE
				},
				{
					key: "remark",
					label: "Delay remark",
					type: "longText",
					enteredBy: "Vendor",
					showRule: REOT_LATE,
					requiredRule: REOT_LATE
				}
			],
			frules: [{
				when: filled(F("reot")),
				action: "show"
			}]
		},
		{
			k: "deviation_raised",
			l: "Deviation raised",
			t: "dropdown",
			o: [
				"Yes",
				"No",
				"Not applicable"
			],
			by: "PIC",
			section: S8
		},
		{
			k: "e_doc_number",
			l: "E-Doc number",
			t: "text",
			by: "PIC",
			section: S8,
			search: true
		},
		{
			k: "deviation_approval_status",
			l: "Deviation approval status",
			t: "dropdown",
			o: [
				"Approved",
				"Pending",
				"Rejected"
			],
			by: "PIC",
			section: S8,
			dash: true
		}
	],
	cascade: { steps: [
		{
			label: "Tool cutting start",
			planned: "tool_cutting_planned_start_date",
			actual: "tool_cutting_actual_start_date"
		},
		{
			label: "Tool cutting end",
			planned: "tool_cutting_planned_end_date",
			actual: "tool_cutting_actual_end_date"
		},
		{
			label: "Tool assembly start",
			planned: "tool_assembly_planned_start_date",
			actual: "tool_assembly_actual_start_date"
		},
		{
			label: "Tool assembly end",
			planned: "tool_assembly_planned_end_date",
			actual: "tool_assembly_actual_end_date"
		},
		{
			label: "Tool trial",
			planned: "tool_trial_planned_date",
			actual: "tool_trial_actual_date"
		},
		{
			label: "OT",
			planned: "ot_planned_date",
			actual: "actual_ot_date"
		}
	] },
	ryg: {
		duration: {
			actualStart: ["tool_cutting_actual_start_date"],
			actualEnd: ["actual_ot_date"]
		},
		quality: { tables: [{
			table: "non_ot_rows",
			planned: ["target_date", "pt_due"],
			closedOn: ["closed_on"]
		}] }
	},
	fieldGrid: [{
		id: "ot-dates",
		title: "OT dates by event",
		columns: [
			"Planned start",
			"Planned end",
			"Actual start",
			"Actual end",
			"Status",
			"Delay remark"
		],
		rows: [
			{
				label: "Tool go-ahead (MSIL)",
				cells: [
					null,
					"msil_tool_go_ahead_date",
					null,
					null,
					"applicability_of_msil_tool_go_ahead",
					"tool_go_ahead_remark"
				]
			},
			{
				label: "Tool cutting",
				cells: [
					"tool_cutting_planned_start_date",
					"tool_cutting_planned_end_date",
					"tool_cutting_actual_start_date",
					"tool_cutting_actual_end_date",
					"tool_cutting_status",
					"tool_cutting_delay_remark"
				]
			},
			{
				label: "Tool assembly",
				cells: [
					"tool_assembly_planned_start_date",
					"tool_assembly_planned_end_date",
					"tool_assembly_actual_start_date",
					"tool_assembly_actual_end_date",
					"tool_assembly_status",
					"tool_assembly_delay_remark"
				]
			},
			{
				label: "Tool trial",
				cells: [
					null,
					"tool_trial_planned_date",
					null,
					"tool_trial_actual_date",
					"tool_trial_status",
					"tool_trial_delay_remark"
				]
			}
		]
	}],
	delayPopup: false,
	parameters: [{
		key: "target_days",
		label: "System target date = MRD minus this many days",
		value: 60
	}, {
		key: "ot_mrd_grace_days",
		label: "Days after MRD still counted as OT (0 = an actual on the MRD is OT; −1 = it is Non-OT)",
		value: 0
	}],
	validationRules: [
		...cutting.validationRules,
		...assembly.validationRules,
		...trial.validationRules
	],
	approveWhen: AND(ne(F("ot_case_status"), K("Open")), ne(F("ot_msil_status"), K("Awaiting MSIL"))),
	approveHint: "Approve appears once the OT case is closed and you have given the OT status (PIC) on the latest OT check.",
	sendBackWhen: {
		when: VENDOR_NEEDED$1,
		comment: "Non-OT: give the action plan and target date for each open Non-OT reason, or your closure comment and judgment for each carried one (add your own reasons too), then submit."
	},
	deviation: {
		when: AND(IS_NON_OT, OR(LATE_ACTUAL, anyRow("non_ot_rows", gt(F("target_date"), OT_LIMIT)))),
		title: "Deviation — Non-OT beyond MRD",
		message: "The OT status is Non-OT and the target or actual OT date is beyond the MRD. Enter the E-Doc number of the deviation and its approval status.",
		raisedField: "deviation_raised",
		edocField: "e_doc_number",
		statusField: "deviation_approval_status",
		enteredBy: "PIC",
		fetchStatus: false,
		manualStatus: true,
		approvalChain: false
	},
	testScenarios: [
		{
			id: "ts-1",
			name: "1 · On-plan OT → closed, no rounds",
			mrd: "2026-12-01",
			today: "2026-11-30",
			input: {
				ot_planned_date: "2026-08-11",
				ot_check: [{ actual_date: "2026-08-06" }]
			},
			expect: {
				values: {
					ot_status: "OT",
					ot_case_status: "Closed",
					"ot_check.system_status": "OT"
				},
				deviation: false,
				hidden: [
					"ot_delay_reason",
					"e_doc_number",
					"non_ot_rows",
					"reot"
				]
			}
		},
		{
			id: "ts-2",
			name: "2 · Delay within MRD (actual after plan, on or before MRD) — a delay, not Non-OT",
			mrd: "2026-12-01",
			today: "2026-11-30",
			input: {
				ot_planned_date: "2026-09-26",
				ot_check: [{ actual_date: "2026-10-11" }]
			},
			expect: {
				values: { ot_status: "OT" },
				deviation: false,
				visible: ["ot_delay_reason"],
				mandatory: ["ot_delay_reason"],
				hidden: ["non_ot_rows", "e_doc_number"]
			}
		},
		{
			id: "ts-3",
			name: "3 · Plan beyond MRD → system Non-OT: round 1 reasons required",
			mrd: "2026-12-01",
			today: "2026-11-30",
			input: { ot_planned_date: "2026-12-10" },
			expect: {
				values: {
					ot_status: "Non-OT",
					ot_case_status: "Open",
					"ot_check.system_status": "Non-OT",
					current_round: 1
				},
				visible: ["non_ot_rows"],
				mandatory: ["non_ot_rows"],
				hidden: ["ot_delay_reason", "reot"]
			}
		},
		{
			id: "ts-3b",
			name: "3b · …a target date beyond MRD → deviation; raised = Yes → E-Doc + status",
			mrd: "2026-12-01",
			today: "2026-11-30",
			input: {
				ot_planned_date: "2026-12-10",
				non_ot_rows: [{
					round: 1,
					raised_by: "Vendor",
					reason: "Tool maturation delay",
					remark: "Second trial needed",
					action_plan: "Trial 2",
					target_date: "2026-12-15"
				}],
				deviation_raised: "Yes"
			},
			expect: {
				values: { ot_status: "Non-OT" },
				deviation: true,
				visible: ["e_doc_number", "deviation_approval_status"],
				mandatory: ["e_doc_number", "deviation_approval_status"]
			}
		},
		{
			id: "ts-3c",
			name: "3c · Round 1 reasons all accepted → revised OT target date 1 = the latest target; actual within MRD → OT, closed",
			mrd: "2026-12-01",
			today: "2026-11-30",
			input: {
				ot_planned_date: "2026-12-10",
				non_ot_rows: [{
					round: 1,
					raised_by: "Vendor",
					reason: "Tool maker selection delay",
					remark: "New tool maker",
					action_plan: "Expedite",
					target_date: "2026-10-06",
					pic_decision: "Accept"
				}, {
					round: 1,
					raised_by: "Vendor",
					reason: "Tool maturation delay",
					remark: "Trial 2",
					action_plan: "Re-trial",
					target_date: "2026-10-11",
					pic_decision: "Accept"
				}],
				reot: [{
					due_date: "2026-10-11",
					actual_date: "2026-10-10"
				}]
			},
			expect: {
				values: {
					ot_status: "OT",
					ot_case_status: "Closed",
					"reot.due_date": "2026-10-11",
					"reot.system_status": "OT"
				},
				deviation: false,
				visible: ["reot"],
				hidden: ["e_doc_number"]
			}
		},
		{
			id: "ts-4",
			name: "4 · Actual beyond MRD → Non-OT + deviation, no delay reason",
			mrd: "2026-12-01",
			today: "2026-12-31",
			input: {
				ot_planned_date: "2026-09-26",
				ot_check: [{ actual_date: "2026-12-05" }]
			},
			expect: {
				values: {
					ot_status: "Non-OT",
					ot_case_status: "Open"
				},
				deviation: true,
				visible: ["deviation_raised", "non_ot_rows"],
				mandatory: ["deviation_raised"],
				hidden: ["ot_delay_reason", "e_doc_number"]
			}
		},
		{
			id: "ts-4b",
			name: "4b · …the reasons still go round: closed by MSIL in the next check, deviation entered → closed (still Non-OT)",
			mrd: "2026-12-01",
			today: "2026-12-31",
			input: {
				ot_planned_date: "2026-09-26",
				ot_check: [{ actual_date: "2026-12-05" }],
				non_ot_rows: [{
					round: 1,
					point_no: 1,
					raised_by: "Vendor",
					reason: "Tool maturation delay",
					remark: "Late trial",
					action_plan: "Process review",
					target_date: "2026-12-20",
					pic_decision: "Accept"
				}, {
					round: 2,
					point_no: 1,
					carried: 1,
					raised_by: "Vendor",
					reason: "Tool maturation delay",
					remark: "Late trial",
					vendor_closure: "Process reviewed",
					vendor_judgment: "Closed",
					pic_judgment: "Accept",
					pic_decision: "Accept"
				}],
				reot: [{
					due_date: "2026-12-20",
					actual_date: "2026-12-05"
				}],
				deviation_raised: "Yes",
				e_doc_number: "ED-1",
				deviation_approval_status: "Approved"
			},
			expect: {
				values: {
					ot_status: "Non-OT",
					ot_case_status: "Closed",
					actual_ot_date: "2026-12-05"
				},
				visible: ["reot"]
			}
		},
		{
			id: "ts-5a",
			name: "5a · PIC turns OT into Non-OT → round 1 (PIC reason) → revised OT target date 1 within MRD, PIC OT → closed",
			mrd: "2026-12-01",
			today: "2026-11-30",
			input: {
				ot_planned_date: "2026-09-26",
				ot_check: [{
					actual_date: "2026-09-24",
					pic_status: "Non-OT"
				}],
				non_ot_rows: [{
					round: 1,
					raised_by: "PIC",
					reason: "Tool maturation delay",
					remark: "Tool not ready at audit",
					action_plan: "Re-trial on 27 Nov",
					target_date: "2026-10-14",
					pic_decision: "Accept"
				}],
				reot: [{
					due_date: "2026-10-14",
					actual_date: "2026-10-12",
					pic_status: "OT"
				}]
			},
			expect: {
				values: {
					ot_status: "OT",
					ot_case_status: "Closed",
					"ot_check.system_status": "OT",
					non_ot_found: 0
				},
				deviation: false
			}
		},
		{
			id: "ts-5b",
			name: "5b · …the PIC turns revised OT target date 1 Non-OT again → round 2 opens (reasons required)",
			mrd: "2026-12-01",
			today: "2026-11-30",
			input: {
				ot_planned_date: "2026-09-26",
				ot_check: [{
					actual_date: "2026-09-24",
					pic_status: "Non-OT"
				}],
				non_ot_rows: [{
					round: 1,
					raised_by: "PIC",
					reason: "Tool maturation delay",
					remark: "Tool not ready",
					action_plan: "Re-trial",
					target_date: "2026-10-14",
					pic_decision: "Accept"
				}],
				reot: [{
					due_date: "2026-10-14",
					actual_date: "2026-10-13",
					pic_status: "Non-OT"
				}]
			},
			expect: {
				values: {
					ot_status: "Non-OT",
					ot_case_status: "Open",
					current_round: 2,
					round_points: 0
				},
				mandatory: ["non_ot_rows"]
			}
		},
		{
			id: "ts-5c",
			name: "5c · Actual OT after the revised OT target date (within MRD) → delay reason on that row",
			mrd: "2026-12-01",
			today: "2026-11-30",
			input: {
				ot_planned_date: "2026-12-10",
				non_ot_rows: [{
					round: 1,
					raised_by: "Vendor",
					reason: "Tool maturation delay",
					remark: "Trial 2",
					action_plan: "Re-trial",
					target_date: "2026-10-06",
					pic_decision: "Accept"
				}],
				reot: [{
					due_date: "2026-10-06",
					actual_date: "2026-10-12"
				}]
			},
			expect: {
				values: { ot_status: "OT" },
				deviation: false
			}
		},
		{
			id: "ts-6",
			name: "6 · Plan later than the system target date (MRD − 60) but within MRD → delay reason, status blank",
			mrd: "2026-12-01",
			today: "2026-11-01",
			input: { ot_planned_date: "2026-10-11" },
			expect: {
				values: { ot_status: "" },
				deviation: false,
				visible: ["ot_delay_reason"],
				mandatory: ["ot_delay_reason"]
			}
		},
		{
			id: "ts-7",
			name: "7 · Tool Cutting end before start → the save is blocked (status follows the actual dates only)",
			mrd: "2026-12-01",
			today: "2026-11-30",
			input: {
				tool_cutting_actual_start_date: "2026-08-26",
				tool_cutting_actual_end_date: "2026-08-21"
			},
			expect: {
				values: { tool_cutting_status: "Completed" },
				blocked: ["tool_cutting_actual_end_date"]
			}
		},
		{
			id: "ts-8",
			name: "8 · Go-ahead not applicable → no go-ahead date or remark",
			mrd: "2026-12-01",
			today: "2026-11-30",
			input: { applicability_of_msil_tool_go_ahead: "N" },
			expect: { hidden: ["msil_tool_go_ahead_date", "tool_go_ahead_remark"] }
		}
	]
};
const O1 = "1 · OTOP dates (Vendor)";
const OTOP_DATE_NOTIFY = STAGED_DATE_NOTIFY;
const O2 = "2 · OTOP status";
const O4 = "4 · Deviation (Non-OTOP beyond MRD) — MSIL only";
const otopDates = buildStage({
	prefix: "otop",
	label: "OTOP",
	kind: "range",
	section: O1
});
const OTOP_PLAN = F("otop_planned_end_date");
const OTOP_ACTUAL = F("otop_actual_end_date");
const OTOP_LIMIT = OFFSET(MRD, { param: "otop_mrd_grace_days" });
const isNonOtop = eq(F("otop_status"), K("Non-OTOP"));
const OTOP_LATEST = F("otop_latest_actual");
const otopLateActual = AND(filled(OTOP_LATEST), gt(OTOP_LATEST, OTOP_LIMIT));
/** Client, Dec 8: which actual date is late — each one needs its own reason and remark. */
const OTOP_START_LATE = AND(ne(F("otop_status"), K("Non-OTOP")), eq(F("otop_revised_rows"), K(0)), filled(F("otop_actual_start_date")), filled(F("otop_planned_start_date")), gt(F("otop_actual_start_date"), F("otop_planned_start_date")), OR(blank(OTOP_ACTUAL), le(OTOP_ACTUAL, OTOP_LIMIT)));
const OTOP_END_LATE = AND(ne(F("otop_status"), K("Non-OTOP")), eq(F("otop_revised_rows"), K(0)), filled(OTOP_ACTUAL), gt(OTOP_ACTUAL, OTOP_PLAN), le(OTOP_ACTUAL, OTOP_LIMIT));
const DELAY_IN = ["Actual start", "Actual end"];
const OTOP_ROUND = eq(F("round"), F("otop_current_round"));
const OTOP_COUNT = (table, where) => ({
	rules: [],
	else: {
		kind: "aggregate",
		fn: "count",
		sources: [{ table }],
		...where ? { where } : {}
	}
});
/** Row status: the system's (actual end beyond MRD = Non-OTOP; before an actual, a plan beyond MRD = Non-OTOP) and the PIC's (either way). */
const OTOP_STATUS_COLS = [
	{
		key: "system_status",
		label: "Vendor",
		group: "OTOP status",
		type: "text",
		enteredBy: "System",
		calc: {
			rules: [
				{
					when: AND(filled(F("actual_end")), gt(F("actual_end"), OTOP_LIMIT)),
					value: val("Non-OTOP")
				},
				{
					when: filled(F("actual_end")),
					value: val("OTOP")
				},
				{
					when: AND(filled(F("planned_end")), gt(F("planned_end"), OTOP_LIMIT)),
					value: val("Non-OTOP")
				}
			],
			else: val("")
		}
	},
	{
		key: "pic_status",
		label: "PIC (MSIL)",
		group: "OTOP status",
		type: "dropdown",
		options: ["OTOP", "Non-OTOP"],
		enteredBy: "PIC",
		showRule: OR(filled(F("system_status")), filled(F("planned_end"))),
		requiredRule: eq(F("system_status"), K("OTOP")),
		lockRule: AND(blank(F("actual_end")), blank(F("pic_status"))),
		lockMessage: "Opens once the vendor gives the OTOP actual end date."
	},
	{
		key: "pic_reverify_date",
		label: "MSIL Verification Date",
		group: "OTOP status",
		type: "date",
		enteredBy: "PIC",
		showRule: OR(filled(F("system_status")), filled(F("planned_end"))),
		requiredRule: OR(filled(F("pic_status")), filled(F("actual_end"))),
		requiredOnSubmit: true,
		lockRule: AND(blank(F("actual_end")), blank(F("pic_status"))),
		lockMessage: "Opens once the vendor gives the OTOP actual end date."
	}
];
const OTOP_REVISED_STATUS_COLS = [
	{
		...OTOP_STATUS_COLS[0],
		calc: {
			...OTOP_STATUS_COLS[0].calc,
			rules: [{
				when: AND(gt(F("otop_latest_round"), K(1)), gt(F("otop_latest_round_open"), K(0))),
				value: val("Non-OTOP")
			}, ...OTOP_STATUS_COLS[0].calc.rules]
		}
	},
	{
		...OTOP_STATUS_COLS[1],
		showRule: eq(F("system_status"), K("OTOP"))
	},
	{
		...OTOP_STATUS_COLS[2],
		showRule: eq(F("system_status"), K("OTOP"))
	}
];
/**
* OTOP point rounds (client, Dec 8):
*  - The next round opens as soon as the vendor SENDS a point's action plan and revised OTOP date (no wait for the PIC).
*  - The PIC decides the plan (Accept / Reject) and, separately, the closure; the closure is decided only once the plan
*    of that point is accepted. A rejected plan sets aside a closure already given: the point stays in its round.
*  - Before its revised OTOP date the vendor can only close a point; once the date has passed without closure, or MSIL
*    rejects the closure, the vendor gives a new plan and date (with the reason for the delay) and the point moves on.
*/
const OTOP_LIVE = livePoints({
	plan: "action_plan",
	date: "revised_otop_date",
	overdueKey: "otop_overdue_row"
});
const OTOP_VENDOR_CLOSED = OTOP_LIVE.VENDOR_CLOSED;
const OTOP_NEEDS = OTOP_LIVE.NEEDS;
const OTOP_READY = OTOP_LIVE.READY;
const OTOP_CLOSURE_OWED = OTOP_LIVE.CLOSURE_OWED;
const OTOP_REVISED_DUE = AND(isNonOtop, gt(F("otop_round_ready"), K(0)));
const OTOP_VENDOR_NEEDED = OR(AND(isNonOtop, gt(F("otop_pic_waiting"), K(0))), AND(isNonOtop, gt(F("otop_closure_waiting"), K(0))), AND(isNonOtop, eq(F("otop_case_status"), K("Open")), eq(F("otop_round_points"), K(0))), AND(isNonOtop, eq(F("otop_pending_any"), K(0)), gt(F("otop_host_missing"), K(0))));
const OTOP_REVISED_LATE = AND(filled(F("due_date")), filled(F("actual_end")), gt(F("actual_end"), F("due_date")), le(F("actual_end"), OTOP_LIMIT));
const OTOP_ROW_STATUS = OTOP_LIVE.ROW_STATUS;
const otopClosureCols = OTOP_LIVE.closureCols;
const TP_NOT_READY = "Tool & Process Not Ready";
const TOOL_NR = "Tool Not Ready";
const PROCESS_NR = "Process Not Ready";
const MPP1_CONFIG = {
	headline: {
		field: "otop_status",
		bad: ["Non-OTOP"],
		good: ["OTOP"],
		detailField: "otop_nonotop_reason"
	},
	name: "OTOP status",
	fields: [
		...gateChain(otopDates.fields.filter((f) => /_(planned|actual)_(start|end)_date$/.test(f.key)).map(toSpec).map((s) => /_planned_/.test(s.k) ? {
			...s,
			req: true
		} : s), [["otop_actual_start_date", "otop_planned_start_date"], ["otop_actual_end_date", "otop_planned_end_date"]]).map((s) => ({
			...s,
			alwaysEditable: true,
			notify: OTOP_DATE_NOTIFY,
			...s.k === "otop_planned_start_date" ? { fromPlan: "start" } : s.k === "otop_planned_end_date" ? { fromPlan: "end" } : {},
			...s.k === "otop_actual_end_date" ? { frules: (s.frules ?? []).map((r) => r.action === "makeReadOnly" ? {
				...r,
				message: "Enter the OTOP actual start date first."
			} : r) } : {},
			...s.k === "otop_actual_start_date" ? { frules: [...s.frules ?? [], {
				when: OR(blank(F("otop_planned_start_date")), blank(OTOP_PLAN)),
				action: "makeReadOnly",
				message: "Enter the OTOP planned start and end dates first."
			}] } : {}
		})),
		{
			k: "otop_tool_points",
			l: "Points: Tool Not Ready",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: OTOP_COUNT("non_otop_reasons", AND(blank(F("carried")), eq(F("breakup"), K(TOOL_NR))))
		},
		{
			k: "otop_process_points",
			l: "Points: Process Not Ready",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: OTOP_COUNT("non_otop_reasons", AND(blank(F("carried")), eq(F("breakup"), K(PROCESS_NR))))
		},
		{
			k: "otop_nonotop_reason",
			l: "Overall Non-OTOP breakup",
			t: "dropdown",
			o: [
				TOOL_NR,
				PROCESS_NR,
				TP_NOT_READY
			],
			by: "System",
			src: "calculated",
			vendor: true,
			list: true,
			dash: true,
			section: O2,
			frules: [{
				when: OR(isNonOtop, filled(F("non_otop_reasons"))),
				action: "show"
			}],
			calc: {
				rules: [
					{
						when: AND(gt(F("otop_tool_points"), K(0)), gt(F("otop_process_points"), K(0))),
						value: val(TP_NOT_READY)
					},
					{
						when: gt(F("otop_tool_points"), K(0)),
						value: val(TOOL_NR)
					},
					{
						when: gt(F("otop_process_points"), K(0)),
						value: val(PROCESS_NR)
					}
				],
				else: val("")
			}
		},
		{
			k: "otop_check",
			l: "OTOP check",
			t: "table",
			by: "Vendor",
			maxRows: 1,
			rowNoun: "OTOP check",
			section: O2,
			vendor: true,
			showUnderGroupsOf: "non_otop_reasons",
			groupOffset: 0,
			cols: [
				{
					key: "planned_end",
					label: "OTOP planned end",
					type: "date",
					enteredBy: "System",
					calc: {
						rules: [{
							when: filled(OTOP_PLAN),
							value: {
								kind: "operand",
								operand: OTOP_PLAN
							}
						}],
						else: val("")
					}
				},
				{
					key: "actual_end",
					label: "OTOP actual end",
					type: "date",
					enteredBy: "System",
					calc: {
						rules: [{
							when: filled(OTOP_ACTUAL),
							value: {
								kind: "operand",
								operand: OTOP_ACTUAL
							}
						}],
						else: val("")
					}
				},
				...OTOP_STATUS_COLS,
				{
					key: "overall_breakup",
					label: "Overall Non-OTOP breakup",
					type: "text",
					enteredBy: "System",
					calc: {
						rules: [{
							when: filled(F("otop_nonotop_reason")),
							value: {
								kind: "operand",
								operand: F("otop_nonotop_reason")
							}
						}],
						else: val("")
					}
				}
			]
		},
		{
			k: "otop_revised_rows",
			l: "Revised OTOP rows",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: OTOP_COUNT("otop_revised")
		},
		{
			k: "otop_round_new_points",
			l: "Non-OTOP reasons raised in the current round",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: OTOP_COUNT("non_otop_reasons", AND(OTOP_ROUND, blank(F("carried"))))
		},
		{
			k: "otop_non_otop_found",
			l: "Revised OTOP rounds with Non-OTOP",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: OTOP_COUNT("otop_revised", OR(AND(eq(F("system_status"), K("Non-OTOP")), blank(F("pic_status"))), eq(F("pic_status"), K("Non-OTOP"))))
		},
		...closureCalcs({
			table: "non_otop_reasons",
			host: "otop_revised",
			p: "otop_",
			plan: "action_plan",
			date: "revised_otop_date",
			round: OTOP_ROUND,
			actual: "actual_end",
			needs: OTOP_NEEDS,
			ready: OTOP_READY,
			closureOwed: OTOP_CLOSURE_OWED,
			hostMissing: blank(F("round_done"))
		}),
		{
			k: "otop_next_target",
			l: "Next revised OTOP date",
			t: "date",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "max",
					sources: [{
						table: "non_otop_reasons",
						column: "revised_otop_date"
					}],
					where: AND(OTOP_ROUND, ne(F("pic_judgment"), K("Accept")))
				}
			}
		},
		{
			k: "otop_latest_actual",
			l: "Latest OTOP actual end",
			t: "date",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: {
				rules: [{
					when: filled(F("otop_revised.actual_end")),
					value: {
						kind: "operand",
						operand: F("otop_revised.actual_end")
					}
				}, {
					when: filled(OTOP_ACTUAL),
					value: {
						kind: "operand",
						operand: OTOP_ACTUAL
					}
				}],
				else: val("")
			}
		},
		{
			k: "otop_status",
			l: "OTOP status",
			t: "dropdown",
			o: ["OTOP", "Non-OTOP"],
			by: "System",
			src: "calculated",
			vendor: true,
			list: true,
			hidden: true,
			calc: {
				rules: [
					{
						when: AND(filled(F("otop_revised")), OR(gt(F("otop_round_unclosed"), K(0)), gt(F("otop_pending_any"), K(0)), gt(F("otop_host_missing"), K(0)))),
						value: val("Non-OTOP")
					},
					{
						when: filled(F("otop_revised.pic_status")),
						value: {
							kind: "operand",
							operand: F("otop_revised.pic_status")
						}
					},
					{
						when: filled(F("otop_revised.system_status")),
						value: {
							kind: "operand",
							operand: F("otop_revised.system_status")
						}
					},
					{
						when: filled(F("otop_revised")),
						value: val("Non-OTOP")
					},
					{
						when: filled(F("otop_check.pic_status")),
						value: {
							kind: "operand",
							operand: F("otop_check.pic_status")
						}
					},
					{
						when: filled(F("otop_check.system_status")),
						value: {
							kind: "operand",
							operand: F("otop_check.system_status")
						}
					}
				],
				else: val("")
			}
		},
		{
			k: "otop_msil_status",
			l: "OTOP status (MSIL)",
			t: "dropdown",
			o: [
				"OTOP",
				"Non-OTOP",
				"Awaiting MSIL"
			],
			by: "System",
			src: "calculated",
			vendor: true,
			dash: true,
			list: true,
			hidden: true,
			calc: {
				rules: [
					{
						when: eq(F("otop_status"), K("Non-OTOP")),
						value: val("Non-OTOP")
					},
					{
						when: AND(filled(F("otop_revised")), filled(F("otop_revised.pic_status"))),
						value: {
							kind: "operand",
							operand: F("otop_revised.pic_status")
						}
					},
					{
						when: AND(filled(F("otop_revised")), eq(F("otop_status"), K("OTOP"))),
						value: val("Awaiting MSIL")
					},
					{
						when: filled(F("otop_check.pic_status")),
						value: {
							kind: "operand",
							operand: F("otop_check.pic_status")
						}
					},
					{
						when: eq(F("otop_status"), K("OTOP")),
						value: val("Awaiting MSIL")
					}
				],
				else: val("")
			}
		},
		{
			k: "otop_status_date",
			l: "OTOP status date (vendor)",
			t: "date",
			by: "System",
			src: "calculated",
			vendor: true,
			dash: true,
			list: true,
			hidden: true,
			calc: {
				rules: [],
				else: {
					kind: "operand",
					operand: F("otop_latest_actual")
				}
			}
		},
		{
			k: "otop_case_status",
			l: "OTOP case status",
			t: "dropdown",
			o: ["Open", "Closed"],
			by: "System",
			src: "calculated",
			vendor: true,
			dash: true,
			list: true,
			hidden: true,
			calc: {
				rules: [
					{
						when: eq(F("otop_status"), K("OTOP")),
						value: val("Closed")
					},
					{
						when: AND(isNonOtop, otopLateActual, gt(F("otop_round_points"), K(0)), eq(F("otop_round_open"), K(0)), gt(F("otop_host_rows"), K(0)), eq(F("otop_round_unclosed"), K(0)), eq(F("otop_pending_any"), K(0)), eq(F("otop_host_missing"), K(0)), OR(eq(F("deviation_raised"), K("Not applicable")), AND(eq(F("deviation_raised"), K("Yes")), filled(F("e_doc_number")), filled(F("deviation_approval_status"))))),
						value: val("Closed")
					},
					{
						when: isNonOtop,
						value: val("Open")
					}
				],
				else: val("")
			}
		},
		{
			k: "otop_delay_reason",
			l: "Delay reason and remark (actual end)",
			t: "table",
			by: "Vendor",
			alsoBy: ["PIC"],
			val: true,
			section: O2,
			minRows: 1,
			alwaysEditable: true,
			cols: [{
				key: "delay_in",
				label: "Delay in",
				type: "text",
				enteredBy: "System",
				calc: {
					rules: [],
					else: val(DELAY_IN[1])
				}
			}, ...reasonRows("delay-reasons", { reasonRequired: true })],
			frules: [{
				when: OTOP_END_LATE,
				action: "show"
			}, {
				when: OTOP_END_LATE,
				action: "makeMandatory"
			}]
		},
		{
			k: "otop_start_delay_reason",
			l: "Delay reason and remark (actual start)",
			t: "table",
			by: "Vendor",
			alsoBy: ["PIC"],
			val: true,
			section: O2,
			minRows: 1,
			alwaysEditable: true,
			cols: [{
				key: "delay_in",
				label: "Delay in",
				type: "text",
				enteredBy: "System",
				calc: {
					rules: [],
					else: val(DELAY_IN[0])
				}
			}, ...reasonRows("delay-reasons", { reasonRequired: true })],
			frules: [{
				when: OTOP_START_LATE,
				action: "show"
			}, {
				when: OTOP_START_LATE,
				action: "makeMandatory"
			}]
		},
		{
			k: "non_otop_reasons",
			l: "Non-OTOP rounds",
			t: "table",
			by: "Vendor",
			val: true,
			vendor: true,
			section: O2,
			addRowsBy: ["Vendor", "PIC"],
			rowNoun: "Non-OTOP reason",
			groupRowsBy: "round",
			hideRowNumber: true,
			frules: [{
				when: OR(isNonOtop, filled(F("non_otop_reasons"))),
				action: "show"
			}, {
				when: isNonOtop,
				action: "makeMandatory"
			}],
			cols: [
				{
					key: "round",
					label: "Round",
					type: "number",
					enteredBy: "System",
					autoFill: {
						from: "field",
						key: "otop_current_round"
					}
				},
				...pointCols("otop_next_point_no"),
				{
					key: "raised_by",
					label: "Raised by",
					type: "text",
					enteredBy: "System",
					autoFill: { from: "author" }
				},
				{
					key: "due_to_ecn",
					label: "Due to ECN",
					type: "dropdown",
					options: ["Y", "N"],
					enteredBy: "Vendor",
					required: true,
					lockRule: CARRIED_ROW
				},
				{
					key: "breakup",
					label: "Non-OTOP breakup",
					type: "dropdown",
					options: [TOOL_NR, PROCESS_NR],
					required: true,
					ownerFrom: "raised_by",
					lockRule: CARRIED_ROW
				},
				{
					key: "nonotop_reason",
					label: "Non-OTOP reason",
					type: "multiSelect",
					options: [
						"Process Maturation Delay",
						"Software Readiness",
						"Machine/Facility Delay"
					],
					required: true,
					ownerFrom: "raised_by",
					lockRule: CARRIED_ROW
				},
				{
					key: "detail",
					label: "Non-OTOP details",
					type: "longText",
					required: true,
					ownerFrom: "raised_by",
					lockRule: CARRIED_ROW
				},
				...otopClosureCols(),
				{
					key: "action_plan",
					label: "Action plan",
					altLabel: {
						when: CARRIED_ROW,
						label: "Vendor comment"
					},
					type: "longText",
					enteredBy: "Vendor",
					showRule: OTOP_NEEDS,
					requiredRule: OTOP_NEEDS
				},
				{
					key: "revised_otop_date",
					label: "Revised OTOP date",
					type: "date",
					enteredBy: "Vendor",
					showRule: OTOP_NEEDS,
					requiredRule: OTOP_NEEDS
				},
				...OTOP_LIVE.changeCols(),
				pointDecisionCol(OTOP_NEEDS),
				...OTOP_LIVE.picClosureCols(),
				{
					key: "pic_remark",
					label: "PIC remark",
					type: "longText",
					enteredBy: "PIC",
					showRule: OTOP_LIVE.REMARK_SHOWN,
					showWhen: {
						column: "pic_decision",
						equals: ["Accept", "Reject"]
					},
					requiredWhen: {
						column: "pic_decision",
						equals: ["Reject"]
					}
				}
			],
			rowStatus: OTOP_ROW_STATUS,
			rowReview: {
				stages: [OTOP_LIVE.stage()],
				approveWhenClosed: false,
				reviewerAddsRows: true,
				sendEachRow: true,
				mustChangeOnResend: ["action_plan"],
				fillerEditsWhilePending: false
			}
		},
		{
			k: "otop_revised",
			l: "Revised OTOP date",
			t: "table",
			by: "Vendor",
			val: true,
			maxRows: 1,
			lockEarlierRows: true,
			alwaysEditable: true,
			rowNoun: "revised OTOP date",
			section: O2,
			vendor: true,
			showUnderGroupsOf: "non_otop_reasons",
			groupOffset: 1,
			groupTitles: {
				first: "OTOP check",
				next: "OTOP check"
			},
			nextRow: {
				when: OTOP_REVISED_DUE,
				keepWhile: gt(F("otop_prev_round_ready"), K(0)),
				carry: {
					table: "non_otop_reasons",
					roundColumn: "round",
					when: OTOP_READY,
					keep: [
						"point_no",
						"raised_by",
						"due_to_ecn",
						"breakup",
						"nonotop_reason",
						"detail"
					],
					matchOn: ["point_no"],
					fromColumn: "carried",
					copy: liveCopy("revised_otop_date"),
					join: true,
					hostTarget: {
						column: "due_date",
						from: "pt_due"
					},
					...OTOP_LIVE.carryLive,
					sync: [
						...OTOP_LIVE.carryLive.sync,
						{
							to: "breakup",
							from: "breakup"
						},
						{
							to: "nonotop_reason",
							from: "nonotop_reason"
						}
					],
					hostLatest: {
						column: "actual_end",
						from: "closed_on",
						when: AND(OTOP_VENDOR_CLOSED, ne(F("pic_judgment"), K("Reject"))),
						flag: "round_done"
					}
				}
			},
			earlierRowsOpenUntilDone: true,
			cols: [
				{
					key: "due_date",
					label: "Revised OTOP date",
					type: "date",
					enteredBy: "System",
					autoFill: {
						from: "field",
						key: "otop_next_target"
					}
				},
				{
					key: "actual_end",
					label: "OTOP actual end",
					type: "date",
					enteredBy: "System"
				},
				{
					key: "round_done",
					label: "Round done",
					type: "text",
					enteredBy: "System",
					visibleTo: ["System"]
				},
				...OTOP_REVISED_STATUS_COLS,
				{
					key: "reason",
					label: "Delay reason",
					type: "dropdown",
					optionsFrom: "delay-reasons",
					enteredBy: "Vendor",
					showRule: OTOP_REVISED_LATE,
					requiredRule: OTOP_REVISED_LATE
				},
				{
					key: "remark",
					label: "Remark",
					type: "longText",
					enteredBy: "Vendor",
					showRule: OTOP_REVISED_LATE,
					requiredRule: OTOP_REVISED_LATE
				}
			],
			frules: [{
				when: filled(F("otop_revised")),
				action: "show"
			}]
		},
		{
			k: "deviation_raised",
			l: "Deviation raised",
			t: "dropdown",
			o: [
				"Yes",
				"No",
				"Not applicable"
			],
			by: "PIC",
			section: O4
		},
		{
			k: "e_doc_number",
			l: "E-Doc number",
			t: "text",
			by: "PIC",
			section: O4,
			search: true
		},
		{
			k: "deviation_approval_status",
			l: "Deviation approval status",
			t: "dropdown",
			o: [
				"Approved",
				"Pending",
				"Rejected"
			],
			by: "PIC",
			section: O4,
			dash: true
		}
	],
	cascade: { steps: [{
		label: "OTOP start",
		planned: "otop_planned_start_date",
		actual: "otop_actual_start_date"
	}, {
		label: "OTOP end",
		planned: "otop_planned_end_date",
		actual: "otop_actual_end_date"
	}] },
	ryg: {
		duration: {
			actualStart: ["otop_actual_start_date"],
			actualEnd: ["otop_actual_end_date"]
		},
		quality: { tables: [{
			table: "non_otop_reasons",
			planned: ["revised_otop_date", "pt_due"],
			closedOn: ["closed_on"]
		}] }
	},
	delayPopup: false,
	parameters: [{
		key: "target_days",
		label: "System target date = MRD minus this many days",
		value: 30
	}, {
		key: "otop_mrd_grace_days",
		label: "Days after MRD still counted as OTOP (0 = an actual on the MRD is OTOP)",
		value: 0
	}],
	validationRules: [
		...otopDates.validationRules,
		{
			id: "otop-actual-future",
			scope: "fields",
			left: [],
			right: [],
			op: "<=",
			type: "notFuture",
			field: "otop_actual_end_date",
			message: "OTOP actual end date cannot be in the future"
		},
		{
			id: "otop-pic-nonotop-reason",
			scope: "fields",
			left: [],
			right: [],
			op: ">=",
			type: "compare",
			field: "otop_round_new_points",
			compareTo: K(1),
			when: OR(AND(eq(F("otop_revised_rows"), K(0)), eq(F("otop_check.pic_status"), K("Non-OTOP")), ne(F("otop_check.system_status"), K("Non-OTOP"))), AND(gt(F("otop_revised_rows"), K(0)), eq(F("otop_revised.pic_status"), K("Non-OTOP")), ne(F("otop_revised.system_status"), K("Non-OTOP")))),
			message: "Non-OTOP declared by MSIL: add the Non-OTOP reason (breakup and details)."
		}
	],
	approveWhen: AND(ne(F("otop_case_status"), K("Open")), ne(F("otop_msil_status"), K("Awaiting MSIL"))),
	approveHint: "Approve appears once the OTOP case is closed and you have given the OTOP status (PIC) on the latest OTOP check.",
	sendBackWhen: {
		when: OTOP_VENDOR_NEEDED,
		comment: "Non-OTOP: give the action plan and revised OTOP date for each open Non-OTOP reason, or your closure comment and judgment for each carried one (add your own reasons too), then submit."
	},
	deviation: {
		when: AND(isNonOtop, OR(otopLateActual, anyRow("non_otop_reasons", gt(F("revised_otop_date"), OTOP_LIMIT)))),
		title: "Deviation — Non-OTOP beyond MRD",
		message: "The OTOP status is Non-OTOP and the actual (or revised) OTOP date is beyond the MRD. Was a deviation raised? Enter its E-Doc number and approval status.",
		raisedField: "deviation_raised",
		edocField: "e_doc_number",
		statusField: "deviation_approval_status",
		enteredBy: "PIC",
		fetchStatus: false,
		manualStatus: true,
		approvalChain: false
	},
	testScenarios: [
		{
			id: "otop-1",
			name: "1 · Started and finished on plan → OTOP, closed; nothing else asked",
			mrd: "2026-12-15",
			today: "2026-11-23",
			input: {
				otop_planned_start_date: "2026-10-20",
				otop_planned_end_date: "2026-11-10",
				otop_actual_start_date: "2026-10-20",
				otop_actual_end_date: "2026-11-08"
			},
			expect: {
				values: {
					otop_status: "OTOP",
					otop_case_status: "Closed",
					"otop_check.system_status": "OTOP"
				},
				deviation: false,
				hidden: [
					"otop_delay_reason",
					"non_otop_reasons",
					"otop_revised",
					"e_doc_number",
					"deviation_raised"
				]
			}
		},
		{
			id: "otop-2",
			name: "2 · Actual after plan but well within MRD → OTOP with a delay reason (not Non-OTOP)",
			mrd: "2026-12-15",
			today: "2026-11-23",
			input: {
				otop_planned_start_date: "2026-10-20",
				otop_planned_end_date: "2026-11-10",
				otop_actual_start_date: "2026-10-21",
				otop_actual_end_date: "2026-11-14"
			},
			expect: {
				values: { otop_status: "OTOP" },
				deviation: false,
				visible: ["otop_delay_reason"],
				mandatory: ["otop_delay_reason"],
				hidden: ["non_otop_reasons"]
			}
		},
		{
			id: "otop-2b",
			name: "2b · Plan dates alone (even after the system target date, within MRD) → no delay reason (client, Dec 8: only actuals make a delay)",
			mrd: "2026-12-15",
			today: "2026-12-01",
			input: {
				otop_planned_start_date: "2026-10-20",
				otop_planned_end_date: "2026-11-25"
			},
			expect: {
				values: { otop_status: "" },
				deviation: false,
				hidden: ["otop_delay_reason"]
			}
		},
		{
			id: "otop-3",
			name: "3 · Plan beyond MRD → Non-OTOP round 1; reason closed in round 2 on 27 Nov (its OTOP actual end, by the system) within MRD → OTOP, closed",
			mrd: "2026-12-15",
			today: "2026-11-30",
			input: {
				otop_planned_start_date: "2026-11-01",
				otop_planned_end_date: "2026-12-20",
				non_otop_reasons: [{
					round: 1,
					point_no: 1,
					raised_by: "Vendor",
					due_to_ecn: "N",
					breakup: PROCESS_NR,
					nonotop_reason: ["Software Readiness"],
					detail: "PLC program late",
					action_plan: "Vendor SW team on site",
					revised_otop_date: "2026-11-28",
					pic_decision: "Accept",
					_stage: 1,
					_outcome: "Accepted"
				}, {
					round: 2,
					point_no: 1,
					carried: 1,
					raised_by: "Vendor",
					due_to_ecn: "N",
					breakup: PROCESS_NR,
					nonotop_reason: ["Software Readiness"],
					detail: "PLC program late",
					pt_first_due: "2026-11-28",
					pt_due: "2026-11-28",
					plan_ok: "Accept",
					vendor_judgment: "Closed",
					vendor_closure: "PLC program loaded, trial OK",
					closed_on: "2026-11-27",
					pic_decision: "Accept",
					pic_judgment: "Accept",
					_stage: 1,
					_outcome: "Accepted"
				}],
				otop_revised: [{
					due_date: "2026-11-28",
					actual_end: "2026-11-27",
					round_done: "Yes"
				}]
			},
			expect: {
				values: {
					otop_status: "OTOP",
					otop_case_status: "Closed"
				},
				deviation: false,
				hidden: ["otop_delay_reason", "e_doc_number"]
			}
		},
		{
			id: "otop-4",
			name: "4 · Actual beyond MRD → Non-OTOP + deviation pop-up (raised? first); never a delay at the same time",
			mrd: "2026-12-15",
			today: "2026-12-31",
			input: {
				otop_planned_start_date: "2026-10-20",
				otop_planned_end_date: "2026-11-10",
				otop_actual_start_date: "2026-10-21",
				otop_actual_end_date: "2026-12-20"
			},
			expect: {
				values: { otop_status: "Non-OTOP" },
				deviation: true,
				visible: ["deviation_raised", "non_otop_reasons"],
				mandatory: ["deviation_raised", "non_otop_reasons"],
				hidden: ["otop_delay_reason", "e_doc_number"]
			}
		},
		{
			id: "otop-4b",
			name: "4b · …deviation raised = Yes → E-Doc number and approval status required (PIC only)",
			mrd: "2026-12-15",
			today: "2026-12-31",
			input: {
				otop_planned_start_date: "2026-10-20",
				otop_planned_end_date: "2026-11-10",
				otop_actual_start_date: "2026-10-21",
				otop_actual_end_date: "2026-12-20",
				deviation_raised: "Yes"
			},
			expect: {
				values: { otop_status: "Non-OTOP" },
				deviation: true,
				visible: ["e_doc_number", "deviation_approval_status"],
				mandatory: ["e_doc_number", "deviation_approval_status"]
			}
		},
		{
			id: "otop-5",
			name: "5 · System OTOP, PIC turns it Non-OTOP (own reason) → closed in round 2 within MRD (OTOP actual end by the system) → OTOP",
			mrd: "2026-12-15",
			today: "2026-11-30",
			input: {
				otop_planned_start_date: "2026-10-20",
				otop_planned_end_date: "2026-11-10",
				otop_actual_start_date: "2026-10-21",
				otop_actual_end_date: "2026-11-08",
				otop_check: [{ pic_status: "Non-OTOP" }],
				non_otop_reasons: [{
					round: 1,
					point_no: 1,
					raised_by: "PIC",
					due_to_ecn: "N",
					breakup: "Process Not Ready",
					nonotop_reason: ["Process Maturation Delay"],
					detail: "Poka-yoke not working",
					action_plan: "New sensor",
					revised_otop_date: "2026-11-20",
					pic_decision: "Accept",
					_stage: 1,
					_outcome: "Accepted"
				}, {
					round: 2,
					point_no: 1,
					carried: 1,
					raised_by: "PIC",
					due_to_ecn: "N",
					breakup: "Process Not Ready",
					nonotop_reason: ["Process Maturation Delay"],
					detail: "Poka-yoke not working",
					pt_first_due: "2026-11-20",
					pt_due: "2026-11-20",
					plan_ok: "Accept",
					vendor_judgment: "Closed",
					vendor_closure: "New sensor fitted",
					closed_on: "2026-11-19",
					pic_decision: "Accept",
					pic_judgment: "Accept",
					_stage: 1,
					_outcome: "Accepted"
				}],
				otop_revised: [{
					due_date: "2026-11-20",
					actual_end: "2026-11-19",
					round_done: "Yes"
				}]
			},
			expect: {
				values: {
					otop_status: "OTOP",
					otop_case_status: "Closed",
					"otop_check.system_status": "OTOP"
				},
				deviation: false
			}
		},
		{
			id: "otop-5b",
			name: "5b · PIC turns OTOP into Non-OTOP → the reasons open (the vendor gives the action plan and revised date)",
			mrd: "2026-12-15",
			today: "2026-11-23",
			input: {
				otop_planned_start_date: "2026-10-20",
				otop_planned_end_date: "2026-11-10",
				otop_actual_start_date: "2026-10-21",
				otop_actual_end_date: "2026-11-08",
				otop_check: [{ pic_status: "Non-OTOP" }]
			},
			expect: {
				values: { otop_status: "Non-OTOP" },
				visible: ["non_otop_reasons"],
				mandatory: ["non_otop_reasons"],
				deviation: false
			}
		},
		{
			id: "otop-5c",
			name: "5c · System Non-OTOP, PIC turns it OTOP (qualitative) → no reasons, no deviation",
			mrd: "2026-12-15",
			today: "2026-12-31",
			input: {
				otop_planned_start_date: "2026-10-20",
				otop_planned_end_date: "2026-11-10",
				otop_actual_start_date: "2026-10-21",
				otop_actual_end_date: "2026-12-20",
				otop_check: [{ pic_status: "OTOP" }]
			},
			expect: {
				values: {
					otop_status: "OTOP",
					"otop_check.system_status": "Non-OTOP"
				},
				deviation: false,
				hidden: [
					"non_otop_reasons",
					"e_doc_number",
					"deviation_raised"
				]
			}
		},
		{
			id: "otop-6",
			name: "6 · Actual end before start → blocked",
			mrd: "2026-12-15",
			today: "2026-11-30",
			input: {
				otop_actual_start_date: "2026-11-10",
				otop_actual_end_date: "2026-11-05"
			},
			expect: { blocked: ["otop_actual_end_date"] }
		}
	]
};
//#endregion
//#region src/mock/epmpFields.ts
const EPMP_ACTIVITIES = [
	{
		id: "pp-1",
		name: "Parts drawing confirmation in IBOM",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "drawing_applicability",
				"l": "Drawing Applicability",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "spec_drawing_availability",
				"l": "Spec Drawing availability",
				"t": "dropdown",
				"o": ["Available", "Not available"],
				"by": "PIC"
			},
			{
				"k": "final_drawing_availability",
				"l": "Final Drawing availability",
				"t": "dropdown",
				"o": ["Available", "Not available"],
				"by": "PIC"
			},
			{
				"k": "part_classification",
				"l": "Part classification",
				"t": "dropdown",
				"o": ["MSIL", "Proprietary"],
				"by": "PIC"
			},
			{
				"k": "target_date_msil_drawing",
				"l": "Target date – MSIL drawing",
				"t": "date",
				"by": "System",
				"src": "calculated",
				"vendor": true
			},
			{
				"k": "target_date_proprietary_part",
				"l": "Target date – Proprietary part",
				"t": "date",
				"by": "System",
				"src": "enovia",
				"vendor": true
			},
			{
				"k": "monitoring_required_reason",
				"l": "Monitoring Required Reason",
				"t": "dropdown",
				"o": ["New Part", "ECN Part"],
				"by": "PIC"
			}
		]
	},
	{
		id: "pp-2",
		name: "Spec meeting confirmation – OE & accessory parts",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "tech_meeting_status_tm_pm",
				"l": "Tech Meeting Status (TM +PM)",
				"t": "yesNo",
				"by": "System",
				"src": "enovia"
			},
			{
				"k": "process_meeting_only_pm",
				"l": "Process Meeting (Only PM)",
				"t": "yesNo",
				"by": "System",
				"src": "enovia"
			},
			{
				"k": "spec_meeting_not_applicable",
				"l": "Spec Meeting Not Applicable",
				"t": "flag",
				"by": "System",
				"src": "enovia"
			},
			{
				"k": "data_update_pending",
				"l": "Data Update Pending",
				"t": "flag",
				"by": "System",
				"src": "enovia"
			},
			{
				"k": "sap_spec_meeting_status",
				"l": "SAP Spec Meeting Status",
				"t": "dropdown",
				"o": [
					"Not Initiated",
					"Initiated",
					"Pending For Approval",
					"Approved"
				],
				"by": "System",
				"src": "sap"
			},
			{
				"k": "enovia_spec_meeting_status",
				"l": "Enovia Spec Meeting Status",
				"t": "dropdown",
				"o": [
					"Initiated",
					"Pending",
					"Approved"
				],
				"by": "System",
				"src": "enovia"
			},
			{
				"k": "planned_start_date",
				"l": "Planned Start Date",
				"t": "date",
				"by": "System",
				"src": "enovia",
				"vendor": true
			},
			{
				"k": "planned_finish_date",
				"l": "Planned Finish Date",
				"t": "date",
				"by": "PIC"
			},
			{
				"k": "actual_start_date",
				"l": "Actual Start Date",
				"t": "date",
				"by": "System",
				"src": "sap",
				"vendor": true
			},
			{
				"k": "sap_actual_end_date",
				"l": "SAP Actual End Date",
				"t": "date",
				"by": "System",
				"src": "sap",
				"vendor": true
			},
			{
				"k": "enovia_actual_end_date",
				"l": "Enovia Actual End Date",
				"t": "date",
				"by": "System",
				"src": "enovia",
				"vendor": true
			}
		]
	},
	{
		id: "pp-3",
		name: "SOR sharing and confirmation of SOR points",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [{
			"k": "sor_categories",
			"l": "SOR categories",
			"t": "table",
			"by": "Vendor",
			"val": true,
			"cols": [
				{
					"key": "sor_category_name",
					"label": "SOR category",
					"type": "text",
					"required": true
				},
				{
					"key": "total",
					"label": "Total",
					"type": "number",
					"required": true
				},
				{
					"key": "agree",
					"label": "Agree",
					"type": "number",
					"required": true
				},
				{
					"key": "disagree",
					"label": "Disagree",
					"type": "number",
					"required": true
				},
				{
					"key": "not_applicable",
					"label": "Not applicable",
					"type": "number",
					"required": true
				}
			]
		}, {
			"k": "disagreed_points",
			"l": "Disagreed points (one row per disagreed point)",
			"t": "table",
			"by": "Vendor",
			"val": true,
			"cols": [
				{
					"key": "category",
					"label": "SOR category",
					"type": "text"
				},
				{
					"key": "requirement",
					"label": "Disagreed point (SOR requirement)",
					"type": "longText",
					"required": true
				},
				{
					"key": "reason",
					"label": "Disagree reason",
					"type": "longText",
					"required": true
				}
			]
		}]
	},
	{
		id: "pp-4",
		name: "Tier-2 compilation (Red and New assessment check)",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "tier_2_supplier_code",
				"l": "Tier-2 supplier code",
				"t": "number",
				"by": "System",
				"src": "sap"
			},
			{
				"k": "tier_2_supplier_name",
				"l": "Tier-2 supplier name",
				"t": "text",
				"by": "System",
				"src": "sap"
			},
			{
				"k": "tier_2_status",
				"l": "Tier-2 status",
				"t": "dropdown",
				"o": [
					"Red",
					"Yellow",
					"Green"
				],
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "if_tier_2_status_is_blank",
				"l": "If Tier 2 Status is blank -",
				"t": "text",
				"by": "System",
				"src": "sap"
			},
			{
				"k": "planned_bom_upload_date",
				"l": "Planned BOM upload date",
				"t": "date",
				"by": "Vendor",
				"val": true
			}
		]
	},
	{
		id: "pp-5",
		name: "New Tier-2 assessment confirmation",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "new_tier_2_vendor_code",
				"l": "New Tier-2 Vendor Code",
				"t": "number",
				"by": "System",
				"src": "sap"
			},
			{
				"k": "new_tier_2_vendor_name",
				"l": "New Tier-2 Vendor Name",
				"t": "text",
				"by": "System",
				"src": "sap"
			},
			{
				"k": "audit_status",
				"l": "Audit Status",
				"t": "dropdown",
				"o": ["Done", "Not done"],
				"by": "PIC"
			}
		]
	},
	{
		id: "pp-6",
		name: "Newness confirmation – Mizenboshi status",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "applicability",
				"l": "Applicability",
				"t": "yesNo",
				"by": "PIC",
				"src": "mapping"
			},
			{
				"k": "newness_score",
				"l": "Newness Score",
				"t": "dropdown",
				"o": [
					"3",
					"4",
					"5"
				],
				"by": "PIC",
				"src": "dropdown"
			},
			{
				"k": "newness_type",
				"l": "Newness Type",
				"t": "dropdown",
				"o": [
					"New Tech. / New Design",
					"New Vendor",
					"Existing vendor New part category",
					"New Process",
					"New Plant",
					"New Material",
					"Localization",
					"Others"
				],
				"by": "PIC",
				"src": "dropdown"
			},
			{
				"k": "remark",
				"l": "Remark",
				"t": "longText",
				"by": "PIC"
			},
			{
				"k": "count_of_mizenboshi_items",
				"l": "Count Of Mizenboshi Items",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "mizenboshi_item_status",
				"l": "Mizenboshi Item Status",
				"t": "dropdown",
				"o": ["Accepted", "Rejected by Engineering"],
				"by": "PIC"
			},
			{
				"k": "remark_reason_for_rejection",
				"l": "Remark – Reason For Rejection",
				"t": "longText",
				"by": "PIC"
			},
			{
				"k": "planned_start_date",
				"l": "Planned Start Date",
				"t": "text",
				"by": "PIC"
			},
			{
				"k": "planned_end_date",
				"l": "Planned End Date",
				"t": "text",
				"by": "PIC"
			},
			{
				"k": "actual_start_date",
				"l": "Actual Start Date",
				"t": "text",
				"by": "PIC"
			},
			{
				"k": "actual_end_date",
				"l": "Actual End Date",
				"t": "text",
				"by": "PIC"
			}
		]
	},
	{
		id: "pp-7",
		name: "DMU data study status (ECR status)",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "applicability",
				"l": "Applicability",
				"t": "yesNo",
				"by": "PIC",
				"src": "mapping"
			},
			{
				"k": "dmu_status_observation_is_shared_not",
				"l": "DMU status ( Observation is shared/not)",
				"t": "dropdown",
				"o": ["Completed", "Pending"],
				"by": "PIC"
			},
			{
				"k": "dmu_observations",
				"l": "DMU Observations",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "observation_status",
				"l": "Observation Status",
				"t": "dropdown",
				"o": [
					"Open",
					"Closed",
					"Reject"
				],
				"by": "PIC"
			},
			{
				"k": "open_target_date",
				"l": "Open (Target Date)",
				"t": "date",
				"by": "PIC"
			},
			{
				"k": "closed_accept_reject",
				"l": "Closed (Accept/ Reject)",
				"t": "dropdown",
				"o": ["Accept", "Reject"],
				"by": "PIC"
			},
			{
				"k": "reject_reason",
				"l": "Reject Reason",
				"t": "longText",
				"by": "PIC"
			}
		]
	},
	{
		id: "pp-8",
		name: "SES NR status (drawing study + ECR initiation)",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "ses_nr_applicable",
				"l": "SES NR applicable",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "count_of_applicable_parameters",
				"l": "Count of applicable parameters",
				"t": "number",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "available_count_against_drawing",
				"l": "Available count (against drawing)",
				"t": "number",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "not_available_count",
				"l": "Not available count",
				"t": "number",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "ecr_raised_not_available_parameters",
				"l": "ECR raised (not-available parameters)",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "feedback_received_from_engineering",
				"l": "Feedback received from Engineering",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "agreed_by_engineering",
				"l": "Agreed by Engineering",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "rejected_by_engineering",
				"l": "Rejected By Engineering",
				"t": "longText",
				"by": "PIC"
			},
			{
				"k": "implemented_in_drawing",
				"l": "Implemented in drawing",
				"t": "yesNo",
				"by": "PIC"
			}
		]
	},
	{
		id: "pp-9",
		name: "OT status",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "applicability_of_msil_tool_go_ahead",
				"l": "Applicability Of MSIL Tool Go Ahead",
				"t": "yesNo",
				"by": "System",
				"src": "enovia"
			},
			{
				"k": "msil_tool_go_ahead_date",
				"l": "MSIL Tool Go Ahead Date",
				"t": "date",
				"by": "System",
				"src": "enovia",
				"vendor": true
			},
			{
				"k": "tool_go_ahead_remark",
				"l": "Tool Go Ahead Remark",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tool_cutting_status",
				"l": "Tool Cutting Status",
				"t": "dropdown",
				"o": ["Started", "Completed"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tool_cutting_planned_start_date",
				"l": "Tool Cutting Planned Start Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tool_cutting_planned_end_date",
				"l": "Tool Cutting Planned End Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tool_cutting_actual_start_date",
				"l": "Tool Cutting Actual Start Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tool_cutting_actual_end_date",
				"l": "Tool Cutting Actual End Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tool_assembly_status",
				"l": "Tool Assembly Status",
				"t": "dropdown",
				"o": ["Started", "Completed"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tool_assembly_planned_start_date",
				"l": "Tool Assembly Planned Start Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tool_assembly_status_planned_end_date",
				"l": "Tool Assembly Status Planned End Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tool_assembly_actual_start_date",
				"l": "Tool Assembly Actual Start Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tool_assembly_actual_end_date",
				"l": "Tool Assembly Actual End Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tool_trial_status",
				"l": "Tool Trial Status",
				"t": "dropdown",
				"o": ["Done", "Pending"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tool_trial_planned_date",
				"l": "Tool Trial Planned Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tool_trial_actual_date",
				"l": "Tool Trial Actual Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ot_planned_date",
				"l": "OT planned date",
				"t": "date",
				"by": "System",
				"src": "enovia",
				"vendor": true
			},
			{
				"k": "actual_ot_date",
				"l": "Actual OT date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ot_status_vendor_input",
				"l": "OT status (Vendor Input)",
				"t": "dropdown",
				"o": ["OT", "Non OT"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ot_status_pic_input",
				"l": "OT status (PIC Input)",
				"t": "dropdown",
				"o": ["OT", "Non OT"],
				"by": "PIC"
			},
			{
				"k": "delay_reason_and_remark",
				"l": "Delay reason and Remark",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "non_ot_and_remark",
				"l": "NON OT and Remark",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "e_doc_number_non_ot_beyond_mrd",
				"l": "E-Doc number (Non-OT beyond MRD)",
				"t": "text",
				"by": "PIC"
			},
			{
				"k": "deviation_approval_status",
				"l": "Deviation approval status",
				"t": "dropdown",
				"o": [
					"Approved",
					"Pending",
					"Rejected"
				],
				"by": "System",
				"src": "edoc"
			}
		]
	},
	{
		id: "pp-10",
		name: "Sheet metal part accuracy status",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "sheet_metal_applicability",
				"l": "Sheet Metal Applicability",
				"t": "yesNo",
				"by": "System",
				"src": "sap"
			},
			{
				"k": "total_parameters",
				"l": "Total Parameters",
				"t": "number",
				"by": "System",
				"src": "sap"
			},
			{
				"k": "ok_parameters",
				"l": "OK parameters",
				"t": "number",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "accuracy",
				"l": "Accuracy %",
				"t": "percent",
				"by": "Vendor",
				"val": true
			}
		]
	},
	{
		id: "pp-11",
		name: "Part inspection with deviation status",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "inspection_applicability_on_basis_of_part_",
				"l": "Inspection Applicability (On basis of part applicable for PP trial)",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "inspection_target_date",
				"l": "Inspection Target Date",
				"t": "date",
				"by": "System",
				"src": "enovia",
				"vendor": true
			},
			{
				"k": "inspection_actual_date",
				"l": "Inspection Actual Date",
				"t": "date",
				"by": "System",
				"src": "sap",
				"vendor": true
			},
			{
				"k": "inspection_completed",
				"l": "Inspection completed",
				"t": "yesNo",
				"by": "System",
				"src": "enovia"
			},
			{
				"k": "evidence_attachment",
				"l": "Evidence attachment",
				"t": "yesNo",
				"by": "System",
				"src": "sap"
			},
			{
				"k": "inspection_status",
				"l": "Inspection status",
				"t": "dropdown",
				"o": ["OK", "NG"],
				"by": "System",
				"src": "enovia"
			},
			{
				"k": "delay_reason",
				"l": "Delay reason",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ng_dropdown",
				"l": "NG Dropdown",
				"t": "multiSelect",
				"o": [
					"Appearance",
					"Dimension",
					"Material",
					"Performance",
					"Regulation"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ng_observation",
				"l": "NG observation",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "correction_timeline",
				"l": "Correction timeline",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "correction_beyond_mrd",
				"l": "Correction beyond MRD",
				"t": "flag",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "deviation_raised_pop_up",
				"l": "Deviation raised (pop-up)",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "e_doc_number",
				"l": "E-Doc number",
				"t": "text",
				"by": "PIC"
			},
			{
				"k": "deviation_approval_status",
				"l": "Deviation approval status",
				"t": "dropdown",
				"o": [
					"Approved",
					"Rejected",
					"Pending",
					"In progress"
				],
				"by": "System",
				"src": "edoc"
			},
			{
				"k": "msil_inspection_completed",
				"l": "MSIL Inspection Completed",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "msil_observation",
				"l": "MSIL Observation",
				"t": "dropdown",
				"o": ["OK", "NG"],
				"by": "PIC"
			}
		]
	},
	{
		id: "pp-12",
		name: "MISP approval & uploading status",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "misp_status",
				"l": "MISP status",
				"t": "dropdown",
				"o": ["Approved", "Pending approval"],
				"by": "PIC"
			},
			{
				"k": "delay_reason",
				"l": "Delay reason",
				"t": "longText",
				"by": "PIC"
			},
			{
				"k": "misp_prepared",
				"l": "MISP Prepared",
				"t": "yesNo",
				"by": "System",
				"src": "enovia"
			},
			{
				"k": "misp_uploaded",
				"l": "MISP Uploaded",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "misp_shared_with_vendor",
				"l": "MISP shared with vendor",
				"t": "yesNo",
				"by": "PIC"
			}
		]
	},
	{
		id: "pp-13",
		name: "Lab testing status",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "applicability",
				"l": "Applicability",
				"t": "yesNo",
				"by": "PIC",
				"src": "mapping"
			},
			{
				"k": "testing_planned_count",
				"l": "Testing planned count",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "lab_request_raised_count",
				"l": "Lab request raised count",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "sample_submission",
				"l": "Sample submission",
				"t": "dropdown",
				"o": ["Submitted", "Not submitted"],
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "testing_status",
				"l": "Testing status",
				"t": "dropdown",
				"o": [
					"Under testing",
					"OK",
					"NG",
					"Reference",
					"Request rejected"
				],
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "retest_planned_count",
				"l": "Retest planned count",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "retest_lab_request_raised_count",
				"l": "Retest lab request raised count",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "retest_sample_submission_status",
				"l": "Retest sample submission / status",
				"t": "dropdown",
				"o": [
					"Submitted",
					"Not submitted",
					"Under testing",
					"OK",
					"NG",
					"Reference",
					"Request rejected"
				],
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "retest_log",
				"l": "Retest log",
				"t": "longText",
				"by": "System",
				"src": "calculated"
			}
		]
	},
	{
		id: "pp-14",
		name: "BCF status (Body Checking Fixture)",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "planned_target_date",
				"l": "Planned / target date",
				"t": "date",
				"by": "System",
				"src": "calculated",
				"vendor": true
			},
			{
				"k": "applicable_parts",
				"l": "Applicable parts",
				"t": "yesNo",
				"by": "PIC",
				"src": "mapping"
			},
			{
				"k": "bcf_completed",
				"l": "BCF completed",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "delay_reason",
				"l": "Delay reason",
				"t": "longText",
				"by": "PIC"
			},
			{
				"k": "bcf_status",
				"l": "BCF status",
				"t": "dropdown",
				"o": ["OK", "NG"],
				"by": "PIC"
			},
			{
				"k": "evidence_attachment",
				"l": "Evidence attachment",
				"t": "file",
				"by": "PIC",
				"src": "upload"
			},
			{
				"k": "remarks_for_ng",
				"l": "Remarks for NG",
				"t": "longText",
				"by": "PIC"
			},
			{
				"k": "observation",
				"l": "Observation",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "action_plan",
				"l": "Action plan",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "target_date_for_action_plan",
				"l": "Target date for action plan",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "revised_bcf_date_actual",
				"l": "Revised BCF date (actual)",
				"t": "date",
				"by": "PIC"
			}
		]
	},
	{
		id: "pp-15",
		name: "Colour parts check – Testing",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "applicable_parts",
				"l": "Applicable parts",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "colour_type",
				"l": "Colour type",
				"t": "dropdown",
				"o": ["Old", "New"],
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "applicable_colour_code",
				"l": "Applicable colour code",
				"t": "text",
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "testing_planned_count",
				"l": "Testing planned count",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "lab_request_raised_count",
				"l": "Lab request raised count",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "sample_submission",
				"l": "Sample submission",
				"t": "dropdown",
				"o": ["Submitted", "Not submitted"],
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "testing_status",
				"l": "Testing status",
				"t": "dropdown",
				"o": [
					"Under testing",
					"OK",
					"NG",
					"Reference",
					"Request rejected"
				],
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "retest_planned_request_count",
				"l": "Retest planned / request count",
				"t": "number",
				"by": "PIC"
			}
		]
	},
	{
		id: "pp-16",
		name: "Parts list with deviations & special parts list",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "deviation_list",
				"l": "Deviation list",
				"t": "longText",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "correction_timeline",
				"l": "Correction timeline",
				"t": "date",
				"by": "System",
				"src": "calculated",
				"vendor": true
			},
			{
				"k": "count_of_deviations",
				"l": "Count of deviations",
				"t": "number",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "e_doc_number",
				"l": "E-Doc number",
				"t": "text",
				"by": "PIC"
			},
			{
				"k": "deviation_status",
				"l": "Deviation status",
				"t": "dropdown",
				"o": [
					"Approved",
					"Pending",
					"Rejected"
				],
				"by": "System",
				"src": "edoc"
			},
			{
				"k": "special_part_applicability",
				"l": "Special part applicability",
				"t": "yesNo",
				"by": "Admin",
				"src": "mapping"
			},
			{
				"k": "applicable_activities_for_special_part",
				"l": "Applicable activities for special part",
				"t": "multiSelect",
				"o": [
					"Parts drawing confirmation in IBOM",
					"Spec meeting confirmation – OE & accessory parts",
					"SOR sharing and confirmation of SOR points",
					"Tier-2 compilation (Red and New assessment check)",
					"New Tier-2 assessment confirmation",
					"Newness confirmation – Mizenboshi status",
					"Newness confirmation – Process benchmarking status",
					"DMU data study status (ECR status)",
					"SES NR status (drawing study + ECR initiation)",
					"OT status",
					"Sheet metal part accuracy status",
					"Part inspection with deviation status",
					"MISP approval & uploading status",
					"Lab testing status",
					"BCF status (Body Checking Fixture)",
					"Colour parts check – Testing",
					"Colour parts check – Colour comparison",
					"Parts list with deviations & special parts list",
					"OTOP status",
					"PP Hinkai trial closure status – QAND & Production",
					"SOR adherence confirmation (Div Head deviation via E-Doc)",
					"Process audit status",
					"Process capability (critical parameters)",
					"Homologation marking confirmation",
					"Set part / semi-finished part status",
					"MISP revision status",
					"Spare kit part status",
					"OTOP status (ECN cases)",
					"Part inspection with deviation status (ECN cases)",
					"MPP Hinkai trial closure status – QAND & Production",
					"PPAP file approval status",
					"Homologation marking confirmation (camera inspection)",
					"List of limit samples for applicable parts",
					"IFM mail initiation and checklist completion",
					"Part updation in Regulatory App",
					"Part updation in SMIR system",
					"Part updation in CPM portal",
					"PPVT confirmation",
					"PPVT confirmation – Vendor PPVT details",
					"SOP Readiness Confirmation from Supplier"
				],
				"by": "Admin",
				"src": "mapping"
			},
			{
				"k": "target_date_for_tool_readiness",
				"l": "Target date for tool readiness",
				"t": "date",
				"by": "Vendor",
				"val": true
			}
		]
	},
	{
		id: "pp-17",
		name: "Newness confirmation – Process benchmarking status",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "newness_applicability",
				"l": "Newness Applicability",
				"t": "yesNo",
				"by": "PIC",
				"src": "mapping"
			},
			{
				"k": "newness_type",
				"l": "Newness type",
				"t": "dropdown",
				"o": [
					"New Tech. / New Design",
					"New Vendor",
					"Existing vendor New part category",
					"New Process",
					"New Plant",
					"New Material",
					"Localization",
					"Others"
				],
				"by": "System",
				"src": "sap"
			},
			{
				"k": "newness_remark",
				"l": "Newness Remark",
				"t": "longText",
				"by": "PIC"
			},
			{
				"k": "bechmarking_applicability",
				"l": "Bechmarking Applicability",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "total_count_of_observations",
				"l": "Total Count of observations",
				"t": "number",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "observation",
				"l": "Observation",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "observations",
				"l": "Observations",
				"t": "dropdown",
				"o": ["Agree", "Disagree"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "target_date_for_implementation_for_agreed_",
				"l": "Target Date for implementation for agreed items",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "implemented_not_implementd",
				"l": "Implemented/ Not Implementd",
				"t": "dropdown",
				"o": ["Implemented", "Not Implemented"],
				"by": "Vendor",
				"val": true
			}
		]
	},
	{
		id: "pp-18",
		name: "Colour parts check – Colour comparison",
		trial: "PP",
		milestone: "PP",
		scope: "Both",
		fields: [
			{
				"k": "colour_comparison_applicability",
				"l": "Colour Comparison Applicability",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "colour_comparison_completed",
				"l": "Colour comparison completed",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "status",
				"l": "Status",
				"t": "dropdown",
				"o": ["OK", "NG"],
				"by": "PIC"
			},
			{
				"k": "observation_ng",
				"l": "Observation (NG)",
				"t": "longText",
				"by": "PIC"
			},
			{
				"k": "action_plan",
				"l": "Action plan",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "target_date_correction_timeline",
				"l": "Target date (correction timeline)",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "closure_status",
				"l": "Closure status",
				"t": "dropdown",
				"o": ["Open", "Closed"],
				"by": "PIC"
			}
		]
	},
	{
		id: "mpp-1",
		name: "OTOP status",
		trial: "MPP",
		milestone: "MPP",
		scope: "Both",
		fields: [
			{
				"k": "otop_planned_start_date",
				"l": "OTOP Planned Start Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "otop_planned_end_date",
				"l": "OTOP Planned End Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "otop_actual_start_date",
				"l": "OTOP Actual Start Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "otop_actual_end_date",
				"l": "OTOP Actual End Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "otop_status",
				"l": "OTOP status",
				"t": "dropdown",
				"o": ["OTOP", "Non-OTOP"],
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "non_otop_breakup",
				"l": "Non OTOP Breakup",
				"t": "dropdown",
				"o": [
					"Tool Not Ready",
					"Process Not ready",
					"Tool & Process Not  Ready"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "due_to_ecn",
				"l": "Due to ECN",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "remarks",
				"l": "Remarks",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tool_process_not_ready_breakup",
				"l": "Tool & Process Not Ready Breakup",
				"t": "dropdown",
				"o": [
					"Process Maturation Delay",
					"Software Readiness",
					"Machine",
					"Facility Delay",
					"Source Selection Delay"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "due_to_ecn_2",
				"l": "Due to ECN",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "remarks_2",
				"l": "Remarks",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "actual_date_beyond_mrd",
				"l": "Actual date beyond MRD",
				"t": "flag",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "deviation_raised_pop_up",
				"l": "Deviation raised (pop-up)",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "e_doc_number",
				"l": "E-Doc number",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "deviation_approval_status",
				"l": "Deviation approval status",
				"t": "dropdown",
				"o": [
					"Approved",
					"Pending",
					"Rejected"
				],
				"by": "System",
				"src": "edoc"
			},
			{
				"k": "machine_installation_date",
				"l": "Machine Installation Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			}
		]
	},
	{
		id: "mpp-2",
		name: "PP Hinkai trial closure status – QAND & Production",
		trial: "MPP",
		milestone: "MPP",
		scope: "Both",
		fields: [
			{
				"k": "total_hinkai",
				"l": "Total Hinkai",
				"t": "number",
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "e_hinkai_count",
				"l": "E-Hinkai count",
				"t": "number",
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "p_hinkai_count",
				"l": "P-Hinkai count",
				"t": "number",
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "count_of_approved_pending",
				"l": "Count of approved / pending",
				"t": "number",
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "count_of_overdue",
				"l": "Count of overdue",
				"t": "number",
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "send_hinkai_defects_details_to_vendor",
				"l": "Send Hinkai (Defects details) to Vendor",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "hinkai_details",
				"l": "Hinkai Details",
				"t": "dropdown",
				"o": [
					"Prefilled as per bot data",
					"excel",
					"PIC should have flexibility to add",
					"delete details"
				],
				"by": "PIC"
			},
			{
				"k": "target_date_to_vendor_for_hinkai_reply",
				"l": "Target Date to Vendor (for Hinkai reply)",
				"t": "date",
				"by": "PIC"
			},
			{
				"k": "analysis_details",
				"l": "Analysis Details",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "attachment",
				"l": "Attachment",
				"t": "file",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "hinkai_assigned_to_vendor",
				"l": "Hinkai Assigned to Vendor",
				"t": "dropdown",
				"o": ["Replied by Vendor", "Pending for Reply by vendor"],
				"by": "System",
				"src": "calculated"
			}
		]
	},
	{
		id: "mpp-3",
		name: "SOR adherence confirmation (Div Head deviation via E-Doc)",
		trial: "MPP",
		milestone: "MPP",
		scope: "Both",
		fields: [
			{
				"k": "applicable_sor_points",
				"l": "Applicable SOR points",
				"t": "number",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "agree",
				"l": "Agree",
				"t": "number",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "disagreed",
				"l": "Disagreed",
				"t": "number",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "total_implemented",
				"l": "Total Implemented",
				"t": "number",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "agreed_implemented_count_a",
				"l": "Agreed Implemented count (A)",
				"t": "number",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "disagreed_implemented_count_b",
				"l": "Disagreed Implemented count (B)",
				"t": "number",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "implemented_break_up",
				"l": "Implemented break-up",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "under_progress_count",
				"l": "Under progress count",
				"t": "number",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "target_date_under_progress",
				"l": "Target date (under progress)",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "not_implemented_count",
				"l": "Not implemented count",
				"t": "number",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "points_no_longer_adhered_sor_category_sor_",
				"l": "Points no longer adhered – SOR category / SOR point",
				"t": "text",
				"by": "Vendor",
				"val": true
			}
		]
	},
	{
		id: "mpp-4",
		name: "Lab testing status (MPP)",
		trial: "MPP",
		milestone: "MPP",
		scope: "Both",
		fields: [
			{
				"k": "applicability",
				"l": "Applicability",
				"t": "yesNo",
				"by": "PIC",
				"src": "mapping"
			},
			{
				"k": "applicable_count",
				"l": "Applicable count",
				"t": "number",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "testing_planned_count",
				"l": "Testing planned count",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "lab_request_raised_count",
				"l": "Lab request raised count",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "sample_submission",
				"l": "Sample submission",
				"t": "dropdown",
				"o": ["Submitted", "Not submitted"],
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "testing_status",
				"l": "Testing status",
				"t": "dropdown",
				"o": [
					"Under testing",
					"OK",
					"NG",
					"Reference",
					"Request rejected"
				],
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "retest_planned_count",
				"l": "Retest planned count",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "retest_lab_request_raised_count",
				"l": "Retest lab request raised count",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "retest_sample_submission_status",
				"l": "Retest sample submission / status",
				"t": "dropdown",
				"o": [
					"Submitted",
					"Not submitted",
					"Under testing",
					"OK",
					"NG",
					"Reference",
					"Request rejected"
				],
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "deviation_raised_pop_up",
				"l": "Deviation raised (pop-up)",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "e_doc_number",
				"l": "E-Doc number",
				"t": "text",
				"by": "PIC"
			},
			{
				"k": "deviation_approval_status",
				"l": "Deviation approval status",
				"t": "dropdown",
				"o": [
					"Approved",
					"Pending",
					"Rejected"
				],
				"by": "System",
				"src": "edoc"
			},
			{
				"k": "deviation_raised_pop_up_2",
				"l": "Deviation raised (pop-up)",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "e_doc_number_2",
				"l": "E-Doc number",
				"t": "text",
				"by": "PIC"
			},
			{
				"k": "deviation_approval_status_approved_pending",
				"l": "Deviation approval status (Approved / Pending / Rejected)",
				"t": "dropdown",
				"o": [
					"Approved",
					"Pending",
					"Rejected"
				],
				"by": "System",
				"src": "edoc"
			}
		]
	},
	{
		id: "mpp-5",
		name: "Process audit status",
		trial: "MPP",
		milestone: "MPP",
		scope: "Both",
		fields: [
			{
				"k": "applicability_part_wise",
				"l": "Applicability (part-wise)",
				"t": "yesNo",
				"by": "PIC",
				"src": "mapping"
			},
			{
				"k": "audit_planned_date",
				"l": "Audit planned date",
				"t": "date",
				"by": "System",
				"src": "enovia",
				"vendor": true
			},
			{
				"k": "audit_actual_date",
				"l": "Audit actual date",
				"t": "date",
				"by": "System",
				"src": "enovia",
				"vendor": true
			},
			{
				"k": "audit_completed_pending",
				"l": "Audit completed / pending",
				"t": "dropdown",
				"o": ["Completed", "Pending"],
				"by": "System",
				"src": "enovia"
			},
			{
				"k": "audit_status",
				"l": "Audit status",
				"t": "dropdown",
				"o": ["OK", "NG"],
				"by": "System",
				"src": "enovia"
			},
			{
				"k": "ng_observation",
				"l": "NG observation",
				"t": "longText",
				"by": "PIC"
			},
			{
				"k": "action_plan",
				"l": "Action plan",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "target_date",
				"l": "Target date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "delay_reason",
				"l": "Delay reason",
				"t": "longText",
				"by": "Vendor",
				"val": true
			}
		]
	},
	{
		id: "mpp-6",
		name: "Process capability (critical parameters)",
		trial: "MPP",
		milestone: "MPP",
		scope: "Both",
		fields: [
			{
				"k": "applicability",
				"l": "Applicability",
				"t": "yesNo",
				"by": "PIC",
				"src": "mapping"
			},
			{
				"k": "total_critical_parameters",
				"l": "Total critical parameters",
				"t": "number",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "count_below_1_33",
				"l": "Count below 1.33",
				"t": "number",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "if_count_below_1_33_remark",
				"l": "If Count Below 1.33, Remark",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "parameters_below_1_33",
				"l": "Parameters below 1.33",
				"t": "table",
				"by": "PIC",
				"cols": [
					{
						"key": "parameter_details",
						"label": "Parameter Details",
						"type": "text"
					},
					{
						"key": "concern_details",
						"label": "Concern Details",
						"type": "text"
					},
					{
						"key": "actual_value",
						"label": "Actual Value",
						"type": "number"
					}
				]
			},
			{
				"k": "100_inspection_done_pop_up_if_1_33",
				"l": "100% inspection done (pop-up if < 1.33)",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "count_1_33_1_67",
				"l": "Count 1.33 – 1.67",
				"t": "number",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "count_above_1_67",
				"l": "Count above 1.67",
				"t": "number",
				"by": "Vendor",
				"val": true
			}
		]
	},
	{
		id: "mpp-7",
		name: "Homologation marking confirmation",
		trial: "MPP",
		milestone: "MPP",
		scope: "Both",
		fields: [
			{
				"k": "homologation_applicable",
				"l": "Homologation applicable",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "regulatory_marking_applicable",
				"l": "Regulatory marking applicable",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "camera_available",
				"l": "Camera available",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "camera_already_considered",
				"l": "Camera already considered",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "target_date",
				"l": "Target date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "remarks",
				"l": "Remarks",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "camera_type",
				"l": "Camera type",
				"t": "dropdown",
				"o": ["OCR", "Image"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "camera_implemented",
				"l": "Camera implemented",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "verification_completed",
				"l": "Verification completed",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "reason_for_delay",
				"l": "Reason for delay",
				"t": "dropdown",
				"o": [
					"SC approval pending",
					"SC approved, vendor implementation pending",
					"all approvals in, delay by vendor"
				],
				"by": "PIC",
				"src": "dropdown"
			}
		]
	},
	{
		id: "mpp-8",
		name: "Set part / semi-finished part status",
		trial: "MPP",
		milestone: "MPP",
		scope: "Both",
		fields: [
			{
				"k": "set_part_applicable_is_it_a_set_part",
				"l": "Set part applicable (Is it a Set Part?)",
				"t": "yesNo",
				"by": "PIC",
				"src": "mapping"
			},
			{
				"k": "set_part_sub_parts_mapping",
				"l": "Set part – sub parts mapping",
				"t": "text",
				"by": "PIC",
				"src": "mapping"
			},
			{
				"k": "f_drawing_available",
				"l": "F drawing available",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "coverage_of_f_drawing_instruction_in_misp",
				"l": "Coverage of F drawing instruction in MISP",
				"t": "yesNo",
				"by": "PIC"
			}
		]
	},
	{
		id: "mpp-9",
		name: "MISP revision status",
		trial: "MPP",
		milestone: "MPP",
		scope: "Both",
		fields: [
			{
				"k": "misp_revision",
				"l": "MISP revision",
				"t": "dropdown",
				"o": ["Required", "Not required"],
				"by": "PIC"
			},
			{
				"k": "reason",
				"l": "Reason",
				"t": "dropdown",
				"o": [
					"ECN",
					"Learning",
					"Both",
					"Others"
				],
				"by": "PIC",
				"src": "dropdown"
			},
			{
				"k": "revision",
				"l": "Revision",
				"t": "dropdown",
				"o": ["Done", "Not done"],
				"by": "PIC"
			}
		]
	},
	{
		id: "mpp-10",
		name: "Spare kit part status",
		trial: "MPP",
		milestone: "MPP",
		scope: "Both",
		fields: [
			{
				"k": "applicable_spare_kit_parts",
				"l": "Applicable spare kit parts",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "misp_approval_as_per_drawing",
				"l": "MISP approval as per drawing",
				"t": "dropdown",
				"o": ["Done", "Pending"],
				"by": "PIC"
			},
			{
				"k": "process_audit_as_per_spare_kit_check_sheet",
				"l": "Process audit as per spare kit check sheet",
				"t": "dropdown",
				"o": ["Done", "Pending"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "audit_status_as_per_check_sheet",
				"l": "Audit status as per check sheet",
				"t": "dropdown",
				"o": ["OK", "NG"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "observation",
				"l": "Observation",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "action_plan",
				"l": "Action plan",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "target_date",
				"l": "Target date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "beyond_mrd",
				"l": "Beyond MRD",
				"t": "flag",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "deviation_raised_pop_up",
				"l": "Deviation raised (pop-up)",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "e_doc_number",
				"l": "E-Doc number",
				"t": "text",
				"by": "PIC"
			},
			{
				"k": "deviation_approval_status",
				"l": "Deviation approval status",
				"t": "dropdown",
				"o": [
					"Approved",
					"Pending",
					"Rejected"
				],
				"by": "System",
				"src": "edoc"
			}
		]
	},
	{
		id: "mpp-11",
		name: "Parts list with deviations & special parts list (MPP)",
		trial: "MPP",
		milestone: "MPP",
		scope: "Both",
		fields: [
			{
				"k": "deviation_list",
				"l": "Deviation list",
				"t": "longText",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "correction_timeline",
				"l": "Correction timeline",
				"t": "date",
				"by": "System",
				"src": "calculated",
				"vendor": true
			},
			{
				"k": "count_of_deviations",
				"l": "Count of deviations",
				"t": "number",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "e_doc_number",
				"l": "E-Doc number",
				"t": "text",
				"by": "PIC"
			},
			{
				"k": "deviation_status",
				"l": "Deviation status",
				"t": "dropdown",
				"o": [
					"Approved",
					"Pending",
					"Rejected"
				],
				"by": "System",
				"src": "edoc"
			},
			{
				"k": "special_part_applicability",
				"l": "Special part applicability",
				"t": "yesNo",
				"by": "Admin",
				"src": "mapping"
			},
			{
				"k": "applicable_activities_for_special_part",
				"l": "Applicable activities for special part",
				"t": "multiSelect",
				"o": [
					"Parts drawing confirmation in IBOM",
					"Spec meeting confirmation – OE & accessory parts",
					"SOR sharing and confirmation of SOR points",
					"Tier-2 compilation (Red and New assessment check)",
					"New Tier-2 assessment confirmation",
					"Newness confirmation – Mizenboshi status",
					"Newness confirmation – Process benchmarking status",
					"DMU data study status (ECR status)",
					"SES NR status (drawing study + ECR initiation)",
					"OT status",
					"Sheet metal part accuracy status",
					"Part inspection with deviation status",
					"MISP approval & uploading status",
					"Lab testing status",
					"BCF status (Body Checking Fixture)",
					"Colour parts check – Testing",
					"Colour parts check – Colour comparison",
					"Parts list with deviations & special parts list",
					"OTOP status",
					"PP Hinkai trial closure status – QAND & Production",
					"SOR adherence confirmation (Div Head deviation via E-Doc)",
					"Process audit status",
					"Process capability (critical parameters)",
					"Homologation marking confirmation",
					"Set part / semi-finished part status",
					"MISP revision status",
					"Spare kit part status",
					"OTOP status (ECN cases)",
					"Part inspection with deviation status (ECN cases)",
					"MPP Hinkai trial closure status – QAND & Production",
					"PPAP file approval status",
					"Homologation marking confirmation (camera inspection)",
					"List of limit samples for applicable parts",
					"IFM mail initiation and checklist completion",
					"Part updation in Regulatory App",
					"Part updation in SMIR system",
					"Part updation in CPM portal",
					"PPVT confirmation",
					"PPVT confirmation – Vendor PPVT details",
					"SOP Readiness Confirmation from Supplier"
				],
				"by": "Admin",
				"src": "mapping"
			},
			{
				"k": "target_date_for_tool_readiness",
				"l": "Target date for tool readiness",
				"t": "date",
				"by": "Vendor",
				"val": true
			}
		]
	},
	{
		id: "sop-1",
		name: "OTOP status (ECN cases)",
		trial: "SOP",
		milestone: "SOP",
		scope: "ECN",
		fields: [
			{
				"k": "ecn_applicable",
				"l": "ECN applicable",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "otop_target_date",
				"l": "OTOP target date",
				"t": "date",
				"by": "System",
				"src": "calculated",
				"vendor": true
			},
			{
				"k": "actual_otop_date",
				"l": "Actual OTOP date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "otop_status",
				"l": "OTOP status",
				"t": "dropdown",
				"o": ["OTOP", "Non-OTOP"],
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "otop_delay_cases",
				"l": "OTOP delay cases",
				"t": "number",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "delay_reason",
				"l": "Delay reason",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "actual_date_beyond_mrd",
				"l": "Actual date beyond MRD",
				"t": "flag",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "deviation_raised_pop_up",
				"l": "Deviation raised (pop-up)",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "e_doc_number",
				"l": "E-Doc number",
				"t": "text",
				"by": "PIC"
			},
			{
				"k": "deviation_approval_status",
				"l": "Deviation approval status",
				"t": "dropdown",
				"o": [
					"Approved",
					"Pending",
					"Rejected"
				],
				"by": "System",
				"src": "edoc"
			}
		]
	},
	{
		id: "sop-2",
		name: "Sheet metal part accuracy status (SOP)",
		trial: "SOP",
		milestone: "SOP",
		scope: "Both",
		fields: [
			{
				"k": "applicable_parts",
				"l": "Applicable parts",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "applicable_parts_count",
				"l": "Applicable parts count",
				"t": "number",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "inspection_completed",
				"l": "Inspection completed",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "accuracy_target",
				"l": "Accuracy target",
				"t": "number",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "accuracy_achieved_not_achieved",
				"l": "Accuracy achieved / not achieved",
				"t": "percent",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "not_achieved_reason",
				"l": "Not-achieved reason",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "evidence_attachment",
				"l": "Evidence attachment",
				"t": "file",
				"by": "Vendor",
				"src": "upload",
				"val": true
			},
			{
				"k": "target_date_for_achieving_accuracy",
				"l": "Target date for achieving accuracy",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "action_plan",
				"l": "Action plan",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "action_result",
				"l": "Action result",
				"t": "dropdown",
				"o": [
					"OK",
					"NG",
					"Deviation"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "e_doc_number",
				"l": "E-Doc number",
				"t": "text",
				"by": "PIC"
			},
			{
				"k": "deviation_closure_status",
				"l": "Deviation / closure status",
				"t": "dropdown",
				"o": [
					"Accept",
					"Pending",
					"Reject",
					"Open",
					"Closed"
				],
				"by": "System",
				"src": "edoc"
			}
		]
	},
	{
		id: "sop-3",
		name: "Part inspection with deviation status (ECN cases)",
		trial: "SOP",
		milestone: "SOP",
		scope: "ECN",
		fields: [
			{
				"k": "inspection_target_date",
				"l": "Inspection target date",
				"t": "date",
				"by": "System",
				"src": "calculated",
				"vendor": true
			},
			{
				"k": "inspection_actual_date",
				"l": "Inspection Actual date",
				"t": "date",
				"by": "System",
				"src": "calculated",
				"vendor": true
			},
			{
				"k": "inspection_completed",
				"l": "Inspection completed",
				"t": "yesNo",
				"by": "System",
				"src": "sap"
			},
			{
				"k": "evidence_attachment",
				"l": "Evidence attachment",
				"t": "yesNo",
				"by": "System",
				"src": "sap"
			},
			{
				"k": "inspection_status",
				"l": "Inspection status",
				"t": "dropdown",
				"o": ["OK", "NG"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "delay_reason",
				"l": "Delay reason",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ng_dropdown",
				"l": "NG Dropdown",
				"t": "multiSelect",
				"o": [
					"Appearance",
					"Dimension",
					"Material",
					"Performance",
					"Regulation"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ng_observation",
				"l": "NG observation",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "correction_timeline",
				"l": "Correction timeline",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "msil_inspection_completed",
				"l": "MSIL inspection completed",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "msil_observation",
				"l": "MSIL observation",
				"t": "dropdown",
				"o": ["OK", "NG"],
				"by": "PIC"
			},
			{
				"k": "correction_beyond_mrd",
				"l": "Correction beyond MRD",
				"t": "flag",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "deviation_raised_pop_up",
				"l": "Deviation raised (pop-up)",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "e_doc_number",
				"l": "E-Doc number",
				"t": "text",
				"by": "PIC"
			},
			{
				"k": "deviation_approval_status",
				"l": "Deviation approval status",
				"t": "dropdown",
				"o": [
					"Approved",
					"Rejected",
					"Pending",
					"In progress"
				],
				"by": "System",
				"src": "edoc"
			}
		]
	},
	{
		id: "sop-4",
		name: "MISP revision status (SOP)",
		trial: "SOP",
		milestone: "SOP",
		scope: "Both",
		fields: [
			{
				"k": "misp_revision",
				"l": "MISP revision",
				"t": "dropdown",
				"o": ["Required", "Not required"],
				"by": "PIC"
			},
			{
				"k": "reason",
				"l": "Reason",
				"t": "dropdown",
				"o": [
					"ECN",
					"Learning",
					"Both"
				],
				"by": "PIC",
				"src": "dropdown"
			},
			{
				"k": "revision",
				"l": "Revision",
				"t": "dropdown",
				"o": ["Done", "Not done"],
				"by": "PIC"
			}
		]
	},
	{
		id: "sop-5",
		name: "MPP Hinkai trial closure status – QAND & Production",
		trial: "SOP",
		milestone: "SOP",
		scope: "Both",
		fields: [
			{
				"k": "total_hinkai",
				"l": "Total Hinkai",
				"t": "number",
				"by": "PIC",
				"src": "mapping"
			},
			{
				"k": "e_hinkai_count",
				"l": "E-Hinkai count",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "p_hinkai_count",
				"l": "P-Hinkai count",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "hinkai_status",
				"l": "Hinkai status",
				"t": "dropdown",
				"o": [
					"Raised",
					"Answered",
					"Pending"
				],
				"by": "PIC"
			},
			{
				"k": "count_of_raised_answered_pending",
				"l": "Count of raised / answered / pending",
				"t": "number",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "count_of_overdue",
				"l": "Count of overdue",
				"t": "number",
				"by": "System",
				"src": "calculated"
			}
		]
	},
	{
		id: "sop-6",
		name: "BCF status (Body Checking Fixture) (SOP)",
		trial: "SOP",
		milestone: "SOP",
		scope: "Both",
		fields: [
			{
				"k": "planned_target_date",
				"l": "Planned / target date",
				"t": "date",
				"by": "System",
				"src": "calculated",
				"vendor": true
			},
			{
				"k": "applicable_parts",
				"l": "Applicable parts",
				"t": "yesNo",
				"by": "PIC",
				"src": "mapping"
			},
			{
				"k": "bcf_completed",
				"l": "BCF completed",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "delay_reason",
				"l": "Delay reason",
				"t": "longText",
				"by": "PIC"
			},
			{
				"k": "bcf_status",
				"l": "BCF status",
				"t": "dropdown",
				"o": ["OK", "NG"],
				"by": "PIC"
			},
			{
				"k": "evidence_attachment",
				"l": "Evidence attachment",
				"t": "file",
				"by": "PIC",
				"src": "upload"
			},
			{
				"k": "remarks_for_ng",
				"l": "Remarks for NG",
				"t": "longText",
				"by": "PIC"
			},
			{
				"k": "observation",
				"l": "Observation",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "action_plan",
				"l": "Action plan",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "target_date_for_action_plan",
				"l": "Target date for action plan",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "revised_bcf_date_actual",
				"l": "Revised BCF date (actual)",
				"t": "date",
				"by": "PIC"
			}
		]
	},
	{
		id: "sop-7",
		name: "PPAP file approval status",
		trial: "SOP",
		milestone: "SOP",
		scope: "Both",
		fields: [
			{
				"k": "ppap_status",
				"l": "PPAP status",
				"t": "dropdown",
				"o": ["Approved", "Pending"],
				"by": "System",
				"src": "sap"
			},
			{
				"k": "pending_at",
				"l": "Pending at",
				"t": "dropdown",
				"o": [
					"PIC",
					"SIC",
					"DPM",
					"DDVM",
					"DVM",
					"DVM-SMC"
				],
				"by": "System",
				"src": "sap"
			},
			{
				"k": "target_date",
				"l": "Target date",
				"t": "date",
				"by": "System",
				"src": "calculated",
				"vendor": true
			},
			{
				"k": "ppap_applicability",
				"l": "PPAP applicability",
				"t": "yesNo",
				"by": "System",
				"src": "calculated"
			}
		]
	},
	{
		id: "sop-8",
		name: "Lab testing status (SOP)",
		trial: "SOP",
		milestone: "SOP",
		scope: "Both",
		fields: [
			{
				"k": "applicability",
				"l": "Applicability",
				"t": "yesNo",
				"by": "PIC",
				"src": "mapping"
			},
			{
				"k": "applicable_count",
				"l": "Applicable count",
				"t": "number",
				"by": "System",
				"src": "calculated"
			},
			{
				"k": "testing_planned_count",
				"l": "Testing planned count",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "lab_request_raised_count",
				"l": "Lab request raised count",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "sample_submission",
				"l": "Sample submission",
				"t": "dropdown",
				"o": ["Submitted", "Not submitted"],
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "testing_status",
				"l": "Testing status",
				"t": "dropdown",
				"o": [
					"Under testing",
					"OK",
					"NG",
					"Reference",
					"Request rejected"
				],
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "retest_planned_count",
				"l": "Retest planned count",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "retest_lab_request_raised_count",
				"l": "Retest lab request raised count",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "retest_sample_submission_status",
				"l": "Retest sample submission / status",
				"t": "dropdown",
				"o": [
					"Submitted",
					"Not submitted",
					"Under testing",
					"OK",
					"NG",
					"Reference",
					"Request rejected"
				],
				"by": "System",
				"src": "mapping"
			}
		]
	},
	{
		id: "sop-9",
		name: "Homologation marking confirmation (camera inspection)",
		trial: "SOP",
		milestone: "SOP",
		scope: "Both",
		fields: [
			{
				"k": "homologation_applicable",
				"l": "Homologation applicable",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "regulatory_marking_applicable",
				"l": "Regulatory marking applicable",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "camera_available",
				"l": "Camera available",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "camera_already_considered",
				"l": "Camera already considered",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "target_date_remarks",
				"l": "Target date + remarks",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "camera_type",
				"l": "Camera type",
				"t": "dropdown",
				"o": ["OCR", "Image"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "camera_implemented",
				"l": "Camera implemented",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "deviation_raised_pop_up",
				"l": "Deviation raised (pop-up)",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "e_doc_number",
				"l": "E-Doc number",
				"t": "text",
				"by": "PIC"
			},
			{
				"k": "e_doc_approval_status",
				"l": "E-Doc approval status",
				"t": "dropdown",
				"o": [
					"Approved",
					"Under approval",
					"Rejected"
				],
				"by": "System",
				"src": "edoc"
			},
			{
				"k": "verification_completed",
				"l": "Verification completed",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "reason_for_delay",
				"l": "Reason for delay",
				"t": "dropdown",
				"o": [
					"SC approval pending",
					"SC approved, vendor implementation pending",
					"all approvals in, delay by vendor"
				],
				"by": "PIC",
				"src": "dropdown"
			}
		]
	},
	{
		id: "sop-10",
		name: "List of limit samples for applicable parts",
		trial: "SOP",
		milestone: "SOP",
		scope: "Both",
		fields: [
			{
				"k": "applicable_parts",
				"l": "Applicable parts",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "reason_for_limit_sample_applicability",
				"l": "Reason for Limit Sample Applicability",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "initial_target_date_start_finish",
				"l": "Initial target date – start / finish",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "limit_sample_status",
				"l": "Limit sample status",
				"t": "dropdown",
				"o": ["Approved", "Not approved"],
				"by": "PIC"
			},
			{
				"k": "not_approved_reason",
				"l": "Not-approved reason",
				"t": "dropdown",
				"o": [
					"Delay in preparation",
					"Under preparation",
					"Under correction"
				],
				"by": "PIC",
				"src": "dropdown"
			},
			{
				"k": "revised_target_date",
				"l": "Revised target date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "action_plan",
				"l": "Action plan",
				"t": "longText",
				"by": "Vendor",
				"val": true
			}
		]
	},
	{
		id: "sop-11",
		name: "IFM mail initiation and checklist completion",
		trial: "SOP",
		milestone: "SOP",
		scope: "Both",
		fields: [
			{
				"k": "ifm_category",
				"l": "IFM category",
				"t": "dropdown",
				"o": [
					"A",
					"B",
					"C",
					"D"
				],
				"by": "PIC"
			},
			{
				"k": "mail_status",
				"l": "Mail status",
				"t": "dropdown",
				"o": ["Mail drafted", "Mail sent from DVM-san desk"],
				"by": "PIC",
				"src": "dropdown"
			},
			{
				"k": "ifm_check_sheet_status",
				"l": "IFM check sheet status",
				"t": "dropdown",
				"o": ["Submitted by vendor", "Approved by MSIL"],
				"by": "System",
				"src": "sap"
			},
			{
				"k": "ifm_readiness_date",
				"l": "IFM readiness Date",
				"t": "date",
				"by": "PIC"
			},
			{
				"k": "ifm_readiness",
				"l": "IFM readiness",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "if_n_readiness_remark",
				"l": "If N, readiness remark",
				"t": "longText",
				"by": "Vendor",
				"val": true
			}
		]
	},
	{
		id: "sop-12",
		name: "Part updation in Regulatory App",
		trial: "SOP",
		milestone: "SOP",
		scope: "Both",
		fields: [{
			"k": "applicability",
			"l": "Applicability",
			"t": "yesNo",
			"by": "System",
			"src": "mapping"
		}, {
			"k": "uploaded_in_regulatory_app",
			"l": "Uploaded in Regulatory App",
			"t": "yesNo",
			"by": "System",
			"src": "regapp"
		}]
	},
	{
		id: "sop-13",
		name: "Part updation in SMIR system",
		trial: "SOP",
		milestone: "SOP",
		scope: "Both",
		fields: [
			{
				"k": "applicability_a_ar_a_ar_f",
				"l": "Applicability – A / AR / A/AR / F",
				"t": "yesNo",
				"by": "System",
				"src": "sap"
			},
			{
				"k": "applicability_g_selected_parts",
				"l": "Applicability – G (selected parts)",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "uploaded_in_sap_smir",
				"l": "Uploaded in SAP SMIR",
				"t": "yesNo",
				"by": "System",
				"src": "sap"
			}
		]
	},
	{
		id: "sop-14",
		name: "Part updation in CPM portal",
		trial: "SOP",
		milestone: "SOP",
		scope: "Both",
		fields: [
			{
				"k": "applicability",
				"l": "Applicability",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "part_category",
				"l": "Part Category",
				"t": "dropdown",
				"o": [
					"A",
					"AR",
					"A/AR",
					"B",
					"G",
					"F"
				],
				"by": "System",
				"src": "sap"
			},
			{
				"k": "attributes",
				"l": "Attributes",
				"t": "number",
				"by": "PIC"
			},
			{
				"k": "variables",
				"l": "Variables",
				"t": "number",
				"by": "PIC"
			}
		]
	},
	{
		id: "sop-15",
		name: "PPVT confirmation",
		trial: "SOP",
		milestone: "SOP",
		scope: "Both",
		fields: [
			{
				"k": "ppvt_msil_scope",
				"l": "PPVT MSIL Scope",
				"t": "yesNo",
				"by": "PIC"
			},
			{
				"k": "ppvt_msil_scope_volume",
				"l": "PPVT MSIL Scope Volume",
				"t": "number",
				"by": "System",
				"src": "sap"
			},
			{
				"k": "ppvt_msil_scope_status",
				"l": "PPVT MSIL Scope Status",
				"t": "dropdown",
				"o": ["OK", "NG"],
				"by": "System",
				"src": "sap"
			},
			{
				"k": "ppvt_msil_scope_planned_date_actual_date",
				"l": "PPVT MSIL Scope Planned Date Actual Date",
				"t": "text",
				"by": "System",
				"src": "sap"
			},
			{
				"k": "ppvt_vendor_scope",
				"l": "PPVT Vendor Scope",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ppvt_ng_reason",
				"l": "PPVT NG Reason",
				"t": "longText",
				"by": "Vendor",
				"val": true
			}
		]
	},
	{
		id: "sop-16",
		name: "PPVT confirmation – Vendor PPVT details",
		trial: "SOP",
		milestone: "SOP",
		scope: "Both",
		fields: [
			{
				"k": "sc",
				"l": "SC",
				"t": "text",
				"by": "PIC"
			},
			{
				"k": "pic",
				"l": "PIC",
				"t": "text",
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "part_no",
				"l": "Part No",
				"t": "text",
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "part_name",
				"l": "PART NAME",
				"t": "text",
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "vendor",
				"l": "VENDOR",
				"t": "text",
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "ppvt_volume",
				"l": "PPVT Volume",
				"t": "number",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ppvt_status_target_date",
				"l": "PPVT Status – Target Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ppvt_ok_ng_details",
				"l": "PPVT OK / NG Details",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "if_ng_quality_or_capacity_ng",
				"l": "If NG – Quality or Capacity NG",
				"t": "dropdown",
				"o": [
					"Quality NG",
					"Capacity NG",
					"Both"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "capacity_ng_issue",
				"l": "Capacity NG Issue",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "capacity_observed_actual_volume_16_hrs_at_",
				"l": "Capacity Observed (Actual Volume/16 Hrs at 80% efficiency)",
				"t": "percent",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "shortage_day",
				"l": "Shortage/Day",
				"t": "number",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "capacity_ng_action_plan",
				"l": "Capacity NG Action Plan",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "capacity_ng_target_dates",
				"l": "Capacity NG Target Dates",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "quality_ng_issue",
				"l": "Quality NG Issue",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "quality_ng_action_plan",
				"l": "Quality NG Action Plan",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "rejection",
				"l": "Rejection %",
				"t": "percent",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "quality_ng_target_dates",
				"l": "Quality NG Target Dates",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "re_ppvt_countermeasure_verification_ok_as_",
				"l": "Re-PPVT / Countermeasure Verification / OK As It Is – Requirement",
				"t": "dropdown",
				"o": [
					"Re-PPVT",
					"Countermeasure Verification",
					"OK As It Is"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "re_ppvt_countermeasure_verification_curren",
				"l": "Re-PPVT / Countermeasure Verification – Current Status",
				"t": "dropdown",
				"o": ["Status", "description"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "target_date_if_pending",
				"l": "Target Date if Pending",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "current_status_for_ppvt_ng_case",
				"l": "Current Status for PPVT NG Case",
				"t": "dropdown",
				"o": ["Open", "Closed"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "capacity_ng_countermeasure_category",
				"l": "Capacity NG Countermeasure Category",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "implementation_date_for_capacity_ng_counte",
				"l": "Implementation Date for Capacity NG Countermeasure",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "quality_ng_concern_category",
				"l": "Quality NG Concern Category",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "broad_quality_countermeasure_category",
				"l": "Broad Quality Countermeasure Category",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "implementation_date_for_quality_ng_counter",
				"l": "Implementation Date for Quality NG Countermeasure",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ppvt_ng_category",
				"l": "PPVT NG Category",
				"t": "dropdown",
				"o": [
					"Red",
					"Yellow",
					"Green"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "final_date_for_closure",
				"l": "Final Date for Closure",
				"t": "date",
				"by": "Vendor",
				"val": true
			}
		]
	},
	{
		id: "sop-17",
		name: "SOP Readiness Confirmation from Supplier",
		trial: "SOP",
		milestone: "SOP",
		scope: "Both",
		fields: [
			{
				"k": "part_category",
				"l": "Part category",
				"t": "dropdown",
				"o": [
					"A",
					"AR",
					"A/AR",
					"B",
					"G",
					"F"
				],
				"by": "System",
				"src": "sap"
			},
			{
				"k": "mail_status",
				"l": "Mail status",
				"t": "dropdown",
				"o": [
					"Mail sent",
					"Pending",
					"Reply received"
				],
				"by": "PIC",
				"src": "dropdown"
			},
			{
				"k": "ppvt",
				"l": "PPVT",
				"t": "dropdown",
				"o": ["Closed", "Pending"],
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "ppvt_target_date",
				"l": "PPVT (Target Date)",
				"t": "date",
				"by": "System",
				"src": "mapping",
				"vendor": true
			},
			{
				"k": "ppvt_remark",
				"l": "PPVT (Remark)",
				"t": "longText",
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "supplier_details_date",
				"l": "Supplier Details – Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "supplier_details_vendor_name",
				"l": "Supplier Details – Vendor Name",
				"t": "longText",
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "supplier_details_vendor_code",
				"l": "Supplier Details – Vendor Code",
				"t": "longText",
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "supplier_details_model",
				"l": "Supplier Details – Model",
				"t": "longText",
				"by": "System",
				"src": "mapping"
			},
			{
				"k": "supplier_details_no_of_parts_supplied_by_v",
				"l": "Supplier Details – No. of parts supplied by vendor",
				"t": "number",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "supplier_details_part_family",
				"l": "Supplier Details – Part Family",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "supplier_details_sop",
				"l": "Supplier Details – SOP",
				"t": "date",
				"by": "System",
				"src": "mapping",
				"vendor": true
			},
			{
				"k": "tool_readiness_parts_with_permanent_tool",
				"l": "Tool Readiness – Parts with Permanent Tool",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tool_readiness_parts_with_temporary_tool_o",
				"l": "Tool Readiness – Parts with Temporary Tool or Tool Under Modification",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tool_readiness_tool_readiness_remarks_with",
				"l": "Tool Readiness – Tool Readiness Remarks with Target Date",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "line_readiness_operating_standards_wis_dis",
				"l": "Line Readiness – Operating Standards/WIS display on line",
				"t": "dropdown",
				"o": ["Completed", "Pending"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "line_readiness_trained_manpower_availabili",
				"l": "Line Readiness – Trained manpower availability including supervisors",
				"t": "dropdown",
				"o": ["Completed", "Pending"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "line_readiness_production_equipment_and_eo",
				"l": "Line Readiness – Production equipment and EOL installation (if applicable)",
				"t": "dropdown",
				"o": [
					"Completed",
					"Pending",
					"N",
					"A"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "line_readiness_planned_poka_yoke_installat",
				"l": "Line Readiness – Planned Poka-yoke installation",
				"t": "dropdown",
				"o": [
					"Completed",
					"Pending",
					"N",
					"A"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "line_readiness_poka_yoke_bypass_prevention",
				"l": "Line Readiness – Poka-yoke bypass prevention",
				"t": "dropdown",
				"o": ["Confirmed", "Not confirmed"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "line_readiness_pfmea_past_defect_and_antic",
				"l": "Line Readiness – PFMEA, past defect and anticipated defect countermeasure action completion",
				"t": "dropdown",
				"o": ["Completed", "Pending"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "line_readiness_ok_ng_master_samples_limit_",
				"l": "Line Readiness – OK & NG master samples/limit samples readiness",
				"t": "dropdown",
				"o": ["Completed", "Pending"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "line_readiness_checking_fixtures_readiness",
				"l": "Line Readiness – Checking fixtures readiness",
				"t": "dropdown",
				"o": ["Completed", "Pending"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "line_readiness_adequate_mix_up_controls_av",
				"l": "Line Readiness – Adequate mix-up controls available",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "line_readiness_line_readiness_pending_reas",
				"l": "Line Readiness – Line Readiness Pending Reason/Details",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "line_readiness_line_readiness_remarks_with",
				"l": "Line Readiness – Line Readiness Remarks with Target Date",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "line_readiness_line_readiness_remarks__2",
				"l": "Line Readiness – Line Readiness Remarks with Target Date (Target date)",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "manpower_availability_of_manpower_in_numbe",
				"l": "Manpower – Availability of Manpower (in numbers)",
				"t": "number",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "manpower_training_status",
				"l": "Manpower – Training Status",
				"t": "dropdown",
				"o": ["Completed", "Pending"],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "manpower_manpower_remarks_with_target_date",
				"l": "Manpower – Manpower Remarks with Target Date",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "manpower_manpower_remarks_with_target__2",
				"l": "Manpower – Manpower Remarks with Target Date (Target date)",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tier_2_preparedness_parts_confirmation_as_",
				"l": "Tier-2 Preparedness – Parts Confirmation (as per Drawing)",
				"t": "dropdown",
				"o": [
					"OK",
					"NG",
					"Evaluation Pending"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tier_2_preparedness_capacity_confirmation",
				"l": "Tier-2 Preparedness – Capacity Confirmation",
				"t": "dropdown",
				"o": [
					"OK",
					"NG",
					"Evaluation Pending"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tier_2_preparedness_ifm_readiness",
				"l": "Tier-2 Preparedness – IFM Readiness",
				"t": "dropdown",
				"o": [
					"OK",
					"NG",
					"Evaluation Pending"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tier_2_preparedness_tier_2_pending_ng_deta",
				"l": "Tier-2 Preparedness – Tier-2 Pending/NG Details with Target Date",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "tier_2_preparedness_tier_2_pending_ng__2",
				"l": "Tier-2 Preparedness – Tier-2 Pending/NG Details with Target Date (Target date)",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "part_evaluation_appearance_dimensions_mate",
				"l": "Part Evaluation – Appearance, Dimensions, Material & Performance",
				"t": "dropdown",
				"o": [
					"OK",
					"NG",
					"Evaluation Pending"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "part_evaluation_part_evaluation_pending_ng",
				"l": "Part Evaluation – Part Evaluation Pending/NG Details with Target Date",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "part_evaluation_part_evaluation_pendin_2",
				"l": "Part Evaluation – Part Evaluation Pending/NG Details with Target Date (Target date)",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "part_evaluation_durability_and_regulatory_",
				"l": "Part Evaluation – Durability and Regulatory Testings",
				"t": "dropdown",
				"o": [
					"OK",
					"NG",
					"Evaluation Pending",
					"N",
					"A"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "part_evaluation_durability_and_regulat_2",
				"l": "Part Evaluation – Durability and Regulatory Testings (details)",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "part_evaluation_durability_and_regulat_3",
				"l": "Part Evaluation – Durability and Regulatory Testings (target date)",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "closure_of_pending_points_process_audit_pp",
				"l": "Closure of Pending Points – Process Audit/PPVT: All points closed",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "closure_of_pending_points_pending_points_d",
				"l": "Closure of Pending Points – Pending Points Details with Target Date",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "closure_of_pending_points_pending_poin_2",
				"l": "Closure of Pending Points – Pending Points Details with Target Date (Target date)",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ecn_confirmation_all_ecns_implemented_incl",
				"l": "ECN Confirmation – All ECNs implemented, including vendor proprietary design changes (including Tier 2)",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ecn_confirmation_ecn_implementation_detail",
				"l": "ECN Confirmation – ECN Implementation Details if No",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ecn_confirmation_ecn_implementation_target",
				"l": "ECN Confirmation – ECN Implementation Target Date",
				"t": "date",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ecn_confirmation_pre_ecn_parts_disposal_sc",
				"l": "ECN Confirmation – Pre-ECN Parts Disposal/Scrap Details (Annexure-A)",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ecn_confirmation_pre_ecn_parts_available_i",
				"l": "ECN Confirmation – Pre-ECN Parts Available in Plant/Warehouse",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "packaging_readiness_sufficient_number_of_t",
				"l": "Packaging Readiness – Sufficient number of trolleys/bins available (including WIP packaging)",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "packaging_readiness_packaging_readiness_re",
				"l": "Packaging Readiness – Packaging Readiness Remarks",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "4m_change_any_4m_change_process_method_mat",
				"l": "4M Change – Any 4M change (process/method/material after MPT trial) – Change Details",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "4m_change_any_4m_change_process_method_2",
				"l": "4M Change – Any 4M change (process/method/material after MPT trial) – Reason",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ifm_station_readiness_separate_ifm_station",
				"l": "IFM Station Readiness – Separate IFM station available with required manpower",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "ifm_station_readiness_ifm_station_readines",
				"l": "IFM Station Readiness – IFM Station Readiness Remarks",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "old_parts_confirmation_old_parts_available",
				"l": "Old Parts Confirmation – Old Parts available in plant (including Tier 2)",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "old_parts_confirmation_batch_code_details_",
				"l": "Old Parts Confirmation – Batch Code Details (if old parts available)",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "old_parts_confirmation_shelf_life_details",
				"l": "Old Parts Confirmation – Shelf Life Details",
				"t": "dropdown",
				"o": [
					"Details",
					"date",
					"N",
					"A"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "old_parts_confirmation_non_usable_parts_di",
				"l": "Old Parts Confirmation – Non-usable Parts Disposal/Scrap Details (Annexure-A)",
				"t": "dropdown",
				"o": [
					"Details",
					"N",
					"A"
				],
				"by": "Vendor",
				"val": true
			},
			{
				"k": "old_parts_confirmation_old_parts_can_be_us",
				"l": "Old Parts Confirmation – Old Parts can be used for SOP supply",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "old_parts_confirmation_reason_for_old_part",
				"l": "Old Parts Confirmation – Reason for Old Part Usage/Non-Usage",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "set_parts_set_parts_f_drawing_wis_availabl",
				"l": "Set Parts – Set Parts F-Drawing & WIS available",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "set_parts_approved_mis_p_available_as_per_",
				"l": "Set Parts – Approved MIS-P available as per Set Part Drawing/WIS",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "set_parts_set_parts_remarks",
				"l": "Set Parts – Set Parts Remarks",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "spare_kit_parts_spare_kit_parts_verificati",
				"l": "Spare Kit Parts – Spare Kit Parts Verification & Process Audit completed",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "spare_kit_parts_mix_up_control_with_simila",
				"l": "Spare Kit Parts – Mix-up control with similar parts available for each kit part",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "spare_kit_parts_spare_kit_parts_remarks",
				"l": "Spare Kit Parts – Spare Kit Parts Remarks",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "bom_confirmation_bom_verified_against_msil",
				"l": "BOM Confirmation – BOM verified against MSIL BOM for set parts, spare kit parts and part colour matrix",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "bom_confirmation_bom_confirmation_remarks",
				"l": "BOM Confirmation – BOM Confirmation Remarks",
				"t": "longText",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "eol_inspection_parameters_old_and_new_insp",
				"l": "EOL Inspection Parameters – Old and New Inspection Parameter Comparison verified",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "eol_inspection_parameters_difference_found",
				"l": "EOL Inspection Parameters – Difference found between Old and New Inspection Parameters",
				"t": "yesNo",
				"by": "Vendor",
				"val": true
			},
			{
				"k": "eol_inspection_parameters_eol_inspection_p",
				"l": "EOL Inspection Parameters – EOL Inspection Parameters Comparison Remarks",
				"t": "longText",
				"by": "Vendor",
				"val": true
			}
		]
	}
];
//#endregion
//#region src/mock/ppFieldConfig.ts
/** Hide the field unless `key` equals `value` (several of these combine as AND). */
const onlyWhen = (key, value) => ({
	dependsOn: key,
	operator: "notEquals",
	value,
	action: "hide"
});
const YES = onlyWhen("drawing_applicability", "Y");
const PP1 = [
	{
		k: "drawing_applicability",
		l: "Drawing applicability",
		t: "yesNo",
		by: "PIC",
		req: true
	},
	{
		k: "spec_drawing_availability",
		l: "Spec drawing availability",
		t: "dropdown",
		o: ["Available", "Not Available"],
		by: "PIC",
		src: "mapping",
		req: true,
		dash: true,
		list: true,
		rules: [YES]
	},
	{
		k: "final_drawing_availability",
		l: "Final drawing availability",
		t: "dropdown",
		o: ["Available", "Not Available"],
		by: "PIC",
		src: "mapping",
		req: true,
		rules: [YES]
	},
	{
		k: "part_classification",
		l: "Part classification",
		t: "dropdown",
		o: ["MSIL", "Proprietary"],
		by: "PIC",
		src: "mapping",
		req: true,
		dash: true,
		list: true,
		rules: [YES]
	},
	{
		k: "monitoring_required_reason",
		l: "Monitoring required reason",
		t: "dropdown",
		o: ["New Part", "ECN Part"],
		by: "PIC",
		src: "sap",
		rules: [YES]
	},
	{
		k: "target_date_msil_drawing",
		l: "Target date – MSIL drawing",
		t: "date",
		by: "System",
		src: "calculated",
		rules: [YES, onlyWhen("part_classification", "MSIL")]
	},
	{
		k: "target_date_proprietary_part",
		l: "Target date – Proprietary part",
		t: "date",
		by: "System",
		src: "enovia",
		rules: [YES, onlyWhen("part_classification", "Proprietary")]
	}
];
const ENOVIA_SPEC = "enovia_spec_meeting_status";
const SAP_SPEC = "sap_spec_meeting_status";
const fieldValue = (key) => ({
	kind: "operand",
	operand: {
		kind: "field",
		key
	}
});
const SPEC_APPLICABLE = eq(F("spec_meeting_applicability"), K("Applicable"));
const showWhen = (when) => [{
	when,
	action: "show"
}];
const PP2 = [
	{
		k: "tech_meeting_status",
		l: "Tech meeting status",
		t: "yesNo",
		by: "System",
		src: "enovia",
		dash: true,
		list: true
	},
	{
		k: "process_meeting",
		l: "Process meeting status",
		t: "yesNo",
		by: "System",
		src: "enovia",
		dash: true
	},
	{
		k: "spec_meeting_applicability",
		l: "Spec meeting applicability",
		t: "dropdown",
		o: [
			"Applicable",
			"Not applicable",
			"Data update pending"
		],
		by: "System",
		src: "calculated",
		dash: true,
		list: true,
		calc: {
			rules: [{
				when: OR(eq(F("tech_meeting_status"), K("Y")), eq(F("process_meeting"), K("Y"))),
				value: val("Applicable")
			}, {
				when: AND(eq(F("tech_meeting_status"), K("N")), eq(F("process_meeting"), K("N"))),
				value: val("Not applicable")
			}],
			else: val("Data update pending")
		}
	},
	{
		k: "spec_meeting_status",
		l: "Spec meeting status",
		t: "dropdown",
		o: [
			"Not Initiated",
			"Initiated",
			"Pending",
			"Pending For Approval",
			"Approved",
			"Data Pending Updating"
		],
		by: "System",
		src: "calculated",
		dash: true,
		list: true,
		frules: showWhen(SPEC_APPLICABLE),
		calc: {
			rules: [{
				when: filled(F(ENOVIA_SPEC)),
				value: fieldValue(ENOVIA_SPEC)
			}, {
				when: filled(F(SAP_SPEC)),
				value: fieldValue(SAP_SPEC)
			}],
			else: {
				kind: "const",
				value: "Data Pending Updating"
			}
		}
	},
	{
		k: SAP_SPEC,
		l: "SAP spec meeting status",
		t: "dropdown",
		o: [
			"Not Initiated",
			"Initiated",
			"Pending For Approval",
			"Approved"
		],
		by: "System",
		src: "sap",
		dash: true,
		dataOnly: true
	},
	{
		k: ENOVIA_SPEC,
		l: "Enovia spec meeting status",
		t: "dropdown",
		o: [
			"Initiated",
			"Pending",
			"Approved"
		],
		by: "System",
		src: "enovia",
		dash: true,
		dataOnly: true
	},
	{
		k: "planned_start_date",
		l: "Planned start date",
		t: "date",
		by: "System",
		src: "enovia",
		frules: showWhen(SPEC_APPLICABLE)
	},
	{
		k: "planned_finish_date",
		l: "Planned finish date",
		t: "date",
		by: "PIC",
		fromPlan: "end",
		frules: [...showWhen(SPEC_APPLICABLE), {
			when: SPEC_APPLICABLE,
			action: "makeMandatory"
		}]
	},
	{
		k: "actual_start_date",
		l: "Actual start date",
		t: "date",
		by: "System",
		src: "sap",
		frules: showWhen(SPEC_APPLICABLE)
	},
	{
		k: "sap_actual_end_date",
		l: "SAP actual end date",
		t: "date",
		by: "System",
		src: "sap",
		frules: showWhen(SPEC_APPLICABLE)
	},
	{
		k: "enovia_actual_end_date",
		l: "Enovia actual end date",
		t: "date",
		by: "System",
		src: "enovia",
		frules: showWhen(SPEC_APPLICABLE)
	},
	{
		k: "spec_meeting_timeliness",
		l: "Spec meeting timeliness (from SAP)",
		t: "dropdown",
		o: ["On time", "Delayed"],
		by: "System",
		src: "sap",
		dash: true,
		dataOnly: true
	}
];
const SOR_CLASSIFICATIONS = [
	"Alt Control",
	"Not Feasible",
	"Denial",
	"Cost Up"
];
const ACCEPT_REJECT = ["Accept", "Reject"];
const PP3 = [{
	k: "sor_categories",
	l: "SOR categories",
	t: "table",
	by: "Vendor",
	val: true,
	req: true,
	cols: [
		{
			key: "sor_category_name",
			label: "SOR category",
			type: "text",
			required: true
		},
		{
			key: "total",
			label: "Total",
			type: "number",
			required: true
		},
		{
			key: "agree",
			label: "Agree",
			type: "number",
			required: true
		},
		{
			key: "disagree",
			label: "Disagree",
			type: "number",
			required: true
		},
		{
			key: "not_applicable",
			label: "Not applicable",
			type: "number",
			required: true
		}
	]
}, {
	k: "disagreed_points",
	l: "Disagreed points (one row per disagreed point)",
	t: "table",
	by: "Vendor",
	val: true,
	derived: {
		from: "count",
		fieldKey: "sor_categories",
		countColumn: "disagree",
		labelColumn: "sor_category_name",
		targetLabelColumn: "category",
		rowsDeletable: true
	},
	rowNoun: "point",
	cols: [
		{
			key: "category",
			label: "SOR category",
			type: "text",
			enteredBy: "System"
		},
		{
			key: "requirement",
			label: "Disagreed point",
			type: "longText",
			required: true
		},
		{
			key: "reason",
			label: "Disagree reason",
			type: "longText",
			required: true
		},
		{
			key: "pic_decision",
			label: "PIC decision",
			type: "dropdown",
			options: ["Accept", "Send back"],
			enteredBy: "PIC",
			required: true
		},
		{
			key: "classification",
			label: "Classification",
			type: "dropdown",
			options: SOR_CLASSIFICATIONS,
			enteredBy: "PIC",
			hiddenFromVendor: true,
			showWhen: {
				column: "pic_decision",
				equals: ["Accept"]
			},
			requiredWhen: {
				column: "pic_decision",
				equals: ["Accept"]
			}
		},
		{
			key: "pic_remark",
			label: "PIC remark",
			type: "longText",
			enteredBy: "PIC",
			hiddenFromVendor: true,
			showWhen: {
				column: "pic_decision",
				equals: ["Accept", "Send back"]
			},
			requiredWhen: {
				column: "pic_decision",
				equals: ["Accept", "Send back"]
			},
			mandatoryMode: "when"
		},
		{
			key: "sic_decision",
			label: "SIC decision",
			type: "dropdown",
			options: ACCEPT_REJECT,
			enteredBy: "SIC",
			hiddenFromVendor: true,
			showWhen: {
				column: "pic_decision",
				equals: ["Accept"]
			},
			requiredWhen: {
				column: "pic_decision",
				equals: ["Accept"]
			}
		},
		{
			key: "sic_route",
			label: "Send back to",
			type: "dropdown",
			options: ["Send back to Vendor", "Send back to PIC"],
			enteredBy: "SIC",
			hiddenFromVendor: true,
			showWhen: {
				column: "sic_decision",
				equals: ["Reject"]
			},
			requiredWhen: {
				column: "sic_decision",
				equals: ["Reject"]
			}
		},
		{
			key: "sic_comment",
			label: "SIC comment",
			type: "longText",
			enteredBy: "SIC",
			hiddenFromVendor: true,
			showWhen: {
				column: "pic_decision",
				equals: ["Accept"]
			},
			requiredWhen: {
				column: "sic_decision",
				equals: ["Reject"]
			}
		},
		{
			key: "dpm_decision",
			label: "DPM decision",
			type: "dropdown",
			options: ACCEPT_REJECT,
			enteredBy: "DPM",
			hiddenFromVendor: true,
			showWhen: {
				column: "sic_decision",
				equals: ["Accept"]
			},
			requiredWhen: {
				column: "sic_decision",
				equals: ["Accept"]
			}
		},
		{
			key: "dpm_comment",
			label: "DPM comment",
			type: "longText",
			enteredBy: "DPM",
			hiddenFromVendor: true,
			showWhen: {
				column: "sic_decision",
				equals: ["Accept"]
			},
			requiredWhen: {
				column: "dpm_decision",
				equals: ["Reject"]
			}
		}
	],
	rowReview: {
		stages: [
			{
				role: "PIC",
				decisionColumn: "pic_decision",
				acceptValue: "Accept",
				rejectValue: "Send back",
				columns: ["classification", "pic_remark"],
				commentColumn: "pic_remark",
				rejectTo: [{
					label: "Send back to Vendor",
					to: "Vendor"
				}]
			},
			{
				role: "SIC",
				decisionColumn: "sic_decision",
				acceptValue: "Accept",
				rejectValue: "Reject",
				columns: ["sic_comment", "sic_route"],
				commentColumn: "sic_comment",
				routeColumn: "sic_route",
				rejectTo: [{
					label: "Send back to Vendor",
					to: "Vendor"
				}, {
					label: "Send back to PIC",
					to: "PIC"
				}]
			},
			{
				role: "DPM",
				decisionColumn: "dpm_decision",
				acceptValue: "Accept",
				rejectValue: "Reject",
				columns: ["dpm_comment"],
				commentColumn: "dpm_comment",
				rejectTo: [{
					label: "Send back to PIC",
					to: "PIC"
				}]
			}
		],
		wholeSet: true,
		outsideView: {
			roles: ["Vendor"],
			reviewersAs: "MSIL"
		}
	}
}];
const PP4 = [
	{
		k: "planned_bom_upload_date",
		l: "Planned BOM upload date",
		t: "date",
		by: "Vendor",
		val: true,
		req: true,
		dash: true,
		list: true,
		fromPlan: "end"
	},
	{
		k: "tier_2_suppliers",
		l: "Tier-2 suppliers",
		t: "table",
		by: "System",
		src: "sap",
		dash: true,
		dataOnly: true,
		derived: { from: "sap" },
		cols: [
			{
				key: "code",
				label: "Tier-2 supplier code",
				type: "number",
				enteredBy: "System"
			},
			{
				key: "name",
				label: "Tier-2 supplier name",
				type: "text",
				enteredBy: "System"
			},
			{
				key: "rag",
				label: "Tier-2 status (RYG; blank = Others)",
				type: "dropdown",
				options: [
					"Red",
					"Yellow",
					"Green"
				],
				enteredBy: "System"
			},
			{
				key: "others_status",
				label: "Others status (when Tier-2 status is blank)",
				type: "dropdown",
				options: [
					"New (Unaudited)",
					"Tier-1",
					"Directed Tier-2",
					"Overseas",
					"Trader",
					"RM",
					"Catalogue Part",
					"Consumables",
					"Others"
				],
				enteredBy: "System"
			},
			{
				key: "special_process_approved",
				label: "Special process approved",
				type: "dropdown",
				options: ["Yes", "No"],
				enteredBy: "System"
			}
		]
	},
	...[
		"Red",
		"Yellow",
		"Green",
		""
	].map((v) => ({
		k: `tier_2_${v ? v.toLowerCase() : "others"}_count`,
		l: `Tier-2 ${v || "Others"} count`,
		t: "number",
		by: "System",
		src: "calculated",
		dash: true,
		dataOnly: true,
		countRows: {
			tableField: "tier_2_suppliers",
			column: "rag",
			equals: v
		}
	}))
];
const PP5 = [{
	k: "new_tier_2_vendors",
	l: "New Tier-2 vendors",
	t: "table",
	by: "System",
	src: "sap",
	dash: true,
	dataOnly: true,
	derived: {
		from: "activity",
		activityId: "pp-4",
		fieldKey: "tier_2_suppliers",
		where: {
			column: "others_status",
			equals: "New (Unaudited)"
		}
	},
	cols: [
		{
			key: "code",
			label: "New Tier-2 vendor code",
			type: "number",
			enteredBy: "System"
		},
		{
			key: "name",
			label: "New Tier-2 vendor name",
			type: "text",
			enteredBy: "System"
		},
		{
			key: "audit_status",
			label: "Audit status",
			type: "dropdown",
			options: ["Done", "Not done"],
			enteredBy: "System"
		}
	]
}];
const APPLIC = onlyWhen("sheet_metal_applicability", "Y");
const PP10 = [
	{
		k: "sheet_metal_applicability",
		l: "Sheet metal applicability (only for Weld part)",
		t: "yesNo",
		by: "System",
		src: "sap"
	},
	{
		k: "total_parameters",
		l: "Total parameters",
		t: "number",
		by: "System",
		src: "sap",
		rules: [APPLIC]
	},
	{
		k: "ok_parameters",
		l: "OK parameters",
		t: "number",
		by: "Vendor",
		val: true,
		rules: [APPLIC]
	},
	{
		k: "accuracy",
		l: "Accuracy %",
		t: "percent",
		by: "System",
		src: "calculated",
		dash: true,
		rules: [APPLIC]
	}
];
const INSP_APPLIES = eq(F("inspection_applicability"), K("Y"));
const INSP = {
	when: INSP_APPLIES,
	action: "show"
};
const PIC_FIRST_NG = AND(INSP_APPLIES, eq(F("first_inspection.msil_status"), K("NG")));
const VENDOR_FIRST_NG = AND(INSP_APPLIES, eq(F("first_inspection.vendor_status"), K("NG")));
const IS_NG = OR(VENDOR_FIRST_NG, PIC_FIRST_NG);
const NG_BEYOND_MRD = AND(IS_NG, anyRow("ng_rows", gt(F("date"), MRD)));
/** Row: the inspection's target date is missed (inspected after it, or not inspected and today is past it). */
const ROW_LATE = AND(filled(F("target_date")), OR(gt(F("vendor_date"), F("target_date")), AND(blank(F("vendor_date")), gt(TODAY, F("target_date")))));
/** MRD is the deciding date: the vendor's inspection is after the MRD (or, not done yet, the MRD has passed). */
const ROW_BEYOND_MRD = AND(filled(MRD), OR(gt(F("vendor_date"), MRD), AND(blank(F("vendor_date")), filled(F("target_date")), gt(TODAY, MRD))));
/** Target date missed, still within MRD: a delay. */
const ROW_DELAY = AND(ROW_LATE, OR(blank(MRD), AND(filled(F("vendor_date")), le(F("vendor_date"), MRD)), AND(blank(F("vendor_date")), le(TODAY, MRD))));
/**
* On an inspection row: a delay reason when its target date is missed within MRD; past the MRD the reason for going
* beyond MRD instead (same reason list). One remark for either.
*/
const delayCols = (beyond, delay = ROW_DELAY) => [
	{
		key: "reason",
		label: "Delay reason",
		type: "dropdown",
		optionsFrom: "delay-reasons",
		enteredBy: "Vendor",
		showRule: delay,
		requiredRule: delay
	},
	{
		key: "mrd_reason",
		label: "Reason for beyond MRD",
		type: "dropdown",
		optionsFrom: "delay-reasons",
		enteredBy: "Vendor",
		showRule: beyond,
		requiredRule: beyond
	},
	{
		key: "remark",
		label: "Remark",
		type: "longText",
		enteredBy: "Vendor",
		showRule: OR(delay, beyond),
		requiredRule: OR(delay, beyond)
	}
];
const STRIP_OK = AND(eq(F("vendor_status"), K("OK")), ne(F("msil_status"), K("NG")));
const DELAY_COLS = delayCols(AND(ROW_BEYOND_MRD, STRIP_OK), AND(ROW_DELAY, STRIP_OK));
filled(F("target_date")), filled(F("vendor_date")), gt(F("vendor_date"), F("target_date"));
const REINSP_BEYOND = AND(filled(MRD), filled(F("vendor_date")), gt(F("vendor_date"), MRD), OR(blank(F("target_date")), le(F("target_date"), MRD)));
blank(MRD), le(F("vendor_date"), MRD);
const REINSP_DELAY_COLS = [{
	key: "remark",
	label: "Delay remark",
	altLabel: {
		when: REINSP_BEYOND,
		label: "Beyond MRD remark"
	},
	type: "longText",
	enteredBy: "Vendor",
	showRule: filled(F("remark"))
}];
/**
* The vendor's re-inspection cells wait for MSIL: while a point of the round being re-inspected still has its action
* plan (or closure) with the PIC or back with the vendor, nothing can be entered on its re-inspection.
*/
const waitForPlans = (c) => c;
/** A correction timeline after the MRD: the vendor says why (MRD is the deciding date). */
const TIMELINE_BEYOND_MRD = AND(filled(MRD), gt(F("date"), MRD));
const OK_NG$1 = ["OK", "NG"];
const fromField = (key) => ({
	rules: [{
		when: filled(F(key)),
		value: {
			kind: "operand",
			operand: F(key)
		}
	}],
	else: val("")
});
/** Row: Yes when the vendor's status equals the PIC's, No when they differ (blank until the PIC has judged). */
const MATCH = {
	rules: [{
		when: AND(filled(F("msil_status")), eq(F("vendor_status"), F("msil_status"))),
		value: val("Yes")
	}, {
		when: filled(F("msil_status")),
		value: val("No")
	}],
	else: val("")
};
/**
* The result, from the points (the PIC's judgment on each is final): once re-inspected, OK when the PIC has closed
* every point of the latest round, NG while any is open; before that, the PIC's first-inspection status.
*/
const FINAL_STATUS = {
	rules: [
		{
			when: AND(gt(F("reinspection_rows"), K(0)), gt(F("round_points"), K(0)), eq(F("round_unclosed"), K(0)), eq(F("pending_any"), K(0)), eq(F("host_missing"), K(0))),
			value: val("OK")
		},
		{
			when: gt(F("reinspection_rows"), K(0)),
			value: val("NG")
		},
		{
			when: filled(F("first_inspection.msil_status")),
			value: {
				kind: "operand",
				operand: F("first_inspection.msil_status")
			}
		},
		{
			when: VENDOR_FIRST_NG,
			value: val("NG")
		}
	],
	else: val("")
};
const count = (table, where) => ({
	rules: [],
	else: {
		kind: "aggregate",
		fn: "count",
		sources: [{ table }],
		...where ? { where } : {}
	}
});
const CURRENT_ROUND = eq(F("round"), F("current_round"));
const CASE_OPEN = eq(F("case_status"), K("Open"));
/**
* A point carried from the previous round (it has a number there): the vendor's closure comment and judgment in this
* round, then MSIL's Accept (closed) / Reject (not closed); a new plan and target date only when it is not closed.
*/
const CARRIED = CARRIED_ROW;
/** Live point rounds (client, Dec 8, as OTOP): see livePoints. */
const INSP_LIVE = livePoints({
	plan: "plan",
	date: "date",
	overdueKey: "overdue_row"
});
const NEEDS_PLAN = INSP_LIVE.NEEDS;
/** A point that holds its round up: not closed by MSIL, and its plan / closure not yet accepted. */
const UNSETTLED = unsettledRow("plan", "date", NEEDS_PLAN);
/**
* The next round (re-inspection n, round n + 1) opens as soon as a point of the current round has its plan accepted
* (client, Nov 28); the vendor's re-inspection cells wait until every plan of the round is approved (REINSP_WAITS).
*/
const REINSPECTION_DUE = AND(CASE_OPEN, gt(F("round_ready"), K(0)));
/** Back to the vendor: a plan to give (a PIC point, or a point MSIL did not close), a closure to give, or a round with no points. */
const VENDOR_NEEDED = OR(AND(IS_NG, gt(F("pic_points_waiting"), K(0))), AND(IS_NG, gt(F("closure_waiting"), K(0))), AND(IS_NG, CASE_OPEN, eq(F("round_points"), K(0))), AND(IS_NG, CASE_OPEN, eq(F("pending_any"), K(0)), gt(F("host_missing"), K(0))));
/**
* One NG point per row, in the round it is worked in. Round 1: raised, plan + target (accepted by MSIL). Every later
* round: the open points carried in (same number) get the vendor's closure comment and judgment, and MSIL's Accept
* (closed) / Reject (not closed); a point not closed takes a new plan and target date; new points can be raised too.
*/
const POINT_COLS = [
	{
		key: "round",
		label: "Round",
		type: "number",
		enteredBy: "System",
		autoFill: {
			from: "field",
			key: "current_round"
		}
	},
	{
		key: "point_no",
		label: "#",
		type: "number",
		enteredBy: "System",
		autoFill: {
			from: "field",
			key: "next_point_no"
		}
	},
	{
		key: "carried",
		label: "Carried from round",
		type: "number",
		enteredBy: "System",
		visibleTo: ["System"]
	},
	{
		key: "raised_by",
		label: "NG raised by",
		type: "text",
		enteredBy: "System",
		autoFill: { from: "author" }
	},
	{
		key: "cat",
		label: "NG category",
		type: "dropdown",
		options: [
			"Appearance",
			"Dimension",
			"Material",
			"Performance",
			"Regulation"
		],
		required: true,
		ownerFrom: "raised_by",
		lockRule: CARRIED
	},
	{
		key: "obs",
		label: "NG observation",
		type: "longText",
		required: true,
		ownerFrom: "raised_by",
		lockRule: CARRIED
	},
	...INSP_LIVE.closureCols(),
	{
		key: "date",
		label: "Correction timeline",
		type: "date",
		enteredBy: "Vendor",
		showRule: NEEDS_PLAN,
		requiredRule: NEEDS_PLAN
	},
	{
		key: "plan",
		label: "Action plan",
		altLabel: {
			when: CARRIED,
			label: "Vendor comment"
		},
		type: "longText",
		enteredBy: "Vendor",
		showRule: NEEDS_PLAN,
		requiredRule: NEEDS_PLAN,
		tags: [{
			when: AND(INSP_LIVE.REVISING, INSP_LIVE.OVERDUE),
			label: "Timeline passed",
			tone: "warning"
		}, {
			when: AND(INSP_LIVE.REVISING, OR(blank(F("pt_due")), le(TODAY, F("pt_due")))),
			label: "New target date given",
			tone: "accent"
		}]
	},
	{
		key: "mrd_remark",
		label: "Beyond MRD remark",
		type: "longText",
		enteredBy: "Vendor",
		showRule: AND(NEEDS_PLAN, TIMELINE_BEYOND_MRD),
		requiredRule: AND(NEEDS_PLAN, TIMELINE_BEYOND_MRD),
		tags: [{
			when: AND(NEEDS_PLAN, TIMELINE_BEYOND_MRD),
			label: "Beyond MRD",
			tone: "danger"
		}]
	},
	pointDecisionCol(NEEDS_PLAN),
	...INSP_LIVE.picClosureCols(),
	{
		key: "pic_remark",
		label: "PIC remark",
		type: "longText",
		enteredBy: "PIC",
		showWhen: {
			column: "pic_decision",
			equals: ["Reject"]
		},
		requiredWhen: {
			column: "pic_decision",
			equals: ["Reject"]
		}
	}
];
const PP11 = [
	{
		k: "sap_defect_history",
		l: "Defect history in SAP (lessons learnt)",
		t: "button",
		by: "System",
		src: "sap",
		sapView: {
			table: "defect-report",
			matchColumn: "part_name",
			matchPart: "partName",
			dateColumn: "problem_date",
			limit: 10
		}
	},
	{
		k: "inspection_applicability",
		l: "Inspection applicability (on basis of part applicable for PP trial)",
		t: "yesNo",
		by: "Vendor",
		val: true,
		req: true,
		lockOnceSubmitted: true,
		frules: [{
			when: filled(F("first_inspection.vendor_date")),
			action: "makeReadOnly",
			message: "Locked: the first inspection is entered."
		}]
	},
	{
		k: "applicability_reason",
		l: "Reason (not applicable)",
		t: "longText",
		by: "Vendor",
		val: true,
		frules: [{
			when: eq(F("inspection_applicability"), K("N")),
			action: "show"
		}, {
			when: eq(F("inspection_applicability"), K("N")),
			action: "makeMandatory"
		}]
	},
	{
		k: "inspection_target_date",
		l: "Inspection target date",
		t: "date",
		by: "System",
		src: "enovia",
		autoFetch: true,
		hidden: true
	},
	{
		k: "evidence_attachment",
		l: "Evidence attachment",
		t: "yesNo",
		by: "System",
		src: "sap",
		autoFetch: true,
		hidden: true
	},
	{
		k: "first_inspection",
		l: "First inspection",
		t: "table",
		by: "Vendor",
		val: true,
		maxRows: 1,
		rowNoun: "inspection",
		lockSubmittedCells: true,
		keepSubmittedOnSendBack: true,
		showUnderGroupsOf: "ng_rows",
		groupOffset: 0,
		cols: [
			{
				key: "target_date",
				label: "Inspection target date",
				type: "date",
				enteredBy: "System",
				calc: fromField("inspection_target_date")
			},
			{
				key: "vendor_date",
				label: "Vendor",
				group: "Actual inspection date",
				type: "date",
				enteredBy: "Vendor",
				required: true
			},
			{
				key: "msil_date",
				label: "PIC (MSIL)",
				group: "Actual inspection date",
				type: "date",
				enteredBy: "PIC",
				requiredRule: OR(filled(F("msil_status")), filled(F("vendor_date"))),
				requiredOnSubmit: true,
				lockRule: AND(blank(F("vendor_date")), blank(F("msil_date"))),
				lockMessage: "Opens once the vendor gives the actual inspection date.",
				reopenWhen: filled(F("vendor_date")),
				openInEarlierRows: true
			},
			{
				key: "ecn",
				label: "ECN against which the part was checked",
				type: "text",
				enteredBy: "Vendor",
				required: true
			},
			{
				key: "vendor_status",
				label: "Vendor",
				group: "Inspection status",
				type: "dropdown",
				options: OK_NG$1,
				enteredBy: "Vendor",
				required: true
			},
			{
				key: "msil_status",
				label: "PIC (MSIL)",
				group: "Inspection status",
				type: "dropdown",
				options: OK_NG$1,
				enteredBy: "PIC",
				requiredRule: OR(filled(F("msil_date")), filled(F("vendor_date"))),
				lockRule: AND(blank(F("vendor_date")), blank(F("msil_status"))),
				lockMessage: "Opens once the vendor gives the actual inspection date.",
				openInEarlierRows: true,
				stampDateWhen: OR(filled(F("msil_status")), gt(F("round1_points"), K(0))),
				stampFrom: "pic_ng_default",
				reopenWhen: filled(F("vendor_date"))
			},
			{
				key: "pic_ng_default",
				label: "PIC status by default",
				type: "text",
				enteredBy: "System",
				visibleTo: ["System"],
				calc: {
					rules: [{
						when: gt(F("round1_points"), K(0)),
						value: val("NG")
					}],
					else: val("")
				}
			},
			{
				key: "evidence",
				label: "Evidence in SAP",
				type: "text",
				enteredBy: "System",
				calc: {
					rules: [{
						when: eq(F("evidence_attachment"), K("Y")),
						value: val("Yes")
					}, {
						when: eq(F("evidence_attachment"), K("N")),
						value: val("No")
					}],
					else: val("")
				}
			},
			{
				key: "evidence_file",
				label: "Upload evidence",
				type: "file",
				enteredBy: "Vendor"
			},
			{
				key: "match",
				label: "Vendor matches PIC",
				type: "text",
				enteredBy: "System",
				hiddenFromVendor: true,
				calc: MATCH
			},
			...DELAY_COLS
		],
		frules: [INSP, {
			when: INSP_APPLIES,
			action: "makeMandatory"
		}]
	},
	{
		k: "current_round",
		l: "Current round",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: {
			rules: [],
			else: {
				kind: "math",
				op: "+",
				left: F("reinspection_rows"),
				right: K(1)
			}
		}
	},
	{
		k: "next_point_no",
		l: "Next NG point number",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: {
			rules: [],
			else: {
				kind: "math",
				op: "+",
				left: F("new_points"),
				right: K(1)
			}
		}
	},
	{
		k: "new_points",
		l: "NG points raised",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: count("ng_rows", blank(F("carried")))
	},
	{
		k: "round_points",
		l: "NG points in the current round",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: count("ng_rows", CURRENT_ROUND)
	},
	{
		k: "round_open",
		l: "Points of the current round not settled",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: count("ng_rows", AND(CURRENT_ROUND, UNSETTLED))
	},
	{
		k: "round_unclosed",
		l: "Points of the current round not closed by MSIL",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: count("ng_rows", AND(CURRENT_ROUND, ne(F("pic_judgment"), K("Accept"))))
	},
	{
		k: "prev_round_open",
		l: "Points of the round just re-inspected not settled",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: count("ng_rows", AND(eq(F("round"), F("reinspection_rows")), UNSETTLED))
	},
	{
		k: "pic_points_waiting",
		l: "Plans the vendor still owes",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: count("ng_rows", AND(NEEDS_PLAN, OR(blank(F("plan")), blank(F("date")))))
	},
	{
		k: "closure_waiting",
		l: "Closure comments the vendor still owes",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: count("ng_rows", INSP_LIVE.CLOSURE_OWED)
	},
	{
		k: "round_ready",
		l: "Points of the current round ready for the next",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: count("ng_rows", AND(CURRENT_ROUND, INSP_LIVE.READY))
	},
	{
		k: "prev_round_ready",
		l: "Points of the round just re-inspected ready for the next",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: count("ng_rows", AND(eq(F("round"), F("reinspection_rows")), INSP_LIVE.READY))
	},
	{
		k: "pending_any",
		l: "Points still being decided (any round)",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: count("ng_rows", AND(ne(F("pic_judgment"), K("Accept")), OR(ne(F("pic_decision"), K("Accept")), blank(F("plan")), blank(F("date")))))
	},
	{
		k: "host_missing",
		l: "Re-inspections without their actual date",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: count("reinspection", blank(F("vendor_date")))
	},
	{
		k: "next_target",
		l: "Next re-inspection target date",
		t: "date",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: {
			rules: [],
			else: {
				kind: "aggregate",
				fn: "max",
				sources: [{
					table: "ng_rows",
					column: "date"
				}],
				where: AND(CURRENT_ROUND, ne(F("pic_judgment"), K("Accept")))
			}
		}
	},
	{
		k: "reinspection_rows",
		l: "Re-inspection rows",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: count("reinspection")
	},
	{
		k: "round1_points",
		l: "Round 1 NG points",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: count("ng_rows", eq(F("round"), K(1)))
	},
	{
		k: "pic_round1_acts",
		l: "Round 1 points the PIC acted on",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: count("ng_rows", AND(eq(F("round"), K(1)), OR(eq(F("raised_by"), K("PIC")), filled(F("pic_decision")), ge(F("_stage"), K(1)))))
	},
	{
		k: "inspection_status",
		l: "Inspection status (PIC)",
		t: "dropdown",
		o: OK_NG$1,
		by: "System",
		src: "calculated",
		dash: true,
		list: true,
		hidden: true,
		calc: FINAL_STATUS
	},
	{
		k: "case_status",
		l: "Case status",
		t: "dropdown",
		o: ["Open", "Closed"],
		by: "System",
		src: "calculated",
		dash: true,
		list: true,
		hidden: true,
		calc: {
			rules: [
				{
					when: eq(F("inspection_status"), K("OK")),
					value: val("Closed")
				},
				{
					when: eq(F("inspection_status"), K("NG")),
					value: val("Open")
				},
				{
					when: VENDOR_FIRST_NG,
					value: val("Open")
				}
			],
			else: val("")
		}
	},
	{
		k: "ng_rows",
		l: "Correction rounds",
		t: "table",
		by: "Vendor",
		val: true,
		addRowsBy: ["Vendor", "PIC"],
		rowNoun: "NG point",
		groupRowsBy: "round",
		hideRowNumber: true,
		pointsSummary: true,
		workspaceSteps: [
			{
				label: "Applicability",
				doneWhen: filled(F("inspection_applicability"))
			},
			{
				label: "First inspection",
				doneWhen: AND(filled(F("first_inspection.vendor_status")), OR(filled(F("first_inspection.msil_status")), VENDOR_FIRST_NG))
			},
			{
				label: "Correcting NG points",
				doneWhen: eq(F("case_status"), K("Closed"))
			},
			{
				label: "Closed",
				doneWhen: eq(F("case_status"), K("Closed"))
			}
		],
		cols: POINT_COLS,
		rowReview: {
			stages: [INSP_LIVE.stage()],
			approveWhenClosed: false,
			reviewerAddsRows: true,
			sendEachRow: true,
			mustChangeOnResend: ["plan"],
			fillerEditsWhilePending: false
		},
		rowStatus: INSP_LIVE.ROW_STATUS,
		frules: [{
			when: IS_NG,
			action: "show"
		}, {
			when: IS_NG,
			action: "makeMandatory"
		}]
	},
	{
		k: "correction_beyond_mrd",
		l: "Correction beyond MRD",
		t: "flag",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: {
			rules: [{
				when: NG_BEYOND_MRD,
				value: val(true)
			}],
			else: val(false)
		}
	},
	{
		k: "reinspection",
		l: "Re-inspection",
		t: "table",
		by: "Vendor",
		val: true,
		maxRows: 1,
		lockEarlierRows: true,
		alwaysEditable: true,
		rowNoun: "re-inspection",
		showUnderGroupsOf: "ng_rows",
		groupOffset: 1,
		nextRow: {
			when: REINSPECTION_DUE,
			keepWhile: gt(F("prev_round_ready"), K(0)),
			carry: {
				table: "ng_rows",
				roundColumn: "round",
				when: INSP_LIVE.READY,
				keep: [
					"point_no",
					"raised_by",
					"cat",
					"obs"
				],
				matchOn: ["point_no"],
				fromColumn: "carried",
				copy: liveCopy("date"),
				join: true,
				hostTarget: {
					column: "target_date",
					from: "pt_due"
				},
				...INSP_LIVE.carryLive,
				sync: [
					...INSP_LIVE.carryLive.sync,
					{
						to: "cat",
						from: "cat"
					},
					{
						to: "obs",
						from: "obs"
					}
				],
				hostLatest: {
					column: "vendor_date",
					from: "closed_on",
					when: AND(INSP_LIVE.VENDOR_CLOSED, eq(F("plan_ok"), K("Accept")), ne(F("pic_judgment"), K("Reject"))),
					dateWhen: INSP_LIVE.VENDOR_CLOSED,
					flag: "round_done",
					asClosed: true
				},
				hostLatestOf: [{
					column: "msil_date",
					from: "pic_judged_on"
				}]
			}
		},
		earlierRowsOpenUntilDone: true,
		cols: [
			{
				key: "target_date",
				label: "Re-inspection target date",
				type: "date",
				enteredBy: "System",
				autoFill: {
					from: "field",
					key: "next_target"
				}
			},
			{
				key: "vendor_date",
				label: "Vendor",
				group: "Actual re-inspection date",
				type: "date",
				enteredBy: "System"
			},
			{
				key: "msil_date",
				label: "PIC (MSIL)",
				group: "Actual re-inspection date",
				type: "date",
				enteredBy: "PIC",
				keepEdit: true
			},
			{
				key: "round_done",
				label: "Round done",
				type: "text",
				enteredBy: "System",
				visibleTo: ["System"]
			},
			waitForPlans({
				key: "evidence",
				label: "Evidence attachment",
				type: "file",
				enteredBy: "Vendor"
			}),
			...REINSP_DELAY_COLS.map(waitForPlans)
		],
		frules: [{
			when: AND(IS_NG, filled(F("reinspection"))),
			action: "show"
		}]
	},
	{
		k: "deviation_raised",
		l: "Deviation raised",
		t: "dropdown",
		o: [
			"Yes",
			"No",
			"Not applicable"
		],
		by: "PIC",
		section: "Deviation"
	},
	{
		k: "e_doc_number",
		l: "E-Doc number",
		t: "text",
		by: "PIC",
		section: "Deviation",
		search: true
	},
	{
		k: "deviation_approval_status",
		l: "Deviation approval status",
		t: "dropdown",
		o: [
			"Approved",
			"Pending",
			"Rejected"
		],
		by: "PIC",
		section: "Deviation",
		dash: true
	}
];
const MIZ_TABLE = "mizenboshi_item_status";
const anyRejected = anyRow(MIZ_TABLE, gt(F("rejected"), K(0)));
const PP6 = [
	{
		k: "newness_score",
		l: "Newness score",
		t: "dropdown",
		o: [
			"3",
			"4",
			"5",
			"3+4",
			"3+5",
			"4+5",
			"3+4+5"
		],
		by: "PIC",
		src: "dropdown",
		req: true,
		dash: true,
		list: true
	},
	{
		k: "newness_type",
		l: "Newness type",
		t: "dropdown",
		o: [
			"New Technology",
			"New Design",
			"Both"
		],
		by: "PIC",
		src: "dropdown",
		req: true,
		dash: true
	},
	{
		k: "remark",
		l: "Newness detail",
		t: "longText",
		by: "PIC"
	},
	{
		k: "count_of_mizenboshi_items",
		l: "Count of Mizenboshi points",
		t: "number",
		by: "PIC",
		req: true,
		dash: true,
		list: true
	},
	{
		k: MIZ_TABLE,
		l: "Mizenboshi item status",
		t: "table",
		by: "PIC",
		maxRows: 1,
		cols: [
			{
				key: "accepted",
				label: "Accepted",
				type: "number",
				required: true
			},
			{
				key: "rejected",
				label: "Rejected by Engineering",
				type: "number",
				required: true
			},
			{
				key: "pending",
				label: "Pending reply from Engineering",
				type: "number",
				required: true
			}
		]
	},
	{
		k: "count_accepted",
		l: "Count of points accepted",
		t: "number",
		by: "System",
		src: "calculated",
		dash: true,
		hidden: true,
		sumRows: {
			tableField: MIZ_TABLE,
			column: "accepted"
		}
	},
	{
		k: "count_rejected",
		l: "Count of points rejected by Engineering",
		t: "number",
		by: "System",
		src: "calculated",
		dash: true,
		hidden: true,
		sumRows: {
			tableField: MIZ_TABLE,
			column: "rejected"
		}
	},
	{
		k: "count_pending",
		l: "Count of points pending reply from Engineering",
		t: "number",
		by: "System",
		src: "calculated",
		dash: true,
		hidden: true,
		sumRows: {
			tableField: MIZ_TABLE,
			column: "pending"
		}
	},
	{
		k: "remark_reason_for_rejection",
		l: "Remark – reason for rejection",
		t: "longText",
		by: "PIC",
		frules: [{
			when: anyRejected,
			action: "show"
		}]
	},
	{
		k: "planned_start_date",
		l: "Planned start date",
		t: "date",
		by: "PIC",
		fromPlan: "start"
	},
	{
		k: "planned_end_date",
		l: "Planned end date",
		t: "date",
		by: "PIC",
		fromPlan: "end"
	},
	{
		k: "actual_start_date",
		l: "Actual start date",
		t: "date",
		by: "PIC"
	},
	{
		k: "actual_end_date",
		l: "Actual end date",
		t: "date",
		by: "PIC"
	}
];
/** An observation is addressed: its plan and its closure approved by the PIC. */
const OBS_ADDRESSED = AND(eq(F("pic_decision"), K("Accept")), eq(F("pic_closure_decision"), K("Accept")));
/**
* Client, Dec 15: MSIL found the point still open (closure rejected, its remark not yet answered): the vendor gives a
* new target date and a comment (the accepted action plan stays), with or before closing it again.
*/
const OBS_CLOSURE_REJECTED = AND(eq(F("pic_decision"), K("Accept")), filled(F("pic_closure_remark")), blank(F("pic_closure_decision")));
const MPP5 = [
	{
		k: "sap_defect_history",
		l: "Defect history in SAP (lessons learnt)",
		t: "button",
		by: "System",
		src: "sap",
		sapView: {
			table: "defect-report",
			matchColumn: "part_name",
			matchPart: "partName",
			dateColumn: "problem_date",
			limit: 10,
			addTo: {
				table: "ng_observations",
				column: "observation",
				fromColumns: ["counter_measure_occurrence", "countermeasure_outflow"],
				refColumn: "sap_ref",
				by: "PIC"
			},
			mark: {
				label: "Implemented",
				on: "Implemented",
				off: "Not implemented",
				by: "PIC"
			}
		}
	},
	{
		k: "audit_planned_date",
		l: "Audit planned date",
		t: "date",
		by: "PIC",
		vendor: true,
		fromPlan: "end"
	},
	{
		k: "audit_actual_date",
		l: "Audit actual date",
		t: "date",
		by: "PIC",
		vendor: true,
		req: true,
		requiredOnSubmit: true
	},
	{
		k: "audit_completed_pending",
		l: "Audit completed / pending",
		t: "dropdown",
		o: ["Completed", "Pending"],
		by: "System",
		src: "calculated",
		vendor: true,
		dash: true,
		list: true,
		calc: {
			rules: [{
				when: filled(F("audit_actual_date")),
				value: val("Completed")
			}],
			else: val("Pending")
		}
	},
	{
		k: "audit_status",
		l: "Audit status",
		t: "dropdown",
		o: ["OK", "NG"],
		by: "PIC",
		vendor: true,
		dash: true,
		list: true
	},
	{
		k: "audit_obs_count",
		l: "Observations",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: {
			rules: [],
			else: {
				kind: "aggregate",
				fn: "count",
				sources: [{ table: "ng_observations" }]
			}
		}
	},
	{
		k: "audit_obs_open",
		l: "Observations not addressed",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: {
			rules: [],
			else: {
				kind: "aggregate",
				fn: "count",
				sources: [{ table: "ng_observations" }],
				where: {
					op: "OR",
					items: [ne(F("pic_decision"), K("Accept")), ne(F("pic_closure_decision"), K("Accept"))]
				}
			}
		}
	},
	{
		k: "audit_next_point_no",
		l: "Next observation number",
		t: "number",
		by: "System",
		src: "calculated",
		hidden: true,
		calc: {
			rules: [],
			else: {
				kind: "math",
				op: "+",
				left: F("audit_obs_count"),
				right: K(1)
			}
		}
	},
	{
		k: "audit_case_status",
		l: "Audit case status",
		t: "dropdown",
		o: ["Open", "Closed"],
		by: "System",
		src: "calculated",
		vendor: true,
		dash: true,
		list: true,
		hidden: true,
		calc: {
			rules: [
				{
					when: eq(F("audit_status"), K("OK")),
					value: val("Closed")
				},
				{
					when: AND(eq(F("audit_status"), K("NG")), gt(F("audit_obs_count"), K(0)), eq(F("audit_obs_open"), K(0))),
					value: val("Closed")
				},
				{
					when: eq(F("audit_status"), K("NG")),
					value: val("Open")
				}
			],
			else: val("")
		}
	},
	{
		k: "ng_observations",
		l: "NG observations",
		t: "table",
		by: "Vendor",
		val: true,
		addRowsBy: ["PIC"],
		frules: [{
			when: eq(F("audit_status"), K("NG")),
			action: "show"
		}, {
			when: eq(F("audit_status"), K("NG")),
			action: "makeMandatory"
		}],
		rowNoun: "observation",
		cols: [
			{
				key: "point_no",
				label: "#",
				type: "number",
				enteredBy: "System",
				autoFill: {
					from: "field",
					key: "audit_next_point_no"
				}
			},
			{
				key: "raised_by",
				label: "Raised by",
				type: "text",
				enteredBy: "System",
				autoFill: { from: "author" }
			},
			{
				key: "obs_status",
				label: "Status",
				type: "dropdown",
				options: [
					"Awaiting action plan",
					"Plan sent back",
					"Plan awaiting MSIL",
					"Plan accepted: vendor to close",
					"Closure awaiting MSIL",
					"Closure rejected",
					"New target date given",
					"Closed on time",
					"Closed late"
				],
				enteredBy: "System",
				calc: {
					rules: [
						{
							when: AND(OBS_ADDRESSED, OR(blank(F("closure_date")), lt(F("closure_date"), OFFSET(F("revised_target_date"), 1)), AND(blank(F("revised_target_date")), lt(F("closure_date"), OFFSET(F("target_date"), 1))))),
							value: val("Closed on time")
						},
						{
							when: OBS_ADDRESSED,
							value: val("Closed late")
						},
						{
							when: AND(eq(F("pic_decision"), K("Accept")), eq(F("action_status"), K("Closed"))),
							value: val("Closure awaiting MSIL")
						},
						{
							when: AND(eq(F("pic_decision"), K("Accept")), filled(F("pic_closure_remark"))),
							value: val("Closure rejected")
						},
						{
							when: AND(eq(F("pic_decision"), K("Accept")), filled(F("revised_target_date"))),
							value: val("New target date given")
						},
						{
							when: eq(F("pic_decision"), K("Accept")),
							value: val("Plan accepted: vendor to close")
						},
						{
							when: ge(F("_stage"), K(0)),
							value: val("Plan awaiting MSIL")
						},
						{
							when: filled(F("pic_remark")),
							value: val("Plan sent back")
						}
					],
					else: val("Awaiting action plan")
				}
			},
			{
				key: "observation",
				label: "NG observation",
				type: "longText",
				required: true,
				enteredBy: "PIC"
			},
			{
				key: "sap_ref",
				label: "From SAP",
				type: "text",
				enteredBy: "System",
				hiddenFromVendor: true,
				showRule: filled(F("sap_ref"))
			},
			{
				key: "action_plan",
				label: "Action plan",
				type: "longText",
				enteredBy: "Vendor",
				required: true
			},
			{
				key: "target_date",
				label: "Target date",
				type: "date",
				enteredBy: "Vendor",
				required: true
			},
			{
				key: "delay_reason",
				label: "Delay reason (target date after MRD)",
				type: "longText",
				enteredBy: "Vendor",
				showRule: gt(F("target_date"), MRD),
				requiredRule: gt(F("target_date"), MRD)
			},
			{
				key: "action_status",
				label: "Action Status",
				type: "dropdown",
				options: ["Closed"],
				enteredBy: "Vendor",
				fillAfterSubmit: true
			},
			{
				key: "closure_remarks",
				label: "Closure Remarks",
				type: "longText",
				enteredBy: "Vendor",
				fillAfterSubmit: true,
				showRule: eq(F("action_status"), K("Closed")),
				requiredRule: eq(F("action_status"), K("Closed"))
			},
			{
				key: "closure_date",
				label: "Closure Date",
				type: "date",
				enteredBy: "System",
				showRule: eq(F("action_status"), K("Closed")),
				stampOnSubmitOf: "action_status"
			},
			{
				key: "revised_target_date",
				label: "New target date",
				type: "date",
				enteredBy: "Vendor",
				fillAfterSubmit: true,
				showRule: OR(OBS_CLOSURE_REJECTED, filled(F("revised_target_date"))),
				requiredRule: OBS_CLOSURE_REJECTED
			},
			{
				key: "vendor_comment",
				label: "Vendor comment",
				type: "longText",
				enteredBy: "Vendor",
				fillAfterSubmit: true,
				showRule: OR(OBS_CLOSURE_REJECTED, filled(F("vendor_comment"))),
				requiredRule: OBS_CLOSURE_REJECTED
			},
			{
				key: "pic_decision",
				label: PLAN_DECISION.label,
				optionLabels: PLAN_DECISION.optionLabels,
				type: "dropdown",
				options: ACCEPT_REJECT,
				enteredBy: "PIC",
				required: true
			},
			{
				key: "pic_remark",
				label: "PIC remark",
				type: "longText",
				enteredBy: "PIC",
				showWhen: {
					column: "pic_decision",
					equals: ["Reject"]
				},
				requiredWhen: {
					column: "pic_decision",
					equals: ["Reject"]
				}
			},
			{
				key: "pic_closure_decision",
				label: CLOSURE_DECISION.label,
				optionLabels: CLOSURE_DECISION.optionLabels,
				type: "dropdown",
				options: ACCEPT_REJECT,
				enteredBy: "PIC",
				required: true,
				showRule: OR(eq(F("action_status"), K("Closed")), filled(F("pic_closure_decision")))
			},
			{
				key: "pic_closed_on",
				label: "PIC closed on",
				altLabel: {
					when: eq(F("pic_closure_decision"), K("Reject")),
					label: "PIC checked on"
				},
				type: "date",
				enteredBy: "PIC",
				showRule: filled(F("pic_closure_decision")),
				stampDateWhen: filled(F("pic_closure_decision"))
			},
			{
				key: "pic_closure_remark",
				label: "PIC closure comment",
				type: "longText",
				enteredBy: "PIC",
				showRule: OR(filled(F("pic_closure_decision")), filled(F("pic_closure_remark"))),
				clearWhenChanged: ["pic_closure_decision"],
				requiredWhen: {
					column: "pic_closure_decision",
					equals: ["Reject"]
				}
			}
		],
		rowReview: {
			stages: [{
				role: "PIC",
				decisionColumn: "pic_decision",
				acceptValue: "Accept",
				rejectValue: "Reject",
				columns: ["pic_remark"],
				commentColumn: "pic_remark",
				rejectTo: [{
					label: "Send back to Vendor",
					to: "Vendor"
				}],
				clearOnReject: [
					"action_status",
					"closure_remarks",
					"closure_date"
				]
			}, {
				role: "PIC",
				decisionColumn: "pic_closure_decision",
				acceptValue: "Accept",
				rejectValue: "Reject",
				columns: ["pic_closed_on", "pic_closure_remark"],
				commentColumn: "pic_closure_remark",
				rejectTo: [{
					label: "Send back to Vendor",
					to: "Vendor"
				}],
				waitFor: {
					column: "action_status",
					equals: ["Closed"]
				},
				reopenColumns: [
					"action_status",
					"closure_remarks",
					"closure_date",
					"revised_target_date",
					"vendor_comment"
				]
			}],
			approveWhenClosed: false,
			reviewerAddsRows: true,
			sendEachRow: true,
			mustChangeOnResend: ["action_plan"],
			fillerEditsWhilePending: true
		},
		rowStatus: {
			column: "obs_status",
			tones: {
				"Awaiting action plan": "neutral",
				"Plan sent back": "warning",
				"Plan awaiting MSIL": "accent",
				"Plan accepted: vendor to close": "accent",
				"Closure awaiting MSIL": "accent",
				"Closure rejected": "warning",
				"New target date given": "accent",
				"Closed on time": "success",
				"Closed late": "warning"
			}
		}
	}
];
const HOMOLOG_APPLICABLE = eq(F("homologation_applicable"), K("Y"));
const REG_MARKING = AND(HOMOLOG_APPLICABLE, eq(F("regulatory_marking_applicable"), K("Y")));
const CAM = "camera_status";
/** Camera available = No: the camera journey (the status table) applies. Yes ends it there. */
const CAM_NEEDED = AND(REG_MARKING, eq(F("camera_available"), K("N")));
const YES_NO = ["Yes", "No"];
const rConsideredNo = eq(F("considered"), K("No"));
const rTypeShown = eq(F("considered"), K("Yes"));
const rImplNo = eq(F("implemented"), K("No"));
const rDelayed = OR(eq(F("msil_verification"), K("Not implemented")), AND(rImplNo, filled(F("impl_target_date")), lt(F("impl_target_date"), TODAY)), AND(rConsideredNo, filled(F("consider_target_date")), lt(F("consider_target_date"), TODAY)));
const last = (col) => F(`${CAM}.${col}`);
const HOMOLOG_DEVIATION_WHEN = AND(CAM_NEEDED, OR(AND(eq(last("considered"), K("No")), OR(blank(last("consider_target_date")), gt(last("consider_target_date"), MRD))), AND(eq(last("implemented"), K("No")), eq(last("msil_verification"), K("Not implemented"))), AND(filled(F(CAM)), gt(TODAY, MRD), ne(last("msil_verification"), K("Implemented")))));
const homShow = (when) => [{
	when,
	action: "show"
}, {
	when,
	action: "makeMandatory"
}];
/** Open while marking applies, a cycle exists and the camera is not verified Implemented (nor closed by a deviation). */
const CAM_OPEN = AND(CAM_NEEDED, filled(F(CAM)), ne(last("msil_verification"), K("Implemented")), OR(blank(F("deviation_raised")), eq(F("deviation_raised"), K("No"))));
const CAM_NEXT_CYCLE = AND(CAM_NEEDED, filled(last("revised_target_date")), ne(last("msil_verification"), K("Implemented")));
/** MSIL found it not implemented and the vendor has not yet given the revised plan. */
const CAM_NOT_IMPLEMENTED = AND(CAM_NEEDED, eq(last("msil_verification"), K("Not implemented")), blank(last("revised_target_date")));
/**
* The vendor's turn: the PIC marked homologation and regulatory marking applicable and the vendor has not yet said
* whether the camera is available / considered, or MSIL found it not implemented (the vendor owes the revised plan).
*/
const CAM_VENDOR_NEEDED = OR(AND(REG_MARKING, blank(F("camera_available"))), AND(CAM_NEEDED, blank(last("considered"))), CAM_NOT_IMPLEMENTED);
/** Approve: not applicable (homologation or marking N), the camera is available, or the camera case is closed (verified, or by a deviation). */
const HOMOLOG_DONE = OR(eq(F("homologation_applicable"), K("N")), AND(HOMOLOG_APPLICABLE, eq(F("regulatory_marking_applicable"), K("N"))), AND(REG_MARKING, eq(F("camera_available"), K("Y"))), eq(F("camera_case_status"), K("Closed")));
const DELAY_REASONS = [
	"Camera already planned but delay in implementation",
	"SC approval pending",
	"SC approved, vendor implementation pending"
];
const HOMOLOG_CONFIG = {
	fields: [
		{
			k: "homologation_applicable",
			l: "Homologation applicable",
			t: "yesNo",
			by: "PIC",
			req: true,
			vendor: true,
			dash: true,
			list: true
		},
		{
			k: "regulatory_marking_applicable",
			l: "Regulatory marking applicable",
			t: "yesNo",
			by: "PIC",
			vendor: true,
			frules: homShow(HOMOLOG_APPLICABLE)
		},
		{
			k: "camera_available",
			l: "Camera available",
			t: "yesNo",
			by: "Vendor",
			val: true,
			vendor: true,
			frules: [...homShow(REG_MARKING), {
				when: REG_MARKING,
				action: "makeEditable"
			}]
		},
		{
			k: CAM,
			l: "Camera status",
			t: "table",
			by: "Vendor",
			val: true,
			minRows: 1,
			maxRows: 1,
			logRows: true,
			rowNoun: "cycle",
			lockEarlierRows: true,
			groupTitles: {
				first: "Camera check",
				next: "Camera check"
			},
			nextRow: { when: CAM_NEXT_CYCLE },
			frules: [...homShow(CAM_NEEDED), {
				when: CAM_NEEDED,
				action: "makeEditable"
			}],
			cols: [
				{
					key: "considered",
					label: "Camera already considered",
					type: "dropdown",
					options: YES_NO,
					required: true
				},
				{
					key: "consider_target_date",
					label: "Target date",
					type: "date",
					showRule: rConsideredNo,
					requiredRule: rConsideredNo
				},
				{
					key: "consider_remarks",
					label: "Remarks",
					type: "text",
					showRule: rConsideredNo
				},
				{
					key: "camera_type",
					label: "Camera type",
					type: "dropdown",
					options: ["OCR", "Image"],
					showRule: rTypeShown,
					requiredRule: rTypeShown
				},
				{
					key: "implemented",
					label: "Camera implemented",
					type: "dropdown",
					options: YES_NO,
					showRule: filled(F("camera_type")),
					requiredRule: filled(F("camera_type"))
				},
				{
					key: "impl_target_date",
					label: "Target date (implementation)",
					type: "date",
					showRule: rImplNo,
					requiredRule: rImplNo
				},
				{
					key: "msil_verification",
					label: "MSIL verification completed",
					type: "dropdown",
					options: ["Implemented", "Not implemented"],
					enteredBy: "PIC",
					showRule: eq(F("implemented"), K("Yes"))
				},
				{
					key: "delay_category",
					label: "Reason for delay",
					type: "dropdown",
					options: DELAY_REASONS,
					showRule: rDelayed,
					requiredRule: rDelayed
				},
				{
					key: "reason_for_delay",
					label: "Reason for delay (details)",
					type: "text",
					showRule: rDelayed
				},
				{
					key: "action_plan",
					label: "Action plan",
					type: "text",
					showRule: rDelayed,
					requiredRule: rDelayed
				},
				{
					key: "revised_target_date",
					label: "Revised target date",
					type: "date",
					showRule: rDelayed,
					requiredRule: rDelayed
				}
			]
		},
		{
			k: "camera_case_status",
			l: "Camera case status",
			t: "dropdown",
			o: ["Open", "Closed"],
			by: "System",
			src: "calculated",
			vendor: true,
			dash: true,
			list: true,
			hidden: true,
			calc: {
				rules: [{
					when: CAM_OPEN,
					value: val("Open")
				}, {
					when: AND(CAM_NEEDED, filled(F(CAM))),
					value: val("Closed")
				}],
				else: val("")
			}
		},
		{
			k: "msil_verification_latest",
			l: "MSIL verification (latest)",
			t: "dropdown",
			o: ["Implemented", "Not implemented"],
			by: "System",
			src: "calculated",
			vendor: true,
			dash: true,
			list: true,
			hidden: true,
			calc: {
				rules: [],
				else: {
					kind: "operand",
					operand: last("msil_verification")
				}
			}
		},
		{
			k: "deviation_raised",
			l: "Deviation raised",
			t: "dropdown",
			o: [
				"Yes",
				"No",
				"Not applicable"
			],
			by: "PIC"
		},
		{
			k: "e_doc_number",
			l: "E-Doc number",
			t: "text",
			by: "PIC",
			search: true
		},
		{
			k: "e_doc_approval_status",
			l: "E-Doc approval status",
			t: "dropdown",
			o: [
				"Approved",
				"Under approval",
				"Rejected"
			],
			by: "PIC",
			dash: true
		}
	],
	approveWhen: HOMOLOG_DONE,
	approveHint: "Approve appears once marking is not applicable, the camera is available, or MSIL verification says Implemented (or the deviation is answered).",
	sendBackWhen: {
		when: CAM_VENDOR_NEEDED,
		comment: "Homologation marking: give camera available and the camera status (or, after \"Not implemented\", the reason for delay, action plan and revised target date), then submit."
	},
	delayPopup: false,
	deviation: {
		when: HOMOLOG_DEVIATION_WHEN,
		title: "Deviation — homologation camera",
		message: "The camera is not considered with a target date by the MRD, or it is not implemented and MSIL verification says Not implemented, or it is still not implemented after the MRD. Was a deviation raised? If Yes, enter the E-Doc number and its approval status.",
		edocField: "e_doc_number",
		statusField: "e_doc_approval_status",
		raisedField: "deviation_raised",
		manualStatus: true,
		fetchStatus: false,
		popupOnly: false,
		approvalChain: false,
		enteredBy: "PIC"
	}
};
const P1 = "1 · Part setup";
const P2 = "2 · Verification cycles";
const P5 = "3 · Result";
const NG_STATUSES = [
	"OK",
	"Capacity NG",
	"Quality NG",
	"Both NG"
];
const CAP_CM$1 = [
	"Additional facility installed",
	"Additional working hours (not three shifts)",
	"Additional shift (\"third shift\")",
	"Already working in three shifts",
	"Process optimisation",
	"Additional manpower deployed",
	"Vendor efficiency more than 80%",
	"Others"
];
const QUAL_CM$1 = [
	"Part correction",
	"Process correction",
	"Both"
];
const MSIL_SCOPE = eq(F("msil_scope"), K("MSIL scope"));
const SELF = "ppvt_self";
const MSIL = "ppvt_msil";
const CYCLES = "reverification_cycles";
const PIC_FINAL = AND(MSIL_SCOPE, filled(F(`${MSIL}.overall_status`)));
const finalOf = (col) => ({
	rules: [{
		when: PIC_FINAL,
		value: {
			kind: "operand",
			operand: F(`${MSIL}.${col}`)
		}
	}],
	else: {
		kind: "operand",
		operand: F(`${SELF}.${col}`)
	}
});
const FINAL = F("final_ppvt_status");
const fNg = AND(filled(FINAL), ne(FINAL, K("OK")));
const fCap = OR(eq(FINAL, K("Capacity NG")), eq(FINAL, K("Both NG")));
const fQual = OR(eq(FINAL, K("Quality NG")), eq(FINAL, K("Both NG")));
const rCap = eq(F("capacity_status"), K("NG"));
const rQual = eq(F("quality_status"), K("NG"));
const vCap = OR(rCap, AND(PIC_FINAL, fCap));
const vQual = OR(rQual, AND(PIC_FINAL, fQual));
const REQ = F(`${CYCLES}.requirement`);
const ACTING = OR(eq(F("requirement"), K("Re-PPVT")), eq(F("requirement"), K("Countermeasure Verification")));
const CLASSIFIED = AND(filled(REQ), eq(F("cycle_rows"), F("ppvt_rows")));
const NEW_CYCLE = AND(fNg, AND(OR(AND(ne(FINAL, K("Capacity NG")), ne(FINAL, K("Both NG"))), filled(F(`${SELF}.capacity_target_date`))), OR(AND(ne(FINAL, K("Quality NG")), ne(FINAL, K("Both NG"))), filled(F(`${SELF}.quality_target_date`)))), CLASSIFIED, OR(eq(REQ, K("Re-PPVT")), eq(REQ, K("Countermeasure Verification"))));
const CASE_CLOSED = eq(F("ppvt_case_status"), K("Closed"));
const show = (when) => [{
	when,
	action: "show"
}];
const countOf = (table) => ({
	rules: [],
	else: {
		kind: "aggregate",
		fn: "count",
		sources: [{ table }]
	}
});
const measureCols = () => [
	{
		key: "volume_current",
		label: "Volume / day — this model",
		type: "number",
		required: true
	},
	{
		key: "volume_other",
		label: "Volume / day — other model (shared line)",
		type: "number"
	},
	{
		key: "volume_total",
		label: "Total volume required / day",
		type: "number",
		enteredBy: "System",
		calc: { rules: [{
			when: AND(filled(F("volume_current")), filled(F("volume_other"))),
			value: {
				kind: "math",
				op: "+",
				left: F("volume_current"),
				right: F("volume_other")
			}
		}, {
			when: filled(F("volume_current")),
			value: {
				kind: "operand",
				operand: F("volume_current")
			}
		}] }
	},
	{
		key: "capacity_observed",
		label: "Capacity observed / day (actual volume / 16 hrs at 80% efficiency)",
		type: "number",
		required: true
	},
	{
		key: "capacity_status",
		label: "Capacity status",
		type: "dropdown",
		options: ["OK", "NG"],
		enteredBy: "System",
		calc: { rules: [{
			when: AND(filled(F("capacity_observed")), filled(F("volume_total")), ge(F("capacity_observed"), F("volume_total"))),
			value: val("OK")
		}, {
			when: AND(filled(F("capacity_observed")), filled(F("volume_total"))),
			value: val("NG")
		}] }
	},
	{
		key: "quality_status",
		label: "Quality status",
		type: "dropdown",
		options: ["OK", "NG"],
		required: true
	},
	{
		key: "overall_status",
		label: "Overall PPVT status",
		type: "dropdown",
		options: NG_STATUSES,
		enteredBy: "System",
		calc: { rules: [
			{
				when: AND(rCap, rQual),
				value: val("Both NG")
			},
			{
				when: AND(rCap, eq(F("quality_status"), K("OK"))),
				value: val("Capacity NG")
			},
			{
				when: AND(eq(F("capacity_status"), K("OK")), rQual),
				value: val("Quality NG")
			},
			{
				when: AND(eq(F("capacity_status"), K("OK")), eq(F("quality_status"), K("OK"))),
				value: val("OK")
			}
		] }
	}
];
const shortageOf = (when) => ({
	key: "shortage",
	label: "Shortage / day (observed − total)",
	type: "number",
	enteredBy: "System",
	showRule: when,
	calc: { rules: [{
		when: AND(filled(F("capacity_observed")), filled(F("volume_total"))),
		value: {
			kind: "math",
			op: "-",
			left: F("capacity_observed"),
			right: F("volume_total")
		}
	}] }
});
const SELF_COLS = [
	...measureCols().slice(0, 4),
	{
		key: "target_date",
		label: "PPVT target date",
		type: "date",
		required: true
	},
	...measureCols().slice(4),
	{
		key: "capacity_issue",
		label: "Capacity NG issue",
		type: "longText",
		showRule: vCap,
		requiredRule: rCap
	},
	shortageOf(vCap),
	{
		key: "capacity_action_plan",
		label: "Capacity action plan",
		type: "longText",
		showRule: vCap,
		requiredRule: vCap
	},
	{
		key: "capacity_target_date",
		label: "Capacity target date",
		type: "date",
		showRule: vCap,
		requiredRule: vCap
	},
	{
		key: "quality_issue",
		label: "Quality issue (point-wise)",
		type: "longText",
		showRule: vQual,
		requiredRule: rQual
	},
	{
		key: "quality_action_plan",
		label: "Quality action plan",
		type: "longText",
		showRule: vQual,
		requiredRule: vQual
	},
	{
		key: "rejection_pct",
		label: "Rejection %",
		type: "number",
		showRule: vQual,
		requiredRule: rQual
	},
	{
		key: "quality_target_date",
		label: "Quality target date",
		type: "date",
		showRule: vQual,
		requiredRule: vQual
	}
];
const MSIL_COLS = [
	...measureCols(),
	{
		key: "capacity_issue",
		label: "Capacity NG issue",
		type: "longText",
		showRule: rCap,
		requiredRule: rCap
	},
	shortageOf(rCap),
	{
		key: "quality_issue",
		label: "Quality issue (point-wise)",
		type: "longText",
		showRule: rQual,
		requiredRule: rQual
	},
	{
		key: "rejection_pct",
		label: "Rejection %",
		type: "number",
		showRule: rQual,
		requiredRule: rQual
	}
];
const PPVT_CONFIG = {
	name: "PPVT confirmation",
	fields: [
		{
			k: "qa_department",
			l: "QA department",
			t: "text",
			by: "System",
			src: "calculated",
			vendor: true,
			section: P1,
			calc: {
				rules: [],
				else: {
					kind: "operand",
					operand: {
						kind: "part",
						attr: "section"
					}
				}
			}
		},
		{
			k: "sc",
			l: "SC",
			t: "text",
			by: "System",
			src: "calculated",
			vendor: true,
			section: P1,
			calc: {
				rules: [],
				else: {
					kind: "operand",
					operand: {
						kind: "part",
						attr: "attrs.supply_chain_dept"
					}
				}
			}
		},
		{
			k: "msil_scope",
			l: "MSIL scope or Vendor scope",
			t: "dropdown",
			o: ["Vendor scope", "MSIL scope"],
			by: "PIC",
			section: P1,
			dash: true,
			list: true,
			hiddenFrom: { roles: ["Vendor"] }
		},
		{
			k: "ppvt_rows",
			l: "PPVT cycles",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: countOf(SELF)
		},
		{
			k: "cycle_rows",
			l: "Classified cycles",
			t: "number",
			by: "System",
			src: "calculated",
			hidden: true,
			calc: countOf(CYCLES)
		},
		{
			k: SELF,
			l: "PPVT details — Vendor",
			t: "table",
			by: "Vendor",
			val: true,
			section: P2,
			maxRows: 1,
			logRows: true,
			layout: "form",
			rowNoun: "PPVT",
			lockEarlierRows: true,
			groupTitles: {
				first: "PPVT",
				next: "Re-PPVT {n}"
			},
			nextRow: {
				when: NEW_CYCLE,
				sendBack: "Next verification cycle: repeat the PPVT (steps 1 and 2) and enter the fresh results."
			},
			cols: SELF_COLS
		},
		{
			k: "ppvt_status",
			l: "PPVT status",
			t: "dropdown",
			o: ["Not Done", "Done"],
			by: "System",
			src: "calculated",
			vendor: true,
			dash: true,
			list: true,
			section: P2,
			calc: {
				rules: [{
					when: filled(F(`${SELF}.overall_status`)),
					value: val("Done")
				}],
				else: val("Not Done")
			}
		},
		{
			k: MSIL,
			l: "PPVT — MSIL PIC check",
			t: "table",
			by: "PIC",
			section: P2,
			maxRows: 1,
			logRows: true,
			layout: "form",
			rowNoun: "check",
			lockEarlierRows: true,
			nextRow: { when: AND(MSIL_SCOPE, NEW_CYCLE) },
			showUnderGroupsOf: SELF,
			groupOffset: 0,
			compareWith: SELF,
			hiddenFrom: { roles: ["Vendor"] },
			frules: [...show(MSIL_SCOPE), {
				when: MSIL_SCOPE,
				action: "makeEditable"
			}],
			cols: MSIL_COLS
		},
		{
			k: CYCLES,
			l: "PIC classification",
			t: "table",
			by: "PIC",
			alsoBy: ["Vendor"],
			vendor: true,
			section: P2,
			logRows: true,
			layout: "form",
			rowNoun: "classification",
			maxRows: 1,
			lockEarlierRows: true,
			showUnderGroupsOf: SELF,
			groupOffset: 0,
			nextRow: { when: AND(fNg, lt(F("cycle_rows"), F("ppvt_rows"))) },
			hiddenFrom: {
				roles: ["Vendor"],
				when: AND(ne(REQ, K("Re-PPVT")), ne(REQ, K("Countermeasure Verification")))
			},
			frules: [...show(OR(fNg, filled(F(CYCLES)))), {
				when: OR(fNg, filled(F(CYCLES))),
				action: "makeEditable"
			}],
			cols: [
				{
					key: "requirement",
					label: "Requirement (Re-PPVT / Countermeasure Verification / OK As It Is)",
					type: "dropdown",
					options: [
						"Re-PPVT",
						"Countermeasure Verification",
						"OK As It Is"
					],
					enteredBy: "PIC",
					hiddenFromVendor: true
				},
				{
					key: "current_status",
					label: "Current status (description)",
					type: "longText",
					enteredBy: "PIC",
					hiddenFromVendor: true
				},
				{
					key: "capacity_cm_category",
					label: "Capacity NG c/m category",
					type: "dropdown",
					options: CAP_CM$1,
					enteredBy: "PIC",
					hiddenFromVendor: true,
					showRule: fCap
				},
				{
					key: "quality_concern_category",
					label: "Quality NG c/m category",
					type: "dropdown",
					options: QUAL_CM$1,
					enteredBy: "PIC",
					hiddenFromVendor: true,
					showRule: fQual
				},
				{
					key: "case_status",
					label: "Current status for PPVT NG case",
					type: "dropdown",
					options: ["Open", "Closed"],
					enteredBy: "PIC",
					hiddenFromVendor: true
				},
				{
					key: "target_date_if_pending",
					label: "Target date (if pending)",
					type: "date",
					enteredBy: "Vendor",
					showRule: ACTING
				},
				{
					key: "capacity_impl_date",
					label: "Actual date for capacity NG c/m",
					type: "date",
					enteredBy: "Vendor",
					showRule: AND(fCap, ACTING)
				},
				{
					key: "quality_impl_date",
					label: "Actual date for quality NG c/m",
					type: "date",
					enteredBy: "Vendor",
					showRule: AND(fQual, ACTING)
				}
			]
		},
		{
			k: "vendor_accuracy",
			l: "Vendor accuracy %",
			t: "percent",
			by: "System",
			src: "calculated",
			dash: true,
			section: P5,
			hiddenFrom: { roles: ["Vendor"] },
			frules: show(PIC_FINAL),
			calc: { rules: [{
				when: PIC_FINAL,
				value: {
					kind: "matchPct",
					pairs: [
						"volume_current",
						"volume_other",
						"capacity_observed",
						"capacity_status",
						"quality_status",
						"overall_status",
						"shortage",
						"rejection_pct"
					].map((c) => [`${SELF}.${c}`, `${MSIL}.${c}`])
				}
			}] }
		},
		{
			k: "final_ppvt_status",
			l: "Final PPVT status",
			t: "dropdown",
			o: NG_STATUSES,
			by: "System",
			src: "calculated",
			vendor: true,
			dash: true,
			list: true,
			section: P5,
			hiddenFrom: {
				roles: ["Vendor"],
				when: OR(blank(FINAL), eq(FINAL, F(`${SELF}.overall_status`)))
			},
			calc: finalOf("overall_status")
		},
		{
			k: "final_ppvt_result",
			l: "Final PPVT result",
			t: "dropdown",
			o: ["OK", "NG"],
			by: "System",
			src: "calculated",
			dash: true,
			list: true,
			section: P5,
			hiddenFrom: { roles: ["Vendor"] },
			calc: { rules: [{
				when: eq(FINAL, K("OK")),
				value: val("OK")
			}, {
				when: fNg,
				value: val("NG")
			}] }
		},
		{
			k: "final_shortage_per_day",
			l: "Final shortage / day",
			t: "number",
			by: "System",
			src: "calculated",
			dash: true,
			section: P5,
			hiddenFrom: { roles: ["Vendor"] },
			calc: finalOf("shortage"),
			frules: show(fCap)
		},
		{
			k: "ppvt_case_status",
			l: "PPVT case status",
			t: "dropdown",
			o: [
				"Not done",
				"Open",
				"Closed"
			],
			by: "System",
			src: "calculated",
			vendor: true,
			dash: true,
			list: true,
			section: P5,
			calc: {
				rules: [
					{
						when: AND(eq(FINAL, K("OK")), OR(ne(F("msil_scope"), K("MSIL scope")), filled(F(`${MSIL}.overall_status`)))),
						value: val("Closed")
					},
					{
						when: AND(fNg, CLASSIFIED, eq(REQ, K("OK As It Is"))),
						value: val("Closed")
					},
					{
						when: AND(fNg, CLASSIFIED, eq(F(`${CYCLES}.case_status`), K("Closed"))),
						value: val("Closed")
					},
					{
						when: AND(blank(FINAL), lt(F("ppvt_rows"), K(2))),
						value: val("Not done")
					}
				],
				else: val("Open")
			}
		}
	],
	lockWhen: CASE_CLOSED,
	approveWhen: ne(F("ppvt_case_status"), K("Open")),
	sendBackWhen: {
		when: AND(PIC_FINAL, OR(AND(fCap, blank(F(`${SELF}.capacity_target_date`))), AND(fQual, blank(F(`${SELF}.quality_target_date`))))),
		comment: "MSIL PPVT check found NG: give the action plan and target date(s), then submit."
	},
	testScenarios: [
		{
			id: "pv-1",
			name: "1 · Vendor scope, capacity and quality OK → Done and closed; no NG columns, no classification",
			mrd: "2027-01-15",
			today: "2026-11-30",
			input: {
				msil_scope: "Vendor scope",
				ppvt_self: [{
					volume_current: 675,
					volume_other: 100,
					capacity_observed: 800,
					target_date: "2026-11-20",
					quality_status: "OK"
				}]
			},
			expect: {
				values: {
					"ppvt_self.volume_total": 775,
					"ppvt_self.capacity_status": "OK",
					"ppvt_self.overall_status": "OK",
					ppvt_status: "Done",
					ppvt_case_status: "Closed",
					final_ppvt_result: "OK"
				},
				hidden: ["reverification_cycles", "ppvt_msil"]
			}
		},
		{
			id: "pv-2",
			name: "2 · Capacity NG + quality NG → Both NG; shortage 600 − 775 = −175; classification opens; case Open",
			mrd: "2027-01-15",
			today: "2026-11-30",
			input: { ppvt_self: [{
				volume_current: 675,
				volume_other: 100,
				capacity_observed: 600,
				quality_status: "NG"
			}] },
			expect: {
				values: {
					"ppvt_self.capacity_status": "NG",
					"ppvt_self.overall_status": "Both NG",
					"ppvt_self.shortage": -175,
					ppvt_case_status: "Open",
					final_ppvt_status: "Both NG"
				},
				visible: ["reverification_cycles"]
			}
		},
		{
			id: "pv-3",
			name: "3 · Capacity NG, quality OK → Capacity NG",
			mrd: "2027-01-15",
			today: "2026-11-30",
			input: { ppvt_self: [{
				volume_current: 675,
				volume_other: 100,
				capacity_observed: 600,
				quality_status: "OK"
			}] },
			expect: { values: { "ppvt_self.overall_status": "Capacity NG" } }
		},
		{
			id: "pv-4",
			name: "4 · Capacity OK, quality NG → Quality NG",
			mrd: "2027-01-15",
			today: "2026-11-30",
			input: { ppvt_self: [{
				volume_current: 675,
				volume_other: 100,
				capacity_observed: 800,
				quality_status: "NG"
			}] },
			expect: { values: {
				"ppvt_self.overall_status": "Quality NG",
				"ppvt_self.capacity_status": "OK"
			} }
		},
		{
			id: "pv-5",
			name: "5 · No shared line: total = this model's volume",
			mrd: "2027-01-15",
			today: "2026-11-30",
			input: { ppvt_self: [{
				volume_current: 675,
				capacity_observed: 675,
				quality_status: "OK"
			}] },
			expect: { values: {
				"ppvt_self.volume_total": 675,
				"ppvt_self.overall_status": "OK"
			} }
		},
		{
			id: "pv-6",
			name: "6 · MSIL scope: Vendor OK, PIC capacity NG → the PIC decides: Capacity NG, case Open",
			mrd: "2027-01-15",
			today: "2026-11-30",
			input: {
				msil_scope: "MSIL scope",
				ppvt_self: [{
					volume_current: 675,
					capacity_observed: 700,
					quality_status: "OK"
				}],
				ppvt_msil: [{
					volume_current: 675,
					capacity_observed: 600,
					quality_status: "OK"
				}]
			},
			expect: {
				values: {
					final_ppvt_status: "Capacity NG",
					final_ppvt_result: "NG",
					ppvt_case_status: "Open"
				},
				visible: ["reverification_cycles", "ppvt_msil"]
			}
		},
		{
			id: "pv-7",
			name: "7 · MSIL scope: Vendor quality NG, PIC OK → the PIC decides: closed",
			mrd: "2027-01-15",
			today: "2026-11-30",
			input: {
				msil_scope: "MSIL scope",
				ppvt_self: [{
					volume_current: 675,
					capacity_observed: 700,
					quality_status: "NG"
				}],
				ppvt_msil: [{
					volume_current: 675,
					capacity_observed: 700,
					quality_status: "OK"
				}]
			},
			expect: { values: {
				final_ppvt_status: "OK",
				ppvt_case_status: "Closed"
			} }
		},
		{
			id: "pv-8",
			name: "8 · NG cycle, PIC: OK As It Is → the case ends (closed)",
			mrd: "2027-01-15",
			today: "2026-11-30",
			input: {
				ppvt_self: [{
					volume_current: 675,
					capacity_observed: 800,
					quality_status: "NG",
					quality_target_date: "2026-12-10"
				}],
				reverification_cycles: [{ requirement: "OK As It Is" }]
			},
			expect: { values: {
				final_ppvt_result: "NG",
				ppvt_case_status: "Closed"
			} }
		},
		{
			id: "pv-9",
			name: "9 · Re-PPVT cycle OK → closed",
			mrd: "2027-01-15",
			today: "2026-11-30",
			input: {
				ppvt_self: [{
					volume_current: 675,
					capacity_observed: 800,
					quality_status: "NG",
					quality_target_date: "2026-12-10"
				}, {
					volume_current: 675,
					capacity_observed: 800,
					quality_status: "OK"
				}],
				reverification_cycles: [{ requirement: "Re-PPVT" }]
			},
			expect: { values: {
				final_ppvt_result: "OK",
				ppvt_case_status: "Closed",
				ppvt_rows: 2
			} }
		},
		{
			id: "pv-10",
			name: "10 · Countermeasure verification cycle started, not done yet → case Open",
			mrd: "2027-01-15",
			today: "2026-11-30",
			input: {
				ppvt_self: [{
					volume_current: 675,
					capacity_observed: 600,
					quality_status: "OK",
					capacity_target_date: "2026-12-10"
				}, {}],
				reverification_cycles: [{ requirement: "Countermeasure Verification" }]
			},
			expect: { values: {
				ppvt_case_status: "Open",
				ppvt_status: "Not Done"
			} }
		}
	]
};
/**
* Takes an activity's fields off the input form but keeps them as data-only (system-fed, for the dashboards), so the
* activity has no input screen. The Admin can put any of them back on the form, or add new ones, in the Builder.
*/
const asDataOnly = (specs) => specs.map((s) => ({
	...s,
	by: "System",
	src: !s.src || s.src === "manual" ? "sap" : s.src,
	val: false,
	req: false,
	dash: true,
	dataOnly: true
}));
const sheetFields = (id) => EPMP_ACTIVITIES.find((a) => a.id === id)?.fields ?? [];
/** Mark which of the activity's fields the vendor can see ('all' or a list of keys); vendor-entered fields are always visible. */
const vendorSees = (specs, keys) => specs.map((s) => keys === "all" || keys.includes(s.k) ? {
	...s,
	vendor: true
} : s);
/** `end` must be on or after `start` (both date fields of the form). */
function endAfterStart(id, end, start, endLabel, startLabel, severity = "block") {
	return {
		id,
		scope: "fields",
		left: [],
		op: ">=",
		right: [],
		type: "compare",
		field: end,
		compareTo: F(start),
		message: `${endLabel} must be on or after ${startLabel}`,
		severity
	};
}
const PP_FIELD_CONFIG = {
	"pp-9": PP9_CONFIG,
	"mpp-1": MPP1_CONFIG,
	"pp-1": { fields: vendorSees(PP1, "all") },
	"pp-2": {
		name: "Spec meeting confirmation",
		fields: PP2,
		vendorTimeline: true,
		validationRules: [
			endAfterStart("pp2-plan", "planned_finish_date", "planned_start_date", "Planned finish date", "Planned start date"),
			endAfterStart("pp2-sap", "sap_actual_end_date", "actual_start_date", "SAP actual end date", "Actual start date", "warn"),
			endAfterStart("pp2-enovia", "enovia_actual_end_date", "actual_start_date", "Enovia actual end date", "Actual start date", "warn")
		]
	},
	"pp-3": {
		fields: vendorSees(PP3, []),
		validationRules: [{
			id: "pp3-sum",
			scope: { tableField: "sor_categories" },
			left: [
				"agree",
				"disagree",
				"not_applicable"
			],
			op: "=",
			right: ["total"]
		}]
	},
	"pp-4": { fields: PP4 },
	"pp-5": { fields: vendorSees(PP5, "all") },
	"pp-6": {
		fields: PP6,
		showApplicability: true,
		validationRules: [
			{
				id: "pp6-sum",
				scope: "fields",
				left: [
					`${MIZ_TABLE}.accepted`,
					`${MIZ_TABLE}.rejected`,
					`${MIZ_TABLE}.pending`
				],
				op: "=",
				right: ["count_of_mizenboshi_items"]
			},
			endAfterStart("pp6-plan", "planned_end_date", "planned_start_date", "Planned end date", "Planned start date"),
			endAfterStart("pp6-actual", "actual_end_date", "actual_start_date", "Actual end date", "Actual start date")
		]
	},
	"pp-16": { fields: asDataOnly(sheetFields("pp-16")) },
	"mpp-11": { fields: asDataOnly(sheetFields("mpp-11")) },
	"mpp-5": {
		fields: MPP5,
		showApplicability: true,
		headline: {
			field: "audit_status",
			label: "Process audit",
			bad: ["NG"],
			good: ["OK"]
		},
		flow: { steps: [{
			stepIndex: 0,
			role: "PIC",
			label: "PIC: audit and closure",
			allowedOutcomes: ["Approve", "Edit"]
		}] },
		approveWhen: eq(F("audit_case_status"), K("Closed")),
		approveHint: "Close it once the audit is OK, or every NG observation has its plan and its closure approved.",
		approveLabel: "Close activity",
		ryg: {
			singleDay: { done: ["audit_actual_date"] },
			quality: { tables: [{
				table: "ng_observations",
				planned: ["target_date", "revised_target_date"],
				closedOn: ["closure_date"]
			}] }
		},
		dependsOn: [{
			activityId: "mpp-1",
			type: "FS",
			lagDays: 0,
			trials: ["MPP"]
		}]
	},
	"mpp-7": {
		...HOMOLOG_CONFIG,
		dependsOn: [{
			activityId: "mpp-1",
			type: "FS",
			lagDays: 0,
			trials: ["MPP"]
		}]
	},
	"sop-9": HOMOLOG_CONFIG,
	"sop-15": PPVT_CONFIG,
	"sop-16": { fields: asDataOnly(sheetFields("sop-16")) },
	"pp-10": {
		fields: vendorSees(PP10, "all"),
		validationRules: [{
			id: "pp10-ok",
			scope: "fields",
			left: ["ok_parameters"],
			op: "<=",
			right: ["total_parameters"]
		}]
	},
	"pp-11": {
		fields: vendorSees(PP11, [
			"first_inspection",
			"ng_rows",
			"reinspection"
		]),
		headline: {
			field: "inspection_status",
			label: "Part inspection",
			bad: ["NG"],
			good: ["OK"]
		},
		ryg: {
			singleDay: { done: ["@closed"] },
			quality: { tables: [{
				table: "ng_rows",
				planned: ["date", "pt_due"],
				closedOn: ["closed_on"]
			}] }
		},
		dependsOn: [{
			activityId: "pp-9",
			type: "FS",
			lagDays: 0,
			trials: ["PP"]
		}, {
			activityId: "mpp-1",
			type: "FS",
			lagDays: 0,
			trials: ["MPP", "SOP"]
		}],
		delayPopup: false,
		sendBackWhen: {
			when: VENDOR_NEEDED,
			comment: "Correction round: give the correction timeline and action plan for each NG point (add your own NG points too), then submit."
		},
		approveWhen: ne(F("case_status"), K("Open")),
		deviation: {
			when: NG_BEYOND_MRD,
			title: "Deviation — NG correction beyond MRD",
			message: "A correction timeline is beyond the MRD. Was a deviation raised? Enter its E-Doc number and the deviation approval status.",
			raisedField: "deviation_raised",
			edocField: "e_doc_number",
			statusField: "deviation_approval_status",
			enteredBy: "PIC",
			fetchStatus: false,
			manualStatus: true,
			approvalChain: false
		},
		testScenarios: [
			{
				id: "pi-1",
				name: "1 · Not applicable → reason required, nothing else shown",
				mrd: "2026-12-01",
				today: "2026-11-20",
				input: { inspection_applicability: "N" },
				expect: {
					visible: ["applicability_reason"],
					mandatory: ["applicability_reason"],
					hidden: [
						"first_inspection",
						"ng_rows",
						"reinspection"
					]
				}
			},
			{
				id: "pi-2",
				name: "2 · Vendor OK, PIC OK → case closed, no correction round",
				mrd: "2026-12-01",
				today: "2026-11-20",
				input: {
					inspection_applicability: "Y",
					inspection_target_date: "2026-09-26",
					first_inspection: [{
						vendor_date: "2026-09-24",
						ecn: "ECN-1",
						vendor_status: "OK",
						msil_date: "2026-09-25",
						msil_status: "OK"
					}]
				},
				expect: {
					hidden: [
						"ng_rows",
						"reinspection",
						"applicability_reason"
					],
					deviation: false,
					values: {
						inspection_status: "OK",
						case_status: "Closed",
						"first_inspection.match": "Yes"
					}
				}
			},
			{
				id: "pi-4",
				name: "4 · Vendor NG, PIC OK → the PIC decides: case closed; the vendor's points kept",
				mrd: "2026-12-01",
				today: "2026-11-20",
				input: {
					inspection_applicability: "Y",
					first_inspection: [{
						vendor_date: "2026-09-24",
						vendor_status: "NG",
						msil_date: "2026-09-25",
						msil_status: "OK"
					}],
					ng_rows: [{
						round: 1,
						raised_by: "Vendor",
						cat: "Dimension",
						obs: "Hole offset",
						date: "2026-10-11",
						plan: "Re-cut"
					}]
				},
				expect: {
					visible: ["ng_rows"],
					hidden: ["reinspection"],
					values: {
						inspection_status: "OK",
						case_status: "Closed",
						"first_inspection.match": "No"
					}
				}
			},
			{
				id: "pi-5",
				name: "5 · Vendor OK, PIC NG → round 1 opens (correction points required)",
				mrd: "2026-12-01",
				today: "2026-11-20",
				input: {
					inspection_applicability: "Y",
					first_inspection: [{
						vendor_date: "2026-09-24",
						vendor_status: "OK",
						msil_date: "2026-09-25",
						msil_status: "NG"
					}]
				},
				expect: {
					visible: ["ng_rows"],
					mandatory: ["ng_rows"],
					hidden: ["reinspection"],
					values: {
						inspection_status: "NG",
						case_status: "Open",
						current_round: 1,
						round_points: 0
					}
				}
			},
			{
				id: "pi-6",
				name: "6 · Round 1: a point not yet accepted → no re-inspection yet",
				mrd: "2026-12-01",
				today: "2026-11-20",
				input: {
					inspection_applicability: "Y",
					first_inspection: [{
						vendor_status: "NG",
						msil_status: "NG"
					}],
					ng_rows: [{
						round: 1,
						raised_by: "Vendor",
						cat: "Dimension",
						obs: "Hole offset",
						date: "2026-10-11",
						plan: "Re-cut",
						pic_decision: "Accept"
					}, {
						round: 1,
						raised_by: "PIC",
						cat: "Appearance",
						obs: "Scratch",
						date: "2026-10-12",
						plan: "Polish"
					}]
				},
				expect: {
					hidden: ["reinspection"],
					values: {
						round_points: 2,
						round_open: 1,
						reinspection_rows: 0
					}
				}
			},
			{
				id: "pi-7",
				name: "7 · Re-inspection 1 NG → round 2 (new points go to round 2)",
				mrd: "2026-12-01",
				today: "2026-11-20",
				input: {
					inspection_applicability: "Y",
					first_inspection: [{
						vendor_status: "NG",
						msil_status: "NG"
					}],
					ng_rows: [{
						round: 1,
						raised_by: "Vendor",
						cat: "Dimension",
						obs: "Hole offset",
						date: "2026-10-11",
						plan: "Re-cut",
						pic_decision: "Accept"
					}],
					reinspection: [{
						vendor_date: "2026-10-12",
						vendor_status: "OK",
						evidence: "r1.pdf",
						msil_date: "2026-10-13",
						msil_status: "NG"
					}]
				},
				expect: {
					visible: ["ng_rows", "reinspection"],
					values: {
						current_round: 2,
						round_points: 0,
						inspection_status: "NG",
						case_status: "Open",
						"reinspection.match": "No"
					}
				}
			},
			{
				id: "pi-7b",
				name: "7b · Re-inspection 1: vendor NG, PIC OK → the PIC decides: case closed",
				mrd: "2026-12-01",
				today: "2026-11-20",
				input: {
					inspection_applicability: "Y",
					first_inspection: [{
						vendor_status: "NG",
						msil_status: "NG"
					}],
					ng_rows: [{
						round: 1,
						raised_by: "Vendor",
						cat: "Dimension",
						obs: "Hole offset",
						date: "2026-10-11",
						plan: "Re-cut",
						pic_decision: "Accept"
					}],
					reinspection: [{
						vendor_date: "2026-10-12",
						vendor_status: "NG",
						evidence: "r1.pdf",
						msil_date: "2026-10-13",
						msil_status: "OK"
					}]
				},
				expect: { values: {
					inspection_status: "OK",
					case_status: "Closed",
					"reinspection.match": "No"
				} }
			},
			{
				id: "pi-8",
				name: "8 · A correction timeline beyond MRD → deviation pop-up (raised? first)",
				mrd: "2026-12-01",
				today: "2026-11-20",
				input: {
					inspection_applicability: "Y",
					first_inspection: [{
						vendor_status: "NG",
						msil_status: "NG"
					}],
					ng_rows: [{
						round: 1,
						raised_by: "Vendor",
						cat: "Dimension",
						obs: "Hole offset",
						date: "2026-10-11",
						plan: "Re-cut"
					}, {
						round: 1,
						raised_by: "PIC",
						cat: "Material",
						obs: "Grade change",
						date: "2026-12-10",
						plan: "New grade"
					}]
				},
				expect: {
					deviation: true,
					visible: ["deviation_raised"],
					mandatory: ["deviation_raised"],
					hidden: ["e_doc_number"],
					values: { correction_beyond_mrd: true }
				}
			},
			{
				id: "pi-8b",
				name: "8b · …deviation raised = Yes → E-Doc number and approval status required",
				mrd: "2026-12-01",
				today: "2026-11-20",
				input: {
					inspection_applicability: "Y",
					first_inspection: [{
						vendor_status: "NG",
						msil_status: "NG"
					}],
					ng_rows: [{
						round: 1,
						raised_by: "PIC",
						cat: "Material",
						obs: "Grade change",
						date: "2026-12-10",
						plan: "New grade"
					}],
					deviation_raised: "Yes"
				},
				expect: {
					deviation: true,
					visible: ["e_doc_number", "deviation_approval_status"],
					mandatory: ["e_doc_number", "deviation_approval_status"]
				}
			}
		],
		canReferenceOtherActivities: true,
		timelineTemplate: [
			{
				category: "Weld",
				offsets: [{
					milestoneId: "PP",
					subType: "Weld",
					minusDays: 60,
					endMinusDays: 20
				}, {
					milestoneId: "MPP",
					subType: "Weld",
					minusDays: 60,
					endMinusDays: 20
				}]
			},
			{
				category: "Engine",
				offsets: [{
					milestoneId: "PP",
					subType: "Engine",
					minusDays: 60,
					endMinusDays: 20
				}, {
					milestoneId: "MPP",
					subType: "Engine",
					minusDays: 60,
					endMinusDays: 20
				}]
			},
			{
				category: "PlasticAssy",
				offsets: [{
					milestoneId: "PP",
					subType: "Assembly",
					minusDays: 60,
					endMinusDays: 20
				}, {
					milestoneId: "MPP",
					subType: "Assembly",
					minusDays: 60,
					endMinusDays: 20
				}]
			},
			{
				category: "RubberAssy",
				offsets: [{
					milestoneId: "PP",
					subType: "Assembly",
					minusDays: 60,
					endMinusDays: 20
				}, {
					milestoneId: "MPP",
					subType: "Assembly",
					minusDays: 60,
					endMinusDays: 20
				}]
			},
			{
				category: "OtherAssy",
				offsets: [{
					milestoneId: "PP",
					subType: "Assembly",
					minusDays: 60,
					endMinusDays: 20
				}, {
					milestoneId: "MPP",
					subType: "Assembly",
					minusDays: 60,
					endMinusDays: 20
				}]
			}
		]
	}
};
//#endregion
//#region src/mock/ppCatalogueFields.ts
const PP_CATALOGUE_META = {
	"PP01": {
		"name": "Parts drawing confirmation in IBOM",
		"desc": "PIC confirms availability/completeness of parts drawings in IBOM before downstream QA execution.",
		"done": "All applicable drawings confirmed available in IBOM OR target date set for outstanding items."
	},
	"PP02": {
		"name": "Spec Meeting confirmation - OE Parts & accessory parts",
		"desc": "Pull and track spec meeting status from SAP.",
		"done": "Auto calculation by system on spec meeting completion in SAP."
	},
	"PP03": {
		"name": "SOR sharing and confirmation of SOR points",
		"desc": "Vendor captures and closes compliance/adherence points, deviations and approvals for SOR sharing and confirmation.",
		"done": "All SOR points addressed (Agreed / Alt Control / Approved deviation). No open Not Agreed points."
	},
	"PP04": {
		"name": "Tier 2 compilations (Red and New assessment check)",
		"desc": "Identify and assess Tier-2 suppliers and track their risk and audits.",
		"done": "All Red/New T2 suppliers assessed. Duplicate T2 entries de-duplicated."
	},
	"PP05": {
		"name": "New Tier 2 assessment confirmation",
		"desc": "PIC manually captures the assessment status of New T2 Vendors.",
		"done": "Audit Done count equals New T2 Total."
	},
	"PP06": {
		"name": "Newness confirmation: Mizenboshi and Process Benchmarking status",
		"desc": "PIC captures study outcomes and closes engineering actions for Mizenboshi and Process Benchmarking.",
		"done": "All Mizenboshi items accepted or rejected by EN. All PB observations resolved."
	},
	"PP07": {
		"name": "DMU Data study status (ECR Status)",
		"desc": "Capture DMU (Digital Mockup) study outcomes and close engineering actions.",
		"done": "DMU completed or Not Applicable. All open points resolved."
	},
	"PP08": {
		"name": "SES NR Status (Drawing Study + ECR initiation)",
		"desc": "Capture study/parameter outcomes and close engineering actions for SES NR status.",
		"done": "All Not Available parameters have ECR raised, EN agreed, and implemented in drawing."
	},
	"PP09": {
		"name": "OT status",
		"desc": "Track OT milestone readiness and risk of delay against MRD.",
		"done": "OT actual date confirmed and PIC verification completed. Deviations approved if applicable."
	},
	"PP10": {
		"name": "Sheet metal part accuracy status",
		"desc": "Monitor quality result, deviation and correction status for sheet metal part accuracy.",
		"done": "All applicable parts at 100% accuracy OR deviations approved."
	},
	"PP11": {
		"name": "Part inspection with deviation status",
		"desc": "Track open deviations/concerns from vendor inspection through PIC validation to closure.",
		"done": "Inspection OK and PIC accepted. OR NG with approved deviation."
	},
	"PP12": {
		"name": "MISP Approval & uploading status",
		"desc": "Track Maruti Inspection Standard for Parts approval and upload status.",
		"done": "MISP Approved and shared with vendor."
	},
	"PP13": {
		"name": "Lab testing status",
		"desc": "Track lab testing plans, results, retests, and closure status.",
		"done": "All applicable tests passed (Accept/OK) or retested to closure. No open NG."
	},
	"PP14": {
		"name": "BCF status",
		"desc": "Track BCF (Body Checking Fixture) quality results, deviations, and correction status.",
		"done": "BCF status OK. OR NG with action plan completed and revised BCF confirmed."
	},
	"PP15": {
		"name": "Color Parts check status - spec confirmations as per IBOM",
		"desc": "Monitor quality result for color parts check — spec confirmations as per IBOM.",
		"done": "Lab test OK and colour comparison OK. All NG items resolved to closure."
	},
	"PP16": {
		"name": "Parts list with deviations & Special Parts list monitoring",
		"desc": "Track open deviations/concerns and special parts list from identification to verified closure.",
		"done": "All open deviations have E-Doc numbers and approved. Special parts list updated."
	}
};
//#endregion
//#region src/mock/ppvtDemo.ts
const PPVT_DEMO_ID = "sop-15d";
const OK_NG = ["OK", "NG"];
const ASKED = OR(eq(F("round_ok"), K("No")), filled(F("requirement")));
const NEXT = "next_cycle";
const base$1 = {
	mandatory: false,
	source: "manual",
	validatedBy: null,
	showOnDashboard: false
};
const formula = (expr, decimals = 2) => ({
	rules: [],
	else: {
		kind: "formula",
		expr,
		decimals
	}
});
const CAP_NG = oneOf(F("capacity_status"), ["NG"]);
const QUAL_NG = oneOf(F("quality_status"), ["NG"]);
/** An action plan is owed for capacity / quality: the vendor's own PPVT is NG, or the MSIL PPVT of the same round is. */
const CAP_PLAN = CAP_NG;
const QUAL_PLAN = QUAL_NG;
const CAP_CM = [
	"1.Additional Facility Installed",
	"2.Additional Working Hours but not three shift",
	"3. Additional Shift - \"Third SHIFT\"",
	"4.Already working in Three Shift Working",
	"5. process optimisation",
	"6. Additional manpower deployed",
	"7.Vendor efficiency more than 80%",
	"8. Others"
];
const QUAL_CM = [
	"Part Correction",
	"Process Correction",
	"Both"
];
/**
* A capacity / quality action (client, Dec 9 — as inspection): the vendor gives the action plan and target date; MSIL
* accepts it or sends it back (choosing the round's requirement with the acceptance). Accepted, the vendor marks it
* Closed (closure remarks; dated by the system). Client, Dec 10: no "Revise date". Closed after its target date: the
* reason for delay. Its status (as in Process audit) shows first: where it stands and whose move it is.
*/
const ACTION_STATES = [
	"Open",
	"Overdue",
	"Closed on time",
	"Closed late"
];
/**
* Client, Dec 10 (as Process audit): where the action stands and whose move it is, shown first in the action's block.
* The same words for the vendor and MSIL.
*/
const ACTION_STEPS = [
	"Awaiting action plan",
	"Plan awaiting MSIL",
	"Plan sent back",
	"Plan accepted: vendor to close",
	"Overdue",
	"Closed late: reason for delay owed",
	"Closed on time",
	"Closed late"
];
const STEP_TONES = {
	"Awaiting action plan": "warning",
	"Plan awaiting MSIL": "accent",
	"Plan sent back": "warning",
	"Plan accepted: vendor to close": "accent",
	"Overdue": "danger",
	"Closed late: reason for delay owed": "danger",
	"Closed on time": "success",
	"Closed late": "warning"
};
const actionFlow = (p, label, ng, cm) => {
	const plan = F(`${p}_action_plan`), target = F(`${p}_target_date`), status = F(`${p}_action_status`), closedOn = F(`${p}_closed_on`);
	const dec = F(`${p}_plan_decision`);
	const closed = eq(status, K("Closed"));
	const accepted = eq(dec, K("Accept"));
	const lateClosed = eq(F(`${p}_action_state`), K("Closed late"));
	const plain = (c) => c;
	return [
		{
			key: `${p}_step`,
			label: `${label} Action — status`,
			type: "dropdown",
			options: ACTION_STEPS,
			enteredBy: "System",
			showRule: ng,
			startRow: true,
			chipTones: STEP_TONES,
			calc: {
				rules: [
					{
						when: AND(ng, closed, filled(target), filled(closedOn), le(closedOn, target)),
						value: val("Closed on time")
					},
					{
						when: AND(ng, closed, filled(target), filled(closedOn), blank(F(`${p}_delay_remark`))),
						value: val("Closed late: reason for delay owed")
					},
					{
						when: AND(ng, closed),
						value: val("Closed late")
					},
					{
						when: AND(ng, accepted, filled(target), gt(TODAY, target)),
						value: val("Overdue")
					},
					{
						when: AND(ng, accepted),
						value: val("Plan accepted: vendor to close")
					},
					{
						when: AND(ng, eq(dec, K("Send back"))),
						value: val("Plan sent back")
					},
					{
						when: AND(ng, filled(plan), filled(target)),
						value: val("Plan awaiting MSIL")
					},
					{
						when: ng,
						value: val("Awaiting action plan")
					}
				],
				else: val("")
			}
		},
		plain({
			key: `${p}_action_plan`,
			label: `${label} Action Plan`,
			type: "longText",
			enteredBy: "Vendor",
			halfWidth: true,
			startRow: true,
			showRule: ng,
			requiredRule: ng,
			needsYouWhen: eq(dec, K("Send back")),
			tags: [{
				when: eq(dec, K("Send back")),
				label: "Sent back: change the plan",
				tone: "warning"
			}],
			lockRule: OR(closed, accepted),
			reopenWhen: AND(ne(status, K("Closed")), ne(dec, K("Accept")))
		}),
		plain({
			key: `${p}_target_date`,
			label: `${label} Action Target Date`,
			type: "date",
			enteredBy: "Vendor",
			showRule: ng,
			requiredRule: ng,
			needsYouWhen: eq(dec, K("Send back")),
			tags: [{
				when: eq(dec, K("Send back")),
				label: "Sent back: give a new date if needed",
				tone: "warning"
			}],
			lockRule: OR(closed, accepted),
			reopenWhen: AND(ne(status, K("Closed")), ne(dec, K("Accept")))
		}),
		{
			key: `${p}_first_target`,
			label: `${label} Original Target Date`,
			type: "date",
			enteredBy: "System",
			showRule: AND(ng, filled(F(`${p}_first_target`)), ne(F(`${p}_first_target`), target)),
			stampDateWhen: AND(ng, filled(target)),
			stampFrom: `${p}_target_date`
		},
		{
			key: `${p}_plan_decision`,
			finalOnSave: true,
			fillAfterSubmit: true,
			openInEarlierRows: true,
			label: `MSIL Review of ${label} Plan & Target Date`,
			type: "dropdown",
			options: ["Accept", "Send back"],
			choiceButtons: true,
			readLabels: {
				Accept: "Accepted",
				"Send back": "Sent back"
			},
			emptyText: "Plan awaiting MSIL",
			enteredBy: "PIC",
			showRule: AND(ng, filled(plan), filled(target)),
			requiredRule: AND(ng, filled(plan), filled(target)),
			clearWhenChanged: [`${p}_action_plan`, `${p}_target_date`]
		},
		{
			key: `${p}_plan_remark`,
			finalOnSave: true,
			fillAfterSubmit: true,
			openInEarlierRows: true,
			label: `MSIL Remark on ${label} Plan`,
			type: "longText",
			enteredBy: "PIC",
			showRule: AND(ng, eq(dec, K("Send back"))),
			requiredRule: AND(ng, eq(dec, K("Send back"))),
			clearWhenChanged: [`${p}_action_plan`, `${p}_target_date`]
		},
		{
			...cm,
			finalOnSave: true,
			requiredRule: AND(...cm.showRule ? [cm.showRule] : [], filled(plan), filled(target), ne(dec, K("Send back"))),
			lockRule: cm.lockRule ? OR(cm.lockRule, eq(dec, K("Send back"))) : eq(dec, K("Send back")),
			lockMessage: "Opens once the vendor gives the action plan and target date (and again after a plan sent back is given anew)."
		},
		{
			key: `${p}_action_status`,
			fillAfterSubmit: true,
			label: `${label} Action Status`,
			type: "dropdown",
			options: ["Closed"],
			enteredBy: "Vendor",
			showRule: AND(ng, OR(closed, accepted))
		},
		{
			key: `${p}_closure_remarks`,
			fillAfterSubmit: true,
			label: `${label} Closure Remarks`,
			type: "longText",
			enteredBy: "Vendor",
			showRule: AND(ng, closed),
			requiredRule: AND(ng, closed)
		},
		{
			key: `${p}_closed_on`,
			label: `${label} Action Closed On`,
			type: "date",
			enteredBy: "System",
			showRule: AND(ng, closed),
			stampDateWhen: AND(ng, closed)
		},
		{
			key: `${p}_action_state`,
			label: `${label} Action Delay Status`,
			type: "dropdown",
			options: ACTION_STATES,
			enteredBy: "System",
			showRule: AND(ng, accepted, filled(target)),
			calc: {
				rules: [
					{
						when: AND(ng, filled(target), closed, filled(closedOn), le(closedOn, target)),
						value: val("Closed on time")
					},
					{
						when: AND(ng, filled(target), closed, filled(closedOn)),
						value: val("Closed late")
					},
					{
						when: AND(ng, filled(target), gt(TODAY, target)),
						value: val("Overdue")
					},
					{
						when: AND(ng, filled(target)),
						value: val("Open")
					}
				],
				else: val("")
			}
		},
		{
			key: `${p}_delay_remark`,
			fillAfterSubmit: true,
			label: `${label} Reason for Delay`,
			type: "longText",
			enteredBy: "Vendor",
			showRule: AND(ng, lateClosed),
			requiredRule: AND(ng, lateClosed)
		}
	];
};
/** The row still has a capacity / quality action that is not closed: its cycle stays open for the vendor. */
/**
* Client, Dec 9: an action is not finished with its Closed mark alone — its closure remarks (and, closed late, the
* reason for delay) are still owed, so the round stays open for them even once the next round has started.
*/
const actionUnfinished = (p, ng) => OR(AND(ng, filled(F(`${p}_target_date`)), ne(F(`${p}_action_status`), K("Closed"))), AND(ng, eq(F(`${p}_action_status`), K("Closed")), blank(F(`${p}_closure_remarks`))), AND(ng, eq(F(`${p}_action_state`), K("Closed late")), blank(F(`${p}_delay_remark`))));
const ACTION_OPEN = OR(actionUnfinished("capacity", CAP_PLAN), actionUnfinished("quality", QUAL_PLAN));
/**
* Client, Dec 11: the round's capacity (quality) action in table `t` (same round) is done: not NG there, or closed with its
* closure remarks and, closed late, its reason for delay. An NG the vendor's own PPVT declared has its action there, not
* in the MSIL PPVT.
*/
const roundActionDone = (t, p) => {
	const c = (k) => F(`@${t}.${p}_${k}`);
	return OR(ne(c("status"), K("NG")), ...t === "msil_ppvt" ? [eq(F(`@vendor_ppvt.${p}_status`), K("NG"))] : [], AND(eq(c("action_status"), K("Closed")), filled(c("closure_remarks")), OR(ne(c("action_state"), K("Closed late")), filled(c("delay_remark")))));
};
/** A capacity / quality action given and not closed yet. */
const CAP_OPEN = AND(CAP_PLAN, filled(F("capacity_target_date")), ne(F("capacity_action_status"), K("Closed")));
const QUAL_OPEN = AND(QUAL_PLAN, filled(F("quality_target_date")), ne(F("quality_action_status"), K("Closed")));
/** An action plan or target date the vendor still owes (e.g. for an NG the MSIL PPVT found). */
/**
* Client, Dec 8: an NG the MSIL PPVT finds where the vendor's own PPVT of that round said OK. The vendor self-declaring
* an NG gives everything in its own form; only an NG found by MSIL alone gets the PIC's C/M category and the vendor's
* plan + target date in the MSIL PPVT form. (On a Vendor PPVT row the vendor_* cells are absent: its own NG.)
*/
const MSIL_CAP = AND(CAP_NG, ne(F("vendor_capacity"), K("NG")));
const MSIL_QUAL = AND(QUAL_NG, ne(F("vendor_quality"), K("NG")));
const PLAN_OWED = OR(AND(MSIL_CAP, OR(blank(F("capacity_action_plan")), blank(F("capacity_target_date")))), AND(MSIL_QUAL, OR(blank(F("quality_action_plan")), blank(F("quality_target_date")))));
/** A delayed action whose reason for delay is not given yet. */
const DELAY_REASON_OWED = OR(AND(eq(F("capacity_action_state"), K("Closed late")), blank(F("capacity_delay_remark"))), AND(eq(F("quality_action_state"), K("Closed late")), blank(F("quality_delay_remark"))));
/** A plan (or a revised date) waiting for MSIL's decision. */
const PLAN_UNDECIDED = OR(AND(CAP_NG, filled(F("capacity_action_plan")), filled(F("capacity_target_date")), blank(F("capacity_plan_decision"))), AND(QUAL_NG, filled(F("quality_action_plan")), filled(F("quality_target_date")), blank(F("quality_plan_decision"))));
/** An accepted action the vendor still has to close (or revise): their turn. */
const ACTION_WITH_VENDOR = OR(AND(CAP_NG, eq(F("capacity_plan_decision"), K("Accept")), ne(F("capacity_action_status"), K("Closed"))), AND(QUAL_NG, eq(F("quality_plan_decision"), K("Accept")), ne(F("quality_action_status"), K("Closed"))));
/** A plan (or revised date) MSIL sent back: the form goes back to the vendor for it. */
const PLAN_SENT_BACK = OR(eq(F("capacity_plan_decision"), K("Send back")), eq(F("quality_plan_decision"), K("Send back")));
/** An MSIL PPVT cell (the PIC's): locked while the vendor's PPVT / Re-PPVT of the same round is still open (not submitted). */
const VENDOR_OPEN = ne(F("vendor_done"), K("Yes"));
/**
* Client, Dec 9: MSIL judges only what the vendor declares OK. A round whose Vendor PPVT is NG has no MSIL PPVT (the PIC
* asks for Re-PPVT / Counter Measure Verification straight away); MSIL checks a round the vendor declares OK.
*/
const VENDOR_NOT_NG = OR(blank(F("vendor_overall")), eq(F("vendor_overall"), K("OK")));
const ifVendorOk = (c) => c.enteredBy === "System" && c.visibleTo ? c : {
	...c,
	showRule: c.showRule ? AND(c.showRule, VENDOR_NOT_NG) : VENDOR_NOT_NG,
	...c.required || c.requiredRule ? {
		required: false,
		requiredRule: c.requiredRule ? AND(c.requiredRule, VENDOR_NOT_NG) : VENDOR_NOT_NG
	} : {}
};
/**
* Client, Dec 11: what the PIC enters in the MSIL PPVT (measurements, issues, statuses, C/M categories, reviews) is final
* once saved: the vendor works to it, so it is never changed later (TableColumn.finalOnSave).
*/
const picFinal = (c) => c.calc || c.autoFill || c.enteredBy === "System" || (c.enteredBy ?? "PIC") !== "PIC" ? c : {
	...c,
	finalOnSave: true
};
const waitForVendor = (c) => c.calc || c.enteredBy === "System" ? c : {
	...c,
	lockRule: c.lockRule ? OR(c.lockRule, VENDOR_OPEN) : VENDOR_OPEN,
	lockMessage: "Waiting for the vendor: the MSIL PPVT opens once the vendor has submitted this round's PPVT / Re-PPVT."
};
/** The measurements, the same for the Vendor and the PIC, in blocks (client, Dec 8: capacity together, then quality). */
/**
* Client, Dec 11: a later round (Re-PPVT) opens only once every action of the round before is closed, so its
* measurements are owed (and marked for the vendor) from the moment it opens, before anything is typed into it.
*/
const volumeCols = () => [
	{
		key: "current_volume",
		label: "Current model volume / day",
		type: "number",
		required: true
	},
	{
		key: "other_volume",
		label: "Other model volume / day (shared line)",
		type: "number"
	},
	{
		key: "total_volume",
		label: "Total volume / day",
		type: "number",
		enteredBy: "System",
		calc: formula("{current_volume} + {other_volume}", 0)
	},
	{
		key: "capacity_observed",
		label: "Capacity observed / day",
		type: "number",
		required: true,
		lockRule: eq(F("prev_cap_open"), K("Yes")),
		lockMessage: "Opens once the capacity action of the previous round is closed."
	},
	{
		key: "ppvt_actual_date",
		label: "PPVT Actual Date",
		type: "date",
		required: true
	}
];
const capacityCols = () => [
	{
		key: "capacity_status",
		label: "Capacity Status",
		type: "dropdown",
		options: ["NG", "OK"],
		enteredBy: "System",
		calc: formula("IFS({capacity_observed} = \"\", \"\", {capacity_observed} < {total_volume}, \"NG\", \"OK\")")
	},
	{
		key: "capacity_issue",
		label: "Capacity NG Issue",
		type: "longText",
		showRule: CAP_NG,
		requiredRule: CAP_NG
	},
	{
		key: "shortage",
		label: "Shortage / Day",
		type: "number",
		enteredBy: "System",
		showRule: CAP_NG,
		calc: formula("{total_volume} - {capacity_observed}")
	}
];
const qualityStatusCol = () => ({
	key: "quality_status",
	label: "Quality Status",
	type: "dropdown",
	options: OK_NG,
	required: true,
	lockRule: eq(F("prev_qual_open"), K("Yes")),
	lockMessage: "Opens once the quality action of the previous round is closed."
});
/**
* Client, Dec 9: in the next round, the capacity (quality) re-check opens once the previous round's capacity (quality)
* action is closed; the round is complete when both are in.
*/
const prevOpen = (p) => ({
	key: p === "capacity" ? "prev_cap_open" : "prev_qual_open",
	label: `Previous round's ${p} action open`,
	type: "text",
	enteredBy: "System",
	visibleTo: ["System"],
	calc: {
		rules: [{
			when: OR(AND(eq(F(`@vendor_ppvt-1.${p}_status`), K("NG")), ne(F(`@vendor_ppvt-1.${p}_action_status`), K("Closed"))), AND(eq(F(`@msil_ppvt-1.${p}_status`), K("NG")), ne(F(`@vendor_ppvt-1.${p}_status`), K("NG")), ne(F(`@msil_ppvt-1.${p}_action_status`), K("Closed")))),
			value: val("Yes")
		}],
		else: val("")
	}
});
const overallCol = () => ({
	key: "overall_status",
	label: "Overall PPVT Status",
	type: "dropdown",
	options: [
		"Both NG",
		"Quality NG",
		"Capacity NG",
		"OK"
	],
	enteredBy: "System",
	calc: formula("IFS(OR({capacity_status} = \"\", {quality_status} = \"\"), \"\", AND({capacity_status} = \"NG\", {quality_status} = \"NG\"), \"Both NG\", AND({capacity_status} = \"OK\", {quality_status} = \"NG\"), \"Quality NG\", AND({capacity_status} = \"NG\", {quality_status} = \"OK\"), \"Capacity NG\", \"OK\")")
});
/** Re-PPVT / Counter Measure Verification asked and the round had a capacity (quality) action: the vendor owes its actual date. */
/** Client #254: MSIL has done the PPVT of the vendor's latest round (MSIL scope): its values are the round's. */
const MSIL_LATEST = AND(eq(F("scope"), K("MSIL scope")), filled(F("msil_ppvt.overall_status")), eq(F("msil_ppvt.round_no"), F("vendor_rounds")));
const latestOf = (col) => ({
	rules: [{
		when: MSIL_LATEST,
		value: {
			kind: "operand",
			operand: F(`msil_ppvt.${col}`)
		}
	}],
	else: {
		kind: "operand",
		operand: F(`vendor_ppvt.${col}`)
	}
});
/** Client #254: the latest round's PPVT values for the output screen (part list, dashboards, drill-down list). */
const outFields = () => {
	const out = (key, label, type, calc, options) => ({
		...base$1,
		key,
		label,
		type,
		...options ? { options } : {},
		enteredBy: "System",
		source: "calculated",
		section: "Result",
		hiddenFromForm: true,
		visibleToVendor: true,
		showOnDashboard: true,
		showInPartList: true,
		showInDrillList: true,
		calc
	});
	return [
		out("out_current_volume", "PPVT · Current model volume / day", "number", latestOf("current_volume")),
		out("out_other_volume", "PPVT · Other model volume / day", "number", latestOf("other_volume")),
		out("out_total_volume", "PPVT · Total volume / day", "number", latestOf("total_volume")),
		out("out_capacity_observed", "PPVT · Capacity observed / day", "number", latestOf("capacity_observed")),
		out("out_shortage", "PPVT · Shortage / day", "number", latestOf("shortage")),
		out("out_headroom_pct", "PPVT · Capacity headroom %", "number", {
			rules: [{
				when: AND(filled(F("out_capacity_observed")), gt(F("out_total_volume"), K(0))),
				value: {
					kind: "formula",
					expr: "({out_capacity_observed} - {out_total_volume}) / {out_total_volume} * 100",
					decimals: 1
				}
			}],
			else: val("")
		}),
		out("out_capacity_status", "PPVT · Capacity status", "dropdown", latestOf("capacity_status"), OK_NG),
		out("out_quality_status", "PPVT · Quality status", "dropdown", latestOf("quality_status"), OK_NG),
		out("out_rejection_pct", "PPVT · Rejection %", "number", latestOf("rejection_pct")),
		out("out_overall", "PPVT · Overall status", "dropdown", {
			rules: [],
			else: {
				kind: "operand",
				operand: F("latest_overall")
			}
		}, [
			"Both NG",
			"Quality NG",
			"Capacity NG",
			"OK"
		]),
		out("out_round", "PPVT · Round", "number", {
			rules: [],
			else: {
				kind: "operand",
				operand: F("vendor_rounds")
			}
		})
	];
};
const PPVT_DEMO = {
	id: PPVT_DEMO_ID,
	name: "PPVT Confirmation",
	scope: "Both",
	ownerPersona: "PIC",
	description: "PPVT in rounds: the Vendor's PPVT, then the PIC's MSIL PPVT. Both OK: the PIC closes it. Else the PIC's requirement: Re-PPVT (both again), Counter Measure Verification (the vendor again) or OK As It Is (closed, to the SIC).",
	allowNotApplicable: true,
	headline: {
		field: "latest_overall",
		label: "PPVT",
		bad: [
			"Both NG",
			"Quality NG",
			"Capacity NG"
		],
		good: ["OK"]
	},
	followVendorPlan: true,
	ryg: { duration: {
		actualStart: ["@firstEntry"],
		actualEnd: ["@closed"]
	} },
	dependsOn: [{
		activityId: "mpp-1",
		type: "FS",
		lagDays: 0,
		trials: ["SOP"]
	}],
	outsideView: {
		roles: ["Vendor"],
		reviewersAs: "MSIL"
	},
	deviationFlow: [
		"PIC",
		"SIC",
		"DPM"
	],
	published: true,
	showSectionTitles: true,
	fields: [
		{
			...base$1,
			key: "scope",
			label: "Scope",
			type: "dropdown",
			options: ["Vendor scope", "MSIL scope"],
			enteredBy: "PIC",
			section: "Setup",
			mandatory: true,
			showOnDashboard: true,
			kpiRole: "category",
			showInPartList: true
		},
		{
			...base$1,
			key: "vendor_ppvt",
			label: "Vendor PPVT",
			type: "table",
			enteredBy: "Vendor",
			visibleToVendor: true,
			section: "Verification cycles",
			columns: [
				prevOpen("capacity"),
				prevOpen("quality"),
				{
					key: "is_rerun",
					label: "A later round",
					type: "text",
					enteredBy: "System",
					visibleTo: ["System"],
					calc: {
						rules: [],
						else: {
							kind: "operand",
							operand: F("@vendor_ppvt-1._exists")
						}
					}
				},
				...volumeCols(),
				...capacityCols(),
				...actionFlow("capacity", "Capacity", CAP_PLAN, {
					key: "capacity_cm_category",
					label: "Capacity NG C/M Category",
					type: "dropdown",
					options: CAP_CM,
					enteredBy: "PIC",
					hiddenFromVendor: true,
					showRule: CAP_PLAN,
					openInEarlierRows: true,
					fillAfterSubmit: true,
					lockRule: OR(blank(F("capacity_action_plan")), blank(F("capacity_target_date"))),
					lockMessage: "Opens once the vendor gives the capacity action plan and target date."
				}),
				qualityStatusCol(),
				{
					key: "quality_issue",
					label: "Quality Issue",
					type: "longText",
					showRule: QUAL_NG,
					requiredRule: QUAL_NG
				},
				{
					key: "rejection_pct",
					label: "Rejection %",
					type: "number",
					showRule: QUAL_NG,
					requiredRule: QUAL_NG
				},
				...actionFlow("quality", "Quality", QUAL_PLAN, {
					key: "quality_cm_category",
					label: "Quality NG C/M Category",
					type: "dropdown",
					options: QUAL_CM,
					enteredBy: "PIC",
					hiddenFromVendor: true,
					showRule: QUAL_NG,
					openInEarlierRows: true,
					fillAfterSubmit: true,
					lockRule: OR(blank(F("quality_action_plan")), blank(F("quality_target_date"))),
					lockMessage: "Opens once the vendor gives the quality action plan and target date."
				}),
				overallCol()
			],
			maxRows: 1,
			layout: "table",
			logRows: true,
			lockEarlierRows: true,
			rowNoun: "Vendor PPVT",
			groupTitles: {
				first: "Vendor PPVT",
				next: "Re-Vendor PPVT {n}"
			},
			earlierRowsOpenWhile: ACTION_OPEN,
			alwaysEditable: true,
			lockSubmittedCells: true,
			nextRow: { when: AND(filled(F("scope")), oneOf(F(NEXT), ["Vendor and MSIL", "Vendor only"]), eq(F("msil_requirement.action_closed"), K("Yes"))) }
		},
		{
			...base$1,
			key: "msil_ppvt",
			label: "MSIL PPVT",
			type: "table",
			enteredBy: "PIC",
			visibleToVendor: true,
			section: "Verification cycles",
			columns: [
				{
					key: "round_no",
					label: "Round",
					type: "number",
					enteredBy: "System",
					visibleTo: ["System"],
					autoFill: {
						from: "field",
						key: "msil_next_round_no"
					}
				},
				{
					key: "vendor_done",
					label: "Vendor PPVT of this round submitted",
					type: "text",
					enteredBy: "System",
					visibleTo: ["System"],
					calc: {
						rules: [{
							when: AND(filled(F("@vendor_ppvt.overall_status")), filled(F("@vendor_ppvt._sent"))),
							value: val("Yes")
						}],
						else: val("")
					}
				},
				{
					key: "vendor_overall",
					label: "Vendor overall PPVT status (same round)",
					type: "text",
					enteredBy: "System",
					visibleTo: ["System"],
					calc: {
						rules: [],
						else: {
							kind: "operand",
							operand: F("@vendor_ppvt.overall_status")
						}
					}
				},
				{
					key: "vendor_capacity",
					label: "Vendor capacity status (same round)",
					type: "text",
					enteredBy: "System",
					visibleTo: ["System"],
					calc: {
						rules: [],
						else: {
							kind: "operand",
							operand: F("@vendor_ppvt.capacity_status")
						}
					}
				},
				{
					key: "vendor_quality",
					label: "Vendor quality status (same round)",
					type: "text",
					enteredBy: "System",
					visibleTo: ["System"],
					calc: {
						rules: [],
						else: {
							kind: "operand",
							operand: F("@vendor_ppvt.quality_status")
						}
					}
				},
				...volumeCols().map(waitForVendor),
				...capacityCols().map(waitForVendor),
				...actionFlow("capacity", "Capacity", MSIL_CAP, {
					...waitForVendor({
						key: "capacity_cm_category",
						label: "Capacity NG C/M Category",
						type: "dropdown",
						options: CAP_CM,
						enteredBy: "PIC",
						hiddenFromVendor: true,
						showRule: MSIL_CAP,
						openInEarlierRows: true,
						lockRule: OR(blank(F("capacity_action_plan")), blank(F("capacity_target_date")))
					}),
					lockMessage: "Opens once the vendor gives the capacity action plan and target date."
				}),
				waitForVendor(qualityStatusCol()),
				waitForVendor({
					key: "quality_issue",
					label: "Quality Issue",
					type: "longText",
					showRule: QUAL_NG,
					requiredRule: QUAL_NG
				}),
				waitForVendor({
					key: "rejection_pct",
					label: "Rejection %",
					type: "number",
					showRule: QUAL_NG
				}),
				...actionFlow("quality", "Quality", MSIL_QUAL, {
					...waitForVendor({
						key: "quality_cm_category",
						label: "Quality NG C/M Category",
						type: "dropdown",
						options: QUAL_CM,
						enteredBy: "PIC",
						hiddenFromVendor: true,
						showRule: MSIL_QUAL,
						openInEarlierRows: true,
						lockRule: OR(blank(F("quality_action_plan")), blank(F("quality_target_date")))
					}),
					lockMessage: "Opens once the vendor gives the quality action plan and target date."
				}),
				overallCol()
			].map(ifVendorOk).map(picFinal),
			showUnderGroupsOf: "vendor_ppvt",
			vendorSeesRowWhen: filled(F("overall_status")),
			rowAppliesWhen: VENDOR_NOT_NG,
			rowSkippedNote: "No MSIL PPVT in this round: the vendor declared it NG. MSIL checks the PPVT once the vendor declares it OK.",
			earlierRowsOpenWhile: OR(actionUnfinished("capacity", MSIL_CAP), actionUnfinished("quality", MSIL_QUAL), AND(MSIL_CAP, blank(F("capacity_action_plan"))), AND(MSIL_QUAL, blank(F("quality_action_plan")))),
			maxRows: 1,
			layout: "table",
			logRows: true,
			lockEarlierRows: true,
			rowNoun: "MSIL PPVT",
			groupTitles: {
				first: "MSIL PPVT",
				next: "Re-MSIL PPVT {n}"
			},
			rules: [{
				action: "show",
				when: eq(F("scope"), K("MSIL scope"))
			}],
			nextRow: { when: OR(AND(eq(F("scope"), K("MSIL scope")), eq(F(NEXT), K("Vendor and MSIL")), eq(F("msil_requirement.action_closed"), K("Yes"))), AND(eq(F("scope"), K("MSIL scope")), gt(F("vendor_rounds"), F("msil_rounds")), eq(F("vendor_ppvt.overall_status"), K("OK")), eq(F("cmv_rounds"), K(0)))) }
		},
		{
			...base$1,
			key: "msil_requirement",
			label: "Re-PPVT/ Countermeasure Verification/ OK As it Is",
			type: "table",
			enteredBy: "PIC",
			visibleToVendor: false,
			section: "Verification cycles",
			groupTitles: {
				first: "Requirement",
				next: "Requirement"
			},
			showUnderGroupsOf: "vendor_ppvt",
			rules: [{
				action: "show",
				when: OR(anyRow("msil_requirement", eq(F("round_ok"), K("No"))), gt(F("requirements_given"), K(0)))
			}],
			columns: [
				{
					key: "round_ok",
					label: "Round OK",
					type: "dropdown",
					options: ["Yes", "No"],
					enteredBy: "System",
					visibleTo: ["System"],
					calc: {
						rules: [
							{
								when: AND(filled(F("@vendor_ppvt.overall_status")), ne(F("@vendor_ppvt.overall_status"), K("OK"))),
								value: val("No")
							},
							{
								when: AND(eq(F("scope"), K("MSIL scope")), filled(F("@msil_ppvt.overall_status")), ne(F("@msil_ppvt.overall_status"), K("OK"))),
								value: val("No")
							},
							{
								when: AND(filled(F("scope")), eq(F("@vendor_ppvt.overall_status"), K("OK")), OR(ne(F("scope"), K("MSIL scope")), eq(F("@msil_ppvt.overall_status"), K("OK")), eq(F("@msil_requirement-1.requirement"), K("Counter Measure Verification")))),
								value: val("Yes")
							}
						],
						else: val("")
					}
				},
				{
					key: "plan_accepted",
					label: "A plan of this round accepted",
					type: "text",
					enteredBy: "System",
					visibleTo: ["System"],
					calc: {
						rules: [{
							when: OR(eq(F("@vendor_ppvt.capacity_plan_decision"), K("Accept")), eq(F("@vendor_ppvt.quality_plan_decision"), K("Accept")), eq(F("@msil_ppvt.capacity_plan_decision"), K("Accept")), eq(F("@msil_ppvt.quality_plan_decision"), K("Accept"))),
							value: val("Yes")
						}],
						else: val("")
					}
				},
				{
					key: "msil_ng",
					label: "NG found by MSIL this round",
					type: "text",
					enteredBy: "System",
					visibleTo: ["System"],
					calc: {
						rules: [{
							when: AND(eq(F("scope"), K("MSIL scope")), filled(F("@msil_ppvt.overall_status")), ne(F("@msil_ppvt.overall_status"), K("OK"))),
							value: val("Yes")
						}],
						else: val("")
					}
				},
				{
					key: "action_closed",
					label: "Every action of this round closed",
					type: "text",
					enteredBy: "System",
					visibleTo: ["System"],
					calc: {
						rules: [{
							when: AND(roundActionDone("vendor_ppvt", "capacity"), roundActionDone("vendor_ppvt", "quality"), roundActionDone("msil_ppvt", "capacity"), roundActionDone("msil_ppvt", "quality")),
							value: val("Yes")
						}],
						else: val("")
					}
				},
				{
					key: "shown_status",
					label: "Status shown for the round",
					type: "text",
					enteredBy: "System",
					visibleTo: ["System"],
					calc: {
						rules: [
							{
								when: AND(eq(F("scope"), K("MSIL scope")), filled(F("@msil_ppvt.overall_status"))),
								value: {
									kind: "operand",
									operand: F("@msil_ppvt.overall_status")
								}
							},
							{
								when: AND(filled(F("@vendor_ppvt.overall_status")), ne(F("@vendor_ppvt.overall_status"), K("OK"))),
								value: {
									kind: "operand",
									operand: F("@vendor_ppvt.overall_status")
								}
							},
							{
								when: AND(eq(F("scope"), K("MSIL scope")), eq(F("@msil_requirement-1.requirement"), K("Re-PPVT")), filled(F("@msil_ppvt-1.overall_status")), ne(F("@msil_ppvt-1.overall_status"), K("OK"))),
								value: {
									kind: "operand",
									operand: F("@msil_ppvt-1.overall_status")
								}
							},
							{
								when: AND(eq(F("scope"), K("MSIL scope")), eq(F("@msil_requirement-1.requirement"), K("Re-PPVT")), filled(F("@vendor_ppvt-1.overall_status")), ne(F("@vendor_ppvt-1.overall_status"), K("OK"))),
								value: {
									kind: "operand",
									operand: F("@vendor_ppvt-1.overall_status")
								}
							}
						],
						else: {
							kind: "operand",
							operand: F("@vendor_ppvt.overall_status")
						}
					}
				},
				{
					key: "requirement",
					finalOnSave: true,
					label: "Requirement",
					type: "dropdown",
					options: [
						"Re-PPVT",
						"Counter Measure Verification",
						"OK As It Is"
					],
					enteredBy: "PIC",
					hiddenFromVendor: true,
					showRule: ASKED,
					requiredRule: AND(eq(F("round_ok"), K("No")), OR(eq(F("plan_accepted"), K("Yes")), eq(F("msil_ng"), K("Yes"))))
				}
			],
			maxRows: 1,
			layout: "table",
			logRows: true,
			lockEarlierRows: true,
			rowNoun: "requirement",
			nextRow: { when: AND(filled(F("scope")), oneOf(F(NEXT), ["Vendor and MSIL", "Vendor only"]), eq(F("msil_requirement.action_closed"), K("Yes"))) }
		},
		{
			...base$1,
			key: "closure_comments",
			label: "Closure comments",
			type: "longText",
			enteredBy: "PIC",
			section: "Closure",
			rules: [{
				action: "show",
				when: eq(F("cycle_status"), K("Closed"))
			}, {
				action: "makeMandatory",
				when: eq(F("cycle_status"), K("Closed"))
			}]
		},
		{
			...base$1,
			key: "closure_date",
			label: "Closure date",
			type: "date",
			enteredBy: "System",
			section: "Closure",
			stampDateWhen: AND(eq(F("cycle_status"), K("Closed")), filled(F("closure_comments"))),
			rules: [{
				action: "show",
				when: filled(F("closure_date"))
			}]
		},
		{
			...base$1,
			key: "capacity_actions_open",
			label: "Capacity actions open",
			type: "number",
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "count",
					sources: [{ table: "vendor_ppvt" }],
					where: CAP_OPEN
				}
			}
		},
		{
			...base$1,
			key: "quality_actions_open",
			label: "Quality actions open",
			type: "number",
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "count",
					sources: [{ table: "vendor_ppvt" }],
					where: QUAL_OPEN
				}
			}
		},
		{
			...base$1,
			key: "actions_open",
			label: "Actions open",
			type: "number",
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "math",
					op: "+",
					left: F("capacity_actions_open"),
					right: F("quality_actions_open")
				}
			}
		},
		{
			...base$1,
			key: "actions_delayed",
			label: "Actions delayed",
			type: "number",
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "count",
					sources: [{ table: "vendor_ppvt" }],
					where: OR(eq(F("capacity_action_state"), K("Overdue")), eq(F("quality_action_state"), K("Overdue")))
				}
			}
		},
		{
			...base$1,
			key: "actions_given",
			label: "Actions given",
			type: "number",
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "count",
					sources: [{ table: "vendor_ppvt" }],
					where: OR(AND(CAP_NG, filled(F("capacity_target_date"))), AND(QUAL_NG, filled(F("quality_target_date"))))
				}
			}
		},
		{
			...base$1,
			key: "action_status",
			label: "Action status",
			type: "dropdown",
			options: [
				"Overdue",
				"Open",
				"All closed"
			],
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			visibleToVendor: true,
			showInPartList: true,
			showOnDashboard: true,
			notifyOnChange: { roles: ["PIC"] },
			calc: {
				rules: [
					{
						when: gt(F("actions_delayed"), K(0)),
						value: val("Overdue")
					},
					{
						when: gt(F("actions_open"), K(0)),
						value: val("Open")
					},
					{
						when: gt(F("actions_given"), K(0)),
						value: val("All closed")
					}
				],
				else: val("")
			}
		},
		{
			...base$1,
			key: "plans_undecided",
			label: "Action plans awaiting MSIL",
			type: "number",
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "count",
					sources: [{ table: "vendor_ppvt" }, { table: "msil_ppvt" }],
					where: PLAN_UNDECIDED
				}
			}
		},
		{
			...base$1,
			key: "actions_with_vendor",
			label: "Accepted actions to close",
			type: "number",
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "count",
					sources: [{ table: "vendor_ppvt" }, { table: "msil_ppvt" }],
					where: ACTION_WITH_VENDOR
				}
			}
		},
		{
			...base$1,
			key: "plans_sent_back",
			label: "Action plans sent back",
			type: "number",
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "count",
					sources: [{ table: "vendor_ppvt" }, { table: "msil_ppvt" }],
					where: PLAN_SENT_BACK
				}
			}
		},
		{
			...base$1,
			key: "plans_owed",
			label: "Action plans owed",
			type: "number",
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "count",
					sources: [{ table: "vendor_ppvt" }, { table: "msil_ppvt" }],
					where: PLAN_OWED
				}
			}
		},
		{
			...base$1,
			key: "delay_reasons_owed",
			label: "Delay reasons owed",
			type: "number",
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "count",
					sources: [{ table: "vendor_ppvt" }],
					where: DELAY_REASON_OWED
				}
			}
		},
		{
			...base$1,
			key: "all_ok",
			label: "Latest round OK",
			type: "dropdown",
			options: ["Yes", "No"],
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "operand",
					operand: F("msil_requirement.round_ok")
				}
			}
		},
		{
			...base$1,
			key: "latest_overall",
			label: "PPVT status",
			type: "dropdown",
			options: [
				"Both NG",
				"Quality NG",
				"Capacity NG",
				"OK"
			],
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [
					{
						when: filled(F("msil_requirement.shown_status")),
						value: {
							kind: "operand",
							operand: F("msil_requirement.shown_status")
						}
					},
					{
						when: filled(F("msil_ppvt.overall_status")),
						value: {
							kind: "operand",
							operand: F("msil_ppvt.overall_status")
						}
					},
					{
						when: filled(F("vendor_ppvt.overall_status")),
						value: {
							kind: "operand",
							operand: F("vendor_ppvt.overall_status")
						}
					}
				],
				else: {
					kind: "aggregate",
					fn: "last",
					sources: [
						{
							table: "msil_requirement",
							column: "shown_status"
						},
						{
							table: "msil_ppvt",
							column: "overall_status"
						},
						{
							table: "vendor_ppvt",
							column: "overall_status"
						}
					]
				}
			}
		},
		...outFields(),
		{
			...base$1,
			key: "next_round_no",
			label: "Next round number",
			type: "number",
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "math",
					op: "+",
					left: F("vendor_rounds"),
					right: K(1)
				}
			}
		},
		{
			...base$1,
			key: "msil_next_round_no",
			label: "Next MSIL PPVT round",
			type: "number",
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [{
					when: AND(gt(F("vendor_rounds"), F("msil_rounds")), eq(F("vendor_ppvt.overall_status"), K("OK"))),
					value: {
						kind: "operand",
						operand: F("vendor_rounds")
					}
				}],
				else: {
					kind: "math",
					op: "+",
					left: F("vendor_rounds"),
					right: K(1)
				}
			}
		},
		{
			...base$1,
			key: "msil_rounds",
			label: "MSIL PPVT rounds",
			type: "number",
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "count",
					sources: [{ table: "msil_ppvt" }]
				}
			}
		},
		{
			...base$1,
			key: "cmv_rounds",
			label: "Counter Measure Verification rounds",
			type: "number",
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "count",
					sources: [{ table: "msil_requirement" }],
					where: eq(F("requirement"), K("Counter Measure Verification"))
				}
			}
		},
		{
			...base$1,
			key: "vendor_rounds",
			label: "Rounds",
			type: "number",
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "count",
					sources: [{ table: "vendor_ppvt" }]
				}
			}
		},
		{
			...base$1,
			key: "requirements_given",
			label: "Requirements given",
			type: "number",
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "aggregate",
					fn: "count",
					sources: [{ table: "msil_requirement" }],
					where: filled(F("requirement"))
				}
			}
		},
		{
			...base$1,
			key: NEXT,
			label: "Next round",
			type: "dropdown",
			options: [
				"Vendor and MSIL",
				"Vendor only",
				"None"
			],
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			calc: {
				rules: [],
				else: {
					kind: "formula",
					expr: "IFS({msil_requirement.requirement} = \"Re-PPVT\", \"Vendor and MSIL\", {msil_requirement.requirement} = \"Counter Measure Verification\", \"Vendor only\", \"None\")"
				}
			}
		},
		{
			...base$1,
			key: "cycle_status",
			label: "Cycle status",
			type: "dropdown",
			options: ["Open", "Closed"],
			enteredBy: "System",
			source: "calculated",
			section: "Result",
			hiddenFromForm: true,
			showOnDashboard: true,
			kpiRole: "status",
			showInPartList: true,
			calc: {
				rules: [{
					when: AND(eq(F("all_ok"), K("Yes")), blank(F("msil_requirement.requirement"))),
					value: val("Closed")
				}, {
					when: eq(F("msil_requirement.requirement"), K("OK As It Is")),
					value: val("Closed")
				}],
				else: val("Open")
			}
		}
	],
	sendBackWhen: {
		when: OR(gt(F("plans_owed"), K(0)), gt(F("delay_reasons_owed"), K(0)), gt(F("plans_sent_back"), K(0)), AND(gt(F("actions_with_vendor"), K(0)), eq(F("plans_undecided"), K(0)))),
		comment: "Action needed: close each accepted action, give the action plan and target date (or change the one MSIL sent back), or the reason for delay of an action closed after its target date."
	},
	approveWhen: ne(F("cycle_status"), K("Open")),
	approveHint: "For a round that is not OK, choose the Requirement (Re-PPVT, Counter Measure Verification or OK As It Is) first.",
	approveLabel: "Close activity",
	flow: { steps: [
		{
			stepIndex: 0,
			role: "Vendor",
			label: "Vendor PPVT",
			allowedOutcomes: ["Submit"]
		},
		{
			stepIndex: 1,
			role: "PIC",
			label: "PIC: MSIL PPVT and closure",
			allowedOutcomes: [
				"Approve",
				"Send back",
				"Submit"
			]
		},
		{
			stepIndex: 2,
			role: "SIC",
			label: "SIC approval",
			allowedOutcomes: ["Approve", "Send back"],
			skipWhen: ne(F("msil_requirement.requirement"), K("OK As It Is"))
		}
	] }
};
//#endregion
//#region src/mock/sorAdherence.ts
const SOR_ADHERENCE_ID = "mpp-12";
const PP_SOR = {
	activityId: "pp-3",
	fieldKey: "sor_categories"
};
const base = {
	mandatory: false,
	source: "manual",
	validatedBy: "PIC",
	showOnDashboard: false
};
const num = (key, label, group, pulled = false) => ({
	key,
	label,
	type: "number",
	group,
	...pulled ? { enteredBy: "System" } : { required: true }
});
const category = {
	key: "sor_category",
	label: "SOR category",
	type: "text",
	enteredBy: "System"
};
const point = {
	key: "sor_point",
	label: "SOR point",
	type: "longText",
	required: true
};
const delay = {
	key: "delay_reason",
	label: "Delay reason",
	type: "longText",
	required: true
};
const target = {
	key: "target_date",
	label: "Target date",
	type: "date",
	required: true,
	warn: {
		when: gt(F("target_date"), MRD),
		message: "Target date is after MRD"
	}
};
const STATUSES = [
	"Implemented",
	"Under implementation",
	"Not implemented"
];
const MPP_CLASSIFICATIONS = [
	"Ok As Is",
	"Ok with Cost Up",
	"Alt Control"
];
const UNDER = eq(F("status"), K("Under implementation"));
/** Disagreed points of this summary row's category with the given status (a summary row counts its own category). */
const statusCount = (status) => calc({
	kind: "aggregate",
	fn: "count",
	sources: [{ table: "disagreed_points" }],
	where: AND(eq(F("pp_category"), F("sor_category")), eq(F("status"), K(status)))
});
const fromCount = (countColumn) => ({
	from: "count",
	fieldKey: "adherence_summary",
	countColumn,
	labelColumn: "sor_category",
	targetLabelColumn: "sor_category"
});
const table = (key, label, columns, extra = {}) => ({
	...base,
	key,
	label,
	type: "table",
	enteredBy: "Vendor",
	section: label,
	mandatory: true,
	columns,
	...extra
});
const calc = (v) => ({
	rules: [],
	else: v
});
const SNAPSHOT = "Conversion snapshot";
const tile = (key, label, type, c, extra = {}) => ({
	...base,
	key,
	label,
	type,
	enteredBy: "System",
	source: "calculated",
	validatedBy: null,
	section: SNAPSHOT,
	visibleToVendor: false,
	calc: c,
	tile: {},
	showOnDashboard: true,
	...extra
});
/** Activities configured outright (not from the EPMP field sheet), with the milestone they are tracked under. */
const EXTRA_ACTIVITIES = [{
	def: {
		id: SOR_ADHERENCE_ID,
		name: "SOR Adherence",
		scope: "Both",
		ownerPersona: "PIC",
		description: "SOR Adherence at MPP: the PP SOR points, implemented / under implementation, and their conversion.",
		allowNotApplicable: true,
		outsideView: {
			roles: ["Vendor"],
			reviewersAs: "MSIL"
		},
		deviationFlow: [
			"PIC",
			"SIC",
			"DPM"
		],
		published: true,
		followVendorPlan: true,
		dependsOn: [{
			activityId: "mpp-1",
			type: "FS",
			lagDays: 0,
			trials: ["MPP"]
		}],
		fields: [
			table("adherence_summary", "Adherence summary", [
				category,
				num("sor_total", "Total points", "At PP", true),
				num("na_total", "Not applicable", "At PP", true),
				num("agreed_total", "Total", "Agreed at PP", true),
				num("agreed_impl", "Implemented", "Agreed at PP"),
				num("agreed_under", "Under impl.", "Agreed at PP"),
				num("disagreed_total", "Total", "Disagreed at PP", true),
				{
					...num("disagreed_impl", "Implemented", "Disagreed at PP", true),
					calc: statusCount("Implemented")
				},
				{
					...num("disagreed_under", "Under impl.", "Disagreed at PP", true),
					calc: statusCount("Under implementation")
				},
				{
					...num("disagreed_not_impl", "Not impl.", "Disagreed at PP", true),
					calc: statusCount("Not implemented")
				}
			], { derivedRows: {
				from: "activity",
				...PP_SOR,
				columns: {
					sor_category: "sor_category_name",
					sor_total: "total",
					na_total: "not_applicable",
					agreed_total: "agree",
					disagreed_total: "disagree"
				}
			} }),
			table("agreed_under_points", "Agreed points: under implementation", [
				category,
				point,
				delay,
				target
			], {
				derivedRows: fromCount("agreed_under"),
				rowNoun: "point"
			}),
			table("disagreed_points", "Disagreed points (from PP)", [
				{
					key: "pp_category",
					label: "SOR category",
					type: "text",
					enteredBy: "System"
				},
				{
					key: "sor_point",
					label: "Disagreed point",
					type: "longText",
					enteredBy: "System"
				},
				{
					key: "disagree_reason",
					label: "Disagree reason",
					type: "longText",
					enteredBy: "System"
				},
				{
					key: "status",
					label: "Status at MPP",
					type: "dropdown",
					options: STATUSES,
					enteredBy: "Vendor",
					required: true
				},
				{
					key: "target_date",
					label: "Target date",
					type: "date",
					enteredBy: "Vendor",
					showRule: UNDER,
					requiredRule: UNDER,
					warn: {
						when: gt(F("target_date"), MRD),
						message: "Target date is after MRD"
					}
				},
				{
					key: "remark",
					label: "Remark",
					type: "longText",
					enteredBy: "Vendor",
					showRule: UNDER,
					requiredRule: UNDER
				},
				{
					key: "pp_classification",
					label: "Classification at PP",
					type: "text",
					enteredBy: "System",
					hiddenFromVendor: true
				},
				{
					key: "mpp_classification",
					label: "Classification at MPP",
					type: "dropdown",
					options: MPP_CLASSIFICATIONS,
					enteredBy: "PIC",
					hiddenFromVendor: true,
					required: true
				}
			], {
				derivedRows: {
					from: "activity",
					activityId: "pp-3",
					fieldKey: "disagreed_points",
					columns: {
						_sl: "_sl",
						pp_category: "category",
						sor_point: "requirement",
						disagree_reason: "reason",
						pp_classification: "classification"
					}
				},
				rowNoun: "point",
				groupRowsBy: "pp_category"
			}),
			tile("converted_points", "Disagreed → Agreed", "number", calc({
				kind: "aggregate",
				fn: "sum",
				sources: [{
					table: "adherence_summary",
					column: "disagreed_impl"
				}, {
					table: "adherence_summary",
					column: "disagreed_under"
				}]
			}), { tile: {
				secondary: "conversion_pct",
				suffix: "%"
			} }),
			tile("converted_by_classification", "Converted points by classification", "text", calc({
				kind: "aggregate",
				fn: "countBy",
				sources: [{
					table: "disagreed_points",
					column: "pp_classification"
				}],
				where: ne(F("status"), K("Not implemented"))
			}), { showOnDashboard: false }),
			tile("points_under_impl", "Total points under implementation", "number", calc({
				kind: "aggregate",
				fn: "sum",
				sources: [{
					table: "adherence_summary",
					column: "agreed_under"
				}, {
					table: "adherence_summary",
					column: "disagreed_under"
				}]
			})),
			tile("points_after_mrd", "Points with target date after MRD", "number", calc({
				kind: "aggregate",
				fn: "count",
				sources: [{ table: "agreed_under_points" }, { table: "disagreed_points" }],
				where: gt(F("target_date"), MRD)
			})),
			tile("disagreed_total_all", "Disagreed total", "number", calc({
				kind: "aggregate",
				fn: "sum",
				sources: [{
					table: "adherence_summary",
					column: "disagreed_total"
				}]
			}), {
				tile: void 0,
				hiddenFromForm: true,
				showOnDashboard: false
			}),
			tile("conversion_pct", "Disagreed → Agreed %", "number", calc({
				kind: "percent",
				part: "converted_points",
				total: "disagreed_total_all",
				decimals: 0
			}), {
				tile: void 0,
				hiddenFromForm: true,
				kpiRole: "percentage"
			})
		],
		validationRules: [{
			id: "sora-agreed",
			scope: { tableField: "adherence_summary" },
			left: ["agreed_impl", "agreed_under"],
			op: "=",
			right: ["agreed_total"],
			message: "Agreed: Implemented + Under impl. ({left}) must equal Total ({right})"
		}],
		flow: { steps: [{
			stepIndex: 0,
			role: "Vendor",
			label: "Vendor Entry",
			allowedOutcomes: ["Submit"]
		}, {
			stepIndex: 1,
			role: "PIC",
			label: "PIC Validation",
			allowedOutcomes: [
				"Approve",
				"Edit",
				"Send back"
			]
		}] }
	},
	milestone: "MPP"
}, {
	def: PPVT_DEMO,
	milestone: "SOP"
}];
//#endregion
//#region src/mock/ppActivities.ts
/**
* E-Doc: no system integration. The PIC enters the E-Doc number and picks the deviation approval status
* (Approved / Pending / Rejected) — for every activity, including those built straight from the field sheet.
*/
const DEVIATION_STATUS_OPTIONS = [
	"Approved",
	"Pending",
	"Rejected"
];
/** "Deviation raised": Yes (E-Doc number needed), No (deviation pending, the activity stays open), Not applicable. */
const DEVIATION_RAISED_OPTIONS = [
	"Yes",
	"No",
	"Not applicable"
];
const isRaisedField = (k) => /^deviation_raised/.test(k);
/** The vendor sees every MSIL reviewer as "MSIL" (never PIC / SIC / DPM) and no acceptance. */
const MSIL_VIEW = {
	roles: ["Vendor"],
	reviewersAs: "MSIL"
};
/**
* MRD is the deciding date: every activity without a deviation step of its own asks for one as soon as any date on its
* form is beyond MRD. It uses the activity's own "Deviation raised" / E-Doc / approval-status fields when the sheet
* has them; otherwise the answers live only in the pop-up.
*/
function beyondMrdDeviation(fields) {
	if (!fields.some((f) => !f.dataOnly && (f.type === "date" || (f.columns ?? []).some((c) => c.type === "date")))) return void 0;
	const raised = fields.find((f) => isRaisedField(f.key));
	const edoc = fields.find((f) => /^e_doc_number$/.test(f.key));
	const status = fields.find((f) => /approval_status$/.test(f.key));
	return {
		when: AND(filled(MRD), gt(LATEST_DATE, MRD)),
		title: "Deviation — date beyond MRD",
		message: "A date on this activity is beyond the MRD. Say whether a deviation was raised; Yes needs the E-Doc number and its approval status.",
		raisedField: raised?.key ?? "deviation_raised",
		edocField: edoc?.key ?? "e_doc_number",
		statusField: status?.key ?? "deviation_approval_status",
		statusOptions: DEVIATION_STATUS_OPTIONS,
		enteredBy: "PIC",
		fetchStatus: false,
		manualStatus: true,
		approvalChain: false,
		popupOnly: !raised || !edoc
	};
}
const isApprovalStatus = (s) => (s.t ?? "text") === "dropdown" && /approval_status|deviation_status/.test(s.k);
const manualEdoc = (s) => s.dataOnly ? s : isApprovalStatus(s) && (s.src === "edoc" || s.edocFrom) ? {
	...s,
	by: "PIC",
	src: "manual",
	o: DEVIATION_STATUS_OPTIONS,
	edocFrom: void 0
} : s.src === "edoc" ? {
	...s,
	by: "PIC",
	src: "manual",
	edocFrom: void 0,
	.../e_doc_number/.test(s.k) ? { t: "text" } : {}
} : s;
function toField(s0) {
	const m = manualEdoc(s0);
	const s = isRaisedField(m.k) && m.t === "yesNo" ? {
		...m,
		t: "dropdown",
		o: DEVIATION_RAISED_OPTIONS
	} : m;
	return {
		key: s.k,
		label: s.l,
		type: s.t ?? "text",
		options: s.o,
		columns: s.cols,
		derivedRows: s.derived,
		rowReview: s.rowReview ? {
			...s.rowReview,
			outsideView: s.rowReview.outsideView ?? MSIL_VIEW
		} : void 0,
		rowNoun: s.rowNoun,
		hideRowNumber: s.hideRowNumber,
		maxRows: s.maxRows,
		minRows: s.minRows,
		addRowsBy: s.addRowsBy,
		logRows: s.logRows || void 0,
		layout: s.layout,
		hiddenFrom: s.hiddenFrom,
		compare: s.compare,
		pivotSummary: s.pivotSummary,
		mandatory: s.req ?? false,
		enteredBy: s.by ?? "PIC",
		visibleToVendor: s.vendor || void 0,
		dataOnly: s.dataOnly || void 0,
		countRows: s.countRows,
		sumRows: s.sumRows,
		source: s.src ?? "manual",
		validatedBy: s.val ? "PIC" : null,
		showOnDashboard: s.dash ?? false,
		showInPartList: s.list || void 0,
		conditionalRules: s.rules,
		rules: s.frules,
		calc: s.calc,
		notifyOnChange: s.notify,
		override: s.override,
		reasonRemark: s.reasonRemark,
		sapView: s.sapView,
		section: s.section,
		alsoEditableBy: s.alsoBy,
		optionsFrom: s.optionsFrom,
		alwaysEditable: s.alwaysEditable || void 0,
		fromVendorPlan: s.fromPlan,
		edocFrom: s.edocFrom,
		nextRow: s.nextRow,
		rowStatus: s.rowStatus,
		earlierRowsOpenUntilDone: s.earlierRowsOpenUntilDone,
		lockEarlierRows: s.lockEarlierRows || void 0,
		lockSubmittedCells: s.lockSubmittedCells || void 0,
		keepSubmittedOnSendBack: s.keepSubmittedOnSendBack || void 0,
		lockOnceSubmitted: s.lockOnceSubmitted || void 0,
		requiredOnSubmit: s.requiredOnSubmit || void 0,
		groupRowsBy: s.groupRowsBy,
		pointsSummary: s.pointsSummary || void 0,
		workspaceSteps: s.workspaceSteps,
		showUnderGroupsOf: s.showUnderGroupsOf,
		groupOffset: s.groupOffset,
		groupTitles: s.groupTitles,
		compareWith: s.compareWith,
		isDelayReason: DELAY_REASON_FIELD_KEYS.includes(s.k) || void 0,
		lateWhen: LATE_FIELD_VALUES[s.k],
		insight: INSIGHT_FIELDS[s.k],
		hiddenFromForm: s.hidden || void 0,
		autoFetch: s.autoFetch || void 0,
		searchable: s.search || void 0
	};
}
const FLOW_VENDOR_PIC = { steps: [{
	stepIndex: 0,
	role: "Vendor",
	label: "Vendor Entry",
	allowedOutcomes: ["Submit"]
}, {
	stepIndex: 1,
	role: "PIC",
	label: "PIC Validation",
	allowedOutcomes: [
		"Approve",
		"Edit",
		"Send back"
	]
}] };
/**
* The PIC's own forms (client, Dec 16): the PIC fills and submits, then approves first; the SIC approves next, then the
* DPM. Each approves only at its own step; a send-back returns the form to the PIC.
*/
const FLOW_PIC = { steps: [
	{
		stepIndex: 0,
		role: "PIC",
		label: "PIC Confirmation",
		allowedOutcomes: ["Submit"]
	},
	{
		stepIndex: 1,
		role: "PIC",
		label: "PIC approval",
		allowedOutcomes: [
			"Approve",
			"Edit",
			"Send back"
		]
	},
	{
		stepIndex: 2,
		role: "SIC",
		label: "SIC approval",
		allowedOutcomes: ["Approve", "Send back"]
	},
	{
		stepIndex: 3,
		role: "DPM",
		label: "DPM approval",
		allowedOutcomes: ["Approve", "Send back"]
	}
] };
/** Activity names after the configured renames (PpActivityConfig.name). */
const nameOf = (id, sheetName) => PP_FIELD_CONFIG[id]?.name ?? sheetName;
const RENAMED = new Map(EPMP_ACTIVITIES.filter((a) => nameOf(a.id, a.name) !== a.name).map((a) => [a.name, nameOf(a.id, a.name)]));
/** Option lists that name activities (e.g. "Applicable activities for special part") follow the renames. */
const renameOptions = (s) => s.o?.some((o) => RENAMED.has(o)) ? {
	...s,
	o: s.o.map((o) => RENAMED.get(o) ?? o)
} : s;
const PP_ACTIVITIES = EPMP_ACTIVITIES.map((spec) => {
	const id = spec.id;
	const cfg = PP_FIELD_CONFIG[id];
	const overlay = FIELD_CONFIG_OVERLAY[id] ?? {};
	const fields = (cfg?.fields ?? spec.fields).map((s) => toField(renameOptions(overlay[s.k] ? {
		...s,
		...overlay[s.k]
	} : s)));
	const act = ACTIVITY_RULE_OVERLAY[id];
	const anyVendor = fields.some((x) => !x.dataOnly && (x.enteredBy === "Vendor" || x.validatedBy === "PIC"));
	const legacy = id.startsWith("pp-") ? PP_CATALOGUE_META[`PP${id.slice(3).padStart(2, "0")}`] : void 0;
	return {
		id,
		name: nameOf(id, spec.name),
		scope: spec.scope,
		ownerPersona: "PIC",
		description: legacy?.desc ?? `${nameOf(id, spec.name)}. Tracked under ${spec.milestone}; fields come from the EPMP field specification.`,
		allowNotApplicable: true,
		allowVendorPlannedTimeline: (cfg?.vendorTimeline ?? false) || void 0,
		deviationFlow: [
			"PIC",
			"SIC",
			"DPM"
		],
		trackNgRounds: cfg?.trackNgRounds || void 0,
		timelineTemplate: cfg?.timelineTemplate,
		canReferenceOtherActivities: cfg?.canReferenceOtherActivities || void 0,
		published: true,
		fields,
		validationRules: cfg?.validationRules,
		cascade: cfg?.cascade,
		ryg: cfg?.ryg,
		dependsOn: cfg?.dependsOn,
		...cfg?.fieldGrid ? { fieldGrid: cfg.fieldGrid } : {},
		headline: cfg?.headline,
		followVendorPlan: cfg?.followVendorPlan ?? true,
		parameters: cfg?.parameters ?? act?.parameters,
		groupReviews: cfg?.groupReviews ?? act?.groupReviews,
		deviation: cfg?.deviation ?? act?.deviation ?? beyondMrdDeviation(fields),
		sendBackWhen: cfg?.sendBackWhen,
		approveWhen: cfg?.approveWhen,
		approveHint: cfg?.approveHint,
		approveLabel: cfg?.approveLabel,
		delayPopup: cfg?.delayPopup,
		showApplicability: cfg?.showApplicability || void 0,
		lockWhen: cfg?.lockWhen,
		outsideView: MSIL_VIEW,
		testScenarios: cfg?.testScenarios,
		flow: cfg?.flow ?? (anyVendor ? FLOW_VENDOR_PIC : FLOW_PIC)
	};
});
/** The milestone each activity is tracked under (PP, MPP or SOP). */
const ACTIVITY_MILESTONE = Object.fromEntries([...EPMP_ACTIVITIES.map((a) => [a.id, a.milestone]), ...EXTRA_ACTIVITIES.map((x) => [x.def.id, x.milestone])]);
/** Every seed activity: the EPMP field-sheet activities, then those configured outright (e.g. SOR Adherence). */
const ALL_BLUEPRINTS = [...PP_ACTIVITIES, ...EXTRA_ACTIVITIES.map((x) => x.def)];
[
	"NP1",
	"NP2",
	"NP3",
	"NP4",
	"NP5",
	"NP6"
].map((id) => ({
	id,
	label: id
}));
/**
* Seeds every PP/MPP/SOP sub-type MRD from the milestone's base date: each sub-type sits a few days around the
* base so activities configured against a sub-type have a real date. (The plain keys are kept too so activities
* without a timeline template still resolve.)
*/
function subTypeSeed(pp, mpp, sop) {
	const base = {
		PP: pp,
		MPP: mpp,
		SOP: sop
	};
	const out = {};
	const offsets = {
		Kani: -6,
		Jig: -4,
		Weld: -2,
		Engine: 0,
		Transmission: 2,
		Assembly: 4,
		ActualQVDate: 6
	};
	for (const ms of Object.keys(MILESTONE_SUBTYPES)) for (const st of MILESTONE_SUBTYPES[ms]) out[subTypeMrdKey(ms, st)] = addDaysLocal(base[ms], offsets[st] ?? 0);
	return out;
}
function addDaysLocal(date, days) {
	const d = /* @__PURE__ */ new Date(date + "T00:00:00Z");
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}
/**
* Seed models. SOP is filled on every model; PP/MPP/SOP carry sub-type MRDs (plus a plain base key kept for
* backward compatibility). The optional milestones (Jig, Kani, Weld, Engine, Assembly) are filled on some models
* and left blank on others so "Awaiting MRD" can be demonstrated.
*/
const BASE_MODELS = [
	{
		name: "Swift",
		mrds: {
			PP: "2026-10-24",
			MPP: "2026-11-05",
			SOP: "2026-12-15",
			Jig: "2026-10-30",
			Weld: "2026-11-10",
			...subTypeSeed("2026-10-24", "2026-11-05", "2026-12-15")
		}
	},
	{
		name: "Brezza",
		mrds: {
			PP: "2026-10-26",
			MPP: "2026-11-08",
			SOP: "2026-12-18",
			Engine: "2026-11-12",
			Assembly: "2026-11-20",
			...subTypeSeed("2026-10-26", "2026-11-08", "2026-12-18")
		}
	},
	{
		name: "Baleno",
		mrds: {
			PP: "2026-10-12",
			MPP: "2026-10-16",
			SOP: "2026-11-30",
			...subTypeSeed("2026-10-12", "2026-10-16", "2026-11-30")
		}
	},
	{
		name: "Grand Vitara",
		mrds: {
			PP: "2026-11-02",
			MPP: "2026-11-16",
			SOP: "2026-12-28",
			Jig: "2026-11-10",
			Kani: "2026-11-12",
			Weld: "2026-11-18",
			Engine: "2026-11-22",
			Assembly: "2026-12-01",
			...subTypeSeed("2026-11-02", "2026-11-16", "2026-12-28")
		}
	},
	{
		name: "Fronx",
		mrds: {
			PP: "2026-10-22",
			MPP: "2026-11-04",
			SOP: "2026-12-14",
			Jig: "2026-10-28",
			...subTypeSeed("2026-10-22", "2026-11-04", "2026-12-14")
		}
	},
	{
		name: "Dzire",
		mrds: {
			PP: "2026-10-20",
			MPP: "2026-11-02",
			SOP: "2026-12-12",
			Kani: "2026-11-05",
			...subTypeSeed("2026-10-20", "2026-11-02", "2026-12-12")
		}
	},
	{
		name: "e Vitara",
		mrds: {
			PP: "2027-01-20",
			MPP: "2027-02-15",
			SOP: "2027-03-30",
			...subTypeSeed("2027-01-20", "2027-02-15", "2027-03-30")
		}
	}
];
const PLAN_OFFSETS = {
	"pp-1": {
		startOffset: -180,
		endOffset: -150
	},
	"pp-2": {
		startOffset: -180,
		endOffset: -120
	},
	"pp-3": {
		startOffset: -180,
		endOffset: -120
	},
	"pp-4": {
		startOffset: -90,
		endOffset: -30
	},
	"pp-5": {
		startOffset: -90,
		endOffset: -30
	},
	"pp-6": {
		startOffset: -240,
		endOffset: -210
	},
	"pp-7": {
		startOffset: -240,
		endOffset: -180
	},
	"pp-8": {
		startOffset: -120,
		endOffset: -90
	},
	"pp-9": {
		startOffset: -120,
		endOffset: -60
	},
	"pp-10": {
		startOffset: -60,
		endOffset: -30
	},
	"pp-11": {
		startOffset: -60,
		endOffset: -20
	},
	"pp-12": {
		startOffset: -150,
		endOffset: -20
	},
	"pp-13": {
		startOffset: -150,
		endOffset: -30
	},
	"pp-14": {
		startOffset: -60,
		endOffset: -20
	},
	"pp-15": {
		startOffset: -120,
		endOffset: -20
	},
	"pp-16": {
		startOffset: -45,
		endOffset: -20
	},
	"pp-17": {
		startOffset: -240,
		endOffset: -210
	},
	"pp-18": {
		startOffset: -120,
		endOffset: -20
	},
	"mpp-1": {
		startOffset: -60,
		endOffset: -30
	},
	"mpp-2": {
		startOffset: -45,
		endOffset: -15
	},
	"mpp-3": {
		startOffset: -60,
		endOffset: -20
	},
	"mpp-4": {
		startOffset: -90,
		endOffset: -30
	},
	"mpp-5": {
		startOffset: -60,
		endOffset: -30
	},
	"mpp-6": {
		startOffset: -30,
		endOffset: -15
	},
	"mpp-7": {
		startOffset: -60,
		endOffset: -30
	},
	"mpp-8": {
		startOffset: -60,
		endOffset: -30
	},
	"mpp-9": {
		startOffset: -60,
		endOffset: -20
	},
	"mpp-10": {
		startOffset: -60,
		endOffset: -30
	},
	"mpp-11": {
		startOffset: -45,
		endOffset: -20
	},
	"mpp-12": {
		startOffset: -60,
		endOffset: -20
	},
	"sop-1": {
		startOffset: -60,
		endOffset: -30
	},
	"sop-2": {
		startOffset: -60,
		endOffset: -30
	},
	"sop-3": {
		startOffset: -60,
		endOffset: -20
	},
	"sop-4": {
		startOffset: -60,
		endOffset: -20
	},
	"sop-5": {
		startOffset: -45,
		endOffset: -15
	},
	"sop-6": {
		startOffset: -60,
		endOffset: -20
	},
	"sop-7": {
		startOffset: -60,
		endOffset: -30
	},
	"sop-8": {
		startOffset: -60,
		endOffset: -30
	},
	"sop-9": {
		startOffset: -60,
		endOffset: -30
	},
	"sop-10": {
		startOffset: -60,
		endOffset: -30
	},
	"sop-11": {
		startOffset: -15,
		endOffset: 90
	},
	"sop-12": {
		startOffset: -60,
		endOffset: -30
	},
	"sop-13": {
		startOffset: -60,
		endOffset: -30
	},
	"sop-14": {
		startOffset: -60,
		endOffset: -30
	},
	"sop-15": {
		startOffset: -70,
		endOffset: -10
	},
	"sop-16": {
		startOffset: -70,
		endOffset: -10
	},
	"sop-15d": {
		startOffset: -30,
		endOffset: -15
	},
	"sop-17": {
		startOffset: -60,
		endOffset: -30
	}
};
/**
* The activities this app is configured with (all their template rows): the 14 the client signed off. The rest of
* the activity library (ALL_BLUEPRINTS, incl. sop-9) stays in code for reference but is not seeded; an Admin can
* still build activities in the Builder.
*/
const PROTOTYPE_ACTIVITY_IDS = [
	"pp-1",
	"pp-2",
	"pp-3",
	"pp-4",
	"pp-5",
	"pp-6",
	"pp-9",
	"pp-11",
	"pp-16",
	"mpp-1",
	"mpp-5",
	"mpp-7",
	"mpp-12",
	"sop-15d"
];
const LIBRARY_TEMPLATE_ROWS = ALL_BLUEPRINTS.flatMap((a) => {
	if (a.timelineTemplate && a.timelineTemplate.length > 0) {
		const seen = /* @__PURE__ */ new Set();
		const rows = [];
		for (const entry of a.timelineTemplate) for (const off of entry.offsets) {
			const key = `${off.milestoneId}-${off.subType}`;
			if (seen.has(key)) continue;
			seen.add(key);
			rows.push({
				id: makeTimelineRowId("NP1", a.id, off.milestoneId, off.subType),
				section: "NP1",
				activityId: a.id,
				milestoneId: off.milestoneId,
				subType: off.subType,
				startOffset: -off.minusDays,
				endOffset: -(off.endMinusDays ?? 0)
			});
		}
		return rows;
	}
	return [{
		id: makeTemplateRowId("NP1", a.id, ACTIVITY_MILESTONE[a.id] ?? "PP"),
		section: "NP1",
		activityId: a.id,
		milestoneId: ACTIVITY_MILESTONE[a.id] ?? "PP",
		...PLAN_OFFSETS[a.id] ?? {
			startOffset: -60,
			endOffset: -30
		}
	}];
});
const SEED_TEMPLATE_ROWS = LIBRARY_TEMPLATE_ROWS.filter((r) => PROTOTYPE_ACTIVITY_IDS.includes(r.activityId));
const CONFIGURED = ALL_BLUEPRINTS.filter((a) => SEED_TEMPLATE_ROWS.some((r) => r.activityId === a.id));
ALL_BLUEPRINTS.filter((a) => !CONFIGURED.includes(a)).map((a) => a.id), LIBRARY_TEMPLATE_ROWS.filter((r) => !PROTOTYPE_ACTIVITY_IDS.includes(r.activityId)).map((r) => r.id);
/**
* Governance seed: one archetype whose WBS template holds every existing QA activity (one QA object each, in trial
* order). New QA objects added to it (or to new archetypes) show up in the Activity Builder.
*/
const SEED_ARCHETYPE_ID = "ARC-001";
const SEED_ARCHETYPES = [{
	id: SEED_ARCHETYPE_ID,
	name: "Vehicle Development – QA",
	description: "QA activities for a new vehicle model: Prototype (PP), Mass Pre-Production (MPP) and SOP trials.",
	active: true,
	wbs: [
		{
			id: "PP",
			required: false
		},
		{
			id: "MPP",
			required: false
		},
		{
			id: "SOP",
			required: true
		}
	].flatMap((ms) => [{
		id: ms.id,
		name: ms.id,
		level: "Milestone",
		type: "General",
		dateRequired: ms.required,
		dateTypes: (MILESTONE_SUBTYPES[ms.id] ?? []).map((st) => ({
			id: st,
			label: SUBTYPE_LABEL[st] ?? st
		}))
	}, ...CONFIGURED.map((a, i) => ({
		a,
		i
	})).filter(({ a }) => (ACTIVITY_MILESTONE[a.id] ?? "PP") === ms.id).map(({ a, i }) => ({
		id: `wbs-${i + 1}`,
		name: a.name,
		level: "Activity",
		parentId: ms.id,
		type: "ActivityBuilder",
		activityId: a.id
	}))])
}];
deriveMilestones(SEED_ARCHETYPES);
BASE_MODELS.map((m, i) => ({
	no: `PRJ-${String(i + 1).padStart(4, "0")}`,
	name: m.name,
	archetypeId: SEED_ARCHETYPE_ID,
	master: "Vehicle",
	modelNames: [m.name],
	status: "InExecution",
	initiatedBy: "ModelCoordinator",
	initiatedAt: "2026-10-01T09:00:00.000Z"
}));
/** Seed activity definitions: the 14 configured activities (see ./ppActivities), linked to the seed archetype. */
const SEED_ACTIVITIES = CONFIGURED.map((a) => ({
	...a,
	archetypeId: SEED_ARCHETYPE_ID,
	wbsObjectId: SEED_ARCHETYPES[0].wbs.find((o) => o.activityId === a.id).id,
	defaultMilestoneId: ACTIVITY_MILESTONE[a.id] ?? "PP",
	...a.timelineTemplate?.length ? {} : { defaultWindow: PLAN_OFFSETS[a.id] ?? {
		startOffset: -60,
		endOffset: -30
	} }
}));
const RAW_SEED_ENTRIES = [];
/**
* Seed entries, pruned to the current activity definitions. The blueprints are generated from the client's
* field-validation spreadsheet and can change; any seeded value (or field meta) whose key no longer exists on
* the entry's activity is dropped so stale keys never linger. Entry shells, states and history are kept so the
* demo still shows Approved / Submitted / Sent back / Draft rows.
*/
function pruneEntryValues(entries, defs) {
	const keysByActivity = new Map(defs.map((a) => [a.id, new Set(a.fields.map((f) => f.key))]));
	return entries.map((e) => {
		const keys = keysByActivity.get(e.activityId);
		if (!keys) return e;
		const values = Object.fromEntries(Object.entries(e.values).filter(([k]) => keys.has(k)));
		const fieldMeta = e.fieldMeta ? Object.fromEntries(Object.entries(e.fieldMeta).filter(([k]) => keys.has(k))) : void 0;
		return {
			...e,
			values,
			...fieldMeta ? { fieldMeta } : {}
		};
	});
}
pruneEntryValues(RAW_SEED_ENTRIES, ALL_BLUEPRINTS);
//#endregion
//#region src/engine/rowReview.ts
const matches = (c, row) => c.equals.includes(String(row?.[c.column] ?? ""));
/** Table fields of the activity that have a row review chain. */
function reviewFields(def) {
	return def.fields.filter((f) => f.type === "table" && f.rowReview && f.rowReview.stages.length > 0);
}
/** -1 = with the Vendor, 0..n-1 = awaiting that stage, n = closed. */
function rowStage(row, rv) {
	const s = row?._stage;
	if (typeof s !== "number" || s < 0) return -1;
	return Math.min(s, rv.stages.length);
}
/**
* "Whole set" (RowReview.wholeSet): a row that has reached stage s still waits while any row of the table is before s
* (with the filler, or with an earlier reviewer). Without the setting no row is ever held.
*/
function isRowHeld(rv, rows, row) {
	const s0 = rowStage(row, rv);
	const wf = s0 >= 0 && s0 < rv.stages.length ? rv.stages[s0].waitFor : void 0;
	if (wf && !matches(wf, row)) return true;
	if (!rv.wholeSet) return false;
	const s = rowStage(row, rv);
	if (s <= 0 || s >= rv.stages.length) return false;
	return rows.some((r) => rowStage(r, rv) < s);
}
/** Roles that currently have rows to decide (for the My Work queues). */
function waitingRoles(def, values) {
	const out = /* @__PURE__ */ new Set();
	for (const f of reviewFields(def)) {
		const rv = f.rowReview;
		const rows = Array.isArray(values?.[f.key]) ? values[f.key] : [];
		for (const r of rows) {
			const s = rowStage(r, rv);
			if (s >= 0 && s < rv.stages.length && !isRowHeld(rv, rows, r)) out.add(rv.stages[s].role);
		}
	}
	return [...out];
}
//#endregion
//#region src/domain/people.ts
/**
* People directory (prototype): one staff ID per MSIL person and the vendor code as the vendor's ID, so every screen
* shows the same "ID: Name". Known PICs keep the IDs they already had; anyone else gets a stable ID from their name.
*/
const KNOWN_STAFF_IDS = {
	"Anita Desai": "S10664",
	"Rahul Verma": "S10666",
	"Suresh Nair": "S10667",
	"V. Rao": "S20411",
	"S. Mehta": "S20437",
	"K. Iyer": "S20512"
};
/** The SIC of each QA section (sample data). */
const SIC_BY_SECTION = { NP1: "K. Iyer" };
/** Staff ID of an MSIL person (PIC, SIC, DPM), e.g. 'S10666'. Empty for an empty name. */
function staffIdOf(name) {
	const n = (name ?? "").trim();
	if (!n || n === "Unassigned") return "";
	if (KNOWN_STAFF_IDS[n]) return KNOWN_STAFF_IDS[n];
	return `S${1e4 + Array.from(n).reduce((acc, c) => (acc * 31 + c.charCodeAt(0)) % 89999, 7)}`;
}
/** "S10666: Rahul Verma" (the name alone when there is no ID). */
function picLabel(name) {
	const id = staffIdOf(name);
	return id ? `${id}: ${name}` : name || "";
}
/** "V1001: Minda Industries". */
function vendorLabel(vendorName, vendorCode) {
	return vendorCode ? `${vendorCode}: ${vendorName}` : vendorName;
}
//#endregion
//#region src/domain/today.ts
const KEY = "qa-today-setting";
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
/** Today's calendar date in the browser's time zone, as YYYY-MM-DD. */
function realToday() {
	const d = /* @__PURE__ */ new Date();
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function readTodaySetting() {
	try {
		const s = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "null");
		if (s?.mode === "fixed" && isDate(s.date)) return {
			mode: "fixed",
			date: s.date
		};
	} catch {}
	return { mode: "real" };
}
(() => {
	const s = readTodaySetting();
	return s.mode === "fixed" && s.date ? s.date : realToday();
})();
//#endregion
//#region src/engine/index.ts
/**
* Release handshake state of a part. The latest release record decides whether the part is with the vendor; a
* vendor response (acknowledge / return) counts only if it is newer than that release.
*/
function getReleaseState(partNo, releases, acks) {
	let rel;
	for (const r of releases) {
		if (r.partNo !== partNo) continue;
		if (!rel || r.at > rel.at) rel = r;
	}
	if (!rel || !rel.released) return "Pending";
	let ack;
	for (const a of acks) {
		if (a.partNo !== partNo || a.at <= rel.at) continue;
		if (!ack || a.at > ack.at) ack = a;
	}
	return ack ? ack.status : "Released";
}
/**
* Returns the PIC in force for a part on `date` (YYYY-MM-DD): the latest assignment with
* effectiveFrom <= date (ties broken by assignedAt), otherwise the SAP PIC on the part.
*/
function getPicOn(part, assignments, date) {
	let best;
	for (const a of assignments) {
		if (a.partNo !== part.partNo || a.effectiveFrom > date) continue;
		if (!best || a.effectiveFrom > best.effectiveFrom || a.effectiveFrom === best.effectiveFrom && a.assignedAt > best.assignedAt) best = a;
	}
	return best ? {
		name: best.pic,
		source: "Assigned",
		assignment: best
	} : {
		name: part.pic,
		source: "SAP"
	};
}
/**
* Current pendency of one part × activity item. Approved or not-applicable items are pending with nobody (null).
*  - Submitted: the flow step it is waiting at (e.g. PIC validation, then DPM).
*  - Not started / draft / sent back: the flow's first step (who enters it). If that is the Vendor but the part is
*    not yet with the vendor, it is pending with the PIC to release it (or with the Vendor to acknowledge it).
* Names: PIC from the part (PIC Assignments win), Vendor = vendor name, DPM = the part's DPM; otherwise the role.
*/
function pendencyOf(args, ctx) {
	const { activity, entry, part, status, notApplicable } = args;
	if (notApplicable || status === "Approved") return null;
	const steps = activity.flow.steps;
	let role = status === "Submitted" ? steps[entry?.currentStepIndex ?? 0]?.role ?? steps[steps.length - 1]?.role : steps[0]?.role;
	if (!role) return null;
	if (status === "Submitted" && entry) {
		const later = waitingRoles(activity, entry.values).find((r) => r === "SIC" || r === "DPM");
		if (later) role = later;
	}
	if (entry && steps[0]?.role !== "Vendor" && (status === "Submitted" || status === "Sent back") && !waitingRoles(activity, entry.values).length) {
		if (reviewFields(activity).some((f) => {
			const rows = f.enteredBy === "Vendor" && Array.isArray(entry.values?.[f.key]) ? entry.values[f.key] : [];
			return rows.some((r) => {
				const st = rowStage(r, f.rowReview);
				return st === -1 || st >= 0 && st < f.rowReview.stages.length && isRowHeld(f.rowReview, rows, r);
			});
		})) role = "Vendor";
	}
	if (role === "Vendor") {
		const rs = getReleaseState(part.partNo, ctx.releases, ctx.acks);
		if (rs === "Pending" || rs === "Returned") role = "PIC";
	}
	const picName = getPicOn(part, ctx.picAssignments, ctx.today).name;
	const name = role === "PIC" ? picName ? picLabel(picName) : "Unassigned" : role === "Vendor" ? vendorLabel(part.vendorName, part.vendorCode) : role === "DPM" ? part.attrs?.dpm_name ? picLabel(part.attrs.dpm_name) : "DPM" : role === "SIC" ? SIC_BY_SECTION[part.section] ? picLabel(SIC_BY_SECTION[part.section]) : "SIC" : role;
	return {
		role,
		name
	};
}
//#endregion
//#region tests/_z.ts
const pa = SEED_ACTIVITIES.find((a) => a.id === "mpp-5");
const f = reviewFields(pa);
console.log(f.map((x) => [x.key, x.enteredBy]));
const r = {
	point_no: 1,
	_stage: -1
};
console.log(rowStage(r, f[0].rowReview), waitingRoles(pa, { ng_observations: [r] }));
console.log(pendencyOf({
	activity: pa,
	entry: {
		values: { ng_observations: [{
			point_no: 1,
			_stage: -1
		}] },
		currentStepIndex: 0,
		validationState: "Sent back"
	},
	part: {
		partNo: "P",
		vendorName: "M",
		vendorCode: "V",
		section: "NP1"
	},
	status: "Sent back"
}, {
	picAssignments: [],
	releases: [],
	acks: [],
	today: "2026-10-15"
}));
//#endregion
export {};
