import { describe, it, expect } from 'vitest'
import {
  buildMonthlyReport, monthBounds, monthsBetween, lastClosedMonth, previousMonth, dayKeysOf, reportSummary, publicReport,
  type MonthInputs, type ReportDayInput, type MonthlyReport,
} from '../monthlyReport.js'
import { nutsAtEnd, sumPaymentWindow, catalogRowsAt } from '../monthlyReportStore.js'
import { buildReportArticle, decidePublish, escapeMarkdown, formatDuration } from '../monthlyReportArticle.js'
import { MULTIPLE_CHANGES_TEXT } from '../mintChanges.js'
import { reportArticleHtml } from '../spaBody.js'

const DAY = 86_400_000
const d = (iso: string): Date => new Date(iso)

/** One row per day of the month with `total` probes, `up` of them online and the given score. */
function days(url: string, month: string, f: (i: number) => { up: number; score?: number | null }, total = 288): ReportDayInput[] {
  return dayKeysOf(month).map((day, i) => {
    const r = f(i)
    return { url, day, total, up: r.up, avgScore: r.score ?? null }
  })
}

function base(month: string, over: Partial<MonthInputs> = {}): MonthInputs {
  return {
    month,
    frozenAt: monthBounds(month).end,
    methodologyVersion: 9,
    mints: [],
    days: [],
    lastScores: new Map(),
    offlineRuns: [],
    versions: [],
    nutsAtEnd: new Map(),
    reviews: [],
    payments: new Map(),
    prev: null,
    ...over,
  }
}

const mint = (url: string, name: string, discovered = '2026-06-17T00:00:00Z') => ({ url, name, discoveredAt: d(discovered), operatorKeys: new Set<string>() })

describe('month helpers', () => {
  it('bounds, previous / last closed month and the month list are UTC calendar months', () => {
    expect(monthBounds('2026-11')).toEqual({ start: d('2026-11-01T00:00:00Z'), end: d('2026-12-01T00:00:00Z') })
    expect(previousMonth('2026-01')).toBe('2025-12')
    expect(lastClosedMonth(d('2026-12-01T02:05:00Z'))).toBe('2026-11')
    expect(lastClosedMonth(d('2026-11-30T23:59:00Z'))).toBe('2026-10')
    expect(monthsBetween('2026-10', '2027-01')).toEqual(['2026-10', '2026-11', '2026-12', '2027-01'])
    expect(monthsBetween('2026-12', '2026-11')).toEqual([])
    expect(dayKeysOf('2026-11')).toHaveLength(30)
  })
})

