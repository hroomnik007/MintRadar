// Stuck payment check (Tools, owner-approved 2026-12-26): what the mint says about one Lightning withdrawal, by its quote
// id (NUT-05, GET /v1/melt/quote/bolt11/<id>). Withdrawals only: the id of a DEPOSIT quote can be enough to claim the
// money, so it is not asked for. A tracked mint is asked through our server (/api/mint/relay), another one directly.
import { preimageMatchesInvoice } from './bolt11'
import { amountCarriesCurrencySymbol, formatTokenAmount } from './cashuToken'
import { formatDateTimeUtc } from './formatDate'
import { methodsHaveMethod } from './mintFormatting'
import { isNutDisabled } from './nutSupport'

const MELT_QUOTE_PATH = '/v1/melt/quote/bolt11'
/** Same rule as backend/src/mintRelay.ts QUOTE_ID_RE. */
const QUOTE_ID_RE = /^[A-Za-z0-9_-]{8,128}$/
const MAX_ANSWER_CHARS = 64 * 1024
const MAX_RECORD_CHARS = 256 * 1024
/** The page of one sent Lightning payment in Nutstash: its address holds the id, its screen only the first 8 characters. */
const NUTSTASH_PAYMENT_RE = /^https:\/\/[^\s/]+\/(?:#\/)?wallet\/send\/ln\/([^\s/?#]+)\/?$/

export type QuoteIdProblem = 'empty' | 'record' | 'token' | 'seed' | 'invoice' | 'format'

/** Why a pasted text is not sent, or null for a usable quote id. A token or seed phrase must never leave the browser. */
export function quoteIdProblem(raw: string): QuoteIdProblem | null {
  const text = raw.trim()
  if (text === '') return 'empty'
  if (/^[[{]/.test(text) || isDetailsText(text)) return 'record' // paymentFromWalletRecord() found nothing in it
  if (/^(?:cashu:(?:\/\/)?)?cashu[ab]/i.test(text)) return 'token'
  if (text.split(/\s+/).length >= 12) return 'seed'
  if (/^(?:lightning:)?ln(?:bc|tb|bcrt)/i.test(text)) return 'invoice'
  return QUOTE_ID_RE.test(text) ? null : 'format'
}

/** Several "Label: value" lines, as the wallets' "Copy all" writes them. */
const isDetailsText = (text: string): boolean => (text.match(/^[A-Za-z#][^:\n]{0,40}: \S/gm) ?? []).length >= 2

/** The payment in such lines: Cashu.me app, Sovran, Bey Wallet ("Quote ID") and Nutshell's `cashu invoices` ("Melt quote", "ID"). */
function paymentFromDetailsText(text: string): { quoteId: string; mintUrl: string | null } | null {
  // A deposit or an on-chain payment: its id is not asked for (see the top of this file).
  if (/^(?:type: mint(?: quote)?|direction: incoming|method:.*on-?chain.*)$/im.test(text) || /mint quote \(incoming/i.test(text)) return null
  const values = (label: RegExp) => [...new Set([...text.matchAll(label)].map(m => m[1]!.trim()))]
  const ids = values(/melt quote \(outgoing/i.test(text) ? /^ID: (.+)$/gm : /^Quote ID: (.+)$/gim)
  const mints = values(/^Mint(?: URL)?: (https:\/\/\S+)$/gim)
  // Two payments at once: we do not guess which one is meant.
  if (ids.length !== 1 || !QUOTE_ID_RE.test(ids[0]!)) return null
  return { quoteId: ids[0]!, mintUrl: mints.length === 1 ? mints[0]! : null }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * The quote id and the mint in a payment record copied from a wallet, or null. Minibits shows the id only inside its
 * "Audit trail" (Copy gives JSON: one entry per state, the first one with `meltQuote` and `mintBalanceToTransferFrom`).
 * Nutstash has it in the address of the payment's page. Read in the browser; nothing else of the record is kept. Deposits (`mintQuote`) and on-chain withdrawals give null.
 */
export function paymentFromWalletRecord(raw: string): { quoteId: string; mintUrl: string | null } | null {
  const text = raw.trim().replace(/\r\n?/g, '\n')
  if (isDetailsText(text) && text.length <= MAX_RECORD_CHARS) return paymentFromDetailsText(text)
  const fromAddress = NUTSTASH_PAYMENT_RE.exec(text)?.[1]
  if (fromAddress && QUOTE_ID_RE.test(fromAddress)) return { quoteId: fromAddress, mintUrl: null }
  if (!/^[[{]/.test(text) || text.length > MAX_RECORD_CHARS) return null
  let parsed: unknown
  try { parsed = JSON.parse(text) } catch { return null }
  const entries = (Array.isArray(parsed) ? parsed : [parsed]).filter(isObj)
  if (entries.some(e => e['method'] === 'onchain')) return null
  // The last one: a payment tried again from a draft adds its newer quote after the first.
  const entry = entries.filter(e => isObj(e['meltQuote'])).at(-1)
  const quoteId = entry && isObj(entry['meltQuote']) ? entry['meltQuote']['quote'] : null
  if (typeof quoteId !== 'string' || !QUOTE_ID_RE.test(quoteId)) return null
  const from = entry?.['mintBalanceToTransferFrom']
  const mintUrl = isObj(from) ? from['mintUrl'] : null
  return { quoteId, mintUrl: typeof mintUrl === 'string' && mintUrl.startsWith('https://') ? mintUrl : null }
}

export const QUOTE_ID_PROBLEM_TEXT: Record<Exclude<QuoteIdProblem, 'empty'>, string> = {
  record: 'We found no Lightning withdrawal here, or there were several. Nothing was sent anywhere. Copy the details of one payment you sent over Lightning.',
  token: 'This is a Cashu token, not a quote ID. It was not sent anywhere. Never share a token you want to keep.',
  seed: 'This looks like a seed phrase, not a quote ID. It was not sent anywhere. Never paste your seed phrase into a website.',
  invoice: 'This is a Lightning invoice. The mint finds a payment only by its quote ID.',
  format: 'This does not look like a quote ID. It has letters, digits and dashes, without spaces.',
}

export interface MeltQuote {
  amount: number | null
  unit: string
  /** The invoice the mint says this withdrawal pays. */
  invoice: string | null
  preimage: string | null
  /** What the mint gave back out of the amount and the fee reserve (NUT-08 `change`); null when it names none. */
  returned: number | null
}

export type PaymentCheck =
  | { kind: 'paid'; quote: MeltQuote; proof: 'match' | 'mismatch' | 'none' }
  | { kind: 'pending' | 'unpaid'; quote: MeltQuote }
  | { kind: 'not-found' | 'refused' | 'login' | 'busy' | 'unreachable' | 'unclear' }

function returnedOf(change: unknown): number | null {
  if (!Array.isArray(change) || change.length === 0) return null
  let sum = 0
  for (const c of change as unknown[]) {
    const amount = isObj(c) ? c['amount'] : null
    if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 0) return null
    sum += amount
  }
  return Number.isSafeInteger(sum) && sum > 0 ? sum : null
}

/**
 * When a withdrawal was started, epoch milliseconds: the first 48 bits of a UUID v7, which Nutshell and cdk use as the
 * quote id (checked in their source and on a live payment, 2026-12-27). Null for any other id or an impossible time.
 */
export function quoteStartedAt(quoteId: string, now: number): number | null {
  const id = quoteId.trim().toLowerCase()
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) return null
  const at = parseInt(id.slice(0, 8) + id.slice(9, 13), 16)
  return at >= Date.UTC(2022, 0, 1) && at <= now + 5 * 60_000 ? Math.min(at, now) : null
}

const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)

/** "quote not found" (Nutshell), "quote_not_found" (Nutshell-CF), "Unknown quote" (cdk). NUT-05 fixes no status or code for it. */
const UNKNOWN_QUOTE_RE = /\bquote[ _]not[ _]found\b|\bunknown quote\b/i

function saysUnknownQuote(body: unknown): boolean {
  if (typeof body !== 'object' || body === null) return false
  const o = body as Record<string, unknown>
  return [o['detail'], o['error']].some(v => typeof v === 'string' && UNKNOWN_QUOTE_RE.test(v))
}

/** The mint's HTTP answer as one of the outcomes. Text written by the mint (an error's `detail`) is never shown. */
export async function readMeltQuoteAnswer(status: number, body: unknown): Promise<PaymentCheck> {
  if (status === 429) return { kind: 'busy' }
  if (status === 401 || status === 403) return { kind: 'login' }
  // Only the mint's own words make it "not found": a closing mint answers every request with a 400, old cdk says it with a 500.
  if (status >= 400 && saysUnknownQuote(body)) return { kind: 'not-found' }
  if (status >= 500) return { kind: 'unreachable' }
  if (status >= 400) return { kind: 'refused' }
  if (typeof body !== 'object' || body === null) return { kind: 'unclear' }
  const o = body as Record<string, unknown>
  const quote: MeltQuote = {
    amount: typeof o['amount'] === 'number' && Number.isSafeInteger(o['amount']) && o['amount'] >= 0 ? o['amount'] : null,
    unit: str(o['unit'])?.slice(0, 20) ?? 'sat',
    invoice: str(o['request']),
    preimage: str(o['payment_preimage']),
    returned: returnedOf(o['change']),
  }
  // `paid` is the boolean of mints older than the `state` field.
  const state = str(o['state'])?.toUpperCase() ?? (o['paid'] === true ? 'PAID' : o['paid'] === false ? 'UNPAID' : null)
  if (state === 'PENDING') return { kind: 'pending', quote }
  if (state === 'UNPAID' || state === 'FAILED') return { kind: 'unpaid', quote }
  if (state !== 'PAID') return { kind: 'unclear' }
  const match = quote.preimage && quote.invoice ? await preimageMatchesInvoice(quote.preimage, quote.invoice) : null
  return { kind: 'paid', quote, proof: match === null ? 'none' : match ? 'match' : 'mismatch' }
}

/** Asks the mint. Rejects only when `signal` aborts; every other failure is 'unreachable'. */
export async function checkMeltQuote(mintUrl: string, quoteId: string, viaRelay: boolean, signal: AbortSignal): Promise<PaymentCheck> {
  const id = quoteId.trim()
  if (quoteIdProblem(id) !== null) return { kind: 'not-found' }
  try {
    const res = viaRelay
      ? await fetch(`/api/mint/relay?mint=${encodeURIComponent(mintUrl)}&path=${encodeURIComponent(MELT_QUOTE_PATH)}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quote: id }), credentials: 'omit', signal,
        })
      : await fetch(`${mintUrl.replace(/\/+$/, '')}${MELT_QUOTE_PATH}/${id}`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal })
    // Our own "not in the list" answer (the list changed meanwhile), not the mint's.
    if (viaRelay && res.headers.get('X-MintRadar-Not-Tracked') === '1') return { kind: 'unreachable' }
    const text = await res.text()
    let body: unknown = null
    try { body = text.length <= MAX_ANSWER_CHARS ? JSON.parse(text) : null } catch { /* not JSON: 'unclear' below */ }
    return await readMeltQuoteAnswer(res.status, body)
  } catch (err) {
    if (signal.aborted) throw err
    return { kind: 'unreachable' }
  }
}

export interface PaymentCheckView {
  tone: 'ok' | 'warn' | 'neutral'
  chip: string
  text: string
}

/** `expired`: the invoice can no longer be paid (stuckPaymentClues.ts); it changes only the advice for an unpaid one. */
export function paymentCheckView(c: PaymentCheck, expired = false): PaymentCheckView {
  switch (c.kind) {
    case 'paid':
      if (c.proof === 'match') return { tone: 'ok', chip: 'Paid', text: 'The mint paid this invoice and has the proof. If the recipient says nothing arrived, send them the invoice and the proof.' }
      return c.proof === 'mismatch'
        ? { tone: 'warn', chip: 'Mint says paid', text: 'The proof the mint gave does not belong to this invoice. Ask the operator for the right one.' }
        : { tone: 'warn', chip: 'Mint says paid', text: 'The mint gave no proof we can check. If the recipient says nothing arrived, ask the operator for the proof of payment.' }
    case 'pending':
      return { tone: 'warn', chip: 'Still in progress', text: 'The mint sent the payment and is waiting for the Lightning network. Your ecash stays locked until it ends, either way. Do not pay again yet, and keep your wallet.' }
    case 'unpaid':
      if (expired) return { tone: 'neutral', chip: 'Not paid', text: 'The mint did not pay this invoice, and it can no longer be paid. Refresh the payment in your wallet to get your ecash back, then ask the recipient for a new invoice.' }
      return { tone: 'neutral', chip: 'Not paid', text: 'The mint says it has not paid this invoice. Refresh the payment in your wallet and check your balance before you pay again.' }
    case 'not-found':
      return { tone: 'neutral', chip: 'Not found', text: 'The mint does not know this quote ID. Check the mint and the ID, and that it is a Lightning withdrawal, not a deposit.' }
    case 'refused':
      return { tone: 'warn', chip: 'Mint refused to answer', text: 'The mint answered, but did not say what happened to this payment. Do not pay again yet, keep your wallet and ask the operator.' }
    case 'login':
      return { tone: 'neutral', chip: 'Login needed', text: 'This mint answers only wallets that are logged in to it, so we cannot ask about the payment.' }
    case 'busy':
      return { tone: 'neutral', chip: 'Try again in a minute', text: 'Too many checks right now. This says nothing about your payment.' }
    case 'unreachable':
      return { tone: 'warn', chip: 'Mint did not answer', text: 'We could not ask about the payment. Do not pay again yet, keep your wallet and try again later.' }
    case 'unclear':
      return { tone: 'neutral', chip: 'Unclear answer', text: 'The mint answered, but not with a payment state we understand.' }
  }
}

/** "21,000 sat", "$1.00"; null when the mint named no amount. */
export function quoteAmountText(q: MeltQuote): string | null {
  if (q.amount === null) return null
  return unitAmountText(q.amount, q.unit)
}

export function unitAmountText(amount: number, unit: string): string {
  const n = formatTokenAmount(amount, unit)
  return amountCarriesCurrencySymbol(unit) ? n : `${n} ${unit}`
}

/** The message for the operator: no token, no seed phrase, no proof. */
export function operatorReport(i: { mintUrl: string; quoteId: string; check: PaymentCheck; now: number }): string {
  const amount = 'quote' in i.check ? quoteAmountText(i.check.quote) : null
  const started = quoteStartedAt(i.quoteId, i.now)
  return [
    'Hello, a Lightning withdrawal from your mint is stuck. Can you check it?',
    `Mint: ${i.mintUrl}`,
    `Quote ID: ${i.quoteId.trim()}`,
    amount && `Amount: ${amount}`,
    started !== null && `Started: ${formatDateTimeUtc(started)}`,
    `State: ${paymentCheckView(i.check).chip}`,
    `Checked: ${formatDateTimeUtc(i.now)}`,
  ].filter(Boolean).join('\n')
}

/** Outcomes where writing to the operator is the next step. */
export function needsOperator(c: PaymentCheck): boolean {
  return c.kind === 'pending' || c.kind === 'refused' || c.kind === 'unreachable' || (c.kind === 'paid' && c.proof !== 'match')
}

/**
 * What we know about Lightning withdrawals of a tracked mint, from its stored /v1/info: 'off' when the operator switched
 * them off (NUT-05 `disabled: true`), 'none' when it lists no bolt11 or bolt12 withdrawal method, else null. Shown as a
 * note beside the answer; the mint is still asked, an older payment may still be known there.
 */
export function lightningWithdrawalsOf(mint: { nutsLimits?: Record<string, unknown> | null; meltMethods?: readonly unknown[] | null } | null): 'off' | 'none' | null {
  if (!mint) return null
  if (isNutDisabled(mint.nutsLimits?.['5'])) return 'off'
  const methods = mint.meltMethods
  if (Array.isArray(methods) && !methodsHaveMethod(methods as { method: string }[], 'bolt11') && !methodsHaveMethod(methods as { method: string }[], 'bolt12')) return 'none'
  return null
}

export const LIGHTNING_WITHDRAWALS_NOTE: Record<'off' | 'none', string> = {
  off: 'This mint has Lightning withdrawals switched off.',
  none: 'This mint does not offer Lightning withdrawals.',
}

/** A typed or picked mint as an https URL ("mint.example.com" works too). */
export function mintUrlFromInput(raw: string): string {
  const text = raw.trim()
  return text === '' || /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`
}
