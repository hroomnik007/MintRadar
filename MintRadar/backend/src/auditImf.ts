// audit.imf.gg ("IMF", the Cashu Mint Auditor), the second audit source next to cashu.info (methodology 17, 2026-12-25).
//
// It pays real swaps between mints and publishes every one of them. We read the swap list once an hour (cron.ts), store
// the last IMF_RETENTION_DAYS days in audit_imf_swaps and copy each mint's 7- and 28-day sums onto mints.audit_imf, the
// input of the score (auditBoth.ts). Visitors never trigger a request and the browser never contacts the source. The
// wallet API's audit fields are the same sums the score uses (owner, 2026-12-25).
//
// The list is their public JSON API (GET /api/swaps/, the trailing slash is needed), newest swap first.
//
// Everything read is untrusted: each row is validated and a bad one skipped; a failed fetch writes and deletes nothing.
import { pool } from './db.js'
import { getAppState, setAppState } from './appState.js'
import { normalizeUrl } from './discovery.js'
import { isWellFormedMintUrl, safeFetch, readJsonLimited, RESPONSE_CAPS } from './ssrf.js'

export const IMF_SWAPS_URL = 'https://audit.imf.gg/api/swaps/'
export const IMF_LAST_SYNC_KEY = 'audit_imf_last_sync_at'

const PAGE_SIZE = 100
const MAX_PAGES = 30
const PAGE_PAUSE_MS = 500
const FETCH_TIMEOUT_MS = 15_000
const DAY_MS = 86_400_000
/** Days of swaps kept: the 30-day view plus a margin. */
export const IMF_RETENTION_DAYS = 40
export const IMF_SHORT_DAYS = 7
export const IMF_LONG_DAYS = 28
/** Days the Audit tab can show. */
export const IMF_VIEW_DAYS = 30
/** A mint that received none of at least this many incoming swaps in IMF_LONG_DAYS days gets the bare payment failures. */
export const IMF_DEAD_RECEIVER_MIN = 5
const MAX_ERROR_LENGTH = 300

export interface ImfSwap {
  id: number
  at: Date
  fromUrl: string
  toUrl: string
  /** Their numbers of the two mints (the mint's page is /mints/<number>). */
  fromId: number | null
  toId: number | null
  amount: number | null
  fee: number | null
  durationMs: number | null
  ok: boolean
  /** The side IMF puts the failure on; null for a swap that worked or a failure it puts on neither. */
  failedSide: 'from' | 'to' | null
  stage: string | null
  error: string | null
}

const intIn = (v: unknown, max: number): number | null =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max ? v : null
const textOf = (v: unknown, max: number): string | null => (typeof v === 'string' && v !== '' ? v.slice(0, max) : null)

function mintUrlOf(v: unknown): string | null {
  if (typeof v !== 'string' || !isWellFormedMintUrl(v)) return null
  return normalizeUrl(v).replace(/\/+$/, '')
}

/** "2026-12-24T21:20:39Z"; a time without a zone is UTC. */
function timeOf(v: unknown): Date | null {
  if (typeof v !== 'string' || v.length > 40) return null
  const d = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(v) ? v : `${v}Z`)
  return Number.isFinite(d.getTime()) ? d : null
}

/**
 * Pure: one row of their list; null when it is unusable or is not a swap to count. Not counted: an attempt that never
 * reached the mint ("connecting to mint": our own probes saw those mints online at that minute) and one the auditor could
 * not fund itself ("internal"). No payment was started in either.
 */
export function parseImfSwap(raw: unknown): ImfSwap | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  const id = intIn(r['id'], Number.MAX_SAFE_INTEGER)
  const at = timeOf(r['created_at'])
  const fromUrl = mintUrlOf(r['from_url']), toUrl = mintUrlOf(r['to_url'])
  if (id === null || at === null || fromUrl === null || toUrl === null || fromUrl === toUrl) return null
  const state = r['state']
  if (state !== 'OK' && state !== 'ERROR') return null
  const ok = state === 'OK'
  const stage = ok ? null : textOf(r['stage'], 60)
  if (!ok && (stage === 'connecting to mint' || r['category'] === 'internal')) return null
  const failedId = intIn(r['failed_mint_id'], Number.MAX_SAFE_INTEGER)
  const time = r['time_taken']
  return {
    id, at, fromUrl, toUrl,
    fromId: intIn(r['from_id'], Number.MAX_SAFE_INTEGER),
    toId: intIn(r['to_id'], Number.MAX_SAFE_INTEGER),
    amount: intIn(r['amount'], 1_000_000_000),
    fee: intIn(r['fee'], 1_000_000_000),
    durationMs: typeof time === 'number' && Number.isFinite(time) && time >= 0 && time <= 30 * DAY_MS ? time : null,
    ok,
    failedSide: ok || failedId === null ? null : failedId === r['from_id'] ? 'from' : failedId === r['to_id'] ? 'to' : null,
    stage,
    error: ok ? null : textOf(r['error'], MAX_ERROR_LENGTH),
  }
}

