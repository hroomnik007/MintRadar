import type { KnownMint } from '@/hooks/useKnownMints'
import { displayName as mintDisplayName } from '@/utils/mintFormatting'
import { ratingSortKey } from '@/utils/bayesianRating'

// What the "minimum score" filter compares with: the last score of an offline mint is not current, so it counts as 0.
export function listReliabilityScore(mint: KnownMint): number {
  if (mint.online !== true) return 0
  return mint.reliabilityScore ?? 0
}

// The confidence-adjusted average (bayesianRating.ts), so a mint with two 5★ reviews does not
// beat one with fifty 4.6★. Unrated mints sink below any rated mint.
export function listRating(mint: KnownMint): number {
  return ratingSortKey(mint)
}

// Default order: online mints first, then Reliability Score desc (offline mints among themselves by their last score, U1
// 2026-12-22; they were in no visible order because each counted as 0), then community rating desc, then name asc.
// Latency is intentionally not used — it is measured from the probe server (Nuremberg), not the user.
export function compareReliabilityThenRating(a: KnownMint, b: KnownMint): number {
  const online = Number(b.online === true) - Number(a.online === true)
  if (online !== 0) return online
  const reliability = (b.reliabilityScore ?? -1) - (a.reliabilityScore ?? -1)
  if (reliability !== 0) return reliability
  const rating = listRating(b) - listRating(a)
  if (rating !== 0) return rating
  return mintDisplayName(a).localeCompare(mintDisplayName(b))
}
