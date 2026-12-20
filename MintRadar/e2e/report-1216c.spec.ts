// Report 1216c (owner-approved 2026-12-16, ~/Claude/refs/mintradar-detail-stats-1216c): H1 What happened, AU1 the Audit
// panel, AU2 Recent swaps, RV1 the review dialog, ST2 Software in use, ST3 Lightning node hosting.
import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, loginAs, MOCK_MINTS, MOCK_STATS } from './fixtures/mocks'
import { gotoAuditTab, auditCzResponse, czSwapList } from './fixtures/auditCz'

const DETAIL = `/mint/${encodeURIComponent(MOCK_MINTS[0]!.url)}`
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test.describe('H1: What happened', () => {
  async function open(page: Page, width: number, outages: unknown) {
    await page.setViewportSize({ width, height: 1000 })
    await mockRelays(page)
    await installApiMocks(page)
    await page.route('**/api/mints/outages**', r => r.fulfill({ json: outages }))
    await page.goto(`${DETAIL}#history`)
    await expect(page.locator('.md-hist-events')).toBeVisible()
  }
  const none = { sinceLastOutageMs: null, avgRecoveryMs: null, outageCount: 0, outages: [] }

  test('no outage: the filter with counts is there, "No outages" is the first row with kind Outage; "Outages 0" shows it', async ({ page }) => {
    await open(page, 1440, none)
    const filter = page.locator('.md-ev-filter')
    await expect(filter.getByRole('button')).toHaveText([/^All\s*2$/, /^Outages\s*0$/, /^Software\s*1$/])
    const rows = page.locator('.md-events > li')
    await expect(rows.first()).toHaveAttribute('data-testid', 'md-ev-none')
    await expect(rows.first()).toContainText('30 days')
    await expect(rows.first()).toContainText('No outages')
    await expect(rows.first()).toContainText('The mint answered every 5-minute check that counts as an outage.')
    await expect(rows.first().locator('.md-ev-kind')).toHaveText('Outage')
    await expect(rows.nth(1).locator('.md-ev-kind')).toHaveText('Software')
    await expect(page.locator('.md-hist-none')).toHaveCount(0)
    await filter.getByRole('button', { name: /^Outages/ }).click()
    await expect(rows).toHaveCount(1)
    await expect(page.getByTestId('md-ev-none')).toBeVisible()
    await filter.getByRole('button', { name: /^Software/ }).click()
    await expect(page.getByTestId('md-ev-none')).toHaveCount(0)
  })

  test('the rows use the whole width: the kind column ends at the panel edge', async ({ page }) => {
    await open(page, 1440, none)
    const panel = (await page.locator('.md-hist-events').boundingBox())!
    const kind = (await page.locator('.md-ev-kind').first().boundingBox())!
    expect(panel.x + panel.width - (kind.x + kind.width)).toBeLessThan(40)
  })

  test('phone: no kind column, no overflow', async ({ page }) => {
    await open(page, 390, none)
    await expect(page.locator('.md-ev-kind').first()).toBeHidden()
    expect(await noOverflow(page)).toBeLessThanOrEqual(0)
  })

  test('without an outage answer there is no "No outages" claim', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await mockRelays(page)
    await installApiMocks(page)
    await page.route('**/api/mints/outages**', r => r.fulfill({ status: 500, json: { error: 'x' } }))
    await page.goto(`${DETAIL}#history`)
    await expect(page.locator('.md-hist-events')).toBeVisible()
    await expect(page.getByTestId('md-ev-none')).toHaveCount(0)
  })
})

