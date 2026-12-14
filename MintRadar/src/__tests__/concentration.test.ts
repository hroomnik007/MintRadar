import { describe, it, expect } from 'vitest'
import { hostLabel, shortNodeKey } from '@/utils/concentration'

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
