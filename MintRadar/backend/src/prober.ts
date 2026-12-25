import dns from 'dns'
import { fetch as undiciFetch } from 'undici'
import pLimit from 'p-limit'
import { pool } from './db.js'
import { hasNulByte } from './hostnameGuard.js'
import { checkUrlSafety, safeFetch, readJsonLimited, RESPONSE_CAPS } from './ssrf.js'
import { computeReliabilityScore, TRACKED_NUT_KEYS, exactPct, type UptimeInput } from './shared/reliabilityScore.js'
import { isNutOffered } from './shared/nutSupport.js'
import { listsNut10Leaves, v3LeafNutKeys } from './shared/nutV3Leaves.js'
import { notifySubscribers, notifyAlert, recordAlertClear, isNotificationServiceEnabled, type AlertKind, type DmFacts } from './nostrService.js'
import { mintMeltCondition, versionCondition, nutLossTransition, lostWatchedNuts, type Condition } from './alertTriggers.js'
import { canonicalSoftwareName, splitVersionString, parseVersion, MAX_VERSION_LENGTH } from './shared/versionRule.js'
import { getLatestVersionsMap } from './versionCatalog.js'
import { normalizeMintPubkey } from './mintPubkey.js'
import { stripNul } from './sanitizeMintInfo.js'
import { recordInfoObservation } from './mintChanges.js'
import { queueContactChecks, scoreContactCount } from './contactChecks.js'
import { extractLastContacts } from './lastContacts.js'
import { computeScoreBreakdown } from './scoreBreakdown.js'
import { combineAudits, readImfSums } from './auditBoth.js'
import { summarizeOutages, type OutageRow } from './outages.js'
import { isAllowlistMode } from './allowlist.js'
import { classifyProbeFailure, failureFromResponse, isAbortLike, type ProbeErrorKind, type SafeFetchRejection } from './probeErrorKind.js'
import { recordExcusedCheck } from './maintenanceWindows.js'

function isCloudflareIP(address: string): boolean {
  const parts = address.split('.').map(Number)
  if (parts.length !== 4 || parts.some(n => isNaN(n))) return false
  const a = parts[0]!, b = parts[1]!, c = parts[2]!
  if (a === 172 && b >= 64 && b <= 71) return true          // 172.64.0.0/13
  if (a === 188 && b === 114 && c >= 96 && c <= 111) return true  // 188.114.96.0/20
  if (a === 104 && b >= 16 && b <= 23) return true          // 104.16.0.0/13
  return false
}

/** What one ipinfo.io answer gives us: the city (server_location) and the network facts of the Network card. */
export interface GeoInfo { location: string | null; asn: number | null; org: string | null; country: string | null }

/** ipinfo `org` is "AS14061 DigitalOcean, LLC": the AS number and the name, both bounded. */
export function parseIpinfoOrg(v: unknown): { asn: number | null; org: string | null } {
  if (typeof v !== 'string') return { asn: null, org: null }
  const m = /^AS(\d{1,10})(?:\s+(.*))?$/.exec(v.trim())
  if (!m) return { asn: null, org: null }
  const asn = Number(m[1])
  const org = (m[2] ?? '').replace(/[\p{Cc}\u200B-\u200D\u2060\uFEFF\u202A-\u202E\u2066-\u2069]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80)
  return { asn: Number.isSafeInteger(asn) && asn < 4_294_967_296 ? asn : null, org: org === '' ? null : org }
}

export async function lookupGeo(mintUrl: string): Promise<GeoInfo | null> {
  if (hasNulByte(mintUrl)) return null
  try {
    const hostname = new URL(mintUrl).hostname
    console.log(`[geo] looking up: ${hostname}`)
    // IPv4 first: a dual-stack host can geolocate differently per family, and one family keeps the result stable.
    const { address } = await dns.promises.lookup(hostname, { family: 4 }).catch(() => dns.promises.lookup(hostname))
    console.log(`[geo] ${hostname} resolved to ${address}`)
    const res = await undiciFetch(`https://ipinfo.io/${address}/json`, {
      signal: AbortSignal.timeout(5_000),
    }) as unknown as Response
    if (!res.ok) {
      console.log(`[geo] ipinfo.io returned HTTP ${res.status} for ${hostname}`)
      return null
    }
    const data = await readJsonLimited(res, RESPONSE_CAPS.geo) as Record<string, unknown>
    if (data['bogon'] === true) {
      console.log(`[geo] ${hostname} is bogon — skipping`)
      return null
    }
    const city = typeof data['city'] === 'string' ? data['city'] : null
    const country = typeof data['country'] === 'string' ? data['country'] : null
    const { asn, org } = parseIpinfoOrg(data['org'])
    const netCountry = country !== null && /^[A-Z]{2}$/.test(country) ? country : null
    if (!city && !country) {
      console.log(`[geo] no city/country in ipinfo response for ${hostname}`)
      return asn !== null || org !== null ? { location: null, asn, org, country: null } : null
    }
    if (city === 'San Francisco' && isCloudflareIP(address)) {
      console.log(`[geo] ${hostname} (${address}) detected as Cloudflare CDN`)
      return { location: 'Cloudflare CDN', asn, org, country: netCountry }
    }
    const location = [city, country].filter(Boolean).join(', ')
    console.log(`[geo] ${hostname} → ${location}`)
    return { location, asn, org, country: netCountry }
  } catch (err) {
    console.error('[geo] lookup error for %s:', mintUrl, err)
    return null
  }
}

async function storeNetwork(url: string, g: GeoInfo): Promise<void> {
  if (g.asn === null && g.org === null && g.country === null) return
  await pool.query('UPDATE mints SET net_asn = $1, net_org = $2, net_country = $3 WHERE url = $4', [g.asn, g.org, g.country, url])
}

// "More alerts": an active condition tries to claim + send (notifyAlert is atomic; one DM per episode and
// cooldown), a cleared one counts towards the re-arm (CLEAR_PROBES_TO_REARM consecutive clear probes), an
// unknown one does nothing. Fire-and-forget: both helpers never throw, so this cannot block or fail the probe.
function applyAlertCondition(url: string, kind: AlertKind, condition: Condition, facts: DmFacts = {}): void {
  if (condition === 'active') void notifyAlert(url, kind, facts)
  else if (condition === 'clear') void recordAlertClear(url, kind)
}

