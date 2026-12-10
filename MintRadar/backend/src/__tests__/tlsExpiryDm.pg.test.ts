import { describe, it, expect, vi } from 'vitest'
import { generateSecretKey, getPublicKey, nip17, nip19 } from 'nostr-tools'
import type { Event as NostrEvent } from 'nostr-tools'

// Real Postgres, only when MR_PG_TEST_URL is set (CI has no database); see dbKeysets.pg.test.ts for a throwaway container.
// The TLS certificate warning (notifyTlsExpiry, 2026-12-10): one DM per certificate to subscribers with an alert on, a
// renewed certificate gets its own DM, a failed send gives the claim back. Relays are mocked.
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

describe.skipIf(!url)('TLS expiry DM against a real Postgres', () => {
  it('one DM per certificate; a renewed one is new; a failed send is retried next time', async () => {
    process.env['DATABASE_URL'] = url
    process.env['NOTIFICATION_SERVICE_NSEC'] = nip19.nsecEncode(generateSecretKey())
    vi.resetModules()
    const { initDb, pool } = await import('../db.js')
    const svc = await import('../nostrService.js')
    const MINT = 'https://pg-tls.example.com'
    const sk = generateSecretKey()
    const pk = getPublicKey(sk)
    const off = getPublicKey(generateSecretKey())
    const sent: string[] = []
    let fail = false
    publishMock.mockReset().mockImplementation((relays: string[], wrap: NostrEvent) => {
      if (fail) return relays.map(() => Promise.reject(new Error('down')))
      sent.push(nip17.unwrapEvent(wrap, sk).content)
      return relays.map(() => Promise.resolve('ok'))
    })
    await initDb()
    try {
      await pool.query('INSERT INTO mints (url) VALUES ($1) ON CONFLICT DO NOTHING', [MINT])
      await pool.query(
        `INSERT INTO notification_subscriptions (pubkey, mint_url, notify_on_down, notify_on_up, relays)
         VALUES ($1, $3, true, true, ARRAY['wss://own.example']), ($2, $3, false, false, ARRAY['wss://own.example'])`,
        [pk, off, MINT])
      const now = new Date()
      const first = new Date(now.getTime() + 9 * 86_400_000)
      await svc.notifyTlsExpiry(MINT, first, now)
      await svc.notifyTlsExpiry(MINT, first, now)
      expect(sent).toHaveLength(1)
      expect(sent[0]).toContain("pg-tls.example.com's TLS certificate expires on")
      expect(publishMock).toHaveBeenCalledTimes(1) // the subscriber with every alert off gets nothing

      const renewed = new Date(now.getTime() + 13 * 86_400_000)
      fail = true
      await svc.notifyTlsExpiry(MINT, renewed, now)
      const row = async () => (await pool.query('SELECT last_notified_tls_expiry AS at FROM notification_subscriptions WHERE pubkey = $1', [pk])).rows[0].at as Date
      expect((await row()).getTime()).toBe(first.getTime()) // given back
      fail = false
      await svc.notifyTlsExpiry(MINT, renewed, now)
      expect(sent).toHaveLength(2)
      expect((await row()).getTime()).toBe(renewed.getTime())
    } finally {
      await pool.query('DELETE FROM notification_subscriptions WHERE mint_url = $1', [MINT])
      await pool.query('DELETE FROM notification_dm_quota WHERE pubkey = ANY($1)', [[pk, off]])
      await pool.query('DELETE FROM mints WHERE url = $1', [MINT])
      await pool.end()
    }
  })
})
