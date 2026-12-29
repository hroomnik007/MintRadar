import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { badgeValue, renderBadgeSvg } from '../../badge.js'

// GET /api/badge — the Reliability Score badge for operators' websites (review 2026-12-15 N2).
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

const get = (url?: string) => request(app).get('/api/badge').query(url === undefined ? {} : { url }).buffer(true).parse((res, cb) => { let d = ''; res.on('data', (c: Buffer) => { d += c.toString() }); res.on('end', () => cb(null, d)) })

describe('badgeValue / renderBadgeSvg', () => {
  it('uses the site bands: High from 80, Moderate from 40', () => {
    expect(badgeValue({ kind: 'score', score: 80 }).text).toBe('80 High')
    expect(badgeValue({ kind: 'score', score: 79 }).text).toBe('79 Moderate')
    expect(badgeValue({ kind: 'score', score: 40 }).text).toBe('40 Moderate')
    expect(badgeValue({ kind: 'score', score: 39.6 }).text).toBe('40 Moderate')
    expect(badgeValue({ kind: 'score', score: 12 }).text).toBe('12 Low')
    expect(badgeValue({ kind: 'score', score: 140 }).text).toBe('100 High')
  })
  it('is a self-contained SVG: no script, no link, no external reference, an accessible name', () => {
    for (const s of [{ kind: 'score', score: 92 }, { kind: 'pending' }, { kind: 'offline' }, { kind: 'untracked' }] as const) {
      const svg = renderBadgeSvg(s)
      expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
      expect(svg).not.toMatch(/<script|href|url\(|on[a-z]+=/i)
      expect(svg).toContain(`aria-label="${badgeValue(s).title}"`)
      expect(svg).not.toMatch(/\sid=/) // the logo's shapes carry no id, which could collide when a page inlines the SVG
      expect(svg).toContain('#5cc9a3') // the site's logo, not a plain dot (owner, 2026-12-29)
    }
  })
})

describe('GET /api/badge', () => {
  it('a tracked mint: score and band, SVG type, own CSP, cached 10 minutes', async () => {
    query.mockResolvedValueOnce({ rows: [{ last_reliability_score: 92, latest_online: true }] })
    const res = await get('https://mint.example.com/')
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('image/svg+xml; charset=utf-8')
    expect(res.headers['content-security-policy']).toBe("default-src 'none'; style-src 'unsafe-inline'")
    expect(res.headers['cache-control']).toBe('public, max-age=600')
    expect(res.body).toContain('>92 High</text>')
    expect(query.mock.calls[0][1]).toEqual(['https://mint.example.com'])
  })
  it('offline on the last check, pending without a score, not tracked when unknown', async () => {
    query.mockResolvedValueOnce({ rows: [{ last_reliability_score: 92, latest_online: false }] })
    expect((await get('https://a.example')).body).toContain('>Offline</text>')
    query.mockResolvedValueOnce({ rows: [{ last_reliability_score: null, latest_online: true }] })
    expect((await get('https://a.example')).body).toContain('>Score pending</text>')
    query.mockResolvedValueOnce({ rows: [] })
    expect((await get('https://a.example')).body).toContain('>Not tracked</text>')
  })
  it('no address, a too long one or a failed read: still an image, the request is never echoed', async () => {
    const missing = await get()
    expect(missing.status).toBe(200)
    expect(missing.body).toContain('>Not tracked</text>')
    expect(query).not.toHaveBeenCalled()
    query.mockRejectedValueOnce(new Error('db down'))
    const failed = await get('https://x.example/<script>')
    expect(failed.status).toBe(200)
    expect(failed.headers['cache-control']).toBe('no-store')
    expect(failed.body).not.toContain('x.example')
    expect(failed.body).not.toContain('<script')
  })
})
