# Build sheet: SOR Adherence

Every setting of this activity, in the order to set it in the Activity Configuration Studio, starting from **Start from scratch**. Generated from the activity’s configuration, so it lists exactly what the activity has. _Italics_ say where to click; field and column names are in quotes.

Build order: 1 workflow steps → 2 create every field and column (names first, so rules can refer to them) → 3 each field’s and column’s settings → 4 If–Then rules → 5 Status & tracking → 6 test scenarios → 7 check and publish.

## 1. Workflow steps

_2 · Workflow & rules → pick “Vendor fills, PIC approves” (or any start), then click each step to set it; add steps with the + beside a step._

### Step 1: Vendor Entry
- **Actor**: Vendor
- **Step label**: “Vendor Entry”
- **Allowed outcomes**: “Submit”

### Step 2: PIC Validation
- **Actor**: PIC
- **Step label**: “PIC Validation”
- **Allowed outcomes**: “Approve”, “Edit”, “Send back”

## 2. Create every field and column

_1 · Form → click the item in the field library. Then set **Name on the form** and, under **More settings**, **Saved as** (while the field is new). For a table, add its columns with the + chips under Columns and set each column’s name, type and **Saved as** (cog → More column settings)._

| # | Library item | Name on the form | Saved as | Section | Filled in by |
|---|---|---|---|---|---|
| 1 | Repeatable table | Adherence summary | `adherence_summary` | Adherence summary | Vendor |
| 2 | Repeatable table | Agreed points: under implementation | `agreed_under_points` | Agreed points: under implementation | Vendor |
| 3 | Repeatable table | Disagreed points (from PP) | `disagreed_points` | Disagreed points (from PP) | Vendor |
| 4 | Calculated (gives Number) | Disagreed → Agreed | `converted_points` | Conversion snapshot | System (automatic) |
| 5 | Calculated (gives Short text) | Converted points by classification | `converted_by_classification` | Conversion snapshot | System (automatic) |
| 6 | Calculated (gives Number) | Total points under implementation | `points_under_impl` | Conversion snapshot | System (automatic) |
| 7 | Calculated (gives Number) | Points with target date after MRD | `points_after_mrd` | Conversion snapshot | System (automatic) |
| 8 | Calculated (gives Number) | Disagreed total | `disagreed_total_all` | Conversion snapshot | System (automatic) |
| 9 | Calculated (gives Number) | Disagreed → Agreed % | `conversion_pct` | Conversion snapshot | System (automatic) |

**Columns of “Adherence summary”** (in this order; remove the starting “Description” column if not listed):

| # | Column | Saved as | Type |
|---|---|---|---|
| 1 | SOR category | `sor_category` | Short text |
| 2 | At PP – Total points | `sor_total` | Number |
| 3 | At PP – Not applicable | `na_total` | Number |
| 4 | Agreed at PP – Total | `agreed_total` | Number |
| 5 | Agreed at PP – Implemented | `agreed_impl` | Number |
| 6 | Agreed at PP – Under impl. | `agreed_under` | Number |
| 7 | Disagreed at PP – Total | `disagreed_total` | Number |
| 8 | Disagreed at PP – Implemented | `disagreed_impl` | Number |
| 9 | Disagreed at PP – Under impl. | `disagreed_under` | Number |
| 10 | Disagreed at PP – Not impl. | `disagreed_not_impl` | Number |

**Columns of “Agreed points: under implementation”** (in this order; remove the starting “Description” column if not listed):

| # | Column | Saved as | Type |
|---|---|---|---|
| 1 | SOR category | `sor_category` | Short text |
| 2 | SOR point | `sor_point` | Long text |
| 3 | Delay reason | `delay_reason` | Long text |
| 4 | Target date | `target_date` | Date |

**Columns of “Disagreed points (from PP)”** (in this order; remove the starting “Description” column if not listed):

| # | Column | Saved as | Type |
|---|---|---|---|
| 1 | SOR category | `pp_category` | Short text |
| 2 | Disagreed point | `sor_point` | Long text |
| 3 | Disagree reason | `disagree_reason` | Long text |
| 4 | Status at MPP | `status` | Dropdown |
| 5 | Target date | `target_date` | Date |
| 6 | Remark | `remark` | Long text |
| 7 | Classification at PP | `pp_classification` | Short text |
| 8 | Classification at MPP | `mpp_classification` | Dropdown |

