import { describe, it, expect } from 'vitest'
import { isV3KeysetId } from '@/utils/keysetVersion'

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
