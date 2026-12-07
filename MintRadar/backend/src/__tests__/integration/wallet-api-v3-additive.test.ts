import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { METHODOLOGY_VERSION } from '../../shared/methodology.js'

// REGRESSION: keysets v3 (2026-12-07) is purely additive in the wallet API.
//
// fixtures/wallet-api-pre-v3.*.json were written on the code BEFORE keysets v3 were recognised anywhere (commit
// "test: pin default wallet API responses for a fixture with v3 keysets"), for the same fixture and the same requests as
// below; never regenerate them. Against them this test asserts, request by request:
//   - status, Content-Type and Cache-Control are identical; the ETag keeps its format (the body grew, so its value moves);
//   - an error body is identical byte for byte; the envelope keys and order are identical, and so are the values,
//     except `methodology`, which is the current METHODOLOGY_VERSION (it changes with every formula change, docs/API.md;
//     the fixtures were recorded at 9, and a later bump must not be frozen to that number);
//   - every mint object has exactly the old keys in the old order, then activeKeysetVersions and nut10Leaves, appended;
//   - every old value is identical, except inside `keysets` for a v3 (02) id: idVersion "unknown" becomes "v3" and
//     idValid null becomes the v3 verdict. For the mints without a v3 keyset nothing old differs at all.
// The fixture holds a mint whose only active keyset is v3, a mint mixing v2 and v3, a v1 mint with a legacy keyset, an
// offline v3 mint and a test mint, and the NUT-10 leaves of the v3 mints.

vi.mock('../../db.js', () => ({ pool: { query: vi.fn() }, initDb: vi.fn() }))
vi.mock('../../versionCatalog.js', () => ({
  getLatestVersionsMap: vi.fn().mockResolvedValue({ nutshell: { major: 0, minor: 22 }, cdk: { major: 0, minor: 18 } }),
}))

const NOW = Date.parse('2026-12-07T10:00:00.000Z')
const DAY = 86_400_000
const at = (days: number): string => new Date(NOW - days * DAY).toISOString()

const V3_ONLY = 'https://v3.example.com'
const MIXED = 'https://mixed.example.com/Bitcoin'
const CLASSIC = 'https://classic.example.com'

const ID_V3_A = '022546ab0a2dee9f79510f4e20a4e3d9e894a97361047c594902573a7e64f9d701'
const ID_V3_B = '027f0dcd008156363a8418b88f38ddd5155a38c46a3f27c15c7eb40ec5f04cb4b3'
const ID_V2 = '01fc0ec0e59cd6fa01b7a88f8cd77fce81fd1e64bca67d752e984992b7a3c3a821'
const ID_V1 = '00cadd580ab9ab9a'
const ID_V1_OLD = '00b9f049fcbce5e2'
const ID_LEGACY = 'I2yN+iRYfkzT'
const LEAVES = { supported: true, leaves: ['0001', '0002', '0003', '0004'] }

/** A row as the /api/mints/known snapshot SQL returns it (an online, mature, scored mint by default). */
function row(url: string, o: Record<string, unknown> = {}) {
  return {
    url, name: 'Mint ' + url.slice(8, 10), icon_url: null, version: 'cdk-mintd/0.18.5', nut_count: 12,
    nuts_limits: { '4': { methods: [{ method: 'bolt11', unit: 'sat' }] }, '5': { methods: [{ method: 'bolt11', unit: 'sat' }] }, '7': { supported: true }, '10': { supported: true }, '20': { supported: true } },
    units: ['sat'],
    mint_methods: [{ method: 'bolt11', unit: 'sat', min_amount: 1, max_amount: 1000000 }],
    melt_methods: [{ method: 'bolt11', unit: 'sat', min_amount: 1, max_amount: 1000000 }],
    pubkey: '02' + 'ab'.repeat(32), audit_cz_total: 40, audit_cz_blamed: 1, audit_cz_fetched_at: new Date(at(0.1)),
    discovered_at: at(200), last_reliability_score: 91, last_error: null,
    review_count: 0, review_avg_rating: null, review_rated_count: 0, review_operator_count: 0,
    total: 288, online_count: 288, total_7d: 2016, online_count_7d: 2016, total_30d: 8640, online_count_30d: 8640,
    latest_online: true, latest_latency_ms: 180, latest_checked_at: at(0.001), last_online_at: at(0.001),
    latency_p50_24h: 180.2, latency_p95_24h: 402.7, latency_samples_24h: 286,
    score_breakdown: null, keysets_checked_at: at(0.02), down_since: null, changes_json: null, contact_checks: null,
    keysets_json: null,
    ...o,
  }
}

