import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS } from './fixtures/mocks'
import { resize } from './fixtures/settle'

type Json = Record<string, unknown>

async function knownMints(page: import('@playwright/test').Page, rows: Json[]) {
  await page.route('**/api/mints/known', r => r.fulfill({ json: rows }))
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1600 })
  await mockRelays(page)
  await installApiMocks(page)
})

test('Uptime tab list excludes test mints; Reliability tab also excludes them (audit run-3)', async ({ page }) => {
  const base = MOCK_KNOWN_MINTS[0]!
  // Uptime tab ranks by uptimePct7d (2026-09-19), not uptimePct24h — see
  // docs/claude/discovery-and-relays.md's "Most Reliable panel — 7-day default window" note. uptimePct24h is
  // still set here too since other parts of the page (avg-uptime hero tile) read it.
  const rows: Json[] = [
    { ...base, url: 'https://testnut.cashu.space', name: 'Testnut', online: true, uptimePct24h: 100, uptimePct7d: 100, reliabilityScore: 99 },
    { ...MOCK_KNOWN_MINTS[1], online: true, uptimePct24h: 97, uptimePct7d: 97, reliabilityScore: 70 },
    { ...MOCK_KNOWN_MINTS[3], online: true, uptimePct24h: 95, uptimePct7d: 95, reliabilityScore: 78 },
  ]
  await knownMints(page, rows)
  await page.goto('/stats')

  // The Uptime/Reliability widget (its title changes with the tab, so locate it by
  // the toggle instead).
  const widget = page.locator('.stats-panel').filter({ has: page.getByRole('button', { name: 'Uptime', exact: true }) })
  await expect(widget.locator('.stats-top5-row').first()).toBeVisible()
  // Uptime tab: the 100%-uptime test mint is filtered out.
  await expect(widget.locator('.stats-top5-row', { hasText: 'Testnut' })).toHaveCount(0)

  // Reliability tab: also excludes it, as of the 2026-09-19 audit run-3 fix that
  // closed this gap (top5ByReliability previously had no test-mint exclusion at
  // all, unlike top5ByUptime and the backend's own top5ByReliabilityScore).
  await widget.getByRole('button', { name: 'Score', exact: true }).click()
  await expect(widget.locator('.stats-top5-row', { hasText: 'Testnut' })).toHaveCount(0)
})

test('Uptime and Reliability tabs leave out an "online" mint whose newest probe is older than 3 hours', async ({ page }) => {
  const stale = new Date(Date.now() - 5 * 3_600_000).toISOString()
  // Old enough for the 14-day recommendation age gate, so only the probe age can keep the first one out.
  const old = new Date(Date.now() - 60 * 86_400_000).toISOString()
  await knownMints(page, [
    { ...MOCK_KNOWN_MINTS[1], name: 'Zulu Mint', online: true, discoveredAt: old, lastCheckedAt: stale, uptimePct24h: 100, uptimePct7d: 100, reliabilityScore: 99 },
    { ...MOCK_KNOWN_MINTS[3], name: 'Yankee Mint', online: true, discoveredAt: old, uptimePct24h: 95, uptimePct7d: 95, reliabilityScore: 78 },
  ])
  await page.goto('/stats')
  const widget = page.locator('.stats-panel').filter({ has: page.getByRole('button', { name: 'Uptime', exact: true }) })
  await expect(widget.locator('.stats-top5-row', { hasText: 'Yankee Mint' })).toBeVisible()
  await expect(widget.locator('.stats-top5-row', { hasText: 'Zulu Mint' })).toHaveCount(0)
  await widget.getByRole('button', { name: 'Score', exact: true }).click()
  await expect(widget.locator('.stats-top5-row', { hasText: 'Yankee Mint' })).toBeVisible()
  await expect(widget.locator('.stats-top5-row', { hasText: 'Zulu Mint' })).toHaveCount(0)
})

test('Uptime tab rows never show a hostname/URL subtitle under the name', async ({ page }) => {
  const base = MOCK_KNOWN_MINTS[0]!
  await knownMints(page, [
    // name differs from the hostname — the subtitle used to render here.
    { ...base, url: 'https://alpha.example', name: 'Alpha Mint', online: true, uptimePct24h: 98, uptimePct7d: 98, reliabilityScore: 80 },
  ])
  await page.goto('/stats')

  const row = page.locator('.stats-panel').filter({ has: page.getByRole('button', { name: 'Uptime', exact: true }) }).locator('.stats-top5-row').first()
  await expect(row).toBeVisible()
  const text = (await row.textContent()) ?? ''
  expect(text).toContain('Alpha Mint')
  // The hostname is not rendered anywhere in the row.
  expect(text).not.toContain('alpha.example')
})

