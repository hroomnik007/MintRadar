import { describe, it, expect } from 'vitest'
import { relatedMints, relatedMintPrefix } from '@/utils/relatedMints'

// N5 (owner 2026-12-15): shared mint key / NIP-87 announcer, stated as facts, only between recently answering mints.
const NOW = Date.parse('2026-12-15T12:00:00Z')
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString()
const m = (url: string, over: Record<string, unknown> = {}) => ({ url, name: url, lastOnlineAt: ago(0), pubkey: null as string | null, nostrAnnouncePubkey: null as string | null, ...over })

describe('relatedMints', () => {
  const hashu = m('https://mint.hashu.io', { pubkey: '0359BE', nostrAnnouncePubkey: '2f23' })
  const mine = m('https://mine.hashu.io', { pubkey: '0359be', nostrAnnouncePubkey: '2F23' })
  it('the live case: same key and same announcer, case-insensitive, never the mint itself', () => {
    expect(relatedMints(hashu, [hashu, mine], NOW)).toEqual([{ mint: mine, sameKey: true, sameAnnouncer: true }])
  })
  it('one shared fact is enough; nothing shared, empty values or a name match give nothing', () => {
    const a = m('a', { pubkey: 'k1', nostrAnnouncePubkey: 'n1' })
    const b = m('b', { pubkey: 'k1', nostrAnnouncePubkey: 'n2' })
    const c = m('c', { pubkey: 'k2', nostrAnnouncePubkey: 'n1' })
    const d = m('d', { pubkey: '', nostrAnnouncePubkey: null, name: 'a' })
    expect(relatedMints(a, [a, b, c, d], NOW).map(r => [r.mint.url, r.sameKey, r.sameAnnouncer])).toEqual([['b', true, false], ['c', false, true]])
    expect(relatedMints(d, [a, b, c, d], NOW)).toEqual([])
  })
  it('both mints must have answered within 7 days; archived mints are left out', () => {
    expect(relatedMints(hashu, [m('x', { pubkey: '0359be', lastOnlineAt: ago(8) })], NOW)).toEqual([])
    expect(relatedMints(hashu, [m('x', { pubkey: '0359be', archived: true })], NOW)).toEqual([])
    expect(relatedMints({ ...hashu, lastOnlineAt: ago(8) }, [mine], NOW)).toEqual([])
    expect(relatedMints(hashu, [m('x', { pubkey: '0359be', lastOnlineAt: ago(6.9) })], NOW)).toHaveLength(1)
  })
  it('the wording states what was observed, never ownership', () => {
    expect(relatedMintPrefix({ sameKey: true, sameAnnouncer: false })).toBe('Reports the same mint key as')
    expect(relatedMintPrefix({ sameKey: false, sameAnnouncer: true })).toBe('Announced on Nostr by the same key as')
    expect(relatedMintPrefix({ sameKey: true, sameAnnouncer: true })).toBe('Reports the same mint key and the same Nostr announcer as')
    for (const t of [true, false]) expect(relatedMintPrefix({ sameKey: t, sameAnnouncer: !t })).not.toMatch(/operator|owner|runs/i)
  })
})
