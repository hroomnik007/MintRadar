import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_MINTS } from './fixtures/mocks'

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

const ALPHA = 'https://alpha.mint.example'

async function openTab(page: import('@playwright/test').Page, hash: string, width = 1440) {
  await mockRelays(page)
  await installApiMocks(page)
  await page.setViewportSize({ width, height: 900 })
  await page.goto(`/mint/${encodeURIComponent(ALPHA)}#${hash}`)
  await expect(page.locator('.md-tabs')).toBeVisible()
}

for (const width of [1440, 390, 320]) {
  test(`HI1 @ ${width}: the period stands above the figures, the figures choose the metric; the chart head has no switch`, async ({ page }) => {
    await openTab(page, 'history', width)
    const bar = page.locator('.md-hist-bar')
    await expect(bar.getByRole('group', { name: 'Period' })).toBeVisible()
    await expect(bar.getByRole('group', { name: 'Metric' })).toHaveCount(0)
    // D2 (2026-12-22): the first three figures are the switch.
    const figs = page.getByRole('group', { name: 'Metric' })
    await expect(figs.getByRole('button', { pressed: true })).toHaveCount(1)
    await figs.locator('.md-hist-fig-btn', { hasText: 'Average uptime' }).click()
    await expect(figs.getByRole('button', { pressed: true })).toContainText('Average uptime')
    await expect(page.locator('.md-hist-chart')).toContainText(/^Uptime/)
    await expect(page.locator('.md-hist-chart').getByRole('group', { name: 'Metric' })).toHaveCount(0)
    await bar.getByRole('button', { name: '7 days' }).click()
    await expect(page.getByTestId('outage-tile-count').locator('.md-hist-fig-label')).toHaveText(/^Outages? in 7 days$/)
    await bar.getByRole('button', { name: '30 days' }).click()
    await expect(page.getByTestId('outage-tile-count').locator('.md-hist-fig-label')).toHaveText(/^Outages? in 30 days$/)
    // HI2: the All · Outages · Software switch (shown when both kinds exist) never widens the page
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })

  if (width === 320) continue
  test(`NU1 @ ${width}: What works first, 14 NUT chips, descriptions closed; a chip opens the NUT modal`, async ({ page }) => {
    await openTab(page, 'nuts', width)
    const titles = await page.locator('.md-nuts .md-panel-title').allInnerTexts()
    expect(titles[0]).toBe('What works with this mint')
    await expect(page.locator('.nut-chip')).toHaveCount(14)
    await expect(page.locator('.nut-describe')).not.toHaveAttribute('open', /.*/)
    await expect(page.locator('.nut-card').first()).toBeHidden()
    await page.locator('.nut-chip', { hasText: 'NUT-07' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
  })
}
// RE1 is covered by copy-buttons.spec.ts (the ⋯ menu), mint-detail-review-filters.spec.ts (10 + Show 10 more) and review-comment-typography.spec.ts.

// Owner notes 2026-12-16 evening: opening "What each NUT does" scrolls the list into view; a wallet card (one link) never
// underlines its text on hover.
for (const width of [1440, 390]) {
  test(`${width}px: opening "What each NUT does" scrolls its rows into view`, async ({ page }) => {
    await mockRelays(page)
    await installApiMocks(page)
    await page.setViewportSize({ width, height: width > 500 ? 900 : 844 })
    await page.goto(`/mint/${encodeURIComponent(MOCK_MINTS[0]!.url)}`)
    await page.locator('.md-tab', { hasText: 'NUTs' }).click()
    const details = page.locator('.nut-describe')
    await details.locator('summary').scrollIntoViewIfNeeded()
    const before = await page.evaluate(() => scrollY)
    await details.locator('summary').click()
    await expect.poll(() => details.evaluate(e => Math.round(e.getBoundingClientRect().top))).toBeLessThan(120)
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(before)
  })
}

test('a wallet card does not underline its text on hover', async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/wallets')
  const card = page.locator('.wallet-card').first()
  await card.hover()
  expect(await card.evaluate(e => getComputedStyle(e).textDecorationLine)).toBe('none')
})
