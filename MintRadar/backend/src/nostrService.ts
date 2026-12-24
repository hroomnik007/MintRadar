import { nip19, nip17, getPublicKey, finalizeEvent } from 'nostr-tools'
// SimplePool and useWebSocketImplementation are deliberately both imported from
// the 'nostr-tools/pool' subpath rather than the root 'nostr-tools' package.
// The two entry points are separate compiled bundles with their own
// module-scoped `_WebSocket` variable — the root package's SimplePool has no
// wiring to the useWebSocketImplementation() exported by 'nostr-tools/pool'
// (and vice versa), so calling useWebSocketImplementation() while importing
// SimplePool from the other entry point would silently have no effect on the
// pool actually used below. Verified against node_modules/nostr-tools's
// compiled output (lib/cjs/index.js's SimplePool captures its own _WebSocket2
// at module-load time and exposes no setter; lib/cjs/pool.js's SimplePool
// reads the _WebSocket useWebSocketImplementation() mutates).
import { SimplePool, useWebSocketImplementation } from 'nostr-tools/pool'
import type { Event as NostrEvent } from 'nostr-tools'
import { RelayWebSocket } from './wsPolyfill.js'
import type { ClientRequestArgs } from 'http'
import pLimit from 'p-limit'
import { pool } from './db.js'
import { safeLookup, isWellFormedMintUrl, isAllowedRelayPort } from './ssrf.js'
import { reserveDmSlot, releaseDmSlot, resetSummaryFlag, type DmSlot } from './dmQuota.js'
import { maintenanceWindowText } from './shared/maintenanceRules.js'
import {
  ALERT_COOLDOWN_HOURS, CHANGE_DM_COOLDOWN_HOURS, MAINTENANCE_DM_COOLDOWN_HOURS, CLEAR_PROBES_TO_REARM, DM_CAP_SUMMARY_TEXT, TEST_DM_TEXT, UPDOWN_COOLDOWN_MINUTES, type AlertKind,
} from './notificationLimits.js'

// Always install the 'ws' package as globalThis.WebSocket, even on Node
// versions (22+) that ship a native undici WebSocket. The root 'nostr-tools'
// SimplePool used by discovery.ts / reviewsSync.ts reads globalThis.WebSocket
// directly, and undici's native implementation has a known bug where a failed
// relay connection recurses through its close/error handling and crashes the
// process with "RangeError: Maximum call stack size exceeded" — 'ws' does not
// have this bug. Previously guarded by `if (!globalThis.WebSocket)`, which was
// only true on Node 20; the guard silently stopped firing once the Dockerfile
// moved to node:22-alpine, leaving the buggy native implementation in place.
// (same pattern as discovery.ts / index.ts's nostr-reviews endpoint).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
;(globalThis as any).WebSocket = RelayWebSocket

// DNS-rebinding TOCTOU fix: relay URLs stored on subscribe are SSRF-checked
// once (checkWsUrlSafety in index.ts), but nostr-tools' SimplePool otherwise
// opens `new WebSocket(url)` at publish time with no re-validation — a
// low-TTL domain could repoint to an internal address between subscribe and
// the next notification. `ws` forwards unrecognized constructor options
// straight through to the underlying `http`/`https`/`net`/`tls` connect
// (see initAsClient in ws/lib/websocket.js), which accepts the same `lookup`
// option undici's Agent uses in ssrf.ts — so pinning DNS resolution at
// connect time works here exactly like it does for HTTPS probing. This is
// installed as the nostr-tools-wide WebSocket implementation (there is no
// per-relay hook on SimplePool), so it applies to every relay connection the
// backend makes, closing the gap for good rather than just narrowing it.
class DnsPinnedWebSocket extends RelayWebSocket {
  constructor(address: string | URL, protocols?: string | string[]) {
    super(address, protocols, { lookup: safeLookup } as ClientRequestArgs)
  }
}
// Not a React hook — the react-hooks plugin flags this purely because of the "use" name
// prefix nostr-tools chose for this function.
// eslint-disable-next-line react-hooks/rules-of-hooks
useWebSocketImplementation(DnsPinnedWebSocket)

// Broader relay set for BROADCASTING kind:0/30023 identity + article events
// (publishServiceProfile/publishLongFormArticle below) — deliberately wider
// than the frontend's 4-relay fast-bootstrap META_RELAYS (client.ts), not
// meant to mirror it. That list was trimmed 2026-09-02 (commit dc43304) for
// login-path latency (a *read*, gated by the slowest relay's connect+EOSE);
// this one runs infrequently (startup + once/day, or on-demand) and cares
// about propagation reach, not latency, so it was deliberately left alone —
// see dc43304's own commit message, which scoped that change to the frontend
// only and documented it as an exception, not a rename of a shared list.
export const META_RELAYS = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://purplepag.es',
  'wss://relay.primal.net',
  'wss://relay.snort.social',
  'wss://offchain.pub',
  'wss://nostr-pub.wellorder.net',
  'wss://nostr.bitcoiner.social',
  'wss://nostr.cypherpunk.today',
]

/** Our own relay. Its write policy accepts any kind from the service key (deploy/strfry/privileged-pubkeys.txt). */
export const OWN_RELAY = 'wss://nostr.mintradar.org'

/** Where the service account's profile (kind:0) and relay list (kind:10002) go: our own relay (since 2026-12-01, so a
 *  reader of an article there also finds its author) and META_RELAYS. */
export const SERVICE_PROFILE_RELAYS: readonly string[] = [OWN_RELAY, ...META_RELAYS]

// Relays for NIP-23 long-form articles (kind:30023, publishLongFormArticle): our own relay (since 2026-12-01; before,
// no article reached it because it was in no list) plus META_RELAYS without purplepag.es, which keeps only
// profile/relay-list kinds and failed every Learn article publish (2026-10-28: none of the five modules was stored
// there). kind:0 and DMs keep their own lists.
export const LONGFORM_RELAYS: readonly string[] = [OWN_RELAY, ...META_RELAYS.filter(url => url !== 'wss://purplepag.es')]

// Mirrors the frontend's NOTIFICATION_RELAYS (src/hooks/useWatchlistNotifications.ts)
// — same no-workspace caveat as above. Used as the fallback/redundancy set unioned
// with each subscriber's own stored relays when delivering a DM.
// `relay.nostr.band` removed 2026-09-20 — see the frontend array's comment.
// `pyramid.fiatjaf.com` / `nostr.lopp.social` removed 2026-09-23 — see the frontend array's
// comment (same measured 0-yield/restricted-write findings).
const NOTIFICATION_RELAYS = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://purplepag.es',
  'wss://relay.primal.net',
  'wss://relay.snort.social',
  'wss://offchain.pub',
  'wss://nostr-pub.wellorder.net',
  'wss://nostr.bitcoiner.social',
  'wss://nostr.mom',
  'wss://nostr.oxtr.dev',
  'wss://relay.mostr.pub',
  'wss://relay.noswhere.com',
  'wss://nostr.cypherpunk.today',
]

const RELAY_PUBLISH_TIMEOUT_MS = 5_000
// Per-direction cooldown: at most one down-alert and one up-alert per subscriber
// per mint per hour (UPDOWN_COOLDOWN_MINUTES, notificationLimits.ts). Enforced
// atomically in SQL (see notifySubscribers).
const COOLDOWN_MINUTES = UPDOWN_COOLDOWN_MINUTES

