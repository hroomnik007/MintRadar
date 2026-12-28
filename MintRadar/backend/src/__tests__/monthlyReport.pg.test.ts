import { describe, it, expect, vi } from 'vitest'

// Real Postgres, only when MR_PG_TEST_URL is set (see dbKeysets.pg.test.ts): two months are frozen with the real queries.
// A query that fails here would leave the 1st of the month without a report.
const url = process.env['MR_PG_TEST_URL']

describe.skipIf(!url)('monthly report freeze against a real Postgres', () => {
  it('freezes two months; the second compares the same mints and names the score component that moved', async () => {
    process.env['DATABASE_URL'] = url
    vi.resetModules()
    const { initDb, pool } = await import('../db.js')
    const { freezeMonth, getReadableReport, getReportsCached } = await import('../monthlyReportStore.js')
    const stays = 'https://pg-mr-stays.example.com', dies = 'https://pg-mr-dies.example.com'
    const months = ['2026-11', '2026-12']
    const clean = async () => {
      await pool.query('DELETE FROM mints WHERE url = ANY($1)', [[stays, dies]])
      await pool.query('DELETE FROM monthly_reports WHERE month = ANY($1)', [months])
    }
    try {
      await initDb()
      await clean()
      for (const u of [stays, dies]) await pool.query("INSERT INTO mints (url, discovered_at) VALUES ($1, '2026-06-01')", [u])
      // One probe every 6 hours. `dies` answers half of November and nothing in December.
      await pool.query(
        `INSERT INTO mint_history (url, online, checked_at, reliability_score)
         SELECT $1, true, t, CASE WHEN t < '2026-12-01Z' THEN 90 ELSE 70 END FROM generate_series('2026-11-01Z'::timestamptz, '2026-12-31T18:00Z', '6 hours') t
         UNION ALL SELECT $2, t < '2026-11-16Z', t, 50 FROM generate_series('2026-11-01Z'::timestamptz, '2026-12-31T18:00Z', '6 hours') t`, [stays, dies])
      await pool.query(
        `INSERT INTO mint_score_daily (url, day, score, parts)
         SELECT $1, d::date, 80, jsonb_build_object('uptime', 40, 'audit', CASE WHEN d < '2026-12-01' THEN 25 ELSE 5 END, 'nuts', 15, 'version', 10, 'contact', 5, 'caps', 0)
           FROM generate_series('2026-11-01'::timestamp, '2026-12-31', '1 day') d`, [stays])
      expect(await freezeMonth('2026-11', { now: new Date('2026-12-01T02:05:00Z') })).toMatchObject({ ok: true })
      expect(await freezeMonth('2026-12', { now: new Date('2027-01-01T02:05:00Z') })).toMatchObject({ ok: true })

      const dec = (await getReadableReport('2026-12'))!.report
      const mine = dec.perMint.filter(m => m.url === stays || m.url === dies)
      expect(mine.map(m => [m.url, m.live])).toEqual([[dies, false], [stays, true]])
      expect(mine[1]!.parts).toMatchObject({ uptime: 40, audit: 5 })
      expect(dec.same).toMatchObject({ uptimePct: 100, prevUptimePct: 100 })
      expect(dec.movers!.fell.find(m => m.url === stays)).toMatchObject({ delta: -20, uptimePct: 100, prevUptimePct: 100, reasons: [{ part: 'audit', delta: -20 }] })

      const list = (await getReportsCached()).list
      expect(list.find(r => r.month === '2026-12')!.scoreChange).toBe(-20)
      await clean()
    } finally {
      await pool.end()
    }
  })
})
