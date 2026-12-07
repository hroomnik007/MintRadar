// NUT-02 keyset ID derivation and classification. Pure: no I/O, no clock. Implements the spec text exactly
// (cashubtc/nuts 02.md, "Deriving the keyset ID"):
//   v1 ("00"): sha256 over the raw compressed public keys sorted by amount, first 14 hex chars, prefix "00".
//   v2 ("01"): sha256 over "amount:pubkeyhex" pairs joined by ",", then "|unit:<unit>", then "|input_fee_ppk:<n>"
//              (only when non-null and non-zero), then "|final_expiry:<n>" (only when non-null and non-zero), prefix "01".
// Anything else (old base64-style ids, unknown version bytes) cannot be checked: the caller stores id_valid = null.
//
// Keysets v3 ("02", NUT-02 after cashubtc/nuts#443, BLS12-381 keys): classifyKeysetId deliberately still answers
// 'unknown' for them, so the stored id_version / id_valid keep their meaning. The v3 helpers below are separate
// (isV3KeysetId, deriveKeysetIdV3, verifyKeysetIdV3), their verdict is stored in its own column (id_valid_v3) and the
// wallet API serves such an id as 'v3' with that verdict (walletApi.ts keysetsOf).
//   v3 ("02"): sha256 over len32(K) || K || len32(unit) || unit || len32(fee) || fee, where K is, for every key sorted
//              by amount, len32(amount) || amount || len32(key) || key; len32 is a 4-byte big-endian length, amount
//              and fee are minimal big-endian bytes (0 is empty), key is the 96-byte compressed G2 point. final_expiry
//              is not committed. Prefix "02", 64 hex characters follow.
import { createHash } from 'node:crypto'

export type KeysetIdVersion = 'v1' | 'v2' | 'legacy' | 'unknown'

const V1_RE = /^00[0-9a-f]{14}$/
const V2_RE = /^01[0-9a-f]{64}$/
const HEX_ONLY_RE = /^[0-9a-f]+$/i
const LEGACY_RE = /^[A-Za-z0-9+/=_-]{8,24}$/
const AMOUNT_RE = /^(0|[1-9][0-9]{0,19})$/
const PUBKEY_RE = /^0[23][0-9a-f]{64}$/i
const V3_RE = /^02[0-9a-f]{64}$/
/** A compressed BLS12-381 G2 point: 96 bytes, lowercase hex as NUT-01 (v3) requires. */
const G2_KEY_RE = /^[0-9a-f]{192}$/
const V3_UNIT_RE = /^[a-z0-9_-]+$/

/** 'v1' for 00..., 'v2' for 01..., 'legacy' for the old base64-style ids, 'unknown' for everything else. */
export function classifyKeysetId(id: string): KeysetIdVersion {
  if (V1_RE.test(id)) return 'v1'
  if (V2_RE.test(id)) return 'v2'
  if (LEGACY_RE.test(id) && !HEX_ONLY_RE.test(id)) return 'legacy'
  return 'unknown'
}

/** Amount -> compressed public key hex, as served by GET /v1/keys/{id}. */
export type KeysetKeys = Readonly<Record<string, string>>

/** The keys sorted by numeric amount, or null when an amount or a key is malformed or there are none. */
function sortedPairs(keys: KeysetKeys): Array<[bigint, string]> | null {
  const pairs: Array<[bigint, string]> = []
  for (const [amount, key] of Object.entries(keys)) {
    if (!AMOUNT_RE.test(amount) || typeof key !== 'string' || !PUBKEY_RE.test(key)) return null
    pairs.push([BigInt(amount), key.toLowerCase()])
  }
  if (pairs.length === 0) return null
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
  return pairs
}

export function deriveKeysetIdV1(keys: KeysetKeys): string | null {
  const pairs = sortedPairs(keys)
  if (pairs === null) return null
  const concat = Buffer.concat(pairs.map(([, key]) => Buffer.from(key, 'hex')))
  return '00' + createHash('sha256').update(concat).digest('hex').slice(0, 14)
}

