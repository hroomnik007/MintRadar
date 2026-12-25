import { describe, it, expect, vi } from 'vitest'
import request from 'supertest'

// Real Postgres, only when MR_PG_TEST_URL is set (see dbKeysets.pg.test.ts): the sync of audit.imf.gg from their list to
// mints.audit_imf, /api/mints/audit-imf and `auditBoth`, and the wallet API that must not see any of it.
const url = process.env['MR_PG_TEST_URL']
const M = 'https://pg-imf.example.com', O = 'https://pg-imf-other.example.com'

describe.skipIf(!url)('audit.imf.gg sync against a real Postgres', () => {
  it('stores, sums, and changes nothing when a page fails', async () => {
    process.env['DATABASE_URL'] = url
    vi.resetModules()
    const at = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString().replace(/\.\d+Z$/, 'Z')
    const ok = (id: number, h: number) => ({ id, from_id: 1, to_id: 2, from_url: M, to_url: `${O}/`, amount: 10, fee: 1, created_at: at(h), time_taken: 900.5, state: 'OK', error: null })
    let list: unknown[] = [
      { ...ok(3, 1), state: 'ERROR', fee: 0, error: 'quoting the payment — broken', stage: 'quoting the payment', category: 'unknown', failed_mint_id: 1 },
      ok(2, 30), ok(1, 24 * 10), { ...ok(4, 2), state: 'ERROR', stage: 'connecting to mint', failed_mint_id: 1 },
    ]
    let down = false
    const calls: string[] = []
    const safeFetch = vi.fn(async (u: string) => {
      calls.push(u)
      return down ? null : new Response(JSON.stringify(list), { status: 200 })
    })
    vi.doMock('../ssrf.js', async orig => ({ ...(await orig<typeof import('../ssrf.js')>()), safeFetch }))
    const { initDb, pool } = await import('../db.js')
    try {
      await initDb()
      await pool.query('DELETE FROM audit_imf_swaps')
      await pool.query("DELETE FROM app_state WHERE key LIKE 'audit_imf%'")
      await pool.query('DELETE FROM mints WHERE url = ANY($1)', [[M, O]])
      await pool.query('INSERT INTO mints (url) VALUES ($1), ($2)', [M, O])
      const { syncAuditImf, getImfSyncStatus } = await import('../auditImf.js')
      const quick = { sleep: async () => {} }
      expect(await syncAuditImf(quick)).toEqual({ ok: true, pages: 1, stored: 3, skipped: 1 })
      const sums = async (u: string) => (await pool.query('SELECT audit_imf, audit_imf_fetched_at FROM mints WHERE url = $1', [u])).rows[0]
      expect((await sums(M)).audit_imf).toMatchObject({ total: 2, ok: 1, blamed: 1, failedWithdrawals: 1, longTotal: 3, longOk: 2, longWithdrawals: 3 })
      expect((await sums(O)).audit_imf).toMatchObject({ total: 2, blamed: 0, failedDeposits: 1 })

      const { app } = await import('../index.js')
      const view = (await request(app).get('/api/mints/audit-imf').query({ url: M })).body
      expect(view.fetchedAt).not.toBeNull()
      expect(view.mintId).toBe(1)
      expect(view.swaps.map((s: { id: number; direction: string; outcome: string; otherMintUrl: string }) => [s.id, s.direction, s.outcome, s.otherMintUrl]))
        .toEqual([[3, 'from', 'mint', O], [2, 'from', 'ok', O], [1, 'from', 'ok', O]])
      expect((await request(app).get('/api/mints/audit-imf').query({ url: 'http://x' })).status).toBe(400)

      // A page that fails changes nothing.
      const before = await sums(M)
      down = true
      expect((await syncAuditImf(quick)).ok).toBe(false)
      expect(getImfSyncStatus().status).toBe('down')
      expect(await sums(M)).toEqual(before)

      // The next run adds the new swap with one request.
      down = false
      list = [ok(9, 0), ...list]
      calls.length = 0
      expect((await syncAuditImf(quick)).ok).toBe(true)
      expect((await sums(M)).audit_imf).toMatchObject({ total: 3, ok: 2 })
      expect(calls).toEqual(['https://audit.imf.gg/api/swaps/?limit=100&skip=0'])

      const { computeKnownMints } = await import('../knownMintsSnapshot.js')
      const rows = (await computeKnownMints()).data as Array<{ url: string; auditCzTotal: number | null; auditBoth: { total: number | null } }>
      const row = rows.find(r => r.url === M)!
      expect(row.auditCzTotal).toBeNull()
      expect(row.auditBoth.total).toBeNull() // 4 swaps and no cashu.info data: too few to stand alone
      const { toWalletMint } = await import('../walletApi.js')
      const wallet = toWalletMint(row as never)
      expect(wallet.audit).toBeNull()
      expect(JSON.stringify(wallet)).not.toMatch(/imf\.gg|audit_?imf|auditBoth/i)
    } finally {
      await pool.query('DELETE FROM audit_imf_swaps')
      await pool.query("DELETE FROM app_state WHERE key LIKE 'audit_imf%'")
      await pool.query('DELETE FROM mints WHERE url = ANY($1)', [[M, O]])
      await pool.end()
      vi.doUnmock('../ssrf.js')
    }
  })
})
