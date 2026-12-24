import { describe, it, expect, vi, beforeEach } from 'vitest'

// Regression tests of the security audit run-6 (2026-12-24): one malformed input from a stranger must not stop the
// processing of everybody else's. The database is a stub; auditRun6.pg.test.ts runs the storage parts on a real Postgres.

const { queryMock, events, probed } = vi.hoisted(() => ({
  queryMock: vi.fn(), events: { 38172: [] as unknown[], 38000: [] as unknown[] } as Record<number, unknown[]>, probed: [] as string[],
}))
vi.mock('../db.js', () => ({ pool: { query: queryMock } }))
vi.mock('../prober.js', () => ({
  probeMintToDb: vi.fn(), isFunctioningCashuMint: vi.fn(async (url: string) => { probed.push(url); return true }),
}))
vi.mock('nostr-tools', async importOriginal => ({
  ...(await importOriginal<typeof import('nostr-tools')>()),
  verifyEvent: () => true,
  SimplePool: class {
    trackRelays = false
    onRelayConnectionFailure: unknown = null
    seenOn = new Map()
    querySync = vi.fn(async (_relays: string[], filter: { kinds: number[] }) => events[filter.kinds[0]!])
    destroy() {}
  },
}))

import { discoverMintsFromNostr, isStorableAnnouncement, limitCandidates, runDiscovery, DISCOVERY_MAX_NEW_URLS_PER_RUN } from '../discovery.js'
import { dedupeAndParseReviewEvents } from '../reviewsSync.js'
import { buildMintReviewIndex, mintUrlsForReviewEvent } from '../reviewMatching.js'
import { sanitizeMintInfo, sanitizeKeysets, stripNul } from '../sanitizeMintInfo.js'
import { collectMintKeysets, KEYSETS_MINT_BUDGET_MS, type KeysetsDeps, type StoredKeyset } from '../keysetsSync.js'

const NOW_S = 1_790_000_000
const NUL = '\u0000'

beforeEach(() => {
  queryMock.mockReset().mockResolvedValue({ rows: [], rowCount: 0 })
  events[38172] = []
  events[38000] = []
  probed.length = 0
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('finding 1: a malformed review is cleaned or skipped alone', () => {
  const ev = (pubkey: string, over: object) => ({ id: pubkey, pubkey, content: 'text', tags: [] as string[][], created_at: NOW_S - 60, ...over })
  it('NaN rating becomes null, U+0000 is removed, an unusable time is skipped before it can shadow a good event', () => {
    const out = dedupeAndParseReviewEvents([
      ev('a', { tags: [['rating', 'abc']] }),
      ev('b', { content: `x${NUL}y` }),
      ev('c', { tags: [['rating', '5']] }),
      ev('c', { id: 'c2', created_at: NOW_S + 10 * 86_400, tags: [['rating', '1']] }),
      ev('d', { created_at: 1.5 }),
      ev('e', { created_at: 1e18 }),
    ], NOW_S * 1000)
    expect(Object.fromEntries(out.map(r => [r.pubkey, [r.rating, r.comment]]))).toEqual({ a: [null, 'text'], b: [null, 'xy'], c: [5, 'text'] })
  })
})

describe('findings 3 and 11: discovery', () => {
  const ann = (id: string, url: string, d: string, created_at = 1_700_000_000) => ({ id, pubkey: 'pk', created_at, kind: 38172, tags: [['u', url], ['d', d]] })

  it('refuses a d or a time the database cannot store', () => {
    expect(isStorableAnnouncement(NOW_S, 'abc', NOW_S)).toBe(true)
    expect(isStorableAnnouncement(NOW_S, null, NOW_S)).toBe(true)
    expect(isStorableAnnouncement(NOW_S, `a${NUL}`, NOW_S)).toBe(false)
    expect(isStorableAnnouncement(1e18, 'abc', NOW_S)).toBe(false)
    expect(isStorableAnnouncement(NOW_S + 3600, 'abc', NOW_S)).toBe(false)
  })

  it('a bad newer announcement does not hide the good older one, and a failing row does not stop the next', async () => {
    events[38172] = [ann('bad', 'https://a.example', `x${NUL}`, 1_700_000_100), ann('good', 'https://a.example', 'x'), ann('b', 'https://b.example', 'y'), ann('c', 'https://c.example', 'z')]
    const stored: unknown[] = []
    queryMock.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (!/INSERT INTO mints/.test(sql)) return { rows: [], rowCount: 0 }
      if (params![0] === 'https://b.example') throw new Error('refused')
      stored.push(params![2])
      return { rows: [{ inserted: true }], rowCount: 1 }
    })
    expect(await discoverMintsFromNostr()).toBe(2)
    expect(stored).toEqual(['good', 'c'])
  })

  it('one event with hundreds of u tags on one host costs five probes; a tracked mint costs none', async () => {
    events[38000] = [{ id: 'r', pubkey: 'pk', created_at: 1, kind: 38000, tags: [['u', 'https://tracked.example'], ...Array.from({ length: 600 }, (_, i) => ['u', `https://h${i}.evil.com/p${i}`])] }]
    queryMock.mockImplementation(async (sql: string) => ({ rows: sql === 'SELECT url FROM mints' ? [{ url: 'https://tracked.example' }] : [], rowCount: 0 }))
    await discoverMintsFromNostr()
    expect(probed).toHaveLength(5)
    expect(probed).not.toContain('https://tracked.example')
  })

  it('caps the new URLs of a run, never the tracked ones', () => {
    const urls = Array.from({ length: 300 }, (_, i) => `https://mint.site${i}.com`)
    const out = limitCandidates(['https://old.example', ...urls], new Set(['https://old.example']), DISCOVERY_MAX_NEW_URLS_PER_RUN)
    expect(out).toHaveLength(DISCOVERY_MAX_NEW_URLS_PER_RUN + 1)
    expect(out[0]).toBe('https://old.example')
    expect(limitCandidates(urls, new Set(), 0)).toEqual([])
  })

  it('a failing part does not stop the other, and runs do not overlap', async () => {
    let release!: () => void
    const api = vi.fn(() => new Promise<number>(r => { release = () => r(0) }))
    const first = runDiscovery([async () => { throw new Error('boom') }, api])
    await vi.waitFor(() => expect(api).toHaveBeenCalledTimes(1))
    expect(await runDiscovery([api])).toBe(false)
    release()
    expect(await first).toBe(true)
    expect(await runDiscovery([async () => 0])).toBe(true)
  })
})