/** Mints that received nothing out of at least IMF_DEAD_RECEIVER_MIN incoming swaps in the last IMF_LONG_DAYS days. */
export function deadReceivers(swaps: readonly ImfSwap[], now: number): Set<string> {
  const into = new Map<string, { ok: number; all: number }>()
  for (const s of swaps) {
    if (now - s.at.getTime() > IMF_LONG_DAYS * DAY_MS) continue
    const q = into.get(s.toUrl) ?? { ok: 0, all: 0 }
    q.all++
    if (s.ok) q.ok++
    into.set(s.toUrl, q)
  }
  return new Set([...into].filter(([, q]) => q.ok === 0 && q.all >= IMF_DEAD_RECEIVER_MIN).map(([u]) => u))
}

/**
 * The mint a failed swap is put on, null for neither. IMF puts every bare "Payment failed" on the sender, although the
 * payment can fail because the receiver has no way to be paid. When the receiver accepted nothing at all (deadReceivers),
 * the failure is the receiver's: otherwise good senders would collect the failures of one dead mint.
 */
export function blamedMintOf(s: ImfSwap, dead: ReadonlySet<string>): string | null {
  if (s.ok) return null
  if (s.error !== null && /payment failed\W*$/i.test(s.error) && dead.has(s.toUrl)) return s.toUrl
  return s.failedSide === 'from' ? s.fromUrl : s.failedSide === 'to' ? s.toUrl : null
}

/** mints.audit_imf: one mint's sums. `ok` = worked, `blamed` = failed because of this mint; the rest failed elsewhere. */
export interface ImfSums {
  total: number
  ok: number
  blamed: number
  failedDeposits: number
  failedWithdrawals: number
  longTotal: number
  longOk: number
  longBlamed: number
  longWithdrawals: number
  longWithdrawalsOk: number
  /** Withdrawals of the last 7 days (the rest of `total` are deposits); absent in sums stored before 2026-12-25 noon. */
  withdrawals?: number
}

/** Pure: the sums of every mint in the list, by URL. */
export function sumImfByMint(swaps: readonly ImfSwap[], now: number): Map<string, ImfSums> {
  const dead = deadReceivers(swaps, now)
  const out = new Map<string, ImfSums>()
  for (const s of swaps) {
    const age = now - s.at.getTime()
    if (age > IMF_LONG_DAYS * DAY_MS) continue
    const blamed = blamedMintOf(s, dead)
    for (const url of [s.fromUrl, s.toUrl]) {
      const q = out.get(url) ?? { total: 0, ok: 0, blamed: 0, failedDeposits: 0, failedWithdrawals: 0, longTotal: 0, longOk: 0, longBlamed: 0, longWithdrawals: 0, longWithdrawalsOk: 0, withdrawals: 0 }
      const isFrom = url === s.fromUrl
      q.longTotal++
      if (s.ok) q.longOk++
      if (blamed === url) q.longBlamed++
      if (isFrom) { q.longWithdrawals++; if (s.ok) q.longWithdrawalsOk++ }
      if (age <= IMF_SHORT_DAYS * DAY_MS) {
        q.total++
        if (isFrom) q.withdrawals = (q.withdrawals ?? 0) + 1
        if (s.ok) q.ok++
        else if (isFrom) q.failedWithdrawals++
        else q.failedDeposits++
        if (blamed === url) q.blamed++
      }
      out.set(url, q)
    }
  }
  return out
}

// ── Sync ────────────────────────────────────────────────────────────────────────────────────────────────────────────

async function fetchPage(skip: number): Promise<unknown[] | null> {
  try {
    const res = await safeFetch(`${IMF_SWAPS_URL}?limit=${PAGE_SIZE}&skip=${skip}`, {
      timeoutMs: FETCH_TIMEOUT_MS,
      headers: { Accept: 'application/json' },
    })
    if (!res) return null
    if (!res.ok) { void res.body?.cancel().catch(() => undefined); return null }
    const body = await readJsonLimited(res, RESPONSE_CAPS.auditImfSwaps)
    return Array.isArray(body) ? body : null
  } catch {
    return null // oversize, not JSON, network error
  }
}

