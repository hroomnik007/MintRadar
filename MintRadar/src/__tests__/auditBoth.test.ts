import { describe, it, expect } from 'vitest'
import { addDaily, addPeriods, addWeeks, buildAuditTabView, imfMintHref, imfPeriod, openingPeriod } from '@/utils/auditBoth'
import { auditOf, workedSwaps } from '@/utils/auditWindows'
import { auditSuccessTile } from '@/utils/auditCz'
import type { AuditImfSwap } from '@/hooks/useAuditImf'
import type { AuditCzWeek } from '@/hooks/useAuditCz'

const NOW = Date.parse('2026-12-25T12:00:00Z')
let id = 0
const swap = (daysAgo: number, over: Partial<AuditImfSwap> = {}): AuditImfSwap =>
  ({ id: ++id, at: new Date(NOW - daysAgo * 86_400_000).toISOString(), direction: 'from', otherMintUrl: 'https://o.example', amount: 10, fee: 1, durationMs: 1000, outcome: 'ok', stage: null, error: null, ...over })

describe('figures', () => {
  const swaps = [swap(1), swap(2, { direction: 'to', durationMs: 3000 }), swap(3, { outcome: 'mint' }), swap(4, { outcome: 'elsewhere' }), swap(20)]
  it('one window of IMF swaps', () => {
    expect(imfPeriod(swaps, 7, NOW)).toMatchObject({ swaps: 4, succeeded: 2, attributedFailures: 1, failedElsewhere: 1, avgMs: 2000, deposits: { total: 1, success: 1, failed: 0 }, withdrawals: { total: 3, success: 1, failed: 2 } })
    expect(imfPeriod(swaps, 30, NOW).swaps).toBe(5)
  })
  it('two audits added up, the average weighted by the swaps that worked', () => {
    const a = { ...imfPeriod([], 7, NOW), swaps: 10, succeeded: 6, avgMs: 10_000, failedElsewhere: 4 }
    expect(addPeriods(a, imfPeriod(swaps, 7, NOW))).toMatchObject({ swaps: 14, succeeded: 8, failedElsewhere: 5, attributedFailures: 1, avgMs: 8000 })
    expect(addPeriods({ ...a, deposits: null }, a).deposits).toBeNull()
  })
  it('days and weeks', () => {
    const d = addDaily([{ day: '2026-12-24', ok: 2, failed: 0, other: 1 }, { day: '2026-12-25', ok: 0, failed: 0, other: 0 }], [swap(1), swap(0, { outcome: 'mint' }), swap(9)], NOW)
    expect(d).toEqual([{ day: '2026-12-24', ok: 3, failed: 0, other: 1 }, { day: '2026-12-25', ok: 0, failed: 1, other: 0 }])
    expect(addDaily([], [swap(6)], NOW)).toHaveLength(7)
    const week = (start: string, end: string, over: Partial<AuditCzWeek> = {}): AuditCzWeek => ({ start, end, swaps: 5, attributedFailures: 0, failed: 0, succeeded: 5, failedElsewhere: 0, avgMs: null, amount: null, fees: null, deposits: null, withdrawals: null, ...over })
    const w = addWeeks([week('2026-12-11', '2026-12-18'), week('2026-12-18', '2026-12-25')], [swap(7), swap(8, { outcome: 'mint' }), swap(0)], NOW)
    expect(w.map(x => [x.swaps, x.succeeded, x.attributedFailures])).toEqual([[6, 5, 1], [7, 7, 0]])
    const own = addWeeks([], [swap(0), swap(27)], NOW)
    expect(own.map(x => x.swaps)).toEqual([1, 0, 0, 1])
  })
})

describe('buildAuditTabView', () => {
  const data = (swaps: AuditImfSwap[], fetchedAt: string | null = new Date(NOW - 60_000).toISOString()) => ({ source: 'audit.imf.gg', fetchedAt, swaps })
  it('nothing to show without swaps of either audit', () => {
    expect(buildAuditTabView(null, undefined, NOW)).toBeNull()
    expect(buildAuditTabView(null, data([]), NOW)).toBeNull()
    expect(buildAuditTabView(null, data([swap(1)], null), NOW)).toBeNull()
  })
  it('IMF alone: opens on the period that has swaps, and says when it was synced', () => {
    const v = buildAuditTabView(null, data([swap(12, { outcome: 'mint', stage: 'paying the invoice', error: 'x\u202ey' })]), NOW)!
    expect(openingPeriod(v)).toBe(30)
    expect(v.d30!.sources.map(s => s.name)).toEqual(['IMF'])
    expect(v.swaps[0]).toMatchObject({ audit: 'IMF', state: 'failed', stage: 'melt', reason: 'xy' })
    expect(v.syncNote).toMatchObject({ text: 'synced 1 min ago', stale: false })
    expect(openingPeriod(buildAuditTabView(null, data([swap(1), swap(12)]), NOW)!)).toBe(7)
  })
})

it('imfMintHref: the mint\'s own page, nothing for anything but a positive integer', () => {
  expect(imfMintHref(53)).toBe('https://audit.imf.gg/mints/53')
  for (const bad of [null, undefined, 0, -1, 1.5, '53', '../receive']) expect(imfMintHref(bad)).toBeNull()
})

describe('one meaning of "worked"', () => {
  it('a failure elsewhere is neither a success nor a failure of this mint', () => {
    expect(auditSuccessTile({ total: 19, ok: 0, blamed: 15, failedElsewhere: 4 })).toEqual({ value: '0%', sub: null })
    expect(auditSuccessTile({ total: 4, ok: 0, blamed: 0, failedElsewhere: 4 }).value).toBe('—')
  })
  it('the figure strip uses the same share over the window of the score', () => {
    const a = { ...auditOf(null), ok: 5, longOk: 0 }
    expect(workedSwaps(a, { blamed: 15, total: 19, days: 28 })).toEqual({ ok: 0, total: 15, days: 28 })
    expect(workedSwaps(a, { blamed: 1, total: 12, days: 7 })).toEqual({ ok: 5, total: 6, days: 7 })
    expect(workedSwaps({ ...a, longOk: null }, { blamed: 1, total: 20, days: 28 })).toEqual({ ok: 19, total: 20, days: 28 })
  })
  it('auditOf prefers the sum of both audits', () => {
    expect(auditOf({ auditCzBlamed: 0, auditCzTotal: 5 })).toMatchObject({ blamed: 0, total: 5 })
    expect(auditOf({ auditCzBlamed: 0, auditCzTotal: 5, auditBoth: { ...auditOf(null), blamed: 2, total: 9 } })).toMatchObject({ blamed: 2, total: 9 })
  })
})
