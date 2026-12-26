// The payment hash of a BOLT 11 invoice, for the proof-of-payment check of the Stuck payment check (meltQuoteCheck.ts).
// Only this one tagged field is read; not a validator of the invoice and never used to pay. The backend's fuller reader
// is backend/src/bolt11.ts.

const CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'
const MAX_LENGTH = 4096
const TIMESTAMP_WORDS = 7
const SIGNATURE_WORDS = 104
const CHECKSUM_WORDS = 6
const TAG_PAYMENT_HASH = 1
const PAYMENT_HASH_WORDS = 52

/** The payment hash (64 hex characters) of an invoice of any network, or null when the text holds none. Never throws. */
export function bolt11PaymentHash(invoice: string): string | null {
  const text = invoice.trim().toLowerCase()
  const sep = text.lastIndexOf('1')
  if (text.length > MAX_LENGTH || !text.startsWith('ln') || sep < 0) return null
  const words = [...text.slice(sep + 1)].map(c => CHARSET.indexOf(c))
  if (words.includes(-1)) return null
  const end = words.length - CHECKSUM_WORDS - SIGNATURE_WORDS
  for (let i = TIMESTAMP_WORDS; i + 3 <= end;) {
    const len = words[i + 1]! * 32 + words[i + 2]!
    if (i + 3 + len > end) return null
    if (words[i] === TAG_PAYMENT_HASH && len === PAYMENT_HASH_WORDS) {
      const bits = words.slice(i + 3, i + 3 + len).map(w => w.toString(2).padStart(5, '0')).join('')
      return (bits.slice(0, 256).match(/.{4}/g) ?? []).map(b => parseInt(b, 2).toString(16)).join('')
    }
    i += 3 + len
  }
  return null
}

/** Does the preimage belong to the invoice (sha256(preimage) = payment hash)? Null when either cannot be read. */
export async function preimageMatchesInvoice(preimage: string, invoice: string): Promise<boolean | null> {
  const hash = bolt11PaymentHash(invoice)
  if (hash === null || !/^[0-9a-f]{64}$/i.test(preimage)) return null
  const bytes = Uint8Array.from(preimage.match(/../g)!, h => parseInt(h, 16))
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(digest, b => b.toString(16).padStart(2, '0')).join('') === hash
}
