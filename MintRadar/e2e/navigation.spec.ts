import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
})

test.describe('Primary navigation', () => {
  test('navigates between all top-level tabs', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('link', { name: 'Mints', exact: true })).toBeVisible()

    // Dashboard (home)
    await expect(page).toHaveURL('http://localhost:5173/')
    await expect(page.getByPlaceholder(/Search mints/)).toBeVisible()

    // Watchlist
    await page.getByRole('link', { name: 'Watchlist' }).click()
    await expect(page).toHaveURL(/\/watchlist$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Watchlist', exact: true })).toBeVisible()

    // Stats
    await page.getByRole('link', { name: 'Stats' }).click()
    await expect(page).toHaveURL(/\/stats$/)
    await expect(page.locator('.stats-now-panel')).toBeVisible()

    // Tools
    await page.getByRole('link', { name: 'Tools' }).click()
    await expect(page).toHaveURL(/\/tools$/)
    await expect(page.locator('.tool-title', { hasText: 'Find a mint for me' })).toBeVisible()

    // Back to Dashboard
    await page.getByRole('link', { name: 'Mints', exact: true }).click()
    await expect(page).toHaveURL('http://localhost:5173/')
  })

  test('mobile viewport (375px) keeps navigation working', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/')

    // Phones: the links are behind the menu button (2026-11-18 redesign); a link closes the menu.
    await page.getByRole('button', { name: 'Menu' }).click()
    await expect(page.getByRole('link', { name: 'Tools' })).toBeVisible()
    await page.getByRole('link', { name: 'Tools' }).click()
    await expect(page).toHaveURL(/\/tools$/)
    await expect(page.locator('.tool-title', { hasText: 'Find a mint for me' })).toBeVisible()

    await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('link', { name: 'Stats' }).click()
    await expect(page).toHaveURL(/\/stats$/)
    await expect(page.locator('.stats-now-panel')).toBeVisible()
  })
})
