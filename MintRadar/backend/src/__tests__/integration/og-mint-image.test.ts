import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { renderOgSvg, drawableName, dayColor } from '../../ogImage.js'

// GET /api/og/mint-image — per-mint link preview image (review 2026-12-15 N6).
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

const days = (n: number, pct: number | null) => Array.from({ length: n }, () => pct)

describe('renderOgSvg', () => {
  it('a mint name is text: escaped, never markup', () => {
    const svg = renderOgSvg({ name: '<script>x</script> & "q"', host: 'a.example', score: 90, status: 'online', days: days(30, 100) })
    expect(svg).toContain('&lt;script&gt;x&lt;/script&gt; &amp; &quot;q&quot;')
    expect(svg).not.toContain('<script')
    expect(svg).not.toMatch(/href|<image|url\(/)
  })
  it('names the font cannot draw fall back to the host; long names are cut', () => {
    expect(drawableName('🥜', 'nuts.example')).toBe('nuts.example')
    expect(drawableName('Café 🥜 Mint', 'x')).toBe('Café Mint')
    expect(drawableName('x'.repeat(40), 'h')).toBe(`${'x'.repeat(31)}…`)
  })
  it('bands and bar colours follow the site rules', () => {
    expect(renderOgSvg({ name: 'A', host: 'a.example', score: 80, status: 'online', days: days(30, null) })).toContain('>High</text>')
    expect(renderOgSvg({ name: 'A', host: 'a.example', score: 79, status: 'online', days: days(30, null) })).toContain('>Moderate</text>')
    expect(renderOgSvg({ name: 'A', host: 'a.example', score: null, status: 'offline', days: days(30, null) })).toContain('>Score pending</text>')
    expect([dayColor(99), dayColor(90), dayColor(89.9), dayColor(null)]).toEqual(['#45ad8c', '#d3a446', '#db6a5d', '#25332c'])
  })
})

describe('GET /api/og/mint-image', () => {
  const mintRow = { rows: [{ name: 'Alpha', last_reliability_score: 92, latest_online: true }] }
  const today = new Date().toISOString().slice(0, 10)

  it('a tracked mint: a 1200 x 630 PNG, cached an hour, rendered once per hour', async () => {
    query.mockResolvedValueOnce(mintRow).mockResolvedValueOnce({ rows: [{ day: today, total: 288, ok: 287 }] })
    const res = await request(app).get('/api/og/mint-image').query({ url: 'https://alpha.example/' })
    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('image/png')
    expect(res.headers['cache-control']).toBe('public, max-age=3600')
    const png = res.body as Buffer
    expect(png.subarray(1, 4).toString()).toBe('PNG')
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
    expect(query.mock.calls[0][1]).toEqual(['https://alpha.example'])
    await request(app).get('/api/og/mint-image').query({ url: 'https://alpha.example' })
    expect(query).toHaveBeenCalledTimes(2)
  })
  it('anything else is a redirect to the site-wide image', async () => {
    query.mockResolvedValueOnce({ rows: [] })
    const unknown = await request(app).get('/api/og/mint-image').query({ url: 'https://nope.example' })
    expect(unknown.status).toBe(302)
    expect(unknown.headers['location']).toBe('https://mintradar.org/og-image-mintradar.png')
    const missing = await request(app).get('/api/og/mint-image')
    expect(missing.status).toBe(302)
    query.mockRejectedValueOnce(new Error('db'))
    const failed = await request(app).get('/api/og/mint-image').query({ url: 'https://broken.example' })
    expect(failed.status).toBe(302)
    expect(failed.headers['cache-control']).toBe('no-store')
  })
})
