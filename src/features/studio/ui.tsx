/** Small shared pieces of the Activity Configuration Studio (same look as the rest of EPMP). */
import { Component, useState } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { Icon } from '../../components'
import { PERSONAS } from '../../store/personaStore'
import type { PersonaId } from '../../store/personaStore'

import { labelCls, selectCls } from './styles'

export { ConditionEditor } from './ConditionEditor'
export { inputCls, selectCls, labelCls } from './styles'

export function Pill({ children, tone = 'neutral', className = '' }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'; className?: string }) {
  const t = { neutral: 'bg-[#f2f4f7] text-[#475467]', accent: 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]', success: 'bg-[#ecfdf3] text-[#067647]', warning: 'bg-[#fffaeb] text-[#b54708]', danger: 'bg-[#fef3f2] text-[#b42318]' }[tone]
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${t} ${className}`}>{children}</span>
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 py-1">
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={`mt-0.5 inline-flex h-[18px] w-8 flex-none items-center rounded-full transition ${checked ? 'bg-[var(--color-accent)]' : 'bg-[#d0d5dd]'}`}>
        <span className={`h-3.5 w-3.5 rounded-full bg-white shadow transition ${checked ? 'translate-x-[16px]' : 'translate-x-[2px]'}`} />
      </button>
      <span className="min-w-0 text-[12px] leading-4 text-[var(--color-text)]" onClick={() => onChange(!checked)}>{label}{hint && <span className="mt-0.5 block text-[11px] text-[var(--color-muted)]">{hint}</span>}</span>
    </label>
  )
}

/**
 * A switch for an optional on / off setting, where "not set" (the default) and an explicit value are saved differently.
 * The switch itself works as before: turning it away from the default saves that value, turning it back removes the
 * setting. "Save as off" (or "on") keeps the default value explicitly; "Use default" removes it again.
 */
export function OptSwitch({ value, onChange, label, hint, defaultOn = false, checked }: {
  value: boolean | undefined; onChange: (v: boolean | undefined) => void; label: string; hint?: string; defaultOn?: boolean
  /** Shown state when something else also decides it (e.g. a Vendor-entered field is always visible to the Vendor). */
  checked?: boolean
}) {
  const shown = checked ?? value ?? defaultOn
  const word = defaultOn ? 'on' : 'off'
  return (
    <div className="flex items-start gap-1" data-opt-switch={label}>
      <div className="min-w-0 flex-1"><Switch checked={shown} label={label} hint={hint} onChange={(v) => onChange(v === defaultOn ? undefined : v)} /></div>
      {checked === undefined || checked === (value ?? defaultOn)
        ? value === undefined
          ? shown === defaultOn && <button type="button" className="mt-1 flex-none whitespace-nowrap text-[10.5px] text-[var(--color-muted)] hover:text-[var(--color-accent)]" onClick={() => onChange(defaultOn)} title={`Not set (the default, ${word}). Save “${word}” explicitly.`}>Save as {word}</button>
          : value === defaultOn && <span className="mt-1 flex-none whitespace-nowrap text-[10.5px] text-[var(--color-muted)]">saved as {word} · <button type="button" className="text-[var(--color-accent)]" onClick={() => onChange(undefined)}>Use default</button></span>
        : null}
    </div>
  )
}

/** Progressive disclosure: advanced settings stay folded until asked for. */
export function Disclosure({ title, children, defaultOpen = false, badge }: { title: string; children: ReactNode; defaultOpen?: boolean; badge?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="border-t border-[var(--color-border)] pt-2">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between py-1 text-left text-[12px] font-semibold text-[var(--color-text)]">
        <span className="flex items-center gap-2">{title}{badge}</span>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={14} />
      </button>
      {open && <div className="space-y-3 pb-2 pt-1">{children}</div>}
    </div>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return <div><span className={labelCls}>{label}</span>{children}{hint && <span className="mt-1 block text-[11px] text-[var(--color-muted)]">{hint}</span>}</div>
}

export function RoleSelect({ value, onChange, includeSystem, className = '', exclude = [] }: { value: string; onChange: (v: PersonaId) => void; includeSystem?: boolean; className?: string; exclude?: string[] }) {
  return (
    <select className={`${selectCls} ${className}`} value={value} onChange={(e) => onChange(e.target.value as PersonaId)}>
      {PERSONAS.filter((p) => !exclude.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
      {includeSystem && <option value="System">System (automatic)</option>}
    </select>
  )
}

/** Several roles, as toggle chips. */
export function RoleChips({ value, onChange, roles, labelOf }: { value: string[]; onChange: (v: string[]) => void; roles: string[]; labelOf?: (r: string) => string }) {
  return (
    <div className="flex flex-wrap gap-1">
      {roles.map((r) => {
        const on = value.includes(r)
        return <button key={r} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== r) : [...value, r])}
          className={`rounded-full border px-2 py-0.5 text-[11px] ${on ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]' : 'border-[var(--color-border)] bg-white'}`}>{labelOf ? labelOf(r) : PERSONAS.find((p) => p.id === r)?.label ?? r}</button>
      })}
    </div>
  )
}

export function RoleDot({ role, size = 8 }: { role: string; size?: number }) {
  const hex = PERSONAS.find((p) => p.id === role)?.hex ?? '#98a2b3'
  return <span className="inline-block flex-none rounded-full" style={{ width: size, height: size, background: hex }} />
}

/** "Kept as it is": a setting the Studio shows but cannot change yet. */
export function KeptNote({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-[#d0d5dd] bg-[#fcfcfd] px-2.5 py-1.5 text-[11.5px] text-[var(--color-ink-muted)]"><span className="mr-1 font-semibold text-[#475467]">Kept as it is:</span>{children}</div>
}

/** A broken half-finished edit must not take the Studio down. */
export class StudioBoundary extends Component<{ children: ReactNode; fallback?: ReactNode; resetKey?: string }, { error: string | null; key?: string }> {
  state = { error: null as string | null, key: this.props.resetKey }
  static getDerivedStateFromError(e: Error) { return { error: e.message || String(e) } }
  static getDerivedStateFromProps(p: { resetKey?: string }, s: { key?: string }) { return p.resetKey !== s.key ? { error: null, key: p.resetKey } : null }
  componentDidCatch(e: Error, info: ErrorInfo) { console.warn('Studio:', e, info.componentStack) }
  render() {
    if (this.state.error) return this.props.fallback ?? <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] text-amber-900">This part cannot be shown yet: {this.state.error}</div>
    return this.props.children
  }
}