const ROWS = [
  row(V3_ONLY, {
    nuts_limits: { '4': { methods: [{ method: 'bolt11', unit: 'sat' }] }, '5': { methods: [{ method: 'bolt11', unit: 'sat' }] }, '7': { supported: true }, '10': LEAVES, '20': { supported: true } },
    keysets_json: [
      { id: ID_V3_A, unit: 'sat', active: true, fee: 0, expiry: null, version: 'unknown', valid: null, v3valid: true },
    ],
  }),
  row(MIXED, {
    last_reliability_score: 84,
    nuts_limits: { '4': {}, '5': {}, '7': {}, '10': LEAVES, '11': {}, '12': {}, '14': {}, '20': {} },
    keysets_json: [
      { id: ID_V1_OLD, unit: 'sat', active: false, fee: 0, expiry: null, version: 'v1', valid: null, v3valid: null },
      { id: ID_V2, unit: 'sat', active: true, fee: 100, expiry: null, version: 'v2', valid: true, v3valid: null },
      { id: ID_V3_B, unit: 'sat', active: true, fee: 100, expiry: '2033-05-18T03:33:20Z', version: 'unknown', valid: null, v3valid: false },
    ],
  }),
  row(CLASSIC, {
    version: 'Nutshell/0.22.1', last_reliability_score: 77,
    nuts_limits: { '4': {}, '5': {}, '7': {}, '11': {}, '12': {} },
    keysets_json: [
      { id: ID_LEGACY, unit: 'sat', active: false, fee: null, expiry: null, version: 'legacy', valid: null },
      { id: ID_V1, unit: 'sat', active: true, fee: 100, expiry: null, version: 'v1', valid: true },
    ],
  }),
  row('https://down.example.com', { latest_online: false, online_count: 200, last_online_at: at(0.3), down_since: at(0.3), keysets_json: [{ id: ID_V3_A, unit: 'sat', active: true, fee: 0, expiry: null, version: 'unknown', valid: null, v3valid: true }] }),
  row('https://testnut.cashu.space', { keysets_json: [] }),
]

let app: Express

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  vi.resetModules()
  const db = await import('../../db.js')
  const query = db.pool.query as unknown as ReturnType<typeof vi.fn>
  query.mockReset()
  query.mockResolvedValue({ rows: ROWS })
  ;({ app } = await import('../../index.js'))
})

afterEach(() => { vi.useRealTimers() })

interface Captured { path: string; status: number; contentType: string; cacheControl: string; etag: string; body: string }
type Json = Record<string, unknown>

const baseline = (name: 'list' | 'single'): Captured[] =>
  JSON.parse(readFileSync(resolve(__dirname, `fixtures/wallet-api-pre-v3.${name}.json`), 'utf8')) as Captured[]

const NEW_KEYS = ['activeKeysetVersions', 'nut10Leaves']
const V3_RE = /^02[0-9a-f]{64}$/
const hasV3 = (m: Json) => Array.isArray(ROWS.find(r => r.url === m['url'])?.keysets_json)
  && (ROWS.find(r => r.url === m['url'])!.keysets_json as Array<{ id: string }>).some(k => V3_RE.test(k.id))

/** The new mint objects against the old ones; returns the new fields by URL. */
function compareMint(old: Json, cur: Json, where: string): Json {
  expect(Object.keys(cur), `${where}: keys (old order, new ones appended)`).toEqual([...Object.keys(old), ...NEW_KEYS])
  for (const key of Object.keys(old)) {
    if (key !== 'keysets' || !hasV3(old)) { expect(cur[key], `${where}: ${key}`).toEqual(old[key]); continue }
    const was = old[key] as Json[]
    const now = cur[key] as Json[]
    expect(now.length, `${where}: keysets length`).toBe(was.length)
    was.forEach((k, i) => {
      const n = now[i]!
      if (!V3_RE.test(String(k['id']))) { expect(n, `${where}: keyset ${String(k['id'])}`).toEqual(k); return }
      expect(Object.keys(n)).toEqual(Object.keys(k))
      expect({ ...n, idVersion: k['idVersion'], idValid: k['idValid'] }, `${where}: v3 keyset, other values`).toEqual(k)
      expect([k['idVersion'], k['idValid']]).toEqual(['unknown', null])
      expect(n['idVersion']).toBe('v3')
      expect(n['idValid'] === null || typeof n['idValid'] === 'boolean').toBe(true)
    })
  }
  return Object.fromEntries(NEW_KEYS.map(k => [k, cur[k]]))
}

