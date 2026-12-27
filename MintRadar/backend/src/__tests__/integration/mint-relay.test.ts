import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'

// /api/mint/relay — the Token Inspector's requests to a TRACKED mint go through the server so the mint never sees the
// visitor's address (2026-12-13 review, U5; backend/src/mintRelay.ts). The token never reaches the server: only the
// public GETs and NUT-07 checkstate with { Ys } pass. db.js and ssrf.js safeFetch are mocked at their boundaries.

vi.mock('../../db.js', () => ({ pool: { query: vi.fn() }, initDb: vi.fn() }))
vi.mock('../../ssrf.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../../ssrf.js')>()
  return {
    ...actual,
    safeFetch: vi.fn(),
    readBodyLimited: async (res: { arrayBuffer: () => Promise<ArrayBuffer> }, max: number) => {
      const body = Buffer.from(await res.arrayBuffer())
      if (body.byteLength > max) throw new actual.ResponseTooLargeError(max)
      return body
    },
  }
})

const MINT = 'https://mint.example.com'
const Y = '02' + 'ab'.repeat(32)
let app: Express
let query: ReturnType<typeof vi.fn>
let safeFetch: ReturnType<typeof vi.fn>

function jsonRes(status: number, value: unknown) {
  const body = Buffer.from(JSON.stringify(value))
  return {
    ok: status >= 200 && status < 300, status,
    headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? 'application/json' : null) },
    arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
  }
}

beforeEach(async () => {
  vi.resetModules()
  ;({ app } = await import('../../index.js'))
  query = (await import('../../db.js')).pool.query as unknown as ReturnType<typeof vi.fn>
  safeFetch = (await import('../../ssrf.js')).safeFetch as unknown as ReturnType<typeof vi.fn>
  query.mockReset()
  safeFetch.mockReset()
  query.mockImplementation(async (_sql: string, params: unknown[]) => ({ rows: params[0] === MINT ? [{ url: MINT }] : [] }))
})

const get = (path: string, mint = MINT, ip = '198.51.100.40') =>
  request(app).get('/api/mint/relay').query({ mint, path }).set('X-Forwarded-For', ip)
const post = (body: unknown, mint = MINT, ip = '198.51.100.41', path = '/v1/checkstate') =>
  request(app).post('/api/mint/relay').query({ mint, path }).set('X-Forwarded-For', ip).send(body as object)

describe('GET /api/mint/relay', () => {
  it('forwards an allowed path of a tracked mint and caches it', async () => {
    safeFetch.mockResolvedValue(jsonRes(200, { name: 'Mint' }))
    const a = await get('/v1/info')
    expect(a.status).toBe(200)
    expect(a.body).toEqual({ name: 'Mint' })
    expect(safeFetch.mock.calls[0]![0]).toBe(`${MINT}/v1/info`)
    expect((await get('/v1/info')).body).toEqual({ name: 'Mint' })
    expect(safeFetch).toHaveBeenCalledTimes(1)
  })

  it('allows /v1/keysets, /v1/keys and /v1/keys/<hex id>', async () => {
    safeFetch.mockResolvedValue(jsonRes(200, {}))
    for (const p of ['/v1/keysets', '/v1/keys', '/v1/keys/009a1f293253e41e']) expect((await get(p)).status, p).toBe(200)
  })

  it('refuses any other path without contacting the mint', async () => {
    for (const p of ['/v1/swap', '/v1/melt/quote/bolt11', '/v1/keys/../info', '/v1/restore', '/', 'https://evil.example/']) {
      expect((await get(p)).status, p).toBe(400)
    }
    expect(safeFetch).not.toHaveBeenCalled()
  })

  it('refuses a mint that is not tracked', async () => {
    const res = await get('/v1/info', 'https://other.example.com')
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'not_tracked' })
    expect(res.headers['x-mintradar-not-tracked']).toBe('1')
    expect(safeFetch).not.toHaveBeenCalled()
  })

  it('a tracked mint cannot pose as untracked: neither its body nor its headers carry the mark', async () => {
    const forged = jsonRes(404, { error: 'not_tracked' })
    safeFetch.mockResolvedValue({ ...forged, headers: { get: (k: string) => (k.toLowerCase() === 'x-mintradar-not-tracked' ? '1' : 'application/json') } })
    const res = await get('/v1/info')
    expect(res.status).toBe(404)
    expect(res.headers['x-mintradar-not-tracked']).toBeUndefined()
  })

  it('an unreachable mint is 502', async () => {
    safeFetch.mockResolvedValue(null)
    expect((await get('/v1/info')).status).toBe(502)
  })
})