let serviceSecretKey: Uint8Array | null = null

const rawNsec = process.env['NOTIFICATION_SERVICE_NSEC']
if (!rawNsec) {
  console.warn('[notify-service] NOTIFICATION_SERVICE_NSEC not set — notification sending disabled')
} else {
  try {
    const decoded = nip19.decode(rawNsec)
    if (decoded.type !== 'nsec') {
      console.warn('[notify-service] NOTIFICATION_SERVICE_NSEC is not a valid nsec — notification sending disabled')
    } else {
      serviceSecretKey = decoded.data
      const servicePubkeyHex = getPublicKey(serviceSecretKey)
      console.log(`[notify-service] service identity loaded (pubkey ${servicePubkeyHex.slice(0, 8)}…)`)
    }
  } catch {
    console.warn('[notify-service] NOTIFICATION_SERVICE_NSEC failed to decode — notification sending disabled')
  }
}

export function isNotificationServiceEnabled(): boolean {
  return serviceSecretKey !== null
}

/** Hex public key of the service account, or null when no key is configured (monthly report naddr links). */
export function getServicePubkeyHex(): string | null {
  return serviceSecretKey ? getPublicKey(serviceSecretKey) : null
}

// Short-lived SimplePool: create → publish → allSettled with a per-relay
// timeout → destroy. Matches the existing backend pattern (discovery.ts),
// not the frontend's long-lived backoff-patched singleton (pool.ts), which
// solves a different problem.
/** One relay's answer to a publish: its URL, whether it accepted the event, and the relay's OK message or the
 *  rejection / timeout / connection reason (one line, capped at RELAY_REASON_MAX_CHARS). */
export interface RelayPublishResult { relay: string; ok: boolean; message: string }
export interface RelayPublishSummary { succeeded: number; failed: number; results: RelayPublishResult[] }

export const RELAY_REASON_MAX_CHARS = 160

export function relayReason(value: unknown): string {
  const raw = value instanceof Error ? (value.message || value.name) : typeof value === 'string' ? value : ''
  const text = raw.replace(/\s+/g, ' ').trim()
  return text.length > RELAY_REASON_MAX_CHARS ? `${text.slice(0, RELAY_REASON_MAX_CHARS - 1)}…` : text
}

// `succeeded` / `failed` are unchanged for the existing callers; `results` adds the per-relay outcome, in the
// order of `relays`.
export async function publishToRelays(relays: readonly string[], event: NostrEvent): Promise<RelayPublishSummary> {
  const nostrPool = new SimplePool()
  try {
    const pubs = nostrPool.publish([...relays], event)
    const settled = await Promise.allSettled(
      pubs.map(p =>
        Promise.race([
          p,
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), RELAY_PUBLISH_TIMEOUT_MS)),
        ])
      )
    )
    const results: RelayPublishResult[] = settled.map((r, i) => ({
      relay: relays[i] ?? '',
      ok: r.status === 'fulfilled',
      message: r.status === 'fulfilled' ? relayReason(r.value) : (relayReason(r.reason) || 'unknown error'),
    }))
    const succeeded = results.filter(r => r.ok).length
    return { succeeded, failed: results.length - succeeded, results }
  } finally {
    nostrPool.destroy()
  }
}

/** Extra log lines for a profile publish: one line with the relays that accepted (host only, or "none"), then one
 *  "<host> rejected: <message>" line per relay that did not. Only the relay host and the already collapsed and capped
 *  `message` (relayReason) are used, never keys or the event. A summary without `results` gives no lines. */
