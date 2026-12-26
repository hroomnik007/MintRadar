import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS } from './fixtures/mocks'

// Lightning panel of Mint Detail, "Shared with N other mints" (owner 2026-12-24): each chip shows the mint's small icon and
// its name, opens that mint, and is never underlined (index.css a:hover underlines links).
const ALPHA = 'https://alpha.mint.example'
const BRAVO = 'https://bravo.mint.example'
const DELTA = 'https://delta.mint.example'
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

for (const width of [1280, 390]) {
  test(`shared mints: icon, no underline on hover, opens the mint (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await installApiMocks(page)
    await mockRelays(page)
    await page.route('**/api/mints/known', r => r.fulfill({ json: MOCK_KNOWN_MINTS.map(m => (m.url === BRAVO ? { ...m, iconUrl: `${BRAVO}/icon.png` } : m)) }))
    await page.route('**/api/mint/icon**', r => r.fulfill({ contentType: 'image/png', body: PNG }))
    await page.route('**/api/mints/lightning', r => r.fulfill({ json: { mints: { [ALPHA]: {
      node: `02${'4a'.repeat(32)}`, via: 'payee', inGraph: true, alias: null, channels: 16, capacitySat: 30_000_000,
      asNumber: 16276, asOrg: 'OVH SAS', country: 'DE', checkedAt: new Date().toISOString(),
      sharedWith: [{ url: BRAVO, name: 'Bravo Mint' }, { url: DELTA, name: 'Delta Mint' }],
    } } } }))
    await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)

    const shared = page.getByTestId('ln-shared')
    const bravo = shared.getByRole('link', { name: 'Bravo Mint', exact: true })
    const icon = bravo.locator('img')
    await expect(icon).toHaveAttribute('src', `/api/mint/icon?url=${encodeURIComponent(BRAVO)}`)
    const box = await icon.boundingBox()
    expect([box?.width, box?.height]).toEqual([20, 20])
    // No icon known: the monogram, which stays out of the link's name.
    await expect(shared.getByRole('link', { name: 'Delta Mint', exact: true }).locator('[role="img"]')).toBeVisible()

    await bravo.hover()
    await expect(bravo).toHaveCSS('text-decoration-line', 'none')
    await bravo.click()
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Bravo Mint')
  })
}
