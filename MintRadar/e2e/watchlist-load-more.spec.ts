import { test, expect, type Page } from '@playwright/test'
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { nip19 } from 'nostr-tools'
import { installApiMocks, MOCK_KNOWN_MINTS } from './fixtures/mocks'

// A watchlist longer than one page (20 cards) must load the rest while scrolling, no matter WHEN the list
// arrives relative to the loading skeleton. The pagination observer used to attach only if the sentinel
// existed when the list changed — a list that arrived while the skeleton was still up left it unattached
// for good ("Showing 20 of 60" forever).

const N = 60
const sk = generateSecretKey()
const pk = getPublicKey(sk)
const URLS = Array.from({ length: N }, (_, i) => `https://m${String(i).padStart(2, '0')}.mint.example`)
const KNOWN = MOCK_KNOWN_MINTS.slice(0, 4).map(m => ({ ...m, online: true, degraded: false }))

interface Relay { delayMs: number; remote: string[] | null; published?: string[]; down?: boolean; current?: boolean }

async function setup(page: Page, relay: Relay, opts: { knownDelayMs?: number } = {}) {
  await page.addInitScript(({ pubkey, npub }) => {
    ;(window as unknown as { nostr: unknown }).nostr = {
      getPublicKey: async () => pubkey,
      signEvent: async (event: Record<string, unknown>) => ({ ...event, id: 'f'.repeat(64), pubkey, sig: '0'.repeat(128) }),
      nip04: { encrypt: async (_p: string, t: string) => t, decrypt: async (_p: string, t: string) => t },
      nip44: { encrypt: async (_p: string, t: string) => t, decrypt: async (_p: string, t: string) => t },
    }
    sessionStorage.setItem('mintradar_session', JSON.stringify({ state: { profile: { pubkey, npub, name: 'E2E Tester' }, method: 'nip07' }, version: 0 }))
  }, { pubkey: pk, npub: nip19.npubEncode(pk) })
  await page.routeWebSocket(/^wss:\/\//, ws => { if (relay.down) { void ws.close({ code: 1011 }); return } ws.onMessage(message => {
    let parsed: unknown
    try { parsed = JSON.parse(String(message)) } catch { return }
    if (!Array.isArray(parsed)) return
    const [verb, subId, filter] = parsed as [string, string, { kinds?: number[] } | undefined]
    if (verb === 'EVENT') { relay.published?.push((parsed[1] as { content: string }).content); ws.send(JSON.stringify(['OK', (parsed[1] as { id?: string }).id ?? '', true, ''])); return }
    if (verb !== 'REQ') return
    const kind = relay.current ? 30078 : 10003 // the current app-data kind, or the legacy list
    const isWatchlist = filter?.kinds?.includes(kind) ?? false
    setTimeout(() => {
      if (isWatchlist && relay.remote) {
        const ev = finalizeEvent({ kind, created_at: Math.floor(Date.now() / 1000), tags: relay.current ? [['d', 'mintradar:watchlist']] : [], content: JSON.stringify(relay.remote) }, sk)
        ws.send(JSON.stringify(['EVENT', subId, ev]))
      }
      ws.send(JSON.stringify(['EOSE', subId]))
    }, isWatchlist ? relay.delayMs : 0)
  }) })
  await installApiMocks(page)
  await page.route('**/api/mints/known', async r => {
    if (opts.knownDelayMs) await new Promise(res => setTimeout(res, opts.knownDelayMs))
    await r.fulfill({ json: KNOWN })
  })
  await page.setViewportSize({ width: 1440, height: 700 })
}

/** Put the 60-mint list into IndexedDB (owned by the test user), as a returning visitor would have it. */
async function seedIndexedDb(page: Page) {
  await page.goto('/')
  await expect(page.locator('.navbar-profile')).toBeVisible()
  // The app's own login sync (useWatchlistSync Phase 1) runs on this page too: it reads the Dexie owner, then
  // clears the watchlist when that owner is not the logged-in user. Seeding while it is still in flight let the
  // clear land after the seed now and then ("No mints watched yet"). It records the owner as its last Dexie write,
  // so seed only once that is there.
  await expect.poll(() => page.evaluate(async () => {
    const path = '/src/db/index.ts'
    const { db } = await import(/* @vite-ignore */ path)
    return (await db.meta.get('watchlistOwner'))?.value ?? null
  }), { timeout: 10000 }).toBe(pk)
  await page.evaluate(async ({ urls, owner }) => {
    const path = '/src/db/index.ts'
    const { db } = await import(/* @vite-ignore */ path)
    await db.watchlist.clear()
    await db.watchlist.bulkPut(urls.map((url: string) => ({ url, addedAt: new Date(), notifyOnDown: false, notifyOnUp: false })))
    await db.meta.put({ key: 'watchlistOwner', value: owner })
  }, { urls: URLS, owner: pk })
}

async function scrollUntilAllLoaded(page: Page) {
  await page.mouse.move(700, 400)
  await expect.poll(async () => {
    await page.mouse.wheel(0, 1500) // a real wheel scroll, not a jump to the bottom
    return page.locator('.wl-grid .mint-card').count()
  }, { timeout: 20000, intervals: [200, 300, 500] }).toBe(N)
  await expect(page.locator('.wl-showing')).toHaveCount(0)
}

