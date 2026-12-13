import { describe, it, expect, vi } from 'vitest'
import { generateSecretKey, getPublicKey, nip17, nip19 } from 'nostr-tools'
import type { Event as NostrEvent } from 'nostr-tools'

// Real Postgres, only when MR_PG_TEST_URL is set (CI has no database); see dbKeysets.pg.test.ts for a throwaway container.
// Change DMs (public key / input fee) have a per-subscriber-and-mint cooldown (CHANGE_DM_COOLDOWN_HOURS, 2026-12-10):
// a mint flipping its fee cannot use up a subscriber's daily cap. Relays are mocked.
const url = process.env['MR_PG_TEST_URL']

const publishMock = vi.fn()
vi.mock('nostr-tools/pool', async (importOriginal) => {
  const actual = await importOriginal<typeof import('nostr-tools/pool')>()
  return {
    ...actual,
    SimplePool: vi.fn().mockImplementation(function SimplePoolMock() {
      return { publish: publishMock, destroy: vi.fn() }
    }),
  }
})

describe.skipIf(!url)('change DM cooldown against a real Postgres', () => {
  it('one change DM per cooldown; after it the next change is sent; a failed send gives the claim back', async () => {
    process.env['DATABASE_URL'] = url
    process.env['NOTIFICATION_SERVICE_NSEC'] = nip19.nsecEncode(generateSecretKey())
    vi.resetModules()
    const { initDb, pool } = await import('../db.js')
    const svc = await import('../nostrService.js')
    const MINT = 'https://pg-change.example.com'
    const sk = generateSecretKey()
    const pk = getPublicKey(sk)
    const sent: string[] = []
    publishMock.mockReset().mockImplementation((relays: string[], wrap: NostrEvent) => {
      sent.push(nip17.unwrapEvent(wrap, sk).content)
      return relays.map(() => Promise.resolve('ok'))
    })
    const at = new Date()
    const fee = (id: number) => ({ id, type: 'input_fee_changed' as const, observedAt: at, fees: [{ unit: 'sat', old: 0, new: id }] })
    const row = async () => (await pool.query(
      'SELECT last_notified_change_id::int AS id, last_notified_change_at AS at FROM notification_subscriptions WHERE mint_url = $1', [MINT])).rows[0]
    try {
      await initDb()
      await initDb()
      await pool.query('DELETE FROM mints WHERE url = $1', [MINT])
      await pool.query('DELETE FROM notification_dm_quota WHERE pubkey = $1', [pk])
      await pool.query('INSERT INTO mints (url) VALUES ($1)', [MINT])
      await pool.query(
        'INSERT INTO notification_subscriptions (pubkey, mint_url, notify_on_down, notify_on_up, relays) VALUES ($1, $2, true, true, $3)',
        [pk, MINT, ['wss://relay.example.com']])

      await svc.notifyMintChanges(MINT, [fee(1)])
      expect(sent.splice(0)).toHaveLength(1)
      expect((await row()).id).toBe(1)

      // Ten more changes inside the cooldown: nothing is sent, the claim stays on the first change.
      for (let i = 2; i <= 11; i++) await svc.notifyMintChanges(MINT, [fee(i)])
      expect(sent).toHaveLength(0)
      expect((await row()).id).toBe(1)

      // After the cooldown the next change goes out.
      await pool.query(`UPDATE notification_subscriptions SET last_notified_change_at = now() - INTERVAL '7 hours' WHERE mint_url = $1`, [MINT])
      const before = (await row()).at as Date
      // Both rounds refuse (own relays, then the fixed fallback list, publishDm).
      const refuse = (relays: string[]) => relays.map(() => Promise.reject(new Error('refused')))
      publishMock.mockImplementationOnce(refuse).mockImplementationOnce(refuse)
      await svc.notifyMintChanges(MINT, [fee(12)])
      // Undelivered: id and time are given back, so the next change is not held by a cooldown nobody was told about.
      const back = await row()
      expect(back.id).toBe(1)
      expect((back.at as Date).getTime()).toBe(before.getTime())
      await svc.notifyMintChanges(MINT, [fee(13)])
      expect(sent.splice(0)).toHaveLength(1)
      expect((await row()).id).toBe(13)
    } finally {
      await pool.query('DELETE FROM mints WHERE url = $1', [MINT]).catch(() => undefined)
      await pool.query('DELETE FROM notification_subscriptions WHERE mint_url = $1', [MINT]).catch(() => undefined)
      await pool.end()
    }
  })
})
