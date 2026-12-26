import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { METHODOLOGY_VERSION } from '../../shared/methodology.js'

// MCP server (mcp.ts, POST /api/mcp): JSON-RPC over the real middleware stack, the six tools on the known-mints
// snapshot, the transport rules (POST only, one message, notifications 202, JSON errors) and the limits.

vi.mock('../../db.js', () => ({
  pool: { query: vi.fn() },
  initDb: vi.fn(),
}))
vi.mock('../../versionCatalog.js', () => ({
  getLatestVersionsMap: vi.fn().mockResolvedValue({ nutshell: { major: 0, minor: 21 }, cdk: { major: 0, minor: 18 } }),
}))

let app: Express
let resetMcpLimits: () => void

const DAY = 86_400_000
const ago = (days: number): string => new Date(Date.now() - days * DAY).toISOString()

function row(url: string, o: Record<string, unknown> = {}) {
  return {
    url, name: 'Mint ' + url.slice(8, 9).toUpperCase(), icon_url: null, version: 'Nutshell/0.21.0', nut_count: 12,
    nuts_limits: { '4': {}, '5': {}, '7': {} }, units: ['sat'], mint_methods: null, melt_methods: null,
    audit_cz_total: 104, audit_cz_blamed: 0, audit_cz_fetched_at: new Date(ago(0.1)), discovered_at: ago(200),
    last_reliability_score: 90, review_count: 0, review_avg_rating: null, review_rated_count: 0, review_operator_count: 0,
    total: 288, online_count: 288, total_7d: 2016, online_count_7d: 2016, total_30d: 8640, online_count_30d: 8640,
    latest_online: true, latest_latency_ms: 120, latest_checked_at: ago(0.001), last_online_at: ago(0.001),
    ...o,
  }
}

const ROWS = [
  row('https://a.example.com', { last_reliability_score: 95 }),
  row('https://b.example.com', { last_reliability_score: 90, name: 'Bravo', audit_cz_blamed: 3 }),
  row('https://c.example.com', { last_reliability_score: 80, units: ['sat', 'usd'], nuts_limits: { '4': {}, '5': {}, '7': {}, '12': {} } }),
  row('https://new.example.com', { last_reliability_score: 70, discovered_at: ago(5) }),
  row('https://offline.example.com', { last_reliability_score: 60, latest_online: false, online_count: 280, last_online_at: ago(0.2) }),
  row('https://testnut.cashu.space', { last_reliability_score: 99 }),
]

beforeEach(async () => {
  vi.resetModules()
  delete process.env['MCP_ENABLED']
  const db = await import('../../db.js')
  const query = db.pool.query as unknown as ReturnType<typeof vi.fn>
  query.mockReset()
  query.mockResolvedValue({ rows: ROWS })
  ;({ app } = await import('../../index.js'))
  ;({ resetMcpLimits } = await import('../../mcp.js'))
  resetMcpLimits()
})
afterEach(() => { delete process.env['MCP_ENABLED'] })

let nextId = 1
const rpc = (method: string, params?: object) =>
  request(app).post('/api/mcp').set('Content-Type', 'application/json').send({ jsonrpc: '2.0', id: nextId++, method, ...(params ? { params } : {}) })
const call = async (name: string, args?: object) => {
  const res = await rpc('tools/call', { name, ...(args ? { arguments: args } : {}) })
  expect(res.status).toBe(200)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tool results are free-form JSON
  return res.body.result as { content: Array<{ type: string; text: string }>; structuredContent?: Record<string, any>; isError?: boolean }
}

