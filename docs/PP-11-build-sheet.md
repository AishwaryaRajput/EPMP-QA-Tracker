# Build sheet: Part inspection with deviation status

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
| 1 | Short text, then Type → button | Defect history in SAP (lessons learnt) | `sap_defect_history` | — | System (automatic) |
| 2 | Yes / No | Inspection applicability (on basis of part applicable for PP trial) | `inspection_applicability` | — | Vendor |
| 3 | Long text | Reason (not applicable) | `applicability_reason` | — | Vendor |
| 4 | Date | Inspection target date | `inspection_target_date` | — | System (automatic) |
| 5 | Yes / No | Evidence attachment | `evidence_attachment` | — | System (automatic) |
| 6 | Repeatable table | First inspection | `first_inspection` | — | Vendor |
| 7 | Calculated (gives Number) | Current round | `current_round` | — | System (automatic) |
| 8 | Calculated (gives Number) | Next NG point number | `next_point_no` | — | System (automatic) |
| 9 | Calculated (gives Number) | NG points raised | `new_points` | — | System (automatic) |
| 10 | Calculated (gives Number) | NG points in the current round | `round_points` | — | System (automatic) |
| 11 | Calculated (gives Number) | Points of the current round not settled | `round_open` | — | System (automatic) |
| 12 | Calculated (gives Number) | Points of the current round not closed by MSIL | `round_unclosed` | — | System (automatic) |
| 13 | Calculated (gives Number) | Points of the round just re-inspected not settled | `prev_round_open` | — | System (automatic) |
| 14 | Calculated (gives Number) | Plans the vendor still owes | `pic_points_waiting` | — | System (automatic) |
| 15 | Calculated (gives Number) | Closure comments the vendor still owes | `closure_waiting` | — | System (automatic) |
| 16 | Calculated (gives Number) | Points of the current round ready for the next | `round_ready` | — | System (automatic) |
| 17 | Calculated (gives Number) | Points of the round just re-inspected ready for the next | `prev_round_ready` | — | System (automatic) |
| 18 | Calculated (gives Number) | Points still being decided (any round) | `pending_any` | — | System (automatic) |
| 19 | Calculated (gives Number) | Re-inspections without their actual date | `host_missing` | — | System (automatic) |
| 20 | Calculated (gives Date) | Next re-inspection target date | `next_target` | — | System (automatic) |
| 21 | Calculated (gives Number) | Re-inspection rows | `reinspection_rows` | — | System (automatic) |
| 22 | Calculated (gives Number) | Round 1 NG points | `round1_points` | — | System (automatic) |
| 23 | Calculated (gives Number) | Round 1 points the PIC acted on | `pic_round1_acts` | — | System (automatic) |
| 24 | Calculated (gives Dropdown) | Inspection status (PIC) | `inspection_status` | — | System (automatic) |
| 25 | Calculated (gives Dropdown) | Case status | `case_status` | — | System (automatic) |
| 26 | Repeatable table | Correction rounds | `ng_rows` | — | Vendor |
| 27 | Calculated (gives flag) | Correction beyond MRD | `correction_beyond_mrd` | — | System (automatic) |
| 28 | Repeatable table | Re-inspection | `reinspection` | — | Vendor |
| 29 | Dropdown | Deviation raised | `deviation_raised` | Deviation | PIC |
| 30 | Short text | E-Doc number | `e_doc_number` | Deviation | PIC |
| 31 | Dropdown | Deviation approval status | `deviation_approval_status` | Deviation | PIC |

**Columns of “First inspection”** (in this order; remove the starting “Description” column if not listed):

| # | Column | Saved as | Type |
|---|---|---|---|
| 1 | Inspection target date | `target_date` | Date |
| 2 | Actual inspection date – Vendor | `vendor_date` | Date |
| 3 | Actual inspection date – PIC (MSIL) | `msil_date` | Date |
| 4 | ECN against which the part was checked | `ecn` | Short text |
| 5 | Inspection status – Vendor | `vendor_status` | Dropdown |
| 6 | Inspection status – PIC (MSIL) | `msil_status` | Dropdown |
| 7 | PIC status by default | `pic_ng_default` | Short text |
| 8 | Evidence in SAP | `evidence` | Short text |
| 9 | Upload evidence | `evidence_file` | File upload |
| 10 | Vendor matches PIC | `match` | Short text |
| 11 | Delay reason | `reason` | Dropdown |
| 12 | Reason for beyond MRD | `mrd_reason` | Dropdown |
| 13 | Remark | `remark` | Long text |

**Columns of “Correction rounds”** (in this order; remove the starting “Description” column if not listed):

| # | Column | Saved as | Type |
|---|---|---|---|
| 1 | Round | `round` | Number |
| 2 | # | `point_no` | Number |
| 3 | Carried from round | `carried` | Number |
| 4 | NG raised by | `raised_by` | Short text |
| 5 | NG category | `cat` | Dropdown |
| 6 | NG observation | `obs` | Long text |
| 7 | Point status | `pt_status` | Dropdown |
| 8 | Original timeline | `pt_first_due` | Date |
| 9 | Revised timeline | `pt_due` | Date |
| 10 | Closure left open by MSIL | `reclosing` | Short text |
| 11 | Vendor comment | `reclose_comment` | Long text |
| 12 | New target date | `new_due` | Date |
| 13 | Vendor action plan | `pt_plan` | Long text |
| 14 | Vendor action | `vendor_judgment` | Dropdown |
| 15 | Vendor closure comment | `vendor_closure` | Long text |
| 16 | Closed on | `closed_on` | Date |
| 17 | Reason closed after timeline | `late_reason` | Long text |
| 18 | Timeline revision | `revise` | Dropdown |
| 19 | PIC review of Point Closure (pic_judgment) | `pic_judgment` | Dropdown |
| 20 | Action plan accepted (previous round) | `plan_ok` | Short text |
| 21 | Action plan carried on | `plan_src` | Long text |
| 22 | Overdue | `overdue_row` | Short text |
| 23 | PIC may decide | `decide_ok` | Short text |
| 24 | Correction timeline | `date` | Date |
| 25 | Action plan | `plan` | Long text |
| 26 | Beyond MRD remark | `mrd_remark` | Long text |
| 27 | PIC review of Point Closure (pic_decision) | `pic_decision` | Dropdown |
| 28 | PIC closed on | `pic_judged_on` | Date |
| 29 | PIC closure comment | `pic_closure_comment` | Long text |
| 30 | PIC remark | `pic_remark` | Long text |

**Columns of “Re-inspection”** (in this order; remove the starting “Description” column if not listed):

| # | Column | Saved as | Type |
|---|---|---|---|
| 1 | Re-inspection target date | `target_date` | Date |
| 2 | Actual re-inspection date – Vendor | `vendor_date` | Date |
| 3 | Actual re-inspection date – PIC (MSIL) | `msil_date` | Date |
| 4 | Round done | `round_done` | Short text |
| 5 | Evidence attachment | `evidence` | File upload |
| 6 | Delay remark | `remark` | Long text |

## 3. Settings of each field and column

_Select the field on the form (hidden helpers are listed under the form, “Worked out by the system”). The rules that show, hide, require or lock it are in section 4._

### Defect history in SAP (lessons learnt) `sap_defect_history`
- **Type** _(More settings → Type)_: “button”
- **Source** _(Where the value comes from)_: “Fetched from SAP”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Link to SAP records** _(SAP records link)_:
  - **SAP table**: “defect-report”
  - **Match column**: “part_name”
  - **…against the part's**: “partName”
  - **Newest first by**: “problem_date”
  - **At most records**: 10
- **On the dashboard** _(Dashboard and lists)_: off

### Inspection applicability (on basis of part applicable for PP trial) `inspection_applicability`
- **Type** _(More settings → Type)_: “Yes / No”
- **Source** _(Where the value comes from)_: “Typed in by a person”
- **Entered by** _(Field panel (top))_: Vendor
- **Validated by** _(More settings → + Add a setting)_: PIC
- **Mandatory** _(Field panel (top))_: on
- **Locked once the form is submitted** _(Who fills it in, sees it and changes it)_: on
- **On the dashboard** _(Dashboard and lists)_: off

