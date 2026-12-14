import { describe, it, expect } from 'vitest'
import { countryName, ipv4Address, networkLabel, networkRows, tlsLabel, torLabel, torCheckRow } from '@/utils/networkInfo'

describe('ipv4Address', () => {
  it('keeps a plain dotted IPv4 address, drops anything else', () => {
    expect(ipv4Address('188.166.166.165')).toBe('188.166.166.165')
    expect(ipv4Address(null)).toBeNull()
    expect(ipv4Address(undefined)).toBeNull()
    expect(ipv4Address('<img src=x>')).toBeNull()
    expect(ipv4Address('1.2.3')).toBeNull()
    expect(ipv4Address('999.1.1.1')).toBeNull()
    expect(ipv4Address('2a03:b0c0::1')).toBeNull()
  })
})

describe('networkLabel', () => {
  it('the reference: text after the first " - ", cut at the first comma', () => {
    expect(networkLabel(14061, 'DIGITALOCEAN-ASN - DigitalOcean, LLC, US')).toBe('AS14061 DigitalOcean')
  })
  it('without " - " the whole text (still cut at the comma)', () => {
    expect(networkLabel(24940, 'HETZNER-AS')).toBe('AS24940 HETZNER-AS')
    expect(networkLabel(1, 'Foo Networks, Inc.')).toBe('AS1 Foo Networks')
  })
  it('only the first " - " splits', () => {
    expect(networkLabel(7, 'A-AS - Big - Corp')).toBe('AS7 Big - Corp')
  })
  it('caps the name at 48 characters', () => {
    const out = networkLabel(9, `X - ${'n'.repeat(100)}`)!
    expect(out.startsWith('AS9 ')).toBe(true)
    expect(Array.from(out.slice(4))).toHaveLength(48)
    expect(out.endsWith('…')).toBe(true)
  })
  it('number only, name only, nothing', () => {
    expect(networkLabel(14061, undefined)).toBe('AS14061')
    expect(networkLabel(undefined, 'Name - Foo')).toBe('Foo')
    expect(networkLabel(undefined, undefined)).toBeNull()
    expect(networkLabel(undefined, '  ')).toBeNull()
  })
  it('an address-looking name is just text', () => {
    expect(networkLabel(1, '203.0.113.7 - 2001:db8::1')).toBe('AS1 2001:db8::1')
  })
})

describe('countryName', () => {
  it('English names with the code as fallback', () => {
    expect(countryName('US')).toBe('United States')
    expect(countryName('DE')).toBe('Germany')
    expect(countryName('CZ')).toBe('Czechia')
    expect(countryName('ZZ')).toBe('ZZ')
  })
  it('anything but two capital letters is not a country', () => {
    for (const bad of ['us', 'USA', '<b>', '', undefined, '1A']) expect(countryName(bad as string | undefined)).toBeNull()
  })
})

describe('torLabel', () => {
  it('wording and unknown', () => {
    expect(torLabel(true)).toBe('Onion address available')
    expect(torLabel(false)).toBe('No onion address')
    expect(torLabel(undefined)).toBeNull()
  })
})

describe('networkRows', () => {
  const base = { ipAddress: '188.166.166.165', netAsn: 14061, netOrg: 'DigitalOcean, LLC', netCountry: 'US', hasOnion: false, online: true }
  it('all rows for a fully measured mint', () => {
    expect(networkRows(base)).toEqual({ ip: '188.166.166.165', network: 'AS14061 DigitalOcean', country: { name: 'United States' }, tor: 'No onion address', tls: null })
  })
  it('onion flag', () => {
    expect(networkRows({ ...base, hasOnion: true })?.tor).toBe('Onion address available')
    expect(networkRows({ ...base, hasOnion: null })?.tor).toBeNull()
  })
  it('nothing measured yet: no card', () => {
    expect(networkRows(null)).toBeNull()
    expect(networkRows(undefined)).toBeNull()
    expect(networkRows({ online: true })).toBeNull()
  })
  it('an offline mint without an address says Offline; an address wins; an online one stays hidden', () => {
    expect(networkRows({ online: false })).toEqual({ ip: 'Not resolved', network: null, country: null, tor: null, tls: null })
    expect(networkRows({ online: false, ipAddress: '188.166.166.165' })?.ip).toBe('188.166.166.165')
  })
  it('hostile strings stay strings and a hostile country is hidden', () => {
    const r = networkRows({ netAsn: 1, netOrg: '<img src=x onerror=alert(1)>', netCountry: '<b>' })!
    expect(r.network).toBe('AS1 <img src=x onerror=alert(1)>')
    expect(r.country).toBeNull()
  })
})

