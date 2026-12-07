import { describe, it, expect, vi } from 'vitest'

// Real Postgres, only when MR_PG_TEST_URL is set (CI has no database); see dbKeysets.pg.test.ts for a throwaway container.
// /api/stats keysetsV3 runs its per-mint subquery against the real schema: an active v3 keyset (02 + 64 hex) in the latest
// keysets check counts, a classic keyset or a v3 keyset outside that window does not, an unchecked mint is not in checkedMints.
const url = process.env['MR_PG_TEST_URL']

describe.skipIf(!url)('/api/stats keysetsV3 against a real Postgres', () => {
  it('counts online mints with an active v3 keyset in their latest check', async () => {
    process.env['DATABASE_URL'] = url
    vi.resetModules()
    const { initDb, pool } = await import('../db.js')
    const { computeStats } = await import('../routes/stats.js')
    const mints = ['https://pg-v3.example', 'https://pg-classic.example', 'https://pg-v3-old.example', 'https://pg-unchecked.example']
    const v3 = (c: string) => '02' + c.repeat(64)
    try {
      await initDb()
      await pool.query('DELETE FROM mints WHERE url = ANY($1)', [mints])
      const before = (await computeStats() as { keysetsV3: { mints: number; checkedMints: number } }).keysetsV3
      for (const m of mints) {
        await pool.query('INSERT INTO mints (url, keysets_checked_at) VALUES ($1, $2)', [m, m.includes('unchecked') ? null : new Date()])
        await pool.query('INSERT INTO mint_history (url, online, latency_ms, checked_at) VALUES ($1, true, 50, NOW())', [m])
      }
      const ks = (m: string, id: string, active: boolean, seenAgo: string) => pool.query(
        `INSERT INTO mint_keysets (url, keyset_id, unit, active, id_version, first_seen_at, last_seen_at) VALUES ($1, $2, 'sat', $3, $5, NOW() - $4::interval, NOW() - $4::interval)`,
        [m, id, active, seenAgo, id.startsWith('02') ? 'unknown' : 'v1'])
      await ks(mints[0]!, v3('a'), true, '0 minutes')
      await ks(mints[0]!, '00ad268c4d1f5826', true, '0 minutes')
      await ks(mints[1]!, '00ad268c4d1f5827', true, '0 minutes')
      await ks(mints[1]!, v3('b'), false, '0 minutes') // inactive v3: not counted
      await ks(mints[2]!, v3('c'), true, '2 hours') // not in the latest check: not counted
      await ks(mints[3]!, v3('d'), true, '0 minutes') // never checked: in neither number
      const after = (await computeStats() as { keysetsV3: { mints: number; checkedMints: number } }).keysetsV3
      expect(after.mints - before.mints).toBe(1)
      expect(after.checkedMints - before.checkedMints).toBe(3)
      await pool.query('DELETE FROM mints WHERE url = ANY($1)', [mints])
    } finally {
      await pool.end()
    }
  })
})
