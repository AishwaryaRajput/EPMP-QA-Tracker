import { Component, StrictMode } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

declare global {
  interface Window { __appStarted?: boolean; __bootFail?: (msg: string) => void }
}

/** Clears this site's saved prototype data (the store and attached documents), then reloads. */
function resetAndReload() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k && /^qa-|tracker|epmp/i.test(k)) localStorage.removeItem(k)
    }
  } catch { /* storage blocked: nothing to clear */ }
  try { indexedDB.deleteDatabase('qa-tracker-docs') } catch { /* ignore */ }
  location.reload()
}

/** A crash while drawing the app shows the reason and a way out, never a blank page. */
class StartupBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('App crashed', error, info.componentStack) }
  render() {
    const e = this.state.error
    if (!e) return this.props.children
    return (
      <div style={{ font: '14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif', color: '#344054', maxWidth: 560, margin: '18vh auto 0', padding: '0 24px', textAlign: 'center' }} role="alert">
        <p style={{ fontSize: 16, fontWeight: 600, color: '#101828', margin: '0 0 4px' }}>Something went wrong while showing the app</p>
        <p style={{ margin: 0 }}>Please send this message to the team, or try the buttons below.</p>
        <pre style={{ textAlign: 'left', whiteSpace: 'pre-wrap', wordBreak: 'break-word', background: '#fef3f2', color: '#b42318', border: '1px solid #fecdca', borderRadius: 8, padding: '10px 12px', fontSize: 12, margin: '12px 0' }}>{String(e.stack || e.message || e).split('\n').slice(0, 6).join('\n')}</pre>
        <button type="button" onClick={resetAndReload} style={{ font: 'inherit', fontWeight: 600, color: '#fff', background: '#2153f5', border: 0, borderRadius: 8, padding: '8px 14px', cursor: 'pointer', margin: 4 }}>Reset saved data and reload</button>
        <button type="button" onClick={() => location.reload()} style={{ font: 'inherit', fontWeight: 600, color: '#2153f5', background: '#eef4ff', border: 0, borderRadius: 8, padding: '8px 14px', cursor: 'pointer', margin: 4 }}>Reload</button>
        <p style={{ fontSize: 12, color: '#667085', marginTop: 14 }}>{navigator.userAgent}</p>
      </div>
    )
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StartupBoundary>
      <App />
    </StartupBoundary>
  </StrictMode>,
)
// The app is up: the page's startup guard (index.html) stays quiet from here on.
window.__appStarted = true
