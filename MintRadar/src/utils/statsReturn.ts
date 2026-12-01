// D1 (owner, 2026-12-01): a mint opened from Stats (Most reliable, Score movers, any Stats dialog) shows "Stats" as its
// back link instead of "All mints", and Stats comes back at the scroll position it was left at.
//
// The links from Stats carry FROM_STATS as router state and call rememberStatsScroll() on click. Mint Detail's back link
// then goes to /stats with BACK_TO_STATS; AppShell skips its scroll-to-top for that state and Stats restores the saved
// position once its board is drawn. The position lives in memory only (lost on reload, never stored).

export const FROM_STATS = { from: 'stats' } as const
export const BACK_TO_STATS = { keepScroll: true } as const

let savedScroll: number | null = null

/** Remember where Stats was scrolled to, right before a link leaves it. */
export function rememberStatsScroll(): void {
  savedScroll = window.scrollY
}

/** The remembered position, once (it is cleared on read). */
export function takeStatsScroll(): number | null {
  const y = savedScroll
  savedScroll = null
  return y
}

function stateField(state: unknown, key: string): unknown {
  return typeof state === 'object' && state !== null ? (state as Record<string, unknown>)[key] : undefined
}

/** True for a location reached through a Stats link (FROM_STATS). */
export function isFromStats(state: unknown): boolean {
  return stateField(state, 'from') === 'stats'
}

/** True for the way back to Stats (BACK_TO_STATS): the page keeps its scroll position instead of going to the top. */
export function keepsScroll(state: unknown): boolean {
  return stateField(state, 'keepScroll') === true
}
