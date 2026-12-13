import { describe, it, expect } from 'vitest'
import { excusedDurationText, maintenanceExcusedSummary, parseMaintenanceWindows } from '@/utils/maintenanceText'

// The line under Uptime in "How the N is made" (2026-12-13 review, U6).
const NOW = Date.UTC(2026, 11, 13, 12, 0)
const H = 3_600_000
const at = (ms: number) => new Date(ms).toISOString()

describe('maintenanceExcusedSummary', () => {
  it('sums the excused checks (5 minutes each) of windows started in the last 30 days', () => {
    expect(maintenanceExcusedSummary([
      { startsAt: at(NOW - 48 * H), endsAt: at(NOW - 46 * H), excusedChecks: 24 },
      { startsAt: at(NOW - 5 * 24 * H), endsAt: at(NOW - 5 * 24 * H + H), excusedChecks: 16 },
    ], NOW)).toEqual({ minutes: 200, windows: 2 })
  })
  it('no line without an excused check, for upcoming windows or windows older than 30 days', () => {
    expect(maintenanceExcusedSummary([], NOW)).toBeNull()
    expect(maintenanceExcusedSummary([{ startsAt: at(NOW - H), endsAt: at(NOW), excusedChecks: 0 }], NOW)).toBeNull()
    expect(maintenanceExcusedSummary([{ startsAt: at(NOW + H), endsAt: at(NOW + 2 * H), excusedChecks: 3 }], NOW)).toBeNull()
    expect(maintenanceExcusedSummary([{ startsAt: at(NOW - 31 * 24 * H), endsAt: at(NOW - 31 * 24 * H + H), excusedChecks: 3 }], NOW)).toBeNull()
    expect(maintenanceExcusedSummary([{ startsAt: at(NOW - H), endsAt: at(NOW) }], NOW)).toBeNull()
  })
  it('keeps excusedChecks through the parser', () => {
    expect(parseMaintenanceWindows({ windows: [{ startsAt: 'a', endsAt: 'b', excusedChecks: 4 }] })[0]!.excusedChecks).toBe(4)
  })
})

describe('excusedDurationText', () => {
  it.each([[5, '5 min'], [60, '1 h'], [200, '3 h 20 min'], [0, '0 min']])('%i → %s', (m, t) => expect(excusedDurationText(m)).toBe(t))
})

describe('excusedLineText', () => {
  it('singular and plural', async () => {
    const { excusedLineText } = await import('@/utils/maintenanceText')
    expect(excusedLineText(120, 1)).toEqual({ strong: '2 h excused', rest: ' by announced maintenance in the last 30 days (1 window). Failed checks inside a window do not count toward uptime.', link: 'See it in History' })
    expect(excusedLineText(200, 2).link).toBe('See them in History')
  })
})