## 3. Settings of each field and column

_Select the field on the form (hidden helpers are listed under the form, “Worked out by the system”). The rules that show, hide, require or lock it are in section 4._

### Adherence summary `adherence_summary`
- **Type** _(the library item you picked)_: “Repeatable table”
- **Source** _(Where the value comes from)_: “Typed in by a person”
- **Entered by** _(Field panel (top))_: Vendor
- **Validated by** _(More settings → + Add a setting)_: PIC
- **Mandatory** _(Field panel (top))_: on
- **Section / group** _(Field panel (top))_: “Adherence summary”
- **On the dashboard** _(Dashboard and lists)_: off
- **Rows come from** _(More settings → + Add a setting)_: “Another activity's table”
  - **Activity**: “SOR sharing and confirmation of SOR points”
  - **Its table key**: “sor_categories”
  - **This column ← source column**: “sor_category” → “sor_category_name”; “sor_total” → “total”; “na_total” → “not_applicable”; “agreed_total” → “agree”; “disagreed_total” → “disagree”

#### Column “SOR category” `sor_category`
- **Filled by** _(Who fills it in)_: System (automatic)

#### Column “At PP – Total points” `sor_total`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Header group** _(Column (top))_: “At PP”

#### Column “At PP – Not applicable” `na_total`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Header group** _(Column (top))_: “At PP”

#### Column “Agreed at PP – Total” `agreed_total`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Header group** _(Column (top))_: “Agreed at PP”

#### Column “Agreed at PP – Implemented” `agreed_impl`
- **Required on every row** _(When it is needed)_: on
- **Header group** _(Column (top))_: “Agreed at PP”

#### Column “Agreed at PP – Under impl.” `agreed_under`
- **Required on every row** _(When it is needed)_: on
- **Header group** _(Column (top))_: “Agreed at PP”

#### Column “Disagreed at PP – Total” `disagreed_total`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Header group** _(Column (top))_: “Disagreed at PP”

#### Column “Disagreed at PP – Implemented” `disagreed_impl`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Calculated per row** _(Who fills it in)_:
   1. Always the number of rows in “Disagreed points (from PP)” where “SOR category” is this row’s “SOR category” and “Status at MPP” is “Implemented”
- **Header group** _(Column (top))_: “Disagreed at PP”

#### Column “Disagreed at PP – Under impl.” `disagreed_under`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Calculated per row** _(Who fills it in)_:
   1. Always the number of rows in “Disagreed points (from PP)” where “SOR category” is this row’s “SOR category” and “Status at MPP” is “Under implementation”
- **Header group** _(Column (top))_: “Disagreed at PP”

#### Column “Disagreed at PP – Not impl.” `disagreed_not_impl`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Calculated per row** _(Who fills it in)_:
   1. Always the number of rows in “Disagreed points (from PP)” where “SOR category” is this row’s “SOR category” and “Status at MPP” is “Not implemented”
- **Header group** _(Column (top))_: “Disagreed at PP”

### Agreed points: under implementation `agreed_under_points`
- **Type** _(the library item you picked)_: “Repeatable table”
- **Source** _(Where the value comes from)_: “Typed in by a person”
- **Entered by** _(Field panel (top))_: Vendor
- **Validated by** _(More settings → + Add a setting)_: PIC
- **Mandatory** _(Field panel (top))_: on
- **Section / group** _(Field panel (top))_: “Agreed points: under implementation”
- **On the dashboard** _(Dashboard and lists)_: off
- **Rows come from** _(More settings → + Add a setting)_: “One row per count”
  - **Counted table**: “Adherence summary”
  - **Count column**: “Agreed at PP – Under impl.”
  - **Label column**: “SOR category”
  - **Label into**: “SOR category”
- **One row is called** _(Table settings (under the columns))_: “point”

#### Column “SOR category” `sor_category`
- **Filled by** _(Who fills it in)_: System (automatic)

#### Column “SOR point” `sor_point`
- **Required on every row** _(When it is needed)_: on

#### Column “Delay reason” `delay_reason`
- **Required on every row** _(When it is needed)_: on

