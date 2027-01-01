import { test, expect, type Page } from '@playwright/test'
import { PaymentRequest } from '@cashu/cashu-ts'
import { installApiMocks, mockRelays, makeCashuToken, MOCK_MINTS } from './fixtures/mocks'
import { resize } from './fixtures/settle'

// Tools (owner, 2026-11-28): after "Inspect token", and after a payment request is pasted, the page moves to the result
// (on a phone it starts below the fold). Typing a request does not move the page.

async function open(page: Page, w: number, h: number, tool = 'token', title = 'Token inspector') {
  await mockRelays(page)
  await installApiMocks(page)
  await resize(page, w, h)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(`/tools#${tool}`)
  await expect(page.locator('.tool-title', { hasText: title })).toBeVisible()
}
const topOf = (page: Page, sel: string) => page.locator(sel).evaluate(el => el.getBoundingClientRect().top)
const navH = (page: Page) => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 50)

test('390px: Inspect token brings the result card to the top of the screen', async ({ page }) => {
  await open(page, 390, 700)
  await page.locator('.token-input').fill(makeCashuToken(MOCK_MINTS[0]!.url, [21]))
  await page.getByRole('button', { name: 'Inspect token' }).click()
  await expect(page.getByTestId('token-verdict')).toBeVisible()
  await expect.poll(async () => topOf(page, '[data-testid="token-verdict"]')).toBeLessThan(700 * 0.55)
  expect(await topOf(page, '[data-testid="token-verdict"]')).toBeGreaterThanOrEqual(await navH(page))
})

test('390px: "Inspect request" brings the payment request summary to the top; typing does not move the page', async ({ page }) => {
  await open(page, 390, 700, 'payment-request', 'Payment request inspector')
  const box = page.getByRole('textbox', { name: 'Payment request' })
  const request = new PaymentRequest({ transport: [], id: 'r1', amount: 21, unit: 'sat', mints: [MOCK_MINTS[0]!.url], description: 'Coffee', singleUse: true }).toEncodedCreqA()
  // typed: nothing is read yet, no move (review 2026-12-15 F4: read on the button, as the token)
  await box.scrollIntoViewIfNeeded()
  const before = await page.evaluate(() => scrollY)
  await box.fill(request)
  await page.waitForTimeout(150)
  await expect(page.getByTestId('pr-summary')).toHaveCount(0)
  expect(await page.evaluate(() => scrollY)).toBe(before)
  // clicked: moves to the summary
  await page.getByRole('button', { name: 'Inspect request' }).click()
  await expect.poll(async () => topOf(page, '[data-testid="pr-summary"]')).toBeLessThan(700 * 0.55)
  expect(await topOf(page, '[data-testid="pr-summary"]')).toBeGreaterThanOrEqual(await navH(page))
})

// Owner 2026-12-26: "Check payment" often did not move the page (the move ran before the answer was in the page).
for (const [w, h] of [[1536, 720], [1920, 1000], [390, 700]] as const) {
  test(`${w}x${h}: Check payment moves the page so the whole answer, or as much as fits, is on the screen`, async ({ page }) => {
    await open(page, w, h, 'stuck-payment', 'Stuck payment check')
    await page.route('**/api/mint/relay**', r => r.fulfill({ json: { quote: 'abc12345', amount: 21, unit: 'sat', state: 'PAID', request: 'lnbc1', fee_reserve: 1, expiry: null, payment_preimage: null } }))
    await page.getByRole('textbox', { name: 'Quote ID' }).fill('abc12345')
    await page.getByRole('combobox', { name: 'Mint you paid from' }).fill(MOCK_MINTS[0]!.url)
    await page.getByRole('button', { name: 'Check payment' }).click()
    await expect(page.getByTestId('sp-result')).toBeVisible()
    const nav = await navH(page)
    // At the top of the screen, or the page is at its end (a short answer on a tall screen) and all of it shows.
    await expect.poll(() => page.evaluate(n => {
      const top = document.querySelector('[data-testid="sp-result"]')!.getBoundingClientRect().top
      const bottom = document.querySelector('[data-testid="stuck-payment-check"]')!.getBoundingClientRect().bottom
      return top >= n && (top <= n + 14 || bottom <= window.innerHeight)
    }, nav)).toBe(true)
  })
}

test('390px: the token result stays under the navbar when the check with the mint ends', async ({ page }) => {
  await open(page, 390, 700)
  let answer!: () => void
  const held = new Promise<void>(done => { answer = done })
  await page.route('**/api/mint/relay**', async r => { await held; await r.fulfill({ status: 502, json: { error: 'x' } }) })
  await page.locator('.token-input').fill(makeCashuToken(MOCK_MINTS[0]!.url, [21]))
  await page.getByRole('button', { name: 'Inspect token' }).click()
  await expect.poll(() => topOf(page, '[data-testid="token-verdict"]')).toBeLessThan(700 * 0.55)
  answer()
  await expect(page.getByRole('button', { name: 'Inspect token' })).toBeEnabled()
  expect(await topOf(page, '[data-testid="token-verdict"]')).toBeGreaterThanOrEqual(await navH(page))
})
