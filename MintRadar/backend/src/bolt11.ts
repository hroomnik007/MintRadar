// A minimal BOLT 11 reader for the daily quote check (quoteCheck.ts): only what the concentration summary needs, the
// payee node key and the first hop of each route hint. Not a validator of the whole invoice and never used to pay.
//
// Layout (BOLT 11): bech32 with a long-string limit; data = 7 words of timestamp, tagged fields (5-bit type, 10-bit
// length in words, data), and 104 words of signature (64 bytes compact + 1 byte recovery id). The payee is the `n`
// field when present, otherwise the key recovered from the signature over sha256(hrp bytes || data words as bytes).
// Only mainnet invoices (`lnbc…`) give a node: a test-network invoice belongs to a test mint and is not concentration.
import { bech32 } from '@scure/base'
import { secp256k1 } from '@noble/curves/secp256k1.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'

/** Longer strings are not decoded (a normal invoice with a few route hints is well under 2,000 characters). */
export const BOLT11_MAX_LENGTH = 4096
/** At most this many route hints are read. */
export const BOLT11_MAX_HINTS = 5

const TAG_ROUTE = 3
const TAG_PAYEE = 19
const HOP_BYTES = 51 // pubkey 33, short channel id 8, fee base 4, fee ppm 4, cltv delta 2
const SIG_WORDS = 104
const TIMESTAMP_WORDS = 7
const PUBKEY_HEX_RE = /^0[23][0-9a-f]{64}$/

export interface Bolt11Nodes {
  /** The payee node key (33-byte compressed, hex). */
  payee: string
  /** The first hop of each route hint, in invoice order, de-duplicated (often a liquidity provider). */
  hintNodes: string[]
}

const MSAT_PER_UNIT = { '': 100_000_000_000n, m: 100_000_000n, u: 100_000n, n: 100n } as const

/**
 * The amount in millisatoshi of a BOLT 11 invoice of any network (a test mint may use a test network), or null for
 * anything that is not one or names no amount. The bech32 checksum is verified, the signature is not. Never throws.
 */
export function bolt11AmountMsat(invoice: unknown): bigint | null {
  if (typeof invoice !== 'string' || invoice.length === 0 || invoice.length > BOLT11_MAX_LENGTH) return null
  try {
    const { prefix, words } = bech32.decode(invoice.trim().toLowerCase() as `${string}1${string}`, false)
    if (words.length < TIMESTAMP_WORDS + SIG_WORDS) return null
    const m = /^ln(?:bcrt|bc|tbs|tb)([1-9]\d{0,17})([munp]?)$/.exec(prefix)
    if (!m) return null
    const digits = BigInt(m[1]!)
    if (m[2] === 'p') return digits % 10n === 0n ? digits / 10n : null
    return digits * MSAT_PER_UNIT[m[2] as '' | 'm' | 'u' | 'n']
  } catch {
    return null
  }
}

/** 5-bit words to bytes; trailing bits that do not fill a byte are dropped (BOLT 11 field data). */
function wordsToBytes(words: readonly number[]): Uint8Array {
  const out: number[] = []
  let acc = 0
  let bits = 0
  for (const w of words) {
    acc = (acc << 5) | w
    bits += 5
    while (bits >= 8) {
      bits -= 8
      out.push((acc >> bits) & 0xff)
    }
    acc &= (1 << bits) - 1
  }
  return Uint8Array.from(out)
}

/** 5-bit words to bytes with zero padding of the last byte (the signed data of BOLT 11). */
function wordsToBytesPadded(words: readonly number[]): Uint8Array {
  const padBits = (8 - ((words.length * 5) % 8)) % 8
  const bytes = wordsToBytes(words)
  if (padBits === 0) return bytes
  // the dropped trailing bits, padded with zeros to a whole byte
  const usedBits = bytes.length * 8
  const restBits = words.length * 5 - usedBits
  let rest = 0
  for (let i = 0; i < words.length; i++) {
    for (let b = 4; b >= 0; b--) {
      const pos = i * 5 + (4 - b)
      if (pos >= usedBits) rest = (rest << 1) | ((words[i]! >> b) & 1)
    }
  }
  const out = new Uint8Array(bytes.length + 1)
  out.set(bytes)
  out[bytes.length] = (rest << (8 - restBits)) & 0xff
  return out
}

/**
 * The payee and the route-hint nodes of a mainnet BOLT 11 invoice, or null for anything else (not a string, too long,
 * bad bech32, not `lnbc`, malformed fields, a signature that does not recover a key). Never throws.
 */
export function bolt11Nodes(invoice: unknown): Bolt11Nodes | null {
  if (typeof invoice !== 'string' || invoice.length === 0 || invoice.length > BOLT11_MAX_LENGTH) return null
  try {
    const lower = invoice.trim().toLowerCase()
    const { prefix, words } = bech32.decode(lower as `${string}1${string}`, false)
    // mainnet only: lnbc + optional amount; lnbcrt (regtest) is excluded explicitly
    if (!/^lnbc(?:\d+[munp]?)?$/.test(prefix)) return null
    if (words.length < TIMESTAMP_WORDS + SIG_WORDS) return null
    const dataWords = words.slice(0, words.length - SIG_WORDS)
    const sigBytes = wordsToBytes(words.slice(words.length - SIG_WORDS))
    if (sigBytes.length !== 65) return null

    let payee: string | null = null
    const hintNodes: string[] = []
    let i = TIMESTAMP_WORDS
    while (i + 3 <= dataWords.length) {
      const type = dataWords[i]!
      const len = dataWords[i + 1]! * 32 + dataWords[i + 2]!
      const field = dataWords.slice(i + 3, i + 3 + len)
      if (field.length !== len) return null
      i += 3 + len
      if (type === TAG_PAYEE && len === 53) {
        const key = bytesToHex(wordsToBytes(field))
        if (PUBKEY_HEX_RE.test(key)) payee = key
      } else if (type === TAG_ROUTE && hintNodes.length < BOLT11_MAX_HINTS) {
        const bytes = wordsToBytes(field)
        if (bytes.length >= HOP_BYTES) {
          const key = bytesToHex(bytes.slice(0, 33))
          if (PUBKEY_HEX_RE.test(key) && !hintNodes.includes(key)) hintNodes.push(key)
        }
      }
    }
    if (i !== dataWords.length) return null

    if (payee === null) {
      const signed = new Uint8Array([...new TextEncoder().encode(prefix), ...wordsToBytesPadded(dataWords)])
      const recovery = sigBytes[64]!
      if (recovery > 3) return null
      const sig = secp256k1.Signature.fromBytes(sigBytes.slice(0, 64), 'compact').addRecoveryBit(recovery)
      payee = bytesToHex(sig.recoverPublicKey(sha256(signed)).toBytes(true))
    }
    return { payee, hintNodes }
  } catch {
    return null
  }
}
