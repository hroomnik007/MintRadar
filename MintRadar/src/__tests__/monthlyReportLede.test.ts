import { describe, it, expect } from 'vitest'
import { reportLede, mergeUpgrades, type LedePart } from '@/utils/monthlyReport'

// The opening sentence of a report page (one since 2026-12-22) and the one-row-per-mint upgrades (docs/claude/monthly-reports.md, owner
// 2026-12-01, points 1 and 8 of ~/Claude/refs/mintradar-report-polish-1201).

const text = (parts: LedePart[]) => parts.map(p => (typeof p === 'string' ? p : p.strong)).join('')
const base = {
  month: '2026-11', prevMonth: '2026-10', baseline: false,
  network: { liveCount: 46, avgUptimePct: 97.1, mintsAt999: 21 },
  prev: { liveCount: 50, avgUptimePct: 91.7, mintsAt999: 29 },
}

describe('reportLede', () => {
  const net = (liveCount: number, avgUptimePct: number | null, mintsAt999: number) => ({ liveCount, avgUptimePct, mintsAt999 })
  it('November 2026: uptime up, mints at 99.9% down, so "but only"', () => {
    expect(text(reportLede(base))).toBe('Average uptime rose to 97.1%, but only 21 mints held 99.9% or better.')
  })
  it('the figures are the bold parts', () => {
    expect(reportLede(base).filter(p => typeof p !== 'string')).toEqual([{ strong: '97.1%' }, { strong: '21' }])
  })
  it('uptime down and mints at 99.9% up: "but"; same direction: "and"', () => {
    expect(text(reportLede({ ...base, network: net(50, 90, 30) }))).toBe('Average uptime fell to 90%, but 30 mints held 99.9% or better.')
    expect(text(reportLede({ ...base, network: net(51, 95, 31) }))).toBe('Average uptime rose to 95%, and 31 mints held 99.9% or better.')
  })
  it('no change: "held at"', () => {
    expect(text(reportLede({ ...base, network: net(50, 91.7, 29) }))).toBe('Average uptime held at 91.7%, and 29 mints held 99.9% or better.')
  })
  it('a baseline month has no comparison', () => {
    expect(text(reportLede({ ...base, baseline: true, prev: null }))).toBe('Live mints averaged 97.1% uptime and 21 were at 99.9% or better.')
  })
  it('no uptime in the document: the mint count alone', () => {
    expect(text(reportLede({ ...base, network: net(46, null, 0) }))).toBe('46 mints answered in November.')
  })
})

describe('mergeUpgrades', () => {
  const u = (url: string, from: string, to: string, at: string, software?: string) => ({ url, name: url, from, to, at, ...(software ? { software } : {}) })
  it('one row per mint: first version, last version, steps, first date; Nutshell before cdk-mintd', () => {
    const rows = mergeUpgrades([
      u('cdk', '0.18.2', '0.18.3', '2026-11-02T00:00:00Z', 'cdk-mintd'),
      u('cz', '0.22.0', '0.22.1', '2026-11-03T05:00:00Z', 'Nutshell'),
      u('cz', '0.21.0', '0.22.0', '2026-11-03T01:00:00Z', 'Nutshell'),
      u('other', '1', '2', '2026-11-01T00:00:00Z'),
    ])
    expect(rows.map(r => [r.url, r.from, r.to, r.steps, r.at])).toEqual([
      ['cz', '0.21.0', '0.22.1', 2, '2026-11-03T01:00:00Z'],
      ['cdk', '0.18.2', '0.18.3', 1, '2026-11-02T00:00:00Z'],
      ['other', '1', '2', 1, '2026-11-01T00:00:00Z'],
    ])
  })
})