### Reason (not applicable) `applicability_reason`
- **Type** _(More settings → Type)_: “Long text”
- **Source** _(Where the value comes from)_: “Typed in by a person”
- **Entered by** _(Field panel (top))_: Vendor
- **Validated by** _(More settings → + Add a setting)_: PIC
- **Mandatory** _(Field panel (top))_: off
- **On the dashboard** _(Dashboard and lists)_: off

### Inspection target date `inspection_target_date`
- **Type** _(More settings → Type)_: “Date”
- **Source** _(Where the value comes from)_: “Fetched from ENOVIA”
- **Fetched as soon as the form opens** _(Where the value comes from)_: on
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(More settings → Not on the form)_: on
- **On the dashboard** _(Dashboard and lists)_: off

### Evidence attachment `evidence_attachment`
- **Type** _(More settings → Type)_: “Yes / No”
- **Source** _(Where the value comes from)_: “Fetched from SAP”
- **Fetched as soon as the form opens** _(Where the value comes from)_: on
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(More settings → Not on the form)_: on
- **On the dashboard** _(Dashboard and lists)_: off

### First inspection `first_inspection`
- **Type** _(More settings → Type)_: “Repeatable table”
- **Source** _(Where the value comes from)_: “Typed in by a person”
- **Entered by** _(Field panel (top))_: Vendor
- **Validated by** _(More settings → + Add a setting)_: PIC
- **Mandatory** _(Field panel (top))_: off
- **The vendor sees it** _(Who fills it in, sees it and changes it)_: on
- **On the dashboard** _(Dashboard and lists)_: off
- **Holds a delay reason (Lessons learnt)** _(More settings → + Add a setting)_: on
- **One row is called** _(Table settings (under the columns))_: “inspection”
- **At most rows** _(Table settings (under the columns))_: 1
- **Sent cells stay as sent** _(How rows behave)_: on
- **…also when the form is sent back** _(How rows behave)_: on
- **Shown inside the groups of table** _(Round cards, summary and status)_: “Correction rounds”
- **Row n shown in group n + ** _(Round cards, summary and status)_: 0

#### Column “Inspection target date” `target_date`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Calculated per row** _(Who fills it in)_:
   1. IF the form field “Inspection target date” is filled in, THEN the value of the form field “Inspection target date”
   2. OTHERWISE “”

#### Column “Actual inspection date – Vendor” `vendor_date`
- **Filled by** _(Who fills it in)_: Vendor
- **Required on every row** _(When it is needed)_: on
- **Header group** _(Column (top))_: “Actual inspection date”

#### Column “Actual inspection date – PIC (MSIL)” `msil_date`
- **Filled by** _(Who fills it in)_: PIC
- **Required on a row when** _(When it is needed)_: “Inspection status – PIC (MSIL)” is filled in or “Actual inspection date – Vendor” is filled in
- **Required only to send the form on** _(When it is needed)_: on
- **Read-only on a row when** _(When it can be changed)_: “Actual inspection date – Vendor” is empty and “Actual inspection date – PIC (MSIL)” is empty
- **Message in a locked cell** _(When it can be changed)_: “Opens once the vendor gives the actual inspection date.”
- **A submitted cell is editable again when** _(When it can be changed)_: “Actual inspection date – Vendor” is filled in
- **Stays editable on earlier rows** _(When it can be changed)_: on
- **Header group** _(Column (top))_: “Actual inspection date”

#### Column “ECN against which the part was checked” `ecn`
- **Filled by** _(Who fills it in)_: Vendor
- **Required on every row** _(When it is needed)_: on

#### Column “Inspection status – Vendor” `vendor_status`
- **Options** _(Column (top))_: “OK”, “NG”
- **Filled by** _(Who fills it in)_: Vendor
- **Required on every row** _(When it is needed)_: on
- **Header group** _(Column (top))_: “Inspection status”

#### Column “Inspection status – PIC (MSIL)” `msil_status`
- **Options** _(Column (top))_: “OK”, “NG”
- **Filled by** _(Who fills it in)_: PIC
- **Required on a row when** _(When it is needed)_: “Actual inspection date – PIC (MSIL)” is filled in or “Actual inspection date – Vendor” is filled in
- **Read-only on a row when** _(When it can be changed)_: “Actual inspection date – Vendor” is empty and “Inspection status – PIC (MSIL)” is empty
- **Message in a locked cell** _(When it can be changed)_: “Opens once the vendor gives the actual inspection date.”
- **A submitted cell is editable again when** _(When it can be changed)_: “Actual inspection date – Vendor” is filled in
- **Stays editable on earlier rows** _(When it can be changed)_: on
- **System writes today's date when** _(Who fills it in)_: “Inspection status – PIC (MSIL)” is filled in or “Round 1 NG points” is greater than 0
- **…writing this column's value instead of today** _(Who fills it in)_: “PIC status by default”
- **Header group** _(Column (top))_: “Inspection status”

#### Column “PIC status by default” `pic_ng_default`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Calculated per row** _(Who fills it in)_:
   1. IF “Round 1 NG points” is greater than 0, THEN “NG”
   2. OTHERWISE “”
- **Only these roles see it** _(Who can see it)_: System (automatic)

#### Column “Evidence in SAP” `evidence`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Calculated per row** _(Who fills it in)_:
   1. IF “Evidence attachment” is “Y”, THEN “Yes”
   2. ELSE IF “Evidence attachment” is “N”, THEN “No”
   3. OTHERWISE “”

#### Column “Upload evidence” `evidence_file`
- **Filled by** _(Who fills it in)_: Vendor

#### Column “Vendor matches PIC” `match`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Calculated per row** _(Who fills it in)_:
   1. IF “Inspection status – PIC (MSIL)” is filled in and “Inspection status – Vendor” is the field “Inspection status – PIC (MSIL)”, THEN “Yes”
   2. ELSE IF “Inspection status – PIC (MSIL)” is filled in, THEN “No”
   3. OTHERWISE “”
- **Never shown to the vendor** _(Who can see it)_: on

#### Column “Delay reason” `reason`
- **Options from a master list** _(More column settings → + Add a setting)_: the master list “Delay reasons”
- **Filled by** _(Who fills it in)_: Vendor
- **Shown on a row when** _(Who can see it)_: ((“Inspection target date” is filled in and (“Actual inspection date – Vendor” is later than the field “Inspection target date” or (“Actual inspection date – Vendor” is empty and today is later than the field “Inspection target date”))) and (the MRD is empty or (“Actual inspection date – Vendor” is filled in and “Actual inspection date – Vendor” is on or before the MRD) or (“Actual inspection date – Vendor” is empty and today is on or before the MRD))) and (“Inspection status – Vendor” is “OK” and “Inspection status – PIC (MSIL)” is not “NG”)
- **Required on a row when** _(When it is needed)_: ((“Inspection target date” is filled in and (“Actual inspection date – Vendor” is later than the field “Inspection target date” or (“Actual inspection date – Vendor” is empty and today is later than the field “Inspection target date”))) and (the MRD is empty or (“Actual inspection date – Vendor” is filled in and “Actual inspection date – Vendor” is on or before the MRD) or (“Actual inspection date – Vendor” is empty and today is on or before the MRD))) and (“Inspection status – Vendor” is “OK” and “Inspection status – PIC (MSIL)” is not “NG”)

#### Column “Reason for beyond MRD” `mrd_reason`
- **Options from a master list** _(More column settings → + Add a setting)_: the master list “Delay reasons”
- **Filled by** _(Who fills it in)_: Vendor
- **Shown on a row when** _(Who can see it)_: (the MRD is filled in and (“Actual inspection date – Vendor” is later than the MRD or (“Actual inspection date – Vendor” is empty and “Inspection target date” is filled in and today is later than the MRD))) and (“Inspection status – Vendor” is “OK” and “Inspection status – PIC (MSIL)” is not “NG”)
- **Required on a row when** _(When it is needed)_: (the MRD is filled in and (“Actual inspection date – Vendor” is later than the MRD or (“Actual inspection date – Vendor” is empty and “Inspection target date” is filled in and today is later than the MRD))) and (“Inspection status – Vendor” is “OK” and “Inspection status – PIC (MSIL)” is not “NG”)

