import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'
import { mockStatsEndpoints, STATS_ENDPOINTS, type StatsEndpoint, type StatsGate } from './fixtures/statsLayout'
import { frames, layoutReady, networkQuiet, resize, trackRequests } from './fixtures/settle'
import { methodologyChangesInWindow, moversMethodologyNote } from '../src/utils/methodologyMarkers'

// /stats must not move while its data arrives: every endpoint is held in turn (released only after the request
// reached the mock) and the layout shift of the page stays far below the "good" threshold. The reserved heights
// (--stats-reserve-* in Stats.css) must also match the LOADED heights of the fixture in e2e/fixtures/statsLayout.ts.
// Rule, measurements and how to re-measure: docs/claude/stats-dashboard-watchlist-ui.md ("Layout shift rule").
// The spec runs with the real date: the board is taller by `note` px while the movers window holds a methodology change.

const CLS_LIMIT = 0.02 // the task's hard limit is 0.05; this is the target
const TOLERANCE = 12 // a reservation may differ from the loaded height by at most this many px

// Loaded heights of the fixture (px), measured with the scratch script described in the docs. `board` is the board WITHOUT the
// movers note (the note's height comes from NOTE_HEIGHTS below, by the number of changes in the 7d window).
// `boardMin`: at 768px the movers card shares its row with the taller Geography card, so the note makes the board no taller
// than this (the loaded board is the larger of board + note and boardMin).
const LOADED: Record<number, { head: number; board: number; nhi: number; stack: number; boardMin?: number }> = {
  // Re-measured 2026-12-16 on the five bands of ST1 (owner-approved review): 1 px sweep with the reservations off.
  // `board` = the loaded board without the movers note; `stack` = Most reliable (band 2; the stack wrapper is gone).
  // From 1280 the movers card is shorter than Most reliable beside it, so the note adds nothing (NOTE_FREE_FROM).
  1440: { head: 93.6, board: 2338.7, nhi: 345.8, stack: 427.6 },
  // 768-1279: Most reliable shares its row with the movers card, so it is that card's height without the note (+ the note).
  1024: { head: 93.6, board: 2550, nhi: 410, stack: 582.7 },
  768: { head: 93.6, board: 2231.2, nhi: 492.4, stack: 531.9 },
  390: { head: 104.8, board: 3388.7, nhi: 418.3, stack: 376.8 },
  320: { head: 104.8, board: 3598.2, nhi: 442.3, stack: 393.6 },
}
/** From this width the movers note sits in spare space of its band (no reservation, the board is not taller). */
const NOTE_FREE_FROM = 1280

// The REAL height of the movers note (px) by the number of changes it lists, as [from width, to width, height] ranges,
// measured at every width 320 to 1600 (1 px steps), re-measured on 2026-11-19 with the note in the text face (it was mono). The change log can only produce one
// text per count (a window holds the NEWEST changes): n1 `15 Nov (v9)` ... n5 `27 Oct (v5)` to `15 Nov (v9)`. A new
// METHODOLOGY_CHANGES entry changes the texts: re-measure (docs/claude/stats-dashboard-watchlist-ui.md).
// Re-measured 2026-12-16 (the note is under the movers list, the card is half a band wide from 1280).
const NOTE_HEIGHTS: Record<number, ReadonlyArray<readonly [number, number, number]>> = {
  1: [[320, 331, 50], [332, 1600, 32]],
  2: [[320, 420, 50], [421, 767, 32], [768, 861, 50], [862, 1600, 32]],
  3: [[320, 490, 50], [491, 767, 32], [768, 1001, 50], [1002, 1600, 32]],
  4: [[320, 559, 50], [560, 767, 32], [768, 1139, 50], [1140, 1600, 32]],
  5: [[320, 343, 68], [344, 636, 50], [637, 767, 32], [768, 1277, 50], [1278, 1600, 32]],
}
const loadedBoard = (e: { board: number; boardMin?: number }, note: number): number => Math.max(e.board + note, e.boardMin ?? 0)
/** What the note adds to the board (and what is reserved for it): nothing from NOTE_FREE_FROM. */
const noteAddsAt = (width: number, count: number): number => (width >= NOTE_FREE_FROM ? 0 : noteHeightAt(width, count))
const noteHeightAt = (width: number, count: number): number =>
  count === 0 ? 0 : NOTE_HEIGHTS[Math.min(count, 5)]!.find(([from, to]) => width >= from && width <= to)![2]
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
      // The same condition as the page's: the default window (7d) holds a methodology change (one, or several right after
      // changes that followed one another within a week).
      const changes7 = methodologyChangesInWindow(7)
      const noteHeight = moversMethodologyNote(changes7) === '' ? 0 : noteAddsAt(width, changes7.length)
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
      // 768-1279: Most reliable also reserves the movers note of its row.
      const stackNote = width >= 768 && width < NOTE_FREE_FROM ? noteHeight : 0

      // The loaded page is what the table says (a drift means: re-measure, see the docs).
      expect(await heightOf(page, '.page-head'), 'loaded page header').toBeCloseTo(expected.head, -0.6)
      expect(await heightOf(page, '.stats-nhi-panel'), 'loaded Network health index').toBeCloseTo(expected.nhi, -0.6)
      expect(await heightOf(page, '.stats-reliable-panel'), 'loaded Most reliable').toBeCloseTo(expected.stack + (width >= 768 && width < NOTE_FREE_FROM ? noteHeight : 0), -0.6)
      expect(boardBox.height, 'loaded board').toBeCloseTo(loadedBoard(expected, noteHeight), -0.6)

      // Each reservation is within TOLERANCE of the loaded height: not missing, not leaving a big empty space.
      for (const [name, reserve, height] of [
        ['header', headWaiting, expected.head],
        ['Network health index', nhiReserve, expected.nhi],
        ['stack', stackReserve - stackNote, expected.stack],
      ] as const) {
        expect(reserve, `${name} reservation (${reserve}px) against the loaded ${height}px`).toBeLessThanOrEqual(height + TOLERANCE)
        expect(reserve, `${name} reservation (${reserve}px) against the loaded ${height}px`).toBeGreaterThanOrEqual(height - TOLERANCE)
      }
      // The board reservation is the smallest loaded height of its width band (one value per grid layout): never taller
      // than the board, and tall enough to keep the footer below the fold while /api/stats is pending.
      expect(boardReserve, 'board reservation against the loaded board').toBeLessThanOrEqual(expected.board + noteHeight + TOLERANCE)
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