async function storeSwaps(swaps: readonly ImfSwap[]): Promise<void> {
  if (swaps.length === 0) return
  await pool.query(
    `INSERT INTO audit_imf_swaps (id, at, from_url, to_url, amount, fee, duration_ms, ok, failed_side, stage, error, from_id, to_id)
     SELECT * FROM unnest($1::bigint[], $2::timestamptz[], $3::text[], $4::text[], $5::integer[], $6::integer[],
                          $7::double precision[], $8::boolean[], $9::text[], $10::text[], $11::text[], $12::bigint[], $13::bigint[])
     ON CONFLICT (id) DO UPDATE SET at = EXCLUDED.at, from_url = EXCLUDED.from_url, to_url = EXCLUDED.to_url,
       amount = EXCLUDED.amount, fee = EXCLUDED.fee, duration_ms = EXCLUDED.duration_ms, ok = EXCLUDED.ok,
       failed_side = EXCLUDED.failed_side, stage = EXCLUDED.stage, error = EXCLUDED.error,
       from_id = EXCLUDED.from_id, to_id = EXCLUDED.to_id`,
    [
      swaps.map(s => s.id), swaps.map(s => s.at.toISOString()), swaps.map(s => s.fromUrl), swaps.map(s => s.toUrl),
      swaps.map(s => s.amount), swaps.map(s => s.fee), swaps.map(s => s.durationMs), swaps.map(s => s.ok),
      swaps.map(s => s.failedSide), swaps.map(s => s.stage), swaps.map(s => s.error),
      swaps.map(s => s.fromId), swaps.map(s => s.toId),
    ],
  )
}

async function readSwaps(days: number): Promise<ImfSwap[]> {
  const r = await pool.query(
    `SELECT id, at, from_url, to_url, from_id, to_id, amount, fee, duration_ms, ok, failed_side, stage, error
       FROM audit_imf_swaps WHERE at > NOW() - make_interval(days => $1) ORDER BY at DESC, id DESC`,
    [days],
  )
  return (r.rows as Array<Record<string, unknown>>).map(x => ({
    id: Number(x['id']), at: new Date(x['at'] as string | Date), fromUrl: x['from_url'] as string, toUrl: x['to_url'] as string,
    fromId: x['from_id'] === null ? null : Number(x['from_id']), toId: x['to_id'] === null ? null : Number(x['to_id']),
    amount: x['amount'] as number | null, fee: x['fee'] as number | null, durationMs: x['duration_ms'] as number | null,
    ok: x['ok'] === true, failedSide: x['failed_side'] as ImfSwap['failedSide'], stage: x['stage'] as string | null, error: x['error'] as string | null,
  }))
}

/** Writes every tracked mint's sums (NULL for a mint without swaps) and the time of this sync, in one statement. */
async function storeSums(sums: ReadonlyMap<string, ImfSums>): Promise<void> {
  await pool.query(
    `UPDATE mints m SET audit_imf = s.sums, audit_imf_fetched_at = NOW()
       FROM (SELECT t.url, x.sums FROM mints t
               LEFT JOIN unnest($1::text[], $2::jsonb[]) AS x(url, sums) ON x.url = rtrim(t.url, '/')) s
      WHERE m.url = s.url`,
    [[...sums.keys()], [...sums.values()].map(v => JSON.stringify(v))],
  )
}

export interface ImfSyncStatus { lastSyncAt: string | null; lastOk: boolean | null }
let status: ImfSyncStatus = { lastSyncAt: null, lastOk: null }
/** The last sync of this process, for /health: unknown before the first one, then ok or down. */
export function getImfSyncStatus(): { lastSyncAt: string | null; status: 'ok' | 'down' | 'unknown' } {
  return { lastSyncAt: status.lastSyncAt, status: status.lastOk === null ? 'unknown' : status.lastOk ? 'ok' : 'down' }
}

export interface ImfSyncResult { ok: boolean; pages: number; stored: number; skipped: number }
let running = false

/**
 * One run: pages from the newest swap back until a page holds only swaps we have, or swaps older than the retention.
 * The rows are written after the last page, so a run that breaks off half-way leaves no gap the next one would skip.
 */
