/* The tracker's hook in MSIL's dashboard pages (added by scripts/sync-client-dashboards.mjs).
   - Inside the tracker: marks the page so epmp-embed.css hides its own menu and top bar, and tells the tracker which
     page is open (links between dashboards then keep the tracker's menu in step).
   - EPMP_REAL(stage, parts, get): where the tracker has the page's activity configured, it replaces the page's sample parts
     with the tracker's own (set by the tracker, see src/features/dashboard/realData.ts); otherwise sample data stays. */
(function () {
  var inTracker = false
  try { inTracker = window.parent !== window && !!window.parent.EPMP_DASHBOARDS } catch (e) { inTracker = false }
  if (!inTracker) return
  document.documentElement.classList.add('epmp-embed')
  var page = location.pathname.split('/').pop()
  try { window.parent.EPMP_DASHBOARDS.opened(page) } catch (e) {}
  try {
    var real = window.parent.EPMP_DASHBOARDS.realData
    if (typeof real === 'function') window.EPMP_REAL = function (stage, parts, get) { real(page, stage, parts, get) }
  } catch (e) {}
})()
