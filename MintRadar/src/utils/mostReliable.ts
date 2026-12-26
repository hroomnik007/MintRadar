import type { KnownMint } from '@/hooks/useKnownMints'
import { isNotRecommendedMint } from '@/utils/notRecommended'
import { depositsAndWithdrawalsOn } from '@/utils/nutSupport'
import { isEligibleForRecommendation, hasFreshProbe, hasSteadyUptime } from '@/utils/reliabilityScore'

/** The best mints by Reliability Score that may be recommended: "Most reliable" on Stats and the Watchlist's logged-out
 *  page. The same gate as the backend's top5ByReliabilityScore: online with a fresh probe, no test mint, tracked long
 *  enough (isEligibleForRecommendation) and steady for 30 days (the unrounded share: 94.5 % must not pass as 95 %), deposits and
 *  withdrawals not switched off (methodology 19). */
export function mostReliableMints(mints: readonly KnownMint[], count: number): KnownMint[] {
  return mints
    .filter(m => m.online === true && hasFreshProbe(m.lastCheckedAt) && m.reliabilityScore != null)
    .filter(m => !isNotRecommendedMint(m))
    .filter(m => isEligibleForRecommendation(m.discoveredAt))
    .filter(m => hasSteadyUptime(m.uptimePct30dExact))
    .filter(m => depositsAndWithdrawalsOn(m.nutsLimits))
    .sort((a, b) => (b.reliabilityScore ?? 0) - (a.reliabilityScore ?? 0))
    .slice(0, count)
}
