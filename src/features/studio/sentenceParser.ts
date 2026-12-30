/**
 * Reads a rule typed as a sentence ("IF Inspection result is NG, THEN show the Non-Conformity Details section") and
 * turns it into the same statement the visual editor makes. Conditions are read by words.ts with the activity's own
 * names, so the sentences the Studio writes read back to the identical rule. When a sentence cannot be understood it
 * says which part, instead of guessing.
 */
import type { ActivityDefinition, ConditionNode } from '../../domain'
import { PERSONAS } from '../../store/personaStore'
import type { PersonaId } from '../../store/personaStore'
import { addStatement, newCarry, setRejectRoute } from './logic'
import type { Applied, FieldAction, Statement, Target, Then } from './logic'
import { names, normQuotes, parseConditionWords } from './words'

export interface Candidate { when: ConditionNode | null; then: Then; rejectTo?: 'Close' | 'Vendor' | PersonaId; notes: string[] }
export type ParseResult = { ok: true; candidate: Candidate } | { ok: false; message: string }

const low = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()

const ROLE_WORDS: [RegExp, PersonaId][] = [
  [/\bvendor\b|\bsupplier\b/, 'Vendor'], [/\bpic\b/, 'PIC'], [/\bsic\b/, 'SIC'], [/\bdpm\b/, 'DPM'], [/\bmodel co-?ordinator\b/, 'ModelCoordinator'],
  [/\b(section admin|department co-?ordinator)\b/, 'SectionAdmin'], [/\badmin\b/, 'Admin']
]
export const roleIn = (s: string): PersonaId | undefined => {
  const t = low(s)
  for (const [re, id] of ROLE_WORDS) if (re.test(t)) return id
  return PERSONAS.find((p) => t.includes(low(p.label)))?.id
}

/** "the section “Deviation”", "“NG points”", "the Non-Conformity Details section" → a field or section. */
function findTarget(def: ActivityDefinition, text: string): Target | undefined {
  const n = names(def)
  const t = normQuotes(text).trim()
  const q = /“([^”]+)”/.exec(t)
  if (q) {
    const hit = /\bsection\b/i.test(t.slice(0, q.index)) ? n.lookup(q[1]) : n.lookup(q[1])
    if (/\bsection\b/i.test(t.slice(0, q.index)) && def.fields.some((f) => f.section === q[1])) return { kind: 'section', name: q[1] }
    if (hit?.kind === 'field') return { kind: 'field', key: hit.field.key }
    if (hit?.kind === 'section') return { kind: 'section', name: hit.name }
    return undefined
  }
  const bare = low(t).replace(/^(the|a|an)\s+/, '').replace(/\s+(section|field|table|form)$/, '').replace(/^(section|field|table)\s+/, '')
  const sec = [...new Set(def.fields.map((f) => f.section).filter(Boolean) as string[])]
  const s = sec.find((x) => low(x) === bare) ?? sec.find((x) => bare.includes(low(x)) || low(x).includes(bare))
  if (s && /section/i.test(t)) return { kind: 'section', name: s }
  const f = def.fields.find((x) => low(x.label) === bare) ?? def.fields.find((x) => low(x.label).length > 2 && (bare.includes(low(x.label)) || low(x.label).includes(bare)))
  if (f) return { kind: 'field', key: f.key }
  if (s) return { kind: 'section', name: s }
  return undefined
}

