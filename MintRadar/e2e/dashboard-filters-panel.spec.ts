import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS } from './fixtures/mocks'

// Filters panel v3 (headers report v3, owner-approved 2026-12-16; FiltersPanel.tsx). One choice = segmented control
// (Status with counts, Method with "Any"), many choices = drawn checkboxes (Unit, Software, Hide), the Reliability slider
// "At least N", a sentence naming what is on, "Reset filters" and "Show N mints". Desktop: in the page; phones (≤640 px):
// a bottom sheet. The filter logic is the Dashboard's and unchanged (only the default Status, All since DH1).
// The F2 layout pins of this file (row heights, touch bands between rows) went with the old layout (git history).
const base = MOCK_KNOWN_MINTS[0]
const mk = (name: string, units: string[] | null, reliabilityScore: number, over: Record<string, unknown> = {}) => ({
  ...base,
  url: `https://${name.toLowerCase()}.mint.example`,
  name: `${name} Mint`,
  online: true, degraded: false, archived: false,
  units, reliabilityScore,
  mintMethods: null, meltMethods: null,
  ...over,
})
// 8 mints: 6 online, 2 offline (Golf, India).
const mints = [
  mk('Alpha', ['sat'], 92),
  mk('Bravo', ['sat', 'usd'], 55),
  mk('Delta', ['sat'], 78),
  mk('Echo', ['usd'], 85),
  mk('Hotel', ['USD'], 40),
  mk('Foxtrot', ['eur'], 60),
  mk('Golf', ['msat'], 70, { online: false }),
  mk('India', null, 66, { online: false }),
]

