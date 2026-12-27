import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { bolt11PaymentHash, preimageMatchesInvoice } from '@/utils/bolt11'
import {
  checkMeltQuote, lightningWithdrawalsOf, mintUrlFromInput, needsOperator, operatorReport, paymentCheckView, paymentFromWalletRecord, quoteIdProblem, quoteStartedAt, readMeltQuoteAnswer,
} from '@/utils/meltQuoteCheck'
import { testInvoice } from '../../e2e/fixtures/bolt11'

const PREIMAGE = '11'.repeat(32)
const HASH = createHash('sha256').update(Buffer.from(PREIMAGE, 'hex')).digest('hex')
const INVOICE = testInvoice(HASH)
const ID = '019b5a3e-7c1d-7e42-9a60-3f5b8c21d704'
// BOLT 11 example "Please make a donation of any amount": its payment hash is named in the spec.
const SPEC_INVOICE = 'lnbc1pvjluezsp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygspp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdpl2pkx2ctnv5sxxmmwwd5kgetjypeh2ursdae8g6twvus8g6rfwvs8qun0dfjkxaq9qrsgq357wnc5r2ueh7ck6q93dj32dlqnls087fxdwk8qakdyafkq3yap9us6v52vjjsrvywa6rt52cm9r9zqt8r2t7mlcwspyetp5h2tztugp9lfyql'

describe('proof of payment', () => {
  it('reads the payment hash of an invoice', () => {
    expect(bolt11PaymentHash(SPEC_INVOICE)).toBe('0001020304050607080900010203040506070809000102030405060708090102')
    expect(bolt11PaymentHash(SPEC_INVOICE.toUpperCase())).toBe(bolt11PaymentHash(SPEC_INVOICE))
    expect(bolt11PaymentHash(INVOICE)).toBe(HASH)
    for (const bad of ['', 'lnbc1', 'hello', 'lnbc1!!!', SPEC_INVOICE.slice(0, 60)]) expect(bolt11PaymentHash(bad), bad).toBeNull()
  })
  it('matches a preimage only with its own invoice', async () => {
    expect(await preimageMatchesInvoice(PREIMAGE, INVOICE)).toBe(true)
    expect(await preimageMatchesInvoice(PREIMAGE, SPEC_INVOICE)).toBe(false)
    expect(await preimageMatchesInvoice('xyz', INVOICE)).toBeNull()
    expect(await preimageMatchesInvoice('00'.repeat(32), INVOICE)).toBeNull()
  })
})

describe('quoteIdProblem', () => {
  it('stops tokens, seed phrases and invoices before anything is sent', () => {
    expect(quoteIdProblem(` ${ID} `)).toBeNull()
    expect(quoteIdProblem('')).toBe('empty')
    expect(quoteIdProblem('cashuBo2F0gaJhaUgA')).toBe('token')
    expect(quoteIdProblem('cashu:cashuAeyJ0b2tlbiI6')).toBe('token')
    expect(quoteIdProblem(Array(12).fill('abandon').join(' '))).toBe('seed')
    expect(quoteIdProblem(INVOICE)).toBe('invoice')
    expect(quoteIdProblem('../../v1/info')).toBe('format')
  })
})

