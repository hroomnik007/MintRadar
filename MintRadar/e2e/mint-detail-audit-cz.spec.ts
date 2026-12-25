import { test, expect } from '@playwright/test'
import {
  ALPHA, CZ_PAGE_URL, FRESH_8333, LNPAY_DETAIL, NO_8333, NOT_COVERED, ago,
  auditCzResponse, czDetail, czSwapList, gotoAuditTab, measureSettled,
} from './fixtures/auditCz'

type Page = import('@playwright/test').Page

// Audit tab, cashu.info branch (src/utils/auditCz.ts, MintDetail.tsx). Every endpoint is mocked
// (e2e/fixtures/auditCz.ts); nothing here reaches cashu.info or audit.8333.space.

const row = (page: Page, host: string) => page.locator('.audit-swaps-table tbody tr', { hasText: host })
const czLink = (page: Page) => page.getByRole('link', { name: 'Open this mint on cashu.info' }) // under the verdict since 2026-11-20 (the "How the auditor tests" panel went)
// cashu.info view (2026-11-13 layout, 2026-11-22 period switch): the verdict, one bar, the direction figures by key, Swaps per day / Swaps per week and ONE swap
// list with a filter ("All | Deposits | Withdrawals | Failed"), 8 rows until "Show all".
const tile = (page: Page, key: string) => page.locator(`.au-dirs [data-tile="${key}"]`)
const tileValue = (page: Page, key: string) => tile(page, key).locator('.au-dir-value')
const verdict = (page: Page) => page.getByTestId('audit-verdict')
/** Success rate uses the same neutral colour as Average swap time; no tone class or data-tone. */
const expectNeutralRate = async (page: Page) => {
  const rate = page.getByTestId('audit-success-rate')
  await expect(rate).toBeVisible()
  await expect(rate).not.toHaveAttribute('data-tone')
  await expect(rate).not.toHaveClass(/au-rate-(good|ok|bad|empty)/)
  const colors = await page.evaluate(() => {
    const value = (sel: string) => {
      const el = document.querySelector(sel)
      return el ? getComputedStyle(el).color : null
    }
    return {
      rate: value('[data-testid="audit-success-rate"] .au-dir-value'),
      avg: value('[data-testid="audit-avg-swap"] .au-dir-value'),
    }
  })
  expect(colors.rate).toBeTruthy()
  if (colors.avg) expect(colors.rate).toBe(colors.avg)
}

const checksCard = (page: Page) => page.getByTestId('audit-cz-checks')
const swapList = (page: Page) => page.getByTestId('audit-swap-list')
const chip = (page: Page, name: string) => swapList(page).getByRole('button', { name: new RegExp(`^${name} \\d+$`) })
/** Shows every row of the list (it shows 8 by default): expands only when there is something to expand. */
const expandFrom = async (page: Page) => {
  const card = swapList(page)
  await expect(card.locator('tbody tr').first()).toBeVisible()
  const b = card.locator('.audit-swaps-show-all-btn')
  if (await b.count()) await b.click()
}
/** The State cell's visible text: the visually hidden failure text is left out. */
const visibleState = (page: Page, host: string) =>
  row(page, host).locator('td.au-col-res').evaluate(td => {
    const copy = td.cloneNode(true) as HTMLElement
    copy.querySelectorAll('.sr-only').forEach(e => e.remove())
    return (copy.textContent ?? '').replace(/\s+/g, ' ').trim()
  })
const segGroup = (page: Page) => page.getByRole('group', { name: 'Audit source' })

const ok = { kind: 'ok', durationMs: 1000 }
const melt = { kind: 'melt', status: 'failed', stage: 'melt', error: 'melt failed', durationMs: 500 }
const limits = { kind: 'limits', status: 'failed', stage: 'limits', error: 'Amount 3 sat is below the mint minimum of 100 sat', durationMs: null }
const balance = { kind: 'balance', status: 'failed', stage: 'balance', error: 'Insufficient balance: need 27 sat, have 20 sat', durationMs: null }
const pending = { kind: 'pending', status: 'pending', durationMs: null }

/** audit.8333.space has no data for Alpha, cashu.info covers it. */
const onlyCz = (swaps: ReturnType<typeof czSwapList>, extra: Record<string, unknown> = {}) =>
  ({ alpha: NO_8333, cz: auditCzResponse({ swaps, ...extra }) })

// ── a) cz is the only source ────────────────────────────────────
/** X2 (2026-12-22): what the score counts is in the ⓘ after the headline (it was a line under it). */
async function expectScoreHint(page: Page, text: string) {
  await page.getByTestId('audit-verdict').getByRole('button').click()
  await expect(page.getByRole('tooltip')).toHaveText(text)
  await page.keyboard.press('Escape')
}

