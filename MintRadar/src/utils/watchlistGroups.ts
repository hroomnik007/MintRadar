// Watchlist order (owner 2026-12-28): the mints that need a look come first. Facts the card already shows, no new data.
import { mintStatus, type MintStatusFlags } from '@/utils/mintStatus'
import { depositsAndWithdrawalsOn } from '@/utils/nutSupport'
import { SCORE_BAND_MODERATE } from '@/utils/methodology'

/**
 * True for a mint that is not online (offline, degraded, archived, or not in the known list: its card reads "Offline"),
 * has deposits or withdrawals switched off, or has a Low score (a score capped for failing test swaps is always Low).
 */
export function needsALook(mint: (MintStatusFlags & { nutsLimits?: Record<string, unknown> | null; reliabilityScore?: number | null }) | undefined): boolean {
  if (mint === undefined || mintStatus(mint) !== 'online') return true
  if (!depositsAndWithdrawalsOn(mint.nutsLimits)) return true
  return mint.reliabilityScore != null && mint.reliabilityScore < SCORE_BAND_MODERATE
}
