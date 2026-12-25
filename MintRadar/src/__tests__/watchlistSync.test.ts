import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// ── Mocks ────────────────────────────────────────────────────────────────────
// watchlistSync.ts pulls in the real nostr pool (patches a live SimplePool) and
// the real client module (nip46 / @noble). Stub both — this test only cares
// about how fetchRemoteWatchlist SELECTS an event across relay responses.

const { querySync } = vi.hoisted(() => ({ querySync: vi.fn() }))
const { publish } = vi.hoisted(() => ({ publish: vi.fn() }))
// The real subscribeManyEose reports a refused connection only through the close reason; a rejected mock stands for that.
vi.mock('@/core/nostr/pool', () => ({
  sharedPool: {
    publish,
    subscribeManyEose: (relays: string[], filter: unknown, params: { onevent: (e: unknown) => void; onclose: (c: { url: string; reason: string }[]) => void }) => {
      void (querySync(relays, filter) as Promise<unknown[]>).then(
        evs => { evs.forEach(e => params.onevent(e)); params.onclose([{ url: relays[0]!, reason: 'closed automatically on eose' }]) },
        (err: unknown) => params.onclose([{ url: relays[0]!, reason: String(err) }]),
      )
    },
  },
}))
vi.mock('@/core/nostr/client', () => ({ detectLoginMethod: () => 'nsec' }))
vi.mock('nostr-tools', () => ({ verifyEvent: vi.fn(() => true) }))

import { fetchRemoteWatchlist, publishWatchlist, WATCHLIST_D, WATCHLIST_RELAYS } from '@/core/nostr/watchlistSync'

const PK = 'a'.repeat(64)
const OTHER_PK = 'b'.repeat(64)

interface FakeEvt { id: string; pubkey: string; kind: number; created_at: number; tags: string[][]; sig: string; content: string }

// Defaults to the LEGACY kind 10003 shape (no tags), which is still read once as a migration source.
function evt(createdAt: number, urls: unknown[], pubkey = PK, kind = 10003, tags: string[][] = []): FakeEvt {
  return {
    id: `evt-${createdAt}`,
    pubkey,
    kind,
    created_at: createdAt,
    tags,
    sig: '0'.repeat(128),
    // The nip44 mock below is an identity function, so the "encrypted" content
    // is just the JSON payload verbatim — same round-trip as the real cipher.
    content: JSON.stringify(urls),
  }
}

/**
 * Configure `sharedPool.querySync([relay], filter)` per relay URL.
 *  - value is a FakeEvt[]        → resolves with those events
 *  - value is Error              → rejects (connection/protocol failure)
 *  - value is 'never'            → never settles (unreachable relay)
 *  - relay not in the map        → resolves []  (relay reached, nothing stored)
 * `delayMs` optionally defers the resolution.
 */
function configureRelays(map: Record<string, FakeEvt[] | Error | 'never'>, delayMs = 0) {
  querySync.mockImplementation((relays: string[], filter: { kinds: number[] }) => {
    const relay = relays[0]!
    const outcome = map[relay]
    if (outcome === 'never') return new Promise(() => {})
    const settle = () => {
      if (outcome instanceof Error) return Promise.reject(outcome)
      // A well-behaved relay answers only events of the asked kind.
      return Promise.resolve((outcome ?? []).filter(e => filter.kinds.includes(e.kind)))
    }
    if (delayMs === 0) return settle()
    return new Promise((resolve, reject) => {
      setTimeout(() => { settle().then(resolve, reject) }, delayMs)
    })
  })
}

beforeEach(() => {
  querySync.mockReset()
  ;(globalThis as unknown as { window: { nostr: unknown } }).window ??= {} as never
  ;(window as unknown as { nostr: unknown }).nostr = {
    nip44: {
      decrypt: vi.fn(async (_pk: string, content: string) => content),
    },
  }
})

afterEach(() => {
  vi.useRealTimers()
})