#### Column “Target date” `target_date`
- **Required on every row** _(When it is needed)_: on
- **Red "!" with a message when** _(How it looks)_:
  - **When**: “Target date” is later than the MRD
  - **Message**: “Target date is after MRD”

### Disagreed points (from PP) `disagreed_points`
- **Type** _(the library item you picked)_: “Repeatable table”
- **Source** _(Where the value comes from)_: “Typed in by a person”
- **Entered by** _(Field panel (top))_: Vendor
- **Validated by** _(More settings → + Add a setting)_: PIC
- **Mandatory** _(Field panel (top))_: on
- **Section / group** _(Field panel (top))_: “Disagreed points (from PP)”
- **On the dashboard** _(Dashboard and lists)_: off
- **Rows come from** _(More settings → + Add a setting)_: “Another activity's table”
  - **Activity**: “SOR sharing and confirmation of SOR points”
  - **Its table key**: “disagreed_points”
  - **This column ← source column**: “_sl” → “_sl”; “pp_category” → “category”; “sor_point” → “requirement”; “disagree_reason” → “reason”; “pp_classification” → “classification”
- **One row is called** _(Table settings (under the columns))_: “point”
- **Rows grouped by column (e.g. round)** _(How rows behave)_: “SOR category”

#### Column “SOR category” `pp_category`
- **Filled by** _(Who fills it in)_: System (automatic)

#### Column “Disagreed point” `sor_point`
- **Filled by** _(Who fills it in)_: System (automatic)

#### Column “Disagree reason” `disagree_reason`
- **Filled by** _(Who fills it in)_: System (automatic)

#### Column “Status at MPP” `status`
- **Options** _(Column (top))_: “Implemented”, “Under implementation”, “Not implemented”
- **Filled by** _(Who fills it in)_: Vendor
- **Required on every row** _(When it is needed)_: on

#### Column “Target date” `target_date`
- **Filled by** _(Who fills it in)_: Vendor
- **Shown on a row when** _(Who can see it)_: “Status at MPP” is “Under implementation”
- **Required on a row when** _(When it is needed)_: “Status at MPP” is “Under implementation”
- **Red "!" with a message when** _(How it looks)_:
  - **When**: “Target date” is later than the MRD
  - **Message**: “Target date is after MRD”

#### Column “Remark” `remark`
- **Filled by** _(Who fills it in)_: Vendor
- **Shown on a row when** _(Who can see it)_: “Status at MPP” is “Under implementation”
- **Required on a row when** _(When it is needed)_: “Status at MPP” is “Under implementation”

#### Column “Classification at PP” `pp_classification`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Never shown to the vendor** _(Who can see it)_: on

#### Column “Classification at MPP” `mpp_classification`
- **Options** _(Column (top))_: “Ok As Is”, “Ok with Cost Up”, “Alt Control”
- **Filled by** _(Who fills it in)_: PIC
- **Never shown to the vendor** _(Who can see it)_: on
- **Required on every row** _(When it is needed)_: on

### Disagreed → Agreed `converted_points`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **The vendor sees it** _(Who fills it in, sees it and changes it)_: off
- **Section / group** _(Field panel (top))_: “Conversion snapshot”
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the total of “Adherence summary → Disagreed at PP – Implemented” and “Adherence summary → Disagreed at PP – Under impl.”
- **Shown as a KPI tile** _(More settings → + Add a setting)_:
  - **Shown small beside it**: “Disagreed → Agreed %”
  - **Suffix**: “%”
- **On the dashboard** _(Dashboard and lists)_: on

### Converted points by classification `converted_by_classification`
- **Type** _(Field panel → Gives)_: “Short text”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **The vendor sees it** _(Who fills it in, sees it and changes it)_: off
- **Section / group** _(Field panel (top))_: “Conversion snapshot”
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the number of rows per value of “Disagreed points (from PP) → Classification at PP” where “Status at MPP” is not “Not implemented”
- **Shown as a KPI tile** _(More settings → + Add a setting)_: add it (nothing inside to set)
- **On the dashboard** _(Dashboard and lists)_: off

