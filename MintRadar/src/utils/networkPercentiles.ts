// Where a mint stands among the others (report 2026-12-20, N6), computed in the browser from the known-mints list the page
// already holds. Online, non-test mints only; nothing is shown for a small network or for a mint without the figure.
import type { KnownMint } from '@/hooks/useKnownMints'
import { isTestMint } from '@/constants/testMints'
import { headlineLatencyMs } from '@/utils/mintFormatting'

export const MIN_PEERS_FOR_PERCENTILE = 10

export interface MintPercentiles {
  /** Share (0-100) of the other mints this one scores higher than. */
  score: number | null
  /** Share of the other mints this one answers faster than. */
  latency: number | null
  peers: number
}

const share = (below: number, of: number) => Math.round((below / of) * 100)

export function networkPercentiles(mints: readonly KnownMint[] | undefined, url: string): MintPercentiles | null {
  if (!mints) return null
  const me = mints.find(m => m.url === url)
  if (!me) return null
  const peers = mints.filter(m => m.online === true && !isTestMint(m.url) && m.url !== url)
  if (peers.length < MIN_PEERS_FOR_PERCENTILE) return null
  const myScore = typeof me.reliabilityScore === 'number' ? me.reliabilityScore : null
  const scored = peers.filter(m => typeof m.reliabilityScore === 'number')
  const myLat = headlineLatencyMs(me)
  const lats = peers.map(m => headlineLatencyMs(m)).filter((v): v is number => typeof v === 'number')
  const score = myScore !== null && scored.length >= MIN_PEERS_FOR_PERCENTILE ? share(scored.filter(m => (m.reliabilityScore as number) < myScore).length, scored.length) : null
  const latency = myLat !== null && lats.length >= MIN_PEERS_FOR_PERCENTILE ? share(lats.filter(v => v > myLat).length, lats.length) : null
  return score === null && latency === null ? null : { score, latency, peers: peers.length }
}
