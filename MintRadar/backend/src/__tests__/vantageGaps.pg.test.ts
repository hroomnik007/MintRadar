import { describe, it, expect, vi } from 'vitest'

// Real Postgres, only when MR_PG_TEST_URL is set (CI has no database); see dbKeysets.pg.test.ts for a throwaway container.
// Windows in which our probe lost its network (vantageGaps.ts, 2026-12-10): a classified cycle within 7 minutes of the
// newest window's end extends it, a later one starts a new window; the route reads the last 24 hours.
const url = process.env['MR_PG_TEST_URL']

describe.skipIf(!url)('probe vantage gaps against a real Postgres', () => {
  it('joins cycles 5 minutes apart into one window, starts a new one after a quiet hour, lists the last 24 h', async () => {
    process.env['DATABASE_URL'] = url
    vi.resetModules()
    const { initDb, pool } = await import('../db.js')
    const gaps = await import('../vantageGaps.js')
    await initDb()
    await pool.query('DELETE FROM probe_vantage_gaps')
    try {
      const base = Date.now() - 3 * 3600_000
      const t = (min: number) => new Date(base + min * 60_000)
      await gaps.recordVantageGap(t(0))
      await gaps.recordVantageGap(t(5))
      await gaps.recordVantageGap(t(10))
      await gaps.recordVantageGap(t(70))
      // a window from two days ago is not listed; one from 40 days ago is deleted on the next write
      await pool.query('INSERT INTO probe_vantage_gaps (started_at, ended_at) VALUES ($1, $1), ($2, $2)',
        [new Date(Date.now() - 48 * 3600_000), new Date(Date.now() - 40 * 86_400_000)])
      await gaps.recordVantageGap(t(75))
      expect(await gaps.recentVantageGaps()).toEqual([
        { start: t(0).toISOString(), end: t(10).toISOString() },
        { start: t(70).toISOString(), end: t(75).toISOString() },
      ])
      expect(Number((await pool.query('SELECT count(*) FROM probe_vantage_gaps')).rows[0].count)).toBe(3)
    } finally {
      await pool.query('DELETE FROM probe_vantage_gaps')
      await pool.end()
    }
  })
})
