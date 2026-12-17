#!/usr/bin/env node
/**
 * Copies MSIL's dashboard prototypes (github.com/adityakaushalibm/MSIL-QA-EPMP-Activity-Dashboard) into
 * public/client-dashboards and adds the tracker's hook to each page:
 *   - epmp-embed.css / epmp-embed.js (loaded first): inside the tracker their own side menu and top bar are hidden,
 *     and a page can take its parts from the tracker (window.EPMP_REAL, see src/features/dashboard/realData.ts).
 * Their files are otherwise unchanged, so a newer version is brought in by running this again:
 *   node scripts/sync-client-dashboards.mjs <path to their checkout>
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const src = resolve(process.argv[2] ?? '../msil-qa-epmp-activity-dashboard')
const out = resolve('public/client-dashboards')
if (!existsSync(join(src, 'new-product-development-trials.html'))) {
  console.error(`Not their checkout: ${src}`)
  process.exit(1)
}
// Keep our own hook files; replace everything else.
const keep = new Set(['epmp-embed.js', 'epmp-embed.css'])
mkdirSync(out, { recursive: true })
for (const f of readdirSync(out)) if (!keep.has(f)) rmSync(join(out, f), { recursive: true, force: true })

const HOOK = '<link rel="stylesheet" href="./epmp-embed.css"><script src="./epmp-embed.js"></script>'
let n = 0
for (const f of readdirSync(src)) {
  if (f.endsWith('.html')) {
    let html = readFileSync(join(src, f), 'utf8')
    html = html.replace(/<head([^>]*)>/i, (m) => `${m}\n${HOOK}`)
    // The page's parts: built by the page (sample data), then — where the tracker has this activity configured —
    // replaced by the tracker's own parts just before the page first draws (EPMP_REAL in epmp-embed.js).
    const before = html
    html = html.replace(/^boot\(\);$/m, 'if(window.EPMP_REAL)try{window.EPMP_REAL(PARTS,{MODELS,DEPTS,DLIST,TODAY:typeof TODAY!=="undefined"?TODAY:0,PAGE:typeof PAGE!=="undefined"?PAGE:null})}catch(e){console.warn("EPMP real data:",e)}\nboot();')
    if (html === before) console.warn(`no boot() hook in ${f}`)
    writeFileSync(join(out, f), html)
    n++
  }
}
if (existsSync(join(src, 'model-images'))) cpSync(join(src, 'model-images'), join(out, 'model-images'), { recursive: true })
console.log(`${n} dashboards copied to ${out}`)
