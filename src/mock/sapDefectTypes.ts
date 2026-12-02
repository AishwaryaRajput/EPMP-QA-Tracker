/** A column of an SAP table pulled into EPMP. */
export interface SapColumn {
  key: string
  label: string
  /** Shown as lessons learnt (marked so in the client's report layout). */
  lessonsLearnt?: boolean
}
