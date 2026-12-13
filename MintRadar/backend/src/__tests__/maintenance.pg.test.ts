import { describe, it, expect, vi } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey, nip17, nip19, type Event as NostrEvent } from 'nostr-tools'

// Real Postgres, only when MR_PG_TEST_URL is set (CI has no database); see dbKeysets.pg.test.ts for a throwaway container.
// Announced maintenance (maintenance.ts, methodology 11): storage, the 1-hour notice from our first sighting, the
// 4-in-30-days limit, cancel and reschedule, the active set with its grace period, the public list, one DM per window.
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

const H = 3600

describe.skipIf(!url)('announced maintenance against a real Postgres', () => {
  it('stores, limits, withdraws, exempts and notifies', async () => {
    process.env['DATABASE_URL'] = url
    process.env['NOTIFICATION_SERVICE_NSEC'] = nip19.nsecEncode(generateSecretKey())
    vi.resetModules()
    const { initDb, pool } = await import('../db.js')
    const { syncMaintenance } = await import('../maintenance.js')
    const { activeMaintenanceUrls, maintenanceWindowsOf } = await import('../maintenanceWindows.js')
    const MINT = 'https://pg-maint.example.com'
    const mintSk = generateSecretKey()
    const subSk = generateSecretKey()
    const sub = getPublicKey(subSk)
    const sent: string[] = []
    publishMock.mockReset().mockImplementation((relays: string[], wrap: NostrEvent) => {
      sent.push(nip17.unwrapEvent(wrap, subSk).content)
      return relays.map(() => Promise.resolve('ok'))
    })
    const now = new Date('2030-01-10T00:00:00Z')
    const nowS = now.getTime() / 1000
    let created = nowS - 600
    const ev = (tags: string[][]) => finalizeEvent({ kind: 38190, created_at: created++, tags, content: 'x' }, mintSk)
    const win = (s: number, e: number) => ev([['d', MINT], ['u', MINT], ['starts', String(s)], ['ends', String(e)]])
    let relay: NostrEvent[] = []
    const authorsAsked: string[][] = []
    const sync = (at: Date = now) => syncMaintenance(at, async (_since, authors) => { authorsAsked.push([...authors]); return relay })
    const rows = async () => (await pool.query('SELECT starts_at FROM mint_maintenance WHERE mint_url = $1 ORDER BY starts_at', [MINT])).rows.length

    await initDb()
    try {
      await pool.query('INSERT INTO mints (url, pubkey) VALUES ($1, $2) ON CONFLICT (url) DO UPDATE SET pubkey = $2', [MINT, `02${getPublicKey(mintSk)}`])
      await pool.query(
        `INSERT INTO notification_subscriptions (pubkey, mint_url, notify_on_down, relays) VALUES ($1, $2, true, ARRAY['wss://own.example'])`,
        [sub, MINT])

      // Less than 1 hour before its start: ignored, however early created_at claims it was announced.
      relay = [win(nowS + 30 * 60, nowS + 2 * H)]
      expect((await sync()).rejected).toBe(1)
      expect(await rows()).toBe(0)

      // In time: stored, one DM.
      const first = win(nowS + 2 * H, nowS + 4 * H)
      relay = [first]
      expect((await sync()).added).toBe(1)
      await sync()
      expect(sent).toEqual([expect.stringMatching(/^🛠 pg-maint\.example\.com plans maintenance on 10 Jan, 02:00–04:00 UTC\.\n/)])

      // Active from its start until 15 minutes after its end.
      expect((await activeMaintenanceUrls(new Date((nowS + H) * 1000))).has(MINT)).toBe(false)
      expect((await activeMaintenanceUrls(new Date((nowS + 3 * H) * 1000))).has(MINT)).toBe(true)
      expect((await activeMaintenanceUrls(new Date((nowS + 4 * H + 14 * 60) * 1000))).has(MINT)).toBe(true)
      expect((await activeMaintenanceUrls(new Date((nowS + 4 * H + 15 * 60) * 1000))).has(MINT)).toBe(false)

      // The same window in a new event: kept, no second DM.
      relay = [win(nowS + 2 * H, nowS + 4 * H)]
      await sync()
      expect(await rows()).toBe(1)
      expect(sent).toHaveLength(1)
      // ... also when republished less than 1 hour before its start.
      relay = [win(nowS + 2 * H, nowS + 4 * H)]
      await sync(new Date((nowS + 1.5 * H) * 1000))
      expect(await rows()).toBe(1)
      expect(sent).toHaveLength(1)

      // A newer event reschedules a window that has not started: stored, but no DM inside the 6-hour cooldown (a mint
      // rescheduling every 15 minutes cannot use up its subscribers' daily cap); after the cooldown it is sent.
      relay = [first, win(nowS + 5 * H, nowS + 6 * H)]
      await sync()
      expect(await rows()).toBe(1)
      expect(sent).toHaveLength(1)
      await pool.query(`UPDATE notification_subscriptions SET last_notified_maintenance_at = now() - interval '7 hours' WHERE pubkey = $1`, [sub])
      relay = [win(nowS + 7 * H, nowS + 8 * H)]
      await sync()
      expect(sent).toHaveLength(2)
      expect(sent[1]).toContain('07:00–08:00 UTC')
      relay = [ev([['d', MINT], ['u', MINT], ['status', 'cancelled']])]
      expect((await sync()).cancelled).toBe(1)
      expect(await rows()).toBe(0)

      // Four windows within 30 days, then a fifth is refused. Each is seen in its own sync, after the one before started.
      for (let i = 0; i < 4; i++) {
        const at = new Date((nowS + i * 2 * 86_400) * 1000)
        relay = [win(nowS + i * 2 * 86_400 + 2 * H, nowS + i * 2 * 86_400 + 3 * H)]
        expect((await sync(at)).added).toBe(1)
      }
      const later = new Date((nowS + 8 * 86_400) * 1000)
      relay = [win(nowS + 8 * 86_400 + 2 * H, nowS + 8 * 86_400 + 3 * H)]
      expect((await sync(later)).rejected).toBe(1)
      expect(await rows()).toBe(4)

      // Only the keys of tracked mints are asked for.
      expect(authorsAsked[0]).toContain(getPublicKey(mintSk))

      // /api/mints/known carries the current or next window.
      const { computeKnownMints } = await import('../knownMintsSnapshot.js')
      const snap = (await computeKnownMints()).data as Array<{ url: string; maintenance: unknown }>
      expect(snap.find(m => m.url === MINT)?.maintenance).toEqual({
        startsAt: new Date((nowS + 2 * H) * 1000).toISOString(), endsAt: new Date((nowS + 3 * H) * 1000).toISOString(),
      })

      // The public list: every stored window of the last 30 days and to come (real clock: these are in 2030).
      const list = await maintenanceWindowsOf(MINT)
      expect(list).toHaveLength(4)
      expect(Object.keys(list[0]!).sort()).toEqual(['announcedAt', 'endsAt', 'eventId', 'excusedChecks', 'firstSeenAt', 'startsAt'])
      expect(list.every(w => w.excusedChecks === 0)).toBe(true)
    } finally {
      await pool.query('DELETE FROM notification_subscriptions WHERE mint_url = $1', [MINT])
      await pool.query('DELETE FROM notification_dm_quota WHERE pubkey = $1', [sub])
      await pool.query('DELETE FROM mints WHERE url = $1', [MINT])
      await pool.end()
    }
  })
})
