// NUT-04 (minting) / NUT-05 (melting) with `disabled: true` in /v1/info (2026-10-27): Mint detail shows them as
// disabled, not supported (header count, NUTs tab), hides the Cashu.me button, and the lists and filters treat them
// as not offered (list view NUT column, ?nuts=4). Since methodology 5 they do not count for the score either: the
// backend stores the offered count (the mock below does the same) and the score breakdown NUT row reads it.
import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS, probePayload } from './fixtures/mocks'

const DELTA = 'https://delta.mint.example'
type Nuts = Record<string, unknown>
const off = (n: Nuts, keys: string[]): Nuts => ({ ...n, ...Object.fromEntries(keys.map(k => [k, { methods: [], disabled: true }])) })

// The Software tile carries the NUT count since the 2026-11-19 redesign (it was a NUTs tile).
const nutTileOf = (page: Page) => page.locator('.md-sc-software')

async function setup(page: Page, keys: string[]) {
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/mints/known', r => r.fulfill({
    json: MOCK_KNOWN_MINTS.map(m => m.url === DELTA ? { ...m, nutCount: (m.nutCount as number) - keys.length, nutsLimits: off(m.nutsLimits as Nuts, keys), mintMethods: [], meltMethods: [] } : m),
  }))
  await page.route('**/api/mint/probe**', r => {
    const u = new URL(r.request().url()).searchParams.get('url') ?? ''
    const p = probePayload(u)
    r.fulfill({ json: u === DELTA ? { ...p, info: { ...p.info, nuts: off(p.info.nuts as Nuts, keys) } } : p })
  })
}

for (const vp of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`disabled NUT-04/05 @ ${vp.width}`, () => {
    test.use({ viewport: vp })

    test('Mint detail: header and NUTs tab count them as disabled, Cashu.me is hidden, Mint QR stays', async ({ page }) => {
      await setup(page, ['4', '5'])
      await page.goto('/mint/delta.mint.example')
      const nutTile = nutTileOf(page)
      await expect(nutTile.locator('.md-sc-nut-disabled')).toHaveText('2 disabled')
      await expect(page.getByRole('link', { name: /Cashu\.me/ })).toHaveCount(0)
      await expect(page.locator('.md-quick-btn', { hasText: 'Mint QR' })).toBeVisible()

      await page.locator('.md-tab', { hasText: /^NUTs$/ }).click()
      await expect(page.locator('.nut-summary-line')).toHaveText(/^\d+ of the 14 NUTs we track$/)
      for (const nut of ['NUT-04', 'NUT-05']) {
        // NU1 (2026-12-16): a chip in its own colour, the words in its name and in "What each NUT does"
        const chip = page.locator('.nut-chip', { hasText: nut })
        await expect(chip).toHaveClass(/nut-disabled/)
        await expect(chip).toHaveAttribute('aria-label', /disabled by operator/)
      }
      await expect(page.locator('.nut-chip', { hasText: 'NUT-07' })).toHaveClass(/supported/)
      await page.locator('.nut-describe summary').click()
      await expect(page.locator('.nut-card', { hasText: 'NUT-04' })).toContainText('Disabled by operator')

      // The modal of a disabled NUT says so.
      await page.locator('.nut-chip', { hasText: 'NUT-04' }).click()
      await expect(page.locator('.nm-status')).toHaveText('⊘ Disabled by operator')
    })

    test('score breakdown: the NUT row counts offered NUTs only and names the disabled ones', async ({ page }) => {
      await setup(page, ['4', '5'])
      await page.goto('/mint/delta.mint.example')
      if (vp.width < 600) await page.locator('.md-sc-score-link').click()
      const row = page.locator(vp.width < 600 ? '.rb-modal .rb-row' : '.rb-row', { hasText: 'NUT Support' }).first()
      // The probe declares 13 tracked NUTs; 4 and 5 are switched off, so 11 count: round(11 / 14 * 15) = 12 points.
      await expect(row.locator('.rb-row-display')).toHaveText('11 / 14 NUTs · 2 disabled')
      await expect(row.locator('.rb-row-score')).toHaveText('12/15')
      await expect(nutTileOf(page).locator('.md-sc-nut-count')).toHaveText('11')
    })

    test('only melting switched off: Cashu.me hidden as well, 1 disabled', async ({ page }) => {
      await setup(page, ['5'])
      await page.goto('/mint/delta.mint.example')
      await expect(nutTileOf(page).locator('.md-sc-nut-disabled')).toHaveText('1 disabled')
      await expect(page.getByRole('link', { name: /Cashu\.me/ })).toHaveCount(0)
    })

    test('a mint with nothing switched off keeps Cashu.me and the plain count', async ({ page }) => {
      await setup(page, [])
      await page.goto('/mint/delta.mint.example')
      await expect(nutTileOf(page).locator('.md-sc-nut-disabled')).toHaveCount(0)
      await expect(page.getByRole('link', { name: /Cashu\.me/ })).toBeVisible()
      if (vp.width < 600) await page.locator('.md-sc-score-link').click()
      await expect(page.locator(vp.width < 600 ? '.rb-modal .rb-row' : '.rb-row', { hasText: 'NUT Support' }).first().locator('.rb-row-display')).toHaveText('13 / 14 NUTs')
    })
  })
}

test.describe('disabled NUT-04/05 in lists and filters', () => {
  test.use({ viewport: { width: 1280, height: 900 } })

  // The list view's NUT column went with the 2026-11-19 redesign (Mint Detail's header counts NUTs, mint-detail specs).
  test('Dashboard ?nuts=4 drops the mint in the cards and in the list view', async ({ page }) => {
    await setup(page, ['4', '5'])
    await page.goto('/?status=all&nuts=4')
    await expect(page.locator('.mint-card', { hasText: 'Alpha Mint' })).toBeVisible()
    await expect(page.locator('.mint-card', { hasText: 'Delta Mint' })).toHaveCount(0)

    await page.locator('.view-toggle-btn[title="List view"]').click()
    await expect(page.locator('.mint-list-row', { hasText: 'Alpha Mint' })).toBeVisible()
    await expect(page.locator('.mint-list-row', { hasText: 'Delta Mint' })).toHaveCount(0)
  })
})
