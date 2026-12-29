/**
 * Configuration Assistant (planner). Reads a description of an activity in everyday language and proposes changes as
 * separate items: form fields, workflow steps, If–Then rules, permissions and checks. Nothing is applied here: each
 * item carries an `apply` function that the Admin runs by accepting it.
 *
 * This planner is rule-based and runs in the browser (no data leaves the machine). It is behind the small
 * `AssistantProvider` interface, so a language-model service can be plugged in later and its answer shown by the same
 * review panel. It is not tied to any activity: it works from the words of the description and the activity's own names.
 */
import type { ActivityDefinition, FieldDefinition, ValidationRule } from '../../domain'
import type { PersonaId } from '../../store/personaStore'
import { addRowReviewer, insertField, newColumn, newField, PALETTE, setupRounds, slug, uniqueKey } from './fieldKit'
import { insertStep, stepTemplate } from './flowKit'
import { addStatement, F, K, cond, describeWhen, describeThen, roleLabel } from './logic'
import type { Then } from './logic'
import { roleIn } from './sentenceParser'
import { parseSentence } from './sentenceParser'

export type ProposalArea = 'Form' | 'Workflow' | 'Rule' | 'Permission' | 'Validation' | 'Rounds'

export interface ProposalItem {
  id: string
  area: ProposalArea
  title: string
  detail: string
  /** Ids of items that must be accepted first (e.g. a rule needs its field). Accepting this item accepts them too. */
  requires: string[]
  /** Fields of a proposed field that the Admin may change before accepting. */
  editable?: { label: string; options?: string; role?: PersonaId | 'System' }
  apply: (def: ActivityDefinition, edits?: { label?: string; options?: string; role?: PersonaId | 'System' }) => ActivityDefinition
  /** Set when the item is skipped because the activity already has it. */
  skipped?: string
}

export interface Proposal { summary: string; items: ProposalItem[]; unmatched: string[] }

export interface AssistantProvider { id: string; label: string; propose: (text: string, def: ActivityDefinition) => Promise<Proposal> | Proposal }

const titleCase = (s: string) => s.trim().replace(/\s+/g, ' ').replace(/^./, (c) => c.toUpperCase())
const clean = (s: string) => s.replace(/^(the|a|an|their|its|his|her|any|all|some)\s+/i, '').replace(/[.,;:]+$/, '').trim()
const OPTION = /\b([A-Za-z0-9][\w-]*(?:\s*,\s*[A-Za-z0-9][\w-]*)*)\s+or\s+([A-Za-z0-9][\w-]*)\b/

const dateish = /\bdate\b|\bdeadline\b|\bdue\b|\btarget\b|\bETA\b/i
const numberish = /\bcount\b|\bqty\b|\bquantity\b|\bnumber of\b|\bmeasure|\bvalue\b|\bweight\b|\bsize\b|\bamount\b/i
const fileish = /\bphoto|\bimage|\bpicture|\bfile\b|\bevidence\b|\battachment|\breport\b|\bdocument\b|\bcertificate\b/i
const longish = /\bremark|\bcomment|\bdescription|\bdetail|\bobservation|\bnote|\breason|\bplan\b|\baction\b/i
const planish = /\bplan\b|\bcorrective|\bcountermeasure|\bcorrection|\baction\b/i
const tableish = /\bpoints?\b|\bdetails\b|\bobservations?\b|\bdefects?\b|\bitems\b|\bissues\b|\bfindings\b|\brows\b|\blist\b|\brecords\b|\bparameters\b/i

function fieldTypeFor(text: string): FieldDefinition['type'] {
  if (fileish.test(text)) return 'file'
  if (dateish.test(text)) return 'date'
  if (numberish.test(text)) return 'number'
  if (longish.test(text)) return 'longText'
  return 'text'
}
const paletteFor = (t: FieldDefinition['type']) => PALETTE.find((p) => p.type === t) ?? PALETTE[0]

/** The rule-based planner. */
export const localAssistant: AssistantProvider = { id: 'local', label: 'Built-in assistant (runs in your browser)', propose: (text, def) => plan(text, def) }