test('only cz has data: header, verdict, bar, directions, one swap list with a filter, safe link, no switch', async ({ page }) => {
  // 7 OK, 2 failed melts, 1 below-minimum row = 10 swaps from this mint, plus 2 swaps to it.
  const swaps = [
    ...czSwapList([ok, ok, melt, ok, ok, limits, ok, melt, ok, ok]),
    ...czSwapList([ok, ok]).map((s, i) => ({ ...s, id: `t${i}`, direction: 'to' as const, otherMintUrl: `https://src${i}.example`, at: ago((200 + i) * 60_000) })),
  ]
  await gotoAuditTab(page, onlyCz(swaps))

  const header = page.locator('.md-audit-header-main')
  await expect(header).toBeVisible()
  await expect(header).toHaveText(/^Audit stats\s*via cashu\.info/, { useInnerText: true })

  // The verdict is the score's 7-day window: 126 swaps, 0 caused by this mint. Success rate is raw (107/126), not the score.
  // The big number names the whole headline; the words beside it (2026-11-19 redesign) say the rest.
  await expect(page.getByTestId('audit-verdict-n')).toHaveAttribute('aria-label', 'Last 7 days: 126 swaps, 0 failures caused by this mint')
  await expect(page.getByTestId('audit-verdict-n')).toHaveText('0')
  await expect(page.getByTestId('audit-verdict-headline')).toHaveText('failures caused by this mint in 126 swaps over 7 days')
  const rateTile = page.getByTestId('audit-success-rate')
  // AU1 (2026-12-16): the tile agrees with the verdict (0 caused by the mint = 100%), the raw 107/126 under it
  await expect(rateTile.locator('.au-dir-value')).toHaveText('100%')
  await expect(rateTile.locator('.au-dir-label')).toHaveText('Success, this mint · 7 days')
  await expect(rateTile.getByTestId('audit-success-all')).toHaveText('84.9% counting failures elsewhere')
  await expectNeutralRate(page)
  await expect(rateTile).toHaveAttribute('aria-label', 'Success, this mint · 7 days: 100%, 84.9% counting failures elsewhere')
  await expectScoreHint(page, 'The Reliability Score counts only the failures caused by this mint. A payment that fails somewhere else on Lightning is not held against it.')
  await expect(page.getByTestId('audit-legend').locator('span')).toHaveText(['107 succeeded', '19 failed elsewhere', '0 caused by this mint'])
  // No long window in the response: the longer-window line is hidden.
  await expect(page.getByTestId('audit-longer-line')).toHaveCount(0)
  await expect(page.getByTestId('audit-long-line')).toHaveCount(0)
  await expect(page.getByTestId('audit-since-line')).toHaveCount(0)

  // Deposits and withdrawals in one row, then success rate and average swap time in the next, sentence case.
  await expect(page.locator('.au-dirs .au-dir')).toHaveCount(4)
  await expect(page.locator('.au-dirs .au-dir-value')).toHaveText(['56 of 62', '51 of 64', '100%', '8.3 s'])
  await expect(page.locator('.au-dirs .au-dir-label')).toHaveText(['Deposits (mint)', 'Withdrawals (melt)', 'Success, this mint · 7 days', 'Average swap time'])
  await expect(tile(page, 'mints').locator('.au-dir-sub')).toHaveText('6 failed')
  await expect(tile(page, 'melts').locator('.au-dir-sub')).toHaveText('13 failed')
  expect(await tile(page, 'melts').locator('.au-dir-label').evaluate(e => getComputedStyle(e).textTransform)).toBe('none')

  await expect(checksCard(page)).toHaveCount(0)

  // One list with a filter; "All" first and pressed.
  await expect(swapList(page).getByRole('group', { name: 'Filter swaps' }).getByRole('button')).toHaveText(['All 12', 'Deposits 2', 'Withdrawals 10', 'Failed 2'])
  await expect(chip(page, 'All')).toHaveAttribute('aria-pressed', 'true')
  await expect(swapList(page).locator('th')).toHaveText(['When', 'Result', 'Swap', 'Amount', 'Fee', 'Time'])
  await expect(swapList(page).locator('tbody tr')).toHaveCount(8)
  await expect(swapList(page).locator('.audit-swaps-show-all-btn')).toHaveText('Show all 12 swaps')
  await swapList(page).locator('.audit-swaps-show-all-btn').click()
  await expect(swapList(page).locator('tbody tr')).toHaveCount(12)
  await expect(swapList(page).locator('.audit-swaps-show-all-btn')).toHaveText('Show fewer')
  await chip(page, 'Deposits').click()
  await expect(chip(page, 'Deposits')).toHaveAttribute('aria-pressed', 'true')
  await expect(chip(page, 'All')).toHaveAttribute('aria-pressed', 'false')
  await expect(swapList(page).locator('tbody tr')).toHaveCount(2)
  await expect(swapList(page).locator('.audit-swaps-show-all-btn')).toHaveCount(0)
  await expect(swapList(page).locator('tbody tr').first().locator('td.au-col-swap')).toHaveText('Deposit from src0.example')
  // "Failed" leaves out the grey below-minimum row: it is not counted against the mint.
  await chip(page, 'Failed').click()
  await expect(swapList(page).locator('tbody tr')).toHaveCount(2)
  await expect(swapList(page).locator('tbody tr .au-res-fail')).toHaveCount(2)
  await chip(page, 'Withdrawals').click()
  await expect(swapList(page).locator('tbody tr')).toHaveCount(8) // a filter change folds the list again
  await expect(swapList(page).locator('.audit-swaps-show-all-btn')).toHaveText('Show all 10 swaps')

  const link = czLink(page)
  await expect(link).toHaveCount(1)
  await expect(link).toHaveAttribute('rel', /\bnoopener\b/)
  await expect(link).toHaveAttribute('rel', /\bnoreferrer\b/)
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('href', /^https:\/\/cashu\.info\/mint\//)

  await expect(page.locator('.md-audit-seg')).toHaveCount(0)
  await expect(segGroup(page)).toHaveCount(0)
  await expect(page.getByText('via audit.8333.space')).toHaveCount(0)
  await expect(page.getByRole('link', { name: /audit\.8333\.space/ })).toHaveCount(0)
})

// ── b) the browser only talks to our own backend ────────────────
test('the browser never requests cashu.info: only /api/mints/audit-imf and /api/mints/audit-cz?direction=both&days=30&limit=500', async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __csp: string[] }).__csp = []
    document.addEventListener('securitypolicyviolation', e => (window as unknown as { __csp: string[] }).__csp.push(e.blockedURI))
  })
  const h = await gotoAuditTab(page, onlyCz(czSwapList([ok, ok, ok])))
  await expect(page.locator('.md-audit-header-main')).toContainText('via cashu.info')

  const origin = new URL(page.url()).origin
  const external = h.requests.filter(u => /^https?:/.test(u) && new URL(u).origin !== origin)
  expect(external.filter(u => /audit|cashu\.cz|8333/i.test(u))).toEqual([])
  // CSP blocks a direct fetch before it becomes a request, so a blocked attempt is checked separately.
  expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp.filter(u => /audit|cashu\.cz|8333/i.test(u)))).toEqual([])

  // Every /api/ request that mentions an audit is one of our two endpoints.
  const apiAudit = h.requests.filter(u => { const p = new URL(u); return p.pathname.startsWith('/api/') && /audit/i.test(p.pathname) })
  expect(apiAudit.length).toBeGreaterThan(0)
  for (const u of apiAudit) expect(['/api/mints/audit-cz', '/api/mints/audit-imf']).toContain(new URL(u).pathname)
  const queries = h.czQueries()
  expect(queries.length).toBe(apiAudit.filter(u => new URL(u).pathname === '/api/mints/audit-cz').length)
  for (const q of queries) {
    expect(q.get('direction')).toBe('both')
    expect(q.get('days')).toBe('30')
    expect(q.get('limit')).toBe('500')
    expect(q.get('url')).toBe(ALPHA)
  }
})

// ── c) neutral rows ─────────────────────────────────────────────
test('limits, balance and pending rows are neutral, failures amber, OK green: one Result chip per row', async ({ page }) => {
  // 5 OK, 3 failed at Lightning payment, 3 limits, 2 balance, 1 pending, interleaved so no position implies the kind.
  const swaps = czSwapList([ok, melt, limits, ok, balance, pending, ok, melt, limits, balance, ok, limits, melt, ok])
  expect(swaps).toHaveLength(14)
  await gotoAuditTab(page, onlyCz(swaps))

  await expandFrom(page)
  await expect(swapList(page).locator('tbody tr')).toHaveCount(14)

  const state = (host: string) => expect.poll(() => visibleState(page, host))
  const style = (host: string) => row(page, host).locator('td').first().evaluate(td => {
    const s = getComputedStyle(td)
    return { color: s.color, opacity: s.opacity }
  })

  for (const host of ['melt1', 'melt7', 'melt12']) await state(`${host}.example`).toBe('failed at Lightning payment')
  for (const host of ['limits2', 'limits8', 'limits11']) await state(`${host}.example`).toBe('below minimum')
  for (const host of ['balance4', 'balance9']) await state(`${host}.example`).toBe('auditor balance')
  await state('pending5.example').toBe('pending')
  for (const host of ['ok0', 'ok3', 'ok6', 'ok10', 'ok13']) await state(`${host}.example`).toBe('Succeeded') // cashu.info's OK, in words

  // The Result chip carries the outcome: one class per kind, and a failed row is not the red of "caused by this mint".
  const res = (host: string) => row(page, host).locator('.au-res')
  for (const host of ['melt1', 'melt7', 'melt12']) await expect(res(`${host}.example`)).toHaveClass(/au-res-fail/)
  for (const host of ['ok0', 'ok3', 'ok6', 'ok10', 'ok13']) await expect(res(`${host}.example`)).toHaveClass(/au-res-ok/)
  for (const host of ['limits2', 'balance4', 'pending5']) await expect(res(`${host}.example`)).toHaveClass(/au-res-neutral/)
  const color = (host: string) => res(host).evaluate(e => getComputedStyle(e).color)
  const failed = await color('melt1.example')
  expect(failed).not.toBe(await color('ok0.example'))
  expect(failed).not.toBe(await color('limits2.example'))
  expect(failed).not.toBe(await page.evaluate(() => { const p = document.createElement('i'); p.style.color = 'var(--red)'; document.body.appendChild(p); const c = getComputedStyle(p).color; p.remove(); return c }))
  // limits, balance and pending share one neutral row style, the same opacity as an OK row.
  const neutral = [await style('limits2.example'), await style('balance4.example'), await style('pending5.example')]
  const okRow = await style('ok0.example')
  for (const n of neutral) expect(n.opacity).toBe(okRow.opacity)
  expect(neutral[1]).toEqual(neutral[0])
  expect(neutral[2]).toEqual(neutral[0])
  // The filter counts follow the same split: 3 failed, the 6 neutral rows are not among them.
  await expect(chip(page, 'Failed')).toHaveText('Failed 3')
  // The old outcome strip is gone.
  await expect(page.locator('.audit-swap-bar')).toHaveCount(0)
})

