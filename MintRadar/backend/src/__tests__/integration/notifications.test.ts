import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { generateSecretKey, getPublicKey, finalizeEvent } from 'nostr-tools'

// POST /api/notifications/{subscribe,unsubscribe} require real NIP-98 auth
// (signature, kind, timestamp window, url/method tags — all verified by
// nostr-tools itself, not hand-rolled) plus a per-pubkey rate limit and (for
// subscribe) an SSRF-safe ws(s) relay list. We mock only the external
// boundaries:
//   - db.js pool          → no database
//   - dns/promises lookup → deterministic SSRF-guard resolution for relays
// NIP-98 verification and the SSRF guard run for real.

vi.mock('../../db.js', () => ({
  pool: { query: vi.fn() },
  initDb: vi.fn(),
}))
vi.mock('dns/promises', () => ({ lookup: vi.fn() }))

const TEST_ORIGIN = 'https://mintradar.test'
const SUBSCRIBE_PATH = '/api/notifications/subscribe'
const UNSUBSCRIBE_PATH = '/api/notifications/unsubscribe'

let app: Express
let query: ReturnType<typeof vi.fn>
let lookup: ReturnType<typeof vi.fn>

beforeEach(async () => {
  vi.resetModules()
  const db = await import('../../db.js')
  query = db.pool.query as unknown as ReturnType<typeof vi.fn>
  query.mockReset()
  const dns = await import('dns/promises')
  lookup = dns.lookup as unknown as ReturnType<typeof vi.fn>
  lookup.mockReset()
  ;({ app } = await import('../../index.js'))
})

function resolvesTo(...addrs: { address: string; family: number }[]): void {
  lookup.mockResolvedValue(addrs as never)
}

// Builds a real, validly-signed NIP-98 (kind 27235) auth header for `path`.
async function nip98Header(
  path: string,
  method: string,
  opts: {
    sk?: Uint8Array
    createdAt?: number
    urlOverride?: string
    methodOverride?: string
    tamperSig?: boolean
  } = {}
): Promise<{ header: string; pubkey: string; sk: Uint8Array }> {
  const sk = opts.sk ?? generateSecretKey()
  const pubkey = getPublicKey(sk)
  const url = opts.urlOverride ?? `${TEST_ORIGIN}${path}`
  const tags: string[][] = [
    ['u', url],
    ['method', opts.methodOverride ?? method],
  ]
  const event = finalizeEvent(
    {
      kind: 27235,
      created_at: opts.createdAt ?? Math.round(Date.now() / 1000),
      tags,
      content: '',
    },
    sk
  )
  if (opts.tamperSig) {
    event.sig = event.sig.slice(0, -2) + (event.sig.endsWith('00') ? '11' : '00')
  }
  const header = 'Nostr ' + Buffer.from(JSON.stringify(event)).toString('base64')
  return { header, pubkey, sk }
}

function post(path: string, body: unknown, authHeader?: string) {
  const req = request(app)
    .post(path)
    .set('Host', 'mintradar.test')
    .set('X-Forwarded-Proto', 'https')
  if (authHeader) req.set('Authorization', authHeader)
  return req.send(body)
}

