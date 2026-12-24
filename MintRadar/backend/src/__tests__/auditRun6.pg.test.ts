import { describe, it, expect, vi } from 'vitest'
import { generateSecretKey, getPublicKey, nip19 } from 'nostr-tools'

// Security audit run-6 on a real Postgres, only when MR_PG_TEST_URL is set (see dbKeysets.pg.test.ts for a container).
const url = process.env['MR_PG_TEST_URL']

const good = 'wss://good.example.com'
const publishMock = vi.fn()
vi.mock('nostr-tools/pool', async importOriginal => ({
  ...(await importOriginal<typeof import('nostr-tools/pool')>()),
  SimplePool: vi.fn().mockImplementation(function PoolMock() { return { publish: publishMock, destroy: vi.fn() } }),
}))

describe.skipIf(!url)('audit run-6 against a real Postgres', () => {
  it('stores reviews next to malformed ones, prunes unlisted keysets, limits keysetsSeen, and serves subscribers in parallel', async () => {
    process.env['DATABASE_URL'] = url
    process.env['NOTIFICATION_SERVICE_NSEC'] = nip19.nsecEncode(generateSecretKey())
    vi.resetModules()
    const { initDb, pool, pruneOldKeysets } = await import('../db.js')
    const { dedupeAndParseReviewEvents, persistMintReviews } = await import('../reviewsSync.js')
    const { listMintChanges, KEYSETS_SEEN_MAX } = await import('../mintChanges.js')
    const { notifySubscribers } = await import('../nostrService.js')
    await initDb()
    const MINT = 'https://pg-run6.example.com'
    const OFF = 'https://pg-run6-offline.example.com'
    try {
      await pool.query(`INSERT INTO mints (url, keysets_checked_at) VALUES ($1, now()), ($2, now() - interval '200 days')`, [MINT, OFF])

      // Finding 1
      const at = Math.floor(Date.now() / 1000) - 60
      const ev = (c: string, tags: string[][], content = 'x') => ({ id: c.repeat(64), pubkey: c.repeat(64), content, tags, created_at: at })
      await persistMintReviews(MINT, dedupeAndParseReviewEvents([ev('a', [['rating', 'abc']]), ev('b', [], 'x\u0000y'), ev('c', [['rating', '1']])]))
      const { rows: [m] } = await pool.query('SELECT review_count, review_avg_rating::float AS avg FROM mints WHERE url = $1', [MINT])
      expect(m).toEqual({ review_count: 3, avg: 1 })

      // Finding 12: still-flagged-active keysets the mint stopped listing go, an offline mint keeps its last list.
      await pool.query(
        `INSERT INTO mint_keysets (url, keyset_id, unit, active, id_version, first_seen_at, last_seen_at, last_checked_at)
         SELECT $1, 'k' || lpad(i::text, 5, '0'), 'sat', true, 'v1', now(), now() - CASE WHEN i <= 100 THEN interval '91 days' ELSE interval '1 day' END, now() FROM generate_series(1, 400) i`, [MINT])
      await pool.query(
        `INSERT INTO mint_keysets (url, keyset_id, unit, active, id_version, first_seen_at, last_seen_at, last_checked_at)
         VALUES ($1, 'keep', 'sat', true, 'v1', now() - interval '200 days', now() - interval '200 days', now())`, [OFF])
      expect(await pruneOldKeysets()).toBe(100)
      expect((await listMintChanges(OFF)).keysetsSeen.map(k => k.id)).toEqual(['keep'])
      const seen = (await listMintChanges(MINT)).keysetsSeen.map(k => k.id)
      expect(seen).toHaveLength(KEYSETS_SEEN_MAX)
      expect(seen).toEqual([...seen].sort())

      // Finding 6: 14 subscribers with silent relays stored first do not hold up the real one.
      const real = getPublicKey(generateSecretKey())
      for (let i = 0; i < 14; i++) await sub(getPublicKey(generateSecretKey()), 'wss://silent.example.com')
      await sub(real, good)
      async function sub(pubkey: string, relay: string) {
        await pool.query(`INSERT INTO notification_subscriptions (pubkey, mint_url, notify_on_down, notify_on_up, relays) VALUES ($1, $2, true, true, $3)`, [pubkey, MINT, [relay]])
      }
      // The silent relays answer only after the real one got its DM (or after 5 s), so one-by-one delivery would show.
      const order: string[] = []
      let release!: () => void
      const delivered = new Promise<void>(r => { release = r })
      publishMock.mockImplementation((relays: string[]) => relays.map(async r => {
        if (r === good) { order.push('good'); release(); return 'ok' }
        await Promise.race([delivered, new Promise(done => setTimeout(done, 5_000))])
        order.push('silent')
        throw new Error('silent')
      }))
      await notifySubscribers(MINT, 'down', new Date())
      expect(order[0]).toBe('good')
      expect(order).toContain('silent')
    } finally {
      await pool.query('DELETE FROM notification_subscriptions WHERE mint_url = $1', [MINT])
      await pool.query('DELETE FROM mints WHERE url = ANY($1)', [[MINT, OFF]])
      await pool.end()
    }
  }, 60_000)
})
