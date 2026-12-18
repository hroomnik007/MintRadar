import { describe, it, expect } from 'vitest'
import { softwareFreshness, freshnessBucket } from '@/utils/softwareFreshness'

const v = (ver: string, count: number, badge: 'latest' | 'outdated' | null, minorsBehind: number | null) => ({ ver, count, badge, minorsBehind })
const text = (f: ReturnType<typeof softwareFreshness>) => f.sentence.map(p => p.text).join(' · ')

describe('ST2 software freshness (report 1216c)', () => {
  it('buckets: latest, one behind, outdated (2 or more, the shared rule), not comparable', () => {
    expect(freshnessBucket(v('0.22.1', 1, 'latest', 0))).toBe('latest')
    expect(freshnessBucket(v('0.21.0', 1, null, 1))).toBe('behind')
    expect(freshnessBucket(v('0.20.0', 1, 'outdated', 2))).toBe('outdated')
    expect(freshnessBucket(v('0.23.0rc1', 1, null, null))).toBe('unknown')
  })

  it('the mockup sentence and the bar order; the outdated part is marked', () => {
    const f = softwareFreshness([v('0.22.1', 10, 'latest', 0), v('0.22.0', 6, 'latest', 0), v('0.21.4', 2, null, 1), v('0.16.0', 7, 'outdated', 6)], '0.22')
    expect(text(f)).toBe('16 on the latest 0.22 · 2 one version behind · 7 outdated')
    expect(f.parts).toEqual([{ bucket: 'latest', count: 16 }, { bucket: 'behind', count: 2 }, { bucket: 'outdated', count: 7 }])
    expect(f.sentence.find(p => p.warn)?.text).toBe('7 outdated')
  })

  it('nothing to compare (Nutshell-CF, LekMint): the versions and "no public releases to compare"', () => {
    expect(text(softwareFreshness([v('0.0.1', 2, null, null)], null))).toBe('2 on 0.0.1 · no public releases to compare')
    expect(text(softwareFreshness([v('1.1.2', 1, null, null), v('1.0', 3, null, null), v('0.9', 1, null, null)], null)))
      .toBe('3 on 1.0, 1 on 1.1.2, 1 on others · no public releases to compare')
    expect(softwareFreshness([v('0.0.1', 2, null, null)], null).parts).toEqual([{ bucket: 'unknown', count: 2 }])
  })

  it('a few mints without a comparable version beside comparable ones are named as such', () => {
    expect(text(softwareFreshness([v('0.18.0', 4, 'latest', 0), v('', 1, null, null)], '0.18'))).toBe('4 on the latest 0.18 · 1 not comparable')
  })
})
