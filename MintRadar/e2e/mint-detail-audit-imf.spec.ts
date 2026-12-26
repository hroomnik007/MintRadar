import { test, expect } from '@playwright/test'
import { NO_8333, NOT_COVERED, auditCzResponse, czSwapList, gotoAuditTab, imfResponse, imfSwap } from './fixtures/auditCz'

// Two audits in one panel (owner-approved mockup v4, 2026-12-24): cashu.info and IMF added up, one bar each, one list.
const failedHere = { outcome: 'mint', stage: 'paying the invoice', error: 'paying the invoice — wallet error: Payment failed', fee: null }

for (const width of [360, 1280]) {
  test(`both audits at ${width}px: sums, one bar per audit, every swap names its audit, nothing scrolls sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    const h = await gotoAuditTab(page, {
      alpha: NO_8333, cz: auditCzResponse({ swaps: czSwapList([{ kind: 'ok' }, { kind: 'ok' }]) }),
      imf: imfResponse([imfSwap(2), imfSwap(3, { direction: 'to' }), imfSwap(4, failedHere)]),
    })
    const panel = page.getByTestId('audit-panel')
    await expect(panel).toContainText('via cashu.info and IMF')
    const cz = Number(await panel.locator('[data-source="cashu.info"] .au-source-n').textContent())
    expect(cz).toBeGreaterThan(0)
    await expect(panel.locator('[data-source="IMF"] .au-source-n')).toHaveText('3')
    await expect(page.getByTestId('audit-verdict-headline')).toContainText(`in ${cz + 3} swaps over 7 days`)
    await expect(panel.getByRole('link', { name: 'Open this mint on audit.imf.gg' })).toHaveAttribute('href', 'https://audit.imf.gg/mints/53')
    const list = page.getByTestId('audit-swap-list')
    await expect(list.locator('.au-tag:visible', { hasText: 'IMF' })).toHaveCount(3)
    await expect(list.locator('.au-tag:visible', { hasText: 'cashu.info' })).toHaveCount(2)
    await expect(list).toContainText('failed at Lightning payment')
    await list.getByRole('button', { name: /^Failed/ }).click()
    await expect(list.locator('tbody tr')).toHaveCount(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    expect(h.requests.filter(u => /^https?:\/\/(audit\.imf\.gg|cashu\.info)/.test(u))).toEqual([])
  })
}

test('only IMF knows the mint and the last 7 days are empty: opens on 30 days, grey number under 5 swaps', async ({ page }) => {
  await gotoAuditTab(page, { alpha: NO_8333, cz: NOT_COVERED, imf: imfResponse([imfSwap(24 * 12, failedHere)]) })
  await expect(page.getByTestId('audit-panel')).toContainText('via IMF')
  await expect(page.getByRole('button', { name: '30 days' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('audit-verdict-n')).toHaveText('1')
  await expect(page.getByTestId('audit-verdict-n')).toHaveClass(/au-verdict-few/)
  await expect(page.getByTestId('audit-success-rate')).toContainText('0%')
  await page.getByRole('button', { name: '7 days' }).click()
  await expect(page.getByTestId('audit-verdict-headline')).toContainText('swaps in the last 7 days')
})

test('no IMF data yet: cashu.info alone, one bar and no tags', async ({ page }) => {
  await gotoAuditTab(page, { alpha: NO_8333, cz: auditCzResponse({ swaps: czSwapList([{ kind: 'ok' }]) }) })
  await expect(page.getByTestId('audit-panel')).toContainText('via cashu.info')
  await expect(page.getByTestId('audit-panel')).not.toContainText('IMF')
  await expect(page.getByTestId('audit-sources')).toHaveCount(0)
  await expect(page.locator('.au-tag')).toHaveCount(0)
})
