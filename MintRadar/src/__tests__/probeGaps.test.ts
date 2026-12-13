import { describe, it, expect } from 'vitest'
import { parseProbeGaps, probeGapText } from '@/hooks/useProbeGaps'

// The Mints page banner for our own probe's network gaps (2026-12-10).
const NOW = new Date('2026-12-10T12:00:00Z')

describe('parseProbeGaps', () => {
  it('accepts the server shape and rejects anything else', () => {
    expect(parseProbeGaps({ gaps: [] })).toEqual([])
    expect(parseProbeGaps({ gaps: [{ start: '2026-12-10T03:10:00Z', end: '2026-12-10T03:20:00Z' }] }))
      .toEqual([{ start: '2026-12-10T03:10:00Z', end: '2026-12-10T03:20:00Z' }])
    for (const body of [null, [], {}, { gaps: 'x' }, { gaps: [{ start: 'x', end: '2026-12-10T03:20:00Z' }] }, { gaps: [{ start: '2026-12-10T03:10:00Z' }] }]) {
      expect(parseProbeGaps(body)).toBeNull()
    }
  })
})

describe('probeGapText', () => {
  it('nothing without a gap', () => {
    expect(probeGapText([], NOW)).toBeNull()
  })
  it('one window, one cycle, another day, several windows', () => {
    expect(probeGapText([{ start: '2026-12-10T03:10:02Z', end: '2026-12-10T03:20:01Z' }], NOW))
      .toBe('Our probe lost its network from 03:10 to 03:20 UTC. Checks from that time are not counted and sent no alerts.')
    expect(probeGapText([{ start: '2026-12-10T03:10:02Z', end: '2026-12-10T03:10:02Z' }], NOW))
      .toBe('Our probe lost its network at 03:10 UTC. Checks from that time are not counted and sent no alerts.')
    expect(probeGapText([{ start: '2026-12-09T23:55:00Z', end: '2026-12-10T00:05:00Z' }], NOW))
      .toBe('Our probe lost its network from 9 Dec 23:55 to 00:05 UTC. Checks from that time are not counted and sent no alerts.')
    expect(probeGapText([
      { start: '2026-12-10T03:10:00Z', end: '2026-12-10T03:20:00Z' },
      { start: '2026-12-10T07:45:00Z', end: '2026-12-10T07:45:00Z' },
    ], NOW)).toBe('Our probe lost its network 2 times in the last 24 hours: 03:10–03:20 and 07:45 UTC. Checks from that time are not counted and sent no alerts.')
  })
})
