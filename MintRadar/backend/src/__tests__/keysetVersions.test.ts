import { describe, it, expect } from 'vitest'
import { activeKeysetVersionsOf, nut10LeavesOf, NUT10_LEAVES_MAX } from '../keysetVersions.js'
import { keysetsOf, type WalletKeyset } from '../walletApi.js'

const ks = (id: string, o: Partial<WalletKeyset> = {}): WalletKeyset =>
  ({ id, unit: 'sat', active: true, inputFeePpk: 0, finalExpiry: null, idVersion: 'v1', idValid: true, ...o })
const V3A = '02' + 'a'.repeat(64)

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

describe('activeKeysetVersionsOf', () => {
  it('the distinct versions of the ACTIVE keysets in a fixed order', () => {
    expect(activeKeysetVersionsOf([ks(V3A, { idVersion: 'v3' }), ks('00a'), ks('01b', { idVersion: 'v2', active: false }), ks('x', { idVersion: 'legacy' }), ks('00c')], '2026-12-07T09:00:00.000Z'))
      .toEqual(['v1', 'v3', 'legacy'])
  })
  it('[] for a checked mint without active keysets, null for a mint never checked', () => {
    expect(activeKeysetVersionsOf([ks('00a', { active: false })], '2026-12-07T09:00:00.000Z')).toEqual([])
    expect(activeKeysetVersionsOf([], null)).toBeNull()
  })
})

describe('keysetsOf: a v3 id is served as idVersion "v3" with its v3 verdict; every other id is unchanged', () => {
  it('maps the stored unknown/null of a 02 id to v3 and id_valid_v3', () => {
    expect(keysetsOf([
      { id: V3A, unit: 'sat', active: true, fee: 0, expiry: null, version: 'unknown', valid: null, v3valid: true },
      { id: '02' + 'b'.repeat(64), unit: 'sat', active: true, fee: 0, expiry: null, version: 'unknown', valid: null, v3valid: null },
      { id: '00aaaaaaaaaaaaaa', unit: 'sat', active: true, fee: 100, expiry: null, version: 'v1', valid: false, v3valid: true },
      { id: '02' + 'c'.repeat(14), unit: 'sat', active: true, fee: 0, expiry: null, version: 'unknown', valid: null, v3valid: true },
    ]).map(k => [k.idVersion, k.idValid])).toEqual([['v3', true], ['v3', null], ['v1', false], ['unknown', null]])
  })
})