### Total points under implementation `points_under_impl`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **The vendor sees it** _(Who fills it in, sees it and changes it)_: off
- **Section / group** _(Field panel (top))_: “Conversion snapshot”
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the total of “Adherence summary → Agreed at PP – Under impl.” and “Adherence summary → Disagreed at PP – Under impl.”
- **Shown as a KPI tile** _(More settings → + Add a setting)_: add it (nothing inside to set)
- **On the dashboard** _(Dashboard and lists)_: on

### Points with target date after MRD `points_after_mrd`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **The vendor sees it** _(Who fills it in, sees it and changes it)_: off
- **Section / group** _(Field panel (top))_: “Conversion snapshot”
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the number of rows in “Agreed points: under implementation” and “Disagreed points (from PP)” where “Target date” is later than the MRD
- **Shown as a KPI tile** _(More settings → + Add a setting)_: add it (nothing inside to set)
- **On the dashboard** _(Dashboard and lists)_: on

### Disagreed total `disagreed_total_all`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **The vendor sees it** _(Who fills it in, sees it and changes it)_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Section / group** _(Field panel (top))_: “Conversion snapshot”
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the total of “Adherence summary → Disagreed at PP – Total”
- **On the dashboard** _(Dashboard and lists)_: off

### Disagreed → Agreed % `conversion_pct`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **The vendor sees it** _(Who fills it in, sees it and changes it)_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Section / group** _(Field panel (top))_: “Conversion snapshot”
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always “Disagreed → Agreed” as a percentage of “Disagreed total”, rounded to 0 decimals
- **On the dashboard** _(Dashboard and lists)_: on
- **KPI role** _(Dashboard and lists)_: “percentage”

## 4. If–Then rules

_2 · Workflow & rules → type each sentence into “Type a rule: IF … THEN …” and press Add, or use Add decision and the controls. Rules with “(detailed)” use a comparison set with the Edit controls of the check._


## 5. Status & tracking and other activity settings

- **Activity name** _(Name at the top of the Studio)_: “SOR Adherence”
- **Scope** _(1 · Form, with no field selected (Activity details))_: “Both”
- **Owner persona** _(3 · Status & tracking → Other activity settings → + Add a setting)_: PIC
- **Description** _(1 · Form, with no field selected (Activity details))_: “SOR Adherence at MPP: the PP SOR points, implemented / under implementation, and their conversion.”
- **Progress Status: the activity's work stages ("Closed" is added)** _(3 · Status & tracking → Progress stages)_:
  1.
     - **Step**: “Adherence summary”
     - **Done when**: “_state” is “Submitted” or “_state” is “Approved”
  2.
     - **Step**: “Points under implementation”
     - **Done when**: “_state” is “Approved”
- **Deviation approval chain** _(3 · Status & tracking → Deviation)_: PIC, SIC, DPM
- **Checks on save / submit** _(3 · Status & tracking → Other activity settings → + Add a setting)_:
  1.
     - **Rule id**: “sora-agreed”
     - **Scope ("fields" or { "tableField": … })**: “Every row of “Adherence summary””
     - **Left (sum of)**: “Agreed at PP – Implemented”, “Agreed at PP – Under impl.”
     - **Must be**: “=”
     - **Right (sum of)**: “Agreed at PP – Total”
     - **Message**: “Agreed: Implemented + Under impl. ({left}) must equal Total ({right})”
- **How outside roles see the reviewers** _(3 · Status & tracking → Pop-ups and what others see)_:
  - **Roles**: Vendor
  - **See every reviewer as**: “MSIL”
- **The PIC may mark parts Not applicable** _(2 · Workflow & rules → Workflow settings)_: on
- **Planned dates follow the vendor's approved plan** _(3 · Status & tracking → Planning)_: on
- **Planned window (days from MRD)** _(3 · Status & tracking → Planning)_:
  - **Start (days from MRD)**: -60
  - **End (days from MRD)**: -20
- **Depends on (finish-to-start)** _(3 · Status & tracking → Depends on other activities)_:
  1.
     - **Predecessor activity**: “OTOP status”
     - **Type**: “Finish to start”
     - **Lag (days)**: 0
     - **For the trials**: “MPP”

## 7. Check and publish

- _5 · Test & publish → Checks_: no “Must fix” items.
- _Test scenarios_: run them all; the result must match what each says.
- _Setup coverage_: the activity has 241 settings in all (this sheet lists every one of them, nested settings included).
- _Track it under_, a version note, **Publish activity**.