function parseThen(def: ActivityDefinition, raw: string): { then?: Then; notes?: string[]; error?: string } {
  const t = normQuotes(raw).replace(/[.;]+$/, '')
  const lt = low(t)
  let m: RegExpExecArray | null
  const fieldAction = (action: FieldAction, targetText: string, message?: string) => {
    const target = findTarget(def, targetText)
    if (!target) return { error: `I could not find ${targetText.trim()} on the form (a field or section).` }
    return { then: { type: 'field', action, target, ...(message ? { message } : {}) } as Then }
  }
  if ((m = /^(?:also )?(?:show|display|reveal|open|unhide)\s+(.+)$/i.exec(t))) return fieldAction('show', m[1])
  if ((m = /^hide\s+(.+)$/i.exec(t))) return fieldAction('hide', m[1])
  if ((m = /^(?:make|mark|set)\s+(.+?)\s+(?:as\s+)?(?:mandatory|required|compulsory)$/i.exec(t)) || (m = /^(?:require|need|ask for)\s+(.+)$/i.exec(t))) return fieldAction('require', m[1])
  if ((m = /^(?:make|mark|set)\s+(.+?)\s+(?:as\s+)?(?:optional|not required)$/i.exec(t))) return fieldAction('optional', m[1])
  if (/^lock\s+(the\s+)?(whole\s+|entire\s+)?form$/i.test(t) || /^make the (whole |entire )?form read-?only$/i.test(t)) return { then: { type: 'lockForm' } }
  if ((m = /^(?:make|set)\s+(.+?)\s+(?:as\s+)?(?:read-?only|locked)(?:\s+with the message\s+“(.*)”)?$/i.exec(t)) || (m = /^lock\s+(.+?)(?:\s+with the message\s+“(.*)”)?$/i.exec(t))) return fieldAction('lock', m[1], m[2])
  if ((m = /^(?:allow|let)\s+(.+?)\s+(?:to\s+)?(?:be\s+)?(?:edited|changed|edit)$/i.exec(t))) return fieldAction('unlock', m[1])
  if (/^(initiate|start|raise|trigger|open|begin)\s+(the\s+|a\s+)?deviation/i.test(t)) return { then: { type: 'deviation' } }
  if (/^(allow|enable|offer)\s+(the\s+)?(approval|approve|closure|closing)/i.test(t)) return { then: { type: 'allowApproval', ...(def.approveHint ? { hint: def.approveHint } : {}) } }
  if ((m = /^skip\s+(?:the\s+)?(?:step\s+)?(.+)$/i.exec(t))) {
    const q = low(m[1].replace(/^“|”$/g, ''))
    const i = def.flow.steps.findIndex((s) => low(s.label) === q) >= 0 ? def.flow.steps.findIndex((s) => low(s.label) === q) : def.flow.steps.findIndex((s) => low(s.label).includes(q) || q.includes(low(s.label)))
    if (i < 0) return { error: `I could not find a step called “${m[1].trim()}”. The steps are: ${def.flow.steps.map((s) => `“${s.label}”`).join(', ') || 'none yet'}.` }
    return { then: { type: 'skipStep', step: i } }
  }
  if ((m = /^(?:send|route|return|move)\s+(?:it|them|the form|this|the \w+|that)?\s*back(?:\s+to\s+(?:the\s+)?(\w+))?(?:\s+with the message\s+“(.*)”|\s*\(“(.*)”\))?$/i.exec(t))) {
    const to = m[1] ? roleIn(m[1]) : 'Vendor'
    if (to && to !== 'Vendor') return { error: 'A send-back by condition always returns the form to the Vendor. To return a rejected row to someone else, write “IF the PIC rejects …, THEN send it back to …”.' }
    return { then: { type: 'sendBack', comment: m[2] ?? m[3] ?? def.sendBackWhen?.comment ?? 'Please correct the points raised and resubmit.' } }
  }
  const roundHost = () => {
    const q = /in\s+“([^”]+)”/i.exec(t)
    const named = q ? def.fields.find((f) => f.type === 'table' && low(names(def).field(f.key)) === low(q[1])) : undefined
    return named ?? def.fields.find((f) => f.nextRow) ?? def.fields.find((f) => f.type === 'table' && /round|cycle|inspection/i.test(f.label))
  }
  if (/^(start|open|begin)\s+(a |the )?(next|new|another)\s+(round|cycle|inspection)/i.test(t) || /^(carry|roll|move)\b.*\b(forward|over)\b/i.test(lt)) {
    const host = roundHost()
    if (!host) return { error: 'Add a table for the rounds first (a table where each row is one round), or use “Run in rounds” in a table’s settings.' }
    const c = host.nextRow?.carry
    // “… and carry the open rows of “X” forward”: the table named, set up as it is when picked in the rule (when none is set yet)
    const cq = /carry\s+(?:the\s+)?(?:open\s+)?rows\s+of\s+“([^”]+)”/i.exec(t)
    const named = !c && cq ? def.fields.find((f) => f.type === 'table' && f.key !== host.key && low(names(def).field(f.key)) === low(cq[1])) : undefined
    const carry = c ? { table: c.table, roundColumn: c.roundColumn, when: c.when, keep: c.keep, fromColumn: c.fromColumn } : named ? newCarry(named) : undefined
    return { then: { type: 'nextRound', host: host.key, ...(host.nextRow?.sendBack ? { sendBack: host.nextRow.sendBack } : {}), carry } }
  }
  return { error: `I do not know how to “${raw.trim()}”. Try: show / hide / make … required / make … optional / make … read-only; send it back to the Vendor; start the Deviation process; skip a step; start the next round; allow Approve; lock the form.` }
}

