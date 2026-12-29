// Facts and code examples of the /for-wallets page (pages/ForWallets.tsx), as data. The tables of the page come
// from utils/walletFields.ts; src/__tests__/forWalletsPage.test.tsx compares the quoted numbers with the backend
// and checks that every example uses only documented parameters, headers and paths.

import { REPO_BLOB_URL } from '@/constants/contact'

export const WALLET_API_BASE = 'https://mintradar.org/api/v1'
export const EXAMPLE_MINT_URL = 'https://mint.minibits.cash/Bitcoin'

/** How often the polling example refreshes; it must not be shorter than WALLET_API_FACTS.pollMinutes. */
export const EXAMPLE_POLL_MINUTES = 10

export const WALLET_API_FACTS = {
  /** Poll no more often than this (the data follows the 5-minute probe cycle; Cache-Control max-age is 300). */
  pollMinutes: 5,
  cacheMaxAgeSeconds: 300,
  rateLimitPerMinute: 300,
  /** The list is rebuilt this often (KNOWN_MINTS_REFRESH_INTERVAL in backend/src/knownMintsCache.ts, in seconds). */
  listRefreshSeconds: 45,
  deprecationNoticeDays: 90,
  /** GET /api/v1/mints/recommend: deprecated on this day, may be removed from the sunset day (backend/src/deprecation.ts). */
  recommendDeprecatedOn: '2026-10-20',
  recommendSunsetOn: '2027-01-26',
  /** The day the second batch of additive fields and parameters (method, maxInputFeePpk, include, facts, keysets, breakdown) was added. */
  walletAdditionsOn: '2026-10-20',
  /** The day the facts feeExamples, limits and auditByDirection were added (single-mint endpoint and include=facts). */
  walletFactsAddedOn: '2026-10-21',
  /** The day the mint field scoreStale was added (every object, default list included). */
  walletScoreStaleAddedOn: '2026-10-21',
  /** The day the method= filter stopped counting a switched-off NUT-04/05 side (a refinement, no field changed). */
  walletMethodDisabledOn: '2026-10-27',
  /** The list query that returns the same mints as /mints/recommend with its defaults. */
  /** Example query: mints that declare NUT-11 (P2PK) and NUT-12 (DLEQ proofs), the two a Nutzap relies on. */
  nutzapQuery: '/wallets/mints?nuts=11,12',
  recommendReplacementQuery: '/wallets/mints?eligible=true&unit=sat&minScore=80&limit=5',
} as const

export const DOCS_API_URL = `${REPO_BLOB_URL}/docs/API.md`
export const DOCS_OPENAPI_URL = 'https://mintradar.org/docs/openapi/wallets-v1.yaml'

export interface WalletExample {
  id: string
  /** Heading of the block and the base of its accessible names. */
  title: string
  language: 'bash' | 'js'
  code: string
}

const listUrl = `${WALLET_API_BASE}/wallets/mints?unit=sat&minScore=80`
const oneUrl = `${WALLET_API_BASE}/wallets/mints/${encodeURIComponent(EXAMPLE_MINT_URL)}`

export const WALLET_EXAMPLES: readonly WalletExample[] = [
  {
    id: 'list-curl',
    title: 'List sat mints with a score of 80 or more (curl)',
    language: 'bash',
    code: `curl -s "${listUrl}"`,
  },
  {
    id: 'list-fetch',
    title: 'List sat mints with a score of 80 or more (fetch)',
    language: 'js',
    code: `const res = await fetch('${listUrl}')
if (!res.ok) throw new Error((await res.json()).error.message)
const { methodology, generatedAt, mints } = await res.json()
for (const m of mints) {
  console.log(m.score, m.name ?? new URL(m.url).hostname, m.status)
}`,
  },
  {
    id: 'one-curl',
    title: 'One mint by its percent-encoded URL (curl)',
    language: 'bash',
    code: `curl -s "${oneUrl}"`,
  },
  {
    id: 'one-fetch',
    title: 'One mint by its percent-encoded URL (fetch)',
    language: 'js',
    code: `const mintUrl = '${EXAMPLE_MINT_URL}'
const res = await fetch('${WALLET_API_BASE}/wallets/mints/' + encodeURIComponent(mintUrl))
if (res.status === 404) {
  // a 404 mint_not_found: MintRadar does not track this mint
} else if (!res.ok) {
  throw new Error((await res.json()).error.message)
} else {
  const { mint } = await res.json()
  console.log(mint.score, mint.status)
}`,
  },
  {
    id: 'poll-fetch',
    title: 'Keep the list fresh (fetch)',
    language: 'js',
    code: `let latest = null

async function refresh() {
  try {
    const res = await fetch('${WALLET_API_BASE}/wallets/mints?includeOffline=true&limit=200')
    if (res.ok) latest = await res.json()
  } catch {
    // no connection: keep the last answer
  }
}

refresh() // first request right away
setInterval(refresh, ${EXAMPLE_POLL_MINUTES} * 60 * 1000) // every ${EXAMPLE_POLL_MINUTES} minutes`,
  },
]

