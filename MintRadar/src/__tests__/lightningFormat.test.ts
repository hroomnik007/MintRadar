import { describe, it, expect } from 'vitest'
import { formatCapacityBtc, mempoolNodeUrl, nodeHosting, nodeName, shortNodeKey } from '@/utils/lightningFormat'

describe('lightningFormat', () => {
  it('formats capacity in BTC with the precision the size needs', () => {
    expect(formatCapacityBtc(36_111_511_053)).toBe('361 BTC')
    expect(formatCapacityBtc(30_220_525)).toBe('0.30 BTC')
    expect(formatCapacityBtc(210_000)).toBe('0.0021 BTC')
    expect(formatCapacityBtc(null)).toBeNull()
    expect(formatCapacityBtc(0)).toBeNull()
  })
  it('names a node by alias, else by its short key', () => {
    const node = '03864e' + 'a'.repeat(58) + '3f8f'
    expect(shortNodeKey(node)).toBe('03864e…3f8f')
    expect(nodeName({ alias: 'ACINQ', node })).toBe('ACINQ')
    expect(nodeName({ alias: '  ', node })).toBe('03864e…3f8f')
  })
  it('writes the hosting line only when the network is known', () => {
    expect(nodeHosting({ asNumber: 16509, asOrg: 'Amazon.com', country: 'US' })).toBe('Amazon.com · AS16509 · US')
    expect(nodeHosting({ asNumber: null, asOrg: null, country: null })).toBeNull()
  })
  it('links to mempool.space only for a well-formed node key', () => {
    expect(mempoolNodeUrl('03' + 'a'.repeat(64))).toBe(`https://mempool.space/lightning/node/03${'a'.repeat(64)}`)
    expect(mempoolNodeUrl('javascript:alert(1)')).toBeNull()
  })
})
