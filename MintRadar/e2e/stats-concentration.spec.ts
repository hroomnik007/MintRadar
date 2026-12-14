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
