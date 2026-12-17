import { test, expect, type Page } from '@playwright/test'
import { ALPHA, NAME, mockNotifyApi, openWatchlist } from './fixtures/watchlistNotify'

// "Send a test message" (2026-12-10): shown under the explainer only while a watched mint has an alert on; one signed
// POST /api/notifications/test, then the line says how many relays accepted it and how the newest alert went.

const button = (page: Page) => page.getByRole('button', { name: 'Send a test message' })
const result = (page: Page) => page.locator('.wl-test-dm-msg')

async function mockTest(page: Page, reply: { status?: number; json: unknown }) {
  const calls: unknown[] = []
  await page.route('**/api/notifications/test', route => {
    calls.push(route.request().postDataJSON())
    return route.fulfill({ status: reply.status ?? 200, json: reply.json })
  })
  return calls
}

test('hidden while no watched mint has an alert on', async ({ page }) => {
  await mockNotifyApi(page)
  await openWatchlist(page)
  await expect(page.locator('.wl-notify-explainer')).toBeVisible()
  await expect(button(page)).toHaveCount(0)
})

test('sends one request and says how many relays took the test and how the newest alert went', async ({ page }) => {
  await mockNotifyApi(page)
  const at = new Date(Date.now() - 2 * 3600_000 - 60_000).toISOString()
  const calls = await mockTest(page, { json: { relaysOk: 9, relaysTotal: 14, lastAlert: { mintUrl: ALPHA, at, relaysOk: 6, relaysTotal: 14 } } })
  await openWatchlist(page, { seed: [{ url: ALPHA, down: true, up: true, confirmed: true }] })
  await expect(button(page)).toBeVisible()
  // On the alerts line, after the "Alerts come as Nostr private messages ⓘ" text (owner 2026-12-17), above the cards.
  const e = (await page.locator('.wl-notify-explainer').boundingBox())!
  const t = (await page.locator('.wl-test-dm').boundingBox())!
  const g = (await page.locator('.wl-grid .mint-card').first().boundingBox())!
  expect(Math.abs(e.y - t.y)).toBeLessThanOrEqual(4)
  expect(e.x + e.width).toBeLessThanOrEqual(t.x + 1)
  expect(t.y + t.height).toBeLessThanOrEqual(g.y + 1)
  await button(page).click()
  await expect(result(page)).toHaveText(`Test message sent: 9 of 14 relays accepted it. Last alert (${NAME[ALPHA]}): 2h ago, 6 of 14 relays.`)
  await expect(result(page)).toHaveAttribute('role', 'status')
  expect(calls).toEqual([{}])
})

test('a refused request gives direction, not a state', async ({ page }) => {
  await mockNotifyApi(page)
  await mockTest(page, { status: 429, json: { error: 'Too many requests. Try again later.' } })
  await openWatchlist(page, { seed: [{ url: ALPHA, down: true, up: true, confirmed: true }] })
  await button(page).click()
  await expect(result(page)).toHaveText('Too many requests. Try again later.')
  await expect(button(page)).toBeEnabled()
})

test('390px: the button has a 44px tall hit area and the line does not overflow', async ({ page }) => {
  await mockNotifyApi(page)
  await openWatchlist(page, { seed: [{ url: ALPHA, down: true, up: true, confirmed: true }], size: { width: 390, height: 844 } })
  const b = (await button(page).boundingBox())!
  expect(b.height).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('390px: the test message gets its own line under the alerts text, without a leading separator', async ({ page }) => {
  await mockNotifyApi(page)
  await openWatchlist(page, { seed: [{ url: ALPHA, down: true, up: true, confirmed: true }], size: { width: 390, height: 844 } })
  const e = (await page.locator('.wl-notify-explainer').boundingBox())!
  const t = (await page.locator('.wl-test-dm').boundingBox())!
  expect(e.y + e.height).toBeLessThanOrEqual(t.y + 1)
  expect(await page.locator('.wl-test-dm').evaluate(el => getComputedStyle(el, '::before').content)).toBe('none')
})