export function profilePublishLogLines(summary: { results?: RelayPublishResult[] }): string[] {
  const results = summary.results
  if (!results) return []
  const host = (relay: string): string => relay.replace(/^wss?:\/\//, '')
  const accepted = results.filter(r => r.ok).map(r => host(r.relay))
  const lines = [`accepted by: ${accepted.length > 0 ? accepted.join(', ') : 'none'}`]
  for (const r of results) {
    if (!r.ok) lines.push(`${host(r.relay)} rejected: ${r.message || 'no reason given'}`)
  }
  return lines
}

// The service account's NIP-65 relay list (kind:10002): where its long-form articles (Learn modules, monthly reports)
// can be found, so clients that follow the outbox model look there. Our own relay, then relays that held the articles
// when checked (2026-12-01: nos.lol, offchain.pub, nostr.bitcoiner.social had both report articles). Not relay.damus.io
// (refuses this server) and not relay.primal.net (timed out on every write of the November article and never stored
// it). No read/write marker: both.
export const SERVICE_RELAY_LIST: readonly string[] = [
  OWN_RELAY,
  'wss://nos.lol',
  'wss://offchain.pub',
  'wss://nostr.bitcoiner.social',
]

/** Publishes SERVICE_RELAY_LIST as the service account's kind:10002 to SERVICE_PROFILE_RELAYS (purplepag.es keeps
 *  relay lists). Called by publishServiceProfile, so it is refreshed with the profile. */
export async function publishServiceRelayList(): Promise<void> {
  if (!serviceSecretKey) return
  try {
    const event = finalizeEvent(
      { kind: 10002, content: '', tags: SERVICE_RELAY_LIST.map(url => ['r', url]), created_at: Math.floor(Date.now() / 1000) },
      serviceSecretKey
    )
    const summary = await publishToRelays(SERVICE_PROFILE_RELAYS, event)
    console.log(`[notify-service] published kind:10002 relay list (${summary.succeeded} succeeded, ${summary.failed} failed)`)
  } catch (err) {
    console.error('[notify-service] kind:10002 publish error:', err)
  }
}

// Publishes the "MintRadar Alerts" kind:0 profile, then the relay list (kind:10002). Called once at startup
// and re-published daily (cron.ts) since both are cheap, idempotent
// replaceable events — keeps them fresh on relays with short retention.
export async function publishServiceProfile(): Promise<void> {
  if (!serviceSecretKey) return
  try {
    const event = finalizeEvent(
      {
        kind: 0,
        content: JSON.stringify({
          name: 'MintRadar Alerts',
          // Owner 2026-12-01: names all three things the account publishes (DM alerts, monthly reports, Learn guides).
          about: 'Cashu mint alerts, monthly reports and guides from mintradar.org.',
          website: 'https://mintradar.org',
          picture: 'https://mintradar.org/profile/radar-512.png',
          // 1500 x 500 (3 : 1), owner choice 2026-12-01 (variant C, ~/Claude/refs/mintradar-profile-banner-1201). A new
          // picture gets a new file name: /profile/ is served immutable for a year and clients cache by path.
          banner: 'https://mintradar.org/profile/banner-alerts-1500x500.png',
        }),
        tags: [],
        created_at: Math.floor(Date.now() / 1000),
      },
      serviceSecretKey
    )
    const summary = await publishToRelays(SERVICE_PROFILE_RELAYS, event)
    console.log(`[notify-service] published kind:0 profile (${summary.succeeded} succeeded, ${summary.failed} failed)`)
    for (const line of profilePublishLogLines(summary)) console.log(`[notify-service] ${line}`)
  } catch (err) {
    console.error('[notify-service] kind:0 publish error:', err)
  }
  await publishServiceRelayList()
}

// Publishes a NIP-23 long-form article (kind:30023). `identifier` is the
// event's `d` tag — publishing again with the same identifier replaces the
// previous version on relays that honor replaceable events, so this is safe
// to re-run for edits. Short-lived-pool publish pattern as
// publishServiceProfile, to LONGFORM_RELAYS unless `relays` is given. Returns
// the signed event too, so a caller can retry the failed relays with the same
// event (publishToRelays) instead of signing a new version. The failed relays
// and their reasons are in `results` (publishLearnModules.ts prints them).
export async function publishLongFormArticle(
  params: {
    identifier: string
    title: string
    content: string
    summary?: string
    /** More tags after d / title / published_at / summary (monthly reports: r, t). */
    extraTags?: readonly string[][]
  },
  relays: readonly string[] = LONGFORM_RELAYS,
): Promise<RelayPublishSummary & { event: NostrEvent }> {
  if (!serviceSecretKey) throw new Error('NOTIFICATION_SERVICE_NSEC not configured — cannot publish')

  const tags: string[][] = [
    ['d', params.identifier],
    ['title', params.title],
    ['published_at', String(Math.floor(Date.now() / 1000))],
  ]
  if (params.summary) tags.push(['summary', params.summary])
  for (const t of params.extraTags ?? []) tags.push([...t])

  const event = finalizeEvent(
    {
      kind: 30023,
      content: params.content,
      tags,
      created_at: Math.floor(Date.now() / 1000),
    },
    serviceSecretKey
  )
  const summary = await publishToRelays(relays, event)
  console.log(`[nostr-service] published kind:30023 "${params.identifier}" (${summary.succeeded} succeeded, ${summary.failed} failed)`)
  return { ...summary, event }
}

// ---------------------------------------------------------------------------
// DM text. EVERY notification text (down, up and the three "More alerts") is built ONLY from a fixed
// template, the hostname of the mint (validated by isWellFormedMintUrl's hostname rules), facts from our own
// probes and catalog (DmFacts, reduced to fixed words and numbers) and a link https://mintradar.org/mint/<host>
// (a mint at its host root) or https://mintradar.org/mint/<encodeURIComponent(mint url)>. The mint's name, version, MOTD, error
// texts and the raw URL (path, query, fragment) are mint-controlled and never reach a DM, so a hostile
// mint cannot put its own sentences, links, nostr: references or @mentions into a message signed by
// the MintRadar service key. The only "://" in a DM is the one in "https://mintradar.org/".
// ---------------------------------------------------------------------------
export type { AlertKind }
export type DmKind = 'down' | 'up' | AlertKind

const MINTRADAR_ORIGIN = 'https://mintradar.org'
const FALLBACK_HOSTNAME = 'A watched mint'

/**
 * Facts a DM may state (2026-12-10 texts). All of them come from MintRadar's own probes and catalog, never from
 * mint-supplied text, and every one is reduced to a fixed vocabulary or plain numbers in buildDmText:
 * `cause` is our own probe error label (prober.ts) mapped through DM_CAUSES, `software.family` goes through
 * DM_SOFTWARE_LABELS, `software.latest` must be major.minor numbers, counts must be small integers.
 */
export interface DmFacts {
  /** The probe time the DM is about (defaults to now). */
  at?: Date
  /** down / up: the first failed probe of the outage. */
  since?: Date | null
  /** down: our label of the latest failure (prober.ts lastError). */
  cause?: string | null
  /** mint_melt: test swaps of the last 7 days that failed on the mint's side, of all. */
  swaps?: { failed: number; total: number } | null
  /** nut_loss: which of NUT-04 / NUT-05 the mint stopped supporting. */
  lostNuts?: readonly string[] | null
  /** version_outdated: the software family and the newest release in our catalog. */
  software?: { family: string; latest: { major: number; minor: number }; behind?: number | null } | null
}

// Our probe error labels (prober.ts classifyFetchError / probeMintToDb) → the words a DM uses. Anything else: no cause.
const DM_CAUSES: Record<string, string> = {
  'Connection timeout': 'no response',
  'Unreachable': 'unreachable',
  'Connection refused': 'connection refused',
  'DNS resolution failed': 'DNS lookup failed',
  'TLS/SSL error': 'TLS error',
  'Invalid Cashu response': 'not answering as a Cashu mint',
  'Invalid JSON response': 'not answering as a Cashu mint',
  'Blocked address': 'address not reachable',
  'HTTP 429': 'rate limited',
}
const DM_SOFTWARE_LABELS: Record<string, string> = { nutshell: 'Nutshell', cdk: 'cdk-mintd' }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** A "down" DM sent later than this after the outage began was held back by the cooldown: "still offline". */
export const DM_STILL_OFFLINE_AFTER_MS = 20 * 60_000

export function dmCause(label: string | null | undefined): string | null {
  if (!label) return null
  const known = DM_CAUSES[label]
  if (known) return known
  const http = /^HTTP ([1-5]\d\d)$/.exec(label)
  return http ? `HTTP ${http[1]}` : null
}

const pad2 = (n: number) => String(n).padStart(2, '0')
const sameUtcDay = (a: Date, b: Date) =>
  a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth() && a.getUTCDate() === b.getUTCDate()
/** "14:20" on the day of `at`, else "9 Dec 14:20" (UTC). */
function dmClock(d: Date, at: Date): string {
  const hm = `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`
  return sameUtcDay(d, at) ? hm : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${hm}`
}
/** "41 min", "3 h 41 min", "3 h", "2 d 5 h". */
export function dmDuration(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000))
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h < 48) return m === 0 ? `${h} h` : `${h} h ${m} min`
  const d = Math.floor(h / 24)
  const rh = h % 24
  return rh === 0 ? `${d} d` : `${d} d ${rh} h`
}
const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 1_000_000
const validDate = (d: Date | null | undefined): d is Date => d instanceof Date && !Number.isNaN(d.getTime())

/** Short link for a mint at its host root (the Mint Detail route resolves a bare host); else the full encoded URL. */
export function dmMintLink(mintUrl: string): string {
  try {
    const u = new URL(mintUrl)
    if (isWellFormedMintUrl(mintUrl) && u.protocol === 'https:' && u.port === '' && (u.pathname === '/' || u.pathname === '')
      && u.search === '' && u.hash === '' && mintUrl.replace(/\/$/, '') === `https://${u.hostname}`) {
      return `${MINTRADAR_ORIGIN}/mint/${u.hostname}`
    }
  } catch { /* fall through */ }
  return `${MINTRADAR_ORIGIN}/mint/${encodeURIComponent(mintUrl)}`
}

