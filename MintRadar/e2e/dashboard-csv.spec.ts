import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS } from './fixtures/mocks'

// Dashboard additions of 2026-12-14 (owner-approved mockup after the cashu.info comparison): "Download CSV" beside the
// "Showing N of M" line, the failed-payouts pill after the units on a card, and the hidden-mints banner wording.

const card = (page: Page, name: string) => page.locator('.mint-card', { hasText: name })
const fresh = () => new Date(Date.now() - 3_600_000).toISOString()

test.describe('Download CSV', () => {
  test.beforeEach(async ({ page }) => {
    await mockRelays(page)
    await installApiMocks(page)
  })

  test('sits on the Showing line, downloads every shown mint as CSV, and makes no request', async ({ page }) => {
    await page.goto('/?status=all')
    await expect(page.locator('.mint-card')).toHaveCount(MOCK_KNOWN_MINTS.length)
    const line = page.locator('.grid-foot-line')
    // X2 (review 2026-12-19): with every mint on screen there is no "Showing N of N" (the line above the grid says it).
    await expect(line.locator('.grid-showing-note')).not.toContainText('Showing')
    const btn = line.getByRole('button', { name: 'Download CSV' })
    await expect(btn).toBeVisible()
    const box = (await btn.boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
    const requests: string[] = []
    page.on('request', r => { if (!r.url().startsWith('blob:')) requests.push(r.url()) })
    const [download] = await Promise.all([page.waitForEvent('download'), btn.click()])
    expect(download.suggestedFilename()).toMatch(/^mintradar-mints-\d{4}-\d{2}-\d{2}\.csv$/)
    const text = readFileSync((await download.path())!, 'utf8')
    const lines = text.trimEnd().split('\r\n')
    expect(lines[0]!.startsWith('name,url,status,reliability_score')).toBe(true)
    expect(lines).toHaveLength(MOCK_KNOWN_MINTS.length + 1)
    // The page may refresh its own data in the background (/api/stats); nothing asks the server for a CSV.
    expect(requests.filter(u => /csv|\/api\/wallets/i.test(u))).toEqual([])
  })

  test('the default view exports the filtered list only', async ({ page }) => {
    await page.goto('/')
    // The default view is Status All since 2026-12-16 (4 of 4); Online hides Charlie: 3 of 4.
    await page.goto('/?status=online')
    await expect(page.locator('.mint-card')).toHaveCount(3)
    const shown = 3
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV' }).click()])
    const lines = readFileSync((await download.path())!, 'utf8').trimEnd().split('\r\n')
    expect(lines).toHaveLength(shown + 1)
  })

  for (const width of [390, 320]) {
    test(`${width} px: the line wraps without overflow`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 })
      await page.goto('/?status=all')
      await expect(page.getByRole('button', { name: 'Download CSV' })).toBeVisible()
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow).toBeLessThanOrEqual(0)
    })
  }
})

test.describe('Failed-payouts pill on the card', () => {
  test('shown after the units only for a mint with blamed swaps in fresh data; units stay whole; LN short form', async ({ page }) => {
    await mockRelays(page)
    await installApiMocks(page)
    const rows = MOCK_KNOWN_MINTS.map(m => (m.name === 'Alpha Mint'
      ? { ...m, auditCzBlamed: 2, auditCzTotal: 14, auditCzFetchedAt: fresh(), auditCzFailedDeposits: 2, auditCzFailedWithdrawals: 0 }
      : m.name === 'Bravo Mint' ? { ...m, auditCzBlamed: 3, auditCzTotal: 14, auditCzFetchedAt: new Date(Date.now() - 200 * 3_600_000).toISOString() }
        : { ...m, auditCzBlamed: 0, auditCzTotal: 14, auditCzFetchedAt: fresh() }))
    await page.route('**/api/mints/known', route => route.fulfill({ json: rows }))
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/?status=all')
      const alpha = card(page, 'Alpha Mint')
      const pill = alpha.locator('.card-payout-pill')
      await expect(pill).toHaveText('2 failed deposits')
      await expect(card(page, 'Bravo Mint').locator('.card-payout-pill')).toHaveCount(0)
      await expect(card(page, 'Charlie Mint').locator('.card-payout-pill')).toHaveCount(0)
      await expect(alpha.locator('.card-ln')).toHaveText('LN')
      // The units are not cut (no ellipsis) and the pill sits after them, inside the card.
      const clipped = await alpha.locator('.card-units').evaluate(el => el.scrollWidth > el.clientWidth)
      expect(clipped, `${width}px: units clipped`).toBe(false)
      const u = (await alpha.locator('.card-units').boundingBox())!
      const p = (await pill.boundingBox())!
      const c = (await alpha.boundingBox())!
      expect(p.x, `${width}px: pill after the units`).toBeGreaterThanOrEqual(u.x + u.width)
      expect(p.x + p.width, `${width}px: pill inside the card`).toBeLessThanOrEqual(c.x + c.width)
    }
  })

  test('a narrow card with the New badge keeps Compare inside: the pill drops the last word from view, never the count', async ({ page }) => {
    await mockRelays(page)
    await installApiMocks(page)
    // Bravo is the fixture's new mint (New badge) with two units: the widest foot.
    const rows = MOCK_KNOWN_MINTS.map(m => (m.name === 'Bravo Mint' ? { ...m, auditCzBlamed: 2, auditCzTotal: 14, auditCzFetchedAt: fresh() } : m))
    await page.route('**/api/mints/known', route => route.fulfill({ json: rows }))
    for (const width of [1280, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      const bravo = card(page, 'Bravo Mint')
      const pill = bravo.locator('.card-payout-pill')
      await expect(pill).toHaveText('2 failed swaps') // the full text stays for screen readers
      const c = (await bravo.boundingBox())!
      const cmp = (await bravo.locator('.card-compare-btn').boundingBox())!
      expect(cmp.x + cmp.width, `${width}px: Compare inside the card`).toBeLessThanOrEqual(c.x + c.width)
      const lead = (await pill.locator('span').first().boundingBox())!
      const p = (await pill.boundingBox())!
      expect(lead.x + lead.width, `${width}px: the count is fully visible`).toBeLessThanOrEqual(p.x + p.width)
      expect(lead.y, `${width}px: the count is on the visible line`).toBeLessThan(p.y + p.height)
    }
  })
})

