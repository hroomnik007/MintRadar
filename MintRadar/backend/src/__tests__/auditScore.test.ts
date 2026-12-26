import { describe, it, expect } from 'vitest'
import {
  auditComponent, auditDataState, auditAgeHours, auditFailingCapApplies, auditFailingWindow,
  AUDIT_MIN_SAMPLES, AUDIT_ZERO_FROM_RATE, AUDIT_FAILING_SHARE, AUDIT_FAILING_CAP, AUDIT_MAX_AGE_HOURS, AUDIT_NEUTRAL,
} from '../shared/auditScore.js'

// The audit component is computed from cashu.info's 7-day window stored on mints.audit_cz_*
// (errorsBlamed / swaps7d.all.total / the detail's fetched_at), see auditCzDetail.ts.
const NOW = Date.parse('2026-10-08T12:00:00Z')
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString()
const score = (blamed: number | null, total: number | null, fetchedAt: string | Date | null = hoursAgo(1)) =>
  auditComponent(blamed, total, fetchedAt, NOW)

describe('constants', () => {
  it('has the owner-decided thresholds', () => {
    expect(AUDIT_MIN_SAMPLES).toBe(10)
    expect(AUDIT_MAX_AGE_HOURS).toBe(168)
    expect(AUDIT_NEUTRAL).toBe(12.5)
  })
})

describe('methodology 12 constants', () => {
  it('has the owner-approved values', () => {
    expect(AUDIT_ZERO_FROM_RATE).toBe(0.3)
    expect(AUDIT_FAILING_SHARE).toBe(0.5)
    expect(AUDIT_FAILING_CAP).toBe(39)
  })
})

describe('auditFailingCapApplies', () => {
  const applies = (blamed: number | null, total: number | null, fetchedAt: string | null = hoursAgo(1)) =>
    auditFailingCapApplies(blamed, total, fetchedAt, NOW)
  it('more than half of at least 10 swaps blamed: applies', () => {
    expect(applies(6, 10)).toBe(true)
    expect(applies(7, 12)).toBe(true)
    expect(applies(500, 20)).toBe(true) // clamped to total
  })
  it('exactly half does not apply (more than half is needed)', () => expect(applies(5, 10)).toBe(false))
  it('fewer than 10 swaps does not apply, even when all failed', () => expect(applies(9, 9)).toBe(false))
  it('methodology 15: names the window that applies, the 7 days first', () => {
    const long = { blamed: 30, total: 40, days: 28 }
    expect(auditFailingWindow(7, 12, hoursAgo(1), NOW, long)).toEqual({ blamed: 7, total: 12, days: 7 })
    expect(auditFailingWindow(1, 12, hoursAgo(1), NOW, long)).toEqual({ blamed: 30, total: 40, days: 28 })
    expect(auditFailingWindow(1, 12, hoursAgo(169), NOW, long)).toBeNull()
    expect(auditFailingWindow(1, 12, hoursAgo(1), NOW, null)).toBeNull()
  })
  it('methodology 16: no withdrawal through in the long window applies, whatever the deposits', () => {
    const lnw = { blamed: 24, total: 62, days: 28, withdrawals: 24, withdrawalsOk: 0 }
    const w = (over: object) => auditFailingWindow(6, 14, hoursAgo(1), NOW, { ...lnw, ...over })
    expect(w({})).toEqual({ blamed: 24, total: 24, days: 28, withdrawals: true })
    expect(w({ withdrawals: 10 })?.total).toBe(10)
    expect(w({ withdrawals: 9 })).toBeNull()
    expect(w({ withdrawalsOk: 1 })).toBeNull()
    expect(w({ blamed: 9 })).toBeNull()
    expect(w({ withdrawals: null, withdrawalsOk: null })).toBeNull()
    expect(w({ days: 7 })).toBeNull()
    expect(auditFailingWindow(6, 14, hoursAgo(169), NOW, lnw)).toBeNull()
  })
  it('stale, missing or invalid data does not apply', () => {
    expect(applies(10, 10, hoursAgo(169))).toBe(false)
    expect(applies(10, 10, null)).toBe(false)
    expect(applies(null, 10)).toBe(false)
    expect(applies(-1, 10)).toBe(false)
  })
})

