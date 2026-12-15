import { describe, it, expect } from 'vitest'
import { hostLabel, lnProgressText, mempoolNodeUrl, nodeSizeText, shortNodeKey } from '@/utils/concentration'

describe('hostLabel', () => {
  it('drops company suffixes', () => {
    expect(hostLabel('Cloudflare, Inc.', 13335)).toBe('Cloudflare')
    expect(hostLabel('Hetzner Online GmbH', 24940)).toBe('Hetzner Online')
    expect(hostLabel('DigitalOcean, LLC', 14061)).toBe('DigitalOcean')
    expect(hostLabel('OVH SAS', 16276)).toBe('OVH')
    expect(hostLabel('Hostinger International Limited', 47583)).toBe('Hostinger International')
  })
  it('falls back to the AS number', () => {
    expect(hostLabel(null, 64500)).toBe('AS64500')
    expect(hostLabel('  ', 64500)).toBe('AS64500')
  })
})

describe('shortNodeKey', () => {
  it('keeps the first and last four digits', () => {
    expect(shortNodeKey('03a1' + '0'.repeat(58) + '9f2c')).toBe('03a1…9f2c')
    expect(shortNodeKey('short')).toBe('short')
  })
})
describe('mempoolNodeUrl', () => {
  it('links only a well-formed node key', () => {
    const k = '03' + 'ab'.repeat(32)
    expect(mempoolNodeUrl(k)).toBe(`https://mempool.space/lightning/node/${k}`)
    expect(mempoolNodeUrl('03ab/../x')).toBeNull()
    expect(mempoolNodeUrl('04' + 'ab'.repeat(32))).toBeNull()
  })
})

describe('nodeSizeText', () => {
  it('channels and capacity, BTC from 0.01 BTC, sats below', () => {
    expect(nodeSizeText({ inGraph: true, alias: null, capacitySat: 297713563, channels: 28 })).toBe('28 channels · 2.98 BTC')
    expect(nodeSizeText({ inGraph: true, alias: null, capacitySat: 500000, channels: 1 })).toBe('1 channel · 500,000 sat')
    expect(nodeSizeText({ inGraph: true, alias: null, capacitySat: null, channels: null })).toBeNull()
  })
})

describe('lnProgressText', () => {
  it('says how many online mints the daily Lightning check reached while not all are done', () => {
    expect(lnProgressText(2, 46)).toBe('Checked 2 of 46 online mints so far. Each mint is checked once a day.')
    expect(lnProgressText(46, 46)).toBeNull()
    expect(lnProgressText(2, undefined)).toBeNull()
    expect(lnProgressText(0, 0)).toBeNull()
  })
})
