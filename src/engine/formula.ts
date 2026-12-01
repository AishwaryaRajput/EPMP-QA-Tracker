/**
 * Formulas for calculated fields, e.g. "= ([Field A] + [Field B]) * .8" or
 * "= IF([Field A] + [Field B] > [Field C], "NG", "OK")".
 *
 * Stored form (CalcValue kind 'formula'): field references as {key}, e.g. "IF({a} + {b} > {c}, "NG", "OK")".
 * Typed form (Builder): references by the field's name — in [brackets] (needed when a name holds an operator, a bracket
 * or a comma), or bare otherwise, e.g. "(Field A + Field B) * .8". A leading "=" is optional.
 *
 * Language: numbers (12, 0.8, .8), "text", + - * /, brackets, a leading minus; comparisons > < >= <= = != (or <>);
 * IF(condition, then, else) — nestable — and IFS(condition 1, value 1, condition 2, value 2, …, otherwise) for cases;
 * AND(…), OR(…), NOT(…). Blank fields count as 0 in arithmetic; the result is blank while
 * every referenced field is blank (nothing judged before data is in), or on a division by 0.
 */

type Op = '+' | '-' | '*' | '/'
type Fn = 'IF' | 'IFS' | 'AND' | 'OR' | 'NOT'
type Cmp = '>' | '<' | '>=' | '<=' | '=' | '!='
type Tok =
  | { t: 'num'; v: number }
  | { t: 'str'; v: string }
  | { t: 'ref'; v: string }
  | { t: 'fn'; v: Fn }
  | { t: 'op'; v: Op }
  | { t: 'cmp'; v: Cmp }
  | { t: '(' } | { t: ')' } | { t: ',' }
export type FormulaNode =
  | { k: 'num'; v: number }
  | { k: 'str'; v: string }
  | { k: 'ref'; key: string }
  | { k: 'neg'; a: FormulaNode }
  | { k: 'bin'; op: Op; a: FormulaNode; b: FormulaNode }
  | { k: 'cmp'; op: Cmp; a: FormulaNode; b: FormulaNode }
  | { k: 'fn'; name: Fn; args: FormulaNode[] }

export interface FormulaField { key: string; label: string }

const OPS = '+-*/'
/** Characters that end a bare field name in the typed form. */
const STOP = '+-*/()[],<>=!"'