describe('auditComponent', () => {
  it('0 blamed of 12 gives 25', () => expect(score(0, 12)).toBe(25))
  it('0 blamed of exactly 10 gives 25 (the minimum sample size is inclusive)', () => expect(score(0, 10)).toBe(25))
  it('0 blamed of 9 gives neutral 12.5', () => expect(score(0, 9)).toBe(12.5))
  it('1 of 200 (0.5 percent) gives 20', () => expect(score(1, 200)).toBe(20))
  it('1 of 30 (3.3 percent) gives 15', () => expect(score(1, 30)).toBe(15))
  it('1 of 100 (exactly 1 percent) gives 15, not 20', () => expect(score(1, 100)).toBe(15))
  it('5 of 100 (exactly 5 percent) gives 10', () => expect(score(5, 100)).toBe(10))
  it('3 of 10 (exactly 30 percent) gives 0 (methodology 12)', () => expect(score(3, 10)).toBe(0))
  it('29 of 100 gives 5, 30 of 100 gives 0 (methodology 12)', () => {
    expect(score(29, 100)).toBe(5)
    expect(score(30, 100)).toBe(0)
  })
  it('15 of 100 (exactly 15 percent) gives 5', () => expect(score(15, 100)).toBe(5))
  it('1 of 8 gives neutral (fewer than 10 swaps)', () => expect(score(1, 8)).toBe(12.5))
  it('blamed above total is clamped to total', () => {
    expect(score(500, 20)).toBe(0)
    expect(score(500, 20)).toBe(score(20, 20))
  })
  it('null, non-finite and negative inputs give neutral', () => {
    expect(score(null, 100)).toBe(12.5)
    expect(score(0, null)).toBe(12.5)
    expect(score(null, null)).toBe(12.5)
    expect(score(Number.NaN, 100)).toBe(12.5)
    expect(score(0, Number.POSITIVE_INFINITY)).toBe(12.5)
    expect(score(-1, 100)).toBe(12.5)
    expect(score(0, -5)).toBe(12.5)
    expect(auditComponent(undefined, undefined, undefined, NOW)).toBe(12.5)
  })
  it('a missing or unparseable fetched_at gives neutral', () => {
    expect(score(0, 100, null)).toBe(12.5)
    expect(score(0, 100, 'not a date')).toBe(12.5)
  })
  it('age 167 h is scored, 169 h is neutral, 168 h exactly is still scored', () => {
    expect(score(0, 100, hoursAgo(167))).toBe(25)
    expect(score(0, 100, hoursAgo(168))).toBe(25)
    expect(score(0, 100, hoursAgo(169))).toBe(12.5)
  })
  it('a fetched_at in the future is treated as fresh', () => {
    expect(score(0, 100, hoursAgo(-5))).toBe(25)
    expect(auditAgeHours(hoursAgo(-5), NOW)).toBe(0)
  })
  it('accepts a Date (what pg returns for timestamptz)', () => {
    expect(score(0, 100, new Date(NOW - 3_600_000))).toBe(25)
  })
})

describe('auditDataState', () => {
  it('names the reason a mint is or is not scored', () => {
    expect(auditDataState(0, 100, hoursAgo(1), NOW)).toBe('scored')
    expect(auditDataState(0, 9, hoursAgo(1), NOW)).toBe('too-few')
    expect(auditDataState(0, 100, hoursAgo(200), NOW)).toBe('too-old')
    expect(auditDataState(null, null, null, NOW)).toBe('no-data')
    expect(auditDataState(0, 5, hoursAgo(200), NOW)).toBe('too-old')
  })
})


describe('methodology 14: a mint that is down earns no neutral audit points', () => {
  const NOW = Date.parse('2026-12-20T12:00:00Z')
  const old = new Date(NOW - 10 * 86_400_000)
  it('scores 0 for too old or missing data during an outage, neutral otherwise', async () => {
    const { auditPartPoints, AUDIT_NEUTRAL } = await import('../shared/auditScore.js')
    expect(auditPartPoints(0, 50, old, NOW, null, null)).toBe(AUDIT_NEUTRAL)
    expect(auditPartPoints(0, 50, old, NOW, null, null, true)).toBe(0)
    expect(auditPartPoints(null, null, null, NOW, null, null, true)).toBe(0)
    expect(auditPartPoints(0, 50, new Date(NOW - 3600_000), NOW, null, null, true)).toBe(25)
    expect(auditPartPoints(0, 50, old, NOW, null, { ok: 5, total: 5 }, true)).toBe(18)
  })
})