#### Column “Remark” `remark`
- **Filled by** _(Who fills it in)_: Vendor
- **Shown on a row when** _(Who can see it)_: (((“Inspection target date” is filled in and (“Actual inspection date – Vendor” is later than the field “Inspection target date” or (“Actual inspection date – Vendor” is empty and today is later than the field “Inspection target date”))) and (the MRD is empty or (“Actual inspection date – Vendor” is filled in and “Actual inspection date – Vendor” is on or before the MRD) or (“Actual inspection date – Vendor” is empty and today is on or before the MRD))) and (“Inspection status – Vendor” is “OK” and “Inspection status – PIC (MSIL)” is not “NG”)) or ((the MRD is filled in and (“Actual inspection date – Vendor” is later than the MRD or (“Actual inspection date – Vendor” is empty and “Inspection target date” is filled in and today is later than the MRD))) and (“Inspection status – Vendor” is “OK” and “Inspection status – PIC (MSIL)” is not “NG”))
- **Required on a row when** _(When it is needed)_: (((“Inspection target date” is filled in and (“Actual inspection date – Vendor” is later than the field “Inspection target date” or (“Actual inspection date – Vendor” is empty and today is later than the field “Inspection target date”))) and (the MRD is empty or (“Actual inspection date – Vendor” is filled in and “Actual inspection date – Vendor” is on or before the MRD) or (“Actual inspection date – Vendor” is empty and today is on or before the MRD))) and (“Inspection status – Vendor” is “OK” and “Inspection status – PIC (MSIL)” is not “NG”)) or ((the MRD is filled in and (“Actual inspection date – Vendor” is later than the MRD or (“Actual inspection date – Vendor” is empty and “Inspection target date” is filled in and today is later than the MRD))) and (“Inspection status – Vendor” is “OK” and “Inspection status – PIC (MSIL)” is not “NG”))

### Current round `current_round`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always “Re-inspection rows” plus 1
- **On the dashboard** _(Dashboard and lists)_: off

### Next NG point number `next_point_no`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always “NG points raised” plus 1
- **On the dashboard** _(Dashboard and lists)_: off

### NG points raised `new_points`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the number of rows in “Correction rounds” where “Carried from round” is empty
- **On the dashboard** _(Dashboard and lists)_: off

### NG points in the current round `round_points`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the number of rows in “Correction rounds” where “Round” is the field “Current round”
- **On the dashboard** _(Dashboard and lists)_: off

### Points of the current round not settled `round_open`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the number of rows in “Correction rounds” where “Round” is the field “Current round” and (“PIC review of Point Closure (pic_judgment)” is not “Accept” and (“PIC review of Point Closure (pic_decision)” is not “Accept” or ((“Carried from round” is empty or “PIC review of Point Closure (pic_judgment)” is “Reject” or (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”)) and (“Action plan” is empty or “Correction timeline” is empty))))
- **On the dashboard** _(Dashboard and lists)_: off

### Points of the current round not closed by MSIL `round_unclosed`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the number of rows in “Correction rounds” where “Round” is the field “Current round” and “PIC review of Point Closure (pic_judgment)” is not “Accept”
- **On the dashboard** _(Dashboard and lists)_: off

### Points of the round just re-inspected not settled `prev_round_open`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the number of rows in “Correction rounds” where “Round” is the field “Re-inspection rows” and (“PIC review of Point Closure (pic_judgment)” is not “Accept” and (“PIC review of Point Closure (pic_decision)” is not “Accept” or ((“Carried from round” is empty or “PIC review of Point Closure (pic_judgment)” is “Reject” or (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”)) and (“Action plan” is empty or “Correction timeline” is empty))))
- **On the dashboard** _(Dashboard and lists)_: off

### Plans the vendor still owes `pic_points_waiting`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the number of rows in “Correction rounds” where (“Carried from round” is empty or “PIC review of Point Closure (pic_judgment)” is “Reject” or (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”)) and (“Action plan” is empty or “Correction timeline” is empty)
- **On the dashboard** _(Dashboard and lists)_: off

### Closure comments the vendor still owes `closure_waiting`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the number of rows in “Correction rounds” where “Carried from round” is filled in and “Vendor action” is empty and “Overdue” is not “Yes” and “Revised timeline” is filled in and “Revised timeline” is on or before today
- **On the dashboard** _(Dashboard and lists)_: off

### Points of the current round ready for the next `round_ready`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the number of rows in “Correction rounds” where “Round” is the field “Current round” and (“PIC review of Point Closure (pic_judgment)” is not “Accept” and (“Carried from round” is empty or “PIC review of Point Closure (pic_judgment)” is “Reject” or (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”)) and (“_stage” is at least 0 or “_note” is empty or “Action plan” is not the field “_returned.plan”) and “Action plan” is filled in and “Correction timeline” is filled in)
- **On the dashboard** _(Dashboard and lists)_: off

### Points of the round just re-inspected ready for the next `prev_round_ready`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the number of rows in “Correction rounds” where “Round” is the field “Re-inspection rows” and (“PIC review of Point Closure (pic_judgment)” is not “Accept” and (“Carried from round” is empty or “PIC review of Point Closure (pic_judgment)” is “Reject” or (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”)) and (“_stage” is at least 0 or “_note” is empty or “Action plan” is not the field “_returned.plan”) and “Action plan” is filled in and “Correction timeline” is filled in)
- **On the dashboard** _(Dashboard and lists)_: off

### Points still being decided (any round) `pending_any`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the number of rows in “Correction rounds” where “PIC review of Point Closure (pic_judgment)” is not “Accept” and (“PIC review of Point Closure (pic_decision)” is not “Accept” or “Action plan” is empty or “Correction timeline” is empty)
- **On the dashboard** _(Dashboard and lists)_: off

### Re-inspections without their actual date `host_missing`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the number of rows in “Re-inspection” where “Actual re-inspection date – Vendor” is empty
- **On the dashboard** _(Dashboard and lists)_: off

### Next re-inspection target date `next_target`
- **Type** _(Field panel → Gives)_: “Date”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the latest / highest “Correction rounds → Correction timeline” where “Round” is the field “Current round” and “PIC review of Point Closure (pic_judgment)” is not “Accept”
- **On the dashboard** _(Dashboard and lists)_: off

### Re-inspection rows `reinspection_rows`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the number of rows in “Re-inspection”
- **On the dashboard** _(Dashboard and lists)_: off

### Round 1 NG points `round1_points`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the number of rows in “Correction rounds” where “Round” is 1
- **On the dashboard** _(Dashboard and lists)_: off

### Round 1 points the PIC acted on `pic_round1_acts`
- **Type** _(Field panel → Gives)_: “Number”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. Always the number of rows in “Correction rounds” where “Round” is 1 and (“NG raised by” is “PIC” or “PIC review of Point Closure (pic_decision)” is filled in or “_stage” is at least 1)
- **On the dashboard** _(Dashboard and lists)_: off

### Inspection status (PIC) `inspection_status`
- **Type** _(Field panel → Gives)_: “Dropdown”
- **Options** _(Field panel (top))_: “OK”, “NG”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. IF “Re-inspection rows” is greater than 0 and “NG points in the current round” is greater than 0 and “Points of the current round not closed by MSIL” is 0 and “Points still being decided (any round)” is 0 and “Re-inspections without their actual date” is 0, THEN “OK”
   2. ELSE IF “Re-inspection rows” is greater than 0, THEN “NG”
   3. ELSE IF “First inspection → Inspection status – PIC (MSIL)” is filled in, THEN the value of “First inspection → Inspection status – PIC (MSIL)”
   4. ELSE IF “Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – Vendor” is “NG”, THEN “NG”
   5. OTHERWISE “”
- **On the dashboard** _(Dashboard and lists)_: on
- **Column in the part list** _(Dashboard and lists)_: on
- **Counts in the vendor track record as** _(More settings → + Add a setting)_: “Inspection / audit result”
  - **NG value**: “NG”

### Case status `case_status`
- **Type** _(Field panel → Gives)_: “Dropdown”
- **Options** _(Field panel (top))_: “Open”, “Closed”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. IF “Inspection status (PIC)” is “OK”, THEN “Closed”
   2. ELSE IF “Inspection status (PIC)” is “NG”, THEN “Open”
   3. ELSE IF “Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – Vendor” is “NG”, THEN “Open”
   4. OTHERWISE “”
- **On the dashboard** _(Dashboard and lists)_: on
- **Column in the part list** _(Dashboard and lists)_: on

