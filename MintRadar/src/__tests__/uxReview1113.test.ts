import { describe, it, expect } from 'vitest'
import { uptime30dOutageNote } from '@/utils/mintDetailFacts'

describe('uptime30dOutageNote: the outage count after the 30-day uptime', () => {
  it('adds the count whenever the window had an outage, at every uptime (MH4, headers report v3)', () => {
    expect(uptime30dOutageNote(100, 1)).toBe(' · 1 outage')
    expect(uptime30dOutageNote(100, 3)).toBe(' · 3 outages')
    expect(uptime30dOutageNote(100, 0)).toBe('')
    expect(uptime30dOutageNote(100, undefined)).toBe('')
    expect(uptime30dOutageNote(99.9, 1)).toBe(' · 1 outage')
    expect(uptime30dOutageNote(99.5, 2)).toBe(' · 2 outages')
    expect(uptime30dOutageNote(99.4, 2)).toBe(' · 2 outages') // MH4 (2026-12-16): the count at every uptime
    expect(uptime30dOutageNote(98.7, 3)).toBe(' · 3 outages')
    expect(uptime30dOutageNote(null, 2)).toBe('')
  })
})
