import { test, expect } from '@playwright/test'
import { installApiMocks } from './fixtures/mocks'

test('Stats: the figures show the change since yesterday when a day is stored', async ({ page }) => {
  await installApiMocks(page)
  await page.route('**/api/stats/yesterday', r => r.fulfill({ json: { day: '2026-12-19', tracked: 80, online: 1, avgUptime24h: 50, failedCheck: 9, latencyMs: 9000 } }))
  await page.goto('/stats')
  await expect(page.getByTestId('delta-online')).toContainText('since yesterday')
  await expect(page.getByTestId('delta-latency')).toContainText('\u2212')
  await expect(page.getByTestId('delta-failed')).toContainText('since yesterday')
})

test('Stats: without a stored day the delta lines are empty and the tiles do not move', async ({ page }) => {
  await installApiMocks(page)
  await page.goto('/stats')
  await expect(page.getByTestId('delta-online')).toBeAttached()
  await expect(page.getByTestId('delta-online')).not.toContainText('yesterday')
})