export async function backfillServerLocations(): Promise<void> {
  try {
    const res = await pool.query('SELECT url FROM mints WHERE server_location IS NULL OR net_country IS NULL')
    const urls = (res.rows as { url: string }[]).map(r => r.url)
    console.log(`[geo] backfill: ${urls.length} mints with NULL server_location or network info`)
    let found = 0
    for (const mintUrl of urls) {
      const geo = await lookupGeo(mintUrl)
      if (geo !== null) {
        if (geo.location !== null) await pool.query('UPDATE mints SET server_location = $1 WHERE url = $2 AND server_location IS NULL', [geo.location, mintUrl])
        await storeNetwork(mintUrl, geo)
        found++
      }
      await new Promise<void>(resolve => setTimeout(resolve, 150))
    }
    console.log(`[geo] backfill complete: ${found}/${urls.length} locations populated`)
  } catch (err) {
    console.error('[geo] backfill error:', err)
  }
}

/**
 * Daily refresh of mints.server_location. The probe only resolves a location while it is NULL, so a mint that
 * moved hosts kept its first city forever. A failed lookup (timeout, bogon, no data) changes nothing; a changed
 * result overwrites. One ipinfo request per mint, sequential, 150 ms apart. `lookup` is injectable for tests.
 */
export async function refreshServerLocations(lookup: (mintUrl: string) => Promise<string | GeoInfo | null> = lookupGeo): Promise<{ checked: number; changed: number }> {
  const stats = { checked: 0, changed: 0 }
  try {
    const res = await pool.query('SELECT url, server_location FROM mints')
    for (const row of res.rows as { url: string; server_location: string | null }[]) {
      stats.checked++
      const found = await lookup(row.url)
      const geo: GeoInfo | null = typeof found === 'string' ? { location: found, asn: null, org: null, country: null } : found
      if (geo !== null) await storeNetwork(row.url, geo)
      const location = geo?.location ?? null
      if (location !== null && location !== row.server_location) {
        await pool.query('UPDATE mints SET server_location = $1 WHERE url = $2', [location, row.url])
        stats.changed++
      }
      await new Promise<void>(resolve => setTimeout(resolve, 150))
    }
    console.log(`[geo] refresh: ${stats.changed} of ${stats.checked} locations changed`)
  } catch (err) {
    console.error('[geo] refresh error:', err)
  }
  return stats
}

const PROBE_TIMEOUT_MS = 10000
const RETENTION_DAYS = 90
/** Window of the 30-day uptime inputs of the score; must not exceed RETENTION_DAYS. */
export const UPTIME_WINDOW_DAYS = 30

// Reliability Score maths now lives in shared/reliabilityScore.ts, shared (via a synced copy)
// with the frontend's Reliability Score Breakdown. These re-exports keep prober.ts the
// import site the rest of the backend and its tests already use.
export const computeServerReliabilityScore = computeReliabilityScore

export interface MintMethodEntry {
  method: string
  unit: string
  [key: string]: unknown
}

function isMintMethodArray(val: unknown): val is MintMethodEntry[] {
  return Array.isArray(val) && val.every(
    m => m !== null && typeof m === 'object' &&
      typeof (m as Record<string, unknown>)['method'] === 'string' &&
      typeof (m as Record<string, unknown>)['unit'] === 'string'
  )
}

// /v1/info top-level `max_array_length` (the most items the mint takes in one request): a whole number from 1 to 1,000,000,
// anything else (absent, a string, a fraction, out of range) is not stored. Shown as "Coins per request" on the NUTs tab.
export function maxArrayLengthOf(v: unknown): number | null {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= 1_000_000 ? v : null
}

// Derives units/mint_methods/melt_methods from a mint's `nuts` object (the
// same object already stored verbatim in nuts_limits) — no new network call,
// pure re-parsing of NUT-04 (mint methods) / NUT-05 (melt methods). Some
// mints don't expose method-level detail (older Nutshell versions, custom
// implementations), so each field is null rather than throwing when absent
// or malformed.
export function parseMintMethods(nuts: Record<string, unknown> | null | undefined): {
  units: string[] | null
  mintMethods: MintMethodEntry[] | null
  meltMethods: MintMethodEntry[] | null
} {
  if (nuts === null || nuts === undefined) return { units: null, mintMethods: null, meltMethods: null }

  const nut4 = nuts['4'] as Record<string, unknown> | undefined
  const nut5 = nuts['5'] as Record<string, unknown> | undefined
  const mintMethods = isMintMethodArray(nut4?.['methods']) ? nut4!['methods'] as MintMethodEntry[] : null
  const meltMethods = isMintMethodArray(nut5?.['methods']) ? nut5!['methods'] as MintMethodEntry[] : null

  const unitSet = new Set<string>()
  for (const m of [...(mintMethods ?? []), ...(meltMethods ?? [])]) unitSet.add(m.unit)
  const units = unitSet.size > 0 ? [...unitSet] : null

  return { units, mintMethods, meltMethods }
}

export function classifyFetchError(err: unknown): string {
  if (!(err instanceof Error)) return 'Unreachable'
  // undici's fetch wraps connect-level errors (ECONNREFUSED, DNS, TLS,
  // connect timeouts) in a generic `TypeError: fetch failed` — the actual
  // error with its `code` lives in `.cause`, not on the top-level error.
  const effective = err.cause instanceof Error ? err.cause : err
  const code = (effective as { code?: string }).code
  const name = err.name
  const msg = effective.message.toLowerCase()
  if (
    name === 'AbortError' || name === 'TimeoutError' ||
    code === 'UND_ERR_CONNECT_TIMEOUT'
  ) return 'Connection timeout'
  if (code === 'ECONNREFUSED') return 'Connection refused'
  if (
    code === 'ENOTFOUND' || code === 'EAI_AGAIN' ||
    msg.includes('getaddrinfo')
  ) return 'DNS resolution failed'
  if (
    code?.startsWith('ERR_TLS') ||
    code === 'CERT_HAS_EXPIRED' ||
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    msg.includes('certificate') ||
    msg.includes('ssl')
  ) return 'TLS/SSL error'
  return 'Unreachable'
}