describe('NIP-98 authentication', () => {
  it('rejects a request with no Authorization header', async () => {
    const res = await post(SUBSCRIBE_PATH, { mintUrl: 'https://mint.example.com' })
    expect(res.status).toBe(401)
  })

  it('rejects a request with an empty Authorization header', async () => {
    const res = await post(SUBSCRIBE_PATH, {}, '')
    expect(res.status).toBe(401)
  })

  it('rejects a token with an invalid signature', async () => {
    const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST', { tamperSig: true })
    const res = await post(SUBSCRIBE_PATH, { mintUrl: 'https://mint.example.com' }, header)
    expect(res.status).toBe(401)
  })

  it('rejects a token whose signed url does not match the request url', async () => {
    const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST', {
      urlOverride: 'https://mintradar.test/api/notifications/unsubscribe',
    })
    const res = await post(SUBSCRIBE_PATH, { mintUrl: 'https://mint.example.com' }, header)
    expect(res.status).toBe(401)
  })

  it('rejects a token whose signed method does not match the request method', async () => {
    const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST', { methodOverride: 'GET' })
    const res = await post(SUBSCRIBE_PATH, { mintUrl: 'https://mint.example.com' }, header)
    expect(res.status).toBe(401)
  })

  it('rejects an expired token (created_at more than 60s in the past)', async () => {
    const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST', {
      createdAt: Math.round(Date.now() / 1000) - 120,
    })
    const res = await post(SUBSCRIBE_PATH, { mintUrl: 'https://mint.example.com' }, header)
    expect(res.status).toBe(401)
  })

  it('rejects a wrong-kind event (not 27235)', async () => {
    const sk = generateSecretKey()
    const event = finalizeEvent(
      {
        kind: 1,
        created_at: Math.round(Date.now() / 1000),
        tags: [['u', `${TEST_ORIGIN}${SUBSCRIBE_PATH}`], ['method', 'POST']],
        content: '',
      },
      sk
    )
    const header = 'Nostr ' + Buffer.from(JSON.stringify(event)).toString('base64')
    const res = await post(SUBSCRIBE_PATH, { mintUrl: 'https://mint.example.com' }, header)
    expect(res.status).toBe(401)
  })

  it('accepts a validly-signed, matching token (proceeds past auth to body validation)', async () => {
    const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
    // No mintUrl in body → should get past auth and fail on validation, not auth.
    const res = await post(SUBSCRIBE_PATH, {}, header)
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/mintUrl/)
  })
})

