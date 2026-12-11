import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS } from './fixtures/mocks'

// Announced maintenance (methodology 11, 2026-12-11): Mint Detail shows the current or next window from
// /api/mints/known `maintenance` under the header, and the History tab lists the windows of /api/mints/maintenance.
// Without a window neither appears.

const ALPHA = 'https://alpha.mint.example'
const hours = (h: number) => new Date(Date.now() + h * 3_600_000)
// Whole minutes, so the shown times are exact.
const at = (h: number) => { const d = hours(h); d.setUTCSeconds(0, 0); return d.toISOString() }

test('an upcoming window: header line and History list', async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  const win = { startsAt: at(5), endsAt: at(7) }
  await page.route('**/api/mints/known', r =>
    r.fulfill({ json: MOCK_KNOWN_MINTS.map(m => (m.url === ALPHA ? { ...m, maintenance: win } : m)) }))
  await page.route('**/api/mints/maintenance**', r => r.fulfill({ json: { windows: [{ ...win, announcedAt: at(-1), firstSeenAt: at(-1), eventId: 'a'.repeat(64) }] } }))
  await page.goto('/mint/alpha.mint.example')
  const line = page.getByTestId('md-maintenance')
  await expect(line).toContainText('Planned maintenance on ')
  await expect(line).toContainText("announced with the mint's own key")
  await page.locator('.md-tab', { hasText: 'History' }).click()
  const panel = page.getByTestId('md-hist-maint')
  await expect(panel.getByRole('heading', { name: 'Announced maintenance' })).toBeVisible()
  await expect(panel.locator('li')).toHaveCount(1)
  await expect(panel.locator('li')).toContainText('UTC (upcoming)')
})

test('no window: no line, no History section', async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
  await page.goto('/mint/alpha.mint.example')
  await expect(page.locator('.md-dh-title h1')).toBeVisible()
  await expect(page.getByTestId('md-maintenance')).toHaveCount(0)
  await page.locator('.md-tab', { hasText: 'History' }).click()
  await expect(page.locator('.md-hist-events')).toBeVisible()
  await expect(page.getByTestId('md-hist-maint')).toHaveCount(0)
})