// Lightweight Cashu-content validation with no DB side effects — confirms a
// URL actually serves a valid /v1/info response (an object with a `nuts`
// field) before it's allowed into the mints table. Mirrors the check
// probeMint() (index.ts, POST /api/mint/submit) already performs, so every
// insertion path requires the same proof of being a real Cashu mint rather
// than relying on isObviouslyPrivate()/isSafeUrl() (SSRF/reachability only).
export async function isValidCashuMint(url: string): Promise<boolean> {
  const { valid } = await validateCashuMintProbe(url)
  return valid
}

// Same single /v1/info fetch as isValidCashuMint(), but also hands back the
// raw `pubkey` field so a caller that already needs to do this fetch (the
// discover endpoint's first-insert path) can persist it without a second
// outbound request. isValidCashuMint() itself keeps its original boolean-only
// signature for its existing callers.
export async function validateCashuMintProbe(
  url: string
): Promise<{ valid: boolean; pubkey: string | null; errorKind?: ProbeErrorKind }> {
  let capturedErr: unknown = null
  let rejected: SafeFetchRejection | null = null
  let res: Response | null = null
  try {
    res = await safeFetch(`${url}/v1/info`, {
      timeoutMs: PROBE_TIMEOUT_MS,
      onError: (err) => { capturedErr = err },
      onRejected: (reason) => { rejected = reason },
    })
    if (!res) {
      return {
        valid: false,
        pubkey: null,
        errorKind: classifyProbeFailure({
          rejected,
          networkLabel: capturedErr !== null ? classifyFetchError(capturedErr) : null,
        }),
      }
    }
    if (!res.ok) return { valid: false, pubkey: null, errorKind: classifyProbeFailure(failureFromResponse(res)) }
    const raw = await readJsonLimited(res, RESPONSE_CAPS.mintInfo) as Record<string, unknown>
    const valid = raw['nuts'] !== null && typeof raw['nuts'] === 'object'
    if (!valid) return { valid: false, pubkey: null, errorKind: classifyProbeFailure(failureFromResponse(res)) }
    return { valid, pubkey: normalizeMintPubkey(raw['pubkey']) }
  } catch (err) {
    // res.json() on a non-JSON body: the host answered, but not with a mint
    // (or a Cloudflare interstitial in front of it — failureFromResponse sees it).
    // A deadline abort mid-body is a timeout instead.
    const failure = isAbortLike(err)
      ? { networkLabel: 'Connection timeout' }
      : res ? failureFromResponse(res) : { status: 200 }
    return { valid: false, pubkey: null, errorKind: classifyProbeFailure(failure) }
  }
}

// Second-layer defense alongside isValidCashuMint(): deletes any mint row
// that has NEVER had a successful (online=true) probe recorded in
// mint_history and is older than the TTL below. Covers any insertion path
// that isn't (or stops being) gated by isValidCashuMint() — e.g. a future
// bug or a new discovery source — since there is otherwise no DELETE FROM
// mints anywhere in the app and an unvalidated row would be probed forever.
const UNVALIDATED_CANDIDATE_TTL_HOURS = 168

export async function pruneUnvalidatedMints(): Promise<number> {
  const res = await pool.query(
    `DELETE FROM mints
     WHERE discovered_at < NOW() - INTERVAL '${UNVALIDATED_CANDIDATE_TTL_HOURS} hours'
       AND NOT EXISTS (
         SELECT 1 FROM mint_history h WHERE h.url = mints.url AND h.online = true
       )`
  )
  return res.rowCount ?? 0
}

/** Once-online mint with no successful probe for 90d. History retention is also 90d. */
const ABANDONED_REAP_DAYS = 90

export async function pruneAbandonedMints(): Promise<number> {
  const res = await pool.query(
    `DELETE FROM mints
     WHERE last_online_at IS NOT NULL
       AND last_online_at < NOW() - INTERVAL '${ABANDONED_REAP_DAYS} days'`
  )
  return res.rowCount ?? 0
}
/** Clear last_contacts for mints with no successful probe in 90 days. */
export async function clearStaleLastContacts(): Promise<number> {
  const res = await pool.query(
    `UPDATE mints
     SET last_contacts = NULL, last_contacts_at = NULL
     WHERE last_contacts IS NOT NULL
       AND (last_online_at IS NULL OR last_online_at < NOW() - INTERVAL '90 days')`
  )
  return res.rowCount ?? 0
}


// ── Recurring revalidation ──────────────────────────────────────────────────
//
// isValidCashuMint() only runs once, at submit/discovery time. The 5-min probe
// re-checks reachability + SSRF ranges every cycle but not Cashu content, and
// pruneUnvalidatedMints() permanently exempts any row with a single past success.
// So a URL that passed the gate once and is then repointed (DNS change, or a
// redirect) to some other host was probed by MintRadar's server forever —
// a confused-deputy: recurring GET /v1/info to an attacker-chosen target.
//
// The SSRF guard (checkUrlSafetyForProtocols + connect-time safeLookup re-check)
// still blocks private/loopback/link-local/CGN ranges and DNS-rebinding, so the
// target is necessarily a PUBLIC host — the residual impact is "recurring
// unauthenticated GET to another public https host", not internal SSRF. This
// bounds that window: a mint found reachable-but-not-a-Cashu-mint for
// REVALIDATION_REAP_DAYS straight is deleted from the probe rotation.

type RevalidationStatus = 'ok' | 'not-a-mint' | 'unreachable'

// Days a mint must serve non-Cashu content CONTINUOUSLY before it is reaped.
// Long enough that a multi-day outage of a genuine mint (which reads as
// 'unreachable', not 'not-a-mint', and never advances the clock anyway) is
// never at risk; short enough to close the attack window.
const REVALIDATION_REAP_DAYS = 7

// Concurrency for the daily sweep — lower than the 5-min probe's (10) since this
// runs once a day and isn't latency-sensitive.
const REVALIDATION_CONCURRENCY = 6

