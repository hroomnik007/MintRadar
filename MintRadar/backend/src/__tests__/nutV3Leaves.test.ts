import { describe, it, expect } from 'vitest'
import { allActiveKeysetsV3, listsNut10Leaves, v3LeafNutKeys, V3_LEAF_FOR_NUT } from '../shared/nutV3Leaves.js'
import { isNutOffered } from '../shared/nutSupport.js'

const V3 = (c: string) => '02' + c.repeat(64)
const V1 = '00ad268c4d1f5826'
const off = (nuts: Record<string, unknown>) => (k: string) => isNutOffered(nuts[k])

describe('allActiveKeysetsV3', () => {
  it('true only for a non-empty list of v3 ids', () => {
    expect(allActiveKeysetsV3([V3('a'), V3('b')])).toBe(true)
    expect(allActiveKeysetsV3([V3('a'), V1])).toBe(false)
    expect(allActiveKeysetsV3([V1])).toBe(false)
    expect(allActiveKeysetsV3([])).toBe(false)
    expect(allActiveKeysetsV3(null)).toBe(false)
    expect(allActiveKeysetsV3(['02' + 'ab'.repeat(7)])).toBe(false) // short id
  })
})

describe('v3LeafNutKeys', () => {
  const nuts = { '10': { supported: true, leaves: ['0001', '0002', '0003', '0004'] } }
  it('maps 0001 to NUT-11 and 0003 to NUT-14 on an all-v3 mint', () => {
    expect(V3_LEAF_FOR_NUT).toEqual({ '11': '0001', '14': '0003' })
    expect(v3LeafNutKeys(nuts, [V3('a')], off(nuts))).toEqual(['11', '14'])
    expect(v3LeafNutKeys({ '10': { leaves: ['0003'] } }, [V3('a')], () => false)).toEqual(['14'])
    expect(v3LeafNutKeys({ '10': { leaves: ['0001'.toUpperCase()] } }, [V3('a')], () => false)).toEqual(['11'])
  })
  it('nothing for a mint with any older keyset or unchecked keysets: zero effect on current mints', () => {
    expect(v3LeafNutKeys(nuts, [V3('a'), V1], off(nuts))).toEqual([])
    expect(v3LeafNutKeys(nuts, [V1], off(nuts))).toEqual([])
    expect(v3LeafNutKeys(nuts, null, off(nuts))).toEqual([])
  })
  it('nothing when NUT-10 is not offered or lists no leaves', () => {
    expect(v3LeafNutKeys({ '10': { supported: false, leaves: ['0001'] } }, [V3('a')], () => false)).toEqual([])
    expect(v3LeafNutKeys({ '10': { disabled: true, leaves: ['0001'] } }, [V3('a')], () => false)).toEqual([])
    expect(v3LeafNutKeys({ '10': {} }, [V3('a')], () => false)).toEqual([])
    expect(v3LeafNutKeys({}, [V3('a')], () => false)).toEqual([])
    expect(listsNut10Leaves({ '10': { leaves: 'x' } })).toBe(false)
  })
  it('a NUT already listed directly is not counted twice', () => {
    const both = { ...nuts, '11': {}, '14': { supported: false } }
    expect(v3LeafNutKeys(both, [V3('a')], off(both))).toEqual(['14'])
  })
})