describe('paymentFromWalletRecord', () => {
  // The shape of the Minibits audit trail (transferOperationApi.ts, 0.4.5-beta.13).
  const entry = (quote: string) => ({
    status: 'DRAFT', mintBalanceToTransferFrom: { mintUrl: 'https://a.example/Bitcoin', balances: { sat: 500 } }, amountToTransfer: 10, unit: 'sat',
    meltQuote: { quote, amount: 10, fee_reserve: 2, state: 'UNPAID', request: INVOICE }, createdAt: '2026-12-26T17:00:00.000Z',
  })
  const later = { status: 'PENDING', createdAt: '2026-12-26T17:00:02.000Z' }

  it('takes only the quote id and the mint', () => {
    expect(paymentFromWalletRecord(JSON.stringify([entry(ID), later]))).toEqual({ quoteId: ID, mintUrl: 'https://a.example/Bitcoin' })
    expect(paymentFromWalletRecord(JSON.stringify([entry('older-quote'), entry(ID)]))?.quoteId).toBe(ID)
  })
  it('reads the lines copied from the Cashu.me app, Sovran, Bey Wallet and Nutshell', () => {
    const found = { quoteId: ID, mintUrl: 'https://a.example/Bitcoin' }
    const cashuMe = `Transaction\nDirection: Outgoing\nStatus: Pending\nMint: ${found.mintUrl}\n\nQuote\nQuote ID: ${ID}\nType: Melt quote\nRequest: ${INVOICE}`
    const sovran = `State: PENDING\nQuote ID: ${ID}\nMint: ${found.mintUrl}\nUnit: sat\nType: melt`
    const bey = `Transaction\nMethod: Lightning (BOLT11)\nMint URL: ${found.mintUrl}\n\nQuote\nQuote ID: ${ID}\nType: Melt quote`
    const nutshell = `#1 Melt quote (outgoing invoice)\nAmount: 21\nMint: ${found.mintUrl}\nID: ${ID}\nState: PENDING\n\nPayment request: ${INVOICE}`
    for (const text of [cashuMe, sovran, bey, nutshell, cashuMe.replaceAll('\n', '\r\n')]) expect(paymentFromWalletRecord(text), text).toEqual(found)
    expect(paymentFromWalletRecord(`State: PENDING\nQuote ID: ${ID}`)).toEqual({ quoteId: ID, mintUrl: null })
  })
  it('takes nothing from the lines of a deposit, an on-chain or ecash payment, or of two payments', () => {
    const lines = `Mint: https://a.example\nQuote ID: ${ID}`
    const refused = [
      `${lines}\nType: Mint quote`, `${lines}\nType: mint`, `Direction: Incoming\n${lines}`, `Method: On-chain\n${lines}`,
      `${lines}\nQuote ID: ${ID}2`, 'Mint: https://a.example\nStatus: Completed',
      `#1 Mint quote (incoming invoice)\nAmount: 21\nMint: https://a.example\nID: ${ID}`,
    ]
    for (const text of refused) {
      expect(paymentFromWalletRecord(text), text).toBeNull()
      expect(quoteIdProblem(text), text).toBe('record')
    }
  })
  it('takes the id from the address of a Nutstash payment, never from the one of a deposit', () => {
    expect(paymentFromWalletRecord(` https://nutstash.app/#/wallet/send/ln/${ID} `)).toEqual({ quoteId: ID, mintUrl: null })
    for (const path of [`receive/ln/${ID}`, `send/ln/multi/${ID}`, `send/cashu/${ID}`, 'send/ln/']) {
      expect(paymentFromWalletRecord(`https://nutstash.app/#/wallet/${path}`), path).toBeNull()
      expect(quoteIdProblem(`https://nutstash.app/#/wallet/${path}`), path).toBe('format')
    }
  })
  it('finds nothing in a deposit, an on-chain withdrawal or another text, and says so', () => {
    const deposit = JSON.stringify([{ status: 'DRAFT', mintQuote: ID, amount: 10 }])
    const onchain = JSON.stringify([entry(ID), { status: 'PREPARED', method: 'onchain' }])
    for (const text of [deposit, onchain, '[broken', '{}', ID, JSON.stringify([entry('../x')])]) expect(paymentFromWalletRecord(text), text).toBeNull()
    expect(quoteIdProblem(deposit)).toBe('record')
  })
})

describe('readMeltQuoteAnswer', () => {
  const base = { quote: ID, amount: 21000, unit: 'sat', request: INVOICE }
  const read = async (status: number, body: unknown) => readMeltQuoteAnswer(status, body)

  it('tells a proven payment from one the mint only claims', async () => {
    expect(await read(200, { ...base, state: 'PAID', payment_preimage: PREIMAGE })).toMatchObject({ kind: 'paid', proof: 'match' })
    expect(await read(200, { ...base, state: 'PAID', payment_preimage: '22'.repeat(32) })).toMatchObject({ kind: 'paid', proof: 'mismatch' })
    expect(await read(200, { ...base, state: 'PAID', payment_preimage: null })).toMatchObject({ kind: 'paid', proof: 'none' })
  })
  it('reads the other states, and the `paid` flag of old mints', async () => {
    expect((await read(200, { ...base, state: 'PENDING' })).kind).toBe('pending')
    expect((await read(200, { ...base, state: 'UNPAID' })).kind).toBe('unpaid')
    expect((await read(200, { ...base, paid: false })).kind).toBe('unpaid')
    expect((await read(200, { ...base, state: 'FAILED' })).kind).toBe('unpaid')
    expect((await read(200, { ...base, state: 'ELSE' })).kind).toBe('unclear')
    expect((await read(200, null)).kind).toBe('unclear')
  })
  it('never calls a failed request a payment state', async () => {
    for (const [status, kind] of [[400, 'refused'], [404, 'refused'], [401, 'login'], [403, 'login'], [429, 'busy'], [502, 'unreachable']] as const) {
      expect((await read(status, { state: 'PAID' })).kind, String(status)).toBe(kind)
    }
  })
  it('says "not found" only when the mint says so, whatever the status', async () => {
    // Answers of live mints, 2026-12-26: Nutshell, cdk, Nutshell-CF, cdk 0.13.
    for (const [status, body] of [
      [400, { detail: 'quote not found', code: 0 }], [400, { code: 50000, detail: 'Unknown quote' }],
      [404, { error: 'quote_not_found', detail: 'Melt quote not found' }], [500, { code: 9999, detail: 'Unknown quote' }],
    ] as const) expect((await read(status, body)).kind, JSON.stringify(body)).toBe('not-found')
    const closing = await read(400, { detail: 'This mint is closing. Deposits and Lightning withdrawals are off.', code: 20000 })
    expect(closing.kind).toBe('refused')
    expect(needsOperator(closing)).toBe(true)
    expect((await read(429, { detail: 'quote not found' })).kind).toBe('busy')
  })
})

