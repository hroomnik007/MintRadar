import { expect, type Page } from '@playwright/test'
import { nip19 } from 'nostr-tools'
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { installApiMocks, mockRelays, MOCK_KNOWN_MINTS, MOCK_MINTS, probePayload, makeCashuTokenV4 } from './mocks'
import { auditCzResponse, czSwapList, NOT_COVERED } from './auditCz'
import { openWatchlist, URLS } from './watchlistNotify'
import { frames, layoutReady, networkQuiet, trackRequests } from './settle'

// Pages and states that carry tooltips, used by e2e/tooltips-contract.spec.ts (and by the one-off
// extraction that produced e2e/fixtures/tooltip-texts.json). Every state is rebuilt from the repo's own
// mocks plus a few mint variants: a normal mint with reviews and a review surge, a test mint, a new mint
// (score capped), a mint whose operator wrote a review, an offline mint with an HTTP error, and a mint
// that shares its operator key with another one.

const D = 86_400_000
const daysAgo = (d: number) => new Date(Date.now() - d * D).toISOString()

export const [ALPHA, BRAVO, CHARLIE] = MOCK_MINTS.map(m => m.url) as [string, string, string]
export const TEST_MINT = 'https://testnut.cashu.space'
export const NEW_MINT = 'https://newbie.mint.example'
export const OPERATOR_MINT = 'https://operator.mint.example'
export const TWIN_MINT = 'https://twin.mint.example'

const opSk = generateSecretKey()
const OPERATOR_PK = getPublicKey(opSk)
const OPERATOR_NPUB = nip19.npubEncode(OPERATOR_PK)
const reviewerPk = getPublicKey(generateSecretKey())
const SAME_OP_PK = '02' + 'cd'.repeat(32)

const base = MOCK_KNOWN_MINTS[0]!
const mk = (over: Record<string, unknown>) => ({ ...base, ...over })

export const KNOWN_VARIANTS = [
  ...MOCK_KNOWN_MINTS.map(m => (
    m.url === ALPHA ? { ...m, reviewSurge: true, pubkey: SAME_OP_PK, ipAddress: '203.0.113.7', netAsn: 64500, netOrg: 'AS64500 - Example Hosting, Inc', netCountry: 'DE', hasOnion: true }
      : m.url === CHARLIE ? { ...m, lastError: 'HTTP 502' }
        : m
  )),
  mk({ url: TWIN_MINT, name: 'Twin Mint', pubkey: SAME_OP_PK, reliabilityScore: 88, discoveredAt: daysAgo(250) }),
  mk({ url: TEST_MINT, name: 'Test Nut', reliabilityScore: 70, reviewCount: 0, reviewAvgRating: null, reviewWeightedRating: null, discoveredAt: daysAgo(500) }),
  mk({
    url: NEW_MINT, name: 'Newbie Mint', nutCount: 3, nutsLimits: { '4': { methods: [] }, '5': { methods: [] }, '7': { methods: [] } },
    reliabilityScore: 75, discoveredAt: daysAgo(3), reviewCount: 0, reviewAvgRating: null, reviewWeightedRating: null, auditCzTotal: 4, auditCzBlamed: 0,
  }),
  mk({
    url: OPERATOR_MINT, name: 'Operator Mint', reliabilityScore: 84, reviewCount: 3, reviewAvgRating: 4, reviewWeightedRating: 3.8, discoveredAt: daysAgo(150),
    nostrAnnouncePubkey: OPERATOR_PK, nostrAnnounceD: 'op-d-tag',
  }),
]

const review = (i: number, rating: number | null, pubkey = reviewerPk, content = `Review ${i}: works well for small amounts.`) => ({
  id: String(i).padStart(2, '0').repeat(32), pubkey, content, rating, createdAt: Math.floor(Date.now() / 1000) - i * 3600, source: 'nostr',
})
const reviewsFor = (url: string) => {
  if (url === ALPHA) return [review(1, 5), review(2, 4, reviewerPk, 'Solid.'), review(3, 2, reviewerPk, 'Had a failed melt once.')]
  if (url === OPERATOR_MINT) return [review(5, 5, OPERATOR_PK, 'We run this mint.'), review(6, 4)]
  return []
}

