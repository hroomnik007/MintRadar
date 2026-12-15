// Plain-tab deep links of Mint Detail and the scroll that brings the tabs into view (moved out of MintDetail.tsx on
// 2026-12-15, no change in behaviour).
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { useLocation } from 'react-router-dom'
import { TAB_SCROLL_MAX_WAIT_MS, tabPanelLoading, scrollTabsWhenSettled, onFirstInput, type MintTab } from './mintTabs'

export function useTabDeepLink(url: string, setActiveTab: Dispatch<SetStateAction<MintTab>>): void {
  // Plain-tab deep link (#audit | #history | #nuts | #reviews | #overview) on
  // load. Distinct from #review-<id> (useReviewsState) — that pattern is "review-"
  // (singular + id), this one is "reviews" (plural, no id), so the two never
  // collide and #review-<id> already wins for opening the Reviews tab.
  // Unrecognized/missing hash falls through to the default 'overview' tab.
  // Also follows a hash-only change on the same mint page: an in-app link (router location hash) and a typed or
  // pasted URL that only changes the fragment (hashchange). Tabs themselves use replaceState, which fires neither.
  const { hash: locationHash } = useLocation()
  // M5 (UI/UX report 2026-11-22): a tab link also brings the tabs into view. On a phone the header and the figures fill
  // the first screen, so "#reviews" opened the right tab out of sight. Set here, done after the render that has the tabs.
  const scrollToTabsPending = useRef(false)
  const scrollToTabsSince = useRef<number | null>(null)
  const [, setScrollRetry] = useState(0)
  useEffect(() => {
    const apply = () => {
      const m = window.location.hash.match(/^#(overview|history|nuts|audit|reviews)$/)
      if (!m?.[1]) return
      setActiveTab(m[1] as MintTab)
      // #overview is the page as it opens anyway: no scroll for it.
      if (m[1] === 'overview') return
      scrollToTabsPending.current = true
      scrollToTabsSince.current = null
      offInput?.()
      offInput = onFirstInput(() => { scrollToTabsPending.current = false; scrollToTabsSince.current = null })
    }
    let offInput: (() => void) | undefined
    apply()
    window.addEventListener('hashchange', apply)
    return () => { window.removeEventListener('hashchange', apply); offInput?.() }
  }, [url, locationHash, setActiveTab])
  useEffect(() => {
    if (!scrollToTabsPending.current) return
    const tabs = document.querySelector<HTMLElement>('.mint-detail .md-tabs')
    if (!tabs) return // still loading: the next render tries again
    // Wait while the linked tab still shows its "Loading …" placeholder: its content would then replace it inside the
    // first screen and move everything under it (layout shift). The data arriving is a new render, which comes back here;
    // a tab that never finishes loading is scrolled to after TAB_SCROLL_MAX_WAIT_MS anyway.
    if (scrollToTabsSince.current === null) scrollToTabsSince.current = Date.now()
    const waited = Date.now() - scrollToTabsSince.current
    if (tabPanelLoading() && waited < TAB_SCROLL_MAX_WAIT_MS) {
      // Checked every 100 ms (a DOM read, no render): the placeholder often goes in a child's own render, which does not
      // come back here, so a single timer at the maximum wait scrolled up to 2.5 s late, after the visitor had started
      // (2026-11-27). One render once it is gone (or at the maximum wait) runs this effect again.
      const since = scrollToTabsSince.current
      const poll = window.setInterval(() => {
        if (tabPanelLoading() && Date.now() - since < TAB_SCROLL_MAX_WAIT_MS) return
        window.clearInterval(poll)
        setScrollRetry(n => n + 1)
      }, 100)
      return () => window.clearInterval(poll)
    }
    // Cleared only when the scroll runs: a render before it cancels the wait and the next render starts a new one
    // (clearing it up front lost the scroll whenever a second render followed).
    return scrollTabsWhenSettled(tabs, TAB_SCROLL_MAX_WAIT_MS - waited, () => {
      scrollToTabsPending.current = false
      scrollToTabsSince.current = null
    }, () => scrollToTabsPending.current)
  })
}
