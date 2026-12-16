import { test, expect } from '@playwright/test'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS } from './fixtures/mocks'
import { resize } from './fixtures/settle'

type Page = import('@playwright/test').Page

// The "Nutzap-related features" Overview panel is gone, and since 2026-11-28 so is the muted nutzap sentence on the NUTs tab
// (owner: the "What works with this mint" row says it). What is left: the NUT rows that follow `supported:false` / presence-only
// / absent entries.

const ALPHA = 'https://alpha.mint.example'
const SENTENCE = "NUT-07, NUT-10, NUT-11 and NUT-12 are the ones nutzaps (NIP-61) rely on · from the mint's /v1/info, checked 5 min ago."
const note = (page: Page) => page.locator('.md-nut-nutzap-note')

async function open(page: Page, nuts: Record<string, unknown>, size: [number, number] = [1440, 900], tab: 'nuts' | 'overview' = 'nuts', knownOver: Record<string, unknown> = {}, infoExtra: Record<string, unknown> = {}) {
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/mints/outages**', r => r.fulfill({ json: { sinceLastOutageMs: null, avgRecoveryMs: null, outageCount: 0, outages: [] } }))
  const fetchedAt = new Date(Date.now() - 5 * 60_000).toISOString()
  const rows = MOCK_KNOWN_MINTS.map((m, i) => (i === 0 ? { ...m, lastCheckedAt: fetchedAt, nutsLimits: nuts, ...knownOver } : m))
  await page.route('**/api/mints/known', r => r.fulfill({ json: rows }))
  await page.route('**/api/mint/probe**', r => r.fulfill({ json: {
    url: ALPHA, online: true, latencyMs: 40,
    info: { name: 'Alpha Mint', version: 'Nutshell/0.16.0', nuts, ...infoExtra },
    keysets: null, checkedAt: fetchedAt,
  } }))
  await resize(page, size[0], size[1])
  await page.goto(`/mint/${encodeURIComponent(ALPHA)}`)
  if (tab === 'nuts') await page.locator('.md-tab', { hasText: /^NUTs/ }).click()
}

test('the Overview has no Nutzap-related features panel', async ({ page }) => {
  await open(page, { '4': {}, '5': {}, '7': {}, '11': {} }, [1440, 900], 'overview')
  await expect(page.getByText('Mint info', { exact: true })).toBeVisible()
  await expect(page.getByTestId('mint-nutzap')).toHaveCount(0)
  await expect(page.getByText('Nutzap-related features')).toHaveCount(0)
  await expect(note(page)).toHaveCount(0)
})

test('the NUTs tab has no nutzap sentence and no NUT-09 hint (owner, 2026-11-28); "What works" still names them', async ({ page }) => {
  await open(page, { '4': {}, '5': {}, '7': {}, '9': {}, '10': {}, '11': {}, '12': {} })
  await expect(page.locator('#md-nuts-title')).toHaveText('Supported NUTs')
  await expect(page.locator('.nut-summary-line')).toHaveText('7 of the 14 NUTs we track')
  await expect(note(page)).toHaveCount(0)
  await expect(page.getByText(SENTENCE)).toHaveCount(0)
  await expect(page.getByText('NUT-09 lets a wallet restore')).toHaveCount(0)
  await expect(page.locator('.md-nuts-works')).toContainText('Yes, NUT-07, 10, 11 and 12 are supported')
  await expect(page.locator('.md-nuts-works')).toContainText('Yes, NUT-09')
})

test('the four shapes of a NUT entry: supported:false is not supported in the NUT card grid and the modal', async ({ page }) => {
  // 7: supported:false, 10: supported:true, 11: presence-only object with settings, 12: absent, 14: null (declared as nothing)
  await open(page, { '4': {}, '5': {}, '7': { supported: false }, '10': { supported: true }, '11': { disabled: false, methods: [] }, '14': null })
  // Rows of the grouped list since the 2026-11-19 redesign: tag, name, state word.
  await page.locator('.nut-describe summary').click() // NU1 (2026-12-16): the rows live behind "What each NUT does"
  const cardOf = (nut: number) => page.locator('.nut-card', { has: page.locator('.nut-tag', { hasText: new RegExp(`^NUT-${String(nut).padStart(2, '0')}$`) }) })
  await expect(cardOf(7)).toHaveClass(/unsupported/)
  await expect(cardOf(7).locator('.nut-row-state')).toHaveText('Not supported')
  await expect(cardOf(10)).toHaveClass(/\bsupported\b/)
  await expect(cardOf(10).locator('.nut-row-state')).toHaveText('Supported')
  await expect(cardOf(11)).toHaveClass(/\bsupported\b/)
  await expect(cardOf(12)).toHaveClass(/unsupported/)
  await expect(cardOf(14)).toHaveClass(/unsupported/)
  await expect(cardOf(14).locator('.nut-row-state')).toHaveText('Not supported')
  // The summary line counts the same cards: 4, 5, 10, 11.
  await expect(page.locator('.nut-summary-line strong')).toHaveText('4')
  // The modal agrees with the card.
  await cardOf(7).click()
  await expect(page.locator('.nm-status')).toHaveText('– Not supported')
})

