import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_MINTS } from './fixtures/mocks'
import { auditCzResponse, czSwapList } from './fixtures/auditCz'

const ALPHA = MOCK_MINTS[0]!.url
const detailPath = `/mint/${encodeURIComponent(ALPHA)}`
const TOOLTIP_RE = /worse result of two cashu\.info windows/i

type Page = import('@playwright/test').Page

async function gotoAudit(page: Page, opts: { noAudit?: boolean } = {}) {
  await mockRelays(page)
  await installApiMocks(page)
  if (!opts.noAudit) {
    // Registered AFTER installApiMocks so this handler wins: cashu.info covers Alpha (the default mock does not).
    await page.route('**/api/mints/audit-cz**', route => route.fulfill({ json: auditCzResponse({ swaps: czSwapList([{ kind: 'ok' }, { kind: 'ok' }]) }) }))
  }
  await page.goto(detailPath)
  await expect(page.locator('.md-tabs')).toBeVisible()
  await page.locator('.md-tab', { hasText: 'Audit' }).click()
}

// ── With audit data ─────────────────────────────────────────────
test.describe('Audit stats heading — with data', () => {
  test('desktop: static heading + ⓘ', async ({ page }) => {
    await gotoAudit(page)

    const header = page.locator('.md-audit-header-main')
    await expect(header).toBeVisible()
    await expect(header).toContainText('Audit stats')
    await expect(header).toContainText('via cashu.info')
    await expect(page.locator('.md-audit-toggle')).toHaveCount(0) // AU1 (2026-12-16): one heading on every width

    await header.locator('.md-audit-info').hover()
    await expect(page.getByText(TOOLTIP_RE)).toBeVisible()

    await page.getByTestId('audit-panel').screenshot({ path: 'test-results/audit-header-desktop.png' })
  })

  test.describe('mobile', () => {
    test.use({ viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true })

    test('mobile heading carries the heading text + ⓘ', async ({ page }) => {
      await gotoAudit(page)

      // AU1 (2026-12-16): the same heading as on desktop (there was a separate phone toggle row).
      const toggle = page.locator('.md-audit-header-main')
      await expect(toggle).toBeVisible()
      await expect(toggle).toContainText('Audit stats')
      await expect(toggle).toContainText('via cashu.info')

      // The ⓘ is present in the heading row and its tooltip text is in the DOM.
      const info = toggle.locator('.md-audit-info')
      await expect(info).toBeVisible()
      await info.tap()
      await expect(page.getByText(TOOLTIP_RE)).toBeVisible()

      // The figures are always visible; there is no collapsible body.
      await expect(page.locator('.au-figures')).toBeVisible()

      await page.getByTestId('audit-panel').screenshot({ path: 'test-results/audit-header-mobile.png' })
    })
  })
})

// ── "No audit data" fallback ────────────────────────────────────
test.describe('Audit stats heading — no-data fallback', () => {
  test('desktop: fallback shows the same heading + ⓘ', async ({ page }) => {
    await gotoAudit(page, { noAudit: true })

    const header = page.locator('.md-audit-header')
    await expect(header).toBeVisible()
    await expect(header).toContainText('Audit stats')
    // No 8333 data: audit.8333.space is hidden (auditNeedsFallback), so no "via" label and an ⓘ that does not name it.
    await expect(header).not.toContainText('8333')
    await expect(page.getByText('No audit data available for this mint.')).toBeVisible()

    await header.locator('.md-audit-info').hover()
    await expect(page.getByRole('tooltip')).toHaveText(/^Audit stats come from cashu\.info/)

    await page.locator('.md-panel', { hasText: 'No audit data' }).screenshot({ path: 'test-results/audit-header-nodata-desktop.png' })
  })

  test.describe('mobile', () => {
    test.use({ viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true })

    test('fallback heading is visible on mobile too', async ({ page }) => {
      await gotoAudit(page, { noAudit: true })

      const header = page.locator('.md-audit-header')
      await expect(header).toBeVisible()
      await expect(header).toContainText('Audit stats')
      await expect(page.getByText('No audit data available for this mint.')).toBeVisible()

      await page.locator('.md-panel', { hasText: 'No audit data' }).screenshot({ path: 'test-results/audit-header-nodata-mobile.png' })
    })
  })
})
