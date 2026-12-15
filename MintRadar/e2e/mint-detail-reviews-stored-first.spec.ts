import { test, expect } from '@playwright/test'
import { installApiMocks, MOCK_MINTS } from './fixtures/mocks'

// UX review 2026-12-14: the Reviews tab shows the stored list (GET /api/mints/nostr-reviews) at once and does not
// wait for the live relay read, which may take up to its 2 s maxWait. Here the relays never answer at all.
const MINT_URL = MOCK_MINTS[0]!.url
const now = Math.floor(Date.now() / 1000)
const REVIEWS = [0, 1].map(i => ({
  id: `stored-${i}`.padEnd(64, '0'), pubkey: String(i + 2).repeat(64), content: `Stored review ${i}`, rating: 5,
  createdAt: now - i * 60, source: 'nostr',
}))

test('Reviews tab: stored reviews show at once while the relays have not answered', async ({ page }) => {
  // Accept every relay connection and never answer: the live read can only end by its own timeout.
  await page.routeWebSocket(/^wss:\/\//, () => {})
  await installApiMocks(page)
  await page.route('**/api/mints/nostr-reviews**', route => route.fulfill({ json: REVIEWS }))
  await page.goto(`/mint/${encodeURIComponent(MINT_URL)}`)
  await expect(page.locator('.md-tabs')).toBeVisible()
  await page.locator('.md-tab', { hasText: 'Reviews' }).click()
  // Well inside the live read's 2 s maxWait.
  await expect(page.locator('.review-card')).toHaveCount(2, { timeout: 1_500 })
  await expect(page.getByText('Loading reviews...')).toHaveCount(0)
  await expect(page.locator('.review-card').first()).toContainText('Stored review 0')
})
