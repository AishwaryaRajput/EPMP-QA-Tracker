/**
 * Building blocks in the Studio: adds a block's fields (already given fresh keys) to the activity and the activity
 * settings the block brings, without overwriting any setting the activity already has (engine/blocks patchIfEmpty).
 * The block's fields keep their own sections and rules: they do not take on the rules of the section they land next to.
 */
import type { ActivityDefinition, FieldDefinition } from '../../domain'
import { collectBlock, freePrefix, patchIfEmpty, rekeyBlock, type BlockActivityPatch } from '../../engine/blocks'

/** The settings a block may bring, in the Studio's words (for the note after adding). */
export const BLOCK_SETTING_NAMES: Record<string, string> = {
  sendBackWhen: 'when the form goes back to the vendor',
  approveWhen: 'when Approve appears',
  approveHint: 'the approve hint',
  progressSteps: 'the progress stages',
  deviation: 'the deviation check',
  outsideView: 'how the vendor sees reviewers'
}

/** The activity with `fields` placed after `afterKey` (or at the end) and `patch` applied where the activity has none. */
export function addBlock(def: ActivityDefinition, fields: FieldDefinition[], patch: BlockActivityPatch, afterKey?: string | null): { def: ActivityDefinition; kept: string[] } {
  const taken = new Set(def.fields.flatMap((f) => [f.key, ...(f.columns ?? []).map((c) => c.key)]))
  const clash = fields.find((f) => taken.has(f.key))
  if (clash) throw new Error(`"${clash.label}" has the same key as a field of this activity`)
  const idx = afterKey ? def.fields.findIndex((f) => f.key === afterKey) : -1
  const at = idx < 0 ? def.fields.length : idx + 1
  const { patch: p, kept } = patchIfEmpty(def, patch)
  return { def: { ...def, ...p, fields: [...def.fields.slice(0, at), ...fields, ...def.fields.slice(at)] }, kept }
}

/** A saved block's fields with fresh keys for this activity. */
export const savedBlockFields = (def: ActivityDefinition, fields: FieldDefinition[]) => rekeyBlock(fields, freePrefix(def.fields, 'blk')).fields

/** What "Save as block" keeps for a field: the field with every field that works it (counters, statuses). */
export const blockOf = (def: ActivityDefinition, key: string) => structuredClone(collectBlock(def.fields, key))
