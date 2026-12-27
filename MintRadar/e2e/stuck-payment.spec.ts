import { test, expect, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { installApiMocks, mockRelays, MOCK_MINTS, MOCK_KNOWN_MINTS } from './fixtures/mocks'
import { HINT_NODE, INVOICE_HINT, INVOICE_PLAIN, SIGNED_PAYEE, testInvoice } from './fixtures/bolt11'

// Stuck payment check on /tools (2026-12-26): src/components/StuckPaymentCheck.tsx, src/utils/meltQuoteCheck.ts.

const MINT = MOCK_MINTS[0]!.url // Alpha Mint, tracked and online
const ID = '019b5a3e-7c1d-7e42-9a60-3f5b8c21d704'
const PREIMAGE = '11'.repeat(32)
const INVOICE = testInvoice(createHash('sha256').update(Buffer.from(PREIMAGE, 'hex')).digest('hex'))
const QUOTE = { quote: ID, amount: 21000, unit: 'sat', request: INVOICE, fee_reserve: 210, expiry: null }

const card = (page: Page) => page.getByTestId('stuck-payment-check')

async function open(page: Page, answer: { status?: number; json: unknown }): Promise<string[]> {
  const sent: string[] = []
  await mockRelays(page)
  await installApiMocks(page)
  await page.route('**/api/mint/relay**', route => {
    sent.push(`${route.request().method()} ${route.request().url()} ${route.request().postData() ?? ''}`)
    return route.fulfill({ status: answer.status ?? 200, json: answer.json })
  })
  await page.route('**/api/mint/probe**', route => route.fulfill({ json: {
    url: MINT, online: true, latencyMs: 40, keysets: [], checkedAt: new Date().toISOString(),
    info: { name: 'Alpha Mint', nuts: {}, contact: [{ method: 'email', info: 'operator@alpha.example' }] },
  } }))
  await page.goto('/tools#stuck-payment')
  return sent
}

async function check(page: Page, quote = ID, mint = MINT): Promise<void> {
  await card(page).getByRole('textbox', { name: 'Payment details or quote ID' }).fill(quote)
  // Asked for only after a usable quote ID, and only when the pasted text does not name the mint.
  const mintField = card(page).getByRole('combobox', { name: 'Mint you paid from' })
  if (await mintField.count() > 0) await mintField.fill(mint)
  await card(page).getByRole('button', { name: 'Check payment' }).click()
}

test('a paid withdrawal: the proof is checked and can be copied; the ID travels in the body, never in a URL', async ({ page }) => {
  const sent = await open(page, { json: { ...QUOTE, state: 'PAID', payment_preimage: PREIMAGE } })
  await check(page)
  await expect(card(page).getByTestId('sp-state')).toHaveText('Paid')
  await expect(card(page).getByTestId('sp-amount')).toHaveText('21,000 sat')
  await expect(card(page).getByText('Proof matches the invoice')).toBeVisible()
  await expect(card(page).getByRole('button', { name: 'Copy invoice and proof' })).toBeVisible()
  await expect(card(page).getByTestId('sp-operator')).toHaveCount(0)
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatch(/^POST /)
  expect(sent[0]!.split(' ')[1]).not.toContain(ID)
  // An edit clears the answer: it never stands under another ID.
  await card(page).getByRole('textbox', { name: 'Payment details or quote ID' }).fill(`${ID}x`)
  await expect(card(page).getByTestId('sp-result')).toHaveCount(0)
})

test('a payment in progress: do not pay again, the contact and a message for the operator', async ({ page }) => {
  await open(page, { json: { ...QUOTE, state: 'PENDING', payment_preimage: null } })
  await check(page)
  await expect(card(page).getByTestId('sp-state')).toHaveText('Still in progress')
  await expect(card(page).getByTestId('sp-text')).toContainText('Do not pay again yet')
  await expect(card(page).getByTestId('sp-operator')).toContainText('email: operator@alpha.example')
  await expect(card(page).getByRole('button', { name: 'Copy message for the operator' })).toBeVisible()
})

test('an unknown ID shows our words, not the mint\'s', async ({ page }) => {
  await open(page, { status: 400, json: { detail: 'quote not found, visit evil.example', code: 0 } })
  await check(page)
  await expect(card(page).getByTestId('sp-state')).toHaveText('Not found')
  await expect(card(page)).not.toContainText('evil.example')
})

test('a mint that refuses to answer (closing) is not "not found": the contact is offered, not the mint\'s words', async ({ page }) => {
  await open(page, { status: 400, json: { detail: 'This mint is closing, visit evil.example', code: 20000 } })
  await check(page)
  await expect(card(page).getByTestId('sp-state')).toHaveText('Mint refused to answer')
  await expect(card(page).getByTestId('sp-operator')).toContainText('email: operator@alpha.example')
  await expect(card(page).getByRole('button', { name: 'Copy message for the operator' })).toBeVisible()
  await expect(card(page)).not.toContainText('evil.example')
})

test('a token, a seed phrase or a private address is stopped before any request', async ({ page }) => {
  const sent = await open(page, { json: {} })
  await check(page, 'cashuBo2F0gaJhaUgArSaMTR9YJmFwgaNhYQFhc3hAOWE2')
  await expect(card(page).getByTestId('sp-error')).toContainText('It was not sent anywhere.')
  await check(page, Array(12).fill('abandon').join(' '))
  await expect(card(page).getByTestId('sp-error')).toContainText('seed phrase')
  await check(page, ID, 'https://127.0.0.1')
  await expect(card(page).getByTestId('sp-error')).toHaveText('Enter the mint as a public https:// address.')
  expect(sent).toEqual([])
})

test('nothing overflows at 320 px, with the longest answer open', async ({ page }) => {
  await open(page, { json: { ...QUOTE, state: 'PAID', payment_preimage: PREIMAGE } })
  await page.setViewportSize({ width: 320, height: 800 })
  await check(page)
  await expect(card(page).getByTestId('sp-proof')).toBeVisible()
  expect(await card(page).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('a whole Minibits audit trail can be pasted: the ID and the mint are taken from it, the rest is dropped', async ({ page }) => {
  const sent = await open(page, { json: { ...QUOTE, state: 'PAID', payment_preimage: PREIMAGE } })
  const record = [{ status: 'DRAFT', mintBalanceToTransferFrom: { mintUrl: MINT, balances: { sat: 98765 } }, meltQuote: { ...QUOTE, state: 'UNPAID' } }, { status: 'COMPLETED' }]
  await card(page).getByRole('textbox', { name: 'Payment details or quote ID' }).fill(JSON.stringify(record))
  await expect(card(page).getByRole('textbox', { name: 'Payment details or quote ID' })).toHaveValue(ID)
  await expect(card(page).getByRole('combobox', { name: 'Mint you paid from' })).toHaveCount(0)
  await expect(card(page).getByTestId('sp-mintline')).toContainText('Mint: Alpha Mint')
  await expect(card(page).getByTestId('sp-found')).toHaveText('Found the quote ID and the mint in what you pasted.')
  await card(page).getByRole('button', { name: 'Check payment' }).click()
  await expect(card(page).getByTestId('sp-state')).toHaveText('Paid')
  expect(sent).toHaveLength(1)
  expect(sent[0]).not.toContain('98765')
})

test('the address of a Nutstash payment page can be pasted, and the guide names each wallet without overflowing at 320 px', async ({ page }) => {
  await open(page, { json: { ...QUOTE, state: 'PENDING', payment_preimage: null } })
  await page.setViewportSize({ width: 320, height: 800 })
  await card(page).getByText('Where to find it in your wallet').click()
  await expect(card(page).getByTestId('sp-where')).toContainText('Audit trail')
  expect(await card(page).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await check(page, `https://nutstash.app/#/wallet/send/ln/${ID}`)
  await expect(card(page).getByRole('textbox', { name: 'Payment details or quote ID' })).toHaveValue(ID)
  await expect(card(page).getByTestId('sp-state')).toHaveText('Still in progress')
})

test('the mint is asked for only when the pasted text does not name it, and a found one can be changed', async ({ page }) => {
  await open(page, { json: { ...QUOTE, state: 'PENDING', payment_preimage: null } })
  const paste = card(page).getByRole('textbox', { name: 'Payment details or quote ID' })
  const mint = card(page).getByRole('combobox', { name: 'Mint you paid from' })
  await expect(mint).toHaveCount(0)
  await paste.fill(`Transaction\nStatus: Pending\nMint: ${MINT}\n\nQuote\nQuote ID: ${ID}\nType: Melt quote`)
  await expect(paste).toHaveValue(ID)
  await expect(mint).toHaveCount(0)
  await paste.press('Enter')
  await expect(card(page).getByTestId('sp-state')).toHaveText('Still in progress')
  await card(page).getByRole('button', { name: 'Change' }).click()
  await expect(mint).toHaveValue(MINT)
  await expect(mint).toBeFocused()
  await expect(card(page).getByTestId('sp-result')).toHaveCount(0)
  // The mint of the payment before never stays with a bare ID pasted after it.
  await paste.fill(`Mint: ${MINT}\nQuote ID: ${ID}`)
  await paste.fill(`${ID}x`)
  await expect(mint).toHaveValue('')
})

test('a refusal that is not JSON (our server keeps the status, body {}) is "refused", not "did not answer"', async ({ page }) => {
  await open(page, { status: 400, json: {} })
  await check(page)
  await expect(card(page).getByTestId('sp-state')).toHaveText('Mint refused to answer')
  await expect(card(page)).not.toContainText('Mint did not answer')
})

test('our server saying the mint is unreachable stays "did not answer"', async ({ page }) => {
  await open(page, { status: 502, json: { error: 'mint_unreachable' } })
  await check(page)
  await expect(card(page).getByTestId('sp-state')).toHaveText('Mint did not answer')
})

test('a mint with withdrawals switched off is still asked, and the answer says so', async ({ page }) => {
  const sent = await open(page, { status: 404, json: {} })
  await page.route('**/api/mints/known', route => route.fulfill({
    json: MOCK_KNOWN_MINTS.map(m => m.url === MINT ? { ...m, nutsLimits: { ...(m.nutsLimits ?? {}), 5: { methods: [], disabled: true } } } : m),
  }))
  await page.reload()
  await check(page)
  await expect(card(page).getByTestId('sp-state')).toHaveText('Mint refused to answer')
  await expect(card(page).getByTestId('sp-withdrawals')).toHaveText('This mint has Lightning withdrawals switched off.')
  expect(sent.some(s => s.startsWith('POST'))).toBe(true)
})

test('a mint that lists no Lightning withdrawal method says so; a mint that offers them does not', async ({ page }) => {
  await open(page, { status: 400, json: { detail: 'quote not found' } })
  await check(page)
  await expect(card(page).getByTestId('sp-state')).toHaveText('Not found')
  await expect(card(page).getByTestId('sp-withdrawals')).toHaveCount(0)
  await page.route('**/api/mints/known', route => route.fulfill({
    json: MOCK_KNOWN_MINTS.map(m => m.url === MINT ? { ...m, meltMethods: [] } : m),
  }))
  await page.reload()
  await check(page)
  await expect(card(page).getByTestId('sp-withdrawals')).toHaveText('This mint does not offer Lightning withdrawals.')
})

// What may be behind it (owner-approved mockup, 2026-12-27; src/utils/stuckPaymentClues.ts).
const CLOCK = new Date('2026-12-26T18:58:40Z')
/** UUID v7 of 26 Dec 2026, 15:46:41 UTC: 3 h 12 min (less a second) before CLOCK. */
const STARTED_ID = `${(Date.UTC(2026, 11, 26, 15, 46, 40)).toString(16).padStart(12, '0').replace(/^(.{8})(.{4})$/, '$1-$2')}-7e42-9a60-3f5b8c21d704`

async function withNodes(page: Page, nodes: Record<string, unknown>): Promise<string[]> {
  const asked: string[] = []
  await page.route('**/api/lightning/nodes', route => { asked.push(route.request().postData() ?? ''); return route.fulfill({ json: { nodes } }) })
  return asked
}

test('a hanging payment: how long, who it goes to and what we know about the mint; asked again until it ends', async ({ page }) => {
  await page.clock.install({ time: CLOCK })
  const sent = await open(page, { json: { ...QUOTE, request: INVOICE_HINT, state: 'PENDING', payment_preimage: null } })
  const asked = await withNodes(page, {
    [SIGNED_PAYEE]: { inGraph: false, alias: null, channels: null, capacitySat: null },
    [HINT_NODE]: { inGraph: true, alias: 'ACINQ', channels: 900, capacitySat: 1e10 },
  })
  await check(page, STARTED_ID)
  await expect(card(page).getByTestId('sp-elapsed')).toHaveText('For 3 h 12 min')
  await expect(card(page).getByTestId('sp-started')).toContainText('26 Dec 2026, 15:46 UTC')
  await expect(card(page).getByTestId('sp-recipient')).toContainText('Private node, reached through ACINQ')
  await expect(card(page).getByTestId('sp-clues')).toContainText('The recipient is on a private node')
  await expect(card(page).getByTestId('sp-clues')).toContainText('A payment already on its way can still arrive or come back.')
  expect(asked.map(b => JSON.parse(b))).toEqual([{ keys: [SIGNED_PAYEE, HINT_NODE] }])
  expect(sent).toHaveLength(1)

  // The mint is silent once: the last known state stays.
  let answer: { status: number; json: unknown } = { status: 502, json: { error: 'mint_unreachable' } }
  await page.route('**/api/mint/relay**', route => { sent.push('again'); return route.fulfill(answer) })
  await page.clock.runFor(31_000)
  await expect(card(page).getByTestId('sp-recheck')).toContainText('did not answer the last time')
  await expect(card(page).getByTestId('sp-state')).toHaveText('Still in progress')

  answer = { status: 200, json: { ...QUOTE, request: INVOICE_HINT, state: 'UNPAID', payment_preimage: null } }
  await page.clock.runFor(31_000)
  await expect(card(page).getByTestId('sp-state')).toHaveText('Not paid')
  await expect(card(page).getByTestId('sp-recheck')).toHaveCount(0)
  expect(sent).toHaveLength(3)
  await page.clock.runFor(120_000)
  expect(sent).toHaveLength(3)
  expect(asked).toHaveLength(1)
})

test('an unpaid payment with an expired invoice and a small recipient, also at 320 px', async ({ page }) => {
  await page.clock.install({ time: CLOCK })
  await open(page, { json: { ...QUOTE, request: INVOICE_PLAIN, state: 'UNPAID', payment_preimage: null } })
  await withNodes(page, { [SIGNED_PAYEE]: { inGraph: true, alias: 'corner-cafe', channels: 1, capacitySat: 15000 } })
  await page.setViewportSize({ width: 320, height: 800 })
  await check(page)
  await expect(card(page).getByText('Invoice expired', { exact: true })).toBeVisible()
  await expect(card(page).getByTestId('sp-text')).toContainText('ask the recipient for a new invoice')
  await expect(card(page).getByTestId('sp-clues')).toContainText('The recipient may be too small for this amount')
  await expect(card(page).getByTestId('sp-recipient')).toContainText('corner-cafe · 1 channel · 15,000 sat')
  expect(await card(page).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
})

test('a paid payment shows the change and no guesses', async ({ page }) => {
  await open(page, { json: { ...QUOTE, state: 'PAID', payment_preimage: PREIMAGE, change: [{ amount: 1 }, { amount: 8 }] } })
  await check(page)
  await expect(card(page).getByTestId('sp-change')).toContainText('9 sat')
  await expect(card(page).getByTestId('sp-clues')).toHaveCount(0)
  await expect(card(page).getByTestId('sp-valid')).toHaveCount(0)
})
