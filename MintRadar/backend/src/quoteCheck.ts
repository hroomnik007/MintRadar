// Daily quote check (2026-12-14, owner-approved in thread "competitor comparison", item 5b): once a day every online mint
// is asked for a Lightning deposit quote (NUT-04, POST /v1/mint/quote/bolt11) at its smallest amount, and, when it
// offers withdrawals, for a withdrawal quote (NUT-05, POST /v1/melt/quote/bolt11) of that same invoice. NOTHING IS EVER
// PAID: the invoice expires unpaid and the withdrawal quote is never executed, so no sats move.
//
// What it gives:
//   - the Lightning node behind the mint: the invoice's payee key and the first hop of its route hints (bolt11.ts),
//     stored in mints.ln_payee / ln_hint_nodes / ln_checked_at for the Stats concentration panel ("Mints that can fail
//     together", routes/stats.ts). A failed or undecodable quote never overwrites the stored node;
//   - one row per quote in mint_quote_checks (answered or not), kept 35 days. Since methodology 13 the last 7 days of
//     them are the audit part's fallback when cashu.info has nothing usable (shared/auditScore.ts quoteFallbackPoints).
//
// Schedule: a cron tick every hour (cron.ts); every mint has ONE fixed hour of the UTC day (a hash of its URL), so the
// load is spread over the day; inside a tick the mints go one at a time after a random start offset with a pause between
// mints. A tick right after a suspected vantage outage does nothing (our own network, not the mints, would be failing).
// Every request goes through safeFetch (SSRF guard, timeout, no redirects for a POST).
import { createHash } from 'node:crypto'
import { pool } from './db.js'
import { safeFetch, readJsonLimited } from './ssrf.js'
import { bolt11AmountMsat, bolt11Nodes, BOLT11_MAX_LENGTH, type Bolt11Nodes } from './bolt11.js'
import { isNutOffered, isNutDeclaredSupported } from './shared/nutSupport.js'

export const QUOTE_SLOTS_PER_DAY = 24
export const QUOTE_FETCH_TIMEOUT_MS = 15_000
export const QUOTE_TICK_JITTER_MAX_MS = 5 * 60_000
export const QUOTE_MINT_PAUSE_MS = 2_000
/** A deposit quote above this many sats is not asked for (the mint's smallest amount is normally 1). */
export const QUOTE_MAX_AMOUNT_SAT = 100_000
/** Rows of mint_quote_checks older than this are deleted by the tick. */
export const QUOTE_KEEP_DAYS = 35
/** A vantage outage classified this recently skips the tick. */
export const QUOTE_VANTAGE_SKIP_MS = 10 * 60_000
/** Quote responses are small JSON objects; anything bigger is a failure. */
export const QUOTE_RESPONSE_CAP = 32 * 1024
const ONLINE_WINDOW_MINUTES = 15
const MAX_REASON_LEN = 40

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The fixed hour of the UTC day (0-23) in which `url` is checked. */
export function quoteSlotOf(url: string): number {
  return createHash('sha256').update(url).digest().readUInt32BE(0) % QUOTE_SLOTS_PER_DAY
}

export interface QuotePlan {
  /** Amount of the deposit quote in sat, or null when the mint offers no bolt11/sat deposits (nothing is asked). */
  mintAmount: number | null
  /** Whether a withdrawal quote is asked after a usable deposit quote. */
  melt: boolean
}

function bolt11SatMethod(nut: unknown): Obj | null {
  if (!isNutOffered(nut) || !isObj(nut)) return null
  const methods = nut['methods']
  if (!Array.isArray(methods)) return null
  const m = methods.find(x => isObj(x) && x['method'] === 'bolt11' && x['unit'] === 'sat')
  return isObj(m) ? m : null
}

const amountOf = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null)

/**
 * What to ask a mint, from its stored /v1/info `nuts`: a bolt11/sat deposit quote at max(1, min_amount) when NUT-04
 * offers it (not switched off) and that amount is within the method's max_amount and QUOTE_MAX_AMOUNT_SAT; a withdrawal
 * quote when NUT-05 offers bolt11/sat and the amount is inside its limits too (a mint is never asked for something its own
 * settings refuse, so a refusal is the mint's answer, not our mistake).
 */
export function quotePlanOf(nuts: Obj | null | undefined): QuotePlan {
  if (!nuts) return { mintAmount: null, melt: false }
  // A mint behind NUT-21/22 authentication may protect its quote endpoints: we hold no token, so its refusal would be
  // our missing login, not the mint's fault. Such mints are not asked.
  if (isNutDeclaredSupported(nuts['21']) || isNutDeclaredSupported(nuts['22'])) return { mintAmount: null, melt: false }
  const mint = bolt11SatMethod(nuts['4'])
  if (!mint) return { mintAmount: null, melt: false }
  const amount = Math.max(1, amountOf(mint['min_amount']) ?? 1)
  const mintMax = amountOf(mint['max_amount'])
  if (amount > QUOTE_MAX_AMOUNT_SAT || (mintMax !== null && mintMax > 0 && amount > mintMax)) return { mintAmount: null, melt: false }
  const melt = bolt11SatMethod(nuts['5'])
  let meltOk = melt !== null
  if (melt) {
    const min = amountOf(melt['min_amount'])
    const max = amountOf(melt['max_amount'])
    if (min !== null && amount < min) meltOk = false
    if (max !== null && max > 0 && amount > max) meltOk = false
  }
  return { mintAmount: amount, melt: meltOk }
}

