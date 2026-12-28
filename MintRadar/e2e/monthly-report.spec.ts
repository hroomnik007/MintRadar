import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_STATS } from './fixtures/mocks'
import { resize, networkQuiet } from './fixtures/settle'
import { naddrEncode } from 'nostr-tools/nip19'

// Monthly reports (docs/claude/monthly-reports.md): the frozen report page, the archive, and the Stats entry (card on
// desktop, one split row on a phone, a small link 14 days after the month closed).

const daily = (month: string, n: number) => Array.from({ length: n }, (_, i) => ({ day: `${month}-${String(i + 1).padStart(2, '0')}`, uptimePct: i === 17 ? 93.1 : 97.5 }))
const bars = (n: number) => Array.from({ length: n }, (_, i) => (i > 12 ? 0 : 100))
const facts = { joined: 1, wentQuiet: 1, cameBack: 0, movers: 2, upgrades: 2, nutChanges: 1, uptimeChange: 0, paymentFailures: 1, total: 8 }
const nutshell = { label: 'Nutshell', line: '0.22', onLine: 13, total: 29, prevOnLine: 9, prevTotal: 29 }

const NOVEMBER = {
  formatVersion: 1, month: '2026-11', start: '2026-11-01T00:00:00.000Z', end: '2026-12-01T00:00:00.000Z',
  frozenAt: '2026-12-01T02:05:00.000Z', rebuilt: false, methodologyVersion: 9, baseline: false, prevMonth: '2026-10',
  summary: '52 mints answered in November. Live mints averaged 97.3% uptime, 1 new mint joined, RoutstrMint went quiet and 13 of 29 Nutshell mints run 0.22.',
  network: { trackedCount: 63, liveCount: 52, silentCount: 11, avgUptimePct: 97.3, mintsAt999: 26, avgScore: 80, daily: daily('2026-11', 30) },
  prev: { liveCount: 51, avgUptimePct: 97.7, mintsAt999: 23, avgScore: 78, paymentsFailedPct: 15 },
  same: { count: 49, uptimePct: 97.5, prevUptimePct: 97.9, at999: 25, prevAt999: 23, score: 80, prevScore: 79 },
  joined: [{ url: 'https://alpha.mint.example', name: 'Alpha Mint', firstSeen: '2026-11-22T07:16:39.834Z', version: 'Nutshell/0.22.1', endScore: 71, daysOnline: 9 }],
  wentQuiet: [{ url: 'https://charlie.mint.example', name: 'Charlie Mint', offlineSince: '2026-11-13T08:30:12.642Z', endScore: 39 }],
  offlineAtEnd: [],
  cameBack: [],
  movers: {
    rose: [{ url: 'https://delta.mint.example', name: 'Delta Mint', prevScore: 83, score: 97, delta: 14, daily: Array.from({ length: 30 }, (_, i) => 83 + Math.round(i / 2)) }],
    fell: [{ url: 'https://bravo.mint.example', name: 'Bravo Mint', prevScore: 95, score: 55, delta: -40, prevUptimePct: 99.98, uptimePct: 99.96, failedPct: 79, daily: Array.from({ length: 30 }, (_, i) => 95 - i) }],
    total: 2,
  },
  outages: [{ url: 'https://charlie.mint.example', name: 'Charlie Mint', longestMs: 17 * 86_400_000, startedAt: '2026-11-13T08:30:12.642Z', ongoing: true, daily: bars(30) }],
  software: {
    lines: [nutshell],
    upgrades: [
      { url: 'https://delta.mint.example', name: 'Delta Mint', from: '0.21.0', to: '0.22.1', at: '2026-11-12T00:00:00.000Z', software: 'Nutshell' },
      { url: 'https://bravo.mint.example', name: 'Bravo Mint', from: '0.18.1', to: '0.18.2', at: '2026-11-10T00:00:00.000Z', software: 'cdk-mintd' },
    ],
    upgradesTotal: 2,
  },
  nuts: { counts: { '29': 43 }, known: 50, compared: 48, changes: [{ nut: '29', count: 43, delta: 5 }] },
  reviews: { newCount: 41, total: 371, byMint: [{ url: 'https://alpha.mint.example', name: 'Alpha Mint', count: 9 }] },
  payments: {
    days: 28, from: '2026-11-03', to: '2026-11-30', total: 1502, blamed: 196, failedPct: 13,
    rows: [
      { url: 'https://bravo.mint.example', name: 'Bravo Mint', uptimePct: 99.96, sent: 12, received: 17, total: 29, blamed: 23, failedPct: 79 },
      { url: 'https://delta.mint.example', name: 'Delta Mint', uptimePct: 88.37, sent: 41, received: 45, total: 86, blamed: 19, failedPct: 22 },
    ],
  },
  silentAllMonth: [{ url: 'https://echo.mint.example', name: 'Echo Mint' }],
  facts,
}
const LIST = [
  { month: '2026-11', frozenAt: NOVEMBER.frozenAt, rebuilt: false, baseline: false, summary: NOVEMBER.summary, facts, joined: 1, wentQuiet: 1, topSoftware: nutshell, daily: daily('2026-11', 30), naddr: null },
  { month: '2026-10', frozenAt: '2026-11-29T22:01:28.317Z', rebuilt: true, baseline: true, summary: 'October.', facts, joined: 2, wentQuiet: 3, topSoftware: null, daily: daily('2026-10', 31), naddr: null },
]
const LATEST = { month: '2026-11', frozenAt: NOVEMBER.frozenAt, joined: 1, wentQuiet: 1, topSoftware: nutshell }
const NADDR = naddrEncode({ kind: 30023, pubkey: 'd'.repeat(64), identifier: 'mintradar-report-2026-11' })

