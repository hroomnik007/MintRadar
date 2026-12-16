import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS } from './fixtures/mocks'
import { pickSort } from './fixtures/sortMenu'

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
})

test.describe('Dashboard default view', () => {
  // Since 2026-12-16 (DH1) the default Status is All: a fresh load shows the offline Charlie too; the online-only order
  // below is pinned with ?status=online.
  test('fresh load shows every mint (offline too); Online: test mint last, others ordered by Reliability desc', async ({ page }) => {
    const tieHi = { ...MOCK_KNOWN_MINTS[0], url: 'https://zulu.mint.example', name: 'Zulu Mint', online: true, degraded: false, reliabilityScore: 70, reviewCount: 20, reviewAvgRating: 4.9, reviewWeightedRating: 4.6 }
    const tieLo = { ...MOCK_KNOWN_MINTS[0], url: 'https://kilo.mint.example', name: 'Kilo Mint', online: true, degraded: false, reliabilityScore: 70, reviewCount: 4, reviewAvgRating: 3.1, reviewWeightedRating: 3.2 }
    const testMint = { ...MOCK_KNOWN_MINTS[0], url: 'https://testnut.cashu.space', name: 'Cashu test mint', online: true, degraded: false, reliabilityScore: 99 }
    await page.route('**/api/mints/known', r =>
      r.fulfill({ json: [...MOCK_KNOWN_MINTS, tieHi, tieLo, testMint] }))

    await page.goto('/')
    await expect(page.locator('.mint-card').first()).toBeVisible()
    await expect(page.locator('.card-name', { hasText: 'Charlie Mint' })).toBeVisible()
    await expect(page.locator('.degraded-note')).toHaveCount(0)

    await page.goto('/?status=online')
    await expect(page.locator('.mint-card').first()).toBeVisible()
    await expect(page.locator('.card-name', { hasText: 'Cashu test mint' })).toBeVisible()
    await expect(page.locator('.card-name', { hasText: 'Charlie Mint' })).toHaveCount(0)

    // Reliability desc; equal Reliability (70) currently still name-asc (Kilo then Zulu)
    // until Dashboard imports compareReliabilityThenRating from reliabilitySort.ts.
    // The test mint (score 99) is "not recommended": it sorts after every other mint (2026-10-05).
    await expect(page.locator('.mint-grid .card-name')).toHaveText([
      'Alpha Mint', 'Delta Mint', 'Zulu Mint', 'Kilo Mint', 'Bravo Mint', 'Cashu test mint',
    ])
  })

  test('checking "Hide test mints" removes the test mint from the grid', async ({ page }) => {
    const testMint = { ...MOCK_KNOWN_MINTS[0], url: 'https://testnut.cashu.space', name: 'Cashu test mint', online: true, degraded: false, reliabilityScore: 50 }
    await page.route('**/api/mints/known', r =>
      r.fulfill({ json: [...MOCK_KNOWN_MINTS, testMint] }))

    await page.goto('/')
    await expect(page.locator('.mint-card').first()).toBeVisible()
    await expect(page.locator('.card-name', { hasText: 'Cashu test mint' })).toBeVisible()

    await page.getByRole('button', { name: 'Filters', exact: true }).click()
    await page.getByLabel('Hide test mints').check()
    await page.getByRole('button', { name: /^Show \d+ mints?$/ }).click()

    await expect(page.locator('.card-name', { hasText: 'Cashu test mint' })).toHaveCount(0)
    await expect(page).toHaveURL(/[?&]testmints=hide/)
  })

  test('Name sort orders the visible (online) mints by displayName', async ({ page }) => {
    await page.goto('/?status=online')
    await expect(page.locator('.mint-card').first()).toBeVisible()

    await pickSort(page, 'name')
    await expect(page.locator('.mint-grid .card-name')).toHaveText([
      'Alpha Mint', 'Bravo Mint', 'Delta Mint',
    ])
  })

  test('"Show" reveals every hidden mint: the 24h+ degraded one and the <24h offline one', async ({ page }) => {
    const degraded = { ...MOCK_KNOWN_MINTS[0], url: 'https://golf.mint.example', name: 'Golf Mint', online: false, degraded: true, reliabilityScore: 20 }
    await page.route('**/api/mints/known', r =>
      r.fulfill({ json: [...MOCK_KNOWN_MINTS, degraded] }))

    await page.goto('/?status=online')
    await expect(page.locator('.mint-card').first()).toBeVisible()

    await expect(page.locator('.card-name', { hasText: 'Golf Mint' })).toHaveCount(0)
    const note = page.locator('.degraded-note')
    await expect(note).toContainText('2 mints hidden: offline for 24 h or gone quiet.')

    await note.click()
    await expect(page.locator('.card-name', { hasText: 'Golf Mint' })).toBeVisible()
    await expect(page.locator('.card-name', { hasText: 'Charlie Mint' })).toBeVisible()
  })

  test('hidden-mints note uses the singular for one mint and the plural for two', async ({ page }) => {
    await page.goto('/?status=online')
    await expect(page.locator('.mint-card').first()).toBeVisible()
    await expect(page.locator('.degraded-note')).toContainText('1 mint hidden: offline for 24 h or gone quiet.')
    await expect(page.locator('.degraded-note')).not.toContainText('1 mints')

    const degraded = { ...MOCK_KNOWN_MINTS[0], url: 'https://golf.mint.example', name: 'Golf Mint', online: false, degraded: true, reliabilityScore: 20 }
    await page.unroute('**/api/mints/known')
    await page.route('**/api/mints/known', r => r.fulfill({ json: [...MOCK_KNOWN_MINTS, degraded] }))
    await page.goto('/?status=online')
    await expect(page.locator('.mint-card').first()).toBeVisible()
    await expect(page.locator('.degraded-note')).toContainText('2 mints hidden: offline for 24 h or gone quiet.')
  })

  test('action strip deep links still reach /tools#pick and #token', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.mint-card').first()).toBeVisible()

    await page.getByRole('link', { name: 'Find a mint' }).click()
    await expect(page).toHaveURL(/\/tools#pick$/)
    await expect(page.locator('#pick').getByText('Find a mint for me')).toBeInViewport()

    await page.goBack()
    await page.getByRole('link', { name: 'Inspect a token' }).click()
    await expect(page).toHaveURL(/\/tools#token$/)
    await expect(page.locator('#token').getByText('Token Inspector')).toBeInViewport()
  })
})