export type QuoteOutcome = { ok: true; body: Obj } | { ok: false; reason: string }

export interface QuoteDeps {
  postJson: (url: string, body: string) => Promise<QuoteOutcome>
  storeChecks: (url: string, rows: ReadonlyArray<{ kind: 'mint' | 'melt'; ok: boolean; reason: string | null }>) => Promise<void>
  storeNodes: (url: string, nodes: Bolt11Nodes) => Promise<void>
}

export interface QuoteCheckResult {
  mintOk: boolean | null
  meltOk: boolean | null
  nodes: Bolt11Nodes | null
}

/** One mint: the deposit quote, then (if planned and the invoice is usable) the withdrawal quote. Never throws. */
export async function checkMintQuotes(url: string, plan: QuotePlan, deps: QuoteDeps): Promise<QuoteCheckResult> {
  const result: QuoteCheckResult = { mintOk: null, meltOk: null, nodes: null }
  if (plan.mintAmount === null) return result
  const rows: Array<{ kind: 'mint' | 'melt'; ok: boolean; reason: string | null }> = []
  const mint = await deps.postJson(`${url}/v1/mint/quote/bolt11`, JSON.stringify({ amount: plan.mintAmount, unit: 'sat' }))
  let invoice: string | null = null
  if (mint.ok) {
    const req = mint.body['request']
    const quote = mint.body['quote']
    if (typeof req === 'string' && req.length > 0 && req.length <= BOLT11_MAX_LENGTH && typeof quote === 'string' && quote.length > 0) {
      // Methodology 18: a string that is no invoice, or an invoice for another amount, is not an answer to the request.
      if (bolt11AmountMsat(req) === BigInt(plan.mintAmount) * 1000n) {
        invoice = req
        rows.push({ kind: 'mint', ok: true, reason: null })
      } else {
        rows.push({ kind: 'mint', ok: false, reason: 'bad-invoice' })
      }
    } else {
      rows.push({ kind: 'mint', ok: false, reason: 'bad-response' })
    }
  } else {
    rows.push({ kind: 'mint', ok: false, reason: mint.reason })
  }
  result.mintOk = rows[0]!.ok
  if (invoice !== null) {
    result.nodes = bolt11Nodes(invoice)
    if (plan.melt) {
      const melt = await deps.postJson(`${url}/v1/melt/quote/bolt11`, JSON.stringify({ request: invoice, unit: 'sat' }))
      const ok = melt.ok && typeof melt.body['quote'] === 'string' && (melt.body['quote'] as string).length > 0
      rows.push({ kind: 'melt', ok, reason: ok ? null : (melt.ok ? 'bad-response' : melt.reason) })
      result.meltOk = ok
    }
  }
  try {
    await deps.storeChecks(url, rows)
    if (result.nodes) await deps.storeNodes(url, result.nodes)
  } catch {
    // a failed write is logged by the tick's counts only; the next day tries again
  }
  return result
}

// ── Defaults (network, database) ────────────────────────────────────────────

async function defaultPostJson(url: string, body: string): Promise<QuoteOutcome> {
  let reason = 'network'
  const res = await safeFetch(url, {
    timeoutMs: QUOTE_FETCH_TIMEOUT_MS,
    jsonBody: body,
    headers: { Accept: 'application/json' },
    onRejected: r => { reason = r },
    onError: err => { reason = err instanceof Error && err.name === 'TimeoutError' ? 'timeout' : 'network' },
  })
  if (!res) return { ok: false, reason }
  if (!res.ok) {
    void res.body?.cancel().catch(() => undefined)
    return { ok: false, reason: `http-${res.status}`.slice(0, MAX_REASON_LEN) }
  }
  try {
    const json = await readJsonLimited(res, QUOTE_RESPONSE_CAP)
    return isObj(json) ? { ok: true, body: json } : { ok: false, reason: 'bad-response' }
  } catch {
    return { ok: false, reason: 'bad-response' }
  }
}

async function defaultStoreChecks(url: string, rows: ReadonlyArray<{ kind: 'mint' | 'melt'; ok: boolean; reason: string | null }>): Promise<void> {
  if (rows.length === 0) return
  await pool.query(
    `INSERT INTO mint_quote_checks (url, kind, ok, reason)
     SELECT $1, t.kind, t.ok, t.reason FROM unnest($2::text[], $3::boolean[], $4::text[]) AS t(kind, ok, reason)`,
    [url, rows.map(r => r.kind), rows.map(r => r.ok), rows.map(r => r.reason)],
  )
}

