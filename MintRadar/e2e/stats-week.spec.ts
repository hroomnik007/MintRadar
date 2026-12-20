import { test, expect } from '@playwright/test'
import { installApiMocks } from './fixtures/mocks'

test('Stats: "What changed this week" lists new mints and changes, each opening the mint', async ({ page }) => {
  await installApiMocks(page)
  await page.route('**/api/stats/week', r => r.fulfill({ json: {
    since: '2026-12-13T00:00:00.000Z', byType: { version_changed: 2, nuts_changed: 1 }, mintsChanged: 2,
    items: [{ url: 'https://a.example', name: 'Alpha', type: 'version_changed', at: '2026-12-19T10:00:00.000Z' }, { url: 'https://b.example', name: 'Bravo', type: 'nuts_changed', at: '2026-12-18T10:00:00.000Z' }],
    joined: [{ url: 'https://n.example', name: 'Newcomer', at: '2026-12-17T10:00:00.000Z' }],
  } }))
  await page.goto('/stats')
  const panel = page.getByTestId('stats-week')
  await expect(panel).toBeVisible()
  await expect(panel).toContainText('3 confirmed changes in 2 mints, 1 new mint.')
  await expect(panel.locator('li')).toHaveCount(3)
  await expect(panel.getByRole('link', { name: /Alpha: software version changed/ })).toHaveAttribute('href', /\/mint\/https%3A%2F%2Fa\.example/)
})

test('Stats: no changes and no new mints, no panel', async ({ page }) => {
  await installApiMocks(page)
  await page.goto('/stats')
  await expect(page.locator('.stats-board-grid')).toBeVisible()
  await expect(page.getByTestId('stats-week')).toHaveCount(0)
})