// ── d) tiles, checks and tables from the stored detail ──────────
test.describe('verdict and directions from the stored detail', () => {
  const cleanCase = (total: number, failed: number, blamed: number) => czDetail({ swaps7d: { ...LNPAY_DETAIL.swaps7d, errorsBlamed: blamed, all: { ...LNPAY_DETAIL.swaps7d.all, total, failed, success: total - failed } } })
  // The big number: its aria-label is the whole headline (2026-11-19 redesign), its class says red or green.
  const headline = (page: Page) => page.getByTestId('audit-verdict-n')
  const rate = (page: Page) => page.getByTestId('audit-success-rate')
  const legend = (page: Page) => page.getByTestId('audit-legend').locator('span')

  test('LNpay-like: 0 attributed of 105 with 16 failed', async ({ page }) => {
    await gotoAuditTab(page, onlyCz([], { detail: cleanCase(105, 16, 0) }))
    await expect(headline(page)).toHaveAttribute('aria-label', 'Last 7 days: 105 swaps, 0 failures caused by this mint')
    await expect(headline(page)).not.toHaveClass(/au-verdict-bad/)
    await expect(rate(page).locator('.au-dir-value')).toHaveText('100%') // AU1: 0 caused by the mint
    await expect(rate(page).getByTestId('audit-success-all')).toHaveText('84.8% counting failures elsewhere') // 89/105
    await expectNeutralRate(page)
    await expect(legend(page)).toHaveText(['89 succeeded', '16 failed elsewhere', '0 caused by this mint'])
    await expect(page.locator('.au-stack .au-seg-mint')).toHaveCount(0) // red only when the mint caused a failure
  })

  test('lnw.cash-like: 202 attributed of 229 with 207 failed', async ({ page }) => {
    await gotoAuditTab(page, onlyCz([], { detail: cleanCase(229, 207, 202) }))
    await expect(headline(page)).toHaveAttribute('aria-label', 'Last 7 days: 229 swaps, 202 failures caused by this mint')
    await expect(headline(page)).toHaveClass(/au-verdict-bad/)
    await expect(rate(page).locator('.au-dir-value')).toHaveText('9.8%') // 22 / (22 + 202)
    await expect(rate(page).getByTestId('audit-success-all')).toHaveText('9.6% counting failures elsewhere') // 22/229
    await expectNeutralRate(page)
    await expect(legend(page)).toHaveText(['22 succeeded', '5 failed elsewhere', '202 caused by this mint'])
    await expect(page.locator('.au-stack .au-seg-mint')).toHaveCount(1)
  })

  test('no failed swaps: 100% success rate, a bar of one colour', async ({ page }) => {
    await gotoAuditTab(page, onlyCz([], { detail: cleanCase(50, 0, 0) }))
    await expect(headline(page)).toHaveAttribute('aria-label', 'Last 7 days: 50 swaps, 0 failures caused by this mint')
    await expect(rate(page).locator('.au-dir-value')).toHaveText('100%')
    await expectNeutralRate(page)
    await expect(page.locator('.au-stack i')).toHaveCount(1)
    await expect(page.locator('.au-stack .au-seg-ok')).toHaveCount(1)
  })

  test('fewer than 10 swaps still shows the numbers', async ({ page }) => {
    await gotoAuditTab(page, onlyCz([], { detail: cleanCase(4, 0, 0) }))
    await expect(headline(page)).toHaveAttribute('aria-label', 'Last 7 days: 4 swaps, 0 failures caused by this mint')
    await expect(rate(page).locator('.au-dir-value')).toHaveText('100%')
    await expectNeutralRate(page)
  })

  test('one swap and one blamed failure use the singular', async ({ page }) => {
    await gotoAuditTab(page, onlyCz([], { detail: cleanCase(1, 1, 1) }))
    await expect(headline(page)).toHaveAttribute('aria-label', 'Last 7 days: 1 swap, 1 failure caused by this mint')
    await expect(rate(page).locator('.au-dir-value')).toHaveText('0%')
    await expectNeutralRate(page)
  })

  test('blamed above total is clamped', async ({ page }) => {
    await gotoAuditTab(page, onlyCz([], { detail: cleanCase(20, 20, 999) }))
    await expect(headline(page)).toHaveAttribute('aria-label', 'Last 7 days: 20 swaps, 20 failures caused by this mint')
    await expect(legend(page)).toHaveText(['0 succeeded', '0 failed elsewhere', '20 caused by this mint'])
    await expect(rate(page).locator('.au-dir-value')).toHaveText('0%')
    await expectNeutralRate(page)
  })

  test('total 0: heading and a dash for the rate, no bar, the directions stay', async ({ page }) => {
    await gotoAuditTab(page, onlyCz([], { detail: cleanCase(0, 0, 0) }))
    await expect(page.locator('.au-dirs .au-dir')).toHaveCount(4)
    await expect(headline(page)).toHaveAttribute('aria-label', 'Last 7 days: 0 swaps')
    await expect(rate(page).locator('.au-dir-value')).toHaveText('—')
    await expect(rate(page).locator('.au-dir-label')).toHaveText('Success, this mint · 7 days')
    await expectNeutralRate(page)
    await expect(rate(page)).toHaveAttribute('aria-label', 'Success, this mint · 7 days: —')
    await expect(page.locator('.au-stack')).toHaveCount(0)
  })

  test('the grey longer-window line is gone, even when long and since are present; the points pill stays gone', async ({ page }) => {
    await gotoAuditTab(page, onlyCz([], { long: { windowDays: 28, swaps: 410, attributedFailures: 2 }, since: { day: '2026-08-01', swaps: 900, attributedFailures: 3 } }))
    await expect(page.getByTestId('audit-longer-line')).toHaveCount(0)
    await expect(page.getByTestId('audit-long-line')).toHaveCount(0)
    await expect(page.getByTestId('audit-since-line')).toHaveCount(0)
    await expect(page.getByTestId('audit-points-pill')).toHaveCount(0)
    await expect(page.getByText('Longer window')).toHaveCount(0)
  })

  test('a long window with no extra since history also does not bring the longer-window line back', async ({ page }) => {
    await gotoAuditTab(page, onlyCz([], { long: { windowDays: 28, swaps: 410, attributedFailures: 2 }, since: { day: '2026-10-10', swaps: 410, attributedFailures: 2 } }))
    await expect(page.getByTestId('audit-longer-line')).toHaveCount(0)
    await expect(page.getByTestId('audit-long-line')).toHaveCount(0)
    await expect(page.getByTestId('audit-since-line')).toHaveCount(0)
    await expect(page.getByText('Longer window')).toHaveCount(0)
  })

  test('a 7-day long window is ignored, and so is a since line without a longer window', async ({ page }) => {
    await gotoAuditTab(page, onlyCz([], { long: { windowDays: 7, swaps: 126, attributedFailures: 0 }, since: { day: '2026-11-07', swaps: 900, attributedFailures: 3 } }))
    await expect(page.getByTestId('audit-longer-line')).toHaveCount(0)
    await expect(page.getByTestId('audit-long-line')).toHaveCount(0)
    await expect(page.getByTestId('audit-since-line')).toHaveCount(0)
    await expect(headline(page)).toBeVisible()
  })

  test('a direction without numbers reads "No data"; under a second the average is in ms', async ({ page }) => {
    const rest: Record<string, unknown> = { ...LNPAY_DETAIL.swaps7d }
    delete rest['asSource']
    await gotoAuditTab(page, onlyCz([], { detail: czDetail({ swaps7d: { ...rest, all: { ...LNPAY_DETAIL.swaps7d.all, avgMs: 640 } } }) }))
    await expect(page.locator('.au-dirs .au-dir')).toHaveCount(4)
    await expect(tileValue(page, 'melts')).toHaveText('No data')
    await expect(tile(page, 'melts').locator('.au-dir-sub')).toHaveCount(0)
    await expect(tileValue(page, 'mints')).toHaveText('56 of 62')
    await expect(tileValue(page, 'avg')).toHaveText('640 ms')
  })

  test('swaps per day: one column per day with its count; absent while no day has a swap', async ({ page }) => {
    const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10)
    const daily7d = [6, 5, 4, 3, 2, 1, 0].map(b => ({ day: day(b), ok: b === 0 ? 3 : b === 2 ? 1 : 0, failed: b === 0 ? 1 : 0, other: 0 }))
    await gotoAuditTab(page, onlyCz([], { daily7d }))
    const days = page.getByTestId('audit-days')
    await expect(days).toBeVisible()
    await expect(days.locator('.au-days-title')).toContainText('Swaps per day')
    await expect(days.locator('.au-day')).toHaveCount(7)
    await expect(days.locator('.au-day-count')).toHaveText(['', '', '', '', '1', '', '4'])
    await expect(days.locator('.au-day').last().locator('.au-seg-fail')).toHaveCount(1)
    await expect(page.getByTestId('audit-weeks')).toHaveCount(0)
    await gotoAuditTab(page, onlyCz([], { daily7d: daily7d.map(d => ({ ...d, ok: 0, failed: 0 })) }))
    await expect(verdict(page)).toBeVisible()
    await expect(page.getByTestId('audit-days')).toHaveCount(0)
  })

  test('30 days: swaps per week shows the newest four stored weeks with exact date labels; no empty columns', async ({ page }) => {
    const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10)
    const daily7d = [6, 5, 4, 3, 2, 1, 0].map(b => ({ day: day(b), ok: b === 0 ? 3 : b === 2 ? 1 : 0, failed: b === 0 ? 1 : 0, other: 0 }))
    const week = (start: string, end: string, swaps: number, succeeded: number, failedElsewhere: number, blamed: number) => ({
      start, end, swaps, attributedFailures: blamed, failed: failedElsewhere + blamed, succeeded, failedElsewhere,
      avgMs: null, amount: null, fees: null, deposits: null, withdrawals: null,
    })
    const weeks = [
      week('2026-10-10', '2026-10-17', 20, 18, 1, 1),
      week('2026-10-17', '2026-10-24', 30, 25, 3, 2),
      week('2026-10-24', '2026-10-31', 40, 36, 3, 1),
      week('2026-10-31', '2026-11-07', 50, 48, 2, 0),
      week('2026-11-07', '2026-11-14', 12, 10, 1, 1),
    ]
    const periods = {
      d7: { days: 7, swaps: 126, succeeded: 107, failedElsewhere: 19, attributedFailures: 0, avgMs: 8289, amount: 1000, deposits: { success: 56, total: 62, failed: 6 }, withdrawals: { success: 51, total: 64, failed: 13 }, fetchedAt: '2026-11-21T08:00:00.000Z' },
      d30: { days: 30, swaps: 400, succeeded: 380, failedElsewhere: 15, attributedFailures: 5, avgMs: 1200, amount: 9000, deposits: { success: 180, total: 190, failed: 10 }, withdrawals: { success: 200, total: 210, failed: 10 }, fetchedAt: '2026-11-21T10:18:00.000Z' },
    }
    await gotoAuditTab(page, onlyCz([], { daily7d, weeks, periods }))
    await expect(page.getByTestId('audit-days')).toBeVisible()
    await expect(page.getByTestId('audit-days').locator('.au-days-title')).toContainText('Swaps per day')
    await expect(page.getByTestId('audit-weeks')).toHaveCount(0)
    await page.getByTestId('audit-period-switch').getByRole('button', { name: '30 days' }).click()
    await expect(page.getByTestId('audit-days')).toHaveCount(0)
    const chart = page.getByTestId('audit-weeks')
    await expect(chart).toBeVisible()
    await expect(chart.locator('.au-days-title')).toContainText('Swaps per week')
    await expect(chart.locator('.au-day')).toHaveCount(4) // newest four only, the 10–17 Oct week is dropped
    await expect(chart.locator('.au-day-label')).toHaveText(['17–24 Oct', '24–31 Oct', '31 Oct–7 Nov', '7–14 Nov'])
    await expect(chart.locator('.au-day-count')).toHaveText(['30', '40', '50', '12'])
    await gotoAuditTab(page, onlyCz([], { periods, weeks: weeks.slice(0, 2) }))
    await page.getByTestId('audit-period-switch').getByRole('button', { name: '30 days' }).click()
    await expect(page.getByTestId('audit-weeks').locator('.au-day')).toHaveCount(2)
    await gotoAuditTab(page, onlyCz([], { periods: { ...periods, d30: periods.d30 } }))
    await page.getByTestId('audit-period-switch').getByRole('button', { name: '30 days' }).click()
    await expect(page.getByTestId('audit-verdict')).toBeVisible()
    await expect(page.getByTestId('audit-weeks')).toHaveCount(0)
  })

  test('the info icons carry the honest tooltips', async ({ page }) => {
    await gotoAuditTab(page, onlyCz([]))
    const expected: Record<string, string> = {
      mints: 'Deposits into this mint (mint operations) in the last 7 days: successful of all.',
      melts: 'Withdrawals from this mint (melt operations) in the last 7 days: successful of all.',
    }
    for (const [key, text] of Object.entries(expected)) {
      await tile(page, key).locator('.info-tooltip').hover()
      await expect(page.getByRole('tooltip')).toHaveText(text)
      // A standard tooltip: sentence case and normal spacing.
      const pop = await page.getByRole('tooltip').evaluate(e => { const c = getComputedStyle(e); return { t: c.textTransform, l: c.letterSpacing, f: c.fontSize } })
      expect(pop).toEqual({ t: 'none', l: 'normal', f: '13px' }) // 13px text floor since 2026-12-22
      await page.mouse.move(0, 0)
    }
    // Average swap time has no ⓘ: its label says it, and the window and source are in the sibling tooltips.
    await expect(tile(page, 'avg').locator('.info-tooltip')).toHaveCount(0)
  })
})

