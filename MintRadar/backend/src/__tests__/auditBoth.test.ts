import { describe, it, expect } from 'vitest'
import { auditBothOf, combineAudits, readImfSums, type AuditFigures } from '../auditBoth.js'
import type { ImfSums } from '../auditImf.js'
import { auditFailingWindow, auditPartPoints } from '../shared/auditScore.js'

const NOW = Date.parse('2026-12-25T00:00:00Z')
const FRESH = new Date(NOW - 3_600_000).toISOString()
const OLD = new Date(NOW - 169 * 3_600_000).toISOString()
const cz = (blamed: number | null, total: number | null, long: Partial<AuditFigures['long']> = {}, fetchedAt: string | null = FRESH): AuditFigures =>
  ({ blamed, total, fetchedAt, long: { blamed: null, total: null, days: null, withdrawals: null, withdrawalsOk: null, ...long } })
const imf = (over: Partial<ImfSums> = {}): ImfSums =>
  ({ total: 0, ok: 0, blamed: 0, failedDeposits: 0, failedWithdrawals: 0, longTotal: 0, longOk: 0, longBlamed: 0, longWithdrawals: 0, longWithdrawalsOk: 0, ...over })
const both = (c: AuditFigures, i: ImfSums | null, down = false, at: string | null = FRESH, quotes: { ok: number; total: number } | null = null) => combineAudits(c, i, at, quotes, down, NOW)
const points = (f: AuditFigures, down = false) => auditPartPoints(f.blamed, f.total, f.fetchedAt, NOW, f.long, null, down)

describe('combineAudits (methodology 17)', () => {
  it('adds both windows and the withdrawals', () => {
    const r = both(cz(0, 18, { blamed: 2, total: 69, days: 28, withdrawals: 30, withdrawalsOk: 29 }), imf({ total: 6, blamed: 1, longTotal: 22, longBlamed: 3, longWithdrawals: 10, longWithdrawalsOk: 8 }))
    expect(r).toEqual({ blamed: 1, total: 24, fetchedAt: FRESH, long: { blamed: 5, total: 91, days: 28, withdrawals: 40, withdrawalsOk: 37 } })
  })
  it('a shorter or missing cashu.info window still gives a 28-day sum', () => {
    expect(both(cz(1, 4, { blamed: 1, total: 9, days: 14 }), imf({ longTotal: 5 })).long).toMatchObject({ blamed: 1, total: 14, days: 28, withdrawals: null })
    expect(both(cz(1, 4), imf({ longTotal: 8 })).long).toMatchObject({ blamed: 1, total: 12, days: 28 })
  })
  it('cashu.info alone when IMF has nothing usable', () => {
    const c = cz(0, 20)
    expect(both(c, null)).toBe(c)
    expect(both(c, imf())).toBe(c)
    expect(both(c, imf({ longTotal: 12 }), false, OLD)).toBe(c)
    expect(both(c, imf({ longTotal: 12 }), false, null)).toBe(c)
  })
  it('IMF alone when cashu.info has nothing usable, but only with enough swaps to score', () => {
    expect(both(cz(null, null, {}, null), imf({ total: 4, longTotal: 18 }))).toMatchObject({ blamed: 0, total: 4, long: { total: 18, days: 28 } })
    expect(both(cz(5, 50, {}, OLD), imf({ longTotal: 10 })).long.total).toBe(10)
    const c = cz(null, null, {}, null)
    expect(both(c, imf({ longTotal: 9, longBlamed: 9 }))).toBe(c) // the own quote check still stands in
  })
  it('while a mint is down IMF can lower the part, never raise it', () => {
    const c = cz(0, 0)
    expect(points(both(c, imf({ longTotal: 20 }), false))).toBe(25)
    expect(both(c, imf({ longTotal: 20 }), true)).toBe(c)
    const good = cz(0, 20)
    expect(points(both(good, imf({ total: 10, blamed: 10, longTotal: 10, longBlamed: 10 }), true), true)).toBe(0)
    const capped = cz(12, 20) // most swaps failed: 40 good IMF swaps must not end the cap
    expect(both(capped, imf({ total: 40, longTotal: 40 }), true)).toBe(capped)
  })
  it('the cap follows the sums', () => {
    const r = both(cz(0, 0, { blamed: 1, total: 1, days: 28 }), imf({ total: 10, blamed: 8, longTotal: 18, longBlamed: 14 }))
    expect(auditFailingWindow(r.blamed, r.total, r.fetchedAt, NOW, r.long)).toEqual({ blamed: 8, total: 10, days: 7 })
  })
})

it('readImfSums refuses anything malformed', () => {
  expect(readImfSums(imf({ total: 3 }))).toEqual(imf({ total: 3 }))
  for (const bad of [null, 'x', [], {}, { ...imf(), blamed: -1 }, { ...imf(), ok: '2' }]) expect(readImfSums(bad)).toBeNull()
})

describe('auditBothOf', () => {
  const row = (over: Record<string, unknown> = {}) => ({
    audit_cz_total: 16, audit_cz_blamed: 0, audit_cz_fetched_at: new Date(FRESH), audit_cz_long_total: 60, audit_cz_long_blamed: 1, audit_cz_long_days: 28, audit_cz_long_ok: 58,
    audit_directions_json: { asDest: { failed: 1 }, asSource: { failed: 2 } }, audit_imf: null, audit_imf_fetched_at: null, score_breakdown: null, ...over,
  })
  it('cashu.info alone', () => {
    expect(auditBothOf(row(), NOW)).toMatchObject({ blamed: 0, total: 16, fetchedAt: FRESH, ok: 13, longOk: 58, failedDeposits: 1, failedWithdrawals: 2 })
  })
  it('both, and IMF alone', () => {
    const i = { audit_imf: imf({ total: 8, ok: 6, blamed: 1, failedDeposits: 2, longTotal: 20, longOk: 17, longBlamed: 1 }), audit_imf_fetched_at: new Date(FRESH) }
    expect(auditBothOf(row(i), NOW)).toMatchObject({ blamed: 1, total: 24, ok: 19, longOk: 75, failedDeposits: 3, failedWithdrawals: 2 })
    expect(auditBothOf(row({ ...i, audit_cz_total: null, audit_cz_blamed: null, audit_cz_fetched_at: null, audit_directions_json: null }), NOW)).toMatchObject({ total: 8, ok: 6, longOk: 17, failedDeposits: 2 })
  })
  it('nothing stored: only nulls', () => {
    expect(auditBothOf({}, NOW)).toMatchObject({ blamed: null, total: null, fetchedAt: null, ok: null, longOk: null })
  })
})