describe('fetchRemoteWatchlist — newest-wins across relays (audit finding M5)', () => {
  it('returns the list from the event with the HIGHEST created_at, not the first relay to answer', async () => {
    // relay.damus.io answers first with a STALE revision; nos.lol answers with
    // the newer one. The old code took damus (first) and silently rolled back.
    configureRelays({
      'wss://relay.damus.io': [evt(1000, ['https://old-only.mint'])],
      'wss://nos.lol': [evt(2000, ['https://kept-a.mint', 'https://kept-b.mint'])],
    })

    const res = await fetchRemoteWatchlist(PK)

    expect(res.failed).toBe(false)
    expect(res.urls).toEqual(['https://kept-a.mint', 'https://kept-b.mint'])
  })

  it('still picks the newest even when the newer event arrives LATER (within the grace window)', async () => {
    vi.useFakeTimers()
    // stale relay resolves at 10ms, fresh relay at 300ms — both well inside
    // GRACE_AFTER_FIRST_MS (1200ms), so the collector must still be listening
    // when the newer revision lands.
    querySync.mockImplementation((relays: string[]) => {
      const relay = relays[0]!
      if (relay === 'wss://relay.damus.io') {
        return new Promise(r => setTimeout(() => r([evt(1000, ['https://stale.mint'])]), 10))
      }
      if (relay === 'wss://nos.lol') {
        return new Promise(r => setTimeout(() => r([evt(5000, ['https://fresh.mint'])]), 300))
      }
      return Promise.resolve([])
    })

    const p = fetchRemoteWatchlist(PK)
    await vi.advanceTimersByTimeAsync(1500)
    const res = await p

    expect(res.failed).toBe(false)
    expect(res.urls).toEqual(['https://fresh.mint'])
  })

  it('ignores an event whose pubkey is not the user (a relay ignoring the authors filter)', async () => {
    configureRelays({
      'wss://relay.damus.io': [evt(9999, ['https://attacker-injected.mint'], OTHER_PK)],
    })

    const res = await fetchRemoteWatchlist(PK)

    // The only "event" was forged for another key → treated as no data at all.
    expect(res.urls).toEqual([])
    expect(res.failed).toBe(false)
  })

  it('treats "every relay reached, none had an event" as genuinely empty (failed: false)', async () => {
    configureRelays({}) // all relays resolve []
    const res = await fetchRemoteWatchlist(PK)
    expect(res).toEqual({ urls: [], failed: false })
  })

  it('logs the genuinely-empty case at debug level, not as a warning (empty watchlists are normal)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {})
    configureRelays({})
    await fetchRemoteWatchlist(PK)
    expect(debug).toHaveBeenCalledWith(expect.stringContaining('remote list genuinely empty'))
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
    debug.mockRestore()
  })

  it('one relay refusing the connection does not hide that the user has no list', async () => {
    configureRelays({ 'wss://relay.damus.io': new Error('503') })
    expect(await fetchRemoteWatchlist(PK)).toEqual({ urls: [], failed: false })
  })

  it('half or more of the relays refusing is a failure, never "no list"', async () => {
    const refuse = (n: number) => Object.fromEntries(WATCHLIST_RELAYS.slice(0, n).map(r => [r, new Error('503')]))
    const half = WATCHLIST_RELAYS.length / 2
    configureRelays(refuse(half))
    expect(await fetchRemoteWatchlist(PK)).toEqual({ urls: [], failed: true })
    expect(await fetchRemoteWatchlist(PK, null, { retry: true })).toEqual({ urls: [], failed: true })
    configureRelays(refuse(half - 1))
    expect(await fetchRemoteWatchlist(PK)).toEqual({ urls: [], failed: false })
  })

  it('retry: a silent relay is tolerated when most answered, and a legacy list is still found', async () => {
    vi.useFakeTimers()
    configureRelays({ 'wss://relay.damus.io': 'never' })
    let p = fetchRemoteWatchlist(PK, null, { retry: true })
    await vi.advanceTimersByTimeAsync(3100)
    expect(await p).toEqual({ urls: [], failed: false })
    configureRelays({ 'wss://relay.damus.io': 'never', 'wss://nos.lol': [evt(2000, ['https://legacy.mint'])] })
    p = fetchRemoteWatchlist(PK, null, { retry: true })
    await vi.advanceTimersByTimeAsync(3100)
    expect(await p).toEqual({ urls: ['https://legacy.mint'], failed: false })
  })

  it('times out to failed: true when a relay never responds and no event arrived', async () => {
    vi.useFakeTimers()
    configureRelays({ 'wss://relay.damus.io': 'never' })
    const p = fetchRemoteWatchlist(PK)
    await vi.advanceTimersByTimeAsync(3100) // past MAX_WAIT_MS
    const res = await p
    expect(res).toEqual({ urls: [], failed: true })
  })

  it('returns failed: true when the newest kind 30078 event cannot be decrypted', async () => {
    configureRelays({ 'wss://nos.lol': [evt(2000, ['https://x.mint'], PK, 30078, [['d', WATCHLIST_D]])] })
    ;(window as unknown as { nostr: { nip44: { decrypt: unknown } } }).nostr.nip44.decrypt =
      vi.fn(async () => { throw new Error('bad ciphertext') })

    const res = await fetchRemoteWatchlist(PK)
    expect(res).toEqual({ urls: [], failed: true, unreadable: true })
  })
})

describe('fetchRemoteWatchlist — the user\'s own relay list is filtered and capped', () => {
  it('connects to at most 10 of the user\'s relays, wss:// public hosts only, on top of the fixed ones', async () => {
    configureRelays({})
    await fetchRemoteWatchlist(PK)
    const baseline = querySync.mock.calls.length
    querySync.mockClear()
    configureRelays({})
    const userRelays = [
      'ws://plain.example.com', 'wss://127.0.0.1:8765', 'wss://localhost:4870', 'wss://abc.onion',
      ...Array.from({ length: 51 }, (_, i) => `wss://user-relay-${i}.example.com`),
    ]
    await fetchRemoteWatchlist(PK, userRelays)
    // Two queries per relay (kind 30078 and the legacy kind 10003).
    const asked = [...new Set(querySync.mock.calls.map(c => (c[0] as string[])[0]!))]
    expect(querySync.mock.calls.length).toBe(baseline + 20)
    expect(asked.filter(r => r.includes('user-relay-'))).toEqual(userRelays.slice(4, 14))
    expect(asked.some(r => /^ws:|127\.0\.0\.1|localhost|\.onion/.test(r))).toBe(false)
  })
})

