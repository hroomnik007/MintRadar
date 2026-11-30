import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'

// CONTRACT: wallet integrations rely on this; do not break.
//
// Wallets build a mint directory from ONE call to GET /api/v1/wallets/mints
// (no query string, Accept: application/json, a stock mobile HTTP client user agent).
// A typical client reads the `{ mints }` array on the JSON object and skips any item
// whose `url` is not a string or whose field types fail a strict parse. Changing a
// pinned field's type, dropping `mints` from the envelope, tightening the default
// filters, or shrinking the default unparameterized limit silently drops mints from
// every such wallet's directory. Changing anything pinned here breaks integrations
// (docs/API.md, "Used by wallet integrations").
//
// The pool is mocked at the db.js boundary like wallet-api.test.ts; the real middleware
// stack and handlers run.

vi.mock('../../db.js', () => ({ pool: { query: vi.fn() }, initDb: vi.fn() }))
vi.mock('../../versionCatalog.js', () => ({
  getLatestVersionsMap: vi.fn().mockResolvedValue({ nutshell: { major: 0, minor: 21 }, cdk: { major: 0, minor: 18 } }),
}))

let app: Express
let query: ReturnType<typeof vi.fn>

const DAY = 86_400_000
const ago = (days: number): string => new Date(Date.now() - days * DAY).toISOString()

const MINT = 'https://mint.example.com/Bitcoin'
const NAMELESS = 'https://nameless.example.com'
const DISABLED = 'https://disabled.example.com'
const OFFLINE = 'https://offline.example.com'
const DEGRADED = 'https://degraded.example.com'
const ARCHIVED = 'https://archived.example.com'
const TEST_MINT = 'https://testnut.cashu.space'
const UNSCORED = 'https://unscored.example.com'

/** A row as the /api/mints/known snapshot SQL returns it (an online, mature, scored mint by default). */
function row(url: string, o: Record<string, unknown> = {}) {
  return {
    url, name: 'Mint', icon_url: null, version: 'cdk-mintd/0.18.3', nut_count: 12,
    nuts_limits: { '4': {}, '5': {}, '7': {} }, units: ['sat'], mint_methods: null, melt_methods: null, pubkey: null,
    audit_cz_total: 12, audit_cz_blamed: 0, audit_cz_fetched_at: new Date(ago(0.1)),
    discovered_at: ago(200), last_reliability_score: 98, last_error: null,
    review_count: 0, review_avg_rating: null, review_rated_count: 0, review_operator_count: 0,
    total: 288, online_count: 288, total_7d: 2016, online_count_7d: 2016, total_30d: 8640, online_count_30d: 8640,
    latest_online: true, latest_latency_ms: 230, latest_checked_at: ago(0.001), last_online_at: ago(0.001),
    latency_p50_24h: 230.4, latency_p95_24h: 485.2, latency_samples_24h: 285,
    down_since: null,
    ...o,
  }
}

const ROWS = [
  row(MINT, { name: 'Example mint' }),
  row(NAMELESS, { name: null, units: null, audit_cz_total: null, audit_cz_blamed: null, audit_cz_fetched_at: null }),
  // Online, but the NUT-04/05 switches are off and the version is old: flags a directory still lists.
  row(DISABLED, {
    version: 'Nutshell/0.15.0', nuts_limits: { '4': { disabled: true }, '5': { disabled: true } },
    last_reliability_score: 70, online_count_30d: 8000,
  }),
  row(OFFLINE, {
    latest_online: false, online_count: 228, online_count_7d: 1900, online_count_30d: 8000,
    last_online_at: ago(0.2), down_since: ago(0.2), last_reliability_score: 60,
  }),
  row(DEGRADED, {
    latest_online: false, online_count: 0, last_online_at: ago(3), last_reliability_score: 20,
  }),
  row(ARCHIVED, {
    latest_online: false, online_count: 0, last_online_at: ago(60), last_reliability_score: 10,
  }),
  row(TEST_MINT),
  row(UNSCORED, { last_reliability_score: null }),
]

