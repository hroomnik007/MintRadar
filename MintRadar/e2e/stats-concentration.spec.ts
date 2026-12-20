import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_STATS } from './fixtures/mocks'
import { resize } from './fixtures/settle'

// "Where the mints run" on Stats (ST5, owner-approved review 2026-12-16; it was "Mints that can fail together", 2026-12-14):
// cities | hosting providers | shared Lightning nodes from /api/stats `concentration`; every row opens the mint list sheet.

const K = (c: string) => '03' + c.repeat(64)
const MOCK_CONCENTRATION = {
  hostedMints: 4,
  topHosts: [
    { asn: 13335, org: 'Cloudflare, Inc.', country: 'US', mints: 2, percent: 50 },
    { asn: 24940, org: 'Hetzner Online GmbH', country: 'DE', mints: 1, percent: 25 },
    { asn: 14061, org: 'DigitalOcean, LLC', country: 'US', mints: 1, percent: 25 },
  ],
  otherHosts: { mints: 0, networks: 0 },
  lnCheckedMints: 4,
  sharedNodes: [
    { node: K('a1'), via: 'hint', mints: [{ url: 'https://alpha.mint.example', name: 'Alpha Mint' }, { url: 'https://bravo.mint.example', name: 'Bravo Mint' }, { url: 'https://delta.mint.example', name: 'Delta Mint' }] },
  ],
  mintsOnSharedNodes: 3,
  sharedNodeCount: 1,
}

async function openStats(page: Page, stats: object, width = 1440) {
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/stats', r => r.fulfill({ json: stats }))
  await resize(page, width, 900)
  await page.goto('/stats')
}

const M = (n: string) => ({ url: `https://${n.toLowerCase()}.mint.example`, name: `${n} Mint` })
const panel = (page: Page) => page.getByTestId('stats-where-run')

test('Stats: one panel, three columns; hosting share and shared-node figures in the column heads; no chips', async ({ page }) => {
  await openStats(page, { ...MOCK_STATS, concentration: MOCK_CONCENTRATION })
  await expect(panel(page).getByRole('heading', { name: 'Where the mints run' })).toBeVisible()
  await expect(page.getByTestId('stats-concentration')).toHaveCount(0)
  await expect(page.getByText('Where the mints are', { exact: true })).toHaveCount(0)
  await expect(panel(page).locator('.stats-run-sub')).toHaveText(['Cities', 'Hosting providers', 'Shared Lightning nodes'])
  await expect(page.getByTestId('stats-run-hosts')).toContainText('50% on one host')
  await expect(page.getByTestId('stats-run-hosts').locator('.stats-run-row')).toHaveCount(3)
  await expect(page.getByTestId('stats-run-hosts').locator('.stats-run-row').nth(1)).toContainText('Hetzner Online')
  await expect(page.getByTestId('stats-run-nodes')).toContainText('3 mints on 1 node')
  await expect(page.getByTestId('stats-run-node')).toContainText('03a1…a1a1')
  await expect(panel(page).locator('.stats-conc-chip, a')).toHaveCount(0)
  // S8: three numbers first, then one list at a time behind tabs (Cities is open)
  await expect(page.getByTestId('stats-run-tiles').locator('.stats-run-tile')).not.toHaveCount(0)
  await expect(page.getByRole('tab')).toHaveText(['Cities', 'Hosting', 'Lightning nodes'])
  await expect(page.getByTestId('stats-run-cities')).toBeVisible()
  await expect(page.getByTestId('stats-run-hosts')).toBeHidden()
  await page.getByRole('tab', { name: 'Hosting' }).click()
  await expect(page.getByTestId('stats-run-hosts')).toBeVisible()
  await expect(page.getByTestId('stats-run-cities')).toBeHidden()
})

