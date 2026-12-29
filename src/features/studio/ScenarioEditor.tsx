/**
 * Test scenarios: sample answers (also table rows), the MRD and today, and what the activity must give (values,
 * fields shown / hidden / required, a deviation needed or not). Runs each with the engine's own scenario runner
 * (engine/rules runScenario), as the Builder's Logic tester and the test suite do. Saved on the activity (testScenarios).
 */
import { useState } from 'react'
import type { ActivityDefinition, TestScenario } from '../../domain'
import { Button, Icon } from '../../components'
import { runScenario } from '../../engine/rules'
import { inputCls, selectCls } from './styles'
import { KeptNote, Pill, RoleChips } from './ui'
import { names } from './words'
import { shownValue, typedValue } from './typedValues'

const shown = shownValue
const without = <T extends Record<string, unknown>>(o: T, k: string): T => { const x = { ...o }; delete x[k]; return x }

function ValueInput({ value, onChange, label }: { value: unknown; onChange: (v: unknown) => void; label: string }) {
  return <input className={`${inputCls} h-7`} value={shown(value)} aria-label={label} placeholder="value" onChange={(e) => onChange(typedValue(e.target.value))} />
}

function KeyValues({ value, onChange, keys, addLabel }: { def?: ActivityDefinition; value: Record<string, unknown>; onChange: (v: Record<string, unknown>) => void; keys: { v: string; l: string }[]; addLabel: string }) {
  const free = keys.filter((k) => !(k.v in value))
  return (
    <div className="space-y-1">
      {Object.entries(value).map(([k, v]) => (
        <div key={k} className="flex items-center gap-1 text-[11.5px]">
          <span className="w-1/2 truncate" title={k}>{keys.find((x) => x.v === k)?.l ?? k}</span>
          <ValueInput value={v} label={k} onChange={(nv) => onChange(nv === undefined ? without(value, k) : { ...value, [k]: nv })} />
          <button type="button" onClick={() => onChange(without(value, k))} className="text-[#98a2b3] hover:text-[#b42318]" aria-label={`Remove ${k}`}><Icon name="close" size={12} /></button>
        </div>
      ))}
      {free.length > 0 && <select className={`${selectCls} h-7`} value="" aria-label={addLabel} onChange={(e) => e.target.value && onChange({ ...value, [e.target.value]: '' })}><option value="">{addLabel}</option>{free.map((k) => <option key={k.v} value={k.v}>{k.l}</option>)}</select>}
    </div>
  )
}

function Rows({ def, table, rows, onChange }: { def: ActivityDefinition; table: string; rows: Record<string, unknown>[]; onChange: (r: Record<string, unknown>[] | undefined) => void }) {
  const n = names(def)
  const cols = def.fields.find((f) => f.key === table)?.columns ?? []
  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-white p-1.5">
      <div className="mb-1 flex items-center text-[11.5px] font-semibold"><span className="flex-1">{n.field(table)}</span>
        <button type="button" onClick={() => onChange(undefined)} className="text-[#98a2b3] hover:text-[#b42318]" aria-label="Remove table answers"><Icon name="close" size={12} /></button></div>
      {rows.map((r, i) => (
        <div key={i} className="mb-1 rounded border border-[var(--color-border)] p-1">
          <div className="mb-0.5 flex text-[10.5px] text-[var(--color-muted)]"><span className="flex-1">Row {i + 1}</span><button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="Remove row"><Icon name="close" size={11} /></button></div>
          <KeyValues def={def} value={r} keys={cols.map((c) => ({ v: c.key, l: n.column(table, c.key) }))} addLabel="+ A cell…" onChange={(x) => onChange(rows.map((y, j) => (j === i ? x : y)))} />
        </div>
      ))}
      <button type="button" className="text-[11px] font-semibold text-[var(--color-accent)]" onClick={() => onChange([...rows, {}])}>+ A row</button>
    </div>
  )
}