/** Keysets of a mint with an input fee (Task B2): one inactive keyset with another fee, one active with 150 ppk. */
export const FEE_KEYSETS = [
  { id: '00ad268c4d1f5826', unit: 'sat', active: true, input_fee_ppk: 150 },
  { id: '00c074b96c7e2b0e', unit: 'sat', active: false, input_fee_ppk: 0 },
]

/** Mocks for every page below (call before goto). `keysets` replaces the probe's keysets (default: one active keyset without a fee). */
export async function installTooltipMocks(page: Page, opts: { keysets?: unknown } = {}): Promise<void> {
  trackRequests(page)
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/mints/known', r => r.fulfill({ json: KNOWN_VARIANTS }))
  await page.route('**/api/mints/audit-cz**', r => {
    const url = new URL(r.request().url()).searchParams.get('url') ?? ''
    if (url === ALPHA || url === OPERATOR_MINT) {
      return r.fulfill({ json: auditCzResponse({ swaps: czSwapList([{ kind: 'a' }, { kind: 'b', status: 'failed', error: 'melt quote failed' }, { kind: 'c' }, { kind: 'd' }]), stats7d: { total: 126, success: 107 } }) })
    }
    return r.fulfill({ json: NOT_COVERED })
  })
  await page.route('**/api/mints/outages**', r => r.fulfill({ json: { sinceLastOutageMs: 3 * D, avgRecoveryMs: 600_000, outageCount: 2, outages: [{ startedAt: daysAgo(3), durationMs: 600_000, error: 'timeout' }] } }))
  await page.route('**/api/mints/nostr-reviews**', r => r.fulfill({ json: reviewsFor(new URL(r.request().url()).searchParams.get('url') ?? '') }))
  await page.route('**/api/notifications/**', r => r.fulfill({ json: { success: true } }))
  await page.route('**/api/nip05/verify**', r => r.fulfill({ json: { verified: false } }))
  await page.route('**/api/mint/icon**', r => r.fulfill({ status: 204 }))
  await page.route('**/api/mint/probe**', r => {
    const target = new URL(r.request().url()).searchParams.get('url') ?? ''
    const p = probePayload(target)
    const info = {
      ...p.info,
      name: KNOWN_VARIANTS.find(m => m.url === target)?.name ?? p.info.name,
      ...(target === NEW_MINT ? { nuts: { '4': { methods: [] }, '5': { methods: [] }, '7': { methods: [] } } } : {}),
      ...(target === OPERATOR_MINT ? { contact: [{ method: 'nostr', info: OPERATOR_NPUB }, { method: 'email', info: 'op@example.com' }] } : {}),
    }
    r.fulfill({ json: { ...p, info, ...(opts.keysets !== undefined ? { keysets: opts.keysets } : {}) } })
  })
}

export const mintPath = (url: string, hash = '') => `/mint/${encodeURIComponent(url)}${hash}`

export interface TooltipState {
  id: string
  /** Sets the page up and brings it into the state. Resolves false when the state does not exist at this viewport. */
  run: (page: Page) => Promise<boolean>
}

const settle = async (page: Page) => {
  await page.waitForLoadState('domcontentloaded')
  await networkQuiet(page)
  await layoutReady(page)
}
/**
 * A Mint Detail "#tab" link scrolls the tab row into view once the tab has loaded and the page stopped growing
 * (MintDetail.tsx scrollTabsWhenSettled, 250 ms quiet). Wait for that scroll before measuring, or it moves the page under
 * the checks (since 2026-11-27 the page settles sooner: the live review read waits for the Reviews tab). The condition is
 * the app's own: the tabs are under the navbar and in the upper three quarters of the screen.
 */
const tabsInPlace = async (page: Page, tab: string) => {
  if (tab === 'overview') return // "#overview" is the page as it opens: no scroll
  await expect.poll(() => page.evaluate(() => {
    const t = document.querySelector('.mint-detail .md-tabs')
    if (!t) return false
    const nav = document.querySelector('.navbar')?.getBoundingClientRect().height ?? 57
    const top = t.getBoundingClientRect().top
    return top >= nav - 1 && top <= innerHeight * 0.75
  }), { message: 'the #tab link has scrolled the tabs into view', timeout: 6000 }).toBe(true)
  await layoutReady(page)
}
const page_ = (id: string, path: string, wait?: (p: Page) => Promise<void>): TooltipState => ({
  id,
  run: async page => {
    await installTooltipMocks(page)
    await page.goto(path)
    if (wait) await wait(page)
    await settle(page)
    return true
  },
})
const mint = (id: string, url: string, tab: string, extra?: (p: Page) => Promise<void>): TooltipState => ({
  id: `mint-${id}-${tab}`,
  run: async page => {
    await installTooltipMocks(page)
    await page.goto(mintPath(url, `#${tab}`))
    await expect(page.locator('.md-tabs')).toBeVisible()
    await settle(page)
    await tabsInPlace(page, tab)
    if (extra) await extra(page)
    return true
  },
})

