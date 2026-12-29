/**
 * Dashboard formulas (Dashboard Builder → data feeds): how a dashboard page's value for one part is worked out from the
 * tracker — written like a spreadsheet formula, stored as text, no code.
 *
 *   References  {field_key}      a field of the page's activity for this part (a table gives its rows)
 *               {$name}          a value of the page already worked out for this part (in order; "a.b" = a's b;
 *                                {$_name}: a step of the working)
 *               {#fact}          about this part's activity: #notApplicable, #entry, #sent, #status, #plannedStart,
 *                                #plannedEnd, #mrd (days to the trial's MRD), #index, #part (the page's part), #partNo,
 *                                #partName, #model, #section, #pic, #vendorCode, #vendorName, #trial
 *               {.} / {.col}     inside a list function: the item / its column
 *   Values      12  0.5  "text"  TRUE  FALSE  NULL
 *   Operators   + - * /   & (join text)   = != > < >= <= (one comparison at a time; = is "exactly the same")
 *   Functions   IF IFS AND OR NOT COALESCE EITHER ISBLANK FILLED ISNUMBER ISLIST NUM TEXT DAYS MATCHES MAP MAX MIN ROUND PAD
 *               ROWS LIST SPLIT LEN COUNT SUM FILTER EACH FIRST LAST SORTBY INDEXOF REPEAT JOIN GET OBJ
 *               PAGE PAGEKEY REGISTER APPEND CLEAR INSERTAT SETKEY SETON OTHER
 *
 * Values keep their type (a date is text, a count a number, yes / no TRUE / FALSE); a missing value is NULL. Functions
 * that change the page's own lists (REGISTER, APPEND, CLEAR, INSERTAT, SETKEY) are for the page's set-up and its
 * shared lists (e.g. every NG observation of the page).
 */

type Tok =
  | { t: 'num'; v: number } | { t: 'str'; v: string } | { t: 'ref'; v: string } | { t: 'id'; v: string }
  | { t: 'op'; v: '+' | '-' | '*' | '/' | '&' } | { t: 'cmp'; v: '=' | '!=' | '>' | '<' | '>=' | '<=' }
  | { t: '(' } | { t: ')' } | { t: ',' }
export type DashNode =
  | { k: 'lit'; v: unknown } | { k: 'ref'; v: string } | { k: 'neg'; a: DashNode }
  | { k: 'bin'; op: '+' | '-' | '*' | '/' | '&'; a: DashNode; b: DashNode }
  | { k: 'cmp'; op: '=' | '!=' | '>' | '<' | '>=' | '<='; a: DashNode; b: DashNode }
  | { k: 'fn'; name: string; args: DashNode[] }

function tokenize(src: string): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    if (/\s/.test(ch)) { i++; continue }
    if (ch === '{') {
      const j = src.indexOf('}', i)
      if (j < 0) throw new Error('A { has no closing }.')
      out.push({ t: 'ref', v: src.slice(i + 1, j).trim() }); i = j + 1; continue
    }
    if (ch === '"') {
      // "" inside a text is one ".
      let j = i + 1, s = ''
      for (;;) {
        if (j >= src.length) throw new Error('A " has no closing ".')
        if (src[j] === '"') { if (src[j + 1] === '"') { s += '"'; j += 2; continue } break }
        s += src[j++]
      }
      out.push({ t: 'str', v: s }); i = j + 1; continue
    }
    const two = src.slice(i, i + 2)
    if (two === '>=' || two === '<=' || two === '!=') { out.push({ t: 'cmp', v: two }); i += 2; continue }
    if (two === '<>') { out.push({ t: 'cmp', v: '!=' }); i += 2; continue }
    if (ch === '>' || ch === '<' || ch === '=') { out.push({ t: 'cmp', v: ch }); i++; continue }
    if ('+-*/&'.includes(ch)) { out.push({ t: 'op', v: ch as '+' }); i++; continue }
    if (ch === '(' || ch === ')' || ch === ',') { out.push({ t: ch } as Tok); i++; continue }
    const n = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i))
    if (n) { out.push({ t: 'num', v: Number(n[1]) }); i += n[1].length; continue }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))
    if (id) { out.push({ t: 'id', v: id[0].toUpperCase() }); i += id[0].length; continue }
    throw new Error(`Unexpected “${ch}”.`)
  }
  return out
}

