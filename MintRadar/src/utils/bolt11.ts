// Fields of a BOLT 11 invoice for the Stuck payment check (meltQuoteCheck.ts, stuckPaymentClues.ts): the payment hash for the
// proof of payment, and when it expires, its amount and its recipient's node for what may be behind a stuck payment.
// Read in the browser; not a validator of the invoice and never used to pay. The backend's reader is backend/src/bolt11.ts.

const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'
const MAX_LENGTH = 4096
const TIMESTAMP_WORDS = 7
const SIGNATURE_WORDS = 104
const CHECKSUM_WORDS = 6
const TAG_PAYMENT_HASH = 1
const TAG_ROUTE = 3
const TAG_EXPIRY = 6
const TAG_PAYEE = 19
const PAYMENT_HASH_WORDS = 52
const PAYEE_WORDS = 53
/** Public key 33 bytes, channel id 8, fees 4 + 4, CLTV delta 2. */
const HOP_BYTES = 51
const DEFAULT_EXPIRY_S = 3600
const MAX_HINTS = 2
const NODE_KEY_RE = /^0[23][0-9a-f]{64}$/
const MSAT_PER_UNIT: Record<string, number> = { '': 100_000_000_000, m: 100_000_000, u: 100_000, n: 100, p: 0.1 }

interface Field { type: number; words: number[] }

/** The human-readable part, the words before the signature, the tagged fields and the signature; null for anything else. */
function parse(invoice: string): { prefix: string; data: number[]; fields: Field[]; signature: number[] } | null {
  const text = invoice.trim().toLowerCase()
  const sep = text.lastIndexOf('1')
  if (text.length > MAX_LENGTH || !text.startsWith('ln') || sep < 0) return null
  const words = [...text.slice(sep + 1)].map(c => CHARSET.indexOf(c))
  if (words.includes(-1)) return null
  const end = words.length - CHECKSUM_WORDS - SIGNATURE_WORDS
  if (end < TIMESTAMP_WORDS) return null
  const fields: Field[] = []
  for (let i = TIMESTAMP_WORDS; i + 3 <= end;) {
    const len = words[i + 1]! * 32 + words[i + 2]!
    if (i + 3 + len > end) return null
    fields.push({ type: words[i]!, words: words.slice(i + 3, i + 3 + len) })
    i += 3 + len
  }
  return { prefix: text.slice(0, sep), data: words.slice(0, end), fields, signature: words.slice(end, end + SIGNATURE_WORDS) }
}

/** 5-bit words to bytes; `pad` fills the last byte with zero bits, otherwise the rest is dropped. */
function toBytes(words: readonly number[], pad = false): Uint8Array {
  const bits = words.map(w => w.toString(2).padStart(5, '0')).join('')
  const full = pad ? bits.padEnd(Math.ceil(bits.length / 8) * 8, '0') : bits
  return Uint8Array.from(full.match(/.{8}/g) ?? [], b => parseInt(b, 2))
}

const hex = (bytes: Uint8Array): string => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
const toNumber = (words: readonly number[]): number => words.reduce((n, w) => n * 32 + w, 0)

/** The payment hash (64 hex characters) of an invoice of any network, or null when the text holds none. Never throws. */
export function bolt11PaymentHash(invoice: string): string | null {
  const f = parse(invoice)?.fields.find(x => x.type === TAG_PAYMENT_HASH && x.words.length === PAYMENT_HASH_WORDS)
  return f ? hex(toBytes(f.words)) : null
}

export interface InvoiceFacts {
  /** End of validity, epoch milliseconds. */
  expiresAt: number
  amountMsat: number | null
  /** The recipient's node key; null when it cannot be read. */
  payee: string | null
  /** The nodes a private recipient is reached through (first hop of each route hint). */
  hints: string[]
}

/** What the invoice itself says about a mainnet payment, or null (another network, not an invoice). Never throws. */
export async function readInvoiceFacts(invoice: string): Promise<InvoiceFacts | null> {
  const p = parse(invoice)
  const amount = p && /^lnbc(?:([1-9]\d{0,17})([munp]?))?$/.exec(p.prefix)
  if (!p || !amount) return null
  const expiry = p.fields.find(f => f.type === TAG_EXPIRY)
  const expiresAt = (toNumber(p.data.slice(0, TIMESTAMP_WORDS)) + (expiry ? toNumber(expiry.words) : DEFAULT_EXPIRY_S)) * 1000
  const msat = amount[1] ? Math.floor(Number(amount[1]) * MSAT_PER_UNIT[amount[2]!]!) : null
  const hints = p.fields.filter(f => f.type === TAG_ROUTE).map(f => toBytes(f.words))
    .filter(b => b.length >= HOP_BYTES).map(b => hex(b.slice(0, 33))).filter(k => NODE_KEY_RE.test(k))
  return { expiresAt, amountMsat: msat, payee: await payeeOf(p), hints: [...new Set(hints)].slice(0, MAX_HINTS) }
}

/** The payee field, else the key that made the signature (most invoices leave the field out). */
async function payeeOf(p: NonNullable<ReturnType<typeof parse>>): Promise<string | null> {
  const named = p.fields.find(f => f.type === TAG_PAYEE && f.words.length === PAYEE_WORDS)
  if (named) {
    const key = hex(toBytes(named.words))
    return NODE_KEY_RE.test(key) ? key : null
  }
  try {
    const sig = toBytes(p.signature)
    const { secp256k1 } = await import('@noble/curves/secp256k1.js')
    const signed = new Uint8Array([...new TextEncoder().encode(p.prefix), ...toBytes(p.data, true)])
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', signed))
    return hex(secp256k1.Signature.fromBytes(sig.slice(0, 64), 'compact').addRecoveryBit(sig[64]!).recoverPublicKey(digest).toBytes(true))
  } catch {
    return null
  }
}

/** Does the preimage belong to the invoice (sha256(preimage) = payment hash)? Null when either cannot be read. */
export async function preimageMatchesInvoice(preimage: string, invoice: string): Promise<boolean | null> {
  const hash = bolt11PaymentHash(invoice)
  // All zeros is a placeholder some mints send when their Lightning node gave no proof.
  if (hash === null || !/^[0-9a-f]{64}$/i.test(preimage) || /^0+$/.test(preimage)) return null
  const bytes = Uint8Array.from(preimage.match(/../g)!, h => parseInt(h, 16))
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return hex(digest) === hash
}
