import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'

// /for-operators (review 2026-12-15 N2): pick a mint, see the badge and copy its HTML or Markdown.

const BADGE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="20"><rect width="120" height="20" fill="#45ad8c"/></svg>'

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/badge**', route => route.fulfill({ contentType: 'image/svg+xml', body: BADGE_SVG }))
})

test('choosing a mint shows the badge and the snippets, and the choice is in the address', async ({ page }) => {
  await page.goto('/for-operators')
  await expect(page.getByRole('heading', { level: 1, name: 'For mint operators' })).toBeVisible()
  // O1 (2026-12-22): the most reliable mint is the example until one is chosen; the address stays bare.
  await expect(page.getByTestId('ops-badge')).toContainText('Example, choose your own mint above')
  await expect(page).toHaveURL(/\/for-operators$/)
  await page.getByLabel('Your mint', { exact: true }).selectOption('https://delta.mint.example')
  await expect(page.getByTestId('ops-badge')).toContainText('Preview')
  await page.getByLabel('Your mint', { exact: true }).selectOption('https://alpha.mint.example')
  await expect(page).toHaveURL(/\/for-operators\?mint=https%3A%2F%2Falpha\.mint\.example$/)
  const img = page.getByRole('img', { name: /badge of the chosen mint/ })
  await expect(img).toHaveAttribute('src', '/api/badge?url=https%3A%2F%2Falpha.mint.example')
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
  await expect(page.getByTestId('ops-badge')).toContainText(
    '<a href="https://mintradar.org/mint/https%3A%2F%2Falpha.mint.example"><img src="https://mintradar.org/api/badge?url=https%3A%2F%2Falpha.mint.example" alt="MintRadar Reliability Score" height="20"></a>',
  )
  await expect(page.getByTestId('ops-badge')).toContainText('[![MintRadar Reliability Score](https://mintradar.org/api/badge?url=https%3A%2F%2Falpha.mint.example)](https://mintradar.org/mint/https%3A%2F%2Falpha.mint.example)')
})

test('a link with ?mint= opens with that mint chosen; an unknown one is ignored', async ({ page }) => {
  await page.goto('/for-operators?mint=' + encodeURIComponent('https://delta.mint.example'))
  await expect(page.getByLabel('Your mint', { exact: true })).toHaveValue('https://delta.mint.example')
  await expect(page.getByTestId('ops-badge')).toBeVisible()
  await page.goto('/for-operators?mint=' + encodeURIComponent('https://nope.example'))
  await expect(page.getByLabel('Your mint', { exact: true })).not.toHaveValue('https://delta.mint.example')
  await expect(page.getByTestId('ops-badge')).toContainText('Example, choose your own mint above')
  await expect(page.getByTestId('ops-badge')).not.toContainText('nope.example')
})

for (const width of [1280, 390, 320]) {
  test(`no sideways scroll at ${width}px with a badge chosen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/for-operators?mint=' + encodeURIComponent('https://alpha.mint.example'))
    await expect(page.getByTestId('ops-badge')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  })
}

test('"Add a mint" opens the Add a mint dialog on the Mints page', async ({ page }) => {
  await page.goto('/for-operators')
  await page.getByRole('link', { name: 'Add a mint' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('dialog', { name: /Add a mint/i })).toBeVisible()
})
