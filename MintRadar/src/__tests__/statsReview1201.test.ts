import { describe, it, expect } from 'vitest'
import { averageUptime24h, mintsWithFailedCheck, networkHourly24, hoursBelowText, formatUptimePct } from '@/utils/networkUptime24h'
import { groupVersionsByLine } from '@/utils/versionLines'
import { archiveScaleLow } from '@/utils/monthlyReport'
import { isFromStats, keepsScroll, FROM_STATS, BACK_TO_STATS } from '@/utils/statsReturn'

// Stats review of 2026-12-01 (owner approved every point): B4 / N1 network figures, M2 version lines, D2 one scale for
// the report archive, D1 the way back to Stats.

const mint = (exact: number | null, hourly: Array<number | null> | null = null, degraded = false) => ({
  degraded, uptimePct24h: exact === null ? null : Math.floor(exact), uptimePct24hExact: exact, uptimeHourly24: hourly,
})

describe('B4: average uptime', () => {
  it('is rounded down to one decimal, so a failed check never reads 100 %', () => {
    // 49 mints, the live case of 2026-12-01: mean 99.66 -> 99.6 (Math.round of whole percentages said 100).
    const list = [...Array.from({ length: 42 }, () => mint(100)), mint(91.6), mint(95.1), mint(98.9), mint(99.3), mint(99.6), mint(99.6), mint(99.6)]
    expect(averageUptime24h(list)).toBe(99.6)
    expect(averageUptime24h([mint(100), mint(99.97)])).toBe(99.9)
    expect(averageUptime24h([mint(100), mint(100)])).toBe(100)
  })
  it('leaves out degraded mints and mints without a figure; null without any', () => {
    expect(averageUptime24h([mint(100), mint(10, null, true), mint(null)])).toBe(100)
    expect(averageUptime24h([])).toBeNull()
  })
  it('formats the tile figure', () => {
    expect(formatUptimePct(99.6)).toBe('99.6%')
    expect(formatUptimePct(100)).toBe('100%')
  })
})

describe('N1: mints with a failed check', () => {
  it('lists the mints below 100 % in 24 h, lowest first, over the same population', () => {
    const a = mint(99.6), b = mint(91.6), c = mint(100), d = mint(50, null, true)
    expect(mintsWithFailedCheck([a, b, c, d])).toEqual([b, a])
  })
})

describe('N1: the network per hour', () => {
  it('averages each hour over the mints that have a check, rounded down', () => {
    const h = networkHourly24([mint(99, [100, 91.7, null]), mint(100, [100, 100, 100]), mint(0, [0, 0, 0], true)])
    expect(h).toEqual([100, 95.8, 100])
  })
  it('aligns shorter rows at the current hour and gives null for an hour without checks', () => {
    expect(networkHourly24([mint(100, [100, 100, 100]), mint(100, [90])])).toEqual([100, 100, 95])
    expect(networkHourly24([mint(100, [null, 100])])).toEqual([null, 100])
    expect(networkHourly24([])).toEqual([])
  })
  it('says how many hours fell below 99.5 %', () => {
    expect(hoursBelowText([100, 99.5, 99.4, null])).toBe('1 hour below 99.5%')
    expect(hoursBelowText([98, 97])).toBe('2 hours below 99.5%')
    expect(hoursBelowText([100, null])).toBe('Every hour 99.5% or more')
  })
})

describe('M2: versions by release line', () => {
  it('one group per line in the given order, with the line word from minorsBehind', () => {
    const v = (ver: string, count: number, line: string | null, minorsBehind: number | null) => ({ ver, count, line, minorsBehind })
    const g = groupVersionsByLine([
      v('0.22.1', 12, '0.22', 0), v('0.22.0', 1, '0.22', 0), v('0.21.0', 3, '0.21', 1),
      v('0.20.3', 6, '0.20', 2), v('0.19.0', 1, '0.19', 3), v('', 2, null, null),
    ])
    expect(g.map(x => [x.line, x.tone, x.count])).toEqual([
      ['0.22', 'current', 13], ['0.21', 'one', 3], ['0.20', 'old', 6], ['0.19', 'old', 1], ['—', null, 2],
    ])
  })
})

describe('D2: one bar scale for the report archive', () => {
  const row = (...pcts: Array<number | null>) => ({ daily: pcts.map(uptimePct => ({ uptimePct })) })
  it('is 90 % unless a day of any month was lower, then the next step of 5 below it', () => {
    expect(archiveScaleLow([row(99.6, 93.4)])).toBe(90)
    expect(archiveScaleLow([row(99.6, 93.4), row(93.6, 87.9, null)])).toBe(85)
    expect(archiveScaleLow([])).toBe(90)
  })
})

describe('D1: the way back to Stats', () => {
  it('reads the router state of the Stats links and of the back link', () => {
    expect(isFromStats(FROM_STATS)).toBe(true)
    expect(isFromStats(null)).toBe(false)
    expect(isFromStats({ from: 'home' })).toBe(false)
    expect(keepsScroll(BACK_TO_STATS)).toBe(true)
    expect(keepsScroll(undefined)).toBe(false)
  })
})