/** Reads one symbol (operator, comparison, bracket, comma, number, "text") at i, or null. */
function symbolAt(src: string, i: number): { tok: Tok; len: number } | null {
  const ch = src[i]
  const two = src.slice(i, i + 2)
  if (two === '>=' || two === '<=' || two === '!=') return { tok: { t: 'cmp', v: two }, len: 2 }
  if (two === '<>') return { tok: { t: 'cmp', v: '!=' }, len: 2 }
  if (two === '==') return { tok: { t: 'cmp', v: '=' }, len: 2 }
  if (ch === '>' || ch === '<' || ch === '=') return { tok: { t: 'cmp', v: ch }, len: 1 }
  if (OPS.includes(ch)) return { tok: { t: 'op', v: ch as Op }, len: 1 }
  if (ch === '(') return { tok: { t: '(' }, len: 1 }
  if (ch === ')') return { tok: { t: ')' }, len: 1 }
  if (ch === ',') return { tok: { t: ',' }, len: 1 }
  if (ch === '"' || ch === '\u201c' || ch === '\u201d') {
    const rest = src.slice(i + 1)
    const m = /["\u201c\u201d]/.exec(rest)
    if (!m) throw new Error('A " has no closing ".')
    return { tok: { t: 'str', v: rest.slice(0, m.index) }, len: m.index + 2 }
  }
  const n = /^(\d+\.?\d*|\.\d+)(?![\w.])/.exec(src.slice(i))
  if (n) return { tok: { t: 'num', v: Number(n[1]) }, len: n[1].length }
  return null
}

/** A function name (IF / IFS / AND / OR / NOT) at i, directly followed by "(". */
function fnAt(src: string, i: number): { tok: Tok; len: number } | null {
  const m = /^(IFS|IF|AND|OR|NOT)\s*\(/i.exec(src.slice(i))
  return m ? { tok: { t: 'fn', v: m[1].toUpperCase() as Fn }, len: m[1].length } : null
}

/** Tokens of the stored form ({key} references only). */
function tokenizeStored(src: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < src.length) {
    if (/\s/.test(src[i])) { i++; continue }
    if (src[i] === '{') {
      const j = src.indexOf('}', i)
      if (j < 0) throw new Error('A { has no closing }.')
      out.push({ t: 'ref', v: src.slice(i + 1, j).trim() })
      i = j + 1
      continue
    }
    const s = fnAt(src, i) ?? symbolAt(src, i)
    if (!s) throw new Error(`Unexpected “${src[i]}”.`)
    out.push(s.tok)
    i += s.len
  }
  return out
}

function parseTokens(toks: Tok[]): FormulaNode {
  let p = 0
  const peek = () => toks[p]
  const isOp = (x: Tok | undefined, ...v: string[]) => x?.t === 'op' && v.includes(x.v)
  const expect = (t: Tok['t'], msg: string) => { if (toks[p]?.t !== t) throw new Error(msg); p++ }
  const expr = (): FormulaNode => {
    const a = sum()
    const x = peek()
    if (x?.t === 'cmp') { p++; return { k: 'cmp', op: x.v, a, b: sum() } }
    return a
  }
  const sum = (): FormulaNode => {
    let a = term()
    while (isOp(peek(), '+', '-')) { const op = (toks[p++] as { v: Op }).v; a = { k: 'bin', op, a, b: term() } }
    return a
  }
  const term = (): FormulaNode => {
    let a = unary()
    while (isOp(peek(), '*', '/')) { const op = (toks[p++] as { v: Op }).v; a = { k: 'bin', op, a, b: unary() } }
    return a
  }
  const unary = (): FormulaNode => {
    if (isOp(peek(), '-')) { p++; return { k: 'neg', a: unary() } }
    if (isOp(peek(), '+')) { p++; return unary() }
    return atom()
  }
  const atom = (): FormulaNode => {
    const x = toks[p++]
    if (!x) throw new Error('The formula ends too early.')
    if (x.t === 'num') return { k: 'num', v: x.v }
    if (x.t === 'str') return { k: 'str', v: x.v }
    if (x.t === 'ref') return { k: 'ref', key: x.v }
    if (x.t === '(') {
      const e = expr()
      expect(')', 'A ( has no closing ).')
      return e
    }
    if (x.t === 'fn') {
      expect('(', `${x.v} needs ( after it.`)
      if (peek()?.t === ')') throw new Error(x.v === 'IFS' ? 'IFS needs a condition and its value: IFS(condition 1, value 1, condition 2, value 2, …, otherwise).' : x.v === 'IF' ? 'IF needs three parts: IF(condition, then, else).' : `${x.v}( ) needs at least one condition.`)
      const args: FormulaNode[] = [expr()]
      while (peek()?.t === ',') { p++; args.push(expr()) }
      expect(')', `${x.v}( has no closing ).`)
      if (x.v === 'IF' && args.length !== 3) throw new Error('IF needs three parts: IF(condition, then, else).')
      if (x.v === 'NOT' && args.length !== 1) throw new Error('NOT needs one condition: NOT(condition).')
      if (x.v === 'IFS' && args.length < 2) throw new Error('IFS needs a condition and its value: IFS(condition 1, value 1, condition 2, value 2, …, otherwise).')
      return { k: 'fn', name: x.v, args }
    }
    if (x.t === ')') throw new Error('A ) has no opening (.')
    if (x.t === ',') throw new Error('A comma outside IF( … ), AND( … ) or OR( … ).')
    throw new Error(`“${(x as { v: string }).v}” is missing a value next to it.`)
  }
  if (toks.length === 0) throw new Error('The formula is empty.')
  const node = expr()
  if (p < toks.length) {
    const x = toks[p]
    throw new Error(x.t === ')' ? 'A ) has no opening (.' : x.t === 'cmp' ? 'Only one comparison at a time: join them with AND( … ) or OR( … ).' : x.t === ',' ? 'A comma outside IF( … ), AND( … ) or OR( … ).' : 'Two values with nothing between them (+ - * / or a comparison).')
  }
  return node
}

const cache = new Map<string, FormulaNode | Error>()
/** The parsed stored formula (cached). Throws on a malformed one. */
export function parseStoredFormula(expr: string): FormulaNode {
  let n = cache.get(expr)
  if (!n) {
    try { n = parseTokens(tokenizeStored(expr.replace(/^\s*=(?!=)/, ''))) } catch (e) { n = e as Error }
    cache.set(expr, n)
  }
  if (n instanceof Error) throw n
  return n
}

/** Field keys a stored formula reads. */
export function formulaRefs(expr: string): string[] {
  return [...new Set([...expr.matchAll(/\{([^}]+)\}/g)].map((m) => m[1].trim()))]
}

const isBlank = (v: unknown) => v === undefined || v === null || v === '' || (typeof v === 'string' && v.trim() === '')