function dmSentence(kind: DmKind, host: string, f: DmFacts): string {
  const at = validDate(f.at) ? f.at : new Date()
  const since = validDate(f.since) && f.since.getTime() <= at.getTime() ? f.since : null
  switch (kind) {
    case 'down': {
      const cause = dmCause(f.cause)
      const why = cause ? ` (${cause})` : ''
      if (!since) return `🔴 ${host} is offline${why}.`
      const ms = at.getTime() - since.getTime()
      if (ms > DM_STILL_OFFLINE_AFTER_MS) {
        return `⏳ ${host} is still offline (${dmDuration(ms)}).`
      }
      return `🔴 ${host} is offline since ${dmClock(since, at)} UTC${why}.`
    }
    case 'up': {
      if (!since) return `✅ ${host} is back online.`
      const range = sameUtcDay(since, at)
        ? `${dmClock(since, at)}–${dmClock(at, at)} UTC`
        : `${dmClock(since, at)} UTC – ${dmClock(at, at)} UTC`
      return `✅ ${host} is back online after ${dmDuration(at.getTime() - since.getTime())} (${range}).`
    }
    case 'mint_melt': {
      const s = f.swaps
      if (s && isCount(s.failed) && isCount(s.total) && s.total > 0 && s.failed <= s.total) {
        return `⚠️ ${host}: ${s.failed} of ${s.total} test swaps this week failed on the mint's side.`
      }
      return `⚠️ ${host}: most test swaps this week failed on the mint's side.`
    }
    case 'nut_loss': {
      const lost = new Set((f.lostNuts ?? []).filter(n => n === '4' || n === '5'))
      if (lost.has('4') && lost.has('5')) return `⛔ ${host} stopped Lightning deposits and withdrawals (NUT-04 and NUT-05 disabled).`
      if (lost.has('5')) return `⛔ ${host} stopped Lightning withdrawals (NUT-05 disabled).`
      if (lost.has('4')) return `⛔ ${host} stopped Lightning deposits (NUT-04 disabled).`
      return `⛔ ${host} stopped Lightning deposits or withdrawals (NUT-04 or NUT-05 disabled).`
    }
    case 'version_outdated': {
      const sw = f.software
      const label = sw ? DM_SOFTWARE_LABELS[sw.family] : undefined
      if (label && sw && isCount(sw.latest.major) && isCount(sw.latest.minor) && sw.latest.major < 1000 && sw.latest.minor < 1000) {
        const newest = `${sw.latest.major}.${sw.latest.minor}`
        const behind = sw.behind
        if (isCount(behind) && behind > 0 && behind < 1000) {
          return `ℹ️ ${host} is ${behind} ${behind === 1 ? 'release' : 'releases'} behind the newest ${label} (${newest}).`
        }
        return `ℹ️ ${host} runs an older ${label} than the newest (${newest}).`
      }
      return `ℹ️ ${host} runs outdated mint software.`
    }
  }
}

export function dmHostname(mintUrl: string): string {
  try {
    return isWellFormedMintUrl(mintUrl) ? new URL(mintUrl).hostname : FALLBACK_HOSTNAME
  } catch {
    return FALLBACK_HOSTNAME
  }
}

export function buildDmText(kind: DmKind, mintUrl: string, facts: DmFacts = {}): string {
  return `${dmSentence(kind, dmHostname(mintUrl), facts)}\n${dmMintLink(mintUrl)}`
}

/** "🔒 host's TLS certificate expires on 24 Dec 2026 (in 9 days)." + link (2026-12-10, tlsExpiry.ts). */
export function buildTlsDmText(mintUrl: string, expiresAt: Date, now: Date = new Date()): string {
  const days = Math.floor((expiresAt.getTime() - now.getTime()) / 86_400_000)
  const when = days >= 2 ? `in ${days} days` : days === 1 ? 'in 1 day' : 'within a day'
  const date = `${expiresAt.getUTCDate()} ${MONTHS[expiresAt.getUTCMonth()]} ${expiresAt.getUTCFullYear()}`
  return `🔒 ${dmHostname(mintUrl)}'s TLS certificate expires on ${date} (${when}).\n${dmMintLink(mintUrl)}`
}

/** "🛠 host plans maintenance on 12 Dec, 02:00–04:00 UTC." + link (2026-12-11, maintenance.ts). Template only. */
export function buildMaintenanceDmText(mintUrl: string, startsAt: Date, endsAt: Date): string {
  return `🛠 ${dmHostname(mintUrl)} plans maintenance on ${maintenanceWindowText(startsAt, endsAt)}.\n${dmMintLink(mintUrl)}`
}

interface ClaimedRow {
  pubkey: string
  relays: string[]
  claimed_at: Date
  /** "More alerts" only: the claim column's value before this claim (restored when the send fails). */
  prev_at?: Date | null
  /** Change DMs only: last_notified_change_id before this claim (restored when the send fails). */
  prev_id?: string | null
}

type DeliveryOutcome = 'sent' | 'failed' | 'dropped'

interface RunStats { skippedRelays: number }

/** Subscribers of one alert served at a time: one with silent relays costs up to 10 s and must not hold up the rest. */
export const DM_CONCURRENCY = 15

async function forEachSubscriber<T>(rows: readonly T[], deliver: (row: T) => Promise<void>): Promise<void> {
  const limit = pLimit(DM_CONCURRENCY)
  await Promise.all(rows.map(row => limit(() => deliver(row))))
}

// The subscriber's own stored relays (the browser sends their DM inbox relays, kind 10050, then their NIP-65 relays,
// or the fixed list when they have none). Stored relays on a port other than 80/443 (accepted before the port rule
// existed) are skipped, not deleted; the skips are only counted.
function ownRelaysFor(row: ClaimedRow, stats?: RunStats): string[] {
  const own = [...new Set(row.relays.filter(isAllowedRelayPort))]
  if (stats) stats.skippedRelays += row.relays.length - own.length
  return own
}

/**
 * Publishes a gift wrap to the subscriber's own relays first; the fixed NOTIFICATION_RELAYS get it only when none of
 * those accepted it, or when there are none (2026-12-10, owner decision on the analysis' privacy note: every relay
 * that carries a wrap sees the recipient's pubkey and when it arrived, and outage times are public, so the 13 fixed
 * relays no longer see every alert). A random send delay was rejected: one outage per 5-minute probe cycle stays
 * linkable inside 90 s. `relaysTotal` counts every relay tried, both rounds.
 */
export async function publishDm(relays: readonly string[], giftWrap: NostrEvent): Promise<{ relaysOk: number; relaysTotal: number }> {
  const own = [...new Set(relays)]
  let relaysOk = 0
  if (own.length > 0) relaysOk = (await publishToRelays(own, giftWrap)).succeeded
  if (relaysOk > 0) return { relaysOk, relaysTotal: own.length }
  const fallback = NOTIFICATION_RELAYS.filter(r => !own.includes(r))
  if (fallback.length === 0) return { relaysOk, relaysTotal: own.length }
  relaysOk += (await publishToRelays(fallback, giftWrap)).succeeded
  return { relaysOk, relaysTotal: own.length + fallback.length }
}

// Sent once per window to a subscriber whose daily cap was just exceeded (not itself counted).
async function sendCapSummary(secretKey: Uint8Array, row: ClaimedRow, slot: DmSlot, stats: RunStats): Promise<void> {
  try {
    const giftWrap = nip17.wrapEvent(secretKey, { publicKey: row.pubkey }, DM_CAP_SUMMARY_TEXT)
    const { relaysOk } = await publishDm(ownRelaysFor(row, stats), giftWrap)
    if (relaysOk === 0) await resetSummaryFlag(row.pubkey, slot.windowStart)
  } catch (err) {
    console.error(`[notify] cap summary error for pubkey=${row.pubkey.slice(0, 8)}…:`, err)
    await resetSummaryFlag(row.pubkey, slot.windowStart).catch(() => undefined)
  }
}

