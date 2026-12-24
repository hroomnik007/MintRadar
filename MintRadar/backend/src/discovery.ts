import { SimplePool, verifyEvent } from 'nostr-tools'
import { normalizeURL as normalizeRelayUrl } from 'nostr-tools/utils'
import type { Filter } from 'nostr-tools'
import { RelayWebSocket } from './wsPolyfill.js'
import { pool } from './db.js'
import { setAppState, DISCOVERY_LAST_SUCCESS_KEY } from './appState.js'
import { probeMintToDb, isFunctioningCashuMint } from './prober.js'
import { checkMintAdmission, baseDomain, MAX_MINTS_PER_BASE_DOMAIN } from './mintAdmission.js'
import { safeFetch, readJsonLimited, RESPONSE_CAPS } from './ssrf.js'

// Fast string-based pre-filter. isSafeUrl() in probeMintToDb is the authoritative SSRF
// gate (ipaddr.js + full DNS resolution). This just avoids inserting obvious junk into DB.
function isObviouslyPrivate(hostname: string): boolean {
  if (hostname === 'localhost' || hostname === '::1' || hostname === '0.0.0.0') return true
  // loopback, private, link-local (169.254/16), CGNAT (100.64/10)
  return /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\.)/u.test(hostname)
}

// Normalizes a mint URL: enforces https, lowercases hostname, strips trailing slash.
// Handles cases that would otherwise create duplicate DB rows:
//   uppercase hostname (https://Mint.coinos.io → https://mint.coinos.io)
//   trailing slash    (https://mint.example.com/ → https://mint.example.com)
//   http scheme       (http://mint.example.com  → https://mint.example.com)
// NOTE: pathname = '' is ignored by WHATWG URL parser (normalizes back to '/'),
// so trailing slash removal is done via string replace on the final output.
export function normalizeUrl(raw: string): string {
  try {
    const parsed = new URL(raw.trim())
    parsed.protocol = 'https:'
    parsed.hostname = parsed.hostname.toLowerCase()
    let result = parsed.toString()
    if (parsed.pathname === '/') {
      result = result.replace(/\/$/, '')
    }
    return result
  } catch {
    return raw.trim()
  }
}

// Mirrors the frontend's DISCOVERY_RELAYS (src/core/nostr/relays.ts) — the two packages
// can't share a module directly (separate npm packages, no workspace set up), so keep
// these two arrays in sync manually when editing either one. Exported (not just a local
// const) so `discoveryRelaysDrift.test.ts` can pin it against the frontend's own array —
// see that file and the frontend's DISCOVERY_RELAYS comment for the 2026-09-19 audit that
// produced this exact list.
export const DISCOVERY_RELAYS = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://relay.cashumints.space',
  'wss://relay.azzamo.net',
  'wss://nostr.oxtr.dev',
  'wss://offchain.pub',
  'wss://nostr.bitcoiner.social',
  'wss://nostr.cypherpunk.today',
  'wss://nostr-pub.wellorder.net',
  'wss://nostr.mintradar.org',
  'wss://relay.nostr.net',
]

const DISCOVERY_TIMEOUT_MS = 15_000

// Renders "relay.damus.io=12, nos.lol=8" for a discovery pass, busiest relay first.
// Counts come from SimplePool's `seenOn` map (event id → relays that served it), so a
// single event fetched from five relays is counted once per relay — these are per-relay
// delivery counts, not a partition of the total.
function formatRelayBreakdown<R extends { url: string }>(
  events: { id: string }[],
  seenOn: Map<string, Set<R>>,
): string {
  const counts = new Map<string, number>()
  for (const event of events) {
    for (const relay of seenOn.get(event.id) ?? []) {
      counts.set(relay.url, (counts.get(relay.url) ?? 0) + 1)
    }
  }
  if (counts.size === 0) return 'no per-relay attribution available'
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([url, n]) => `${url.replace(/^wss:\/\//, '').replace(/\/$/, '')}=${n}`)
    .join(', ')
}

// Same `seenOn` attribution formatRelayBreakdown() uses above, but reduced to just the set
// of relay URLs that delivered at least one event — the source of truth for "did this relay
// respond this cycle" (see computeSilentRelays() below). URLs here are in nostr-tools'
// normalized form (relay.url is set via normalizeURL() internally), matching seenOn's keys.
export function relayUrlsThatResponded<R extends { url: string }>(
  events: { id: string }[],
  seenOn: Map<string, Set<R>>,
): Set<string> {
  const urls = new Set<string>()
  for (const event of events) {
    for (const relay of seenOn.get(event.id) ?? []) {
      urls.add(relay.url)
    }
  }
  return urls
}

