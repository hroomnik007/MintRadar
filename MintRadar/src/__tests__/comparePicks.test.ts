import { describe, it, expect } from 'vitest'
import { applyQuickPick, sharesUnits, QUICK_PICK_LABELS, type PickMint } from '@/utils/comparePicks'

// Compare picker quick picks (2026-12-14).
const m = (url: string, over: Partial<PickMint> = {}): PickMint => ({ url, units: ['sat'], reviewCount: 0, latencyMs: null, ...over })
const SORTED = [
  m('a', { reviewCount: 2, latencyMedian24hMs: 300 }),
  m('b', { reviewCount: 9, latencyMs: 50, units: ['sat', 'usd'] }),
  m('c', { reviewCount: 9, latencyMedian24hMs: 120, units: ['usd'] }),
  m('d', { reviewCount: null, latencyMs: null }),
]
const urls = (xs: PickMint[]) => xs.map(x => x.url)

describe('applyQuickPick', () => {
  it('Top score keeps the picker order', () => expect(urls(applyQuickPick('score', SORTED, {}))).toEqual(['a', 'b', 'c', 'd']))
  it('Lowest latency: the 24-hour median, else the last probe; none last', () =>
    expect(urls(applyQuickPick('latency', SORTED, {}))).toEqual(['b', 'c', 'a', 'd']))
  it('Most reviewed, ties keep the score order', () => expect(urls(applyQuickPick('reviews', SORTED, {}))).toEqual(['b', 'c', 'a', 'd']))
  it('Same units: every unit of the base mint', () => {
    expect(urls(applyQuickPick('units', SORTED, { baseUnits: ['sat', 'usd'] }))).toEqual(['b'])
    expect(urls(applyQuickPick('units', SORTED, { baseUnits: ['SAT'] }))).toEqual(['a', 'b', 'd'])
    expect(applyQuickPick('units', SORTED, { baseUnits: [] })).toEqual([])
  })
  it('My watchlist: only watched mints', () => expect(urls(applyQuickPick('watchlist', SORTED, { watched: ['c', 'x'] }))).toEqual(['c']))
  it('sharesUnits needs base units', () => expect(sharesUnits(m('a'), null)).toBe(false))
  it('labels', () => expect(Object.values(QUICK_PICK_LABELS)).toEqual(['Top score', 'Lowest latency', 'Most reviewed', 'Same units', 'My watchlist']))
})