test('Uptime tab (after a click) is labeled 7D and ranks by uptimePct7d, not uptimePct24h', async ({ page }) => {
  const base = MOCK_KNOWN_MINTS[0]!
  // Deliberately opposite orderings on the two fields — Bravo has the higher
  // 24h uptime but the lower 7d uptime; if the panel were still reading
  // uptimePct24h it would rank Bravo first instead of Alpha.
  await knownMints(page, [
    { ...base, url: 'https://alpha.example', name: 'Alpha Mint', online: true, uptimePct24h: 80, uptimePct7d: 99, reliabilityScore: 80 },
    { ...base, url: 'https://bravo.example', name: 'Bravo Mint', online: true, uptimePct24h: 100, uptimePct7d: 60, reliabilityScore: 70 },
  ])
  await page.goto('/stats')

  const widget = page.locator('.stats-panel').filter({ has: page.getByRole('button', { name: 'Uptime', exact: true }) })
  // The panel opens on Reliability (default since 2026-10-07); Uptime is one click away.
  // "Most reliable" names its ranking in the ⓘ after the title since review 2026-12-19 (X9; it was a line under it).
  const rank = widget.locator('.stats-panel-title [data-tooltip-trigger]')
  await rank.click()
  await expect(page.getByRole('tooltip')).toHaveText('Top five by Reliability Score.')
  await page.keyboard.press('Escape')
  await widget.getByRole('button', { name: 'Uptime', exact: true }).click()
  await rank.click()
  await expect(page.getByRole('tooltip')).toHaveText('Top five by 7-day uptime.')
  await page.keyboard.press('Escape')
  await expect(widget).not.toContainText('· 24H')

  const firstRow = widget.locator('.stats-top5-row').first()
  await expect(firstRow).toContainText('Alpha Mint')
  await expect(firstRow).toContainText('99%')
})

// ST5 (owner-approved review 2026-12-16): "Where the mints run" replaced "Where the mints are" and "Mints that can fail
// together"; the CDN / anycast bucket is the head of the Cities column, not a city row.
test('Where the mints run: CDN / cloud / anycast labels are one "behind a CDN" count, never a city row', async ({ page }) => {
  const base = MOCK_KNOWN_MINTS[0]!
  await knownMints(page, [
    { ...base, url: 'https://a.example', name: 'A', online: true, serverLocation: 'Cloudflare CDN' },
    { ...base, url: 'https://b.example', name: 'B', online: true, serverLocation: 'AWS us-east-1' },
    { ...base, url: 'https://c.example', name: 'C', online: true, serverLocation: 'anycast' },
    { ...base, url: 'https://d.example', name: 'D', online: true, serverLocation: 'Frankfurt, DE' },
    { ...base, url: 'https://e.example', name: 'E', online: true, serverLocation: 'Frankfurt, DE' },
  ])
  await page.goto('/stats')
  await page.locator('#stats-run-tab-cities').click()
  const cities = page.getByTestId('stats-run-cities')
  // Stats C (2026-12-20): the CDN bucket is a grey row of the list, "Behind a CDN · city unknown".
  await expect(page.getByTestId('stats-run-cdn')).toHaveText(/^Behind a CDNcity unknown\s*3$/)
  await expect(cities.locator('.stats-run-row', { hasText: 'Cloudflare' })).toHaveCount(0)
  await expect(cities.locator('.stats-run-row', { hasText: 'Frankfurt' }).locator('.stats-run-n')).toHaveText('2')
})

test('Where the mints run: the CDN count opens its mint list with the explanation as a visible sentence', async ({ page }) => {
  const base = MOCK_KNOWN_MINTS[0]!
  await knownMints(page, ['Cloudflare CDN', 'anycast', 'Linz, AT'].map((serverLocation, i) => ({ ...base, url: `https://h${i}.example`, name: `H${i}`, online: true, serverLocation })))
  await page.goto('/stats')
  await page.locator('#stats-run-tab-cities').click()
  await page.getByTestId('stats-run-cdn').click()
  await expect(page.locator('.nut-modal .nut-modal-note').first()).toHaveText('CDN / anycast addresses are not a city')
  await expect(page.locator('.nut-modal-count')).toHaveText('2 online mints')
  await expect(page.locator('.nut-modal-foot1')).toHaveText('Highest score first. Offline mints are not counted.')
})

