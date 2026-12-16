import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_STATS } from './fixtures/mocks'
import { resize } from './fixtures/settle'

// "Mints that can fail together" on Stats (2026-12-14): /api/stats `concentration` (hosting networks of the online mints,
// Lightning nodes several mints share from the daily unpaid deposit invoice). Below the board, absent from an older API.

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

test('Stats: the concentration panel shows hosting shares and the shared Lightning node with its mints', async ({ page }) => {
  await openStats(page, { ...MOCK_STATS, concentration: MOCK_CONCENTRATION })
  const panel = page.getByTestId('stats-concentration')
  await expect(panel.getByRole('heading', { name: 'Mints that can fail together' })).toBeVisible()
  await expect(panel).toContainText('50%')
  await expect(panel).toContainText('on one host (Cloudflare)')
  await expect(panel).toContainText('3mints share a Lightning node')
  await expect(panel.locator('.stats-conc-host')).toHaveCount(3)
  await expect(panel.locator('.stats-conc-host').nth(1)).toContainText('Hetzner Online')
  await expect(panel.locator('.stats-conc-key')).toHaveText('03a1…a1a1')
  await expect(panel).toContainText('Reached through a liquidity provider')
  const chip = panel.getByRole('link', { name: 'Bravo Mint' })
  await expect(chip).toHaveAttribute('href', `/mint/${encodeURIComponent('https://bravo.mint.example')}`)
  await chip.click()
  await expect(page).toHaveURL(/\/mint\//)
})

test('Stats: a shared node in the public graph shows its name, channels, capacity and a mempool.space link; a private one says so', async ({ page }) => {
  // A real 33-byte key (K() above makes a longer one, which gets no link).
  const key = '03' + 'a1'.repeat(32)
  const named = { node: key, via: 'payee', mints: MOCK_CONCENTRATION.sharedNodes[0]!.mints, info: { inGraph: true, alias: 'minibits.cash', capacitySat: 297713563, channels: 28 } }
  const priv = { node: K('b2'), via: 'payee', mints: MOCK_CONCENTRATION.sharedNodes[0]!.mints.slice(0, 2), info: { inGraph: false, alias: null, capacitySat: null, channels: null } }
  await openStats(page, { ...MOCK_STATS, concentration: { ...MOCK_CONCENTRATION, sharedNodes: [named, priv], sharedNodeCount: 2 } })
  const panel = page.getByTestId('stats-concentration')
  await expect(panel.getByTestId('stats-conc-node-name')).toContainText('minibits.cash')
  await expect(panel.getByTestId('stats-conc-node-name')).toContainText('03a1…a1a1')
  await expect(panel.getByTestId('stats-conc-node-meta')).toContainText('28 channels · 2.98 BTC')
  const link = panel.getByRole('link', { name: /mempool\.space/ })
  await expect(link).toHaveAttribute('href', `https://mempool.space/lightning/node/${key}`)
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(panel.getByTestId('stats-conc-node-private')).toHaveText('Not in the public Lightning graph (private node)')
  await expect(panel.locator('.stats-conc-key')).toHaveText('03b2…b2b2')
})

test('Stats: no shared node says so; an API without concentration shows no panel', async ({ page }) => {
  await openStats(page, { ...MOCK_STATS, concentration: { ...MOCK_CONCENTRATION, sharedNodes: [], mintsOnSharedNodes: 0, sharedNodeCount: 0 } })
  await expect(page.getByTestId('stats-concentration')).toContainText('No two of the 4 checked mints share a Lightning node.')
  await openStats(page, MOCK_STATS)
  await expect(page.locator('.stats-nut-panel')).toBeVisible()
  await expect(page.getByTestId('stats-concentration')).toHaveCount(0)
})

for (const width of [390, 320]) {
  test(`Stats: the concentration panel fits ${width} px without horizontal scroll`, async ({ page }) => {
    await openStats(page, { ...MOCK_STATS, concentration: MOCK_CONCENTRATION }, width)
    const panel = page.getByTestId('stats-concentration')
    await expect(panel).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    const box = await panel.boundingBox()
    expect(box!.x + box!.width).toBeLessThanOrEqual(width)
  })
}

test('Stats: a hosting row opens its mints; the other providers open below; the Lightning check shows its progress', async ({ page }) => {
  const m = (n: string) => ({ url: `https://${n.toLowerCase()}.mint.example`, name: `${n} Mint` })
  const conc = {
    ...MOCK_CONCENTRATION,
    topHosts: [
      { ...MOCK_CONCENTRATION.topHosts[0]!, mintList: [m('Alpha'), m('Bravo')] },
      { ...MOCK_CONCENTRATION.topHosts[1]!, mintList: [m('Charlie')] },
    ],
    otherHosts: { mints: 1, networks: 1, hosts: [{ asn: 64500, org: 'Tiny Hosting', country: 'SK', mints: 1, percent: 25, mintList: [m('Delta')] }] },
    liveMints: 46, lnCheckedMints: 2, sharedNodes: [], mintsOnSharedNodes: 0, sharedNodeCount: 0,
  }
  // One column (below 769 px): the other providers sit behind a button.
  await openStats(page, { ...MOCK_STATS, concentration: conc }, 390)
  const panel = page.getByTestId('stats-concentration')
  const cf = panel.getByTestId('stats-conc-host').first()
  await expect(cf).toHaveAttribute('aria-expanded', 'false')
  await expect(panel.getByRole('link', { name: 'Alpha Mint' })).toHaveCount(0)
  await cf.click()
  await expect(cf).toHaveAttribute('aria-expanded', 'true')
  await expect(panel.getByRole('link', { name: 'Alpha Mint' })).toBeVisible()
  await expect(panel.getByRole('link', { name: 'Bravo Mint' })).toHaveAttribute('href', `/mint/${encodeURIComponent('https://bravo.mint.example')}`)
  const more = panel.getByTestId('stats-conc-more')
  await expect(more).toHaveText('1 more mint on 1 other provider')
  await more.click()
  await expect(panel.getByTestId('stats-conc-host')).toHaveCount(3)
  await expect(panel.getByTestId('stats-conc-host').nth(2)).toContainText('Tiny Hosting')
  await expect(more).toHaveText('Show fewer providers')
  await expect(panel.getByTestId('stats-conc-ln-progress')).toHaveText('Checked 2 of 46 online mints so far. Each mint is checked once a day.')
  await expect(panel).toContainText('No two of the 2 checked mints share a Lightning node so far.')
  // Two columns (owner 2026-12-16): every provider listed at once, no button, the column titled "Hosting providers".
  await resize(page, 1440, 900)
  await expect(panel.getByTestId('stats-conc-more')).toHaveCount(0)
  await expect(panel.getByTestId('stats-conc-host')).toHaveCount(3)
  await expect(panel.locator('.stats-conc-sub').first()).toHaveText('Hosting providers')
  // Sentence-case sub-headings like the rest of Stats.
  await expect(panel.locator('.stats-conc-sub').first()).toHaveCSS('text-transform', 'none')
})
