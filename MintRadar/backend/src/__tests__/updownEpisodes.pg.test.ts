import { describe, it, expect, vi } from 'vitest'
import { generateSecretKey, getPublicKey, nip17, nip19 } from 'nostr-tools'
import type { Event as NostrEvent } from 'nostr-tools'

// Real Postgres, only when MR_PG_TEST_URL is set (CI has no database); see dbKeysets.pg.test.ts for a throwaway container.
// Up/down DMs per episode (2026-12-10): the claim SQL decides who gets "offline" / "back online". Relays are mocked.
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

describe.skipIf(!url)('up/down DM episodes against a real Postgres', () => {
  it('one DM per episode, a held-back "offline" goes out after the cooldown, "back online" only after "offline"', async () => {
    process.env['DATABASE_URL'] = url
    process.env['NOTIFICATION_SERVICE_NSEC'] = nip19.nsecEncode(generateSecretKey())
    vi.resetModules()
    const { initDb, pool } = await import('../db.js')
    const svc = await import('../nostrService.js')
    const MINT = 'https://pg-updown.example.com'
    const both = generateSecretKey()
    const upOnly = generateSecretKey()
    const downOnly = generateSecretKey()
    const pk = (sk: Uint8Array) => getPublicKey(sk)
    const sent: Array<{ to: string; text: string }> = []
    publishMock.mockReset().mockImplementation((relays: string[], wrap: NostrEvent) => {
      for (const sk of [both, upOnly, downOnly]) {
        try { sent.push({ to: pk(sk), text: nip17.unwrapEvent(wrap, sk).content }); break } catch { /* not this one */ }
      }
      return relays.map(() => Promise.resolve('ok'))
    })
    const take = () => sent.splice(0).map(m => `${m.to === pk(both) ? 'both' : m.to === pk(upOnly) ? 'upOnly' : 'downOnly'}:${m.text.split(' ')[0]}`).sort()
    const ago = (min: number) => pool.query(
      `UPDATE notification_subscriptions SET last_notified_down_at = last_notified_down_at - make_interval(mins => $2),
         last_notified_up_at = last_notified_up_at - make_interval(mins => $2) WHERE mint_url = $1`, [MINT, min])
    try {
      await initDb()
      await initDb()
      await pool.query('DELETE FROM mints WHERE url = $1', [MINT])
      await pool.query('DELETE FROM notification_dm_quota WHERE pubkey = ANY($1)', [[pk(both), pk(upOnly), pk(downOnly)]])
      await pool.query('INSERT INTO mints (url) VALUES ($1)', [MINT])
      const sub = 'INSERT INTO notification_subscriptions (pubkey, mint_url, notify_on_down, notify_on_up, relays) VALUES ($1, $2, $3, $4, $5)'
      await pool.query(sub, [pk(both), MINT, true, true, ['wss://relay.example.com']])
      await pool.query(sub, [pk(upOnly), MINT, false, true, ['wss://relay.example.com']])
      await pool.query(sub, [pk(downOnly), MINT, true, false, ['wss://relay.example.com']])
      const now = new Date()

      // Confirmed outage: "offline" to the down subscribers; repeated calls while down send nothing more.
      await svc.notifySubscribers(MINT, 'down', now)
      expect(take()).toEqual(['both:🔴', 'downOnly:🔴'])
      await svc.notifySubscribers(MINT, 'down', now)
      expect(take()).toEqual([])

      // Back: "back online" to everyone who was told down (the up-only subscriber was moved to down silently).
      await svc.notifySubscribers(MINT, 'up', now)
      expect(take()).toEqual(['both:✅', 'upOnly:✅'])
      await svc.notifySubscribers(MINT, 'up', now)
      expect(take()).toEqual([])

      // Down again within the hour: held back by the cooldown...
      await ago(10)
      await svc.notifySubscribers(MINT, 'down', now)
      expect(take()).toEqual([])
      // ...a success now sends nothing (nobody was told down)...
      await svc.notifySubscribers(MINT, 'up', now)
      expect(take()).toEqual([])
      // ...and while it stays down, the first probe after the cooldown sends "offline" (also lifts upOnly's cooldown).
      await svc.notifySubscribers(MINT, 'down', now)
      expect(take()).toEqual([])
      await ago(60)
      await svc.notifySubscribers(MINT, 'down', now)
      expect(take()).toEqual(['both:🔴', 'downOnly:🔴'])
      const states = (await pool.query('SELECT last_notified_state AS s FROM notification_subscriptions WHERE mint_url = $1', [MINT])).rows
      expect(states.map(r => r.s)).toEqual(['down', 'down', 'down'])

      // An undelivered DM restores the previous state, so the next probe retries it.
      await svc.notifySubscribers(MINT, 'up', now)
      take()
      await ago(61)
      // Both rounds fail for the first subscriber (own relays, then the fixed fallback list, publishDm).
      const refuse = (relays: string[]) => relays.map(() => Promise.reject(new Error('down')))
      publishMock.mockImplementationOnce(refuse).mockImplementationOnce(refuse)
      await svc.notifySubscribers(MINT, 'down', now)
      const after = (await pool.query(
        'SELECT last_notified_state AS s FROM notification_subscriptions WHERE mint_url = $1 ORDER BY pubkey', [MINT])).rows
      expect(after.filter(r => r.s === 'up').length).toBeGreaterThanOrEqual(1)
    } finally {
      await pool.query('DELETE FROM mints WHERE url = $1', [MINT]).catch(() => undefined)
      await pool.query('DELETE FROM notification_subscriptions WHERE mint_url = $1', [MINT]).catch(() => undefined)
      await pool.end()
    }
  })
})
