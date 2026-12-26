import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'

// GET /api/stats aggregates network-wide metrics from two SQL queries
// (Promise.all: [mints + latest status], [median latency 24h]). We mock the
// db.js pool so the aggregation/derivation logic runs end-to-end without a DB.

vi.mock('../../db.js', () => ({
  pool: { query: vi.fn() },
  initDb: vi.fn(),
}))

let app: Express
let query: ReturnType<typeof vi.fn>

beforeEach(async () => {
  vi.resetModules()
  const db = await import('../../db.js')
  query = db.pool.query as unknown as ReturnType<typeof vi.fn>
  query.mockReset()
  ;({ app } = await import('../../index.js'))
})

function daysAgo(n: number): string {
  return new Date(Date.now() - n * 86_400_000).toISOString()
}

function mintRow(overrides: Record<string, unknown> = {}) {
  return {
    url: 'https://mint.example.com',
    name: 'Example',
    last_reliability_score: 80,
    nuts_limits: { '4': {}, '5': {} },
    // Old enough to clear the top5ByReliabilityScore MIN_RECOMMENDATION_AGE_DAYS (14)
    // gate by default — tests that specifically exercise that gate override this.
    discovered_at: daysAgo(365),
    // 30-day uptime stored with the score: clears the MIN_RECOMMENDATION_UPTIME_30D_PCT (95) gate by default
    uptime_30d_pct: 100,
    online: true,
    latency_ms: 100,
    // Newest probe: just now (the "Most Reliable" list needs a fresh probe, hasFreshProbe)
    checked_at: new Date().toISOString(),
    ...overrides,
  }
}