// One claimed subscriber: take a slot of the per-subscriber daily cap, then publish the gift wrap.
//  - over the cap          -> 'dropped' (never queued; the claim stays used; one summary DM per window)
//  - published somewhere   -> 'sent'
//  - nothing went out      -> 'failed': the claim AND the cap slot are given back so the next probe retries
// Never throws.
// The delivery status of the subscription (pubkey, mint): when the DM was published and how many relays took it.
// Never throws (a failed write only loses the status line, not the DM).
async function recordDelivery(pubkey: string, mintUrl: string, relaysOk: number, relaysTotal: number): Promise<void> {
  await pool.query(
    `UPDATE notification_subscriptions
        SET last_delivery_at = now(), last_delivery_relays_ok = $3, last_delivery_relays_total = $4
      WHERE pubkey = $1 AND mint_url = $2`,
    [pubkey, mintUrl, relaysOk, relaysTotal],
  ).catch(err => console.error(`[notify] failed to record delivery for ${pubkey.slice(0, 8)}…:`, err))
}

async function deliverDm(
  secretKey: Uint8Array,
  row: ClaimedRow,
  mintUrl: string,
  message: string,
  errorLabel: string,
  releaseClaim: (row: ClaimedRow) => Promise<unknown>,
  stats: RunStats,
): Promise<DeliveryOutcome> {
  let slot: DmSlot | null = null
  const giveBack = async (): Promise<void> => {
    await releaseClaim(row)
    if (slot?.allowed) {
      await releaseDmSlot(row.pubkey, slot.windowStart).catch(err =>
        console.error(`[notify] failed to release cap slot for ${row.pubkey.slice(0, 8)}…:`, err))
    }
  }
  try {
    slot = await reserveDmSlot(row.pubkey)
    if (!slot.allowed) {
      if (slot.sendSummary) await sendCapSummary(secretKey, row, slot, stats)
      return 'dropped'
    }
    const giftWrap = nip17.wrapEvent(secretKey, { publicKey: row.pubkey }, message)
    const { relaysOk, relaysTotal } = await publishDm(ownRelaysFor(row, stats), giftWrap)
    await recordDelivery(row.pubkey, mintUrl, relaysOk, relaysTotal)
    if (relaysOk > 0) return 'sent'
    await giveBack()
    return 'failed'
  } catch (err) {
    console.error('[notify] %s pubkey=%s…:', errorLabel, row.pubkey.slice(0, 8), err)
    await giveBack()
    return 'failed'
  }
}

/**
 * The TLS certificate warning (2026-12-10, analysis batch 7): one DM per certificate to every ACTIVE subscriber of the
 * mint (at least one flag on, like the change DMs), when tlsExpiry.ts finds the certificate expiring within
 * TLS_WARN_DAYS. The claim stores the warned expiry (last_notified_tls_expiry), so a renewed certificate that again
 * nears its end gets a new DM; given back when nothing went out. Takes a slot of the daily cap (deliverDm). Never throws.
 */
export async function notifyTlsExpiry(mintUrl: string, expiresAt: Date, now: Date = new Date()): Promise<void> {
  if (!serviceSecretKey) return
  const secretKey = serviceSecretKey
  try {
    const claimed = await pool.query(
      `WITH cand AS (
         SELECT ns.pubkey, ns.mint_url, ns.last_notified_tls_expiry AS prev_at
           FROM notification_subscriptions ns
          WHERE ns.mint_url = $1
            AND (ns.notify_on_down OR ns.notify_on_up OR ns.notify_on_mint_melt_issues
                 OR ns.notify_on_version_outdated OR ns.notify_on_nut_loss)
            AND ns.last_notified_tls_expiry IS DISTINCT FROM $2::timestamptz
            FOR UPDATE OF ns
       )
       UPDATE notification_subscriptions ns
          SET last_notified_tls_expiry = $2::timestamptz
         FROM cand
        WHERE ns.pubkey = cand.pubkey AND ns.mint_url = cand.mint_url
       RETURNING ns.pubkey, ns.relays, ns.last_notified_tls_expiry AS claimed_at, cand.prev_at`,
      [mintUrl, expiresAt],
    )
    const rows = claimed.rows as ClaimedRow[]
    if (rows.length === 0) return
    const message = buildTlsDmText(mintUrl, expiresAt, now)
    const releaseClaim = (row: ClaimedRow) =>
      pool.query(
        `UPDATE notification_subscriptions SET last_notified_tls_expiry = $4
         WHERE pubkey = $1 AND mint_url = $2 AND last_notified_tls_expiry = $3`,
        [row.pubkey, mintUrl, row.claimed_at, row.prev_at ?? null],
      ).catch(err => console.error(`[notify] failed to release tls claim for ${row.pubkey.slice(0, 8)}…:`, err))
    const count = { sent: 0, failed: 0, dropped: 0 }
    const stats: RunStats = { skippedRelays: 0 }
    await forEachSubscriber(rows, async row => {
      count[await deliverDm(secretKey, row, mintUrl, message, `tls send error for mint=${mintUrl}`, releaseClaim, stats)]++
    })
    console.log(`[notify] tls-alert for ${mintUrl}: claimed ${rows.length}, ${summaryLine(count.sent, count.failed, count.dropped, stats.skippedRelays)}`)
  } catch (err) {
    console.error(`[notify] notifyTlsExpiry error for mint=${mintUrl}:`, err)
  }
}

/**
 * Announced maintenance (2026-12-11, methodology 11): one DM per accepted window (its event id) to every ACTIVE
 * subscriber of the mint (any flag on, like the TLS and change DMs), sent when maintenance.ts first stores the window.
 * Claim columns last_notified_maintenance (+ _at, at most one per MAINTENANCE_DM_COOLDOWN_HOURS); given back when nothing
 * went out. Takes a slot of the daily cap. Never throws.
 */