### Correction rounds `ng_rows`
- **Type** _(More settings → Type)_: “Repeatable table”
- **Source** _(Where the value comes from)_: “Typed in by a person”
- **Entered by** _(Field panel (top))_: Vendor
- **Validated by** _(More settings → + Add a setting)_: PIC
- **Mandatory** _(Field panel (top))_: off
- **The vendor sees it** _(Who fills it in, sees it and changes it)_: on
- **On the dashboard** _(Dashboard and lists)_: off
- **Counts in the vendor track record as** _(More settings → + Add a setting)_: “NG category”
  - **Column**: “NG category”
- **One row is called** _(Table settings (under the columns))_: “NG point”
- **No serial-number column** _(Round cards, summary and status)_: on
- **Only these roles add / remove rows** _(How rows behave)_: Vendor, PIC
- **Each row reviewed (review steps)** _(Approval of each row (Add reviewer, then the review step and More review settings))_:
  - **Review steps (in order)**:
    1.
       - **Who decides**: PIC
       - **Decision column**: “PIC review of Point Closure (pic_decision)”
       - **Accept value**: “Accept”
       - **Reject value**: “Reject”
       - **Other columns this step fills**: “PIC remark”, “PIC closed on”, “PIC closure comment”
       - **Comment column (sent back with the row)**: “PIC remark”
       - **Sent back to**:
         1.
            - **Button / choice**: “Send back to Vendor”
            - **Goes to**: “Vendor”
       - **Also write the decision into**:
         - **Column**: “PIC review of Point Closure (pic_judgment)”
         - **Only when column … is one of …**: “Vendor action” is one of “Closed”
         - **Also the day of the decision into**: “PIC closed on”
       - **Waits until column … is one of …**: “PIC may decide” is one of “Yes”
       - **Shown while it waits**: “Waiting: the vendor closes the point or gives a new plan and timeline; a closure after its action plan is accepted”
       - **Columns of this step kept when the row goes back**: “PIC closed on”
       - **A rejected closure goes back alone ({ when, clear, mark })**: a rejected row where “Vendor action” is one of “Closed” goes back with only “Vendor action”, “Vendor closure comment”, “Closed on”, “Reason closed after timeline”, “PIC review of Point Closure (pic_judgment)”, “PIC closure comment”, “Vendor comment”, “New target date” emptied, and marks “Closure left open by MSIL” as “Yes”
  - **Each row is sent on its own when complete**: on
  - **The reviewers add rows too (the filler completes them)**: on
  - **A row sent back goes again only once one of these changed**: “Action plan”
  - **The filler keeps updating a row awaiting a decision**: off
  - **Every row closed approves the form**: off
  - **How outside roles see the reviewers**:
    - **Roles**: Vendor
    - **See every reviewer as**: “MSIL”
- **Row status chip** _(Round cards, summary and status)_:
  - **Status column**: “Point status”
  - **Colour per status**: “Closure awaiting MSIL” → “accent”; “Closure awaiting MSIL · plan pending” → “warning”; “Closure rejected” → “danger”; “New target date given” → “accent”; “New target date requested” → “warning”; “Overdue” → “danger”; “Due this week” → “warning”; “Plan accepted: vendor to close” → “neutral”; “Closed on time” → “success”; “Closed late” → “danger”
  - **Status counted on time**: “Closed on time”
  - **Status counted late**: “Closed late”
- **Rows grouped by column (e.g. round)** _(How rows behave)_: “Round”
- **Points summary above the rounds** _(Round cards, summary and status)_: on
- **Progress-bar steps** _(Round cards, summary and status)_:
  1.
     - **Step**: “Applicability”
     - **Done when**: “Inspection applicability (on basis of part applicable for PP trial)” is filled in
  2.
     - **Step**: “First inspection”
     - **Done when**: “First inspection → Inspection status – Vendor” is filled in and (“First inspection → Inspection status – PIC (MSIL)” is filled in or (“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – Vendor” is “NG”))
  3.
     - **Step**: “Correcting NG points”
     - **Done when**: “Case status” is “Closed”
  4.
     - **Step**: “Closed”
     - **Done when**: “Case status” is “Closed”

#### Column “Round” `round`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Filled by the system when a row is added** _(Who fills it in)_: “A field of the activity”
  - **Field**: “Current round”

#### Column “#” `point_no`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Filled by the system when a row is added** _(Who fills it in)_: “A field of the activity”
  - **Field**: “Next NG point number”

#### Column “Carried from round” `carried`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Only these roles see it** _(Who can see it)_: System (automatic)

#### Column “NG raised by” `raised_by`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Filled by the system when a row is added** _(Who fills it in)_: “The role adding the row”

#### Column “NG category” `cat`
- **Options** _(Column (top))_: “Appearance”, “Dimension”, “Material”, “Performance”, “Regulation”
- **Filled by the role named in column** _(Who fills it in)_: “NG raised by”
- **Required on every row** _(When it is needed)_: on
- **Read-only on a row when** _(When it can be changed)_: “Carried from round” is filled in

#### Column “NG observation” `obs`
- **Filled by the role named in column** _(Who fills it in)_: “NG raised by”
- **Required on every row** _(When it is needed)_: on
- **Read-only on a row when** _(When it can be changed)_: “Carried from round” is filled in

#### Column “Point status” `pt_status`
- **Options** _(Column (top))_: “Closure awaiting MSIL”, “Closure awaiting MSIL · plan pending”, “Closure rejected”, “New target date given”, “New target date requested”, “Overdue”, “Due this week”, “Plan accepted: vendor to close”, “Closed on time”, “Closed late”
- **Filled by** _(Who fills it in)_: System (automatic)
- **Calculated per row** _(Who fills it in)_:
   1. IF “Carried from round” is filled in and “PIC review of Point Closure (pic_judgment)” is “Accept” and (“Original timeline” is empty or “Closed on” is empty or “Closed on” is on or before the field “Original timeline”), THEN “Closed on time”
   2. ELSE IF “Carried from round” is filled in and “PIC review of Point Closure (pic_judgment)” is “Accept”, THEN “Closed late”
   3. ELSE IF “Carried from round” is filled in and “PIC review of Point Closure (pic_judgment)” is “Reject”, THEN “Closure rejected”
   4. ELSE IF “Carried from round” is filled in and “Vendor action” is “Closed” and “Action plan accepted (previous round)” is not “Accept”, THEN “Closure awaiting MSIL · plan pending”
   5. ELSE IF “Carried from round” is filled in and “Closure left open by MSIL” is “Yes” and “Vendor action” is empty, THEN “Closure rejected”
   6. ELSE IF “Carried from round” is filled in and “Vendor action” is “Closed”, THEN “Closure awaiting MSIL”
   7. ELSE IF (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”) and “PIC review of Point Closure (pic_decision)” is “Accept”, THEN “New target date given”
   8. ELSE IF “Carried from round” is filled in and “Timeline revision” is “Revise timeline”, THEN “New target date requested”
   9. ELSE IF “Carried from round” is filled in and “Vendor action” is not “Closed” and “Revised timeline” is filled in and today is later than the field “Revised timeline”, THEN “Overdue”
   10. ELSE IF “Carried from round” is filled in and “Revised timeline” is filled in and “Revised timeline” is on or before today + 7 days, THEN “Due this week”
   11. ELSE IF “Carried from round” is filled in, THEN “Plan accepted: vendor to close”
   12. OTHERWISE “”
- **Shown on a row when** _(Who can see it)_: “Carried from round” is filled in

#### Column “Original timeline” `pt_first_due`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Shown on a row when** _(Who can see it)_: “Carried from round” is filled in

#### Column “Revised timeline” `pt_due`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Calculated per row** _(Who fills it in)_:
   1. IF “New target date” is filled in, THEN the value of “New target date”
   2. OTHERWISE the value of “Revised timeline”
- **Shown on a row when** _(Who can see it)_: “Carried from round” is filled in and “Revised timeline” is filled in and “Revised timeline” is not the field “Original timeline”

#### Column “Closure left open by MSIL” `reclosing`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Only these roles see it** _(Who can see it)_: System (automatic)

