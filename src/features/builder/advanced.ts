/**
 * Activity Builder: the "Advanced settings" switch (off by default, remembered in this browser). When off, the raw
 * settings lists ("All activity settings", "All settings of this field / table / column") are hidden, so an Admin sees
 * only the plain-language editors. Nothing is changed or removed in an activity by switching.
 */
import { useSyncExternalStore } from 'react'

const KEY = 'builder-advanced'
const listeners = new Set<() => void>()
let value = (() => { try { return localStorage.getItem(KEY) === 'on' } catch { return false } })()

export function setAdvanced(on: boolean) {
  value = on
  try { localStorage.setItem(KEY, on ? 'on' : 'off') } catch { /* storage blocked */ }
  listeners.forEach((l) => l())
}

export function useAdvanced(): boolean {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => value, () => false)
}