export async function syncAuditImf(opts: { now?: () => number; sleep?: (ms: number) => Promise<void> } = {}): Promise<ImfSyncResult> {
  const now = opts.now ?? Date.now
  const sleep = opts.sleep ?? (ms => new Promise<void>(r => setTimeout(r, ms)))
  const result: ImfSyncResult = { ok: false, pages: 0, stored: 0, skipped: 0 }
  if (running) return result
  running = true
  try {
    // Only rows with the mints' numbers count as known: older ones are read and stored once more.
    const newest = await pool.query('SELECT MAX(id) AS id FROM audit_imf_swaps WHERE from_id IS NOT NULL')
    const newestId = Number(newest.rows[0]?.['id'] ?? 0)
    const oldest = now() - IMF_RETENTION_DAYS * DAY_MS
    const swaps: ImfSwap[] = []
    for (let page = 0; page < MAX_PAGES; page++) {
      if (page > 0) await sleep(PAGE_PAUSE_MS)
      const rows = await fetchPage(page * PAGE_SIZE)
      if (rows === null) return result
      result.pages++
      let reachedKnown = false
      for (const raw of rows.slice(0, PAGE_SIZE)) {
        const rawId = (raw as { id?: unknown } | null)?.id
        if (typeof rawId === 'number' && rawId <= newestId) reachedKnown = true
        const s = parseImfSwap(raw)
        if (s === null) { result.skipped++; continue }
        if (s.at.getTime() < oldest) { reachedKnown = true; continue }
        swaps.push(s)
      }
      if (reachedKnown || rows.length < PAGE_SIZE) break
    }
    // An empty first page is no answer about swaps (their list is never empty), so it must not clear the sums.
    if (result.pages === 1 && swaps.length === 0 && newestId === 0) return result
    const byId = new Map(swaps.map(s => [s.id, s])) // a new swap between two pages shifts the list: the same id twice
    await storeSwaps([...byId.values()])
    result.stored = byId.size
    await pool.query('DELETE FROM audit_imf_swaps WHERE at < NOW() - make_interval(days => $1)', [IMF_RETENTION_DAYS])
    await storeSums(sumImfByMint(await readSwaps(IMF_LONG_DAYS), now()))
    const at = new Date(now()).toISOString()
    await setAppState(IMF_LAST_SYNC_KEY, at)
    viewCache = null
    status = { lastSyncAt: at, lastOk: true }
    result.ok = true
  } finally {
    running = false
    if (!result.ok) {
      status = { ...status, lastOk: false }
      console.warn('[audit-imf] sync failed, nothing changed')
    } else {
      console.log(`[audit-imf] ${result.pages} page(s), ${result.stored} swaps stored, ${result.skipped} not counted`)
    }
  }
  return result
}

// ── The Audit tab's view (GET /api/mints/audit-imf, website only) ───────────────────────────────────────────────────

export interface ImfMintView {
  source: 'audit.imf.gg'
  /** When the list was last read; null before the first sync: the page then shows cashu.info alone. */
  fetchedAt: string | null
  /** Their number of this mint, for the link to its page; null when no swap says it. */
  mintId: number | null
  swaps: Array<{
    id: number
    at: string
    direction: 'from' | 'to'
    otherMintUrl: string
    amount: number | null
    fee: number | null
    durationMs: number | null
    /** worked | failed because of this mint | failed elsewhere */
    outcome: 'ok' | 'mint' | 'elsewhere'
    stage: string | null
    error: string | null
  }>
}

const VIEW_CACHE_MS = 60_000
let viewCache: { at: number; swaps: ImfSwap[]; dead: Set<string>; fetchedAt: string | null } | null = null

export async function getImfForMint(url: string): Promise<ImfMintView> {
  if (viewCache === null || Date.now() - viewCache.at > VIEW_CACHE_MS) {
    const [swaps, fetchedAt] = await Promise.all([readSwaps(IMF_VIEW_DAYS), getAppState(IMF_LAST_SYNC_KEY)])
    viewCache = { at: Date.now(), swaps, dead: deadReceivers(swaps, Date.now()), fetchedAt }
  }
  const { swaps, dead, fetchedAt } = viewCache
  const mint = normalizeUrl(url).replace(/\/+$/, '')
  const own = swaps.filter(s => s.fromUrl === mint || s.toUrl === mint)
  return {
    source: 'audit.imf.gg',
    fetchedAt,
    mintId: own[0] ? (own[0].fromUrl === mint ? own[0].fromId : own[0].toId) : null,
    swaps: own.map(s => ({
      id: s.id,
      at: s.at.toISOString(),
      direction: s.fromUrl === mint ? 'from' as const : 'to' as const,
      otherMintUrl: s.fromUrl === mint ? s.toUrl : s.fromUrl,
      amount: s.amount,
      // They store 0 for a swap that failed: nothing was paid, so there is no fee to show.
      fee: s.ok ? s.fee : null,
      durationMs: s.durationMs,
      outcome: s.ok ? 'ok' as const : blamedMintOf(s, dead) === mint ? 'mint' as const : 'elsewhere' as const,
      stage: s.stage,
      error: s.error,
    })),
  }
}

/** For tests: forgets the in-memory state. */
export function resetAuditImfState(): void {
  viewCache = null
  status = { lastSyncAt: null, lastOk: null }
}