#### Column “Vendor comment” `reclose_comment`
- **Filled by** _(Who fills it in)_: Vendor
- **Shown on a row when** _(Who can see it)_: “Carried from round” is filled in and (“Closure left open by MSIL” is “Yes” or “Vendor comment” is filled in)
- **Required on a row when** _(When it is needed)_: “Carried from round” is filled in and “Closure left open by MSIL” is “Yes”
- **Read-only on a row when** _(When it can be changed)_: “PIC review of Point Closure (pic_judgment)” is filled in

#### Column “New target date” `new_due`
- **Filled by** _(Who fills it in)_: Vendor
- **Shown on a row when** _(Who can see it)_: “Carried from round” is filled in and (“Closure left open by MSIL” is “Yes” or “New target date” is filled in)
- **Required on a row when** _(When it is needed)_: “Carried from round” is filled in and “Closure left open by MSIL” is “Yes”
- **Read-only on a row when** _(When it can be changed)_: “PIC review of Point Closure (pic_judgment)” is filled in

#### Column “Vendor action plan” `pt_plan`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Shown on a row when** _(Who can see it)_: “Carried from round” is filled in

#### Column “Vendor action” `vendor_judgment`
- **Options** _(Column (top))_: “Closed”
- **Filled by** _(Who fills it in)_: Vendor
- **Shown on a row when** _(Who can see it)_: “Carried from round” is filled in and (“Timeline revision” is not “Revise timeline” or “Vendor action” is filled in)
- **Read-only on a row when** _(When it can be changed)_: “PIC review of Point Closure (pic_judgment)” is filled in or (“Vendor action” is empty and (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”)) or (“Vendor action” is empty and (“Carried from round” is filled in and “Vendor action” is not “Closed” and “Revised timeline” is filled in and today is later than the field “Revised timeline”) and “Action plan” is filled in and “Correction timeline” is filled in)
- **Message in a locked cell** _(When it can be changed)_: “Moved on: closed in the next round, or the timeline is being revised.”

#### Column “Vendor closure comment” `vendor_closure`
- **Filled by** _(Who fills it in)_: Vendor
- **Shown on a row when** _(Who can see it)_: “Carried from round” is filled in and “Vendor action” is “Closed”
- **Required on a row when** _(When it is needed)_: “Carried from round” is filled in and “Vendor action” is “Closed”
- **Read-only on a row when** _(When it can be changed)_: “PIC review of Point Closure (pic_judgment)” is filled in

#### Column “Closed on” `closed_on`
- **Filled by** _(Who fills it in)_: Vendor
- **Shown on a row when** _(Who can see it)_: “Carried from round” is filled in and “Vendor action” is “Closed”
- **Required on a row when** _(When it is needed)_: “Carried from round” is filled in and “Vendor action” is “Closed”
- **Read-only on a row when** _(When it can be changed)_: “PIC review of Point Closure (pic_judgment)” is filled in

#### Column “Reason closed after timeline” `late_reason`
- **Filled by** _(Who fills it in)_: Vendor
- **Shown on a row when** _(Who can see it)_: “Carried from round” is filled in and (“Vendor action” is “Closed” and “Closed on” is filled in and “Revised timeline” is filled in and “Closed on” is later than the field “Revised timeline”)
- **Required on a row when** _(When it is needed)_: “Carried from round” is filled in and (“Vendor action” is “Closed” and “Closed on” is filled in and “Revised timeline” is filled in and “Closed on” is later than the field “Revised timeline”)
- **Read-only on a row when** _(When it can be changed)_: “PIC review of Point Closure (pic_judgment)” is filled in

#### Column “Timeline revision” `revise`
- **Options** _(Column (top))_: “Revise timeline”
- **Filled by** _(Who fills it in)_: Vendor
- **Shown on a row when** _(Who can see it)_: “Carried from round” is filled in and (“Timeline revision” is filled in or (“Action plan accepted (previous round)” is “Accept” and “Vendor action” is empty and “PIC review of Point Closure (pic_judgment)” is empty and “Closure left open by MSIL” is not “Yes”))
- **Read-only on a row when** _(When it can be changed)_: “PIC review of Point Closure (pic_judgment)” is filled in or “Vendor action” is filled in or (“Timeline revision” is filled in and “_stage” is at least 0)
- **An action offered but never owed** _(How it looks)_: on
- **Shown inside the cell of column** _(How it looks)_: “Vendor action”
- **Words shown for the options** _(How it looks)_: “Revise timeline” → “Revise date”

#### Column “PIC review of Point Closure (pic_judgment)” `pic_judgment`
- **Options** _(Column (top))_: “Accept”, “Reject”
- **Filled by** _(Who fills it in)_: System (automatic)
- **Shown on a row when** _(Who can see it)_: “Carried from round” is filled in and “PIC review of Point Closure (pic_judgment)” is “Reject”
- **Words shown for the options** _(How it looks)_: “Accept” → “Closed”; “Reject” → “Open”

#### Column “Action plan accepted (previous round)” `plan_ok`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Only these roles see it** _(Who can see it)_: System (automatic)

#### Column “Action plan carried on” `plan_src`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Calculated per row** _(Who fills it in)_:
   1. IF “Carried from round” is filled in, THEN the value of “Vendor action plan”
   2. OTHERWISE the value of “Action plan”
- **Only these roles see it** _(Who can see it)_: System (automatic)

#### Column “Overdue” `overdue_row`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Calculated per row** _(Who fills it in)_:
   1. IF “Carried from round” is filled in and “Vendor action” is not “Closed” and “Revised timeline” is filled in and today is later than the field “Revised timeline”, THEN “Yes”
   2. OTHERWISE “”
- **Only these roles see it** _(Who can see it)_: System (automatic)

#### Column “PIC may decide” `decide_ok`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Calculated per row** _(Who fills it in)_:
   1. IF “Carried from round” is filled in and “Vendor action” is “Closed” and “PIC review of Point Closure (pic_judgment)” is empty and “Action plan accepted (previous round)” is not “Accept”, THEN “No”
   2. ELSE IF “Carried from round” is filled in and “PIC review of Point Closure (pic_judgment)” is empty and “Vendor action” is empty and (“Action plan” is empty or “Correction timeline” is empty), THEN “No”
   3. OTHERWISE “Yes”
- **Only these roles see it** _(Who can see it)_: System (automatic)

#### Column “Correction timeline” `date`
- **Filled by** _(Who fills it in)_: Vendor
- **Shown on a row when** _(Who can see it)_: “Carried from round” is empty or “PIC review of Point Closure (pic_judgment)” is “Reject” or (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”)
- **Required on a row when** _(When it is needed)_: “Carried from round” is empty or “PIC review of Point Closure (pic_judgment)” is “Reject” or (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”)

#### Column “Action plan” `plan`
- **Filled by** _(Who fills it in)_: Vendor
- **Shown on a row when** _(Who can see it)_: “Carried from round” is empty or “PIC review of Point Closure (pic_judgment)” is “Reject” or (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”)
- **Required on a row when** _(When it is needed)_: “Carried from round” is empty or “PIC review of Point Closure (pic_judgment)” is “Reject” or (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”)
- **Other header on some rows** _(How it looks)_:
  - **On rows where**: “Carried from round” is filled in
  - **Header**: “Vendor comment”
- **Coloured tags above the cell** _(How it looks)_:
  1.
     - **Tag**: “Timeline passed”
     - **When**: (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”) and (“Carried from round” is filled in and “Vendor action” is not “Closed” and “Revised timeline” is filled in and today is later than the field “Revised timeline”)
     - **Colour**: “warning”
  2.
     - **Tag**: “New target date given”
     - **When**: (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”) and (“Revised timeline” is empty or today is on or before the field “Revised timeline”)
     - **Colour**: “accent”

#### Column “Beyond MRD remark” `mrd_remark`
- **Filled by** _(Who fills it in)_: Vendor
- **Shown on a row when** _(Who can see it)_: (“Carried from round” is empty or “PIC review of Point Closure (pic_judgment)” is “Reject” or (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”)) and (the MRD is filled in and “Correction timeline” is later than the MRD)
- **Required on a row when** _(When it is needed)_: (“Carried from round” is empty or “PIC review of Point Closure (pic_judgment)” is “Reject” or (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”)) and (the MRD is filled in and “Correction timeline” is later than the MRD)
- **Coloured tags above the cell** _(How it looks)_:
  1.
     - **Tag**: “Beyond MRD”
     - **When**: (“Carried from round” is empty or “PIC review of Point Closure (pic_judgment)” is “Reject” or (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”)) and (the MRD is filled in and “Correction timeline” is later than the MRD)
     - **Colour**: “danger”

