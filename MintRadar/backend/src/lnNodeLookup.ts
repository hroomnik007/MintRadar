// The Lightning node of a payment's recipient, for the Stuck payment check (owner-approved 2026-12-27): name, channels and
// capacity from mempool.space's public graph, the same source as lnNodeInfo.ts. The browser reads the node keys out of the
// invoice itself and sends ONLY the keys, in a body (so they stand in no access log); no invoice, amount or quote id.
// Nothing is stored or logged: a key a visitor asked about is kept in memory only, for a day. A node already known as a
// tracked mint's node (ln_nodes) is answered from the database without asking mempool.space.
import { pool } from './db.js'
import { fetchNodeJson, isNodeKey, mempoolApiUrl, parseNodeResponse, type NodeLookup } from './lnNodeInfo.js'

/** An invoice has one payee; a few hints are enough to name the node in front of it. */
export const NODE_LOOKUP_MAX_KEYS = 3
export const NODE_LOOKUP_TIMEOUT_MS = 6_000
export const NODE_LOOKUP_TTL_MS = 24 * 3600_000
export const NODE_LOOKUP_FAILED_TTL_MS = 60_000
export const NODE_LOOKUP_CACHE_MAX = 500
/** Requests to mempool.space for all visitors together, per minute. */
export const NODE_LOOKUP_PER_MINUTE = 30

/** null fields = not known; the whole entry is null when the lookup failed. */
export interface PublicNode { inGraph: boolean; alias: string | null; channels: number | null; capacitySat: number | null }

const cache = new Map<string, { node: PublicNode | null; expiresAt: number }>()
const inFlight = new Map<string, Promise<PublicNode | null>>()
let budget = { count: 0, resetAt: 0 }

export function _resetNodeLookup(): void {
  cache.clear()
  inFlight.clear()
  budget = { count: 0, resetAt: 0 }
}

/** The node keys of a { keys } body, without repeats, or null when the body is anything else. */
export function nodeKeysOf(body: unknown): string[] | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
  const names = Object.keys(body)
  if (names.length !== 1 || names[0] !== 'keys') return null
  const keys = (body as { keys: unknown }).keys
  if (!Array.isArray(keys) || keys.length === 0 || keys.length > NODE_LOOKUP_MAX_KEYS || !keys.every(isNodeKey)) return null
  return [...new Set(keys)]
}

async function fromDatabase(key: string): Promise<PublicNode | null> {
  const { rows } = await pool.query(
    `SELECT in_graph, alias, channels, capacity_sat FROM ln_nodes WHERE pubkey = $1 AND checked_at > NOW() - INTERVAL '2 days'`, [key])
  const r = rows[0] as { in_graph: boolean; alias: string | null; channels: number | null; capacity_sat: string | number | null } | undefined
  if (!r) return null
  return { inGraph: r.in_graph, alias: r.alias, channels: r.channels, capacitySat: r.capacity_sat === null ? null : Number(r.capacity_sat) }
}

async function fromMempool(key: string, now: number): Promise<PublicNode | null> {
  const api = mempoolApiUrl()
  if (api === null) return null
  if (now >= budget.resetAt) budget = { count: 0, resetAt: now + 60_000 }
  if (budget.count >= NODE_LOOKUP_PER_MINUTE) return null
  budget.count++
  const res = await fetchNodeJson(`${api}/v1/lightning/nodes/${key}`, NODE_LOOKUP_TIMEOUT_MS)
  if (res?.status === 404) return { inGraph: false, alias: null, channels: null, capacitySat: null }
  const r: NodeLookup = res?.status === 200 ? parseNodeResponse(key, res.body) : { kind: 'failed' }
  return r.kind === 'found' ? { inGraph: true, alias: r.alias, channels: r.channels, capacitySat: r.capacitySat } : null
}

function lookup(key: string, now: number): Promise<PublicNode | null> {
  const hit = cache.get(key)
  if (hit && hit.expiresAt > now) return Promise.resolve(hit.node)
  const pending = inFlight.get(key)
  if (pending) return pending
  const p = fromDatabase(key).catch(() => null)
    .then(known => known ?? fromMempool(key, now)).catch(() => null)
    .then(node => {
      cache.delete(key)
      cache.set(key, { node, expiresAt: now + (node ? NODE_LOOKUP_TTL_MS : NODE_LOOKUP_FAILED_TTL_MS) })
      for (const oldest of cache.keys()) {
        if (cache.size <= NODE_LOOKUP_CACHE_MAX) break
        cache.delete(oldest)
      }
      return node
    })
    .finally(() => inFlight.delete(key))
  inFlight.set(key, p)
  return p
}

/** Every asked key with its node, or null where the lookup failed. Never throws. */
export async function lookupNodes(keys: readonly string[], now = Date.now()): Promise<Record<string, PublicNode | null>> {
  return Object.fromEntries(await Promise.all(keys.map(async k => [k, await lookup(k, now)] as const)))
}

const sweep = setInterval(() => {
  const now = Date.now()
  for (const [k, v] of cache) if (v.expiresAt <= now) cache.delete(k)
}, 60_000)
sweep.unref?.()
