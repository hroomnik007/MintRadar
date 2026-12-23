import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_MINTS } from './fixtures/mocks'
import { avgUptimeCaption, nhiSubtitle, avgUptimeLeftOutText, NHI_REFRESH_TEXT } from '../src/utils/networkHealthIndex'
import { latencyCaption, PROBE_LOCATION } from '../src/constants/probeLocation'

// Four explanatory tooltips were removed on 2026-10-14 (Latency tile and Reliability Score card header on Mint Detail,
// "Network health index" header and "average uptime" tile on Stats). The facts they stated are visible text now:
// the Latency caption, the average-uptime caption, the gauge hint under the index header, and one muted line in the
// Reliability Score card. The captions are built from the same constants the code computes with.
// Review 2026-12-19 (X7, X8, owner): on Stats the two explanations went back into an ⓘ, this time after the words
// "average uptime" and "Network health"; the lines under the panel titles are gone. The captions stay.

const ALPHA = MOCK_MINTS[0]!.url
const triggers = (scope: ReturnType<Page['locator']>) => scope.locator('[data-tooltip-trigger]')

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
})

for (const width of [1440, 768, 390, 320]) {
  test(`Stats at ${width}px: the average-uptime and Network health explanations are one ⓘ each, captions kept`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1400 })
    await page.goto('/stats')
    await expect(page.locator('.nhi-readout')).toBeVisible()

    const tile = page.locator('.stat-card').filter({ hasText: 'average uptime' })
    await expect(tile).toHaveCount(1)
    await expect(triggers(tile)).toHaveCount(1)
    // The tile names its window; its ⓘ says who is left out.
    await expect(tile.locator('.stat-note')).toHaveText('last 24 h')
    await expect(page.locator('.stats-panel', { hasText: 'The network right now' }).locator('.stats-panel-desc')).toHaveCount(0)
    await triggers(tile).click()
    await expect(page.getByRole('tooltip')).toHaveText(avgUptimeLeftOutText())
    await page.keyboard.press('Escape')
    expect(avgUptimeCaption().length).toBeLessThanOrEqual(32)

    const head = page.locator('.stats-nhi-panel .stats-panel-head')
    await expect(triggers(head)).toHaveCount(1)
    await expect(head.locator('.stats-panel-desc')).toHaveCount(0)
    await triggers(head).click()
    await expect(page.getByRole('tooltip')).toHaveText(`${nhiSubtitle()} ${NHI_REFRESH_TEXT}`)
    await page.keyboard.press('Escape')

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  })
}

// Since the 2026-11-19 redesign the five factors show on phones too (the gauge and its breakdown dialog are gone).
test('on a phone the Network health factors are on the page, no dialog to open', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/stats')
  await expect(page.locator('.nhi-readout')).toBeVisible()
  await expect(page.locator('.stats-nhi-panel .nhi-row')).toHaveCount(5)
  await expect(page.locator('.stats-nhi-panel .nhi-row').first()).toBeVisible()
  await expect(page.locator('.nhi-show-details')).toHaveCount(0)
})

for (const width of [1440, 768, 390, 320]) {
  test(`Mint Detail at ${width}px: no tooltip on the Latency tile, caption from PROBE_LOCATION, button label kept`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1200 })
    await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
    await expect(page.locator('.md-tabs')).toBeVisible()

    const tile = page.locator('.md-sc').filter({ has: page.locator('.latency-test-btn') })
    await expect(tile).toHaveCount(1)
    // MH3 (headers report v3, 2026-12-16): the place sits beside the word; phones up to 768 px drop "From" (E0 A).
    await expect(tile.locator('.md-sc-label')).toHaveText(latencyCaption().replace(/^/, 'Latency '))
    await expect(triggers(tile.locator('.md-sc-label'))).toHaveCount(0)
    expect((await tile.locator('.md-sc-label').innerText()).replace(/\s+/g, ' ').trim()).toBe(width > 768 ? `Latency From ${PROBE_LOCATION}` : `Latency ${PROBE_LOCATION}`)
    await expect(tile.locator('.latency-test-btn')).toHaveText('Show my latency')
    // no ⓘ on the tile at all: the one beside the button was removed on 2026-11-08 (it repeated the button's label)
    await expect(triggers(tile)).toHaveCount(0)

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  })
}

for (const width of [1440, 1024]) {
  // (Up to 768 px the panel is not shown since D1, 2026-12-22.) Since the 2026-11-19 redesign the side card is "How the <score> is made" and the not-solvency line is in the strip's
  // score tile (until 2026-12-11; since then only the footer says it); the card header has no tooltip and the five
  // weights stay visible as row labels.
  test(`Mint Detail at ${width}px: the score card header has no tooltip, the footer says it is not solvency`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1200 })
    await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
    const panel = page.locator('.md-reliability-panel')
    await expect(panel).toBeVisible()
    await expect(panel.locator('.md-panel-title')).toHaveText(/^How the (\d+|score) is made$/)
    await expect(triggers(panel.locator('.md-panel-h'))).toHaveCount(0)
    await expect(page.getByTestId('md-summary-score')).not.toContainText('solvency')
    await expect(page.getByText('Reliability is a health signal, not solvency.')).toHaveCount(1)
    for (const l of ['Uptime (40%)', 'Audit reliability (25%)', 'NUT Support (15%)', 'Version (15%)', 'Contact (5%)']) await expect(panel.getByText(l)).toBeVisible()
  })
}
