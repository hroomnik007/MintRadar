// The Mint Detail tabs and the deep-link scroll helpers (moved out of MintDetail.tsx on 2026-12-15, no change).

export const MINT_TABS = ['overview', 'history', 'nuts', 'audit', 'reviews'] as const
export type MintTab = typeof MINT_TABS[number]
export const MINT_TAB_LABELS: Record<MintTab, string> = { overview: 'Overview', history: 'History', nuts: 'NUTs', audit: 'Audit', reviews: 'Reviews' }

/**
 * M5: scroll the tab row of Mint Detail to the top, under the sticky navbar (57px; measured, so a taller bar still fits),
 * only when it is not already on screen (on a desktop the tabs are usually visible and nothing moves).
 */
export const TAB_SCROLL_MAX_WAIT_MS = 2500

// The tab panel still shows a loading placeholder ("Loading audit data…", "Loading reviews…").
export function tabPanelLoading(): boolean {
  const els = document.querySelectorAll('#md-tabpanel [role="status"], #md-tabpanel .md-rv-empty')
  for (const el of els) if (/^\s*Loading\b/.test(el.textContent ?? '')) return true
  return false
}

// Scroll once the page below the tabs has stopped growing for TAB_SCROLL_QUIET_MS (sections of a tab render in turn; a
// scroll before that lets them push the content under the tabs, which is a layout shift in view), at the latest after
// `maxWaitMs`. Returns the cancel function for the effect cleanup.
const TAB_SCROLL_QUIET_MS = 250
export function scrollTabsWhenSettled(tabs: HTMLElement, maxWaitMs: number, onDone: () => void, stillWanted: () => boolean): () => void {
  let quiet: number | undefined
  let done = false
  const run = () => {
    if (done) return
    done = true
    cleanup()
    if (!stillWanted()) return // dropped by a visitor input meanwhile
    onDone()
    scrollTabsIntoView(tabs)
  }
  const arm = () => { window.clearTimeout(quiet); quiet = window.setTimeout(run, TAB_SCROLL_QUIET_MS) }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(arm) : null
  ro?.observe(document.body)
  const cap = window.setTimeout(run, Math.max(0, maxWaitMs))
  const cleanup = () => { ro?.disconnect(); window.clearTimeout(quiet); window.clearTimeout(cap) }
  arm()
  return () => { done = true; cleanup() }
}

// The visitor (or anything else) started on the page — scrolled, tapped, typed, moved the mouse (e.g. to open a
// tooltip), focused something: the pending deep-link scroll is dropped, the page never moves under them. Returns the
// function that removes the listeners.
const TAB_SCROLL_CANCEL_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll', 'focusin', 'click'] as const
export function onFirstInput(cb: () => void): () => void {
  const off = () => { for (const t of TAB_SCROLL_CANCEL_EVENTS) window.removeEventListener(t, fire, { capture: true }) }
  const fire = () => { off(); cb() }
  for (const t of TAB_SCROLL_CANCEL_EVENTS) window.addEventListener(t, fire, { passive: true, capture: true })
  return off
}

/** Phones and small tablets: the tab row is sticky under the navbar (12-redesign-1119.css, the same breakpoint). */
export const STICKY_TABS_QUERY = '(max-width: 768px)'

/** Where the tab row sits in the page, also while it is stuck under the navbar: its panel starts right under it. */
function tabsNaturalTop(tabs: HTMLElement): number {
  const body = tabs.nextElementSibling
  return body ? body.getBoundingClientRect().top - tabs.getBoundingClientRect().height : tabs.getBoundingClientRect().top
}

const navbarHeight = (): number => document.querySelector('.navbar')?.getBoundingClientRect().height ?? 57

/**
 * P1 (owner-approved 2026-12-22): on a phone a tap on a tab brings the tab row under the navbar, so the content of the tab
 * fills the screen (the header and the figures fill the first screen, the tapped tab opened out of sight). Every tap does
 * it, Overview included; opening a mint never does. Smooth, instant under reduced motion; no move when it is there already.
 */
export function scrollTabsToTop(): void {
  if (typeof window.matchMedia !== 'function' || !window.matchMedia(STICKY_TABS_QUERY).matches) return
  // After the render of the new tab: its panel (at least one screen tall, CSS) is what makes the page long enough.
  requestAnimationFrame(() => {
    const tabs = document.querySelector<HTMLElement>('.mint-detail .md-tabs')
    if (!tabs) return
    const by = tabsNaturalTop(tabs) - navbarHeight()
    if (Math.abs(by) < 2) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: Math.max(0, window.scrollY + by), behavior: reduce ? 'auto' : 'smooth' })
  })
}

function scrollTabsIntoView(tabs: HTMLElement) {
  const navH = navbarHeight()
  const sticky = window.matchMedia(STICKY_TABS_QUERY).matches
  const top = tabsNaturalTop(tabs)
  // Tabs in the upper three quarters of the screen (a desktop: header and tabs fit the first screen): the linked tab's
  // content is visible below them, nothing moves. Tabs at the bottom edge or below it (a phone, where the header and the
  // figures fill the first screen) are moved up under the navbar, so the linked tab's content shows.
  if (top >= navH && top <= window.innerHeight * 0.75) return
  window.scrollTo({ top: Math.max(0, window.scrollY + top - navH - (sticky ? 0 : 8)), behavior: 'auto' })
}
