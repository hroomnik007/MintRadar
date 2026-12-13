// Token Inspector relay (2026-12-13 review, U5): the requests the Token Inspector makes to a TRACKED mint go through
// this server, so the mint never sees the visitor's IP address. Untracked mints are still contacted by the browser
// (owner decision 2026-12-13): this relay only talks to mints that are already in the `mints` table.
//
// What passes through, and nothing else:
//   GET  /v1/info, /v1/keysets, /v1/keys, /v1/keys/<keyset id>   public data, cached here 10 minutes per mint and path
//   POST /v1/checkstate with { "Ys": [...] }                      NUT-07; Y = hash_to_curve(secret), never the secret
// The token itself, its proofs and secrets never reach this server: the browser decodes the token and sends only the
// Y values. The body is rebuilt from the validated Ys, so no other field can be forwarded. Ys are never logged or stored.
//
// Our address must not get banned by a mint (owner, 2026-12-13): the GETs come from the cache (one shared request per
// mint and path in flight), and checkstate is limited per visitor address (rateLimits.ts) and per mint (here).
import { pool } from './db.js'
import { normalizeUrl } from './discovery.js'
import { isAllowedUrl } from './allowlist.js'
import { safeFetch, readBodyLimited, RESPONSE_CAPS } from './ssrf.js'

export const RELAY_CACHE_TTL_MS = 10 * 60_000
export const RELAY_CACHE_MAX_ENTRIES = 500
export const RELAY_TIMEOUT_MS = 8_000
/** cashu-ts sends checkstate in chunks of the mint's max array length; 100 Ys covers the usual limit. */
export const MAX_YS_PER_REQUEST = 100
/** checkstate requests to ONE mint from all visitors together, per minute. */
export const CHECKSTATE_PER_MINT_PER_MINUTE = 30

const KEYSET_ID_RE = /^[0-9a-f]{12,132}$/i
const Y_RE = /^0[23][0-9a-f]{64}$/

export type RelayPath = '/v1/info' | '/v1/keysets' | '/v1/keys' | `/v1/keys/${string}` | '/v1/checkstate'

/** The path if it is one this relay forwards for the given method, else null. */
export function relayPathFor(method: string, path: unknown): RelayPath | null {
  if (typeof path !== 'string' || path.length > 160) return null
  if (method === 'POST') return path === '/v1/checkstate' ? '/v1/checkstate' : null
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

/** The stored URL of a tracked mint the relay may contact, or null. */
export async function trackedMintUrl(raw: unknown): Promise<string | null> {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048 || !raw.startsWith('https://')) return null
  const url = normalizeUrl(raw)
  if (!isAllowedUrl(url)) return null
  const { rows } = await pool.query('SELECT url FROM mints WHERE url = $1', [url])
  return rows.length > 0 ? (rows[0] as { url: string }).url : null
}

export interface RelayAnswer { status: number; body: Buffer }

const cache = new Map<string, { answer: RelayAnswer; expiresAt: number }>()
const inFlight = new Map<string, Promise<RelayAnswer | null>>()
const checkstateWindow = new Map<string, { count: number; resetAt: number }>()

export function _resetMintRelay(): void {
  cache.clear()
  inFlight.clear()
  checkstateWindow.clear()
}

function capFor(path: RelayPath): number {
  if (path === '/v1/info') return RESPONSE_CAPS.mintInfo
  if (path === '/v1/keysets') return RESPONSE_CAPS.mintKeysets
  if (path === '/v1/checkstate') return 256 * 1024
  return RESPONSE_CAPS.mintKeys
}

async function forward(mintUrl: string, path: RelayPath, jsonBody?: string): Promise<RelayAnswer | null> {
  const res = await safeFetch(`${mintUrl}${path}`, {
    timeoutMs: RELAY_TIMEOUT_MS,
    headers: { Accept: 'application/json' },
    ...(jsonBody !== undefined ? { jsonBody } : {}),
  })
  if (!res) return null
  try {
    const body = await readBodyLimited(res, capFor(path))
    // Only a JSON answer is passed on (a mint's error is JSON too: { detail, code }); anything else is a failed request.
    const type = res.headers.get('content-type') ?? ''
    if (!/^application\/json\b/i.test(type) && !(res.ok && body.length > 0 && (body[0] === 0x7b || body[0] === 0x5b))) return null
    return { status: res.status, body }
  } catch {
    return null
  }
}

/** A cached public GET of a tracked mint: one upstream request per mint and path in flight, 2xx kept 10 minutes. */
export async function relayGet(mintUrl: string, path: RelayPath, now = Date.now()): Promise<RelayAnswer | null> {
  const key = `${mintUrl}${path}`
  const hit = cache.get(key)
  if (hit && hit.expiresAt > now) return hit.answer
  const pending = inFlight.get(key)
  if (pending) return pending
  const p = forward(mintUrl, path).then(answer => {
    if (answer && answer.status >= 200 && answer.status < 300) {
      if (cache.size >= RELAY_CACHE_MAX_ENTRIES) {
        const oldest = cache.keys().next().value
        if (oldest !== undefined) cache.delete(oldest)
      }
      cache.set(key, { answer, expiresAt: Date.now() + RELAY_CACHE_TTL_MS })
    }
    return answer
  }).finally(() => inFlight.delete(key))
  inFlight.set(key, p)
  return p
}

/** True while the mint still has checkstate budget this minute (counts the request). */
export function takeCheckstateBudget(mintUrl: string, now = Date.now()): boolean {
  const w = checkstateWindow.get(mintUrl)
  if (!w || now >= w.resetAt) {
    checkstateWindow.set(mintUrl, { count: 1, resetAt: now + 60_000 })
    return true
  }
  if (w.count >= CHECKSTATE_PER_MINT_PER_MINUTE) return false
  w.count++
  return true
}

export function relayCheckstate(mintUrl: string, body: string): Promise<RelayAnswer | null> {
  return forward(mintUrl, '/v1/checkstate', body)
}

const sweep = setInterval(() => {
  const now = Date.now()
  for (const [k, v] of cache) if (v.expiresAt <= now) cache.delete(k)
  for (const [k, v] of checkstateWindow) if (v.resetAt <= now) checkstateWindow.delete(k)
}, 60_000)
sweep.unref?.()
