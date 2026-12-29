/**
 * The Activity Builder's preview of the real form (PartDetailDrawer with `preview`): the form exactly as the vendor or the
 * PIC sees it, on a sample part, with every write switched off — nothing it shows can be saved to a part.
 */
import { createContext } from 'react'
import type { ActivityEntry, PartRecord } from '../../domain'
import type { QAStoreState } from '../../store/qaStore'
import type { PersonaId } from '../../store/personaStore'

export interface FormPreview {
  /** The sample part the form is shown on (its data is only read). */
  part: PartRecord
  /** Who the form is shown to. */
  persona: PersonaId
  /** A copy of the sample part's saved entry to start from; none = a new, empty form. */
  entry?: ActivityEntry
}

/** True inside a preview: components that save on their own (e.g. a group's Accept / Reject) do nothing. */
export const FormPreviewContext = createContext(false)

type Writes = Pick<QAStoreState,
  'saveChecked' | 'submitGroup' | 'transitionEntryState' | 'markEntryNg' | 'logAudit' | 'setNotApplicable' | 'setVendorTimeline' |
  'addAction' | 'updateAction' | 'deleteAction' | 'addDeviation' | 'advanceDeviation' | 'raiseConfiguredDeviation' | 'setBundleOwn'>
const none = () => {}
/** The store actions the form uses, as no-ops: a save "succeeds" (no issues) and nothing is stored. */
export const PREVIEW_WRITES: Writes = {
  saveChecked: () => [],
  submitGroup: none, transitionEntryState: none, markEntryNg: none, logAudit: none, setNotApplicable: none, setVendorTimeline: none,
  addAction: none, updateAction: none, deleteAction: none, addDeviation: none, advanceDeviation: none, raiseConfiguredDeviation: none, setBundleOwn: none,
}
