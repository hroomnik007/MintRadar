// Methodology 10 (keysets v3, cashubtc/nuts#443): on a mint whose active keysets are ALL keysets v3 (id "02" + 64 hex),
// spending conditions are NUT-10 condition leaves that the mint lists in /v1/info nuts["10"].leaves, and the legacy
// NUT-11 (P2PK) and NUT-14 (HTLC) entries describe pre-v3 keysets only. So for such a mint a listed leaf stands in for
// the tracked NUT it replaces:
//   NUT-11 <- leaf "0001" (threshold: signatures by n listed keys)
//   NUT-14 <- leaf "0003" (hashlock: a preimage plus signatures)
// A mint with any non-v3 active keyset (every mint today), or whose keysets were never checked, gets no mapping: its
// NUT count is exactly what it was under methodology 9. Kept in this file on purpose, apart from the rest of the
// formula, so it can be reviewed and removed on its own.
//
// Backend only: the score is computed and stored here; the website shows the stored breakdown.

/** Tracked NUT -> the NUT-10 leaf (leaf_version || leaf_type, lowercase hex) that stands in for it on an all-v3 mint. */
export const V3_LEAF_FOR_NUT: Readonly<Record<string, string>> = { '11': '0001', '14': '0003' }

const V3_ID_RE = /^02[0-9a-f]{64}$/

/** True when there is at least one active keyset id and every one of them is a keysets v3 id. */
export function allActiveKeysetsV3(activeKeysetIds: readonly string[] | null | undefined): boolean {
  return activeKeysetIds != null && activeKeysetIds.length > 0 && activeKeysetIds.every(id => V3_ID_RE.test(id))
}

/** True when the mint's nuts object lists NUT-10 condition leaves (the only case in which the mapping can apply). */
export function listsNut10Leaves(nuts: Record<string, unknown> | null | undefined): boolean {
  const e = nuts?.['10']
  return e !== null && typeof e === 'object' && !Array.isArray(e) && Array.isArray((e as { leaves?: unknown }).leaves)
}

/**
 * The tracked NUTs (keys of V3_LEAF_FOR_NUT) that count for the NUT component through a NUT-10 leaf: only on an all-v3
 * mint, only when NUT-10 is offered (not "supported": false, not "disabled": true) and lists the leaf, and only when
 * the NUT does not already count directly (`offered`), so nothing counts twice. Empty for every other mint.
 */
export function v3LeafNutKeys(
  nuts: Record<string, unknown> | null | undefined,
  activeKeysetIds: readonly string[] | null | undefined,
  offered: (key: string) => boolean,
): string[] {
  if (!allActiveKeysetsV3(activeKeysetIds) || !listsNut10Leaves(nuts)) return []
  const e = nuts!['10'] as { supported?: unknown; disabled?: unknown; leaves: unknown[] }
  if (e.supported === false || e.disabled === true) return []
  const leaves = new Set(e.leaves.filter((v): v is string => typeof v === 'string').map(v => v.toLowerCase()))
  return Object.keys(V3_LEAF_FOR_NUT).filter(key => !offered(key) && leaves.has(V3_LEAF_FOR_NUT[key]!))
}
