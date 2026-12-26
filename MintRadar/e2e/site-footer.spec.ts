import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
})

test.describe('Site footer', () => {
  test('renders the copyright/open-source and API links on desktop, left-aligned row', async ({ page }) => {
    await page.goto('/')

    const footer = page.locator('footer.app-footer')
    await expect(footer).toBeVisible()

    // A2 (2026-12-22): the copyright is plain text, the repository has its own link.
    await expect(footer.locator('.app-footer-copy')).toHaveText('© 2026 MintRadar.org')
    await expect(footer.getByRole('link', { name: 'Source on GitHub' })).toHaveAttribute('href', 'https://github.com/hroomnik007/MintRadar')
    // 2026-11-27: "API" opens /for-wallets (the wallet API page), not docs/API.md on GitHub.
    await expect(footer.getByRole('link', { name: 'API' })).toHaveAttribute('href', '/for-wallets')

    await expect(footer.getByText('Reliability is a health signal, not solvency.')).toBeVisible()
    await expect(footer.getByText('Free software, MIT licence.')).toBeVisible()
  })

  // 2026-09-23: mobile-only centering + continuous-text pass. Row 1 (links) is centered;
  // row 2 flows as one continuous sentence with a visible "·" separator (not stacked into
  // two independently-aligned lines — an earlier same-day fix for the "orphaned ·" bug had
  // stacked + hidden it, this supersedes that for the note row's own layout while keeping
  // the underlying fix: .app-footer-note no longer behaves as a flex row on mobile, so a
  // wrapped first sentence can no longer strand the dot + second sentence beside it).
  test.describe('mobile viewport', () => {
    for (const width of [375, 390, 414]) {
      test(`row 1 centered, row 2 flows as continuous text at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 812 })
        await page.goto('/')

        const footer = page.locator('footer.app-footer')
        await expect(footer).toBeVisible()

        // Row 1 — both links visible, in-viewport, and centered as a group.
        const linksRow = footer.locator('.app-footer-links')
        const mintradarLink = footer.getByRole('link', { name: 'Source on GitHub' })
        const apiLink = footer.getByRole('link', { name: 'API' })
        await expect(mintradarLink).toBeVisible()
        await expect(apiLink).toBeVisible()
        for (const link of [mintradarLink, apiLink]) {
          const box = await link.boundingBox()
          expect(box).not.toBeNull()
          expect(box!.x).toBeGreaterThanOrEqual(0)
          expect(box!.x + box!.width).toBeLessThanOrEqual(width)
        }
        const linksBox = await linksRow.boundingBox()
        expect(linksBox).not.toBeNull()
        const linksCenter = linksBox!.x + linksBox!.width / 2
        expect(Math.abs(linksCenter - width / 2)).toBeLessThan(4)

        // Row 2 — both sentences visible, and the "·" separator renders (with enough
        // spacing to actually be legible, not a 2px glyph flush against the words).
        const note = footer.locator('.app-footer-note')
        await expect(note).toHaveText('Free software, MIT licence.·Reliability is a health signal, not solvency.')
        const dot = footer.locator('.app-footer-dot')
        await expect(dot).toBeVisible()
        // The dot glyph itself is only ~2px wide — assert it has real margin around it
        // instead (a 2026-09-23 fix), so it reads as a separator rather than sitting
        // flush against the words.
        const dotMargin = await dot.evaluate((el) => {
          const cs = getComputedStyle(el)
          return parseFloat(cs.marginLeft) + parseFloat(cs.marginRight)
        })
        expect(dotMargin).toBeGreaterThan(4)
      })
    }
  })

  test('is present on other routes too (not a Dashboard-only element)', async ({ page }) => {
    await page.goto('/watchlist')
    await expect(page.locator('footer.app-footer')).toBeVisible()
  })
})