export async function notifyMaintenance(mintUrl: string, eventId: string, startsAt: Date, endsAt: Date): Promise<void> {
  if (!serviceSecretKey) return
  const secretKey = serviceSecretKey
  try {
    const claimed = await pool.query(
      `WITH cand AS (
         SELECT ns.pubkey, ns.mint_url, ns.last_notified_maintenance AS prev_id, ns.last_notified_maintenance_at AS prev_at
           FROM notification_subscriptions ns
          WHERE ns.mint_url = $1
            AND (ns.notify_on_down OR ns.notify_on_up OR ns.notify_on_mint_melt_issues
                 OR ns.notify_on_version_outdated OR ns.notify_on_nut_loss)
            AND ns.last_notified_maintenance IS DISTINCT FROM $2
            AND (ns.last_notified_maintenance_at IS NULL
                 OR ns.last_notified_maintenance_at < now() - INTERVAL '${MAINTENANCE_DM_COOLDOWN_HOURS} hours')
            FOR UPDATE OF ns
       )
       UPDATE notification_subscriptions ns
          SET last_notified_maintenance = $2, last_notified_maintenance_at = now()
         FROM cand
        WHERE ns.pubkey = cand.pubkey AND ns.mint_url = cand.mint_url
       RETURNING ns.pubkey, ns.relays, now() AS claimed_at, cand.prev_id, cand.prev_at`,
      [mintUrl, eventId],
    )
    const rows = claimed.rows as ClaimedRow[]
    if (rows.length === 0) return
    const message = buildMaintenanceDmText(mintUrl, startsAt, endsAt)
    const releaseClaim = (row: ClaimedRow) =>
      pool.query(
        `UPDATE notification_subscriptions SET last_notified_maintenance = $4, last_notified_maintenance_at = $5
         WHERE pubkey = $1 AND mint_url = $2 AND last_notified_maintenance = $3`,
        [row.pubkey, mintUrl, eventId, row.prev_id ?? null, row.prev_at ?? null],
      ).catch(err => console.error(`[notify] failed to release maintenance claim for ${row.pubkey.slice(0, 8)}…:`, err))
    const count = { sent: 0, failed: 0, dropped: 0 }
    const stats: RunStats = { skippedRelays: 0 }
    await forEachSubscriber(rows, async row => {
      count[await deliverDm(secretKey, row, mintUrl, message, `maintenance send error for mint=${mintUrl}`, releaseClaim, stats)]++
    })
    console.log(`[notify] maintenance-alert for ${mintUrl}: claimed ${rows.length}, ${summaryLine(count.sent, count.failed, count.dropped, stats.skippedRelays)}`)
  } catch (err) {
    console.error(`[notify] notifyMaintenance error for mint=${mintUrl}:`, err)
  }
}

/** The newest alert delivery of one pubkey, over all its subscriptions. */
export interface LastAlertDelivery { mintUrl: string; at: string; relaysOk: number; relaysTotal: number }

export type TestDmResult =
  | { status: 'unavailable' }
  | { status: 'no-subscriptions' }
  | { status: 'sent'; relaysOk: number; relaysTotal: number; lastAlert: LastAlertDelivery | null }

/**
 * The test DM (POST /api/notifications/test, 2026-12-10): TEST_DM_TEXT to the pubkey over the relays its alerts use
 * (its stored subscription relays, ports 80/443 only; the fixed list only as the fallback, publishDm), so a subscriber can see alerts reach
 * them before an outage does. Needs at least one subscription (no stored relays otherwise; it also keeps the route
 * from being a DM sender for keys that never subscribed). Takes no slot of the daily cap and stores nothing; the
 * route limits it to TEST_DM_PER_HOUR. Also returns the delivery status of the newest alert.
 */
export async function sendTestDm(pubkey: string): Promise<TestDmResult> {
  if (!serviceSecretKey) return { status: 'unavailable' }
  const result = await pool.query(
    `SELECT mint_url, relays, last_delivery_at, last_delivery_relays_ok, last_delivery_relays_total
       FROM notification_subscriptions WHERE pubkey = $1`,
    [pubkey],
  )
  const rows = result.rows as { mint_url: string; relays: string[] | null; last_delivery_at: Date | null; last_delivery_relays_ok: number | null; last_delivery_relays_total: number | null }[]
  if (rows.length === 0) return { status: 'no-subscriptions' }
  const own = rows.flatMap(r => r.relays ?? [])
  const giftWrap = nip17.wrapEvent(serviceSecretKey, { publicKey: pubkey }, TEST_DM_TEXT)
  const { relaysOk, relaysTotal } = await publishDm(ownRelaysFor({ pubkey, relays: own, claimed_at: new Date() }), giftWrap)
  console.log(`[notify] test DM pubkey=${pubkey.slice(0, 8)}…: ${relaysOk} of ${relaysTotal} relays accepted`)
  const newest = rows
    .filter(r => r.last_delivery_at !== null)
    .sort((a, b) => b.last_delivery_at!.getTime() - a.last_delivery_at!.getTime())[0]
  const lastAlert = newest ? {
    mintUrl: newest.mint_url,
    at: newest.last_delivery_at!.toISOString(),
    relaysOk: newest.last_delivery_relays_ok ?? 0,
    relaysTotal: newest.last_delivery_relays_total ?? 0,
  } : null
  return { status: 'sent', relaysOk, relaysTotal, lastAlert }
}

function summaryLine(sent: number, failed: number, dropped: number, skippedRelays: number): string {
  return `${sent} sent, ${failed} failed (claim released)` +
    (dropped > 0 ? `, ${dropped} dropped (daily cap)` : '') +
    (skippedRelays > 0 ? `, ${skippedRelays} stored relay(s) skipped (port not 80/443)` : '')
}

// Up/down DMs, one episode at a time (2026-12-10, analysis "P1/P2"). Each subscription remembers the last
// state it was told (`last_notified_state`, 'down' | 'up' | NULL = up):
//  - 'down' is called by the prober on EVERY probe that confirms an outage (this AND the previous probe failed,
//    the same 2-probe rule as the History tab and the score; a single failed probe sends nothing). It claims
//    subscribers not yet told 'down' whose down cooldown (UPDOWN_COOLDOWN_MINUTES since their last down DM) has
//    passed. A down DM held back by the cooldown therefore goes out at the first probe after the cooldown if the
//    mint is STILL down, so the last message never says "back online" while the mint is down.
//  - 'up' is called when a probe succeeds after a failed one. It claims only subscribers told 'down'.
//  - A subscriber with notify_on_down off but notify_on_up on is moved to 'down' silently (no DM, no cap slot;
//    their own up cooldown applies), so they still get "back online"; with notify_on_up off, 'up' is silent.
// Claims are one atomic statement (FOR UPDATE + re-check), so overlapping probes or two processes cannot both
// send. A DM that could not be delivered restores the previous state and timestamp (guarded on the claim time).
// Every DM also takes a slot of the subscriber's daily cap (deliverDm). Never throws.
interface UpDownRow extends ClaimedRow { send?: boolean; prev_state?: string | null }