async function open(page: Page, path: string, width: number, now = '2026-12-03T10:00:00Z', report: typeof NOVEMBER = NOVEMBER) {
  await page.clock.install({ time: new Date(now) })
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/stats', route => route.fulfill({ json: { ...MOCK_STATS, latestReport: LATEST } }))
  await page.route('**/api/reports', route => route.fulfill({ json: { reports: LIST } }))
  await page.route('**/api/reports/2026-11', route => route.fulfill({ json: { report, naddr: NADDR, newerMonth: null, olderMonth: '2026-10' } }))
  await page.route('**/api/reports/2026-07', route => route.fulfill({ status: 404, json: { error: 'No report for this month' } }))
  await resize(page, width, 900)
  await page.goto(path)
  await networkQuiet(page)
}

for (const width of [1280, 390]) {
  test(`the report page at ${width}px: month, changes, payments, no sideways scroll`, async ({ page }) => {
    await open(page, '/reports/2026-11', width)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('November 2026')
    await expect(page.locator('.rp-frozen')).toHaveText('Frozen on 1 December 2026')
    // four figures; uptime and score changes compare the same mints in both months (2026-12-28)
    await expect(page.locator('.rp-kpi dt')).toHaveText([/^Live mints/, /^Average uptime/, /^At 99.9% or better/, /^Average score/])
    await expect(page.locator('.rp-kpi').nth(1)).toContainText('97.3%')
    await expect(page.locator('.rp-kpi').nth(1)).toContainText('−0.4 pt since October')
    await expect(page.locator('.rp-kpi').nth(3)).toContainText('+1 since October')
    await expect(page.locator('.rp-note')).toHaveText('Changes in uptime and score compare the 49 mints that answered in both months.')
    // the month in short: one jump link per section with news (point 2)
    await expect(page.locator('.rp-heads .rp-hk')).toHaveText(['Outage', 'Payments', 'Scores', 'Software', 'NUTs', 'Reviews'])
    await expect(page.locator('.rp-heads li').nth(1)).toContainText('196 of 1,502 payments failed on the mint')
    // phones: a sticky row of section links (R3)
    const tabs = page.getByRole('navigation', { name: 'Sections of this report' })
    if (width === 390) await expect(tabs.getByRole('button')).toHaveText(['Summary', 'Uptime', 'Scores', 'Payments', 'Software'])
    else await expect(tabs).toBeHidden()
    await expect(page.locator('.rp-legend')).toContainText('November average, 97.3%')
    await expect(page.locator('.rp-grp.is-join .rp-n')).toHaveText('1')
    await expect(page.locator('.rp-grp.is-gone')).toContainText('Charlie Mint')
    await expect(page.locator('.rp-zero')).toHaveText(['No mint came back after a quiet month.'])
    await expect(page.locator('.rp-payt tbody tr')).toHaveCount(2)
    await expect(page.locator('.rp-payt tbody tr').first()).toContainText('23 of 29')
    await expect(page.locator('.rp-fsum')).toContainText('13%')
    // NUT counts carry their denominator (owner 2026-11-30: a bare "43" was unclear)
    await expect(page.locator('.rp-nutr').first()).toContainText('43 of 50')
    // changes among the same mints (2026-12-01: a mint that left had shown as "−1" on every NUT)
    await expect(page.locator('#rp-nuts + .rp-pd')).toHaveText('Added or dropped among the 48 mints known in both months.')
    await expect(page.locator('.rp-mover').first()).toContainText('83 to 97')
    // the reason beside a move, and how many more moved (2026-12-28)
    await expect(page.locator('.rp-mover').nth(1).locator('.rp-why')).toHaveText('79% of payments failed on the mint')
    // the score rules changed in both compared months (2026-12-28): said beside the movers
    await expect(page.locator('.rp-rules')).toContainText('changed 4 times in October and 3 times in November')
    await expect(page.locator('.rp-rules').getByRole('link', { name: 'See what changed' })).toHaveAttribute('href', '/methodology#change-log')
    await expect(page.locator('#rp-days + .rp-pd')).toContainText('The axis starts at 90%.')
    // upgrades: one row per mint with its software, Nutshell first (owner 2026-11-30 / 2026-12-01, point 8)
    await expect(page.locator('.rp-upgt tbody tr')).toHaveCount(2)
    await expect(page.locator('.rp-upgt tbody tr').first()).toContainText('Delta Mint')
    await expect(page.locator('.rp-upgt tbody tr').nth(1)).toContainText('cdk-mintd')
    await expect(page.locator('.rp-swr').first()).toContainText('13 of 29 mints')
    // no method paragraph and no operator-review note on the report page (owner 2026-11-30)
    await expect(page.locator('main')).not.toContainText('How this is measured')
    await expect(page.locator('main')).not.toContainText('own operator')
    await expect(page.getByRole('link', { name: 'Read on Nostr' })).toHaveAttribute('href', `https://njump.me/${NADDR}`)
    await expect(page.getByRole('link', { name: 'October 2026' })).toHaveAttribute('href', '/reports/2026-10')
    await expect(page.locator('.rp-pager')).toContainText('Previous month')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    // the failures of every payment row are on screen, also on a phone (they were pushed off at 390 px)
    const fail = page.locator('.rp-payt tbody tr').first().locator('.rp-c-fail')
    const fb = await fail.boundingBox()
    expect(fb && fb.x + fb.width).toBeLessThanOrEqual(width)
    await expect(page).toHaveTitle('State of Cashu mints: November 2026 | MintRadar')
  })
}

