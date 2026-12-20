import { test, expect } from '@playwright/test'
import { installApiMocks } from './fixtures/mocks'

test.beforeEach(async ({ page }) => { await installApiMocks(page) })

test('"/" on a page without a search field opens the palette, Enter opens the mint, Escape closes it', async ({ page }) => {
  await page.goto('/learn')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.keyboard.press('/')
  const dialog = page.getByTestId('mint-search-palette')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('combobox')).toBeFocused()
  await dialog.getByRole('combobox').fill('a')
  await expect(dialog.getByRole('option').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await page.keyboard.press('/')
  await page.getByRole('combobox', { name: /Search mints/ }).fill('a')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/mint\//)
})

test('the Mints list keeps focusing its own field on "/"', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('[data-search-input]')).toBeVisible()
  await page.keyboard.press('/')
  await expect(page.getByTestId('mint-search-palette')).toHaveCount(0)
  await expect(page.locator('[data-search-input]')).toBeFocused()
})

test('phone: the menu has a "Search mints" row that opens the palette', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/learn')
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Search mints' }).click()
  await expect(page.getByTestId('mint-search-palette')).toBeVisible()
})

test('Learn: a module whose end was seen is marked read on the list, kept in this browser', async ({ page }) => {
  await page.goto('/learn/cashu-basics')
  const next = page.getByRole('button', { name: /Next, module 2/ })
  await expect(next).toBeVisible()
  await expect.poll(async () => { await page.mouse.wheel(0, 4000); return page.evaluate(() => localStorage.getItem('mintradar-learn-read')) }, { timeout: 10000 }).toContain('cashu-basics')
  await page.goto('/learn')
  await expect(page.getByTestId('learn-progress')).toHaveText('1 of 5 modules read.')
})