// A relay is "silent" if it never failed to connect AND its normalized URL never showed up
// among the relays that actually delivered an event (either kind) this cycle. Both sides are
// run through nostr-tools' own normalizeURL() before comparing — `discoveryRelays` entries
// have no trailing slash, while `respondedRelays` URLs (from relay.url, via seenOn) always
// do, so comparing the raw strings directly would never match and would misreport every
// non-failed relay as silent regardless of what it actually returned.
export function computeSilentRelays(
  discoveryRelays: string[],
  failedRelays: ReadonlySet<string>,
  respondedRelays: ReadonlySet<string>,
): string[] {
  return discoveryRelays.filter(
    url => !failedRelays.has(url) && !respondedRelays.has(normalizeRelayUrl(url))
  )
}

/**
 * Whether this run's kind:38172 query reached the relays: the query itself settled (no overall timeout) AND either a relay
 * delivered an event or at least one relay did not fail to connect (querySync only resolves once the connected relays
 * are done, EOSE included). False when every relay failed or unreachable, or the query timed out; never based on event
 * time or the current time.
 */
export function discoveryReachedRelays(queryFulfilled: boolean, relaysWithEvents: number, failedRelays: number, totalRelays: number): boolean {
  if (!queryFulfilled) return false
  return relaysWithEvents > 0 || failedRelays < totalRelays
}

// A kind:38172 can be published by any key. An announcement whose d is the mint's own NUT-06 pubkey (stored in
// mints.pubkey) is never replaced by one whose d is not, however new; and such a matching announcement replaces a
// non-matching one even when it is older. Otherwise the newer event wins, as before. This keeps the operator label
// (announcer = contact key) and the review matching (reviewMatching.trustedAnnounceD) from being taken over by a
// stranger's event (security audit run-5, finding 2). Exported for the real-Postgres test.
// COALESCE: a NULL d or pubkey must read as "does not match", never as NULL (which would make the CASE fall through).
const ANNOUNCE_D_MATCHES = `COALESCE(lower(btrim(mints.nostr_announce_d)) = lower(btrim(mints.pubkey)), false)`
const NEW_D_MATCHES = `COALESCE(lower(btrim(EXCLUDED.nostr_announce_d)) = lower(btrim(mints.pubkey)), false)`
const REPLACE_ANNOUNCEMENT = `(
  ((mints.nostr_announced_at IS NULL OR EXCLUDED.nostr_announced_at > mints.nostr_announced_at)
    AND NOT (${ANNOUNCE_D_MATCHES} AND NOT ${NEW_D_MATCHES}))
  OR (${NEW_D_MATCHES} AND NOT ${ANNOUNCE_D_MATCHES})
)`
export const ANNOUNCEMENT_UPSERT_SQL =
  `INSERT INTO mints (url, is_known, nostr_announced_at, nostr_announce_id, nostr_announce_pubkey, nostr_announce_d, added_via)
   VALUES ($1, true, to_timestamp($2), $3, $4, $5, 'nostr')
   ON CONFLICT (url) DO UPDATE SET
     nostr_announced_at = CASE WHEN ${REPLACE_ANNOUNCEMENT}
       THEN EXCLUDED.nostr_announced_at ELSE mints.nostr_announced_at END,
     nostr_announce_id = CASE WHEN ${REPLACE_ANNOUNCEMENT}
       THEN EXCLUDED.nostr_announce_id ELSE mints.nostr_announce_id END,
     nostr_announce_pubkey = CASE WHEN ${REPLACE_ANNOUNCEMENT} OR mints.nostr_announce_pubkey IS NULL
       THEN EXCLUDED.nostr_announce_pubkey ELSE mints.nostr_announce_pubkey END,
     nostr_announce_d = CASE WHEN ${REPLACE_ANNOUNCEMENT} OR mints.nostr_announce_d IS NULL
       THEN EXCLUDED.nostr_announce_d ELSE mints.nostr_announce_d END
   RETURNING (xmax = 0) AS inserted`

/** An announcement dated further ahead than this is ignored: it would block every later one for the same mint. */
export const ANNOUNCEMENT_MAX_FUTURE_S = 15 * 60
const MAX_D_TAG_LENGTH = 2048
/** Untracked URLs one run may probe. Events are free, and each URL costs up to two requests of 10 s. */
export const DISCOVERY_MAX_NEW_URLS_PER_RUN = 100