async function openPanel(page: Page, width = 1440, url = '/') {
  await page.setViewportSize({ width, height: width > 640 ? 900 : 844 })
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/mints/known', r => r.fulfill({ json: mints }))
  await page.goto(url)
  await expect(page.locator('.mint-card').first()).toBeVisible()
  await page.locator('.filter-btn').click()
  await expect(page.getByTestId('filters-panel')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
}
const showBtn = (page: Page) => page.locator('.fp-apply')
const unit = (page: Page, u: string) => page.locator(`.filter-unit-chip[data-unit="${u}"] input`)

test('Status is a radiogroup with counts on its options (E4 B); arrow keys move the selection', async ({ page }) => {
  await openPanel(page)
  const group = page.getByRole('radiogroup', { name: 'Status' })
  await expect(group.locator('[data-status="all"]')).toHaveText(/All\s*8/)
  await expect(group.locator('[data-status="online"]')).toHaveText(/Online\s*6/)
  await expect(group.locator('[data-status="offline"]')).toHaveText(/Offline\s*2/)
  await expect(page.getByRole('radio', { name: /^All/ })).toBeChecked()
  await page.getByRole('radio', { name: /^All/ }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('radio', { name: /^Online/ })).toBeChecked()
  await expect(showBtn(page)).toHaveText('Show 6 mints')
})

test('Unit and Software are checkboxes (several at once), Method is one choice with "Any"', async ({ page }) => {
  await openPanel(page)
  await expect(page.locator('.filter-unit-chip input[type="checkbox"]')).toHaveCount(3)
  await unit(page, 'sat').check()
  await unit(page, 'usd').check()
  await expect(unit(page, 'sat')).toBeChecked()
  await expect(unit(page, 'usd')).toBeChecked()
  const method = page.getByRole('radiogroup', { name: 'Method' })
  if (await method.count()) await expect(method.getByRole('radio', { name: 'Any' })).toBeChecked()
  await expect(page.getByTestId('filters-on')).toHaveText('1 filter on: SAT, USD')
  await showBtn(page).click()
  await expect.poll(() => new URL(page.url()).searchParams.get('unit')).toBe('sat,usd')
})

test('"Show N mints" follows the draft, applies it, writes the URL and closes the panel', async ({ page }) => {
  await openPanel(page)
  await expect(showBtn(page)).toHaveText('Show 8 mints')
  await page.locator('.filter-slider').fill('60')
  await expect(page.locator('.fp-rel-text')).toHaveText('At least 60')
  await expect(page.getByTestId('filters-on')).toHaveText('1 filter on: Reliability at least 60')
  const n = Number((await showBtn(page).innerText()).match(/\d+/)![0])
  await showBtn(page).click()
  await expect(page.getByTestId('filters-panel')).toHaveCount(0)
  await expect(page.locator('.mint-card')).toHaveCount(n)
  await expect.poll(() => new URL(page.url()).searchParams.get('reliability')).toBe('60')
  await expect(page.getByTestId('dash-showing')).toContainText(`Showing ${n} of 8 mints`)
})

test('"Reset filters" clears the draft and the committed filters', async ({ page }) => {
  await openPanel(page, 1440, '/?unit=usd&reliability=40&status=online&testmints=hide')
  await page.locator('.filter-btn').click()
  await page.locator('.filter-btn').click()
  await expect(page.getByTestId('filters-panel')).toBeVisible()
  await page.getByRole('button', { name: 'Reset filters' }).click()
  await expect(unit(page, 'usd')).not.toBeChecked()
  await expect(page.getByRole('radio', { name: /^All/ })).toBeChecked()
  await expect(page.getByTestId('filters-on')).toHaveText('')
  const sp = new URL(page.url()).searchParams
  for (const k of ['unit', 'reliability', 'testmints', 'status']) expect(sp.has(k)).toBe(false)
})

for (const width of [320, 390, 768, 900, 1440]) {
  test(`no horizontal overflow with the panel open at ${width}px`, async ({ page }) => {
    await openPanel(page, width)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    const panel = await page.getByTestId('filters-panel').boundingBox()
    expect(panel!.x).toBeGreaterThanOrEqual(0)
    expect(panel!.x + panel!.width).toBeLessThanOrEqual(width + 0.5)
  })
}

test('desktop: the panel is in the page, two rows of groups; its left edge is that of the search field and the first card', async ({ page }) => {
  await openPanel(page, 1440)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const rows = page.locator('.fp-row')
  await expect(rows).toHaveCount(2)
  const [a, b] = [await rows.nth(0).boundingBox(), await rows.nth(1).boundingBox()]
  expect(b!.y).toBeGreaterThan(a!.y + a!.height - 1)
  // Owner-approved 2026-12-20: the panel saves space, it is about 110 px tall instead of about 235.
  expect((await page.getByTestId('filters-panel').boundingBox())!.height).toBeLessThan(150)
  // The panel's border box lines up with the first card and with the search field (the grid's content box).
  const panel = (await page.getByTestId('filters-panel').boundingBox())!
  const card = (await page.locator('.mint-card').first().boundingBox())!
  const search = (await page.locator('.search-wrap').boundingBox())!
  expect(Math.abs(panel.x - card.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(panel.x - search.x)).toBeLessThanOrEqual(1)
})

test('phone: a bottom sheet dialog; "Show N mints" visible at its foot; Escape closes without applying', async ({ page }) => {
  await openPanel(page, 390)
  const dialog = page.getByRole('dialog', { name: 'Filters' })
  await expect(dialog).toBeVisible()
  const box = (await dialog.boundingBox())!
  expect(Math.abs(box.y + box.height - 844)).toBeLessThanOrEqual(1)
  const btn = (await showBtn(page).boundingBox())!
  expect(btn.y + btn.height).toBeLessThanOrEqual(844)
  expect(btn.height).toBeGreaterThanOrEqual(44)
  await page.locator('.filter-unit-chip[data-unit="usd"]').click()
  await expect(unit(page, 'usd')).toBeChecked()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(new URL(page.url()).searchParams.has('unit')).toBe(false)
})

test('phone: Unit and Software are 44 px chips in one wrapping row, "N active" and Reset sit in the header (2026-12-20)', async ({ page }) => {
  await openPanel(page, 390)
  const dialog = page.getByRole('dialog', { name: /Filters/ })
  const sat = (await page.locator('.filter-unit-chip[data-unit="sat"]').boundingBox())!
  const usd = (await page.locator('.filter-unit-chip[data-unit="usd"]').boundingBox())!
  expect(sat.height).toBeGreaterThanOrEqual(44)
  expect(Math.abs(sat.y - usd.y)).toBeLessThan(1)
  expect(usd.x).toBeGreaterThan(sat.x + sat.width - 1)
  expect(usd.x - (sat.x + sat.width)).toBeLessThan(16)
  await expect(dialog.getByTestId('filters-active-count')).toHaveCount(0)
  await page.locator('.filter-unit-chip[data-unit="usd"]').click()
  await expect(dialog.getByTestId('filters-active-count')).toHaveText('1 active')
  const head = (await dialog.locator('.fp-sheet-head').boundingBox())!
  const reset = (await dialog.getByRole('button', { name: 'Reset' }).boundingBox())!
  expect(reset.y).toBeGreaterThanOrEqual(head.y - 1)
  expect(reset.y + reset.height).toBeLessThanOrEqual(head.y + head.height + 1)
})
