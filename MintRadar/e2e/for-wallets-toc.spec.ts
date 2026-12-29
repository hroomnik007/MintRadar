import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'

// /for-wallets table of contents (components/DocToc.tsx): stable anchors,
// smooth in-page jumps that focus the heading and mark the entry with
// aria-current, and on phones (≤640px) a folding "On this page" button.

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
})

const toc = (page: Page) => page.getByRole('navigation', { name: 'On this page' })

async function expectLinksMatchHeadings(page: Page) {
  const hrefs = await toc(page).locator('a').evaluateAll(els => els.map(e => e.getAttribute('href') ?? ''))
  expect(hrefs.length).toBeGreaterThanOrEqual(8)
  for (const href of hrefs) {
    const id = href.split('#')[1]!
    expect(id).toMatch(/^[a-z0-9-]+$/)
    await expect(page.locator(`main h2[id="${id}"]`)).toHaveCount(1)
  }
}

async function expectHeadingClear(page: Page, id: string) {
  const h2 = page.locator(`h2[id="${id}"]`)
  // A folded section: the link opens it and the focus is on its row, so Enter closes it again.
  const summary = page.locator('summary', { has: h2 })
  if (await summary.count()) {
    await expect(summary).toBeFocused()
    await expect(page.locator('details.doc-fold[open]', { has: h2 })).toHaveCount(1)
  } else await expect(h2).toBeFocused()
  // Wait for the (smooth) scroll to settle, then check nothing sticky covers it.
  await expect.poll(async () => h2.evaluate(el => Math.round(el.getBoundingClientRect().top)), { timeout: 4000 })
    .toBeLessThan(400)
  await page.waitForTimeout(800)
  const { top, coveredBy } = await h2.evaluate(el => {
    const r = el.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + 4, r.top + r.height / 2)
    return { top: r.top, coveredBy: hit && !el.contains(hit) ? hit.className : null }
  })
  expect(top).toBeGreaterThanOrEqual(0)
  expect(coveredBy).toBeNull()
}

test.describe('For wallets table of contents', () => {
  test('desktop: every entry links to a stable heading id; a click jumps, focuses and marks it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/for-wallets')
    await expect(toc(page)).toBeVisible()
    await expectLinksMatchHeadings(page)
    // The fold button is a phone-only control.
    await expect(page.locator('.doc-toc-toggle')).toBeHidden()

    const link = toc(page).getByRole('link', { name: 'AI agents (MCP)' })
    await link.click()
    await expect(page).toHaveURL(/#mcp$/)
    await expect(link).toHaveAttribute('aria-current', 'location')
    await expect(toc(page).locator('a[aria-current]')).toHaveCount(1)
    await expectHeadingClear(page, 'mcp')
  })

  test('mobile 390: the list folds behind "On this page"; open, jump, Escape', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/for-wallets')
    const toggle = page.locator('.doc-toc-toggle')
    await expect(toggle).toBeVisible()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    const listId = await toggle.getAttribute('aria-controls')
    expect(listId).toBeTruthy()
    const list = page.locator(`[id="${listId}"]`)
    await expect(list).toBeHidden()

    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(list).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(toggle).toBeFocused()

    await toggle.click()
    await expectLinksMatchHeadings(page)
    await list.getByRole('link', { name: 'Fields' }).click()
    await expect(page).toHaveURL(/#response$/)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(toggle).toContainText('Fields')
    await expectHeadingClear(page, 'response')

    const sw = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(sw).toBeLessThanOrEqual(391)
  })

  test('reduced motion: the jump is instant', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/for-wallets')
    await toc(page).getByRole('link', { name: 'What changed' }).click()
    const top = await page.locator('h2#stability').evaluate(el => el.getBoundingClientRect().top)
    expect(top).toBeGreaterThanOrEqual(0)
    expect(top).toBeLessThan(200)
  })

  for (const [width, max] of [[1280, 7500], [390, 10500]] as const) {
    test(`${width}px: Nostr, MCP and Docs are folded; a direct link opens only its own`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/for-wallets')
      await expect(page.locator('details.doc-fold')).toHaveCount(3)
      await expect(page.locator('details.doc-fold[open]')).toHaveCount(0)
      await expect(page.getByTestId('request-privacy')).toBeVisible() // a privacy note is never folded away
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(max)
      await expect(page.getByTestId('recommend-deprecation')).toBeVisible() // a coming removal is never folded away either
      await page.locator('summary', { hasText: 'Signed health assertions' }).click()
      // The text of the early-version note runs as text: it was laid out as 14 columns once.
      const note = (await page.getByTestId('early-version-notice').boundingBox())!
      expect(note.height).toBeLessThan(width === 390 ? 330 : 160)

      await page.goto('/')
      await page.goto('/for-wallets#mcp')
      await expect(page.locator('details.doc-fold[open]')).toHaveCount(1)
      await expect(page.getByTestId('mcp-tools')).toBeVisible()
      await expectHeadingClear(page, 'mcp')

      // An id that was a section of its own before 2026-12-29 still works.
      await page.goto('/')
      await page.goto('/for-wallets#filters')
      await expect(page.locator('tr[data-param]').first()).toBeVisible()
    })
  }

  test('scrolling by hand updates the marked entry', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/for-wallets')
    await page.locator('h2#response').evaluate(el => el.scrollIntoView({ block: 'start' }))
    await expect(toc(page).locator('a[aria-current="location"]')).toHaveAttribute('href', /#response$/)
  })
})
