// The opt-in `include=keysetVersions` of the wallet API and the v3 Nostr tags: which NUT-02 id version each keyset has,
// including v3 ("02", BLS12-381 keys), the stored v3 id verdict and the NUT-10 spending-condition leaves the mint lists.
// Pure: built from the snapshot row and WalletExtra. Nothing here changes a default output: the existing keysets field
// keeps idVersion 'unknown' / idValid null for a v3 id (keysetId.ts classifyKeysetId), this object says 'v3'.
import { classifyKeysetIdV3, type KeysetIdVersionV3 } from './keysetId.js'
import type { WalletKeyset } from './walletApi.js'

export interface WalletKeysetVersionEntry { id: string; version: KeysetIdVersionV3; idValid: boolean | null }

export interface WalletKeysetVersions {
  /** Time of the latest successful keysets check; null when there was none. */
  checkedAt: string | null
  /** Active keysets by id version. */
  active: Record<KeysetIdVersionV3, number>
  /** Every keyset of that check, ordered by id, with its version and id verdict (v3 ids: the v3 check). */
  keysets: WalletKeysetVersionEntry[]
  /** NUT-10 leaves the mint lists in /v1/info ("10": { leaves }), lowercase 4-hex tags, sorted; [] when it lists none; null when its NUTs are unknown. */
  nut10Leaves: string[] | null
}

/** At most this many leaves are taken from the mint's (mint-controlled) list. */
export const NUT10_LEAVES_MAX = 32
const LEAF_RE = /^[0-9a-f]{4}$/i

/** The v3 verdicts of the keysets_json column (key `v3valid`), by keyset id; entries without one are left out. */
export function v3ValidOf(raw: unknown): Map<string, boolean> {
  const out = new Map<string, boolean>()
  if (!Array.isArray(raw)) return out
  for (const e of raw as Array<Record<string, unknown> | null>) {
    if (e === null || typeof e !== 'object') continue
    if (typeof e['id'] === 'string' && typeof e['v3valid'] === 'boolean') out.set(e['id'], e['v3valid'])
  }
  return out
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

export function keysetVersionsOf(
  keysets: readonly WalletKeyset[],
  checkedAt: string | null,
  v3Valid: ReadonlyMap<string, boolean> | undefined,
  nutsLimits: Record<string, unknown> | null | undefined,
): WalletKeysetVersions {
  const active: Record<KeysetIdVersionV3, number> = { v1: 0, v2: 0, v3: 0, legacy: 0, unknown: 0 }
  const entries: WalletKeysetVersionEntry[] = []
  for (const k of keysets) {
    const version = classifyKeysetIdV3(k.id)
    if (k.active) active[version]++
    entries.push({ id: k.id, version, idValid: version === 'v3' ? (v3Valid?.get(k.id) ?? null) : k.idValid })
  }
  return { checkedAt, active, keysets: entries, nut10Leaves: nut10LeavesOf(nutsLimits) }
}