describe('buildMonthlyReport', () => {
  const A = 'https://a.example', B = 'https://b.example', C = 'https://c.example', T = 'https://testnut.cashu.space', N = 'https://new.example'

  function october(): MonthlyReport {
    return buildMonthlyReport(base('2026-10', {
      mints: [mint(A, 'Alpha'), mint(B, 'Beta'), mint(C, 'Gamma'), mint(T, 'Test'), mint(N, 'Newbie', '2026-10-20T00:00:00Z')],
      days: [
        ...days(A, '2026-10', () => ({ up: 288, score: 80 })),
        ...days(B, '2026-10', () => ({ up: 288, score: 90 })),
        ...days(C, '2026-10', () => ({ up: 0, score: 30 })),
        ...days(T, '2026-10', () => ({ up: 288, score: 99 })),
        ...days(N, '2026-10', i => ({ up: i >= 19 ? 288 : 0, score: i >= 19 ? 70 : null }), 288).filter((_, i) => i >= 19),
      ],
      versions: [
        { url: A, version: 'Nutshell/0.21.0', firstSeenAt: d('2026-07-01T00:00:00Z') },
        { url: B, version: 'Nutshell/0.22.1', firstSeenAt: d('2026-07-01T00:00:00Z') },
        { url: N, version: 'Nutshell/0.22.1', firstSeenAt: d('2026-10-20T00:00:00Z') },
      ],
      nutsAtEnd: new Map([[A, ['4', '5', '29']], [B, ['4', '5']], [N, ['4']]]),
    }))
  }

  it('a baseline month: live/silent split, averages over live mints only, test mints left out, no comparisons', () => {
    const r = october()
    expect(r.baseline).toBe(true)
    expect(r.network).toMatchObject({ trackedCount: 4, liveCount: 3, silentCount: 1, mintsAt999: 3 })
    // Newbie: 12 of 12 days online -> 100 %; A and B 100 %; C (silent) is left out of the average.
    expect(r.network.avgUptimePct).toBe(100)
    expect(r.network.avgScore).toBe(80) // (80 + 90 + 70) / 3
    expect(r.silentAllMonth.map(m => m.name)).toEqual(['Gamma'])
    expect(r.joined.map(j => j.name)).toEqual(['Newbie'])
    expect(r.joined[0]!.daysOnline).toBe(12)
    expect(r.movers).toBeNull()
    expect(r.cameBack).toBeNull()
    expect(r.nuts.changes).toBeNull()
    expect(r.prev).toBeNull()
    expect(r.perMint.map(p => p.url)).not.toContain(T)
    expect(r.software.lines).toEqual([{ label: 'Nutshell', line: '0.22', onLine: 2, total: 3, prevOnLine: null, prevTotal: null, prevNewest: null }])
    expect(r.facts.joined).toBe(1)
  })

  it('a mint cannot write free text into the upgrades, nor fill the list alone (audit run-6)', () => {
    const v = (version: string, day: string) => ({ url: A, version, firstSeenAt: d(`2026-11-${day}T00:00:00Z`) })
    const nov = buildMonthlyReport(base('2026-11', {
      prev: october(),
      mints: [mint(A, 'Alpha')],
      days: [...days(A, '2026-11', () => ({ up: 288, score: 95 }))],
      versions: [
        { url: A, version: 'Nutshell/0.21.0-rc.1', firstSeenAt: d('2026-07-01T00:00:00Z') },
        v('Nutshell/0.21.1 WARNING: withdraw your sats', '02'), v('Nutshell/0.21.2-Withdraw-your-sats', '03'), v('Nutshell/0.21.3-rcwithdraw', '04'),
      ],
    }))
    expect(nov.software.upgrades.map(u => [u.from, u.to])).toEqual([['0.21.0-rc.1', '0.21.3']])
  })

  it('the next month: movers by month mean, upgrades, NUT changes, came back, went quiet after 7 days', () => {
    const oct = october()
    const nov = buildMonthlyReport(base('2026-11', {
      prev: oct,
      mints: [mint(A, 'Alpha'), mint(B, 'Beta'), mint(C, 'Gamma'), mint(N, 'Newbie', '2026-10-20T00:00:00Z')],
      days: [
        ...days(A, '2026-11', () => ({ up: 288, score: 95 })),
        ...days(B, '2026-11', i => ({ up: i < 10 ? 288 : 0, score: i < 10 ? 90 : 40 })),
        ...days(C, '2026-11', () => ({ up: 288, score: 60 })),
        ...days(N, '2026-11', () => ({ up: 280, score: 70 })),
      ],
      lastScores: new Map([[B, 40]]),
      offlineRuns: [
        { url: B, start: d('2026-11-11T00:00:00Z'), end: null },
        { url: N, start: d('2026-11-05T00:00:00Z'), end: d('2026-11-05T06:00:00Z') },
      ],
      versions: [
        { url: A, version: 'Nutshell/0.21.0', firstSeenAt: d('2026-07-01T00:00:00Z') },
        { url: A, version: 'Nutshell/0.22.1', firstSeenAt: d('2026-11-12T00:00:00Z') },
        { url: B, version: 'Nutshell/0.22.1', firstSeenAt: d('2026-07-01T00:00:00Z') },
        { url: N, version: 'Nutshell/0.22.1', firstSeenAt: d('2026-10-20T00:00:00Z') },
      ],
      nutsAtEnd: new Map([[A, ['4', '5', '29']], [B, ['4', '5', '29']], [C, ['4', '29']], [N, ['4', '29']]]),
    }))
    expect(nov.baseline).toBe(false)
    expect(nov.prevMonth).toBe('2026-10')
    expect(nov.cameBack?.map(m => m.name)).toEqual(['Gamma'])
    expect(nov.movers?.rose.map(m => [m.name, m.delta])).toEqual([['Alpha', 15]])
    // Beta: 10 days at 90 then 20 at 40 -> mean 57 against 90.
    expect(nov.movers?.fell.map(m => [m.name, m.delta])).toEqual([['Beta', -33]])
    expect(nov.wentQuiet.map(q => [q.name, q.offlineSince, q.endScore])).toEqual([['Beta', '2026-11-11T00:00:00.000Z', 40]])
    expect(nov.offlineAtEnd).toEqual([])
    expect(nov.software.upgrades.map(u => [u.name, u.software, u.from, u.to])).toEqual([['Alpha', 'Nutshell', '0.21.0', '0.22.1']])
    expect(nov.software.lines[0]).toMatchObject({ line: '0.22', onLine: 3, total: 3, prevOnLine: 2, prevTotal: 3, prevNewest: null })
    // NUT changes among the same mints (A, B, Newbie: live with a known list in both months): Beta and Newbie added
    // NUT-29. Gamma came back with NUT-4 and NUT-29: it raises the counts but is not a change of support.
    expect(nov.nuts.changes).toEqual([{ nut: '29', count: 4, delta: 2 }])
    expect(nov.nuts.known).toBe(4)
    expect(nov.nuts.compared).toBe(3)
    expect(nov.prev).toMatchObject({ baseline: true, rebuilt: false })
    expect(nov.outages[0]).toMatchObject({ name: 'Beta', ongoing: true, longestMs: 20 * DAY })
    expect(nov.facts).toMatchObject({ cameBack: 1, movers: 2, wentQuiet: 1, upgrades: 0, nutChanges: 1, joined: 0 })
    expect(nov.facts.total).toBe(nov.facts.joined + nov.facts.wentQuiet + nov.facts.cameBack + nov.facts.movers + nov.facts.upgrades + nov.facts.nutChanges + nov.facts.uptimeChange + nov.facts.paymentFailures)
  })

  it('a mint that joins or leaves moves the NUT counts but is not a NUT change', () => {
    const oct = buildMonthlyReport(base('2026-10', {
      mints: [mint(A, 'Alpha'), mint(B, 'Beta')],
      days: [...days(A, '2026-10', () => ({ up: 288 })), ...days(B, '2026-10', () => ({ up: 288 }))],
      nutsAtEnd: new Map([[A, ['4', '5', '19']], [B, ['4', '5']]]),
    }))
    // Beta is gone in November (no probes); Alpha drops nothing, Beta's leaving lowers NUT-4/5 by one in the counts.
    const nov = buildMonthlyReport(base('2026-11', {
      prev: oct,
      mints: [mint(A, 'Alpha')],
      days: days(A, '2026-11', () => ({ up: 288 })),
      nutsAtEnd: new Map([[A, ['4', '5', '19']]]),
    }))
    expect(nov.nuts.counts['4']).toBe(1)
    expect(nov.nuts.changes).toEqual([])
    expect(nov.nuts.compared).toBe(1)
  })

  it('a mint live last month and silent all of this one went quiet; one already listed as quiet is not repeated', () => {
    const oct = buildMonthlyReport(base('2026-10', {
      mints: [mint(A, 'Alpha'), mint(B, 'Beta'), mint(C, 'Gamma')],
      days: [
        ...days(A, '2026-10', i => ({ up: i < 28 ? 288 : 0 })),
        ...days(B, '2026-10', i => ({ up: i < 10 ? 288 : 0 })),
        ...days(C, '2026-10', () => ({ up: 288 })),
      ],
      offlineRuns: [
        { url: A, start: d('2026-10-29T00:00:00Z'), end: null },
        { url: B, start: d('2026-10-11T00:00:00Z'), end: null },
      ],
    }))
    expect(oct.offlineAtEnd.map(o => o.name)).toEqual(['Alpha'])
    expect(oct.wentQuiet.map(q => q.name)).toEqual(['Beta'])
    const nov = buildMonthlyReport(base('2026-11', {
      prev: oct,
      mints: [mint(A, 'Alpha'), mint(B, 'Beta'), mint(C, 'Gamma')],
      days: [
        ...days(A, '2026-11', () => ({ up: 0 })),
        ...days(B, '2026-11', () => ({ up: 0 })),
        ...days(C, '2026-11', () => ({ up: 0 })),
      ],
      lastScores: new Map([[A, 31]]),
    }))
    // Alpha: offline at October's end (under 7 days), silent in November -> quiet since 29 Oct. Gamma: online to the
    // end of October, silent in November -> quiet since the month's start. Beta was October's news.
    expect(nov.wentQuiet.map(q => [q.name, q.offlineSince, q.endScore])).toEqual([
      ['Alpha', '2026-10-29T00:00:00.000Z', 31],
      ['Gamma', '2026-11-01T00:00:00.000Z', null],
    ])
    expect(nov.silentAllMonth.map(m => m.name)).toEqual(['Alpha', 'Beta', 'Gamma'])
    expect(nov.facts.wentQuiet).toBe(2)
    expect(nov.summary).toContain('2 mints went quiet')
  })

  it('the newest line comes from our release catalog: two mints reporting a made-up version cannot set it', () => {
    const r = buildMonthlyReport(base('2026-10', {
      mints: [mint(A, 'Alpha'), mint(B, 'Beta'), mint(C, 'Gamma')],
      days: [A, B, C].flatMap(u => days(u, '2026-10', () => ({ up: 288, score: 80 }))),
      versions: [
        { url: A, version: 'Nutshell/9.0.0', firstSeenAt: d('2026-07-01T00:00:00Z') },
        { url: B, version: 'Nutshell/9.0.0', firstSeenAt: d('2026-07-01T00:00:00Z') },
        { url: C, version: 'Nutshell/0.22.1', firstSeenAt: d('2026-07-01T00:00:00Z') },
      ],
      catalogNewest: { nutshell: { major: 0, minor: 22 } },
    }))
    expect(r.software.lines).toEqual([{ label: 'Nutshell', line: '0.22', onLine: 1, total: 3, prevOnLine: null, prevTotal: null, prevNewest: null }])
  })

  it('catalogRowsAt: a release after the month end falls back to the version before it, or is dropped', () => {
    const end = d('2026-11-01T00:00:00Z')
    expect(catalogRowsAt([
      { software: 'nutshell', latest_version: '0.18.0', previous_version: '0.17.2', released_at: '2026-11-03T00:00:00Z' },
      { software: 'cdk', latest_version: '0.13.0', previous_version: null, released_at: '2026-11-03T00:00:00Z' },
      { software: 'other', latest_version: '1.2.0', previous_version: '1.1.0', released_at: '2026-10-01T00:00:00Z' },
    ], end)).toEqual([
      { software: 'nutshell', latest_version: '0.17.2', previous_version: null, released_at: null },
      { software: 'other', latest_version: '1.2.0', previous_version: '1.1.0', released_at: '2026-10-01T00:00:00Z' },
    ])
  })

  it('a new release line compares with the previous month\'s newest line, not with the new line a month earlier', () => {
    const oct = buildMonthlyReport(base('2026-10', {
      mints: [mint(A, 'Alpha'), mint(B, 'Beta'), mint(C, 'Gamma')],
      days: [...days(A, '2026-10', () => ({ up: 288 })), ...days(B, '2026-10', () => ({ up: 288 })), ...days(C, '2026-10', () => ({ up: 288 }))],
      versions: [
        { url: A, version: 'Nutshell/0.21.0', firstSeenAt: d('2026-07-01T00:00:00Z') },
        { url: B, version: 'Nutshell/0.21.0', firstSeenAt: d('2026-07-01T00:00:00Z') },
        { url: C, version: 'Nutshell/0.20.0', firstSeenAt: d('2026-07-01T00:00:00Z') },
      ],
    }))
    expect(oct.software.lines[0]).toMatchObject({ line: '0.21', onLine: 2, total: 3 })
    const nov = buildMonthlyReport(base('2026-11', {
      prev: oct,
      mints: [mint(A, 'Alpha'), mint(B, 'Beta'), mint(C, 'Gamma')],
      days: [...days(A, '2026-11', () => ({ up: 288 })), ...days(B, '2026-11', () => ({ up: 288 })), ...days(C, '2026-11', () => ({ up: 288 }))],
      versions: [
        { url: A, version: 'Nutshell/0.21.0', firstSeenAt: d('2026-07-01T00:00:00Z') },
        { url: A, version: 'Nutshell/0.22.0', firstSeenAt: d('2026-11-03T00:00:00Z') },
        { url: B, version: 'Nutshell/0.21.0', firstSeenAt: d('2026-07-01T00:00:00Z') },
        { url: B, version: 'Nutshell/0.22.0', firstSeenAt: d('2026-11-04T00:00:00Z') },
        { url: C, version: 'Nutshell/0.20.0', firstSeenAt: d('2026-07-01T00:00:00Z') },
      ],
    }))
    expect(nov.software.lines[0]).toMatchObject({ line: '0.22', onLine: 2, total: 3, prevOnLine: 0, prevNewest: { line: '0.21', onLine: 2, total: 3 } })
    const a = buildReportArticle(nov)
    expect(a.content).toContain('Nutshell 0.22 runs on 2 of 3 Nutshell mints (October: 0.21, the newest line then, on 2 of 3).')
  })

  it('a trailing outage shorter than 7 days is "offline at month end", not "went quiet"', () => {
    const r = buildMonthlyReport(base('2026-11', {
      mints: [mint(A, 'Alpha')],
      days: days(A, '2026-11', i => ({ up: i < 27 ? 288 : 0 })),
      offlineRuns: [{ url: A, start: d('2026-11-28T00:00:00Z'), end: null }],
    }))
    expect(r.wentQuiet).toEqual([])
    expect(r.offlineAtEnd.map(o => o.offlineSince)).toEqual(['2026-11-28T00:00:00.000Z'])
  })

  it('payments: cashu.info attribution, live mints with at least 10 payments, sorted by failures on the mint', () => {
    const r = buildMonthlyReport(base('2026-11', {
      mints: [mint(A, 'Alpha'), mint(B, 'Beta'), mint(C, 'Gamma')],
      days: [...days(A, '2026-11', () => ({ up: 288 })), ...days(B, '2026-11', () => ({ up: 288 })), ...days(C, '2026-11', () => ({ up: 0 }))],
      payments: new Map([
        [A, { url: A, total: 86, blamed: 19, days: 28, sent: 41, received: 45 }],
        [B, { url: B, total: 29, blamed: 23, days: 28, sent: null, received: null }],
        [C, { url: C, total: 9, blamed: 9, days: 28, sent: 4, received: 5 }],
      ]),
    }))
    expect(r.payments).toMatchObject({ days: 28, from: '2026-11-03', to: '2026-11-30', total: 124, blamed: 51 })
    expect(r.payments!.rows.map(p => [p.name, p.blamed, p.total, p.failedPct])).toEqual([['Beta', 23, 29, 79], ['Alpha', 19, 86, 22]])
    expect(r.facts.paymentFailures).toBe(1)
    expect(buildReportArticle(r).content).toContain('- Of the 124 payments that tracked mints took part in, 51 (41.1%) failed because of the mint.')
  })

  it('the summary sentence names the facts, and the public form has no per-mint table', () => {
    const r = october()
    expect(r.summary).toBe('3 mints answered in October. Live mints averaged 100% uptime, 1 new mint joined and 2 of 3 Nutshell mints run 0.22.')
    expect(reportSummary({ ...r, joined: [], software: { ...r.software, lines: [] }, network: { ...r.network, avgUptimePct: null } })).toBe('3 mints answered in October.')
    expect('perMint' in publicReport(r)).toBe(false)
    expect(r.perMint.length).toBeGreaterThan(0)
    // A report frozen before nuts.known existed gets it from its per-mint rows (live with a known NUT list).
    const old = { ...r, nuts: { counts: r.nuts.counts, changes: r.nuts.changes } }
    expect(publicReport(old).nuts.known).toBe(r.perMint.filter(m => m.live && m.nuts !== null).length)
    expect(publicReport(r).nuts.known).toBe(r.nuts.known)
    // ... and upgrades without their software get it from the mint's version at month end.
    const oldUp = { ...r, software: { ...r.software, upgrades: [{ url: r.perMint[0]!.url, name: 'X', from: '0.21.0', to: '0.22.1', at: '2026-10-05T00:00:00Z' }] } }
    expect(publicReport(oldUp).software.upgrades[0]!.software).toBe('Nutshell')
  })

  it('rebuilt = frozen more than a day after the month closed', () => {
    expect(buildMonthlyReport(base('2026-10', { frozenAt: d('2026-11-01T02:05:00Z') })).rebuilt).toBe(false)
    expect(buildMonthlyReport(base('2026-10', { frozenAt: d('2026-11-29T22:00:00Z') })).rebuilt).toBe(true)
  })
})