// The movers note (a methodology change inside the selected window) makes the board taller; the space is reserved from the same
// condition, so it is there at the first paint exactly when the note is shown, and it equals the note's real height (margin
// + lines, within 1 px) at every width, for 1 to 5 changes. These tests pin the date on purpose: with the real date the
// note disappears from the 7d window a week after a change. METHODOLOGY_CHANGES: v2 on 2026-10-08, v3 on 2026-10-09, v4 on
// 2026-10-21, v5 on 2026-10-27, v6 on 2026-10-28, v7 on 2026-11-10, v8 on 2026-11-13, v9 on 2026-11-15, v10 on 2026-12-07 (the date of the keysets v3 PR; re-check these dates if it goes live
// on another day), v11 on 2026-12-11 (announced maintenance), v12 and v13 on 2026-12-14 (audit 0 points and the 49 cap; the own quote check). A window always holds the NEWEST changes, so each date below gives the
// text that the live page can show for that count (the dates are day-granular, both ends included).
const NOTE_CASES = [
  // `note7` = the note of the default 7d view (what the waiting block and the first paint show), `note` = the note of `period`.
  // The 30d view shows no note since 2026-11-26 (owner), whatever its window holds: those cases pin that it is gone.
  { name: '7d window holds three changes', date: '2026-10-28T12:00:00Z', period: '7d', note7: true, note: true },
  { name: '7d window holds two changes', date: '2026-10-30T12:00:00Z', period: '7d', note7: true, note: true },
  // 21 Nov: the 7d window holds only 15 Nov (v9), the n1 text NOTE_HEIGHTS was measured with (2026-11-19).
  { name: '7d window holds one change', date: '2026-11-21T12:00:00Z', period: '7d', note7: true, note: true },
  { name: '30d window holds five changes, 7d two', date: '2026-10-30T12:00:00Z', period: '30d', note7: true, note: false },
  { name: '30d window holds five changes, 7d none', date: '2026-11-05T12:00:00Z', period: '30d', note7: false, note: false },
  { name: '30d window holds four changes, 7d none', date: '2026-11-08T12:00:00Z', period: '30d', note7: false, note: false },
  { name: '30d window holds three changes, 7d none', date: '2026-11-09T12:00:00Z', period: '30d', note7: false, note: false },
  { name: '30d window holds five changes, 7d none (v5 to v9)', date: '2026-11-23T12:00:00Z', period: '30d', note7: false, note: false },
  { name: '30d window holds four changes, 7d none (v6, v7, v8, v9)', date: '2026-11-27T12:00:00Z', period: '30d', note7: false, note: false },
  { name: '30d window holds three changes, 7d none (v7, v8, v9)', date: '2026-11-28T12:00:00Z', period: '30d', note7: false, note: false },
  // Since v12 and v13 (2026-12-14) the first day with an empty 7d window after v11 is 12-22 (12-14 is in 7d until 12-21).
  { name: '30d window holds four changes, 7d none (v10 to v13)', date: '2026-12-22T12:00:00Z', period: '30d', note7: false, note: false },
  { name: '7d window holds no change', date: '2026-11-05T12:00:00Z', period: '7d', note7: false, note: false },
  // Methodology 10 went live on 2026-12-07 (30 days end 2027-01-06), 11 on 2026-12-11 (30 days end 2027-01-10), 12 on 2026-12-14
  // (30 days end 2027-01-13).
  { name: '30d window holds three changes, 7d none (v11, v12, v13)', date: '2027-01-08T12:00:00Z', period: '30d', note7: false, note: false },
  { name: '30d window holds two changes, 7d none (v12, v13)', date: '2027-01-12T12:00:00Z', period: '30d', note7: false, note: false },
  { name: '30d window holds no change', date: '2027-01-16T12:00:00Z', period: '30d', note7: false, note: false },
] as const

