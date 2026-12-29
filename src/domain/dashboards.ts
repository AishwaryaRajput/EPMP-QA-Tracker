/**
 * Dashboard Builder (Governance): MSIL's dashboard set as configuration — its menu, which tracker activity each page
 * shows, and every value a page reads for a part, as a dashboard formula (src/engine/dashFormula). Stored with the
 * other configuration; the shipped set (src/mock/clientDashboardSet) is the default, and every page can go back to it.
 */

/**
 * One value a page reads for a part ("feed"). Worked out in order: a feed may read the ones before it as {$key}.
 * A key starting with "_" is a step of the working (not given to the page); "a.b" sets b of the page's value a.
 */
export interface DashFeed {
  key: string
  /** The formula (see engine/dashFormula). */
  formula: string
  /** Worked out only when this formula holds; otherwise the value stays as it is. */
  when?: string
  /**
   * One value per item of this list (a formula, e.g. PAGE("NRD")): "{0}" in the key is the item's first entry, "{.}"
   * the item; the formula reads the item as {.}.
   */
  each?: string
  /** What it means, in words (shown in the Builder). */
  note?: string
}

export interface DashPage {
  /** The page's file in public/client-dashboards. */
  file: string
  /** Its short code and name in the menu. */
  code: string
  label: string
  /** The tracker activity whose parts it shows; none = the page's own sample data. */
  activity?: string
  /** Worked out once before the parts, e.g. emptying a list the page made from its sample data (formulas). */
  setup?: string[]
  /** The page's values per part (after the part's common values, DashboardSet.base). */
  feeds?: DashFeed[]
  /** Worked out once after the parts (formulas). */
  after?: string[]
  /** What the page still shows from sample data, or counts by a rule still to be confirmed (shown above the page). */
  notes?: string[]
}

export interface DashGroup {
  /** As in MSIL's menu, e.g. "PP Trial Dashboards". */
  name: string
  /** The trial (milestone id) whose parts its pages show, and its name on the pages. */
  trial: string
  trialLabel: string
  /** Summary pages: every part of the trial, with each summary activity's status (DashboardSet.summary). */
  summary?: boolean
  pages: DashPage[]
  /** Pages not in the menu, opened from a link inside another page of the group. */
  linked?: DashPage[]
}

export interface DashSummaryActivity {
  /** The summary pages' own key for the activity (their list of activities). */
  key: string
  /** The tracker activity. */
  activity: string
}

export interface DashboardSet {
  groups: DashGroup[]
  /** Every page's part: the values each page reads for every part (part no, model, MSIL / Proprietary …). */
  base: DashFeed[]
  /** The summary pages: the tracker activities they show, and how each one's status and "planned by today" are worked out. */
  summary: { activities: DashSummaryActivity[]; status: string; planned: string; note?: string }
  /** The milestone of the pages' MRD timeline (days to each model's MRD). */
  timelineTrial: string
  /** The pages' filters the tracker has no data for yet: they stay on the page and filter nothing. */
  inertFilters: string[]
}
