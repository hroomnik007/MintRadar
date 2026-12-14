import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS } from './fixtures/mocks'

// /reliable, "Most reliable right now" (2026-12-14, owner-approved mockup): the mints that pass every check, the ones one
// check short with the check they miss, the criteria folded on a phone, and the entry from Stats.
// Fixture (fixtures/mocks.ts): Alpha 400 d, Bravo 10 d (new), Charlie 120 d offline, Delta 200 d.

async function open(page: Page, width: number, rows = MOCK_KNOWN_MINTS) {
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/mints/known', route => route.fulfill({ json: rows }))
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/reliable')
  await expect(page.getByRole('heading', { level: 1, name: 'Most reliable right now' })).toBeVisible()
}

test('pass list ranked by score, "Almost there" names the missing check', async ({ page }) => {
  const rows = MOCK_KNOWN_MINTS.map(m => (m.name === 'Delta Mint' ? { ...m, auditCzBlamed: 2, auditCzTotal: 12 } : m))
  await open(page, 1440, rows)
  const pass = page.getByTestId('rl-pass-row')
  await expect(pass).toHaveCount(1)
  await expect(pass.first()).toContainText('Alpha Mint')
  await expect(pass.first()).toContainText('100 / 100')
  const almost = page.getByTestId('rl-almost-row')
  await expect(almost).toHaveCount(2)
  await expect(almost.filter({ hasText: 'Delta Mint' })).toContainText("2 of 12 test swaps failed on the mint's side this week")
  await expect(almost.filter({ hasText: 'Bravo Mint' })).toContainText(/Tracked for \d+ days, needs 14/)
  // Offline Charlie is on neither list.
  await expect(page.locator('.rl-page')).not.toContainText('Charlie Mint')
  await expect(page.getByText(/1 of 4 tracked mints pass/)).toBeVisible()
  await pass.first().click()
  await expect(page).toHaveURL(/\/mint\//)
})

test('criteria: open on desktop, folded on a phone and opened with one tap', async ({ page }) => {
  await open(page, 1440)
  const details = page.locator('details.rl-criteria')
  await expect(details).toHaveAttribute('open', '')
  await expect(details.locator('.rl-check')).toHaveCount(5)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(details).not.toHaveAttribute('open', '')
  await expect(details.locator('.rl-check').first()).toBeHidden()
  await details.locator('summary').click()
  await expect(details.locator('.rl-check').first()).toBeVisible()
})

for (const width of [390, 320]) {
  test(`${width} px: no horizontal overflow`, async ({ page }) => {
    await open(page, width)
    await expect(page.getByTestId('rl-pass-row').first()).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

test('the Most reliable title on Stats opens the page', async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  await page.goto('/stats')
  await page.getByRole('link', { name: 'Most reliable', exact: true }).click()
  await expect(page).toHaveURL(/\/reliable$/)
  await expect(page).toHaveTitle('Most reliable Cashu mints right now | MintRadar')
})