for (const width of [1440, 1024, 768, 390, 320]) {
  test.describe(`movers note reservation at ${width}px`, () => {
    for (const c of NOTE_CASES) {
      test(`${c.name} (${c.period}, ${c.date.slice(0, 10)}): the reservation is the real height of the note`, async ({ page }) => {
        const expected = LOADED[width]!
        trackRequests(page)
        await observeShift(page)
        await page.clock.setFixedTime(new Date(c.date))
        await mockRelays(page)
        await installApiMocks(page)
        const gate = await mockStatsEndpoints(page, ['stats'])
        await resize(page, width, width >= 1024 ? 900 : 844)
        await page.goto('/stats')
        await gate.reached('stats')
        await frames(page, 3)
        const reserveOf = async (selector: string): Promise<number> => px(await page.locator(selector).evaluate(el => getComputedStyle(el).minHeight))
        const noteReserve = async (): Promise<number> => px(await page.locator('.stats-page').evaluate(el => getComputedStyle(el).getPropertyValue('--stats-reserve-note')))
        // The real height of the note: its box plus its top margin.
        const noteActual = async (): Promise<number> => page.locator('.stats-movers-note').evaluate(el => el.getBoundingClientRect().height + parseFloat(getComputedStyle(el).marginTop))
        const baseBoard = px(await page.locator('.stats-page').evaluate(el => getComputedStyle(el).getPropertyValue('--stats-reserve-board')))
        const waiting = await reserveOf('.stats-loading')
        const reserve7 = await noteReserve()
        // The waiting block reserves the base board plus the note, from the first painted frame, only when the note will be shown
        // (the default view is 7d).
        expect(waiting - baseBoard, 'note space in the waiting block').toBeCloseTo(reserve7, 1)
        if (!c.note7) expect(reserve7, 'no note, no reserved space').toBe(0)
        gate.release('stats')
        await loaded(page)
        if (c.note7) {
          const free = width >= NOTE_FREE_FROM
          expect(Math.abs(reserve7 - (free ? 0 : await noteActual())), 'reserved against the real height of the 7d note').toBeLessThanOrEqual(1)
          const board = (await page.locator('.stats-board-grid').boundingBox())!.height
          const note7Height = noteAddsAt(width, methodologyChangesInWindow(7, Date.parse(c.date)).length)
          expect(board, 'loaded board').toBeCloseTo(loadedBoard(expected, note7Height), -0.6)
          expect(waiting, 'the waiting block is not taller than the board').toBeLessThanOrEqual(board + TOLERANCE)
          if (width === 1440) expect(board - waiting, 'the waiting block is within TOLERANCE of the board').toBeLessThanOrEqual(TOLERANCE)
        }
        if (c.period === '7d') expect(await shiftTotal(page), `layout shift (${c.name})`).toBeLessThan(CLS_LIMIT)
        if (c.period === '30d') {
          const toggle = page.locator('.stats-movers-panel').getByRole('button', { name: '30d', exact: true })
          await toggle.click()
          await expect(toggle).toHaveClass(/active/)
          await expect(page.locator('.stats-movers-panel .stats-top5-row').first()).toBeVisible()
        }
        await networkQuiet(page)
        await layoutReady(page)
        await expect(page.locator('.stats-movers-note'), 'the note is shown exactly when the window holds a change').toHaveCount(c.note ? 1 : 0)
        const reserve = await noteReserve()
        if (c.note) expect(Math.abs(reserve - (width >= NOTE_FREE_FROM ? 0 : await noteActual())), `reserved (${reserve}px) against the real height of the ${c.period} note`).toBeLessThanOrEqual(1)
        else expect(reserve, 'no note, no reserved space').toBe(0)
        // Phones reserve the loaded movers card (it stands before the chart since ST6, 2026-12-16).
        const baseMovers = width >= 769 ? 280 : width === 768 ? 240 : width <= 330 ? 548.7 : 531.9
        expect(await reserveOf('.stats-movers-panel'), 'movers card reservation').toBeCloseTo(baseMovers + reserve, 1)
      })
    }
  })
}
