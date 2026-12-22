import { useEffect, useState } from 'react'

/** The page counts as still after this long without moving. */
const STILL_MS = 100
/** Never wait longer than this, whatever the scroll does. */
const MAX_WAIT_MS = 900

/**
 * M5 (2026-12-22): false while the page is still moving after the component appeared, then true for good. The History chart
 * blocks the main thread for a while when it is drawn; on a phone that fell into the smooth scroll of the tapped tab
 * (mintTabs.ts scrollTabsToTop) and made it stutter. True at once where nothing scrolls: wider screens, reduced motion.
 */
export function useScrollSettled(): boolean {
  const [settled, setSettled] = useState(() => typeof window.matchMedia !== 'function'
    || !window.matchMedia('(max-width: 768px)').matches
    || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    if (settled) return
    let raf = 0
    let y = window.scrollY
    const started = performance.now()
    let movedAt = started
    const tick = (): void => {
      const now = performance.now()
      if (window.scrollY !== y) { y = window.scrollY; movedAt = now }
      if (now - movedAt >= STILL_MS || now - started >= MAX_WAIT_MS) setSettled(true)
      else raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [settled])
  return settled
}
