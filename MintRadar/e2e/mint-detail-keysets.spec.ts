import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays } from './fixtures/mocks'

const ALPHA = 'https://alpha.mint.example'

const KS = [
  { id: '00ad268c4d1f5826', unit: 'sat', active: true, input_fee_ppk: 100 },
  { id: '00c074b96c7e2b0e', unit: 'sat', active: false, input_fee_ppk: 0 },
  { id: '00ffee11aa22bb33', unit: 'usd', active: true, input_fee_ppk: 250 },
]

function probeWith(keysets: unknown, online = true) {
  return {
    url: ALPHA, online, latencyMs: online ? 40 : null,
    info: { name: 'Alpha Mint', version: 'Nutshell/0.16.0', nuts: { '4': {}, '5': {} } },
    keysets,
    checkedAt: new Date().toISOString(),
  }
}

test.beforeEach(async ({ page }) => {
  await mockRelays(page)
  await installApiMocks(page)
})

test.describe('Mint Detail — Keysets panel placement (desktop)', () => {
  test('renders on Overview and NOT on the NUTs tab', async ({ page }) => {
    await page.route('**/api/mint/probe**', route => route.fulfill({ json: probeWith(KS) }))
    await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
    await expect(page.locator('.md-tabs')).toBeVisible()

    const overviewPanel = page.locator('.md-keysets-at-overview')
    await expect(overviewPanel).toBeVisible()
    await expect(overviewPanel.locator('.md-panel-title', { hasText: 'Keysets' })).toBeVisible()
    // Two of the three keysets are active: those two show, the inactive one is folded behind the button.
    await expect(overviewPanel.locator('.md-keyset-row')).toHaveCount(2)
    await overviewPanel.getByRole('button', { name: 'Show 1 inactive keyset' }).click()
    await expect(overviewPanel.locator('.md-keyset-row')).toHaveCount(3)
    // The fee in words (keyset row variant A, 2026-11-27): per coin in the keyset's own unit, "No input fee" for 0.
    await expect(overviewPanel.getByText('0.1 sat per coin')).toBeVisible()
    await expect(overviewPanel.getByText('No input fee')).toBeVisible()
    await expect(overviewPanel.getByText('0.25 cents per coin')).toBeVisible()
    await expect(overviewPanel.getByText('sat', { exact: true })).toHaveCount(2)
    await expect(overviewPanel.getByText('usd', { exact: true })).toHaveCount(1)
    await expect(page.locator('.md-keysets-at-nuts')).toHaveCount(0)

    // The side column is on Overview only since the 2026-11-19 redesign: no Keysets on the NUTs tab.
    await page.locator('.md-tab', { hasText: 'NUTs' }).click()
    await expect(page.locator('.md-keysets-at-overview')).toHaveCount(0)
  })

  // X5 (review 2026-12-19, owner): the explanation moved from a line under the heading into an ⓘ after it.
  test('the keyset explanation is an ⓘ after the heading, not a line under it', async ({ page }) => {
    await page.route('**/api/mint/probe**', route => route.fulfill({ json: probeWith(KS) }))
    await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
    const panel = page.locator('.md-keysets-at-overview')
    await expect(panel.locator('.md-panel-title', { hasText: 'Keysets' })).toBeVisible()
    await expect(panel.locator('.md-panel-hint')).toHaveCount(0)
    const tip = panel.locator('.md-panel-title [data-tooltip-trigger]')
    await expect(tip).toHaveCount(1)
    await tip.click()
    await expect(page.getByRole('tooltip')).toHaveText('Signing keys per unit. Active keys sign new tokens; tokens from old keys can still be spent.')
  })

  test('lists active / inactive state and copies the full id', async ({ page }) => {
    await page.route('**/api/mint/probe**', route => route.fulfill({ json: probeWith(KS) }))
    await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)

    const panel = page.locator('.md-keysets-at-overview')
    await expect(panel.getByText('00ad268c…4d1f5826')).toBeVisible()
    await panel.getByRole('button', { name: 'Show 1 inactive keyset' }).click()
    await expect(panel.getByText('Active', { exact: true })).toHaveCount(2)
    await expect(panel.getByText('Inactive', { exact: true })).toHaveCount(1)

    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await panel.locator('.md-keyset-row').first().getByRole('button', { name: 'Copy full keyset ID' }).click()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('00ad268c4d1f5826')
  })

  test('empty state unchanged when the probe returns no keysets', async ({ page }) => {
    await page.route('**/api/mint/probe**', route => route.fulfill({ json: probeWith(null, false) }))
    await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)

    const panel = page.locator('.md-keysets-at-overview')
    await expect(panel).toBeVisible()
    await expect(panel.getByText('Keyset data not available.')).toBeVisible()
    await expect(panel.getByText('Active', { exact: true })).toHaveCount(0)
  })
})

