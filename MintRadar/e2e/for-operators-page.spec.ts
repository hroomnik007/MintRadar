import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'

// /for-operators (review 2026-12-15 N2): pick a mint, see the badge and copy its HTML or Markdown.

const BADGE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="20"><rect width="120" height="20" fill="#45ad8c"/></svg>'

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/badge**', route => route.fulfill({ contentType: 'image/svg+xml', body: BADGE_SVG }))
})

const field = (page: Page) => page.getByRole('combobox', { name: 'Your mint' })
const pick = async (page: Page, typed: string) => {
  await field(page).fill(typed)
  await page.getByRole('option').first().click()
}

test('nothing is chosen at first: an empty field, the badge in every state and no code to copy', async ({ page }) => {
  await page.goto('/for-operators')
  await expect(page.getByRole('heading', { level: 1, name: 'For mint operators' })).toBeVisible()
  await expect(field(page)).toHaveValue('')
  for (const name of ['92 High', '64 Moderate', '28 Low', 'Offline', 'Score pending']) {
    const img = page.getByRole('img', { name })
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
  }
  await expect(page.getByRole('button', { name: 'Copy code' })).toHaveCount(0)
  await expect(page).toHaveURL(/\/for-operators$/)
})

test('choosing a mint shows its card, the badge and the code, and the choice is in the address', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/for-operators')
  await pick(page, 'alpha.mint.example')
  await expect(page).toHaveURL(/\/for-operators\?mint=https%3A%2F%2Falpha\.mint\.example$/)
  await expect(page.getByRole('link', { name: "Open the mint's page" })).toHaveAttribute('href', '/mint/https%3A%2F%2Falpha.mint.example')
  const img = page.getByRole('img', { name: /badge of the chosen mint/ })
  await expect(img).toHaveAttribute('src', '/api/badge?url=https%3A%2F%2Falpha.mint.example')
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
  const html = '<a href="https://mintradar.org/mint/https%3A%2F%2Falpha.mint.example"><img src="https://mintradar.org/api/badge?url=https%3A%2F%2Falpha.mint.example" alt="MintRadar Reliability Score" height="20"></a>'
  await expect(page.getByLabel('Badge HTML')).toHaveText(html)
  await page.getByRole('button', { name: 'Copy code' }).click()
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(html)
  await page.getByRole('button', { name: 'Markdown' }).click()
  await expect(page.getByLabel('Badge Markdown')).toHaveText('[![MintRadar Reliability Score](https://mintradar.org/api/badge?url=https%3A%2F%2Falpha.mint.example)](https://mintradar.org/mint/https%3A%2F%2Falpha.mint.example)')
})

test('Change empties the choice and puts the focus into the field', async ({ page }) => {
  await page.goto('/for-operators?mint=' + encodeURIComponent('https://alpha.mint.example'))
  await page.getByRole('button', { name: 'Change' }).click()
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('')
  await expect(page).toHaveURL(/\/for-operators$/)
})

test('an address we do not track offers Add a mint with the address filled in', async ({ page }) => {
  await page.goto('/for-operators')
  await field(page).fill('https://new.mint.test')
  await expect(page.getByText('MintRadar does not track this address yet.')).toBeVisible()
  await page.getByRole('link', { name: 'Add a mint' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.locator('.submit-modal-input')).toHaveValue('https://new.mint.test')
})

test('a link with ?mint= opens with that mint chosen; an unknown one is ignored', async ({ page }) => {
  await page.goto('/for-operators?mint=' + encodeURIComponent('https://delta.mint.example'))
  await expect(page.getByLabel('Badge HTML')).toContainText('delta.mint.example')
  await page.goto('/for-operators?mint=' + encodeURIComponent('https://nope.example'))
  await expect(field(page)).toHaveValue('')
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

test('"Get your mint listed" opens an empty Add a mint dialog on the Mints page', async ({ page }) => {
  await page.goto('/for-operators')
  await page.getByRole('link', { name: 'Get your mint listed' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('dialog', { name: /Add a mint/i })).toBeVisible()
  await expect(page.locator('.submit-modal-input')).toHaveValue('')
})
