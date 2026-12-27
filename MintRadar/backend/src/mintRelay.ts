// Token Inspector relay (2026-12-13 review, U5): the requests the Token Inspector makes to a TRACKED mint go through
// this server, so the mint never sees the visitor's IP address. Untracked mints are still contacted by the browser
// (owner decision 2026-12-13): this relay only talks to mints that are already in the `mints` table.
//
// What passes through, and nothing else:
//   GET  /v1/info, /v1/keysets, /v1/keys, /v1/keys/<keyset id>   public data, cached here 10 minutes per mint and path
//   POST /v1/checkstate with { "Ys": [...] }                      NUT-07; Y = hash_to_curve(secret), never the secret
//   POST /v1/melt/quote/bolt11 with { "quote": "<id>" }          NUT-05 state of one withdrawal (the "Stuck payment check",
//        2026-12-26). The mint is asked with GET /v1/melt/quote/bolt11/<id>; the visitor sends the id in a body so that it
//        never stands in an access log. The answer (invoice, amount, proof of payment) is passed on, never cached or logged.
//        A 4xx answer that is not JSON keeps its status with an empty JSON object of ours (the mint's text is dropped), so
//        the check can say the mint refused instead of "did not answer" (2026-12-27).
// The token itself, its proofs and secrets never reach this server: the browser decodes the token and sends only the
// Y values. The body is rebuilt from the validated Ys, so no other field can be forwarded. Ys are never logged or stored.
//
// Our address must not get banned by a mint (owner, 2026-12-13): the GETs come from the cache (one shared request per
// mint and path in flight; a failed answer is kept 30 s), requests that miss the cache are limited per mint, and checkstate is
// limited per visitor address (rateLimits.ts) and per mint (here). The cache is limited by bytes as well as entries, since a
// mint chooses the size of its answers (audit run-6, findings 8 and 9).
import { pool } from './db.js'
import { normalizeUrl } from './discovery.js'
import { isAllowedUrl } from './allowlist.js'
import { safeFetch, readBodyLimited, RESPONSE_CAPS } from './ssrf.js'

export const RELAY_CACHE_TTL_MS = 10 * 60_000
export const RELAY_CACHE_MAX_ENTRIES = 500
/** A failed or error answer is repeated from here for this long instead of asking the mint again. */
export const RELAY_ERROR_TTL_MS = 30_000
export const RELAY_CACHE_MAX_BYTES = 48 * 1024 * 1024
/** One keyset is a few KB (at most 128 keys). */
export const RELAY_KEYSET_MAX_BYTES = 256 * 1024
/** GETs to ONE mint that the cache could not answer, from all visitors together, per minute. */
export const RELAY_MISSES_PER_MINT_PER_MINUTE = 60
export const RELAY_TIMEOUT_MS = 8_000
/** cashu-ts sends checkstate in chunks of the mint's max array length; 100 Ys covers the usual limit. */
export const MAX_YS_PER_REQUEST = 100
/** checkstate requests to ONE mint from all visitors together, per minute. */
export const CHECKSTATE_PER_MINT_PER_MINUTE = 30

const KEYSET_ID_RE = /^[0-9a-f]{12,132}$/i
const Y_RE = /^0[23][0-9a-f]{64}$/
/** A quote id is chosen by the mint: a UUID or another random URL-safe string. Same rule in src/utils/meltQuoteCheck.ts. */
const QUOTE_ID_RE = /^[A-Za-z0-9_-]{8,128}$/
export const MELT_QUOTE_PATH = '/v1/melt/quote/bolt11'
const MELT_QUOTE_MAX_BYTES = 64 * 1024

export type RelayPath = '/v1/info' | '/v1/keysets' | '/v1/keys' | `/v1/keys/${string}` | '/v1/checkstate' | typeof MELT_QUOTE_PATH

