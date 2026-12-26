// cashu.info per-mint detail (GET /api/v1/mints/{id}), fetched by a cron and stored. Two numbers of it
// (swaps7d.all.total and swaps7d.errorsBlamed) are copied to mints.audit_cz_total / audit_cz_blamed /
// audit_cz_fetched_at and are the inputs of the audit part of the Reliability Score (shared/auditScore.ts);
// the rest is for display. Visitors never trigger an outbound request; the endpoint reads audit_cz_detail only.
//
// The stored subset is the 7-day swap figures (including amount and fees) plus DLEQ and proof-state checks
// (see StoredAuditCzDetail). Never stored: score, scoreParts,
// reviews, daily, changes, incidents7d, latency, TLS, step timings, the auditor's swap test, network facts, spec,
// Frankfurt data. The Network card does not use this source at all: IP, AS, country and the onion flag are
// measured by us (mintAddress.ts, the ipinfo lookup in prober.ts, /v1/info `urls`).
// Every field is optional: a malformed field is dropped, not the record; a malformed top level
// (not an object, id mismatch, nothing usable) skips the mint. A failed fetch writes and deletes
// nothing.
import { pool } from './db.js'
import { safeFetch, readJsonLimited, RESPONSE_CAPS } from './ssrf.js'
import { AUDIT_CZ_BASE_URL, AUDIT_CZ_ID_RE, auditCzIdFromPage } from './auditCz.js'

const FETCH_TIMEOUT_MS = 15_000
export const DETAIL_PAUSE_MS = 2_000
export const DETAIL_RUN_BUDGET_MS = 25 * 60_000

const MAX_COUNT = 10_000_000
const MAX_MS = 10 * 60_000
/** Amounts and fees in sat over a 7-day window; 1e12 sat is far above any realistic total. */
const MAX_AMOUNT = 1_000_000_000_000

export interface DetailDirection { total?: number; success?: number; failed?: number; avgMs?: number; amount?: number; fees?: number }
export interface StoredAuditCzDetail {
  swaps7d?: {
    all?: DetailDirection
    asSource?: DetailDirection
    asDest?: DetailDirection
    errorsBlamed?: number
    dleq?: { valid?: number; invalid?: number; missing?: number }
  }
  integrity?: {
    proof_state?: { checked?: number; spent?: number; pending?: number }
  }
}
export type AuditCzDetailResponse = StoredAuditCzDetail & { fetchedAt: string | null }

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

