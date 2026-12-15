// Compare modal (ComparisonModal.tsx): which cell of a metric row gets the "BEST" tag.
// Only rows with a clear direction take part (Reliability Score, Uptime 24h / 30d: higher is better; Latency: lower is
// better). The cells print the value as it is ("100%", "92", "120ms"), so comparing the numbers is comparing what is read:
// 100% and 100% are equal.
// No tag at all when: fewer than two mints, any value is missing or still loading (null), or the best displayed value is
// shared by two or more mints (a tie among the top is not a winner). There is no overall winner across rows.
// A margin (owner, 2026-12-15, UX review of 12-14) asks for a meaningful lead over the runner-up: a 99 vs 98 score or
// 413 vs 420 ms is no winner. The lead must reach `abs` AND `rel` x the runner-up's value; rows without a margin (fee,
// NUT count) keep "strictly better".

export type BestDirection = 'higher' | 'lower'
export interface BestMargin { abs?: number; rel?: number }

/** Margins of the Compare rows: score points, uptime percentage points, latency ms and share of the runner-up. */
export const BEST_MARGIN = {
  reliability: { abs: 3 },
  uptime: { abs: 1 },
  latency: { abs: 50, rel: 0.2 },
} as const satisfies Record<string, BestMargin>

/** One flag per mint: true only for the single mint whose displayed value is better than every other one by the margin. */
export function bestFlags(displayed: readonly (number | null)[], direction: BestDirection, margin: BestMargin = {}): boolean[] {
  const none = displayed.map(() => false)
  if (displayed.length < 2) return none
  if (displayed.some(v => v === null || !Number.isFinite(v))) return none
  const vals = displayed as readonly number[]
  const best = direction === 'higher' ? Math.max(...vals) : Math.min(...vals)
  const winners = vals.filter(v => v === best).length
  if (winners !== 1) return none
  const others = vals.filter(v => v !== best)
  const runnerUp = direction === 'higher' ? Math.max(...others) : Math.min(...others)
  const lead = Math.abs(best - runnerUp)
  if (lead < (margin.abs ?? 0) || lead < (margin.rel ?? 0) * Math.abs(runnerUp)) return none
  return vals.map(v => v === best)
}
