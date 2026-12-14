// Compare picker quick picks (2026-12-14, owner-approved mockup after the cashu.info comparison, item 5e). One chip at a
// time re-orders or narrows the candidate list; nothing is selected for the visitor and nothing is fetched. "Lowest
// latency" uses MintRadar's own 24-hour median (headlineLatencyMs): the picker does not measure from the visitor's browser,
// so it does not say "from you".
import { headlineLatencyMs } from './mintFormatting'

export type QuickPick = 'score' | 'latency' | 'reviews' | 'units' | 'watchlist'

export const QUICK_PICK_LABELS: Record<QuickPick, string> = {
  score: 'Top score',
  latency: 'Lowest latency',
  reviews: 'Most reviewed',
  units: 'Same units',
  watchlist: 'My watchlist',
}

export interface PickMint {
  url: string
  units?: string[] | null
  reviewCount?: number | null
  latencyMs: number | null
  latencyMedian24hMs?: number | null
}

/** True when the mint offers every unit of the base mint (a base without units matches nothing). */
export function sharesUnits(m: PickMint, baseUnits: readonly string[] | null | undefined): boolean {
  if (!baseUnits || baseUnits.length === 0) return false
  const own = new Set((m.units ?? []).map(u => u.toLowerCase()))
  return baseUnits.every(u => own.has(u.toLowerCase()))
}

/**
 * The list for a pick. `sorted` is the picker's default order (score first); sorts are stable on it, so ties keep the
 * score order. Missing values go last.
 */
export function applyQuickPick<T extends PickMint>(
  pick: QuickPick,
  sorted: readonly T[],
  ctx: { baseUnits?: readonly string[] | null | undefined; watched?: readonly string[] | undefined },
): T[] {
  switch (pick) {
    case 'score': return [...sorted]
    case 'latency': {
      const ms = (m: T) => headlineLatencyMs(m) ?? Number.POSITIVE_INFINITY
      return [...sorted].sort((a, b) => ms(a) - ms(b))
    }
    case 'reviews': return [...sorted].sort((a, b) => (b.reviewCount ?? 0) - (a.reviewCount ?? 0))
    case 'units': return sorted.filter(m => sharesUnits(m, ctx.baseUnits))
    case 'watchlist': {
      const w = new Set(ctx.watched ?? [])
      return sorted.filter(m => w.has(m.url))
    }
  }
}
