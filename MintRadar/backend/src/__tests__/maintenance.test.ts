import { describe, it, expect } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey, type Event as NostrEvent } from 'nostr-tools'
import { newestPerMint, parseMaintenanceEvent, xOnlyMintKey } from '../maintenance.js'
import { buildMaintenanceDmText } from '../nostrService.js'
import { MAINTENANCE_KIND } from '../shared/maintenanceRules.js'

// Announced maintenance (methodology 11): who may announce, the tags, the 6-hour cap. The notice, the 30-day count and
// the storage are in maintenance.pg.test.ts.

const MINT = 'https://mint.example.com'
const mintSk = generateSecretKey()
const mintX = getPublicKey(mintSk)
const keys = new Map([[MINT, mintX]])
const T = 1_800_000_000

function ev(tags: string[][], sk: Uint8Array = mintSk, created = T - 7200, kind = MAINTENANCE_KIND): NostrEvent {
  return finalizeEvent({ kind, created_at: created, tags, content: 'ignored <b>text</b>' }, sk)
}
const win = (starts: number, ends: number, extra: string[][] = []) =>
  [['d', MINT], ['u', MINT], ['starts', String(starts)], ['ends', String(ends)], ...extra]

describe('xOnlyMintKey', () => {
  it('drops the 02/03 prefix of a compressed NUT-06 key, keeps a 64-hex key, rejects the rest', () => {
    expect(xOnlyMintKey(`02${mintX}`)).toBe(mintX)
    expect(xOnlyMintKey(`03${mintX.toUpperCase()}`)).toBe(mintX)
    expect(xOnlyMintKey(mintX)).toBe(mintX)
    expect(xOnlyMintKey(`04${mintX}`)).toBeNull()
    expect(xOnlyMintKey('xyz')).toBeNull()
    expect(xOnlyMintKey(null)).toBeNull()
  })
})

describe('parseMaintenanceEvent', () => {
  it('a window signed with the mint key', () => {
    const e = ev(win(T, T + 7200))
    expect(parseMaintenanceEvent(e, keys)).toEqual({ kind: 'window', mintUrl: MINT, eventId: e.id, author: mintX, createdAt: T - 7200, startsAt: T, endsAt: T + 7200 })
  })
  it('a trailing slash on d and u is the same mint', () => {
    expect(parseMaintenanceEvent(ev([['d', `${MINT}/`], ['u', MINT], ['starts', String(T)], ['ends', String(T + 60)]]), keys)?.mintUrl).toBe(MINT)
  })
  it('any other key is refused, including one that copied the tags', () => {
    expect(parseMaintenanceEvent(ev(win(T, T + 7200), generateSecretKey()), keys)).toBeNull()
  })
  it('an untracked mint, a different d and u, a missing or repeated tag are refused', () => {
    expect(parseMaintenanceEvent(ev([['d', 'https://other.example'], ['u', 'https://other.example'], ['starts', String(T)], ['ends', String(T + 60)]]), keys)).toBeNull()
    expect(parseMaintenanceEvent(ev([['d', MINT], ['u', 'https://other.example'], ['starts', String(T)], ['ends', String(T + 60)]]), keys)).toBeNull()
    expect(parseMaintenanceEvent(ev([['d', MINT], ['starts', String(T)], ['ends', String(T + 60)]]), keys)).toBeNull()
    expect(parseMaintenanceEvent(ev(win(T, T + 60, [['starts', String(T + 1)]])), keys)).toBeNull()
  })
  it('a forged signature is refused', () => {
    // A plain copy (nostr-tools caches a verified result on the object itself).
    const e = JSON.parse(JSON.stringify(ev(win(T, T + 7200)))) as NostrEvent
    expect(parseMaintenanceEvent({ ...e, created_at: e.created_at - 1 }, keys)).toBeNull()
  })
  it('another kind is refused', () => {
    expect(parseMaintenanceEvent(ev(win(T, T + 60), mintSk, T - 7200, 38172), keys)).toBeNull()
  })
  it('times: integers only, end after start, at most 6 hours', () => {
    expect(parseMaintenanceEvent(ev(win(T, T + 6 * 3600)), keys)).not.toBeNull()
    expect(parseMaintenanceEvent(ev(win(T, T + 6 * 3600 + 1)), keys)).toBeNull()
    expect(parseMaintenanceEvent(ev(win(T, T)), keys)).toBeNull()
    expect(parseMaintenanceEvent(ev([['d', MINT], ['u', MINT], ['starts', '1.5e9'], ['ends', String(T)]]), keys)).toBeNull()
    expect(parseMaintenanceEvent(ev([['d', MINT], ['u', MINT], ['starts', '-1'], ['ends', String(T)]]), keys)).toBeNull()
  })
  it('status cancelled needs no times', () => {
    expect(parseMaintenanceEvent(ev([['d', MINT], ['u', MINT], ['status', 'cancelled']]), keys)?.kind).toBe('cancel')
  })
})

describe('newestPerMint', () => {
  it('the newest created_at wins, a tie goes to the lower id', () => {
    const a = parseMaintenanceEvent(ev(win(T, T + 60), mintSk, T - 9000), keys)!
    const b = parseMaintenanceEvent(ev(win(T + 100, T + 160), mintSk, T - 8000), keys)!
    expect(newestPerMint([b, a])).toEqual([b])
    const c = { ...a, createdAt: b.createdAt, eventId: '0'.repeat(64) }
    expect(newestPerMint([b, c])).toEqual([c])
  })
})

describe('the DM', () => {
  it('is the template, never the event content', () => {
    const text = buildMaintenanceDmText(MINT, new Date('2026-12-12T02:00:00Z'), new Date('2026-12-12T04:00:00Z'))
    expect(text.split('\n')[0]).toBe('🛠 mint.example.com plans maintenance on 12 Dec, 02:00–04:00 UTC.')
    expect(text).not.toContain('ignored')
  })
})