/** False for an announcement whose time or `d` cannot be stored: such an event is skipped, an older good one counts. */
export function isStorableAnnouncement(createdAt: number, dTag: string | null, nowS = Math.floor(Date.now() / 1000)): boolean {
  if (!Number.isSafeInteger(createdAt) || createdAt <= 0 || createdAt > nowS + ANNOUNCEMENT_MAX_FUTURE_S) return false
  // eslint-disable-next-line no-control-regex
  return dTag === null || (dTag.length <= MAX_D_TAG_LENGTH && !/[\u0000-\u001f\u007f]/.test(dTag))
}

/**
 * The URLs a run looks at: every tracked one, and of the untracked ones at most MAX_MINTS_PER_BASE_DOMAIN per base domain
 * (more could never be added) and `max` in all. Over `max` the choice is random, so a flood of junk URLs cannot keep the
 * same honest mint out of every run (audit run-6, finding 11).
 */
export function limitCandidates(urls: Iterable<string>, tracked: ReadonlySet<string>, max: number, random: () => number = Math.random): string[] {
  const known: string[] = []
  const fresh: string[] = []
  const perBase = new Map<string, number>()
  for (const url of urls) {
    if (tracked.has(url)) { known.push(url); continue }
    let base: string
    try { base = baseDomain(new URL(url).hostname) } catch { continue }
    const n = perBase.get(base) ?? 0
    if (n >= MAX_MINTS_PER_BASE_DOMAIN) continue
    perBase.set(base, n + 1)
    fresh.push(url)
  }
  if (fresh.length <= max) return [...known, ...fresh]
  const picked = fresh.map(url => ({ url, r: random() })).sort((a, b) => a.r - b.r).slice(0, Math.max(0, max)).map(x => x.url)
  return [...known, ...picked]
}

let discoveryRunning = false
/** One discovery round: Nostr, then audit.8333.space. Each part fails alone and rounds never overlap. */
export async function runDiscovery(
  parts: ReadonlyArray<() => Promise<number>> = [discoverMintsFromNostr, discoverMintsFromApi],
): Promise<boolean> {
  if (discoveryRunning) {
    console.warn('[discovery] previous run still going, skipping this one')
    return false
  }
  discoveryRunning = true
  try {
    for (const part of parts) {
      try { await part() } catch (err) { console.error('[discovery] run failed:', err instanceof Error ? err.message : err) }
    }
  } finally {
    discoveryRunning = false
  }
  return true
}