describe('nutsAtEnd', () => {
  it('undoes later changes newest first; a merged change makes the set unknown; only tracked NUTs are kept', () => {
    const out = nutsAtEnd(
      [{ url: 'a', nuts: '4, 5, 29, 30' }, { url: 'b', nuts: '4, 5' }, { url: 'c', nuts: 'none' }],
      [
        { url: 'a', oldValue: '4, 5, 17', newValue: '4, 5, 29', observedAt: d('2026-12-02T00:00:00Z') },
        { url: 'a', oldValue: '4, 5, 29', newValue: '4, 5, 29, 30', observedAt: d('2026-12-05T00:00:00Z') },
        { url: 'b', oldValue: null, newValue: MULTIPLE_CHANGES_TEXT, observedAt: d('2026-12-03T00:00:00Z') },
      ],
    )
    expect(out.get('a')).toEqual(['4', '5', '17'])
    expect(out.get('b')).toBeNull()
    expect(out.get('c')).toEqual([])
  })
})

describe('sumPaymentWindow', () => {
  it('sums the snapshots 0, 7, 14, 21 days before the window end while each exists; sent/received only when all have them', () => {
    const rows = [
      { url: 'a', day: '2026-12-01', total: 10, blamed: 2, sent: 5, received: 5 },
      { url: 'a', day: '2026-11-24', total: 10, blamed: 12, sent: null, received: null },
      { url: 'a', day: '2026-11-17', total: 10, blamed: 1, sent: 4, received: 6 },
      { url: 'a', day: '2026-11-03', total: 99, blamed: 99, sent: 1, received: 1 },
      { url: 'b', day: '2026-11-30', total: 5, blamed: 1, sent: 2, received: 3 },
    ]
    const out = sumPaymentWindow(rows, '2026-12-01')
    expect(out.get('a')).toEqual({ url: 'a', total: 30, blamed: 13, days: 21, sent: null, received: null })
    expect(out.has('b')).toBe(false)
  })
})

