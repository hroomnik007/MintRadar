import { test, expect } from '@playwright/test'
import { installApiMocks } from './fixtures/mocks'

test('For wallets: "Try it" runs the quick-start request and lists three mints', async ({ page }) => {
  await installApiMocks(page)
  let calls = 0
  await page.route('**/api/v1/wallets/mints**', r => {
    calls++
    return r.fulfill({ json: { count: 5, mints: [1, 2, 3, 4, 5].map(i => ({ url: `https://m${i}.example`, name: `M${i}`, score: 90 + i, uptime24hPct: 100 })) } })
  })
  await page.goto('/for-wallets')
  const box = page.getByTestId('wallet-try-it')
  await expect(box).toBeVisible()
  expect(calls).toBe(0)
  await box.getByRole('button', { name: 'Try it' }).click()
  await expect(box.locator('li')).toHaveCount(3)
  await expect(box).toContainText('5 mints returned')
  expect(calls).toBe(1)
})
