// Tor check (2026-12-14, item 5d of the competitor comparison, mockup c-claim-tor.png): every 6 hours each online mint that
// lists a Tor address in its /v1/info `urls` (NUT-06) is asked for /v1/info over Tor, through the Tor client container of
// docker-compose.yml (SOCKS5, remote name resolution by Tor). One row per check in mint_tor_checks (ok, latency), kept 35
// days; Mint Detail's Network card shows the last 7 days ("Reachable · 2.4 s", "29 of 30 checks in 7 days").
//
// Dormant without TOR_SOCKS_URL (set in docker-compose.yml): then nothing is asked and nothing is stored.
// The onion address is read from the mint's own /v1/info at check time (clearnet, safeFetch) and is never stored: the
// prober keeps only the has_onion flag, as before. Only a v3 onion host (56 base32 characters + ".onion") is ever sent to
// the SOCKS proxy, so the proxy can never be used to reach a clearnet host or an address on our own network.
// A failed clearnet read writes nothing (we did not learn the address, so the Tor side was not tested).
import { Socks5ProxyAgent, fetch as undiciFetch } from 'undici'
import { pool } from './db.js'
import { safeFetch, readJsonLimited, readBodyLimited, RESPONSE_CAPS } from './ssrf.js'

export const TOR_FETCH_TIMEOUT_MS = 60_000
export const TOR_INFO_TIMEOUT_MS = 10_000
export const TOR_MINT_PAUSE_MS = 2_000
export const TOR_KEEP_DAYS = 35
/** Days of checks /api/mints/known sends (torCheck). */
export const TOR_WINDOW_DAYS = 7
/** A vantage outage classified this recently skips the run. */
export const TOR_VANTAGE_SKIP_MS = 10 * 60_000
const ONLINE_WINDOW_MINUTES = 15
const ONION_V3_RE = /^[a-z2-7]{56}\.onion$/
const MAX_URLS = 10

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** TOR_SOCKS_URL when it is a socks5 URL, else null (the check is off). */
export function torSocksUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = env['TOR_SOCKS_URL']
  if (typeof raw !== 'string' || raw.trim() === '') return null
  try {
    const u = new URL(raw.trim())
    return u.protocol === 'socks5:' ? u.toString() : null
  } catch {
    return null
  }
}

/**
 * The first v3 onion URL in a /v1/info `urls` array, as `http(s)://<56 chars>.onion[:port][/path]` without a trailing
 * slash, query or fragment; null when there is none. Untrusted input: anything else is skipped.
 */
export function onionUrlOf(urls: unknown): string | null {
  if (!Array.isArray(urls)) return null
  for (const raw of urls.slice(0, MAX_URLS)) {
    if (typeof raw !== 'string' || raw.length > 300) continue
    try {
      const u = new URL(raw.trim())
      if (u.protocol !== 'http:' && u.protocol !== 'https:') continue
      if (u.username || u.password) continue
      const host = u.hostname.toLowerCase()
      if (!ONION_V3_RE.test(host)) continue
      const path = u.pathname.replace(/\/+$/, '')
      return `${u.protocol}//${host}${u.port ? `:${u.port}` : ''}${path}`
    } catch {
      continue
    }
  }
  return null
}

/** True when a /v1/info body looks like a mint's (an object with a `nuts` object): the prober's online rule. */
export function isMintInfo(body: unknown): boolean {
  return isObj(body) && isObj(body['nuts'])
}

export interface TorDeps {
  /** The mint's clearnet /v1/info `urls`, or undefined when the read failed. */
  readUrls: (mintUrl: string) => Promise<unknown | undefined>
  /** GET <onion>/v1/info over Tor: ok (a mint info body) and the time it took. */
  fetchOverTor: (onionUrl: string) => Promise<{ ok: boolean; ms: number }>
  store: (mintUrl: string, ok: boolean, latencyMs: number | null) => Promise<void>
}

export type TorMintResult = 'ok' | 'failed' | 'no-onion' | 'info-failed'

export async function checkMintOverTor(mintUrl: string, deps: TorDeps): Promise<TorMintResult> {
  const urls = await deps.readUrls(mintUrl)
  if (urls === undefined) return 'info-failed'
  const onion = onionUrlOf(urls)
  if (onion === null) return 'no-onion'
  const r = await deps.fetchOverTor(onion)
  try {
    await deps.store(mintUrl, r.ok, r.ok ? Math.round(r.ms) : null)
  } catch {
    // the next run tries again
  }
  return r.ok ? 'ok' : 'failed'
}

/** The website's `torCheck` of a mint: checks of the last TOR_WINDOW_DAYS, how many reached it, and the newest one. */
export interface TorCheckSummary { ok: number; total: number; lastOk: boolean; lastAt: string; lastLatencyMs: number | null }

/** From the two json sub-selects of knownMintsSnapshot.ts; null when there is no check in the window or a value is malformed. */
export function torCheckOf(win: unknown, last: unknown): TorCheckSummary | null {
  if (!isObj(win) || !isObj(last)) return null
  const ok = Number(win['ok'])
  const total = Number(win['total'])
  if (!Number.isInteger(ok) || !Number.isInteger(total) || total <= 0 || ok < 0 || ok > total) return null
  if (typeof last['ok'] !== 'boolean') return null
  const at = new Date(last['at'] as string)
  if (!Number.isFinite(at.getTime())) return null
  const ms = last['latencyMs']
  return { ok, total, lastOk: last['ok'], lastAt: at.toISOString(), lastLatencyMs: typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 ? ms : null }
}

// ── Defaults ───────────────────────────────────────────────────────────────

