import { describe, it, expect, vi } from 'vitest'
vi.mock('../db.js', () => ({ pool: { query: vi.fn() } }))
vi.mock('../knownMintsSnapshot.js', () => ({ loadKnownMints: vi.fn() }))
vi.mock('../routes/stats.js', () => ({ stats: { get: vi.fn() } }))
import { networkFigures, scoreReasons } from '../networkDaily.js'

describe('networkFigures (same definitions as the Stats tiles)', () => {
  it('counts online, averages the 24 h uptime of non-degraded mints rounded down, counts mints below 100 %', () => {
    const f = networkFigures([
      { online: true, degraded: false, uptimePct24hExact: 100 },
      { online: true, degraded: false, uptimePct24h: 99, uptimePct24hExact: 98.6 },
      { online: false, degraded: true, uptimePct24h: 0 },
      { online: false, degraded: false, uptimePct24h: null },
    ])
    expect(f).toEqual({ tracked: 4, online: 2, avgUptime24h: 99.3, failedCheck: 1 })
  })
  it('has no average without a figure', () => {
    expect(networkFigures([{ online: false, degraded: true }]).avgUptime24h).toBeNull()
  })
})

describe('scoreReasons', () => {
  it('names the components that moved, biggest first, at most two, and ignores changes under a point', () => {
    const r = scoreReasons({ uptime: 40, audit: 25, nuts: 15, version: 15, contact: 5, caps: 0 }, { uptime: 10, audit: 10, nuts: 14.8, version: 12, contact: 5, caps: 0 })
    expect(r).toEqual([{ part: 'uptime', delta: -30 }, { part: 'audit', delta: -15 }])
  })
  it('is empty without both rows', () => {
    expect(scoreReasons(null, { uptime: 1 })).toEqual([])
  })
})
