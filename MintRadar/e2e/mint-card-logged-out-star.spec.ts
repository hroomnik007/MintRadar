import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'
import { nsecWay } from './fixtures/loginDialog'
import { flush } from './fixtures/settle'

test.describe('MintCard — watch star while logged out', () => {
  test.beforeEach(async ({ page }) => {
    await mockRelays(page)
    await installApiMocks(page)
    await page.goto('/?status=all')
    await expect(page.locator('.mint-grid .mint-card')).toHaveCount(4)
  })

  test('outline star is visible and opens the login prompt', async ({ page }) => {
    const star = page.locator('.mint-grid .mint-card', { hasText: 'Alpha Mint' }).locator('.card-star')
    await expect(star).toBeVisible()
    await expect(star).toHaveAttribute('aria-label', 'Add Alpha Mint to watchlist')
    await expect(star).toHaveAttribute('aria-pressed', 'false')
    await expect(star).not.toHaveClass(/ on/)

    await star.click()
    const dialog = page.getByRole('dialog', { name: 'Log in to watch Alpha Mint' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('It goes on your watchlist as soon as you are in.')

    // Closing the dialog forgets the mint: the next login adds nothing.
    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(dialog).toHaveCount(0)
    await page.getByRole('button', { name: 'Log in', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Log in with Nostr' })).toBeVisible()
    await nsecWay(page).click()
    await page.locator('.nostr-nsec-input').fill('0'.repeat(63) + '1')
    await page.getByRole('button', { name: 'Connect' }).click()
    await expect(page.locator('.navbar-profile')).toBeVisible()
    await flush(page)
    await expect(star).toHaveAttribute('aria-pressed', 'false')
  })

  test('the mint is on the watchlist right after the login', async ({ page }) => {
    const star = page.locator('.mint-grid .mint-card', { hasText: 'Alpha Mint' }).locator('.card-star')
    await star.click()
    await nsecWay(page).click()
    await page.locator('.nostr-nsec-input').fill('0'.repeat(63) + '1')
    await page.getByRole('button', { name: 'Connect' }).click()
    await expect(page.locator('.navbar-profile')).toBeVisible()
    await expect(star).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.mint-grid .card-star.on')).toHaveCount(1)
  })
})