export async function discoverMintsFromNostr(): Promise<number> {
  // Always install 'ws' as globalThis.WebSocket — see nostrService.ts for why
  // this must not be guarded by `if (!globalThis.WebSocket)`: Node 22's native
  // WebSocket crashes the process on a failed relay connection.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ;(globalThis as any).WebSocket = RelayWebSocket
  // NOTE: this SimplePool is the ROOT nostr-tools one — it connects via the
  // plain `globalThis.WebSocket` above, NOT the connect-time DNS-pinned
  // `DnsPinnedWebSocket` that nostrService.ts installs for the notification
  // relay path. That's fine ONLY because DISCOVERY_RELAYS is a hardcoded
  // constant — there is no attacker-controlled relay host here. If a dynamic /
  // user-supplied relay list is ever added to discovery, switch this to the
  // pinned pool (import SimplePool + useWebSocketImplementation from
  // 'nostr-tools/pool' and register DnsPinnedWebSocket) — otherwise it becomes
  // an SSRF vector. Same caveat applies to reviewsSync.ts.
  const nostrPool = new SimplePool()
  // Opt into per-event relay attribution so the logs below can show which relay actually
  // served what. Off by default in nostr-tools; it only costs a Map of event id → relays
  // for the lifetime of this pool, which is destroyed at the end of the cycle.
  nostrPool.trackRelays = true

  // Relays that never got far enough to answer. `onRelayConnectionFailure` is a public
  // field rather than a SimplePool constructor option, so it is assigned here.
  const failedRelays = new Set<string>()
  nostrPool.onRelayConnectionFailure = (url: string) => { failedRelays.add(url) }

  const discovered38172 = new Map<string, { id: string; createdAt: number; pubkey: string; dTag: string | null }>()
  const discovered38000: Set<string> = new Set()
  // Relay URLs (normalized) that delivered at least one event this cycle, across either
  // kind — fed by relayUrlsThatResponded() below, feeds computeSilentRelays() in `finally`.
  const respondedRelays = new Set<string>()

  try {
    const [res38172, res38000] = await Promise.allSettled([
      Promise.race([
        nostrPool.querySync(DISCOVERY_RELAYS, { kinds: [38172], limit: 1000 } as Filter),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), DISCOVERY_TIMEOUT_MS)
        ),
      ]),
      Promise.race([
        nostrPool.querySync(DISCOVERY_RELAYS, { kinds: [38000], limit: 2000 } as Filter),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), DISCOVERY_TIMEOUT_MS)
        ),
      ]),
    ])

    if (res38172.status === 'fulfilled') {
      console.log(
        `[discovery] kind:38172 per-relay: ${formatRelayBreakdown(res38172.value, nostrPool.seenOn)} ` +
        `(${res38172.value.length} events total)`
      )
      const responded38172 = relayUrlsThatResponded(res38172.value, nostrPool.seenOn)
      for (const url of responded38172) respondedRelays.add(url)
      // Record the time of this run for the "checked" label (Mint Detail NIP-87 row, wallet API nip87.checkedAt). Written only
      // when a relay really completed the kind:38172 query; otherwise the earlier value stays. A write failure must not
      // fail the run.
      if (discoveryReachedRelays(true, responded38172.size, failedRelays.size, DISCOVERY_RELAYS.length)) {
        await setAppState(DISCOVERY_LAST_SUCCESS_KEY, new Date().toISOString()).catch(err => console.error('[discovery] could not store discovery_last_success_at:', err))
      }
      for (const event of res38172.value.filter(e => verifyEvent(e))) {
        const uTag = event.tags.find((t: string[]) => t[0] === 'u')
        if (!uTag || !uTag[1]) continue
        const raw = uTag[1].trim()
        if (!raw.startsWith('https://')) continue
        try {
          const parsed = new URL(raw)
          const h = parsed.hostname.toLowerCase().replace(/\.$/, '')
          if (isObviouslyPrivate(h)) continue
          const nurl = normalizeUrl(raw)
          const dTag = event.tags.find((t: string[]) => t[0] === 'd')
          if (!isStorableAnnouncement(event.created_at, dTag?.[1] || null)) continue
          const prev = discovered38172.get(nurl)
          if (!prev || event.created_at > prev.createdAt) {
            discovered38172.set(nurl, {
              id: event.id,
              createdAt: event.created_at,
              pubkey: event.pubkey,
              dTag: dTag && dTag[1] ? dTag[1] : null,
            })
          }
        } catch { continue }
      }
    } else {
      console.error('[discovery] NIP-87 fetch error:', res38172.reason)
    }

    if (res38000.status === 'fulfilled') {
      console.log(
        `[discovery] kind:38000 per-relay: ${formatRelayBreakdown(res38000.value, nostrPool.seenOn)} ` +
        `(${res38000.value.length} events total)`
      )
      for (const url of relayUrlsThatResponded(res38000.value, nostrPool.seenOn)) respondedRelays.add(url)
      for (const event of res38000.value.filter(e => verifyEvent(e))) {
        for (const tag of event.tags as string[][]) {
          if (tag[0] !== 'u' || typeof tag[1] !== 'string' || !tag[1].startsWith('https://')) continue
          const raw = tag[1].trim()
          try {
            const parsed = new URL(raw)
            const h = parsed.hostname.toLowerCase().replace(/\.$/, '')
            if (isObviouslyPrivate(h)) continue
            discovered38000.add(normalizeUrl(raw))
          } catch { continue }
        }
      }
    } else {
      console.error('[discovery] kind:38000 fetch error:', res38000.reason)
    }
  } finally {
    // Two different failure modes, logged separately because they mean different things:
    // a relay that never connected at all, vs. one that connected but delivered zero events
    // to either kind this cycle (which can be legitimate — it may simply hold no NIP-87
    // events). "Silent" is decided from the same seenOn attribution the per-relay breakdown
    // logs above use (via respondedRelays/computeSilentRelays), NOT from a live WebSocket
    // connection check — a relay's connection state at the end of the cycle says nothing
    // about whether it actually returned data, and comparing DISCOVERY_RELAYS' un-normalized
    // URLs against listConnectionStatus()'s normalized (trailing-slash) keys meant this used
    // to misreport every connected relay as silent every cycle, regardless of reality.
    if (failedRelays.size > 0) {
      console.warn(
        `[discovery] relay(s) unreachable this cycle (${failedRelays.size}/${DISCOVERY_RELAYS.length}): ` +
        [...failedRelays].join(', ')
      )
    }
    const silent = computeSilentRelays(DISCOVERY_RELAYS, failedRelays, respondedRelays)
    if (silent.length > 0) {
      console.warn(
        `[discovery] relay(s) connected but returned nothing (${silent.length}/${DISCOVERY_RELAYS.length}): ` +
        silent.join(', ')
      )
    }
    nostrPool.destroy()
  }

  let added38172 = 0
  // NIP-87 events are untrusted input: a new URL must pass the new-mint caps (mintAdmission.ts, the 'nostr' budget, so
  // published events cannot use up the slots for mints people add by hand) and then work as a mint (/v1/info + /v1/keys).
  let refused = 0
  const trackedRes = await pool.query('SELECT url FROM mints')
  const tracked = new Set((trackedRes.rows as Array<{ url: string }>).map(r => r.url))
  const announced = limitCandidates(discovered38172.keys(), tracked, DISCOVERY_MAX_NEW_URLS_PER_RUN)
  for (const url of announced) {
    const meta = discovered38172.get(url)!
    // One bad row must not end the run (audit run-6, finding 3).
    try {
      if (!(await checkMintAdmission(url, 'nostr')).ok) { refused++; continue }
      if (!(await isFunctioningCashuMint(url))) continue
      const r = await pool.query(ANNOUNCEMENT_UPSERT_SQL, [url, meta.createdAt, meta.id, meta.pubkey, meta.dTag])
      // rowCount is 1 for a DO UPDATE as well; (xmax = 0) is true only for a row that was really inserted.
      if (r.rows[0]?.['inserted'] === true) added38172++
    } catch (err) {
      console.error('[discovery] announcement skipped:', err instanceof Error ? err.message : err)
    }
  }
  console.log(`[discovery] kind:38172 found ${discovered38172.size} mints, added ${added38172} new`)

  let added38000 = 0
  // A review only ever adds a mint, so a tracked URL needs no probe; both kinds share the budget of new URLs.
  const newAnnounced = announced.filter(url => !tracked.has(url))
  const seen = new Set([...tracked, ...newAnnounced])
  const reviewed = limitCandidates([...discovered38000].filter(url => !seen.has(url)), tracked, DISCOVERY_MAX_NEW_URLS_PER_RUN - newAnnounced.length)
  for (const url of reviewed) {
    try {
      if (!(await checkMintAdmission(url, 'nostr')).ok) { refused++; continue }
      if (!(await isFunctioningCashuMint(url))) continue
      const r = await pool.query(
        `INSERT INTO mints (url, is_known, added_via) VALUES ($1, true, 'nostr') ON CONFLICT (url) DO NOTHING`,
        [url]
      )
      if ((r.rowCount ?? 0) > 0) added38000++
    } catch (err) {
      console.error('[discovery] reviewed mint skipped:', err instanceof Error ? err.message : err)
    }
  }
  console.log(`[discovery] kind:38000 found ${discovered38000.size} mints, added ${added38000} new`)
  if (refused > 0) console.warn(`[discovery] ${refused} new URL(s) refused by the new-mint caps (mintAdmission.ts)`)

  return added38172 + added38000
}

