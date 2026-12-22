#!/usr/bin/env node
/**
 * MSIL's comparator sample numbers (public/client-dashboards/model-comparator.html, CMP_KPI) → src/mock/comparatorSample.json:
 * { page: { tabs: { key: label }, models: { "Model 1": { tabKey: { label: "value" } } } } }. The Dashboard maker shows
 * them for activities the tracker does not have yet. Run again after scripts/sync-client-dashboards.mjs.
 */
import { readFileSync, writeFileSync } from 'node:fs'
const s = readFileSync('public/client-dashboards/model-comparator.html', 'utf8')
const at = s.indexOf('const CMP_KPI=') + 'const CMP_KPI='.length
// The object literal ends where the next statement starts: find its matching brace.
let depth = 0, end = at, inStr = false
for (let i = at; i < s.length; i++) {
  const c = s[i]
  if (inStr) { if (c === '\\') i++; else if (c === '"') inStr = false; continue }
  if (c === '"') inStr = true
  else if (c === '{') depth++
  else if (c === '}') { depth--; if (!depth) { end = i + 1; break } }
}
const kpi = JSON.parse(s.slice(at, end))
const out = {}
for (const [page, v] of Object.entries(kpi)) {
  out[page] = {
    tabs: Object.fromEntries((v.tabs ?? []).map((t) => [t.k, t.l])),
    models: Object.fromEntries(Object.entries(v.models).map(([m, tabs]) => [m, Object.fromEntries(Object.entries(tabs).map(([k, tiles]) => [k, Object.fromEntries(tiles.map((x) => [x.l, x.v]))]))])),
  }
}
writeFileSync('src/mock/comparatorSample.json', JSON.stringify(out))
console.log(Object.keys(out).length, 'pages')
