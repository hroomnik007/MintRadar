import { useEffect } from 'react'
import type { MutableRefObject, RefObject } from 'react'

// The two scroll helpers of the long static text pages (/methodology, /for-wallets). They behave like the
// private ones in pages/About.tsx, which stays as it is.

/** The element id a URL hash names; '' when there is none or its percent-encoding is broken (`#%`). */
export function hashTargetId(hash: string): string {
  try { return decodeURIComponent(hash.replace(/^#/, '')) } catch { return '' }
}

/** Opens the folded sections (`<details>`) an element is in. Returns what takes focus: the fold's own row for its heading. */
export function revealTarget(el: HTMLElement): HTMLElement {
  for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true
  return el.closest('summary') ?? el
}

// Scrolls the element named by the URL hash into view and moves keyboard focus to it. The AppShell resets
// the scroll to the top on every pathname change from an effect that runs AFTER this page's effects, so the
// scroll waits one frame; it is repeated once the web fonts are in because they re-wrap the text above.
// `handledRef` (optional): set to true by an in-page link that already scrolled (smoothly) and moved focus itself;
// that one hash change is then left alone instead of being jumped to a second time.
export function useHashScroll(hash: string, handledRef?: MutableRefObject<boolean>): void {
  useEffect(() => {
    const id = hashTargetId(hash)
    if (!id) return
    if (handledRef?.current) { handledRef.current = false; return }
    let cancelled = false
    const go = (focus: boolean): void => {
      if (cancelled) return
      const el = document.getElementById(id)
      if (!el) return
      const focusEl = focus ? revealTarget(el) : null
      el.scrollIntoView({ block: 'start' })
      focusEl?.focus({ preventScroll: true })
    }
    const raf = requestAnimationFrame(() => go(true))
    void document.fonts?.ready.then(() => go(false))
    return () => { cancelled = true; cancelAnimationFrame(raf) }
  }, [hash, handledRef])
}

// The sticky navbar is 51px on desktop, 86px on phones and 117px at ~320px (its tabs wrap), so a fixed
// scroll-margin would leave headings under it: --about-scroll-offset follows the real navbar height + a gap.
export function useNavbarOffset(pageRef: RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const nav = document.querySelector<HTMLElement>('.navbar')
    const page = pageRef.current
    if (!nav || !page) return
    const apply = (): void => { page.style.setProperty('--about-scroll-offset', `${nav.offsetHeight + 16}px`) }
    apply()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(apply)
    ro.observe(nav)
    return () => ro.disconnect()
  }, [pageRef])
}