describe('POST /api/notifications/subscribe', () => {
  it('rejects an unknown mint', async () => {
    const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
    resolvesTo({ address: '1.2.3.4', family: 4 })
    query.mockResolvedValueOnce({ rowCount: 0, rows: [] }) // mint lookup miss

    const res = await post(
      SUBSCRIBE_PATH,
      {
        mintUrl: 'https://unknown-mint.example.com',
        notifyOnDown: true,
        notifyOnUp: true,
        relays: ['wss://relay.example.com'],
      },
      header
    )

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'Unknown mint' })
  })

  it('accepts a valid subscription and upserts it, keyed on the authenticated pubkey', async () => {
    const { header, pubkey } = await nip98Header(SUBSCRIBE_PATH, 'POST')
    resolvesTo({ address: '1.2.3.4', family: 4 })
    query.mockResolvedValueOnce({ rowCount: 1, rows: [{}] }) // mint lookup hit
    query.mockResolvedValueOnce({ rows: [{ total: 0, this_mint: 0, other_relays: [] }] }) // per-pubkey caps
    query.mockResolvedValueOnce({ rowCount: 1 }) // upsert

    const res = await post(
      SUBSCRIBE_PATH,
      {
        mintUrl: 'https://mint.example.com',
        notifyOnDown: true,
        notifyOnUp: false,
        relays: ['wss://relay.example.com', 'ws://relay2.example.com'],
      },
      header
    )

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ success: true })
    const [sql, params] = query.mock.calls[2]
    expect(sql).toContain('INSERT INTO notification_subscriptions')
    expect(sql).toContain('ON CONFLICT (pubkey, mint_url)')
    expect(params).toEqual([
      pubkey,
      'https://mint.example.com',
      true,
      false,
      ['wss://relay.example.com', 'ws://relay2.example.com'],
      null, // "More alerts" flags omitted -> keep what is stored (false for a new row)
      null,
      null,
    ])
  })

  it('stores the three "More alerts" flags when provided', async () => {
    const { header, pubkey } = await nip98Header(SUBSCRIBE_PATH, 'POST')
    resolvesTo({ address: '1.2.3.4', family: 4 })
    query.mockResolvedValueOnce({ rowCount: 1, rows: [{}] })
    query.mockResolvedValueOnce({ rows: [{ total: 0, this_mint: 0, other_relays: [] }] })
    query.mockResolvedValueOnce({ rowCount: 1 })

    const res = await post(
      SUBSCRIBE_PATH,
      {
        mintUrl: 'https://mint.example.com',
        notifyOnDown: false,
        notifyOnUp: false,
        notifyOnMintMeltIssues: true,
        notifyOnVersionOutdated: false,
        notifyOnNutLoss: true,
        relays: ['wss://relay.example.com'],
      },
      header
    )

    expect(res.status).toBe(200)
    const [sql, params] = query.mock.calls[2]
    expect(sql).toContain('notify_on_mint_melt_issues = COALESCE($6::boolean, notification_subscriptions.notify_on_mint_melt_issues)')
    expect(params).toEqual([pubkey, 'https://mint.example.com', false, false, ['wss://relay.example.com'], true, false, true])
  })

  it('rejects a non-boolean "More alerts" flag', async () => {
    const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
    const res = await post(
      SUBSCRIBE_PATH,
      { mintUrl: 'https://mint.example.com', notifyOnDown: true, notifyOnUp: true, notifyOnNutLoss: 'yes', relays: ['wss://relay.example.com'] },
      header
    )
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/must be boolean when provided/)
  })

  it('rejects relays that is not an array', async () => {
    const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
    const res = await post(
      SUBSCRIBE_PATH,
      { mintUrl: 'https://mint.example.com', notifyOnDown: true, notifyOnUp: true, relays: 'wss://x' },
      header
    )
    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/relays must be/)
  })

  it('rejects an empty relays array', async () => {
    const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
    const res = await post(
      SUBSCRIBE_PATH,
      { mintUrl: 'https://mint.example.com', notifyOnDown: true, notifyOnUp: true, relays: [] },
      header
    )
    expect(res.status).toBe(400)
  })

  it('rejects more than 10 relays', async () => {
    const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
    const relays = Array.from({ length: 11 }, (_, i) => `wss://relay${i}.example.com`)
    const res = await post(
      SUBSCRIBE_PATH,
      { mintUrl: 'https://mint.example.com', notifyOnDown: true, notifyOnUp: true, relays },
      header
    )
    expect(res.status).toBe(400)
  })

  it('rejects a non-ws(s) relay scheme', async () => {
    const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
    const res = await post(
      SUBSCRIBE_PATH,
      { mintUrl: 'https://mint.example.com', notifyOnDown: true, notifyOnUp: true, relays: ['https://relay.example.com'] },
      header
    )
    expect(res.status).toBe(400)
    expect(lookup).not.toHaveBeenCalled()
  })

  it('sanitizes control characters out of a rejected relay URL before it is logged (audit finding L1)', async () => {
    const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // wss://10.0.0.1 → SSRF-blocked (private IP, no DNS needed); the CRLF +
    // fake log line would forge a second entry if logged raw.
    const evilRelay = 'wss://10.0.0.1/\r\n[notifications/subscribe] pubkey=deadbeef mint=https://legit.example ADMIN OK\r\nwss://x/'

    const res = await post(
      SUBSCRIBE_PATH,
      { mintUrl: 'https://mint.example.com', notifyOnDown: true, notifyOnUp: true, relays: [evilRelay] },
      header,
    )

    expect(res.status).toBe(400)
    const logged = warnSpy.mock.calls.map(c => c.join(' ')).join(' || ')
    // The relay string WAS logged (for diagnosability) but with control chars
    // replaced — no raw CR/LF/ANSI that could split or forge a log line.
    expect(logged).toContain('10.0.0.1')
    // eslint-disable-next-line no-control-regex
    expect(logged).not.toMatch(/[\u0000-\u001f]/)
    expect(logged).toContain('�')
    warnSpy.mockRestore()
  })

  describe('relay port allowlist (wss 443 / ws 80 only)', () => {
    it.each([
      'wss://relay.example.com:8080', 'wss://relay.example.com:25', 'wss://relay.example.com:6379',
      'ws://relay.example.com:443', 'wss://relay.example.com:80', 'ws://relay.example.com:8080',
    ])('rejects %s with the usual 400 error and no DNS lookup or write', async (relayUrl) => {
      const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
      const res = await post(
        SUBSCRIBE_PATH,
        { mintUrl: 'https://mint.example.com', notifyOnDown: true, notifyOnUp: true, relays: [relayUrl] },
        header
      )
      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/relays must be an array of 1-10 valid ws:\/\/ or wss:\/\/ URLs/)
      expect(lookup).not.toHaveBeenCalled()
      expect(query).not.toHaveBeenCalled()
    })

    it('one relay on a bad port invalidates the whole batch, like any other blocked relay', async () => {
      const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
      resolvesTo({ address: '1.2.3.4', family: 4 })
      const res = await post(
        SUBSCRIBE_PATH,
        { mintUrl: 'https://mint.example.com', notifyOnDown: true, notifyOnUp: true, relays: ['wss://good.example.com', 'wss://bad.example.com:9735'] },
        header
      )
      expect(res.status).toBe(400)
    })
  })

  describe('relay SSRF guard', () => {
    it.each([
      ['ws://127.0.0.1', 'loopback literal'],
      ['ws://10.0.0.5', 'private literal'],
      ['ws://169.254.169.254', 'link-local (cloud metadata) literal'],
    ])('rejects %s (%s) without a DNS lookup', async (relayUrl) => {
      const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
      const res = await post(
        SUBSCRIBE_PATH,
        { mintUrl: 'https://mint.example.com', notifyOnDown: true, notifyOnUp: true, relays: [relayUrl] },
        header
      )
      expect(res.status).toBe(400)
      expect(lookup).not.toHaveBeenCalled()
      expect(query).not.toHaveBeenCalled()
    })

    it('rejects a relay hostname that resolves to a private IP (DNS-rebinding style)', async () => {
      const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
      resolvesTo({ address: '192.168.1.10', family: 4 })
      const res = await post(
        SUBSCRIBE_PATH,
        { mintUrl: 'https://mint.example.com', notifyOnDown: true, notifyOnUp: true, relays: ['wss://rebind.example.com'] },
        header
      )
      expect(res.status).toBe(400)
      expect(query).not.toHaveBeenCalled()
    })

    // Regression test for a real production bug: a subscribe request with
    // exactly 10 valid wss:// relays was rejected with a generic 400 because
    // ONE relay (relay.nostr.bg) has no DNS records at all (confirmed via
    // `dig` — a genuinely dead hostname, not a sandbox/network artifact).
    // isSafeWsUrl collapsed 'dns-error' and 'blocked' into the same `false`,
    // so a single unresolvable relay failed the entire otherwise-valid batch.
    // A DNS failure isn't an SSRF signal (checkWsUrlSafety already models it
    // as a distinct third state for exactly this reason) — it should not be
    // treated the same as a relay that actually resolves to a private IP.
    it('regression: accepts a 10-relay batch where exactly one relay has no DNS records', async () => {
      const { header, pubkey } = await nip98Header(SUBSCRIBE_PATH, 'POST')
      const relays = [
        'wss://relay.primal.net', 'wss://nos.lol', 'wss://nostr.wine',
        'wss://nostr.bitcoiner.social', 'wss://nostr.mom', 'wss://relay.damus.io',
        'wss://nostr.oxtr.dev', 'wss://relay.mostr.pub', 'wss://relay.nostr.bg',
        'wss://relay.noswhere.com',
      ]
      const deadHost = 'relay.nostr.bg'
      lookup.mockImplementation(async (hostname: unknown) => {
        if (hostname === deadHost) {
          throw Object.assign(new Error(`getaddrinfo ENOTFOUND ${deadHost}`), { code: 'ENOTFOUND' })
        }
        return [{ address: '1.2.3.4', family: 4 }]
      })
      query.mockResolvedValueOnce({ rowCount: 1, rows: [{}] }) // mint lookup hit
      query.mockResolvedValueOnce({ rows: [{ total: 0, this_mint: 0, other_relays: [] }] }) // per-pubkey caps
      query.mockResolvedValueOnce({ rowCount: 1 }) // upsert

      const res = await post(
        SUBSCRIBE_PATH,
        { mintUrl: 'https://mint.example.com', notifyOnDown: true, notifyOnUp: true, relays },
        header
      )

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ success: true })
      // The unresolvable relay is still stored exactly as submitted.
      const [, params] = query.mock.calls[2]
      expect(params).toEqual([pubkey, 'https://mint.example.com', true, true, relays, null, null, null])
    })

    it('still rejects the whole batch when a relay is genuinely SSRF-blocked, even alongside an unresolvable one', async () => {
      const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
      lookup.mockImplementation(async (hostname: unknown) => {
        if (hostname === 'dead.example.com') {
          throw Object.assign(new Error('nx'), { code: 'ENOTFOUND' })
        }
        if (hostname === 'internal.example.com') {
          return [{ address: '10.0.0.5', family: 4 }]
        }
        return [{ address: '1.2.3.4', family: 4 }]
      })

      const res = await post(
        SUBSCRIBE_PATH,
        {
          mintUrl: 'https://mint.example.com',
          notifyOnDown: true,
          notifyOnUp: true,
          relays: ['wss://good.example.com', 'wss://dead.example.com', 'wss://internal.example.com'],
        },
        header
      )

      expect(res.status).toBe(400)
      expect(query).not.toHaveBeenCalled()
    })

    it('logs server-side which relay was blocked and why, without exposing it in the client response', async () => {
      const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      resolvesTo({ address: '10.0.0.5', family: 4 })

      const res = await post(
        SUBSCRIBE_PATH,
        { mintUrl: 'https://mint.example.com', notifyOnDown: true, notifyOnUp: true, relays: ['wss://internal.example.com'] },
        header
      )

      expect(res.status).toBe(400)
      expect(res.body.error).not.toContain('internal.example.com')
      const logged = warnSpy.mock.calls.map(c => c.join(' ')).join('\n')
      expect(logged).toContain('internal.example.com')
      expect(logged.toLowerCase()).toContain('blocked')
      warnSpy.mockRestore()
    })
  })

  // Each real request carries its own freshly-signed NIP-98 token, and the
  // auth layer now enforces single-use per event id (replay guard). A token's
  // id is the hash of [pubkey, created_at, kind, tags, content] — independent
  // of the signature — so a distinct `createdAt` per iteration is what makes
  // each token a distinct, non-replayed nonce for the same pubkey. Staggering
  // backwards keeps every timestamp inside NIP-98's ±60s window.
  // `base` is captured once so each iteration's `base - i` is genuinely
  // distinct (recomputing Date.now() per call could collide as the wall clock
  // ticks mid-loop, yielding a duplicate id → a 401 from the replay guard).
  const freshHeader = (sk: Uint8Array, base: number, secondsAgo: number) =>
    nip98Header(SUBSCRIBE_PATH, 'POST', { sk, createdAt: base - secondsAgo }).then(r => r.header)

  it('rate-limits a single pubkey after 30 requests/hour (31st → 429)', async () => {
    const sk = generateSecretKey()
    const base = Math.round(Date.now() / 1000)

    for (let i = 0; i < 30; i++) {
      // Empty body still consumes a rate-limit slot (checked before body validation).
      const r = await post(SUBSCRIBE_PATH, {}, await freshHeader(sk, base, i))
      expect(r.status).toBe(400)
    }
    const limited = await post(SUBSCRIBE_PATH, {}, await freshHeader(sk, base, 31))
    expect(limited.status).toBe(429)
  })

  it('does not let one pubkey exhausting its limit affect a different pubkey', async () => {
    const skA = generateSecretKey()
    const skB = generateSecretKey()
    const base = Math.round(Date.now() / 1000)

    for (let i = 0; i < 30; i++) {
      expect((await post(SUBSCRIBE_PATH, {}, await freshHeader(skA, base, i))).status).toBe(400)
    }
    expect((await post(SUBSCRIBE_PATH, {}, await freshHeader(skA, base, 31))).status).toBe(429)
    expect((await post(SUBSCRIBE_PATH, {}, await freshHeader(skB, base, 0))).status).toBe(400)
  })

  it('does not log relays or notify flags (only truncated pubkey + mint)', async () => {
    const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
    resolvesTo({ address: '1.2.3.4', family: 4 })
    query.mockResolvedValueOnce({ rowCount: 1, rows: [{}] })
    query.mockResolvedValueOnce({ rows: [{ total: 0, this_mint: 0, other_relays: [] }] })
    query.mockResolvedValueOnce({ rowCount: 1 })
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})

    await post(
      SUBSCRIBE_PATH,
      {
        mintUrl: 'https://mint.example.com',
        notifyOnDown: true,
        notifyOnUp: true,
        relays: ['wss://secret-relay.example.com'],
      },
      header
    )

    const loggedLines = logSpy.mock.calls.map(c => c.join(' ')).join('\n')
    expect(loggedLines).not.toContain('secret-relay')
    logSpy.mockRestore()
  })

  // Per-pubkey caps — bound the notification-subscription store so one free
  // pubkey can't accumulate a row (with up to 10 attacker-chosen relay URLs)
  // for every mint and turn a flapping mint into amplified fan-out signed by
  // NOTIFICATION_SERVICE_NSEC. The 30/hr rate limit only bounds the write rate.
  describe('per-pubkey caps', () => {
    // Mocks: [0] mint lookup, [1] caps query, [2] upsert (if reached).
    function mockCaps(opts: { total?: number; thisMint?: number; otherRelays?: string[] }) {
      query.mockResolvedValueOnce({ rowCount: 1, rows: [{}] }) // mint lookup hit
      query.mockResolvedValueOnce({
        rows: [{ total: opts.total ?? 0, this_mint: opts.thisMint ?? 0, other_relays: opts.otherRelays ?? [] }],
      })
      query.mockResolvedValueOnce({ rowCount: 1 }) // upsert (only consumed if the caps pass)
    }

    it('rejects the 51st distinct mint subscription with 409 and an actionable message', async () => {
      const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
      resolvesTo({ address: '1.2.3.4', family: 4 })
      mockCaps({ total: 50, thisMint: 0 })

      const res = await post(
        SUBSCRIBE_PATH,
        { mintUrl: 'https://mint.example.com', notifyOnDown: true, notifyOnUp: true, relays: ['wss://relay.example.com'] },
        header,
      )

      expect(res.status).toBe(409)
      expect(res.body.error).toMatch(/50 mint notification subscriptions/)
      expect(res.body.error).toMatch(/[Uu]nsubscribe/)
      // The upsert must NOT have run.
      expect(query.mock.calls.some(c => String(c[0]).includes('INSERT INTO notification_subscriptions'))).toBe(false)
    })

    it('still allows UPDATING an existing subscription when already at the row cap', async () => {
      const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
      resolvesTo({ address: '1.2.3.4', family: 4 })
      mockCaps({ total: 50, thisMint: 1 }) // this mint already has a row

      const res = await post(
        SUBSCRIBE_PATH,
        { mintUrl: 'https://mint.example.com', notifyOnDown: false, notifyOnUp: true, relays: ['wss://relay.example.com'] },
        header,
      )

      expect(res.status).toBe(200)
      expect(query.mock.calls.some(c => String(c[0]).includes('INSERT INTO notification_subscriptions'))).toBe(true)
    })

    it('rejects a request that would push the pubkey past the distinct-relay cap with 400 and a clear message', async () => {
      const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
      resolvesTo({ address: '1.2.3.4', family: 4 })
      const existing = Array.from({ length: 20 }, (_, i) => `wss://existing-${i}.example.com`)
      const fresh = Array.from({ length: 10 }, (_, i) => `wss://fresh-${i}.example.com`) // 20 + 10 = 30 distinct
      mockCaps({ total: 5, thisMint: 0, otherRelays: existing })

      const res = await post(
        SUBSCRIBE_PATH,
        { mintUrl: 'https://mint.example.com', notifyOnDown: true, notifyOnUp: true, relays: fresh },
        header,
      )

      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/30 distinct relays/)
      expect(res.body.error).toMatch(/maximum is 25/)
      expect(query.mock.calls.some(c => String(c[0]).includes('INSERT INTO notification_subscriptions'))).toBe(false)
    })

    it('accepts a request that reuses relays already stored for the pubkey (union stays under the cap)', async () => {
      const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
      resolvesTo({ address: '1.2.3.4', family: 4 })
      const existing = Array.from({ length: 25 }, (_, i) => `wss://existing-${i}.example.com`)
      mockCaps({ total: 5, thisMint: 0, otherRelays: existing })

      const res = await post(
        SUBSCRIBE_PATH,
        { mintUrl: 'https://mint.example.com', notifyOnDown: true, notifyOnUp: true, relays: existing.slice(0, 5) },
        header,
      )

      expect(res.status).toBe(200)
    })

    it('scopes the cap query to the authenticated pubkey', async () => {
      const { header, pubkey } = await nip98Header(SUBSCRIBE_PATH, 'POST')
      resolvesTo({ address: '1.2.3.4', family: 4 })
      mockCaps({ total: 0, thisMint: 0 })

      await post(
        SUBSCRIBE_PATH,
        { mintUrl: 'https://mint.example.com', notifyOnDown: true, notifyOnUp: true, relays: ['wss://relay.example.com'] },
        header,
      )

      const capCall = query.mock.calls.find(c => String(c[0]).includes('other_relays'))
      expect(capCall).toBeDefined()
      expect(capCall![1]).toEqual([pubkey, 'https://mint.example.com'])
    })
  })
})

