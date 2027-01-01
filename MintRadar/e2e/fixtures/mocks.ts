import type { Page } from '@playwright/test'
import { nip19 } from 'nostr-tools'
import {
  Amount, getEncodedToken, createNewMintKeys, blindMessage, createBlindSignature, createDLEQProof,
  unblindSignature, pointFromHex,
} from '@cashu/cashu-ts'

// ── Mock mint data ─────────────────────────────────────────────
// Deterministic fixtures used by every E2E test so flows never depend on the
// real backend, the live database, or Nostr relays. Shapes mirror the API
// contracts the frontend consumes (see src/hooks/useKnownMints.ts and the
// /api/* endpoints documented in docs/claude/backend-api-and-data.md).

export interface MockMint {
  url: string
  name: string
  online: boolean
  latencyMs: number | null
  reliabilityScore: number | null
  version: string | null
  nutCount: number
  uptimePct24h: number | null
  /** Same computation as uptimePct24h, over a 7-day window — feeds the Stats
   *  "Most Reliable" panel. Defaults to uptimePct24h when omitted. */
  uptimePct7d?: number | null
  /** 30-day uptime (methodology 7): the recommendation gate needs 95. Defaults to 100 (no long outage) when omitted. */
  uptimePct30d?: number | null
  uptimePct30dExact?: number | null
  /** Uptime per UTC day, 30 days, oldest first (cards, Mint Detail). Defaults to 30 days at uptimePct30d (or 100). */
  uptimeDaily30?: Array<number | null> | null
  uptimeHourly24?: Array<number | null> | null
  uptimePct24hExact?: number | null
  discoveredAt: string
  /** Units this mint issues, as persisted by prober.ts's parseMintMethods(). */
  units: string[] | null
  /** NIP-87 review rollup (backend 6h reviews sync). */
  reviewCount?: number | null
  reviewAvgRating?: number | null
  /** "Recent review surge" sybil flag (backend/src/reviewSurge.ts). */
  reviewSurge?: boolean
  /** Author pubkey (64-char hex) + `d` tag of the mint's own kind:38172 NIP-87
   *  announcement — when both are set, the frontend can build a naddr share
   *  link. Omitted/undefined mirrors a mint with no announcement on record. */
  nostrAnnouncePubkey?: string | null
  nostrAnnounceD?: string | null
}

// Mirror of backend/src/weightedRating.ts for the Rating-sort fixture payload.
const RATING_SORT_M = 8
function mockGlobalMeanRating(mints: MockMint[]): number | null {
  const rated = mints.filter(m => (m.reviewCount ?? 0) >= 1 && m.reviewAvgRating != null)
  if (rated.length === 0) return null
  return rated.reduce((s, m) => s + (m.reviewAvgRating as number), 0) / rated.length
}
function mockWeightedRating(m: MockMint, globalMean: number | null): number | null {
  if (m.reviewAvgRating == null || globalMean == null) return null
  const v = Math.max(0, m.reviewCount ?? 0)
  return (v / (v + RATING_SORT_M)) * m.reviewAvgRating + (RATING_SORT_M / (v + RATING_SORT_M)) * globalMean
}

const now = Date.now()
const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString()

// Ordering matters for the sort assertions:
//   name asc   → Alpha, Bravo, Charlie, Delta
//   latency ↑  → Alpha(50), Delta(120), Bravo(300), Charlie(offline)
//   reliability  ↓   → Alpha(92), Delta(78), Bravo(55), Charlie(0)
export const MOCK_MINTS: MockMint[] = [
  { url: 'https://alpha.mint.example',   name: 'Alpha Mint',   online: true,  latencyMs: 50,   reliabilityScore: 92, version: 'Nutshell/0.16.0', nutCount: 12, uptimePct24h: 99, discoveredAt: daysAgo(400), units: ['sat'], reviewCount: 12, reviewAvgRating: 4.2 },
  { url: 'https://bravo.mint.example',   name: 'Bravo Mint',   online: true,  latencyMs: 300,  reliabilityScore: 55, version: 'Nutshell/0.15.0', nutCount: 8,  uptimePct24h: 80, discoveredAt: daysAgo(10),  units: ['sat', 'usd'], reviewCount: 0, reviewAvgRating: null },
  { url: 'https://charlie.mint.example', name: 'Charlie Mint', online: false, latencyMs: null, reliabilityScore: null, version: null,            nutCount: 0,  uptimePct24h: 12, discoveredAt: daysAgo(120), units: null, reviewCount: 4, reviewAvgRating: 3 },
  { url: 'https://delta.mint.example',   name: 'Delta Mint',   online: true,  latencyMs: 120,  reliabilityScore: 78, version: 'Nutshell/0.20.0', nutCount: 14, uptimePct24h: 95, discoveredAt: daysAgo(200), units: ['sat'], reviewCount: 3, reviewAvgRating: 4.8 },
]

