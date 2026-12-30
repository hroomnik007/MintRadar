import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS } from './fixtures/mocks'

// Stats "NUT Coverage Across the Network": a NUT row click opens the mint-list
// modal (like the Software / Geographic modals) instead of navigating to the
// Dashboard ?nut filter. NUT-09 is supported by Alpha / Bravo / Delta in the
// fixture set (nutCount >= 5), not by the offline Charlie.

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/mints/known', r => r.fulfill({ json: MOCK_KNOWN_MINTS }))
})

const modal = (page: import('@playwright/test').Page) => page.locator('.nut-modal')

test.describe('Stats NUT coverage modal', () => {
  test('clicking a NUT row opens the mint-list modal, not a Dashboard nav', async ({ page }) => {
    await page.goto('/stats')
    await expect(page.locator('.stats-nut-row').first()).toBeVisible()

    await page.locator('.stats-nut-row', { hasText: 'NUT-09' }).click()

    // stays on /stats — no ?nut redirect
    await expect(page).toHaveURL(/\/stats$/)
    await expect(modal(page)).toBeVisible()
    await expect(modal(page).locator('.nut-modal-header')).toContainText('NUT-09') // under the name since X5 (2026-12-22)
    await expect(modal(page).locator('.nut-modal-header')).toContainText('3 of 3')

    // supporting mints, sorted by Reliability desc: Alpha 92, Delta 78, Bravo 55
    const rows = modal(page).locator('.nut-modal-row')
    await expect(rows).toHaveCount(3)
    await expect(rows.nth(0)).toContainText('Alpha Mint')
    await expect(rows.nth(1)).toContainText('Delta Mint')
    await expect(rows.nth(2)).toContainText('Bravo Mint')
    await expect(modal(page).getByText('Charlie Mint')).toHaveCount(0)

    // the count in the head, one line of foot (review 2026-12-01, M3)
    await expect(modal(page).locator('.nut-modal-count')).toHaveText('3 of 3 online mints')
    await expect(modal(page).locator('.nut-modal-foot1')).toHaveText('Highest score first. Offline mints are not counted.')
  })

  test('the denominator is every online mint, including one without NUT data', async ({ page }) => {
    const echo = { ...MOCK_KNOWN_MINTS[0]!, url: 'https://echo.mint.example', name: 'Echo Mint', nutsLimits: null }
    await page.route('**/api/mints/known', r => r.fulfill({ json: [...MOCK_KNOWN_MINTS, echo] }))
    await page.goto('/stats')
    await page.locator('.stats-nut-row', { hasText: 'NUT-09' }).click()

    await expect(modal(page).locator('.nut-modal-header')).toContainText('3 of 4')
    await expect(modal(page).locator('.nut-modal-count')).toHaveText('3 of 4 online mints')
    await expect(modal(page).locator('.nut-modal-foot1')).toHaveText('Highest score first. Offline mints are not counted.')
    await expect(modal(page).locator('.nut-modal-row')).toHaveCount(3)
  })

  test('mints without this NUT sit in a collapsed section; mints with no NUT data only get a line', async ({ page }) => {
    const mk = (m: (typeof MOCK_KNOWN_MINTS)[number], nutsLimits: Record<string, unknown> | null) => ({ ...m, nutsLimits })
    const [alpha, bravo, , delta] = MOCK_KNOWN_MINTS
    const echo = { ...alpha!, url: 'https://echo.mint.example', name: 'Echo Mint', nutsLimits: null }
    await page.route('**/api/mints/known', r => r.fulfill({ json: [mk(alpha!, { '9': {} }), mk(bravo!, { '9': { supported: false } }), MOCK_KNOWN_MINTS[2], mk(delta!, { '7': {} }), echo] }))
    await page.goto('/stats')
    await page.locator('.stats-nut-row', { hasText: 'NUT-09' }).click()

    await expect(modal(page).locator('.nut-modal-header')).toContainText('1 of 4')
    const toggle = modal(page).getByRole('button', { name: /Online mints without this NUT \(2\)/ })
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    // collapsed: only the offering mint is a row
    await expect(modal(page).locator('.nut-modal-row')).toHaveCount(1)

    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const rows = modal(page).locator('.nut-modal-row')
    await expect(rows).toHaveCount(3)
    await expect(rows.nth(1)).toContainText('Delta Mint')
    await expect(rows.nth(2)).toContainText('Bravo Mint')
    // the mint without NUT data is in neither list; one plain line says so
    await expect(modal(page).getByText('Echo Mint')).toHaveCount(0)
    await expect(modal(page).locator('.nut-modal-note')).toHaveText(['1 online mint has no NUT data yet.'])
  })

  // 2026-12-30: with a long list the opened section used to land under the list's lower edge, so a click seemed to do nothing.
  for (const [label, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]] as const) {
    test(`a long list (${label}): opening the section brings it into view, and the whole band is clickable`, async ({ page }) => {
      const [alpha] = MOCK_KNOWN_MINTS
      const mints = Array.from({ length: 33 }, (_, i) => ({
        ...alpha!, url: `https://m${i}.mint.example`, name: `Mint ${i}`, nutsLimits: i < 30 ? { '9': {} } : { '7': {} },
      }))
      await page.setViewportSize({ width, height })
      await page.route('**/api/mints/known', r => r.fulfill({ json: mints }))
      await page.goto('/stats')
      await page.locator('.stats-nut-row', { hasText: 'NUT-09' }).click()
      const toggle = modal(page).getByRole('button', { name: /Online mints without this NUT \(3\)/ })
      const foot = modal(page).locator('.nut-modal-foot1')
      await toggle.scrollIntoViewIfNeeded()

      // the band reaches from its own line down to the footer's line: no dead strip between them
      const band = (await toggle.boundingBox())!
      expect(Math.abs(band.y + band.height - (await foot.boundingBox())!.y)).toBeLessThan(1)

      // a click just above the footer line, far from the chevron
      await toggle.click({ position: { x: 12, y: band.height - 3 } })
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      const section = page.locator('#nut-modal-lacking')
      await expect(section.locator('.nut-modal-lacking-head')).toBeInViewport({ ratio: 1 })
      await expect(section.getByText('Mint 30')).toBeInViewport({ ratio: 1 })
      await expect(section.getByText('Mint 32')).toBeInViewport({ ratio: 1 })
      await expect(toggle).toBeInViewport({ ratio: 1 })
      // on desktop only the list scrolls: the dialog's title and close button stay whole
      if (label === 'desktop') expect(await modal(page).evaluate(el => el.scrollTop)).toBe(0)

      await toggle.click()
      await expect(section).toHaveCount(0)
      await expect(toggle).toBeInViewport({ ratio: 1 })
    })
  }

  test('no "no NUT data" line and no collapsed section when nothing applies', async ({ page }) => {
    await page.goto('/stats')
    await page.locator('.stats-nut-row', { hasText: 'NUT-09' }).click()
    await expect(modal(page).getByRole('button', { name: /without this NUT/ })).toHaveCount(0)
    await expect(modal(page).getByText(/no NUT data yet/)).toHaveCount(0)
  })

  test('the modal shows the NUT description and the spec link', async ({ page }) => {
    await page.goto('/stats')
    await page.locator('.stats-nut-row', { hasText: 'NUT-09' }).click()
    await expect(modal(page).locator('.nm-desc')).toHaveText('Restoring blinded signatures from mint backup data.')
    const link = modal(page).getByRole('link', { name: /View NUT spec on GitHub/ })
    await expect(link).toHaveAttribute('href', 'https://github.com/cashubtc/nuts/blob/main/09.md')
  })

  test('no leftover age badges and no "Show on Dashboard" button in the modal', async ({ page }) => {
    await page.goto('/stats')
    await page.locator('.stats-nut-row', { hasText: 'NUT-09' }).click()
    await expect(modal(page)).toBeVisible()

    for (const label of ['Established', 'Veteran', 'OG']) {
      await expect(modal(page).getByText(label, { exact: true })).toHaveCount(0)
    }
    await expect(modal(page).getByRole('button', { name: /Show on Dashboard/i })).toHaveCount(0)
  })

  test('a row name links through to that mint\'s detail page', async ({ page }) => {
    await page.goto('/stats')
    await page.locator('.stats-nut-row', { hasText: 'NUT-09' }).click()
    await expect(modal(page)).toBeVisible()

    // A real link (B3, review 2026-12-01): reachable with Tab, and it carries the way back to Stats.
    const link = modal(page).getByRole('link', { name: /Alpha Mint/ })
    await expect(link).toHaveAttribute('href', `/mint/${encodeURIComponent('https://alpha.mint.example')}`)
    await link.click()

    await expect(page).toHaveURL(new RegExp(`/mint/${encodeURIComponent('https://alpha.mint.example')}$`))
    await expect(modal(page)).toHaveCount(0)
  })

  test('Escape / close button / overlay all close the modal', async ({ page }) => {
    await page.goto('/stats')
    await page.locator('.stats-nut-row', { hasText: 'NUT-07' }).click()
    await expect(modal(page)).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(modal(page)).toHaveCount(0)

    await page.locator('.stats-nut-row', { hasText: 'NUT-07' }).click()
    await modal(page).locator('.nut-modal-close').click()
    await expect(modal(page)).toHaveCount(0)
  })

  // Narrow-screen layout: 49 online mints, 26 of them offering NUT-19 (long title "NUT-19 · Safe retries").
  test.describe('header and footer layout', () => {
    const many = Array.from({ length: 49 }, (_, i) => ({
      ...MOCK_KNOWN_MINTS[0]!, url: `https://m${i}.example`, name: `Mint ${i}`, online: true, reliabilityScore: 90 - i,
      nutsLimits: { '4': {}, '5': {}, ...(i < 26 ? { '19': {} } : {}) },
    }))
    type Box = { y: number; h: number; lh: number }
    const boxes = (page: import('@playwright/test').Page, sel: string) => page.locator(sel).evaluateAll(els => els.map(e => {
      const r = e.getBoundingClientRect()
      return { y: r.top, h: r.height, lh: parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.5 }
    })) as Promise<Box[]>

    const open = async (page: import('@playwright/test').Page, width: number) => {
      await page.setViewportSize({ width, height: 800 })
      await page.route('**/api/mints/known', r => r.fulfill({ json: many }))
      await page.goto('/stats')
      // Phones list the six lowest NUTs first (ST4); the full list is one tap away.
      if (width < 769) await page.getByRole('button', { name: 'Show all 14 NUTs' }).click()
      await page.locator('.stats-nut-row', { hasText: 'NUT-19' }).click()
      await expect(modal(page).locator('.nut-modal-header')).toContainText('26 of 49')
    }

    for (const width of [390, 360, 320]) {
      test(`${width}px: the count is one line right under the title`, async ({ page }) => {
        await open(page, width)
        const [badge] = await boxes(page, '.nut-modal-count')
        const [title] = await boxes(page, '.nut-modal-title')
        expect(badge!.h).toBeLessThanOrEqual(badge!.lh + 8)
        // X5 (2026-12-22): title, then "NUT-19 · 26 of 49 online mints" on the line below it.
        expect(badge!.y).toBeGreaterThanOrEqual(title!.y + title!.h - 1)
        expect(badge!.y - title!.y - title!.h).toBeLessThanOrEqual(8)
      })
    }

    test('390px: the dialog is a bottom sheet (full width, on the bottom edge), the foot is one line of text', async ({ page }) => {
      await open(page, 390)
      const box = (await modal(page).boundingBox())!
      expect(Math.round(box.x)).toBe(0)
      expect(Math.round(box.width)).toBe(390)
      expect(Math.round(box.y + box.height)).toBe(800)
      await expect(modal(page).locator('.nut-modal-foot1')).toHaveText('Highest score first. Offline mints are not counted.')
    })

    test('1440px: the dialog is a centred box', async ({ page }) => {
      await open(page, 1440)
      const box = (await modal(page).boundingBox())!
      expect(Math.abs(box.x + box.width / 2 - 720)).toBeLessThan(2)
      expect(box.y + box.height).toBeLessThan(800)
    })

    test('320px: no horizontal overflow, description spans the content width', async ({ page }) => {
      await open(page, 320)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
      expect(await modal(page).evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true)
      const desc = await modal(page).locator('.nm-desc').boundingBox()
      const header = await modal(page).locator('.nut-modal-header').boundingBox()
      expect(desc!.width).toBeGreaterThanOrEqual(header!.width - 1)
    })
  })
})