test.describe('Mint Detail — Keysets panel placement (mobile)', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  // Phones show the Overview side column under the main panel since the 2026-11-19 redesign (Keysets used to be on the NUTs tab).
  async function openNutsTab(page: import('@playwright/test').Page) {
    await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
    await expect(page.locator('.md-tabs')).toBeVisible()
  }

  test('renders on Overview below the main panel and NOT on the NUTs tab', async ({ page }) => {
    await page.route('**/api/mint/probe**', route => route.fulfill({ json: probeWith(KS) }))
    await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
    await expect(page.locator('.md-tabs')).toBeVisible()
    const panel = page.locator('.md-keysets-at-overview')
    const [left, ks] = await Promise.all([page.locator('.md-left').boundingBox(), panel.boundingBox()])
    expect(ks!.y).toBeGreaterThan(left!.y + left!.height - 1)
    await expect(panel).toBeVisible()
    await expect(panel.locator('.md-panel-title', { hasText: 'Keysets' })).toBeVisible()
    await expect(panel.locator('.md-keyset-row')).toHaveCount(2)
    await panel.getByRole('button', { name: 'Show 1 inactive keyset' }).click()
    await expect(panel.locator('.md-keyset-row')).toHaveCount(3)
    await page.locator('.md-tab', { hasText: 'NUTs' }).click()
    await expect(page.locator('.md-keysets-at-overview')).toHaveCount(0)
  })

  test('ⓘ after the heading + active/inactive badges + copy still work', async ({ page }) => {
    await page.route('**/api/mint/probe**', route => route.fulfill({ json: probeWith(KS) }))
    await openNutsTab(page)
    const panel = page.locator('.md-keysets-at-overview')
    await expect(panel.locator('.md-panel-title [data-tooltip-trigger]')).toHaveCount(1)
    await panel.getByRole('button', { name: 'Show 1 inactive keyset' }).click()
    await expect(panel.getByText('Active', { exact: true })).toHaveCount(2)
    await expect(panel.getByText('Inactive', { exact: true })).toHaveCount(1)
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await panel.locator('.md-keyset-row').first().getByRole('button', { name: 'Copy full keyset ID' }).click()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('00ad268c4d1f5826')
  })

  test('empty state unchanged when the probe returns no keysets', async ({ page }) => {
    await page.route('**/api/mint/probe**', route => route.fulfill({ json: probeWith(null, false) }))
    await openNutsTab(page)
    const panel = page.locator('.md-keysets-at-overview')
    await expect(panel).toBeVisible()
    await expect(panel.getByText('Keyset data not available.')).toBeVisible()
    await expect(panel.getByText('Active', { exact: true })).toHaveCount(0)
  })
})

