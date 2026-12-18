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

const PATCHES = [
  // Model pictures: cycled by the model's place in the list (their sample names end in a number, the tracker's need not).
  ['const IMG=m=>({src:`model-images/side-${(parseInt(m.replace(/\\D/g,""))-1)%3+1}.webp`});',
    'const IMG=m=>({src:`model-images/side-${Math.max(0,MODELS.indexOf(m))%3+1}.webp`});'],
  // Tier 2: a part without a Tier-2 supplier yet has no vendor to count.
  ['const vendorsOf=r=>[...new Set(r.map(p=>p.t2))].map(c=>T2BY[c]);', 'const vendorsOf=r=>[...new Set(r.map(p=>p.t2))].map(c=>T2BY[c]).filter(Boolean);']
]
const HOOK = '<link rel="stylesheet" href="./epmp-embed.css"><script src="./epmp-embed.js"></script>'
let n = 0
for (const f of readdirSync(src)) {
  if (f.endsWith('.html')) {
    let html = readFileSync(join(src, f), 'utf8')
    html = html.replace(/<head([^>]*)>/i, (m) => `${m}\n${HOOK}`)
    // The page's parts: built by the page (sample data), then — where the tracker has this activity configured —
    // replaced by the tracker's own parts just before the page first draws (EPMP_REAL in epmp-embed.js).
    // Two points: 'base' right after the page builds its shared part list (part, model, department, PIC, vendor…) —
    // before anything is worked out from it — and 'page' just before it first draws, after the page has filled its own
    // fields (e.g. inspection results), which the tracker's then replace. The getter reads the page's own lists.
    const hook = (stage) => `if(window.EPMP_REAL)try{window.EPMP_REAL("${stage}",PARTS,function(n){try{return eval(n)}catch(e){return undefined}})}catch(e){console.warn("EPMP real data:",e)}`
    const before = html
    html = html.replace('p.pcat=PCATS[h%5];p.ptime=PTIMES[Math.floor(h/5)%3]});', (m) => `${m}\n${hook('base')}`)
    if (html === before) console.warn(`no base hook in ${f}`)
    const mid = html
    html = html.replace(/^boot\(\);$/m, `${hook('page')}\nboot();`)
    if (html === mid) console.warn(`no boot() hook in ${f}`)
    // Small fixes so the pages also work with the tracker's parts (their model names, parts without a Tier-2 supplier).
    for (const [from, to] of PATCHES) if (html.includes(from)) html = html.split(from).join(to)
    // Sample lists keyed by their sample models (fuel types, variants — not in the tracker): a model of the tracker's
    // takes a sample model's list, in order, so the page works with the tracker's models (their filters stay inert).
    html = html.replace(/^const (FUELS|MVAR)=\{.*\};$/gm, (m, name) => `${m}\nMODELS.forEach((m,i)=>{if(!${name}[m])${name}[m]=Object.values(${name})[i%Object.keys(${name}).length]});`)
    writeFileSync(join(out, f), html)
    n++
  }
}
if (existsSync(join(src, 'model-images'))) cpSync(join(src, 'model-images'), join(out, 'model-images'), { recursive: true })
console.log(`${n} dashboards copied to ${out}`)
