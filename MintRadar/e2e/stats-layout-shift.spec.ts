import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'
import { mockStatsEndpoints, STATS_ENDPOINTS, type StatsEndpoint, type StatsGate } from './fixtures/statsLayout'
import { frames, layoutReady, networkQuiet, resize, trackRequests } from './fixtures/settle'

// /stats must not move while its data arrives: every endpoint is held in turn (released only after the request
// reached the mock) and the layout shift of the page stays far below the "good" threshold. The reserved heights
// (--stats-reserve-* in Stats.css) must also match the LOADED heights of the fixture in e2e/fixtures/statsLayout.ts.
// Rule, measurements and how to re-measure: docs/claude/stats-dashboard-watchlist-ui.md ("Layout shift rule").

const CLS_LIMIT = 0.02 // the task's hard limit is 0.05; this is the target
const TOLERANCE = 12 // a reservation may differ from the loaded height by at most this many px

// Loaded heights of the fixture (px), measured with the scratch script described in the docs. `stack` = Most reliable.
const LOADED: Record<number, { head: number; board: number; nhi: number; stack: number }> = {
  // Re-measured 2026-12-22 (13-44px type scale, shorter texts). Layout since 2026-12-20 (Stats C + D1: Where the mints run lists every row under four figure tabs; Most reliable 4 |
  // Score movers 8 from 1280, each on its own row at 768-1279, so Most reliable is its own height there).
  // S1-S4 (2026-12-22): Most reliable as tall as Score movers from 1280; phones lost the empty bands and list five rows.
  // 2026-12-24: no names under the bars of the Where the mints run tabs, board lower from 768 up.
  1440: { head: 93.6, board: 2041.9, nhi: 330.2, stack: 361.9 },
  1024: { head: 93.6, board: 2648.2, nhi: 432.8, stack: 420 },
  768: { head: 93.6, board: 2632.8, nhi: 491.3, stack: 372 },
  // Phones since 2026-12-20: the band legend is back under the factors (two lines up to 400 px).
  390: { head: 100, board: 3934, nhi: 381.5, stack: 372 },
  320: { head: 100, board: 4042.9, nhi: 381.5, stack: 382 },
}
const WIDTHS = Object.keys(LOADED).map(Number)

type Scenario = { name: string; held: StatsEndpoint[]; order: StatsEndpoint[][] }
const SCENARIOS: Scenario[] = [
  ...STATS_ENDPOINTS.map(e => ({ name: `${e} held`, held: [e], order: [[e]] })),
  { name: 'all released at once', held: STATS_ENDPOINTS, order: [STATS_ENDPOINTS] },
  { name: 'known arrives last', held: STATS_ENDPOINTS, order: [['stats', 'movers', 'trend'], ['known']] },
]

// What the page shows once an endpoint's data is in.
const RENDERED: Record<StatsEndpoint, string> = {
  stats: '.stats-board-grid',
  known: '.stats-nhi-panel',
  movers: '.stats-movers-panel .stats-top5-row',
  trend: '.stats-trend-panel .recharts-surface',
}

async function observeShift(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __cls: number; __obs: PerformanceObserver }
    w.__cls = 0
    w.__obs = new PerformanceObserver(list => {
      for (const e of list.getEntries() as unknown as Array<{ hadRecentInput: boolean; value: number }>) if (!e.hadRecentInput) w.__cls += e.value
    })
    w.__obs.observe({ type: 'layout-shift', buffered: true })
  })
}
const shiftTotal = (page: Page): Promise<number> =>
  page.evaluate(() => { const w = window as unknown as { __cls: number; __obs: PerformanceObserver }; w.__obs.takeRecords(); return w.__cls })

async function openStats(page: Page, width: number, held: StatsEndpoint[]): Promise<StatsGate> {
  trackRequests(page)
  await observeShift(page)
  await mockRelays(page)
  await installApiMocks(page)
  const gate = await mockStatsEndpoints(page, held)
  await resize(page, width, width >= 1024 ? 900 : 844)
  await page.goto('/stats')
  return gate
}

async function loaded(page: Page): Promise<void> {
  await expect(page.locator('.stats-nhi-panel')).toBeVisible()
  await expect(page.locator('.stats-movers-panel .stats-top5-row').first()).toBeVisible()
  await networkQuiet(page)
  await layoutReady(page)
  await frames(page, 3)
}

const px = (value: string): number => parseFloat(value)
const heightOf = async (page: Page, selector: string): Promise<number> => (await page.locator(selector).boundingBox())!.height
const topOf = async (page: Page, selector: string): Promise<number> => (await page.locator(selector).boundingBox())!.y + await page.evaluate(() => scrollY)

