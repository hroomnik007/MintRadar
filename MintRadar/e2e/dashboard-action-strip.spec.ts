import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
})

test.describe('Dashboard newcomer action strip', () => {
  // Since 2026-12-16 (DH1) the status box is gone (its counts are in the line above the grid): the two actions share
  // one row above the search bar.
  test('desktop: the two actions share one row above the search bar', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    await expect(page.locator('.mint-card').first()).toBeVisible()

    const strip = page.locator('.dash-actions')
    await expect(strip.locator('.dash-action')).toHaveCount(2)
    await expect(strip.getByRole('link', { name: 'Find a mint' })).toBeVisible()
    await expect(strip.getByRole('link', { name: 'Inspect a token' })).toBeVisible()
    await expect(page.locator('.grid-score-explainer')).toHaveCount(0)

    const a = (await strip.locator('.dash-action').nth(0).boundingBox())!
    const b = (await strip.locator('.dash-action').nth(1).boundingBox())!
    const searchBox = (await page.getByPlaceholder(/Search mints/).boundingBox())!
    expect(Math.abs(a.y - b.y)).toBeLessThan(2)
    expect(b.x).toBeGreaterThan(a.x + a.width - 1)
    expect(a.y + a.height).toBeLessThanOrEqual(searchBox.y + 1)
    await expect(page.locator('.dash-status')).toHaveCount(0)
  })

  test('mobile: the two actions sit side by side above the search bar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await expect(page.locator('.mint-card').first()).toBeVisible()

    const pick = page.getByRole('link', { name: 'Find a mint' })
    const token = page.getByRole('link', { name: 'Inspect a token' })
    await expect(pick).toBeVisible()
    await expect(token).toBeVisible()

    const pickBox = await pick.boundingBox()
    const tokenBox = await token.boundingBox()
    const searchBox = await page.getByPlaceholder(/Search mints/).boundingBox()
    if (!pickBox || !tokenBox || !searchBox) throw new Error('missing layout boxes')

    // two actions side by side
    expect(tokenBox.x).toBeGreaterThan(pickBox.x + pickBox.width - 1)
    expect(Math.abs(pickBox.y - tokenBox.y)).toBeLessThan(2)
    // above the search
    expect(pickBox.y + pickBox.height).toBeLessThanOrEqual(searchBox.y + 1)
  })

  test('Find a mint lands on /tools#pick with the wizard in view', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    await expect(page.locator('.mint-card').first()).toBeVisible()

    await page.getByRole('link', { name: 'Find a mint' }).click()
    await expect(page).toHaveURL(/\/tools#pick$/)

    await expect(page.locator('#pick').getByText('Find a mint for me')).toBeInViewport()
  })

  test('Inspect a token lands on /tools#token with the inspector in view', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    await expect(page.locator('.mint-card').first()).toBeVisible()

    await page.getByRole('link', { name: 'Inspect a token' }).click()
    await expect(page).toHaveURL(/\/tools#token$/)

    await expect(page.locator('#token').getByText('Token Inspector')).toBeInViewport()
  })
})