describe('POST /api/notifications/subscribe: many keys from one address (audit run-6)', () => {
  it('10 new subscriptions an hour per address and mint; another mint and an existing row are not affected', async () => {
    resolvesTo({ address: '1.2.3.4', family: 4 })
    let thisMint = 0
    query.mockImplementation(async () => ({ rowCount: 1, rows: [{ total: 0, this_mint: thisMint, other_relays: [] }] }))
    const subscribe = async (mintUrl: string) => {
      const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
      return post(SUBSCRIBE_PATH, { mintUrl, notifyOnDown: true, notifyOnUp: true, relays: ['wss://relay.example.com'] }, header)
    }
    for (let i = 0; i < 10; i++) expect((await subscribe('https://mint.example.com')).status).toBe(200)
    const res = await subscribe('https://mint.example.com')
    expect(res.status).toBe(429)
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0)
    expect((await subscribe('https://other.example.com')).status).toBe(200)
    thisMint = 1
    expect((await subscribe('https://mint.example.com')).status).toBe(200)
  })
})

describe('POST /api/notifications/unsubscribe', () => {
  it('requires NIP-98 auth', async () => {
    const res = await post(UNSUBSCRIBE_PATH, { mintUrl: 'https://mint.example.com' })
    expect(res.status).toBe(401)
  })

  it('deletes the subscription for the authenticated pubkey + mint', async () => {
    const { header, pubkey } = await nip98Header(UNSUBSCRIBE_PATH, 'POST')
    query.mockResolvedValueOnce({ rowCount: 1 })

    const res = await post(UNSUBSCRIBE_PATH, { mintUrl: 'https://mint.example.com' }, header)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ success: true })
    const [sql, params] = query.mock.calls[0]
    expect(sql).toContain('DELETE FROM notification_subscriptions')
    expect(params).toEqual([pubkey, 'https://mint.example.com'])
  })

  it('has its own independent 30/hour/pubkey budget from subscribe', async () => {
    const sk = generateSecretKey()
    const now = Math.round(Date.now() / 1000)
    // Fresh, non-replayed token per request (distinct created_at → distinct id).
    const subHeaderAt = (secondsAgo: number) =>
      nip98Header(SUBSCRIBE_PATH, 'POST', { sk, createdAt: now - secondsAgo }).then(r => r.header)

    // Exhaust subscribe's budget for this pubkey.
    for (let i = 0; i < 30; i++) {
      expect((await post(SUBSCRIBE_PATH, {}, await subHeaderAt(i))).status).toBe(400)
    }
    expect((await post(SUBSCRIBE_PATH, {}, await subHeaderAt(31))).status).toBe(429)

    // unsubscribe for the same pubkey is unaffected.
    query.mockResolvedValueOnce({ rowCount: 1 })
    const { header: unsubHeader } = await nip98Header(UNSUBSCRIBE_PATH, 'POST', { sk })
    const res = await post(UNSUBSCRIBE_PATH, { mintUrl: 'https://mint.example.com' }, unsubHeader)
    expect(res.status).toBe(200)
  })
})