const NUT_POOL = ['4', '5', '7', '8', '9', '10', '11', '12', '13', '14', '15', '17', '19', '20']

function buildNuts(count: number): Record<string, unknown> {
  const nuts: Record<string, unknown> = {}
  for (let i = 0; i < count && i < NUT_POOL.length; i++) {
    nuts[NUT_POOL[i]!] = { methods: [] }
  }
  return nuts
}

// NUT-04/NUT-05 method entries, one per unit — the shape prober.ts persists into
// mint_methods/melt_methods and the Best Mint Wizard reads per-unit limits from.
function buildMethods(units: string[] | null, min: number, max: number) {
  if (!units) return null
  return units.map(unit => ({ method: 'bolt11', unit, min_amount: min, max_amount: max }))
}

const MOCK_GLOBAL_MEAN_RATING = mockGlobalMeanRating(MOCK_MINTS)

// Latest { major, minor } per software family in the fixtures: Nutshell 0.20, cdk-mintd 0.17; null for other software.
export function softwareLatestFor(version: string | null): { major: number; minor: number } | null {
  if (!version) return null
  const sw = version.split('/')[0]!.toLowerCase()
  return sw === 'nutshell' ? { major: 0, minor: 20 } : sw === 'cdk-mintd' || sw === 'cdk' ? { major: 0, minor: 17 } : null
}

function knownMintPayload(m: MockMint) {
  return {
    url: m.url,
    name: m.name,
    iconUrl: null,
    degraded: false,
    online: m.online,
    latencyMs: m.latencyMs,
    version: m.version,
    // The ONE "latest" of the mint's software family, as the API sends it (backend versionCatalog.ts).
    softwareLatest: softwareLatestFor(m.version),
    nutCount: m.nutCount || null,
    tosUrl: null,
    descriptionLong: null,
    nutsLimits: buildNuts(m.nutCount),
    units: m.units,
    mintMethods: buildMethods(m.units, 1, 1_000_000),
    meltMethods: buildMethods(m.units, 1, 500_000),
    auditNMints: 100,
    auditNMelts: 50,
    auditNErrors: 0,
    auditCheckedAt: daysAgo(1),
    // Our own 6h discovery cron's last write time (drives "Last checked X ago").
    auditSyncedAt: new Date(now - 3 * 3_600_000).toISOString(),
    // Rolling ~100-swap window (audit.8333.space /swaps/mint/{id}); individual
    // specs override this for the <3-sample and no-audit cases.
    auditRecentTotal: 100,
    auditRecentErrors: 0,
    // cashu.info 7-day window that feeds the Reliability Score's audit row (backend shared/auditScore.ts):
    // 100 swaps, none attributed to the mint, stored an hour ago. Specs override it for the neutral cases.
    auditCzTotal: 100,
    auditCzBlamed: 0,
    auditCzFetchedAt: new Date(now - 3_600_000).toISOString(),
    discoveredAt: m.discoveredAt,
    reliabilityScore: m.reliabilityScore,
    lastError: null,
    uptimePct24h: m.uptimePct24h,
    uptimePct7d: m.uptimePct7d ?? m.uptimePct24h,
    uptimePct30d: m.uptimePct30d === undefined ? 100 : m.uptimePct30d,
    uptimeDaily30: m.uptimeDaily30 === undefined ? Array<number | null>(30).fill(m.uptimePct30d ?? 100) : m.uptimeDaily30,
    uptimeHourly24: m.uptimeHourly24 === undefined ? Array<number | null>(24).fill(m.uptimePct24h ?? 100) : m.uptimeHourly24,
    uptimePct24hExact: m.uptimePct24hExact === undefined ? m.uptimePct24h : m.uptimePct24hExact,
    uptimePct30dExact: m.uptimePct30dExact === undefined ? (m.uptimePct30d === undefined ? 100 : m.uptimePct30d) : m.uptimePct30dExact,
    serverLocation: 'Germany',
    lastCheckedAt: new Date(now - 60_000).toISOString(),
    reviewCount: m.reviewCount ?? null,
    reviewAvgRating: m.reviewAvgRating ?? null,
    reviewWeightedRating: mockWeightedRating(m, MOCK_GLOBAL_MEAN_RATING),
    reviewSurge: m.reviewSurge ?? false,
    nostrAnnouncePubkey: m.nostrAnnouncePubkey ?? null,
    nostrAnnounceD: m.nostrAnnounceD ?? null,
  }
}