describe('finding 4: a mint answer with fields of the wrong type', () => {
  it('drops them and keeps the rest', () => {
    expect(sanitizeMintInfo({
      name: 'M', motd: 1, tos_url: {}, pubkey: 5, version: [], description: null, time: 'x', extra: { a: 1 },
      urls: [1, 'https://a.example'], contact: [null, 3, { method: 'email' }, { method: 'nostr', info: 'npub' }],
      nuts: { 4: { methods: [null, { method: 'bolt11', unit: 'sat' }], disabled: false }, 5: { methods: 'x' }, 7: { supported: true }, 15: null, 17: { supported: [null, { method: 'bolt11' }] } },
    })).toEqual({
      name: 'M', extra: { a: 1 }, urls: ['https://a.example'], contact: [{ method: 'nostr', info: 'npub' }],
      nuts: { 4: { methods: [{ method: 'bolt11', unit: 'sat' }], disabled: false }, 5: {}, 7: { supported: true }, 17: { supported: [{ method: 'bolt11' }] } },
    })
    expect(sanitizeMintInfo({ nuts: null, urls: 'x', contact: {} })).toEqual({ nuts: {}, urls: [], contact: [] })
  })
  it('keeps only usable keysets', () => {
    expect(sanitizeKeysets([null, 1, { id: 1, unit: 'sat' }, { id: '00a', unit: {} }, { id: '00b', unit: 'sat', active: true, input_fee_ppk: 'x', final_expiry: null }]))
      .toEqual([{ id: '00b', unit: 'sat', active: true }])
  })
  it('stripNul removes U+0000 from strings and keys at any depth', () => {
    expect(stripNul({ [`a${NUL}`]: [`b${NUL}c`, { d: 1, e: null }] })).toEqual({ a: ['bc', { d: 1, e: null }] })
  })
})

describe('finding 5: reviews of a mint whose pubkey another mint copies', () => {
  const key = '02' + 'ab'.repeat(32)
  const index = buildMintReviewIndex([{ url: 'https://victim.example', pubkey: key }, { url: 'https://thief.example', pubkey: key, announceD: key, announcePubkey: 'cd'.repeat(32) }])
  it('the mint tracked first keeps the identifier', () => {
    expect([...mintUrlsForReviewEvent([['d', key]], index)]).toEqual(['https://victim.example'])
    expect([...mintUrlsForReviewEvent([['a', `38172:${'ef'.repeat(32)}:${key}`]], index)]).toEqual(['https://victim.example'])
  })
  it('a URL that resolves decides alone, in any tag order', () => {
    expect([...mintUrlsForReviewEvent([['d', key], ['u', 'https://thief.example']], index)]).toEqual(['https://thief.example'])
    expect([...mintUrlsForReviewEvent([['u', 'https://unknown.example'], ['d', key]], index)]).toEqual(['https://victim.example'])
  })
})

describe('finding 7: a slow mint has a time budget', () => {
  it('stops asking for keys when the time is up and still stores the list', async () => {
    let t = 0
    const list = Array.from({ length: 32 }, (_, i) => ({ id: `00${i.toString(16).padStart(14, '0')}`, unit: 'sat', active: true }))
    let requests = 0
    const stored: StoredKeyset[] = []
    const deps: KeysetsDeps = {
      fetchJson: async url => { requests++; t += 9_900; return url.endsWith('/v1/keysets') ? { keysets: list } : null },
      store: async (_u, rows) => { stored.push(...rows) }, pendingMismatch: new Set(),
    }
    expect((await collectMintKeysets('https://slow.example', deps, () => t)).ok).toBe(true)
    expect(t).toBeLessThan(KEYSETS_MINT_BUDGET_MS + 10_000)
    expect(requests).toBe(4)
    expect(stored).toHaveLength(32)
  })
})
