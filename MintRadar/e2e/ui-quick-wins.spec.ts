// Stage-1 UI quick wins (2026-10-25): phone "Show all N" cut, the no-results state, reset to defaults, skip link,
// the Mint Detail h1, archived mints (card, detail, Stats movers) and the bad /mint/nostr link page.
import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS } from './fixtures/mocks'

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
})

const base = MOCK_KNOWN_MINTS[0]!
// 14 online mints (scores 99..86, so the Reliability default sorts them in this order) + 1 offline one.
const MANY = [
  ...Array.from({ length: 14 }, (_, i) => ({ ...base, url: `https://m${String(i).padStart(2, '0')}.mint.example`, name: `Mint ${String(i).padStart(2, '0')}`, online: true, degraded: false, reliabilityScore: 99 - i })),
  { ...base, url: 'https://off.mint.example', name: 'Offline Mint', online: false, degraded: true, reliabilityScore: 20 },
]
async function routeMany(page: Page) {
  await page.route('**/api/mints/known', r => r.fulfill({ json: MANY }))
}

// Since 2026-12-16 (DH1, default Status All) the phone cut keeps the first 10 mints of ANY status and counts them all.
test.describe('phone: first 10 mints + "Show all N"', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('collapsed in sort order, expands to all (the offline mint included)', async ({ page }) => {
    await routeMany(page)
    await page.goto('/')
    const names = page.locator('.mint-grid .card-name')
    await expect(names).toHaveCount(10)
    await expect(names.first()).toHaveText('Mint 00')
    await expect(names.last()).toHaveText('Mint 09')
    const showAll = page.getByTestId('show-all-mints')
    await expect(showAll).toHaveText('Show all 15')
    await expect(page.locator('.grid-showing-note')).toHaveText('Showing 10 of 15')
    await expect(page.locator('.degraded-note')).toHaveCount(0)
    // The line above the grid counts what the grid holds before the cut.
    await expect(page.getByTestId('dash-showing')).toContainText('Showing 15 mints (14 online, 1 offline)')

    await showAll.click()
    await expect(page.locator('.mint-grid .card-name', { hasText: /^Mint / })).toHaveCount(14)
    await expect(page.locator('.card-name', { hasText: 'Offline Mint' })).toBeVisible()
    await expect(showAll).toHaveCount(0)
    await expect(page.locator('.grid-showing-note')).not.toContainText('Showing') // X2 (review 2026-12-19): no "Showing N of N" when every mint is on screen.
    // Stays expanded on a reload of the same tab (Back from a mint page needs the same rows).
    await page.reload()
    await expect(page.locator('.mint-grid .card-name', { hasText: /^Mint / })).toHaveCount(14)
  })

  test('"Show less" at the end of the expanded list collapses to 10 and scrolls to the very top of the page', async ({ page }) => {
    await routeMany(page)
    await page.goto('/')
    await expect(page.getByTestId('show-less-mints')).toHaveCount(0)
    await page.getByTestId('show-all-mints').click()
    const cards = page.locator('.mint-grid .card-name', { hasText: /^Mint / })
    await expect(cards).toHaveCount(14)
    const showLess = page.getByTestId('show-less-mints')
    await expect(showLess).toHaveText('Show less')
    // At the end of the online list: below the last card, above the "Showing X of Y" line.
    const lastCard = await page.locator('.mint-grid .mint-card').last().boundingBox()
    const btn = await showLess.boundingBox()
    const note = await page.locator('.grid-showing-note').boundingBox()
    expect(btn!.y).toBeGreaterThan(lastCard!.y + lastCard!.height - 1)
    expect(note!.y).toBeGreaterThan(btn!.y)

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const scrolledDown = await page.evaluate(() => window.scrollY)
    await showLess.click()
    await expect(cards).toHaveCount(10)
    await expect(showLess).toHaveCount(0)
    await expect(page.getByTestId('show-all-mints')).toHaveText('Show all 15')
    // Focus goes to the Dashboard heading (no keyboard pops up on a phone), not the search input.
    await expect(page.getByTestId('dashboard-heading')).toBeFocused()
    await expect(page.locator('.search-input')).not.toBeFocused()
    expect(await page.evaluate(k => sessionStorage.getItem(k), 'mintradar:dash-expanded')).toBeNull()
    // Scrolled (smoothly) to the very top of the page: scrollY 0, so the intro, search and the controls are in view.
    expect(scrolledDown).toBeGreaterThan(0)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
    await expect(page.locator('.dash-intro')).toBeInViewport()
    await expect(page.locator('.search-input')).toBeInViewport()
    await expect(page.locator('.grid-showing-note')).toHaveText('Showing 10 of 15')
    // The cleared flag survives a reload: collapsed again.
    await page.reload()
    await expect(cards).toHaveCount(10)
  })

  test('no "Show less" when a search or filter already shows everything', async ({ page }) => {
    await routeMany(page)
    await page.addInitScript(() => sessionStorage.setItem('mintradar:dash-expanded', '1'))
    await page.goto('/?q=mint.example')
    await expect(page.locator('.mint-grid .card-name', { hasText: /^Mint / })).toHaveCount(14)
    await expect(page.getByTestId('show-less-mints')).toHaveCount(0)
    await page.goto('/')
    await expect(page.getByTestId('show-less-mints')).toBeVisible()
  })

  test('a search or a non-default filter shows every result', async ({ page }) => {
    await routeMany(page)
    await page.goto('/?q=mint.example')
    await expect(page.locator('.mint-grid .card-name', { hasText: /^Mint / })).toHaveCount(14)
    await expect(page.getByTestId('show-all-mints')).toHaveCount(0)
    await page.goto('/?reliability=50')
    await expect(page.locator('.mint-grid .card-name', { hasText: /^Mint / })).toHaveCount(14)
    await page.goto('/?status=online')
    await expect(page.locator('.mint-grid .card-name', { hasText: /^Mint / })).toHaveCount(14)
    await expect(page.getByTestId('show-all-mints')).toHaveCount(0)
  })
})