export const MOCK_KNOWN_MINTS = MOCK_MINTS.map(knownMintPayload)

export const MOCK_STATS = {
  totalMints: MOCK_MINTS.length,
  onlineMints: MOCK_MINTS.filter(m => m.online).length,
  offlineMints: MOCK_MINTS.filter(m => !m.online).length,
  avgReliabilityScore: 75,
  avgLatency24h: 110,
  reliabilityDistribution: { low: 1, moderate: 1, high: 2 },
  nutAdoption: NUT_POOL.map((nut, i) => ({ nut: `NUT-${nut.padStart(2, '0')}`, count: 4 - (i % 3), percent: 80 - i * 3 })),
  top5ByReliabilityScore: MOCK_MINTS.filter(m => m.online && m.reliabilityScore != null)
    .sort((a, b) => (b.reliabilityScore ?? 0) - (a.reliabilityScore ?? 0))
    .map(m => ({ url: m.url, name: m.name, reliabilityScore: m.reliabilityScore as number })),
  // Keysets v3 line of the NUT coverage panel (2026-12-07): every layout test runs with it, as production does.
  keysetsV3: { mints: 0, checkedMints: MOCK_MINTS.filter(m => m.online).length },
}

export const MOCK_RELIABILITY_MOVERS = {
  risers: [
    { url: 'https://alpha.mint.example', name: 'Alpha Mint', delta: 12 },
    { url: 'https://echo.mint.example', name: 'Echo Mint', delta: 7 },
  ],
  fallers: [
    { url: 'https://bravo.mint.example', name: 'Bravo Mint', delta: -9 },
  ],
}

/**
 * Makes the live probe (GET /api/mint/probe, which Mint Detail prefers over the stored version) report
 * `version` for every mint. Register it AFTER installApiMocks().
 */
export async function mockProbedVersion(page: import('@playwright/test').Page, version: string) {
  await page.route('**/api/mint/probe**', route => {
    const target = new URL(route.request().url()).searchParams.get('url') ?? ''
    const p = probePayload(target)
    route.fulfill({ json: { ...p, info: { ...p.info, version } } })
  })
}

export function probePayload(url: string) {
  const m = MOCK_MINTS.find(x => x.url === url)
  const name = m?.name ?? 'Unknown Mint'
  const version = m?.version ?? 'Nutshell/0.16.0'
  const nutCount = m?.nutCount && m.nutCount > 0 ? m.nutCount : 12
  return {
    url,
    online: m ? m.online : true,
    latencyMs: m?.latencyMs ?? 90,
    info: {
      name,
      version,
      description: `${name} — a test mint`,
      motd: 'Welcome to the test mint',
      pubkey: '02' + 'ab'.repeat(32),
      nuts: buildNuts(nutCount),
      contact: [{ method: 'email', info: 'admin@example.com' }],
    },
    keysets: [{ id: '00ad268c4d1f5826', unit: 'sat', active: true }],
    checkedAt: new Date().toISOString(),
  }
}

function historyPayload() {
  const bucket = new Date(now - 3_600_000).toISOString()
  return {
    period: '24h',
    segments: [
      { bucket, online: true, latencyMs: 50, total: 12, onlineCount: 12, uptimePct: 100, reliabilityScore: 92 },
    ],
    uptimePct: 99,
    avgLatencyMs: 55,
    prevUptimePct: 98,
    prevAvgLatencyMs: 60,
    earliestCheckedAt: daysAgo(30),
    daysOfDataAvailable: 1,
    periodDays: 1,
    prevPeriodInsufficientHistory: false,
    history: [{ online: true, latencyMs: 50, checkedAt: bucket }],
  }
}

// ── Test helpers ───────────────────────────────────────────────

/**
 * Intercept every backend API call with deterministic fixtures so tests never
 * touch the real backend, DB, or production data.
 */