test.describe('7 days / 30 days period switch', () => {
  const d7 = {
    days: 7, swaps: 126, succeeded: 107, failedElsewhere: 19, attributedFailures: 0,
    avgMs: 8289, amount: 1000,
    deposits: { success: 56, total: 62, failed: 6 },
    withdrawals: { success: 51, total: 64, failed: 13 },
    fetchedAt: '2026-11-21T08:00:00.000Z',
  }
  const d30 = {
    days: 30, swaps: 400, succeeded: 380, failedElsewhere: 15, attributedFailures: 5,
    avgMs: 1200, amount: 9000,
    deposits: { success: 180, total: 190, failed: 10 },
    withdrawals: { success: 200, total: 210, failed: 10 },
    fetchedAt: '2026-11-21T10:18:00.000Z',
  }
  const headline = (page: Page) => page.getByTestId('audit-verdict-n')
  const rate = (page: Page) => page.getByTestId('audit-success-rate')

  test('without 30-day data: 7 days stays selected, 30 days is disabled, and a short note explains why', async ({ page }) => {
    await gotoAuditTab(page, onlyCz([]))
    const sw = page.getByTestId('audit-period-switch')
    await expect(sw.getByRole('button', { name: '7 days' })).toHaveAttribute('aria-pressed', 'true')
    await expect(sw.getByRole('button', { name: '30 days' })).toBeDisabled()
    await expect(page.getByTestId('audit-period-missing')).toHaveText('30-day swap figures are not stored yet.')
    await expect(headline(page)).toHaveAttribute('aria-label', 'Last 7 days: 126 swaps, 0 failures caused by this mint')
    await expect(rate(page).locator('.au-dir-label')).toHaveText('Success, this mint · 7 days')
  })

  test('switching to 30 days updates the headline, bar, success rate, direction tiles, the chart and Recent swaps', async ({ page }) => {
    const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10)
    const daily7d = [6, 5, 4, 3, 2, 1, 0].map(b => ({ day: day(b), ok: 2, failed: 0, other: 0 }))
    const weeks = [{ start: '2026-10-17', end: '2026-10-24', swaps: 30, attributedFailures: 2, failed: 5, succeeded: 25, failedElsewhere: 3, avgMs: null, amount: null, fees: null, deposits: null, withdrawals: null }]
    const swaps = czSwapList([
      { kind: 'ok' }, { kind: 'ok' }, { kind: 'ok' }, { kind: 'ok' }, { kind: 'ok' },
      { kind: 'ok' }, { kind: 'ok' }, { kind: 'ok' }, { kind: 'ok' },
      { kind: 'old', at: ago(8 * 86_400_000) },
      { kind: 'old', at: ago(12 * 86_400_000) },
      { kind: 'old', at: ago(20 * 86_400_000) },
    ])
    const swapsSince = ago(20 * 86_400_000)
    await gotoAuditTab(page, onlyCz(swaps, { periods: { d7, d30 }, daily7d, weeks, swapsSince }))
    const sw = page.getByTestId('audit-period-switch')
    await expect(page.getByTestId('audit-period-missing')).toHaveCount(0)
    await expect(sw.getByRole('button', { name: '30 days' })).toBeEnabled()
    await expect(rate(page).locator('.au-dir-label')).toHaveText('Success, this mint · 7 days')
    await expect(rate(page).locator('.au-dir-value')).toHaveText('100%')
    await expect(tileValue(page, 'mints')).toHaveText('56 of 62')
    await expect(tileValue(page, 'melts')).toHaveText('51 of 64')
    await expect(tileValue(page, 'avg')).toHaveText('8.3 s')
    await expect(page.getByText('Completed')).toHaveCount(0)
    await expect(page.getByTestId('audit-days')).toBeVisible()
    await expect(page.getByTestId('audit-days').locator('.au-days-title')).toContainText('Swaps per day')
    await expect(page.getByTestId('audit-weeks')).toHaveCount(0)
    await sw.getByRole('button', { name: '30 days' }).click()
    await expect(sw.getByRole('button', { name: '30 days' })).toHaveAttribute('aria-pressed', 'true')
    await expect(headline(page)).toHaveAttribute('aria-label', 'Last 30 days: 400 swaps, 5 failures caused by this mint')
    await expect(page.getByTestId('audit-verdict-headline')).toHaveText('failures caused by this mint in 400 swaps over 30 days')
    await expect(page.getByTestId('audit-legend').locator('span')).toHaveText(['380 succeeded', '15 failed elsewhere', '5 caused by this mint'])
    await expect(rate(page).locator('.au-dir-label')).toHaveText('Success, this mint · 30 days')
    await expect(rate(page).locator('.au-dir-value')).toHaveText('98.7%') // 380 / (380 + 5), same formula as the 7-day tile
    await expect(rate(page)).toHaveAttribute('aria-label', 'Success, this mint · 30 days: 98.7%, 95% counting failures elsewhere')
    await expect(tileValue(page, 'mints')).toHaveText('180 of 190')
    await expect(tileValue(page, 'melts')).toHaveText('200 of 210')
    await expect(tileValue(page, 'avg')).toHaveText('1.2 s')
    await expect(page.getByText('Completed')).toHaveCount(0)
    await expect(page.getByTestId('audit-days')).toHaveCount(0)
    await expect(page.getByTestId('audit-weeks')).toBeVisible()
    await expect(page.getByTestId('audit-weeks').locator('.au-days-title')).toContainText('Swaps per week')
    // Recent swaps follow the period: 30 days includes the older stored swaps (8 rows + Show all N swaps).
    await expect(swapList(page).locator('tbody tr')).toHaveCount(8)
    await expect(swapList(page).locator('.audit-swaps-show-all-btn')).toHaveText('Show all 12 swaps')
    await expect(chip(page, 'All')).toHaveText('All 12')
    await expect(page.getByTestId('audit-swaps-since')).toHaveText(/since \d+ \w+/)
    await sw.getByRole('button', { name: '7 days' }).click()
    await expect(headline(page)).toHaveAttribute('aria-label', 'Last 7 days: 126 swaps, 0 failures caused by this mint')
    await expect(rate(page).locator('.au-dir-label')).toHaveText('Success, this mint · 7 days')
    await expect(page.getByTestId('audit-days')).toBeVisible()
    await expect(page.getByTestId('audit-weeks')).toHaveCount(0)
    await expect(swapList(page).locator('tbody tr')).toHaveCount(8)
    await expect(swapList(page).locator('.audit-swaps-show-all-btn')).toHaveText('Show all 9 swaps')
    await expect(page.getByTestId('audit-swaps-since')).toHaveCount(0)
  })
})

