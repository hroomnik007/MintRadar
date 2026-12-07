// Keysets v3 (NUT-02 version byte "02", BLS12-381 keys; cashubtc/nuts#443) as the wallet API and the Nostr tags show
// them: which id versions a mint's active keysets use, and the NUT-10 spending-condition leaves it lists. Pure.
import type { WalletKeyset } from './walletApi.js'

/** The id versions in the order activeKeysetVersions lists them. */
export const KEYSET_ID_VERSIONS = ['v1', 'v2', 'v3', 'legacy', 'unknown'] as const

/** At most this many leaves are taken from the mint's (mint-controlled) list. */
export const NUT10_LEAVES_MAX = 32
const LEAF_RE = /^[0-9a-f]{4}$/i

/** The distinct idVersion values of the active keysets, in KEYSET_ID_VERSIONS order; null when never checked. */
export function activeKeysetVersionsOf(keysets: readonly WalletKeyset[], checkedAt: string | null): string[] | null {
  if (checkedAt === null) return null
  const seen = new Set(keysets.filter(k => k.active).map(k => k.idVersion))
  return KEYSET_ID_VERSIONS.filter(v => seen.has(v))
}

/** The NUT-10 leaves of a mint's NUT-06 nuts object: null when nuts are unknown, [] when NUT-10 lists none. */
export function nut10LeavesOf(nutsLimits: Record<string, unknown> | null | undefined): string[] | null {
  if (nutsLimits === null || nutsLimits === undefined || typeof nutsLimits !== 'object' || Array.isArray(nutsLimits)) return null
  const entry = nutsLimits['10']
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return []
  const e = entry as Record<string, unknown>
  if (e['supported'] === false || !Array.isArray(e['leaves'])) return []
  const leaves = new Set<string>()
  for (const v of e['leaves'] as unknown[]) {
    if (leaves.size >= NUT10_LEAVES_MAX) break
    if (typeof v === 'string' && LEAF_RE.test(v)) leaves.add(v.toLowerCase())
  }
  return [...leaves].sort()
}
