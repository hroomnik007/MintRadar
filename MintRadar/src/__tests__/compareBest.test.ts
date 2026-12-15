import { describe, it, expect } from 'vitest'
import { bestFlags, BEST_MARGIN } from '@/utils/compareBest'

describe('bestFlags (Compare "BEST" tag)', () => {
  it('higher is better: the single highest value gets the tag', () => {
    expect(bestFlags([92, 88], 'higher')).toEqual([true, false])
    expect(bestFlags([70, 99.5, 99.4, 10], 'higher')).toEqual([false, true, false, false])
  })
  it('lower is better: the single lowest value gets the tag (latency)', () => {
    expect(bestFlags([120, 85, 300], 'lower')).toEqual([false, true, false])
  })
  it('equal values: no tag (100% vs 100%)', () => {
    expect(bestFlags([100, 100], 'higher')).toEqual([false, false])
  })
  it('a tie at the top among three or four mints: no tag for anyone', () => {
    expect(bestFlags([100, 100, 97], 'higher')).toEqual([false, false, false])
    expect(bestFlags([50, 80, 50, 50], 'lower')).toEqual([false, false, false, false])
  })
  it('a tie below the top does not matter', () => {
    expect(bestFlags([90, 80, 80], 'higher')).toEqual([true, false, false])
  })
  it('a missing or pending value (null) anywhere: no tag', () => {
    expect(bestFlags([99, null], 'higher')).toEqual([false, false])
    expect(bestFlags([null, 40, 300], 'lower')).toEqual([false, false, false])
  })
  it('a non-finite value counts as missing', () => {
    expect(bestFlags([Number.NaN, 5], 'lower')).toEqual([false, false])
  })
  it('fewer than two mints: no tag', () => {
    expect(bestFlags([100], 'higher')).toEqual([false])
    expect(bestFlags([], 'higher')).toEqual([])
  })
  it('zero is a value, not a missing one', () => {
    expect(bestFlags([0, 12], 'higher')).toEqual([false, true])
    expect(bestFlags([0, 12], 'lower')).toEqual([true, false])
  })

  describe('margins (owner 2026-12-15): a lead too small to matter is no winner', () => {
    it('score: at least 3 points over the runner-up', () => {
      expect(bestFlags([99, 98, 97], 'higher', BEST_MARGIN.reliability)).toEqual([false, false, false])
      expect(bestFlags([99, 97], 'higher', BEST_MARGIN.reliability)).toEqual([false, false])
      expect(bestFlags([99, 96, 90], 'higher', BEST_MARGIN.reliability)).toEqual([true, false, false])
    })
    it('uptime: at least 1 percentage point', () => {
      expect(bestFlags([100, 99.5], 'higher', BEST_MARGIN.uptime)).toEqual([false, false])
      expect(bestFlags([100, 99], 'higher', BEST_MARGIN.uptime)).toEqual([true, false])
    })
    it('latency: at least 50 ms AND 20 % of the runner-up', () => {
      expect(bestFlags([413, 480], 'lower', BEST_MARGIN.latency)).toEqual([false, false]) // 67 ms but 14 %
      expect(bestFlags([30, 60], 'lower', BEST_MARGIN.latency)).toEqual([false, false]) // 50 % but 30 ms
      expect(bestFlags([249, 413, 900], 'lower', BEST_MARGIN.latency)).toEqual([true, false, false])
      expect(bestFlags([100, 150], 'lower', BEST_MARGIN.latency)).toEqual([true, false]) // exactly 50 ms and 33 %
    })
    it('no margin keeps "strictly better" (fee, NUT count)', () => {
      expect(bestFlags([13, 12], 'higher')).toEqual([true, false])
    })
  })
})
