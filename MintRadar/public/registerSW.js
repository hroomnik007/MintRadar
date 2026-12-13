if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    let refreshing = false
    // The very first install has no previous controller: the new worker (skipWaiting + clientsClaim) just takes
    // control of this page. That is not an update, so it must not reload the page (it threw away a click made in the
    // first ~300 ms). Only a controller CHANGE, i.e. a new version replacing one that already controlled the page, reloads.
    let hadController = !!navigator.serviceWorker.controller

    // Attach before register() so controllerchange is never missed
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) {
        hadController = true
        return
      }
      if (!refreshing) {
        refreshing = true
        window.location.reload()
      }
    })

    // Trusted Types (CSP `require-trusted-types-for 'script'; trusted-types mintradar-sw`): register() takes a
    // TrustedScriptURL, a plain string is a violation. One policy, allowed by name in the CSP, that lets only
    // '/sw.js' through. A browser without Trusted Types, or one that refuses the policy, gets the plain string.
    let swUrl = '/sw.js'
    try {
      if (window.trustedTypes && window.trustedTypes.createPolicy) {
        swUrl = window.trustedTypes.createPolicy('mintradar-sw', {
          createScriptURL: url => {
            if (url !== '/sw.js') throw new TypeError('mintradar-sw: only /sw.js')
            return url
          },
        }).createScriptURL('/sw.js')
      }
    } catch {
      // keep the plain string
    }

    navigator.serviceWorker
      .register(swUrl, { scope: '/', updateViaCache: 'none' })
      .then(reg => {
        // Update check for pages that stay open: when the page becomes visible again (at most once per 30 min) and
        // once per hour while it is visible. sw.js is served no-cache, so this is one revalidation request, nothing
        // else. One listener and one timer per page, never re-created. A failed check is silent.
        const MIN_GAP_MS = 30 * 60 * 1000
        const HOURLY_MS = 60 * 60 * 1000
        let lastCheck = Date.now() // register() itself has just fetched sw.js
        const check = () => {
          lastCheck = Date.now()
          try {
            Promise.resolve(reg.update()).catch(() => {})
          } catch {
            // ignore: a failed update check must never surface
          }
        }
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && Date.now() - lastCheck >= MIN_GAP_MS) check()
        })
        setInterval(() => {
          if (document.visibilityState === 'visible') check()
        }, HOURLY_MS)
      })
  })
}