async function defaultReadUrls(mintUrl: string): Promise<unknown | undefined> {
  try {
    const res = await safeFetch(`${mintUrl}/v1/info`, { timeoutMs: TOR_INFO_TIMEOUT_MS, headers: { Accept: 'application/json' } })
    if (!res || !res.ok) return undefined
    const body = await readJsonLimited(res, RESPONSE_CAPS.mintInfo)
    return isObj(body) ? (body['urls'] ?? null) : undefined
  } catch {
    return undefined
  }
}

let agent: Socks5ProxyAgent | null = null
function torAgent(socksUrl: string): Socks5ProxyAgent {
  agent ??= new Socks5ProxyAgent(socksUrl)
  return agent
}

function defaultFetchOverTor(socksUrl: string) {
  return async (onionUrl: string): Promise<{ ok: boolean; ms: number }> => {
    // Second guard: only a v3 onion host ever reaches the proxy.
    if (!ONION_V3_RE.test(new URL(onionUrl).hostname)) return { ok: false, ms: 0 }
    const started = performance.now()
    try {
      const res = await undiciFetch(`${onionUrl}/v1/info`, {
        dispatcher: torAgent(socksUrl),
        signal: AbortSignal.timeout(TOR_FETCH_TIMEOUT_MS),
        redirect: 'manual',
        headers: { Accept: 'application/json', 'User-Agent': 'MintRadar' },
      })
      if (!res.ok) {
        void res.body?.cancel().catch(() => undefined)
        return { ok: false, ms: performance.now() - started }
      }
      const text = new TextDecoder().decode(await readBodyLimited(res as unknown as Response, RESPONSE_CAPS.mintInfo))
      const ms = performance.now() - started
      return { ok: isMintInfo(JSON.parse(text)), ms }
    } catch {
      return { ok: false, ms: performance.now() - started }
    }
  }
}

async function defaultStore(mintUrl: string, ok: boolean, latencyMs: number | null): Promise<void> {
  await pool.query('INSERT INTO mint_tor_checks (url, ok, latency_ms) VALUES ($1, $2, $3)', [mintUrl, ok, latencyMs])
}

async function defaultListTargets(): Promise<string[]> {
  const res = await pool.query(
    `SELECT m.url FROM mints m
       JOIN (
         SELECT DISTINCT ON (url) url, online FROM mint_history
          WHERE checked_at > NOW() - INTERVAL '${ONLINE_WINDOW_MINUTES} minutes'
          ORDER BY url, checked_at DESC
       ) latest ON latest.url = m.url AND latest.online
      WHERE m.has_onion = true
      ORDER BY m.url`,
  )
  return (res.rows as Array<{ url: string }>).map(r => r.url)
}

async function defaultPrune(): Promise<void> {
  await pool.query(`DELETE FROM mint_tor_checks WHERE checked_at < NOW() - INTERVAL '${TOR_KEEP_DAYS} days'`)
}

// ── The run ────────────────────────────────────────────────────────────────

export interface TorRunOptions {
  socksUrl?: string | null
  deps?: TorDeps
  listTargets?: () => Promise<string[]>
  prune?: () => Promise<void>
  sleep?: (ms: number) => Promise<void>
  now?: () => Date
  lastVantageOutageAt?: () => string | null
  log?: (line: string) => void
}

export interface TorRunStats { skipped: 'off' | 'vantage-outage' | 'running' | null; mints: number; ok: number; failed: number; noOnion: number; infoFailed: number }

const defaultSleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))
let running = false

/** One run over every online mint with has_onion, one at a time. Never throws; logs one counts-only line. */
export async function runTorChecks(opts: TorRunOptions = {}): Promise<TorRunStats> {
  const log = opts.log ?? ((line: string) => console.log(line))
  const stats: TorRunStats = { skipped: null, mints: 0, ok: 0, failed: 0, noOnion: 0, infoFailed: 0 }
  const socksUrl = opts.socksUrl === undefined ? torSocksUrl() : opts.socksUrl
  if (socksUrl === null) return { ...stats, skipped: 'off' }
  const now = (opts.now ?? (() => new Date()))().getTime()
  const outageAt = (opts.lastVantageOutageAt ?? (() => null))()
  if (outageAt !== null) {
    const age = now - Date.parse(outageAt)
    if (Number.isFinite(age) && age >= 0 && age <= TOR_VANTAGE_SKIP_MS) {
      log('[tor] skipped (suspected vantage outage)')
      return { ...stats, skipped: 'vantage-outage' }
    }
  }
  if (running) return { ...stats, skipped: 'running' }
  running = true
  const sleep = opts.sleep ?? defaultSleep
  const deps = opts.deps ?? { readUrls: defaultReadUrls, fetchOverTor: defaultFetchOverTor(socksUrl), store: defaultStore }
  try {
    await (opts.prune ?? defaultPrune)().catch(() => undefined)
    const urls = await (opts.listTargets ?? defaultListTargets)()
    stats.mints = urls.length
    for (let i = 0; i < urls.length; i++) {
      if (i > 0) await sleep(TOR_MINT_PAUSE_MS)
      const r = await checkMintOverTor(urls[i]!, deps)
      if (r === 'ok') stats.ok++
      else if (r === 'failed') stats.failed++
      else if (r === 'no-onion') stats.noOnion++
      else stats.infoFailed++
    }
  } catch {
    // the list query failed: nothing was asked; the next run tries again
  } finally {
    running = false
  }
  log(`[tor] mints ${stats.mints}, reachable ${stats.ok}, not reachable ${stats.failed}, no onion url ${stats.noOnion}, info failed ${stats.infoFailed}`)
  return stats
}
