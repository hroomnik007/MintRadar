// Mint Detail, owner 2026-12-29: the notice of a mint whose deposits are off (desktop whole above the figures on every tab, phones
// one line there and the whole notice on Overview), and the Overview / NUTs order.
import { test, expect, type Page } from '@playwright/test'
import { installApiMocks, mockRelays, probePayload, MOCK_KNOWN_MINTS } from './fixtures/mocks'

const ALPHA = 'https://alpha.mint.example'

async function open(page: Page, width: number, depositsOff: boolean) {
  await page.setViewportSize({ width, height: 844 })
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/mints/known', r => r.fulfill({ json: MOCK_KNOWN_MINTS.map(m => m.url === ALPHA ? {
    ...m, online: true, degraded: false,
    mintMethods: [{ method: 'bolt11', unit: 'sat', min_amount: 1, max_amount: 5000 }], meltMethods: [{ method: 'bolt11', unit: 'sat', min_amount: 2, max_amount: 9000 }],
  } : m) }))
  await page.route('**/api/mint/probe**', r => {
    const p = probePayload(ALPHA) as { info: { motd: string; nuts: Record<string, unknown> } }
    p.info.motd = depositsOff ? 'We close on 29 January.' : ''
    if (depositsOff) p.info.nuts['4'] = { methods: [], disabled: true }
    return r.fulfill({ json: p })
  })
  await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
  await expect(page.locator('.md-tabs')).toBeVisible()
}

test('desktop: the notice with the operator message is above the figures on every tab', async ({ page }) => {
  await open(page, 1440, true)
  const notice = page.getByTestId('md-state-notice')
  for (const tab of ['Overview', 'History', 'NUTs', 'Audit', 'Reviews']) {
    await page.getByRole('tab', { name: tab }).click()
    await expect(notice).toHaveCount(1)
    await expect(notice).toContainText('Deposits are off')
    await expect(notice).toContainText('We close on 29 January.')
  }
  expect((await notice.boundingBox())!.y).toBeLessThan((await page.locator('.md-summary').boundingBox())!.y)
  await expect(page.getByTestId('md-state-line')).toHaveCount(0)
})

test('phone: one line above the figures, the tabs on the first screen, a tap opens the whole notice on Overview', async ({ page }) => {
  await open(page, 390, true)
  const line = page.getByTestId('md-state-line')
  await expect(line).toHaveText('Deposits are off. You can still withdraw.')
  expect((await line.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await expect(page.locator('.md-hdr-actions')).toBeVisible()
  const tabs = (await page.locator('.md-tabs').boundingBox())!
  expect(tabs.y + tabs.height).toBeLessThanOrEqual(844)
  await page.getByRole('tab', { name: 'Audit' }).click()
  await expect(page.getByTestId('md-state-notice')).toHaveCount(0)
  await line.click()
  await expect(page.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByTestId('md-state-notice')).toBeInViewport()
  await expect(page.getByTestId('md-state-notice')).toContainText('We close on 29 January.')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('a mint without a problem has no notice ', async ({ page }) => {
  await open(page, 1440, false)
  await expect(page.getByTestId('md-state-notice')).toHaveCount(0)
})

for (const width of [1440, 390]) {
  test(`Overview at ${width}px: Deposits and withdrawals with the limits, contacts above Mint info`, async ({ page }) => {
    await open(page, width, false)
    const dep = page.getByTestId('md-deposits')
    await expect(dep).toHaveCount(1)
    await expect(dep.locator('tbody tr')).toHaveText(/bolt11.*sat.*1 – 5,000.*2 – 9,000/)
    const y = (t: string) => page.locator('.md-left .md-panel-title', { hasText: t }).evaluate(el => el.getBoundingClientRect().top)
    expect(await y('Get in touch')).toBeLessThan(await y('Mint info'))
  })
}

test('phone, NUTs tab: Fees and limits stands before Supported NUTs', async ({ page }) => {
  await open(page, 390, false)
  await page.getByRole('tab', { name: 'NUTs' }).click()
  const top = (s: string) => page.locator(s).evaluate(el => el.getBoundingClientRect().top)
  expect(await top('.md-nuts-works')).toBeLessThan(await top('.md-fees-limits'))
  expect(await top('.md-fees-limits')).toBeLessThan(await top('.md-nuts-features'))
})

test('phone header: the state word and the URL stand on one baseline', async ({ page }) => {
  await open(page, 390, false)
  const row = page.locator('.md-url-row')
  await expect(row.locator('.md-status-inline')).toBeVisible()
  // A zero-size inline-block put before a text sits on its baseline.
  const [word, url] = await row.evaluate(el => ['.md-status-inline > span:last-child', '.md-url-copy > span'].map(sel => {
    const probe = document.createElement('span')
    probe.style.cssText = 'display:inline-block;width:0;height:0'
    el.querySelector(sel)!.prepend(probe)
    const y = probe.getBoundingClientRect().bottom
    probe.remove()
    return y
  }))
  expect(Math.abs(word! - url!)).toBeLessThanOrEqual(0.6)
})
