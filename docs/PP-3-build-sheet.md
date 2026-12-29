# Build sheet: SOR sharing and confirmation of SOR points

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
| 1 | Repeatable table | SOR categories | `sor_categories` | — | Vendor |
| 2 | Repeatable table | Disagreed points (one row per disagreed point) | `disagreed_points` | — | Vendor |

**Columns of “SOR categories”** (in this order; remove the starting “Description” column if not listed):

| # | Column | Saved as | Type |
|---|---|---|---|
| 1 | SOR category | `sor_category_name` | Short text |
| 2 | Total | `total` | Number |
| 3 | Agree | `agree` | Number |
| 4 | Disagree | `disagree` | Number |
| 5 | Not applicable | `not_applicable` | Number |

**Columns of “Disagreed points (one row per disagreed point)”** (in this order; remove the starting “Description” column if not listed):

| # | Column | Saved as | Type |
|---|---|---|---|
| 1 | SOR category | `category` | Short text |
| 2 | Disagreed point | `requirement` | Long text |
| 3 | Disagree reason | `reason` | Long text |
| 4 | PIC decision | `pic_decision` | Dropdown |
| 5 | Classification | `classification` | Dropdown |
| 6 | PIC remark | `pic_remark` | Long text |
| 7 | SIC decision | `sic_decision` | Dropdown |
| 8 | Send back to | `sic_route` | Dropdown |
| 9 | SIC comment | `sic_comment` | Long text |
| 10 | DPM decision | `dpm_decision` | Dropdown |
| 11 | DPM comment | `dpm_comment` | Long text |

## 3. Settings of each field and column

_Select the field on the form (hidden helpers are listed under the form, “Worked out by the system”). The rules that show, hide, require or lock it are in section 4._

### SOR categories `sor_categories`
- **Type** _(the library item you picked)_: “Repeatable table”
- **Source** _(Where the value comes from)_: “Typed in by a person”
- **Entered by** _(Field panel (top))_: Vendor
- **Validated by** _(More settings → + Add a setting)_: PIC
- **Mandatory** _(Field panel (top))_: on
- **On the dashboard** _(Dashboard and lists)_: off

#### Column “SOR category” `sor_category_name`
- **Required on every row** _(When it is needed)_: on

#### Column “Total” `total`
- **Required on every row** _(When it is needed)_: on

#### Column “Agree” `agree`
- **Required on every row** _(When it is needed)_: on

#### Column “Disagree” `disagree`
- **Required on every row** _(When it is needed)_: on

#### Column “Not applicable” `not_applicable`
- **Required on every row** _(When it is needed)_: on

### Disagreed points (one row per disagreed point) `disagreed_points`
- **Type** _(the library item you picked)_: “Repeatable table”
- **Source** _(Where the value comes from)_: “Typed in by a person”
- **Entered by** _(Field panel (top))_: Vendor
- **Validated by** _(More settings → + Add a setting)_: PIC
- **Mandatory** _(Field panel (top))_: off
- **On the dashboard** _(Dashboard and lists)_: off
- **Rows come from** _(More settings → + Add a setting)_: “One row per count”
  - **Counted table**: “SOR categories”
  - **Count column**: “Disagree”
  - **Label column**: “SOR category”
  - **Label into**: “SOR category”
  - **Rows may be deleted**: on
- **One row is called** _(Table settings (under the columns))_: “point”
- **Each row reviewed (review steps)** _(Approval of each row (choose the role, then “…using existing columns” when its columns are already in the table, or Add reviewer to create them; then the review step and More review settings))_:
  - **Review steps (in order)**:
    1.
       - **Who decides**: PIC
       - **Decision column**: “PIC decision”
       - **Accept value**: “Accept”
       - **Reject value**: “Send back”
       - **Other columns this step fills**: “Classification”, “PIC remark”
       - **Comment column (sent back with the row)**: “PIC remark”
       - **Sent back to**:
         1.
            - **Button / choice**: “Send back to Vendor”
            - **Goes to**: “Vendor”
    2.
       - **Who decides**: SIC
       - **Decision column**: “SIC decision”
       - **Accept value**: “Accept”
       - **Reject value**: “Reject”
       - **Other columns this step fills**: “SIC comment”, “Send back to”
       - **Comment column (sent back with the row)**: “SIC comment”
       - **Sent back to**:
         1.
            - **Button / choice**: “Send back to Vendor”
            - **Goes to**: “Vendor”
         2.
            - **Button / choice**: “Send back to PIC”
            - **Goes to**: “PIC”
       - **Column where the reviewer picks where it goes**: “Send back to”
    3.
       - **Who decides**: DPM
       - **Decision column**: “DPM decision”
       - **Accept value**: “Accept”
       - **Reject value**: “Reject”
       - **Other columns this step fills**: “DPM comment”
       - **Comment column (sent back with the row)**: “DPM comment”
       - **Sent back to**:
         1.
            - **Button / choice**: “Send back to PIC”
            - **Goes to**: “PIC”
  - **The whole set moves together from step to step**: on
  - **How outside roles see the reviewers**:
    - **Roles**: Vendor
    - **See every reviewer as**: “MSIL”

#### Column “SOR category” `category`
- **Filled by** _(Who fills it in)_: System (automatic)

#### Column “Disagreed point” `requirement`
- **Required on every row** _(When it is needed)_: on

#### Column “Disagree reason” `reason`
- **Required on every row** _(When it is needed)_: on

#### Column “PIC decision” `pic_decision`
- **Options** _(Column (top))_: “Accept”, “Send back”
- **Filled by** _(Who fills it in)_: PIC
- **Required on every row** _(When it is needed)_: on

