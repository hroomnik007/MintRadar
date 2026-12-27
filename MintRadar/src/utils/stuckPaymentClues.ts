// "What may be behind it" of the Stuck payment check (owner-approved mockup, 2026-12-27). A mint never says why a payment
// failed or hangs, so these are facts that point somewhere, not a verdict: the invoice, the recipient's node and what we
// measure about the mint. The mint has just answered, so an outage is not one of them.
import type { KnownMint } from '@/hooks/useKnownMints'
import { auditOf } from './auditWindows'
import type { InvoiceFacts } from './bolt11'
import { formatDateTimeUtc } from './formatDate'
import { lightningWithdrawalsOf, unitAmountText, type PaymentCheck } from './meltQuoteCheck'
import type { Recipient } from './recipientNode'

/** Fewer test withdrawals than this say nothing. */
export const MIN_TEST_WITHDRAWALS = 5
/** Below this share the line is a warning. Live mints on 2026-12-27 were mostly between 74 and 100 %. */
export const GOOD_WITHDRAWAL_SHARE = 0.8
const LOW_UPTIME_24H = 90

export interface Clue {
  id: 'expired' | 'capacity' | 'private' | 'no-route' | 'limits' | 'withdrawals' | 'uptime'
  tone: 'warn' | 'ok' | 'neutral'
  title: string
  text: string
}

export interface ClueInput {
  check: PaymentCheck
  invoice: InvoiceFacts | null
  recipient: Recipient | null
  mint: Pick<KnownMint, 'auditBoth' | 'uptimePct24h' | 'nutsLimits' | 'meltMethods'> | null
  now: number
}

const sats = (msat: number): string => `${Math.floor(msat / 1000).toLocaleString('en-US')} sat`

function invoiceClue(i: ClueInput): Clue | null {
  if (!i.invoice || i.invoice.expiresAt > i.now) return null
  return i.check.kind === 'pending'
    ? { id: 'expired', tone: 'neutral', title: 'The invoice has expired', text: 'A payment already on its way can still arrive or come back.' }
    : { id: 'expired', tone: 'warn', title: 'The invoice has expired', text: `It was valid until ${formatDateTimeUtc(i.invoice.expiresAt)}.` }
}

function recipientClue(i: ClueInput): Clue | null {
  const r = i.recipient
  const amount = i.invoice?.amountMsat ?? null
  if (r?.kind === 'private') {
    return {
      id: 'private', tone: 'warn', title: 'The recipient is on a private node',
      text: `It is reached only through ${r.via}. If the recipient's wallet is closed, the payment may ${i.check.kind === 'pending' ? 'wait' : 'fail'}. Ask them to open it.`,
    }
  }
  if (r?.kind === 'no-route') {
    return { id: 'no-route', tone: 'warn', title: 'We found no route to the recipient', text: 'Their node is not in the public Lightning network and the invoice names no way to it.' }
  }
  if (r?.kind === 'public' && r.capacityMsat !== null && amount !== null && r.capacityMsat < amount) {
    return {
      id: 'capacity', tone: 'warn', title: 'The recipient may be too small for this amount',
      text: `The public channels of their node hold ${sats(r.capacityMsat)} in total. The payment is ${sats(amount)}.`,
    }
  }
  return null
}

function limitsClue(i: ClueInput): Clue | null {
  if (i.check.kind !== 'unpaid' || i.check.quote.amount === null) return null
  const { amount, unit } = i.check.quote
  const m = i.mint?.meltMethods?.find(x => x.method === 'bolt11' && x.unit === unit)
  const limit = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null)
  const min = limit(m?.['min_amount']), max = limit(m?.['max_amount'])
  const text = max !== null && amount > max ? `It sends at most ${unitAmountText(max, unit)} at once.`
    : min !== null && amount < min ? `It sends at least ${unitAmountText(min, unit)}.` : null
  return text === null ? null : { id: 'limits', tone: 'warn', title: 'The amount is outside the mint\'s limits', text }
}

function mintClues(i: ClueInput): Clue[] {
  if (!i.mint) return []
  const out: Clue[] = []
  const uptime = i.mint.uptimePct24h
  if (typeof uptime === 'number' && uptime < LOW_UPTIME_24H) {
    out.push({ id: 'uptime', tone: 'warn', title: 'The mint had outages in the last 24 hours', text: `It was online ${Math.floor(uptime)}% of that time.` })
  }
  const { withdrawals, withdrawalsOk, days } = auditOf(i.mint).long
  if (withdrawals != null && withdrawalsOk != null && days !== null && withdrawals >= MIN_TEST_WITHDRAWALS && lightningWithdrawalsOf(i.mint) === null) {
    const good = withdrawalsOk / withdrawals >= GOOD_WITHDRAWAL_SHARE
    out.push({
      id: 'withdrawals', tone: good ? 'ok' : 'warn',
      title: good ? 'The mint is online and its withdrawals work' : 'Some withdrawals from this mint fail',
      text: `${withdrawalsOk} of ${withdrawals} test withdrawals went through in the last ${days} days.`,
    })
  }
  return out
}

/** Warnings first. Empty for a finished payment and for an answer that says nothing about the payment. */
export function stuckPaymentClues(i: ClueInput): Clue[] {
  if (i.check.kind !== 'pending' && i.check.kind !== 'unpaid') return []
  const rank = { warn: 0, ok: 1, neutral: 2 }
  return [invoiceClue(i), recipientClue(i), limitsClue(i), ...mintClues(i)]
    .filter((c): c is Clue => c !== null)
    .sort((a, b) => rank[a.tone] - rank[b.tone])
}

/** "45 s", "12 min", "3 h 12 min", "2 days 4 h": how long a payment has been in progress. */
export function elapsedText(ms: number): string {
  const min = Math.floor(Math.max(0, ms) / 60_000)
  if (min < 1) return `${Math.floor(Math.max(0, ms) / 1000)} s`
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return min % 60 === 0 ? `${h} h` : `${h} h ${min % 60} min`
  const d = Math.floor(h / 24)
  return `${d} ${d === 1 ? 'day' : 'days'}${h % 24 === 0 ? '' : ` ${h % 24} h`}`
}
