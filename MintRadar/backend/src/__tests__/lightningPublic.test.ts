import { describe, it, expect } from 'vitest'
import { computeLightningPublic, type LightningRow } from '../lightningPublic.js'

const NOW = Date.parse('2026-12-20T08:00:00Z')
const NODE_A = '03' + 'a'.repeat(64)
const NODE_B = '02' + 'b'.repeat(64)
const HINT = '03' + 'c'.repeat(64)
const row = (o: Partial<LightningRow> & { url: string }): LightningRow => ({
  name: o.url, isTest: false, lnPayee: NODE_A, lnHintNodes: null, lnCheckedAt: '2026-12-20T06:00:00Z', lnNode: null, ...o,
})

describe('computeLightningPublic', () => {
  it('groups by the first route-hint hop, else by the payee, and lists the other mints on the node', () => {
    const r = computeLightningPublic([
      row({ url: 'https://a', name: 'A', lnPayee: NODE_B, lnHintNodes: [HINT] }),
      row({ url: 'https://b', name: 'B', lnPayee: NODE_A, lnHintNodes: [HINT] }),
      row({ url: 'https://c', name: 'C', lnPayee: NODE_A }),
    ], NOW)
    expect(r.mints['https://a']).toMatchObject({ node: HINT, via: 'hint' })
    expect(r.mints['https://a']?.sharedWith).toEqual([{ url: 'https://b', name: 'B' }])
    expect(r.mints['https://c']).toMatchObject({ node: NODE_A, via: 'payee', sharedWith: [] })
  })

  it('leaves out stale, unchecked and payee-less mints, and test mints from sharedWith', () => {
    const r = computeLightningPublic([
      row({ url: 'https://old', lnCheckedAt: '2026-12-01T00:00:00Z' }),
      row({ url: 'https://none', lnPayee: null }),
      row({ url: 'https://never', lnCheckedAt: null }),
      row({ url: 'https://test', isTest: true }),
      row({ url: 'https://real' }),
    ], NOW)
    expect(Object.keys(r.mints).sort()).toEqual(['https://real', 'https://test'])
    expect(r.mints['https://real']?.sharedWith).toEqual([])
  })

  it('carries the public-graph facts, and null when the node was not looked up', () => {
    const r = computeLightningPublic([
      row({ url: 'https://g', lnNode: { inGraph: true, alias: 'ACINQ', capacitySat: 36_111_511_053, channels: 1837, asNumber: 16509, asOrg: 'Amazon.com', country: 'US' } }),
      row({ url: 'https://n', lnPayee: NODE_B }),
    ], NOW)
    expect(r.mints['https://g']).toMatchObject({ inGraph: true, alias: 'ACINQ', channels: 1837, capacitySat: 36_111_511_053, asNumber: 16509, country: 'US' })
    expect(r.mints['https://n']).toMatchObject({ inGraph: null, alias: null, channels: null, capacitySat: null })
  })
})