// Stronger than isValidCashuMint(), used here and as the NIP-87 discovery gate
// (isFunctioningCashuMint below: published events are untrusted, so a discovered URL
// must already work as a mint). The manual submit/discover gate stays lenient, so a
// person can still add an unusual-but-real mint. A functioning Cashu mint serves a non-empty /v1/info `nuts` object
// AND a /v1/keys response carrying at least one keyset. Crucially it separates
// "reachable but not a mint" (repoint target, redirect, a `{"nuts":{}}` stub,
// an HTML page) from "transiently unreachable" (5xx, timeout, DNS failure) —
// only the former advances the reap clock.
async function revalidateMintContent(url: string): Promise<RevalidationStatus> {
  let infoRes: Response | null
  let keysRes: Response | null
  try {
    ;[infoRes, keysRes] = await Promise.all([
      safeFetch(`${url}/v1/info`, { timeoutMs: PROBE_TIMEOUT_MS }),
      safeFetch(`${url}/v1/keys`, { timeoutMs: PROBE_TIMEOUT_MS }),
    ])
  } catch {
    return 'unreachable'
  }

  if (!infoRes) return 'unreachable'
  if (infoRes.status >= 500 || infoRes.status === 429) return 'unreachable' // 429: up but throttling us, not 'not a mint'
  if (!infoRes.ok) return 'not-a-mint' // 4xx — the mint API genuinely isn't here

  try {
    const info = await readJsonLimited(infoRes, RESPONSE_CAPS.mintInfo) as Record<string, unknown>
    const nuts = info['nuts']
    const nutsOk =
      typeof nuts === 'object' && nuts !== null && !Array.isArray(nuts) &&
      Object.keys(nuts as Record<string, unknown>).length > 0
    if (!nutsOk) return 'not-a-mint'

    if (!keysRes) return 'unreachable'
    if (keysRes.status >= 500) return 'unreachable'
    if (!keysRes.ok) return 'not-a-mint'
    const keys = await readJsonLimited(keysRes, RESPONSE_CAPS.mintKeys) as Record<string, unknown>
    const keysets = keys['keysets']
    return Array.isArray(keysets) && keysets.length > 0 ? 'ok' : 'not-a-mint'
  } catch {
    return 'not-a-mint' // a 200 whose body isn't a mint's JSON
  }
}

/**
 * The admission probe of NIP-87 discovery (discovery.ts): a non-empty /v1/info `nuts` object AND /v1/keys with at
 * least one keyset. Anyone can publish a kind:38172 / kind:38000 event, so a discovered URL is added only when it
 * already works as a mint; the new-mint budgets (mintAdmission.ts) then count only real ones.
 */
export async function isFunctioningCashuMint(url: string): Promise<boolean> {
  return (await revalidateMintContent(url)) === 'ok'
}

export async function revalidateMints(): Promise<{ checked: number; invalid: number; reaped: number }> {
  const res = await pool.query('SELECT url FROM mints')
  const urls = (res.rows as { url: string }[]).map(r => r.url)
  const limit = pLimit(REVALIDATION_CONCURRENCY)

  let invalid = 0
  await Promise.allSettled(urls.map(url => limit(async () => {
    const status = await revalidateMintContent(url)
    if (status === 'ok') {
      // Validated — clear any prior reap clock.
      await pool.query('UPDATE mints SET revalidated_at = NOW(), invalid_since = NULL WHERE url = $1', [url])
    } else if (status === 'not-a-mint') {
      invalid++
      // Start (or keep) the reap clock.
      await pool.query('UPDATE mints SET revalidated_at = NOW(), invalid_since = COALESCE(invalid_since, NOW()) WHERE url = $1', [url])
    } else {
      // Transiently unreachable — note the check ran, but do NOT advance the
      // reap clock and do NOT clear it (a repointed host that also goes down
      // shouldn't get a reprieve).
      await pool.query('UPDATE mints SET revalidated_at = NOW() WHERE url = $1', [url])
    }
  })))

  const reap = await pool.query(
    `DELETE FROM mints
     WHERE invalid_since IS NOT NULL
       AND invalid_since < NOW() - INTERVAL '${REVALIDATION_REAP_DAYS} days'`
  )
  const reaped = reap.rowCount ?? 0
  if (reaped > 0) {
    console.log(`[revalidate] reaped ${reaped} mint(s) serving non-Cashu content for ${REVALIDATION_REAP_DAYS}+ days`)
  }
  return { checked: urls.length, invalid, reaped }
}

/**
 * A network failure of ours (see VANTAGE_NETWORK_KINDS) held back by probeMintToDb: nothing is written until
 * the caller runs `commit()`. probeCycle.ts drops these when the cycle looks like a vantage outage of ours.
 */
export interface DeferredProbeFailure {
  url: string
  kind: ProbeErrorKind
  commit: () => Promise<void>
}

// A mint answering 429 to our probe is up but throttling us, so a few of those are skipped without a history row.
// A mint that keeps doing it for RATE_LIMITED_PROBES_BEFORE_FAILURE consecutive cycles (~1 h at the 5-minute cadence)
// is recorded as failed ('HTTP 429'): otherwise the last stored score and "online" state would stay frozen and
// look fresh for as long as the 429s last (a hostile mint answering 429 only to our IP, or a CDN rate-limiting it
// while the origin is down). In-memory: a restart only delays the failure by another hour.
export const RATE_LIMITED_PROBES_BEFORE_FAILURE = 12
const rateLimitedProbes = new Map<string, number>()

/**
 * With `onDeferFailure`, a failure caused by our own network (DNS, timeout, unreachable, TLS) is handed to it
 * instead of being recorded. Without it (discovery, submit) behaviour is unchanged.
 * With `inMaintenance` (probe cycle only) a failed check is dropped: the mint announced maintenance (maintenance.ts).
 */
// The count shown under Uptime (maintenanceWindows.ts recordExcusedCheck). A failed write only loses one count.
function countExcusedCheck(url: string): void {
  recordExcusedCheck(url).catch((err: unknown) => {
    if (process.env['NODE_ENV'] !== 'production') console.warn('[prober] excused-check count failed:', err)
  })
}

