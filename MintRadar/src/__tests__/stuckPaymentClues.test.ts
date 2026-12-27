import { afterEach, describe, expect, it, vi } from 'vitest'
import { readInvoiceFacts, type InvoiceFacts } from '@/utils/bolt11'
import type { MeltQuote, PaymentCheck } from '@/utils/meltQuoteCheck'
import { fetchInvoiceNodes, recipientOf, recipientText, type PublicNode } from '@/utils/recipientNode'
import { elapsedText, stuckPaymentClues, type ClueInput } from '@/utils/stuckPaymentClues'
import { HINT_NODE, INVOICE_HINT, INVOICE_LONG, INVOICE_PLAIN, SIGNED_PAYEE, testInvoice } from '../../e2e/fixtures/bolt11'

const MADE = Date.UTC(2026, 11, 26, 15, 46, 40)
const facts = (o: Partial<InvoiceFacts> = {}): InvoiceFacts => ({ expiresAt: MADE + 3_600_000, amountMsat: 21_000_000, payee: SIGNED_PAYEE, hints: [], ...o })
const node = (o: Partial<PublicNode> = {}): PublicNode => ({ inGraph: true, alias: 'cafe', channels: 1, capacitySat: 15_000, ...o })
const HIDDEN = node({ inGraph: false, alias: null, channels: null, capacitySat: null })

describe('readInvoiceFacts', () => {
  it('reads expiry, amount, the payee from the signature and the route hint', async () => {
    expect(await readInvoiceFacts(INVOICE_PLAIN)).toEqual(facts())
    expect(await readInvoiceFacts(INVOICE_HINT.toUpperCase())).toEqual(facts({ hints: [HINT_NODE] }))
    expect((await readInvoiceFacts(INVOICE_LONG))!.expiresAt).toBe(MADE + 3650 * 86_400_000)
  })
  it('reads the BOLT 11 spec example without an amount', async () => {
    const spec = 'lnbc1pvjluezsp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygspp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdpl2pkx2ctnv5sxxmmwwd5kgetjypeh2ursdae8g6twvus8g6rfwvs8qun0dfjkxaq9qrsgq357wnc5r2ueh7ck6q93dj32dlqnls087fxdwk8qakdyafkq3yap9us6v52vjjsrvywa6rt52cm9r9zqt8r2t7mlcwspyetp5h2tztugp9lfyql'
    expect(await readInvoiceFacts(spec)).toMatchObject({ amountMsat: null, payee: '03e7156ae33b0a208d0744199163177e909e80176e55d97a2f221ede0f934dd9ad' })
  })
  it('names no payee without a valid signature, and nothing for another text or network', async () => {
    expect((await readInvoiceFacts(testInvoice('ab'.repeat(32))))!.payee).toBeNull()
    for (const bad of ['', 'hello', 'lnbc1', INVOICE_PLAIN.slice(0, 40), INVOICE_PLAIN.replace('lnbc', 'lntb')]) expect(await readInvoiceFacts(bad), bad).toBeNull()
  })
})

describe('recipient', () => {
  it('a node in the public graph wins over the route hint; its capacity counts only without one', () => {
    const plain = recipientOf(facts(), { [SIGNED_PAYEE]: node() })!
    expect(plain).toMatchObject({ kind: 'public', capacityMsat: 15_000_000 })
    expect(recipientText(plain)).toBe('cafe · 1 channel · 15,000 sat')
    expect(recipientOf(facts({ hints: [HINT_NODE] }), { [SIGNED_PAYEE]: node(), [HINT_NODE]: node() })).toMatchObject({ kind: 'public', capacityMsat: null })
  })
  it('private through the hint, no route without one, unknown when the lookup failed', () => {
    expect(recipientOf(facts({ hints: [HINT_NODE] }), { [SIGNED_PAYEE]: HIDDEN, [HINT_NODE]: node({ alias: 'ACINQ' }) })).toEqual({ kind: 'private', via: 'ACINQ' })
    expect(recipientOf(facts(), { [SIGNED_PAYEE]: HIDDEN })!.kind).toBe('no-route')
    expect(recipientOf(facts(), {})!.kind).toBe('unknown')
    expect(recipientOf(facts(), { [SIGNED_PAYEE]: null })!.kind).toBe('unknown')
    expect(recipientOf(facts({ payee: null }), {})).toBeNull()
  })
})

describe('fetchInvoiceNodes', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('sends the node keys only, and claims nothing after a failure', async () => {
    const f = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({ nodes: {} })))
    vi.stubGlobal('fetch', f)
    const signal = new AbortController().signal
    await fetchInvoiceNodes(facts({ hints: [HINT_NODE] }), signal)
    expect(f.mock.calls[0]![0]).toBe('/api/lightning/nodes')
    expect(JSON.parse(f.mock.calls[0]![1].body as string)).toEqual({ keys: [SIGNED_PAYEE, HINT_NODE] })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 429 })))
    expect(await fetchInvoiceNodes(facts(), signal)).toEqual({})
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('failed') }))
    expect(await fetchInvoiceNodes(facts(), signal)).toEqual({})
  })
})