const D = (): string[][] => [['d', WATCHLIST_D]]

describe('kind 30078 watchlist, kind 10003 bookmarks untouched (security audit run-5, finding 1)', () => {
  it('prefers kind 30078 over a newer legacy kind 10003 list', async () => {
    configureRelays({
      'wss://relay.damus.io': [evt(1000, ['https://current.mint'], PK, 30078, D())],
      'wss://nos.lol': [evt(9000, ['https://legacy.mint'])],
    })
    expect(await fetchRemoteWatchlist(PK)).toEqual({ urls: ['https://current.mint'], failed: false })
  })

  it('ignores a kind 30078 event without our d tag (a relay ignoring the #d filter)', async () => {
    configureRelays({ 'wss://relay.damus.io': [evt(1000, ['https://other-app.mint'], PK, 30078, [['d', 'other-app']])] })
    expect(await fetchRemoteWatchlist(PK)).toEqual({ urls: [], failed: false })
  })

  it('migrates a legacy MintRadar list (no tags, array of strings)', async () => {
    configureRelays({ 'wss://nos.lol': [evt(2000, ['https://a.mint', 'https://b.mint'])] })
    expect(await fetchRemoteWatchlist(PK)).toEqual({ urls: ['https://a.mint', 'https://b.mint'], failed: false })
  })

  it('ignores the user\'s bookmarks: public tags, private items (tag arrays) and nip04 content', async () => {
    configureRelays({ 'wss://nos.lol': [evt(2000, [], PK, 10003, [['e', 'f'.repeat(64)]])] })
    expect(await fetchRemoteWatchlist(PK)).toEqual({ urls: [], failed: false })

    configureRelays({ 'wss://nos.lol': [evt(2000, [['e', 'f'.repeat(64)], ['t', 'cashu']])] })
    expect(await fetchRemoteWatchlist(PK)).toEqual({ urls: [], failed: false })

    configureRelays({ 'wss://nos.lol': [evt(2000, ['https://x.mint'])] })
    ;(window as unknown as { nostr: { nip44: { decrypt: unknown } } }).nostr.nip44.decrypt =
      vi.fn(async () => { throw new Error('nip04 ciphertext') })
    expect(await fetchRemoteWatchlist(PK)).toEqual({ urls: [], failed: false })
  })

  it('does not fall back to the legacy list while a relay has not answered the 30078 query', async () => {
    vi.useFakeTimers()
    querySync.mockImplementation((relays: string[], filter: { kinds: number[] }) => {
      if (filter.kinds.includes(30078) && relays[0] === 'wss://nos.lol') return new Promise(() => {})
      if (filter.kinds.includes(10003)) return Promise.resolve([evt(2000, ['https://legacy.mint'])])
      return Promise.resolve([])
    })
    const p = fetchRemoteWatchlist(PK)
    await vi.advanceTimersByTimeAsync(3100)
    expect(await p).toEqual({ urls: [], failed: true })
  })

  it('publishes kind 30078 with the d tag, never kind 10003', async () => {
    const signEvent = vi.fn(async (e: object) => ({ ...e, id: 'x', pubkey: PK, sig: 's' }))
    ;(window as unknown as { nostr: unknown }).nostr = { nip44: { encrypt: vi.fn(async (_p: string, c: string) => c) }, signEvent }
    publish.mockReturnValue([Promise.resolve('ok')])
    await publishWatchlist(PK, ['https://a.mint'])
    expect(signEvent).toHaveBeenCalledTimes(1)
    expect(signEvent.mock.calls[0]![0]).toMatchObject({ kind: 30078, tags: [['d', WATCHLIST_D]], content: '["https://a.mint"]' })
  })

  it('publishes nothing when the signer answers with another account', async () => {
    publish.mockReset()
    const signEvent = vi.fn(async (e: object) => ({ ...e, id: 'x', pubkey: OTHER_PK, sig: 's' }))
    ;(window as unknown as { nostr: unknown }).nostr = { nip44: { encrypt: vi.fn(async (_p: string, c: string) => c) }, signEvent }
    await publishWatchlist(PK, ['https://a.mint'])
    expect(signEvent).toHaveBeenCalledTimes(1)
    expect(publish).not.toHaveBeenCalled()
  })

  it('a signer without nip44 is a failed read, not an empty list', async () => {
    for (const nostr of [undefined, { signEvent: vi.fn() }]) {
      ;(window as unknown as { nostr: unknown }).nostr = nostr
      expect(await fetchRemoteWatchlist(PK)).toEqual({ urls: [], failed: true })
    }
    expect(querySync).not.toHaveBeenCalled()
  })
})
