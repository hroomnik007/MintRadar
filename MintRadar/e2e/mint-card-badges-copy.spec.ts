import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS } from './fixtures/mocks'

type Page = import('@playwright/test').Page

const card = (page: Page, name: string) => page.locator('.mint-card', { hasText: name })

// Fixture discoveredAt: Alpha 400d, Bravo 10d, Charlie 120d, Delta 200d.
test.describe('MintCard — copy & reduced badge set', () => {
  test.beforeEach(async ({ page }) => {
    await mockRelays(page)
    await installApiMocks(page)
  })

  test('"New" badge shows only for a mint discovered < 30 days ago', async ({ page }) => {
    await page.goto('/?status=all')
    await expect(page.locator('.mint-card')).toHaveCount(4)
    await expect(card(page, 'Bravo Mint').getByText('New', { exact: true })).toBeVisible()
    await expect(card(page, 'Alpha Mint').getByText('New', { exact: true })).toHaveCount(0)
    await expect(card(page, 'Delta Mint').getByText('New', { exact: true })).toHaveCount(0)
  })

  test('Established / Veteran / OG badges are gone from cards', async ({ page }) => {
    await page.goto('/?status=all')
    await expect(page.locator('.mint-card')).toHaveCount(4)
    for (const label of ['Established', 'Veteran', 'OG']) {
      await expect(page.locator('.mint-card').getByText(label, { exact: true })).toHaveCount(0)
    }
  })

  test('version + "N NUTs" pills are gone from the card', async ({ page }) => {
    await page.goto('/?status=all')
    await expect(page.locator('.mint-card')).toHaveCount(4)
    await expect(page.locator('.mint-card .card-pill', { hasText: /NUTs/ })).toHaveCount(0)
    await expect(page.locator('.mint-card .card-pill', { hasText: /Nutshell|cdk-mintd/ })).toHaveCount(0)
  })

  test('Reliability block shows a bare number (no %), or "No score yet" / "No score while offline" when missing', async ({ page }) => {
    await page.goto('/?status=all')
    const alphaReliability = card(page, 'Alpha Mint').locator('.card-reliability')
    await expect(alphaReliability).toBeVisible()
    await expect(alphaReliability.locator('.card-reliability-score')).toHaveText('92')
    await expect(alphaReliability).not.toContainText('%')
    // Offline mint with a null score still shows the block (2026-11-19 redesign), as "No score while offline" (2026-12-13 review, U3).
    await expect(card(page, 'Charlie Mint').locator('.card-reliability-na')).toHaveText('No score while offline')
  })

  // The "up 24h" chip went with the 2026-11-19 redesign; since 2026-11-22 (owner) the card shows the last 24 hours:
  // 24 hourly bars and the Uptime 24 h fact. Mint Detail keeps the 30 daily bars. The "24 h … Now" scale under the bars
  // went with review 2026-12-19 (X1): the fact beside them already says "24 h".
  test('the card shows 24 hourly bars and the Uptime 24 h fact, no "up 24h" chip', async ({ page }) => {
    await page.goto('/?status=all')
    const alpha = card(page, 'Alpha Mint')
    await expect(alpha.locator('.uptime-bars i')).toHaveCount(24)
    await expect(alpha.locator('.uptime-scale')).toHaveCount(0)
    await expect(alpha.locator('.card-facts')).toContainText('Uptime 24 h')
    await expect(alpha.locator('.card-facts')).not.toContainText('30 d')
    await expect(alpha).not.toContainText('up 24h')
  })

  test('Lightning text: "LN" when bolt11 is on mint + melt, "LN in" for mint-only, none when methods absent', async ({ page }) => {
    // Fixture buildMethods() gives bolt11 on both sides for any mint with units;
    // Charlie has units: null → no methods → no chip.
    const rows = MOCK_KNOWN_MINTS.map(m => {
      if (m.name === 'Bravo Mint') return { ...m, meltMethods: [{ method: 'onchain', unit: 'sat' }] }
      return m
    })
    await page.route('**/api/mints/known', route => route.fulfill({ json: rows }))
    await page.goto('/?status=all')
    await expect(page.locator('.mint-card')).toHaveCount(4)

    await expect(card(page, 'Alpha Mint').locator('.card-ln')).toHaveText('LN')
    // mint has bolt11, melt is onchain-only → "LN in" (short form since 2026-12-14, owner)
    await expect(card(page, 'Bravo Mint').locator('.card-ln')).toHaveText('LN in')
    // no method data at all → no chip
    await expect(card(page, 'Charlie Mint').locator('.card-ln')).toHaveCount(0)
    // the chip has no hover text
    await expect(card(page, 'Alpha Mint').locator('.card-ln')).not.toHaveAttribute('title', /.*/)
  })

  test('latency row is never blank — sampled / timeout / n/a', async ({ page }) => {
    const rows = MOCK_KNOWN_MINTS.map(m => {
      if (m.name === 'Bravo Mint') return { ...m, online: false, latencyMs: null, lastError: 'Connection timeout' }
      if (m.name === 'Charlie Mint') return { ...m, online: false, latencyMs: null, lastError: null }
      return m
    })
    await page.route('**/api/mints/known', route => route.fulfill({ json: rows }))
    await page.goto('/?status=all')
    await expect(page.locator('.mint-card')).toHaveCount(4)

    await expect(card(page, 'Alpha Mint').locator('.latency-value')).toHaveText('50ms')
    await expect(card(page, 'Bravo Mint').locator('.latency-value')).toHaveText('timeout')
    await expect(card(page, 'Charlie Mint').locator('.latency-value')).toHaveText('n/a')
  })

  test('the card latency is the 24 h median (latencyMedian24hMs), not the last probe', async ({ page }) => {
    const rows = MOCK_KNOWN_MINTS.map(m => (m.name === 'Alpha Mint' ? { ...m, latencyMs: 900, latencyMedian24hMs: 120 } : m))
    await page.route('**/api/mints/known', route => route.fulfill({ json: rows }))
    await page.goto('/?status=all')
    await expect(page.locator('.mint-card')).toHaveCount(4)
    await expect(card(page, 'Alpha Mint').locator('.latency-value')).toHaveText('120ms')
  })

  test('Degraded card shows Last seen from lastOnlineAt, not the last probe time', async ({ page }) => {
    const sixDaysAgo = new Date(Date.now() - 6 * 86_400_000).toISOString()
    const rows = MOCK_KNOWN_MINTS.map(m => {
      // Charlie has been probed recently (lastCheckedAt is ~"now" in the fixture)
      // but was last actually online 6 days ago — LAST SEEN must reflect that,
      // not the recent probe.
      if (m.name === 'Charlie Mint') return { ...m, online: false, degraded: true, lastOnlineAt: sixDaysAgo }
      // Bravo has no lastOnlineAt at all — never seen online.
      if (m.name === 'Bravo Mint') return { ...m, online: false, degraded: true, lastOnlineAt: null }
      return m
    })
    await page.route('**/api/mints/known', route => route.fulfill({ json: rows }))
    await page.goto('/?status=all')
    await expect(page.locator('.mint-card').first()).toBeVisible()
    // Status = All shows the degraded (offline 24h+) mints without the "Show" banner.
    await expect(page.locator('.mint-card')).toHaveCount(4)

    await expect(card(page, 'Charlie Mint').locator('.latency-label')).toHaveText('Last seen')
    await expect(card(page, 'Charlie Mint').locator('.latency-value')).toHaveText('6d ago')
    await expect(card(page, 'Bravo Mint').locator('.latency-label')).toHaveText('Last seen')
    await expect(card(page, 'Bravo Mint').locator('.latency-value')).toHaveText('Never seen online')
  })

  test('the probe location is said once above the cards, never on a card', async ({ page }) => {
    const rows = MOCK_KNOWN_MINTS.map(m => {
      if (m.name === 'Bravo Mint') return { ...m, online: false, latencyMs: null, lastError: 'Connection timeout' }
      // Delta: offline but with a stale/last-known latency sample.
      if (m.name === 'Delta Mint') return { ...m, online: false, degraded: false, latencyMs: 340 }
      return m
    })
    await page.route('**/api/mints/known', route => route.fulfill({ json: rows }))
    await page.goto('/?status=all')
    await expect(page.locator('.mint-card')).toHaveCount(4)

    await expect(page.getByTestId('dash-latency-note')).toHaveText(/from Nuremberg/)
    await expect(page.locator('.mint-card .latency-source')).toHaveCount(0)
    for (const name of ['Alpha Mint', 'Bravo Mint', 'Charlie Mint', 'Delta Mint']) {
      await expect(card(page, name)).not.toContainText('Nuremberg')
    }
  })

  test('the line above the grid carries the shown/online/offline counts and the last check', async ({ page }) => {
    // The old multi-tile ".stats-bar" (Online now / Mints tracked / median
    // latency stat cards, with a click-to-expand Listed/Known explainer) was
    // replaced by a single compact ".dash-status" line — see Dashboard.tsx.
    // 3 of the 4 mocked mints are online (Alpha, Bravo, Delta; Charlie is
    // offline); all 4 are tracked.
    await page.goto('/?status=all')
    // Since 2026-12-16 (DH1) the status box is gone: one line "Showing N mints (x online, y offline)" + "Last check … from Nuremberg".
    const head = page.getByTestId('dash-showing')
    await expect(head.locator('.dash-showing-count')).toHaveText('Showing 4 mints (3 online, 1 offline)')
    await expect(head.locator('.dash-showing-check')).toContainText(/^\s*Last check .+ from Nuremberg\s*$/)
    await expect(head.locator('.dash-status-time')).toBeVisible()
  })

  // The "We score how it runs…" line went with the 2026-11-19 redesign: the page description says what the page is for.
  test('the page says once what it is for, above the cards', async ({ page }) => {
    await page.goto('/?status=all')
    await expect(page.locator('.grid-score-explainer')).toHaveCount(0)
    await expect(page.locator('.page-head-desc')).toContainText('How reliably each Cashu mint runs')
  })

  test('known-count is consistent: the line above the grid === grid footer "of N"', async ({ page }) => {
    await page.goto('/?status=all')
    await expect(page.locator('.mint-card')).toHaveCount(4)
    const statusText = await page.getByTestId('dash-showing').textContent()
    const tile = statusText?.match(/Showing (\d+) mints/)?.[1]
    // 4 mock mints, all on screen → tile "4" and no "Showing 4 of 4" under the grid (X2, review 2026-12-19).
    expect(tile).toBe('4')
    await expect(page.locator('.grid-showing-note')).not.toContainText('Showing')
  })
})

