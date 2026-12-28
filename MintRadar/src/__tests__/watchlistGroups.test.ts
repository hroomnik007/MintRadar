import { describe, it, expect } from 'vitest'
import { needsALook } from '@/utils/watchlistGroups'
import { switchedOffSide } from '@/utils/mintFormatting'

const off = { methods: [], disabled: true }

describe('needsALook', () => {
  it('not online, degraded, archived or unknown', () => {
    for (const m of [{ online: false }, { online: null }, { online: true, degraded: true }, { online: false, archived: true }, undefined]) expect(needsALook(m)).toBe(true)
  })
  it('deposits or withdrawals off, or a Low score', () => {
    expect(needsALook({ online: true, reliabilityScore: 90, nutsLimits: { '4': off } })).toBe(true)
    expect(needsALook({ online: true, reliabilityScore: 90, nutsLimits: { '5': off } })).toBe(true)
    expect(needsALook({ online: true, reliabilityScore: 39, nutsLimits: null })).toBe(true)
  })
  it('an online mint with a Moderate or no score is fine', () => {
    expect(needsALook({ online: true, reliabilityScore: 40, nutsLimits: {} })).toBe(false)
    expect(needsALook({ online: true, reliabilityScore: null })).toBe(false)
  })
})

describe('switchedOffSide', () => {
  it('names withdrawals first when both are off', () => {
    expect(switchedOffSide({ '4': off, '5': off })).toBe('withdrawals')
    expect(switchedOffSide({ '4': off, '5': { disabled: false } })).toBe('deposits')
    expect(switchedOffSide({ '4': {} })).toBeNull()
    expect(switchedOffSide(null)).toBeNull()
  })
})