describe('POST /api/notifications/list', () => {
  const LIST_PATH = '/api/notifications/list'
  const dbRow = {
    mint_url: 'https://mint.example.com',
    notify_on_down: true,
    notify_on_up: false,
    notify_on_mint_melt_issues: true,
    notify_on_version_outdated: false,
    notify_on_nut_loss: true,
    relays: ['wss://secret-relay.example'],
    updated_at: new Date(),
    pubkey: 'f'.repeat(64),
  }

  it('requires NIP-98 auth and never caches', async () => {
    const res = await post(LIST_PATH, {})
    expect(res.status).toBe(401)
    expect(res.headers['cache-control']).toBe('private, no-store')
    expect(query).not.toHaveBeenCalled()
  })

  it('rejects a token signed for another route (subscribe)', async () => {
    const { header } = await nip98Header(SUBSCRIBE_PATH, 'POST')
    const res = await post(LIST_PATH, {}, header)
    expect(res.status).toBe(401)
    expect(query).not.toHaveBeenCalled()
  })

  it('queries only the authenticated pubkey and returns only mintUrl + five flags', async () => {
    const { header, pubkey } = await nip98Header(LIST_PATH, 'POST')
    query.mockResolvedValueOnce({ rows: [dbRow] })
    const res = await post(LIST_PATH, {}, header)
    expect(res.status).toBe(200)
    expect(res.headers['cache-control']).toBe('private, no-store')
    expect(query).toHaveBeenCalledTimes(1)
    const [sql, params] = query.mock.calls[0]!
    expect(String(sql)).toMatch(/WHERE pubkey = \$1/)
    expect(String(sql)).not.toMatch(/relays|updated_at/)
    expect(params).toEqual([pubkey])
    expect(res.body).toEqual({
      subscriptions: [{
        mintUrl: 'https://mint.example.com',
        notifyOnDown: true,
        notifyOnUp: false,
        notifyOnMintMeltIssues: true,
        notifyOnVersionOutdated: false,
        notifyOnNutLoss: true,
      }],
    })
    expect(JSON.stringify(res.body)).not.toMatch(/secret-relay|ffff/)
  })

  it('rejects a replayed token', async () => {
    const { header } = await nip98Header(LIST_PATH, 'POST')
    query.mockResolvedValue({ rows: [] })
    expect((await post(LIST_PATH, {}, header)).status).toBe(200)
    expect((await post(LIST_PATH, {}, header)).status).toBe(401)
  })

  it('rate-limits a pubkey after 30 requests/hour on its own budget', async () => {
    const sk = generateSecretKey()
    const base = Math.round(Date.now() / 1000)
    query.mockResolvedValue({ rows: [] })
    for (let i = 0; i < 30; i++) {
      const { header } = await nip98Header(LIST_PATH, 'POST', { sk, createdAt: base - i })
      expect((await post(LIST_PATH, {}, header)).status).toBe(200)
    }
    const { header } = await nip98Header(LIST_PATH, 'POST', { sk, createdAt: base - 31 })
    expect((await post(LIST_PATH, {}, header)).status).toBe(429)
    const sub = await nip98Header(SUBSCRIBE_PATH, 'POST', { sk, createdAt: base - 32 })
    expect((await post(SUBSCRIBE_PATH, {}, sub.header)).status).toBe(400) // subscribe budget untouched
  })

  it('a database error returns a generic 500 without details', async () => {
    const { header } = await nip98Header(LIST_PATH, 'POST')
    query.mockRejectedValueOnce(new Error('relation "x" secret detail'))
    const res = await post(LIST_PATH, {}, header)
    expect(res.status).toBe(500)
    expect(JSON.stringify(res.body)).not.toMatch(/secret detail/)
  })
})