test.describe('Dashboard list view — reduced columns', () => {
  test.beforeEach(async ({ page }) => {
    await mockRelays(page)
    await installApiMocks(page)
  })

  test('no Age column / Established–Veteran–OG badges, Reliability cell has no %', async ({ page }) => {
    await page.goto('/?status=all')
    await page.locator('.view-toggle-btn[title="List view"]').click()
    await expect(page.locator('.mint-list-table')).toBeVisible()

    // Age column header + age badges are gone.
    await expect(page.locator('.mint-list-table th', { hasText: 'Age' })).toHaveCount(0)
    for (const label of ['Established', 'Veteran', 'OG']) {
      await expect(page.locator('.mint-list-table').getByText(label, { exact: true })).toHaveCount(0)
    }

    // Columns since the 2026-11-19 redesign.
    for (const label of ['Last 24 h', 'Latency', 'Uptime 24 h', 'Reviews', 'Software', 'Reliability']) {
      await expect(page.locator('.mint-list-table th', { hasText: label })).toHaveCount(1)
    }

    // Reliability cell is an integer, no "%".
    const reliabilityCell = page.locator('.mint-list-row', { hasText: 'Alpha Mint' }).locator('.reliability-col')
    await expect(reliabilityCell).toHaveText('92')
  })
})