test('Stats: a shared node opens its mints, with name, channels, capacity and the mempool.space link in the dialog', async ({ page }) => {
  const key = '03' + 'a1'.repeat(32)
  const named = { node: key, via: 'payee', mints: MOCK_CONCENTRATION.sharedNodes[0]!.mints, info: { inGraph: true, alias: 'minibits.cash', capacitySat: 297713563, channels: 28 } }
  const priv = { node: K('b2'), via: 'payee', mints: MOCK_CONCENTRATION.sharedNodes[0]!.mints.slice(0, 2), info: { inGraph: false, alias: null, capacitySat: null, channels: null } }
  await openStats(page, { ...MOCK_STATS, concentration: { ...MOCK_CONCENTRATION, sharedNodes: [named, priv], sharedNodeCount: 2 } })
  await page.getByRole('tab', { name: 'Lightning nodes' }).click()
  const rows = page.getByTestId('stats-run-node')
  await expect(rows.first()).toContainText('minibits.cash')
  await expect(rows.nth(1)).toContainText('03b2…b2b2')
  await rows.first().click()
  const dialog = page.getByRole('dialog', { name: 'Lightning node minibits.cash' })
  await expect(dialog).toContainText('28 channels · 2.98 BTC')
  const link = dialog.getByRole('link', { name: /mempool\.space/ })
  await expect(link).toHaveAttribute('href', `https://mempool.space/lightning/node/${key}`)
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(dialog.locator('.stats-mrow, .nut-modal-row').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await rows.nth(1).click()
  await expect(page.getByRole('dialog')).toContainText('Not in the public Lightning graph (private node)')
})

test('Stats: no shared node says so; an API without concentration still shows cities', async ({ page }) => {
  await openStats(page, { ...MOCK_STATS, concentration: { ...MOCK_CONCENTRATION, sharedNodes: [], mintsOnSharedNodes: 0, sharedNodeCount: 0 } })
  await expect(page.getByTestId('stats-run-nodes')).toContainText('No two of the 4 checked mints share a Lightning node.')
  await openStats(page, MOCK_STATS)
  await expect(page.getByTestId('stats-run-hosts')).toContainText('No hosting data yet.')
  await expect(page.getByTestId('stats-run-cities')).toBeVisible()
})

for (const width of [390, 320]) {
  test(`Stats: Where the mints run fits ${width} px without horizontal scroll, one column under the other`, async ({ page }) => {
    await openStats(page, { ...MOCK_STATS, concentration: MOCK_CONCENTRATION }, width)
    await expect(panel(page)).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    const box = await panel(page).boundingBox()
    expect(box!.x + box!.width).toBeLessThanOrEqual(width)
    await page.getByRole('tab', { name: 'Hosting' }).click()
    await expect(page.getByTestId('stats-run-hosts')).toBeVisible()
    const tabs = await page.getByRole('tab').evaluateAll(els => els.map(e => e.getBoundingClientRect().right))
    expect(Math.max(...tabs)).toBeLessThanOrEqual(width)
  })
}

test('Stats: a hosting row opens the same mint list sheet as a NUT row; phones list 5 rows, then "Show all"', async ({ page }) => {
  const hosts = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'].map((n, i) => ({ asn: 64500 + i, org: `${n} Hosting`, country: 'SK', mints: 1, percent: 10, mintList: [M(n)] }))
  const conc = {
    ...MOCK_CONCENTRATION,
    topHosts: [{ ...MOCK_CONCENTRATION.topHosts[0]!, mintList: [M('Alpha'), M('Bravo')] }, ...hosts.slice(0, 2)],
    otherHosts: { mints: 4, networks: 4, hosts: hosts.slice(2) },
    liveMints: 46, lnCheckedMints: 2, sharedNodes: [], mintsOnSharedNodes: 0, sharedNodeCount: 0,
  }
  await openStats(page, { ...MOCK_STATS, concentration: conc }, 390)
  await page.getByRole('tab', { name: 'Hosting' }).click()
  const col = page.getByTestId('stats-run-hosts')
  await expect(col.locator('.stats-run-row')).toHaveCount(5)
  await col.getByRole('button', { name: 'Show all 7 providers' }).click()
  await expect(col.locator('.stats-run-row')).toHaveCount(7)
  // 2026-12-17: an open column offers "Show less", which cuts it back to 5.
  await col.getByRole('button', { name: 'Show less' }).click()
  await expect(col.locator('.stats-run-row')).toHaveCount(5)
  await col.getByRole('button', { name: 'Show all 7 providers' }).click()
  await expect(col.locator('.stats-run-row')).toHaveCount(7)
  await col.getByTestId('stats-run-host').first().click()
  const dialog = page.getByRole('dialog', { name: 'Cloudflare' })
  await expect(dialog).toContainText('AS13335 · US · 2 online mints')
  await expect(dialog).toContainText('If Cloudflare goes down, these mints go down with it.')
  await expect(dialog.getByText('Alpha Mint')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('stats-run-foot')).toHaveText('Lightning nodes are checked once a day: 2 of 46 online mints so far.') // ST3: the progress line moved to the foot; X10 (2026-12-19): the "goes down too" sentence is in the sources ⓘ
  await expect(page.getByTestId('stats-run-nodes')).toContainText('No two of the 2 checked mints share a Lightning node so far.')
  await resize(page, 1440, 900)
  await expect(col.locator('.stats-run-row')).toHaveCount(7)
  await expect(col.getByRole('button', { name: /Show all/ })).toHaveCount(0)
})
