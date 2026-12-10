import { describe, it, expect } from 'vitest'
import {
  buildMintReviewIndex,
  isPreferredReplaceable,
  isReviewMintPubkey,
  mintUrlsForReviewEvent,
  reviewFiltersForMintBatch,
  reviewUrlCandidate,
  trustedAnnounceD,
} from '../reviewMatching.js'

const MINT_KEY = '02' + 'ab'.repeat(32)
const ANNOUNCER = 'cd'.repeat(32)

describe('reviewUrlCandidate', () => {
  it('normalizes scheme, host case and bare trailing slash', () => {
    expect(reviewUrlCandidate(' HTTP://Mint.Example/ ')).toBe('https://mint.example')
    expect(reviewUrlCandidate('https://mint.example/Path/')).toBe('https://mint.example/Path/')
  })
  it('rejects non-http, userinfo, query, fragment and junk', () => {
    for (const v of ['javascript:alert(1)', 'https://u:p@mint.example', 'https://mint.example?x=1', 'https://mint.example#x', 'junk', '']) {
      expect(reviewUrlCandidate(v)).toBeNull()
    }
  })
})

describe('isReviewMintPubkey', () => {
  it('accepts 64-hex and compressed 66-hex', () => {
    expect(isReviewMintPubkey(ANNOUNCER)).toBe(true)
    expect(isReviewMintPubkey(MINT_KEY)).toBe(true)
    expect(isReviewMintPubkey('not-a-key')).toBe(false)
  })
})

describe('mintUrlsForReviewEvent', () => {
  const index = buildMintReviewIndex([
    { url: 'https://a.example', pubkey: MINT_KEY, announcePubkey: ANNOUNCER, announceD: MINT_KEY },
    { url: 'https://b.example' },
  ])

  it('matches u with trailing slash and skips fedimint-typed u', () => {
    expect([...mintUrlsForReviewEvent([['u', 'https://a.example/', 'cashu']], index)]).toEqual(['https://a.example'])
    expect([...mintUrlsForReviewEvent([['u', 'https://a.example', 'fedimint']], index)]).toEqual([])
  })

  it('matches legacy d=URL and d=mint pubkey', () => {
    expect([...mintUrlsForReviewEvent([['d', 'https://b.example/']], index)]).toEqual(['https://b.example'])
    expect([...mintUrlsForReviewEvent([['d', MINT_KEY.toUpperCase()]], index)]).toEqual(['https://a.example'])
  })

  it('matches a=38172:announcer:mintpubkey', () => {
    expect([...mintUrlsForReviewEvent([['a', `38172:${ANNOUNCER}:${MINT_KEY}`]], index)]).toEqual(['https://a.example'])
  })

  it('ignores unrelated free-text d values', () => {
    expect([...mintUrlsForReviewEvent([['d', 'unrelated']], index)]).toEqual([])
  })
})

describe('reviewFiltersForMintBatch', () => {
  it('builds #u, #d and #a OR filters', () => {
    const filters = reviewFiltersForMintBatch(
      [{ url: 'https://a.example', pubkey: MINT_KEY, announcePubkey: ANNOUNCER, announceD: MINT_KEY }],
      50,
      10,
    )
    expect(filters).toHaveLength(3)
    expect(filters[0]).toMatchObject({ '#u': ['https://a.example'], since: 10, limit: 50 })
    expect(filters[1]!['#d']).toEqual(expect.arrayContaining(['https://a.example', MINT_KEY]))
    expect(filters[2]!['#a']).toEqual([`38172:${ANNOUNCER}:${MINT_KEY}`])
  })
})

describe('isPreferredReplaceable', () => {
  it('prefers higher created_at, then lower event id', () => {
    expect(isPreferredReplaceable({ id: 'a', created_at: 2 }, { id: 'b', created_at: 1 })).toBe(true)
    expect(isPreferredReplaceable({ id: 'fff', created_at: 1 }, { id: 'aaa', created_at: 1 })).toBe(false)
    expect(isPreferredReplaceable({ id: 'aaa', created_at: 1 }, { id: 'fff', created_at: 1 })).toBe(true)
  })
})

// Security audit run-5, finding 2: any key could publish a newer kind:38172 for mint A with d = mint B's pubkey,
// which used to point B's reviews at A (last write wins in the index, no ORDER BY on the rows).
describe('announcement d from an untrusted announcer', () => {
  const B_KEY = '03' + 'ef'.repeat(32)
  const ATTACKER = '12'.repeat(32)
  const review = [['d', B_KEY], ['k', '38172']]

  it('a d naming another mint is ignored, in either row order', () => {
    const a = { url: 'https://a.example', pubkey: MINT_KEY, announcePubkey: ATTACKER, announceD: B_KEY }
    const b = { url: 'https://b.example', pubkey: B_KEY }
    for (const rows of [[a, b], [b, a]]) {
      const owners = mintUrlsForReviewEvent(review, buildMintReviewIndex(rows))
      expect([...owners]).toEqual(['https://b.example'])
    }
    expect(trustedAnnounceD(a)).toBeNull()
    expect(reviewFiltersForMintBatch([a], 10, undefined).find(f => f['#d'])?.['#d']).not.toContain(B_KEY)
  })

  it('a d naming another mint\'s URL is ignored too', () => {
    const a = { url: 'https://a.example', pubkey: MINT_KEY, announceD: 'https://b.example' }
    const owners = mintUrlsForReviewEvent([['d', 'https://b.example']], buildMintReviewIndex([a, { url: 'https://b.example' }]))
    expect([...owners]).toEqual(['https://b.example'])
  })

  it('the mint\'s own pubkey (also x-only) and own URL stay trusted', () => {
    expect(trustedAnnounceD({ url: 'https://a.example', pubkey: MINT_KEY, announceD: MINT_KEY.toUpperCase() })).toBe(MINT_KEY.toUpperCase())
    expect(trustedAnnounceD({ url: 'https://a.example', pubkey: MINT_KEY, announceD: MINT_KEY.slice(2) })).toBe(MINT_KEY.slice(2))
    expect(trustedAnnounceD({ url: 'https://a.example', pubkey: MINT_KEY, announceD: 'https://a.example/' })).toBe('https://a.example/')
  })

  it('a row without a pubkey keeps its d only while no other row claims it', () => {
    const lone = { url: 'https://a.example', announceD: B_KEY }
    expect([...mintUrlsForReviewEvent(review, buildMintReviewIndex([lone]))]).toEqual(['https://a.example'])
    const owners = mintUrlsForReviewEvent(review, buildMintReviewIndex([lone, { url: 'https://b.example', pubkey: B_KEY }]))
    expect([...owners]).toEqual(['https://b.example'])
    const both = mintUrlsForReviewEvent(review, buildMintReviewIndex([lone, { url: 'https://c.example', announceD: B_KEY }]))
    expect(both.size).toBe(0)
  })
})