describe('the same mints in both months (2026-12-28)', () => {
  const A = 'https://a.example', B = 'https://b.example', C = 'https://c.example', N = 'https://n.example'
  const mints = [mint(A, 'Alpha'), mint(B, 'Bravo'), mint(C, 'Charlie'), mint(N, 'New', '2026-11-20T00:00:00Z')]
  const pay = (url: string, total: number, blamed: number) => [url, { url, total, blamed, days: 21, sent: null, received: null }] as const
  const oct = buildMonthlyReport(base('2026-10', { mints: mints.slice(0, 3), scoreParts: new Map([[A, { uptime: 40, audit: 25 }], [B, { uptime: 40, audit: 25 }]]),
    days: [...days(A, '2026-10', () => ({ up: 288, score: 90 })), ...days(B, '2026-10', () => ({ up: 288, score: 80 })), ...days(C, '2026-10', () => ({ up: 72, score: 40 }))] }))
  // C stopped answering: it leaves the plain average, which rises although nothing improved.
  const input = { mints, prev: oct, payments: new Map([pay(A, 30, 27), pay(B, 9, 9)]), scoreParts: new Map([[A, { uptime: 40, audit: 5 }]]),
    days: [...days(A, '2026-11', () => ({ up: 288, score: 70 })), ...days(B, '2026-11', () => ({ up: 288, score: 80 })), ...days(C, '2026-11', () => ({ up: 0, score: 20 })), ...days(N, '2026-11', () => ({ up: 288, score: 60 }))] }
  const nov = buildMonthlyReport(base('2026-11', input))

  it('compares only the mints that answered in both months, also for the uptime fact', () => {
    expect(nov.network.avgUptimePct! - nov.prev!.avgUptimePct!).toBeCloseTo(25, 0)
    expect(nov.same).toEqual({ count: 2, uptimePct: 100, prevUptimePct: 100, at999: 2, prevAt999: 2, score: 75, prevScore: 85 })
    expect(nov.facts.uptimeChange).toBe(0)
    expect(oct.same).toBeNull()
    expect(buildReportArticle(nov).content).toContain('- Among the 2 mints that answered in both October and November, average uptime went from 100% to 100% and the average score from 85 to 75.')
  })
  it('a mover carries what stands beside it; score components only when both months have them', () => {
    expect(nov.movers!.fell[0]).toMatchObject({ url: A, delta: -20, prevUptimePct: 100, uptimePct: 100, failedPct: 90, reasons: [{ part: 'audit', delta: -20 }] })
    const noParts = buildMonthlyReport(base('2026-11', { ...input, scoreParts: undefined }))
    expect(noParts.movers!.fell[0]!.reasons).toBeUndefined()
    expect(nov.perMint.find(m => m.url === B)!.failedPct).toBeNull() // under PAYMENTS_MIN_TOTAL
  })
  it('a report stored before the fields existed gets them from the previous report, and stays as it is without one', () => {
    const old = structuredClone(nov) as MonthlyReport
    delete old.same
    for (const m of old.perMint) { delete m.failedPct; delete m.parts }
    for (const m of old.movers!.fell) { delete m.failedPct; delete m.reasons; delete m.uptimePct; delete m.prevUptimePct }
    const read = publicReport(old, oct)
    expect(read.same).toEqual(nov.same)
    expect(read.movers!.fell[0]).toMatchObject({ failedPct: 90, uptimePct: 100 })
    // what its lists left out comes back from the per-mint rows
    const cut = structuredClone(old) as MonthlyReport
    cut.movers!.fell = []
    const ver = (r: MonthlyReport, v: string) => ({ ...r, perMint: r.perMint.map(m => (m.url === B ? { ...m, version: v } : m)) })
    const full = publicReport(ver(cut, 'Nutshell/0.22.1'), ver(oct, 'Nutshell/0.21.0'))
    expect(full.movers!.fell).toMatchObject([{ url: A, delta: -20, daily: [], failedPct: 90 }])
    expect(full.software.upgrades).toMatchObject([{ url: B, from: '0.21.0', to: '0.22.1', at: null, software: 'Nutshell' }])
    expect(publicReport(old).same).toBeUndefined()
  })
})

