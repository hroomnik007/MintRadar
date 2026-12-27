import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'

// POST /api/lightning/nodes (lnNodeLookup.ts): the recipient's node for the Stuck payment check.

vi.mock('../../db.js', () => ({ pool: { query: vi.fn() }, initDb: vi.fn() }))
vi.mock('../../ssrf.js', async importOriginal => ({ ...(await importOriginal<typeof import('../../ssrf.js')>()), safeFetch: vi.fn(), readJsonLimited: async (r: { json: () => Promise<unknown> }) => r.json() }))

const K = (c: string) => '02' + c.repeat(64)
let app: Express
let query: ReturnType<typeof vi.fn>
let safeFetch: ReturnType<typeof vi.fn>
const answer = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body, body: null })

beforeEach(async () => {
  vi.resetModules()
  ;({ app } = await import('../../index.js'))
  query = (await import('../../db.js')).pool.query as unknown as ReturnType<typeof vi.fn>
  safeFetch = (await import('../../ssrf.js')).safeFetch as unknown as ReturnType<typeof vi.fn>
  query.mockReset().mockResolvedValue({ rows: [] })
  safeFetch.mockReset()
})
const post = (body: unknown, ip = '198.51.100.60') => request(app).post('/api/lightning/nodes').set('X-Forwarded-For', ip).send(body as object)

describe('POST /api/lightning/nodes', () => {
  it('looks a node up once, says when it is not in the graph, and stores nothing', async () => {
    safeFetch.mockImplementation(async (url: string) => (url.endsWith(K('a')) ? answer(200, { public_key: K('a'), alias: 'cafe', capacity: '15000', active_channel_count: 1 }) : answer(404, null)))
    const res = await post({ keys: [K('a'), K('b')] })
    expect(res.status).toBe(200)
    expect(res.headers['cache-control']).toBe('no-store')
    expect(res.body.nodes).toEqual({
      [K('a')]: { inGraph: true, alias: 'cafe', channels: 1, capacitySat: 15000 },
      [K('b')]: { inGraph: false, alias: null, channels: null, capacitySat: null },
    })
    await post({ keys: [K('a')] })
    expect(safeFetch).toHaveBeenCalledTimes(2)
    for (const [sql] of query.mock.calls) expect(sql).not.toMatch(/INSERT|UPDATE/)
  })
  it('takes a node of a tracked mint from the database', async () => {
    query.mockResolvedValue({ rows: [{ in_graph: true, alias: 'minibits.cash', channels: 27, capacity_sat: '287713563' }] })
    expect((await post({ keys: [K('c')] })).body.nodes[K('c')]).toEqual({ inGraph: true, alias: 'minibits.cash', channels: 27, capacitySat: 287713563 })
    expect(safeFetch).not.toHaveBeenCalled()
  })
  it('a failed lookup is null, never "not in the graph"', async () => {
    for (const [c, r] of [['d', null], ['e', answer(500, null)], ['f', answer(200, { public_key: K('0') })]] as const) {
      safeFetch.mockResolvedValue(r)
      expect((await post({ keys: [K(c)] })).body.nodes[K(c)]).toBeNull()
    }
  })
  it('refuses anything but one to three node keys, without a request', async () => {
    for (const b of [{}, { keys: [] }, { keys: ['x'] }, { keys: K('a') }, { keys: [K('a')], invoice: 'lnbc1' }, { keys: ['a', 'b', 'c', 'd'].map(K) }, { keys: ['../../x'] }]) {
      expect((await post(b)).status).toBe(400)
    }
    expect(safeFetch).not.toHaveBeenCalled()
  })
  it('limits one address to 10 a minute, and mempool.space to 30 a minute from everyone', async () => {
    safeFetch.mockResolvedValue(answer(404, null))
    for (let i = 0; i < 10; i++) expect((await post({ keys: [K('a')] }, '198.51.100.61')).status).toBe(200)
    const over = await post({ keys: [K('a')] }, '198.51.100.61')
    expect(over.status).toBe(429)
    expect(over.headers['retry-after']).toBeDefined()
    safeFetch.mockClear()
    const { lookupNodes, _resetNodeLookup } = await import('../../lnNodeLookup.js')
    _resetNodeLookup()
    for (let i = 0; i < 35; i++) await lookupNodes(['03' + i.toString(16).padStart(64, '0')])
    expect(safeFetch).toHaveBeenCalledTimes(30)
  })
})