beforeEach(async () => {
  vi.resetModules()
  const db = await import('../../db.js')
  query = db.pool.query as unknown as ReturnType<typeof vi.fn>
  query.mockReset()
  query.mockResolvedValue({ rows: ROWS })
  ;({ app } = await import('../../index.js'))
})

/** What a mobile wallet sends: the v1 list path, no query, Accept JSON, a React Native user agent. */
const walletList = (userAgent = 'okhttp/4.9.2') =>
  request(app)
    .get('/api/v1/wallets/mints')
    .set('Accept', 'application/json')
    .set('User-Agent', userAgent)

const STATUSES = ['online', 'offline', 'degraded', 'archived']
const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
const isInt = (v: unknown) => Number.isInteger(v)
const nullOr = (v: unknown, check: (x: unknown) => boolean) => v === null || check(v)

/**
 * Every field a wallet directory reads from a list item, with the type a strict client parser accepts.
 * Fields a client looks for but the default list may omit (`description`, `iconUrl` / `icon_url`,
 * `latency24h`) are checked only when present, so an additive addition cannot silently change type.
 */
function expectDirectoryShape(m: Record<string, unknown>): void {
  expect(typeof m.url, 'url').toBe('string')
  expect(m.url).toMatch(/^https?:\/\//)
  expect(nullOr(m.name, v => typeof v === 'string'), 'name').toBe(true)
  expect(STATUSES, 'status').toContain(m.status)
  expect(nullOr(m.score, isNum), 'score').toBe(true)
  for (const k of ['uptime24hPct', 'uptime7dPct', 'uptime30dPct']) {
    // Whole percent: directory clients compare them as they come.
    expect(nullOr(m[k], v => isInt(v) && (v as number) >= 0 && (v as number) <= 100), k).toBe(true)
  }
  expect(nullOr(m.mintDisabled, v => typeof v === 'boolean'), 'mintDisabled').toBe(true)
  expect(nullOr(m.meltDisabled, v => typeof v === 'boolean'), 'meltDisabled').toBe(true)
  expect(nullOr(m.software, v => typeof v === 'string'), 'software').toBe(true)
  expect(nullOr(m.outdated, v => typeof v === 'boolean'), 'outdated').toBe(true)
  expect(typeof m.isTest, 'isTest').toBe('boolean')
  expect(nullOr(m.units, v => Array.isArray(v) && (v as unknown[]).every(u => typeof u === 'string')), 'units').toBe(true)
  const audit = m.audit as Record<string, unknown> | null | undefined
  expect(audit === undefined || audit === null || typeof audit === 'object', 'audit').toBe(true)
  if (audit != null) {
    expect(nullOr(audit.swaps7d, isInt), 'audit.swaps7d').toBe(true)
    expect(nullOr(audit.attributedFailures, isInt), 'audit.attributedFailures').toBe(true)
    if (isInt(audit.swaps7d) && isInt(audit.attributedFailures)) {
      expect(audit.attributedFailures as number).toBeLessThanOrEqual(audit.swaps7d as number)
    }
  }
  for (const k of ['description', 'iconUrl', 'icon_url'] as const) {
    if (k in m) expect(nullOr(m[k], v => typeof v === 'string'), k).toBe(true)
  }
  if ('latency24h' in m) {
    const latency = m.latency24h as Record<string, unknown> | null
    expect(latency === null || typeof latency === 'object', 'latency24h').toBe(true)
    if (latency !== null) expect(nullOr(latency.p50Ms, isNum), 'latency24h.p50Ms').toBe(true)
  }
}

describe('Wallet integration contract: GET /api/v1/wallets/mints', () => {
  it('answers JSON with the { mints } envelope and every field a wallet directory reads', async () => {
    const res = await walletList()
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toMatch(/^application\/json/)
    expect(Array.isArray(res.body.mints), 'mints').toBe(true)
    expect(res.body.mints.length).toBeGreaterThan(0)
    for (const m of res.body.mints) expectDirectoryShape(m)
  })

  it('the unparameterized list is only online, scored, non-test mints', async () => {
    const res = await walletList()
    const urls = res.body.mints.map((m: { url: string }) => m.url)
    expect(urls).toEqual(expect.arrayContaining([MINT, NAMELESS, DISABLED]))
    expect(urls).toHaveLength(3)
    for (const m of res.body.mints) {
      expect(m.status).toBe('online')
      expect(m.isTest).toBe(false)
      expect(isNum(m.score)).toBe(true)
    }
    for (const excluded of [OFFLINE, DEGRADED, ARCHIVED, TEST_MINT, UNSCORED]) {
      expect(urls, excluded).not.toContain(excluded)
    }
  })

  it('a typical mint keeps the values a wallet directory renders', async () => {
    const m = (await walletList()).body.mints.find((x: { url: string }) => x.url === MINT)
    expectDirectoryShape(m)
    expect(m).toMatchObject({
      url: MINT, name: 'Example mint', status: 'online', score: 98,
      uptime24hPct: 100, uptime7dPct: 100, uptime30dPct: 100,
      mintDisabled: false, meltDisabled: false, software: 'cdk-mintd/0.18.3', outdated: false, isTest: false,
      units: ['sat'],
      audit: { swaps7d: 12, attributedFailures: 0 },
    })
  })

  it('an online mint with disabled methods, an old version and a null name keeps the same types', async () => {
    const res = await walletList()
    const disabled = res.body.mints.find((x: { url: string }) => x.url === DISABLED)
    const nameless = res.body.mints.find((x: { url: string }) => x.url === NAMELESS)
    expectDirectoryShape(disabled)
    expectDirectoryShape(nameless)
    expect(disabled).toMatchObject({
      url: DISABLED, status: 'online', mintDisabled: true, meltDisabled: true,
      outdated: true, software: 'Nutshell/0.15.0', isTest: false,
    })
    expect(disabled.uptime30dPct).toBe(93) // 8000 / 8640, rounded
    expect(nameless).toMatchObject({ url: NAMELESS, name: null, units: null, audit: null, status: 'online', isTest: false })
  })

  it.each([
    ['React Native on Android (okhttp)', 'okhttp/4.9.2'],
    ['React Native on iOS', 'Wallet/1 CFNetwork/1498.700.2 Darwin/23.6.0'],
    ['an empty user agent', ''],
  ])('needs no special user agent: %s', async (_label, ua) => {
    const res = await walletList(ua)
    expect(res.status).toBe(200)
    expect(Array.isArray(res.body.mints)).toBe(true)
    expect(res.body.mints.some((m: { url: string }) => m.url === MINT)).toBe(true)
  })

  it('needs no Origin, no auth and no query string, and is not behind the internal CORS gate', async () => {
    const res = await request(app).get('/api/v1/wallets/mints')
    expect(res.status).toBe(200)
    expect(Array.isArray(res.body.mints)).toBe(true)
    const cross = await walletList().set('Origin', 'https://some-wallet.example')
    expect(cross.status).toBe(200)
    expect(cross.headers['access-control-allow-origin']).toBe('*')
  })

  it('the unparameterized list is capped at the default limit of 100', async () => {
    const many = Array.from({ length: 101 }, (_, i) =>
      row(`https://mint${String(i).padStart(3, '0')}.example.com`, { last_reliability_score: 80, name: `Mint ${i}` }),
    )
    query.mockResolvedValue({ rows: many })
    const res = await walletList()
    expect(res.status).toBe(200)
    expect(Array.isArray(res.body.mints)).toBe(true)
    // WALLET_LIST_DEFAULT_LIMIT. Wallets that call once with no query receive at most this many.
    expect(res.body.mints).toHaveLength(100)
    for (const m of res.body.mints) expectDirectoryShape(m)
    expect(res.body.total).toBe(101)
    expect(res.body.truncated).toBe(true)
    expect(res.body.count).toBe(100)
  })
})