async function defaultStoreNodes(url: string, nodes: Bolt11Nodes): Promise<void> {
  await pool.query(
    'UPDATE mints SET ln_payee = $2, ln_hint_nodes = $3::text[], ln_checked_at = NOW() WHERE url = $1',
    [url, nodes.payee, nodes.hintNodes],
  )
}

export interface QuoteTarget { url: string; nuts: Obj | null }

/** Online mints (newest probe within 15 minutes succeeded) with their stored `nuts`. */
async function defaultListTargets(): Promise<QuoteTarget[]> {
  const res = await pool.query(
    `SELECT m.url, m.nuts_limits FROM mints m
       JOIN (
         SELECT DISTINCT ON (url) url, online FROM mint_history
          WHERE checked_at > NOW() - INTERVAL '${ONLINE_WINDOW_MINUTES} minutes'
          ORDER BY url, checked_at DESC
       ) latest ON latest.url = m.url AND latest.online
      ORDER BY m.url`,
  )
  return (res.rows as Array<{ url: string; nuts_limits: unknown }>).map(r => ({ url: r.url, nuts: isObj(r.nuts_limits) ? r.nuts_limits : null }))
}

async function defaultPrune(): Promise<void> {
  await pool.query(`DELETE FROM mint_quote_checks WHERE checked_at < NOW() - INTERVAL '${QUOTE_KEEP_DAYS} days'`)
}

// ── The tick ────────────────────────────────────────────────────────────────

export interface QuoteTickOptions {
  deps?: QuoteDeps
  now?: () => Date
  random?: () => number
  sleep?: (ms: number) => Promise<void>
  listTargets?: () => Promise<QuoteTarget[]>
  prune?: () => Promise<void>
  lastVantageOutageAt?: () => string | null
  log?: (line: string) => void
}

export interface QuoteTickStats {
  skipped: 'vantage-outage' | 'running' | null
  slot: number
  mints: number
  mintOk: number
  mintFailed: number
  meltOk: number
  meltFailed: number
  nodes: number
}

const defaultSleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))
let running = false

/** One hourly tick: the online mints of this UTC hour's slot, one at a time. Never throws; logs one counts-only line. */
export async function runQuoteTick(opts: QuoteTickOptions = {}): Promise<QuoteTickStats> {
  const now = opts.now ?? (() => new Date())
  const random = opts.random ?? Math.random
  const sleep = opts.sleep ?? defaultSleep
  const log = opts.log ?? ((line: string) => console.log(line))
  const deps = opts.deps ?? { postJson: defaultPostJson, storeChecks: defaultStoreChecks, storeNodes: defaultStoreNodes }
  const slot = now().getUTCHours() % QUOTE_SLOTS_PER_DAY
  const stats: QuoteTickStats = { skipped: null, slot, mints: 0, mintOk: 0, mintFailed: 0, meltOk: 0, meltFailed: 0, nodes: 0 }

  const outageAt = (opts.lastVantageOutageAt ?? (() => null))()
  if (outageAt !== null) {
    const age = now().getTime() - Date.parse(outageAt)
    if (Number.isFinite(age) && age >= 0 && age <= QUOTE_VANTAGE_SKIP_MS) {
      log(`[quotes] slot ${slot}: skipped (suspected vantage outage)`)
      return { ...stats, skipped: 'vantage-outage' }
    }
  }
  if (running) {
    log(`[quotes] slot ${slot}: skipped (previous tick still running)`)
    return { ...stats, skipped: 'running' }
  }
  running = true
  try {
    await (opts.prune ?? defaultPrune)().catch(() => undefined)
    const targets = (await (opts.listTargets ?? defaultListTargets)()).filter(t => quoteSlotOf(t.url) === slot)
    const planned = targets.map(t => ({ url: t.url, plan: quotePlanOf(t.nuts) })).filter(t => t.plan.mintAmount !== null)
    stats.mints = planned.length
    if (planned.length > 0) await sleep(Math.floor(random() * QUOTE_TICK_JITTER_MAX_MS))
    for (let i = 0; i < planned.length; i++) {
      if (i > 0) await sleep(QUOTE_MINT_PAUSE_MS)
      const r = await checkMintQuotes(planned[i]!.url, planned[i]!.plan, deps)
      if (r.mintOk === true) stats.mintOk++
      if (r.mintOk === false) stats.mintFailed++
      if (r.meltOk === true) stats.meltOk++
      if (r.meltOk === false) stats.meltFailed++
      if (r.nodes) stats.nodes++
    }
  } catch {
    // the list query failed: nothing was asked or written; the next hour tries its own slot
  } finally {
    running = false
  }
  log(`[quotes] slot ${slot}: mints ${stats.mints}, deposit ok ${stats.mintOk} failed ${stats.mintFailed}, withdrawal ok ${stats.meltOk} failed ${stats.meltFailed}, nodes ${stats.nodes}`)
  return stats
}