test.describe('the swap list', () => {
  test('no swaps in the window: one sentence, no table and no filter', async ({ page }) => {
    await gotoAuditTab(page, onlyCz([]))
    await expect(page.getByTestId('audit-swaps-empty')).toHaveText('No swaps collected in the last 7 days.')
    await expect(page.locator('.audit-swaps-table')).toHaveCount(0)
    await expect(swapList(page)).toHaveCount(0)
  })

  test('only deposits: the Withdrawals filter says that nothing matches', async ({ page }) => {
    await gotoAuditTab(page, onlyCz(czSwapList([ok, ok]).map(s => ({ ...s, direction: 'to' as const }))))
    await expect(swapList(page).getByRole('group', { name: 'Filter swaps' }).getByRole('button')).toHaveText(['All 2', 'Deposits 2', 'Withdrawals 0', 'Failed 0'])
    await chip(page, 'Withdrawals').click()
    await expect(page.getByTestId('audit-swaps-none')).toHaveText('No swaps match this filter.')
    await chip(page, 'Deposits').click()
    await expect(swapList(page).locator('tbody tr')).toHaveCount(2)
  })

  test('a swap older than 7 days is hidden on 7 days and listed on 30 days; older than 30 days never is', async ({ page }) => {
    const d7 = {
      days: 7, swaps: 126, succeeded: 107, failedElsewhere: 19, attributedFailures: 0,
      avgMs: 8289, amount: 1000,
      deposits: { success: 56, total: 62, failed: 6 },
      withdrawals: { success: 51, total: 64, failed: 13 },
      fetchedAt: '2026-11-21T08:00:00.000Z',
    }
    const d30 = {
      days: 30, swaps: 400, succeeded: 380, failedElsewhere: 15, attributedFailures: 5,
      avgMs: 1200, amount: 9000,
      deposits: { success: 180, total: 190, failed: 10 },
      withdrawals: { success: 200, total: 210, failed: 10 },
      fetchedAt: '2026-11-21T10:18:00.000Z',
    }
    const swaps = czSwapList([ok, ok, ok, ok])
    swaps[2] = { ...swaps[2]!, at: ago(8 * 86_400_000) }
    swaps[3] = { ...swaps[3]!, at: ago(31 * 86_400_000) }
    await gotoAuditTab(page, onlyCz(swaps, { periods: { d7, d30 }, swapsSince: ago(8 * 86_400_000) }))
    await expect(swapList(page).locator('tbody tr')).toHaveCount(2)
    await expect(chip(page, 'All')).toHaveText('All 2')
    await expect(page.getByTestId('audit-swaps-since')).toHaveCount(0)
    await page.getByTestId('audit-period-switch').getByRole('button', { name: '30 days' }).click()
    await expect(swapList(page).locator('tbody tr')).toHaveCount(3)
    await expect(chip(page, 'All')).toHaveText('All 3')
    await expect(page.getByTestId('audit-swaps-since')).toHaveText(/since \d+ \w+/)
    await expect(page.getByTestId('audit-swaps-empty')).toHaveCount(0)
  })
})

// ── f) cz does not cover the mint ───────────────────────────────
// audit.8333.space is no longer shown at all (no answer since 2026-09-27), whatever its stored data says.
test.describe('cz does not cover the mint (covered: false)', () => {
  for (const [name, alpha] of [['no 8333 data', NO_8333], ['fresh 8333 data in the payload', FRESH_8333]] as const) {
    test(`${name}: "No audit data available", nothing names audit.8333.space, no strip, no switch`, async ({ page }) => {
      const h = await gotoAuditTab(page, { alpha, cz: NOT_COVERED })
      await expect(page.getByText('No audit data available for this mint.')).toBeVisible()
      await expect(page.getByText('Loading audit data…')).toHaveCount(0)
      expect(h.czQueries().length).toBeGreaterThan(0) // the answer really came from the endpoint
      await expect(page.locator('.md-audit-header')).not.toContainText('8333')
      await expect(page.getByRole('link', { name: /audit\.8333\.space/ })).toHaveCount(0)
      await expect(page.locator('.au-dirs')).toHaveCount(0)
      await expect(segGroup(page)).toHaveCount(0)
    })
  }
  test('with cashu.info data and fresh 8333 data: only the cashu.info view', async ({ page }) => {
    await gotoAuditTab(page, { alpha: FRESH_8333, cz: auditCzResponse({ swaps: czSwapList([ok, ok]) }) })
    await expect(page.locator('.md-audit-header-main')).toContainText('via cashu.info')
    await expect(segGroup(page)).toHaveCount(0)
    await expect(page.locator('.md-audit')).not.toContainText('8333')
  })
})

// ── g) loading state ────────────────────────────────────────────
test('while the audit-cz response is held: "Loading audit data…", then the cz card, no 8333 flash', async ({ page }) => {
  // Records whether the audit.8333.space panel (or its empty state) is ever in the DOM.
  await page.addInitScript(() => {
    const w = window as unknown as { __flash8333: boolean }
    w.__flash8333 = false
    const check = () => {
      const text = document.body?.textContent ?? ''
      if (text.includes('No audit data available for this mint.') || text.includes('via audit.8333.space')) w.__flash8333 = true
    }
    new MutationObserver(check).observe(document, { childList: true, subtree: true, characterData: true })
  })
  // Held until the test releases it (deterministic, unlike a fixed delay).
  let release!: () => void
  const hold = new Promise<void>(r => { release = r })
  const h = await gotoAuditTab(page, { ...onlyCz(czSwapList([ok, ok, ok, melt])), hold })

  const loading = page.getByRole('status').filter({ hasText: 'Loading audit data…' })
  await expect(loading).toBeVisible()
  await expect.poll(() => h.heldAtMock(), { message: 'the audit-cz request is in flight at the mock, held' }).toBe(true)
  // (the Reliability Score breakdown has its own, different "No audit data available" row: match the panel's full sentence)
  await expect(page.getByText('No audit data available for this mint.')).toHaveCount(0)
  await expect(page.locator('.md-audit-header, .md-audit-header-main, .au-dirs')).toHaveCount(0)

  release() // only after the request reached the mock (asserted above): it can never run ahead of it
  await expect(page.locator('.md-audit-header-main')).toContainText('via cashu.info')
  await expect(loading).toHaveCount(0)
  await expect(tileValue(page, 'melts')).toHaveText('51 of 64')
  expect(await page.evaluate(() => (window as unknown as { __flash8333: boolean }).__flash8333)).toBe(false)
})