function ScenarioForm({ def, sc, onChange }: { def: ActivityDefinition; sc: TestScenario; onChange: (s: TestScenario) => void }) {
  const n = names(def)
  const plain = def.fields.filter((f) => f.type !== 'table')
  const tables = def.fields.filter((f) => f.type === 'table')
  const fieldKeys = plain.map((f) => ({ v: f.key, l: n.field(f.key) }))
  const valueKeys = [...fieldKeys, ...tables.flatMap((t) => (t.columns ?? []).map((c) => ({ v: `${t.key}.${c.key}`, l: `${n.field(t.key)} → ${n.column(t.key, c.key)} (latest row)` })))]
  const inputPlain = Object.fromEntries(Object.entries(sc.input).filter(([k]) => !tables.some((t) => t.key === k)))
  const e = sc.expect
  const setExpect = (p: Partial<TestScenario['expect']>) => {
    const x = { ...e, ...p } as Record<string, unknown>
    for (const k of Object.keys(p)) { const v = x[k]; if (v === undefined || (Array.isArray(v) && !v.length) || (v && typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)) delete x[k] }
    onChange({ ...sc, expect: x as TestScenario['expect'] })
  }
  const allKeys = def.fields.map((f) => f.key)
  return (
    <div className="space-y-2.5">
      <input className={inputCls} value={sc.name} aria-label="Scenario name" onChange={(ev) => onChange({ ...sc, name: ev.target.value })} />
      <div className="grid grid-cols-2 gap-2 text-[11.5px]">
        <label>MRD<input type="date" className={inputCls} value={sc.mrd ?? ''} onChange={(ev) => { const s: TestScenario = { ...sc, mrd: ev.target.value }; if (!ev.target.value) delete s.mrd; onChange(s) }} /></label>
        <label>Today<input type="date" className={inputCls} value={sc.today ?? ''} onChange={(ev) => { const s: TestScenario = { ...sc, today: ev.target.value }; if (!ev.target.value) delete s.today; onChange(s) }} /></label>
      </div>
      <div>
        <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">Answers</div>
        <KeyValues def={def} value={inputPlain} keys={fieldKeys} addLabel="+ An answer…" onChange={(v) => onChange({ ...sc, input: { ...Object.fromEntries(Object.entries(sc.input).filter(([k]) => tables.some((t) => t.key === k))), ...v } })} />
        <div className="mt-1 space-y-1">
          {tables.filter((t) => Array.isArray(sc.input[t.key])).map((t) => (
            <Rows key={t.key} def={def} table={t.key} rows={sc.input[t.key] as Record<string, unknown>[]} onChange={(r) => onChange({ ...sc, input: r === undefined ? without(sc.input, t.key) : { ...sc.input, [t.key]: r } })} />
          ))}
          {tables.some((t) => !Array.isArray(sc.input[t.key])) && (
            <select className={`${selectCls} h-7`} value="" aria-label="Add rows of a table" onChange={(ev) => ev.target.value && onChange({ ...sc, input: { ...sc.input, [ev.target.value]: [{}] } })}>
              <option value="">+ Rows of a table…</option>{tables.filter((t) => !Array.isArray(sc.input[t.key])).map((t) => <option key={t.key} value={t.key}>{n.field(t.key)}</option>)}
            </select>
          )}
        </div>
      </div>
      <div>
        <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">It must give</div>
        <KeyValues def={def} value={(e.values ?? {}) as Record<string, unknown>} keys={valueKeys} addLabel="+ A value…" onChange={(v) => setExpect({ values: v })} />
        {(['visible', 'hidden', 'mandatory', 'blocked'] as const).map((k) => (
          <div key={k} className="mt-1.5">
            <div className="mb-0.5 text-[11px] text-[var(--color-muted)]">{{ visible: 'Shown', hidden: 'Hidden', mandatory: 'Required', blocked: 'Blocked by a check' }[k]}</div>
            <RoleChips roles={allKeys} labelOf={(x) => n.field(x)} value={e[k] ?? []} onChange={(v) => setExpect({ [k]: v.length ? v : undefined })} />
          </div>
        ))}
        <label className="mt-1.5 flex items-center gap-2 text-[11.5px]">Deviation needed
          <select className={`${selectCls} h-7 w-36`} value={e.deviation === undefined ? '' : e.deviation ? 'yes' : 'no'} onChange={(ev) => setExpect({ deviation: ev.target.value === '' ? undefined : ev.target.value === 'yes' })}><option value="">not checked</option><option value="yes">yes</option><option value="no">no</option></select>
        </label>
      </div>
      {(sc.rounds?.length || sc.afterInput || e.groups) && <KeptNote>Review-loop rounds, answers given afterwards and loop results: {JSON.stringify({ rounds: sc.rounds, afterInput: sc.afterInput, groups: e.groups })}</KeptNote>}
    </div>
  )
}

export function ScenarioEditor({ def, setDef }: { def: ActivityDefinition; setDef: (d: ActivityDefinition) => void }) {
  const list = def.testScenarios ?? []
  const [sel, setSel] = useState<string | null>(list[0]?.id ?? null)
  const [results, setResults] = useState<Record<string, { pass: boolean; failures: string[] }>>({})
  const save = (next: TestScenario[]) => { const d: ActivityDefinition = { ...def, testScenarios: next }; if (!next.length) delete d.testScenarios; setDef(d) }
  const run = () => setResults(Object.fromEntries(list.map((s) => { const r = runScenario(def, s); return [s.id, { pass: r.pass, failures: r.failures }] })))
  const cur = list.find((s) => s.id === sel)
  return (
    <div className="grid gap-3 md:grid-cols-[260px_minmax(0,1fr)]">
      <div className="space-y-1">
        <div className="flex gap-1">
          <Button size="sm" onClick={() => { const s: TestScenario = { id: `sc-${Date.now().toString(36)}`, name: 'New scenario', input: {}, expect: {} }; save([...list, s]); setSel(s.id) }}>+ New scenario</Button>
          <Button size="sm" variant="secondary" onClick={run} disabled={!list.length}>Run all</Button>
        </div>
        {list.map((s) => {
          const r = results[s.id]
          return (
            <div key={s.id} className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11.5px] ${sel === s.id ? 'border-[var(--color-accent)] bg-[#f5f8ff]' : 'border-[var(--color-border)] bg-white'}`}>
              <button type="button" className="min-w-0 flex-1 truncate text-left" onClick={() => setSel(s.id)} title={s.name}>{s.name}</button>
              {r && <Pill tone={r.pass ? 'success' : 'danger'}>{r.pass ? 'pass' : 'fail'}</Pill>}
              <button type="button" onClick={() => { save(list.filter((x) => x.id !== s.id)); if (sel === s.id) setSel(null) }} className="text-[#98a2b3] hover:text-[#b42318]" aria-label="Remove scenario"><Icon name="close" size={12} /></button>
            </div>
          )
        })}
        {!list.length && <div className="text-[11.5px] text-[var(--color-muted)]">No scenarios yet.</div>}
      </div>
      <div>
        {cur ? (
          <>
            <ScenarioForm def={def} sc={cur} onChange={(s) => save(list.map((x) => (x.id === s.id ? s : x)))} />
            {results[cur.id] && !results[cur.id].pass && <div className="mt-2 rounded-lg bg-[#fef3f2] px-2.5 py-1.5 text-[11.5px] text-[#b42318]">{results[cur.id].failures.join(' · ')}</div>}
          </>
        ) : <div className="text-[12px] text-[var(--color-muted)]">Pick a scenario, or make a new one.</div>}
      </div>
    </div>
  )
}
