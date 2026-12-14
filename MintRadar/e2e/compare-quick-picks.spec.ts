import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS } from './fixtures/mocks'

// Compare picker quick picks (2026-12-14, owner-approved mockup): one chip at a time re-orders or narrows the list;
// nothing is picked for the visitor. Fixture: Alpha (base, sat), Bravo (sat + usd), Delta (sat) online; Charlie offline.

async function openPicker(page: Page, width: number) {
  await mockRelays(page)
  await installApiMocks(page)
  const rows = MOCK_KNOWN_MINTS.map(m => (m.name === 'Delta Mint' ? { ...m, reviewCount: 40, latencyMedian24hMs: 20 } : m))
  await page.route('**/api/mints/known', route => route.fulfill({ json: rows }))
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/')
  await page.locator('.mint-card', { hasText: 'Alpha Mint' }).locator('button.card-compare-btn').click()
  await expect(page.getByText(/^Compare with /)).toBeVisible()
}

const names = (page: Page) => page.getByRole('listbox', { name: 'Mints to compare' }).getByRole('option').locator('.md-picker-name').allTextContents()

for (const width of [1280, 390]) {
  test(`${width}px: chips re-order or narrow the list, one at a time, and select nothing`, async ({ page }) => {
    await openPicker(page, width)
    const group = page.getByRole('group', { name: 'Quick picks' })
    const top = group.getByRole('button', { name: 'Top score' })
    await expect(top).toHaveAttribute('aria-pressed', 'true')
    // No watched mint in a fresh session: no "My watchlist" chip.
    await expect(group.getByRole('button', { name: 'My watchlist' })).toHaveCount(0)
    await group.getByRole('button', { name: 'Lowest latency' }).click()
    await expect(group.getByRole('button', { name: 'Lowest latency' })).toHaveAttribute('aria-pressed', 'true')
    await expect(top).toHaveAttribute('aria-pressed', 'false')
    expect((await names(page))[0]).toBe('Delta Mint')
    await group.getByRole('button', { name: 'Most reviewed' }).click()
    expect((await names(page))[0]).toBe('Delta Mint')
    await group.getByRole('button', { name: 'Same units' }).click()
    expect((await names(page)).sort()).toEqual(['Bravo Mint', 'Delta Mint'])
    await expect(page.locator('.md-picker-item.checked')).toHaveCount(0)
    await expect(page.locator('.md-picker-confirm')).toBeDisabled()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}