test('hidden-mints banner says "offline for 24 h or gone quiet"', async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  await page.goto('/')
  const note = page.locator('.degraded-note')
  if (await note.count()) await expect(note).toContainText(/mints? hidden: offline for 24 h or gone quiet\./)
})

test.describe('Withdrawals or deposits off on the Mints page (2026-12-26, 2026-12-28)', () => {
  test('the card says it instead of the failed swaps, the foot fits; deposits off says so too; an offline mint has no pill; the list says the same', async ({ page }) => {
    await mockRelays(page)
    await installApiMocks(page)
    const off = (m: (typeof MOCK_KNOWN_MINTS)[number], nut: '4' | '5') => ({ ...m, nutsLimits: { ...m.nutsLimits, [nut]: { methods: [], disabled: true } } })
    // Bravo is the fixture's new mint with two units (the widest foot); Charlie is offline.
    const rows = MOCK_KNOWN_MINTS.map(m => (m.name === 'Bravo Mint' ? { ...off(m, '5'), auditCzBlamed: 2, auditCzTotal: 14, auditCzFetchedAt: fresh() }
      : m.name === 'Alpha Mint' ? off(m, '4') : m.name === 'Charlie Mint' ? off(m, '5') : m))
    await page.route('**/api/mints/known', route => route.fulfill({ json: rows }))
    for (const width of [1280, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/?status=all')
      const bravo = card(page, 'Bravo Mint')
      const pill = bravo.locator('.card-off-pill')
      await expect(pill).toHaveText('Withdrawals off')
      await expect(bravo.locator('.card-payout-pill')).toHaveCount(0)
      await expect(card(page, 'Alpha Mint').locator('.card-off-pill')).toHaveText('Deposits off')
      await expect(card(page, 'Alpha Mint').locator('.card-ln, .card-payout-pill')).toHaveCount(0)
      await expect(card(page, 'Charlie Mint').locator('.card-off-pill')).toHaveCount(0)
      const c = (await bravo.boundingBox())!
      const p = (await pill.boundingBox())!
      const cmp = (await bravo.locator('.card-compare-btn').boundingBox())!
      expect(p.x + p.width, `${width}px: pill before Compare`).toBeLessThanOrEqual(cmp.x)
      expect(cmp.x + cmp.width, `${width}px: Compare inside the card`).toBeLessThanOrEqual(c.x + c.width)
      const clipped = await bravo.locator('.card-units').evaluate(el => el.scrollWidth > el.clientWidth)
      expect(clipped, `${width}px: units clipped`).toBe(false)
    }
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/?status=all')
    await page.getByRole('button', { name: /list/i }).first().click()
    await expect(page.locator('.mint-list-row', { hasText: 'Bravo Mint' }).locator('.mint-list-off')).toHaveText('Withdrawals off')
    await expect(page.locator('.mint-list-row', { hasText: 'Alpha Mint' }).locator('.mint-list-off')).toHaveText('Deposits off')
    await expect(page.locator('.mint-list-off')).toHaveCount(2)
  })
})