export function deriveKeysetIdV2(
  keys: KeysetKeys,
  unit: string,
  inputFeePpk: number | null,
  finalExpiry: number | null,
): string | null {
  const pairs = sortedPairs(keys)
  if (pairs === null) return null
  let preimage = pairs.map(([amount, key]) => `${amount.toString()}:${key}`).join(',')
  preimage += `|unit:${unit.toLowerCase()}`
  if (inputFeePpk !== null && inputFeePpk !== 0) preimage += `|input_fee_ppk:${inputFeePpk}`
  if (finalExpiry !== null && finalExpiry !== 0) preimage += `|final_expiry:${finalExpiry}`
  return '01' + createHash('sha256').update(preimage, 'utf8').digest('hex')
}

/**
 * Checks an id against the keys obtained together with it. true/false for v1 and v2; null when the id cannot be
 * checked (legacy, unknown) or the keys are malformed: a parse problem is never a "mismatch".
 */
export function verifyKeysetId(
  id: string,
  keys: KeysetKeys,
  unit: string,
  inputFeePpk: number | null,
  finalExpiry: number | null,
): boolean | null {
  const version = classifyKeysetId(id)
  const derived = version === 'v1' ? deriveKeysetIdV1(keys)
    : version === 'v2' ? deriveKeysetIdV2(keys, unit, inputFeePpk, finalExpiry)
    : null
  if (derived === null) return null
  return derived === id
}

// ── Keysets v3 ("02") ───────────────────────────────────────────────────────

/** A v3 keyset id: "02" followed by 64 lowercase hex characters. */
export function isV3KeysetId(id: string): boolean {
  return V3_RE.test(id)
}

/** The id version including v3 ('v3' where classifyKeysetId says 'unknown'). */
export type KeysetIdVersionV3 = KeysetIdVersion | 'v3'

export function classifyKeysetIdV3(id: string): KeysetIdVersionV3 {
  return isV3KeysetId(id) ? 'v3' : classifyKeysetId(id)
}

function minimalBigEndian(n: bigint): Buffer {
  if (n === 0n) return Buffer.alloc(0)
  let hex = n.toString(16)
  if (hex.length % 2 === 1) hex = '0' + hex
  return Buffer.from(hex, 'hex')
}

function lengthFramed(b: Buffer): Buffer {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(b.length)
  return Buffer.concat([len, b])
}

/** The v3 id of these keys, or null when the unit, an amount or a key is malformed or there are no keys. */
export function deriveKeysetIdV3(keys: KeysetKeys, unit: string, inputFeePpk: number | null): string | null {
  if (!V3_UNIT_RE.test(unit)) return null
  const fee = inputFeePpk ?? 0
  if (!Number.isSafeInteger(fee) || fee < 0) return null
  const pairs: Array<[bigint, string]> = []
  for (const [amount, key] of Object.entries(keys)) {
    if (!AMOUNT_RE.test(amount) || typeof key !== 'string' || !G2_KEY_RE.test(key)) return null
    pairs.push([BigInt(amount), key])
  }
  if (pairs.length === 0) return null
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
  const keyBytes = Buffer.concat(pairs.map(([amount, key]) => Buffer.concat([lengthFramed(minimalBigEndian(amount)), lengthFramed(Buffer.from(key, 'hex'))])))
  const preimage = Buffer.concat([lengthFramed(keyBytes), lengthFramed(Buffer.from(unit, 'utf8')), lengthFramed(minimalBigEndian(BigInt(fee)))])
  return '02' + createHash('sha256').update(preimage).digest('hex')
}

/** true/false for a v3 id checked against its keys; null when the id is not v3 or the keys are malformed. */
export function verifyKeysetIdV3(id: string, keys: KeysetKeys, unit: string, inputFeePpk: number | null): boolean | null {
  if (!isV3KeysetId(id)) return null
  const derived = deriveKeysetIdV3(keys, unit, inputFeePpk)
  if (derived === null) return null
  return derived === id
}