test.describe('AU1 + AU2: Audit', () => {
  const day = (b: number) => new Date(Date.now() - b * 86_400_000).toISOString().slice(0, 10)
  const daily7d = [6, 5, 4, 3, 2, 1, 0].map(b => ({ day: day(b), ok: 2, failed: b === 0 ? 1 : 0, other: 0 }))
  const swaps = [
    ...czSwapList(Array.from({ length: 9 }, () => ({ kind: 'w' }))),
    ...czSwapList([{ kind: 'src' }]).map(s => ({ ...s, id: 'd0', direction: 'to' as const, fee: 3 })),
  ]

  test('one panel: head with the switch on the right, verdict left and the small chart right, figures, the link', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1200 })
    await gotoAuditTab(page, { cz: auditCzResponse({ swaps, daily7d }) })
    const panel = page.getByTestId('audit-panel')
    await expect(panel.locator('.md-audit-period')).toBeVisible()
    for (const sel of ['.md-audit-verdict', '.md-audit-chart', '.au-figures', '.md-audit-src']) await expect(panel.locator(sel)).toHaveCount(1)
    const v = (await panel.locator('.md-audit-verdict').boundingBox())!
    const c = (await panel.locator('.md-audit-chart').boundingBox())!
    expect(c.x).toBeGreaterThan(v.x + v.width)
    expect(Math.abs(c.y - v.y)).toBeLessThan(30)
    const cols = await panel.locator('.au-day-col').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [r.width, r.height] }))
    expect(cols).toHaveLength(7)
    for (const [w, h] of cols) { expect(w).toBeLessThanOrEqual(26.5); expect(Math.round(h!)).toBe(84) }
    await expect(panel.locator('.au-day.is-today')).toHaveCount(1)
    await expect(panel.locator('.au-day').last()).toHaveClass(/is-today/)
    const counts = await panel.locator('.au-day').first().evaluate(d => [d.querySelector('.au-day-count')!.getBoundingClientRect().top, d.querySelector('.au-day-col')!.getBoundingClientRect().top])
    expect(counts[0]!).toBeLessThan(counts[1]!)
    await expect(page.locator('.md-audit > section.md-panel')).toHaveCount(2) // the audit panel and Recent swaps
  })

  test('Recent swaps: When · Result · Swap · Amount · Fee · Time; "Withdrawal to host"; fee with unit; "Show all N swaps"', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1200 })
    await gotoAuditTab(page, { cz: auditCzResponse({ swaps, daily7d }) })
    const table = page.locator('.au-table')
    await expect(table.locator('thead th')).toHaveText(['When', 'Result', 'Swap', 'Amount', 'Fee', 'Time'])
    await expect(table.locator('tbody tr').first().locator('td').nth(2)).toHaveText(/^Withdrawal to w0\.example$/)
    await expect(table.locator('tbody tr').first().locator('td').nth(4)).toHaveText('1 sat')
    await expect(page.locator('.audit-swaps-show-all-btn')).toHaveText('Show all 10 swaps')
    const wrap = (await page.locator('.audit-swaps-table-wrap').boundingBox())!
    const t = (await table.boundingBox())!
    expect(Math.abs(t.width - wrap.width)).toBeLessThan(2)
    await page.locator('.audit-swaps-show-all-btn').click()
    await expect(table.locator('tbody tr').last().locator('td').nth(2)).toHaveText(/^Deposit from src0\.example$/)
  })

  test('phone: stacked, figures 2 x 2, swap rows keep their card, no overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 1200 })
    await gotoAuditTab(page, { cz: auditCzResponse({ swaps, daily7d }) })
    const v = (await page.locator('.md-audit-verdict').boundingBox())!
    const c = (await page.locator('.md-audit-chart').boundingBox())!
    expect(c.y).toBeGreaterThan(v.y + v.height - 1)
    const tops = await page.locator('.au-figures .au-dir').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top)))
    expect(new Set(tops).size).toBe(2)
    expect(await page.locator('.au-table tbody tr').first().locator('.au-swap-dir').innerText()).toBe('Withdrawal') // "to" is desktop-only
    expect(await noOverflow(page)).toBeLessThanOrEqual(0)
  })
})

