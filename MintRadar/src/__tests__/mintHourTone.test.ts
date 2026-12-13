import { describe, it, expect } from 'vitest'
import { dayTone, mintHourTone, PROBES_PER_HOUR } from '@/utils/uptimeBars'

// One mint's hourly bars (2026-12-13 review, U1): an hour holds 12 probes, so the amber step must be reachable.
const hourPct = (failed: number): number => Math.floor((PROBES_PER_HOUR - failed) / PROBES_PER_HOUR * 1000) / 10

describe('mintHourTone', () => {
  it('a full hour is green, no probe is none', () => {
    expect(mintHourTone(100)).toBe('ok')
    expect(mintHourTone(null)).toBe('none')
  })
  it('1 or 2 failed probes of a full hour are amber, 3 or more red', () => {
    expect(mintHourTone(hourPct(1))).toBe('warn')
    expect(mintHourTone(hourPct(2))).toBe('warn')
    expect(mintHourTone(hourPct(3))).toBe('down')
    expect(mintHourTone(hourPct(12))).toBe('down')
  })
  it('differs from the daily marks, where one failed probe of an hour is already red', () => {
    expect(dayTone(hourPct(1))).toBe('down')
  })
})
