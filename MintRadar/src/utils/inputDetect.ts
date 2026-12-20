// What a pasted string looks like, for the pill under the Tools inspectors (report 2026-12-20, T2). Prefix checks only: no
// decoding and no request, so it is instant and private. The inspector itself still parses and reports real errors.
export interface Detected { ok: boolean; text: string }

export function detectToken(raw: string): Detected | null {
  const t = raw.trim().replace(/^(?:web\+cashu:\/\/|cashu:\/\/|cashu:)/i, '')
  if (t === '') return null
  if (t.startsWith('cashuB')) return { ok: true, text: 'Detected: token (cashuB)' }
  if (t.startsWith('cashuA')) return { ok: true, text: 'Detected: token (cashuA)' }
  if (/^creq[AB]/.test(t)) return { ok: false, text: 'This looks like a payment request, not a token: use the inspector on the right.' }
  return { ok: false, text: 'Not recognised: expected cashuA… or cashuB…' }
}

export function detectPaymentRequest(raw: string): Detected | null {
  const t = raw.trim()
  if (t === '') return null
  if (t.startsWith('creqA')) return { ok: true, text: 'Detected: payment request (creqA)' }
  if (t.startsWith('creqB')) return { ok: true, text: 'Detected: payment request (creqB)' }
  if (/^bitcoin:/i.test(t) && /[?&]creq=/i.test(t)) return { ok: true, text: 'Detected: bitcoin link with a payment request' }
  if (/^cashu(?:A|B)/.test(t)) return { ok: false, text: 'This looks like a token, not a payment request: use the inspector on the left.' }
  return { ok: false, text: 'Not recognised: expected creqA…, creqB… or bitcoin:?creq=…' }
}
