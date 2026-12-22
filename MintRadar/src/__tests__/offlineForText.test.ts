import { describe, it, expect } from 'vitest'
import { offlineForText } from '@/utils/unavailableMint'

describe('offlineForText (Mint Detail header, U2 2026-12-22)', () => {
  const NOW = Date.parse('2026-12-22T12:00:00Z')
  const at = (h: number) => new Date(NOW - h * 3_600_000).toISOString()
  it('days from 24 hours on, hours before, the bare word under an hour or without a usable time', () => {
    expect(offlineForText(at(5 * 24 + 3), NOW)).toBe('Offline for 5 days')
    expect(offlineForText(at(24), NOW)).toBe('Offline for 1 day')
    expect(offlineForText(at(5), NOW)).toBe('Offline for 5 hours')
    expect(offlineForText(at(1), NOW)).toBe('Offline for 1 hour')
    expect(offlineForText(at(0.5), NOW)).toBe('Offline')
    expect(offlineForText(null, NOW)).toBe('Offline')
    expect(offlineForText('nonsense', NOW)).toBe('Offline')
  })
})
