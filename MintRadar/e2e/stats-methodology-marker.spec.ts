import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'
import { trendPayload, emptyTrendPayload, trendDaysOf } from './fixtures/trendSeries'
import { resize, networkQuiet } from './fixtures/settle'

// Reliability Score trend: a thin vertical marker, labelled with the version, at each methodology change inside the
// shown period (METHODOLOGY_CHANGES: v2 on 2026-10-08, v3 on 2026-10-09, v4 on 2026-10-21, v5 on 2026-10-27 and v6 on 2026-10-28 outside the mock series; v1 is the initial formula, not a change).
// The movers panel adds one muted line when its window holds a change. The mock series ends on 2026-10-16.

async function open(page: Page, width: number, series: (days: 30 | 90) => unknown = trendPayload) {
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/stats/reliability-trend**', route => route.fulfill({ json: series(trendDaysOf(route.request().url())) }))
  await resize(page, width, 900)
  await page.goto('/stats')
  await networkQuiet(page)
  await page.locator('.stats-trend-panel').scrollIntoViewIfNeeded()
}

// Review 2026-12-01 (N2): changes released within 7 days of each other share ONE line, labelled "v2–3", and the label
// is a link to the change log on /methodology. v6 (the recommendation gate, the score formula unchanged) draws no line.
for (const width of [1440, 768, 390, 320]) {
  for (const days of [30, 90] as const) {
    test(`one marker for v2 and v3 on the ${days}d trend at ${width}px, its label inside the chart`, async ({ page }) => {
      await open(page, width)
      const panel = page.locator('.stats-trend-panel')
      if (days === 90) {
        await panel.getByRole('button', { name: '90d', exact: true }).click()
        await expect(panel.locator('.trend-summary-label').filter({ hasText: '90d High' })).toHaveCount(1)
      }
      const markers = panel.locator('.stats-trend-marker')
      await expect(markers).toHaveCount(1)
      const label = markers.locator('text')
      await expect(label).toHaveText('v2\u20133')

      const container = (await panel.locator('.recharts-responsive-container').boundingBox())!
      const b = (await label.boundingBox())!
      expect(b.x).toBeGreaterThanOrEqual(container.x)
      expect(b.x + b.width).toBeLessThanOrEqual(container.x + container.width)
      await expect(markers.locator('line')).toHaveCount(1)

      // The text alternative names both changes.
      await expect(panel.locator('.sr-only')).toHaveText('Methodology changed to v2 on 8 Oct and v3 on 9 Oct.')
    })
  }
}

test('the version label opens the change log on /methodology', async ({ page }) => {
  await open(page, 1440)
  const link = page.locator('.stats-trend-panel a.stats-trend-marker-link')
  await expect(link).toHaveAttribute('href', '/methodology#change-log')
  await expect(link).toHaveAttribute('aria-label', 'Methodology v2 to 3: change log')
  await link.click()
  await expect(page).toHaveURL(/\/methodology#change-log$/)
})

test('no marker when the shown period holds no change, and none on an empty chart', async ({ page }) => {
  await open(page, 1440, days => {
    const p = trendPayload(days, '2026-10-30')
    return { ...p, trend: p.trend.filter(d => d.date > '2026-10-28') } // starts after v6, the newest change
  })
  await expect(page.locator('.stats-trend-panel .recharts-area')).toBeVisible()
  await expect(page.locator('.stats-trend-marker')).toHaveCount(0)
  await expect(page.locator('.stats-trend-panel .sr-only')).toHaveCount(0)
})

test('an empty trend draws no marker', async ({ page }) => {
  await open(page, 1440, emptyTrendPayload)
  await expect(page.getByText('No data yet').first()).toBeVisible()
  await expect(page.locator('.stats-trend-marker')).toHaveCount(0)
})

test.describe('movers note', () => {
  const note = (page: Page) => page.locator('.stats-movers-panel .stats-movers-note')

  test('the 7d view names its changes; the 30d view shows no note (owner, 2026-11-26)', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-10-09T12:00:00Z')) // both windows hold v2 and v3
    await open(page, 1440)
    const panel = page.locator('.stats-movers-panel')
    await expect(note(page)).toHaveText('Includes methodology changes on 8 Oct (v2) and 9 Oct (v3).')
    await panel.getByRole('button', { name: '30d', exact: true }).click()
    await expect(panel.getByRole('button', { name: '30d', exact: true })).toHaveClass(/active/)
    await expect(note(page)).toHaveCount(0)
    await panel.getByRole('button', { name: '7d', exact: true }).click()
    await expect(note(page)).toHaveText('Includes methodology changes on 8 Oct (v2) and 9 Oct (v3).')
  })

  test('a window that holds exactly one change names it in the singular', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-10-08T12:00:00Z')) // the 7d window ends the day v2 went live; v3 is still ahead
    await open(page, 1440)
    await expect(note(page)).toHaveText('Includes a methodology change on 8 Oct (v2).')
  })

  test('it is a muted line in the size of the panel\'s other muted lines', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-10-09T12:00:00Z'))
    await open(page, 1440)
    await expect(note(page)).toBeVisible()
    expect(await note(page).evaluate(n => getComputedStyle(n).fontSize)).toBe('12px') // 12px text floor since 2026-11-18
  })
})
