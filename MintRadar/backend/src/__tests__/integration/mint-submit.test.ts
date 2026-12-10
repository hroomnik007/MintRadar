import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'

// POST /api/mint/submit accepts a single mint URL, runs the REAL SSRF guard,
// probes the URL, and inserts it if it is a live Cashu mint. We mock the
// external boundaries only:
//   - db.js pool                → no database
//   - dns/promises lookup       → deterministic SSRF-guard resolution
//   - ssrf.js safeFetch         → no outbound network (probeMint)
//   - prober.js                 → no real post-insert probe / DB writes
// isSafeUrl()/checkUrlSafety() run for real (partial ssrf mock keeps them).

vi.mock('../../db.js', () => ({
  pool: { query: vi.fn() },
  initDb: vi.fn(),
}))
// The new-mint caps (mintAdmission.ts) read the whole mints table; they have their own tests (mintAdmission.test.ts
// and the "new-mint caps" cases below where present), so here every URL is admitted and the query sequence is unchanged.
vi.mock('../../mintAdmission.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../mintAdmission.js')>()
  return { ...actual, checkMintAdmission: vi.fn().mockResolvedValue({ ok: true }) }
})
vi.mock('dns/promises', () => ({ lookup: vi.fn() }))
vi.mock('../../ssrf.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../ssrf.js')>()
  // Test responses are plain objects with json() — the byte-capped reader is pass-through here.
  return { ...actual, safeFetch: vi.fn(), readJsonLimited: (res: { json: () => Promise<unknown> }) => res.json() }
})
vi.mock('../../prober.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../prober.js')>()
  return {
    ...actual,
    upsertMint: vi.fn(),
    probeMintToDb: vi.fn(),
    getKnownMints: vi.fn(),
    pruneOldHistory: vi.fn(),
    backfillServerLocations: vi.fn(),
  }
})

const FIXED_IP = '203.0.113.9'

let app: Express
let query: ReturnType<typeof vi.fn>
let lookup: ReturnType<typeof vi.fn>
let safeFetch: ReturnType<typeof vi.fn>

beforeEach(async () => {
  vi.resetModules()
  const db = await import('../../db.js')
  query = db.pool.query as unknown as ReturnType<typeof vi.fn>
  query.mockReset()
  const dns = await import('dns/promises')
  lookup = dns.lookup as unknown as ReturnType<typeof vi.fn>
  lookup.mockReset()
  const ssrf = await import('../../ssrf.js')
  safeFetch = ssrf.safeFetch as unknown as ReturnType<typeof vi.fn>
  safeFetch.mockReset()
  ;({ app } = await import('../../index.js'))
})

function resolvesTo(...addrs: { address: string; family: number }[]): void {
  lookup.mockResolvedValue(addrs as never)
}

// Make the mint probe (two safeFetch calls inside probeMint) succeed.
function mintReachable(info: Record<string, unknown>): void {
  safeFetch.mockImplementation(async (u: string) => {
    if (u.endsWith('/v1/info')) return { ok: true, json: async () => info }
    if (u.endsWith('/v1/keysets')) return { ok: true, json: async () => ({ keysets: [] }) }
    return null
  })
}

function post(body: unknown, ip = FIXED_IP) {
  return request(app).post('/api/mint/submit').set('X-Forwarded-For', ip).send(body)
}

