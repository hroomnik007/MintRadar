import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'

// Owner-approved review 2026-12-16 (second round, artifact WzgoLDRrDeVCpE7KU3zU9M).

test('FM1: each Find my mint result has its picture, "Mint QR" (the Add to wallet dialog) and "Copy URL"', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await mockRelays(page)
  await installApiMocks(page)
  await page.route(/\/v1\/info$/, r => r.fulfill({ json: { name: 'Mint', nuts: {} } }))
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/tools')
  await page.getByRole('radio', { name: 'SAT', exact: true }).click()
  await page.locator('.wizard-opt', { hasText: 'Small' }).click()
  await page.locator('.wizard-opt', { hasText: 'Reliable' }).click()
  await page.getByRole('button', { name: /Find my mint/ }).click()
  const row = page.locator('.wizard-rec-row').first()
  await expect(row).toBeVisible({ timeout: 20_000 })
  await expect(row.locator('.wizard-rec-name-row > :first-child')).toBeVisible() // the mint's picture or its monogram
  await expect(row.getByRole('link', { name: /Open in Cashu\.me/ })).toHaveCount(0)
  const name = (await row.locator('.wizard-rec-name').textContent())!.trim()
  await row.getByRole('button', { name: `Mint QR: ${name}` }).click()
  const dialog = page.getByRole('dialog', { name: 'Add to wallet' })
  await expect(dialog).toBeVisible()
  const url = (await dialog.getByTestId('qr-modal-url').textContent())!.replace(/\s/g, '')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  const copy = row.getByRole('button', { name: `Copy URL: ${name}` })
  await copy.click()
  await expect(copy).toHaveText('Copied')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url)
})