export async function installApiMocks(page: Page): Promise<void> {
  await page.route('**/api/mints/known', route =>
    route.fulfill({ json: MOCK_KNOWN_MINTS }),
  )
  await page.route('**/api/mints/lightning', route => route.fulfill({ json: { mints: {} } }))
  // The recipient's Lightning node (Stuck payment check): the lookup fails by default, so nothing is claimed about it.
  await page.route('**/api/lightning/nodes', route => route.fulfill({ json: { nodes: {} } }))
  await page.route('**/api/stats/yesterday', route => route.fulfill({ json: { day: null } }))
  await page.route('**/api/stats', route => route.fulfill({ json: MOCK_STATS }))
  await page.route('**/api/stats/reliability-trend**', route => route.fulfill({ json: { trend: [], periodDays: 30, earliestCheckedAt: null, daysOfDataAvailable: 0 } }))
  await page.route('**/api/stats/reliability-movers**', route => {
    const u = new URL(route.request().url())
    const period = u.searchParams.get('period') === '30d' ? '30d' : '7d'
    route.fulfill({ json: { period, ...MOCK_RELIABILITY_MOVERS } })
  })
  // Monthly reports: Stats asks for the archive list (month lines in the score chart); none by default.
  await page.route('**/api/reports', route => route.fulfill({ json: { reports: [] } }))
  // Our probe's network gaps (Mints page banner): none by default.
  await page.route('**/api/probe-gaps', route => route.fulfill({ json: { gaps: [] } }))
  await page.route('**/api/mints/history**', route => route.fulfill({ json: historyPayload() }))
  // Announced maintenance windows (History tab): none by default.
  await page.route('**/api/mints/maintenance**', route => route.fulfill({ json: { windows: [] } }))
  await page.route('**/api/mints/version-history**', route =>
    route.fulfill({ json: { history: [{ version: 'Nutshell/0.16.0', firstSeenAt: daysAgo(30) }], latestGlobalVersion: 'Nutshell/0.16.0' } }),
  )
  await page.route('**/api/mints/nostr-reviews**', route => route.fulfill({ json: [] }))
  await page.route('**/api/mints/audit-imf**', route => route.fulfill({ json: { source: 'audit.imf.gg', fetchedAt: null, swaps: [] } }))
  // Mint changes (dates next to keysets, fees, mint info): a mint with no recorded changes (specs that look at dates override this route).
  await page.route('**/api/mints/changes**', route => {
    const target = new URL(route.request().url()).searchParams.get('url') ?? ''
    route.fulfill({ json: { url: target, trackingSince: '2026-10-20T08:00:00.000Z', changes: [], keysetsSeen: [] } })
  })
  await page.route('**/api/mint/probe**', route => {
    const u = new URL(route.request().url())
    const target = u.searchParams.get('url') ?? ''
    route.fulfill({ json: probePayload(target) })
  })
  await page.route('**/api/mint/submit', route =>
    route.fulfill({ json: { success: true, name: 'Submitted Mint' } }),
  )
  // Direct mint reachability checks (Best Mint Wizard latency probe, client-side
  // latency button) hit the mint's own /v1/info — stub them so they resolve fast
  // instead of waiting on real DNS/network.
  await page.route('**/v1/info', route => route.fulfill({ json: { name: 'Mint', nuts: {} } }))
}

/**
 * Stub every outbound Nostr relay WebSocket (wss://) with an empty in-memory
 * relay: it answers each REQ subscription with an immediate EOSE (end of stored
 * events) and ACKs any published EVENT. This makes all relay reads (reviews,
 * profiles, discovery, watchlist sync) resolve to empty deterministically and
 * fast, with no real network. Vite's HMR socket (ws://) is left untouched.
 */
export async function mockRelays(page: Page): Promise<void> {
  await page.routeWebSocket(/^wss:\/\//, ws => {
    ws.onMessage(message => {
      const data = typeof message === 'string' ? message : message.toString()
      let parsed: unknown
      try { parsed = JSON.parse(data) } catch { return }
      if (!Array.isArray(parsed)) return
      const [verb, arg] = parsed as [string, unknown]
      if (verb === 'REQ') {
        ws.send(JSON.stringify(['EOSE', arg]))
      } else if (verb === 'EVENT') {
        const id = (arg as { id?: string } | undefined)?.id ?? ''
        ws.send(JSON.stringify(['OK', id, true, '']))
      }
    })
  })
}

export const TEST_PUBKEY_HEX = '1'.repeat(64)
/** The public key of the throwaway private key 1 that loginAsNsecLive() logs in with. */
export const TEST_NSEC_PUBKEY_HEX = '79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798'