describe('the Nostr article', () => {
  const r = (over: Partial<MonthlyReport>): MonthlyReport => ({
    ...buildMonthlyReport(base('2026-11', { mints: [mint('https://a.example', 'Alpha')], days: days('https://a.example', '2026-11', () => ({ up: 288, score: 90 })) })),
    ...over,
  })

  it('is published only with a frozen previous month and at least 3 facts; a baseline only when asked for', () => {
    const facts = { joined: 0, wentQuiet: 1, cameBack: 0, movers: 1, upgrades: 0, nutChanges: 0, uptimeChange: 0, paymentFailures: 0, total: 2 }
    expect(decidePublish({ baseline: false, facts })).toMatchObject({ publish: false })
    expect(decidePublish({ baseline: false, facts: { ...facts, total: 3 } })).toEqual({ publish: true })
    expect(decidePublish({ baseline: true, facts: { ...facts, total: 9 } })).toMatchObject({ publish: false })
    expect(decidePublish({ baseline: true, facts }, { allowBaseline: true })).toEqual({ publish: true })
  })

  it('a URL in a mint name never reaches the signed article or its summary as a link; a bare host stays', () => {
    const joined = [
      { url: 'u', name: 'Claim https://evil.example/x now', firstSeen: '2026-11-22T00:00:00Z', version: null, endScore: 70, daysOnline: 8 },
      { url: 'v', name: 'mint.example.com', firstSeen: '2026-11-23T00:00:00Z', version: null, endScore: 70, daysOnline: 7 },
      { url: 'w', name: 'see evil.example/a or nostr:npub1x', firstSeen: '2026-11-24T00:00:00Z', version: null, endScore: 70, daysOnline: 6 },
    ]
    const a = buildReportArticle(r({ joined }))
    expect(a.content).not.toMatch(/evil\.example|https:\/\/evil|nostr:npub1x/)
    expect(a.content).toContain('Claim \\[link\\] now')
    expect(a.content).toContain('mint.example.com')
    const quiet = r({ wentQuiet: [{ url: 'u', name: 'Visit www.evil.example', offlineSince: '2026-11-11T00:00:00Z', endScore: 40 }] as MonthlyReport['wentQuiet'] })
    expect(reportSummary(quiet)).toContain('Visit [link] went quiet')
  })

  it('escapes mint names so a name cannot become Markdown, and links the report page', () => {
    expect(escapeMarkdown('[x](https://evil) **b** # h <i>\nnext')).toBe('\\[x\\](https://evil) \\*\\*b\\*\\* # h \\<i\\> next')
    expect(escapeMarkdown('lnwallet.app')).toBe('lnwallet.app')
    const a = buildReportArticle(r({ joined: [{ url: 'u', name: '![img](http://x)', firstSeen: '2026-11-22T00:00:00Z', version: null, endScore: 70, daysOnline: 8 }] }))
    expect(a.content).toContain('\\!\\[img\\](\\[link\\] (22 Nov)')
    expect(a.content).not.toContain('![img]')
    const v = buildReportArticle(r({ software: { lines: [], upgrades: [{ url: 'u', name: 'A', from: '0.1', to: '0.2](http://x)', at: '2026-11-02T00:00:00Z' }], upgradesTotal: 1 } }))
    expect(v.content).toContain('A (0.1 to 0.2\\](\\[link\\])')
    const w = buildReportArticle(r({ software: { lines: [], upgrades: [{ url: 'u', name: 'A', from: '0.21.0', to: '0.22.1', at: '2026-11-02T00:00:00Z', software: 'Nutshell' }], upgradesTotal: 1 } }))
    expect(w.content).toContain('Upgrades in November: A (Nutshell 0.21.0 to 0.22.1).')
    expect(a.identifier).toBe('mintradar-report-2026-11')
    expect(a.title).toBe('State of Cashu mints: November 2026')
    expect(a.content.trim().endsWith('The Reliability Score is a health signal, not a measure of solvency. How it is computed: https://mintradar.org/methodology')).toBe(true)
    expect(a.tags).toContainEqual(['r', 'https://mintradar.org/reports/2026-11'])
    expect(a.tags).toContainEqual(['image', 'https://mintradar.org/profile/report-cover-1200x630.png'])
    expect(a.content).toContain('https://mintradar.org/reports/2026-11')
    expect(a.content).toContain('first monthly report')
  })

  it('says beside the score movers that the score rules changed in the compared months', () => {
    const m = { url: 'u', name: 'A', prevScore: 72, score: 60, delta: -12, daily: [] }
    const a = buildReportArticle(r({ month: '2026-12', prevMonth: '2026-11', baseline: false, movers: { rose: [], fell: [m], total: 1 } }))
    expect(a.content).toContain('- The score rules changed 3 times in November and 6 times in December, which can move a score too.')
  })

  it('formats durations', () => {
    expect(formatDuration(17 * DAY)).toBe('17 d')
    expect(formatDuration(2 * DAY + 6 * 3_600_000)).toBe('2 d 6 h')
    expect(formatDuration(5 * 3_600_000)).toBe('5 h')
    expect(formatDuration(20 * 60_000)).toBe('20 min')
  })
})

