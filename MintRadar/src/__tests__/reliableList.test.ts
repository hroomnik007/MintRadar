import { describe, it, expect } from 'vitest'
import { failedChecks, missingCheckText, reliableLists, RELIABLE_CHECKS, ALMOST_MAX, type ReliableInput } from '@/utils/reliableList'
import { MIN_RECOMMENDATION_AGE_DAYS, MAX_RECOMMENDATION_PROBE_AGE_HOURS, MIN_RECOMMENDATION_UPTIME_30D_PCT } from '@/utils/reliabilityScore'

// /reliable (2026-12-14): every check, the "almost there" rule and its sentences.
const NOW = Date.parse('2026-12-14T12:00:00Z')
const H = 3_600_000
const D = 24 * H
const good = (over: Partial<ReliableInput> = {}): ReliableInput => ({
  url: 'https://good.example', online: true, reliabilityScore: 90, lastCheckedAt: new Date(NOW - 10 * 60_000).toISOString(),
  discoveredAt: new Date(NOW - 60 * D).toISOString(), uptimePct30dExact: 99.5,
  auditCzBlamed: 0, auditCzTotal: 12, auditCzFetchedAt: new Date(NOW - H).toISOString(), ...over,
})

describe('failedChecks', () => {
  it('a mint that passes everything misses nothing', () => expect(failedChecks(good(), NOW)).toEqual([]))
  it('each check on its own edge', () => {
    expect(failedChecks(good({ lastCheckedAt: new Date(NOW - MAX_RECOMMENDATION_PROBE_AGE_HOURS * H - 1).toISOString() }), NOW)).toEqual(['fresh'])
    expect(failedChecks(good({ online: false }), NOW)).toEqual(['fresh'])
    expect(failedChecks(good({ discoveredAt: new Date(NOW - (MIN_RECOMMENDATION_AGE_DAYS * D - 1)).toISOString() }), NOW)).toEqual(['age'])
    expect(failedChecks(good({ uptimePct30dExact: MIN_RECOMMENDATION_UPTIME_30D_PCT - 0.01 }), NOW)).toEqual(['uptime'])
    expect(failedChecks(good({ uptimePct30dExact: MIN_RECOMMENDATION_UPTIME_30D_PCT }), NOW)).toEqual([])
    expect(failedChecks(good({ auditCzBlamed: 1 }), NOW)).toEqual(['noBlamed'])
  })
  it('a blamed swap in stale data (older than 168 h) does not count; no audit data at all passes', () => {
    expect(failedChecks(good({ auditCzBlamed: 3, auditCzFetchedAt: new Date(NOW - 169 * H).toISOString() }), NOW)).toEqual([])
    expect(failedChecks(good({ auditCzBlamed: null, auditCzTotal: null, auditCzFetchedAt: null }), NOW)).toEqual([])
  })
  it('the five checks are listed in that order', () => expect(RELIABLE_CHECKS.map(c => c.id)).toEqual(['fresh', 'age', 'uptime', 'notTest', 'noBlamed']))
})

describe('missingCheckText', () => {
  it('says what the mint has and what the check needs', () => {
    expect(missingCheckText(good({ lastCheckedAt: new Date(NOW - 4 * H - 5).toISOString() }), 'fresh', NOW)).toBe('Last check 4 h ago, needs one within 3 h')
    expect(missingCheckText(good({ discoveredAt: new Date(NOW - 9 * D).toISOString() }), 'age', NOW)).toBe('Tracked for 9 days, needs 14')
    expect(missingCheckText(good({ discoveredAt: new Date(NOW - 1 * D).toISOString() }), 'age', NOW)).toBe('Tracked for 1 day, needs 14')
    expect(missingCheckText(good({ uptimePct30dExact: 93.18 }), 'uptime', NOW)).toBe('Uptime 93.1 % over 30 days, needs 95 %')
    expect(missingCheckText(good({ uptimePct30dExact: null }), 'uptime', NOW)).toBe('No 30-day uptime yet, needs 95 %')
    expect(missingCheckText(good({ auditCzBlamed: 2 }), 'noBlamed', NOW)).toBe("2 of 12 test swaps failed on the mint's side this week")
  })
})

describe('reliableLists', () => {
  it('pass ranked by score; almost = online, scored, exactly one check short; offline, test and unscored mints left out', () => {
    const mints = [
      good({ url: 'https://a.example', reliabilityScore: 80 }),
      good({ url: 'https://b.example', reliabilityScore: 95 }),
      good({ url: 'https://c.example', reliabilityScore: 88, uptimePct30dExact: 90 }),
      good({ url: 'https://d.example', reliabilityScore: 70, uptimePct30dExact: 90, auditCzBlamed: 1 }), // two checks short
      good({ url: 'https://e.example', reliabilityScore: 99, online: false }), // offline: never almost
      good({ url: 'https://f.example', reliabilityScore: null }),
      good({ url: 'https://testnut.cashu.space', reliabilityScore: 99 }),
    ]
    const r = reliableLists(mints, NOW)
    expect(r.pass.map(m => m.url)).toEqual(['https://b.example', 'https://a.example'])
    expect(r.almost.map(a => [a.mint.url, a.check])).toEqual([['https://c.example', 'uptime']])
  })
  it(`at most ${ALMOST_MAX} under "Almost there"`, () => {
    const many = Array.from({ length: ALMOST_MAX + 3 }, (_, i) => good({ url: `https://m${i}.example`, uptimePct30dExact: 90 }))
    expect(reliableLists(many, NOW).almost).toHaveLength(ALMOST_MAX)
  })
})
