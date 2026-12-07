import { describe, it, expect } from 'vitest'
import { keysetVersionsOf, nut10LeavesOf, v3ValidOf, NUT10_LEAVES_MAX } from '../keysetVersions.js'
import type { WalletKeyset } from '../walletApi.js'

const ks = (id: string, o: Partial<WalletKeyset> = {}): WalletKeyset =>
  ({ id, unit: 'sat', active: true, inputFeePpk: 0, finalExpiry: null, idVersion: 'unknown', idValid: null, ...o })
const V3A = '02' + 'a'.repeat(64)
const V3B = '02' + 'b'.repeat(64)

describe('nut10LeavesOf', () => {
  it('reads "10": { leaves } as sorted, deduplicated lowercase 4-hex tags', () => {
    expect(nut10LeavesOf({ '10': { supported: true, leaves: ['0004', '0001', '000A', '0001'] } })).toEqual(['0001', '0004', '000a'])
  })
  it('drops anything that is not a 4-hex string and caps the list', () => {
    expect(nut10LeavesOf({ '10': { leaves: ['1', 1, null, '00011', 'zzzz', '<b>x', '0002'] } })).toEqual(['0002'])
    const many = Array.from({ length: 100 }, (_, i) => i.toString(16).padStart(4, '0'))
    expect(nut10LeavesOf({ '10': { leaves: many } })).toHaveLength(NUT10_LEAVES_MAX)
  })
  it('[] when NUT-10 lists no leaves (or is off or missing), null when the NUTs are unknown', () => {
    expect(nut10LeavesOf({ '10': { supported: true } })).toEqual([])
    expect(nut10LeavesOf({ '10': { supported: false, leaves: ['0001'] } })).toEqual([])
    expect(nut10LeavesOf({ '4': {} })).toEqual([])
    expect(nut10LeavesOf({ '10': true })).toEqual([])
    expect(nut10LeavesOf(null)).toBeNull()
    expect(nut10LeavesOf(undefined)).toBeNull()
  })
})

describe('v3ValidOf', () => {
  it('keeps the boolean v3valid entries of keysets_json by id', () => {
    expect([...v3ValidOf([{ id: V3A, v3valid: true }, { id: V3B, v3valid: null }, { id: 'x' }, null, 5])]).toEqual([[V3A, true]])
    expect(v3ValidOf(null).size).toBe(0)
  })
})

describe('keysetVersionsOf', () => {
  it('counts active keysets by version (v3 named) and takes the v3 verdict for v3 ids', () => {
    const out = keysetVersionsOf(
      [ks('00aaaaaaaaaaaaaa', { idVersion: 'v1', idValid: true }), ks(V3A), ks(V3B, { active: false }), ks('I2yN+iRYfkzT', { idVersion: 'legacy' }), ks('02' + 'f'.repeat(14))],
      '2026-12-07T09:00:00.000Z', new Map([[V3A, false]]), { '10': { leaves: ['0001'] } },
    )
    expect(out).toEqual({
      checkedAt: '2026-12-07T09:00:00.000Z',
      active: { v1: 1, v2: 0, v3: 1, legacy: 1, unknown: 1 },
      keysets: [
        { id: '00aaaaaaaaaaaaaa', version: 'v1', idValid: true },
        { id: V3A, version: 'v3', idValid: false },
        { id: V3B, version: 'v3', idValid: null },
        { id: 'I2yN+iRYfkzT', version: 'legacy', idValid: null },
        { id: '02' + 'f'.repeat(14), version: 'unknown', idValid: null },
      ],
      nut10Leaves: ['0001'],
    })
  })
  it('a mint never checked: zero counts, no keysets, checkedAt null', () => {
    expect(keysetVersionsOf([], null, undefined, null)).toEqual({ checkedAt: null, active: { v1: 0, v2: 0, v3: 0, legacy: 0, unknown: 0 }, keysets: [], nut10Leaves: null })
  })
})
