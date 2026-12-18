// Phone Dashboard: the default view opens with the first MOBILE_COLLAPSED_ONLINE mints in the
// current sort order and a "Show all N" button under them, so the first screenfuls are the best mints instead of a
// 60-card scroll. A search, any non-default filter or Status other than the default "All" shows every result (the visitor asked for something specific). Tablet and desktop never collapse.

export const MOBILE_COLLAPSED_ONLINE = 10
/** The phone breakpoint of the cut: the app's 640 px phone layout (useIsMobile's 768 px also covers portrait tablets). */
export const MOBILE_COLLAPSE_QUERY = '(max-width: 640px)'
/** Session key: an expanded list stays expanded on Back from a mint page (scroll restoration needs the same rows). */
export const MOBILE_EXPANDED_KEY = 'mintradar:dash-expanded'

export interface CollapseResult<T> {
  shown: T[]
  /** Mints in the full result (the N of "Show all N"). */
  total: number
  /** True when mints were cut. */
  collapsed: boolean
}

/**
 * The phone cut: the first `limit` mints of the sorted result. Since the headers report v3 (2026-12-16) the default
 * view shows every mint (Status All), so the cut counts every mint, not only the online ones (offline mints kept their
 * place before, which put them all above "Show all" once the default stopped hiding them).
 */
export function collapseOnline<T>(sorted: readonly T[], limit: number | null): CollapseResult<T> {
  const total = sorted.length
  if (limit === null || total <= limit) return { shown: [...sorted], total, collapsed: false }
  return { shown: sorted.slice(0, limit), total, collapsed: true }
}

/** Whether the phone cut applies: default view only (no search, no non-default filter, Status "All", the default since 2026-12-16). */
export function mobileCollapseApplies(opts: { isPhone: boolean; expanded: boolean; search: string; activeFilterCount: number; status: string }): boolean {
  return opts.isPhone && !opts.expanded && opts.search.trim() === '' && opts.activeFilterCount === 0 && opts.status === 'all'
}

/**
 * Whether an expanded phone list offers "Show less": exactly when the cut would apply again if the
 * expanded flag were cleared (phone, default view). A search or filter shows everything anyway, so no button there.
 */
export function showLessApplies(opts: { isPhone: boolean; expanded: boolean; search: string; activeFilterCount: number; status: string }): boolean {
  return opts.expanded && mobileCollapseApplies({ ...opts, expanded: false })
}

/** The "Showing X of Y" line under the list (the counts by status are in the line above the grid, DH1). */
export function showingNoteText<T>(shown: readonly T[], total: number): string {
  return `Showing ${shown.length} of ${total}`
}

/**
 * After "Show less": back to the very top of the page (scrollY 0), so the intro, the stats strip,
 * search, filters, sort and the view toggle are in view again, not just the first card. Smooth unless the visitor
 * asked for reduced motion. Focus goes to `focusTarget` (the Dashboard heading, tabIndex -1) without a second
 * scroll; deliberately never the search input, which would open the on-screen keyboard on a phone.
 */
export function scrollPageTopAfterCollapse(win: Pick<Window, 'scrollTo' | 'matchMedia'>, focusTarget: HTMLElement | null): void {
  const reduce = typeof win.matchMedia === 'function' && win.matchMedia('(prefers-reduced-motion: reduce)').matches
  win.scrollTo({ top: 0, left: 0, behavior: reduce ? 'auto' : 'smooth' })
  focusTarget?.focus({ preventScroll: true })
}
