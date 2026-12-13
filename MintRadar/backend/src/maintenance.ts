// Announced maintenance (methodology 11, 2026-12-11, owner-approved format with two security narrowings, see below).
// A mint operator publishes an addressable Nostr event (kind MAINTENANCE_KIND) signed with the MINT'S OWN KEY (the
// x-only form of the NUT-06 `pubkey` of /v1/info):
//   tags: ["d", <mint URL>], ["u", <mint URL>], ["starts", <unix s>], ["ends", <unix s>]; optional ["status", "cancelled"]
//   content: ignored (never shown, never sent in a DM; every text is our template)
// Rules (shared/maintenanceRules.ts): window at most 6 h; at most 4 windows whose starts lie within 30 days of each other;
// the window must be KNOWN TO US at least 1 h before it starts (our first sighting, not the event's created_at, which the
// author chooses: a backdated event cannot excuse an outage after the fact); at most 30 days ahead. Inside the window and
// 15 minutes after it, a failed check of that mint is not recorded (no history row, no score effect, no offline DM).
// Subscribers get one template DM per window when it is first seen.
// Security narrowing 1 (2026-12-11): the proposal also accepted the author of the mint's NIP-87 announcement. Any key
// can publish a kind:38172 whose d is the (public) NUT-06 pubkey, so that author is not authenticated; a stranger could
// then suppress a mint's offline DMs and send its subscribers a false notice. Only the mint key is accepted.
// Security narrowing 2: the 1-hour notice is measured from our first sighting (see above).
// Every window stays public (GET /api/mints/maintenance, /api/mints/known `maintenance`) and is kept 90 days.
import { SimplePool, verifyEvent, type Event as NostrEvent, type Filter } from 'nostr-tools'
import { pool } from './db.js'
import { RelayWebSocket } from './wsPolyfill.js'
import { DISCOVERY_RELAYS } from './discovery.js'
import { notifyMaintenance } from './nostrService.js'
import {
  MAINTENANCE_KIND, MAINTENANCE_MIN_NOTICE_HOURS, MAINTENANCE_MAX_HOURS, MAINTENANCE_MAX_PER_30_DAYS,
} from './shared/maintenanceRules.js'

const DAY_S = 86_400
/** Events older than this (created_at) are not asked for. */
const LOOKBACK_DAYS = 35
/** A window may start at most this far ahead. */
export const MAINTENANCE_MAX_AHEAD_DAYS = 30
/** Ended windows are deleted after this many days. */
export const MAINTENANCE_KEEP_DAYS = 90
const FETCH_TIMEOUT_MS = 15_000

/** The x-only (32-byte hex) form of a NUT-06 mint pubkey (33-byte compressed, 02/03 prefix), or null. */
export function xOnlyMintKey(pubkey: unknown): string | null {
  if (typeof pubkey !== 'string') return null
  const k = pubkey.trim().toLowerCase()
  if (/^0[23][0-9a-f]{64}$/.test(k)) return k.slice(2)
  if (/^[0-9a-f]{64}$/.test(k)) return k
  return null
}

export interface MaintenanceEvent {
  kind: 'window' | 'cancel'
  mintUrl: string
  eventId: string
  author: string
  createdAt: number
  /** Unix seconds; 0 for a cancel. */
  startsAt: number
  endsAt: number
}

const trimSlash = (u: string): string => u.trim().replace(/\/+$/, '')
// Exactly one tag of that name with a string value, else null.
function single(e: NostrEvent, name: string): string | null {
  const found = e.tags.filter(t => t[0] === name)
  return found.length === 1 && typeof found[0]![1] === 'string' ? found[0]![1] : null
}
const unixSeconds = (v: string | null): number | null => (v !== null && /^\d{1,12}$/.test(v) ? Number(v) : null)

/**
 * One event against the tracked mints (URL -> x-only mint key). Null when it is not a valid maintenance event of a
 * tracked mint signed with that mint's key. The created_at notice rule is NOT checked here (see syncMaintenance).
 */
export function parseMaintenanceEvent(
  e: NostrEvent,
  mintKeys: ReadonlyMap<string, string>,
  verify: (e: NostrEvent) => boolean = verifyEvent,
): MaintenanceEvent | null {
  if (e.kind !== MAINTENANCE_KIND) return null
  const d = single(e, 'd')
  const u = single(e, 'u')
  if (d === null || u === null || trimSlash(d) !== trimSlash(u)) return null
  const mintUrl = trimSlash(d)
  const key = mintKeys.get(mintUrl)
  if (key === undefined || e.pubkey !== key) return null
  if (!verify(e)) return null
  const base = { mintUrl, eventId: e.id, author: e.pubkey, createdAt: e.created_at }
  if (single(e, 'status') === 'cancelled') return { kind: 'cancel', ...base, startsAt: 0, endsAt: 0 }
  const startsAt = unixSeconds(single(e, 'starts'))
  const endsAt = unixSeconds(single(e, 'ends'))
  if (startsAt === null || endsAt === null || endsAt <= startsAt) return null
  if (endsAt - startsAt > MAINTENANCE_MAX_HOURS * 3600) return null
  return { kind: 'window', ...base, startsAt, endsAt }
}

/** The newest event per mint (addressable: one per author and d; only the mint key is accepted, so one per mint). */
export function newestPerMint(events: readonly MaintenanceEvent[]): MaintenanceEvent[] {
  const best = new Map<string, MaintenanceEvent>()
  for (const e of events) {
    const prev = best.get(e.mintUrl)
    // NIP-01: newest created_at wins; on a tie the lowest id.
    if (!prev || e.createdAt > prev.createdAt || (e.createdAt === prev.createdAt && e.eventId < prev.eventId)) best.set(e.mintUrl, e)
  }
  return [...best.values()]
}