test('Where the mints run: title, one sentence, four figure tabs, one list at a time, city rows open the list', async ({ page }) => {
  const base = MOCK_KNOWN_MINTS[0]!
  const locs = ['Cloudflare CDN', 'Frankfurt am Main, DE', 'Frankfurt am Main, DE', 'Linz, AT', 'Tokyo, JP']
  await knownMints(page, locs.map((serverLocation, i) => ({ ...base, url: `https://g${i}.example`, name: `G${i}`, online: true, serverLocation })))
  await page.goto('/stats')
  const panel = page.getByTestId('stats-where-run')
  await expect(panel.locator('.stats-panel-title')).toContainText('Where the mints run')
  await expect(panel.locator('.stats-panel-desc')).toHaveText('Online mints by city, hosting provider and Lightning node.')
  // Stats C (2026-12-20): the four concentration figures are the tabs; without Lightning or hosting data Cities is open.
  await expect(panel.locator('.stats-run-st-lab')).toHaveText(['Web hosting', 'Lightning nodes', 'Node hosting', 'Cities'])
  await expect(panel.locator('#stats-run-tab-cities')).toHaveAttribute('aria-selected', 'true')
  await expect(panel.locator('.stats-run-col:visible')).toHaveCount(1)
  const row = panel.locator('.stats-run-row', { hasText: 'Frankfurt' })
  await expect(row.locator('.stats-geo-flag')).toHaveText('🇩🇪')
  await row.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.locator('.nut-modal-row')).toHaveCount(2)
})

// ST3: the outdated-software share is the fifth figure of "The network right now" (the amber box and its ⓘ are gone).
test('Outdated software tile: the share of tracked mints two or more versions behind, opening those mints', async ({ page }) => {
  // Fixture latest = Nutshell 0.20: 0.20.0 current, 0.19.0 one behind (NOT outdated), 0.18.0 and 0.16.0 two or more behind.
  await knownMints(page, [
    { ...MOCK_KNOWN_MINTS[0], online: true, version: 'Nutshell/0.20.0' },
    { ...MOCK_KNOWN_MINTS[1], online: true, version: 'Nutshell/0.19.0' },
    { ...MOCK_KNOWN_MINTS[2], online: true, version: 'Nutshell/0.18.0' },
    { ...MOCK_KNOWN_MINTS[3], online: true, version: 'Nutshell/0.16.0' },
  ])
  await page.goto('/stats')
  const tile = page.getByTestId('outdated-tile')
  await expect(tile.locator('.stat-value')).toHaveText('50%')
  await expect(tile.locator('.stat-label')).toHaveText('outdated software')
  await expect(page.locator('.stats-now-behind')).toHaveCount(0)
  await tile.getByRole('button').click()
  await expect(page.locator('.nut-modal-row')).toHaveCount(2)
})

test('Outdated software tile: the share counts only Nutshell / cdk-mintd mints and never a one-behind or pre-release mint', async ({ page }) => {
  await knownMints(page, [
    { ...MOCK_KNOWN_MINTS[0], online: true, version: 'cdk-mintd/0.18.0-rc.1', softwareLatest: { major: 0, minor: 18 } },
    { ...MOCK_KNOWN_MINTS[1], online: true, version: 'cdk-mintd/0.17.7', softwareLatest: { major: 0, minor: 18 } },
    { ...MOCK_KNOWN_MINTS[2], online: true, version: 'LekMint/1.1.1', softwareLatest: null },
    { ...MOCK_KNOWN_MINTS[3], online: true, version: 'cdk-mintd/0.15.1', softwareLatest: { major: 0, minor: 18 } },
  ])
  await page.goto('/stats')
  // 1 outdated (0.15.1) of the 3 cdk-mintd mints; the unknown software is not in the denominator
  await expect(page.getByTestId('outdated-tile').locator('.stat-value')).toHaveText('33%')
})