describe('tlsLabel (2026-12-10)', () => {
  const NOW = Date.parse('2026-12-10T12:00:00Z')
  it('plain date far from the end, days and amber within 14 days, expired', () => {
    expect(tlsLabel('2027-03-01T00:00:00Z', NOW)).toEqual({ text: 'Valid until 1 Mar 2027', soon: false })
    expect(tlsLabel('2026-12-19T13:00:00Z', NOW)).toEqual({ text: 'Valid until 19 Dec 2026 (in 9 days)', soon: true })
    expect(tlsLabel('2026-12-11T13:00:00Z', NOW)).toEqual({ text: 'Valid until 11 Dec 2026 (in 1 day)', soon: true })
    expect(tlsLabel('2026-12-10T20:00:00Z', NOW)).toEqual({ text: 'Valid until 10 Dec 2026 (within a day)', soon: true })
    expect(tlsLabel('2026-12-01T00:00:00Z', NOW)).toEqual({ text: 'Expired on 1 Dec 2026', soon: true })
    expect(tlsLabel(null, NOW)).toBeNull()
    expect(tlsLabel('soon', NOW)).toBeNull()
  })
  it('networkRows carries it; a date alone is enough for the card', () => {
    expect(networkRows({ tlsExpiresAt: '2027-03-01T00:00:00Z' }, NOW)?.tls).toEqual({ text: 'Valid until 1 Mar 2027', soon: false })
  })
})

describe('torCheckRow (Over Tor)', () => {
  const NOW = Date.parse('2026-12-14T12:00:00Z')
  const t = { ok: 29, total: 30, lastOk: true, lastAt: '2026-12-14T10:00:00Z', lastLatencyMs: 2412 }
  it('reachable with the latency and the 7-day count', () => {
    expect(torCheckRow(t, NOW)).toEqual({ ok: true, text: 'Reachable · 2.4 s', sub: '29 of 30 checks in 7 days · last 2 h ago' })
  })
  it('not reachable; minutes and days', () => {
    expect(torCheckRow({ ...t, lastOk: false, lastLatencyMs: null, lastAt: '2026-12-14T11:55:00Z' }, NOW))
      .toEqual({ ok: false, text: 'Not reachable', sub: '29 of 30 checks in 7 days · last 5 min ago' })
    expect(torCheckRow({ ...t, ok: 1, total: 1, lastAt: '2026-12-11T12:00:00Z' }, NOW)?.sub).toBe('1 of 1 check in 7 days · last 3 days ago')
  })
  it('null when missing or malformed', () => {
    expect(torCheckRow(null, NOW)).toBeNull()
    expect(torCheckRow({ ...t, total: 0 }, NOW)).toBeNull()
    expect(torCheckRow({ ...t, ok: 31 }, NOW)).toBeNull()
    expect(torCheckRow({ ...t, lastAt: 'x' }, NOW)).toBeNull()
  })
  it('networkRows adds it only for a mint with an onion address', () => {
    expect(networkRows({ hasOnion: true, torCheck: t }, NOW)?.torCheck?.text).toBe('Reachable · 2.4 s')
    expect(networkRows({ hasOnion: false, torCheck: t }, NOW)?.torCheck).toBeUndefined()
  })
})