#### Column “PIC review of Point Closure (pic_decision)” `pic_decision`
- **Options** _(Column (top))_: “Accept”, “Reject”
- **Filled by** _(Who fills it in)_: PIC
- **Required on every row** _(When it is needed)_: on
- **Other header on some rows** _(How it looks)_:
  - **On rows where**: “Carried from round” is empty or “PIC review of Point Closure (pic_judgment)” is “Reject” or (“Carried from round” is filled in and “Timeline revision” is “Revise timeline”)
  - **Header**: “PIC review of Action Plan”
  - **Words shown there**: “Accept” → “Accept”; “Reject” → “Send back”
- **Words shown for the options** _(How it looks)_: “Accept” → “Closed”; “Reject” → “Open”

#### Column “PIC closed on” `pic_judged_on`
- **Filled by** _(Who fills it in)_: PIC
- **Shown on a row when** _(Who can see it)_: “Carried from round” is filled in and (“Vendor action” is “Closed” or “PIC review of Point Closure (pic_judgment)” is filled in) and (“PIC review of Point Closure (pic_judgment)” is filled in or “PIC review of Point Closure (pic_decision)” is filled in or “PIC closed on” is filled in)
- **Read-only on a row when** _(When it can be changed)_: “PIC review of Point Closure (pic_judgment)” is filled in
- **System writes today's date when** _(Who fills it in)_: “PIC closed on” is filled in or (“Carried from round” is filled in and “Vendor action” is “Closed” and “PIC review of Point Closure (pic_judgment)” is empty and “PIC review of Point Closure (pic_decision)” is filled in)
- **Other header on some rows** _(How it looks)_:
  - **On rows where**: “PIC review of Point Closure (pic_judgment)” is “Reject” or (“PIC review of Point Closure (pic_judgment)” is empty and “PIC review of Point Closure (pic_decision)” is “Reject”)
  - **Header**: “PIC checked on”

#### Column “PIC closure comment” `pic_closure_comment`
- **Filled by** _(Who fills it in)_: PIC
- **Shown only while column … is one of …** _(Who can see it)_: “PIC review of Point Closure (pic_decision)” is one of “Accept”
- **Shown on a row when** _(Who can see it)_: “Carried from round” is filled in and “Vendor action” is “Closed” and “PIC review of Point Closure (pic_decision)” is “Accept” and “PIC review of Point Closure (pic_judgment)” is not “Reject”

#### Column “PIC remark” `pic_remark`
- **Filled by** _(Who fills it in)_: PIC
- **Shown only while column … is one of …** _(Who can see it)_: “PIC review of Point Closure (pic_decision)” is one of “Reject”
- **Required while column … is one of …** _(When it is needed)_: “PIC review of Point Closure (pic_decision)” is one of “Reject”

### Correction beyond MRD `correction_beyond_mrd`
- **Type** _(Field panel → Gives)_: “flag”
- **Source** _(Where the value comes from)_: “Worked out by the system”
- **Entered by** _(Field panel (top))_: System (automatic)
- **Mandatory** _(Field panel (top))_: off
- **Hidden from the form (kept in the setup)** _(How it is worked out → Show it on the form (off))_: on
- **Calculated as (IF / THEN)** _(How it is worked out)_:
   1. IF the MRD is filled in and in any row of “Correction rounds”, “Correction timeline” is later than the MRD, THEN true
   2. OTHERWISE false
- **On the dashboard** _(Dashboard and lists)_: off
- **Value that counts as late (Lessons learnt)** _(More settings → + Add a setting)_: “true”

### Re-inspection `reinspection`
- **Type** _(More settings → Type)_: “Repeatable table”
- **Source** _(Where the value comes from)_: “Typed in by a person”
- **Entered by** _(Field panel (top))_: Vendor
- **Validated by** _(More settings → + Add a setting)_: PIC
- **Mandatory** _(Field panel (top))_: off
- **The vendor sees it** _(Who fills it in, sees it and changes it)_: on
- **Editable by its role also after submit** _(Who fills it in, sees it and changes it)_: on
- **On the dashboard** _(Dashboard and lists)_: off
- **Holds a delay reason (Lessons learnt)** _(More settings → + Add a setting)_: on
- **One row is called** _(Table settings (under the columns))_: “re-inspection”
- **At most rows** _(Table settings (under the columns))_: 1
- **Start a new row (round / cycle) when** _(Rounds and carry-forward (When the round starts: If–Then rule “Next round”))_:
  - **Start a new row when**: “Case status” is “Open” and “Points of the current round ready for the next” is greater than 0
  - **A started empty row is withdrawn once this stops holding**: “Points of the round just re-inspected ready for the next” is greater than 0
  - **Carry open items of another table into the next round**:
    - **Items table**: “Correction rounds”
    - **Round column**: “Round”
    - **Item carried when**: “pic_judgment” is not “Accept” and (“carried” is empty or “pic_judgment” is “Reject” or (“carried” is filled in and “revise” is “Revise timeline”)) and (“_stage” is at least 0 or “_note” is empty or “plan” is not the field “_returned.plan”) and “plan” is filled in and “date” is filled in
    - **Columns copied**: “#”, “NG raised by”, “NG category”, “NG observation”
    - **Column holding the round it came from**: “Carried from round”
    - **Cells written into the copy**:
      1.
         - **Into column**: “Original timeline”
         - **First filled of**: “Original timeline”, “Correction timeline”
      2.
         - **Into column**: “Revised timeline”
         - **First filled of**: “Correction timeline”
    - **Items ready later join that round**: on
    - **Round row's column = latest of the items'**:
      - **Round row's column**: “Inspection target date”
      - **Items' column**: “Revised timeline”
    - **Kept up to date from the item**:
      1.
         - **Copy's column**: “Action plan accepted (previous round)”
         - **Item's column**: “PIC review of Point Closure (pic_decision)”
      2.
         - **Copy's column**: “Vendor action plan”
         - **Item's column**: “Action plan carried on”
      3.
         - **Copy's column**: “NG category”
         - **Item's column**: “NG category”
      4.
         - **Copy's column**: “NG observation”
         - **Item's column**: “NG observation”
    - **A copy goes again when its item no longer qualifies**:
      - **Note in the item's history**: “Action plan rejected: the closure given in the next round is set aside; the point stays in this round.”
    - **Columns that identify an item across rounds**: “#”
    - **Round row's date = latest of its items' (round done)**:
      - **Round row's column**: “Actual inspection date – Vendor”
      - **Items' column**: “Closed on”
      - **Items counted when**: “vendor_judgment” is “Closed” and “plan_ok” is “Accept” and “pic_judgment” is not “Reject”
      - **Items whose date counts (default: as above)**: “vendor_judgment” is “Closed”
      - **Column set to "Yes" once the round is done**: “Round done”
      - **Follows each item at once (latest so far)**: on
    - **More round-row cells = latest of the items'**:
      1.
         - **Round row's column**: “Actual inspection date – PIC (MSIL)”
         - **Items' column**: “PIC closed on”
- **Only the latest row can be edited** _(How rows behave)_: on
- **An earlier row stays editable until complete** _(How rows behave)_: on
- **Shown inside the groups of table** _(Round cards, summary and status)_: “Correction rounds”
- **Row n shown in group n + ** _(Round cards, summary and status)_: 1

#### Column “Re-inspection target date” `target_date`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Filled by the system when a row is added** _(Who fills it in)_: “A field of the activity”
  - **Field**: “Next re-inspection target date”

#### Column “Actual re-inspection date – Vendor” `vendor_date`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Header group** _(Column (top))_: “Actual re-inspection date”

#### Column “Actual re-inspection date – PIC (MSIL)” `msil_date`
- **Filled by** _(Who fills it in)_: PIC
- **A system value its owner may change (kept once changed)** _(More column settings → + Add a setting)_: on
- **Header group** _(Column (top))_: “Actual re-inspection date”

#### Column “Round done” `round_done`
- **Filled by** _(Who fills it in)_: System (automatic)
- **Only these roles see it** _(Who can see it)_: System (automatic)

#### Column “Evidence attachment” `evidence`
- **Filled by** _(Who fills it in)_: Vendor

