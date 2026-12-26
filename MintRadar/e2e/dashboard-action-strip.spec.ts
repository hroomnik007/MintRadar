import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
})

test.describe('Dashboard newcomer action strip', () => {
  // Since 2026-12-16 (DH1) the status box is gone (its counts are in the line above the grid): the actions share
  // one row above the search bar. Since 2026-12-26 there are three: the Stuck payment check joined them.
  test('desktop: the three actions share one row above the search bar', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    await expect(page.locator('.mint-card').first()).toBeVisible()

    const strip = page.locator('.dash-actions')
    await expect(strip.locator('.dash-action')).toHaveCount(3)
    await expect(strip.getByRole('link', { name: 'Find a mint' })).toBeVisible()
    await expect(strip.getByRole('link', { name: 'Inspect a token' })).toBeVisible()
    await expect(strip.getByRole('link', { name: 'Check a stuck payment' })).toBeVisible()
    await expect(page.locator('.grid-score-explainer')).toHaveCount(0)

    const a = (await strip.locator('.dash-action').nth(0).boundingBox())!
    const b = (await strip.locator('.dash-action').nth(1).boundingBox())!
    const c = (await strip.locator('.dash-action').nth(2).boundingBox())!
    const searchBox = (await page.getByPlaceholder(/Search mints/).boundingBox())!
    expect(Math.abs(a.y - b.y)).toBeLessThan(2)
    expect(Math.abs(a.y - c.y)).toBeLessThan(2)
    expect(c.x).toBeGreaterThan(b.x + b.width - 1)
    expect(b.x).toBeGreaterThan(a.x + a.width - 1)
    expect(a.y + a.height).toBeLessThanOrEqual(searchBox.y + 1)
    await expect(page.locator('.dash-status')).toHaveCount(0)
  })

  // One row, as tall as with two actions (44px); at 320px a label may take two lines.
  for (const [width, maxHeight] of [[390, 44], [360, 44], [320, 48]] as const) {
    test(`mobile ${width}px: three short labels in one row above the search bar, no label cut off`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 })
      await page.goto('/')
      await expect(page.locator('.mint-card').first()).toBeVisible()

      const strip = page.locator('.dash-actions')
      for (const name of ['Find a mint', 'Inspect token', 'Check payment']) {
        await expect(strip.getByRole('link', { name, exact: true })).toBeVisible()
      }
      const boxes = await strip.locator('.dash-action').evaluateAll(els => els.map(e => {
        const r = e.getBoundingClientRect(), t = e.firstElementChild!.getBoundingClientRect()
        return { x: r.x, right: r.right, y: r.y, bottom: r.bottom, height: r.height, spare: Math.min(t.left - r.left, r.right - t.right) }
      }))
      expect(boxes).toHaveLength(3)
      const searchBox = (await page.getByPlaceholder(/Search mints/).boundingBox())!
      boxes.forEach((b, i) => {
        expect(Math.abs(b.y - boxes[0]!.y)).toBeLessThan(1)
        if (i > 0) expect(b.x).toBeGreaterThan(boxes[i - 1]!.right)
        expect(b.height).toBeGreaterThanOrEqual(43.9)
        expect(b.height).toBeLessThanOrEqual(maxHeight + 0.1)
        expect(b.spare).toBeGreaterThanOrEqual(4)
        expect(b.bottom).toBeLessThanOrEqual(searchBox.y + 1)
      })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    })
  }

  test('Find a mint lands on /tools#pick with the wizard in view', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    await expect(page.locator('.mint-card').first()).toBeVisible()

    await page.getByRole('link', { name: 'Find a mint' }).click()
    await expect(page).toHaveURL(/\/tools#pick$/)

    await expect(page.locator('#pick').getByText('Find a mint for me')).toBeInViewport()
  })

  test('Inspect a token lands on /tools#token with the inspector in view', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/')
    await expect(page.locator('.mint-card').first()).toBeVisible()

    await page.getByRole('link', { name: 'Inspect a token' }).click()
    await expect(page).toHaveURL(/\/tools#token$/)

    await expect(page.locator('#token').getByText('Token Inspector')).toBeInViewport()
  })

  for (const [label, width, name] of [['desktop', 1280, 'Check a stuck payment'], ['phone', 390, 'Check payment']] as const) {
    test(`${label}: "${name}" lands on /tools#stuck-payment with the check open and in view`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      await expect(page.locator('.mint-card').first()).toBeVisible()

      await page.getByRole('link', { name, exact: true }).click()
      await expect(page).toHaveURL(/\/tools#stuck-payment$/)

      await expect(page.locator('#stuck-payment .tool-title')).toBeInViewport()
    })
  }
})
