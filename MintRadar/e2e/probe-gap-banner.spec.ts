import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'

// The Mints page says when OUR probe lost its network in the last 24 h (GET /api/probe-gaps, 2026-12-10).

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
})

test('no banner without a gap', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.mint-card').first()).toBeVisible()
  await expect(page.locator('.dash-probe-gap')).toHaveCount(0)
})

test('a gap shows one status line above the toolbar and the cards', async ({ page }) => {
  const start = new Date(Date.now() - 2 * 3600_000)
  const end = new Date(start.getTime() + 10 * 60_000)
  await page.route('**/api/probe-gaps', route => route.fulfill({ json: { gaps: [{ start: start.toISOString(), end: end.toISOString() }] } }))
  await page.goto('/')
  const banner = page.locator('.dash-probe-gap')
  await expect(banner).toHaveCount(1)
  await expect(banner).toHaveAttribute('role', 'status')
  await expect(banner).toContainText('Our probe lost its network from')
  await expect(banner).toContainText('Checks from that time are not counted and sent no alerts.')
  const b = (await banner.boundingBox())!
  const s = (await page.getByPlaceholder(/Search mints/).boundingBox())!
  const c = (await page.locator('.mint-card').first().boundingBox())!
  expect(b.y + b.height).toBeLessThanOrEqual(s.y + 1)
  expect(b.y + b.height).toBeLessThanOrEqual(c.y + 1)
})

test('a failed request shows nothing (it is not a mint state)', async ({ page }) => {
  await page.route('**/api/probe-gaps', route => route.fulfill({ status: 500, json: { error: 'Internal server error' } }))
  await page.goto('/')
  await expect(page.locator('.mint-card').first()).toBeVisible()
  await expect(page.locator('.dash-probe-gap')).toHaveCount(0)
})