for (const width of WIDTHS) {
  test.describe(`${width}px`, () => {
    for (const scenario of SCENARIOS) {
      test(`layout shift stays below ${CLS_LIMIT}: ${scenario.name}`, async ({ page }) => {
        const gate = await openStats(page, width, scenario.held)
        for (const endpoint of scenario.held) await gate.reached(endpoint)
        await frames(page, 3) // the page is painted in its waiting state before anything is released
        for (const group of scenario.order) {
          for (const endpoint of group) gate.release(endpoint)
          for (const endpoint of group) await expect(page.locator(RENDERED[endpoint]).first()).toBeVisible()
          await frames(page, 3)
        }
        await loaded(page)
        const shift = await shiftTotal(page)
        expect(shift, `layout shift of ${scenario.name} at ${width}px`).toBeLessThan(CLS_LIMIT)
      })
    }

    test('the reserved heights match the loaded heights and the loading screen takes the loaded place', async ({ page }) => {
      const expected = LOADED[width]!
      const gate = await openStats(page, width, ['stats'])
      await gate.reached('stats')
      await frames(page, 3)
      // Loading screen: the header and the block that becomes the board.
      const headWaiting = await heightOf(page, '.page-head')
      const boardReserve = px(await page.locator('.stats-loading').evaluate(el => getComputedStyle(el).minHeight))
      const loadingTop = await topOf(page, '.stats-loading')
      const loadingBox = (await page.locator('.stats-loading').boundingBox())!
      gate.release('stats')
      await loaded(page)

      const boardBox = (await page.locator('.stats-board-grid').boundingBox())!
      const nhiReserve = px(await page.locator('.stats-board-grid').evaluate(el => getComputedStyle(el, '::before').minHeight))
      const stackReserve = px(await page.locator('.stats-reliable-panel').evaluate(el => getComputedStyle(el).minHeight))

      // The loaded page is what the table says (a drift means: re-measure, see the docs).
      expect(await heightOf(page, '.page-head'), 'loaded page header').toBeCloseTo(expected.head, -0.6)
      expect(await heightOf(page, '.stats-nhi-panel'), 'loaded Network health index').toBeCloseTo(expected.nhi, -0.6)
      expect(await heightOf(page, '.stats-reliable-panel'), 'loaded Most reliable').toBeCloseTo(expected.stack, -0.6)
      expect(boardBox.height, 'loaded board').toBeCloseTo(expected.board, -0.6)

      // Each reservation is within TOLERANCE of the loaded height: not missing, not leaving a big empty space.
      for (const [name, reserve, height] of [
        ['header', headWaiting, expected.head],
        ['Network health index', nhiReserve, expected.nhi],
        ['stack', stackReserve, expected.stack],
      ] as const) {
        expect(reserve, `${name} reservation (${reserve}px) against the loaded ${height}px`).toBeLessThanOrEqual(height + TOLERANCE)
        expect(reserve, `${name} reservation (${reserve}px) against the loaded ${height}px`).toBeGreaterThanOrEqual(height - TOLERANCE)
      }
      // The board reservation is the smallest loaded height of its width band (one value per grid layout): never taller
      // than the board, and tall enough to keep the footer below the fold while /api/stats is pending.
      expect(boardReserve, 'board reservation against the loaded board').toBeLessThanOrEqual(expected.board + TOLERANCE)
      expect(boardReserve, 'board reservation keeps the footer below the fold').toBeGreaterThan(page.viewportSize()!.height)

      // The block that waits is where the board will be, as wide and as tall.
      expect(Math.abs(loadingTop - await topOf(page, '.stats-board-grid')), 'top of the waiting block against the board').toBeLessThanOrEqual(2)
      expect(Math.abs(loadingBox.x - boardBox.x), 'left edge').toBeLessThanOrEqual(2)
      expect(Math.abs(loadingBox.width - boardBox.width), 'width').toBeLessThanOrEqual(2)
      expect(loadingBox.height - boardBox.height, 'the waiting block is not taller than the board').toBeLessThanOrEqual(TOLERANCE)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'no horizontal overflow').toBeLessThanOrEqual(0)
    })

    test('with /api/mints/known pending, the stack and the cards after it already stand where they will', async ({ page }) => {
      const expected = LOADED[width]!
      const gate = await openStats(page, width, ['known'])
      await gate.reached('known')
      await frames(page, 3)
      const during = {
        stack: await heightOf(page, '.stats-reliable-panel'),
        stackTop: await topOf(page, '.stats-reliable-panel'),
        nutTop: await topOf(page, '.stats-nut-panel'),
      }
      gate.release('known')
      await loaded(page)
      const after = {
        stack: await heightOf(page, '.stats-reliable-panel'),
        stackTop: await topOf(page, '.stats-reliable-panel'),
        nutTop: await topOf(page, '.stats-nut-panel'),
      }
      expect(during.stack, 'stack height while waiting, against the loaded height').toBeGreaterThanOrEqual(expected.stack - TOLERANCE)
      expect(after.stack - during.stack, 'the stack does not grow when the data arrives').toBeLessThanOrEqual(TOLERANCE)
      expect(Math.abs(after.stackTop - during.stackTop), 'top of the stack').toBeLessThanOrEqual(2)
      expect(Math.abs(after.nutTop - during.nutTop), 'top of NUT coverage').toBeLessThanOrEqual(2)
    })
  })
}