describe('the report as <noscript> HTML (review 2026-12-15, P1)', () => {
  const r = (over: Partial<MonthlyReport>): MonthlyReport => ({
    ...buildMonthlyReport(base('2026-11', { mints: [mint('https://a.example', 'Alpha')], days: days('https://a.example', '2026-11', () => ({ up: 288, score: 90 })) })),
    ...over,
  })

  it('has the title, the summary, h2 headings and lists, in the article order', () => {
    const html = reportArticleHtml(r({}))
    expect(html.startsWith('<main><h1>State of Cashu mints: November 2026</h1>')).toBe(true)
    expect(html).toMatch(/<h2>November in numbers<\/h2><ul><li>1 mints answered at least once/)
    expect(html.endsWith('</main>')).toBe(true)
    expect(html).not.toContain('## ')
  })

  it('a mint name can never become markup or a link: escaped as text, Markdown escapes undone', () => {
    const joined = [{ url: 'u', name: '<script>alert(1)</script> *b* [x](https://evil.example)', firstSeen: '2026-11-22T00:00:00Z', version: null, endScore: 70, daysOnline: 8 }]
    const html = reportArticleHtml(r({ joined }))
    expect(html).not.toContain('<script>')
    expect(html).toContain('<li>Joined: &lt;script&gt;alert(1)&lt;/script&gt; *b* [x]([link] (22 Nov).</li>')
    expect(html).not.toMatch(/evil\.example|<a /)
  })
})