test('payments: no sent / received column while no row has the counts', async ({ page }) => {
  const rows = NOVEMBER.payments.rows.map(r => ({ ...r, sent: null, received: null }))
  await open(page, '/reports/2026-11', 1280, undefined, { ...NOVEMBER, payments: { ...NOVEMBER.payments, rows } } as unknown as typeof NOVEMBER)
  await expect(page.locator('.rp-payt thead th')).toHaveCount(5)
  await expect(page.locator('.rp-payt')).not.toContainText('Sent / received')
})

test('payments on a phone: five rows, all of them, and back', async ({ page }) => {
  const rows = Array.from({ length: 7 }, (_, i) => ({ ...NOVEMBER.payments.rows[0]!, url: `https://m${i}.mint.example`, name: `Mint ${i}` }))
  await open(page, '/reports/2026-11', 390, undefined, { ...NOVEMBER, payments: { ...NOVEMBER.payments, rows } })
  await expect(page.locator('.rp-payt tbody tr')).toHaveCount(5)
  await page.getByRole('button', { name: 'Show all 7 mints' }).click()
  await expect(page.locator('.rp-payt tbody tr')).toHaveCount(7)
  await page.getByRole('button', { name: 'Show less' }).click()
  await expect(page.locator('.rp-payt tbody tr')).toHaveCount(5)
  const again = page.getByRole('button', { name: 'Show all 7 mints' })
  await expect(again).toHaveAttribute('aria-expanded', 'false')
  await expect(again).toBeInViewport()
})