export async function notifySubscribers(
  mintUrl: string, direction: 'down' | 'up', checkedAt: Date, facts: Omit<DmFacts, 'at'> = {},
): Promise<void> {
  if (!serviceSecretKey) return
  const secretKey = serviceSecretKey

  try {
    // The claim time is cut to milliseconds: it is read back as a JS Date and used as the guard of the release
    // below, and PostgreSQL's microseconds would never compare equal to it.
    const claimed = direction === 'down'
      ? await pool.query(
        `WITH cand AS (
           SELECT pubkey, mint_url, last_notified_state AS prev_state, last_notified_down_at AS prev_at
             FROM notification_subscriptions
            WHERE mint_url = $1
              AND (notify_on_down = true OR notify_on_up = true)
              AND last_notified_state IS DISTINCT FROM 'down'
              AND COALESCE(CASE WHEN notify_on_down THEN last_notified_down_at ELSE last_notified_up_at END,
                           '-infinity'::timestamptz) < now() - INTERVAL '${COOLDOWN_MINUTES} minutes'
              FOR UPDATE
         )
         UPDATE notification_subscriptions ns
            SET last_notified_state = 'down',
                last_notified_down_at = CASE WHEN ns.notify_on_down
                  THEN date_trunc('milliseconds', now()) ELSE ns.last_notified_down_at END
           FROM cand
          WHERE ns.pubkey = cand.pubkey AND ns.mint_url = cand.mint_url
         RETURNING ns.pubkey, ns.relays, ns.notify_on_down AS send, ns.last_notified_down_at AS claimed_at,
                   cand.prev_state, cand.prev_at`,
        [mintUrl],
      )
      : await pool.query(
        `WITH cand AS (
           SELECT pubkey, mint_url, last_notified_up_at AS prev_at
             FROM notification_subscriptions
            WHERE mint_url = $1 AND last_notified_state = 'down'
              FOR UPDATE
         )
         UPDATE notification_subscriptions ns
            SET last_notified_state = 'up',
                last_notified_up_at = CASE WHEN ns.notify_on_up
                  THEN date_trunc('milliseconds', now()) ELSE ns.last_notified_up_at END
           FROM cand
          WHERE ns.pubkey = cand.pubkey AND ns.mint_url = cand.mint_url
         RETURNING ns.pubkey, ns.relays, ns.notify_on_up AS send, ns.last_notified_up_at AS claimed_at,
                   'down' AS prev_state, cand.prev_at`,
        [mintUrl],
      )
    const rows = (claimed.rows as UpDownRow[]).filter(r => r.send !== false)
    if (rows.length === 0) return

    const message = buildDmText(direction, mintUrl, { ...facts, at: checkedAt })
    const stampColumn = direction === 'down' ? 'last_notified_down_at' : 'last_notified_up_at'

    // Undo a claim whose DM never went out, so a later probe can retry. Guarded on the exact timestamp we set,
    // so a newer claim is never clobbered.
    const releaseClaim = (row: ClaimedRow) => {
      const r = row as UpDownRow
      return pool.query(
        `UPDATE notification_subscriptions SET last_notified_state = $4, ${stampColumn} = $5
         WHERE pubkey = $1 AND mint_url = $2 AND ${stampColumn} = $3`,
        [r.pubkey, mintUrl, r.claimed_at, r.prev_state ?? null, r.prev_at ?? null]
      ).catch(err => console.error(`[notify] failed to release claim for ${r.pubkey.slice(0, 8)}…:`, err))
    }

    const count = { sent: 0, failed: 0, dropped: 0 }
    const stats: RunStats = { skippedRelays: 0 }
    await forEachSubscriber(rows, async row => {
      count[await deliverDm(secretKey, row, mintUrl, message, `send error for mint=${mintUrl}`, releaseClaim, stats)]++
    })

    console.log(
      `[notify] ${direction}-alert (checked ${checkedAt.toISOString()}) for ${mintUrl}: ` +
      `claimed ${rows.length}, ${summaryLine(count.sent, count.failed, count.dropped, stats.skippedRelays)}`
    )
  } catch (err) {
    console.error('[notify] notifySubscribers error for mint=%s:', mintUrl, err)
  }
}

// ---------------------------------------------------------------------------
// "More alerts": mint/melt issues, version outdated, lost NUT-04/05.
// Same atomic-claim pattern as notifySubscribers, one claim column per alert:
// notification_subscriptions.last_notified_*_at = the time of the subscriber's last claim, NEVER reset
// to NULL by a cleared condition (that used to bypass every cooldown). A subscriber can be claimed when
//   - the slot is NULL (never notified), or
//   - the cooldown (ALERT_COOLDOWN_HOURS) has passed since the last claim AND the mint has been re-armed
//     since that claim (mints.alert_rearmed_<kind>_at > the claim): the condition stayed clear for
//     CLEAR_PROBES_TO_REARM consecutive probes (recordAlertClear), so one episode = at most one DM.
// The claim is one atomic statement (row lock + re-check), so overlapping probes or two backend
// processes cannot both send. Every claimed DM also takes a slot of the daily cap (deliverDm).
// The probe loop drives it: an active condition calls notifyAlert (which also resets the clear streak),
// a clear one calls recordAlertClear, an unknown one does neither.
// ---------------------------------------------------------------------------
const ALERTS: Record<AlertKind, { flag: string; claim: string; streak: string; rearmed: string }> = {
  mint_melt: {
    flag: 'notify_on_mint_melt_issues', claim: 'last_notified_mint_melt_at',
    streak: 'alert_clear_streak_mint_melt', rearmed: 'alert_rearmed_mint_melt_at',
  },
  version_outdated: {
    flag: 'notify_on_version_outdated', claim: 'last_notified_version_outdated_at',
    streak: 'alert_clear_streak_version_outdated', rearmed: 'alert_rearmed_version_outdated_at',
  },
  nut_loss: {
    flag: 'notify_on_nut_loss', claim: 'last_notified_nut_loss_at',
    streak: 'alert_clear_streak_nut_loss', rearmed: 'alert_rearmed_nut_loss_at',
  },
}

// Sends one DM per subscriber of `mintUrl` who has the alert's flag on and can be claimed (see above).
// Never throws.
export async function notifyAlert(mintUrl: string, kind: AlertKind, facts: DmFacts = {}): Promise<void> {
  if (!serviceSecretKey) return
  const secretKey = serviceSecretKey
  const cfg = ALERTS[kind]

  try {
    // The condition is active: restart the clear streak (a no-op write is skipped when it is already 0).
    await pool.query(
      `UPDATE mints SET ${cfg.streak} = 0 WHERE url = $1 AND ${cfg.streak} <> 0`,
      [mintUrl]
    )

    // FOR UPDATE row-locks the candidates; a concurrent claim waits, re-checks the WHERE against the
    // updated row and no longer matches. prev_at is what the release restores if the send fails.
    const claimed = await pool.query(
      `WITH cand AS (
         SELECT ns.pubkey, ns.mint_url, ns.${cfg.claim} AS prev_at
           FROM notification_subscriptions ns
           JOIN mints m ON m.url = ns.mint_url
          WHERE ns.mint_url = $1
            AND ns.${cfg.flag} = true
            AND (ns.${cfg.claim} IS NULL
                 OR (ns.${cfg.claim} < now() - make_interval(hours => $2::int)
                     AND ns.${cfg.claim} < m.${cfg.rearmed}))
            FOR UPDATE OF ns
       )
       UPDATE notification_subscriptions ns
          SET ${cfg.claim} = date_trunc('milliseconds', now())
         FROM cand
        WHERE ns.pubkey = cand.pubkey AND ns.mint_url = cand.mint_url
       RETURNING ns.pubkey, ns.relays, ns.${cfg.claim} AS claimed_at, cand.prev_at AS prev_at`,
      [mintUrl, ALERT_COOLDOWN_HOURS[kind]]
    )
    const rows = claimed.rows as ClaimedRow[]
    if (rows.length === 0) return

    const message = buildDmText(kind, mintUrl, facts)

    // Guarded on the exact timestamp we set (ms precision, see the claim) so a newer claim is never clobbered.
    const releaseClaim = (row: ClaimedRow) =>
      pool.query(
        `UPDATE notification_subscriptions SET ${cfg.claim} = $4
         WHERE pubkey = $1 AND mint_url = $2 AND ${cfg.claim} = $3`,
        [row.pubkey, mintUrl, row.claimed_at, row.prev_at ?? null]
      ).catch(err => console.error(`[notify] failed to release ${kind} claim for ${row.pubkey.slice(0, 8)}…:`, err))

    const count = { sent: 0, failed: 0, dropped: 0 }
    const stats: RunStats = { skippedRelays: 0 }
    await forEachSubscriber(rows, async row => {
      count[await deliverDm(secretKey, row, mintUrl, message, `${kind} send error for mint=${mintUrl}`, releaseClaim, stats)]++
    })
    console.log(`[notify] ${kind}-alert for ${mintUrl}: claimed ${rows.length}, ${summaryLine(count.sent, count.failed, count.dropped, stats.skippedRelays)}`)
  } catch (err) {
    console.error('[notify] notifyAlert(%s) error for mint=%s:', kind, mintUrl, err)
  }
}