// ── h) hostile data ─────────────────────────────────────────────
const XSS = '<img src=x onerror=alert(1)>'

test('hostile text from the endpoint is shown as text: no element, no dialog, no request', async ({ page }) => {
  const swaps = czSwapList([
    ok,
    { kind: 'err', status: 'failed', stage: 'melt', error: XSS, otherMintName: XSS },
    { kind: 'stage', status: 'failed', stage: XSS, error: XSS },
    { kind: 'url', otherMintUrl: XSS },
    ok,
  ])
  const h = await gotoAuditTab(page, onlyCz(swaps))
  await expandFrom(page)
  await expect(page.locator('.audit-swaps-table tbody tr')).toHaveCount(5)

  // `stage` and the destination are displayed: literally, as text. (`error` and `otherMintName` are not shown.)
  expect(await visibleState(page, 'stage2.example')).toBe(`failed at ${XSS}`)
  await expect(page.locator('.audit-swaps-table tbody tr').nth(3).locator('td.au-col-swap .au-swap-host')).toHaveText(XSS)
  await expect(page.locator('.audit-swaps-table')).toContainText(XSS)

  // (the page has legitimate <img>s elsewhere, e.g. the mint icon: look at the audit card and for the payload itself)
  await expect(page.locator('.md-audit img')).toHaveCount(0)
  await expect(page.locator('[onerror], img[src="x"]')).toHaveCount(0)
  expect(h.requests.filter(u => new URL(u).pathname === '/x')).toEqual([])
  expect(h.dialogs).toEqual([])
  // The dialog listener works (a real alert is recorded), so the empty list above is not vacuous.
  await page.evaluate(() => { alert('canary') })
  expect(h.dialogs).toEqual(['canary'])
})

test('hostile values in the detail fields are shown as nothing or as plain text: no element, no dialog, no request', async ({ page }) => {
  const detail = czDetail({
    swaps7d: {
      ...LNPAY_DETAIL.swaps7d,
      dleq: { valid: XSS, invalid: 0, missing: 0 },
      asSource: { total: XSS, success: XSS },
      all: { failed: XSS, avgMs: XSS },
      errorsBlamed: XSS,
    },
    integrity: { proof_state: { checked: XSS, spent: XSS, pending: XSS } },
  })
  const h = await gotoAuditTab(page, onlyCz(czSwapList([ok, ok]), { detail }))
  // Strings where numbers belong are not numbers: a direction reads "No data", the verdict and the average are hidden, nothing is printed.
  await expect(tileValue(page, 'melts')).toHaveText('No data')
  await expect(verdict(page)).toHaveCount(0)
  await expect(tile(page, 'avg')).toHaveCount(0)
  await expect(tileValue(page, 'mints')).toHaveText('56 of 62')
  await expect(checksCard(page)).toHaveCount(0)
  await expect(page.locator('.md-audit')).not.toContainText('onerror')
  await expect(page.locator('.md-audit img')).toHaveCount(0)
  await expect(page.locator('[onerror], img[src="x"]')).toHaveCount(0)
  expect(h.requests.filter(u => new URL(u).pathname === '/x')).toEqual([])
  expect(h.dialogs).toEqual([])
})

test.describe('the page link must be exactly https://cashu.info/mint/<id>', () => {
  const bad = [
    ['http scheme', 'http://cashu.info/mint/abc12345'],
    ['look-alike host (suffix)', 'https://cashu.info.evil.example/mint/abc12345'],
    ['look-alike host (prefix)', 'https://evilcashu.info/mint/abc12345'],
    ['userinfo trick', 'https://cashu.info@evil.example/mint/abc12345'],
    ['prefix only in the path', 'https://evil.example/https://cashu.info/mint/abc12345'],
    ['old host (not rendered any more)', 'https://audit.cashu.cz/mint/abc12345'],
    ['wrong path', 'https://cashu.info/evil/abc12345'],
    ['id too short', 'https://cashu.info/mint/abc'],
    ['trailing path', 'https://cashu.info/mint/abc12345/../x'],
    ['javascript: URL', 'javascript:alert(1)'],
    ['no URL', null],
  ] as const
  for (const [name, sourceUrl] of bad) {
    test(`${name}: no link, the card still renders`, async ({ page }) => {
      const h = await gotoAuditTab(page, onlyCz(czSwapList([ok, ok, melt]), { sourceUrl }))
      await expect(page.locator('.md-audit-header-main')).toContainText('via cashu.info')
      await expect(tileValue(page, 'melts')).toHaveText('51 of 64')
      await expect(page.locator('.audit-external-link')).toHaveCount(0)
      await expect(page.getByRole('link', { name: /cashu\.info/ })).toHaveCount(0)
      await expect(page.locator('[data-testid="audit-panel"] a[href]')).toHaveCount(0)
      expect(h.dialogs).toEqual([])
    })
  }

  test('a valid page URL produces the link (control)', async ({ page }) => {
    await gotoAuditTab(page, onlyCz(czSwapList([ok, ok, melt])))
    await expect(czLink(page)).toHaveAttribute('href', CZ_PAGE_URL)
  })
})