function parse(toks: Tok[]): DashNode {
  let p = 0
  const peek = () => toks[p]
  const isOp = (x: Tok | undefined, ...v: string[]) => x?.t === 'op' && v.includes(x.v)
  const expr = (): DashNode => {
    const a = concat()
    const x = peek()
    if (x?.t === 'cmp') { p++; return { k: 'cmp', op: x.v, a, b: concat() } }
    return a
  }
  const concat = (): DashNode => {
    let a = sum()
    while (isOp(peek(), '&')) { p++; a = { k: 'bin', op: '&', a, b: sum() } }
    return a
  }
  const sum = (): DashNode => {
    let a = term()
    while (isOp(peek(), '+', '-')) { const op = (toks[p++] as { v: '+' }).v; a = { k: 'bin', op, a, b: term() } }
    return a
  }
  const term = (): DashNode => {
    let a = unary()
    while (isOp(peek(), '*', '/')) { const op = (toks[p++] as { v: '*' }).v; a = { k: 'bin', op, a, b: unary() } }
    return a
  }
  const unary = (): DashNode => {
    if (isOp(peek(), '-')) { p++; return { k: 'neg', a: unary() } }
    if (isOp(peek(), '+')) { p++; return unary() }
    return atom()
  }
  const atom = (): DashNode => {
    const x = toks[p++]
    if (!x) throw new Error('The formula ends too early.')
    if (x.t === 'num') return { k: 'lit', v: x.v }
    if (x.t === 'str') return { k: 'lit', v: x.v }
    if (x.t === 'ref') return { k: 'ref', v: x.v }
    if (x.t === '(') { const e = expr(); if (toks[p++]?.t !== ')') throw new Error('A ( has no closing ).'); return e }
    if (x.t === 'id') {
      if (peek()?.t !== '(') {
        if (x.v === 'TRUE') return { k: 'lit', v: true }
        if (x.v === 'FALSE') return { k: 'lit', v: false }
        if (x.v === 'NULL') return { k: 'lit', v: null }
        throw new Error(`“${x.v}” is not a value: names of fields go in { }.`)
      }
      p++
      if (!FUNCTIONS.has(x.v)) throw new Error(`There is no function ${x.v}.`)
      const args: DashNode[] = []
      if (peek()?.t !== ')') { args.push(expr()); while (peek()?.t === ',') { p++; args.push(expr()) } }
      if (toks[p++]?.t !== ')') throw new Error(`${x.v}( has no closing ).`)
      return { k: 'fn', name: x.v, args }
    }
    throw new Error(x.t === ')' ? 'A ) has no opening (.' : x.t === ',' ? 'A comma outside a function.' : 'A value is missing.')
  }
  if (!toks.length) throw new Error('The formula is empty.')
  const node = expr()
  if (p < toks.length) throw new Error(toks[p].t === 'cmp' ? 'Only one comparison at a time: join them with AND( … ) or OR( … ).' : 'Two values with nothing between them.')
  return node
}

const cache = new Map<string, DashNode | Error>()
/** The parsed formula (cached); throws with a message to show when it is not valid. */
export function parseDashFormula(src: string): DashNode {
  let n = cache.get(src)
  if (!n) { try { n = parse(tokenize(src.replace(/^\s*=(?!=)/, ''))) } catch (e) { n = e as Error } ; cache.set(src, n) }
  if (n instanceof Error) throw n
  return n
}
/** The problem with a formula, or '' when it can be worked out. */
export function dashFormulaError(src: string): string {
  try { parseDashFormula(src); return '' } catch (e) { return (e as Error).message }
}

/** What a formula can read while it is worked out. */
export interface DashScope {
  /** {key}: the activity's values for this part. */
  values: Record<string, any>
  /** {$name}: the page's part (the values worked out so far). */
  part: Record<string, any>
  /** {#fact} */
  facts: Record<string, unknown>
  /** A list or setting of the page itself (PAGE("NAME")). */
  page: (name: string) => any
  /** A field of another activity for the same part (OTHER("activity", "field")). */
  other?: (activityId: string, field: string) => unknown
  /** When a field was last set to a value (SETON("field", "value")): its change history, else the last save. */
  setOn?: (field: string, value: string) => string | undefined
  /** Days from today of a date (DAYS). */
  days: (iso: string) => number | null
  /** {.}: the item of a list function. */
  item?: unknown
  /** {$_name}: a step of the working, not given to the page. */
  locals?: Record<string, unknown>
}

const blank = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(Number(v)) && v !== '' && v !== null && v !== undefined ? Number(v) : 0)
const nil = (v: unknown) => (v === undefined ? null : v)
const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const path = (o: any, keys: string[]) => keys.reduce((x, k) => (x === null || x === undefined ? undefined : x[k]), o)
/** The page's word for a tracker word: its key in one of the page's lists ([key, label, …]), case, spaces and punctuation ignored. */
const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '')
function pageKey(list: unknown, text: unknown, label = 1): string | null {
  const t = norm(text)
  if (!t || !Array.isArray(list)) return null
  const hit = list.find((x) => Array.isArray(x) && norm(x[label]) === t) ?? list.find((x) => Array.isArray(x) && (norm(x[label]).startsWith(t) || t.startsWith(norm(x[label]))))
  return hit ? String(hit[0]) : null
}

