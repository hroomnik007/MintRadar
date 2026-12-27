// Lightning node names for "Mints that can fail together" on Stats (2026-12-14, owner's ask after item 5b): the node keys
// the daily quote check learned (quoteCheck.ts, mints.ln_payee / ln_hint_nodes) are looked up in the public Lightning graph
// of mempool.space (the same source cashu.info's /infrastructure page names), so the panel can show "minibits.cash ·
// 28 channels · 2.98 BTC" instead of a bare key, or say that a node is not in the public graph (a private node).
//
// Every hour at minute 47 (cron.ts), the node keys of the mints whose node is fresh (7 days, as the panel) and that were
// not looked up in the last LN_NODE_REFRESH_MS are asked, one at a time with a pause: about one request per node a day
// (≈ 50 a day). Only public node keys are sent; no mint URL, no visitor data. One row per node in ln_nodes; a failed
// request (timeout, 5xx, bad body) keeps the previous row and is tried again next hour. Rows not looked up for
// LN_NODE_KEEP_DAYS are deleted.
//
// MEMPOOL_API_URL (default https://mempool.space/api) lets the owner point it at a self-hosted mempool instance; an empty
// value or "off" turns the lookup off (the panel then shows keys only, as before).
import { pool } from './db.js'
import { safeFetch, readJsonLimited } from './ssrf.js'
import { LN_NODE_MAX_AGE_MS } from './concentration.js'

export const MEMPOOL_API_DEFAULT = 'https://mempool.space/api'
export const LN_NODE_FETCH_TIMEOUT_MS = 15_000
export const LN_NODE_PAUSE_MS = 1_500
/** A node is looked up again after this long. */
export const LN_NODE_REFRESH_MS = 24 * 3600_000
export const LN_NODE_KEEP_DAYS = 30
/** At most this many nodes per run (the rest wait for the next hour). */
export const LN_NODE_MAX_PER_RUN = 120
export const LN_NODE_RESPONSE_CAP = 64 * 1024
export const LN_ALIAS_MAX_LEN = 48
const NODE_KEY_RE = /^0[23][0-9a-f]{64}$/

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The mempool API base without a trailing slash, or null when the lookup is off. Only https URLs are used. */
export function mempoolApiUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = env['MEMPOOL_API_URL']
  if (raw === undefined) return MEMPOOL_API_DEFAULT
  const t = raw.trim()
  if (t === '' || t.toLowerCase() === 'off') return null
  try {
    const u = new URL(t)
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) return null
    return `${u.origin}${u.pathname.replace(/\/+$/, '')}`
  } catch {
    return null
  }
}

export function isNodeKey(v: unknown): v is string {
  return typeof v === 'string' && NODE_KEY_RE.test(v)
}

/**
 * A node alias safe to show: control and bidi-override characters removed, whitespace collapsed, at most
 * LN_ALIAS_MAX_LEN characters; null when nothing is left. Aliases are chosen freely by node operators (untrusted).
 */
export function cleanAlias(v: unknown): string | null {
  if (typeof v !== 'string') return null
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\s+/g, ' ').trim()
  if (s === '') return null
  const chars = [...s]
  return chars.length > LN_ALIAS_MAX_LEN ? `${chars.slice(0, LN_ALIAS_MAX_LEN - 1).join('')}…` : s
}

const nonNegInt = (v: unknown): number | null => {
  const n = typeof v === 'string' && /^\d{1,16}$/.test(v) ? Number(v) : v
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null
}

/** An autonomous system number (1 to 4294967294; 0 and the reserved maximum mean "none"). */
export function asNumber(v: unknown): number | null {
  const n = nonNegInt(v)
  return n !== null && n >= 1 && n < 4294967295 ? n : null
}

/** A two-letter country code in capitals, or null. */
export function countryCode(v: unknown): string | null {
  return typeof v === 'string' && /^[A-Za-z]{2}$/.test(v) ? v.toUpperCase() : null
}

export type NodeLookup =
  | { kind: 'found'; alias: string | null; capacitySat: number | null; channels: number | null
      /** Hosting network of the node's clearnet address (ST3, 2026-12-16); null for a Tor-only node. */
      asNumber: number | null; asOrg: string | null; country: string | null }
  | { kind: 'not-in-graph' }
  | { kind: 'failed' }

/** Reads mempool's GET /v1/lightning/nodes/{key} answer. A body without the asked key counts as failed. */
export function parseNodeResponse(key: string, body: unknown): NodeLookup {
  if (!isObj(body) || body['public_key'] !== key) return { kind: 'failed' }
  return {
    kind: 'found',
    alias: cleanAlias(body['alias']),
    capacitySat: nonNegInt(body['capacity']),
    channels: nonNegInt(body['active_channel_count']),
    asNumber: asNumber(body['as_number']),
    // The AS name is set by whoever registered the network: shown like an alias (cleaned, capped).
    asOrg: asNumber(body['as_number']) === null ? null : cleanAlias(body['as_organization']),
    country: asNumber(body['as_number']) === null ? null : countryCode(body['iso_code']),
  }
}

export interface LnNodeDeps {
  getJson: (url: string) => Promise<{ status: number; body: unknown } | null>
  listKeys: () => Promise<string[]>
  store: (key: string, r: Exclude<NodeLookup, { kind: 'failed' }>) => Promise<void>
  prune: () => Promise<void>
}