export async function probeMintToDb(
  url: string,
  onDeferFailure?: (f: DeferredProbeFailure) => void,
  inMaintenance = false,
): Promise<void> {
  const urlSafety = await checkUrlSafety(url)
  if (urlSafety === 'blocked') {
    if (process.env['NODE_ENV'] !== 'production') {
      console.warn('[prober] blocked unsafe URL:', url)
    }
    // No request is made, but the outcome is recorded: a mint whose host now resolves into a blocked range (DNS
    // repointed to a private address) is not reachable for us. Returning silently left its last "online" row, its
    // score and its place among the recommended mints frozen for good (audit run-4 follow-up). It does not start the
    // reap clock (invalid_since); pruneAbandonedMints removes it 90 days after its last successful probe.
    await recordProbeResult(url, {
      online: false, latencyMs: null, lastError: 'Blocked address', contactCount: null, nutTransition: null,
    })
    return
  }
  if (urlSafety === 'dns-error') {
    // DNS failure is not an SSRF attempt — record the mint as offline so
    // uptime history and the degraded flag remain accurate. Same path as every other
    // outcome: the stored score is recomputed and the down/up transition is detected.
    const recordDnsFailure = (): Promise<void> => recordProbeResult(url, {
      online: false, latencyMs: null, lastError: 'DNS resolution failed', contactCount: null, nutTransition: null,
    })
    if (inMaintenance) { countExcusedCheck(url); return } // announced maintenance (maintenance.ts): a failed check is not recorded
    if (onDeferFailure) onDeferFailure({ url, kind: 'dns', commit: recordDnsFailure })
    else await recordDnsFailure()
    return
  }

  const start = Date.now()
  let online = false
  let latencyMs: number | null = null
  let lastError: string | null = null
  let capturedErr: unknown = null
  let networkFailed = false
  let contactCount: number | null = null
  let nutTransition: 'lost' | 'restored' | null = null
  let lostNuts: string[] = []
  let rateLimitedOut = false

  try {
    let res = await safeFetch(`${url}/v1/info`, {
      timeoutMs: PROBE_TIMEOUT_MS,
      onError: (err) => { capturedErr = err },
    })

    // Retry once on network/DNS failure (res === null) — avoids false-positive offline
    if (res === null) {
      await new Promise<void>(r => setTimeout(r, 1000))
      capturedErr = null
      res = await safeFetch(`${url}/v1/info`, {
        timeoutMs: PROBE_TIMEOUT_MS,
        onError: (err) => { capturedErr = err },
      })
    }

    if (res && res.ok) {
      try {
        // stripNul: Postgres refuses U+0000, and one refused write froze every stored fact of the mint (audit run-6).
        const raw = stripNul(await readJsonLimited(res, RESPONSE_CAPS.mintInfo) as Record<string, unknown>)
        const nuts = raw['nuts'] !== null && typeof raw['nuts'] === 'object' ? raw['nuts'] as Record<string, unknown> : null
        if (nuts === null) {
          lastError = 'Invalid Cashu response'
        } else {
          online = true
          latencyMs = Date.now() - start
          const iconUrl = typeof raw['icon_url'] === 'string' && raw['icon_url'].startsWith('https://')
            ? raw['icon_url']
            : null
          const version = typeof raw['version'] === 'string' ? raw['version'].slice(0, MAX_VERSION_LENGTH) : null
          const tosUrl = typeof raw['tos_url'] === 'string' ? raw['tos_url'] : null
          const descriptionLong = typeof raw['description_long'] === 'string' ? raw['description_long'] : null
          // Reliability Score denominator — only mint-side NUTs in TRACKED_NUT_KEYS
          // count. A mint's own nuts object can also carry auth (21/22) and
          // payment-method (23/25/30) keys, which are real features but not
          // part of the NUT-support score; counting all of Object.keys(nuts)
          // previously let those inflate this component. Methodology 5: a NUT-04/05 the mint has
          // switched off ("disabled": true) does not count either (shared/nutSupport.ts isNutOffered).
          let nutCount = TRACKED_NUT_KEYS.filter(key => isNutOffered(nuts[key])).length
          // Methodology 10 (shared/nutV3Leaves.ts): on a mint whose active keysets are all keysets v3, a listed NUT-10
          // leaf stands in for NUT-11 / NUT-14. Only a mint that lists NUT-10 leaves costs the extra read; no mint
          // without keysets v3 is affected.
          if (listsNut10Leaves(nuts)) {
            const ks = await pool.query(
              `SELECT k.keyset_id FROM mint_keysets k JOIN mints m ON m.url = k.url
                WHERE k.url = $1 AND k.active AND m.keysets_checked_at IS NOT NULL
                  AND k.last_seen_at >= m.keysets_checked_at - INTERVAL '10 minutes'`,
              [url],
            )
            const activeIds = (ks.rows as Array<{ keyset_id: string }>).map(r => r.keyset_id)
            nutCount += v3LeafNutKeys(nuts, activeIds, key => isNutOffered(nuts[key])).length
          }
          const nameRaw = typeof raw['name'] === 'string' ? raw['name'].trim().slice(0, 100) : null
          const name = nameRaw && nameRaw.length > 0 ? nameRaw : null

          const contactArr = (Array.isArray(raw['contact']) ? raw['contact'] : [])
            .filter((c): c is { method: string; info?: unknown } => typeof c === 'object' && c !== null)
          // Methodology 9: only entries whose value is recognised count (contactChecks.ts scoreContactCount, format rules only).
          contactCount = scoreContactCount(contactArr)
          // Raw "nostr" contact strings (bounded) — read back only to tell the operator's reviews apart.
          const contactNostr = contactArr
            .filter(c => c.method === 'nostr' && typeof c.info === 'string')
            .slice(0, 10)
            .map(c => (c.info as string).trim().slice(0, 300))

          // NUT-06 `urls`: does the mint advertise a Tor (.onion) address? Only the boolean is kept, never the address.
          const urlsArr = Array.isArray(raw['urls']) ? raw['urls'] : []
          const hasOnion = urlsArr.some(u => {
            if (typeof u !== 'string') return false
            try { return new URL(u).hostname.toLowerCase().endsWith('.onion') } catch { return false }
          })

          const storedRes = await pool.query('SELECT version, pubkey, nuts_limits, contact_checks FROM mints WHERE url = $1', [url])
          const storedVersion = storedRes.rows[0]?.version as string | null
          const storedPubkey = (storedRes.rows[0]?.pubkey as string | null) ?? null
          const storedNuts = storedRes.rows[0]?.nuts_limits
          const storedContactChecks = storedRes.rows[0]?.contact_checks
          const previousNuts = storedNuts !== null && typeof storedNuts === 'object' ? storedNuts as Record<string, unknown> : null
          nutTransition = nutLossTransition(previousNuts, nuts)
          lostNuts = lostWatchedNuts(previousNuts, nuts)

          // NUT-06 mint identity pubkey — see mintPubkey.ts. A probe with no
          // pubkey (or an invalid one) must not wipe a previously-good stored
          // value, hence COALESCE below like every other metadata column. A
          // genuine change (mint rotated its key) is overwritten and logged
          // once — never treated as "this is now an alias of the old key".
          const pubkey = normalizeMintPubkey(raw['pubkey'])
          if (pubkey !== null && storedPubkey !== null && pubkey !== storedPubkey) {
            console.log(`[probe] pubkey changed for ${url}`)
          }

          const { units, mintMethods, meltMethods } = parseMintMethods(nuts)
          const maxArrayLength = maxArrayLengthOf(raw['max_array_length'])

          await pool.query(
            `UPDATE mints SET
              name             = COALESCE($1, name),
              icon_url         = COALESCE($2, icon_url),
              version          = COALESCE($3, version),
              nut_count        = COALESCE($4, nut_count),
              tos_url          = COALESCE($5, tos_url),
              description_long = COALESCE($6, description_long),
              nuts_limits      = COALESCE($7::jsonb, nuts_limits),
              units            = COALESCE($9::jsonb, units),
              mint_methods     = COALESCE($10::jsonb, mint_methods),
              melt_methods     = COALESCE($11::jsonb, melt_methods),
              pubkey           = COALESCE($13, pubkey),
              -- not COALESCE'd (successful probes only): the operator's listed keys can be removed
              contact_nostr    = $14::jsonb,
              -- not COALESCE'd: 0 is a meaningful value here (mint publishes no
              -- contact methods), and this line only runs on a successful probe
              contact_count    = $12,
              -- successful probes only, like contact_nostr: the mint's own current answer
              has_onion        = $15,
              -- last published NUT-06 contacts (method + info, max 10). Overwritten every successful probe.
              last_contacts    = $16::jsonb,
              last_contacts_at = NOW(),
              -- successful probes only, not COALESCE'd: the mint's own current answer (it can drop the field)
              max_array_length = $17
            WHERE url = $8`,
            [
              name, iconUrl, version, nutCount, tosUrl, descriptionLong, JSON.stringify(nuts), url,
              units !== null ? JSON.stringify(units) : null,
              mintMethods !== null ? JSON.stringify(mintMethods) : null,
              meltMethods !== null ? JSON.stringify(meltMethods) : null,
              contactCount,
              pubkey,
              JSON.stringify(contactNostr),
              hasOnion,
              JSON.stringify(extractLastContacts(raw['contact'])),
              maxArrayLength,
            ]
          )

          if (version !== null && version !== storedVersion) {
            await pool.query(
              `INSERT INTO mint_version_history (url, version, first_seen_at)
               VALUES ($1, $2, NOW())
               ON CONFLICT (url, version) DO NOTHING`,
              [url, version]
            )
          }

          // Mint change log (mintChanges.ts): compares the body fetched above, no extra request. Isolated: it never throws
          // and never touches the probe result.
          await recordInfoObservation(url, raw)

          // Contact checks (contactChecks.ts): facts about the contact entries of the body fetched above, no extra request to
          // the mint. Deliberately NOT awaited: DNS work is queued and best effort, and it never rejects, so it cannot slow
          // the probe or change its result, the score, the status or a notification.
          queueContactChecks(url, raw['contact'], storedContactChecks)
        }
      } catch { lastError = 'Invalid JSON response' }

      // Geo-IP lookup — isolated so errors never affect probe result or lastError.
      // Skipped in allowlist mode: it sends the mint's resolved IP to ipinfo.io.
      if (online && !isAllowlistMode()) {
        try {
          const locRow = await pool.query('SELECT server_location FROM mints WHERE url = $1', [url])
          const currentLoc = locRow.rows[0]?.server_location as string | null | undefined
          if (currentLoc == null) {
            const geo = await lookupGeo(url)
            if (geo !== null) {
              if (geo.location !== null) await pool.query('UPDATE mints SET server_location = $1 WHERE url = $2', [geo.location, url])
              await storeNetwork(url, geo)
            }
          }
        } catch (err) {
          console.error('[geo] db error during location update:', err)
        }
      }
    } else if (res && res.status === 429) {
      // Rate-limited — mint is up, just throttling us. Skip this probe cycle
      // entirely rather than recording a false-positive offline, but only for a bounded number of cycles.
      const n = (rateLimitedProbes.get(url) ?? 0) + 1
      if (n < RATE_LIMITED_PROBES_BEFORE_FAILURE) {
        rateLimitedProbes.set(url, n)
        return
      }
      rateLimitedOut = true
      lastError = 'HTTP 429'
    } else if (res && [502, 503, 504].includes(res.status)) {
      // Likely a transient server-side blip (restart/deploy) — retry once
      // before concluding the mint is offline.
      await new Promise<void>(r => setTimeout(r, 2000))
      const retryRes = await safeFetch(`${url}/v1/info`, {
        timeoutMs: PROBE_TIMEOUT_MS,
        onError: (err) => { capturedErr = err },
      })
      if (retryRes && retryRes.ok) {
        try {
          const raw = await readJsonLimited(retryRes, RESPONSE_CAPS.mintInfo) as Record<string, unknown>
          const nuts = raw['nuts'] !== null && typeof raw['nuts'] === 'object' ? raw['nuts'] as Record<string, unknown> : null
          if (nuts === null) {
            lastError = 'Invalid Cashu response'
          } else {
            online = true
            latencyMs = Date.now() - start
          }
        } catch { lastError = 'Invalid JSON response' }
      } else if (retryRes && !retryRes.ok) {
        lastError = `HTTP ${retryRes.status}`
      } else {
        lastError = classifyFetchError(capturedErr)
        networkFailed = true
      }
    } else if (res && !res.ok) {
      lastError = `HTTP ${res.status}`
    } else {
      lastError = classifyFetchError(capturedErr)
      networkFailed = true
    }
  } catch {
    lastError = 'Unreachable'
  }
  if (!rateLimitedOut) rateLimitedProbes.delete(url)

  // Announced maintenance of this mint (maintenance.ts, methodology 11): a failed check inside the window or its grace
  // period is not recorded at all (no history row, no score change, no offline DM). A check that answers is recorded.
  if (!online && inMaintenance) { countExcusedCheck(url); return }
  if (!online && networkFailed && onDeferFailure) {
    onDeferFailure({
      url,
      kind: classifyProbeFailure({ networkLabel: lastError }),
      commit: () => recordProbeResult(url, { online, latencyMs, lastError, contactCount, nutTransition, lostNuts }),
    })
    return
  }
  await recordProbeResult(url, { online, latencyMs, lastError, contactCount, nutTransition, lostNuts })
}