describe('GET /api/stats', () => {
  it('returns 200 and the full network-stats structure', async () => {
    query
      // Query 1: per-mint rows + latest online status
      .mockResolvedValueOnce({
        rows: [
          mintRow({ url: 'https://a.example', last_reliability_score: 80, online: true }),
          mintRow({ url: 'https://b.example', last_reliability_score: 50, online: true }),
          mintRow({ url: 'https://c.example', last_reliability_score: null, online: false, nuts_limits: null }),
        ],
      })
      // Query 2: median latency over the last 24h
      .mockResolvedValueOnce({ rows: [{ avg_latency: 150 }] })

    const res = await request(app).get('/api/stats')

    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({
      totalMints: 3,
      onlineMints: 2,
      offlineMints: 1,
      avgReliabilityScore: 65, // round((80 + 50) / 2)
      avgLatency24h: 150,
      reliabilityDistribution: { low: 0, moderate: 1, high: 1 },
    })
    expect(Array.isArray(res.body.nutAdoption)).toBe(true)
    expect(Array.isArray(res.body.top5ByReliabilityScore)).toBe(true)
    // top5 is sorted descending by reliability score, nulls excluded.
    expect(res.body.top5ByReliabilityScore.map((m: { reliabilityScore: number }) => m.reliabilityScore)).toEqual([80, 50])
  })

  it('excludes known dev/test-only mints from top5ByReliabilityScore even with a top score', async () => {
    query
      .mockResolvedValueOnce({
        rows: [
          mintRow({ url: 'https://testnut.cashu.space', name: 'Testnut mint', last_reliability_score: 99, online: true }),
          mintRow({ url: 'https://a.example', last_reliability_score: 80, online: true }),
        ],
      })
      .mockResolvedValueOnce({ rows: [{ avg_latency: 150 }] })

    const res = await request(app).get('/api/stats')

    expect(res.status).toBe(200)
    expect(res.body.top5ByReliabilityScore.map((m: { url: string }) => m.url)).toEqual(['https://a.example'])
  })

  it('returns zeroed/empty stats for an empty database (no crash)', async () => {
    query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ avg_latency: null }] })

    const res = await request(app).get('/api/stats')

    expect(res.status).toBe(200)
    expect(res.body.totalMints).toBe(0)
    expect(res.body.onlineMints).toBe(0)
    expect(res.body.offlineMints).toBe(0)
    expect(res.body.avgReliabilityScore).toBeNull()
    expect(res.body.reliabilityDistribution).toEqual({ low: 0, moderate: 0, high: 0 })
    expect(res.body.top5ByReliabilityScore).toEqual([])
    // nutAdoption still enumerates every tracked NUT, all at count 0.
    expect(res.body.nutAdoption.every((n: { count: number }) => n.count === 0)).toBe(true)
  })

  it('treats mints with NULL latest online as non-offline (matches Dashboard)', async () => {
    query
      .mockResolvedValueOnce({
        rows: [
          mintRow({ url: 'https://a.example', online: true }),
          mintRow({ url: 'https://b.example', online: null }), // never probed
        ],
      })
      .mockResolvedValueOnce({ rows: [{ avg_latency: 100 }] })

    const res = await request(app).get('/api/stats')

    expect(res.status).toBe(200)
    expect(res.body.totalMints).toBe(2)
    expect(res.body.onlineMints).toBe(1)
    expect(res.body.offlineMints).toBe(0) // null online is NOT counted as offline
  })

  it('caches the response — a second request within the TTL runs no new DB query', async () => {
    query
      .mockResolvedValueOnce({
        rows: [mintRow({ url: 'https://a.example', last_reliability_score: 80, online: true })],
      })
      .mockResolvedValueOnce({ rows: [{ avg_latency: 150 }] })

    const first = await request(app).get('/api/stats')
    expect(first.status).toBe(200)
    expect(query).toHaveBeenCalledTimes(3) // the two Promise.all queries and the software release dates

    // Several more requests in quick succession, still within the TTL window —
    // /api/stats is RATE_LIMIT_EXEMPT, so nothing here throttles the requests
    // themselves; the cache is what must stop them from hitting the DB.
    for (let i = 0; i < 5; i++) {
      const res = await request(app).get('/api/stats')
      expect(res.status).toBe(200)
      expect(res.body).toEqual(first.body)
    }

    // Still exactly 3 — no new pool.query() calls were made for the cached hits.
    expect(query).toHaveBeenCalledTimes(3)
  })

  it('sets a Cache-Control max-age header on both the fresh and cached response', async () => {
    query
      .mockResolvedValueOnce({ rows: [mintRow()] })
      .mockResolvedValueOnce({ rows: [{ avg_latency: 100 }] })

    const fresh = await request(app).get('/api/stats')
    expect(fresh.headers['cache-control']).toMatch(/max-age=\d+/)

    const cached = await request(app).get('/api/stats')
    expect(cached.headers['cache-control']).toMatch(/max-age=\d+/)
    expect(query).toHaveBeenCalledTimes(3) // unchanged — second response was cached
  })

  it('excludes a mint from top5ByReliabilityScore when discovered fewer than 14 days ago', async () => {
    query
      .mockResolvedValueOnce({
        rows: [
          mintRow({ url: 'https://brand-new.example', last_reliability_score: 95, discovered_at: daysAgo(5) }),
          mintRow({ url: 'https://established.example', last_reliability_score: 60, discovered_at: daysAgo(365) }),
        ],
      })
      .mockResolvedValueOnce({ rows: [{ avg_latency: 100 }] })

    const res = await request(app).get('/api/stats')

    expect(res.status).toBe(200)
    const urls = res.body.top5ByReliabilityScore.map((m: { url: string }) => m.url)
    expect(urls).not.toContain('https://brand-new.example')
    expect(urls).toContain('https://established.example')
  })

  it('keeps a mint with less than 95 % uptime in 30 days, or with no stored figure, out of top5ByReliabilityScore', async () => {
    query
      .mockResolvedValueOnce({
        rows: [
          mintRow({ url: 'https://week-down.example', last_reliability_score: 99, uptime_30d_pct: 77 }),
          mintRow({ url: 'https://just-under.example', last_reliability_score: 98, uptime_30d_pct: '94' }),
          mintRow({ url: 'https://unknown.example', last_reliability_score: 97, uptime_30d_pct: null }),
          mintRow({ url: 'https://at-limit.example', last_reliability_score: 60, uptime_30d_pct: '95' }),
        ],
      })
      .mockResolvedValueOnce({ rows: [{ avg_latency: 100 }] })

    const res = await request(app).get('/api/stats')

    expect(res.status).toBe(200)
    expect(res.body.top5ByReliabilityScore.map((m: { url: string }) => m.url)).toEqual(['https://at-limit.example'])
  })

  it('keeps a mint with deposits or withdrawals switched off out of top5ByReliabilityScore (methodology 19)', async () => {
    query
      .mockResolvedValueOnce({
        rows: [
          mintRow({ url: 'https://both-off.example', last_reliability_score: 99, nuts_limits: { '4': { disabled: true }, '5': { disabled: true } } }),
          mintRow({ url: 'https://no-withdrawals.example', last_reliability_score: 98, nuts_limits: { '4': {}, '5': { disabled: true } } }),
          mintRow({ url: 'https://no-deposits.example', last_reliability_score: 97, nuts_limits: { '4': { disabled: true }, '5': {} } }),
          mintRow({ url: 'https://open.example', last_reliability_score: 60, nuts_limits: { '4': { disabled: false }, '5': {} } }),
        ],
      })
      .mockResolvedValueOnce({ rows: [{ avg_latency: 100 }] })

    const res = await request(app).get('/api/stats')

    expect(res.body.top5ByReliabilityScore.map((m: { url: string }) => m.url)).toEqual(['https://open.example'])
  })

  it('includes a mint in top5ByReliabilityScore once discovered at least 14 days ago', async () => {
    query
      .mockResolvedValueOnce({
        rows: [
          mintRow({ url: 'https://twenty-days.example', last_reliability_score: 90, discovered_at: daysAgo(20) }),
        ],
      })
      .mockResolvedValueOnce({ rows: [{ avg_latency: 100 }] })

    const res = await request(app).get('/api/stats')

    expect(res.status).toBe(200)
    expect(res.body.top5ByReliabilityScore.map((m: { url: string }) => m.url)).toContain('https://twenty-days.example')
  })

  it('excludes a test mint from top5ByReliabilityScore regardless of age or score', async () => {
    query
      .mockResolvedValueOnce({
        rows: [
          mintRow({ url: 'https://testnut.cashu.space', name: 'Testnut mint', last_reliability_score: 99, discovered_at: daysAgo(365) }),
          mintRow({ url: 'https://established.example', last_reliability_score: 60, discovered_at: daysAgo(365) }),
        ],
      })
      .mockResolvedValueOnce({ rows: [{ avg_latency: 100 }] })

    const res = await request(app).get('/api/stats')

    expect(res.status).toBe(200)
    expect(res.body.top5ByReliabilityScore.map((m: { url: string }) => m.url)).toEqual(['https://established.example'])
  })

  it('returns 500 with a generic message when the DB query fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    query.mockRejectedValueOnce(new Error('pool exhausted'))

    const res = await request(app).get('/api/stats')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Internal server error' })
    expect(JSON.stringify(res.body)).not.toContain('pool exhausted')
  })
  it('keeps an offline mint out of top5ByReliabilityScore even with a stored top score', async () => {
    query
      .mockResolvedValueOnce({
        rows: [
          mintRow({ url: 'https://up.example', last_reliability_score: 70 }),
          mintRow({ url: 'https://down.example', last_reliability_score: 99, online: false }),
        ],
      })
      .mockResolvedValueOnce({ rows: [{ avg_latency: 150 }] })
    const res = await request(app).get('/api/stats')
    expect(res.body.top5ByReliabilityScore.map((m: { url: string }) => m.url)).toEqual(['https://up.example'])
  })

  it('keeps an "online" mint whose newest probe is older than 3 hours out of top5ByReliabilityScore', async () => {
    const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()
    query
      .mockResolvedValueOnce({
        rows: [
          mintRow({ url: 'https://fresh.example', last_reliability_score: 70, checked_at: hoursAgo(1) }),
          mintRow({ url: 'https://stale.example', last_reliability_score: 99, checked_at: hoursAgo(5) }),
          mintRow({ url: 'https://never.example', last_reliability_score: 98, checked_at: null }),
        ],
      })
      .mockResolvedValueOnce({ rows: [{ avg_latency: 150 }] })
    const res = await request(app).get('/api/stats')
    expect(res.body.top5ByReliabilityScore.map((m: { url: string }) => m.url)).toEqual(['https://fresh.example'])
  })

  it('keysetsV3: online mints with an active v3 keyset, of the online mints whose keysets were checked', async () => {
    query
      .mockResolvedValueOnce({
        rows: [
          mintRow({ url: 'https://v3.example', keysets_v3_active: 1 }),
          mintRow({ url: 'https://classic.example', keysets_v3_active: 0 }),
          mintRow({ url: 'https://unchecked.example', keysets_v3_active: null }),
          mintRow({ url: 'https://offline-v3.example', online: false, keysets_v3_active: 2 }),
        ],
      })
      .mockResolvedValueOnce({ rows: [{ avg_latency: 100 }] })
    const res = await request(app).get('/api/stats')
    expect(res.status).toBe(200)
    expect(res.body.keysetsV3).toEqual({ mints: 1, checkedMints: 2 })
    const sql = String(query.mock.calls[0]?.[0])
    expect(sql).toContain("k.keyset_id ~ '^02[0-9a-f]{64}$'")
    expect(sql).toContain("k.last_seen_at >= m.keysets_checked_at - INTERVAL '10 minutes'")
  })

  it('concentration: hosting networks and shared Lightning nodes of the online mints', async () => {
    const node = '02' + 'ab'.repeat(32)
    query
      .mockResolvedValueOnce({
        rows: [
          mintRow({ url: 'https://a.example', name: 'A', net_asn: 13335, net_org: 'Cloudflare, Inc.', net_country: 'US', ln_payee: node, ln_hint_nodes: [], ln_checked_at: new Date().toISOString() }),
          mintRow({ url: 'https://b.example', name: 'B', net_asn: 13335, net_org: 'Cloudflare, Inc.', net_country: 'US', ln_payee: node, ln_hint_nodes: null, ln_checked_at: new Date().toISOString() }),
          mintRow({ url: 'https://c.example', name: 'C', net_asn: 24940, net_org: 'Hetzner', net_country: 'DE' }),
          mintRow({ url: 'https://d.example', name: 'D', online: false, net_asn: 24940, ln_payee: node, ln_checked_at: new Date().toISOString() }),
        ],
      })
      .mockResolvedValueOnce({ rows: [{ avg_latency: 100 }] })
    const res = await request(app).get('/api/stats')
    expect(res.status).toBe(200)
    expect(res.body.concentration.hostedMints).toBe(3)
    expect(res.body.concentration.topHosts[0]).toEqual({
      asn: 13335, org: 'Cloudflare, Inc.', country: 'US', mints: 2, percent: 67,
      mintList: [{ url: 'https://a.example', name: 'A' }, { url: 'https://b.example', name: 'B' }],
    })
    expect(res.body.concentration.liveMints).toBe(3)
    expect(res.body.concentration.sharedNodes).toEqual([{ node, via: 'payee', mints: [{ url: 'https://a.example', name: 'A' }, { url: 'https://b.example', name: 'B' }], info: null }])
    expect(String(query.mock.calls[0]?.[0])).toContain('m.ln_payee, m.ln_hint_nodes, m.ln_checked_at')
    expect(String(query.mock.calls[0]?.[0])).toContain('LEFT JOIN ln_nodes lnn ON lnn.pubkey = COALESCE(m.ln_hint_nodes[1], m.ln_payee)')
  })

  it('concentration: a shared node carries its public-graph name, channels and capacity (capacity_sat comes as a string)', async () => {
    const node = '03' + 'cd'.repeat(32)
    const ln = { ln_payee: node, ln_hint_nodes: [], ln_checked_at: new Date().toISOString(), ln_in_graph: true, ln_alias: 'minibits.cash', ln_capacity_sat: '297713563', ln_channels: 28 }
    query
      .mockResolvedValueOnce({ rows: [mintRow({ url: 'https://a.example', name: 'A', ...ln }), mintRow({ url: 'https://b.example', name: 'B', ...ln })] })
      .mockResolvedValueOnce({ rows: [{ avg_latency: 100 }] })
    const res = await request(app).get('/api/stats')
    expect(res.status).toBe(200)
    expect(res.body.concentration.sharedNodes[0].info).toEqual({ inGraph: true, alias: 'minibits.cash', capacitySat: 297713563, channels: 28, asNumber: null, asOrg: null, country: null })
  })

  // ST3 (report 1216c, 2026-12-16): "Lightning node hosting" counts mints by the network of their public node.
  it('concentration: Lightning node hosting by mints, AS number from a BIGINT string; a node without a network is Tor only', async () => {
    const at = new Date().toISOString()
    const n = (c: string) => '03' + c.repeat(32)
    const row = (url: string, node: string, as: string | null, inGraph = true) => mintRow({ url, name: url.slice(8, 9).toUpperCase(), ln_payee: node, ln_hint_nodes: [], ln_checked_at: at,
      ln_in_graph: inGraph, ln_alias: null, ln_capacity_sat: null, ln_channels: null, ln_as_number: as, ln_as_org: as === '24940' ? 'Hetzner Online GmbH' : as ? 'OVH SAS' : null, ln_country: as === '24940' ? 'DE' : as ? 'FR' : null })
    query
      .mockResolvedValueOnce({ rows: [row('https://a.example', n('a1'), '24940'), row('https://b.example', n('b1'), '24940'), row('https://c.example', n('c1'), '16276'),
        row('https://d.example', n('d1'), null), row('https://e.example', n('e1'), null, false),
        // a row from before the hosting fields (not looked up with them yet) is not "Tor only"
        { ...row('https://f.example', n('f1'), null), ln_as_checked: false }] })
      .mockResolvedValueOnce({ rows: [{ avg_latency: 100 }] })
    const res = await request(app).get('/api/stats')
    expect(res.status).toBe(200)
    expect(res.body.concentration.lnHosts).toEqual({
      mints: 3,
      top: [
        { asn: 24940, org: 'Hetzner Online GmbH', country: 'DE', mints: 2, percent: 67, mintList: [{ url: 'https://a.example', name: 'A' }, { url: 'https://b.example', name: 'B' }] },
        { asn: 16276, org: 'OVH SAS', country: 'FR', mints: 1, percent: 33, mintList: [{ url: 'https://c.example', name: 'C' }] },
      ],
      other: { mints: 0, networks: 0, hosts: [] },
      torOnly: 1,
      torOnlyList: [{ url: 'https://d.example', name: 'D' }],
    })
    expect(String(query.mock.calls[0]?.[0])).toContain('lnn.as_number AS ln_as_number')
  })
})