// The condition is clear on this probe: count it. After CLEAR_PROBES_TO_REARM clear probes in a row the
// mint is re-armed (alert_rearmed_*_at = now), which lets a later episode notify again — still subject to
// the cooldown. One atomic statement; once the streak is full there is nothing left to write. Never throws.
export async function recordAlertClear(mintUrl: string, kind: AlertKind): Promise<void> {
  try {
    const { streak, rearmed } = ALERTS[kind]
    await pool.query(
      `UPDATE mints
          SET ${streak} = ${streak} + 1,
              ${rearmed} = CASE WHEN ${streak} + 1 >= $2::int THEN now() ELSE ${rearmed} END
        WHERE url = $1 AND ${streak} < $2::int`,
      [mintUrl, CLEAR_PROBES_TO_REARM]
    )
  } catch (err) {
    console.error('[notify] recordAlertClear(%s) error for mint=%s:', kind, mintUrl, err)
  }
}

// ---------------------------------------------------------------------------
// Mint change DMs (mintChanges.ts): a CONFIRMED public key change and a CONFIRMED input fee change, nothing else
// (MOTD, description, version, keysets and the rest never send a DM). Same rule as every text above: fixed template,
// the hostname, the link, and only values this module validates itself (a date, integers, and a unit from the short
// allow-list below; any other unit is written "other"). Neutral and factual: no verdict, no advice.
// ---------------------------------------------------------------------------
export interface ChangeNotice {
  /** mint_changes.id: the dedupe claim is the newest id a subscriber was told about. */
  id: number
  type: 'pubkey_changed' | 'input_fee_changed'
  observedAt: Date
  /** input_fee_changed: the units whose fee differs (null = no active keyset with a stated fee). */
  fees?: Array<{ unit: string; old: number | null; new: number | null }>
}

const DM_FEE_UNITS: readonly string[] = ['sat', 'msat', 'usd', 'eur', 'btc']

export function dmUtcTime(d: Date): string {
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`
}

const ppk = (n: number | null): string => (n === null ? 'none' : String(Math.trunc(n)))

export const CHANGE_DM_SENTENCES = {
  pubkey_changed: (host: string, when: string) => `Mint ${host} changed its public key on ${when}.`,
  input_fee_changed: (host: string, when: string, fees: Array<{ unit: string; old: number | null; new: number | null }>) =>
    `Mint ${host} changed its input fee on ${when}: ` +
    fees.map(f => `${ppk(f.old)} → ${ppk(f.new)} ppk (${DM_FEE_UNITS.includes(f.unit) ? f.unit : 'other'})`).join('; ') + '.',
} as const

/** One DM for everything confirmed in the same run: one sentence per change, then the link. */
export function buildChangeDmText(mintUrl: string, notices: readonly ChangeNotice[]): string {
  const host = dmHostname(mintUrl)
  const sentences = notices.map(n => n.type === 'pubkey_changed'
    ? CHANGE_DM_SENTENCES.pubkey_changed(host, dmUtcTime(n.observedAt))
    : CHANGE_DM_SENTENCES.input_fee_changed(host, dmUtcTime(n.observedAt), n.fees ?? []))
  return `ℹ️ ${sentences.join('\n')}\n${dmMintLink(mintUrl)}`
}

/**
 * Sends the change DM to every ACTIVE subscriber of the mint (at least one notification flag on) once per change row:
 * the claim is last_notified_change_id < the newest id of this run, taken atomically (row lock + re-check, like
 * notifyAlert), given back when nothing went out. Every claimed DM also takes a slot of the daily cap (deliverDm).
 * Never throws.
 */
export async function notifyMintChanges(mintUrl: string, notices: readonly ChangeNotice[]): Promise<void> {
  if (!serviceSecretKey || notices.length === 0) return
  const secretKey = serviceSecretKey
  const newestId = Math.max(...notices.map(n => n.id))
  try {
    const claimed = await pool.query(
      `WITH cand AS (
         SELECT ns.pubkey, ns.mint_url, ns.last_notified_change_id AS prev_id, ns.last_notified_change_at AS prev_at
           FROM notification_subscriptions ns
          WHERE ns.mint_url = $1
            AND (ns.notify_on_down OR ns.notify_on_up OR ns.notify_on_mint_melt_issues
                 OR ns.notify_on_version_outdated OR ns.notify_on_nut_loss)
            AND (ns.last_notified_change_id IS NULL OR ns.last_notified_change_id < $2::bigint)
            AND (ns.last_notified_change_at IS NULL
                 OR ns.last_notified_change_at < now() - INTERVAL '${CHANGE_DM_COOLDOWN_HOURS} hours')
            FOR UPDATE OF ns
       )
       UPDATE notification_subscriptions ns
          SET last_notified_change_id = $2::bigint, last_notified_change_at = now()
         FROM cand
        WHERE ns.pubkey = cand.pubkey AND ns.mint_url = cand.mint_url
       RETURNING ns.pubkey, ns.relays, cand.prev_id AS prev_id, cand.prev_at AS prev_at`,
      [mintUrl, newestId]
    )
    const rows = (claimed.rows as ClaimedRow[]).map(r => ({ ...r, claimed_at: new Date() }))
    if (rows.length === 0) return

    const message = buildChangeDmText(mintUrl, notices)
    const releaseClaim = (row: ClaimedRow) =>
      pool.query(
        `UPDATE notification_subscriptions SET last_notified_change_id = $4::bigint, last_notified_change_at = $5
         WHERE pubkey = $1 AND mint_url = $2 AND last_notified_change_id = $3::bigint`,
        [row.pubkey, mintUrl, newestId, row.prev_id ?? null, row.prev_at ?? null]
      ).catch(err => console.error(`[notify] failed to release change claim for ${row.pubkey.slice(0, 8)}…:`, err))

    const count = { sent: 0, failed: 0, dropped: 0 }
    const stats: RunStats = { skippedRelays: 0 }
    await forEachSubscriber(rows, async row => {
      count[await deliverDm(secretKey, row, mintUrl, message, `change send error for mint=${mintUrl}`, releaseClaim, stats)]++
    })
    console.log(`[notify] change-alert for ${mintUrl}: claimed ${rows.length}, ${summaryLine(count.sent, count.failed, count.dropped, stats.skippedRelays)}`)
  } catch (err) {
    console.error('[notify] notifyMintChanges error for mint=%s:', mintUrl, err)
  }
}