describe('protocol', () => {
  it('initialize negotiates the version and names the server', async () => {
    const res = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } })
    expect(res.status).toBe(200)
    expect(res.headers['cache-control']).toBe('no-store')
    expect(res.body.result.protocolVersion).toBe('2025-06-18')
    expect(res.body.result.serverInfo.name).toBe('mintradar')
    expect(res.body.result.capabilities).toEqual({ tools: { listChanged: false } })
    expect((await rpc('initialize', { protocolVersion: '1999-01-01' })).body.result.protocolVersion).toBe('2025-11-25')
  })

  it('tools/list has the six read-only tools', async () => {
    const tools = (await rpc('tools/list')).body.result.tools as Array<{ name: string; annotations: { readOnlyHint: boolean } }>
    expect(tools.map(t => t.name)).toEqual(['recommend_mints', 'search_mints', 'get_mint', 'compare_mints', 'network_overview', 'explain_score'])
    expect(tools.every(t => t.annotations.readOnlyHint)).toBe(true)
  })

  it('notification 202, unknown method -32601, unknown tool -32602, batch and bad messages -32600', async () => {
    const n = await request(app).post('/api/mcp').set('Content-Type', 'application/json').send({ jsonrpc: '2.0', method: 'notifications/initialized' })
    expect(n.status).toBe(202)
    expect(n.text).toBe('')
    expect((await rpc('resources/list')).body.error.code).toBe(-32601)
    expect((await rpc('tools/call', { name: 'nope' })).body.error.code).toBe(-32602)
    const batch = await request(app).post('/api/mcp').set('Content-Type', 'application/json').send([{ jsonrpc: '2.0', id: 1, method: 'ping' }])
    expect(batch.body.error.code).toBe(-32600)
    const bad = await request(app).post('/api/mcp').set('Content-Type', 'application/json').send({ id: 1, method: 'ping' })
    expect(bad.body.error.code).toBe(-32600)
    expect((await rpc('ping')).body.result).toEqual({})
  })

  it('GET and DELETE are 405, a bad body a JSON parse error, another content type 415, an unknown protocol header 400', async () => {
    const g = await request(app).get('/api/mcp')
    expect(g.status).toBe(405)
    expect(g.headers['allow']).toBe('POST')
    expect((await request(app).delete('/api/mcp')).status).toBe(405)
    const p = await request(app).post('/api/mcp').set('Content-Type', 'application/json').send('{not json')
    expect(p.status).toBe(400)
    expect(p.body.error.code).toBe(-32700)
    expect((await request(app).post('/api/mcp').set('Content-Type', 'text/plain').send('x')).status).toBe(415)
    const v = await request(app).post('/api/mcp').set('Content-Type', 'application/json').set('MCP-Protocol-Version', '2020-01-01').send({ jsonrpc: '2.0', id: 1, method: 'ping' })
    expect(v.status).toBe(400)
  })

  it('the /api/v1 alias answers too', async () => {
    const res = await request(app).post('/api/v1/mcp').set('Content-Type', 'application/json').send({ jsonrpc: '2.0', id: 1, method: 'ping' })
    expect(res.status).toBe(200)
  })

  it('60 calls a minute per address, then 429 with Retry-After', async () => {
    for (let i = 0; i < 60; i++) expect((await rpc('ping')).status).toBe(200)
    const res = await rpc('ping')
    expect(res.status).toBe(429)
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0)
    expect(res.body.error.code).toBe(-32000)
  })

  it('one client over its limit does not use up the budget of the others (audit run-6)', async () => {
    const ping = (ip: string) => request(app).post('/api/mcp').set('X-Forwarded-For', ip).send({ jsonrpc: '2.0', id: 1, method: 'ping' })
    for (let i = 0; i < 1250; i++) await ping('203.0.113.7')
    expect((await ping('203.0.113.7')).status).toBe(429)
    expect((await ping('203.0.113.8')).status).toBe(200)
  }, 30_000)

  it('the /64 networks of one IPv6 /48 share a limit of 300', async () => {
    const ping = (n: number) => request(app).post('/api/mcp').set('X-Forwarded-For', `2001:db8:1:${n.toString(16)}::1`).send({ jsonrpc: '2.0', id: 1, method: 'ping' })
    for (let i = 0; i < 300; i++) expect((await ping(i)).status).toBe(200)
    expect((await ping(301)).status).toBe(429)
  }, 30_000)

  it('MCP_ENABLED=off answers 404', async () => {
    process.env['MCP_ENABLED'] = 'off'
    expect((await rpc('ping')).status).toBe(404)
  })
})