// ── j) failure reason of a swap ─────────────────────────────────
// The State cell of every row that is not OK carries the error text as a tooltip (≤200 characters) and as
// visually hidden text (.sr-only); the visible text of the cell does not change.
test.describe('failure reason in the State cell', () => {
  const NO_ROUTE = 'Lightning payment failed: no_route.'
  const MIN_TEXT = 'Amount 61 sat is below the mint minimum of 100 sat'
  const BAL_TEXT = 'Insufficient balance: need 27 sat, have 20 sat'
  const LIMITS_WHY = "Not counted against the mint: the auditor's test was below the mint's minimum amount"
  const BALANCE_WHY = "Not counted against the mint: the auditor's wallet had too little balance"
  const stateCell = (page: Page, host: string) => row(page, host).locator('td.au-col-res')
  // The failure text is the State cell's tooltip (an InfoTooltip button around the state text), not a title attribute.
  const stateTip = async (page: Page, host: string) => {
    const trigger = stateCell(page, host).getByRole('button')
    await trigger.hover()
    const text = await page.getByRole('tooltip').textContent()
    await page.mouse.move(0, 0)
    await expect(page.getByRole('tooltip')).toHaveCount(0)
    return text
  }

  test('failed, below-minimum and balance rows: error text in the tooltip and in a hidden element, visible text unchanged', async ({ page }) => {
    const swaps = czSwapList([
      ok,
      { ...melt, error: NO_ROUTE },
      { ...limits, error: MIN_TEXT },
      { ...balance, error: BAL_TEXT },
      { ...pending, error: 'Waiting for the quote' },
    ])
    await gotoAuditTab(page, onlyCz(swaps))
    await expandFrom(page)
    await expect(page.locator('.audit-swaps-table tbody tr')).toHaveCount(5)

    // red melt row
    const meltCell = stateCell(page, 'melt1.example')
    await expect(meltCell).not.toHaveAttribute('title', /.*/)
    expect(await stateTip(page, 'melt1.example')).toBe(NO_ROUTE)
    await expect(meltCell.locator('.sr-only')).toHaveText(NO_ROUTE)
    expect(await visibleState(page, 'melt1.example')).toBe('failed at Lightning payment')
    // grey rows: the fixed explanation first, then the error text
    const limitsCell = stateCell(page, 'limits2.example')
    expect(await stateTip(page, 'limits2.example')).toBe(`${LIMITS_WHY}. ${MIN_TEXT}`)
    await expect(limitsCell.locator('.sr-only')).toHaveText(MIN_TEXT)
    expect(await visibleState(page, 'limits2.example')).toBe('below minimum')
    const balanceCell = stateCell(page, 'balance3.example')
    expect(await stateTip(page, 'balance3.example')).toBe(`${BALANCE_WHY}. ${BAL_TEXT}`)
    await expect(balanceCell.locator('.sr-only')).toHaveText(BAL_TEXT)
    expect(await visibleState(page, 'balance3.example')).toBe('auditor balance')
    // pending is not OK either
    expect(await stateTip(page, 'pending4.example')).toBe('Waiting for the quote')
    expect(await visibleState(page, 'pending4.example')).toBe('pending')

    // the hidden element is really hidden: 1px box, clipped, takes no room (cell text width = the visible text's)
    const hidden = await meltCell.locator('.sr-only').evaluate(el => {
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el)
      return { w: r.width, h: r.height, position: cs.position, overflow: cs.overflow }
    })
    expect(hidden).toEqual({ w: 1, h: 1, position: 'absolute', overflow: 'hidden' })
    // …but it is in the accessibility tree: the cell's accessible text includes it after the visible text
    await expect(meltCell).toContainText(`failed at Lightning payment ${NO_ROUTE}`, { useInnerText: false })
  })

  test('a failed row without an error text has no tooltip and no hidden element; a grey row keeps the explanation', async ({ page }) => {
    await gotoAuditTab(page, onlyCz(czSwapList([ok, { ...melt, error: null }, { ...limits, error: null }, { ...melt, error: ' \n\t ' }])))
    await expandFrom(page)
    await expect(page.locator('.audit-swaps-table tbody tr')).toHaveCount(4)
    await expect(stateCell(page, 'melt1.example').getByRole('button')).toHaveCount(0) // no tooltip without an error text
    await expect(stateCell(page, 'melt1.example').locator('.sr-only')).toHaveCount(0)
    expect(await stateTip(page, 'limits2.example')).toBe(LIMITS_WHY)
    await expect(stateCell(page, 'melt3.example').getByRole('button')).toHaveCount(0)
    await expect(stateCell(page, 'melt3.example').locator('.sr-only')).toHaveCount(0)
  })

  test('an OK row has neither a tooltip nor a hidden element, even when the endpoint sends an error text', async ({ page }) => {
    await gotoAuditTab(page, onlyCz(czSwapList([{ ...ok, error: 'leftover text' }, ok, { ...melt, error: NO_ROUTE }])))
    await expect(page.locator('.audit-swaps-table tbody tr')).toHaveCount(3)
    for (const host of ['ok0.example', 'ok1.example']) {
      await expect(stateCell(page, host)).not.toHaveAttribute('title', /.*/)
      await expect(stateCell(page, host).getByRole('button')).toHaveCount(0)
      await expect(stateCell(page, host).locator('.sr-only')).toHaveCount(0)
      expect(await visibleState(page, host)).toBe('Succeeded')
    }
    // and nothing in the OK rows carries the text anywhere
    await expect(row(page, 'ok0.example')).not.toContainText('leftover text')
  })

  test('hostile error text appears only as text: no element, no dialog, no request', async ({ page }) => {
    const h = await gotoAuditTab(page, onlyCz(czSwapList([ok, { ...melt, error: XSS }, { ...limits, error: XSS }])))
    await expect(page.locator('.audit-swaps-table tbody tr')).toHaveCount(3)
    for (const host of ['melt1.example', 'limits2.example']) {
      const cellEl = stateCell(page, host)
      await expect(cellEl.locator('.sr-only')).toHaveText(XSS)
      expect(await stateTip(page, host)).toMatch(new RegExp(`${XSS.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))
      // only the chip span, the tooltip button (with its text span), the stage words span of a failed row (since 2026-11-22,
      // "at Lightning payment") and the hidden span: nothing the text could have created
      await expect(cellEl.locator('*:not(button):not(span)')).toHaveCount(0)
      await expect(cellEl.locator('*')).toHaveCount(host.startsWith('melt') ? 5 : 4)
    }
    await expect(page.locator('.md-audit img')).toHaveCount(0)
    await expect(page.locator('[onerror], img[src="x"]')).toHaveCount(0)
    expect(h.requests.filter(u => new URL(u).pathname === '/x')).toEqual([])
    expect(h.dialogs).toEqual([])
  })

  test('control characters and extra whitespace are cleaned before use', async ({ page }) => {
    await gotoAuditTab(page, onlyCz(czSwapList([ok, { ...melt, error: '  Lightning\n\n payment\tfailed\u0000:\u202e  no_route.  ' }])))
    const cellEl = stateCell(page, 'melt1.example')
    expect(await stateTip(page, 'melt1.example')).toBe('Lightning payment failed: no_route.')
    await expect(cellEl.locator('.sr-only')).toHaveText('Lightning payment failed: no_route.')
  })

  test('a very long error text is truncated to 200 characters in the tooltip', async ({ page }) => {
    const long = `${'word '.repeat(60)}END` // 303 characters, the endpoint caps at 300
    await gotoAuditTab(page, onlyCz(czSwapList([ok, { ...melt, error: long.slice(0, 300) }, { ...limits, error: long.slice(0, 300) }])))
    const title = await stateTip(page, 'melt1.example')
    expect(title).not.toBeNull()
    expect(title!.length).toBeLessThanOrEqual(200)
    expect(title!.length).toBeGreaterThan(150)
    expect(title!.endsWith('…')).toBe(true)
    expect(long.startsWith(title!.slice(0, -1).trimEnd())).toBe(true)
    // the grey row: explanation, then the same truncated text
    const greyTitle = await stateTip(page, 'limits2.example')
    expect(greyTitle!.startsWith(`${LIMITS_WHY}. `)).toBe(true)
    const greyReason = greyTitle!.slice(`${LIMITS_WHY}. `.length)
    expect(greyReason.length).toBeLessThanOrEqual(200)
    expect(greyReason).toBe(title)
    // the hidden text is not cut at 200
    expect(((await stateCell(page, 'melt1.example').locator('.sr-only').textContent()) ?? '').length).toBeGreaterThan(200)
  })
})

// ── i) 390px ────────────────────────────────────────────────────
test.describe('390px viewport', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  // Hostnames without a break opportunity: on phones the fixed-layout table cuts them with an ellipsis instead of scrolling.
  const wide = (i: number) => `https://${'x'.repeat(48)}${i}.example`
  const swaps = () => czSwapList([ok, ok, melt, ok, ok, ok, ok, ok, ok, ok]).map((s, i) => ({ ...s, otherMintUrl: wide(i) }))
  const cases = [
    ['cz only', () => onlyCz(swaps())],
  ] as const

  for (const [name, setup] of cases) {
    test(`${name}: no horizontal page overflow, the table fits its box (long names are cut)`, async ({ page }) => {
      await gotoAuditTab(page, setup())
      await expect(page.locator('.md-audit-header-main')).toContainText('via cashu.info')
      await expect(page.locator('.audit-swaps-table tbody tr').first()).toBeVisible()

      const [card, wrap] = await measureSettled(page, ['.md-audit', '.audit-swaps-table-wrap'])
      const m = await page.evaluate(() => {
        const w = document.querySelector('.audit-swaps-table-wrap') as HTMLElement
        const table = w.querySelector('table')!
        const before = { scrollWidth: w.scrollWidth, clientWidth: w.clientWidth, tableWidth: table.getBoundingClientRect().width }
        w.scrollLeft = 10_000
        return {
          before,
          overflowX: getComputedStyle(w).overflowX,
          scrolled: w.scrollLeft,
          docScroll: document.documentElement.scrollWidth,
          docClient: document.documentElement.clientWidth,
          bodyScroll: document.body.scrollWidth,
          // The page did not move sideways when the table scrolled.
          pageScrollX: window.scrollX,
        }
      })
      // Whole-pixel integers: the page itself must not scroll sideways.
      expect(m.docScroll).toBeLessThanOrEqual(m.docClient)
      expect(m.bodyScroll).toBeLessThanOrEqual(m.docClient)
      expect(m.pageScrollX).toBe(0)
      // The table fits its box: nothing to scroll sideways.
      expect(m.before.scrollWidth).toBeLessThanOrEqual(m.before.clientWidth)
      expect(m.before.tableWidth).toBeLessThanOrEqual(m.before.clientWidth + 1)
      expect(m.scrolled).toBe(0)
      // The card and the table box stay inside the viewport (fractional rects: 1px tolerance).
      expect(card!.right).toBeLessThanOrEqual(390 + 1)
      expect(wrap!.right).toBeLessThanOrEqual(390 + 1)
      expect(wrap!.x).toBeGreaterThanOrEqual(0)
      if (name !== 'cz only') {
        const [seg] = await measureSettled(page, ['.md-audit-period .md-seg'])
        expect(seg!.right).toBeLessThanOrEqual(390 + 1)
      }
    })
  }
})

// ── verdict-to-bar spacing: the text column must not keep a row flex-basis as height ──
test.describe('verdict-to-bar spacing', () => {
  const cleanCase = (total: number, failed: number, blamed: number) => czDetail({ swaps7d: { ...LNPAY_DETAIL.swaps7d, errorsBlamed: blamed, all: { ...LNPAY_DETAIL.swaps7d.all, total, failed, success: total - failed } } })
  const failures = onlyCz([], {
    detail: cleanCase(229, 207, 202),
    long: { windowDays: 28, swaps: 410, attributedFailures: 2 },
    since: { day: '2026-08-01', swaps: 900, attributedFailures: 15 },
  })
  const clean = onlyCz([], { detail: cleanCase(50, 0, 0) })
  const empty = onlyCz([], { detail: cleanCase(0, 0, 0) })


  /** Deposits | Withdrawals on one row, Success rate | Average swap time on the row below; rate is not above the heading. */
  const expectTwoColumnFigures = async (page: Page) => {
    const [headline, rate, avg, mints, melts] = await measureSettled(page, [
      '[data-testid="audit-verdict-headline"]',
      '[data-testid="audit-success-rate"]',
      '[data-testid="audit-avg-swap"]',
      '.au-dirs [data-tile="mints"]',
      '.au-dirs [data-tile="melts"]',
    ])
    expect(mints!.x + mints!.width).toBeLessThanOrEqual(melts!.x + 1)
    expect(Math.abs(mints!.y - melts!.y)).toBeLessThan(8)
    expect(rate!.x + rate!.width).toBeLessThanOrEqual(avg!.x + 1)
    expect(Math.abs(rate!.y - avg!.y)).toBeLessThan(8)
    // Since the 2026-11-19 redesign the four figures are one frame: one row above 900px, two rows of two below.
    if (page.viewportSize()!.width > 900) {
      expect(melts!.x + melts!.width).toBeLessThanOrEqual(rate!.x + 1)
      expect(Math.abs(mints!.y - rate!.y)).toBeLessThan(8)
    } else {
      expect(mints!.y + mints!.height).toBeLessThanOrEqual(rate!.y + 1)
    }
    expect(rate!.y).toBeGreaterThan(headline!.y + headline!.height)
  }

  /** Leftover inside the text block, and the gap from the verdict to the bar (or the direction tiles when there is no bar). */
  const spacing = async (page: Page) => {
    await expect(page.getByTestId('audit-verdict')).toBeVisible()
    const [text, last, verdict] = await measureSettled(page, ['.au-verdict-text', '.au-verdict-text > :last-child', '.au-verdict'])
    const nextSel = (await page.locator('.au-stack-wrap').count()) ? '.au-stack-wrap' : '.au-figures'
    const [next] = await measureSettled(page, [nextSel])
    return {
      leftover: text!.y + text!.height - (last!.y + last!.height),
      gapToNext: next!.y - (verdict!.y + verdict!.height),
      next: nextSel,
    }
  }

  for (const width of [360, 390, 430] as const) {
    test.describe(`${width}px`, () => {
      test.use({ viewport: { width, height: 844 } })

      test('failures: the bar follows the heading with normal spacing', async ({ page }) => {
        await gotoAuditTab(page, failures)
        await expect(page.getByTestId('audit-longer-line')).toHaveCount(0)
        const s = await spacing(page)
        expect(s.next).toBe('.au-stack-wrap')
        expect(s.leftover).toBeLessThan(4)
        // .au-verdict margin-bottom is 18px; a 240px column flex-basis left ~130px here.
        expect(s.gapToNext).toBeGreaterThanOrEqual(0)
        expect(s.gapToNext).toBeLessThan(28)
        await expectTwoColumnFigures(page)
      })

      test('clean (0 failures): the bar follows the heading with normal spacing', async ({ page }) => {
        await gotoAuditTab(page, clean)
        const s = await spacing(page)
        expect(s.next).toBe('.au-stack-wrap')
        expect(s.leftover).toBeLessThan(4)
        expect(s.gapToNext).toBeGreaterThanOrEqual(0)
        expect(s.gapToNext).toBeLessThan(28)
        await expectTwoColumnFigures(page)
      })

      test('0 swaps: no leftover under the heading before the direction tiles', async ({ page }) => {
        await gotoAuditTab(page, empty)
        await expect(page.locator('.au-stack')).toHaveCount(0)
        const s = await spacing(page)
        expect(s.next).toBe('.au-figures')
        expect(s.leftover).toBeLessThan(4)
        // verdict margin-bottom 18px + .au-figures margin-top 20px, plus the source line under the verdict since 2026-11-20
        const src = (await page.locator('.md-audit-src').boundingBox())!
        expect(s.gapToNext).toBeGreaterThanOrEqual(0)
        expect(s.gapToNext - src.height - 12).toBeLessThan(48)
        await expectTwoColumnFigures(page)
      })
    })
  }

  test.describe('1440px', () => {
    test.use({ viewport: { width: 1440, height: 900 } })

    test('failures: the bar follows the heading; the four figures share one row', async ({ page }) => {
      await gotoAuditTab(page, failures)
      await expect(page.getByTestId('audit-verdict')).toBeVisible()
      const [text, last, verdict, bar] = await measureSettled(page, ['.au-verdict-text', '.au-verdict-text > :last-child', '.au-verdict', '.au-stack-wrap'])
      expect(text!.y + text!.height - (last!.y + last!.height)).toBeLessThan(4)
      expect(bar!.y - (verdict!.y + verdict!.height)).toBeGreaterThanOrEqual(0)
      expect(bar!.y - (verdict!.y + verdict!.height)).toBeLessThan(28)
      await expectTwoColumnFigures(page)
    })
  })
})

// ── score breakdown row: identical whether or not the Audit tab was opened ──
test.describe('Reliability breakdown: audit row', () => {
  const auditRow = (page: Page) => page.locator('.md-reliability-panel .rb-row', { hasText: 'Audit reliability (25%)' })
  const TIP = 'Swaps without a failure blamed on this mint (cashu.info and IMF); the worse of the last 7 days and up to 28 days counts. Under 10 swaps: neutral 12.5 of 25. No recent data: our quote check, at most 18.'
  const detail = () => czDetail({ swaps7d: { all: { total: 105, success: 89, failed: 16, avgMs: 9418 }, asSource: { total: 54, success: 42, failed: 12 }, asDest: { total: 51, success: 47, failed: 4 }, errorsBlamed: 0, dleq: { valid: 47, invalid: 0, missing: 0 } } })
  const snapshot = async (page: Page) => ({
    detail: await auditRow(page).locator('.rb-row-detail').count(),
    display: await auditRow(page).locator('.rb-row-display').textContent(),
    score: await auditRow(page).locator('.rb-row-score').textContent(),
    text: await auditRow(page).innerText(),
  })

  test('a scored row has no sentence, the exact tooltip, and the audit detail is requested only by the Audit tab (0, then 1, then still 1)', async ({ page }) => {
    const h = await gotoAuditTab(page, onlyCz([], { detail: detail() }), false)
    const czRequests = () => h.requests.filter(u => new URL(u, 'http://x').pathname === '/api/mints/audit-cz')
    await expect(auditRow(page).locator('.rb-row-score')).toHaveText('25/25')
    const before = await snapshot(page)
    expect(before).toMatchObject({ detail: 0, display: '100 / 100', score: '25/25' })
    expect(before.text).not.toMatch(/swaps succeeded|attributed to this mint \(cashu\.info\)|had a failure/)
    await auditRow(page).locator('svg').first().hover()
    await expect(page.getByText(TIP, { exact: true })).toBeVisible()
    expect(czRequests()).toHaveLength(0)

    await page.locator('.md-tab', { hasText: 'Audit' }).click()
    await expect(verdict(page)).toBeVisible()
    expect(czRequests()).toHaveLength(1)
    await page.locator('.md-tab', { hasText: 'Overview' }).click()
    expect(await snapshot(page)).toEqual(before)
    expect(czRequests()).toHaveLength(1)
  })
})