/**
 * Simulate a logged-in nsec session. Must be called AFTER page.goto(): the nsec
 * key lives only in JS memory, so a session seeded before load (loginAs) is
 * treated as stale and cleared at startup. This installs a real key through the
 * app's own client module (same module instance as the app, served by Vite) and
 * then sets that key's profile under the given name (a review signed by another key is not published). The key is a throwaway test value.
 */
export async function loginAsNsecLive(page: Page, name = 'E2E Tester'): Promise<void> {
  await page.evaluate(async ({ name }) => {
    const clientPath = '/src/core/nostr/client.ts'
    const storePath = '/src/stores/auth.store.ts'
    const client = await import(/* @vite-ignore */ clientPath)
    const store = await import(/* @vite-ignore */ storePath)
    const { pubkey, npub } = await client.loginWithNsec('0'.repeat(63) + '1')
    store.useAuthStore.setState({ profile: { pubkey, npub, name }, method: 'nsec' })
  }, { name })
}

/**
 * Simulate a logged-in Nostr (NIP-07) session.
 *
 * Two things are injected before any app code runs:
 *  1. A `window.nostr` NIP-07 mock (so feature-detection + any signing stubs
 *     succeed without a real browser extension or private key).
 *  2. The persisted auth-store session in sessionStorage, so the app boots
 *     already authenticated without driving the modal/relay login flow.
 */
export async function loginAs(
  page: Page,
  name = 'E2E Tester',
  method: 'nip07' | 'nsec' | 'remote-signer' = 'nip07',
): Promise<void> {
  const npub = nip19.npubEncode(TEST_PUBKEY_HEX)
  await page.addInitScript(
    ({ pubkey, npub, name, method }) => {
      // 1) NIP-07 extension mock
      ;(window as unknown as { nostr: unknown }).nostr = {
        getPublicKey: async () => pubkey,
        signEvent: async (event: Record<string, unknown>) => ({
          ...event,
          id: 'f'.repeat(64),
          pubkey,
          sig: '0'.repeat(128),
        }),
        nip04: {
          encrypt: async (_pk: string, text: string) => text,
          decrypt: async (_pk: string, text: string) => text,
        },
        nip44: {
          encrypt: async (_pk: string, text: string) => text,
          decrypt: async (_pk: string, text: string) => text,
        },
      }
      // 2) Persisted auth session (zustand persist → sessionStorage)
      sessionStorage.setItem(
        'mintradar_session',
        JSON.stringify({ state: { profile: { pubkey, npub, name }, method }, version: 0 }),
      )
    },
    { pubkey: TEST_PUBKEY_HEX, npub, name, method },
  )
}

/**
 * Build a valid cashuA (v3) token string for the given mint + amounts.
 * Mirrors the decoder in src/pages/Tools.tsx (base64url, no padding).
 */
/**
 * v4 (cashuB, CBOR) token — encoded with the same library the app decodes with,
 * so the fixture can't drift from the real wire format.
 */
export function makeCashuTokenV4(mint: string, amounts: number[], unit = 'sat'): string {
  return getEncodedToken({
    mint,
    unit,
    proofs: amounts.map(amount => ({
      id: '009a1f293253e41e',
      amount: Amount.from(amount),
      secret: `secret-${amount}`,
      C: '02bc9097997d81afb2cc7346b5e4345a9346bd2a506eb7958598a72f0cf85163ea',
    })),
  })
}

/** v3 (cashuA, base64url JSON) token — the legacy encoding, built by hand. Every proof carries a keyset id: NUT-00
 *  requires it and cashu-ts 4.14 rejects a cashuA proof without one ("keyset id must be a non-empty string"). */
export function makeCashuToken(mint: string, amounts: number[], unit = 'sat', memo?: string): string {
  const payload = {
    token: [{ mint, proofs: amounts.map(amount => ({ id: '009a1f293253e41e', amount, secret: 'x', C: '02abc' })) }],
    unit,
    ...(memo ? { memo } : {}),
  }
  const base64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64')
  const base64url = base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return 'cashuA' + base64url
}

// ── Fake mint with real DLEQ proofs (Token Inspector "Signature check" states) ─────────
//
// The proofs are genuinely blind-signed with freshly generated mint keys, so cashu-ts's
// verifyMintSignatures() runs real crypto against them in the browser — nothing about the result
// is stubbed. 'none' omits the DLEQ payload; 'tampered' corrupts it so the check fails.

export type DleqKind = 'valid' | 'none' | 'tampered'