function plan(text: string, def: ActivityDefinition): Proposal {
  const items: ProposalItem[] = []
  const unmatched: string[] = []
  let virtual = def
  let n = 0
  const add = (it: Omit<ProposalItem, 'id' | 'requires'> & { requires?: string[] }) => {
    const item: ProposalItem = { id: `p${++n}`, requires: [], ...it }
    items.push(item)
    virtual = item.apply(virtual, item.editable)
    return item
  }
  const sentences = text.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z])/).map((s) => s.trim()).filter(Boolean)
  const used = new Set<number>()
  const mark = (i: number) => used.add(i)

  // Activity name: "I need a part inspection form …".
  let formNoun = ''
  sentences.forEach((s, i) => {
    const m = /\b(?:need|want|build|create|make|set up|design)\s+(?:a|an|the)\s+(.+?)\s+(?:form|activity|checklist|tracker|workflow|process|record)\b/i.exec(s)
    if (m && !formNoun) { formNoun = m[1]; mark(i) }
  })
  if (formNoun && !def.name.trim()) {
    const name = formNoun.trim().replace(/\s+/g, ' ').split(' ').map((w) => w.replace(/^./, (c) => c.toUpperCase())).join(' ')
    add({ area: 'Form', title: `Name the activity “${name}”`, detail: 'The activity is not named yet.', apply: (d) => (d.name.trim() ? d : { ...d, name }) })
  }

  // ── Pass 1: what the sentences say ─────────────────────────────────────────────────────────────────────────────
  const roleVerb = '(?:records?|enters?|marks?|selects?|captures?|reports?|fills?(?: in)?|submits?|logs?|gives?|provides?|chooses?|updates?)'
  let result: { role: PersonaId; label: string; options: string[]; sentence: number } | undefined
  sentences.forEach((s, i) => {
    if (result) return
    const m = new RegExp(`\\b(vendor|pic|sic|dpm|admin|supplier)\\b[^.]*?\\b${roleVerb}\\b\\s*(.*)$`, 'i').exec(s)
    if (!m) return
    const rest = m[2]
    const o = OPTION.exec(rest)
    if (!o) return
    const options = [...o[1].split(/\s*,\s*/), o[2]].map((x) => x.trim()).filter(Boolean)
    // Words before the options are the label ("the inspection result as OK or NG" → Inspection result).
    let before = rest.slice(0, o.index).replace(/\b(as|is|are|of|to be|whether|if it'?s?|if)\b\s*$/i, '').replace(/[:,-]\s*$/, '').trim()
    before = clean(before)
    const base = formNoun.split(' ').pop() ?? ''
    const label = before && before.length < 40 && !/^(ok|ng)$/i.test(before) ? titleCase(before) : base ? `${titleCase(base)} result` : 'Result'
    result = { role: roleIn(m[1]) ?? 'Vendor', label, options, sentence: i }
    mark(i)
  })

  type Cond = { sentence: number; value: string; items: string[] }
  let conditional: Cond | undefined
  sentences.forEach((s, i) => {
    if (conditional) return
    const m = /^\s*if\s+(?:(?:the|a|an)\s+)?(?:(.+?)\s+(?:is|=|are|was|comes? (?:out )?as)\s+)?(?:it(?:'s| is)\s+)?["“']?([A-Za-z0-9][\w-]*)["”']?\s*,?\s*(?:then\s+)?(?:they|he|she|it|the\s+\w+|\w+)\s+(?:must|should|need to|needs to|have to|has to|shall|will need to)\s+(?:also\s+)?(?:add|provide|enter|record|fill(?: in)?|give|attach|upload|capture|submit|include|specify)\s+(.+?)\s*[.!]?$/i.exec(s)
    if (!m) return
    const itemsText = m[3].replace(/\s+before\s+.*$/i, '')
    const parts = itemsText.split(/\s*(?:,|\band\b)\s*/).map((x) => clean(x)).filter(Boolean)
    // "a corrective action plan" etc. A trailing "details and plan" stays two items.
    if (parts.length) { conditional = { sentence: i, value: m[2], items: parts }; mark(i) }
  })

  type Approval = { role: PersonaId; object: string; final: boolean; sentence: number }
  const approvals: Approval[] = []
  sentences.forEach((s, i) => {
    const m = /\b(vendor|pic|sic|dpm|admin|section admin|supplier)\b\s+(?:must|should|needs? to|has to|will|shall|can)\s+(?:first\s+)?(approve|review|verify|validate|sign off(?: on)?|check|accept|confirm)\s+(?:the\s+|each\s+|every\s+|all\s+)?(.+?)(?:\s+before\s+(?:the\s+)?(.+?))?\s*[.!]?$/i.exec(s)
    if (m) { approvals.push({ role: roleIn(m[1]) ?? 'PIC', object: clean(m[3]), final: !!m[4] && /clos|finish|complet|end|sign/i.test(m[4]), sentence: i }); mark(i) }
  })

  let carry: { sentence: number; noun: string; objectText: string } | undefined
  sentences.forEach((s, i) => {
    if (carry) return
    const m = /(unresolved|open|pending|unclosed|remaining|outstanding|not (?:yet )?closed)\s+(.+?)\s+(?:should|must|will|are to|need to|have to)?\s*(?:be\s+)?(?:carr(?:y|ied)|rolled|moved|forwarded|brought)\s*(?:forward|over)?\s*(?:in)?to\s+(?:the\s+|all\s+)?(?:subsequent|next|following|later|future)\s+(.+?)\s*(?:rounds?|cycles?)?\s*[.!]?$/i.exec(s)
    if (m) { carry = { sentence: i, objectText: clean(m[2]), noun: clean(m[3]).replace(/\s*(rounds?|cycles?)$/i, '') }; mark(i) }
  })

  // ── Pass 2: build items in a sensible order ────────────────────────────────────────────────────────────────────
  // Steps first, so fields are owned by roles that have a step.
  const fillRole = result?.role ?? approvals.find((a) => a.role === 'Vendor')?.role ?? (conditional || carry ? 'Vendor' : undefined)
  const hasStep = (d: ActivityDefinition, role: PersonaId) => d.flow.steps.some((s) => s.role === role)
  let submitItem: ProposalItem | undefined
  if (fillRole && !hasStep(def, fillRole)) {
    submitItem = add({ area: 'Workflow', title: `Step: ${roleLabel(fillRole)} fills in and submits`, detail: 'First step of the journey.', apply: (d) => (hasStep(d, fillRole) ? d : insertStep({ ...d, flow: { steps: d.flow.steps } }, -1, stepTemplate('fill', fillRole))) })
  }

  // The result field or, when rounds are asked for, the table of rounds that holds each round's result.
  const wantsRounds = !!carry
  const owner: PersonaId = fillRole ?? 'Vendor'
  let resultItem: ProposalItem | undefined
  let hostKey = ''
  let resultKey = ''
  const resultOptions = result?.options ?? ['OK', 'NG']
  const bad = conditional?.value ?? resultOptions[resultOptions.length - 1]
  if (wantsRounds) {
    const hostLabel = `${titleCase(carry!.noun || formNoun.split(' ').pop() || 'Inspection')} rounds`
    hostKey = uniqueKey(virtual, hostLabel)
    resultKey = uniqueKey(virtual, 'Result', [hostKey])
    const dateKey = uniqueKey(virtual, 'Date', [hostKey, resultKey])
    resultItem = add({
      area: 'Form', title: `Table “${hostLabel}” (one row per round)`, detail: `Each round records ${result?.label ?? 'Result'}: ${resultOptions.join(' / ')}, and its date. Entered by ${roleLabel(owner)}.`, requires: submitItem ? [submitItem.id] : [],
      editable: { label: hostLabel, role: owner },
      apply: (d, e) => {
        const label = e?.label?.trim() || hostLabel
        const role = (e?.role ?? owner) as PersonaId
        const f: FieldDefinition = {
          key: hostKey, label, type: 'table', mandatory: true, enteredBy: role, source: 'manual', validatedBy: null, showOnDashboard: true, kpiRole: null, rowNoun: 'round', logRows: true,
          columns: [{ key: resultKey, label: result?.label ?? 'Result', type: 'dropdown', options: resultOptions, enteredBy: role, required: true }, { key: dateKey, label: 'Date', type: 'date', enteredBy: role }]
        }
        return d.fields.some((x) => x.key === hostKey) ? d : insertField(d, f)
      }
    })
  } else if (result) {
    resultKey = uniqueKey(virtual, result.label)
    resultItem = add({
      area: 'Form', title: `Field “${result.label}” (${result.options.join(' / ')})`, detail: `A dropdown filled in by ${roleLabel(result.role)}.`, requires: submitItem ? [submitItem.id] : [],
      editable: { label: result.label, options: result.options.join(', '), role: result.role },
      apply: (d, e) => {
        const f: FieldDefinition = { ...newField(d, paletteFor('dropdown'), { label: e?.label?.trim() || result!.label }), key: resultKey, mandatory: true, enteredBy: (e?.role ?? result!.role) as PersonaId, options: (e?.options ?? result!.options.join(',')).split(',').map((x) => x.trim()).filter(Boolean), showOnDashboard: true, kpiRole: 'status' }
        return d.fields.some((x) => x.key === resultKey) ? d : insertField(d, f)
      }
    })
  }
  const resultRef = wantsRounds ? `${hostKey}.${resultKey}` : resultKey

  // Conditional details: a table (several of a kind) or fields, shown and required when the result has that value.
  let detailsTableKey = ''
  const shown: { target: 'field' | 'section'; key: string; label: string; item: ProposalItem }[] = []
  if (conditional) {
    const c: Cond = conditional
    const tableItems = c.items.filter((x) => tableish.test(x) && !planish.test(x))
    const planItems = c.items.filter((x) => planish.test(x))
    const otherItems = c.items.filter((x) => !tableItems.includes(x) && !planItems.includes(x))
    const resultLabelFor = result?.label ?? 'Result'
    const when = cond(F(resultRef), '=', K(c.value))
    const whenText = `${resultLabelFor} is ${c.value}`
    const dep = resultItem ? [resultItem.id] : []

    if (tableItems.length) {
      const first = titleCase(tableItems[0])
      detailsTableKey = uniqueKey(virtual, first)
      const colsFromPlan = planItems.map((p) => titleCase(p))
      const tbl = add({
        area: 'Form', title: `Repeatable table “${first}”`, detail: `One row per ${first.toLowerCase().replace(/s$|\s+details$/, '')}: Description${colsFromPlan.length ? `, ${colsFromPlan.join(', ')}, Target date` : ''}. Entered by ${roleLabel(owner)}.`, requires: dep,
        editable: { label: first, role: owner },
        apply: (d, e) => {
          const label = e?.label?.trim() || first
          const role = (e?.role ?? owner) as PersonaId
          const f = newField(d, PALETTE.find((p) => p.id === 'table')!, { label })
          f.key = detailsTableKey
          f.enteredBy = role
          f.columns = [{ ...newColumn(d, 'Description', 'longText', role, [f.key]), required: true }]
          for (const p of colsFromPlan) f.columns.push({ ...newColumn(d, p, 'longText', role, [f.key, ...f.columns.map((x) => x.key)]), required: true })
          if (colsFromPlan.length) f.columns.push(newColumn(d, 'Target date', 'date', role, [f.key, ...f.columns.map((x) => x.key)]))
          f.showOnDashboard = true
          return d.fields.some((x) => x.key === f.key) ? d : insertField(d, f)
        }
      })
      shown.push({ target: 'field', key: detailsTableKey, label: first, item: tbl })
    } else if (planItems.length || otherItems.length) {
      const sectionName = `${c.value} details`
      const list = [...otherItems, ...planItems]
      list.forEach((txt) => {
        const label = titleCase(txt)
        const key = uniqueKey(virtual, label)
        const t = fieldTypeFor(txt)
        const it = add({
          area: 'Form', title: `Field “${label}” in section “${sectionName}”`, detail: `${paletteFor(t).label}, entered by ${roleLabel(owner)}.`, requires: dep, editable: { label, role: owner },
          apply: (d, e) => (d.fields.some((x) => x.key === key) ? d : insertField(d, { ...newField(d, paletteFor(t), { label: e?.label?.trim() || label, section: sectionName }), key, enteredBy: (e?.role ?? owner) as PersonaId, ...(planish.test(txt) && t === 'text' ? { type: 'longText' as const } : {}) }, d.fields.filter((x) => x.section === sectionName).pop()?.key))
        })
        shown.push({ target: 'field', key, label, item: it })
      })
    }
    // Plan items next to a table become columns above; with no table they are fields above. Plans without anything else: a field.
    if (!tableItems.length && !otherItems.length && !planItems.length) unmatched.push(sentences[c.sentence])

    for (const s of shown) {
      add({
        area: 'Rule', title: `IF ${whenText}, THEN show “${s.label}”`, detail: 'Hidden until the result is entered with that value.', requires: [s.item.id, ...dep],
        apply: (d) => addStatement(d, { when, then: { type: 'field', action: 'show', target: { kind: 'field', key: s.key } } as Then }).def
      })
      add({
        area: 'Rule', title: `IF ${whenText}, THEN “${s.label}” is required`, detail: 'The vendor cannot submit without it.', requires: [s.item.id, ...dep],
        apply: (d) => addStatement(d, { when, then: { type: 'field', action: 'require', target: { kind: 'field', key: s.key } } as Then }).def
      })
    }
  }

  // Approvals: a step for the role, and a per-row decision when what they approve is a table's rows or a plan.
  for (const a of approvals) {
    const stepIt = hasStep(virtual, a.role) ? undefined : add({
      area: 'Workflow', title: `Step: ${roleLabel(a.role)} reviews and approves`, detail: `${a.final ? 'Last step: closes the activity. ' : ''}${roleLabel(a.role)} can approve or send back.`,
      requires: submitItem ? [submitItem.id] : [], apply: (d) => (hasStep(d, a.role) ? d : insertStep(d, d.flow.steps.length - 1, stepTemplate('review', a.role)))
    })
    const target = detailsTableKey || virtual.fields.find((f) => f.type === 'table' && f.key !== hostKey)?.key
    const tableField = target ? virtual.fields.find((f) => f.key === target) : undefined
    const aboutRows = tableField && (planish.test(a.object) || tableish.test(a.object) || tableField.label.toLowerCase().includes(a.object.toLowerCase()) || (tableField.columns ?? []).some((c) => c.label.toLowerCase().includes(a.object.toLowerCase())))
    if (target && aboutRows) {
      add({
        area: 'Workflow', title: `${roleLabel(a.role)} accepts or rejects each row of “${tableField!.label}”`, detail: 'Adds a decision and a remark to every row. A rejected row goes back to the Vendor.',
        requires: [...(stepIt ? [stepIt.id] : []), ...(shown.find((s) => s.key === target) ? [shown.find((s) => s.key === target)!.item.id] : [])],
        apply: (d) => addRowReviewer(d, target, a.role)
      })
    }
  }

  // Rounds with carry-forward.
  if (carry && detailsTableKey && hostKey) {
    const hostItem = resultItem!
    const tableItem = shown.find((s) => s.key === detailsTableKey)!.item
    const hostLabel = virtual.fields.find((f) => f.key === hostKey)?.label ?? 'Rounds'
    add({
      area: 'Rounds', title: `Open items of “${virtual.fields.find((f) => f.key === detailsTableKey)?.label}” carry into the next round`, detail: `When a round ends with ${bad}, a new row starts in “${hostLabel}” and the rows not yet closed move into it. Adds a Round and a Status column.`,
      requires: [hostItem.id, tableItem.id],
      apply: (d) => { const r = setupRounds(d, { hostLabel, hostKey, itemsKey: detailsTableKey, resultColumn: resultKey, repeatValue: bad }); return r.error ? d : r.def }
    })
  } else if (carry) unmatched.push(sentences[carry.sentence])

  // The remaining sentences: If–Then rules written in plain words, validations and permissions.
  sentences.forEach((s, i) => {
    if (used.has(i)) return
    // Deviation: "If the correction extends beyond MRD, initiate the Deviation process."
    const iff = /^\s*(?:if|when)\s+(.+?)\s*,\s*(?:then\s+)?(.+?)\s*[.!]?$/i.exec(s)
    if (iff) {
      const p = parseSentence(virtual, `IF ${iff[1]}, THEN ${iff[2]}`)
      if (p.ok) {
        const cand = p.candidate
        const ifText = describeWhen(cand.when, virtual)
        const thenText = cand.then.type === 'reject' ? 'send it back' : describeThen(cand.then, virtual)
        // A rule about fields the assistant is adding depends on those items.
        const needs = items.filter((it) => it.area === 'Form' || it.area === 'Rounds').map((it) => it.id)
        add({
          area: 'Rule', title: `IF ${ifText}, THEN ${thenText}`, detail: cand.then.type === 'deviation' ? 'Starts the Deviation process: the PIC records whether a deviation was raised and its E-Doc number.' : 'Written from your description.',
          requires: needs, apply: (d) => addStatement(d, { when: cand.when, then: cand.then }).def
        })
        mark(i)
        return
      }
    }
    // Permissions: "Only the PIC can edit X" / "The vendor cannot see X".
    const perm = /\b(?:only\s+(?:the\s+)?(vendor|pic|sic|dpm|admin)\s+(?:can|may|should)\s+(see|view|edit|change|fill|enter)\s+(?:the\s+)?(.+?)|(?:the\s+)?(vendor|supplier)\s+(?:can(?:not|'t)|may not|should not)\s+(see|view)\s+(?:the\s+)?(.+?))\s*[.!]?$/i.exec(s)
    if (perm) {
      const role = roleIn(perm[1] ?? perm[4]) ?? 'PIC'
      const verb = (perm[2] ?? perm[5]).toLowerCase()
      const wanted = clean(perm[3] ?? perm[6]).toLowerCase()
      const hit = virtual.fields.find((f) => f.label.toLowerCase() === wanted) ?? virtual.fields.find((f) => f.label.toLowerCase().includes(wanted) || wanted.includes(f.label.toLowerCase()))
      if (hit) {
        const edit = /edit|change|fill|enter/.test(verb) && !perm[4]
        add({
          area: 'Permission', title: edit ? `Only ${roleLabel(role)} fills “${hit.label}”` : `${perm[4] ? 'Vendor' : `Only ${roleLabel(role)}`} ${perm[4] ? 'cannot see' : 'can see'} “${hit.label}”`,
          detail: edit ? `“${hit.label}” is entered by ${roleLabel(role)}.` : 'Hidden from the Vendor.', requires: [], apply: (d) => ({ ...d, fields: d.fields.map((f) => (f.key === hit.key ? (edit ? { ...f, enteredBy: role } : { ...f, visibleToVendor: false }) : f)) })
        })
        mark(i)
        return
      }
    }
    // Validations: "X cannot be in the future", "X must be before the MRD".
    const val = /^(?:the\s+)?(.+?)\s+(?:cannot|can't|must not|should not)\s+be\s+(?:in\s+the\s+)?(future|after\s+(?:the\s+)?mrd|later than\s+(?:the\s+)?mrd)\s*[.!]?$/i.exec(s) ?? /^(?:the\s+)?(.+?)\s+must\s+be\s+(?:on or\s+)?before\s+(?:the\s+)?(mrd)\s*[.!]?$/i.exec(s)
    if (val) {
      const wanted = clean(val[1]).toLowerCase()
      const hit = virtual.fields.find((f) => f.type === 'date' && (f.label.toLowerCase().includes(wanted) || wanted.includes(f.label.toLowerCase())))
      if (hit) {
        const future = /future/i.test(val[2])
        add({
          area: 'Validation', title: future ? `“${hit.label}” cannot be a future date` : `“${hit.label}” must not be after the MRD`, detail: 'Stops the vendor saving a date that breaks the check.', requires: [],
          apply: (d) => {
            const rule: ValidationRule = future ? { id: `v-${hit.key}-future`, scope: 'fields', left: [], op: '=', right: [], type: 'notFuture', field: hit.key, severity: 'block' } : { id: `v-${hit.key}-mrd`, scope: 'fields', left: [], op: '<=', right: [], type: 'compare', field: hit.key, compareTo: { kind: 'mrd' }, severity: 'block' }
            return { ...d, validationRules: [...(d.validationRules ?? []).filter((r) => r.id !== rule.id), rule] }
          }
        })
        mark(i)
        return
      }
    }
  })
  sentences.forEach((s, i) => { if (!used.has(i)) unmatched.push(s) })

  // Items the activity already has are skipped rather than overwritten.
  for (const it of items) {
    if (it.area === 'Form' && it.editable) {
      const exists = def.fields.find((f) => slug(f.label) === slug(it.editable!.label))
      if (exists) it.skipped = `“${exists.label}” is already on the form.`
    }
  }

  const summary = items.length ? `I found ${items.length} change${items.length === 1 ? '' : 's'} to propose. Nothing has been applied yet.` : 'I could not turn that into changes yet. Try describing who fills what, what happens on each result, and who approves.'
  return { summary, items, unmatched: [...new Set(unmatched)] }
}

/** Runs one item, with the items it needs first. Returns the new activity and the ids it applied. */
export function acceptItem(def: ActivityDefinition, all: ProposalItem[], id: string, accepted: Set<string>, edits: Record<string, { label?: string; options?: string; role?: PersonaId | 'System' }>): { def: ActivityDefinition; applied: string[] } {
  const item = all.find((x) => x.id === id)
  if (!item || accepted.has(id) || item.skipped) return { def, applied: [] }
  let cur = def
  const applied: string[] = []
  for (const r of item.requires) {
    const sub = acceptItem(cur, all, r, new Set([...accepted, ...applied]), edits)
    cur = sub.def
    applied.push(...sub.applied)
  }
  cur = item.apply(cur, edits[id])
  applied.push(id)
  return { def: cur, applied }
}

