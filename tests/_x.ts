import { SEED_ACTIVITIES } from '../src/mock'
for (const [id, keys] of [['mpp-5', ['ng_observations']], ['pp-11', ['ng_rows']], ['pp-9', ['non_ot_rows']], ['mpp-1', ['non_otop_reasons']], ['sop-15d', ['vendor_ppvt']]] as const) {
  const a = SEED_ACTIVITIES.find((x) => x.id === id)!
  for (const k of keys) {
    const f = a.fields.find((x) => x.key === k)!
    console.log('==', id, k, 'rowNoun:', f.rowNoun, 'groupTitles:', JSON.stringify(f.groupTitles))
    for (const c of f.columns ?? []) if (c.type === 'dropdown' && (c.enteredBy === 'System' || c.calc)) console.log('   STATUS', c.key, c.label, JSON.stringify(c.options))
    console.log('   decisions:', JSON.stringify(f.rowReview?.stages?.map((s: any) => [s.role, s.decisionColumn, s.acceptValue, s.rejectValue])))
  }
}