describe('report routes outside the builder', () => {
  it('the SPA head: /reports is a static page, /reports/YYYY-MM is 200 only for a stored month', async () => {
    const { resolveSpaHead } = await import('../spaHtml.js')
    const months = new Set(['2026-10'])
    expect(resolveSpaHead('/reports', [], months)).toMatchObject({ status: 200, canonical: 'https://mintradar.org/reports' })
    expect(resolveSpaHead('/reports/2026-10', [], months)).toMatchObject({
      status: 200, canonical: 'https://mintradar.org/reports/2026-10', title: 'State of Cashu mints: October 2026 | MintRadar',
    })
    expect(resolveSpaHead('/reports/2026-11', [], months)).toMatchObject({ status: 404, title: 'Report not found | MintRadar' })
    expect(resolveSpaHead('/reports/october', [], months).status).toBe(404)
  })

  it('both report endpoints use the read rate-limit budget', async () => {
    const { usesReadRateLimit } = await import('../rateLimits.js')
    expect(usesReadRateLimit('/api/reports')).toBe(true)
    expect(usesReadRateLimit('/api/reports/2026-10')).toBe(true)
    expect(usesReadRateLimit('/api/reports/2026-10/x')).toBe(false)
  })
})

describe('reportNaddr', () => {
  it('points readers at relays that hold the article, never relay.damus.io first', async () => {
    const { reportNaddr } = await import('../routes/reports.js')
    const { nip19 } = await import('nostr-tools')
    expect(reportNaddr('2026-10', null, 'd'.repeat(64))).toBeNull()
    const naddr = reportNaddr('2026-10', 'e'.repeat(64), 'd'.repeat(64))
    const decoded = nip19.decode(naddr!)
    expect(decoded.type).toBe('naddr')
    const data = decoded.data as { identifier: string; relays?: string[] }
    expect(data.identifier).toBe('mintradar-report-2026-10')
    expect(data.relays).toEqual(['wss://nos.lol', 'wss://offchain.pub'])
  })
})
