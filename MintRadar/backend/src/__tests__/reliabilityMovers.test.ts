import { describe, it, expect } from 'vitest'
import { computeReliabilityMovers, RELIABILITY_MOVER_THRESHOLD, type MintScoreSnapshot } from '../reliabilityMovers.js'

function snap(url: string, latestScore: number, oldScore: number, name: string | null = null): MintScoreSnapshot {
  return { url, name, latestScore, oldScore }
}

describe('computeReliabilityMovers', () => {
  it('exports the documented +/-3 threshold', () => {
    expect(RELIABILITY_MOVER_THRESHOLD).toBe(3)
  })

  describe('threshold boundary (edge cases from the spec)', () => {
    it('excludes a mint with exactly a 2.9-point rise (below threshold)', () => {
      const { risers } = computeReliabilityMovers([snap('a', 82.9, 80)])
      expect(risers).toHaveLength(0)
    })

    it('includes a mint with exactly a 3.0-point rise (at threshold, inclusive)', () => {
      const { risers } = computeReliabilityMovers([snap('a', 83, 80)])
      expect(risers).toHaveLength(1)
      expect(risers[0].delta).toBe(3)
    })

    it('includes a mint with a 3.1-point rise (above threshold)', () => {
      const { risers } = computeReliabilityMovers([snap('a', 83.1, 80)])
      expect(risers).toHaveLength(1)
    })

    it('excludes a mint with exactly a 2.9-point fall (below threshold)', () => {
      const { fallers } = computeReliabilityMovers([snap('a', 77.1, 80)])
      expect(fallers).toHaveLength(0)
    })

    it('includes a mint with exactly a 3.0-point fall (at threshold, inclusive)', () => {
      const { fallers } = computeReliabilityMovers([snap('a', 77, 80)])
      expect(fallers).toHaveLength(1)
      expect(fallers[0].delta).toBe(-3)
    })

    it('includes a mint with a 3.1-point fall (above threshold)', () => {
      const { fallers } = computeReliabilityMovers([snap('a', 76.9, 80)])
      expect(fallers).toHaveLength(1)
    })
  })

  describe('no qualifying mints', () => {
    it('returns empty risers and fallers when every delta is within +/-3', () => {
      const result = computeReliabilityMovers([snap('a', 81, 80), snap('b', 79, 80), snap('c', 80, 80)])
      expect(result).toEqual({ risers: [], fallers: [] })
    })

    it('returns empty arrays for an empty snapshot list', () => {
      expect(computeReliabilityMovers([])).toEqual({ risers: [], fallers: [] })
    })
  })

  describe('ranking and top-5 cap (RELIABILITY_MOVER_TOP_N; 3 until 2026-12-16, 4 until 2026-12-17)', () => {
    it('sorts risers by delta descending and caps at 5', () => {
      const { risers } = computeReliabilityMovers([
        snap('small', 84, 80),   // +4
        snap('biggest', 95, 80), // +15
        snap('mid', 90, 80),     // +10
        snap('smallest-qualifying', 83, 80), // +3
        snap('fifth', 88, 80),   // +8
        snap('sixth', 86, 80),   // +6
        snap('seventh', 85, 80), // +5 — dropped, only the top 5 kept
      ])
      expect(risers.map(r => r.url)).toEqual(['biggest', 'mid', 'fifth', 'sixth', 'seventh'])
      expect(risers).toHaveLength(5)
    })

    it('sorts fallers by delta ascending (most negative first) and caps at 5', () => {
      const { fallers } = computeReliabilityMovers([
        snap('small', 76, 80),        // -4
        snap('biggest-drop', 60, 80), // -20
        snap('mid-drop', 70, 80),     // -10
        snap('smallest-qualifying', 77, 80), // -3
        snap('fifth-drop', 72, 80),   // -8
        snap('sixth-drop', 74, 80),   // -6
        snap('seventh-drop', 75, 80), // -5 — dropped, only the top 5 kept
      ])
      expect(fallers.map(f => f.url)).toEqual(['biggest-drop', 'mid-drop', 'fifth-drop', 'sixth-drop', 'seventh-drop'])
      expect(fallers).toHaveLength(5)
    })
  })

  it('a mint excluded for insufficient history simply never appears in the input snapshots (SQL INNER JOIN concern, not this function)', () => {
    // fetchOgMintData-style SQL exclusion happens before this function ever runs —
    // computeReliabilityMovers only ever sees mints that already have both snapshots.
    const result = computeReliabilityMovers([snap('has-both-snapshots', 90, 80)])
    expect(result.risers).toHaveLength(1)
  })

  it('preserves mint name and url in the output', () => {
    const { risers } = computeReliabilityMovers([snap('https://mint.example.com', 90, 80, 'Example Mint')])
    expect(risers[0]).toEqual({ url: 'https://mint.example.com', name: 'Example Mint', delta: 10 })
  })

  it('handles a null mint name without crashing', () => {
    const { risers } = computeReliabilityMovers([snap('https://mint.example.com', 90, 80, null)])
    expect(risers[0].name).toBeNull()
  })
})

describe('test mints are excluded before the top-N cut', () => {
  const TEST = 'https://testnut.cashu.space'
  it('a test mint with the biggest fall is not shown; the next mint takes its place', () => {
    const snaps = [
      snap(TEST, 10, 90),                          // -80: would be first
      snap('https://a.example', 70, 80),           // -10
      snap('https://b.example', 74, 80),           // -6
      snap('https://c.example', 75, 80),           // -5
      snap('https://d.example', 76, 80),           // -4
      snap('https://e.example', 77, 80),           // -3
      snap('https://f.example', 77, 80),           // -3, only after e (equal deltas keep the input order)
    ]
    const { fallers } = computeReliabilityMovers(snaps)
    expect(fallers.map(m => m.url)).toEqual(['https://a.example', 'https://b.example', 'https://c.example', 'https://d.example', 'https://e.example'])
  })
  it('a test mint with the biggest rise is not shown either', () => {
    const { risers } = computeReliabilityMovers([
      snap('https://nofee.testnut.cashu.space', 100, 20),
      snap('https://a.example', 90, 80),
    ])
    expect(risers.map(m => m.url)).toEqual(['https://a.example'])
  })
  it('matches the test list the way isTestMint does (trailing slash)', () => {
    const { fallers } = computeReliabilityMovers([snap(`${TEST}/`, 10, 90), snap('https://a.example', 70, 80)])
    expect(fallers.map(m => m.url)).toEqual(['https://a.example'])
  })
})