interface ProbeResult {
  online: boolean
  latencyMs: number | null
  lastError: string | null
  contactCount: number | null
  nutTransition: 'lost' | 'restored' | null
  /** NUT-04 / NUT-05 keys lost on this probe (the nut_loss DM names them). */
  lostNuts?: string[]
}

/**
 * The uptime inputs of the score (methodology 7): the 24-hour percentage plus, from the stored probes of the last
 * 30 days (the row just inserted included), the share of successful ones, the number of outages and the longest one.
 * The outage blocks are the ones /api/mints/outages lists (summarizeOutages: two or more failed probes in a row), so
 * the History tab and the score count the same thing. A mint tracked for less than 30 days is measured on what exists.
 */
export async function uptimeInputFor(url: string, uptimePct24h: number, online: boolean, now: number): Promise<UptimeInput> {
  const res = await pool.query(
    `SELECT online, checked_at FROM mint_history
     WHERE url = $1 AND checked_at > NOW() - INTERVAL '${UPTIME_WINDOW_DAYS} days'
     ORDER BY checked_at ASC`,
    [url]
  )
  const rows = res.rows as OutageRow[]
  const total = rows.length
  const onlineCount = rows.reduce((n, r) => n + (r.online ? 1 : 0), 0)
  const outages = summarizeOutages(rows, now)
  return {
    pct24h: uptimePct24h,
    pct30d: total === 0 ? (online ? 100 : 0) : Math.round((onlineCount / total) * 100),
    pct30dExact: total === 0 ? (online ? 100 : 0) : exactPct(onlineCount, total),
    outageCount30d: outages.outageCount,
    longestOutageMs30d: outages.longestOutageMs,
    ongoingOutage: outages.ongoing,
  }
}