const AUDIT_API_BASE = 'https://api.audit.8333.space/mints/'
const AUDIT_PAGE_SIZE = 100
const AUDIT_MAX_RECORDS = 10_000
const AUDIT_SWAPS_BASE = 'https://api.audit.8333.space/swaps/mint/'
// Rolling-window sample size for the audit.8333.space window ("last ~100 swaps", as in the reference
// pablof7z/cashu-mint-audit project) instead of its cumulative lifetime counters. Audit tab / API only:
// the Reliability Score's audit part reads cashu.info instead (shared/auditScore.ts auditComponent()).
const AUDIT_SWAPS_WINDOW = 100
// Small delay between per-mint swap-history requests so a ~65-mint discovery cycle doesn't
// hammer audit.8333.space with a burst of back-to-back requests.
const AUDIT_SWAPS_DELAY_MS = 150

interface AuditRecord {
  id: number
  url: string
  n_mints?: number | null
  n_melts?: number | null
  n_errors?: number | null
  updated_at?: string | null
}

// One parsed row from audit.8333.space's GET /swaps/mint/{id}. Confirmed live
// shape (2026-09-12 diagnostic GET against mint id 2 / Minibits):
//   { id, from_id, to_id, from_url, to_url, amount, fee, created_at,
//     time_taken (ms), state, error }
// Only `swapId`/`state` are treated as required — everything else is parsed
// defensively (wrong type or missing → null) so a future upstream field
// rename/removal degrades a single column instead of failing the whole cron.
export interface ParsedAuditSwap {
  swapId: number
  toUrl: string | null
  amount: number | null
  fee: number | null
  createdAt: string | null
  timeTakenMs: number | null
  state: string
  error: string | null
}