const finite = (v: unknown, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < max ? v : undefined
const count = (v: unknown, max = MAX_COUNT): number | undefined => {
  const n = finite(v, max)
  return n !== undefined && Number.isInteger(n) ? n : undefined
}
const ms = (v: unknown): number | undefined => {
  const n = finite(v, MAX_MS)
  return n === undefined ? undefined : Math.round(n)
}
const amount = (v: unknown): number | undefined => count(v, MAX_AMOUNT)
/** Drops undefined entries; an object with no entry left becomes undefined. */
function pack<T extends Obj>(o: T): T | undefined {
  const out: Obj = {}
  for (const [k, v] of Object.entries(o)) if (v !== undefined) out[k] = v
  return Object.keys(out).length > 0 ? (out as T) : undefined
}

function direction(v: unknown): DetailDirection | undefined {
  if (!isObj(v)) return undefined
  return pack({ total: count(v['total']), success: count(v['success']), failed: count(v['failed']), avgMs: ms(v['avgMs']), amount: amount(v['amount']), fees: amount(v['fees']) })
}

/** The validated subset of one detail response, or null when the top level is unusable. `expectedId` guards a mismatching body. */
export function parseAuditCzDetailFull(raw: unknown, expectedId?: string): StoredAuditCzDetail | null {
  if (!isObj(raw)) return null
  if (expectedId !== undefined && raw['id'] !== undefined && raw['id'] !== expectedId) return null

  const s = isObj(raw['swaps7d']) ? raw['swaps7d'] : null
  const swaps7d = s ? pack({
    all: direction(s['all']),
    asSource: direction(s['asSource']),
    asDest: direction(s['asDest']),
    errorsBlamed: count(s['errorsBlamed']),
    dleq: isObj(s['dleq']) ? pack({ valid: count(s['dleq']['valid']), invalid: count(s['dleq']['invalid']), missing: count(s['dleq']['missing']) }) : undefined,
  }) : undefined

  const i = isObj(raw['integrity']) ? raw['integrity'] : null
  const ps = i && isObj(i['proof_state']) ? i['proof_state'] : null
  const psDetail = ps && isObj(ps['detail']) ? ps['detail'] : null
  const proofState = psDetail ? pack({ checked: count(psDetail['checked']), spent: count(psDetail['spent']), pending: count(psDetail['pending']) }) : undefined
  const integrity = i ? pack({ proof_state: proofState }) : undefined

  const out = pack({ swaps7d, integrity })
  return out ?? null
}

// ── The cron job ────────────────────────────────────────────────────────────

export interface DetailRunStats { fetched: number; stored: number; skipped: number; failed: number; deferred: number; durationMs: number }
export interface DetailRunOptions {
  pauseMs?: number
  budgetMs?: number
  sleep?: (ms: number) => Promise<void>
  now?: () => number
}

const defaultSleep = (n: number) => new Promise<void>(r => setTimeout(r, n))

async function fetchDetail(id: string): Promise<unknown | null> {
  try {
    const res = await safeFetch(`${AUDIT_CZ_BASE_URL}/api/v1/mints/${id}`, { timeoutMs: FETCH_TIMEOUT_MS, headers: { Accept: 'application/json' } })
    if (!res || !res.ok) return null
    return await readJsonLimited(res, RESPONSE_CAPS.auditCzMintDetail)
  } catch {
    return null // oversize, invalid JSON, network error
  }
}

/** Days between two rows of the long window, and how many rows it sums at most (4 x 7 = 28 days). */
export const LONG_STEP_DAYS = 7
export const LONG_MAX_ROWS = 4

export interface DailyRow { day: string; total: number; blamed: number; success?: number | null; source_total?: number | null; source_success?: number | null }

/** UTC day of a timestamp as YYYY-MM-DD. */
export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

/**
 * Pure: the long window from the stored daily rows. Starting at `today`, rows exactly 7, 14 and 21 days older
 * are added while each one exists; the first missing row ends the sum (no gaps inside the window). Null when
 * today's row is missing.
 */
export function sumLongWindow(rows: DailyRow[], today: string): { total: number; blamed: number; days: number; withdrawals?: number; withdrawalsOk?: number; ok?: number } | null {
  const byDay = new Map(rows.map(r => [r.day, r]))
  const t0 = Date.parse(`${today}T00:00:00Z`)
  let total = 0
  let blamed = 0
  // Withdrawals (methodology 16) only when every summed row has them: rows from before 2026-11 may not.
  let withdrawals: number | null = 0
  let withdrawalsOk: number | null = 0
  // Swaps that worked, by the same rule (display only: "Swaps worked" on the mint page).
  let ok: number | null = 0
  let n = 0
  for (; n < LONG_MAX_ROWS; n++) {
    const r = byDay.get(utcDay(t0 - n * LONG_STEP_DAYS * 86_400_000))
    if (!r) break
    total += r.total
    blamed += Math.min(r.blamed, r.total)
    ok = typeof r.success === 'number' && ok !== null ? ok + r.success : null
    const known = typeof r.source_total === 'number' && typeof r.source_success === 'number'
    withdrawals = known && withdrawals !== null ? withdrawals + (r.source_total as number) : null
    withdrawalsOk = known && withdrawalsOk !== null ? withdrawalsOk + (r.source_success as number) : null
  }
  return n === 0 ? null : { total, blamed, days: n * LONG_STEP_DAYS, ...(withdrawals !== null && withdrawalsOk !== null ? { withdrawals, withdrawalsOk } : {}), ...(ok !== null ? { ok } : {}) }
}

/** The first-of-day snapshot written to audit_cz_daily (score columns plus the display fields). */
export interface AuditCzDailySnapshot {
  total: number
  blamed: number
  failed?: number
  success?: number
  avgMs?: number
  amount?: number
  fees?: number
  dest?: DetailDirection
  source?: DetailDirection
}

/** Pure: the daily snapshot from a stored detail; null when the two score inputs are missing. */
export function dailySnapshotFromDetail(detail: StoredAuditCzDetail): AuditCzDailySnapshot | null {
  const total = detail.swaps7d?.all?.total
  const blamed = detail.swaps7d?.errorsBlamed
  if (typeof total !== 'number' || typeof blamed !== 'number') return null
  const all = detail.swaps7d?.all
  return {
    total, blamed,
    ...(typeof all?.failed === 'number' ? { failed: all.failed } : {}),
    ...(typeof all?.success === 'number' ? { success: all.success } : {}),
    ...(typeof all?.avgMs === 'number' ? { avgMs: all.avgMs } : {}),
    ...(typeof all?.amount === 'number' ? { amount: all.amount } : {}),
    ...(typeof all?.fees === 'number' ? { fees: all.fees } : {}),
    ...(detail.swaps7d?.asDest ? { dest: detail.swaps7d.asDest } : {}),
    ...(detail.swaps7d?.asSource ? { source: detail.swaps7d.asSource } : {}),
  }
}

function dirVal(d: DetailDirection | undefined, key: keyof DetailDirection): number | null {
  const v = d?.[key]
  return typeof v === 'number' ? v : null
}

/**
 * Stores the day's row (only the FIRST usable totals of a UTC day are kept, so rows 7 days apart cover 7-day
 * spans that do not overlap) and returns the long window ending today. A database error returns null: the mint
 * is then scored from the 7-day window alone until the next run.
 */
async function storeDailyAndSumLong(url: string, snap: AuditCzDailySnapshot, nowMs: number): Promise<ReturnType<typeof sumLongWindow>> {
  try {
    const today = utcDay(nowMs)
    await pool.query(
      `INSERT INTO audit_cz_daily (
         url, day, total, blamed, failed, success, avg_ms, amount, fees,
         dest_total, dest_success, dest_failed, dest_avg_ms, dest_amount, dest_fees,
         source_total, source_success, source_failed, source_avg_ms, source_amount, source_fees
       ) VALUES (
         $1, $2::date, $3, $4, $5, $6, $7, $8, $9,
         $10, $11, $12, $13, $14, $15,
         $16, $17, $18, $19, $20, $21
       )
       ON CONFLICT (url, day) DO NOTHING`,
      [
        url, today, snap.total, snap.blamed, snap.failed ?? null, snap.success ?? null,
        snap.avgMs ?? null, snap.amount ?? null, snap.fees ?? null,
        dirVal(snap.dest, 'total'), dirVal(snap.dest, 'success'), dirVal(snap.dest, 'failed'),
        dirVal(snap.dest, 'avgMs'), dirVal(snap.dest, 'amount'), dirVal(snap.dest, 'fees'),
        dirVal(snap.source, 'total'), dirVal(snap.source, 'success'), dirVal(snap.source, 'failed'),
        dirVal(snap.source, 'avgMs'), dirVal(snap.source, 'amount'), dirVal(snap.source, 'fees'),
      ],
    )
    const r = await pool.query(
      `SELECT to_char(day, 'YYYY-MM-DD') AS day, total, blamed, success, source_total, source_success FROM audit_cz_daily
        WHERE url = $1 AND day > $2::date - $3::integer AND day <= $2::date`,
      [url, today, LONG_STEP_DAYS * LONG_MAX_ROWS],
    )
    return sumLongWindow(r.rows as DailyRow[], today)
  } catch {
    return null
  }
}

let running = false

/**
 * One run: every covered tracked mint, one at a time, `pauseMs` between requests, at most
 * `budgetMs` in total (the rest waits for the next run: oldest stored detail first).
 */
export async function syncAuditCzDetails(opts: DetailRunOptions = {}): Promise<DetailRunStats> {
  const pauseMs = opts.pauseMs ?? DETAIL_PAUSE_MS
  const budgetMs = opts.budgetMs ?? DETAIL_RUN_BUDGET_MS
  const sleep = opts.sleep ?? defaultSleep
  const now = opts.now ?? Date.now
  const stats: DetailRunStats = { fetched: 0, stored: 0, skipped: 0, failed: 0, deferred: 0, durationMs: 0 }
  if (running) return stats
  running = true
  const started = now()
  try {
    const targets = await pool.query(
      `SELECT m.url, m.page
         FROM audit_cz_mints m
         LEFT JOIN audit_cz_detail d ON d.url = m.url
        WHERE m.page IS NOT NULL
          AND (m.url IN (SELECT rtrim(url, '/') FROM mints)
               OR m.url IN (SELECT a.mint_url FROM audit_cz_aliases a WHERE a.alias_url IN (SELECT rtrim(url, '/') FROM mints)))
        ORDER BY d.fetched_at ASC NULLS FIRST, m.url ASC`,
    )
    const rows = targets.rows as Array<{ url: string; page: string | null }>
    for (let idx = 0; idx < rows.length; idx++) {
      if (now() - started >= budgetMs) { stats.deferred = rows.length - idx; break }
      const row = rows[idx] as { url: string; page: string | null }
      const id = auditCzIdFromPage(row.page)
      if (!id || !AUDIT_CZ_ID_RE.test(id)) { stats.skipped++; continue }
      if (stats.fetched + stats.failed > 0) await sleep(pauseMs)
      const raw = await fetchDetail(id)
      if (raw === null) { stats.failed++; continue }
      stats.fetched++
      const detail = parseAuditCzDetailFull(raw, id)
      if (!detail) { stats.skipped++; continue }
      try {
        // One statement = one transaction: the detail row and the score inputs on the tracked mint(s)
        // (exact normalised url, or an alias cashu.info lists for this mint) are written together. Both
        // numbers must be usable, otherwise NULLs (the mint scores neutral); a failed fetch never gets here.
        const snap = dailySnapshotFromDetail(detail)
        const long = snap ? await storeDailyAndSumLong(row.url, snap, now()) : null
        const total = snap?.total
        const blamed = snap?.blamed
        const usable = snap !== null
        await pool.query(
          `WITH up AS (
             INSERT INTO audit_cz_detail (url, detail, fetched_at) VALUES ($1, $2::jsonb, NOW())
             ON CONFLICT (url) DO UPDATE SET detail = EXCLUDED.detail, fetched_at = NOW()
             RETURNING url
           )
           UPDATE mints m
              SET audit_cz_total = $3::integer,
                  audit_cz_blamed = $4::integer,
                  audit_cz_fetched_at = CASE WHEN $3::integer IS NULL OR $4::integer IS NULL THEN NULL ELSE NOW() END,
                  audit_cz_long_total = $5::integer,
                  audit_cz_long_blamed = $6::integer,
                  audit_cz_long_days = $7::smallint,
                  audit_cz_long_wd_total = $8::integer,
                  audit_cz_long_wd_ok = $9::integer,
                  audit_cz_long_ok = $10::integer
            WHERE rtrim(m.url, '/') = $1
               OR rtrim(m.url, '/') IN (SELECT a.alias_url FROM audit_cz_aliases a WHERE a.mint_url = $1)`,
          [row.url, JSON.stringify(detail), usable ? total : null, usable ? blamed : null, long?.total ?? null, long?.blamed ?? null, long?.days ?? null, long?.withdrawals ?? null, long?.withdrawalsOk ?? null, long?.ok ?? null],
        )
        stats.stored++
      } catch {
        stats.failed++ // old row stays
      }
    }
  } finally {
    stats.durationMs = now() - started
    running = false
  }
  const line = `cashu.info detail run: ${stats.fetched} fetched, ${stats.stored} stored, ${stats.skipped} skipped, ${stats.failed} failed${stats.deferred ? `, ${stats.deferred} deferred` : ''}, ${Math.round(stats.durationMs / 1000)} s`
  if (stats.skipped + stats.failed > 0) console.warn(`[audit-cz] ${line}`)
  else console.log(`[audit-cz] ${line}`)
  return stats
}
