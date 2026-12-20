import { describe, it, expect } from 'vitest'
import { rankMintsForQuery } from '@/utils/mintSearchRank'
import type { KnownMint } from '@/hooks/useKnownMints'

const m = (url: string, name: string | null, score: number | null, online = true): KnownMint =>
  ({ url, name, iconUrl: null, degraded: false, online, latencyMs: null, version: null, nutCount: null, tosUrl: null, descriptionLong: null, reliabilityScore: score }) as unknown as KnownMint

describe('rankMintsForQuery', () => {
  const list = [m('https://a.example', 'Alpha Bank', 60), m('https://b.example', 'Bravo Alpha', 90), m('https://alpha.cash', 'Zed', 50), m('https://c.example', 'Gamma', 99)]
  it('ranks names that start with the text first, then contains, then URL, ties by score', () => {
    expect(rankMintsForQuery(list, 'alpha').map(x => x.url)).toEqual(['https://a.example', 'https://alpha.cash', 'https://b.example'])
  })
  it('lists the best-scored online mints for an empty query and nothing for no match', () => {
    expect(rankMintsForQuery([...list, m('https://off.example', 'Off', 100, false)], '  ')[0]!.url).toBe('https://c.example')
    expect(rankMintsForQuery(list, 'zzz')).toEqual([])
  })
})