describe('what else the answer says', () => {
  it('adds up the change the mint returned; anything malformed gives none', async () => {
    const returned = async (change: unknown) => {
      const c = await readMeltQuoteAnswer(200, { quote: ID, amount: 21, unit: 'sat', request: INVOICE, state: 'PAID', change })
      return 'quote' in c ? c.quote.returned : undefined
    }
    expect(await returned([{ amount: 1 }, { amount: 16 }])).toBe(17)
    for (const bad of [undefined, null, [], [{ amount: '1' }], [{ amount: 1 }, null], [{ amount: -1 }], [{ amount: 0 }]]) expect(await returned(bad), JSON.stringify(bad)).toBeNull()
  })
  it('reads the start from a UUID v7 quote id only', () => {
    const now = Date.UTC(2026, 11, 27)
    expect(new Date(quoteStartedAt('01a2b3d7-c063-7000-8000-000000000000', now)!).toISOString()).toBe('2026-12-26T19:33:10.883Z')
    for (const id of ['01a2b3d7-c063-4000-8000-000000000000', 'ffffffff-ffff-7000-8000-000000000000', '00000000-0001-7000-8000-000000000000', 'abc12345xyz']) expect(quoteStartedAt(id, now), id).toBeNull()
  })
  it('an expired invoice changes the advice for an unpaid payment only', () => {
    const quote = { amount: 1, unit: 'sat', invoice: null, preimage: null, returned: null }
    expect(paymentCheckView({ kind: 'unpaid', quote }, true).text).toContain('ask the recipient for a new invoice')
    expect(paymentCheckView({ kind: 'pending', quote }, true)).toEqual(paymentCheckView({ kind: 'pending', quote }))
  })
})

describe('checkMeltQuote', () => {
  afterEach(() => vi.unstubAllGlobals())
  const stub = (res: () => Promise<Response>) => { const f = vi.fn(res); vi.stubGlobal('fetch', f); return f as unknown as ReturnType<typeof vi.fn> }
  const signal = new AbortController().signal

  it('keeps the id out of the URL through our server, and asks an untracked mint directly', async () => {
    const f = stub(async () => new Response(JSON.stringify({ state: 'PENDING' })))
    expect((await checkMeltQuote('https://a.example', ID, true, signal)).kind).toBe('pending')
    expect(f.mock.calls[0]![0]).toMatch(/^\/api\/mint\/relay\?/)
    expect(f.mock.calls[0]![0]).not.toContain(ID)
    expect(JSON.parse(f.mock.calls[0]![1].body)).toEqual({ quote: ID })
    await checkMeltQuote('https://a.example', ID, false, signal)
    expect(f.mock.calls[1]![0]).toBe(`https://a.example/v1/melt/quote/bolt11/${ID}`)
  })
  it('sends nothing for a token and calls a network error "did not answer"', async () => {
    const f = stub(async () => { throw new TypeError('failed') })
    await checkMeltQuote('https://a.example', 'cashuBabcdefghijk', true, signal)
    expect(f).not.toHaveBeenCalled()
    expect((await checkMeltQuote('https://a.example', ID, true, signal)).kind).toBe('unreachable')
  })
  it('does not read our own "not in the list" answer as "quote not found"', async () => {
    stub(async () => new Response('{"error":"not_tracked"}', { status: 404, headers: { 'X-MintRadar-Not-Tracked': '1' } }))
    expect((await checkMeltQuote('https://a.example', ID, true, signal)).kind).toBe('unreachable')
  })
})