async function recordProbeResult(url: string, result: ProbeResult): Promise<void> {
  const { online, latencyMs, lastError, contactCount, nutTransition, lostNuts } = result
  // Snapshot the previous state before inserting the new row, so a
  // down/up transition can be detected. No prior row (first-ever probe of
  // this mint) means nothing to compare against — skip detection entirely.
  const prevRow = await pool.query(
    'SELECT online FROM mint_history WHERE url = $1 ORDER BY checked_at DESC LIMIT 1',
    [url]
  )
  const previousOnline: boolean | null = prevRow.rows.length > 0 ? (prevRow.rows[0].online as boolean) : null
  // Start of the running outage (its first failed probe), for the up/down DM text. Only read after a failure.
  let outageSince: Date | null = null
  if (previousOnline === false && isNotificationServiceEnabled()) {
    try {
      const r = await pool.query(
        `SELECT min(checked_at) AS since FROM mint_history
          WHERE url = $1 AND NOT online
            AND checked_at > COALESCE((SELECT max(checked_at) FROM mint_history WHERE url = $1 AND online), '-infinity'::timestamptz)`,
        [url],
      )
      const v = r.rows[0]?.since as Date | string | null | undefined
      outageSince = v ? new Date(v) : null
    } catch { /* the DM then says it without a time */ }
  }

  const histInsert = await pool.query(
    `INSERT INTO mint_history (url, online, latency_ms, checked_at)
     VALUES ($1, $2, $3, NOW())
     RETURNING id`,
    [url, online, latencyMs]
  )
  const histId: number | undefined = histInsert.rows[0]?.id as number | undefined

  // Maintain `invalid_since` — the marker revalidateMints() reaps on. A probe
  // that REACHES the host but gets something that isn't the Cashu mint API
  // (a 4xx, or a 200 whose body has no `nuts` object) is the signature of a URL
  // repointed to a non-mint host after it first passed validation. Network
  // errors / 5xx / timeouts are transient and must NOT advance the reap clock.
  if (online) {
    await pool.query('UPDATE mints SET invalid_since = NULL, last_online_at = NOW() WHERE url = $1', [url])
  } else if (
    lastError === 'Invalid Cashu response' ||
    lastError === 'Invalid JSON response' ||
    (/^HTTP 4\d\d$/.test(lastError ?? '') && lastError !== 'HTTP 429')
  ) {
    await pool.query('UPDATE mints SET invalid_since = COALESCE(invalid_since, NOW()) WHERE url = $1', [url])
  }

  // Up/down DMs (nostrService.notifySubscribers): 'down' on every probe that CONFIRMS an outage (this and the
  // previous probe failed: the 2-probe rule of the History tab and the score, so a single failed probe sends
  // nothing; repeated while the outage lasts so a DM held back by the cooldown still goes out), 'up' on the first
  // success after a failure (only subscribers who were told 'down' get it).
  if (previousOnline !== null && isNotificationServiceEnabled()) {
    let direction: 'down' | 'up' | null = null
    if (previousOnline === false && online === false) direction = 'down'
    else if (previousOnline === false && online === true) direction = 'up'
    if (direction !== null) {
      // Fire-and-forget: notifySubscribers has its own internal try/catch and
      // never throws, so this can't block or serialize with the next probe.
      void notifySubscribers(url, direction, new Date(), { since: outageSince, cause: lastError }).catch(err => {
        console.error('[notify] unhandled notifySubscribers error for %s:', url, err)
      })
    }
  }

  if (isNotificationServiceEnabled()) {
    if (nutTransition === 'lost') applyAlertCondition(url, 'nut_loss', 'active', { lostNuts: lostNuts ?? null })
    else if (nutTransition === 'restored') applyAlertCondition(url, 'nut_loss', 'clear')
  }

  try {
    const statsRes = await pool.query(
      `SELECT
        m.nut_count, m.version, m.contact_count,
        m.audit_cz_total, m.audit_cz_blamed, m.audit_cz_fetched_at,
        m.audit_cz_long_total, m.audit_cz_long_blamed, m.audit_cz_long_days, m.audit_cz_long_wd_total, m.audit_cz_long_wd_ok,
        m.audit_imf, m.audit_imf_fetched_at,
        m.discovered_at,
        -- Methodology 13: our own quote checks of the last 7 days (quoteCheck.ts), the audit fallback.
        (SELECT COUNT(*)::int FROM mint_quote_checks q WHERE q.url = $1 AND q.checked_at > NOW() - INTERVAL '7 days') AS quote_total,
        (SELECT COUNT(*)::int FROM mint_quote_checks q WHERE q.url = $1 AND q.ok AND q.checked_at > NOW() - INTERVAL '7 days') AS quote_ok,
        COUNT(h.online) AS total,
        COALESCE(SUM(CASE WHEN h.online THEN 1 ELSE 0 END), 0) AS online_count
       FROM mints m
       LEFT JOIN mint_history h
         ON h.url = m.url AND h.checked_at > NOW() - INTERVAL '24 hours'
       WHERE m.url = $1
       GROUP BY m.nut_count, m.version, m.contact_count, m.audit_cz_total, m.audit_cz_blamed, m.audit_cz_fetched_at,
                m.audit_cz_long_total, m.audit_cz_long_blamed, m.audit_cz_long_days, m.audit_cz_long_wd_total, m.audit_cz_long_wd_ok, m.audit_imf, m.audit_imf_fetched_at, m.discovered_at`,
      [url]
    )
    const row = statsRes.rows[0]
    if (row) {
      const total = Number(row.total)
      const onlineCount = Number(row.online_count)
      const uptimePct = total === 0
        ? (online ? 100 : 0)
        : Math.round((onlineCount / total) * 100)
      // A failed probe never reaches /v1/info, so it learns nothing about the
      // mint's contact methods (contactCount stays null). Falling back to the
      // stored value keeps a temporarily-unreachable mint from also losing its
      // contact points on top of its uptime points — the metadata didn't change,
      // only our ability to read it did.
      const effectiveContactCount = contactCount ?? Number(row.contact_count ?? 0)
      const latestVersions = await getLatestVersionsMap()
      // One `now` for the score and its breakdown, written in the same UPDATE (scoreBreakdown.ts).
      const scoreNow = Date.now()
      const uptimeInput = await uptimeInputFor(url, uptimePct, online, scoreNow)
      const quotes = { ok: row.quote_ok as number | null, total: row.quote_total as number | null }
      // Methodology 17: cashu.info and IMF added up (auditBoth.ts).
      const auditInput = { quotes, ...combineAudits({
        blamed: row.audit_cz_blamed as number | null,
        total: row.audit_cz_total as number | null,
        fetchedAt: row.audit_cz_fetched_at as Date | string | null,
        long: {
          blamed: row.audit_cz_long_blamed as number | null,
          total: row.audit_cz_long_total as number | null,
          days: row.audit_cz_long_days as number | null,
          withdrawals: row.audit_cz_long_wd_total as number | null,
          withdrawalsOk: row.audit_cz_long_wd_ok as number | null,
        },
      }, readImfSums(row.audit_imf), row.audit_imf_fetched_at as Date | string | null, quotes, uptimeInput.ongoingOutage, scoreNow) }
      const reliabilityScore = computeServerReliabilityScore(
        uptimeInput,
        row.nut_count as number | null,
        row.version as string | null,
        effectiveContactCount,
        auditInput,
        latestVersions,
        row.discovered_at as string | null,
        scoreNow,
      )
      const breakdown = computeScoreBreakdown(
        uptimeInput, row.nut_count as number | null, row.version as string | null, effectiveContactCount,
        auditInput, latestVersions, row.discovered_at as string | null, scoreNow,
      )
      await pool.query(
        `UPDATE mints SET last_reliability_score = $1, last_error = $2, score_breakdown = $4::jsonb WHERE url = $3`,
        [reliabilityScore, lastError, url, JSON.stringify(breakdown)]
      )
      if (isNotificationServiceEnabled()) {
        const swapsTotal = row.audit_cz_total === null ? null : Number(row.audit_cz_total)
        const swapsFailed = row.audit_cz_blamed === null ? null : Number(row.audit_cz_blamed)
        applyAlertCondition(url, 'mint_melt', mintMeltCondition(
          row.audit_cz_total as number | null,
          row.audit_cz_blamed as number | null,
          row.audit_cz_fetched_at as Date | string | null,
        ), { swaps: swapsTotal !== null && swapsFailed !== null ? { failed: swapsFailed, total: swapsTotal } : null })
        // Only a successful probe says anything about the version the mint runs right now. The DM names only
        // the family (our label for it) and the newest release from our catalog, never the mint's version text.
        if (online) {
          const version = row.version as string | null
          const split = version ? splitVersionString(version) : null
          const family = split ? canonicalSoftwareName(split.software) : null
          const latest = family ? latestVersions?.[family] : undefined
          // Minor releases behind, counted only within the same major (a number, never the mint's text).
          const parsed = split ? parseVersion(split.versionNumber) : null
          const behind = latest && parsed && parsed.major === latest.major ? latest.minor - parsed.minor : null
          applyAlertCondition(url, 'version_outdated', versionCondition(version, latestVersions),
            { software: family && latest ? { family, latest, behind } : null })
        }
      }
      if (histId !== undefined) {
        await pool.query(
          `UPDATE mint_history SET reliability_score = $1 WHERE id = $2`,
          [reliabilityScore, histId]
        )
      }
    }
  } catch { /* ignore reliability score errors */ }
}

export async function pruneOldHistory(): Promise<void> {
  await pool.query(
    `DELETE FROM mint_history
     WHERE checked_at < NOW() - INTERVAL '${RETENTION_DAYS} days'`
  )
}

export async function getKnownMints(): Promise<string[]> {
  const res = await pool.query('SELECT url FROM mints')
  return res.rows.map(r => r.url as string)
}

export async function upsertMint(url: string, name?: string, isKnown = false): Promise<void> {
  await pool.query(
    `INSERT INTO mints (url, name, is_known)
     VALUES ($1, $2, $3)
     ON CONFLICT (url) DO UPDATE SET
       name = COALESCE(EXCLUDED.name, mints.name),
       is_known = mints.is_known OR EXCLUDED.is_known`,
    [url, name ?? null, isKnown]
  )
}