test.describe('tablet and desktop never cut the list', () => {
  for (const viewport of [{ width: 768, height: 1024 }, { width: 1280, height: 900 }]) {
    test(`${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await routeMany(page)
      await page.goto('/')
      await expect(page.locator('.mint-grid .card-name')).toHaveCount(15)
      await expect(page.getByTestId('show-all-mints')).toHaveCount(0)
      await expect(page.getByTestId('show-less-mints')).toHaveCount(0)
      await expect(page.locator('.grid-showing-note')).not.toContainText('Showing') // X2 (review 2026-12-19): no "Showing N of N" when every mint is on screen.
    })
  }
})

test('no results: names the query, "Clear search" restores the list, Add mint opens the form', async ({ page }) => {
  await page.goto('/?q=zzz-nothing')
  const empty = page.getByTestId('no-mints-match')
  await expect(empty).toContainText('No mints match “zzz-nothing”')
  await empty.getByRole('button', { name: 'Clear search' }).click()
  await expect(page.locator('.mint-card').first()).toBeVisible()
  await expect(page).not.toHaveURL(/[?&]q=/)
  await page.goto('/?q=zzz-nothing')
  await page.getByTestId('no-mints-match').getByRole('button', { name: /Add mint/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('"Reset to defaults" shows only off the default view and clears search, sort, filters and URL params', async ({ page }) => {
  const btn = page.getByRole('button', { name: 'Reset to defaults' })
  await page.goto('/')
  await expect(page.locator('.mint-card').first()).toBeVisible()
  // Hidden on the default view since the 2026-11-19 mockup alignment (it was a disabled icon button).
  await expect(btn).toHaveCount(0)
  await page.goto('/?q=alpha')
  await expect(btn).not.toHaveAttribute('title')
  await expect(btn.locator('svg')).toBeVisible()

  await page.goto('/?q=alpha&sort=name&dir=asc&reliability=50&method=bolt11')
  await expect(btn).toBeEnabled()
  await btn.click()
  expect(new URL(page.url()).search).toBe('')
  await expect(page).not.toHaveURL(/[?&](q|sort|dir|reliability|method|compare)=/)
  await expect(btn).toHaveCount(0)
})

test("the Filters panel's Reset still clears only the filters, not the search", async ({ page }) => {
  await page.goto('/?q=alpha&reliability=50')
  await page.getByRole('button', { name: /^Filters/ }).click()
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click()
  await expect(page).not.toHaveURL(/[?&]reliability=/)
  await expect(page).toHaveURL(/[?&]q=alpha/)
})

test('skip link: first Tab stop, moves focus to <main>', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.mint-card').first()).toBeVisible()
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to content' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.locator('main#main-content')).toBeFocused()
})

test('Mint Detail h1 is just the mint name', async ({ page }) => {
  await page.goto('/mint/alpha.mint.example')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Alpha Mint')
})

test.describe('archived mints', () => {
  const ARCHIVED_URL = 'https://charlie.mint.example'
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/mints/known', r => r.fulfill({
      json: MOCK_KNOWN_MINTS.map(m => (m.url === ARCHIVED_URL ? { ...m, archived: true } : m)),
    }))
  })

  test('card and detail say "Archived"; no "Open in Cashu.me"', async ({ page }) => {
    await page.goto('/?status=all')
    const card = page.locator('.mint-card', { hasText: 'Charlie Mint' })
    await expect(card.locator('.card-state-word')).toHaveText('Archived')
    await expect(card.getByText('Archived', { exact: true })).toHaveCount(1) // said once (U1, 2026-12-22)
    await page.goto('/mint/charlie.mint.example')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Charlie Mint')
    await expect(page.locator('.md-status-inline.archived')).toHaveText(/Archived/)
    await expect(page.getByRole('link', { name: /Cashu\.me/ })).toHaveCount(0)
  })

  test('Stats movers leave archived mints out', async ({ page }) => {
    await page.route('**/api/stats/reliability-movers**', r => r.fulfill({ json: {
      period: '7d',
      risers: [{ url: ARCHIVED_URL, name: 'Charlie Mint', delta: 15 }, { url: 'https://alpha.mint.example', name: 'Alpha Mint', delta: 12 }],
      fallers: [],
    } }))
    await page.goto('/stats')
    const panel = page.locator('.stats-movers-panel')
    await expect(panel).toContainText('Alpha Mint')
    await expect(panel).not.toContainText('Charlie Mint')
  })
})

test('a bad /mint/nostr link shows an error with "Add a mint", not the Dashboard', async ({ page }) => {
  await page.goto('/mint/nostr/not-an-naddr')
  await expect(page.getByTestId('naddr-error')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mint link not found')
  await expect(page).toHaveURL(/\/mint\/nostr\/not-an-naddr$/)
  await page.getByRole('button', { name: 'Add a mint' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('dialog')).toBeVisible()
})