describe('tools', () => {
  it('recommend_mints: every check passed; one check short with the reason; test mints never', async () => {
    const r = await call('recommend_mints')
    const s = r.structuredContent!
    expect(s['note']).toMatch(/not a recommendation to deposit funds/)
    expect(s['recommended'].map((m: { url: string }) => m.url)).toEqual(['https://a.example.com', 'https://c.example.com'])
    const almost = s['almost'] as Array<{ url: string; missingCheck: string; why: string }>
    expect(almost.map(a => [a.url, a.missingCheck])).toEqual([['https://b.example.com', 'noBlamed'], ['https://new.example.com', 'age']])
    expect(almost[0]!.why).toBe("3 of 104 test swaps failed on the mint's side in 7 days (cashu.info and IMF)")
    expect(JSON.parse(r.content[0]!.text)).toEqual(s)
    expect((await call('recommend_mints', { unit: 'usd' })).structuredContent!['recommended'].map((m: { url: string }) => m.url)).toEqual(['https://c.example.com'])
  })

  it('search_mints filters by text, NUTs and offline', async () => {
    const byName = (await call('search_mints', { query: 'bravo' })).structuredContent!
    expect(byName['mints'].map((m: { url: string }) => m.url)).toEqual(['https://b.example.com'])
    const nut12 = (await call('search_mints', { nuts: ['12'] })).structuredContent!
    expect(nut12['mints'].map((m: { url: string }) => m.url)).toEqual(['https://c.example.com'])
    const online = (await call('search_mints', {})).structuredContent!['mints'].map((m: { url: string }) => m.url)
    expect(online).not.toContain('https://offline.example.com')
    const all = (await call('search_mints', { includeOffline: true })).structuredContent!['mints'].map((m: { url: string }) => m.url)
    expect(all).toContain('https://offline.example.com')
    const bad = await call('search_mints', { limit: 500 })
    expect(bad.isError).toBe(true)
    expect((await call('search_mints', { foo: 1 })).isError).toBe(true)
  })

  it('get_mint by bare host; an unknown mint is a tool error', async () => {
    const m = (await call('get_mint', { url: 'a.example.com' })).structuredContent!['mint']
    expect(m).toMatchObject({ url: 'https://a.example.com', score: 95, status: 'online', page: 'https://mintradar.org/mint/https%3A%2F%2Fa.example.com' })
    expect(m).toHaveProperty('scoreBreakdown')
    expect(m).not.toHaveProperty('ipAddress')
    const unknown = await call('get_mint', { url: 'https://nope.example.com' })
    expect(unknown.isError).toBe(true)
    expect((await call('get_mint', {})).isError).toBe(true)
  })

  it('compare_mints: 2 to 4 tracked mints', async () => {
    const s = (await call('compare_mints', { urls: ['https://a.example.com', 'c.example.com'] })).structuredContent!
    expect(s['mints'].map((m: { url: string }) => m.url)).toEqual(['https://a.example.com', 'https://c.example.com'])
    expect((await call('compare_mints', { urls: ['https://a.example.com'] })).isError).toBe(true)
    expect((await call('compare_mints', { urls: ['https://a.example.com', 'https://x.example.com'] })).isError).toBe(true)
  })

  it('network_overview: counts and concentration from the stats snapshot', async () => {
    const s = (await call('network_overview')).structuredContent!
    expect(s['totalMints']).toBe(ROWS.length)
    // The mock answers every query with the known-mints rows, so the stats query sees no `online` column: only the
    // shape is checked here (stats.test.ts covers the numbers).
    expect(Object.keys(s)).toEqual(expect.arrayContaining(['onlineMints', 'offlineMints', 'nutAdoption', 'keysetsV3', 'topByReliabilityScore']))
    expect(s).toHaveProperty('concentration')
    expect(s['page']).toBe('https://mintradar.org/stats')
  })

  it('explain_score: the formula, and a mint\'s breakdown when asked', async () => {
    const s = (await call('explain_score')).structuredContent!
    expect(s['methodology']).toBe(METHODOLOGY_VERSION)
    expect((s['components'] as Array<{ max: number }>).reduce((a, c) => a + c.max, 0)).toBe(100)
    expect(s['mint']).toBeNull()
    const withMint = (await call('explain_score', { url: 'https://a.example.com' })).structuredContent!
    expect(withMint['mint']).toMatchObject({ url: 'https://a.example.com', score: 95 })
  })
})
