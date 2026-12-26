import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays, loginAs, MOCK_KNOWN_MINTS } from './fixtures/mocks'
import { resize } from './fixtures/settle'
import { openAlerts } from './fixtures/watchlistNotify'

// Regression 1: the notification pills ("Goes down" / "Goes up", in the card's `.notify-strip`
// footer) must lay out identically no matter how many digits the latency value has — a wider
// value ("10450 ms" vs "88 ms") must not make some cards wrap the pills onto more lines than others.
//
// Regression 2: the pills must never ride over the right-hand `.card-reliability` column
// (the Reliability number), and the strip stays inside its card. Since the 2026-11-19 redesign the Reliability
// readout sits in the card's top row and the strip below the card foot (there is no `.card-bottom-main` any more).
// There is no Unwatch button on the card — the watch star lives in the header.

const LAT = [88, 411, 2336, 10450] // 2..5 digits
const KNOWN = MOCK_KNOWN_MINTS.slice(0, 4).map((m, i) => ({
  ...m, online: true, degraded: false, latencyMs: LAT[i], reliabilityScore: 80, uptimePct24h: 97,
}))

test('pill row is consistent across latency digit counts and never covers Reliability', async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/mints/known', r => r.fulfill({ json: KNOWN }))
  await loginAs(page)

  await page.goto('/')
  await page.waitForSelector('.mint-card')
  const watch = page.getByRole('button', { name: /^Add .+ to watchlist$/ })
  for (let want = 3; want >= 0; want--) {
    await watch.first().click()
    await expect(watch).toHaveCount(want)
  }
  await page.getByRole('link', { name: 'Watchlist' }).click()
  await expect(page.locator('.wl-grid .mint-card')).toHaveCount(4)
  await openAlerts(page)

  // Sweep the widths where card width lands in the sensitive ~300-340px band.
  for (const w of [700, 720, 1080, 1100, 1300, 1390]) {
    await resize(page, w, 900)
    const perCard = await page.evaluate(() => {
      const intersects = (a: DOMRect, b: DOMRect) =>
        a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
      return [...document.querySelectorAll('.wl-grid .mint-card')].map(card => {
        const strip = card.querySelector('.notify-strip-row') as HTMLElement
        const cardBox = card.getBoundingClientRect()
        const reliabilityFig = (card.querySelector('.card-reliability-score') ??
          card.querySelector('.card-reliability-na')) as HTMLElement
        const btns = [...card.querySelectorAll('.notify-strip button')]
        const tops = new Set(btns.map(b => Math.round(b.getBoundingClientRect().top)))
        const tr = reliabilityFig.getBoundingClientRect()
        return {
          btnRows: tops.size,
          coversReliability: btns.some(b => intersects(b.getBoundingClientRect(), tr)),
          stripInsideCard: strip.getBoundingClientRect().left >= cardBox.left - 0.5 && strip.getBoundingClientRect().right <= cardBox.right + 0.5,
        }
      })
    })

    const btnRowCounts = new Set(perCard.map(c => c.btnRows))
    // Consistency: every card wraps its buttons onto the same number of rows,
    // regardless of its latency-value digit count.
    expect(btnRowCounts.size, `button-row counts at ${w}px: ${JSON.stringify(perCard)}`).toBe(1)
    // No button's box overlaps the Reliability number, and the strip stays inside the card.
    for (const c of perCard) {
      expect(c.coversReliability, `a button covers Reliability at ${w}px: ${JSON.stringify(perCard)}`).toBe(false)
      expect(c.stripInsideCard, `notify strip leaves its card at ${w}px: ${JSON.stringify(perCard)}`).toBe(true)
    }
  }
})
