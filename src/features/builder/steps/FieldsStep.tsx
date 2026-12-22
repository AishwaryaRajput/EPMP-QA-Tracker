import { Icon as FbIcon } from '../../../components/Icon'
/**
 * Step 2: Fields Designer
 *
 * Table-style field designer with:
 * - Add (below the selected row, else at the end) / remove / reorder (up/down) fields
 * - Calculated fields: a typed formula, e.g. = ([Field A] + [Field B]) * .8 or = IF([Field A] + [Field B] > [Field C], "NG", "OK")
 * - Group fields into sections
 * - Per field: label, type, options, mandatory, enteredBy, source, validatedBy,
 *   conditionalRule, showOnDashboard, kpiRole, showInPartList, showInDrillList
 * - For fetched sources: pick system + attribute from the mock catalogue
 * - Common part fields always shown (locked, greyed out)
 */

import { Fragment, useState } from 'react'
import type { BuilderDraft, Condition, ConditionNode, ConditionOp, DerivedRows, FieldRule, ValidationRule, FieldDefinition, FieldType, FieldSource, KpiRole, TableColumn } from '../../../domain'
import { useQAStore } from '../../../store/qaStore'
import { findCalcCycle, rowsFromCount } from '../../../engine'
import { F, K, oneOf } from '../../../domain/ruleDsl'
import { describeCondition, legacyToRules } from '../../../engine/rules'
import { casesFormula, compileFormula, displayFormula, formulaTexts } from '../../../engine/formula'
import type { CaseCond, CaseRow } from '../../../engine/formula'
import type { PersonaId } from '../../../store/personaStore'
import { PERSONAS } from '../../../store/personaStore'
import { Button } from '../../../components'
import { ATTRIBUTE_CATALOGUE } from '../../../mock/attributeCatalogue'
import { canBeListColumn } from '../../listColumns'
import { SettingsPanel, patchOf, useSettingsCtx } from '../settings/SettingsPanel'
import { BlocksPanel, useSaveAsBlock } from './BlocksPanel'
import { RoundsPanel } from './RoundsPanel'
import { useAdvanced } from '../advanced'
import { ColumnDateSource, DateSourcePicker, dateRuleText } from './DateSource'
import { ColumnUsedBy, DraftContext, FieldUsedBy } from './UsedBy'
import type { ActivityParameter } from '../../../domain'

interface FieldsStepProps {
  draft: BuilderDraft
  onChange: (updates: Partial<BuilderDraft>) => void
}

// Common part fields always present (locked)
const COMMON_FIELDS: Array<{ key: string; label: string; type: FieldType }> = [
  { key: 'model', label: 'Model', type: 'text' },
  { key: 'part_no', label: 'Part No.', type: 'text' },
  { key: 'part_name', label: 'Part Name', type: 'text' },
  { key: 'vendor_code', label: 'Vendor Code', type: 'text' },
  { key: 'vendor_name', label: 'Vendor Name', type: 'text' },
  { key: 'department', label: 'Department', type: 'text' },
  { key: 'mrd', label: 'MRD', type: 'date' },
]

const FIELD_TYPES: { value: FieldType; label: string }[] = [
  { value: 'text', label: 'Text' },
  { value: 'longText', label: 'Long Text' },
  { value: 'number', label: 'Number' },
  { value: 'percent', label: 'Percent' },
  { value: 'date', label: 'Date' },
  { value: 'yesNo', label: 'Yes / No' },
  { value: 'dropdown', label: 'Dropdown' },
  { value: 'multiSelect', label: 'Multi-select' },
  { value: 'file', label: 'File upload' },
  { value: 'flag', label: 'Flag' },
  { value: 'button', label: 'Action button' },
  { value: 'derived', label: 'Derived (calculated)' },
  { value: 'table', label: 'Table (list of rows)' },
]

const SOURCES: { value: FieldSource; label: string; fetched?: boolean }[] = [
  { value: 'manual', label: 'Manual entry' },
  { value: 'calculated', label: 'Calculated by system' },
  { value: 'upload', label: 'Upload' },
  { value: 'dropdown', label: 'Dropdown mapping' },
  { value: 'mapping', label: 'Mapping table' },
  { value: 'mail', label: 'Via email' },
  { value: 'enovia', label: 'ENOVIA (fetched)', fetched: true },
  { value: 'sap', label: 'SAP (fetched)', fetched: true },
  { value: 'edoc', label: 'E-Doc (fetched)', fetched: true },
  { value: 'regapp', label: 'Regulatory App (fetched)', fetched: true },
]

const FETCHED_SOURCES: FieldSource[] = ['enovia', 'sap', 'edoc', 'regapp']

const KPI_ROLES: { value: KpiRole; label: string }[] = [
  { value: null, label: '— none —' },
  { value: 'status', label: 'Status indicator' },
  { value: 'date', label: 'Date / Timeline' },
  { value: 'count', label: 'Count / Number' },
  { value: 'percentage', label: 'Percentage / Accuracy' },
  { value: 'category', label: 'Category grouping' },
]

function newField(index: number): FieldDefinition {
  return {
    key: `field_${Date.now()}_${index}`,
    label: '',
    type: 'text',
    mandatory: false,
    enteredBy: 'PIC',
    source: 'manual',
    validatedBy: null,
    showOnDashboard: false,
    kpiRole: null,
    options: [],
    conditionalRules: [],
  }
}

// Header cells stay at the top of the field list while it scrolls (frozen header row).
const thCls = 'sticky top-0 z-20 px-2 py-2 text-left text-xs font-medium text-[var(--color-muted)] uppercase tracking-wide bg-[var(--color-surface)] border-b border-[var(--color-border)] shadow-[0_1px_0_var(--color-border)]'
const tdCls = 'px-2 py-1 border-b border-[var(--color-border)] align-middle'

const selectCls = 'border border-[var(--color-border)] rounded px-2 py-1 text-xs bg-white text-[var(--color-text)] focus:outline-none focus:ring-1 focus:ring-[var(--color-accent)] w-full'
const inputCls  = 'border border-[var(--color-border)] rounded px-2 py-1 text-xs bg-white text-[var(--color-text)] focus:outline-none focus:ring-1 focus:ring-[var(--color-accent)] w-full'

