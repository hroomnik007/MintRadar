import { describe, it, expect } from 'vitest'
import { METHODOLOGY_CHANGES, SCORE_UNCHANGED_VERSIONS, scoreChangeDays, scoreRulesNote, type MethodologyChange } from '@/utils/methodology'
import {
  methodologyChangesInRange, methodologyChangesInWindow, trendMarkers, trendMarkersSummary, placeMarkerLabels,
} from '@/utils/methodologyMarkers'

const CHANGES: MethodologyChange[] = [
  { version: 1, date: '2026-09-12', summary: 'initial' },
  { version: 2, date: '2026-10-08', summary: 'two' },
  { version: 3, date: '2026-10-09', summary: 'three' },
]
const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(from) + i * 86_400_000).toISOString().slice(0, 10))

describe('methodologyChangesInRange', () => {
  it('returns the changes dated inside the range (both ends included) and never the initial formula', () => {
    expect(methodologyChangesInRange('2026-09-01', '2026-10-20', CHANGES).map(c => c.version)).toEqual([2, 3])
    expect(methodologyChangesInRange('2026-10-08', '2026-10-08', CHANGES).map(c => c.version)).toEqual([2])
    expect(methodologyChangesInRange('2026-10-10', '2026-10-20', CHANGES)).toEqual([])
    expect(methodologyChangesInRange('2026-09-01', '2026-10-07', CHANGES)).toEqual([])
  })

  it('works on the real change log, whose dates are YYYY-MM-DD', () => {
    for (const c of METHODOLOGY_CHANGES) expect(c.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(methodologyChangesInRange('2000-01-01', '2999-12-31').map(c => c.version)).toEqual(METHODOLOGY_CHANGES.slice(1).map(c => c.version))
  })
})

describe('methodologyChangesInWindow', () => {
  const now = Date.parse('2026-10-20T12:00:00Z')
  it('7 days back holds none, 30 days back holds both', () => {
    expect(methodologyChangesInWindow(7, now, CHANGES)).toEqual([])
    expect(methodologyChangesInWindow(30, now, CHANGES).map(c => c.version)).toEqual([2, 3])
  })
  it('a change exactly `days` ago is inside, one day older is not', () => {
    expect(methodologyChangesInWindow(12, now, CHANGES).map(c => c.version)).toEqual([2, 3])
    expect(methodologyChangesInWindow(11, now, CHANGES).map(c => c.version)).toEqual([3])
  })
})

describe('trendMarkers', () => {
  it('marks the changes inside the shown period on a data date', () => {
    const d30 = days('2026-09-21', 30) // 21 Sep .. 20 Oct
    expect(trendMarkers(d30, CHANGES).map(m => [m.versions, m.at, m.label])).toEqual([[[2, 3], '2026-10-08', 'v2\u20133']])
  })
  it('changes within MARKER_GROUP_DAYS of the first of a group share one line (N2, review 2026-12-01)', () => {
    const c: MethodologyChange[] = [
      { version: 1, date: '2026-09-12', summary: '' },
      { version: 2, date: '2026-10-01', summary: '' },
      { version: 3, date: '2026-10-08', summary: '' }, // 7 days after v2: same line
      { version: 4, date: '2026-10-09', summary: '' }, // 8 days after v2: a new line
    ]
    const m = trendMarkers(days('2026-09-20', 30), c)
    expect(m.map(x => [x.label, x.at])).toEqual([['v2\u20133', '2026-10-01'], ['v4', '2026-10-09']])
  })
  it('a version that did not change the score (v6, the recommendation gate) draws no line', () => {
    expect(SCORE_UNCHANGED_VERSIONS.has(6)).toBe(true)
    const real = trendMarkers(days('2026-10-15', 40))
    expect(real.flatMap(x => x.versions)).not.toContain(6)
    expect(real.map(x => x.label)).toEqual(['v4\u20135', 'v7\u20139'])
  })
  it('a group whose versions are not consecutive lists them', () => {
    const c: MethodologyChange[] = [
      { version: 1, date: '2026-09-12', summary: '' },
      { version: 5, date: '2026-10-27', summary: '' },
      { version: 6, date: '2026-10-28', summary: '' },
      { version: 7, date: '2026-10-29', summary: '' },
    ]
    expect(trendMarkers(days('2026-10-20', 20), c).map(x => x.label)).toEqual(['v5, v7'])
  })
  it('a change before the first data date or after the last is not marked', () => {
    expect(trendMarkers(days('2026-10-09', 5), CHANGES).map(m => m.versions)).toEqual([[3]])
    expect(trendMarkers(days('2026-10-10', 5), CHANGES)).toEqual([])
    expect(trendMarkers(days('2026-09-20', 10), CHANGES)).toEqual([])
    expect(trendMarkers([], CHANGES)).toEqual([])
  })
  it('a change on a day without data sits on the next data date', () => {
    expect(trendMarkers(['2026-10-07', '2026-10-09', '2026-10-10'], CHANGES).map(m => [m.versions, m.at])).toEqual([[[2, 3], '2026-10-09']])
  })
})

describe('texts', () => {
  it('the chart summary names version and day', () => {
    const m = trendMarkers(days('2026-09-21', 30), CHANGES)
    expect(trendMarkersSummary(m)).toBe('Methodology changed to v2 on 8 Oct and v3 on 9 Oct.')
    expect(trendMarkersSummary(trendMarkers(days('2026-10-09', 5), CHANGES))).toBe('Methodology changed to v3 on 9 Oct.')
    expect(trendMarkersSummary([])).toBe('')
  })
})

describe('placeMarkerLabels', () => {
  it('puts a label right of its line when there is room', () => {
    expect(placeMarkerLabels([100], 300)).toEqual([{ side: 'right', row: 0 }])
  })
  it('puts it left at the right edge of the plot', () => {
    expect(placeMarkerLabels([290], 300)).toEqual([{ side: 'left', row: 0 }])
  })
  it('two close lines: the first label goes left, the second right, so they read in order on one row', () => {
    expect(placeMarkerLabels([100, 108], 300)).toEqual([{ side: 'left', row: 0 }, { side: 'right', row: 0 }])
  })
  it('two close lines with no room on the right: the second label drops to the next row', () => {
    expect(placeMarkerLabels([100, 103], 112)).toEqual([{ side: 'left', row: 0 }, { side: 'left', row: 1 }])
  })
  it('a close pair at the right edge: left of both lines, on two rows', () => {
    expect(placeMarkerLabels([290, 294], 300)).toEqual([{ side: 'left', row: 0 }, { side: 'left', row: 1 }])
  })
  it('lines far apart keep one row', () => {
    expect(placeMarkerLabels([20, 120, 220], 300).map(p => p.row)).toEqual([0, 0, 0])
  })
})

describe('scoreRulesNote (monthly report)', () => {
  const names: Record<string, string> = { '2026-08': 'August', '2026-09': 'September', '2026-10': 'October', '2026-11': 'November' }
  const note = (m: string, p: string | null, c = CHANGES) => scoreRulesNote(m, p, x => names[x] ?? x, c)
  it('names both compared months, counts days, and is null without a change or a comparison', () => {
    expect(note('2026-10', '2026-09')).toBe('The way the score is computed changed twice in October, so part of a change can come from the new rules, not from the mint.')
    expect(note('2026-11', '2026-10', [...CHANGES, { version: 4, date: '2026-11-03', summary: '' }, { version: 5, date: '2026-11-03', summary: '' }]))
      .toContain('changed twice in October and once in November,')
    expect(note('2026-09', '2026-08')).toBeNull() // the initial formula is not a change
    expect(note('2026-10', null)).toBeNull()
  })
  it('versions that only changed the recommendation gate do not count, and every one of them says so', () => {
    expect(scoreChangeDays('2026-10')).toBe(4) // v2 to v5; not v6
    for (const v of SCORE_UNCHANGED_VERSIONS) expect(METHODOLOGY_CHANGES.find(c => c.version === v)?.summary).toContain('the score formula is unchanged')
    expect(METHODOLOGY_CHANGES.filter(c => c.summary.includes('the score formula is unchanged')).map(c => c.version)).toEqual([...SCORE_UNCHANGED_VERSIONS])
  })
})
