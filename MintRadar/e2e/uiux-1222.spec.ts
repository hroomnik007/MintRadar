// UI/UX round 2 (owner-approved 2026-12-22): tabs on phones (P1, P2), the phone menu over the page (M3), dialogs without a
// blur (M2), field outlines (F3) and the wizard when the mints do not load (C1).
import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'

const DETAIL = `/mint/${encodeURIComponent('https://alpha.mint.example')}`

async function open(page: Page, width: number, height: number, path: string) {
  await page.setViewportSize({ width, height })
  await mockRelays(page)
  await installApiMocks(page)
  await page.goto(path)
}
const gap = (page: Page) => page.evaluate(() =>
  Math.round(document.querySelector('.md-tabs')!.getBoundingClientRect().top - document.querySelector('.navbar')!.getBoundingClientRect().height))

for (const [w, h] of [[390, 844], [320, 640], [768, 1024]] as const) {
  test(`${w}x${h}: opening a mint does not scroll, every tap on a tab puts the tabs under the navbar`, async ({ page }) => {
    await open(page, w, h, DETAIL)
    await expect(page.locator('.md-tabs')).toBeVisible()
    await page.waitForTimeout(400)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    for (const name of ['History', 'NUTs', 'Audit', 'Reviews', 'Overview']) {
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.getByRole('tab', { name }).click()
      await expect.poll(() => gap(page), { message: name }).toBe(0)
      const panel = (await page.locator('#md-tabpanel').boundingBox())!
      expect(panel.y, `${name}: its content starts right under the tabs`).toBeLessThan(150)
    }
  })
}

test('390px: the tabs stay under the navbar while the page scrolls; a second tap goes back to the start of the tab', async ({ page }) => {
  await open(page, 390, 844, DETAIL)
  await page.getByRole('tab', { name: 'History' }).click()
  await expect(page.locator('.md-hist-events')).toBeVisible()
  await expect.poll(() => gap(page)).toBe(0)
  const start = await page.evaluate(() => window.scrollY)
  await page.evaluate(() => window.scrollBy(0, 300))
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(start)
  expect(await gap(page)).toBe(0)
  await page.getByRole('tab', { name: 'History' }).click()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(start)
})

test('1440px: a tab does not scroll the page and the tabs are not sticky', async ({ page }) => {
  await open(page, 1440, 900, DETAIL)
  await page.getByRole('tab', { name: 'History' }).click()
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await expect(page.locator('.md-tabs')).toHaveCSS('position', 'static')
})

test('390px: the menu opens over the page, nothing moves', async ({ page }) => {
  await open(page, 390, 844, '/')
  const card = page.locator('.mint-card').first()
  await expect(card).toBeVisible()
  const before = (await card.boundingBox())!.y
  await page.locator('.navbar-menu-btn').click()
  await expect(page.locator('.navbar-tabs')).toBeVisible()
  expect((await card.boundingBox())!.y).toBe(before)
  expect((await page.locator('.navbar').boundingBox())!.height).toBe(57)
})

test('the login dialog darkens the page without a blur', async ({ page }) => {
  await open(page, 390, 844, '/')
  await page.locator('.navbar-login-btn').click()
  await expect(page.locator('.nostr-modal-overlay')).toHaveCSS('backdrop-filter', 'none')
  await expect(page.locator('.nostr-nsec-input, .nostr-modal').first()).toBeVisible()
})

test('fields and radio rows have the 3.3:1 outline, buttons keep theirs', async ({ page }) => {
  await open(page, 1440, 900, '/tools#token')
  const line = 'rgba(255, 255, 255, 0.36)'
  await expect(page.locator('.token-input')).toHaveCSS('border-top-color', line)
  await page.getByTestId('tool-pick-pick').click()
  await expect(page.locator('.wizard-opt-radio:not(.active)').first()).toHaveCSS('border-top-color', line)
  await page.goto('/')
  await expect(page.locator('.search-input')).toHaveCSS('border-top-color', line)
})

test('Tools: a failed mint request says so and Try again loads the units', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mockRelays(page)
  await installApiMocks(page)
  let fail = true
  await page.route('**/api/mints/known**', r => fail ? r.fulfill({ status: 500, json: { error: 'x' } }) : r.fallback())
  await page.goto('/tools#pick')
  const step = page.locator('.wizard-step-body')
  await expect(step.getByRole('status')).toHaveText('Loading the mints…')
  await expect(step.getByRole('alert')).toContainText('Could not load the mints. The server did not answer.', { timeout: 20_000 })
  await expect(step).not.toContainText('No unit data')
  fail = false
  await step.getByRole('button', { name: 'Try again' }).click()
  await expect(step.locator('.wizard-unit-opt').first()).toBeVisible()
})

// T1: three rows of two on phones, the tabs on the first screen.
for (const w of [390, 320]) {
  test(`${w}px: the figures are three rows of two, in the desktop order`, async ({ page }) => {
    await open(page, w, 844, DETAIL)
    const cells = page.locator('.md-strip .md-sc')
    await expect(cells).toHaveCount(6)
    const boxes = await cells.evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: Math.round(r.y) } }))
    expect(new Set(boxes.map(b => b.y)).size).toBe(3)
    for (let i = 0; i < 6; i += 2) {
      expect(boxes[i]!.y).toBe(boxes[i + 1]!.y)
      expect(boxes[i]!.x).toBeLessThan(boxes[i + 1]!.x)
    }
    if (w === 390) expect((await page.locator('.md-tabs').boundingBox())!.y).toBeLessThan(844 - 40)
  })
}

// T2: the type scale. Every visible text of these pages has one of its sizes (17px dialog titles are not on them).
test('no text outside the type scale', async ({ page }) => {
  await open(page, 1440, 900, '/')
  for (const path of ['/', '/stats', '/tools', '/learn', '/methodology', '/about', '/for-wallets', '/for-operators', DETAIL, `${DETAIL}#audit`]) {
    await page.goto(path)
    await expect(page.locator('main')).toBeVisible()
    await page.waitForTimeout(500)
    const odd = await page.evaluate(() => [...document.querySelectorAll('main *')]
      .filter(e => e.checkVisibility() && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim() !== '')
        && !['13px', '14px', '16px', '20px', '28px', '36px', '44px'].includes(getComputedStyle(e).fontSize))
      .map(e => `${e.className} ${getComputedStyle(e).fontSize} ${e.textContent!.slice(0, 20)}`))
    expect(odd, path).toEqual([])
  }
})
