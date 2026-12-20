import { describe, it, expect } from 'vitest'
import { networkNutMedian } from '@/utils/networkNutMedian'
import type { KnownMint } from '@/hooks/useKnownMints'

const mint = (nuts: string[], o: Partial<KnownMint> = {}): KnownMint => ({
  url: 'https://x' + Math.random(), name: null, iconUrl: null, degraded: false, online: true, latencyMs: null, version: null, nutCount: null, tosUrl: null, descriptionLong: null,
  nutsLimits: Object.fromEntries(nuts.map(n => [n, { supported: true }])), ...o,
})
describe('networkNutMedian', () => {
  it('is the median over online, non-archived mints, and null for a tiny network', () => {
    const base = [mint(['4']), mint(['4', '5']), mint(['4', '5', '7']), mint(['4', '5', '7', '8']), mint(['4', '5', '7', '8', '9'])]
    expect(networkNutMedian(base)).toBe(3)
    expect(networkNutMedian([...base, mint(['4'], { online: false }), mint(['4'], { archived: true })])).toBe(3)
    expect(networkNutMedian(base.slice(0, 3))).toBeNull()
    expect(networkNutMedian(undefined)).toBeNull()
  })
})