export interface AuditSwapStats {
  total: number
  errors: number
  avgTimeMs: number | null
}

// Defensive parse of one raw swap item. Returns null (skip, don't throw) when
// the two load-bearing fields (id, state) are missing or the wrong type —
// everything else degrades to null instead of rejecting the whole item, per
// "parse defensively, missing fields skip that field, never fail the cron".
export function parseAuditSwapItem(raw: unknown): ParsedAuditSwap | null {
  if (typeof raw !== 'object' || raw === null) return null
  const item = raw as Record<string, unknown>
  const swapId = item['id']
  const state = item['state']
  if (typeof swapId !== 'number' || typeof state !== 'string') return null
  return {
    swapId,
    toUrl: typeof item['to_url'] === 'string' ? item['to_url'] : null,
    amount: typeof item['amount'] === 'number' ? item['amount'] : null,
    fee: typeof item['fee'] === 'number' ? item['fee'] : null,
    createdAt: typeof item['created_at'] === 'string' ? item['created_at'] : null,
    timeTakenMs: typeof item['time_taken'] === 'number' ? item['time_taken'] : null,
    state,
    error: typeof item['error'] === 'string' ? item['error'] : null,
  }
}

// total/errors feed the Audit tab's "Recent errors" cell and /api (audit.8333.space archive; they no longer
// feed the Reliability Score; behavior otherwise unchanged — errors is still
// "state !== 'OK'"); avgTimeMs is new, over OK swaps with a known time only.
export function computeSwapStats(swaps: ParsedAuditSwap[]): AuditSwapStats {
  const total = swaps.length
  const errors = swaps.filter(s => s.state !== 'OK').length
  const okTimes = swaps
    .filter((s): s is ParsedAuditSwap & { timeTakenMs: number } => s.state === 'OK' && s.timeTakenMs !== null)
    .map(s => s.timeTakenMs)
  const avgTimeMs = okTimes.length > 0 ? okTimes.reduce((a, b) => a + b, 0) / okTimes.length : null
  return { total, errors, avgTimeMs }
}

// Fetches the mint's last ~100 swaps (as either source or destination) from audit.8333.space.
async function fetchRecentSwaps(auditId: number): Promise<ParsedAuditSwap[] | null> {
  try {
    const url = `${AUDIT_SWAPS_BASE}${auditId}?limit=${AUDIT_SWAPS_WINDOW}`
    // safeFetch (not plain fetch): connect-time DNS pinning + each redirect hop
    // re-validated against private/loopback ranges. The host is hardcoded so
    // this is defence-in-depth, not a fix for an active vector.
    const res = await safeFetch(url, { timeoutMs: 10_000 })
    if (!res || !res.ok) return null
    const data: unknown = await readJsonLimited(res, RESPONSE_CAPS.auditSwaps)
    if (!Array.isArray(data)) return null
    const parsed: ParsedAuditSwap[] = []
    for (const item of data) {
      const p = parseAuditSwapItem(item)
      if (p) parsed.push(p)
    }
    return parsed
  } catch (err) {
    console.error(`[discovery] audit.8333.space swaps fetch error (mint ${auditId}):`, err)
    return null
  }
}

// Max rows per multi-VALUES INSERT (same reasoning as reviewsSync.ts's
// REVIEW_INSERT_BATCH — keeps the bind-parameter count under Postgres' 65535
// ceiling: 9 cols * 500 = 4500). The window is capped at AUDIT_SWAPS_WINDOW
// (100), so this never actually splits into more than one batch today.
const AUDIT_SWAPS_INSERT_BATCH = 500