test('a mint without a stored score: the fallback score and the NUT row count `supported:false` and null as not supported', async ({ page }) => {
  // Same mint twice: A declares NUT-04/05/10; B declares the same plus NUT-07 `supported:false` and NUT-14 null. The backend rule
  // (utils/nutSupport.ts, methodology 4) counts 3 NUTs for both; counting keys would make B 5 NUTs and raise its NUT points.
  const noStored = { reliabilityScore: null }
  const read = async () => {
    const panel = page.locator('.md-reliability-panel')
    await expect(panel.page().getByTestId('md-summary-score').locator('.md-sc-value')).toBeVisible()
    // Without a stored score the page shows "—" until the 24 h history has arrived and only then the computed score (Task F3):
    // wait for the number, then read it.
    await expect(panel.page().getByTestId('md-summary-score').locator('.md-sc-value')).toHaveText(/^\d+$/)
    return {
      score: (await panel.page().getByTestId('md-summary-score').locator('.md-sc-value').innerText()).trim(),
      nutRow: (await panel.locator('.rb-row', { hasText: 'NUT Support' }).innerText()).replace(/\s+/g, ' '),
    }
  }
  await open(page, { '4': {}, '5': {}, '10': { supported: true } }, [1440, 900], 'overview', noStored)
  const a = await read()
  expect(a.nutRow).toContain('3 / 14 NUTs')

  const b = await page.context().newPage()
  await open(b, { '4': {}, '5': {}, '10': { supported: true }, '7': { supported: false }, '14': null }, [1440, 900], 'overview', noStored)
  const panel = b.locator('.md-reliability-panel')
  await expect(panel.page().getByTestId('md-summary-score').locator('.md-sc-value')).toBeVisible()
  await expect(panel.page().getByTestId('md-summary-score').locator('.md-sc-value')).toHaveText(a.score)
  expect((await panel.locator('.rb-row', { hasText: 'NUT Support' }).innerText()).replace(/\s+/g, ' ')).toContain('3 / 14 NUTs')
})

// 2026-12-13 (owner, cashu.info's "Authentication" and "Wallet features"): four more rows in the same list and form, no sub-heading.
const works = (page: Page) => page.locator('.md-nuts-works')
const row = (page: Page, label: string) => works(page).locator('.md-info-row', { has: page.locator('dt', { hasText: label }) })

test('"What works" adds login, safe retry, batch minting and coins per request, as one list in the same form', async ({ page }) => {
  await open(page, { '4': {}, '5': {}, '19': { ttl: 60, cached_endpoints: [] }, '29': { max_batch_size: 100, methods: ['bolt11'] } }, [1440, 900], 'nuts', { maxArrayLength: 1000 })
  await expect(row(page, 'Use without an account').locator('dd')).toHaveText('Yes, no login required')
  await expect(row(page, 'Safe retry after a dropped connection').locator('dd')).toHaveText('Yes, NUT-19')
  await expect(row(page, 'Mint several payments at once').locator('dd')).toHaveText('Yes, up to 100, NUT-29')
  // The live /v1/info of the mock has no max_array_length: the live answer wins over the stored 1000.
  await expect(row(page, 'Coins per request').locator('dd')).toHaveText('not declared')
  await expect(works(page).locator('dt')).toHaveCount(8)
  await expect(works(page)).not.toContainText('Wallet features')
  await expect(works(page).locator('h3, h4')).toHaveCount(0)
})

test('"What works": a mint that needs a login says so in amber; undeclared features read No', async ({ page }) => {
  await open(page, { '4': {}, '5': {}, '21': { openid_discovery: 'https://id.example/.well-known/openid-configuration' }, '22': { bat_max_mint: 50 } })
  const login = row(page, 'Use without an account').locator('dd')
  await expect(login).toHaveText('No, login required (NUT-21, NUT-22)')
  await expect(login).toHaveClass(/md-works-warn/)
  await expect(row(page, 'Safe retry after a dropped connection').locator('dd')).toHaveText('No')
  await expect(row(page, 'Mint several payments at once').locator('dd')).toHaveText('No')
})

test('"What works": coins per request from the live /v1/info max_array_length; an unusable value is never shown', async ({ page }) => {
  await open(page, { '4': {}, '5': {} }, [1440, 900], 'nuts', {}, { max_array_length: 1000 })
  await expect(row(page, 'Coins per request').locator('dd')).toHaveText('Up to 1,000')
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await open(page, { '4': {}, '5': {} }, [1440, 900], 'nuts', {}, { max_array_length: '1000<b>' })
  await expect(row(page, 'Coins per request').locator('dd')).toHaveText('not declared')
})