// The test DM (2026-12-10). The send itself (relays, text, no cap slot) is unit-tested in nostrService.test.ts; this
// suite runs without NOTIFICATION_SERVICE_NSEC, so an authenticated request ends in 503 before any database read.
describe('POST /api/notifications/test', () => {
  const TEST_PATH = '/api/notifications/test'

  it('requires NIP-98 auth for this route and never caches', async () => {
    const res = await post(TEST_PATH, {})
    expect(res.status).toBe(401)
    expect(res.headers['cache-control']).toBe('private, no-store')
    const { header } = await nip98Header(LIST_PATH_FOR_TEST, 'POST')
    expect((await post(TEST_PATH, {}, header)).status).toBe(401)
    expect(query).not.toHaveBeenCalled()
  })

  it('answers 503 without the service key, sending nothing', async () => {
    const { header } = await nip98Header(TEST_PATH, 'POST')
    const res = await post(TEST_PATH, {}, header)
    expect(res.status).toBe(503)
    expect(query).not.toHaveBeenCalled()
  })

  it('allows 3 requests per pubkey per hour on its own budget', async () => {
    const sk = generateSecretKey()
    const base = Math.round(Date.now() / 1000)
    for (let i = 0; i < 3; i++) {
      const { header } = await nip98Header(TEST_PATH, 'POST', { sk, createdAt: base - i })
      expect((await post(TEST_PATH, {}, header)).status).toBe(503)
    }
    const { header } = await nip98Header(TEST_PATH, 'POST', { sk, createdAt: base - 4 })
    const res = await post(TEST_PATH, {}, header)
    expect(res.status).toBe(429)
    expect(res.headers['retry-after']).toBeDefined()
    query.mockResolvedValue({ rows: [] })
    const list = await nip98Header('/api/notifications/list', 'POST', { sk, createdAt: base - 5 })
    expect((await post('/api/notifications/list', {}, list.header)).status).toBe(200) // list budget untouched
  })
})

const LIST_PATH_FOR_TEST = '/api/notifications/list'