describe('POST /api/mint/submit', () => {
  it('accepts a reachable public mint and inserts it', async () => {
    resolvesTo({ address: '1.2.3.4', family: 4 })
    mintReachable({ name: 'Test Mint', nuts: { '4': {} } })
    query.mockResolvedValueOnce({ rowCount: 1 }) // INSERT

    const res = await post({ url: 'https://mint.example.com' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      success: true,
      isNew: true,
      added: true,
      alreadyTracked: false,
      name: 'Test Mint',
      aliasOf: [],
    })
  })

  it('reports isNew: false / alreadyTracked: true when the mint already exists', async () => {
    resolvesTo({ address: '1.2.3.4', family: 4 })
    mintReachable({ name: 'Test Mint', nuts: {} })
    query.mockResolvedValueOnce({ rowCount: 0 }) // ON CONFLICT DO NOTHING

    const res = await post({ url: 'https://mint.example.com' })

    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ success: true, isNew: false, alreadyTracked: true, aliasOf: [] })
  })

  it('does not check for aliases on an already-tracked URL (no extra query)', async () => {
    resolvesTo({ address: '1.2.3.4', family: 4 })
    mintReachable({ name: 'Test Mint', nuts: {}, pubkey: '02' + 'ab'.repeat(32) })
    query.mockResolvedValueOnce({ rowCount: 0 }) // ON CONFLICT DO NOTHING

    const res = await post({ url: 'https://mint.example.com' })

    expect(res.body).toMatchObject({ isNew: false, aliasOf: [] })
    // Only the INSERT ran — no alias SELECT for a re-submitted, already-tracked URL.
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('writes a history row (probeMintToDb) for a new mint only, never for a re-submit', async () => {
    const prober = await import('../../prober.js')
    const probeMintToDb = prober.probeMintToDb as unknown as ReturnType<typeof vi.fn>
    probeMintToDb.mockClear()
    resolvesTo({ address: '1.2.3.4', family: 4 })
    mintReachable({ name: 'Test Mint', nuts: {} })

    query.mockResolvedValueOnce({ rowCount: 0 }) // already tracked
    await post({ url: 'https://mint.example.com' })
    expect(probeMintToDb).not.toHaveBeenCalled()

    query.mockResolvedValueOnce({ rowCount: 1 }) // new row
    await post({ url: 'https://mint2.example.com' })
    expect(probeMintToDb).toHaveBeenCalledTimes(1)
    expect(probeMintToDb).toHaveBeenCalledWith('https://mint2.example.com')
  })

  it('returns aliasOf when a new URL shares a pubkey with an already-tracked mint', async () => {
    resolvesTo({ address: '1.2.3.4', family: 4 })
    const pubkey = '02' + 'cd'.repeat(32)
    mintReachable({ name: 'Second Location', nuts: { '4': {} }, pubkey })
    query.mockResolvedValueOnce({ rowCount: 1 }) // INSERT (new row)
    query.mockResolvedValueOnce({
      rows: [{ url: 'https://original.example.com', name: 'Original Mint' }],
    }) // alias SELECT

    const res = await post({ url: 'https://mirror.example.com' })

    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({
      success: true,
      isNew: true,
      aliasOf: [{ url: 'https://original.example.com', name: 'Original Mint' }],
    })
    const [aliasSql, aliasParams] = query.mock.calls[1]
    expect(aliasSql).toContain('WHERE pubkey = $1 AND url <> $2')
    expect(aliasParams).toEqual([pubkey, 'https://mirror.example.com'])
  })

  it('returns aliasOf: [] when the new mint publishes no pubkey', async () => {
    resolvesTo({ address: '1.2.3.4', family: 4 })
    mintReachable({ name: 'No Pubkey Mint', nuts: { '4': {} } })
    query.mockResolvedValueOnce({ rowCount: 1 }) // INSERT

    const res = await post({ url: 'https://mint.example.com' })

    expect(res.body).toMatchObject({ isNew: true, aliasOf: [] })
    // No alias SELECT was needed — only the INSERT ran.
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('rejects an unreachable / non-mint URL without inserting', async () => {
    resolvesTo({ address: '1.2.3.4', family: 4 })
    safeFetch.mockResolvedValue(null) // probe fails

    const res = await post({ url: 'https://not-a-mint.example.com' })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'URL does not appear to be a valid Cashu mint', errorKind: 'unreachable' })
    expect(query).not.toHaveBeenCalled()
  })

  it('rejects a loopback URL (SSRF) before probing or inserting', async () => {
    const res = await post({ url: 'https://127.0.0.1' })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'Invalid url' })
    expect(safeFetch).not.toHaveBeenCalled()
    expect(query).not.toHaveBeenCalled()
  })

  it('rejects a domain that resolves to an internal IP (DNS-rebinding SSRF)', async () => {
    resolvesTo({ address: '192.168.1.10', family: 4 })

    const res = await post({ url: 'https://rebind.attacker.example' })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'Invalid url' })
    expect(safeFetch).not.toHaveBeenCalled()
    expect(query).not.toHaveBeenCalled()
  })

  it('returns 400 when url is missing', async () => {
    const res = await post({})

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'Missing required field: url' })
  })

  it('returns 400 for a non-https url', async () => {
    const res = await post({ url: 'http://insecure.example.com' })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'url must start with https://' })
  })

  it('returns 400 for a url exceeding the max length', async () => {
    const res = await post({ url: 'https://example.com/' + 'a'.repeat(600) })

    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/maximum length/)
  })

  it('rate-limits a single IP after 20 requests/hour (21st → 429)', async () => {
    // Missing-url body keeps each request cheap; the rate check runs first so a
    // 400 still consumes a slot.
    for (let i = 0; i < 20; i++) {
      const r = await post({})
      expect(r.status).toBe(400)
    }
    const limited = await post({})
    expect(limited.status).toBe(429)
    expect(limited.body).toEqual({ error: 'Too many requests. Try again later.' })
  })

  it('handles a SQL-injection payload in the url safely (parameterized INSERT, no crash)', async () => {
    resolvesTo({ address: '1.2.3.4', family: 4 })
    mintReachable({ name: 'Evil', nuts: {} })
    query.mockResolvedValueOnce({ rowCount: 1 })
    const evil = "https://evil.example.com/'; DROP TABLE mints; --"

    const res = await post({ url: evil })

    expect(res.status).toBe(200)
    const [sql, params] = query.mock.calls[0]
    expect(sql).toContain('INSERT INTO mints')
    expect(sql).toContain('$1')
    expect(sql).not.toContain('DROP TABLE')
    expect(params).toHaveLength(1)
    expect(params[0]).toContain('evil.example.com')
  })

  it('returns an XSS payload in the mint name verbatim (no dangerous server-side transform)', async () => {
    resolvesTo({ address: '1.2.3.4', family: 4 })
    const xss = '<script>alert(1)</script>'
    mintReachable({ name: xss, nuts: {} })
    query.mockResolvedValueOnce({ rowCount: 1 })

    const res = await post({ url: 'https://mint.example.com' })

    expect(res.status).toBe(200)
    // Backend treats the name as inert JSON data: it neither executes nor
    // mutates it. Escaping is the frontend's responsibility (React).
    expect(res.body.name).toBe(xss)
    // It is delivered as a JSON string value, not interpolated into markup.
    expect(res.headers['content-type']).toMatch(/application\/json/)
  })

  it('applies standard security headers', async () => {
    const res = await post({})

    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers['x-frame-options']).toBe('DENY')
  })
})

