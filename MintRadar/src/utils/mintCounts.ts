import type { KnownMint } from '@/hooks/useKnownMints'

// One definition of every mint count the UI shows. "Tracked" is every row the
// server knows (== /api/stats totalMints), archived and degraded included —
// the API is unfiltered and the UI says what the API says.

type CountableMint = Pick<KnownMint, 'online' | 'degraded' | 'archived'>
export type StatusFilter = 'all' | 'online' | 'offline'

export function trackedCount(mints: readonly CountableMint[]): number {
  return mints.length
}

export function onlineCount(mints: readonly CountableMint[]): number {
  return mints.filter(m => m.online === true).length
}

// Mints the pool drops until "Show" is pressed (24h+ offline, or archived).
export function isPoolHidden(m: CountableMint): boolean {
  return m.degraded === true || m.archived === true
}

// An explicit All or Offline choice reveals every mint the default (online) view
// hides, so only Status = Online (with "Show" off) keeps the pool filter on.
export function revealsHiddenMints(status: StatusFilter, showDegraded: boolean): boolean {
  return showDegraded || status !== 'online'
}

// The pool the Dashboard filters over (both the grid and the filter panel's live
// "Show N of M" draft count): everything when the status reveals hidden mints,
// otherwise the mints the pool does not strip.
export function poolForStatus<T extends CountableMint>(mints: readonly T[], status: StatusFilter, showDegraded: boolean): T[] {
  return revealsHiddenMints(status, showDegraded) ? [...mints] : mints.filter(m => !isPoolHidden(m))
}

// Mints the default view hides — the number behind "N mints hidden (offline
// 24h+)". Depends only on the Status radio, never on the reliability slider,
// Hide test mints or search, so user-chosen filters do not inflate it.
//   online  : every mint that is not online (degraded + archived + <24h offline)
//   all     : nothing — All shows every tracked mint
//   offline : nothing — the Offline filter already reveals them
export function hiddenByDefaultCount(mints: readonly CountableMint[], status: StatusFilter): number {
  if (status !== 'online') return 0
  return mints.filter(m => m.online !== true).length
}

/**
 * DH1 (headers report v3, 2026-12-16): the line above the Mints grid, counted from what the grid shows right now.
 *   all shown      : "Showing 61 mints" + " (47 online, 14 offline)" / " (all online)"
 *   some shown     : "Showing 12 of 61 mints" + " (10 online, 2 offline)" / " (47 online)" / " (3 offline)"
 * `online`/`offline` are null when that part is not said; `allOnline` marks "(all online)".
 */
export function showingHeadParts(shown: readonly { online?: boolean | null }[], total: number): { lead: string; online: number | null; offline: number | null; allOnline: boolean } {
  const n = shown.length
  const on = shown.filter(m => m.online === true).length
  const off = n - on
  const lead = n === total ? `Showing ${n} ${n === 1 ? 'mint' : 'mints'}` : `Showing ${n} of ${total} mints`
  if (n === 0) return { lead, online: null, offline: null, allOnline: false }
  if (off === 0) return n === total ? { lead, online: null, offline: null, allOnline: true } : { lead, online: on, offline: null, allOnline: false }
  if (on === 0) return { lead, online: null, offline: off, allOnline: false }
  return { lead, online: on, offline: off, allOnline: false }
}

/** The same line as plain text (tests, aria). */
export function showingHeadText(shown: readonly { online?: boolean | null }[], total: number): string {
  const p = showingHeadParts(shown, total)
  const tail = p.allOnline ? ' (all online)'
    : p.online !== null && p.offline !== null ? ` (${p.online} online, ${p.offline} offline)`
    : p.online !== null ? ` (${p.online} online)`
    : p.offline !== null ? ` (${p.offline} offline)` : ''
  return p.lead + tail
}
