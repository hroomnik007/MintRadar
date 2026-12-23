import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays, loginAs } from './fixtures/mocks'

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
})

test.describe('Watchlist', () => {
  test('shows a login gate when not authenticated', async ({ page }) => {
    await page.goto('/watchlist')

    // Without a Nostr session the watchlist is gated behind login.
    const gate = page.locator('.wl-login-gate')
    // 2026-11-19 redesign: left-aligned gate, the copper "Log in with Nostr", three points with an icon each.
    await expect(gate.getByRole('heading', { level: 1, name: 'Watchlist', exact: true })).toBeVisible()
    await expect(gate.getByText(/the same on every device/)).toBeVisible()
    await expect(gate.getByRole('button', { name: 'Log in with Nostr' })).toBeVisible()
    await expect(gate.locator('.wl-login-points li svg')).toHaveCount(3)
    await expect(gate.getByRole('link', { name: 'Browse mints without logging in' })).toHaveAttribute('href', '/')
    // One list of what it gives (it used to repeat the DM sentence in a line above it).
    await expect(gate.getByText(/Get a private message when one of them goes down or comes back, or when its public key or input fee changes\. Optional, per mint\./)).toBeVisible()
    await expect(gate.locator('.wl-login-hint')).toHaveCount(0)
    // No watchlist grid is rendered.
    await expect(page.locator('.wl-grid')).toHaveCount(0)
  })

  for (const width of [320, 360, 390, 768, 1440]) {
    test(`signed-out hint and empty-state text fit without horizontal overflow at ${width}px, never longer than 4 lines`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
      const lines = (loc: ReturnType<typeof page.locator>) => loc.evaluate(el => {
        const cs = getComputedStyle(el)
        const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2
        return Math.round(el.getBoundingClientRect().height / lh)
      })
      await page.goto('/watchlist')
      // Phones go straight to the starter mints (W2, 2026-12-22); the three points stay from 768 px.
      const hint = page.locator(width < 768 ? '.wl-start' : '.wl-login-points')
      await expect(hint).toBeVisible()
      expect(await noOverflow()).toBe(true)
      expect(await hint.evaluate(el => el.getBoundingClientRect().width <= document.documentElement.clientWidth)).toBe(true)
      await loginAs(page)
      await page.goto('/watchlist')
      const sub = page.locator('.wl-empty-sub')
      await expect(sub).toHaveText(/hear when its status, key or fee changes\./)
      expect(await noOverflow()).toBe(true)
      expect(await lines(sub)).toBeLessThanOrEqual(4)
    })
  }

  test('adds a mint from the Dashboard and shows it on the watchlist (logged in)', async ({ page }) => {
    // NOTE: The "+ Watch" control on a Dashboard card only renders for a
    // logged-in user, so this flow requires a (mocked NIP-07) session — see the
    // report. Watchlist data itself is stored locally in IndexedDB.
    await loginAs(page)
    await page.goto('/?status=all')
    await expect(page.locator('.mint-card')).toHaveCount(4)

    // The Alpha card now exposes an "Add … to watchlist" button (logged in).
    const alphaCard = page.locator('.mint-card', {
      has: page.locator('.card-name', { hasText: 'Alpha Mint' }),
    })
    const watchBtn = alphaCard.getByRole('button', { name: /^Add .+ to watchlist$/ })
    await expect(watchBtn).toBeVisible()
    await watchBtn.click()

    // The button toggles to "Remove … from watchlist" immediately.
    await expect(alphaCard.getByRole('button', { name: 'Remove Alpha Mint from watchlist' })).toBeVisible()

    // The watched mint appears on the Watchlist page.
    await page.getByRole('link', { name: 'Watchlist' }).click()
    await expect(page).toHaveURL(/\/watchlist$/)
    await expect(
      page.locator('.wl-grid .card-name', { hasText: 'Alpha Mint' }),
    ).toBeVisible()
  })

  test('watchlist is empty for a freshly logged-in user', async ({ page }) => {
    await loginAs(page)
    await page.goto('/watchlist')

    // Logged in but nothing watched yet → the empty-state message + CTA.
    await expect(page.getByText('No mints watched yet')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Go to Mints' })).toBeVisible()
  })
})