/** The path if it is one this relay forwards for the given method, else null. */
export function relayPathFor(method: string, path: unknown): RelayPath | null {
  if (typeof path !== 'string' || path.length > 160) return null
  if (method === 'POST') return path === '/v1/checkstate' || path === MELT_QUOTE_PATH ? path : null
  if (method !== 'GET') return null
  if (path === '/v1/info' || path === '/v1/keysets' || path === '/v1/keys') return path
  const m = /^\/v1\/keys\/([^/?#]+)$/.exec(path)
  return m && KEYSET_ID_RE.test(m[1]!) ? `/v1/keys/${m[1]!.toLowerCase()}` : null
}

/** The forwarded checkstate body, rebuilt from the validated Ys only, or null when the body is anything else. */
export function checkstateBody(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
  const keys = Object.keys(body)
  if (keys.length !== 1 || keys[0] !== 'Ys') return null
  const ys = (body as { Ys: unknown }).Ys
  if (!Array.isArray(ys) || ys.length === 0 || ys.length > MAX_YS_PER_REQUEST) return null
  if (!ys.every(y => typeof y === 'string' && Y_RE.test(y))) return null
  return JSON.stringify({ Ys: ys })
}

/** The quote id of a { quote } body, or null when the body is anything else. */
export function meltQuoteIdOf(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
  const keys = Object.keys(body)
  if (keys.length !== 1 || keys[0] !== 'quote') return null
  const id = (body as { quote: unknown }).quote
  return typeof id === 'string' && QUOTE_ID_RE.test(id) ? id : null
}

/** The stored URL of a tracked mint the relay may contact, or null. */
export async function trackedMintUrl(raw: unknown): Promise<string | null> {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048 || !raw.startsWith('https://')) return null
  const url = normalizeUrl(raw)
  if (!isAllowedUrl(url)) return null
  const { rows } = await pool.query('SELECT url FROM mints WHERE url = $1', [url])
  return rows.length > 0 ? (rows[0] as { url: string }).url : null
}

export interface RelayAnswer { status: number; body: Buffer }

const cache = new Map<string, { answer: RelayAnswer | null; expiresAt: number }>()
let cacheBytes = 0
const inFlight = new Map<string, Promise<RelayAnswer | null>>()
const checkstateWindow = new Map<string, { count: number; resetAt: number }>()
const missWindow = new Map<string, { count: number; resetAt: number }>()

function dropCached(key: string): void {
  cacheBytes -= cache.get(key)?.answer?.body.length ?? 0
  cache.delete(key)
}

function putCached(key: string, answer: RelayAnswer | null, ttlMs: number): void {
  dropCached(key)
  cache.set(key, { answer, expiresAt: Date.now() + ttlMs })
  cacheBytes += answer?.body.length ?? 0
  for (const oldest of cache.keys()) {
    if (cache.size <= RELAY_CACHE_MAX_ENTRIES && cacheBytes <= RELAY_CACHE_MAX_BYTES) break
    dropCached(oldest)
  }
}

/** Bytes held by the answer cache (tests). */
export function relayCacheBytes(): number { return cacheBytes }

export function _resetMintRelay(): void {
  cache.clear()
  cacheBytes = 0
  missWindow.clear()
  inFlight.clear()
  checkstateWindow.clear()
}

function capFor(path: RelayPath): number {
  if (path === '/v1/info') return RESPONSE_CAPS.mintInfo
  if (path === '/v1/keysets') return RESPONSE_CAPS.mintKeysets
  if (path === '/v1/checkstate') return 256 * 1024
  if (path === MELT_QUOTE_PATH) return MELT_QUOTE_MAX_BYTES
  return path === '/v1/keys' ? RESPONSE_CAPS.mintKeys : RELAY_KEYSET_MAX_BYTES
}

async function forward(mintUrl: string, path: RelayPath, jsonBody?: string, idSegment = '', keepClientError = false): Promise<RelayAnswer | null> {
  const res = await safeFetch(`${mintUrl}${path}${idSegment}`, {
    timeoutMs: RELAY_TIMEOUT_MS,
    headers: { Accept: 'application/json' },
    ...(jsonBody !== undefined ? { jsonBody } : {}),
  })
  if (!res) return null
  try {
    const body = await readBodyLimited(res, capFor(path))
    // Only a JSON answer is passed on (a mint's error is JSON too: { detail, code }); anything else is a failed request.
    const type = res.headers.get('content-type') ?? ''
    if (!/^application\/json\b/i.test(type) && !(res.ok && body.length > 0 && (body[0] === 0x7b || body[0] === 0x5b))) return clientError(res.status, keepClientError)
    return { status: res.status, body }
  } catch {
    return clientError(res.status, keepClientError)
  }
}

/**
 * A cached public GET of a tracked mint: one upstream request per mint and path in flight, 2xx kept 10 minutes, anything
 * else 30 s. 'busy' = the mint's budget of uncached requests is used up this minute.
 */
export async function relayGet(mintUrl: string, path: RelayPath, now = Date.now()): Promise<RelayAnswer | null | 'busy'> {
  const key = `${mintUrl}${path}`
  const hit = cache.get(key)
  if (hit && hit.expiresAt > now) return hit.answer
  const pending = inFlight.get(key)
  if (pending) return pending
  if (!takeBudget(missWindow, mintUrl, RELAY_MISSES_PER_MINT_PER_MINUTE, now)) return 'busy'
  const p = forward(mintUrl, path).then(answer => {
    const ok = answer !== null && answer.status >= 200 && answer.status < 300
    putCached(key, answer, ok ? RELAY_CACHE_TTL_MS : RELAY_ERROR_TTL_MS)
    return answer
  }).finally(() => inFlight.delete(key))
  inFlight.set(key, p)
  return p
}

/** True while the mint still has budget this minute for checkstate and melt quote requests (counts the request). */
export function takeCheckstateBudget(mintUrl: string, now = Date.now()): boolean {
  return takeBudget(checkstateWindow, mintUrl, CHECKSTATE_PER_MINT_PER_MINUTE, now)
}

function takeBudget(store: Map<string, { count: number; resetAt: number }>, key: string, max: number, now: number): boolean {
  const w = store.get(key)
  if (!w || now >= w.resetAt) {
    store.set(key, { count: 1, resetAt: now + 60_000 })
    return true
  }
  if (w.count >= max) return false
  w.count++
  return true
}

export function relayCheckstate(mintUrl: string, body: string): Promise<RelayAnswer | null> {
  return forward(mintUrl, '/v1/checkstate', body)
}

/**
 * The mint answered a withdrawal lookup with a 4xx that is not JSON (Minibits: 400 text/plain for an id that is not a
 * UUID; Lek Mint, no Lightning: 404 HTML), or with a 4xx body over the size cap. The mint did answer, so its status goes
 * on with an empty JSON object of ours; the mint's own text is dropped. Anything else stays a failed request (null).
 */
function clientError(status: number, keep: boolean): RelayAnswer | null {
  return keep && status >= 400 && status < 500 ? { status, body: Buffer.from('{}') } : null
}

/**
 * The current state of one withdrawal; `id` must come from meltQuoteIdOf(). Never cached: the state changes.
 * A 4xx answer that is not JSON keeps its status (see clientError); the other relay paths still drop it.
 */
export function relayMeltQuote(mintUrl: string, id: string): Promise<RelayAnswer | null> {
  return forward(mintUrl, MELT_QUOTE_PATH, undefined, `/${id}`, true)
}

const sweep = setInterval(() => {
  const now = Date.now()
  for (const [k, v] of cache) if (v.expiresAt <= now) dropCached(k)
  for (const [k, v] of missWindow) if (v.resetAt <= now) missWindow.delete(k)
  for (const [k, v] of checkstateWindow) if (v.resetAt <= now) checkstateWindow.delete(k)
}, 60_000)
sweep.unref?.()