describe('GET /api/mint/relay: a hostile mint or visitor (audit run-6)', () => {
  const id = (i: number) => `/v1/keys/00${i.toString(16).padStart(14, '0')}`

  it('keeps an error answer for 30 s instead of asking the mint again', async () => {
    safeFetch.mockResolvedValue(jsonRes(429, { detail: 'slow down' }))
    for (let i = 0; i < 5; i++) expect((await get(id(1))).status).toBe(429)
    expect(safeFetch).toHaveBeenCalledTimes(1)
  })

  it('asks one mint at most 60 times a minute, from all addresses; cached paths still answer', async () => {
    safeFetch.mockResolvedValue(jsonRes(200, {}))
    for (let i = 0; i < 60; i++) expect((await get(id(i), MINT, `203.0.113.${i + 1}`)).status).toBe(200)
    const res = await get(id(60), MINT, '203.0.113.200')
    expect(res.status).toBe(429)
    expect(res.body).toEqual({ error: 'mint_busy' })
    expect(res.headers['retry-after']).toBe('60')
    expect((await get(id(0), MINT, '203.0.113.200')).status).toBe(200)
    expect(safeFetch).toHaveBeenCalledTimes(60)
  })

  it('holds a limited number of bytes and refuses an oversized keyset', async () => {
    const relay = await import('../../mintRelay.js')
    const answer = (bytes: number) => jsonRes(200, 'x'.repeat(bytes))
    safeFetch.mockResolvedValue(answer(relay.RELAY_KEYSET_MAX_BYTES))
    expect(await relay.relayGet(MINT, '/v1/keys/00aabbccddeeff')).toBeNull()
    for (let i = 0; i < 300; i++) {
      safeFetch.mockResolvedValue(answer(relay.RELAY_KEYSET_MAX_BYTES - 10))
      expect(await relay.relayGet(`https://m${i}.example`, '/v1/keys/00aabbccddeeff')).not.toBeNull()
      expect(relay.relayCacheBytes()).toBeLessThanOrEqual(relay.RELAY_CACHE_MAX_BYTES)
    }
    expect(relay.relayCacheBytes()).toBeGreaterThan(relay.RELAY_CACHE_MAX_BYTES / 2)
  })
})

describe('POST /api/mint/relay (checkstate)', () => {
  it('forwards only the validated Ys', async () => {
    safeFetch.mockResolvedValue(jsonRes(200, { states: [{ Y, state: 'UNSPENT' }] }))
    const res = await post({ Ys: [Y] })
    expect(res.status).toBe(200)
    expect(res.body.states[0].state).toBe('UNSPENT')
    expect(safeFetch.mock.calls[0]![0]).toBe(`${MINT}/v1/checkstate`)
    expect(safeFetch.mock.calls[0]![1].jsonBody).toBe(JSON.stringify({ Ys: [Y] }))
  })

  it('refuses proofs, secrets, extra fields and malformed Ys', async () => {
    for (const body of [
      { proofs: [{ secret: 's', C: 'c', amount: 1, id: '00' }] },
      { Ys: [Y], secret: 'x' },
      { Ys: ['not-a-point'] },
      { Ys: [] },
      { Ys: Array(101).fill(Y) },
    ]) expect((await post(body)).status, JSON.stringify(body).slice(0, 40)).toBe(400)
    expect(safeFetch).not.toHaveBeenCalled()
  })

  it('refuses another POST path', async () => {
    expect((await post({ Ys: [Y] }, MINT, '198.51.100.42', '/v1/swap')).status).toBe(400)
  })

  it('passes a mint error through', async () => {
    safeFetch.mockResolvedValue(jsonRes(400, { detail: 'bad', code: 11001 }))
    const res = await post({ Ys: [Y] }, MINT, '198.51.100.43')
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ detail: 'bad', code: 11001 })
  })

  it('limits checkstate to 10 a minute per address', async () => {
    safeFetch.mockResolvedValue(jsonRes(200, { states: [] }))
    for (let i = 0; i < 10; i++) expect((await post({ Ys: [Y] }, MINT, '198.51.100.44')).status).toBe(200)
    const res = await post({ Ys: [Y] }, MINT, '198.51.100.44')
    expect(res.status).toBe(429)
    expect(res.body).toEqual({ error: 'rate_limited' })
  })

  it('limits checkstate to 30 a minute per mint from all addresses', async () => {
    safeFetch.mockResolvedValue(jsonRes(200, { states: [] }))
    for (let i = 0; i < 30; i++) expect((await post({ Ys: [Y] }, MINT, `203.0.113.${i + 1}`)).status).toBe(200)
    const res = await post({ Ys: [Y] }, MINT, '203.0.113.200')
    expect(res.status).toBe(429)
    expect(res.body).toEqual({ error: 'mint_busy' })
  })
})

