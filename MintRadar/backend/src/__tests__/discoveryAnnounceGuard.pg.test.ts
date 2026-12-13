import { describe, it, expect, vi } from 'vitest'

// Real Postgres, only when MR_PG_TEST_URL is set (CI has no database); see dbKeysets.pg.test.ts for a throwaway container.
// Security audit run-5, finding 2: any key's kind:38172 could replace the stored announcement of a tracked mint.
// An announcement whose d is the mint's own pubkey now stays, and a matching one replaces a stranger's even when older.
const url = process.env['MR_PG_TEST_URL']

describe.skipIf(!url)('kind:38172 announcement upsert against a real Postgres', () => {
  it('keeps the announcement that names the mint\'s own pubkey', async () => {
    process.env['DATABASE_URL'] = url
    vi.resetModules()
    const { initDb, pool } = await import('../db.js')
    const { ANNOUNCEMENT_UPSERT_SQL } = await import('../discovery.js')
    const mint = 'https://pg-announce-guard.example.com'
    const MINT_KEY = '02' + 'ab'.repeat(32)
    const OTHER_KEY = '03' + 'ef'.repeat(32)
    const OPERATOR = 'aa'.repeat(32)
    const STRANGER = 'bb'.repeat(32)
    const row = async () => (await pool.query(
      'SELECT nostr_announce_pubkey AS p, nostr_announce_d AS d, nostr_announce_id AS id FROM mints WHERE url = $1', [mint],
    )).rows[0]
    try {
      await initDb()
      await pool.query('DELETE FROM mints WHERE url = $1', [mint])
      await pool.query('INSERT INTO mints (url, pubkey) VALUES ($1, $2)', [mint, MINT_KEY])

      // A stranger's announcement fills an empty row (nothing better is known yet).
      await pool.query(ANNOUNCEMENT_UPSERT_SQL, [mint, 1_700_000_100, 'stranger1', STRANGER, OTHER_KEY])
      expect(await row()).toEqual({ p: STRANGER, d: OTHER_KEY, id: 'stranger1' })

      // The operator's matching announcement replaces it although it is OLDER.
      await pool.query(ANNOUNCEMENT_UPSERT_SQL, [mint, 1_700_000_000, 'operator1', OPERATOR, MINT_KEY])
      expect(await row()).toEqual({ p: OPERATOR, d: MINT_KEY, id: 'operator1' })

      // A NEWER stranger announcement with another d no longer replaces it.
      await pool.query(ANNOUNCEMENT_UPSERT_SQL, [mint, 1_800_000_000, 'stranger2', STRANGER, OTHER_KEY])
      expect(await row()).toEqual({ p: OPERATOR, d: MINT_KEY, id: 'operator1' })

      // A newer matching announcement (operator re-publishes, or a new announcer with the right d) still wins.
      await pool.query(ANNOUNCEMENT_UPSERT_SQL, [mint, 1_800_000_100, 'operator2', OPERATOR, MINT_KEY.toUpperCase()])
      expect(await row()).toEqual({ p: OPERATOR, d: MINT_KEY.toUpperCase(), id: 'operator2' })

      // A mint without a stored pubkey keeps the old rule: the newer event wins.
      await pool.query('UPDATE mints SET pubkey = NULL WHERE url = $1', [mint])
      await pool.query(ANNOUNCEMENT_UPSERT_SQL, [mint, 1_900_000_000, 'stranger3', STRANGER, OTHER_KEY])
      expect(await row()).toEqual({ p: STRANGER, d: OTHER_KEY, id: 'stranger3' })
    } finally {
      await pool.query('DELETE FROM mints WHERE url = $1', [mint]).catch(() => undefined)
      await pool.end()
    }
  })

  it('pruneMisattributedReviews removes only rows of seen events stored under a covered mint the event does not name', async () => {
    process.env['DATABASE_URL'] = url
    vi.resetModules()
    const { initDb, pool } = await import('../db.js')
    const { pruneMisattributedReviews } = await import('../reviewsSync.js')
    const A = 'https://pg-prune-a.example.com'
    const B = 'https://pg-prune-b.example.com'
    const C = 'https://pg-prune-c.example.com'
    try {
      await initDb()
      await pool.query('DELETE FROM mints WHERE url = ANY($1)', [[A, B, C]])
      for (const m of [A, B, C]) await pool.query('INSERT INTO mints (url) VALUES ($1)', [m])
      const ins = 'INSERT INTO mint_reviews (url, pubkey, event_id, rating, created_at) VALUES ($1, $2, $3, 5, 1)'
      await pool.query(ins, [A, 'p1', 'evB'])   // B's review stored under A: removed
      await pool.query(ins, [B, 'p1', 'evB'])   // correct: kept
      await pool.query(ins, [A, 'p2', 'evA'])   // A's own review: kept
      await pool.query(ins, [C, 'p1', 'evB'])   // under C, but C not covered this run: kept
      await pool.query(ins, [A, 'p3', 'evGone']) // event not seen this run: kept
      const owners = new Map([['evB', new Set([B])], ['evA', new Set([A])]])
      expect(await pruneMisattributedReviews(owners, new Set([A, B]))).toBe(1)
      const left = (await pool.query('SELECT url, event_id FROM mint_reviews WHERE url = ANY($1) ORDER BY url, event_id', [[A, B, C]])).rows
      expect(left).toEqual([
        { url: A, event_id: 'evA' }, { url: A, event_id: 'evGone' }, { url: B, event_id: 'evB' }, { url: C, event_id: 'evB' },
      ])
    } finally {
      await pool.query('DELETE FROM mints WHERE url = ANY($1)', [[A, B, C]]).catch(() => undefined)
      await pool.end()
    }
  })
})