const feeMint = (tab: string): TooltipState => ({
  id: `mint-fee-${tab}`,
  run: async page => {
    await installTooltipMocks(page, { keysets: FEE_KEYSETS })
    await page.goto(mintPath(ALPHA, `#${tab}`))
    await expect(page.locator('.md-tabs')).toBeVisible()
    await settle(page)
    await tabsInPlace(page, tab)
    return true
  },
})

const clickIfPresent = async (page: Page, sel: string): Promise<boolean> => {
  const el = page.locator(sel).first()
  if (!(await el.isVisible().catch(() => false))) return false
  await el.click()
  await frames(page)
  return true
}

export const TOOLTIP_STATES: TooltipState[] = [
  page_('home', '/?status=all', p => expect(p.locator('.mint-card').first()).toBeVisible()),
  {
    id: 'home-filters',
    run: async page => {
      await installTooltipMocks(page)
      await page.goto('/?status=all')
      await expect(page.locator('.mint-card').first()).toBeVisible()
      await page.locator('.filter-btn').click()
      await expect(page.locator('.filter-panel')).toBeVisible()
      await settle(page)
      return true
    },
  },
  {
    id: 'home-filters-hidetest',
    run: async page => {
      await installTooltipMocks(page)
      await page.goto('/?status=all&testmints=hide')
      await expect(page.locator('.mint-card').first()).toBeVisible()
      // Filters v3 (2026-12-16): no tags in the panel; the "Test mints" checkbox carries the panel's one ⓘ.
      await page.locator('.filter-btn').click()
      await expect(page.locator('.filter-test-check input')).toBeChecked()
      await settle(page)
      return true
    },
  },
  {
    id: 'watchlist-3-notify',
    run: async page => {
      const size = page.viewportSize() ?? { width: 1440, height: 900 }
      await page.route('**/api/notifications/**', r => r.fulfill({ json: { success: true } }))
      await openWatchlist(page, {
        urls: URLS.slice(0, 3), size,
        seed: [{ url: URLS[0]!, down: true, up: true, confirmed: true }],
      })
      await page.reload()
      await expect(page.locator('.wl-grid .mint-card')).toHaveCount(3)
      await page.locator('.wl-grid .card-bell').first().click() // the alert options, whose note is an ⓘ after the pills
      await expect(page.locator('.wl-grid .notify-more-info').first()).toBeVisible()
      await settle(page)
      return true
    },
  },
  page_('stats', '/stats', p => expect(p.locator('.nhi-readout')).toBeVisible()),
  {
    id: 'stats-software-modal',
    run: async page => {
      await installTooltipMocks(page)
      await page.goto('/stats')
      await expect(page.locator('.sw-row').first()).toBeVisible()
      await page.locator('.sw-row').first().click()
      await expect(page.locator('.nut-modal')).toBeVisible()
      await settle(page)
      return true
    },
  },
  // One tool is open at a time (2026-12-26); each inspector's title ⓘ is its only trigger.
  page_('tools-token', '/tools#token', async p => { await expect(p.getByRole('button', { name: 'Where the token goes' })).toBeVisible() }),
  page_('tools-stuck-payment', '/tools#stuck-payment', async p => { await expect(p.getByRole('button', { name: 'Where the quote ID goes' })).toBeVisible() }),
  page_('tools-payment-request', '/tools#payment-request', async p => { await expect(p.getByRole('button', { name: 'Where the payment request goes' })).toBeVisible() }),
  {
    id: 'tools-token-test-mint',
    run: async page => {
      await installTooltipMocks(page)
      // Inspect moves the page to the result (2026-11-28); without motion the move is instant, so a tap never lands mid-scroll.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/tools#token')
      await page.locator('.token-input').fill(makeCashuTokenV4(TEST_MINT, [8, 4, 2, 1]))
      const inspect = page.getByRole('button', { name: /Inspect token|Inspecting|Verifying with mint/ })
      await inspect.click()
      // The result (and the tooltips in it) only exists once the inspection answered and the verification step ended.
      await expect(page.locator('.token-details')).toBeVisible()
      await expect(inspect).toHaveText('Inspect token')
      await expect(inspect).toBeEnabled()
      // The click left the mouse where Inspect was; the page then moved to the result (2026-11-28), so an ⓘ could now sit
      // under that resting mouse and open on hover during a touch run. Park the mouse in the page corner.
      await page.mouse.move(0, 0)
      await settle(page)
      return true
    },
  },
  page_('wallets', '/wallets'),
  page_('learn', '/learn'),
  page_('learn-module', '/learn/cashu-basics'),
  page_('about', '/about'),
  page_('methodology', '/methodology'),
  page_('for-wallets', '/for-wallets'),
  mint('alpha', ALPHA, 'overview'),
  mint('alpha', ALPHA, 'history'),
  mint('alpha', ALPHA, 'nuts'),
  mint('alpha', ALPHA, 'audit'),
  // A mint with an input fee: the Fees and limits card (NUTs tab) and the "150 ppk" chip of the Keysets panel.
  feeMint('nuts'),
  {
    // The Audit tab of a mint cashu.info does not cover: the "No audit data" panel.
    id: 'mint-alpha-audit-nodata',
    run: async page => {
      await installTooltipMocks(page)
      await page.route('**/api/mints/audit-cz**', r => r.fulfill({ json: NOT_COVERED }))
      await page.goto(mintPath(ALPHA, '#audit'))
      await expect(page.locator('.md-tabs')).toBeVisible()
      await settle(page)
      await tabsInPlace(page, 'audit')
      return true
    },
  },
  mint('alpha', ALPHA, 'reviews'),
  {
    id: 'mint-alpha-score-dialog',
    run: async page => {
      await installTooltipMocks(page)
      // From the History tab: Overview's side column has the same five rows (same names) behind the dialog's overlay, which
      // the contract would pick as "the other tooltip" and click through the backdrop. "How it is made" is in the strip on
      // every tab (2026-11-19 redesign).
      await page.goto(mintPath(ALPHA, '#history'))
      await expect(page.locator('.md-tabs')).toBeVisible()
      await settle(page)
      if (!(await clickIfPresent(page, '.md-sc-score-link'))) return false
      if (!(await page.locator('[role=dialog]').isVisible().catch(() => false))) return false
      return true
    },
  },
  mint('offline', CHARLIE, 'overview'),
  mint('test', TEST_MINT, 'overview'),
  mint('test', TEST_MINT, 'audit'),
  mint('new', NEW_MINT, 'overview'),
  mint('new', NEW_MINT, 'nuts'),
  mint('operator', OPERATOR_MINT, 'overview'),
  mint('operator', OPERATOR_MINT, 'reviews'),
  {
    id: 'compare-modal',
    run: async page => {
      await installTooltipMocks(page)
      await page.goto('/?status=all')
      await expect(page.locator('.mint-card').first()).toBeVisible()
      await page.locator('.mint-card', { hasText: 'Alpha Mint' }).locator('button.card-compare-btn').click()
      await page.locator('.md-picker-item', { hasText: 'Bravo Mint' }).click()
      await page.locator('.md-picker-confirm').click()
      await expect(page.getByText(/^Compare [2-4] mints$/)).toBeVisible()
      await settle(page)
      return true
    },
  },
  {
    id: 'submit-modal',
    run: async page => {
      await installTooltipMocks(page)
      await page.goto('/')
      await expect(page.locator('.mint-card').first()).toBeVisible()
      if (!(await clickIfPresent(page, '.submit-btn'))) return false
      await expect(page.locator('.submit-modal')).toBeVisible()
      return true
    },
  },
  {
    id: 'login-modal',
    run: async page => {
      await installTooltipMocks(page)
      await page.goto('/')
      await expect(page.locator('.mint-card').first()).toBeVisible()
      if (!(await clickIfPresent(page, '.navbar-login-btn'))) return false
      if (!(await page.locator('[role=dialog]').isVisible().catch(() => false))) return false
      return true
    },
  },
]

/** The four viewports of the contract plus the desktop one (1440x900). */
export const VIEWPORTS = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
] as const
