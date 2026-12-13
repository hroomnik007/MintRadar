import { describe, it, expect } from 'vitest'
import { isV3KeysetId, keysetIdVersion } from '@/utils/keysetVersion'

describe('isV3KeysetId', () => {
  it('accepts 02 followed by 64 lowercase hex characters', () => {
    expect(isV3KeysetId('02' + 'ab'.repeat(32))).toBe(true)
  })
  it('rejects v1, v2, short, uppercase and legacy ids', () => {
    expect(isV3KeysetId('00ad268c4d1f5826')).toBe(false)
    expect(isV3KeysetId('01' + 'ab'.repeat(32))).toBe(false)
    expect(isV3KeysetId('02' + 'ab'.repeat(7))).toBe(false) // a short id from a cashuB token
    expect(isV3KeysetId('02' + 'AB'.repeat(32))).toBe(false)
    expect(isV3KeysetId('I2yN+iRYfkzT')).toBe(false)
  })
})

describe('keysetIdVersion (Mint Detail version chip, 2026-12-13)', () => {
  it('names the NUT-02 id version: v1, v2, v3, legacy', () => {
    expect(keysetIdVersion('00ad268c4d1f5826')).toBe('v1')
    expect(keysetIdVersion('01' + 'ab'.repeat(32))).toBe('v2')
    expect(keysetIdVersion('02' + 'ab'.repeat(32))).toBe('v3')
    expect(keysetIdVersion('I2yN+iRYfkzT')).toBe('legacy')
  })
  it('gives no version for an id of no known form (no chip then)', () => {
    expect(keysetIdVersion('00ad268c')).toBeNull() // short hex: not v1, and hex-only is never legacy
    expect(keysetIdVersion('01' + 'AB'.repeat(32))).toBeNull()
    expect(keysetIdVersion('03' + 'ab'.repeat(32))).toBeNull()
    expect(keysetIdVersion('<img src=x>')).toBeNull()
    expect(keysetIdVersion('')).toBeNull()
  })
})