test.describe('Mint Detail — Keysets order (active first)', () => {
  // The inactive ids sort BEFORE the active one, so only an explicit sort puts the active keyset first.
  const MIXED = [
    { id: '0050aaaa11112222', unit: 'sat', active: false, input_fee_ppk: 0 },
    { id: '00b4bbbb33334444', unit: 'sat', active: false, input_fee_ppk: 0 },
    { id: '006bcccc55556666', unit: 'sat', active: false, input_fee_ppk: 0 },
    { id: '01ba0000deadbeef', unit: 'sat', active: true, input_fee_ppk: 100 },
  ]
  const ORDER = ['01ba0000…deadbeef', '0050aaaa…11112222', '00b4bbbb…33334444', '006bcccc…55556666']

  test('both copies list the active keyset first, inactive ones keep their relative order', async ({ page }) => {
    await page.route('**/api/mint/probe**', route => route.fulfill({ json: probeWith(MIXED) }))
    await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
    // One copy since the 2026-11-19 redesign: the Overview side column at every width.
    for (const copy of ['.md-keysets-at-overview']) {
      const rows = page.locator(`${copy} .md-keyset-row`)
      // The fold state belongs to the page (one state for both copies): the first copy starts folded, the second one is already expanded.
      if (copy === '.md-keysets-at-overview') {
        await expect(rows).toHaveCount(1)
        await page.locator(copy).getByRole('button', { name: 'Show 3 inactive keysets' }).click()
      }
      await expect(rows).toHaveCount(4)
      const ids = (await rows.allTextContents()).map(t => /[0-9a-f]{8}…[0-9a-f]{8}/.exec(t)?.[0])
      expect(ids, copy).toEqual(ORDER)
      await expect(rows.first()).toContainText('Active')
      await expect(rows.nth(1)).toContainText('Inactive')
    }
  })
})