for (const width of [901, 1024, 1140, 1280, 1440, 1920, 390]) {
  test(`Stats hero tile notes stay inside their tiles at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/stats')
    await expect(page.locator('.stats-metrics .stat-card').first()).toBeVisible()
    const overflow = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll('.stats-metrics .stat-card')]
      return tiles.some(tile => {
        const tr = tile.getBoundingClientRect()
        return [...tile.querySelectorAll('.stat-note, .stat-value, .stat-unit')].some(el => {
          const r = el.getBoundingClientRect()
          return r.right > tr.right + 1
        })
      })
    })
    expect(overflow).toBe(false)
  })
}

// 320 px: a city name never breaks inside a word (a line break is fine at a space).
test('Where the mints run at 320 px: no city name breaks inside a word', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const base = MOCK_KNOWN_MINTS[0]!
  const locs = ['Germany', 'Germany', 'Netherlands', 'Singapore', 'San Francisco, US', 'Kuala Lumpur, MY', 'Frankfurt am Main, DE', 'Linz, AT', 'Tokyo, JP']
  await knownMints(page, locs.map((serverLocation, i) => ({ ...base, url: `https://g${i}.example`, name: `G${i}`, online: true, serverLocation })))
  await page.goto('/stats')
  // Stats C (2026-12-20): every city is listed (no "Show all"); the name is its own span.
  const labels = page.getByTestId('stats-run-cities').locator('.stats-run-nm')
  await expect(labels.first()).toBeVisible()
  const broken = await labels.evaluateAll(els => els.flatMap(el => {
    const text = el.firstChild as Text
    const out: string[] = []
    for (const m of (text.data).matchAll(/\S+/g)) {
      const range = document.createRange()
      range.setStart(text, m.index!)
      range.setEnd(text, m.index! + m[0].length)
      const lines = new Set(Array.from(range.getClientRects()).map(r => Math.round(r.top)))
      if (lines.size > 1) out.push(m[0])
    }
    return out
  }))
  expect(broken, 'words that wrap inside the word').toEqual([])
})

// 2026-11-16: the Top by Reliability Score / Top uptime rows carry the mint's icon like the movers rows (MintFavicon: the
// proxied logo when the mint has one, else the initials badge), between the rank and the name.
for (const width of [1280, 390]) {
  test(`${width}px: Top lists show the mint icon (logo or initials) between rank and name, on both tabs`, async ({ page }) => {
    const base = MOCK_KNOWN_MINTS[0]!
    await knownMints(page, [
      { ...base, url: 'https://alpha.example', name: 'Alpha Mint', online: true, uptimePct7d: 99, reliabilityScore: 90, iconUrl: 'https://alpha.example/logo.png' },
      { ...base, url: 'https://romeo.example', name: 'Romeo Mint', online: true, uptimePct7d: 98, reliabilityScore: 85, iconUrl: null },
    ])
    let iconRequests = 0
    await page.route('**/api/mint/icon**', r => { iconRequests++; return r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22"><rect width="22" height="22" fill="#4a4"/></svg>' }) })
    await resize(page, width, width < 769 ? 844 : 1600)
    await page.goto('/stats')
    const widget = page.locator('.stats-panel').filter({ has: page.getByRole('button', { name: 'Uptime', exact: true }) })
    for (const tab of ['Score', 'Uptime']) {
      await widget.getByRole('button', { name: tab, exact: true }).click()
      const rows = widget.locator('.stats-top5-row')
      await expect(rows).toHaveCount(2)
      // Logo through the icon proxy for the mint that has one.
      const logo = rows.nth(0).locator('img[src*="/api/mint/icon"]')
      await expect(logo).toBeVisible()
      await expect.poll(() => logo.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
      // Initials badge for the mint without one.
      const badge = rows.nth(1).getByRole('img', { name: 'romeo.example mint icon placeholder' })
      await expect(badge).toHaveText('RO')
      // Order and alignment in the row: rank, icon, name; the icon is centred on the name's line.
      for (const i of [0, 1]) {
        const row = rows.nth(i)
        const [rank, icon, name] = await Promise.all([
          row.locator('.stats-top5-rank').boundingBox(),
          row.locator('img, [role="img"]').first().boundingBox(),
          row.locator('.stats-top5-name').boundingBox(),
        ])
        expect(rank!.x + rank!.width).toBeLessThanOrEqual(icon!.x)
        expect(icon!.x + icon!.width).toBeLessThanOrEqual(name!.x)
        expect(icon!.width).toBe(22)
        expect(Math.abs((icon!.y + icon!.height / 2) - (name!.y + name!.height / 2))).toBeLessThanOrEqual(2)
      }
    }
    expect(iconRequests).toBeGreaterThan(0)
  })
}
