import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS, MOCK_STATS } from './fixtures/mocks'
import { resize } from './fixtures/settle'

// Keysets v3 (NUT-02 id version 02): Mint Detail marks such a keyset with a "v3" chip (read from the id, display only),
// and Stats shows how many checked online mints have one (/api/stats keysetsV3). Classic keysets show no chip.

const ALPHA = 'https://alpha.mint.example'
const V1 = '00ad268c4d1f5826'
const V3 = '02' + '3f'.repeat(32)

function probe() {
  return {
    url: ALPHA, online: true, latencyMs: 40,
    info: { name: 'Alpha Mint', version: 'Nutshell/0.16.0', nuts: { '4': {}, '5': {} } },
    keysets: [
      { id: V3, unit: 'sat', active: true, input_fee_ppk: 0 },
      { id: V1, unit: 'sat', active: true, input_fee_ppk: 100 },
    ],
    checkedAt: new Date().toISOString(),
  }
}

async function openMint(page: Page) {
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/mints/known', r => r.fulfill({ json: MOCK_KNOWN_MINTS }))
  await page.route('**/api/mint/probe**', r => r.fulfill({ json: probe() }))
  await resize(page, 1440, 900)
  await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
}

const keysetRow = (page: Page, id: string) => page.locator('.md-keyset-row:visible', { hasText: id.slice(0, 8) })

test('Mint Detail: a v3 keyset carries the "v3" chip with its tooltip, a classic keyset does not', async ({ page }) => {
  await openMint(page)
  const v3 = keysetRow(page, V3)
  await expect(v3).toBeVisible()
  const chip = v3.getByTestId('keyset-v3-chip')
  await expect(chip).toHaveText('v3')
  await expect(keysetRow(page, V1).getByTestId('keyset-v3-chip')).toHaveCount(0)
  await chip.hover()
  await expect(page.getByRole('tooltip').filter({ hasText: /Keysets v3: a newer NUT-02 keyset format/ })).toBeVisible()
})

test('Stats: the keysets v3 line shows the count of checked online mints', async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/stats', r => r.fulfill({ json: { ...MOCK_STATS, keysetsV3: { mints: 1, checkedMints: 3 } } }))
  await resize(page, 1440, 900)
  await page.goto('/stats')
  const line = page.getByTestId('stats-keysets-v3')
  await expect(line).toBeVisible()
  await expect(line).toContainText('Keysets v3')
  await expect(line).toContainText('1 of 3 checked')
})

test('Stats: an API without keysetsV3 shows no keysets v3 line', async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  const older = Object.fromEntries(Object.entries(MOCK_STATS).filter(([k]) => k !== 'keysetsV3'))
  await page.route('**/api/stats', r => r.fulfill({ json: older }))
  await resize(page, 1440, 900)
  await page.goto('/stats')
  await expect(page.locator('.stats-nut-panel')).toBeVisible()
  await expect(page.getByTestId('stats-keysets-v3')).toHaveCount(0)
})