test('movers and reviews: three rows, then every one of them, nothing is only counted', async ({ page }) => {
  const mover = (i: number) => ({ ...NOVEMBER.movers.fell[0]!, url: `https://m${i}.mint.example`, name: `Mint ${i}`, daily: [] })
  const byMint = Array.from({ length: 6 }, (_, i) => ({ url: `https://m${i}.mint.example`, name: `Mint ${i}`, count: 6 - i }))
  await open(page, '/reports/2026-11', 1280, undefined, { ...NOVEMBER, movers: { ...NOVEMBER.movers, fell: [0, 1, 2, 3, 4].map(mover), total: 6 }, reviews: { ...NOVEMBER.reviews, byMint } } as unknown as typeof NOVEMBER)
  for (const [id, row, few, all] of [['rp-movers', '.rp-mover', 4, 6], ['rp-rev', '.rp-upg', 3, 6]] as const) {
    const panel = page.locator(`section[aria-labelledby=${id}]`)
    await expect(panel.locator(row)).toHaveCount(few)
    await panel.getByRole('button', { name: 'Show all 6 mints' }).click()
    await expect(panel.locator(row)).toHaveCount(all)
    await panel.getByRole('button', { name: 'Show less' }).click()
    await expect(panel.locator(row)).toHaveCount(few)
  }
  await expect(page.locator('main')).not.toContainText('not listed')
})

test('software: a new release line is compared with the previous month\'s newest line, without a +/- on the new line', async ({ page }) => {
  const lines = [{ ...nutshell, prevOnLine: 0, prevTotal: 33, prevNewest: { line: '0.21', onLine: 14, total: 33 } }]
  await open(page, '/reports/2026-11', 1280, undefined, { ...NOVEMBER, software: { ...NOVEMBER.software, lines } } as unknown as typeof NOVEMBER)
  const row = page.locator('.rp-swr').first()
  await expect(row.locator('.rp-val')).toHaveText('13 of 29 mints')
  await expect(row.locator('.rp-swprev')).toHaveText("New release line in November. October's newest, Nutshell 0.21: 14 of 33 mints.")
  await expect(row.locator('.rp-track b')).toHaveCount(0)
})

test('a line of the month in short moves to its panel and focuses its heading', async ({ page }) => {
  await open(page, '/reports/2026-11', 1280)
  await page.locator('.rp-heads a', { hasText: 'Payments' }).click()
  await expect(page.locator('#rp-pay')).toBeFocused()
  await expect(page.locator('#rp-pay')).toBeInViewport()
  expect(new URL(page.url()).pathname).toBe('/reports/2026-11')
})

test('a month without a report says so and links the archive', async ({ page }) => {
  await open(page, '/reports/2026-07', 1280)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('There is no report for July 2026')
  await expect(page.getByRole('link', { name: 'See all monthly reports' })).toHaveAttribute('href', '/reports')
})

test('the archive lists every frozen month, newest first, and marks a rebuilt one', async ({ page }) => {
  await open(page, '/reports', 1280)
  await expect(page.locator('.rp-am')).toHaveText(['November 2026', 'October 2026'])
  await expect(page.locator('.rp-arow').nth(1).locator('.rp-state')).toHaveText('Built from history')
})

test('Stats: the fresh entry is a card on desktop and one split row without facts on a phone', async ({ page }) => {
  await open(page, '/stats', 1280)
  const card = page.locator('.rp-card')
  await expect(card).toBeVisible()
  await expect(card).toContainText('November 2026')
  await expect(card.getByRole('link', { name: 'Read the report' })).toHaveAttribute('href', '/reports/2026-11')
  await expect(page.locator('.rp-erow')).toBeHidden()
  await resize(page, 390, 844)
  await expect(card).toBeHidden()
  const row = page.locator('.rp-erow')
  await expect(row).toBeVisible()
  await expect(row.locator('.rp-erow-main')).toHaveText(/November 2026 report\s*Read/)
  await expect(row.locator('.rp-erow-main')).toHaveAttribute('href', '/reports/2026-11')
  await expect(row.getByRole('link', { name: 'All reports' })).toHaveAttribute('href', '/reports')
  await expect(row).not.toContainText('joined')
  // Still one line at 360 px (common Android width); at 320 px the month wraps onto a second line inside the row.
  await resize(page, 360, 740)
  const box = await row.boundingBox()
  expect(box?.height).toBeLessThanOrEqual(50)
})

test('Stats: 14 days after the month closed only a small link is left', async ({ page }) => {
  await open(page, '/stats', 1280, '2026-12-16T10:00:00Z')
  await expect(page.locator('.rp-card')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Monthly report: November 2026' })).toHaveAttribute('href', '/reports/2026-11')
})
