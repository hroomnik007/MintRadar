import { describe, it, expect } from 'vitest'
import { maintenanceNotice, maintenanceRowText, parseMaintenanceWindows } from '@/utils/maintenanceText'
import { maintenanceWindowText } from '@/utils/maintenanceRules'

const W = { startsAt: '2026-12-12T02:00:00.000Z', endsAt: '2026-12-12T04:00:00.000Z' }
const at = (iso: string) => new Date(iso).getTime()

describe('maintenanceWindowText', () => {
  it('one day: "12 Dec, 02:00–04:00 UTC"', () => {
    expect(maintenanceWindowText(new Date(W.startsAt), new Date(W.endsAt))).toBe('12 Dec, 02:00–04:00 UTC')
  })
  it('across midnight names both days', () => {
    expect(maintenanceWindowText(new Date('2026-12-12T23:00:00Z'), new Date('2026-12-13T02:30:00Z'))).toBe('12 Dec 23:00 – 13 Dec 02:30 UTC')
  })
})

describe('maintenanceNotice', () => {
  it('none without a window', () => {
    expect(maintenanceNotice(null, at('2026-12-12T00:00:00Z'))).toBeNull()
    expect(maintenanceNotice(undefined, at('2026-12-12T00:00:00Z'))).toBeNull()
  })
  it('upcoming', () => {
    expect(maintenanceNotice(W, at('2026-12-11T20:00:00Z'))).toBe("Planned maintenance on 12 Dec, 02:00–04:00 UTC, announced with the mint's own key. Failed checks in that window are not counted.")
  })
  it('during the window and its 15-minute grace period', () => {
    const text = "In planned maintenance: 12 Dec, 02:00–04:00 UTC, announced with the mint's own key. Failed checks are not counted until 15 minutes after it ends."
    expect(maintenanceNotice(W, at('2026-12-12T03:00:00Z'))).toBe(text)
    expect(maintenanceNotice(W, at('2026-12-12T04:14:59Z'))).toBe(text)
  })
  it('gone once the grace period is over', () => {
    expect(maintenanceNotice(W, at('2026-12-12T04:15:00Z'))).toBeNull()
  })
  it('ignores a malformed window', () => {
    expect(maintenanceNotice({ startsAt: 'x', endsAt: W.endsAt }, 0)).toBeNull()
  })
})

describe('History rows and the response parser', () => {
  it('marks an upcoming window', () => {
    expect(maintenanceRowText(W, at('2026-12-11T00:00:00Z'))).toBe('12 Dec, 02:00–04:00 UTC (upcoming)')
    expect(maintenanceRowText(W, at('2026-12-13T00:00:00Z'))).toBe('12 Dec, 02:00–04:00 UTC')
  })
  it('keeps only well-formed windows', () => {
    expect(parseMaintenanceWindows({ windows: [W, { startsAt: 1 }, null] })).toEqual([W])
    expect(parseMaintenanceWindows(null)).toEqual([])
    expect(parseMaintenanceWindows({ windows: 'x' })).toEqual([])
  })
})