#### Column “Delay remark” `remark`
- **Filled by** _(Who fills it in)_: Vendor
- **Shown on a row when** _(Who can see it)_: “Delay remark” is filled in
- **Other header on some rows** _(How it looks)_:
  - **On rows where**: the MRD is filled in and “Actual re-inspection date – Vendor” is filled in and “Actual re-inspection date – Vendor” is later than the MRD and (“Re-inspection target date” is empty or “Re-inspection target date” is on or before the MRD)
  - **Header**: “Beyond MRD remark”

### Deviation raised `deviation_raised`
- **Type** _(More settings → Type)_: “Dropdown”
- **Options** _(Field panel (top))_: “Yes”, “No”, “Not applicable”
- **Source** _(Where the value comes from)_: “Typed in by a person”
- **Entered by** _(Field panel (top))_: PIC
- **Mandatory** _(Field panel (top))_: off
- **Section / group** _(Field panel (top))_: “Deviation”
- **On the dashboard** _(Dashboard and lists)_: off
- **Counts in the vendor track record as** _(More settings → + Add a setting)_: “Deviation raised”
  - **Value meaning a deviation was raised**: “Yes”
  - **Approval status from (first with a value)**: “Deviation approval status”, “e_doc_approval_status”
  - **Approved value**: “Approved”
  - **Rejected value**: “Rejected”

### E-Doc number `e_doc_number`
- **Type** _(More settings → Type)_: “Short text”
- **Source** _(Where the value comes from)_: “Typed in by a person”
- **Entered by** _(Field panel (top))_: PIC
- **Mandatory** _(Field panel (top))_: off
- **Found by the global search** _(Where the value comes from)_: on
- **Section / group** _(Field panel (top))_: “Deviation”
- **On the dashboard** _(Dashboard and lists)_: off

### Deviation approval status `deviation_approval_status`
- **Type** _(More settings → Type)_: “Dropdown”
- **Options** _(Field panel (top))_: “Approved”, “Pending”, “Rejected”
- **Source** _(Where the value comes from)_: “Typed in by a person”
- **Entered by** _(Field panel (top))_: PIC
- **Mandatory** _(Field panel (top))_: off
- **Section / group** _(Field panel (top))_: “Deviation”
- **On the dashboard** _(Dashboard and lists)_: on

## 4. If–Then rules

_2 · Workflow & rules → type each sentence into “Type a rule: IF … THEN …” and press Add, or use Add decision and the controls. Rules with “(detailed)” use a comparison set with the Edit controls of the check._

1. IF “First inspection → Actual inspection date – Vendor” is filled in, THEN make “Inspection applicability (on basis of part applicable for PP trial)” read-only with the message “Locked: the first inspection is entered.”.
2. IF “Inspection applicability (on basis of part applicable for PP trial)” is “N”, THEN show “Reason (not applicable)”.
3. IF “Inspection applicability (on basis of part applicable for PP trial)” is “N”, THEN make “Reason (not applicable)” required.
4. IF “Inspection applicability (on basis of part applicable for PP trial)” is “Y”, THEN show “First inspection”.
5. IF “Inspection applicability (on basis of part applicable for PP trial)” is “Y”, THEN make “First inspection” required.
6. IF (“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – Vendor” is “NG”) or (“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – PIC (MSIL)” is “NG”), THEN show “Correction rounds”.
7. IF (“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – Vendor” is “NG”) or (“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – PIC (MSIL)” is “NG”), THEN make “Correction rounds” required.
8. IF ((“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – Vendor” is “NG”) or (“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – PIC (MSIL)” is “NG”)) and “Re-inspection” is filled in, THEN show “Re-inspection”.
9. IF (((“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – Vendor” is “NG”) or (“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – PIC (MSIL)” is “NG”)) and “Plans the vendor still owes” is greater than 0) or (((“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – Vendor” is “NG”) or (“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – PIC (MSIL)” is “NG”)) and “Closure comments the vendor still owes” is greater than 0) or (((“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – Vendor” is “NG”) or (“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – PIC (MSIL)” is “NG”)) and “Case status” is “Open” and “NG points in the current round” is 0) or (((“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – Vendor” is “NG”) or (“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – PIC (MSIL)” is “NG”)) and “Case status” is “Open” and “Points still being decided (any round)” is 0 and “Re-inspections without their actual date” is greater than 0), THEN send the form back to the Vendor with the message “Correction round: give the correction timeline and action plan for each NG point (add your own NG points too), then submit.”.
10. IF ((“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – Vendor” is “NG”) or (“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – PIC (MSIL)” is “NG”)) and in any row of “Correction rounds”, “Correction timeline” is later than the MRD, THEN start the Deviation process.
11. IF “Case status” is not “Open”, THEN allow Approve.
12. IF PIC rejects a row of “Correction rounds”, THEN send it back to Vendor.
13. IF “Case status” is “Open” and “Points of the current round ready for the next” is greater than 0, THEN start the next round in “Re-inspection” and carry the open rows of “Correction rounds” forward.

## 5. Status & tracking and other activity settings

- **Activity name** _(Name at the top of the Studio)_: “Part inspection with deviation status”
- **Scope** _(1 · Form, with no field selected (Activity details))_: “Both”
- **Owner persona** _(3 · Status & tracking → Other activity settings → + Add a setting)_: PIC
- **Description** _(1 · Form, with no field selected (Activity details))_: “Track open deviations/concerns from vendor inspection through PIC validation to closure.”
- **Progress Status: the activity's work stages ("Closed" is added)** _(3 · Status & tracking → Progress stages)_:
  1.
     - **Step**: “Applicability”
     - **Done when**: “Inspection applicability (on basis of part applicable for PP trial)” is filled in
  2.
     - **Step**: “First inspection”
     - **Done when**: “First inspection → Inspection status – Vendor” is filled in and (“First inspection → Inspection status – PIC (MSIL)” is filled in or “First inspection → Inspection status – Vendor” is “NG”)
  3.
     - **Step**: “Correcting NG points”
     - **Done when**: “Case status” is “Closed” or “_state” is “Approved”
- **E-Doc deviation** _(3 · Status & tracking → Deviation)_:
  - **Needed when**: ((“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – Vendor” is “NG”) or (“Inspection applicability (on basis of part applicable for PP trial)” is “Y” and “First inspection → Inspection status – PIC (MSIL)” is “NG”)) and in any row of “Correction rounds”, “Correction timeline” is later than the MRD
  - **Title**: “Deviation — NG correction beyond MRD”
  - **Message**: “A correction timeline is beyond the MRD. Was a deviation raised? Enter its E-Doc number and the deviation approval status.”
  - **E-Doc number field**: “E-Doc number”
  - **Status field**: “Deviation approval status”
  - **Typed by**: PIC
  - **Fetch the status from E-Doc**: off
  - **Through the approval chain**: off
  - **"Deviation raised" field**: “Deviation raised”
  - **Status may be picked by hand**: on
- **Deviation approval chain** _(3 · Status & tracking → Deviation)_: PIC, SIC, DPM
- **Status at the top of the page** _(3 · Status & tracking → Status headline)_:
  - **Status field**: “Inspection status (PIC)”
  - **Put before it**: “Part inspection”
  - **Red values**: “NG”
  - **Green values**: “OK”
- **How outside roles see the reviewers** _(3 · Status & tracking → Pop-ups and what others see)_:
  - **Roles**: Vendor
  - **See every reviewer as**: “MSIL”
- **The PIC may mark parts Not applicable** _(2 · Workflow & rules → Workflow settings)_: on
- **Generic "Reason for delay" pop-up** _(3 · Status & tracking → Pop-ups and what others see)_: off
- **Planned dates follow the vendor's approved plan** _(3 · Status & tracking → Planning)_: on
- **Show the part's NG and exceptions from other activities** _(3 · Status & tracking → Pop-ups and what others see)_: on
- **RYG logic** _(3 · Status & tracking → RYG logic)_:
  - **Single-day activity (done within the planned window)**:
    - **Done date from**: “@closed”
  - **Quality (NG points closed on time and before MRD)**:
    - **NG tables**:
      1.
         - **NG points table**: “Correction rounds”
         - **Planned closure date columns**: “Correction timeline”, “Revised timeline”
         - **Closed-on date columns**: “Closed on”