describe('POST /api/mint/relay (state of a withdrawal, Stuck payment check)', () => {
  const PATH = '/v1/melt/quote/bolt11'
  const ID = '019b5a3e-7c1d-7e42-9a60-3f5b8c21d704'
  const ask = (body: unknown, ip = '198.51.100.60', mint = MINT) => post(body, mint, ip, PATH)

  it('asks the mint with a GET, passes its answer on and does not cache it', async () => {
    safeFetch.mockResolvedValueOnce(jsonRes(200, { quote: ID, state: 'PENDING' })).mockResolvedValueOnce(jsonRes(200, { quote: ID, state: 'PAID' }))
    expect((await ask({ quote: ID })).body.state).toBe('PENDING')
    const second = await ask({ quote: ID })
    expect(second.body.state).toBe('PAID')
    expect(second.headers['cache-control']).toBe('no-store')
    expect(safeFetch.mock.calls[0]![0]).toBe(`${MINT}${PATH}/${ID}`)
    expect(safeFetch.mock.calls[0]![1]).not.toHaveProperty('jsonBody')
  })

  it('refuses anything but one well-formed quote id, without contacting the mint', async () => {
    for (const body of [{ quote: '../../info' }, { quote: 'abc' }, { quote: `${ID}?x=1` }, { quote: ID, token: 'cashuB' }, { quote: 'a'.repeat(129) }, { quote: 5 }, [ID], {}]) {
      expect((await ask(body)).status, JSON.stringify(body)).toBe(400)
    }
    expect(safeFetch).not.toHaveBeenCalled()
  })

  it('passes on the error of a mint, 502 for no answer, 404 for an untracked mint', async () => {
    safeFetch.mockResolvedValueOnce(jsonRes(400, { detail: 'quote not found', code: 20000 })).mockResolvedValueOnce(null)
    expect((await ask({ quote: ID })).status).toBe(400)
    expect((await ask({ quote: ID })).status).toBe(502)
    const other = await ask({ quote: ID }, '198.51.100.60', 'https://other.example.com')
    expect(other.headers['x-mintradar-not-tracked']).toBe('1')
  })

  const textRes = (status: number, text: string, type: string) => {
    const body = Buffer.from(text)
    return {
      ok: status >= 200 && status < 300, status,
      headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? type : null) },
      arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
    }
  }

  it('a 4xx answer that is not JSON keeps its status, with an empty JSON object instead of the text from the mint', async () => {
    // Live mints, 2026-12-27: Minibits answers an id that is not a UUID with 400 text/plain, Lek Mint (no Lightning) with 404 HTML.
    safeFetch
      .mockResolvedValueOnce(textRes(400, 'Invalid URL: QuoteId must be either a UUID, visit evil.example', 'text/plain; charset=utf-8'))
      .mockResolvedValueOnce(textRes(404, '<!DOCTYPE html><html><body>Cannot GET, visit evil.example</body></html>', 'text/html; charset=utf-8'))
      .mockResolvedValueOnce(textRes(400, 'x'.repeat(70 * 1024), 'text/plain'))
    for (const status of [400, 404, 400]) {
      const res = await ask({ quote: ID })
      expect(res.status).toBe(status)
      expect(res.body).toEqual({})
      expect(res.text).not.toContain('evil.example')
      expect(res.headers['content-type']).toMatch(/^application\/json/)
      expect(res.headers['cache-control']).toBe('no-store')
    }
  })

  it('a 5xx or 2xx answer that is not JSON, and no answer, stay 502', async () => {
    safeFetch
      .mockResolvedValueOnce(textRes(500, 'Internal Server Error', 'text/plain'))
      .mockResolvedValueOnce(textRes(503, '<html>down</html>', 'text/html'))
      .mockResolvedValueOnce(textRes(200, '<html>not a mint</html>', 'text/html'))
      .mockResolvedValueOnce(null)
    for (let i = 0; i < 4; i++) {
      const res = await ask({ quote: ID })
      expect(res.status).toBe(502)
      expect(res.body).toEqual({ error: 'mint_unreachable' })
    }
  })

  it('the other relay paths still drop an answer that is not JSON', async () => {
    safeFetch.mockResolvedValueOnce(textRes(404, 'Cannot GET', 'text/html')).mockResolvedValueOnce(textRes(400, 'no', 'text/plain'))
    expect((await get('/v1/info')).status).toBe(502)
    expect((await post({ Ys: [Y] })).status).toBe(502)
  })

  it('allows 10 a minute per address', async () => {
    safeFetch.mockImplementation(async () => jsonRes(200, { state: 'UNPAID' }))
    for (let i = 0; i < 10; i++) expect((await ask({ quote: ID }, '198.51.100.61')).status).toBe(200)
    expect((await ask({ quote: ID }, '198.51.100.61')).status).toBe(429)
  })
})
