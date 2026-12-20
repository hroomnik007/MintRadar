import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_MINTS, MOCK_RELIABILITY_MOVERS } from './fixtures/mocks'

// UI/UX review 2026-12-16 (owner approved every point; report ~/Claude/refs/mintradar-uiux-1216): the bugs B1-B3 and the
// shared component rules that are easy to break again: one primary button (S1), every dialog a bottom sheet on phones
// (S7), "How it is made" scrolling to the side panel from 1024 px (P5) and the Network health bands (S14).

const ALPHA = MOCK_MINTS[0]!.url

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
})

const box = async (page: Page, sel: string) => {
  const b = await page.locator(sel).first().boundingBox()
  if (!b) throw new Error(`no box for ${sel}`)
  return b
}

test('B1: a long Score movers name stays on one line and never overlaps its delta', async ({ page }) => {
  const long = 'A very long mint name that would overlap the delta'
  await page.route('**/api/stats/reliability-movers**', r => r.fulfill({ json: {
    period: '7d', ...MOCK_RELIABILITY_MOVERS,
    risers: MOCK_RELIABILITY_MOVERS.risers.map(g => g.url.includes('echo') ? { ...g, name: long } : g),
  } }))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/stats')
  const row = page.locator(`a.stats-top5-row[href="/mint/${encodeURIComponent('https://echo.mint.example')}"]`)
  const name = row.locator('.stats-movers-name')
  await expect(name).toBeVisible()
  // the full name is in the title (displayName() may tidy it), the visible line is cut with an ellipsis
  const title = (await name.getAttribute('title'))!
  expect(title.length).toBeGreaterThan(30)
  await expect(name.locator('.stats-movers-nm')).toHaveText(title)
  const nb = (await name.boundingBox())!
  const db = (await row.locator('.stats-movers-delta').boundingBox())!
  expect(nb.x + nb.width).toBeLessThanOrEqual(db.x + 0.5)
  expect(nb.height).toBeLessThan(26) // one line
})

test('B2: the "Online mints without this NUT" toggle sits under the list, fully visible, with the disclosure chevron', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/stats')
  await page.locator('.stats-nut-row', { hasText: 'NUT-29' }).click()
  const toggle = page.locator('.nut-modal-lacking-toggle')
  await expect(toggle).toBeVisible()
  await expect(toggle.locator('.disclosure-chev')).toHaveCount(1)
  // not inside the scrolling list any more
  expect(await toggle.evaluate(el => !!el.closest('.nut-modal-list'))).toBe(false)
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('#nut-modal-lacking')).toBeVisible()
})

test('B3: on a phone the Menu and Log in buttons in the header are the same height', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const menu = await box(page, '.navbar-menu-btn')
  const login = await box(page, '.navbar-login-btn')
  expect(Math.abs(menu.height - login.height)).toBeLessThan(0.5)
  expect(Math.abs(menu.y - login.y)).toBeLessThan(0.5)
})

for (const [label, w, h] of [['desktop', 1440, 900], ['phone', 390, 844]] as const) {
  test(`S1 (${label}): the primary buttons share one look (copper fill, --bg text, 14px/600, radius 8, 40/44 px)`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h })
    await page.goto('/')
    const find = page.getByRole('link', { name: 'Find a mint for me' })
    await expect(find).toBeVisible()
    const look = await find.evaluate(e => { const c = getComputedStyle(e); return { fs: c.fontSize, fw: c.fontWeight, r: c.borderTopLeftRadius, h: e.getBoundingClientRect().height, bg: c.backgroundColor } })
    expect(look).toMatchObject({ fs: '14px', fw: '600', r: '8px' })
    expect(look.h).toBeCloseTo(label === 'phone' ? 44 : 40, 0)
    await page.goto('/tools')
    const inspect = page.getByRole('button', { name: /Inspect token/ }).first()
    const look2 = await inspect.evaluate(e => { const c = getComputedStyle(e); return { fs: c.fontSize, fw: c.fontWeight, r: c.borderTopLeftRadius, bg: c.backgroundColor } })
    expect(look2).toEqual({ fs: look.fs, fw: look.fw, r: look.r, bg: look.bg })
  })
}

test('S7: on a phone every dialog is a bottom sheet (bottom edge on the screen bottom, full width)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const sheet = async (sel: string) => {
    const b = await box(page, sel)
    expect(Math.round(b.y + b.height)).toBe(844)
    expect(Math.round(b.width)).toBe(390)
  }
  await page.goto('/')
  await page.getByRole('button', { name: /^Log in/ }).first().click()
  await sheet('.nostr-modal')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Add a mint' }).first().click()
  await sheet('.submit-modal')
  await page.keyboard.press('Escape')
  await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
  await page.getByRole('button', { name: 'Mint QR' }).click()
  await sheet('.qr-modal')
  await page.keyboard.press('Escape')
  await page.locator('.md-sc-score-link').click()
  await sheet('.rb-modal')
  await expect(page.getByRole('dialog', { name: /^How the \d+ is made$/ })).toBeVisible()
})

test('S7: on desktop the dialogs are 440 px wide with a 17px title', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.getByRole('button', { name: /^Log in/ }).first().click()
  expect(Math.round((await box(page, '.nostr-modal')).width)).toBe(440)
  await expect(page.locator('#nostr-modal-title')).toHaveText('Log in with Nostr')
  await expect(page.locator('#nostr-modal-title')).toHaveCSS('font-size', '17px')
})

test('P5: from 1024 px "How it is made" scrolls to the side panel instead of opening the dialog', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
  await page.locator('.md-sc-score-link').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('#md-rb-title')).toBeFocused()
  await expect(page.locator('#md-rb-title')).toBeInViewport()
})

test('S14: Network health names its band with the mint words and the legend shows the mint bands', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/stats')
  await expect(page.locator('.nhi-word')).toHaveText(/^(High|Moderate|Low)$/)
  // X8 (review 2026-12-19, owner): the legend opens from the band word instead of a line under the factors.
  await expect(page.locator('.nhi-legend')).toHaveCount(0)
  await page.locator('[data-tooltip-trigger]', { has: page.locator('.nhi-word') }).click()
  await expect(page.getByRole('tooltip')).toHaveText(/High from 80.*Moderate 40 to 79.*Low below 40/)
})
