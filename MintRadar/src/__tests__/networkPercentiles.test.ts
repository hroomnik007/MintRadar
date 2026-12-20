import { describe, it, expect } from 'vitest'
import { networkPercentiles } from '@/utils/networkPercentiles'
import type { KnownMint } from '@/hooks/useKnownMints'

const m = (i: number, score: number, lat: number): KnownMint =>
  ({ url: `https://m${i}.example`, name: `M${i}`, online: true, reliabilityScore: score, latencyMs: lat, avgLatencyMs: lat }) as unknown as KnownMint

describe('networkPercentiles', () => {
  const list = Array.from({ length: 12 }, (_, i) => m(i, 50 + i * 4, 100 + i * 50))
  it('shares of the other mints this one beats', () => {
    const p = networkPercentiles(list, 'https://m11.example')
    expect(p?.score).toBe(100)
    expect(p?.peers).toBe(11)
    const low = networkPercentiles(list, 'https://m0.example')
    expect(low?.score).toBe(0)
  })
  it('returns null for a small network or an unknown mint', () => {
    expect(networkPercentiles(list.slice(0, 5), 'https://m1.example')).toBeNull()
    expect(networkPercentiles(list, 'https://nope.example')).toBeNull()
    expect(networkPercentiles(undefined, 'https://m1.example')).toBeNull()
  })
})