/** "IF … THEN …" → a candidate statement. */
export function parseSentence(def: ActivityDefinition, text: string): ParseResult {
  const src = normQuotes(text).replace(/\.$/, '')
  const m = /^(?:if|when|whenever|in case)\s+(.+?)\s*[,;]?\s+(?:then|->|=>)\s+(.+)$/i.exec(src)
  if (!m) return { ok: false, message: 'Write it as “IF … THEN …”, for example: IF Inspection result is NG, THEN show the Non-Conformity Details section.' }
  const [, ifPart, thenPart] = m

  // A reviewer's rejection: "the PIC rejects the action plan", "PIC rejects a row of “NG points”".
  const rej = /^(?:the\s+)?(.+?)\s+(?:rejects?|sends? back|declines?)\s+(?:the\s+|a\s+|an\s+|any\s+)?(.+)$/i.exec(ifPart)
  if (rej && roleIn(rej[1]) && !/“[^”]+”\s+(is|has)\b/i.test(ifPart)) {
    const role = roleIn(rej[1])!
    const reviewed = def.fields.filter((f) => f.rowReview?.stages.some((s) => s.role === role))
    if (!reviewed.length) return { ok: false, message: `${role} does not review any table yet. Open the table’s settings and add ${role} under “Approval of each row” first.` }
    const what = low(rej[2].replace(/^row of\s+/i, '').replace(/[“”]/g, ''))
    const named = reviewed.find((f) => what.includes(low(f.label)) || low(f.label).includes(what) || (f.columns ?? []).some((c) => what.includes(low(c.label)))) ?? reviewed[0]
    const stage = named.rowReview!.stages.findIndex((s) => s.role === role)
    const back = /back\s+to\s+(?:the\s+)?(.+)$/i.exec(thenPart)
    const to = /\bclose\b/i.test(thenPart) ? 'Close' : back ? roleIn(back[1]) : 'Vendor'
    if (!to) return { ok: false, message: 'Say where it goes: “send it back to the Vendor” (or another role), or “close it”.' }
    return { ok: true, candidate: { when: null, then: { type: 'reject', table: named.key, stage, routeIndex: 0 }, rejectTo: to, notes: [] } }
  }

  const w = parseConditionWords(ifPart, def)
  if (!w.ok) return { ok: false, message: w.error }
  const t = parseThen(def, thenPart)
  if (t.error || !t.then) return { ok: false, message: t.error ?? 'I could not read the action.' }
  return { ok: true, candidate: { when: w.value, then: t.then, notes: t.notes ?? [] } }
}

export function applyCandidate(def: ActivityDefinition, c: Candidate): Applied {
  if (c.then.type === 'reject') {
    if (!c.rejectTo) return { def, error: 'Say where the rejected row goes.' }
    return { def: setRejectRoute(def, c.then.table, c.then.stage, c.then.routeIndex, c.rejectTo) }
  }
  const r = addStatement(def, { when: c.when, then: c.then })
  return r.error ? r : { ...r, note: [r.note, ...c.notes].filter(Boolean).join(' ') || undefined }
}

export type { Statement }
