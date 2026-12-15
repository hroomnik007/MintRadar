import { describe, it, expect } from 'vitest'
import { reportLede, mergeUpgrades, type LedePart } from '@/utils/monthlyReport'

// The opening sentences of a report page and the one-row-per-mint upgrades (docs/claude/monthly-reports.md, owner
// 2026-12-01, points 1 and 8 of ~/Claude/refs/mintradar-report-polish-1201).

const text = (parts: LedePart[]) => parts.map(p => (typeof p === 'string' ? p : p.strong)).join('')
const outage = { url: 'https://r.example', name: 'RoutstrMint', longestMs: 1_524_587_358, startedAt: '2026-11-13T08:30:12.642Z', ongoing: true }
const base = {
  month: '2026-11', prevMonth: '2026-10', baseline: false,
  network: { liveCount: 46, avgUptimePct: 97.1, mintsAt999: 21 },
  prev: { liveCount: 50, avgUptimePct: 91.7, mintsAt999: 29 },
  outages: [outage],
}

describe('reportLede', () => {
  it('November 2026: uptime up, mints at 99.9% down, so "but only"', () => {
    expect(text(reportLede(base))).toBe('46 mints answered in November, 4 fewer than in October. Average uptime rose to 97.1%, but only 21 mints held 99.9% or better, down from 29. RoutstrMint had the longest outage: it stopped answering on 13 November and was still down at the month\'s end.')
  })
  it('the figures are the bold parts', () => {
    expect(reportLede(base).filter(p => typeof p !== 'string')).toEqual([{ strong: '46 mints' }, { strong: '97.1%' }, { strong: '21' }])
  })
  it('uptime down and mints at 99.9% up: "but"; same direction: "and"', () => {
    expect(text(reportLede({ ...base, network: { liveCount: 50, avgUptimePct: 90, mintsAt999: 30 } }))).toContain('as many as in October. Average uptime fell to 90%, but 30 mints held 99.9% or better, up from 29.')
    expect(text(reportLede({ ...base, network: { liveCount: 51, avgUptimePct: 95, mintsAt999: 31 } }))).toContain('1 more than in October. Average uptime rose to 95%, and 31 mints held 99.9% or better, up from 29.')
  })
  it('no change: "held at" and "as in"', () => {
    expect(text(reportLede({ ...base, network: { liveCount: 50, avgUptimePct: 91.7, mintsAt999: 29 } }))).toContain('Average uptime held at 91.7%, and 29 mints held 99.9% or better, as in October.')
  })
  it('a baseline month has no comparison', () => {
    expect(text(reportLede({ ...base, baseline: true, prev: null, outages: [] }))).toBe('46 mints answered in November. Live mints averaged 97.1% uptime and 21 were at 99.9% or better.')
  })
  it('an outage that ended names its length; the display name comes from the page', () => {
    const t = text(reportLede({ ...base, outages: [{ ...outage, ongoing: false, longestMs: 3 * 86_400_000 + 10 * 3_600_000 }] }, () => 'Routstr (r.example)'))
    expect(t).toContain('Routstr (r.example) had the longest outage: 3 d 10 h from 13 November.')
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
