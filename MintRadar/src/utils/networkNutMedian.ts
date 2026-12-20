// "Network median" next to the NUT count of a mint (report 2026-12-20, D7): the median number of tracked NUTs among the
// online, non-archived mints of the known-mints list. Pure.
import type { KnownMint } from '@/hooks/useKnownMints'
import { TRACKED_NUT_KEYS } from '@/constants/nuts'
import { offeredNutKeys } from '@/utils/nutSupport'

export function networkNutMedian(mints: readonly KnownMint[] | undefined): number | null {
  if (!mints) return null
  const counts = mints
    .filter(m => m.online === true && !m.archived)
    .map(m => { const offered = offeredNutKeys((m.nutsLimits ?? {}) as Record<string, unknown>); return TRACKED_NUT_KEYS.filter(k => offered.has(k)).length })
    .sort((a, b) => a - b)
  if (counts.length < 5) return null
  const mid = Math.floor(counts.length / 2)
  return counts.length % 2 === 1 ? counts[mid]! : Math.round((counts[mid - 1]! + counts[mid]!) / 2)
}