export interface DleqMintFixture {
  mint: string
  token: string
  routes: { info: unknown; keysets: unknown; keys: unknown }
}

const toHex = (b: Uint8Array) => Buffer.from(b).toString('hex')

/** `hideKeys` serves the keyset without its keys, i.e. a keyset that can't be resolved. */
export function makeDleqMint(
  mint: string,
  proofSpecs: { amount: number; dleq: DleqKind }[],
  opts: { hideKeys?: boolean; inputFeePpk?: number; active?: boolean } = {},
): DleqMintFixture {
  const fee = opts.inputFeePpk ?? 0
  const keys = createNewMintKeys(4, undefined, { unit: 'sat', input_fee_ppk: fee })
  const id = keys.keysetId
  const proofs = proofSpecs.map(({ amount, dleq: kind }, i) => {
    const secret = `dleq-fixture-secret-${i}-${amount}`
    const { B_, r } = blindMessage(new TextEncoder().encode(secret))
    const priv = keys.privKeys[String(amount)]!
    const sig = createBlindSignature(B_, priv, id)
    const dleq = createDLEQProof(B_, priv)
    const C = unblindSignature(sig.C_, r, pointFromHex(toHex(keys.pubKeys[String(amount)]!)))
    const proof: Record<string, unknown> = { id, amount: Amount.from(amount), secret, C: C.toHex(true) }
    if (kind !== 'none') {
      const s = toHex(dleq.s)
      proof.dleq = {
        e: toHex(dleq.e),
        s: kind === 'tampered' ? s.slice(0, -1) + (s.endsWith('0') ? '1' : '0') : s,
        r: r.toString(16).padStart(64, '0'),
      }
    }
    return proof
  })
  return {
    mint,
    token: getEncodedToken({ mint, unit: 'sat', proofs } as Parameters<typeof getEncodedToken>[0]),
    routes: {
      info: { name: 'Fixture mint', nuts: { 4: { methods: [], disabled: false }, 5: { methods: [], disabled: false } } },
      keysets: { keysets: [{ id, unit: 'sat', active: opts.active ?? true, input_fee_ppk: fee }] },
      keys: {
        keysets: [{
          id, unit: 'sat',
          keys: opts.hideKeys ? {} : Object.fromEntries(Object.entries(keys.pubKeys).map(([k, v]) => [k, toHex(v)])),
        }],
      },
    },
  }
}

/**
 * Serves the fixture mint from inside the page. The dev server's CSP blocks a real fetch to
 * an external mint before page.route() can see it (see the two-phase loading test), so the
 * page's fetch is patched instead. `checkstate` answers POST /v1/checkstate with that state
 * for every Y it is sent. Call before page.reload() — init scripts apply to new navigations.
 */
export async function serveMintInPage(
  page: Page,
  fx: DleqMintFixture,
  opts: { checkstate?: 'UNSPENT' | 'SPENT' | 'PENDING' } = {},
): Promise<void> {
  await page.addInitScript(({ mint, routes, checkstate }) => {
    const realFetch = window.fetch.bind(window)
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    window.fetch = (input, init) => {
      let url = typeof input === 'string' ? input : (input as Request).url ?? String(input)
      const relay = /\/api\/mint\/relay\?mint=([^&]+)&path=([^&]+)$/.exec(url)
      if (relay) { // Tracked mints go through our relay since 2026-12-13 (review U5): answer for the mint behind it.
        url = decodeURIComponent(relay[1]!) + decodeURIComponent(relay[2]!)
        const w = window as unknown as { __mintRelayHits?: number }
        w.__mintRelayHits = (w.__mintRelayHits ?? 0) + 1
      }
      if (!url.startsWith(mint + '/v1/')) return realFetch(input, init)
      const path = url.slice(mint.length)
      if (path === '/v1/info') return Promise.resolve(json(routes.info))
      if (path === '/v1/keysets') return Promise.resolve(json(routes.keysets))
      if (path.startsWith('/v1/keys')) return Promise.resolve(json(routes.keys))
      if (path === '/v1/checkstate' && checkstate) {
        const ys: string[] = JSON.parse(String(init?.body ?? '{}')).Ys ?? []
        return Promise.resolve(json({ states: ys.map(Y => ({ Y, state: checkstate, witness: null })) }))
      }
      return Promise.resolve(new Response('not found', { status: 404 }))
    }
  }, { mint: fx.mint, routes: fx.routes, checkstate: opts.checkstate ?? null })
}