/** One GET of the mempool API: its status and, for a 2xx, the JSON body; null when it failed. */
export async function fetchNodeJson(url: string, timeoutMs: number): Promise<{ status: number; body: unknown } | null> {
  const res = await safeFetch(url, { timeoutMs, headers: { Accept: 'application/json' } })
  if (!res) return null
  if (!res.ok) {
    void res.body?.cancel().catch(() => undefined)
    return { status: res.status, body: null }
  }
  try {
    return { status: res.status, body: await readJsonLimited(res, LN_NODE_RESPONSE_CAP) }
  } catch {
    return null
  }
}

/** Node keys of mints with a fresh node (hint first hop, else payee), not looked up within LN_NODE_REFRESH_MS. */
async function defaultListKeys(): Promise<string[]> {
  const res = await pool.query(
    `SELECT DISTINCT COALESCE(m.ln_hint_nodes[1], m.ln_payee) AS node
       FROM mints m
       LEFT JOIN ln_nodes n ON n.pubkey = COALESCE(m.ln_hint_nodes[1], m.ln_payee)
      WHERE m.ln_payee IS NOT NULL
        AND m.ln_checked_at > NOW() - ($1::bigint * INTERVAL '1 millisecond')
        AND (n.checked_at IS NULL OR n.checked_at < NOW() - ($2::bigint * INTERVAL '1 millisecond') OR n.as_checked = false)
      ORDER BY 1
      LIMIT $3`,
    [LN_NODE_MAX_AGE_MS, LN_NODE_REFRESH_MS, LN_NODE_MAX_PER_RUN],
  )
  return (res.rows as Array<{ node: unknown }>).map(r => r.node).filter(isNodeKey)
}

async function defaultStore(key: string, r: Exclude<NodeLookup, { kind: 'failed' }>): Promise<void> {
  const found = r.kind === 'found'
  await pool.query(
    `INSERT INTO ln_nodes (pubkey, in_graph, alias, capacity_sat, channels, as_number, as_org, country, as_checked, checked_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, NOW())
     ON CONFLICT (pubkey) DO UPDATE SET in_graph = EXCLUDED.in_graph, alias = EXCLUDED.alias,
       capacity_sat = EXCLUDED.capacity_sat, channels = EXCLUDED.channels, as_number = EXCLUDED.as_number,
       as_org = EXCLUDED.as_org, country = EXCLUDED.country, as_checked = true, checked_at = EXCLUDED.checked_at`,
    [key, found, found ? r.alias : null, found ? r.capacitySat : null, found ? r.channels : null,
      found ? r.asNumber : null, found ? r.asOrg : null, found ? r.country : null],
  )
}

async function defaultPrune(): Promise<void> {
  await pool.query(`DELETE FROM ln_nodes WHERE checked_at < NOW() - INTERVAL '${LN_NODE_KEEP_DAYS} days'`)
}

export interface LnNodeRunOptions {
  deps?: Partial<LnNodeDeps>
  apiUrl?: string | null
  sleep?: (ms: number) => Promise<void>
  log?: (line: string) => void
}

export interface LnNodeRunStats { skipped: 'off' | 'running' | null; nodes: number; found: number; notInGraph: number; failed: number }

const defaultSleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))
let running = false

/** One run: looks up the due node keys one at a time. Never throws; logs one counts-only line when it asked anything. */
export async function runLnNodeLookups(opts: LnNodeRunOptions = {}): Promise<LnNodeRunStats> {
  const api = opts.apiUrl === undefined ? mempoolApiUrl() : opts.apiUrl
  const stats: LnNodeRunStats = { skipped: null, nodes: 0, found: 0, notInGraph: 0, failed: 0 }
  if (api === null) return { ...stats, skipped: 'off' }
  if (running) return { ...stats, skipped: 'running' }
  const deps: LnNodeDeps = { getJson: url => fetchNodeJson(url, LN_NODE_FETCH_TIMEOUT_MS), listKeys: defaultListKeys, store: defaultStore, prune: defaultPrune, ...opts.deps }
  const sleep = opts.sleep ?? defaultSleep
  const log = opts.log ?? ((line: string) => console.log(line))
  running = true
  try {
    await deps.prune().catch(() => undefined)
    const keys = (await deps.listKeys()).filter(isNodeKey).slice(0, LN_NODE_MAX_PER_RUN)
    stats.nodes = keys.length
    for (let i = 0; i < keys.length; i++) {
      if (i > 0) await sleep(LN_NODE_PAUSE_MS)
      const key = keys[i]!
      const res = await deps.getJson(`${api}/v1/lightning/nodes/${key}`).catch(() => null)
      // mempool answers 404 for a key it has no node announcement for: a private node (or one not seen yet).
      const r: NodeLookup = res === null ? { kind: 'failed' }
        : res.status === 404 ? { kind: 'not-in-graph' }
        : res.status === 200 ? parseNodeResponse(key, res.body)
        : { kind: 'failed' }
      if (r.kind === 'failed') {
        stats.failed++
        continue
      }
      await deps.store(key, r)
      if (r.kind === 'found') stats.found++
      else stats.notInGraph++
    }
  } catch {
    // the list query failed: nothing was asked; the next hour tries again
  } finally {
    running = false
  }
  if (stats.nodes > 0) log(`[ln-nodes] nodes ${stats.nodes}, found ${stats.found}, not in graph ${stats.notInGraph}, failed ${stats.failed}`)
  return stats
}
