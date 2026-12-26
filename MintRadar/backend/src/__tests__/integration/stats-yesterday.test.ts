import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'

// GET /api/stats/yesterday. The route was deleted by accident on 2026-12-20 and nobody noticed: the e2e tests answer the
// request themselves. This test asks the real app, so a missing route fails here.
vi.mock('../../db.js', () => ({ pool: { query: vi.fn() }, initDb: vi.fn() }))

let app: Express
let query: ReturnType<typeof vi.fn>

beforeEach(async () => {
  vi.resetModules()
  const db = await import('../../db.js')
  query = db.pool.query as unknown as ReturnType<typeof vi.fn>
  query.mockReset()
  ;({ app } = await import('../../index.js'))
})

describe('GET /api/stats/yesterday', () => {
  it('returns the stored row of the previous UTC day', async () => {
    query.mockResolvedValueOnce({ rows: [{ day: '2026-12-21', tracked: 59, online: 46, avg_uptime_24h: 97.8, failed_check: 6, latency_ms: 517 }] })
    const res = await request(app).get('/api/stats/yesterday')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ day: '2026-12-21', tracked: 59, online: 46, avgUptime24h: 97.8, failedCheck: 6, latencyMs: 517 })
  })
  it('{day: null} until a full day is recorded', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    const res = await request(app).get('/api/stats/yesterday')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ day: null })
  })
  it('500 without details when the database fails', async () => {
    query.mockRejectedValueOnce(new Error('boom'))
    const res = await request(app).get('/api/stats/yesterday')
    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Internal server error' })
  })
})