// Atomic per-mint replace of this mint's swap window + the summary columns
// that feed Reliability Score / the Audit tab. Same DELETE+INSERT+UPDATE-in-one-
// transaction pattern as reviewsSync.ts's persistMintReviews — readers under
// READ COMMITTED see the complete old set or the complete new set, never a
// half-deleted window.
export async function persistMintAuditSwaps(
  url: string,
  swaps: ParsedAuditSwap[],
  stats: AuditSwapStats,
): Promise<void> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('DELETE FROM mint_audit_swaps WHERE url = $1', [url])
    for (let i = 0; i < swaps.length; i += AUDIT_SWAPS_INSERT_BATCH) {
      const batch = swaps.slice(i, i + AUDIT_SWAPS_INSERT_BATCH)
      const values: unknown[] = []
      const tuples = batch.map((s, j) => {
        const b = j * 9
        values.push(url, s.swapId, s.toUrl, s.amount, s.fee, s.createdAt, s.timeTakenMs, s.state, s.error)
        return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9})`
      })
      await client.query(
        `INSERT INTO mint_audit_swaps (url, swap_id, to_url, amount, fee, created_at, time_taken_ms, state, error)
         VALUES ${tuples.join(', ')}`,
        values,
      )
    }
    await client.query(
      `UPDATE mints SET audit_recent_total = $1, audit_recent_errors = $2, audit_avg_time_ms = $3 WHERE url = $4`,
      [stats.total, stats.errors, stats.avgTimeMs, url],
    )
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    client.release()
  }
}

// In-memory time of the last audit sync that actually reached the DB (list fetch
// returned records). Surfaced via /health so an upstream outage is visible
// from outside instead of only as silently-aging audit_synced_at rows.
let lastAuditSyncAt: string | null = null

export function getLastAuditSyncAt(): string | null {
  return lastAuditSyncAt
}

// Outcome of the most recent audit.8333.space list fetch attempt, for /health.
// In-memory only (no DB column): "unknown" after a restart until the next sync
// (cron every 6h). Reflects the last attempt, not a live check — /health never
// calls the upstream itself.
export type AuditUpstreamStatus = 'ok' | 'down' | 'unknown'
let auditUpstream: { status: AuditUpstreamStatus; checkedAt: string | null } = { status: 'unknown', checkedAt: null }

export function getAuditUpstreamStatus(): { auditUpstream: AuditUpstreamStatus; auditUpstreamCheckedAt: string | null } {
  return { auditUpstream: auditUpstream.status, auditUpstreamCheckedAt: auditUpstream.checkedAt }
}

function setAuditUpstream(status: 'ok' | 'down'): void {
  auditUpstream = { status, checkedAt: new Date().toISOString() }
}

// Restart-proof timestamps for /health: the newest audit_synced_at and
// reviews_checked_at in the DB, so a deploy/restart does not reset them to null.
// /health is rate-limit exempt, hence a short in-process TTL cache (same reasoning
// as /api/stats' cache) shared by both values (one query), with concurrent
// callers on an expired cache sharing a single in-flight query. On query failure
// falls back to the in-memory audit value / null for reviews. Each is null only
// when no mint has ever synced.
const AUDIT_SYNC_DB_TTL_MS = 30_000
interface SyncTimes { lastAuditSyncAt: string | null; lastReviewsSyncAt: string | null }
let syncTimesCache: { value: SyncTimes; expiresAt: number } | null = null
let syncTimesInflight: Promise<SyncTimes> | null = null

function toIso(raw: Date | string | null | undefined): string | null {
  return raw ? new Date(raw).toISOString() : null
}

export async function getSyncTimesFromDb(): Promise<SyncTimes> {
  if (syncTimesCache && syncTimesCache.expiresAt > Date.now()) return syncTimesCache.value
  if (syncTimesInflight) return syncTimesInflight
  syncTimesInflight = (async (): Promise<SyncTimes> => {
    try {
      const res = await pool.query(
        'SELECT MAX(audit_synced_at) AS last_sync, MAX(reviews_checked_at) AS last_reviews_sync FROM mints'
      )
      const row = res?.rows?.[0]
      const value: SyncTimes = {
        lastAuditSyncAt: toIso(row?.last_sync),
        lastReviewsSyncAt: toIso(row?.last_reviews_sync),
      }
      syncTimesCache = { value, expiresAt: Date.now() + AUDIT_SYNC_DB_TTL_MS }
      return value
    } catch {
      return { lastAuditSyncAt, lastReviewsSyncAt: null }
    } finally {
      syncTimesInflight = null
    }
  })()
  return syncTimesInflight
}

export async function getLastAuditSyncAtFromDb(): Promise<string | null> {
  return (await getSyncTimesFromDb()).lastAuditSyncAt
}

export async function discoverMintsFromApi(): Promise<number> {
  const records: AuditRecord[] = []
  let upstreamFailed = false

  for (let skip = 0; skip < AUDIT_MAX_RECORDS; skip += AUDIT_PAGE_SIZE) {
    try {
      const url = `${AUDIT_API_BASE}?skip=${skip}&limit=${AUDIT_PAGE_SIZE}`
      const res = await safeFetch(url, { timeoutMs: 10_000 }) // SSRF-guarded (see fetchRecentSwapStats)
      if (!res || !res.ok) {
        console.error(`[discovery] audit.8333.space list fetch failed: ${res ? `HTTP ${res.status}` : 'no response'} (skip=${skip}) — audit data not refreshed this cycle`)
        upstreamFailed = true
        break
      }
      const data: unknown = await readJsonLimited(res, RESPONSE_CAPS.auditList)
      if (!Array.isArray(data)) { upstreamFailed = true; break }
      if (data.length === 0) break
      for (const record of data) {
        if (typeof record !== 'object' || record === null) continue
        const r = record as Record<string, unknown>
        const rawUrl = r['url']
        if (typeof rawUrl !== 'string') continue
        if (typeof r['id'] !== 'number') continue
        const trimmed = rawUrl.trim()
        if (!trimmed.startsWith('https://')) continue
        try {
          const parsed = new URL(trimmed)
          const h = parsed.hostname.toLowerCase().replace(/\.$/, '')
          if (isObviouslyPrivate(h)) continue
          records.push({
            id: r['id'],
            url: normalizeUrl(trimmed),
            n_mints: typeof r['n_mints'] === 'number' ? r['n_mints'] : null,
            n_melts: typeof r['n_melts'] === 'number' ? r['n_melts'] : null,
            n_errors: typeof r['n_errors'] === 'number' ? r['n_errors'] : null,
            updated_at: typeof r['updated_at'] === 'string' ? r['updated_at'] : null,
          })
        } catch { continue }
      }
      if (data.length < AUDIT_PAGE_SIZE) break
    } catch (err) {
      console.error('[discovery] audit.8333.space fetch error:', err)
      upstreamFailed = true
      break
    }
  }
  setAuditUpstream(upstreamFailed ? 'down' : 'ok')

  if (records.length === 0) {
    console.error('[discovery] audit.8333.space returned 0 usable records — audit_synced_at and rolling-window stats left unchanged (stale)')
    return 0
  }
  lastAuditSyncAt = new Date().toISOString()

  let added = 0
  const toProbe: string[] = []

  for (const rec of records) {
    // Insert if new, then update audit stats for all records
    const insertResult = await pool.query(
      'INSERT INTO mints (url, is_known) VALUES ($1, true) ON CONFLICT (url) DO NOTHING',
      [rec.url]
    )
    if ((insertResult.rowCount ?? 0) > 0) {
      added++
      toProbe.push(rec.url)
    }
    await pool.query(
      `UPDATE mints SET
        audit_id = $1,
        audit_n_mints = $2,
        audit_n_melts = $3,
        audit_n_errors = $4,
        audit_checked_at = $5,
        audit_synced_at = NOW()
       WHERE url = $6`,
      [rec.id, rec.n_mints, rec.n_melts, rec.n_errors, rec.updated_at, rec.url]
    )
  }

  if (toProbe.length > 0) {
    await Promise.allSettled(toProbe.map(url => probeMintToDb(url)))
  }

  console.log(`[discovery] audit.8333.space found ${records.length} mints, added ${added} new`)

  // Rolling-window reliability data — one extra request per mint (~65 today), run as its own
  // sequential pass (rate-limited via AUDIT_SWAPS_DELAY_MS) so it doesn't block the discovery/
  // insert work above.
  let swapsUpdated = 0
  for (const rec of records) {
    const swaps = await fetchRecentSwaps(rec.id)
    if (swaps) {
      try {
        await persistMintAuditSwaps(rec.url, swaps, computeSwapStats(swaps))
        swapsUpdated++
      } catch (err) {
        // Never let a single mint's persist failure abort the cron — the next
        // 6h cycle retries; this mint's summary columns simply stay stale.
        console.error(`[discovery] audit.8333.space swaps persist error (mint ${rec.url}):`, err)
      }
    }
    await new Promise<void>(resolve => setTimeout(resolve, AUDIT_SWAPS_DELAY_MS))
  }
  console.log(`[discovery] audit.8333.space rolling-window swaps updated for ${swapsUpdated}/${records.length} mints`)

  return added
}
