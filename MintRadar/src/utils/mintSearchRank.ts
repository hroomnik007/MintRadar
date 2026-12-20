// Ranking for the search palette (report 2026-12-20, G1): names that start with the text first, then names or hosts that
// contain it, then the rest of the URL; ties by Reliability Score. An empty query lists the best-scored online mints.
import type { KnownMint } from '@/hooks/useKnownMints'
import { displayName } from '@/utils/mintFormatting'

export function rankMintsForQuery(mints: readonly KnownMint[], query: string): KnownMint[] {
  const q = query.trim().toLowerCase()
  const score = (m: KnownMint) => (typeof m.reliabilityScore === 'number' ? m.reliabilityScore : -1)
  if (q === '') return mints.filter(m => m.online === true).sort((a, b) => score(b) - score(a))
  const rows: Array<{ m: KnownMint; rank: number }> = []
  for (const m of mints) {
    const name = displayName(m).toLowerCase()
    const url = m.url.toLowerCase().replace(/^https?:\/\//, '')
    const rank = name.startsWith(q) ? 0 : url.startsWith(q) ? 1 : name.includes(q) ? 2 : url.includes(q) ? 3 : -1
    if (rank >= 0) rows.push({ m, rank })
  }
  return rows.sort((a, b) => a.rank - b.rank || score(b.m) - score(a.m)).map(r => r.m)
}
