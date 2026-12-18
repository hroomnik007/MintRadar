// Dashboard software filter (?software=, utils/softwareFilter.ts) and the row-1 layout of the filter panel (F1):
// every family (a single-mint one too) + Unknown, multi-select OR, in the badge / Reset / URL; Unit and Method labels
// carry no info icon; at wide widths row 1 has no empty end and the slider keeps its width.
import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS } from './fixtures/mocks'

const base = MOCK_KNOWN_MINTS[0]
const m = (method: string, unit = 'sat') => ({ method, unit, min_amount: 1, max_amount: 1000 })
const mk = (name: string, version: string | null, over: Record<string, unknown> = {}) => ({
  ...base,
  url: `https://${name.toLowerCase()}.mint.example`,
  name: `${name} Mint`,
  online: true, degraded: false, archived: false, units: ['sat'], reliabilityScore: 80, version,
  nutsLimits: { '4': {}, '5': {} }, mintMethods: [m('bolt11')], meltMethods: [m('bolt11')],
  ...over,
})
const mints = [
  mk('Alpha', 'Nutshell/0.16.3', { units: ['sat', 'usd'], mintMethods: [m('bolt11'), m('bolt12')] }),
  mk('Bravo', 'nutshell/0.17.0'),
  mk('Charlie', 'Nutshell/0.16.3', { units: ['usd'], mintMethods: [m('bolt11', 'usd')], meltMethods: [m('bolt11', 'usd')] }),
  mk('Delta', 'cdk-mintd/0.9.1', { mintMethods: [m('bolt12')], meltMethods: [m('bolt12')] }),
  mk('Echo', 'cdk-mintd/0.9.2'),
  mk('Foxtrot', 'LekMint/1.0'),
  mk('Golf', null),
]

async function setup(page: Page) {
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/mints/known', r => r.fulfill({ json: mints }))
}
const cards = (page: Page) => page.locator('.mint-card')
const names = async (page: Page) => (await cards(page).allInnerTexts()).map(t => /\w+ Mint/.exec(t)?.[0] ?? t).sort()
const chip = (page: Page, k: string) => page.locator(`.filter-software-chip[data-software="${k}"]`)
const openPanel = async (page: Page) => { await page.locator('.filter-btn').click(); await expect(page.locator('.filter-panel')).toBeVisible() }