describe('wording', () => {
  it('writes a message for the operator without invoice or proof', () => {
    const check = { kind: 'pending', quote: { amount: 21000, unit: 'sat', invoice: INVOICE, preimage: PREIMAGE, returned: null } } as const
    const text = operatorReport({ mintUrl: 'https://a.example', quoteId: ID, check, now: Date.UTC(2026, 11, 26, 15) })
    expect(text).toContain('Amount: 21,000 sat')
    expect(text).toContain('State: Still in progress')
    expect(text).not.toContain(INVOICE)
    expect(text).not.toContain(PREIMAGE)
    expect(needsOperator(check)).toBe(true)
  })
  it('says "do not pay again" while the outcome is open', () => {
    expect(paymentCheckView({ kind: 'unreachable' }).text).toContain('Do not pay again')
    expect(paymentCheckView({ kind: 'refused' }).text).toContain('Do not pay again')
    expect(paymentCheckView({ kind: 'pending', quote: { amount: null, unit: 'sat', invoice: null, preimage: null, returned: null } }).text).toContain('Do not pay again')
  })
  it('accepts a bare host as the mint', () => {
    expect(mintUrlFromInput(' mint.example.com ')).toBe('https://mint.example.com')
    expect(mintUrlFromInput('http://a.example')).toBe('http://a.example')
  })
})

describe('a mint answer that is not JSON', () => {
  afterEach(() => vi.unstubAllGlobals())
  const signal = new AbortController().signal
  const answer = (status: number, text: string, type: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(text, { status, headers: { 'content-type': type } })))

  it('a 4xx through our server (status kept, empty JSON) is "refused"', async () => {
    answer(400, '{}', 'application/json')
    expect((await checkMeltQuote('https://a.example', ID, true, signal)).kind).toBe('refused')
    answer(404, '{}', 'application/json')
    expect((await checkMeltQuote('https://a.example', ID, true, signal)).kind).toBe('refused')
  })
  it('a 4xx straight from an untracked mint (text/plain or HTML) is "refused" too', async () => {
    answer(400, 'Invalid URL: QuoteId must be either a UUID', 'text/plain; charset=utf-8')
    expect((await checkMeltQuote('https://a.example', ID, false, signal)).kind).toBe('refused')
    answer(404, '<!DOCTYPE html><html><body>Cannot GET</body></html>', 'text/html; charset=utf-8')
    expect((await checkMeltQuote('https://a.example', ID, false, signal)).kind).toBe('refused')
  })
  it('a 5xx that is not JSON stays "did not answer"', async () => {
    answer(503, '<html>down</html>', 'text/html')
    expect((await checkMeltQuote('https://a.example', ID, false, signal)).kind).toBe('unreachable')
    answer(502, '{"error":"mint_unreachable"}', 'application/json')
    expect((await checkMeltQuote('https://a.example', ID, true, signal)).kind).toBe('unreachable')
  })
})

describe('lightningWithdrawalsOf', () => {
  const bolt11 = [{ method: 'bolt11', unit: 'sat' }]
  it('knows withdrawals switched off, or no Lightning withdrawal method', () => {
    expect(lightningWithdrawalsOf({ nutsLimits: { '5': { methods: [], disabled: true } }, meltMethods: [] })).toBe('off')
    expect(lightningWithdrawalsOf({ nutsLimits: { '5': { methods: [] } }, meltMethods: [{ method: 'onchain', unit: 'sat' }] })).toBe('none')
    expect(lightningWithdrawalsOf({ nutsLimits: {}, meltMethods: [] })).toBe('none')
  })
  it('says nothing when withdrawals are offered or unknown, or the mint is not tracked', () => {
    expect(lightningWithdrawalsOf({ nutsLimits: { '5': { methods: bolt11, disabled: false } }, meltMethods: bolt11 })).toBeNull()
    expect(lightningWithdrawalsOf({ nutsLimits: { '5': { methods: [] } }, meltMethods: [{ method: 'bolt12', unit: 'sat' }] })).toBeNull()
    expect(lightningWithdrawalsOf({ nutsLimits: null, meltMethods: null })).toBeNull()
    expect(lightningWithdrawalsOf(null)).toBeNull()
  })
})
