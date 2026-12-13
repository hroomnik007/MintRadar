// NUT-02 keyset id versions, display only (the Mint Detail Keysets card's version chip, 2026-12-13; nothing is derived from it).
// The same patterns as backend/src/keysetId.ts classifyKeysetId plus keysets v3:
//   v1 "00" + 14 hex, v2 "01" + 64 hex, v3 "02" + 64 hex (keysets v3, cashubtc/nuts#443, BLS12-381 keys),
//   legacy: the old base64-style ids (8 to 24 characters, not hex only). Anything else gets no chip.
const V1_RE = /^00[0-9a-f]{14}$/
const V2_RE = /^01[0-9a-f]{64}$/
const V3_RE = /^02[0-9a-f]{64}$/
const HEX_ONLY_RE = /^[0-9a-f]+$/i
const LEGACY_RE = /^[A-Za-z0-9+/=_-]{8,24}$/

export type KeysetIdVersion = 'v1' | 'v2' | 'v3' | 'legacy'

export function isV3KeysetId(id: string): boolean {
  return V3_RE.test(id)
}

/** The id version of a keyset id, or null for an id of no known form (no chip then). */
export function keysetIdVersion(id: string): KeysetIdVersion | null {
  if (V1_RE.test(id)) return 'v1'
  if (V2_RE.test(id)) return 'v2'
  if (V3_RE.test(id)) return 'v3'
  if (LEGACY_RE.test(id) && !HEX_ONLY_RE.test(id)) return 'legacy'
  return null
}