test.describe('Dashboard software filter', () => {
  // M2 (2026-11-22): no "Unknown" option any more (it was cut off on phones); ?software=unknown still filters (test below).
  test('options: every family by count, no Unknown option', async ({ page }) => {
    await setup(page)
    await page.goto('/')
    await expect(cards(page)).toHaveCount(7)
    await openPanel(page)
    await expect(page.locator('.fp-label', { hasText: /^Software$/ })).toBeVisible()
    await expect(page.locator('.filter-software-chip')).toHaveText(['Nutshell', 'cdk-mintd', 'LekMint'])
  })

  test('selecting an option changes the count and the cards; Apply puts it in the URL and the badge', async ({ page }) => {
    await setup(page)
    await page.goto('/')
    await openPanel(page)
    await chip(page, 'cdk').click()
    await expect(chip(page, 'cdk').locator('input')).toBeChecked()
    await expect(page.locator('.filter-apply-btn')).toHaveText('Show 2 mints')
    await page.locator('.filter-apply-btn').click()
    await expect(page).toHaveURL(/[?&]software=cdk(&|$)/)
    await expect(cards(page)).toHaveCount(2)
    expect(await names(page)).toEqual(['Delta Mint', 'Echo Mint'])
    await expect(page.locator('.filter-btn')).toContainText('1')
  })

  test('multi-select ORs: CDK + LekMint + Unknown (Unknown from the URL, listed while selected)', async ({ page }) => {
    await setup(page)
    await page.goto('/?software=unknown')
    await openPanel(page)
    await expect(chip(page, 'unknown').locator('input')).toBeChecked()
    for (const k of ['cdk', 'lekmint']) await chip(page, k).click()
    await expect(page.locator('.filter-apply-btn')).toHaveText('Show 4 mints')
    await page.locator('.filter-apply-btn').click()
    await expect(cards(page)).toHaveCount(4)
    expect(await names(page)).toEqual(['Delta Mint', 'Echo Mint', 'Foxtrot Mint', 'Golf Mint'])
    await expect(page).toHaveURL(/software=cdk%2Clekmint%2Cunknown|software=cdk,lekmint,unknown/)
  })

  test('combines with Unit and Method (AND between filters)', async ({ page }) => {
    await setup(page)
    await page.goto('/')
    await openPanel(page)
    await chip(page, 'nutshell').click()
    await page.locator('.filter-unit-chip[data-unit="usd"]').click()
    await expect(page.locator('.filter-apply-btn')).toHaveText('Show 2 mints')   // Alpha, Charlie
    await page.locator('.filter-method-chip[data-method="bolt12"]').click()
    await expect(page.locator('.filter-apply-btn')).toHaveText('Show 1 mint')   // Alpha only
    await page.locator('.filter-apply-btn').click()
    await expect(cards(page)).toHaveCount(1)
    expect(await names(page)).toEqual(['Alpha Mint'])
  })

  // Filters v3 (2026-12-16): no dismissible tags in the panel; the sentence names what is on.
  test('Reset clears it; the sentence names it; a malformed ?software= is ignored', async ({ page }) => {
    await setup(page)
    await page.goto('/?software=cdk')
    await expect(cards(page)).toHaveCount(2)
    await openPanel(page)
    await expect(chip(page, 'cdk').locator('input')).toBeChecked()
    await expect(page.getByTestId('filters-on')).toHaveText('1 filter on: cdk-mintd')
    await page.goto('/?software=unknown')
    await expect(cards(page)).toHaveCount(1)
    await openPanel(page)
    await page.locator('.filter-reset-btn').click()
    await expect(page).not.toHaveURL(/software=/)
    await expect(cards(page)).toHaveCount(7)
    await page.goto('/?software=bad%20name')
    await expect(cards(page)).toHaveCount(7)
  })

  test('persists like the other filters: it survives a reload through the URL', async ({ page }) => {
    await setup(page)
    await page.goto('/')
    await openPanel(page)
    await chip(page, 'nutshell').click()
    await page.locator('.filter-apply-btn').click()
    await expect(cards(page)).toHaveCount(3)
    await page.reload()
    await expect(cards(page)).toHaveCount(3)
    await openPanel(page)
    await expect(chip(page, 'nutshell').locator('input')).toBeChecked()
  })
})

// The F1/F2 row-1 geometry pins went with the v3 panel (2026-12-16, two columns of groups; dashboard-filters-panel.spec.ts).
test.describe('Filter panel labels and toolbar', () => {
  test('group labels carry no info icon; the only ⓘ in the panel is on "Test mints"', async ({ page }) => {
    await setup(page)
    await page.goto('/')
    await openPanel(page)
    await expect(page.locator('.fp-label [data-tooltip-trigger], .fp-label svg')).toHaveCount(0)
    await expect(page.locator('.filter-panel [data-tooltip-trigger]')).toHaveCount(1)
    await expect(page.locator('.filter-test-check [data-tooltip-trigger]')).toHaveCount(1)
  })

  test('the search bar and the Filters button stay on one row at every width', async ({ page }) => {
    await setup(page)
    for (const w of [1573, 1440, 1024, 768, 390]) {
      await page.setViewportSize({ width: w, height: 900 })
      await page.goto('/')
      await expect(cards(page).first()).toBeVisible()
      const tops = await page.evaluate(() => [document.querySelector('.search-input')!, document.querySelector('.filter-btn')!].map(e => Math.round(e.getBoundingClientRect().top)))
      expect(Math.abs(tops[0]! - tops[1]!)).toBeLessThan(4)
    }
  })
})