describe('POST /api/mint/submit — new-mint caps', () => {
  it('answers 403 with the cap text and makes no outbound request when the gate refuses the URL', async () => {
    const { checkMintAdmission, ADMISSION_ERRORS } = await import('../../mintAdmission.js')
    ;(checkMintAdmission as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: false, reason: 'domain_cap', error: ADMISSION_ERRORS.domain_cap })
    resolvesTo({ address: '1.2.3.4', family: 4 })
    mintReachable({ name: 'Spam', nuts: { '4': {} } })

    const res = await post({ url: 'https://m99.evil.example.com' })

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: ADMISSION_ERRORS.domain_cap })
    expect(safeFetch).not.toHaveBeenCalled()
    expect(query).not.toHaveBeenCalledWith(expect.stringContaining('INSERT INTO mints'), expect.anything())
  })

  it('answers 400 when the gate refuses a URL that is not a mint base URL', async () => {
    const { checkMintAdmission, ADMISSION_ERRORS } = await import('../../mintAdmission.js')
    ;(checkMintAdmission as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: false, reason: 'not_base_url', error: ADMISSION_ERRORS.not_base_url })
    resolvesTo({ address: '1.2.3.4', family: 4 })

    const res = await post({ url: 'https://mint.example.com/v1/info?a' })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: ADMISSION_ERRORS.not_base_url })
    expect(safeFetch).not.toHaveBeenCalled()
  })
})
