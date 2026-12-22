import { describe, it, expect } from 'vitest'
import type { KnownMint } from '@/hooks/useKnownMints'
import { compareMintsForSort, type MintSortKey, type SortDir } from '@/utils/mintSort'
import { headlineLatencyMs } from '@/utils/mintFormatting'

const mk = (name: string, o: Partial<KnownMint>): KnownMint => ({ url: `https://${name}.example`, name, online: true, ...o } as KnownMint)
const A = mk('a', { reviewAvgRating: 4.9, reviewRatedCount: 30, reviewCount: 30, latencyMs: 300 })
const B = mk('b', { reviewAvgRating: 3.0, reviewRatedCount: 30, reviewCount: 5, latencyMs: 100 })
const U = mk('u', { reviewAvgRating: null, reviewCount: 0, latencyMs: null })
const OFF = mk('off', { online: false, reviewAvgRating: null, reviewCount: null, latencyMs: 50 })

const order = (key: MintSortKey, dir: SortDir) =>
  [U, OFF, B, A].slice().sort((x, y) => compareMintsForSort(x, y, key, dir, m => m.name ?? '')).map(m => m.name)

describe('compareMintsForSort', () => {
  it('reliability: offline mints after every online one in both directions, sorted among themselves (U1, 2026-12-22)', () => {
    const list = [mk('off40', { online: false, reliabilityScore: 40 }), mk('on70', { reliabilityScore: 70 }), mk('off88', { online: false, reliabilityScore: 88 }), mk('new', { reliabilityScore: null }), mk('on90', { reliabilityScore: 90 }), mk('offnone', { online: false, reliabilityScore: null })]
    const by = (dir: SortDir) => list.slice().sort((x, y) => compareMintsForSort(x, y, 'reliability', dir, m => m.name ?? '')).map(m => m.name)
    expect(by('desc')).toEqual(['on90', 'on70', 'new', 'off88', 'off40', 'offnone'])
    expect(by('asc')).toEqual(['new', 'on70', 'on90', 'offnone', 'off40', 'off88'])
  })
  it('rating: unrated mints last in both directions', () => {
    expect(order('rating', 'desc')).toEqual(['a', 'b', 'u', 'off'])
    expect(order('rating', 'asc')).toEqual(['b', 'a', 'u', 'off'])
  })
  it('review count: mints without reviews last in both directions', () => {
    expect(order('reviewCount', 'desc')).toEqual(['a', 'b', 'u', 'off'])
    expect(order('reviewCount', 'asc')).toEqual(['b', 'a', 'u', 'off'])
  })
  it('latency: offline or unmeasured mints last in both directions', () => {
    expect(order('latency', 'asc')).toEqual(['b', 'a', 'u', 'off'])
    expect(order('latency', 'desc')).toEqual(['a', 'b', 'u', 'off'])
  })
  it('latency sorts by the 24 h median, not by one probe; the latest probe only when there is no median', () => {
    // C had one slow probe (900 ms) but a 120 ms median; D a fast last probe (80 ms) but a 400 ms median.
    const C = mk('c', { latencyMs: 900, latencyMedian24hMs: 120 })
    const D = mk('d', { latencyMs: 80, latencyMedian24hMs: 400 })
    const E = mk('e', { latencyMs: 200 })
    const sorted = [D, E, C].sort((x, y) => compareMintsForSort(x, y, 'latency', 'asc', m => m.name ?? '')).map(m => m.name)
    expect(sorted).toEqual(['c', 'e', 'd'])
    expect([headlineLatencyMs(C), headlineLatencyMs(D), headlineLatencyMs(E)]).toEqual([120, 400, 200])
    expect(headlineLatencyMs({ latencyMs: null, latencyMedian24hMs: null })).toBeNull()
  })
  it('name flips with the direction', () => {
    expect(order('name', 'asc')).toEqual(['a', 'b', 'off', 'u'])
    expect(order('name', 'desc')).toEqual(['u', 'off', 'b', 'a'])
  })
})