test.describe('Mint Detail — Keysets fold (inactive keysets)', () => {
  // Task Z2: only the active keysets show by default; the inactive ones sit behind a text button.
  const FOUR = [
    { id: '01ba0000deadbeef', unit: 'sat', active: true, input_fee_ppk: 100 },
    { id: '0050aaaa11112222', unit: 'sat', active: false, input_fee_ppk: 0 },
    { id: '00b4bbbb33334444', unit: 'sat', active: false, input_fee_ppk: 0 },
    { id: '006bcccc55556666', unit: 'sat', active: false, input_fee_ppk: 0 },
  ]
  const ONE = [FOUR[0]!]
  const NONE_ACTIVE = FOUR.slice(1)

  for (const [label, viewport, copy] of [
    ['desktop', { width: 1440, height: 900 }, '.md-keysets-at-overview'],
    ['phone', { width: 390, height: 844 }, '.md-keysets-at-overview'],
  ] as const) {
    test.describe(label, () => {
      test.use({ viewport })

      async function open(page: import('@playwright/test').Page, keysets: unknown) {
        await page.route('**/api/mint/probe**', route => route.fulfill({ json: probeWith(keysets) }))
        await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
        await expect(page.locator('.md-tabs')).toBeVisible()
        const panel = page.locator(copy)
        await expect(panel.locator('.md-panel-title', { hasText: 'Keysets' })).toBeVisible()
        return panel
      }

      test('4 keysets, 1 active: one row by default, the button expands to all four and back', async ({ page }) => {
        const panel = await open(page, FOUR)
        const rows = panel.locator('.md-keyset-row')
        await expect(rows).toHaveCount(1)
        await expect(rows.first()).toContainText('Active')
        const toggle = panel.getByRole('button', { name: /inactive keysets?$|Show fewer/ })
        await expect(toggle).toHaveText('Show 3 inactive keysets')
        await expect(toggle).toHaveAttribute('aria-expanded', 'false')
        await toggle.click()
        await expect(rows).toHaveCount(4)
        await expect(toggle).toHaveText('Show fewer')
        await expect(toggle).toHaveAttribute('aria-expanded', 'true')
        await toggle.click()
        await expect(rows).toHaveCount(1)
        await expect(toggle).toHaveText('Show 3 inactive keysets')
      })

      test('1 keyset: shown, no button', async ({ page }) => {
        const panel = await open(page, ONE)
        await expect(panel.locator('.md-keyset-row')).toHaveCount(1)
        await expect(panel.locator('.md-keysets-toggle')).toHaveCount(0)
      })

      test('no active keyset: all rows shown, no button', async ({ page }) => {
        const panel = await open(page, NONE_ACTIVE)
        await expect(panel.locator('.md-keyset-row')).toHaveCount(3)
        await expect(panel.locator('.md-keysets-toggle')).toHaveCount(0)
      })
    })
  }

  test.describe('phone touch target and text size', () => {
    test.use({ viewport: { width: 390, height: 844 } })
    test('the button is at least 44 px tall with text of 12 px or more', async ({ page }) => {
      await page.route('**/api/mint/probe**', route => route.fulfill({ json: probeWith(FOUR) }))
      await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
      const toggle = page.locator('.md-keysets-at-overview .md-keysets-toggle')
      await expect(toggle).toBeVisible()
      const box = (await toggle.boundingBox())!
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(await toggle.evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(12)
    })
  })

})

test.describe('Mint Detail — Keyset final expiry', () => {
  const DAY_S = 86_400
  const nowS = () => Math.floor(Date.now() / 1000)

  test('shown only when the mint sets it; amber under 30 days and once past', async ({ page }) => {
    const ks = [
      { id: '00aa000000000001', unit: 'sat', active: true, input_fee_ppk: 0, final_expiry: nowS() + 10 * DAY_S },
      { id: '00aa000000000002', unit: 'sat', active: true, input_fee_ppk: 0, final_expiry: nowS() + 180 * DAY_S },
      { id: '00aa000000000003', unit: 'usd', active: true, input_fee_ppk: 0 },
      { id: '00aa000000000004', unit: 'sat', active: true, input_fee_ppk: 0, final_expiry: null },
      { id: '00aa000000000005', unit: 'sat', active: false, input_fee_ppk: 0, final_expiry: nowS() - 3 * DAY_S },
    ]
    await page.route('**/api/mint/probe**', route => route.fulfill({ json: probeWith(ks) }))
    await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
    const panel = page.locator('.md-keysets-at-overview')
    await panel.getByRole('button', { name: 'Show 1 inactive keyset' }).click()
    const rows = panel.locator('.md-keyset-row')
    await expect(rows).toHaveCount(5)

    const soon = rows.nth(0).getByTestId('keyset-expiry')
    await expect(soon).toHaveText(/^expires \d{1,2} [A-Z][a-z]{2} \d{4}$/) // lower case in the keyset row (2026-11-27)
    await expect(soon).toHaveClass(/md-keyset-expiry--soon/)
    await expect(soon).toHaveAttribute('title', /\(your time\) · .* UTC$/)
    // the amber token (--amber: #d3a446), not the muted date colour
    await expect(soon).toHaveCSS('color', 'rgb(211, 164, 70)')

    const later = rows.nth(1).getByTestId('keyset-expiry')
    await expect(later).toHaveText(/^expires /)
    await expect(later).not.toHaveClass(/md-keyset-expiry--soon/)
    const muted = await rows.nth(1).locator('.md-chg-date').first().evaluate(e => getComputedStyle(e).color)
    expect(await later.evaluate(e => getComputedStyle(e).color)).toBe(muted)

    await expect(rows.nth(2).getByTestId('keyset-expiry')).toHaveCount(0)
    await expect(rows.nth(3).getByTestId('keyset-expiry')).toHaveCount(0)

    const past = rows.nth(4).getByTestId('keyset-expiry')
    await expect(past).toHaveText(/^expired /)
    await expect(past).toHaveClass(/md-keyset-expiry--soon/)
    await expect(past).toHaveCSS('color', 'rgb(211, 164, 70)')
  })

  test('a mint without any expiry renders no expiry line and no dates line', async ({ page }) => {
    await page.route('**/api/mint/probe**', route => route.fulfill({ json: probeWith(KS) }))
    await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
    const panel = page.locator('.md-keysets-at-overview')
    await expect(panel.locator('.md-keyset-row')).toHaveCount(2)
    await expect(panel.getByTestId('keyset-expiry')).toHaveCount(0)
  })
})