test.describe('RV1: the review dialog', () => {
  async function open(page: Page, width = 1440) {
    await page.setViewportSize({ width, height: 900 })
    await mockRelays(page)
    await installApiMocks(page)
    await loginAs(page, 'peter.bliznak', 'nip07')
    await page.goto(DETAIL)
    await page.locator('.md-tab', { hasText: 'Reviews' }).click()
    await page.locator('.reviews-write-btn').click()
    await expect(page.getByRole('dialog', { name: 'Review Alpha Mint' })).toBeVisible()
  }

  test('title, question, prompt; outline stars of 38 px in 44 px targets; hover previews the word, a click chooses', async ({ page }) => {
    await open(page)
    await expect(page.locator('.rv-modal-sub')).toHaveText('How did this mint work for you?')
    await expect(page.getByTestId('rv-rate-label')).toHaveText('Choose 1 to 5 stars')
    const star = page.locator('.rv-star').nth(3)
    const b = (await star.boundingBox())!
    expect(b.width).toBe(44)
    expect(b.height).toBe(44)
    expect((await star.locator('svg').boundingBox())!.width).toBe(38)
    await star.hover()
    await expect(page.getByTestId('rv-rate-label')).toHaveText('4 · Works well')
    await expect(page.locator('.rv-star[data-preview="true"]')).toHaveCount(4)
    await expect(page.locator('.rv-star[data-filled="true"]')).toHaveCount(0)
    await page.locator('.rv-star').nth(4).click()
    await page.mouse.move(0, 0)
    await expect(page.getByTestId('rv-rate-label')).toHaveText('5 · Works great')
    await expect(page.locator('.rv-star[data-filled="true"]')).toHaveCount(5)
    await expect(page.getByRole('button', { name: '1 star, Avoid it' })).toBeVisible()
    await expect(page.getByRole('button', { name: '3 stars, Works, with problems' })).toBeVisible()
  })

  test('signed by a neutral chip, the field, the public note ABOVE the buttons, "Publish review"', async ({ page }) => {
    await open(page)
    await page.locator('.rv-star').nth(4).click()
    await expect(page.locator('.rv-signer-label')).toHaveText('Signed by')
    const chip = page.locator('.rv-signer-badge')
    await expect(chip).toHaveText('Browser extension')
    expect(await chip.evaluate(e => getComputedStyle(e).borderTopLeftRadius)).toBe('5px')
    await expect(page.getByLabel('What should others know? (optional)')).toHaveAttribute('placeholder', 'Deposits, withdrawals, fees, outages…')
    await expect(page.locator('.rv-charcount')).toHaveText('0 / 500 characters')
    await expect(page.locator('.rv-charcount .sr-only')).toHaveText(' characters') // shown as "0 / 500"; the word is for screen readers
    const note = page.getByTestId('rv-public-note')
    await expect(note).toHaveText('Your review is public on Nostr. If you review this mint again, the new review replaces this one.')
    const publish = page.getByRole('button', { name: 'Publish review' })
    expect((await note.boundingBox())!.y).toBeLessThan((await publish.boundingBox())!.y)
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible()
    await expect(page.locator('.rv-modal')).not.toContainText('permanently')
  })
})