#### Column “Classification” `classification`
- **Options** _(Column (top))_: “Alt Control”, “Not Feasible”, “Denial”, “Cost Up”
- **Filled by** _(Who fills it in)_: PIC
- **Never shown to the vendor** _(Who can see it)_: on
- **Shown only while column … is one of …** _(Who can see it)_: “PIC decision” is one of “Accept”
- **Required while column … is one of …** _(When it is needed)_: “PIC decision” is one of “Accept”

#### Column “PIC remark” `pic_remark`
- **Filled by** _(Who fills it in)_: PIC
- **Never shown to the vendor** _(Who can see it)_: on
- **Shown only while column … is one of …** _(Who can see it)_: “PIC decision” is one of “Accept”, “Send back”
- **Required while column … is one of …** _(When it is needed)_: “PIC decision” is one of “Accept”, “Send back”
- **Mandatory mode** _(More column settings → + Add a setting)_: “when”

#### Column “SIC decision” `sic_decision`
- **Options** _(Column (top))_: “Accept”, “Reject”
- **Filled by** _(Who fills it in)_: SIC
- **Never shown to the vendor** _(Who can see it)_: on
- **Shown only while column … is one of …** _(Who can see it)_: “PIC decision” is one of “Accept”
- **Required while column … is one of …** _(When it is needed)_: “PIC decision” is one of “Accept”

#### Column “Send back to” `sic_route`
- **Options** _(Column (top))_: “Send back to Vendor”, “Send back to PIC”
- **Filled by** _(Who fills it in)_: SIC
- **Never shown to the vendor** _(Who can see it)_: on
- **Shown only while column … is one of …** _(Who can see it)_: “SIC decision” is one of “Reject”
- **Required while column … is one of …** _(When it is needed)_: “SIC decision” is one of “Reject”

#### Column “SIC comment” `sic_comment`
- **Filled by** _(Who fills it in)_: SIC
- **Never shown to the vendor** _(Who can see it)_: on
- **Shown only while column … is one of …** _(Who can see it)_: “PIC decision” is one of “Accept”
- **Required while column … is one of …** _(When it is needed)_: “SIC decision” is one of “Reject”

#### Column “DPM decision” `dpm_decision`
- **Options** _(Column (top))_: “Accept”, “Reject”
- **Filled by** _(Who fills it in)_: DPM
- **Never shown to the vendor** _(Who can see it)_: on
- **Shown only while column … is one of …** _(Who can see it)_: “SIC decision” is one of “Accept”
- **Required while column … is one of …** _(When it is needed)_: “SIC decision” is one of “Accept”

#### Column “DPM comment” `dpm_comment`
- **Filled by** _(Who fills it in)_: DPM
- **Never shown to the vendor** _(Who can see it)_: on
- **Shown only while column … is one of …** _(Who can see it)_: “SIC decision” is one of “Accept”
- **Required while column … is one of …** _(When it is needed)_: “DPM decision” is one of “Reject”

## 4. If–Then rules

_2 · Workflow & rules → type each sentence into “Type a rule: IF … THEN …” and press Add, or use Add decision and the controls. Rules with “(detailed)” use a comparison set with the Edit controls of the check._

1. IF PIC rejects a row of “Disagreed points (one row per disagreed point)”, THEN send it back to Vendor.
2. IF SIC rejects a row of “Disagreed points (one row per disagreed point)”, THEN send it back to Vendor.
3. IF SIC rejects a row of “Disagreed points (one row per disagreed point)”, THEN send it back to PIC.
4. IF DPM rejects a row of “Disagreed points (one row per disagreed point)”, THEN send it back to PIC.

## 5. Status & tracking and other activity settings

- **Activity name** _(Name at the top of the Studio)_: “SOR sharing and confirmation of SOR points”
- **Scope** _(1 · Form, with no field selected (Activity details))_: “Both”
- **Owner persona** _(3 · Status & tracking → Other activity settings → + Add a setting)_: PIC
- **Description** _(1 · Form, with no field selected (Activity details))_: “Vendor captures and closes compliance/adherence points, deviations and approvals for SOR sharing and confirmation.”
- **Progress Status: the activity's work stages ("Closed" is added)** _(3 · Status & tracking → Progress stages)_:
  1.
     - **Step**: “SOR points confirmed by vendor”
     - **Done when**: “_state” is “Submitted” or “_state” is “Approved”
  2.
     - **Step**: “Disagreed points reviewed”
     - **Done when**: “_state” is “Approved”
- **Deviation approval chain** _(3 · Status & tracking → Deviation)_: PIC, SIC, DPM
- **Checks on save / submit** _(3 · Status & tracking → Other activity settings → + Add a setting)_:
  1.
     - **Rule id**: “pp3-sum”
     - **Scope ("fields" or { "tableField": … })**: “Every row of “SOR categories””
     - **Left (sum of)**: “Agree”, “Disagree”, “Not applicable”
     - **Must be**: “=”
     - **Right (sum of)**: “Total”
- **How outside roles see the reviewers** _(3 · Status & tracking → Pop-ups and what others see)_:
  - **Roles**: Vendor
  - **See every reviewer as**: “MSIL”
- **The PIC may mark parts Not applicable** _(2 · Workflow & rules → Workflow settings)_: on
- **Planned dates follow the vendor's approved plan** _(3 · Status & tracking → Planning)_: on
- **Planned window (days from MRD)** _(3 · Status & tracking → Planning)_:
  - **Start (days from MRD)**: -180
  - **End (days from MRD)**: -120

## 7. Check and publish

- _5 · Test & publish → Checks_: no “Must fix” items.
- _Test scenarios_: run them all; the result must match what each says.
- _Setup coverage_: the activity has 170 settings in all (this sheet lists every one of them, nested settings included).
- _Track it under_, a version note, **Publish activity**.