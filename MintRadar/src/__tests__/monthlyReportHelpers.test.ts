import { describe, it, expect } from 'vitest'
import { moverWhy, mergeUpgrades } from '@/utils/monthlyReport'

// What stands beside a score move (2026-12-28) and the one-row-per-mint upgrades (docs/claude/monthly-reports.md).

describe('moverWhy', () => {
  it('the score components that moved win over the other facts', () => {
    expect(moverWhy({ delta: -24, prevUptimePct: 99.9, uptimePct: 80, reasons: [{ part: 'audit', delta: -20 }, { part: 'uptime', delta: -4 }] })).toBe('Audit \u221220, Uptime \u22124')
  })
  it('without components: uptime that moved the same way, and failed payments of a mint that fell', () => {
    expect(moverWhy({ delta: -25, prevUptimePct: 99.96, uptimePct: 86.94, failedPct: 20 })).toBe('Uptime 99.9% to 86.9%')
    expect(moverWhy({ delta: -12, prevUptimePct: 99.9, uptimePct: 99.8, failedPct: 90 })).toBe('90% of payments failed on the mint')
    expect(moverWhy({ delta: -30, prevUptimePct: 99, uptimePct: 60, failedPct: 86 })).toBe('Uptime 99% to 60%, 86% of payments failed on the mint')
  })
  it('nothing known, or facts that point the other way: null', () => {
    expect(moverWhy({ delta: 14 })).toBeNull()
    expect(moverWhy({ delta: 14, prevUptimePct: 99, uptimePct: 90, failedPct: 90 })).toBeNull()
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
