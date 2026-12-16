import { describe, expect, it } from 'vitest'
import { outageFigureForPeriod } from '@/utils/historyTimeline'

// HI1 (owner-approved review 2026-12-16): the History outage figure follows the chosen period.
const NOW = Date.parse('2026-12-16T12:00:00Z')
const h = (n: number) => new Date(NOW - n * 3_600_000).toISOString()
const data = {
  sinceLastOutageMs: 2 * 3_600_000, avgRecoveryMs: 30 * 60_000, longestOutageMs: 3_600_000, outageCount: 3,
  outages: [
    { startedAt: h(3), durationMs: 30 * 60_000 },
    { startedAt: h(50), durationMs: 3_600_000 },
    { startedAt: h(20 * 24), durationMs: 20 * 60_000 },
  ],
}

describe('outageFigureForPeriod', () => {
  it('24 hours and 7 days count the outages that overlap the span, with the 30-day count under it', () => {
    expect(outageFigureForPeriod(data, '24h', NOW, 30)).toEqual({ count: 1, label: 'Outage in 24 hours', note: '3 in 30 days' })
    expect(outageFigureForPeriod(data, '7d', NOW, 30)).toEqual({ count: 2, label: 'Outages in 7 days', note: '3 in 30 days' })
  })
  it('30 and 90 days keep the 30-day count and the recovery sentence', () => {
    const f = outageFigureForPeriod(data, '30d', NOW, 30)
    expect(f.count).toBe(3)
    expect(f.label).toBe('Outages in 30 days')
    expect(f.note).toMatch(/to recover on average/)
    expect(outageFigureForPeriod(data, '90d', NOW, 30).label).toBe('Outages in 30 days')
  })
  it('no outage in 30 days: "None in 30 days" under the short spans; no data: the label follows the period', () => {
    expect(outageFigureForPeriod({ ...data, outageCount: 0, outages: [] }, '7d', NOW, 30)).toEqual({ count: 0, label: 'Outages in 7 days', note: 'None in 30 days' })
    expect(outageFigureForPeriod(undefined, '24h', NOW, 30)).toEqual({ count: null, label: 'Outages in 24 hours', note: null })
  })
})