export function FieldsStep({ draft, onChange }: FieldsStepProps) {
  const [expandedKey, setExpandedKey] = useState<string | null>(null)
  // The selected row (clicked or typed in): "+ Add Field" inserts the new field just below it.
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  // A new section's name box gets the focus (to type its name).
  const [focusSection, setFocusSection] = useState<string | null>(null)
  const [optionsInput, setOptionsInput] = useState<Record<string, string>>({})
  // "+ Add block": the panel that inserts the NG points tracker or a saved block; a line saying what was done.
  const [blocksOpen, setBlocksOpen] = useState(false)
  const [roundsOpen, setRoundsOpen] = useState(false)
  const [blockNote, setBlockNote] = useState('')
  const saveAsBlock = useSaveAsBlock(draft)

  const fields = draft.fields

  function setFields(next: FieldDefinition[]) {
    onChange({ fields: next })
  }

  const selectedIdx = selectedKey ? fields.findIndex((f) => f.key === selectedKey) : -1
  /** Adds a new field just below row `after` (an index), else below the selected row, else at the end. */
  function addField(after?: number, section?: string) {
    const at = after !== undefined ? after + 1 : selectedIdx < 0 ? fields.length : selectedIdx + 1
    // A field added below another joins that field's section.
    const sec = section ?? fields[at - 1]?.section
    const nf = { ...newField(fields.length), ...(sec ? { section: sec } : {}) }
    setFields([...fields.slice(0, at), nf, ...fields.slice(at)])
    // The new field becomes the selected one, so adding again puts the next one below it.
    setSelectedKey(nf.key)
  }

  /** A copy of the field (all its settings, a new key, "(copy)" on the name) just below it; it becomes the selected row. */
  function duplicateField(idx: number) {
    const src = fields[idx]
    const copy: FieldDefinition = { ...structuredClone(src), key: `field_${Date.now()}_${fields.length}`, label: src.label ? `${src.label} (copy)` : '' }
    // A fetched field's copy keeps its source and attribute; only the name shows it is a copy.
    setFields([...fields.slice(0, idx + 1), copy, ...fields.slice(idx + 1)])
    setSelectedKey(copy.key)
  }

  function removeField(key: string) {
    setFields(fields.filter((f) => f.key !== key))
    if (expandedKey === key) setExpandedKey(null)
    if (selectedKey === key) setSelectedKey(null)
  }

  /** Sections: a label shared by consecutive fields (the form groups and titles them). */
  const sections = [...new Set(fields.map((f) => f.section?.trim()).filter((x): x is string => !!x))]
  // At a section's edge ▲ / ▼ first moves the field into the neighbouring section (same place), then moves it.
  const crossesTo = (idx: number, j: number) => (fields[j] && (fields[j].section ?? '') !== (fields[idx].section ?? '') ? fields[j].section : null)
  function joinSection(idx: number, section: string | undefined) {
    setFields(fields.map((f, i) => (i === idx ? { ...f, section: section || undefined } : f)))
  }
  function addSection() {
    let n = sections.length + 1
    while (sections.includes(`Section ${n}`)) n++
    const name = `Section ${n}`
    const nf = { ...newField(fields.length), section: name }
    // Titles on the form as soon as there are sections.
    onChange({ fields: [...fields, nf], ...(draft.showSectionTitles ? {} : { showSectionTitles: true }) })
    setSelectedKey(nf.key)
    setFocusSection(name)
  }
  /** Renames a section (every field in it). */
  function renameSection(from: string, to: string) {
    setFields(fields.map((f) => (f.section === from ? { ...f, section: to.trim() || undefined } : f)))
  }
  /** The runs of consecutive fields with the same section (a field without one is its own "No section" run). */
  const blocks = (): { start: number; end: number }[] => {
    const out: { start: number; end: number }[] = []
    fields.forEach((f, i) => {
      const last = out[out.length - 1]
      if (last && (fields[last.start].section ?? '') === (f.section ?? '')) last.end = i
      else out.push({ start: i, end: i })
    })
    return out
  }
  /** Moves the whole section starting at `start` above the group before it (-1) or below the group after it (+1). */
  function moveSection(start: number, dir: -1 | 1) {
    const bs = blocks()
    const k = bs.findIndex((b) => b.start === start)
    const j = k + dir
    if (k < 0 || j < 0 || j >= bs.length) return
    const [a, b] = dir < 0 ? [bs[j], bs[k]] : [bs[k], bs[j]]
    setFields([...fields.slice(0, a.start), ...fields.slice(b.start, b.end + 1), ...fields.slice(a.start, a.end + 1), ...fields.slice(b.end + 1)])
  }
  /** Deletes a section with its fields. */
  function deleteSection(name: string) {
    const gone = new Set(fields.filter((f) => f.section === name).map((f) => f.key))
    setFields(fields.filter((f) => !gone.has(f.key)))
    if (expandedKey && gone.has(expandedKey)) setExpandedKey(null)
    if (selectedKey && gone.has(selectedKey)) setSelectedKey(null)
  }
  /** Removes the section heading: its fields stay, without a section. */
  function ungroupSection(name: string) {
    setFields(fields.map((f) => (f.section === name ? { ...f, section: undefined } : f)))
  }
  function moveUp(idx: number) {
    if (idx === 0) return
    const to = crossesTo(idx, idx - 1)
    if (to !== null) return joinSection(idx, to)
    const next = [...fields]
    ;[next[idx - 1], next[idx]] = [next[idx], next[idx - 1]]
    setFields(next)
  }

  function moveDown(idx: number) {
    if (idx === fields.length - 1) return
    const to = crossesTo(idx, idx + 1)
    if (to !== null) return joinSection(idx, to)
    const next = [...fields]
    ;[next[idx], next[idx + 1]] = [next[idx + 1], next[idx]]
    setFields(next)
  }

  function updateField(key: string, updates: Partial<FieldDefinition>) {
    setFields(fields.map((f) => (f.key === key ? { ...f, ...updates } : f)))
  }

  function parseOptions(key: string, raw: string) {
    setOptionsInput((prev) => ({ ...prev, [key]: raw }))
    const opts = raw.split(',').map((s) => s.trim()).filter(Boolean)
    updateField(key, { options: opts })
  }

  return (
    <DraftContext.Provider value={draft}><div className="space-y-3">
      {/* Activity fields */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--color-muted)]">Activity Fields ({fields.length})</span>
            {/* Common part fields: always on every form, locked — one line, not a section of their own. */}
            <span className="flex min-w-0 flex-wrap items-center gap-1 text-[10.5px] text-[var(--color-muted)]" title="Common part fields: always included on every form, locked">
              <FbIcon name="lock" size={11} />
              <span>Plus common part fields:</span>
              <span className="text-[var(--color-text)]">{COMMON_FIELDS.map((cf) => cf.label).join(' · ')}</span>
            </span>
          </div>
          <div className="flex flex-none items-center gap-2">
            {sections.length > 0 && (
              <label className="flex items-center gap-1.5 text-[10.5px] text-[var(--color-muted)]" title="The form shows each section's name as a title above its fields">
                <input type="checkbox" checked={!!draft.showSectionTitles} onChange={(e) => onChange({ showSectionTitles: e.target.checked })} />
                Section titles on the form
              </label>
            )}
            <Button variant="secondary" size="sm" onClick={() => { setRoundsOpen(!roundsOpen); setBlocksOpen(false); setBlockNote('') }} title="Set up an activity that runs in rounds (like Part inspection or PPVT): one round, repeating until closed">+ Add rounds</Button>
            <Button variant="secondary" size="sm" onClick={() => { setBlocksOpen(!blocksOpen); setRoundsOpen(false); setBlockNote('') }} title="Add a ready set of fields: the NG points tracker or a block you saved">+ Add block</Button>
            <Button variant="secondary" size="sm" onClick={addSection} title="A new section (a titled group on the form) at the end, with its first field">+ Add Section</Button>
            {/* Each row's ⊕ adds a field below it; this button only starts an empty list. */}
            {fields.length === 0 && (
              <Button variant="secondary" size="sm" onClick={() => addField()}>+ Add Field</Button>
            )}
          </div>
        </div>

        {roundsOpen && (
          <RoundsPanel draft={draft} onChange={onChange} onClose={() => setRoundsOpen(false)}
            onInserted={(m, first) => { setBlockNote(m); setRoundsOpen(false); if (first) setSelectedKey(first) }} />
        )}
        {blocksOpen && (
          <BlocksPanel draft={draft} onChange={onChange} onClose={() => setBlocksOpen(false)}
            onInserted={(m, first) => { setBlockNote(m); setBlocksOpen(false); if (first) setSelectedKey(first) }} />
        )}
        {blockNote && (
          <div className="mb-2 flex items-start justify-between gap-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800" role="status">
            <span>{blockNote}</span>
            <button type="button" onClick={() => setBlockNote('')} className="hover:underline">Dismiss</button>
          </div>
        )}
        {fields.length === 0 ? (
          <div className="text-center py-8 text-[var(--color-muted)] border border-dashed border-[var(--color-border)] rounded text-sm">
            No fields yet. Click "+ Add Field" to start; then use ⊕ on a row to add a field below it. For an activity that runs in
            rounds (like Part inspection or PPVT), click "+ Add rounds".
          </div>
        ) : (
          <div className="border border-[var(--color-border)] rounded overflow-hidden">
            {/* Scrolls both ways inside the panel so the header row stays visible over long field lists. */}
            <div className="overflow-auto max-h-[calc(100vh-190px)] min-h-[260px] overscroll-contain" data-fields-scroll>
              <table className="w-full text-sm min-w-[1000px] border-separate border-spacing-0">
                <thead>
                  <tr>
                    <th className={`${thCls} w-[76px] min-w-[76px]`}>#</th>
                    <th className={`${thCls} w-32`}>Source *</th>
                    <th className={`${thCls} w-48`}>Name / Attribute *</th>
                    <th className={`${thCls} w-28`}>Type</th>
                    <th className={`${thCls} w-24`}>Entered By</th>
                    <th className={`${thCls} w-24`}>Validated By</th>
                    <th className={`${thCls} w-14 text-center`}>Req.</th>
                    <th className={`${thCls} w-16 text-center`} title="Vendor can see this field (read-only). Vendors always see fields they enter; PIC sees all fields.">Vendor sees</th>
                    <th className={`${thCls} w-16 text-center`} title="Data only: fed by SAP / ENOVIA per part and used by dashboards; never shown on an input form.">Data only</th>
                    <th className={`${thCls} w-14 text-center`}>Dash.</th>
                    <th
                      className={`${thCls} w-16 text-center`}
                      title="Also show this field as a column in the Workspace part list"
                    >
                      Part list
                    </th>
                    <th
                      className={`${thCls} w-16 text-center`}
                      title="Also show this field as a column in the dashboard drill-down View parts list"
                    >
                      Drill-down
                    </th>
                    <th className={`${thCls} w-24`}>KPI Role</th>
                    <th className={`${thCls} w-16 text-center`}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {fields.map((field, idx) => (
                    <Fragment key={field.key}>
                      {/* A section heading above the first field of each section (and "No section" after one). */}
                      {(field.section ?? '') !== (fields[idx - 1]?.section ?? '') && (field.section || idx > 0) && (
                        <SectionHeaderRow
                          name={field.section ?? ''}
                          count={(() => { let n = 0; for (let j = idx; j < fields.length && (fields[j].section ?? '') === (field.section ?? ''); j++) n++; return n })()}
                          autoFocus={focusSection === field.section}
                          taken={sections}
                          onRename={(to) => { renameSection(field.section!, to); setFocusSection(null) }}
                          onAdd={() => { let j = idx; while (j + 1 < fields.length && (fields[j + 1].section ?? '') === (field.section ?? '')) j++; addField(j, field.section) }}
                          onUngroup={() => ungroupSection(field.section!)}
                          onDelete={() => deleteSection(field.section!)}
                          onMoveUp={idx > 0 ? () => moveSection(idx, -1) : undefined}
                          onMoveDown={(() => { let j = idx; while (j + 1 < fields.length && (fields[j + 1].section ?? '') === (field.section ?? '')) j++; return j < fields.length - 1 ? () => moveSection(idx, 1) : undefined })()}
                        />
                      )}
                      <tr
                        onClick={() => setSelectedKey(field.key)}
                        onFocusCapture={() => setSelectedKey(field.key)}
                        aria-selected={selectedKey === field.key}
                        data-selected={selectedKey === field.key || undefined}
                        className={`cursor-pointer ${selectedKey === field.key ? 'bg-[#eef4ff] shadow-[inset_3px_0_0_var(--color-accent)]' : expandedKey === field.key ? 'bg-secondary/70' : 'hover:bg-[var(--color-surface)]/60'}`}
                      >
                        {/* Row number + reorder */}
                        <td className={tdCls}>
                          {/* Number, ⊕ (add a field below, as in the WBS), ▲ ▼ — on one line: a short row. */}
                          <div className="flex items-center gap-0.5 whitespace-nowrap leading-none">
                            <span className="w-5 text-right text-xs tabular-nums text-[var(--color-muted)]">{idx + 1}</span>
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); addField(idx) }}
                              aria-label={`Add a field below field ${idx + 1}`}
                              title="Add a field below this one"
                              data-add-below={idx + 1}
                              className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[var(--color-muted)] hover:bg-[var(--color-secondary)] hover:text-[var(--color-accent)]"
                            ><FbIcon name="circle-plus" size={14} /></button>
                            <button
                              onClick={() => moveUp(idx)}
                              disabled={idx === 0}
                              className="inline-flex h-5 w-4 items-center justify-center text-[var(--color-muted)] hover:text-[var(--color-text)] disabled:opacity-30"
                              title="Move up"
                              aria-label={`Move field ${idx + 1} up`}
                            ><FbIcon name="chevron-up" size={13} /></button>
                            <button
                              onClick={() => moveDown(idx)}
                              disabled={idx === fields.length - 1}
                              className="inline-flex h-5 w-4 items-center justify-center text-[var(--color-muted)] hover:text-[var(--color-text)] disabled:opacity-30"
                              title="Move down"
                              aria-label={`Move field ${idx + 1} down`}
                            ><FbIcon name="chevron-down" size={13} /></button>
                          </div>
                        </td>

                        {/* Source — chosen first; it drives how the name is entered */}
                        <td className={tdCls}>
                          <select
                            value={field.source}
                            onChange={(e) => {
                              const nextSource = e.target.value as FieldSource
                              // Switching away from a fetched source drops the fetched attribute + label so
                              // the user re-enters a manual name; switching between fetched sources also resets it.
                              const wasFetched = FETCHED_SOURCES.includes(field.source)
                              const nowFetched = FETCHED_SOURCES.includes(nextSource)
                              updateField(field.key, {
                                source: nextSource,
                                ...(wasFetched || nowFetched
                                  ? { fetchedAttributeKey: undefined, label: '' } as any
                                  : {}),
                                // Calculated: filled by the system, a number by default; its formula is set under More.
                                ...(nextSource === 'calculated' ? { enteredBy: 'System' as const, ...(CALC_TYPES.includes(field.type) || field.type === 'date' ? {} : { type: 'number' as FieldType }) } : {})
                              })
                              if (nextSource === 'calculated') setExpandedKey(field.key)
                            }}
                            className={selectCls}
                          >
                            {SOURCES.map((s) => (
                              <option key={s.value} value={s.value}>{s.label}</option>
                            ))}
                          </select>
                        </td>

                        {/* Name / Attribute — a text label for manual sources, a catalogue dropdown for fetched ones */}
                        <td className={tdCls}>
                          {FETCHED_SOURCES.includes(field.source) ? (
                            (() => {
                              const cat = ATTRIBUTE_CATALOGUE.filter((a) => a.system === field.source)
                              // The attribute it reads: as picked, else the catalogue entry of the same name, else its own name (never a blank box for a field that exists).
                              const known = cat.find((a) => a.key === `${field.source}_${field.key}` || a.label.toLowerCase() === (field.label || '').toLowerCase())?.key
                              const picked = (field as any).fetchedAttributeKey ?? known ?? (field.label ? '__current' : '')
                              return (
                                <select
                                  value={picked}
                                  onChange={(e) => {
                                    if (e.target.value === '__current') return
                                    const entry = cat.find((a) => a.key === e.target.value)
                                    updateField(field.key, {
                                      fetchedAttributeKey: e.target.value,
                                      ...(entry ? { type: entry.type, label: entry.label, ...(entry.options ? { options: entry.options } : {}) } : {})
                                    } as any)
                                  }}
                                  className={`${selectCls} ${!picked ? 'border-[#fca5a5]' : ''}`}
                                >
                                  <option value="">— pick field —</option>
                                  {picked === '__current' && <option value="__current">{field.label}</option>}
                                  {cat.map((a) => (
                                    <option key={a.key} value={a.key}>{a.label}</option>
                                  ))}
                                </select>
                              )
                            })()
                          ) : (
                            <input
                              type="text"
                              value={field.label}
                              onChange={(e) => updateField(field.key, { label: e.target.value })}
                              placeholder="Field name"
                              className={`${inputCls} ${!field.label.trim() ? 'border-[#fca5a5]' : ''}`}
                            />
                          )}
                          {field.type === 'date' && <div className="mt-0.5 truncate text-[11px] text-[var(--color-muted)]" title={dateRuleText(field, fields)} data-date-rule>{dateRuleText(field, fields)}</div>}
                          <FieldUsedBy field={field} />
                        </td>

                        {/* Type — auto-set for fetched fields (locked), chosen for manual ones */}
                        <td className={tdCls}>
                          <select
                            value={field.type}
                            onChange={(e) => updateField(field.key, { type: e.target.value as FieldType })}
                            className={selectCls}
                            disabled={FETCHED_SOURCES.includes(field.source)}
                            title={FETCHED_SOURCES.includes(field.source) ? 'Type comes from the selected attribute' : undefined}
                          >
                            {FIELD_TYPES.map((t) => (
                              <option key={t.value} value={t.value}>{t.label}</option>
                            ))}
                          </select>
                        </td>

                        {/* Entered By */}
                        <td className={tdCls}>
                          <select
                            value={field.enteredByRule ? '__cond' : field.enteredBy}
                            onChange={(e) => {
                              if (e.target.value === '__cond') {
                                // Starts as "<other role> when …, otherwise <current role>"; set under More.
                                const other = field.enteredBy === 'PIC' ? 'Vendor' : 'PIC'
                                updateField(field.key, { enteredByRule: { when: { op: 'AND', items: [] }, role: other, otherwise: field.enteredBy } })
                                setExpandedKey(field.key)
                              } else updateField(field.key, { enteredBy: e.target.value as PersonaId | 'System', enteredByRule: undefined })
                            }}
                            className={selectCls}
                            title={field.enteredByRule ? `${field.enteredByRule.role} when the condition holds, else ${field.enteredByRule.otherwise ?? field.enteredBy} (More)` : undefined}
                          >
                            <option value="System">System</option>
                            {PERSONAS.map((p) => (
                              <option key={p.id} value={p.id}>{p.label}</option>
                            ))}
                            <option value="__cond">Conditional…</option>
                          </select>
                        </td>

                        {/* Validated By */}
                        <td className={tdCls}>
                          <select
                            value={field.validatedBy ?? ''}
                            onChange={(e) => updateField(field.key, { validatedBy: (e.target.value || null) as PersonaId | null })}
                            className={selectCls}
                          >
                            <option value="">— none —</option>
                            {PERSONAS.map((p) => (
                              <option key={p.id} value={p.id}>{p.label}</option>
                            ))}
                          </select>
                        </td>

                        {/* Mandatory */}
                        <td className={`${tdCls} text-center`}>
                          <input
                            type="checkbox"
                            checked={field.mandatory}
                            onChange={(e) => updateField(field.key, { mandatory: e.target.checked })}
                            className="w-4 h-4 accent-[var(--color-accent)]"
                          />
                        </td>

                        {/* Visible to vendor */}
                        <td className={`${tdCls} text-center`}>
                          <input
                            type="checkbox"
                            checked={field.enteredBy === 'Vendor' || field.visibleToVendor === true}
                            disabled={field.enteredBy === 'Vendor'}
                            onChange={(e) => updateField(field.key, { visibleToVendor: e.target.checked })}
                            className="w-4 h-4 accent-[var(--color-accent)]"
                            aria-label={`Vendor can see ${field.label || 'field'}`}
                            title={field.enteredBy === 'Vendor' ? 'Vendors always see the fields they enter' : 'Let the vendor see this field (read-only)'}
                          />
                        </td>
                        {/* Data only (system-fed, not on the form) */}
                        <td className={`${tdCls} text-center`}>
                          <input
                            type="checkbox"
                            checked={field.dataOnly === true}
                            onChange={(e) =>
                              updateField(
                                field.key,
                                e.target.checked
                                  ? { dataOnly: true, enteredBy: 'System', mandatory: false, validatedBy: null, visibleToVendor: false, showOnDashboard: true, source: field.source === 'manual' ? 'sap' : field.source }
                                  : { dataOnly: false }
                              )
                            }
                            className="w-4 h-4 accent-[var(--color-accent)]"
                            aria-label={`${field.label || 'Field'} is data only, not shown on the form`}
                            title="Fed by the system per part for dashboards; never shown on an input form"
                          />
                        </td>
                        {/* Show on dashboard */}
                        <td className={`${tdCls} text-center`}>
                          <input
                            type="checkbox"
                            checked={field.showOnDashboard}
                            onChange={(e) => updateField(field.key, { showOnDashboard: e.target.checked })}
                            className="w-4 h-4 accent-[var(--color-accent)]"
                          />
                        </td>

                        {/* Show as a column in the Workspace part list */}
                        <td className={`${tdCls} text-center`}>
                          <input
                            type="checkbox"
                            checked={canBeListColumn(field) && !field.dataOnly && field.showInPartList === true}
                            disabled={!canBeListColumn(field) || field.dataOnly === true}
                            onChange={(e) => updateField(field.key, { showInPartList: e.target.checked })}
                            className="w-4 h-4 accent-[var(--color-accent)]"
                            aria-label={`Show ${field.label || 'field'} in the part list`}
                            title={canBeListColumn(field) ? undefined : 'File and button fields cannot be list columns'}
                          />
                        </td>

                        {/* Show as a column in the dashboard drill-down list */}
                        <td className={`${tdCls} text-center`}>
                          <input
                            type="checkbox"
                            checked={canBeListColumn(field) && field.showInDrillList === true}
                            disabled={!canBeListColumn(field)}
                            onChange={(e) => updateField(field.key, { showInDrillList: e.target.checked })}
                            className="w-4 h-4 accent-[var(--color-accent)]"
                            aria-label={`Show ${field.label || 'field'} in the drill-down list`}
                            title={canBeListColumn(field) ? undefined : 'File and button fields cannot be list columns'}
                          />
                        </td>

                        {/* KPI Role */}
                        <td className={tdCls}>
                          <select
                            value={field.kpiRole ?? ''}
                            onChange={(e) => updateField(field.key, { kpiRole: (e.target.value || null) as KpiRole })}
                            className={selectCls}
                            disabled={!field.showOnDashboard}
                          >
                            {KPI_ROLES.map((r) => (
                              <option key={String(r.value)} value={r.value ?? ''}>{r.label}</option>
                            ))}
                          </select>
                        </td>

                        {/* Actions */}
                        <td className={`${tdCls} text-center`}>
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => setExpandedKey(expandedKey === field.key ? null : field.key)}
                              className="text-xs text-[var(--color-accent)] hover:underline"
                              title="More options"
                            >
                              {expandedKey === field.key ? 'Less' : 'More'}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); duplicateField(idx) }}
                              className="inline-flex h-5 w-5 items-center justify-center rounded text-[var(--color-muted)] hover:bg-[var(--color-secondary)] hover:text-[var(--color-accent)]"
                              title="Duplicate this field (with all its settings) below it"
                              aria-label={`Duplicate field ${idx + 1}`}
                              data-duplicate={idx + 1}
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></svg>
                            </button>
                            {field.type === 'table' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  const name = `${field.label || 'Table'}${draft.name ? ` (${draft.name})` : ''}`
                                  const n = saveAsBlock(field.key, name)
                                  setBlockNote(`Saved "${name}" as a block: the table and ${n - 1} field(s) that work it. Add it to any activity with "+ Add block".`)
                                }}
                                className="inline-flex h-5 w-5 items-center justify-center rounded text-[var(--color-muted)] hover:bg-[var(--color-secondary)] hover:text-[var(--color-accent)]"
                                title="Save this table, with its counters and status fields, as a block to reuse in other activities"
                                aria-label={`Save field ${idx + 1} as a block`}
                              >
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" /></svg>
                              </button>
                            )}
                            <button
                              onClick={() => removeField(field.key)}
                              className="text-xs text-destructive hover:text-destructive"
                              title="Remove field"
                            >
                              <FbIcon name="close" size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Expanded row: options, fetched attribute, conditional rule */}
                      {expandedKey === field.key && (
                        <tr key={`${field.key}-expanded`} className="bg-secondary/50">
                          <td colSpan={14} className="px-4 py-3 border-b border-[var(--color-border)]">
                            <FieldExpandedOptions
                              field={field}
                              onUpdate={(u) => updateField(field.key, u)}
                              optionsRaw={optionsInput[field.key] ?? field.options?.join(', ') ?? ''}
                              onOptionsChange={(raw) => parseOptions(field.key, raw)}
                              allFields={fields}
                              validationRules={draft.validationRules ?? []}
                              onValidationRulesChange={(next) => onChange({ validationRules: next })}
                              onUpdateOther={(key, u) => updateField(key, u)}
                              parameters={draft.parameters}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      <ValidationRulesEditor
        fields={fields}
        rules={draft.validationRules ?? []}
        onChange={(next) => onChange({ validationRules: next })}
      />
    </div></DraftContext.Provider>
  )
}
/** Builder UI for sum-matching validation rules (e.g. Agree + Disagree = Total). */
function ValidationRulesEditor({ fields, rules: allRules, onChange, onlyTable }: { fields: FieldDefinition[]; rules: ValidationRule[]; onChange: (next: ValidationRule[]) => void; onlyTable?: string }) {
  // In a table field's options: only that table's row rules (the others are kept as they are).
  const ofTable = (r: ValidationRule) => typeof r.scope !== 'string' && r.scope.tableField === onlyTable
  const rules = onlyTable ? allRules.filter(ofTable) : allRules
  const setRules = (next: ValidationRule[]) => onChange(onlyTable ? [...allRules.filter((r) => !ofTable(r)), ...next] : next)
  const tables = fields.filter((f) => f.type === 'table' && (f.columns ?? []).some((c) => c.type === 'number'))
  const numberFields = fields.filter((f) => f.type === 'number' || f.type === 'percent')
  const [open, setOpen] = useState(false)
  const [scope, setScope] = useState<string>(onlyTable ?? 'fields') // 'fields' or a table field key
  const [left, setLeft] = useState<string[]>([])
  const [right, setRight] = useState<string[]>([])
  const [op, setOp] = useState<ValidationRule['op']>('=')
  const [message, setMessage] = useState('')
  const sel = 'rounded border border-[var(--color-border)] bg-white px-1.5 py-1 text-xs'

  // What can be picked as an operand in the chosen scope.
  const options: { key: string; label: string }[] =
    scope === 'fields'
      ? [
          ...numberFields.map((f) => ({ key: f.key, label: f.label || f.key })),
          ...tables.flatMap((t) =>
            (t.columns ?? []).filter((c) => c.type === 'number').map((c) => ({ key: `${t.key}.${c.key}`, label: `${t.label} › ${c.label} (total of all rows)` }))
          )
        ]
      : (tables.find((t) => t.key === scope)?.columns ?? []).filter((c) => c.type === 'number').map((c) => ({ key: c.key, label: c.label }))
  const labelOf = (k: string, sc: ValidationRule['scope']) => {
    if (sc === 'fields') {
      const [fk, col] = k.split('.')
      const f = fields.find((x) => x.key === fk)
      return col ? `${f?.label ?? fk} › ${f?.columns?.find((c) => c.key === col)?.label ?? col}` : f?.label ?? fk
    }
    const t = fields.find((x) => x.key === sc.tableField)
    return t?.columns?.find((c) => c.key === k)?.label ?? k
  }
  const sentence = (r: ValidationRule) =>
    `${r.left.map((k) => labelOf(k, r.scope)).join(' + ')} ${r.op === '=' ? '=' : r.op === '<=' ? '≤' : '≥'} ${r.right.map((k) => labelOf(k, r.scope)).join(' + ')}` +
    (r.scope === 'fields' ? '' : ` — checked on every row of “${fields.find((f) => f.key === (r.scope as { tableField: string }).tableField)?.label}”`)
  const reset = () => { setLeft([]); setRight([]); setOp('='); setMessage(''); setOpen(false); if (onlyTable) setScope(onlyTable) }
  const canAdd = left.length > 0 && right.length > 0
  const chips = (list: string[], set: (v: string[]) => void) => (
    <div className="flex flex-wrap items-center gap-1">
      {list.map((k, i) => (
        <span key={k} className="inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 text-[10.5px] ring-1 ring-[var(--color-border)]">
          {i > 0 && <span className="text-[var(--color-muted)]">+</span>}
          {options.find((o) => o.key === k)?.label ?? k}
          <button type="button" onClick={() => set(list.filter((x) => x !== k))} aria-label="Remove" className="text-[var(--color-destructive)]"><FbIcon name="close" size={14} /></button>
        </span>
      ))}
      <select value="" onChange={(e) => e.target.value && set([...list, e.target.value])} className={sel} aria-label="Add a field to this side">
        <option value="">+ add</option>
        {options.filter((o) => !list.includes(o.key)).map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
      </select>
    </div>
  )
  return (
    <div className={onlyTable ? '' : 'mt-5 rounded-lg border border-[var(--color-border)] bg-white p-3.5'} data-tour={onlyTable ? undefined : 'validation-rules'}>
      <div className="mb-1 flex items-center justify-between">
        <h3 className={onlyTable ? 'font-medium text-[var(--color-text)]' : 'text-[12px] font-semibold text-[var(--color-text)]'}>{onlyTable ? 'Validation rules (each row)' : 'Validation rules'} ({rules.length})</h3>
        {!open && (!onlyTable || tables.some((t) => t.key === onlyTable)) && <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>+ Add rule</Button>}
      </div>
      <p className="mb-2 text-[10.5px] text-[var(--color-muted)]">
        {onlyTable
          ? (tables.some((t) => t.key === onlyTable) ? 'Checked on every row, e.g. Agree + Disagree = Total. Users cannot Save or Submit until each row holds.' : 'Add a Number column to the table first; then make its columns add up on every row.')
          : 'Make numbers add up, e.g. Agree + Disagree = Total. Users see the message while editing and cannot Save or Submit until it holds.'}
      </p>
      {rules.length === 0 && !open && <p className="text-xs italic text-[var(--color-muted)]">No rules yet.</p>}
      <ul className="space-y-1.5">
        {rules.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-2 rounded bg-[var(--color-surface)] px-2.5 py-1.5 text-xs">
            <span><span className="mr-1.5 rounded bg-[#dbeafe] px-1.5 py-0.5 text-[10px] font-semibold text-[#1e40af]">SUM</span>{sentence(r)}{r.message && <em className="ml-2 text-[var(--color-muted)]">“{r.message}”</em>}</span>
            <button type="button" onClick={() => setRules(rules.filter((x) => x.id !== r.id))} className="text-[var(--color-destructive)] hover:underline">Remove</button>
          </li>
        ))}
      </ul>
      {open && (
        <div className="mt-2.5 space-y-2 rounded border border-dashed border-[var(--color-border)] p-2.5 text-xs">
          {!onlyTable && <div className="flex flex-wrap items-center gap-2">
            <span className="w-24 font-medium">Applies to</span>
            <select value={scope} onChange={(e) => { setScope(e.target.value); setLeft([]); setRight([]) }} className={sel} aria-label="Rule scope">
              <option value="fields">Fields of the activity (and column totals)</option>
              {tables.map((t) => <option key={t.key} value={t.key}>Each row of “{t.label}”</option>)}
            </select>
          </div>}
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-24 font-medium">Sum of</span>
            {chips(left, setLeft)}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-24 font-medium">must be</span>
            <select value={op} onChange={(e) => setOp(e.target.value as ValidationRule['op'])} className={sel} aria-label="Comparison">
              <option value="=">equal to</option>
              <option value="<=">not more than</option>
              <option value=">=">at least</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-24 font-medium">the sum of</span>
            {chips(right, setRight)}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-24 font-medium">Message</span>
            <input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Optional. Leave blank to show the sums, e.g. “Agree + Disagree (7) must equal Total (5)”" className={`${sel} min-w-[320px] flex-1`} />
          </div>
          <div className="flex gap-2">
            <Button
              variant="primary"
              size="sm"
              disabled={!canAdd}
              onClick={() => {
                setRules([...rules, { id: `rule-${Date.now().toString(36)}`, scope: scope === 'fields' ? 'fields' : { tableField: scope }, left, op, right, ...(message.trim() ? { message: message.trim() } : {}) }])
                reset()
              }}
            >
              Add rule
            </Button>
            <Button variant="secondary" size="sm" onClick={reset}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Expanded options row ──────────────────────────────────────────────────────

interface ExpandedProps {
  field: FieldDefinition
  onUpdate: (u: Partial<FieldDefinition>) => void
  optionsRaw: string
  onOptionsChange: (raw: string) => void
  allFields: FieldDefinition[]
  /** The activity's validation rules (a table field edits its own row rules here). */
  validationRules: ValidationRule[]
  onValidationRulesChange: (next: ValidationRule[]) => void
  /** Changes another field of the activity (e.g. a table shown inside this one's cycles). */
  onUpdateOther: (key: string, u: Partial<FieldDefinition>) => void
  /** The activity's numbers (rules can read them). */
  parameters?: ActivityParameter[]
}

/** Every setting of the field (settings/schema), for what the controls above do not cover. */
function FieldAllSettings({ field, onUpdate, allFields, parameters }: { field: FieldDefinition; onUpdate: (u: Partial<FieldDefinition>) => void; allFields: FieldDefinition[]; parameters?: ActivityParameter[] }) {
  const ctx = useSettingsCtx(allFields, parameters, field.columns)
  const advanced = useAdvanced()
  if (!advanced) return null
  return <SettingsPanel schema="field" value={field as unknown as Record<string, unknown>} onChange={(next) => onUpdate(patchOf(field, next))} ctx={ctx}
    title={field.type === 'table' ? 'All settings of this table (review steps, rounds, row status, locks …)' : 'All settings of this field'} />
}

/** Field types a formula can fill: numbers, and a dropdown / text for a rule's result (e.g. OK / NG). */
const CALC_TYPES: FieldType[] = ['number', 'percent', 'derived', 'dropdown', 'text']

/** How a calculated field is worked out: a typed formula (or a condition), or a count of table rows. */
function CalculationEditor({ field, onUpdate, allFields }: { field: FieldDefinition; onUpdate: (u: Partial<FieldDefinition>) => void; allFields: FieldDefinition[] }) {
  // Opens on what the field already uses: a count of rows if set (and no formula), else the formula.
  const [mode, setMode] = useState<'formula' | 'count'>(field.countRows && field.calc?.else?.kind !== 'formula' ? 'count' : 'formula')
  const otherCalc = !!field.calc && field.calc.else?.kind !== 'formula'
  return (
    <div className="space-y-1.5">
      <div className="inline-flex rounded-md bg-[#eef0f4] p-0.5" role="group" aria-label="Calculated as">
        {([['formula', 'Formula'], ...(field.type === 'number' ? [['count', 'Count of table rows'] as const] : [])] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setMode(id)} aria-pressed={mode === id}
            className={`rounded px-2 py-0.5 text-[10.5px] font-medium ${mode === id ? 'bg-white text-[var(--color-text)] shadow-sm' : 'text-[var(--color-muted)]'}`}>{label}</button>
        ))}
      </div>
      {mode === 'formula'
        ? otherCalc
          ? <div className="space-y-1.5"><p className="text-[10.5px] text-[var(--color-muted)]">This field already has a configured calculation (rules). Typing a formula here replaces it.</p><FormulaEditor field={field} onUpdate={onUpdate} allFields={allFields} /></div>
          : <FormulaEditor field={field} onUpdate={onUpdate} allFields={allFields} />
        : <CountRowsEditor field={field} onUpdate={(u) => onUpdate({ ...u, ...(field.calc?.else?.kind === 'formula' ? { calc: undefined } : {}) })} allFields={allFields} />}
    </div>
  )
}

/** A typed formula over the activity's number fields, e.g. = ([Field A] + [Field B]) * .8. */
function FormulaEditor({ field, onUpdate, allFields }: { field: FieldDefinition; onUpdate: (u: Partial<FieldDefinition>) => void; allFields: FieldDefinition[] }) {
  // Fields the formula can read (not this one): numbers for arithmetic; dropdown / text / dates for comparisons.
  const usable = allFields.filter((f) => f.key !== field.key && !['table', 'button', 'pivotSummary', 'comparison', 'file'].includes(f.type) && f.label.trim())
  const numeric = usable.filter((f) => ['number', 'percent', 'derived'].includes(f.type))
  const current = field.calc?.else?.kind === 'formula' ? field.calc.else : undefined
  const [text, setText] = useState(() => (current ? `= ${displayFormula(current.expr, allFields)}` : ''))
  const [error, setError] = useState<string | null>(null)
  const decimals = current?.decimals ?? 2
  const sel = 'rounded border border-[var(--color-border)] bg-white px-1.5 py-1 text-xs'
  const apply = (raw: string, dec = decimals) => {
    setText(raw)
    if (!raw.replace(/^\s*=/, '').trim()) {
      setError(null)
      if (current) onUpdate({ calc: undefined })
      return
    }
    const r = compileFormula(raw, usable)
    if (r.error || !r.expr) { setError(r.error ?? 'The formula could not be read.'); return }
    const next: FieldDefinition['calc'] = { rules: [], else: { kind: 'formula', expr: r.expr, decimals: dec } }
    // Never a loop of calculated fields reading each other.
    const cycle = findCalcCycle(allFields.map((f) => (f.key === field.key ? { ...f, calc: next } : f)))
    if (cycle) { setError(`This makes a loop: ${cycle.map((k) => allFields.find((f) => f.key === k)?.label || k).join(' → ')}.`); return }
    setError(null)
    // A formula giving texts (e.g. IF(…, "NG", "OK")) fills a dropdown with those choices (dashboards count them).
    const texts = formulaTexts(r.expr)
    const asChoice = texts.length > 0 && field.type !== 'dropdown'
    onUpdate({
      calc: next, countRows: undefined, sumRows: undefined,
      ...(asChoice ? { type: 'dropdown' as FieldType } : {}),
      ...(texts.length && (asChoice || field.type === 'dropdown') ? { options: [...new Set([...texts, ...(asChoice ? [] : field.options ?? [])])] } : {})
    })
  }
  const insert = (label: string) => {
    const name = `[${label}]`
    const base = text.trim() ? text.replace(/\s+$/, '') + ' ' : '= '
    apply(`${base}${/[\d)\]]$/.test(base.trim()) ? '+ ' : ''}${name}`)
  }
  return (
    <div className="rounded border border-[var(--color-border)] bg-[var(--color-surface)] p-2" data-formula-editor>
      <div className="mb-1 font-medium text-[var(--color-text)]">Calculated as: formula</div>
      <input value={text} onChange={(e) => apply(e.target.value)} placeholder="= ([Field A] + [Field B]) * .8" aria-label="Formula" spellCheck={false}
        className={`${inputCls} font-mono ${error ? 'border-[#fca5a5]' : ''}`} />
      {error ? <p className="mt-1 text-[10.5px] text-[var(--color-destructive)]" role="alert">{error}</p>
        : current ? <p className="mt-1 text-[10.5px] text-emerald-700">Reads {[...new Set(current.expr.match(/\{[^}]+\}/g) ?? [])].length} field(s); updates itself as they change.{formulaTexts(current.expr).length ? ` Gives ${formulaTexts(current.expr).map((t) => `“${t}”`).join(' / ')}.` : ''}</p>
        : <p className="mt-1 text-[10.5px] text-[var(--color-muted)]">Field names in [ ], numbers, "text", + − × ÷, brackets, comparisons (&gt; &lt; &gt;= &lt;= = !=) and IF(condition, then, else) (nestable), IFS(condition 1, value 1, condition 2, value 2, …, otherwise), AND( ), OR( ). Blank fields count as 0.</p>}
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <span className="text-[10px] text-[var(--color-muted)]">Insert:</span>
        {usable.length === 0 ? <span className="text-[10px] italic text-[var(--color-muted)]">add fields first</span>
          : (numeric.length ? numeric : usable).map((f) => <button key={f.key} type="button" onClick={() => insert(f.label)} className="rounded bg-white px-1.5 py-0.5 text-[10px] ring-1 ring-[var(--color-border)] hover:ring-[var(--color-accent)]">{f.label}</button>)}
        {['+', '-', '*', '/', '(', ')'].map((o) => <button key={o} type="button" onClick={() => apply(`${(text.trim() || '=')} ${o}`)} className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] ring-1 ring-[var(--color-border)] hover:ring-[var(--color-accent)]" aria-label={`Insert ${o}`}>{o}</button>)}
      </div>
      <ConditionBuilder fields={usable} onUse={(f) => apply(f)} />
      <label className="mt-1.5 flex items-center gap-1.5 text-[10.5px] text-[var(--color-muted)]">
        Decimals
        <select value={decimals} onChange={(e) => apply(text, Number(e.target.value))} className={sel} aria-label="Decimals">
          {[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
    </div>
  )
}

/**
 * Cases: "If <conditions> then <value>", case after case, and an "Otherwise" value — the first case that holds wins.
 * Each case joins its conditions with AND (e.g. Col A = X and Col B = Z → Case 1). Writes the IFS formula for the
 * formula box, e.g. IFS(AND([Col A] = "X", [Col B] = "Z"), "Case 1", AND([Col A] = "Y", [Col B] = "W"), "Case 2", "Other").
 */
const CASE_OPS: [string, string][] = [['=', 'is'], ['!=', 'is not'], ['>', '>'], ['>=', '≥'], ['<', '<'], ['<=', '≤']]
const newCond = (): CaseCond => ({ left: '', formula: false, op: '=', right: '' })

function ConditionBuilder({ fields, onUse }: { fields: FieldDefinition[]; onUse: (formula: string) => void }) {
  const [open, setOpen] = useState(false)
  const [cases, setCases] = useState<CaseRow[]>([{ conds: [newCond()], value: 'Case 1' }])
  const [otherwise, setOtherwise] = useState('')
  const sel = 'rounded border border-[var(--color-border)] bg-white px-1.5 py-1 text-xs'
  const setCase = (i: number, k: CaseRow) => setCases((cs) => cs.map((x, j) => (j === i ? k : x)))
  const setCond = (i: number, n: number, c: Partial<CaseCond>) => setCase(i, { ...cases[i], conds: cases[i].conds.map((x, m) => (m === n ? { ...x, ...c } : x)) })
  const formula = casesFormula(cases, otherwise)
  const optionsOf = (label: string) => fields.find((f) => f.label === label)?.options ?? []
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="mt-1.5 text-[10.5px] font-medium text-[var(--color-accent)] hover:underline" data-condition-open>+ Build conditions (if … then …, case by case)</button>
  return (
    <div className="mt-2 space-y-2 rounded border border-dashed border-[var(--color-border)] bg-white p-2" data-condition-builder>
      <div className="flex items-center justify-between">
        <span className="font-medium text-[var(--color-text)]">Cases — the first that holds wins</span>
        <button type="button" onClick={() => setOpen(false)} className="text-[10.5px] text-[var(--color-muted)] hover:underline">Close</button>
      </div>
      {cases.map((k, i) => (
        <div key={i} className="space-y-1 rounded bg-[var(--color-surface)] p-1.5" data-case={i + 1}>
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] font-semibold text-[var(--color-text)]">Case {i + 1}</span>
            {cases.length > 1 && <button type="button" onClick={() => setCases((cs) => cs.filter((_, j) => j !== i))} className="text-[10.5px] text-[var(--color-destructive)] hover:underline">Remove</button>}
          </div>
          {k.conds.map((c, n) => {
            const opts = c.formula ? [] : optionsOf(c.left)
            const listId = `case-${i}-${n}-opts`
            return (
              <div key={n} className="flex flex-wrap items-center gap-1.5">
                <span className="w-8 text-[var(--color-muted)]">{n === 0 ? 'If' : 'and'}</span>
                {c.formula
                  ? <input value={c.left} onChange={(e) => setCond(i, n, { left: e.target.value })} placeholder="[Field A] + [Field B]" aria-label={`Case ${i + 1} condition ${n + 1}: formula`} className={`${sel} w-44 font-mono`} />
                  : (
                    <select value={c.left} onChange={(e) => (e.target.value === '__formula' ? setCond(i, n, { formula: true, left: '' }) : setCond(i, n, { left: e.target.value, right: '' }))} className={sel} aria-label={`Case ${i + 1} condition ${n + 1}: field`}>
                      <option value="">— field —</option>
                      {fields.map((f) => <option key={f.key} value={f.label}>{f.label}</option>)}
                      <option value="__formula">a formula…</option>
                    </select>
                  )}
                <select value={c.op} onChange={(e) => setCond(i, n, { op: e.target.value })} className={sel} aria-label={`Case ${i + 1} condition ${n + 1}: comparison`}>
                  {CASE_OPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <input value={c.right} onChange={(e) => setCond(i, n, { right: e.target.value })} list={opts.length ? listId : undefined} placeholder={opts.length ? opts.slice(0, 2).join(' / ') : 'value or [Field C]'} aria-label={`Case ${i + 1} condition ${n + 1}: value`} className={`${sel} w-36`} />
                {opts.length > 0 && <datalist id={listId}>{opts.map((o) => <option key={o} value={o} />)}</datalist>}
                {k.conds.length > 1 && <button type="button" onClick={() => setCase(i, { ...k, conds: k.conds.filter((_, m) => m !== n) })} aria-label="Remove condition" className="text-[var(--color-destructive)]"><FbIcon name="close" size={12} /></button>}
              </div>
            )
          })}
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => setCase(i, { ...k, conds: [...k.conds, newCond()] })} className="w-auto text-[10.5px] text-[var(--color-accent)] hover:underline">+ and</button>
            <span className="ml-2 text-[var(--color-muted)]">then</span>
            <input value={k.value} onChange={(e) => setCase(i, { ...k, value: e.target.value })} placeholder={`Case ${i + 1}`} aria-label={`Case ${i + 1}: value`} className={`${sel} w-32`} />
          </div>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => setCases((cs) => [...cs, { conds: [newCond()], value: `Case ${cs.length + 1}` }])} className="text-[10.5px] font-medium text-[var(--color-accent)] hover:underline">+ Add case</button>
        <span className="ml-3 text-[var(--color-muted)]">Otherwise</span>
        <input value={otherwise} onChange={(e) => setOtherwise(e.target.value)} placeholder="(blank)" aria-label="Otherwise value" className={`${sel} w-32`} />
        <Button variant="primary" size="sm" disabled={!formula} onClick={() => { onUse(formula); setOpen(false) }}>Use</Button>
      </div>
      <p className="break-all font-mono text-[10.5px] text-[var(--color-muted)]">{formula || 'Pick a field and a value for each case, and what it gives.'}</p>
    </div>
  )
}

/** "Count rows of a table where a column equals a value", e.g. Tier-2 suppliers whose status is Red. */
function CountRowsEditor({ field, onUpdate, allFields }: { field: FieldDefinition; onUpdate: (u: Partial<FieldDefinition>) => void; allFields: FieldDefinition[] }) {
  const c = field.countRows
  const tables = allFields.filter((f) => f.type === 'table')
  const table = tables.find((t) => t.key === c?.tableField)
  const col = table?.columns?.find((x) => x.key === c?.column)
  const sel = 'rounded border border-[var(--color-border)] bg-white px-1.5 py-1 text-xs'
  const set = (next: Partial<NonNullable<FieldDefinition['countRows']>>) =>
    onUpdate({ countRows: { tableField: c?.tableField ?? '', column: c?.column ?? '', equals: c?.equals ?? '', ...next } })
  return (
    <div className="rounded border border-[var(--color-border)] bg-[var(--color-surface)] p-2">
      <div className="mb-1 font-medium text-[var(--color-text)]">Calculated as: count of table rows</div>
      {tables.length === 0 ? (
        <p className="text-[var(--color-muted)]">Add a table field first.</p>
      ) : (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span>Rows of</span>
            <select value={c?.tableField ?? ''} onChange={(e) => set({ tableField: e.target.value, column: '', equals: '' })} className={sel} aria-label="Table to count">
              <option value="">— pick table —</option>
              {tables.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span>where</span>
            <select value={c?.column ?? ''} onChange={(e) => set({ column: e.target.value, equals: '' })} className={sel} aria-label="Column to match">
              <option value="">— pick column —</option>
              {(table?.columns ?? []).map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
            </select>
            <span>is</span>
            {col?.type === 'dropdown' ? (
              <select value={c?.equals ?? ''} onChange={(e) => set({ equals: e.target.value })} className={sel} aria-label="Value to match">
                <option value="">(blank)</option>
                {(col.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : (
              <input value={c?.equals ?? ''} onChange={(e) => set({ equals: e.target.value })} placeholder="(blank)" className={`${sel} w-32`} aria-label="Value to match" />
            )}
          </div>
          {c?.tableField && c.column && (
            <p className="text-[10.5px] text-[var(--color-muted)]">
              Count of rows in “{table?.label}” where “{col?.label}” is {c.equals ? `“${c.equals}”` : 'blank'}. Updates itself as the table changes.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
/** Locking once submitted (client, Dec 8): a field, or a table's submitted cells (also when the form comes back). */
function LockOptions({ field, onUpdate }: { field: FieldDefinition; onUpdate: (u: Partial<FieldDefinition>) => void }) {
  const isTable = field.type === 'table'
  return (
    <div className="flex flex-wrap items-center gap-4 text-xs" data-testid="lock-options">
      {!isTable && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={!!field.lockOnceSubmitted} onChange={(e) => onUpdate({ lockOnceSubmitted: e.target.checked || undefined })} />
          Locked once the form is submitted (also when it comes back)
        </label>
      )}
      {isTable && (
        <>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={!!field.lockSubmittedCells} onChange={(e) => onUpdate({ lockSubmittedCells: e.target.checked || undefined, ...(e.target.checked ? {} : { keepSubmittedOnSendBack: undefined }) })} />
            Submitted cells stay as submitted
          </label>
          <label className={`flex items-center gap-2 ${field.lockSubmittedCells ? '' : 'opacity-50'}`}>
            <input type="checkbox" disabled={!field.lockSubmittedCells} checked={!!field.keepSubmittedOnSendBack} onChange={(e) => onUpdate({ keepSubmittedOnSendBack: e.target.checked || undefined })} />
            …even when the form is sent back
          </label>
        </>
      )}
    </div>
  )
}
function FieldExpandedOptions(props: ExpandedProps) {
  return (
    <div className="space-y-3">
      <FieldExpandedMain {...props} />
      <FieldAllSettings field={props.field} onUpdate={props.onUpdate} allFields={props.allFields} parameters={props.parameters} />
    </div>
  )
}
function FieldExpandedMain({ field, onUpdate, optionsRaw, onOptionsChange, allFields, validationRules, onValidationRulesChange, onUpdateOther, parameters }: ExpandedProps) {
  const isFetched = FETCHED_SOURCES.includes(field.source)
  const needsOptions = ['dropdown', 'multiSelect'].includes(field.type)
  const catalogueForSource = ATTRIBUTE_CATALOGUE.filter((a) => a.system === field.source)

  if (field.type === 'table') {
    return (
      <div className="space-y-4 text-xs">
        <TableColumnsEditor field={field} onUpdate={onUpdate} allFields={allFields} parameters={parameters} />
        <LockOptions field={field} onUpdate={onUpdate} />
        {/* A table nested inside another's cycles follows that table's cycles; others can run in cycles of their own. */}
        {field.showUnderGroupsOf
          ? <p className="text-[10.5px] text-[var(--color-muted)]">Shown inside each cycle of “{allFields.find((f) => f.key === field.showUnderGroupsOf)?.label ?? field.showUnderGroupsOf}”{field.showUnderGroupsOfElse ? <> (when that is hidden: “{allFields.find((f) => f.key === field.showUnderGroupsOfElse)?.label ?? field.showUnderGroupsOfElse}”)</> : null} (row n in cycle n).</p>
          : <CyclesEditor field={field} onUpdate={onUpdate} allFields={allFields} onUpdateOther={onUpdateOther} />}
        {/* The table as a whole: shown / hidden / mandatory by a condition, its section, and its row validation rules. */}
        <div className="grid grid-cols-3 gap-4 border-t border-[var(--color-border)] pt-3">
          <div className="space-y-2">
            <EnteredByRuleEditor field={field} onUpdate={onUpdate} allFields={allFields} />
            <ConditionalRuleEditor field={field} onUpdate={onUpdate} allFields={allFields} />
          </div>
          <SectionEditor field={field} onUpdate={onUpdate} allFields={allFields} />
          <div data-table-validation>
            <ValidationRulesEditor fields={allFields} rules={validationRules} onChange={onValidationRulesChange} onlyTable={field.key} />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-3 gap-4 text-xs">
      {/* Column 1: Options / Fetched attribute */}
      <div className="space-y-2">
        <LockOptions field={field} onUpdate={onUpdate} />
        <EnteredByRuleEditor field={field} onUpdate={onUpdate} allFields={allFields} />
        {field.type === 'date' && <DateSourcePicker field={field} onUpdate={onUpdate} allFields={allFields}
          conditionEditor={(node, onChange) => <ConditionGroupEditor node={node} onChange={onChange} fields={allFields.filter((f) => f.key !== field.key)} label="the day" />} />}
        {field.type !== 'date' && field.source === 'calculated' && CALC_TYPES.includes(field.type) && <CalculationEditor field={field} onUpdate={onUpdate} allFields={allFields} />}
        {needsOptions && !isFetched && (
          <div>
            <div className="font-medium text-[var(--color-text)] mb-1">Options (comma-separated)</div>
            <input
              type="text"
              value={optionsRaw}
              onChange={(e) => onOptionsChange(e.target.value)}
              placeholder="e.g. Available, Not available"
              className={inputCls}
            />
            {field.options && field.options.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1">
                {field.options.map((opt) => (
                  <span key={opt} className="px-2 py-0.5 bg-white border border-[var(--color-border)] rounded text-[10px]">{opt}</span>
                ))}
              </div>
            )}
          </div>
        )}

        {isFetched && (
          <div>
            <div className="font-medium text-[var(--color-text)] mb-1">Fetched Attribute</div>
            {catalogueForSource.length === 0 ? (
              <span className="text-[var(--color-muted)]">No attributes in catalogue for this source.</span>
            ) : (field as any).fetchedAttributeKey ? (
              <div className="text-[var(--color-muted)]">
                Pulling <strong className="text-[var(--color-text)]">{field.label || (field as any).fetchedAttributeKey}</strong> from{' '}
                {field.source.toUpperCase()} ({field.type}). Change it from the <strong>Name / Attribute</strong> dropdown in the row.
              </div>
            ) : (
              <span className="text-[var(--color-muted)]">Pick the field from the <strong>Name / Attribute</strong> dropdown in the row.</span>
            )}
          </div>
        )}
      </div>

      {/* Column 2: Conditional rule */}
      <ConditionalRuleEditor field={field} onUpdate={onUpdate} allFields={allFields} />

      {/* Column 3: Section label */}
      <SectionEditor field={field} onUpdate={onUpdate} allFields={allFields} />
    </div>
  )
}

// ── Conditions on several fields (AND / OR) ───────────────────────────────────

type SimpleCond = { key: string; op: ConditionOp; value: string }
const COND_OPS: [ConditionOp, string][] = [['=', 'is'], ['!=', 'is not'], ['>', '>'], ['>=', '≥'], ['<', '<'], ['<=', '≤'], ['contains', 'contains'], ['filled', 'is filled'], ['blank', 'is blank']]
const NO_VALUE: ConditionOp[] = ['filled', 'blank']
/** A condition node as rows the Builder can edit (one AND / OR group of field conditions), or null when it is not that shape. */
function toRows(node: ConditionNode | undefined): { join: 'AND' | 'OR'; rows: SimpleCond[] } | null {
  if (!node || ('items' in node && node.items.length === 0)) return { join: node && 'items' in node ? node.op : 'AND', rows: [{ key: '', op: '=', value: '' }] }
  const one = (n: ConditionNode): SimpleCond | null => {
    if ('items' in n || n.left.kind !== 'field' || n.anyRowOf || n.op === 'oneOf') return null
    if (n.right && n.right.kind !== 'const') return null
    return { key: n.left.key, op: n.op, value: n.right && n.right.kind === 'const' ? String(n.right.value) : '' }
  }
  if ('items' in node) {
    const rows = node.items.map(one)
    return rows.every(Boolean) && rows.length ? { join: node.op, rows: rows as SimpleCond[] } : null
  }
  const r = one(node)
  return r ? { join: 'AND', rows: [r] } : null
}
function fromRows(join: 'AND' | 'OR', rows: SimpleCond[]): ConditionNode | undefined {
  const items: Condition[] = rows.filter((r) => r.key).map((r) => ({ left: F(r.key), op: r.op, ...(NO_VALUE.includes(r.op) ? {} : { right: K(r.value) }) }))
  if (!items.length) return undefined
  return items.length === 1 ? items[0] : { op: join, items }
}

/** "When <field> <op> <value> and / or <field> <op> <value> …" over the activity's fields. */
function ConditionGroupEditor({ node, onChange, fields, label }: { node: ConditionNode | undefined; onChange: (n: ConditionNode | undefined) => void; fields: FieldDefinition[]; label: string }) {
  const parsed = toRows(node)
  const [state, setState] = useState(parsed ?? { join: 'AND' as const, rows: [{ key: '', op: '=' as ConditionOp, value: '' }] })
  const [replace, setReplace] = useState(false)
  const sel = 'rounded border border-[var(--color-border)] bg-white px-1.5 py-1 text-xs'
  if (!parsed && !replace) {
    return (
      <p className="text-[10.5px] text-[var(--color-muted)]">
        Set in the activity's configuration: <em>{describeCondition(node!, (k) => fields.find((f) => f.key === k)?.label ?? k)}</em>.{' '}
        <button type="button" onClick={() => setReplace(true)} className="text-[var(--color-accent)] hover:underline">Replace</button>
      </p>
    )
  }
  const set = (next: { join: 'AND' | 'OR'; rows: SimpleCond[] }) => { setState(next); onChange(fromRows(next.join, next.rows)) }
  const setRow = (i: number, u: Partial<SimpleCond>) => set({ ...state, rows: state.rows.map((r, j) => (j === i ? { ...r, ...u } : r)) })
  const usable = fields.filter((f) => !['table', 'button', 'pivotSummary', 'comparison'].includes(f.type) && f.label.trim())
  return (
    <div className="space-y-1" data-condition-group>
      {state.rows.map((r, i) => {
        const opts = usable.find((f) => f.key === r.key)?.options ?? []
        return (
          <div key={i} className="flex flex-wrap items-center gap-1">
            <span className="w-9 text-[var(--color-muted)]">
              {i === 0 ? 'When' : (
                <select value={state.join} onChange={(e) => set({ ...state, join: e.target.value as 'AND' | 'OR' })} className={`${sel} w-[52px] px-0.5`} aria-label={`${label}: and / or`}>
                  <option value="AND">and</option>
                  <option value="OR">or</option>
                </select>
              )}
            </span>
            <select value={r.key} onChange={(e) => setRow(i, { key: e.target.value, value: '' })} className={`${sel} w-40`} aria-label={`${label}: field ${i + 1}`}>
              <option value="">— field —</option>
              {usable.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>
            <select value={r.op} onChange={(e) => setRow(i, { op: e.target.value as ConditionOp })} className={sel} aria-label={`${label}: comparison ${i + 1}`}>
              {COND_OPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            {!NO_VALUE.includes(r.op) && (
              <>
                <input value={r.value} onChange={(e) => setRow(i, { value: e.target.value })} list={opts.length ? `cv-${label}-${i}` : undefined} placeholder={opts.slice(0, 2).join(' / ') || 'value'} className={`${sel} w-28`} aria-label={`${label}: value ${i + 1}`} />
                {opts.length > 0 && <datalist id={`cv-${label}-${i}`}>{opts.map((o) => <option key={o} value={o} />)}</datalist>}
              </>
            )}
            {state.rows.length > 1 && <button type="button" onClick={() => set({ ...state, rows: state.rows.filter((_, j) => j !== i) })} aria-label="Remove condition" className="text-[var(--color-destructive)]"><FbIcon name="close" size={12} /></button>}
          </div>
        )
      })}
      <button type="button" onClick={() => set({ ...state, rows: [...state.rows, { key: '', op: '=', value: '' }] })} className="text-[10.5px] text-[var(--color-accent)] hover:underline" data-condition-add>
        + {state.join === 'OR' ? 'or' : 'and'} another field
      </button>
    </div>
  )
}

const RULE_ACTIONS: [FieldRule['action'], string][] = [['show', 'Show this field'], ['hide', 'Hide this field'], ['makeMandatory', 'Make mandatory'], ['makeOptional', 'Make optional'], ['makeReadOnly', 'Make read-only'], ['makeEditable', 'Make editable']]

/** The field's rules: each "Then <action> when <conditions on one or more fields>". Older single rules are shown here too. */
function ConditionalRuleEditor({ field, onUpdate, allFields }: { field: FieldDefinition; onUpdate: (u: Partial<FieldDefinition>) => void; allFields: FieldDefinition[] }) {
  // Older one-condition rules become ordinary rules the first time the list is edited.
  const rules: FieldRule[] = [...legacyToRules(field), ...(field.rules ?? [])]
  const save = (next: FieldRule[]) => onUpdate({ rules: next, conditionalRules: [] })
  const others = allFields.filter((f) => f.key !== field.key)
  const sel = 'rounded border border-[var(--color-border)] bg-white px-1.5 py-1 text-xs'
  return (
    <div className="space-y-2" data-rules-editor>
      <div className="font-medium text-[var(--color-text)]">Conditional rules ({rules.length})</div>
      {rules.map((r, i) => (
        <div key={i} className="space-y-1 rounded border border-[var(--color-border)] bg-white p-1.5" data-rule={i + 1}>
          <div className="flex items-center gap-1.5">
            <span className="text-[var(--color-muted)]">Then</span>
            <select value={r.action} onChange={(e) => save(rules.map((x, j) => (j === i ? { ...x, action: e.target.value as FieldRule['action'] } : x)))} className={sel} aria-label={`Rule ${i + 1}: action`}>
              {RULE_ACTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <button type="button" onClick={() => save(rules.filter((_, j) => j !== i))} className="ml-auto text-[10.5px] text-[var(--color-destructive)] hover:underline">Remove</button>
          </div>
          <ConditionGroupEditor node={r.when} fields={others} label={`Rule ${i + 1}`}
            onChange={(when) => save(rules.map((x, j) => (j === i ? { ...x, when: when ?? { op: 'AND', items: [] } } : x)))} />
        </div>
      ))}
      <button type="button" onClick={() => save([...rules, { action: 'show', when: { op: 'AND', items: [] } }])} className="text-[var(--color-accent)] hover:underline" data-rule-add>+ Add rule</button>
      {rules.length > 1 && <p className="text-[10px] text-[var(--color-muted)]">Several Show rules: shown while any holds. A Hide rule that holds wins.</p>}
    </div>
  )
}

const ROLE_CHOICES: (PersonaId | 'System')[] = ['Vendor', 'PIC', 'SIC', 'DPM', 'System']

/** "Entered by" that depends on the form's values: <role> when <conditions>, otherwise <role>. */
function EnteredByRuleEditor({ field, onUpdate, allFields }: { field: FieldDefinition; onUpdate: (u: Partial<FieldDefinition>) => void; allFields: FieldDefinition[] }) {
  const r = field.enteredByRule
  if (!r) return null
  const sel = 'rounded border border-[var(--color-border)] bg-white px-1.5 py-1 text-xs'
  const set = (u: Partial<NonNullable<FieldDefinition['enteredByRule']>>) => onUpdate({ enteredByRule: { ...r, ...u } })
  return (
    <div className="space-y-1.5 rounded border border-[var(--color-border)] bg-[var(--color-surface)] p-2" data-entered-by-rule>
      <div className="flex items-center justify-between">
        <span className="font-medium text-[var(--color-text)]">Entered by — depends on a condition</span>
        <button type="button" onClick={() => onUpdate({ enteredByRule: undefined, enteredBy: r.otherwise ?? field.enteredBy })} className="text-[10.5px] text-[var(--color-muted)] hover:underline">Use one role</button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <select value={r.role} onChange={(e) => set({ role: e.target.value as PersonaId | 'System' })} className={sel} aria-label="Entered by when the condition holds">
          {ROLE_CHOICES.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <span className="text-[var(--color-muted)]">fills it</span>
      </div>
      <ConditionGroupEditor node={r.when} fields={allFields.filter((f) => f.key !== field.key)} label="Entered by" onChange={(when) => set({ when: when ?? { op: 'AND', items: [] } })} />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[var(--color-muted)]">otherwise</span>
        <select value={r.otherwise ?? field.enteredBy} onChange={(e) => set({ otherwise: e.target.value as PersonaId | 'System' })} className={sel} aria-label="Entered by otherwise">
          {ROLE_CHOICES.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </div>
      <p className="text-[10px] text-[var(--color-muted)]">The Vendor does not see this field while someone else fills it; the PIC sees it always.</p>
    </div>
  )
}

/** The field's section / group label. */
function SectionEditor({ field, onUpdate, allFields = [] }: { field: FieldDefinition; onUpdate: (u: Partial<FieldDefinition>) => void; allFields?: FieldDefinition[] }) {
  const existing = [...new Set(allFields.map((f) => f.section?.trim()).filter((x): x is string => !!x))]
  return (
      <div className="space-y-2">
        <div className="font-medium text-[var(--color-text)] mb-1">Section / Group</div>
        <input
          type="text"
          value={field.section ?? ''}
          list={`sections-${field.key}`}
          onChange={(e) => onUpdate({ section: e.target.value || undefined })}
          placeholder="e.g. Vendor Input, PIC Review"
          className={inputCls}
        />
        <datalist id={`sections-${field.key}`}>{existing.map((x) => <option key={x} value={x} />)}</datalist>
        <div className="text-[var(--color-muted)]">
          Pick a section or type a new one. Its fields are grouped under its title on the form; use ▲ ▼ at a section's
          edge to move a field into the next section.
        </div>
      </div>
  )
}

/** The heading row of a section in the field list: its name (rename), how many fields, add a field to it, ungroup. */
function SectionHeaderRow({ name, count, autoFocus, taken, onRename, onAdd, onUngroup, onDelete, onMoveUp, onMoveDown }: {
  name: string; count: number; autoFocus: boolean; taken: string[]
  onRename: (to: string) => void; onAdd: () => void; onUngroup: () => void; onDelete: () => void
  /** Absent at the top / bottom of the list. */
  onMoveUp?: () => void; onMoveDown?: () => void
}) {
  const [confirmDel, setConfirmDel] = useState(false)
  const [text, setText] = useState(name)
  const [prev, setPrev] = useState(name)
  if (prev !== name) { setPrev(name); setText(name) }
  const clash = text.trim() !== name && taken.includes(text.trim())
  const commit = () => { if (!clash && text.trim() !== name) onRename(text) ; else setText(name) }
  return (
    <tr data-section-header={name || '(none)'}>
      <td colSpan={14} className="border-b border-[var(--color-border)] bg-[#eef2ff] px-2 py-1">
        <div className="flex items-center gap-2">
          <FbIcon name="chevron-down" size={13} className="text-[var(--color-accent)]" />
          {name ? (
            <input
              value={text}
              autoFocus={autoFocus}
              onFocus={(e) => autoFocus && e.target.select()}
              onChange={(e) => setText(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setText(name); (e.target as HTMLInputElement).blur() } }}
              aria-label="Section name"
              title="Section name (shown as a title on the form)"
              className={`w-64 rounded border bg-white px-2 py-0.5 text-xs font-semibold text-[var(--color-text)] focus:outline-none focus:ring-1 focus:ring-[var(--color-accent)] ${clash ? 'border-[#fca5a5]' : 'border-transparent hover:border-[var(--color-border)]'}`}
            />
          ) : (
            <span className="text-xs font-semibold text-[var(--color-muted)]">No section</span>
          )}
          <span className="text-[10.5px] text-[var(--color-muted)]">{count} field{count === 1 ? '' : 's'}{clash ? ' · that name is taken' : ''}</span>
          <button type="button" onClick={onAdd} className="ml-2 text-[10.5px] font-medium text-[var(--color-accent)] hover:underline" data-section-add>+ Add field to {name ? 'section' : 'this group'}</button>
          {name && <button type="button" onClick={onUngroup} className="text-[10.5px] text-[var(--color-muted)] hover:underline" title="Remove the heading; its fields stay, without a section">Ungroup</button>}
          {name && (confirmDel ? (
            <span className="inline-flex items-center gap-1.5 text-[10.5px]" role="alert">
              <span className="text-[var(--color-destructive)]">Delete “{name}” and its {count} field{count === 1 ? '' : 's'}?</span>
              <button type="button" onClick={() => { setConfirmDel(false); onDelete() }} className="font-semibold text-[var(--color-destructive)] hover:underline" data-section-delete-yes>Delete</button>
              <button type="button" onClick={() => setConfirmDel(false)} className="text-[var(--color-muted)] hover:underline">Cancel</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmDel(true)} className="text-[10.5px] text-[var(--color-destructive)] hover:underline" title="Delete the section and its fields" data-section-delete>Delete</button>
          ))}
          {/* Move the whole section (with its fields) above / below the group next to it. */}
          <span className="ml-auto inline-flex items-center gap-0.5">
            <button type="button" onClick={onMoveUp} disabled={!onMoveUp} aria-label={`Move ${name ? `section “${name}”` : 'this group'} up`} title="Move the section (with its fields) up"
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--color-muted)] hover:bg-white hover:text-[var(--color-accent)] disabled:opacity-30" data-section-up><FbIcon name="chevron-up" size={14} /></button>
            <button type="button" onClick={onMoveDown} disabled={!onMoveDown} aria-label={`Move ${name ? `section “${name}”` : 'this group'} down`} title="Move the section (with its fields) down"
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--color-muted)] hover:bg-white hover:text-[var(--color-accent)] disabled:opacity-30" data-section-down><FbIcon name="chevron-down" size={14} /></button>
          </span>
        </div>
      </td>
    </tr>
  )
}

/**
 * Cycles: the table holds one row per cycle (PPVT, Re-PPVT 1, …), each shown as a card; a new cycle opens on its own
 * after a save once "start a new cycle when" holds. Other tables can be shown inside each cycle card (cycle n ↔ row n).
 */
function CyclesEditor({ field, onUpdate, allFields, onUpdateOther }: {
  field: FieldDefinition; onUpdate: (u: Partial<FieldDefinition>) => void; allFields: FieldDefinition[]
  /** Changes another field (a table shown inside this one's cycles). */
  onUpdateOther: (key: string, u: Partial<FieldDefinition>) => void
}) {
  const on = !!field.groupTitles || !!field.nextRow
  const sel = 'rounded border border-[var(--color-border)] bg-white px-1.5 py-1 text-xs'
  const label = field.label.trim() || 'Cycle'
  const turnOn = () => onUpdate({ maxRows: 1, lockEarlierRows: true, layout: field.layout ?? 'form', groupTitles: { first: label, next: `Re-${label} {n}` }, nextRow: { when: { op: 'AND', items: [] } } })
  const turnOff = () => {
    onUpdate({ nextRow: undefined, groupTitles: undefined, lockEarlierRows: undefined, maxRows: undefined })
    for (const f of allFields) {
      if (f.showUnderGroupsOf === field.key) onUpdateOther(f.key, { showUnderGroupsOf: f.showUnderGroupsOfElse, showUnderGroupsOfElse: undefined, ...(f.showUnderGroupsOfElse ? {} : { groupOffset: undefined }) })
      else if (f.showUnderGroupsOfElse === field.key) onUpdateOther(f.key, { showUnderGroupsOfElse: undefined })
    }
  }
  // Conditions may read plain fields and the latest row of any table ("Table › Column").
  const condFields: FieldDefinition[] = [
    ...allFields.filter((f) => f.type !== 'table'),
    ...allFields.filter((f) => f.type === 'table').flatMap((t) => (t.columns ?? []).filter((c) => c.label.trim()).map((c) => ({
      key: `${t.key}.${c.key}`, label: `${t.label || 'Table'} › ${c.label} (latest row)`, type: c.type === 'dropdown' ? 'dropdown' : 'text', options: c.options,
      mandatory: false, enteredBy: 'System', source: 'manual', validatedBy: null, showOnDashboard: false
    }) as FieldDefinition))
  ]
  const nr = field.nextRow
  const inside = allFields.filter((f) => f.type === 'table' && f.key !== field.key && !f.groupTitles)
  return (
    <div className="space-y-2 rounded border border-[var(--color-border)] bg-white p-2.5" data-cycles-editor>
      <label className="flex items-center gap-2 font-medium text-[var(--color-text)]">
        <input type="checkbox" checked={on} onChange={(e) => (e.target.checked ? turnOn() : turnOff())} />
        Runs in rounds (a new row each round or cycle, a card for each)
      </label>
      {!on ? (
        <p className="text-xs text-[var(--color-muted)]">E.g. PPVT → Re-PPVT 1 → Re-PPVT 2, or re-inspection rounds: a new row opens by itself when a condition holds after a save (e.g. the PIC asks for a Re-PPVT). This is the only place to switch rounds on.</p>
      ) : (
        <div className="space-y-2.5">
          <div>
            <div className="mb-0.5 text-[var(--color-muted)]">Start a new cycle when</div>
            <ConditionGroupEditor node={nr?.when} fields={condFields} label="New cycle" onChange={(when) => onUpdate({ nextRow: { ...nr, when: when ?? { op: 'AND', items: [] } } })} />
            <p className="mt-0.5 text-[10px] text-[var(--color-muted)]">Checked after every save on the latest values; one save opens at most one new cycle. No condition = no new cycle.</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[var(--color-muted)]">Card titles: first</span>
            <input value={field.groupTitles?.first ?? ''} onChange={(e) => onUpdate({ groupTitles: { first: e.target.value, next: field.groupTitles?.next ?? '' } })} className={`${sel} w-32`} aria-label="First cycle title" />
            <span className="text-[var(--color-muted)]">then</span>
            <input value={field.groupTitles?.next ?? ''} onChange={(e) => onUpdate({ groupTitles: { first: field.groupTitles?.first ?? '', next: e.target.value } })} placeholder="Re-PPVT {n}" className={`${sel} w-36`} aria-label="Later cycle title" />
            <span className="text-[10px] text-[var(--color-muted)]">{'{n}'} = the cycle's repeat number</span>
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={!!field.lockEarlierRows} onChange={(e) => onUpdate({ lockEarlierRows: e.target.checked || undefined })} />
            Only the latest cycle can be edited (earlier cycles kept as history)
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={!!nr?.sendBack} onChange={(e) => onUpdate({ nextRow: { ...nr!, sendBack: e.target.checked ? `Next cycle: ${label} again — enter the fresh results.` : undefined } })} />
              When a new cycle opens, send the form back to
            </label>
            <span className="font-medium">{field.enteredBy === 'System' ? 'its filler' : field.enteredBy}</span>
            {nr?.sendBack !== undefined && (
              <input value={nr.sendBack} onChange={(e) => onUpdate({ nextRow: { ...nr, sendBack: e.target.value } })} className={`${sel} min-w-[260px] flex-1`} aria-label="Send-back message" />
            )}
          </div>
          <div>
            <div className="mb-0.5 text-[var(--color-muted)]">Show inside each cycle card (row n of these tables in cycle n)</div>
            {inside.length === 0 ? <span className="text-[10.5px] italic text-[var(--color-muted)]">No other tables yet.</span> : (
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {inside.map((t) => (
                  <label key={t.key} className="flex items-center gap-1.5">
                    {/* Ticked in two cycle tables: shown in the first one on the form (e.g. one per scope). */}
                    <input type="checkbox" checked={t.showUnderGroupsOf === field.key || t.showUnderGroupsOfElse === field.key}
                      onChange={(e) => onUpdateOther(t.key, e.target.checked
                        ? (t.showUnderGroupsOf && t.showUnderGroupsOf !== field.key
                          ? { showUnderGroupsOfElse: field.key }
                          : { showUnderGroupsOf: field.key, groupOffset: 0, maxRows: 1, lockEarlierRows: true, nextRow: t.nextRow ?? (nr ? { when: nr.when } : undefined) })
                        : t.showUnderGroupsOfElse === field.key
                          ? { showUnderGroupsOfElse: undefined }
                          : { showUnderGroupsOf: t.showUnderGroupsOfElse, showUnderGroupsOfElse: undefined, ...(t.showUnderGroupsOfElse ? {} : { groupOffset: undefined }) })} />
                    {t.label || t.key}
                  </label>
                ))}
              </div>
            )}
            <p className="mt-0.5 text-[10px] text-[var(--color-muted)]">A table shown inside starts its next row with the same condition (change it in that table's own Cycles box).</p>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Table columns editor (for a `table` field) ────────────────────────────────

const COL_TYPES: { value: TableColumn['type']; label: string }[] = [
  { value: 'text', label: 'Text' },
  { value: 'longText', label: 'Long text' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'dropdown', label: 'Dropdown' },
  { value: 'multiSelect', label: 'Multi-select' },
]

const otherTableLabel = (all: FieldDefinition[], key: string) => all.find((f) => f.key === key)?.label ?? key
const otherColLabel = (all: FieldDefinition[], key: string, col: string) =>
  all.find((f) => f.key === key)?.columns?.find((c) => c.key === col)?.label ?? col
/** Builder UI for "where do this table's rows come from": typed in, or derived from SAP / a count / another activity. */
function DerivedRowsEditor({ field, onUpdate, allFields }: { field: FieldDefinition; onUpdate: (u: Partial<FieldDefinition>) => void; allFields: FieldDefinition[] }) {
  const activities = useQAStore((st) => st.activities)
  const d = field.derivedRows
  const mode = d?.from ?? 'typed'
  const otherTables = allFields.filter((f) => f.type === 'table' && f.key !== field.key)
  const set = (next: DerivedRows | undefined) => onUpdate({ derivedRows: next })
  const changeMode = (m: string) => {
    if (m === 'typed') set(undefined)
    else if (m === 'sap') onUpdate({ derivedRows: { from: 'sap' }, source: 'sap' })
    else if (m === 'count') {
      const src = otherTables[0]
      set({ from: 'count', fieldKey: src?.key ?? '', countColumn: '', labelColumn: '', targetLabelColumn: '' })
    } else set({ from: 'activity', activityId: '', fieldKey: '', where: { column: '', equals: '' } })
  }
  const sel = 'rounded border border-[var(--color-border)] bg-white px-1.5 py-1 text-xs'
  const srcTable = d?.from === 'count' ? otherTables.find((t) => t.key === d.fieldKey) : undefined
  const srcCols = srcTable?.columns ?? []
  const otherAct = d?.from === 'activity' ? activities.find((a) => a.id === d.activityId) : undefined
  const otherActTables = (otherAct?.fields ?? []).filter((f) => f.type === 'table')
  const otherActCols = otherActTables.find((t) => t.key === (d?.from === 'activity' ? d.fieldKey : ''))?.columns ?? []
  const myCols = field.columns ?? []
  // Live proof for the "count" rule: sample counts 2 and 1 give 3 rows, numbered per category.
  const sample =
    d?.from === 'count' && d.countColumn && d.labelColumn && d.targetLabelColumn
      ? rowsFromCount(
          [{ [d.labelColumn]: 'Category A', [d.countColumn]: 2 }, { [d.labelColumn]: 'Category B', [d.countColumn]: 1 }],
          d
        )
      : []
  return (
    <div className="mb-3 rounded border border-[var(--color-border)] bg-[var(--color-surface)] p-2.5">
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <span className="font-medium text-[var(--color-text)]">Rows come from</span>
        <select value={mode} onChange={(e) => changeMode(e.target.value)} className={sel} aria-label="Where the table rows come from">
          <option value="typed">Typed in by the user (Add row)</option>
          <option value="count" disabled={otherTables.length === 0}>One row per count in another table of this activity</option>
          <option value="sap">Fetched from SAP</option>
          <option value="activity">Rows of another activity’s table</option>
        </select>
        {d && <span className="rounded bg-[#dcfce7] px-1.5 py-0.5 text-[10px] font-semibold text-[#166534]">Derived rows on · no Add / Remove row</span>}
      </div>
      {d?.from === 'count' && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-28 font-medium">Count rows from</span>
            <select value={d.fieldKey} onChange={(e) => set({ ...d, fieldKey: e.target.value, countColumn: '', labelColumn: '' })} className={sel} aria-label="Source table">
              {otherTables.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
            <span>using the number in</span>
            <select value={d.countColumn} onChange={(e) => set({ ...d, countColumn: e.target.value })} className={sel} aria-label="Count column">
              <option value="">— pick count column —</option>
              {srcCols.filter((c) => c.type === 'number').map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-28 font-medium">Link to the row</span>
            <span>Copy</span>
            <select value={d.labelColumn} onChange={(e) => set({ ...d, labelColumn: e.target.value })} className={sel} aria-label="Source label column">
              <option value="">— pick source column —</option>
              {srcCols.filter((c) => c.type === 'text').map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
            <span>into</span>
            <select value={d.targetLabelColumn} onChange={(e) => set({ ...d, targetLabelColumn: e.target.value })} className={sel} aria-label="Column that receives the label">
              <option value="">— pick this table’s column —</option>
              {myCols.filter((c) => c.type === 'text' && true).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </div>
        </div>
      )}
      {d?.from === 'sap' && <p className="text-[var(--color-muted)]">Rows are loaded with the field’s Fetch button (source set to SAP). Columns marked “System” are filled from SAP.</p>}
      {d?.from === 'activity' && (
        <div className="flex flex-wrap items-center gap-2">
          <span>Activity</span>
          <select value={d.activityId} onChange={(e) => set({ ...d, activityId: e.target.value, fieldKey: '', where: { column: '', equals: '' } })} className={sel}>
            <option value="">— pick —</option>
            {activities.filter((a) => a.fields.some((f) => f.type === 'table')).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <span>Table</span>
          <select value={d.fieldKey} onChange={(e) => set({ ...d, fieldKey: e.target.value, where: { column: '', equals: '' } })} className={sel}>
            <option value="">— pick —</option>
            {otherActTables.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
          <span>Only rows where</span>
          <select value={d.where?.column ?? ''} onChange={(e) => set({ ...d, where: { column: e.target.value, equals: d.where?.equals ?? '' } })} className={sel}>
            <option value="">— pick —</option>
            {otherActCols.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
          <span>=</span>
          <input value={d.where?.equals ?? ''} onChange={(e) => set({ ...d, where: { column: d.where?.column ?? '', equals: e.target.value } })} placeholder="value" className={`${sel} w-40`} />
        </div>
      )}
      {d?.from === 'count' && (
        <div className="mt-2">
          {sample.length > 0 ? (
            <>
              <div className="mb-1 text-[10.5px] text-[var(--color-muted)]">Check: if “{srcTable?.label}” has Category A = 2 and Category B = 1, this table gets {sample.length} rows —</div>
              <table className="text-[10.5px]">
                <thead>
                  <tr className="text-[var(--color-muted)]">
                    <th className="px-2 text-left">Sl.</th>
                    <th className="px-2 text-left">{myCols.find((c) => c.key === d.targetLabelColumn)?.label}</th>
                  </tr>
                </thead>
                <tbody>{sample.map((r, i) => <tr key={i}><td className="px-2">{r._sl}</td><td className="px-2">{r[d.targetLabelColumn]}</td></tr>)}</tbody>
              </table>
              <p className="mt-1 text-[10.5px] text-[var(--color-muted)]">Serial numbers (1.1, 1.2, 2.1…) are added by the system and follow the source rows. The linked column is read-only; the other columns are filled per row.</p>
            </>
          ) : (
            <p className="text-[10.5px] text-[#b45309]">Pick all four settings above to see how the rows will be generated.</p>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Comma-separated options for a dropdown column. It keeps what is being typed (including a trailing comma or space)
 * and only turns it into the options list as you type; re-joining the list on every keystroke would swallow the comma.
 */
/**
 * A column's row rule (TableColumn.showRule): shown only on rows where another column of the same row is one of the
 * values (e.g. Reason when Status = NG). A rule configured in code that is not this simple shape is shown, not edited.
 */
function ColumnShowWhen({ col, cols, onChange }: { col: TableColumn; cols: TableColumn[]; onChange: (rule: TableColumn['showRule']) => void }) {
  const r = col.showRule as { left?: { kind: string; key?: string }; op?: string; list?: string[]; right?: { kind: string; value?: unknown } } | undefined
  const simple = !r ? { column: '', equals: [] as string[] }
    : r.left?.kind === 'field' && r.op === 'oneOf' ? { column: r.left.key ?? '', equals: r.list ?? [] }
    : r.left?.kind === 'field' && r.op === '=' && r.right?.kind === 'const' ? { column: r.left.key ?? '', equals: [String(r.right.value)] }
    : null
  const others = cols.filter((x) => x.key !== col.key && x.label.trim())
  const other = others.find((x) => x.key === simple?.column)
  const [raw, setRaw] = useState((simple?.equals ?? []).join(', '))
  if (!simple) return <span className="text-[10.5px] italic text-[var(--color-muted)]" title="Set in the activity's configuration">configured rule</span>
  const commit = (column: string, text: string) => {
    const list = text.split(',').map((x) => x.trim()).filter(Boolean)
    onChange(column ? oneOf(F(column), list) : undefined)
  }
  return (
    <div className="flex items-center gap-1">
      <select value={simple.column} onChange={(e) => commit(e.target.value, raw)} className={`${selectCls} w-28`} aria-label={`${col.label || 'Column'}: show when column`}>
        <option value="">Always</option>
        {others.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
      </select>
      {simple.column && (
        <>
          <span className="text-[var(--color-muted)]">is</span>
          <input value={raw} onChange={(e) => setRaw(e.target.value)} onBlur={() => commit(simple.column, raw)} list={other?.options?.length ? `sw-${col.key}` : undefined}
            placeholder={other?.options?.slice(0, 2).join(', ') || 'value(s), comma-separated'} className={`${inputCls} w-32`} aria-label={`${col.label || 'Column'}: show when value`} />
          {other?.options?.length ? <datalist id={`sw-${col.key}`}>{other.options.map((o) => <option key={o} value={o} />)}</datalist> : null}
        </>
      )}
    </div>
  )
}

/**
 * A calculated column's formula over the other columns of the same row (and the activity's number fields), e.g.
 * = [Current model volume / day] + [Other model volume / day]. Worked out on every row; blank cells count as 0.
 */
function ColumnFormula({ col, cols, allFields, onChange: onUpdateCol }: { col: TableColumn; cols: TableColumn[]; allFields: FieldDefinition[]; onChange: (u: Partial<TableColumn>) => void }) {
  // A formula giving texts (IF / IFS, e.g. "OK" / "NG") makes the column a dropdown of those values.
  const onChange = (calc: TableColumn['calc']) => {
    const expr = calc?.else?.kind === 'formula' ? calc.else.expr : ''
    const texts = expr ? formulaTexts(expr) : []
    onUpdateCol({ calc, ...(texts.length ? { type: 'dropdown' as TableColumn['type'], options: texts } : col.type === 'dropdown' && expr ? { type: 'number' as TableColumn['type'], options: undefined } : {}) })
  }
  const cur = col.calc?.else?.kind === 'formula' && !col.calc.rules.length ? col.calc.else : undefined
  // Names it can read: this row's other columns first, then the activity's number fields.
  const names = [
    ...cols.filter((x) => x.key !== col.key && x.label.trim()).map((x) => ({ key: x.key, label: x.label, num: x.type === 'number' })),
    ...allFields.filter((f) => ['number', 'percent', 'derived'].includes(f.type) && f.label.trim() && !cols.some((x) => x.key === f.key)).map((f) => ({ key: f.key, label: f.label, num: true })),
    // The activity's other fields, for comparisons in cases (e.g. [Scope] = "MSIL scope").
    ...allFields.filter((f) => !['table', 'button', 'pivotSummary', 'comparison', 'number', 'percent', 'derived'].includes(f.type) && f.label.trim() && !cols.some((x) => x.key === f.key)).map((f) => ({ key: f.key, label: f.label, num: false }))
  ]
  const [text, setText] = useState(() => (cur?.expr ? `= ${displayFormula(cur.expr, names)}` : ''))
  // What a case can test: this row's other columns (with their choices) and the activity's own fields.
  const caseFields: FieldDefinition[] = [
    ...cols.filter((x) => x.key !== col.key && x.label.trim()).map((x) => ({ key: x.key, label: x.label, type: (x.type === 'dropdown' ? 'dropdown' : x.type === 'number' ? 'number' : 'text') as FieldType, options: x.options, mandatory: false, enteredBy: 'System' as const, source: 'manual' as const, validatedBy: null, showOnDashboard: false })),
    ...allFields.filter((f) => !['table', 'button', 'pivotSummary', 'comparison'].includes(f.type) && f.label.trim() && !cols.some((x) => x.key === f.key))
  ]

  const [error, setError] = useState<string | null>(null)
  const decimals = cur?.decimals ?? 2
  const sel = 'rounded border border-[var(--color-border)] bg-white px-1.5 py-1 text-xs'
  if (col.calc && !cur) return <p className="text-[10.5px] italic text-[var(--color-muted)]">Calculated by a rule set in the activity's configuration.</p>
  const apply = (raw: string, dec = decimals) => {
    setText(raw)
    if (!raw.replace(/^\s*=/, '').trim()) { setError(null); onChange({ rules: [], else: { kind: 'formula', expr: '', decimals: dec } }); return }
    const r = compileFormula(raw, names)
    if (r.error || !r.expr) { setError(r.error ?? 'The formula could not be read.'); return }
    if (r.expr.includes(`{${col.key}}`)) { setError('A column cannot use itself.'); return }
    setError(null)
    onChange({ rules: [], else: { kind: 'formula', expr: r.expr, decimals: dec } })
  }
  const insert = (label: string) => apply(`${text.trim() ? text.replace(/\s+$/, '') + (/[\d)\]"]$/.test(text.trim()) ? ' + ' : ' ') : '= '}[${label}]`)
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-column-formula={col.key}>
      <span className="text-[10.5px] font-medium text-[var(--color-text)]">{col.label || 'Column'} =</span>
      <input value={text} onChange={(e) => apply(e.target.value)} placeholder="= [Current model volume / day] + [Other model volume / day]" spellCheck={false}
        aria-label={`${col.label || 'Column'}: formula`} className={`${inputCls} min-w-[320px] flex-1 font-mono ${error ? 'border-[#fca5a5]' : ''}`} />
      <label className="flex items-center gap-1 text-[10.5px] text-[var(--color-muted)]">Decimals
        <select value={decimals} onChange={(e) => apply(text, Number(e.target.value))} className={sel} aria-label={`${col.label || 'Column'}: decimals`}>
          {[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <div className="flex w-full flex-wrap items-center gap-1">
        <span className="text-[10px] text-[var(--color-muted)]">Insert:</span>
        {names.filter((n) => n.num).map((n) => <button key={n.key} type="button" onClick={() => insert(n.label)} className="rounded bg-white px-1.5 py-0.5 text-[10px] ring-1 ring-[var(--color-border)] hover:ring-[var(--color-accent)]">{n.label}</button>)}
        {['+', '-', '*', '/', '(', ')'].map((o) => <button key={o} type="button" onClick={() => apply(`${text.trim() || '='} ${o}`)} className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] ring-1 ring-[var(--color-border)] hover:ring-[var(--color-accent)]" aria-label={`Insert ${o}`}>{o}</button>)}
        {error
          ? <span className="ml-2 text-[10.5px] text-[var(--color-destructive)]" role="alert">{error}</span>
          : cur?.expr ? <span className="ml-2 text-[10.5px] text-emerald-700">Worked out on every row (read-only). Blank cells count as 0.</span>
          : <span className="ml-2 text-[10.5px] text-[var(--color-muted)]">Column names in [ ]; nested IF and IFS (cases) work too, e.g. IF([Observed] &gt;= [Total], "OK", "NG").</span>}
      </div>
      {cur?.expr && formulaTexts(cur.expr).length > 0 && <span className="w-full text-[10.5px] text-emerald-700">Gives {formulaTexts(cur.expr).map((t) => `“${t}”`).join(' / ')}.</span>}
      {/* Cases on this row's columns (and the activity's fields): If … then …, case by case, otherwise. */}
      <div className="w-full">
        <ConditionBuilder fields={caseFields} onUse={(f) => apply(f)} />
      </div>
    </div>
  )
}

/** "Accept = Closed, Reject = Open" ↔ { Accept: 'Closed', Reject: 'Open' } (only the options given a different word). */
const wordsText = (m?: Record<string, string>) => Object.entries(m ?? {}).map(([k, v]) => `${k} = ${v}`).join(', ')
const parseWords = (t: string, options: string[]): Record<string, string> | undefined => {
  const out: Record<string, string> = {}
  for (const part of t.split(',')) {
    const [k, ...rest] = part.split('=')
    const key = k?.trim() ?? ''
    const word = rest.join('=').trim()
    if (options.includes(key) && word && word !== key) out[key] = word
  }
  return Object.keys(out).length ? out : undefined
}
/**
 * The words a dropdown column shows for its options (TableColumn.optionLabels), e.g. a decision stored as Accept / Reject
 * shown as Closed / Open; and, where the column has another header on some rows (TableColumn.altLabel), that header and
 * its own words.
 */
function ColumnWords({ col, onChange }: { col: TableColumn; onChange: (u: Partial<TableColumn>) => void }) {
  const options = col.options ?? []
  const [raw, setRaw] = useState(wordsText(col.optionLabels))
  const [altRaw, setAltRaw] = useState(wordsText(col.altLabel?.optionLabels))
  return (
    <div className="flex flex-wrap items-center gap-2 text-[10.5px]">
      <span className="font-medium text-[var(--color-text)]">Words shown</span>
      <input value={raw} onChange={(e) => { setRaw(e.target.value); onChange({ optionLabels: parseWords(e.target.value, options) }) }}
        placeholder={options.slice(0, 2).map((o) => `${o} = …`).join(', ')} className={`${inputCls} w-64`} aria-label={`${col.label || 'Column'}: words shown for its options`} />
      {col.altLabel && (
        <>
          <span className="font-medium text-[var(--color-text)]">On its other rows: header</span>
          <input value={col.altLabel.label} onChange={(e) => onChange({ altLabel: { ...col.altLabel!, label: e.target.value } })} className={`${inputCls} w-56`} aria-label={`${col.label || 'Column'}: header on its other rows`} />
          <span className="font-medium text-[var(--color-text)]">words</span>
          <input value={altRaw} onChange={(e) => { setAltRaw(e.target.value); onChange({ altLabel: { ...col.altLabel!, optionLabels: parseWords(e.target.value, options) } }) }}
            placeholder={options.slice(0, 2).map((o) => `${o} = …`).join(', ')} className={`${inputCls} w-56`} aria-label={`${col.label || 'Column'}: words shown on its other rows`} />
        </>
      )}
      <span className="text-[var(--color-muted)]">Saved values stay {options.join(' / ')}; only what people see changes.</span>
    </div>
  )
}

function ColumnOptionsInput({ options, onCommit }: { options: string[]; onCommit: (options: string[]) => void }) {
  const [raw, setRaw] = useState(options.join(', '))
  return (
    <input
      value={raw}
      onChange={(e) => {
        setRaw(e.target.value)
        onCommit(e.target.value.split(',').map((x) => x.trim()).filter(Boolean))
      }}
      placeholder="e.g. Safety, Emission, Durability"
      className={inputCls}
      aria-label="Dropdown options, separated by commas"
    />
  )
}

function TableColumnsEditor({ field, onUpdate, allFields, parameters }: { field: FieldDefinition; onUpdate: (u: Partial<FieldDefinition>) => void; allFields: FieldDefinition[]; parameters?: ActivityParameter[] }) {
  const advanced = useAdvanced()
  const cols = field.columns ?? []
  const settingsCtx = useSettingsCtx(allFields, parameters, cols)
  const d = field.derivedRows
  const setCols = (next: TableColumn[]) => onUpdate({ columns: next })

  const newKey = () => `col_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
  /** A new column below column `after` (an index), else at the end — as ⊕ on a field. */
  const addCol = (after?: number) => {
    const at = after === undefined ? cols.length : after + 1
    setCols([...cols.slice(0, at), { key: newKey(), label: '', type: 'text' }, ...cols.slice(at)])
  }
  /** A copy of the column (all its settings, "(copy)" on the label) just below it. */
  const duplicateCol = (i: number) => {
    const c = cols[i]
    setCols([...cols.slice(0, i + 1), { ...structuredClone(c), key: newKey(), label: c.label ? `${c.label} (copy)` : '' }, ...cols.slice(i + 1)])
  }
  const moveCol = (i: number, dir: -1 | 1) => {
    const j = i + dir
    if (j < 0 || j >= cols.length) return
    const next = [...cols]
    ;[next[i], next[j]] = [next[j], next[i]]
    setCols(next)
  }
  const removeCol = (key: string) => setCols(cols.filter((c) => c.key !== key))
  const updateCol = (key: string, u: Partial<TableColumn>) =>
    setCols(cols.map((c) => (c.key === key ? { ...c, ...u } : c)))

  return (
    <div className="text-xs">
      <DerivedRowsEditor field={field} onUpdate={onUpdate} allFields={allFields} />
      <div className="mb-1.5 flex items-center justify-between">
        <span className="font-medium text-[var(--color-text)]">Table columns</span>
        {/* Each column's ⊕ adds a column below it; this button adds one at the end. */}
        <Button variant="secondary" size="sm" onClick={() => addCol()}>+ Add column</Button>
      </div>
      <p className="mb-2 text-[10.5px] text-[var(--color-muted)]">
        Each row the user adds has these columns. A column can be owned by a different persona than the field —
        e.g. the Vendor lists the rows while the PIC fills a “Reason for acceptance” column.
      </p>
      {cols.length === 0 ? (
        <div className="rounded border border-dashed border-[var(--color-border)] py-4 text-center text-[var(--color-muted)]">
          No columns yet. Click “+ Add column”.
        </div>
      ) : (
        <div className="overflow-x-auto rounded border border-[var(--color-border)]">
          <table className="w-full">
            <thead>
              <tr className="bg-[var(--color-surface)] text-[var(--color-muted)]">
                <th className="w-[76px] px-2 py-1.5 text-left font-medium">#</th>
                <th className="px-2 py-1.5 text-left font-medium">Column label</th>
                <th className="px-2 py-1.5 text-left font-medium w-28">Type</th>
                <th className="px-2 py-1.5 text-left font-medium">Options (dropdown / multi-select)</th>
                <th className="px-2 py-1.5 text-left font-medium w-28">Filled by</th>
                <th className="px-2 py-1.5 text-center font-medium w-14">Required</th>
                <th className="px-2 py-1.5 text-left font-medium" title="Row rule: the column shows only on rows where another column holds one of these values">Show when (same row)</th>
                <th className="w-14" />
              </tr>
            </thead>
            <tbody>
              {cols.map((c, ci) => (
                <Fragment key={c.key}>
                <tr className="border-t border-[var(--color-border)]">
                  {/* Number, ⊕ (a column below this one), ▲ ▼ — as on the field rows. */}
                  <td className="px-1 py-1">
                    <div className="flex items-center gap-0.5 whitespace-nowrap leading-none">
                      <span className="w-4 text-right tabular-nums text-[var(--color-muted)]">{ci + 1}</span>
                      <button type="button" onClick={() => addCol(ci)} aria-label={`Add a column below column ${ci + 1}`} title="Add a column below this one" data-col-add-below={ci + 1}
                        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[var(--color-muted)] hover:bg-[var(--color-secondary)] hover:text-[var(--color-accent)]"><FbIcon name="circle-plus" size={14} /></button>
                      <button type="button" onClick={() => moveCol(ci, -1)} disabled={ci === 0} aria-label={`Move column ${ci + 1} up`} title="Move up"
                        className="inline-flex h-5 w-4 items-center justify-center text-[var(--color-muted)] hover:text-[var(--color-text)] disabled:opacity-30"><FbIcon name="chevron-up" size={13} /></button>
                      <button type="button" onClick={() => moveCol(ci, 1)} disabled={ci === cols.length - 1} aria-label={`Move column ${ci + 1} down`} title="Move down"
                        className="inline-flex h-5 w-4 items-center justify-center text-[var(--color-muted)] hover:text-[var(--color-text)] disabled:opacity-30"><FbIcon name="chevron-down" size={13} /></button>
                    </div>
                  </td>
                  <td className="px-1 py-1">
                    <input
                      value={c.label}
                      onChange={(e) => updateCol(c.key, { label: e.target.value })}
                      placeholder="e.g. SOR point"
                      className={`${inputCls} ${!c.label.trim() ? 'border-[#fca5a5]' : ''}`}
                    />
                    <ColumnUsedBy table={field.key} col={c.key} />
                  </td>
                  <td className="px-1 py-1">
                    <select value={c.type} onChange={(e) => updateCol(c.key, { type: e.target.value as TableColumn['type'] })} className={selectCls}>
                      {COL_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                  </td>
                  <td className="px-1 py-1">
                    {c.type === 'dropdown' || c.type === 'multiSelect' ? (
                      <ColumnOptionsInput
                        options={c.options ?? []}
                        onCommit={(options) => updateCol(c.key, { options })}
                      />
                    ) : (
                      <span className="text-[var(--color-muted)]">—</span>
                    )}
                  </td>
                  <td className="px-1 py-1">
                    {d?.from === 'count' && c.key === d.targetLabelColumn ? (
                      <span className="inline-block rounded bg-[#dcfce7] px-1.5 py-1 text-[10px] font-medium text-[#166534]" title="Filled by the system">
                        <><FbIcon name="link" size={12} className="mr-1" />{`from ${otherTableLabel(allFields, d.fieldKey)} › ${otherColLabel(allFields, d.fieldKey, d.labelColumn)}`}</>
                      </span>
                    ) : (
                    <select
                      value={c.calc ? '__calc' : c.enteredBy ?? ''}
                      onChange={(e) => {
                        const v = e.target.value
                        // Calculated: worked out on every row from a formula (read-only), e.g. Total = Current + Other.
                        if (v === '__calc') updateCol(c.key, { enteredBy: 'System', calc: c.calc ?? { rules: [], else: { kind: 'formula', expr: '', decimals: 2 } }, ...(c.type === 'text' || c.type === 'longText' ? { type: 'number' as TableColumn['type'] } : {}) })
                        else updateCol(c.key, { enteredBy: (v || undefined) as PersonaId | 'System' | undefined, calc: undefined })
                      }}
                      className={selectCls}
                      aria-label={`${c.label || 'Column'}: filled by`}
                    >
                      <option value="">Same as field</option>
                      <option value="System">System</option>
                      {PERSONAS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                      <option value="__calc">Calculated (formula)</option>
                    </select>
                    )}
                  </td>
                  <td className="px-1 py-1 text-center">
                    <input type="checkbox" checked={!!c.required || !!c.requiredRule} onChange={(e) => updateCol(c.key, e.target.checked ? (c.showRule ? { required: false, requiredRule: c.showRule } : { required: true, requiredRule: undefined }) : { required: false, requiredRule: undefined })}
                      aria-label={`${c.label || 'Column'} required`} title={c.showRule ? 'Required on the rows where it shows' : 'Required on every row'} />
                  </td>
                  <td className="px-1 py-1">
                    <ColumnShowWhen col={c} cols={cols} onChange={(showRule) => updateCol(c.key, { showRule, ...(c.required || c.requiredRule ? (showRule ? { required: false, requiredRule: showRule } : { required: true, requiredRule: undefined }) : {}) })} />
                  </td>
                  <td className="px-1 py-1 text-center">
                    <div className="flex items-center justify-center gap-1">
                      <button type="button" onClick={() => duplicateCol(ci)} aria-label={`Duplicate column ${ci + 1}`} title="Duplicate this column (with its settings) below it" data-col-duplicate={ci + 1}
                        className="inline-flex h-5 w-5 items-center justify-center rounded text-[var(--color-muted)] hover:bg-[var(--color-secondary)] hover:text-[var(--color-accent)]">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></svg>
                      </button>
                      <button type="button" onClick={() => removeCol(c.key)} className="text-destructive hover:underline" aria-label="Remove column"><FbIcon name="close" size={14} /></button>
                    </div>
                  </td>
                </tr>
                {c.calc && (
                  <tr className="bg-[var(--color-surface)]/60">
                    <td colSpan={8} className="px-2 pb-2 pt-0.5">
                      <ColumnFormula col={c} cols={cols} allFields={allFields} onChange={(u) => updateCol(c.key, u)} />
                    </td>
                  </tr>
                )}
                {(c.type === 'dropdown' || c.type === 'multiSelect') && (c.options?.length ?? 0) > 0 && !c.calc && (
                  <tr className="bg-[var(--color-surface)]/60">
                    <td colSpan={8} className="px-2 pb-2 pt-0.5">
                      <ColumnWords col={c} onChange={(u) => updateCol(c.key, u)} />
                    </td>
                  </tr>
                )}
                {c.type === 'date' && !c.calc && (
                  <tr className="bg-[var(--color-surface)]/60">
                    <td colSpan={8} className="px-2 pb-2 pt-0.5">
                      <ColumnDateSource col={c} cols={cols} onChange={(u) => updateCol(c.key, u)} />
                    </td>
                  </tr>
                )}
                {/* Every setting of the column (who fills it when, locks, stamps, decision words …): Advanced only. */}
                {advanced && <tr className="bg-[var(--color-surface)]/60">
                  <td colSpan={8} className="px-2 pb-2 pt-0.5">
                    <SettingsPanel schema="column" value={c as unknown as Record<string, unknown>} ctx={settingsCtx} title="All settings of this column"
                      onChange={(next) => setCols(cols.map((x, j) => (j === ci ? (next as unknown as TableColumn) : x)))} />
                  </td>
                </tr>}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