/** The events of the given authors (the x-only keys of the tracked mints): relays filter by author, so events of other
 *  keys cannot crowd the real ones out of the limit. */
export async function fetchMaintenanceEvents(sinceUnix: number, authors: readonly string[]): Promise<NostrEvent[]> {
  if (authors.length === 0) return []
  // Same root pool as discovery.ts: DISCOVERY_RELAYS is a hard-coded list (no attacker-chosen relay host).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ;(globalThis as any).WebSocket = RelayWebSocket
  const nostrPool = new SimplePool()
  try {
    return await Promise.race([
      nostrPool.querySync(DISCOVERY_RELAYS, { kinds: [MAINTENANCE_KIND], authors: [...authors], since: sinceUnix, limit: 500 } as Filter),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), FETCH_TIMEOUT_MS)),
    ])
  } finally {
    nostrPool.destroy()
  }
}

const loggedRejects = new Set<string>()

export interface MaintenanceSyncResult { events: number; valid: number; added: number; rejected: number; cancelled: number }

/**
 * Reads the events, stores new windows (rules above) and sends one DM per new window. `notify` is injectable for tests.
 */
export async function syncMaintenance(
  now: Date = new Date(),
  fetchEvents: (since: number, authors: readonly string[]) => Promise<NostrEvent[]> = fetchMaintenanceEvents,
  notify: typeof notifyMaintenance = notifyMaintenance,
): Promise<MaintenanceSyncResult> {
  const nowS = Math.floor(now.getTime() / 1000)
  const mints = await pool.query(`SELECT url, pubkey FROM mints WHERE pubkey IS NOT NULL`)
  const mintKeys = new Map<string, string>()
  for (const r of mints.rows as { url: string; pubkey: string }[]) {
    const k = xOnlyMintKey(r.pubkey)
    if (k !== null) mintKeys.set(r.url, k)
  }
  const raw = await fetchEvents(nowS - LOOKBACK_DAYS * DAY_S, [...new Set(mintKeys.values())])
  const parsed = raw.map(e => parseMaintenanceEvent(e, mintKeys)).filter((e): e is MaintenanceEvent => e !== null)
  const result: MaintenanceSyncResult = { events: raw.length, valid: parsed.length, added: 0, rejected: 0, cancelled: 0 }

  for (const ev of newestPerMint(parsed)) {
    if (ev.kind === 'cancel') {
      // Only windows that have not started are withdrawn; a started one stays (it already excused checks).
      const del = await pool.query(`DELETE FROM mint_maintenance WHERE mint_url = $1 AND starts_at > $2`, [ev.mintUrl, now])
      result.cancelled += del.rowCount ?? 0
      continue
    }
    const known = await pool.query(`SELECT 1 FROM mint_maintenance WHERE event_id = $1`, [ev.eventId])
    if ((known.rowCount ?? 0) > 0) continue
    // A newer event replaces the mint's windows that have not started yet (rescheduled).
    const replaced = await pool.query(
      `DELETE FROM mint_maintenance WHERE mint_url = $1 AND starts_at > $2
       RETURNING extract(epoch FROM starts_at)::bigint AS s, extract(epoch FROM ends_at)::bigint AS e`,
      [ev.mintUrl, now],
    )
    result.cancelled += replaced.rowCount ?? 0
    // The same window published again (a new event, same times): stored under the new id, no second DM.
    const sameAsBefore = (replaced.rows as { s: string; e: string }[]).some(r => Number(r.s) === ev.startsAt && Number(r.e) === ev.endsAt)
    // A window republished unchanged keeps the notice it was accepted with.
    const firstSeenInTime = sameAsBefore || ev.startsAt - nowS >= MAINTENANCE_MIN_NOTICE_HOURS * 3600
    const notTooFar = ev.startsAt - nowS <= MAINTENANCE_MAX_AHEAD_DAYS * DAY_S
    const nearby = await pool.query(
      `SELECT count(*)::int AS n FROM mint_maintenance
        WHERE mint_url = $1 AND starts_at > to_timestamp($2) - interval '30 days' AND starts_at < to_timestamp($2) + interval '30 days'`,
      [ev.mintUrl, ev.startsAt],
    )
    const underLimit = (nearby.rows[0] as { n: number }).n < MAINTENANCE_MAX_PER_30_DAYS
    if (!firstSeenInTime || !notTooFar || !underLimit) {
      result.rejected++
      // The same rejected event comes back every 15 minutes: log it once per process.
      if (loggedRejects.has(ev.eventId)) continue
      loggedRejects.add(ev.eventId)
      console.log(`[maintenance] rejected ${ev.eventId.slice(0, 12)}… for ${ev.mintUrl}: ` +
        (!firstSeenInTime ? 'seen less than 1 h before its start' : !notTooFar ? 'more than 30 days ahead' : 'over 4 windows in 30 days'))
      continue
    }
    const ins = await pool.query(
      `INSERT INTO mint_maintenance (event_id, mint_url, author, starts_at, ends_at, announced_at)
       VALUES ($1, $2, $3, to_timestamp($4), to_timestamp($5), to_timestamp($6))
       ON CONFLICT (event_id) DO NOTHING`,
      [ev.eventId, ev.mintUrl, ev.author, ev.startsAt, ev.endsAt, ev.createdAt],
    )
    if ((ins.rowCount ?? 0) === 0) continue
    result.added++
    if (!sameAsBefore) await notify(ev.mintUrl, ev.eventId, new Date(ev.startsAt * 1000), new Date(ev.endsAt * 1000))
  }
  await pool.query(`DELETE FROM mint_maintenance WHERE ends_at < now() - make_interval(days => $1)`, [MAINTENANCE_KEEP_DAYS])
  return result
}
