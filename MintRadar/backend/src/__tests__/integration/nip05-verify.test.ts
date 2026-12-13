import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'

// GET /api/nip05/verify looks up only claims the site shows (2026-12-13 review, L2): a stored reviewer whose stored
// profile names exactly this name@domain. Anything else is { verified: false } with no outbound request, and the
// route has its own budget of 30 a minute per address.

const { queryMock, verifyMock } = vi.hoisted(() => ({ queryMock: vi.fn(), verifyMock: vi.fn() }))

vi.mock('../../db.js', () => ({ pool: { query: queryMock }, initDb: vi.fn() }))
vi.mock('../../nip05Verify.js', async importOriginal => ({
  ...(await importOriginal<typeof import('../../nip05Verify.js')>()),
  verifyNip05: verifyMock,
}))

const PUBKEY = 'a'.repeat(64)
let app: Express

beforeEach(async () => {
  vi.resetModules()
  queryMock.mockReset()
  verifyMock.mockReset()
  ;({ app } = await import('../../index.js'))
})

const ask = (q: Record<string, string>, ip = '198.51.100.20') =>
  request(app).get('/api/nip05/verify').query(q).set('X-Forwarded-For', ip)

describe('GET /api/nip05/verify', () => {
  it('a claim that is not a shown reviewer profile is false without any lookup', async () => {
    queryMock.mockResolvedValue({ rows: [] })
    const res = await ask({ domain: 'attacker.example', name: 'x', pubkey: PUBKEY })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ verified: false })
    expect(verifyMock).not.toHaveBeenCalled()
    expect(queryMock).toHaveBeenCalledTimes(1)
    expect(queryMock.mock.calls[0]![1]).toEqual([PUBKEY, ['x@attacker.example']])
  })

  it('a shown reviewer claim is looked up', async () => {
    queryMock.mockResolvedValue({ rows: [{ '?column?': 1 }] })
    verifyMock.mockResolvedValue(true)
    const res = await ask({ domain: 'Example.com', name: 'Al', pubkey: PUBKEY })
    expect(res.body).toEqual({ verified: true })
    expect(verifyMock).toHaveBeenCalledWith('Example.com', 'Al', PUBKEY)
    expect(queryMock.mock.calls[0]![1]).toEqual([PUBKEY, ['al@example.com']])
  })

  it('the root identifier also matches a bare stored domain', async () => {
    queryMock.mockResolvedValue({ rows: [] })
    await ask({ domain: 'example.com', name: '_', pubkey: PUBKEY })
    expect(queryMock.mock.calls[0]![1]).toEqual([PUBKEY, ['_@example.com', 'example.com']])
  })

  it('malformed input never reaches the database', async () => {
    const res = await ask({ domain: 'not a domain', name: 'x', pubkey: PUBKEY })
    expect(res.body).toEqual({ verified: false })
    expect(queryMock).not.toHaveBeenCalled()
  })

  it('has its own budget of 30 a minute per address', async () => {
    queryMock.mockResolvedValue({ rows: [] })
    const ip = '198.51.100.21'
    for (let i = 0; i < 30; i++) expect((await ask({ domain: 'example.com', name: `n${i}`, pubkey: PUBKEY }, ip)).status).toBe(200)
    const res = await ask({ domain: 'example.com', name: 'n30', pubkey: PUBKEY }, ip)
    expect(res.status).toBe(429)
    expect(res.headers['retry-after']).toBeDefined()
  })
})