test.describe(`Watchlist with ${N} mints loads every card`, () => {
  test('the list comes from IndexedDB while the sync skeleton is still showing', async ({ page }) => {
    const relay: Relay = { delayMs: 0, remote: null }
    await setup(page, relay)
    await seedIndexedDb(page)
    relay.delayMs = 2500 // the relay answers late → syncStatus stays "pending" (skeleton) while Dexie already holds the list
    await page.goto('/watchlist')
    await expect(page.locator('.skeleton-card').first()).toBeVisible()
    await expect(page.locator('.wl-grid .mint-card').first()).toBeVisible({ timeout: 10000 })
    await scrollUntilAllLoaded(page)
  })

  test('the list is ready before the known-mints skeleton ends', async ({ page }) => {
    const relay: Relay = { delayMs: 0, remote: null }
    await setup(page, relay, { knownDelayMs: 2500 })
    await seedIndexedDb(page)
    await page.goto('/watchlist')
    await expect(page.locator('.skeleton-card').first()).toBeVisible()
    await expect(page.locator('.wl-grid .mint-card').first()).toBeVisible({ timeout: 10000 })
    await scrollUntilAllLoaded(page)
  })

  test('the list comes from the relay (empty IndexedDB)', async ({ page }) => {
    await setup(page, { delayMs: 0, remote: URLS })
    await page.goto('/watchlist')
    await expect(page.locator('.wl-grid .mint-card').first()).toBeVisible({ timeout: 10000 })
    await scrollUntilAllLoaded(page)
  })
})

// The login sync replaces the local list with the one from the relays; a star tapped before it finished was lost.
test('a mint starred while the login sync is still running stays on the list, next to the mints from the relay', async ({ page }) => {
  const published: string[] = [] // the mock signer's nip44 returns the text unchanged
  await setup(page, { delayMs: 1500, remote: URLS.slice(0, 2), published })
  await page.goto('/')
  const add = page.getByRole('button', { name: /^Add .+ to watchlist$/ })
  const all = await add.count().then(async n => { if (n === 0) await add.first().waitFor(); return add.count() })
  await add.first().click()
  await expect(add).toHaveCount(all - 1)
  await page.waitForTimeout(3500) // the relay answers after 1.5 s, plus the 1.2 s wait for a newer copy
  await expect(add).toHaveCount(all - 1)
  const lists = [...new Set(published)].map(c => JSON.parse(c) as string[])
  expect(lists, 'one list published').toHaveLength(1)
  expect(lists[0]).toHaveLength(3)
  expect(lists[0]).toEqual(expect.arrayContaining(URLS.slice(0, 2)))
  await page.getByRole('link', { name: 'Watchlist' }).first().click()
  await expect(page.locator('.wl-grid .mint-card')).toHaveCount(3)
})

test('the next page loads when "out of view" and "in view" arrive in one observer call', async ({ page }) => {
  await page.addInitScript(() => {
    const Real = window.IntersectionObserver
    window.IntersectionObserver = class extends Real {
      constructor(cb: IntersectionObserverCallback, o?: IntersectionObserverInit) {
        super((entries, io) => cb(entries.some(e => e.isIntersecting) ? [{ isIntersecting: false } as IntersectionObserverEntry, ...entries] : entries, io), o)
      }
    }
  })
  await setup(page, { delayMs: 0, remote: URLS })
  await page.goto('/watchlist')
  await expect(page.locator('.wl-grid .mint-card').first()).toBeVisible({ timeout: 10000 })
  await scrollUntilAllLoaded(page)
})

// The relays keep only the newest list, so publishing before theirs was read replaced it for good. A refused connection
// used to count as "answered: nothing stored".
test('relays down on a new device: a star and a visit to the Watchlist publish nothing; once they are back the lists are merged', async ({ page }) => {
  const published: string[] = []
  const relay: Relay = { delayMs: 0, remote: URLS.slice(0, 2), published, down: true, current: true }
  await setup(page, relay)
  await page.goto('/')
  const add = page.getByRole('button', { name: /^Add .+ to watchlist$/ })
  await add.first().waitFor()
  const all = await add.count()
  await add.first().click()
  await expect(add).toHaveCount(all - 1)
  await page.getByRole('link', { name: 'Watchlist' }).first().click()
  await expect(page.locator('.wl-sync-error-banner')).toBeVisible({ timeout: 10000 })
  await expect(page.locator('.wl-grid .mint-card')).toHaveCount(1)
  await page.waitForTimeout(3500) // longer than the second look at the relays
  expect(published).toEqual([])

  relay.down = false
  await page.reload()
  await expect(page.locator('.wl-grid .mint-card')).toHaveCount(3, { timeout: 10000 })
  await expect.poll(() => published.length).toBeGreaterThan(0)
  for (const c of published) expect(JSON.parse(c)).toEqual(expect.arrayContaining(URLS.slice(0, 2)))
  expect(JSON.parse(published.at(-1)!)).toHaveLength(3)
})

test('a saved list that cannot be decrypted: the star stays on this device, a notice says so, nothing is published', async ({ page }) => {
  const published: string[] = []
  await setup(page, { delayMs: 0, remote: URLS.slice(0, 2), published, current: true })
  await page.addInitScript(() => {
    const w = window as unknown as { nostr: { nip44: { decrypt: () => Promise<string> } } }
    w.nostr.nip44.decrypt = async () => { throw new Error('declined') }
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const add = page.getByRole('button', { name: /^Add .+ to watchlist$/ })
  await add.first().waitFor()
  await page.waitForTimeout(2500)
  await add.first().click()
  await expect(page.getByText('Your saved watchlist could not be read, so this change is only on this device.')).toBeVisible({ timeout: 8000 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  if (process.env['SHOTS']) await page.screenshot({ path: `${process.env['SHOTS']}/unreadable-390.png` })
  expect(published).toEqual([])
})