const FUNCTIONS = new Set(['IF', 'IFS', 'AND', 'OR', 'NOT', 'COALESCE', 'EITHER', 'ISBLANK', 'FILLED', 'ISNUMBER', 'ISLIST', 'NUM', 'TEXT', 'DAYS', 'MATCHES', 'MAP',
  'MAX', 'MIN', 'ROUND', 'PAD', 'ROWS', 'LIST', 'SPLIT', 'LEN', 'COUNT', 'SUM', 'FILTER', 'EACH', 'FIRST', 'LAST', 'SORTBY', 'INDEXOF', 'REPEAT',
  'JOIN', 'GET', 'OBJ', 'PAGE', 'PAGEKEY', 'REGISTER', 'APPEND', 'CLEAR', 'INSERTAT', 'SETKEY', 'SETON', 'OTHER'])
/** Every function name, for the Builder's help. */
export const DASH_FUNCTIONS = [...FUNCTIONS]

/** Works a formula out for one part. Throws only on a malformed formula (see dashFormulaError). */
export function evalDashFormula(src: string, scope: DashScope): unknown {
  return ev(parseDashFormula(src), scope)
}

function ev(n: DashNode, s: DashScope): unknown {
  switch (n.k) {
    case 'lit': return n.v
    case 'ref': {
      const r = n.v
      if (r === '.') return nil(s.item)
      if (r.startsWith('.')) return nil(path(s.item, r.slice(1).split('.')))
      if (r.startsWith('$_')) return nil(path(s.locals, r.slice(1).split('.')))
      if (r.startsWith('$')) return nil(path(s.part, r.slice(1).split('.')))
      if (r.startsWith('#')) return nil(s.facts[r.slice(1)])
      return nil(s.values[r])
    }
    case 'neg': return -(ev(n.a, s) as number)
    case 'bin': {
      const a = ev(n.a, s), b = ev(n.b, s)
      if (n.op === '&') return `${a ?? ''}${b ?? ''}`
      const x = a as number, y = b as number
      return n.op === '+' ? x + y : n.op === '-' ? x - y : n.op === '*' ? x * y : x / y
    }
    case 'cmp': {
      const a = ev(n.a, s) as any, b = ev(n.b, s) as any
      return n.op === '=' ? a === b : n.op === '!=' ? a !== b : n.op === '>' ? a > b : n.op === '<' ? a < b : n.op === '>=' ? a >= b : a <= b
    }
    case 'fn': return call(n.name, n.args, s)
  }
}