describe('stuckPaymentClues', () => {
  const quote: MeltQuote = { amount: 21_000, unit: 'sat', invoice: INVOICE_PLAIN, preimage: null, returned: null }
  const pending: PaymentCheck = { kind: 'pending', quote }
  const unpaid: PaymentCheck = { kind: 'unpaid', quote }
  const long = { blamed: 0, total: 40, days: 28, withdrawals: 35, withdrawalsOk: 31 }
  const mint = (o: object = {}, l: object = {}) => ({
    uptimePct24h: 100, nutsLimits: {}, meltMethods: [{ method: 'bolt11', unit: 'sat', min_amount: 1, max_amount: 500_000 }],
    auditBoth: { blamed: 0, total: 0, fetchedAt: null, long: { ...long, ...l }, ok: null, longOk: null, failedDeposits: null, failedWithdrawals: null }, ...o,
  }) as ClueInput['mint']
  const clues = (o: Partial<ClueInput>) => stuckPaymentClues({ check: unpaid, invoice: facts(), recipient: null, mint: null, now: MADE, ...o })
  const ids = (o: Partial<ClueInput>) => clues(o).map(c => `${c.id}:${c.tone}`)

  it('an expired invoice is a warning when unpaid, a note while the payment is on its way', () => {
    expect(ids({})).toEqual([])
    expect(ids({ now: MADE + 3_600_000 })).toEqual(['expired:warn'])
    expect(ids({ now: MADE + 3_600_000, check: pending })).toEqual(['expired:neutral'])
  })
  it('compares the amount with the recipient\'s public channels', () => {
    const recipient = recipientOf(facts(), { [SIGNED_PAYEE]: node() })
    expect(clues({ recipient })[0]).toMatchObject({ id: 'capacity', text: 'The public channels of their node hold 15,000 sat in total. The payment is 21,000 sat.' })
    expect(ids({ recipient: recipientOf(facts(), { [SIGNED_PAYEE]: node({ capacitySat: 21_000 }) }) })).toEqual([])
    expect(ids({ recipient: { kind: 'unknown', name: 'x' } })).toEqual([])
  })
  it('names a private recipient and one without a route', () => {
    expect(clues({ check: pending, recipient: { kind: 'private', via: 'ACINQ' } })[0]!.text).toContain('the payment may wait')
    expect(clues({ recipient: { kind: 'private', via: 'ACINQ' } })[0]!.text).toContain('the payment may fail')
    expect(ids({ recipient: { kind: 'no-route', name: 'x' } })).toEqual(['no-route:warn'])
  })
  it('uses what we measure about the mint', () => {
    expect(clues({ mint: mint() })).toEqual([{ id: 'withdrawals', tone: 'ok', title: 'The mint is online and its withdrawals work', text: '31 of 35 test withdrawals went through in the last 28 days.' }])
    expect(ids({ mint: mint({}, { withdrawalsOk: 27 }) })).toEqual(['withdrawals:warn'])
    expect(ids({ mint: mint({}, { withdrawals: 4, withdrawalsOk: 0 }) })).toEqual([])
    expect(ids({ mint: mint({}, { withdrawals: null }) })).toEqual([])
    expect(ids({ mint: mint({ nutsLimits: { 5: { disabled: true } } }) })).toEqual([])
    expect(ids({ mint: mint({ uptimePct24h: 82.6 }) })).toEqual(['uptime:warn', 'withdrawals:ok'])
  })
  it('checks the limits of an unpaid payment, in its own unit', () => {
    const over: PaymentCheck = { kind: 'unpaid', quote: { ...quote, amount: 600_000 } }
    expect(clues({ check: over, mint: mint() })[0]).toMatchObject({ id: 'limits', text: 'It sends at most 500,000 sat at once.' })
    expect(ids({ check: { ...over, quote: { ...over.quote, unit: 'usd' } }, mint: mint() })).toEqual(['withdrawals:ok'])
    expect(ids({ check: { ...over, kind: 'pending' }, mint: mint() })).toEqual(['withdrawals:ok'])
  })
  it('puts warnings first and says nothing for a finished or unanswered payment', () => {
    expect(ids({ check: pending, now: MADE + 9e6, mint: mint(), recipient: { kind: 'private', via: 'x' } })).toEqual(['private:warn', 'withdrawals:ok', 'expired:neutral'])
    expect(ids({ check: { kind: 'paid', quote, proof: 'match' }, mint: mint(), now: MADE + 9e6 })).toEqual([])
    expect(ids({ check: { kind: 'unreachable' }, mint: mint() })).toEqual([])
  })
  it('writes durations', () => {
    expect([45_000, 720_000, 11_520_000, 10_800_000, 187_200_000, 86_400_000].map(elapsedText)).toEqual(['45 s', '12 min', '3 h 12 min', '3 h', '2 days 4 h', '1 day'])
  })
})