- **Depends on (finish-to-start)** _(3 · Status & tracking → Depends on other activities)_:
  1.
     - **Predecessor activity**: “OT status”
     - **Type**: “Finish to start”
     - **Lag (days)**: 0
     - **For the trials**: “PP”
  2.
     - **Predecessor activity**: “OTOP status”
     - **Type**: “Finish to start”
     - **Lag (days)**: 0
     - **For the trials**: “MPP”, “SOP”
- **Timeline template** _(3 · Status & tracking → Timeline template)_:
  - **Weld**: PP Weld MRD, starts 60 days before, ends 20 days before; MPP Weld MRD, starts 60 days before, ends 20 days before
  - **Engine**: PP Engine MRD, starts 60 days before, ends 20 days before; MPP Engine MRD, starts 60 days before, ends 20 days before
  - **PlasticAssy**: PP Assembly MRD, starts 60 days before, ends 20 days before; MPP Assembly MRD, starts 60 days before, ends 20 days before
  - **RubberAssy**: PP Assembly MRD, starts 60 days before, ends 20 days before; MPP Assembly MRD, starts 60 days before, ends 20 days before
  - **OtherAssy**: PP Assembly MRD, starts 60 days before, ends 20 days before; MPP Assembly MRD, starts 60 days before, ends 20 days before

## 6. Test scenarios

_5 · Test & publish → Test scenarios: enter the answers, then save the case with what it must give._

- **1 · Not applicable → reason required, nothing else shown**
  - MRD 2026-12-01, today 2026-11-20
  - Answers: “Inspection applicability (on basis of part applicable for PP trial)” = “N”
  - Shown: “Reason (not applicable)”
  - Hidden: “First inspection”, “Correction rounds”, “Re-inspection”
  - Required: “Reason (not applicable)”
- **2 · Vendor OK, PIC OK → case closed, no correction round**
  - MRD 2026-12-01, today 2026-11-20
  - Answers: “Inspection applicability (on basis of part applicable for PP trial)” = “Y”; “Inspection target date” = “2026-09-26”; “First inspection” = `[{"vendor_date":"2026-09-24","ecn":"ECN-1","vendor_status":"OK","msil_date":"2026-09-25","msil_status":"OK"}]`
  - Expected values: “Inspection status (PIC)” = “OK”; “Case status” = “Closed”; “First inspection → Vendor matches PIC” = “Yes”
  - Hidden: “Correction rounds”, “Re-inspection”, “Reason (not applicable)”
  - Deviation needed: no
- **4 · Vendor NG, PIC OK → the PIC decides: case closed; the vendor's points kept**
  - MRD 2026-12-01, today 2026-11-20
  - Answers: “Inspection applicability (on basis of part applicable for PP trial)” = “Y”; “First inspection” = `[{"vendor_date":"2026-09-24","vendor_status":"NG","msil_date":"2026-09-25","msil_status":"OK"}]`; “Correction rounds” = `[{"round":1,"raised_by":"Vendor","cat":"Dimension","obs":"Hole offset","date":"2026-10-11","plan":"Re-cut"}]`
  - Expected values: “Inspection status (PIC)” = “OK”; “Case status” = “Closed”; “First inspection → Vendor matches PIC” = “No”
  - Shown: “Correction rounds”
  - Hidden: “Re-inspection”
- **5 · Vendor OK, PIC NG → round 1 opens (correction points required)**
  - MRD 2026-12-01, today 2026-11-20
  - Answers: “Inspection applicability (on basis of part applicable for PP trial)” = “Y”; “First inspection” = `[{"vendor_date":"2026-09-24","vendor_status":"OK","msil_date":"2026-09-25","msil_status":"NG"}]`
  - Expected values: “Inspection status (PIC)” = “NG”; “Case status” = “Open”; “Current round” = “1”; “NG points in the current round” = “0”
  - Shown: “Correction rounds”
  - Hidden: “Re-inspection”
  - Required: “Correction rounds”
- **6 · Round 1: a point not yet accepted → no re-inspection yet**
  - MRD 2026-12-01, today 2026-11-20
  - Answers: “Inspection applicability (on basis of part applicable for PP trial)” = “Y”; “First inspection” = `[{"vendor_status":"NG","msil_status":"NG"}]`; “Correction rounds” = `[{"round":1,"raised_by":"Vendor","cat":"Dimension","obs":"Hole offset","date":"2026-10-11","plan":"Re-cut","pic_decision":"Accept"},{"round":1,"raised_by":"PIC","cat":"Appearance","obs":"Scratch","date":"2026-10-12","plan":"Polish"}]`
  - Expected values: “NG points in the current round” = “2”; “Points of the current round not settled” = “1”; “Re-inspection rows” = “0”
  - Hidden: “Re-inspection”
- **7 · Re-inspection 1 NG → round 2 (new points go to round 2)**
  - MRD 2026-12-01, today 2026-11-20
  - Answers: “Inspection applicability (on basis of part applicable for PP trial)” = “Y”; “First inspection” = `[{"vendor_status":"NG","msil_status":"NG"}]`; “Correction rounds” = `[{"round":1,"raised_by":"Vendor","cat":"Dimension","obs":"Hole offset","date":"2026-10-11","plan":"Re-cut","pic_decision":"Accept"}]`; “Re-inspection” = `[{"vendor_date":"2026-10-12","vendor_status":"OK","evidence":"r1.pdf","msil_date":"2026-10-13","msil_status":"NG"}]`
  - Expected values: “Current round” = “2”; “NG points in the current round” = “0”; “Inspection status (PIC)” = “NG”; “Case status” = “Open”; “Re-inspection → match” = “No”
  - Shown: “Correction rounds”, “Re-inspection”
- **7b · Re-inspection 1: vendor NG, PIC OK → the PIC decides: case closed**
  - MRD 2026-12-01, today 2026-11-20
  - Answers: “Inspection applicability (on basis of part applicable for PP trial)” = “Y”; “First inspection” = `[{"vendor_status":"NG","msil_status":"NG"}]`; “Correction rounds” = `[{"round":1,"raised_by":"Vendor","cat":"Dimension","obs":"Hole offset","date":"2026-10-11","plan":"Re-cut","pic_decision":"Accept"}]`; “Re-inspection” = `[{"vendor_date":"2026-10-12","vendor_status":"NG","evidence":"r1.pdf","msil_date":"2026-10-13","msil_status":"OK"}]`
  - Expected values: “Inspection status (PIC)” = “OK”; “Case status” = “Closed”; “Re-inspection → match” = “No”
- **8 · A correction timeline beyond MRD → deviation pop-up (raised? first)**
  - MRD 2026-12-01, today 2026-11-20
  - Answers: “Inspection applicability (on basis of part applicable for PP trial)” = “Y”; “First inspection” = `[{"vendor_status":"NG","msil_status":"NG"}]`; “Correction rounds” = `[{"round":1,"raised_by":"Vendor","cat":"Dimension","obs":"Hole offset","date":"2026-10-11","plan":"Re-cut"},{"round":1,"raised_by":"PIC","cat":"Material","obs":"Grade change","date":"2026-12-10","plan":"New grade"}]`
  - Expected values: “Correction beyond MRD” = “true”
  - Shown: “Deviation raised”
  - Hidden: “E-Doc number”
  - Required: “Deviation raised”
  - Deviation needed: yes
- **8b · …deviation raised = Yes → E-Doc number and approval status required**
  - MRD 2026-12-01, today 2026-11-20
  - Answers: “Inspection applicability (on basis of part applicable for PP trial)” = “Y”; “First inspection” = `[{"vendor_status":"NG","msil_status":"NG"}]`; “Correction rounds” = `[{"round":1,"raised_by":"PIC","cat":"Material","obs":"Grade change","date":"2026-12-10","plan":"New grade"}]`; “Deviation raised” = “Yes”
  - Shown: “E-Doc number”, “Deviation approval status”
  - Required: “E-Doc number”, “Deviation approval status”
  - Deviation needed: yes

## 7. Check and publish

- _5 · Test & publish → Checks_: no “Must fix” items.
- _Test scenarios_: run them all; the result must match what each says.
- _Setup coverage_: the activity has 744 settings in all (this sheet lists every one of them, nested settings included).
- _Track it under_, a version note, **Publish activity**.