async function compareAll(name: 'list' | 'single'): Promise<Map<string, Json>> {
  const fields = new Map<string, Json>()
  for (const old of baseline(name)) {
    const res = await request(app).get(old.path).set('Accept', 'application/json').set('User-Agent', 'okhttp/4.9.2')
    expect(res.status, old.path).toBe(old.status)
    expect(res.headers['content-type'], old.path).toBe(old.contentType)
    expect(res.headers['cache-control'], old.path).toBe(old.cacheControl)
    expect(String(res.headers['etag']).replace(/[0-9a-f]/g, 'x'), old.path).toBe(String(old.etag).replace(/[0-9a-f]/g, 'x'))
    if (old.status !== 200) { expect(res.text, old.path).toBe(old.body); continue }
    const was = JSON.parse(old.body) as Json
    const now = JSON.parse(res.text) as Json
    const payload = 'mints' in was ? 'mints' : 'mint'
    expect(Object.keys(now), old.path).toEqual(Object.keys(was))
    expect(was['methodology'], `${old.path}: fixture still has methodology`).toEqual(expect.any(Number))
    expect(now['methodology'], `${old.path}: methodology`).toBe(METHODOLOGY_VERSION)
    for (const k of Object.keys(was)) {
      if (k === payload || k === 'methodology') continue
      expect(now[k], `${old.path}: ${k}`).toEqual(was[k])
    }
    const oldMints = payload === 'mints' ? was['mints'] as Json[] : [was['mint'] as Json]
    const newMints = payload === 'mints' ? now['mints'] as Json[] : [now['mint'] as Json]
    expect(newMints.map(m => m['url']), old.path).toEqual(oldMints.map(m => m['url']))
    oldMints.forEach((m, i) => fields.set(String(m['url']), compareMint(m, newMints[i]!, `${old.path} ${String(m['url'])}`)))
  }
  return fields
}

const EXPECTED_NEW: Record<string, Json> = {
  [V3_ONLY]: { activeKeysetVersions: ['v3'], nut10Leaves: ['0001', '0002', '0003', '0004'] },
  [MIXED]: { activeKeysetVersions: ['v2', 'v3'], nut10Leaves: ['0001', '0002', '0003', '0004'] },
  [CLASSIC]: { activeKeysetVersions: ['v1'], nut10Leaves: [] },
  'https://down.example.com': { activeKeysetVersions: ['v3'], nut10Leaves: [] },
  'https://testnut.cashu.space': { activeKeysetVersions: [], nut10Leaves: [] },
}

describe('wallet API: keysets v3 is purely additive (against the responses recorded before the change)', () => {
  it('GET /api/v1/wallets/mints, its filters and every include bundle: old keys, order and values kept; two fields appended', async () => {
    const fields = await compareAll('list')
    expect(fields.size).toBe(5)
    for (const [url, f] of fields) expect(f, url).toEqual(EXPECTED_NEW[url])
  })

  it('GET /api/v1/wallets/mints/{encodedUrl}: the same, and the v3 keysets carry "v3" with their verdict', async () => {
    const fields = await compareAll('single')
    for (const [url, f] of fields) expect(f, url).toEqual(EXPECTED_NEW[url])
    const mixed = (await request(app).get(`/api/v1/wallets/mints/${encodeURIComponent(MIXED)}`)).body.mint
    expect(mixed.keysets.map((k: Json) => [k['id'], k['idVersion'], k['idValid']])).toEqual([
      [ID_V1_OLD, 'v1', null], [ID_V2, 'v2', true], [ID_V3_B, 'v3', false],
    ])
    const v3 = (await request(app).get(`/api/v1/wallets/mints/${encodeURIComponent(V3_ONLY)}`)).body.mint
    expect(v3.keysets.map((k: Json) => [k['idVersion'], k['idValid']])).toEqual([['v3', true]])
  })

  it('the default list does not carry the keysets array', async () => {
    const res = await request(app).get('/api/v1/wallets/mints')
    for (const m of res.body.mints) expect(m).not.toHaveProperty('keysets')
  })
})
