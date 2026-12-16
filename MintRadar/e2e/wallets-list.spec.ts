import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'

// The Wallets page is a plain list rendered from src/constants/wallets.ts.
// eNuts was removed (enuts.cash was down, so the card linked nowhere).
test('Wallets page lists wallets and no longer includes eNuts', async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  await page.goto('/wallets')
  await page.waitForSelector('.wallet-card')

  await expect(page.getByText('eNuts', { exact: true })).toHaveCount(0)
  await expect(page.locator('.wallet-card', { hasText: 'Macadamia' })).toHaveCount(1)
  await expect(page.locator('.wallet-card', { hasText: 'Agicash' })).toHaveCount(1)
})

test('Nutshell lives in a "Run your own mint" subsection, not the main wallet grid', async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  await page.goto('/wallets')
  await page.waitForSelector('.wallet-card')

  // Main grid: 10 consumer wallets (0xChat added 2026-12-16), no Nutshell, no point-of-sale app.
  const mainGrid = page.locator('.wallets-grid').first()
  await expect(mainGrid.locator('.wallet-card')).toHaveCount(10)
  await expect(mainGrid.locator('.wallet-card', { hasText: 'Numo' })).toHaveCount(0)
  await expect(page.locator('.wallets-merchants .wallets-selfhost-row dt')).toHaveText(['Numo'])
  await expect(page.getByTestId('wallets-nostr-note')).toContainText('NIP-60')
  await expect(mainGrid.locator('.wallet-card', { hasText: 'Nutshell' })).toHaveCount(0)

  // Self-host section below the grid: one panel of rows since the 2026-11-19 redesign (Nutshell, cdk-mintd).
  const selfHost = page.locator('.wallets-selfhost:not(.wallets-merchants)')
  await expect(selfHost.getByText('Run your own mint')).toBeVisible()
  await expect(selfHost.locator('.wallets-selfhost-row dt')).toHaveText(['Nutshell', 'cdk-mintd'])
  await expect(selfHost.locator('.wallets-selfhost-row', { hasText: 'Nutshell' }).getByRole('link')).toHaveAttribute('href', 'https://github.com/cashubtc/nutshell')
})

test('platform label is not duplicated (icon on the left, chips on the right only)', async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  await page.goto('/wallets')
  await page.waitForSelector('.wallet-card')

  // The old standalone caps label next to the icon is gone.
  await expect(page.locator('.wallet-platform-label')).toHaveCount(0)

  // Minibits (Android + iOS) shows "Android" exactly once on its card.
  const card = page.locator('.wallet-card', { hasText: 'Minibits' })
  const androidCount = await card.getByText('Android', { exact: true }).count()
  expect(androidCount).toBe(1)
  await expect(card.locator('.wallet-platform-tag', { hasText: 'Android' })).toHaveCount(1)
})

// Since 2026-12-16 Cashu.me is web + Android + iOS, so the card links cashu.me (it offers all three); Learn Module 4
// still links the browser wallet, wallet.cashu.me.
test('the Cashu.me card links cashu.me with three platforms; Learn Module 4 links the web wallet', async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  await page.goto('/wallets')
  await page.waitForSelector('.wallet-card')

  const card = page.locator('.wallet-card', { hasText: 'Cashu.me' })
  await expect(card).toHaveCount(1)
  await expect(card).toHaveAttribute('href', 'https://cashu.me')
  await expect(card.locator('.wallet-platform-tag')).toHaveText(['Web', 'Android', 'iOS'])

  await page.goto('/learn/getting-started-with-a-wallet')
  const link = page.locator('.learn-content a[href*="cashu.me"]')
  await expect(link).toHaveCount(1)
  await expect(link).toHaveAttribute('href', 'https://wallet.cashu.me')
})

// 2026-11-19 redesign: alphabetical (an order that cannot be read as a ranking) and a platform filter.
test('wallets are in alphabetical order and the platform filter keeps only that platform', async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  await page.goto('/wallets')
  await page.waitForSelector('.wallet-card')
  const names = await page.locator('.wallets-grid .wallet-name').allTextContents()
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })))
  await page.getByRole('button', { name: 'iOS', exact: true }).click()
  await expect(page.getByRole('button', { name: 'iOS', exact: true })).toHaveAttribute('aria-pressed', 'true')
  const cards = page.locator('.wallets-grid .wallet-card')
  expect(await cards.count()).toBeGreaterThan(0)
  for (const tags of await cards.evaluateAll(els => els.map(e => [...e.querySelectorAll('.wallet-platform-tag')].map(t => t.textContent)))) {
    expect(tags).toContain('iOS')
  }
  await page.getByRole('button', { name: 'All', exact: true }).click()
  await expect(cards).toHaveCount(names.length)
})