test.describe('ST2 + ST3: Stats', () => {
  const k = (c: string) => '03' + c.repeat(32)
  const m = (n: string) => ({ url: `https://${n}.example`, name: n })
  const concentration = {
    hostedMints: 10, topHosts: [{ asn: 24940, org: 'Hetzner Online GmbH', country: 'DE', mints: 4, percent: 40, mintList: [m('b')] }],
    otherHosts: { mints: 0, networks: 0, hosts: [] }, liveMints: 12, lnCheckedMints: 10,
    sharedNodes: [{ node: k('ab'), via: 'payee', mints: [m('a'), m('b')], info: null }], mintsOnSharedNodes: 2, sharedNodeCount: 1,
    lnHosts: { mints: 8, top: [{ asn: 24940, org: 'Hetzner Online GmbH', country: 'DE', mints: 5, percent: 63, mintList: [m('a'), m('b')] }, { asn: 16509, org: 'Amazon.com', country: 'US', mints: 3, percent: 38 }], other: { mints: 0, networks: 0 }, torOnly: 2, torOnlyList: [m('a')] },
  }
  async function open(page: Page, width = 1440) {
    await page.setViewportSize({ width, height: 1200 })
    await mockRelays(page)
    await installApiMocks(page)
    await page.route('**/api/stats', r => r.fulfill({ json: { ...MOCK_STATS, concentration } }))
    await page.goto('/stats')
    await expect(page.getByTestId('stats-where-run')).toBeVisible()
  }

  test('Software in use: each implementation has a freshness bar and a sentence; outdated in amber; the row still opens', async ({ page }) => {
    await open(page)
    await expect(page.locator('.stats-sw-panel .stats-panel-desc')).toHaveText('Online mints by implementation. Open one for its versions.')
    const row = page.getByTestId('sw-row').first()
    await expect(row.locator('.sw-fresh-bar i').first()).toBeVisible()
    await expect(row.getByTestId('sw-fresh-text')).toHaveText(/^\d+ on the latest \d+\.\d+/)
    const warn = row.locator('.sw-fresh-warn')
    if (await warn.count()) expect(await warn.evaluate(e => getComputedStyle(e).color)).not.toBe(await row.getByTestId('sw-fresh-text').evaluate(e => getComputedStyle(e).color))
    await row.click()
    await expect(page.getByRole('dialog')).toBeVisible()
  })

  test('Where the mints run: Lightning node hosting rows, the grey Tor row, the check sentence in the foot', async ({ page }) => {
    await open(page)
    await page.getByRole('tab', { name: 'Lightning nodes' }).click()
    const sec = page.getByTestId('stats-run-ln-hosts')
    await expect(sec.locator('.stats-run-sub')).toHaveText('Lightning node hosting')
    // X10 (review 2026-12-19): the explanation is the ⓘ after the heading; the line keeps the fact.
    await expect(sec.locator('.stats-run-meta')).toHaveText('5 of 8 on Hetzner Online.')
    await sec.locator('.stats-run-sub [data-tooltip-trigger]').click()
    await expect(page.getByRole('tooltip')).toHaveText('Network of the public Lightning node behind each mint.')
    await page.keyboard.press('Escape')
    await expect(sec.getByTestId('stats-run-ln-host')).toHaveText([/^Hetzner OnlineAS24940 · DE\s*5$/, /^Amazon\.comAS16509 · US\s*3$/])
    await expect(sec.getByTestId('stats-run-ln-tor')).toHaveText(/^Tor only, no network known\s*2$/)
    await expect(page.getByTestId('stats-conc-ln-progress')).toHaveCount(0)
    // X10: the "goes down too" sentence joined the sources ⓘ; the foot keeps the check.
    await expect(page.getByTestId('stats-run-foot')).toHaveText('Lightning nodes are checked once a day: 10 of 12 online mints so far.')
  })

  // 2026-12-17 (owner): the Lightning node hosting rows open the mint list like Hosting providers; a row without its
  // mints (an older cached answer) stays static.
  test('Lightning node hosting: a network row and the Tor row open the mint list', async ({ page }) => {
    await open(page)
    await page.getByRole('tab', { name: 'Lightning nodes' }).click()
    const rows = page.getByTestId('stats-run-ln-host')
    await expect(rows.nth(0)).toHaveAttribute('role', 'button')
    await expect(rows.nth(1)).not.toHaveAttribute('role', 'button')
    await rows.nth(0).click()
    const dlg = page.getByRole('dialog')
    await expect(dlg).toBeVisible()
    await expect(dlg).toContainText('Hetzner Online')
    await expect(dlg).toContainText('runs on Hetzner Online')
    await page.keyboard.press('Escape')
    await expect(dlg).toHaveCount(0)
    await page.getByTestId('stats-run-ln-tor').click()
    await expect(page.getByRole('dialog')).toContainText('Tor only, no network known')
  })

  for (const width of [390, 768, 1440]) {
    test(`no overflow at ${width}px`, async ({ page }) => {
      await open(page, width)
      expect(await noOverflow(page)).toBeLessThanOrEqual(0)
    })
  }
})