/** Shortened answers for the "Answer" tabs (real values of 2026-12-29). "// …" lines stand for what was left out. */
export const LIST_ANSWER = `{
  "methodology": 19,
  "generatedAt": "2026-12-29T19:48:39.460Z",
  "count": 21,
  "total": 21,
  "truncated": false,
  "mints": [
    {
      "url": "https://mint.lnpay.cz",
      "name": "LNpay Mint",
      "status": "online",
      "score": 100,
      "scoreStale": false,
      "uptime30dPct": 100,
      "units": ["sat"],
      "software": "Nutshell/0.22.0"
      // … and the other fields
    }
    // … and 20 more mints
  ]
}`

export const ONE_ANSWER = `{
  "methodology": 19,
  "generatedAt": "2026-12-29T19:48:39.460Z",
  "mint": {
    "url": "https://mint.minibits.cash/Bitcoin",
    "name": "Minibits mint",
    "status": "online",
    "score": 97,
    "scoreStale": false,
    "uptime30dPct": 100,
    "units": ["sat"],
    "software": "cdk-mintd/0.18.7",
    "firstSeenAt": "2026-06-17T17:15:00.295Z",
    "sample": { "probes24h": 288, "swaps7d": 21 }
    // … and the other fields
  },
  "canonicalUrl": null
}`

/**
 * What changed for a client since the 2026-10-20 batch, newest first; the older entries are prose in ForWallets.tsx. Text
 * between backticks is shown as code. A new field, parameter or changed meaning needs a line here in the same commit.
 */
export const WALLET_API_CHANGES: readonly { date: string; kind: 'New' | 'Changed'; text: string }[] = [
  { date: '2026-12-26', kind: 'Changed', text: '`eligibleForRecommendation` is false for a mint that has switched off deposits or withdrawals.' },
  { date: '2026-12-25', kind: 'Changed', text: '`audit`, `auditLong` and `auditByDirection` add up two auditors, cashu.info and IMF.' },
  { date: '2026-12-07', kind: 'New', text: 'Fields `activeKeysetVersions` and `nut10Leaves`. `idVersion` in `keysets` can be `v3`.' },
  { date: '2026-11-13', kind: 'New', text: 'Field `auditLong`, with `include=facts`.' },
  { date: '2026-11-10', kind: 'Changed', text: '`eligibleForRecommendation` also needs an uptime of at least 95 % in 30 days.' },
  { date: '2026-10-30', kind: 'New', text: 'Field `nip87`, with `include=facts`.' },
  { date: '2026-10-27', kind: 'New', text: 'Fields `mintDisabled` and `meltDisabled`.' },
  { date: '2026-10-25', kind: 'New', text: 'Fields `uptime30dPct` and, with `include=facts`, `latency24h`.' },
]

/**
 * The MCP server for AI agents (backend/src/mcp.ts, 2026-12-14): its address, limits and tools as the /for-wallets
 * section and public/.well-known/mcp.json state them. src/__tests__/mcpFacts.test.ts compares them with mcp.ts.
 */
export const MCP_FACTS = {
  url: 'https://mintradar.org/api/mcp',
  perMinute: 60,
  globalPerMinute: 1200,
  maxList: 20,
  compareMax: 4,
  addedOn: '2026-12-14',
  tools: [
    { name: 'recommend_mints', text: 'mints that pass every check today, and the ones one check short with the reason' },
    { name: 'search_mints', text: 'search by name or URL, filter by unit, minimum score, NUTs and payment method' },
    { name: 'get_mint', text: 'one mint: status, score with its breakdown, uptime, latency, audit, NUTs, methods' },
    { name: 'compare_mints', text: 'two to four mints side by side' },
    { name: 'network_overview', text: 'the whole network: counts, NUT adoption, hosting and Lightning node concentration' },
    { name: 'explain_score', text: 'how the Reliability Score works, and a mint\'s breakdown' },
  ],
} as const
