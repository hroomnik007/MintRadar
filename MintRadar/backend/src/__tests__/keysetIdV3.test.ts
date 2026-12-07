import { describe, it, expect } from 'vitest'
import { classifyKeysetId, classifyKeysetIdV3, isV3KeysetId, deriveKeysetIdV3, verifyKeysetIdV3, verifyKeysetId } from '../keysetId.js'
import { NUT02_V3_VECTORS as V3 } from './fixtures/nut02V3Vectors.js'

const vectors = Object.values(V3)

describe('keysets v3 ("02") ids', () => {
  it.each(Object.entries(V3))('derives the published id of %s', (_name, v) => {
    expect(deriveKeysetIdV3(v.keys, v.unit, v.fee)).toBe(v.id)
    expect(verifyKeysetIdV3(v.id, v.keys, v.unit, v.fee)).toBe(true)
  })

  it('final_expiry is not committed: vector 2 has one and its id is derived without it', () => {
    expect(V3.v3_2.expiry).toBe(2000000000)
    expect(deriveKeysetIdV3(V3.v3_2.keys, 'sat', 100)).toBe(V3.v3_2.id)
  })

  it('a different unit, fee or key set gives a different id (a mismatch is false, not null)', () => {
    const v = V3.v3_1
    expect(verifyKeysetIdV3(v.id, v.keys, 'usd', 0)).toBe(false)
    expect(verifyKeysetIdV3(v.id, v.keys, 'sat', 1)).toBe(false)
    expect(verifyKeysetIdV3(v.id, V3.v3_3.keys, 'sat', 0)).toBe(false)
    // fee null is fee 0
    expect(deriveKeysetIdV3(v.keys, 'sat', null)).toBe(v.id)
  })

  it('malformed input cannot be checked (null): bad unit, amount, key, no keys, a non-v3 id', () => {
    const v = V3.v3_1
    const key = Object.values(v.keys)[0] as string
    expect(deriveKeysetIdV3(v.keys, 'SAT', 0)).toBeNull()
    expect(deriveKeysetIdV3(v.keys, 'sat', -1)).toBeNull()
    expect(deriveKeysetIdV3({ '01': key }, 'sat', 0)).toBeNull()
    expect(deriveKeysetIdV3({ '1': key.toUpperCase() }, 'sat', 0)).toBeNull()
    expect(deriveKeysetIdV3({ '1': key.slice(2) }, 'sat', 0)).toBeNull()
    expect(deriveKeysetIdV3({ '1': '02' + 'ab'.repeat(32) }, 'sat', 0)).toBeNull() // a secp256k1 key is not a G2 point
    expect(deriveKeysetIdV3({}, 'sat', 0)).toBeNull()
    expect(verifyKeysetIdV3('00456a94ab4e1c46', v.keys, 'sat', 0)).toBeNull()
  })

  it('classifyKeysetId is unchanged: a v3 id stays "unknown" there and verifyKeysetId cannot check it', () => {
    for (const v of vectors) {
      expect(classifyKeysetId(v.id)).toBe('unknown')
      expect(verifyKeysetId(v.id, v.keys, v.unit, v.fee, v.expiry)).toBeNull()
      expect(isV3KeysetId(v.id)).toBe(true)
      expect(classifyKeysetIdV3(v.id)).toBe('v3')
    }
    expect(classifyKeysetIdV3('00456a94ab4e1c46')).toBe('v1')
    expect(classifyKeysetIdV3('01' + 'a'.repeat(64))).toBe('v2')
    expect(classifyKeysetIdV3('I2yN+iRYfkzT')).toBe('legacy')
    for (const id of ['02' + 'a'.repeat(14), '02' + 'A'.repeat(64), '02' + 'a'.repeat(65), '03' + 'a'.repeat(64)]) {
      expect(isV3KeysetId(id), id).toBe(false)
      expect(classifyKeysetIdV3(id), id).toBe('unknown')
    }
  })
})
