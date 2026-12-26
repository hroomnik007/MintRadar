import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_MINTS } from './fixtures/mocks'

// The Mint field of the Stuck payment check (owner, 2026-12-26): src/components/MintCombobox.tsx.

const ALPHA = MOCK_MINTS[0]!.url
const field = (page: Page) => page.getByTestId('stuck-payment-check').getByRole('combobox', { name: 'Mint' })
const list = (page: Page) => page.getByRole('listbox', { name: 'Tracked mints' })

async function open(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height })
  await mockRelays(page)
  await installApiMocks(page)
  await page.goto('/tools#stuck-payment')
  // The field is there only for a payment whose pasted text does not name the mint.
  await page.getByRole('textbox', { name: 'Payment details or quote ID' }).fill('019b5a3e-7c1d-7e42-9a60-3f5b8c21d704')
  await expect(field(page)).toBeVisible()
}

for (const [width, height] of [[390, 520], [320, 480], [1280, 800]] as const) {
  test(`${width}px: the list opens under the field, solid, inside the screen and clear of the navbar`, async ({ page }) => {
    await open(page, width, height) // the phone heights are what the keyboard leaves
    await field(page).click()
    await expect(list(page)).toBeVisible()
    await expect.poll(async () => { const b = (await list(page).boundingBox())!; return b.y + b.height }).toBeLessThanOrEqual(height)
    const input = (await field(page).boundingBox())!
    const box = (await list(page).boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(input.y + input.height)
    expect(input.y).toBeGreaterThanOrEqual(50)
    expect(await list(page).evaluate(el => getComputedStyle(el).backgroundColor)).toMatch(/^rgb\(/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })
}

test('typing narrows the list by name, a tap fills in the address and closes it', async ({ page }) => {
  await open(page, 390, 520)
  await field(page).pressSequentially('alph')
  await expect(list(page).getByRole('option')).toHaveCount(1)
  await expect(list(page).locator('.mint-combo-icon')).toHaveCount(1)
  await list(page).getByRole('option', { name: 'Alpha Mint' }).click()
  await expect(field(page)).toHaveValue(ALPHA)
  await expect(list(page)).toHaveCount(0)
  // Opened again, the chosen mint does not hide the others.
  await field(page).click()
  expect(await list(page).getByRole('option').count()).toBeGreaterThan(1)
  await expect(list(page).getByRole('option', { selected: true })).toHaveCount(1)
})

test('a whole tracked address closes the list, so it does not cover the button below', async ({ page }) => {
  await open(page, 390, 844)
  await field(page).click()
  await expect(list(page)).toBeVisible()
  await field(page).fill(ALPHA)
  await expect(list(page)).toHaveCount(0)
})

test('keyboard: arrows and Enter choose without sending the form, Escape and leaving the field close the list', async ({ page }) => {
  await open(page, 1280, 800)
  await field(page).focus()
  await expect(list(page)).toHaveCount(0)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(field(page)).toHaveAttribute('aria-activedescendant', /-0$/)
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue(ALPHA)
  await expect(field(page)).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Escape')
  await expect(list(page)).toHaveCount(0)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Tab')
  await expect(list(page)).toHaveCount(0)
})