/**
 * Evaluates a stored formula; `get` reads a field's value. A number (rounded to `decimals`), a text (from IF) or blank:
 * blank while every reference is blank, or on ÷ 0. A bare comparison gives "Yes" / "No".
 */
export function evalFormula(expr: string, get: (key: string) => unknown, decimals = 2): number | string | undefined {
  let node: FormulaNode
  try { node = parseStoredFormula(expr) } catch { return undefined }
  const refs = formulaRefs(expr)
  if (refs.length > 0 && refs.every((k) => isBlank(get(k)))) return undefined
  const num = (v: unknown): number => {
    if (typeof v === 'boolean') return v ? 1 : 0
    if (isBlank(v)) return 0
    const x = Number(v)
    return Number.isFinite(x) ? x : NaN
  }
  const truthy = (v: unknown): boolean => (typeof v === 'boolean' ? v : typeof v === 'number' ? v !== 0 && !Number.isNaN(v) : !isBlank(v))
  const ev = (n: FormulaNode): unknown => {
    switch (n.k) {
      case 'num': return n.v
      case 'str': return n.v
      case 'ref': return get(n.key)
      case 'neg': return -num(ev(n.a))
      case 'bin': {
        const a = num(ev(n.a)), b = num(ev(n.b))
        return n.op === '+' ? a + b : n.op === '-' ? a - b : n.op === '*' ? a * b : b === 0 ? NaN : a / b
      }
      case 'cmp': {
        const l = ev(n.a), r = ev(n.b)
        const ln = typeof l === 'number' || (!isBlank(l) && Number.isFinite(Number(l))) || isBlank(l)
        const rn = typeof r === 'number' || (!isBlank(r) && Number.isFinite(Number(r))) || isBlank(r)
        // Numbers compare as numbers (blank = 0); text compares as text, case ignored.
        if (ln && rn) {
          const a = num(l), b = num(r)
          if (Number.isNaN(a) || Number.isNaN(b)) return NaN
          return n.op === '>' ? a > b : n.op === '<' ? a < b : n.op === '>=' ? a >= b : n.op === '<=' ? a <= b : n.op === '=' ? a === b : a !== b
        }
        const a = String(l ?? '').trim().toLowerCase(), b = String(r ?? '').trim().toLowerCase()
        return n.op === '=' ? a === b : n.op === '!=' ? a !== b : n.op === '>' ? a > b : n.op === '<' ? a < b : n.op === '>=' ? a >= b : a <= b
      }
      case 'fn': {
        if (n.name === 'IF') {
          const c = ev(n.args[0])
          if (typeof c === 'number' && Number.isNaN(c)) return NaN
          return ev(truthy(c) ? n.args[1] : n.args[2])
        }
        if (n.name === 'IFS') {
          // Pairs (condition, value), the first that holds wins; an odd last argument is the "otherwise" value.
          for (let i = 0; i + 1 < n.args.length; i += 2) {
            const c = ev(n.args[i])
            if (typeof c === 'number' && Number.isNaN(c)) return NaN
            if (truthy(c)) return ev(n.args[i + 1])
          }
          return n.args.length % 2 === 1 ? ev(n.args[n.args.length - 1]) : undefined
        }
        if (n.name === 'NOT') return !truthy(ev(n.args[0]))
        const vs = n.args.map((a) => truthy(ev(a)))
        return n.name === 'AND' ? vs.every(Boolean) : vs.some(Boolean)
      }
    }
  }
  const r = ev(node)
  if (typeof r === 'boolean') return r ? 'Yes' : 'No'
  if (typeof r === 'string') return isBlank(r) ? undefined : r
  if (r === undefined || r === null) return undefined
  const x = typeof r === 'number' ? r : Number(r)
  if (!Number.isFinite(x)) return typeof r === 'string' ? r : undefined
  const f = Math.pow(10, decimals)
  return Math.round(x * f) / f
}

/** The texts a formula can give (its "text" values), e.g. ["NG", "OK"] — the options of a calculated dropdown. */
export function formulaTexts(expr: string): string[] {
  let node: FormulaNode
  try { node = parseStoredFormula(expr) } catch { return [] }
  const out: string[] = []
  const walk = (n: FormulaNode, result: boolean): void => {
    if (n.k === 'str') { if (result && !out.includes(n.v)) out.push(n.v); return }
    if (n.k === 'fn' && n.name === 'IF') { walk(n.args[0], false); walk(n.args[1], result); walk(n.args[2], result); return }
    if (n.k === 'fn' && n.name === 'IFS') { n.args.forEach((a, i) => walk(a, result && (i % 2 === 1 || (i === n.args.length - 1 && n.args.length % 2 === 1)))); return }
    if (n.k === 'fn') { n.args.forEach((a) => walk(a, false)); return }
    if (n.k === 'bin' || n.k === 'cmp') { walk(n.a, false); walk(n.b, false); return }
    if (n.k === 'neg') walk(n.a, false)
  }
  walk(node, true)
  return out
}

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()