function call(name: string, args: DashNode[], s: DashScope): unknown {
  const v = (i: number) => (args[i] ? ev(args[i], s) : null)
  const each = (list: unknown[], i: number) => list.map((item) => ev(args[i], { ...s, item }))
  const holds = (item: unknown, i: number) => !args[i] || !!ev(args[i], { ...s, item })
  switch (name) {
    case 'IF': return ev(args[v(0) ? 1 : 2] ?? { k: 'lit', v: null }, s)
    case 'IFS': {
      for (let i = 0; i + 1 < args.length; i += 2) if (ev(args[i], s)) return ev(args[i + 1], s)
      return args.length % 2 === 1 ? v(args.length - 1) : null
    }
    case 'AND': return args.every((a) => !!ev(a, s))
    case 'OR': return args.some((a) => !!ev(a, s))
    case 'NOT': return !v(0)
    // COALESCE: the first that is given (not NULL); EITHER: the first that counts as yes, else the last.
    case 'COALESCE': { for (const a of args) { const x = ev(a, s); if (x !== null && x !== undefined) return x } return null }
    case 'EITHER': { let x: unknown = null; for (const a of args) { x = ev(a, s); if (x) return x } return x }
    case 'ISBLANK': return blank(v(0))
    case 'FILLED': return !blank(v(0))
    case 'ISNUMBER': return typeof v(0) === 'number'
    case 'ISLIST': return Array.isArray(v(0))
    case 'NUM': return num(v(0))
    case 'TEXT': return String(v(0) ?? '')
    case 'DAYS': { const d = v(0); return typeof d === 'string' && d ? s.days(d) : null }
    case 'MATCHES': return new RegExp(String(v(1) ?? ''), String(v(2) ?? '')).test(String(v(0) ?? ''))
    case 'MAP': {
      // MAP(value, from 1, to 1, from 2, to 2, …, otherwise): the value's word in another list.
      const x = v(0)
      for (let i = 1; i + 1 < args.length; i += 2) if (ev(args[i], s) === x) return ev(args[i + 1], s)
      return args.length % 2 === 0 ? v(args.length - 1) : null
    }
    case 'MAX': case 'MIN': {
      const xs = args.flatMap((a) => { const x = ev(a, s); return Array.isArray(x) ? x : [x] }) as number[]
      return name === 'MAX' ? Math.max(...xs) : Math.min(...xs)
    }
    case 'ROUND': { const d = num(v(1)); const f = Math.pow(10, d); return Math.round((v(0) as number) * f) / f }
    case 'PAD': return String(v(0) ?? '').padStart(num(v(1)), String(args[2] ? v(2) : '0'))
    // ROWS: the rows of a table (only real rows); LIST: a list of the values given; SPLIT: a text cut at a separator.
    case 'ROWS': return asList(v(0)).filter((r) => r && typeof r === 'object')
    case 'LIST': return args.map((a) => ev(a, s))
    case 'SPLIT': return String(v(0) ?? '').split(String(v(1) ?? ','))
    case 'LEN': { const x = v(0); return Array.isArray(x) ? x.length : typeof x === 'string' ? x.length : 0 }
    // List functions: the second (and third) argument is worked out for each item, {.} being the item.
    case 'COUNT': return asList(v(0)).filter((x) => holds(x, 1)).length
    case 'SUM': { const l = asList(v(0)); return args[1] ? (each(l, 1) as number[]).reduce((a, x) => a + x, 0) : (l as number[]).reduce((a, x) => a + x, 0) }
    case 'FILTER': return asList(v(0)).filter((x) => holds(x, 1))
    case 'EACH': return each(asList(v(0)), 1)
    case 'FIRST': return nil(asList(v(0)).find((x) => holds(x, 1)))
    case 'LAST': return nil(asList(v(0)).filter((x) => holds(x, 1)).at(-1))
    case 'SORTBY': { const l = asList(v(0)); const keys = each(l, 1) as number[]; return l.map((x, i) => [x, keys[i]] as const).sort((a, b) => a[1] - b[1]).map(([x]) => x) }
    case 'INDEXOF': return asList(v(0)).indexOf(v(1))
    // REPEAT(n, item): n items (a part number counts as one more, as "for each up to n").
    case 'REPEAT': { const x = num(v(0)); const n = x > 0 ? Math.ceil(x) : 0; return Array.from({ length: n }, (_, i) => ev(args[1], { ...s, item: i })) }
    case 'JOIN': return args.flatMap((a) => asList(ev(a, s)))
    case 'GET': { const o = v(0) as any; const k = v(1) as any; return o === null || o === undefined ? null : nil(o[k]) }
    case 'OBJ': { const o: Record<string, unknown> = {}; for (let i = 0; i + 1 < args.length; i += 2) o[String(ev(args[i], s))] = ev(args[i + 1], s); return o }
    // The page's own lists and settings.
    case 'PAGE': return nil(s.page(String(v(0))))
    case 'PAGEKEY': return pageKey(s.page(String(v(0))), v(1), args[2] ? num(v(2)) : 1)
    case 'REGISTER': {
      // REGISTER(list, index, key, new item): the item kept under the key in the page's index — or the new item, added.
      const list = s.page(String(v(0))), index = s.page(String(v(1))), key = String(v(2))
      if (!Array.isArray(list) || !index || typeof index !== 'object') return null
      let item = index[key]
      if (!item) { item = ev(args[3], s); list.push(item); index[key] = item }
      return item
    }
    case 'APPEND': { const list = s.page(String(v(0))); const item = v(1); if (Array.isArray(list)) list.push(item); return item }
    case 'CLEAR': {
      const o = s.page(String(v(0)))
      if (Array.isArray(o)) o.length = 0
      else if (o && typeof o === 'object') for (const k of Object.keys(o)) delete o[k]
      return null
    }
    case 'INSERTAT': {
      // INSERTAT(list, place, item): at a place counted from the start, or from the end when below 0 (−1 = before the last).
      const list = s.page(String(v(0)))
      if (Array.isArray(list)) { const at = num(v(1)); list.splice(at < 0 ? list.length + at : at, 0, v(2)) }
      return null
    }
    case 'SETKEY': { const o = s.page(String(v(0))); if (o && typeof o === 'object') o[String(v(1))] = v(2); return null }
    case 'SETON': return nil(s.setOn?.(String(v(0)), String(v(1))))
    case 'OTHER': return nil(s.other?.(String(v(0)), String(v(1))))
  }
  throw new Error(`There is no function ${name}.`)
}
