import { test, expect, type Page } from '@playwright/test'
import { installTooltipMocks, mintPath, ALPHA, NEW_MINT, OPERATOR_MINT } from './fixtures/tooltipStates'
import { openWatchlist, mockNotifyApi } from './fixtures/watchlistNotify'
import { mockRelays, installApiMocks } from './fixtures/mocks'

// Explanations that used to live only in a tooltip (or nowhere) are visible text now: "Capped
// at 75" under a new mint's score and the Operator note above the reviews. Each one shows where it belongs, only when it
// applies, and fits at 320 / 390 / 1440 px without widening the page or being cut. The More alerts note was a visible
// line from 2026-10-14 and is behind an ⓘ after the switches since 2026-12-11 (owner: the open card grew too tall). The
// Keysets hint was a visible line too and is an ⓘ after the title again since review 2026-12-19 (X5, owner).

const VIEWPORTS = [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 1440, height: 900 }]

async function expectInside(page: Page, inner: string, outer: string) {
  const [i, o] = await Promise.all([page.locator(inner).first().boundingBox(), page.locator(outer).first().boundingBox()])
  expect(i, inner).not.toBeNull(); expect(o, outer).not.toBeNull()
  expect(i!.x).toBeGreaterThanOrEqual(o!.x - 0.5)
  expect(i!.x + i!.width).toBeLessThanOrEqual(o!.x + o!.width + 0.5)
}
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

for (const vp of VIEWPORTS) {
  test.describe(`${vp.width}px`, () => {
    test.use({ viewport: vp })

    test('Keysets: the explanation is an ⓘ after the title, no line under it', async ({ page }) => {
      await installTooltipMocks(page)
      await page.goto(mintPath(ALPHA, '#overview'))
      const panel = page.locator('.md-keysets-at-overview') // every width since the 2026-11-19 redesign
      await expect(panel.locator('.md-panel-title')).toBeVisible()
      await expect(panel.locator('.md-panel-hint')).toHaveCount(0)
      await expect(panel.locator('.md-panel-title [data-tooltip-trigger]')).toHaveCount(1)
      expect(await noSideScroll(page)).toBe(true)
    })

    test('New mint: "Capped at 75" in the score panel, the badge tooltip is shorter', async ({ page }) => {
      await installTooltipMocks(page)
      await page.goto(mintPath(NEW_MINT, '#overview'))
      await expect(page.locator('.md-tabs')).toBeVisible()
      // Phones: the same rows are in the "How it is made" dialog (D1, 2026-12-22).
      const phone = vp.width <= 768
      const scope = phone ? '[role="dialog"]' : '.md-reliability-panel'
      if (phone) await page.locator('.md-sc-score-link').click()
      const note = page.locator(`${scope} .rb-new-note`)
      await expect(note).toHaveText('Capped at 75 for the first 30 days (new mint).')
      await expectInside(page, `${scope} .rb-new-note`, scope)
      if (phone) await page.keyboard.press('Escape')
      const badge = page.locator('.md-name [data-tooltip-trigger]', { hasText: 'New' })
      await badge.hover()
      await expect(page.getByRole('tooltip')).toHaveText('Reliability Score capped at 75 for the first 30 days.')
      expect(await noSideScroll(page)).toBe(true)
    })

    test('an older mint has no cap note', async ({ page }) => {
      await installTooltipMocks(page)
      await page.goto(mintPath(ALPHA, '#overview'))
      await expect(page.locator('.md-tabs')).toBeVisible()
      await expect(page.locator('.rb-new-note')).toHaveCount(0)
    })

    test('Reviews: the Operator note is visible text, only when an operator review is listed; the badge has no tooltip', async ({ page }) => {
      await installTooltipMocks(page)
      await page.goto(mintPath(OPERATOR_MINT, '#reviews'))
      await expect(page.locator('.review-operator-badge')).toBeVisible()
      const note = page.locator('.reviews-disclaimer', { hasText: 'Operator:' })
      await expect(note).toHaveText('Operator: a key that is both listed as the mint\'s Nostr contact and the author of its NIP-87 announcement. Reviews from such a key are not counted.')
      await expect(page.locator('[data-tooltip-trigger] .review-operator-badge')).toHaveCount(0)
      expect(await note.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true)
      expect(await noSideScroll(page)).toBe(true)
      // the Community Rating tile's tooltip says the Reviews tab still lists it
      await page.locator('.operator-excluded-info').hover()
      await expect(page.getByRole('tooltip')).toContainText('The Reviews tab still lists it, marked Operator.')
    })

    test('Reviews of a mint without an operator review: no Operator note', async ({ page }) => {
      await installTooltipMocks(page)
      await page.goto(mintPath(ALPHA, '#reviews'))
      await expect(page.locator('.reviews-filter-chip').first()).toBeVisible()
      await expect(page.getByText('Operator:')).toHaveCount(0)
    })

    test('Watchlist: the note on the alerts is an ⓘ after the switches, only while the card is open', async ({ page }) => {
      await mockRelays(page); await installApiMocks(page); await mockNotifyApi(page)
      await openWatchlist(page, { size: vp, open: false })
      const card = page.locator('.wl-grid .mint-card').first()
      const info = card.getByRole('button', { name: 'When these alerts are sent' })
      await expect(info).toHaveCount(0)
      await card.locator('.card-bell').click()
      await expect(info).toBeVisible()
      await expect(card.locator('.notify-more-note')).toHaveCount(0)
      const [i, c] = await Promise.all([info.boundingBox(), card.boundingBox()])
      expect(i!.x).toBeGreaterThanOrEqual(c!.x - 0.5)
      expect(i!.x + i!.width).toBeLessThanOrEqual(c!.x + c!.width + 0.5)
      await info.click()
      await expect(page.getByRole('tooltip')).toHaveText("Failed: half or more of the last 7 days' swaps failed because of the mint. Outdated: 2+ minor versions behind. Stop: NUT-04 or NUT-05 turned off. At most one message per 12 h (failed swaps) or 24 h (others).")
      expect(await noSideScroll(page)).toBe(true)
      await card.locator('.card-bell').click()
      await expect(info).toHaveCount(0)
    })
  })
}