/**
 * The typed form (names) → the stored form ({key}). Names are matched to the fields' labels (or keys), case and extra
 * spaces ignored. Returns the stored formula or an error to show.
 */
export function compileFormula(typed: string, fields: FormulaField[]): { expr?: string; error?: string } {
  const src = typed.replace(/^\s*=(?!=)/, '')
  const byName = new Map<string, string>()
  for (const f of fields) { byName.set(norm(f.key), f.key); if (f.label.trim()) byName.set(norm(f.label), f.key) }
  const parts: string[] = []
  const unknown: string[] = []
  const ref = (name: string) => {
    const key = byName.get(norm(name))
    if (!key) unknown.push(name.trim())
    parts.push(`{${key ?? name.trim()}}`)
  }
  const show = (t: Tok): string => (t.t === 'num' ? String(t.v) : t.t === 'str' ? `"${t.v}"` : t.t === 'fn' ? t.v : t.t === 'op' || t.t === 'cmp' ? t.v : t.t)
  let i = 0
  try {
    while (i < src.length) {
      if (/\s/.test(src[i])) { i++; continue }
      if (src[i] === '[') {
        const j = src.indexOf(']', i)
        if (j < 0) return { error: 'A [ has no closing ].' }
        ref(src.slice(i + 1, j))
        i = j + 1
        continue
      }
      // A function name only when no field has that name (a field called "OR" would be ambiguous: use [OR]).
      const s = fnAt(src, i) ?? symbolAt(src, i)
      if (s) { parts.push(show(s.tok)); i += s.len; continue }
      // A bare name: up to the next operator, comparison, bracket or comma.
      let j = i
      while (j < src.length && !STOP.includes(src[j])) j++
      ref(src.slice(i, j))
      i = j
    }
  } catch (e) { return { error: (e as Error).message } }
  if (unknown.length) return { error: `No field named ${unknown.map((u) => `“${u}”`).join(', ')}. Put names that hold + - * / < > = , or brackets in [ ].` }
  const expr = parts.join(' ').replace(/\( /g, '(').replace(/ \)/g, ')').replace(/ ,/g, ',').replace(/(IFS|IF|AND|OR|NOT) \(/g, '$1(')
  try { parseStoredFormula(expr) } catch (e) { return { error: (e as Error).message } }
  return { expr }
}

/** The stored form shown with the fields' names, e.g. "IF([Field A] + [Field B] > [Field C], "NG", "OK")". */
export function displayFormula(expr: string, fields: FormulaField[]): string {
  return expr.replace(/\{([^}]+)\}/g, (_, k: string) => `[${fields.find((f) => f.key === k.trim())?.label || k.trim()}]`)
}

/** One condition of a case (Builder): a field (or a formula when `formula`), a comparison and a value. */
export type CaseCond = { left: string; formula: boolean; op: string; right: string }
export type CaseRow = { conds: CaseCond[]; value: string }

/** A value as the formula needs it: a number or [Field] as typed; any other text in quotes. */
export function caseValue(v: string): string {
  const t = v.trim()
  if (t === '') return '""'
  if (Number.isFinite(Number(t)) || /^\[[^\]]+\]$/.test(t) || /^".*"$/.test(t)) return t
  return `"${t.replace(/"/g, '')}"`
}
/** The IFS formula for the cases ("" when no case is complete). */
export function casesFormula(cases: CaseRow[], otherwise: string): string {
  const side = (c: CaseCond) => (c.formula ? c.left.trim() : `[${c.left}]`)
  const done = cases.filter((k) => k.value.trim() !== '' && k.conds.some((c) => c.left.trim() !== ''))
  if (!done.length) return ''
  const cond = (k: CaseRow) => {
    const parts = k.conds.filter((c) => c.left.trim() !== '').map((c) => `${side(c)} ${c.op} ${caseValue(c.right)}`)
    return parts.length === 1 ? parts[0] : `AND(${parts.join(', ')})`
  }
  const args = done.flatMap((k) => [cond(k), caseValue(k.value)])
  if (otherwise.trim() !== '') args.push(caseValue(otherwise))
  return `= IFS(${args.join(', ')})`
}
