import { describe, it, expect } from 'vitest'
import { sharedFate, fateSentence, fateSummary, joinNames } from '@/utils/sharedFate'
import type { LightningByMint, MintLightning } from '@/hooks/useLightningPublic'

const ln = (node: string, alias: string | null): MintLightning => ({ node, via: 'hint', inGraph: true, alias, channels: 1, capacitySat: 1, asNumber: null, asOrg: null, country: null, checkedAt: '2026-12-20T00:00:00Z', sharedWith: [] })
const mints = [
  { url: 'https://a', name: 'Forge', netAsn: 14061, netOrg: 'DigitalOcean' },
  { url: 'https://b', name: 'cashu.chat', netAsn: 132203, netOrg: 'Tencent' },
  { url: 'https://c', name: 'NostrFeed Mint', netAsn: 14061, netOrg: 'DigitalOcean' },
  { url: 'https://d', name: 'Other', netAsn: null },
]
const map: LightningByMint = { 'https://a': ln('N1', 'ACINQ'), 'https://b': ln('N1', 'ACINQ'), 'https://c': ln('N1', 'ACINQ'), 'https://d': ln('N2', null) }

describe('sharedFate', () => {
  it('groups mints that share a Lightning node or a hosting network, two or more only', () => {
    const g = sharedFate(mints, map)
    expect(g.map(x => [x.kind, x.label, x.indexes])).toEqual([['node', 'ACINQ', [0, 1, 2]], ['host', 'DigitalOcean', [0, 2]]])
  })
  it('names the node by a short key when it has no alias, and has no groups without data', () => {
    expect(sharedFate(mints.slice(0, 2), { 'https://a': ln('03' + 'a'.repeat(64), null), 'https://b': ln('03' + 'a'.repeat(64), null) })[0]?.label).toBe('03aaaa…aaaa')
    expect(sharedFate(mints, undefined).filter(x => x.kind === 'node')).toEqual([])
  })
  it('the Watchlist strip: one line per kind of shared fact, every group in it (U6, 2026-12-22)', () => {
    const g = sharedFate(mints, map)
    expect(fateSummary(g, mints).map(l => `${l.lead} ${l.text}`)).toEqual([
      'Shared Lightning node: Forge, cashu.chat and NostrFeed Mint (ACINQ). If it goes down, Lightning payments fail on all of its mints.',
      'Shared hosting: Forge and NostrFeed Mint (DigitalOcean). An outage there can take both down.',
    ])
    const two = [...mints.slice(0, 1), mints[2]!, { url: 'x', name: 'X', netAsn: 1, netOrg: 'Cloudflare, Inc.' }, { url: 'y', name: 'Y', netAsn: 1, netOrg: 'Cloudflare' }]
    expect(fateSummary(sharedFate(two, undefined), two)[0]?.text).toBe('Forge and NostrFeed Mint (DigitalOcean), X and Y (Cloudflare). An outage there can take both down.')
    expect(fateSummary([], mints)).toEqual([])
  })
  it('writes one neutral sentence per group', () => {
    const [node] = sharedFate(mints, map)
    expect(fateSentence(node!, mints)).toBe('Forge, cashu.chat and NostrFeed Mint reach Lightning through the same node (ACINQ). If it goes down, deposits and withdrawals fail on all of them.')
    expect(joinNames(['A', 'B'])).toBe('A and B')
  })
})
