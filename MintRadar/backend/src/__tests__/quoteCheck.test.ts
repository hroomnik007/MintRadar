import { describe, it, expect, vi } from 'vitest'
import { bech32 } from '@scure/base'

vi.mock('pg', () => ({ Pool: class { on = () => this; query = async () => ({ rows: [], rowCount: 0 }) } }))

import { bolt11AmountMsat, bolt11Nodes, BOLT11_MAX_LENGTH } from '../bolt11.js'
import { quotePlanOf, checkMintQuotes, runQuoteTick, quoteSlotOf, QUOTE_MAX_AMOUNT_SAT, QUOTE_VANTAGE_SKIP_MS, type QuoteDeps, type QuoteOutcome } from '../quoteCheck.js'
import { computeConcentration, LN_NODE_MAX_AGE_MS, type ConcentrationRow } from '../concentration.js'

// BOLT 11 test vectors (the specification's own examples): no `n` field, so the payee comes from the signature.
const SPEC_PAYEE = '03e7156ae33b0a208d0744199163177e909e80176e55d97a2f221ede0f934dd9ad'
const INV_PLAIN = 'lnbc1pvjluezsp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygspp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdpl2pkx2ctnv5sxxmmwwd5kgetjypeh2ursdae8g6twvus8g6rfwvs8qun0dfjkxaq9qrsgq357wnc5r2ueh7ck6q93dj32dlqnls087fxdwk8qakdyafkq3yap9us6v52vjjsrvywa6rt52cm9r9zqt8r2t7mlcwspyetp5h2tztugp9lfyql'
const INV_HINTS = 'lnbc20m1pvjluezsp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygspp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqhp58yjmdan79s6qqdhdzgynm4zwqd5d7xmw5fk98klysy043l2ahrqsfpp3qjmp7lwpagxun9pygexvgpjdc4jdj85fr9yq20q82gphp2nflc7jtzrcazrra7wwgzxqc8u7754cdlpfrmccae92qgzqvzq2ps8pqqqqqqpqqqqq9qqqvpeuqafqxu92d8lr6fvg0r5gv0heeeqgcrqlnm6jhphu9y00rrhy4grqszsvpcgpy9qqqqqqgqqqqq7qqzq9qrsgqdfjcdk6w3ak5pca9hwfwfh63zrrz06wwfya0ydlzpgzxkn5xagsqz7x9j4jwe7yj7vaf2k9lqsdk45kts2fd0fkr28am0u4w95tt2nsq76cqw0'
const HINT_NODE = '029e03a901b85534ff1e92c43c74431f7ce72046060fcf7a95c37e148f78c77255'
const INV_TESTNET = 'lntb20m1pvjluezsp5zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zygshp58yjmdan79s6qqdhdzgynm4zwqd5d7xmw5fk98klysy043l2ahrqspp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqfpp3x9et2e20v6pu37c5d9vax37wxq72un989qrsgqdj545axuxtnfemtpwkc45hx9d2ft7x04mt8q7y6t0k2dge9e7h8kpy9p34ytyslj3yu569aalz2xdk8xkd7ltxqld94u8h2esmsmacgpghe9k8'

describe('bolt11Nodes', () => {
  it('recovers the payee from the signature', () => {
    expect(bolt11Nodes(INV_PLAIN)).toEqual({ payee: SPEC_PAYEE, hintNodes: [] })
  })
  it('reads the first hop of the route hints', () => {
    expect(bolt11Nodes(INV_HINTS)).toEqual({ payee: SPEC_PAYEE, hintNodes: [HINT_NODE] })
  })
  it('accepts upper case', () => {
    expect(bolt11Nodes(INV_PLAIN.toUpperCase())?.payee).toBe(SPEC_PAYEE)
  })
  it('rejects test networks, garbage and oversize input without throwing', () => {
    expect(bolt11Nodes(INV_TESTNET)).toBeNull()
    expect(bolt11Nodes(INV_PLAIN.slice(0, -1) + 'q')).toBeNull() // checksum
    expect(bolt11Nodes('lnbc1')).toBeNull()
    expect(bolt11Nodes(null)).toBeNull()
    expect(bolt11Nodes(42)).toBeNull()
    expect(bolt11Nodes('x'.repeat(BOLT11_MAX_LENGTH + 1))).toBeNull()
  })
})

const nuts = (n4: unknown, n5?: unknown) => ({ '4': n4, ...(n5 === undefined ? {} : { '5': n5 }) })
const bolt = (extra: Record<string, unknown> = {}) => ({ methods: [{ method: 'bolt11', unit: 'sat', ...extra }], disabled: false })

describe('quotePlanOf', () => {
  it('asks a deposit quote at max(1, min_amount) and a withdrawal quote when offered', () => {
    expect(quotePlanOf(nuts(bolt(), bolt()))).toEqual({ mintAmount: 1, melt: true })
    expect(quotePlanOf(nuts(bolt({ min_amount: 10 }), bolt()))).toEqual({ mintAmount: 10, melt: true })
    expect(quotePlanOf(nuts(bolt({ min_amount: 0 })))).toEqual({ mintAmount: 1, melt: false })
  })
  it('asks nothing when deposits are off, missing or too large', () => {
    expect(quotePlanOf(null)).toEqual({ mintAmount: null, melt: false })
    expect(quotePlanOf(nuts({ methods: [], disabled: true }))).toEqual({ mintAmount: null, melt: false })
    expect(quotePlanOf(nuts({ ...bolt(), disabled: true }, bolt()))).toEqual({ mintAmount: null, melt: false })
    expect(quotePlanOf(nuts({ methods: [{ method: 'bolt11', unit: 'usd' }] }))).toEqual({ mintAmount: null, melt: false })
    expect(quotePlanOf(nuts(bolt({ min_amount: QUOTE_MAX_AMOUNT_SAT + 1 })))).toEqual({ mintAmount: null, melt: false })
    expect(quotePlanOf(nuts(bolt({ min_amount: 5, max_amount: 4 })))).toEqual({ mintAmount: null, melt: false })
    // behind NUT-21/22 authentication: not asked (a refusal would be our missing token)
    expect(quotePlanOf({ ...nuts(bolt(), bolt()), '22': { bat_max_mint: 50, protected_endpoints: [] } })).toEqual({ mintAmount: null, melt: false })
    expect(quotePlanOf({ ...nuts(bolt(), bolt()), '21': { openid_discovery: 'x', protected_endpoints: [] } })).toEqual({ mintAmount: null, melt: false })
    expect(quotePlanOf({ ...nuts(bolt(), bolt()), '22': { supported: false } })).toEqual({ mintAmount: 1, melt: true })
  })
  it('skips the withdrawal quote outside its limits or when switched off', () => {
    expect(quotePlanOf(nuts(bolt(), bolt({ min_amount: 2 })))).toEqual({ mintAmount: 1, melt: false })
    expect(quotePlanOf(nuts(bolt({ min_amount: 10 }), bolt({ max_amount: 5 })))).toEqual({ mintAmount: 10, melt: false })
    expect(quotePlanOf(nuts(bolt(), { ...bolt(), disabled: true }))).toEqual({ mintAmount: 1, melt: false })
  })
})

const URL_ = 'https://mint.example.com'
function fake(routes: Record<string, QuoteOutcome>) {
  const posted: Array<{ url: string; body: unknown }> = []
  const checks: unknown[] = []
  const nodes: unknown[] = []
  const deps: QuoteDeps = {
    postJson: async (url, body) => { posted.push({ url, body: JSON.parse(body) }); return routes[url] ?? { ok: false, reason: 'network' } },
    storeChecks: async (url, rows) => { checks.push({ url, rows }) },
    storeNodes: async (url, n) => { nodes.push({ url, n }) },
  }
  return { deps, posted, checks, nodes }
}

describe('bolt11AmountMsat', () => {
  const inv = (prefix: string) => bech32.encode(prefix, new Array(120).fill(0), false)
  it.each([
    ['lnbc10n', 1000n], ['lnbc1u', 100_000n], ['lnbc20m', 2_000_000_000n], ['lnbc2', 200_000_000_000n],
    ['lnbc10p', 1n], ['lnbc9678785340p', 967_878_534n], ['lntb10n', 1000n], ['lntbs10n', 1000n], ['lnbcrt10n', 1000n],
    ['lnbc5p', null], ['lnbc', null], ['lnbc01n', null], ['lnxx10n', null], ['bc10n', null],
  ])('%s', (prefix, msat) => { expect(bolt11AmountMsat(inv(prefix))).toBe(msat) })
  it('reads the specification invoices, upper case too, and never throws', () => {
    expect(bolt11AmountMsat(INV_HINTS.toUpperCase())).toBe(2_000_000_000n)
    expect(bolt11AmountMsat(INV_TESTNET)).toBe(2_000_000_000n)
    for (const v of [null, 42, '', 'lnbc1', INV_PLAIN, 'x'.repeat(BOLT11_MAX_LENGTH + 1)]) expect(bolt11AmountMsat(v)).toBeNull()
  })
})

/** The amount of INV_HINTS and INV_TESTNET (20m BTC) in sat. */
const AMOUNT = 2_000_000

describe('checkMintQuotes', () => {
  it('asks both quotes for the same invoice and stores the node', async () => {
    const f = fake({
      [`${URL_}/v1/mint/quote/bolt11`]: { ok: true, body: { quote: 'q1', request: INV_HINTS } },
      [`${URL_}/v1/melt/quote/bolt11`]: { ok: true, body: { quote: 'm1', amount: 1, fee_reserve: 0 } },
    })
    const r = await checkMintQuotes(URL_, { mintAmount: AMOUNT, melt: true }, f.deps)
    expect(r).toEqual({ mintOk: true, meltOk: true, nodes: { payee: SPEC_PAYEE, hintNodes: [HINT_NODE] } })
    expect(f.posted).toEqual([
      { url: `${URL_}/v1/mint/quote/bolt11`, body: { amount: AMOUNT, unit: 'sat' } },
      { url: `${URL_}/v1/melt/quote/bolt11`, body: { request: INV_HINTS, unit: 'sat' } },
    ])
    expect(f.checks).toEqual([{ url: URL_, rows: [{ kind: 'mint', ok: true, reason: null }, { kind: 'melt', ok: true, reason: null }] }])
    expect(f.nodes).toHaveLength(1)
  })
  it('records a failed deposit quote and asks no withdrawal quote', async () => {
    const f = fake({ [`${URL_}/v1/mint/quote/bolt11`]: { ok: false, reason: 'http-500' } })
    const r = await checkMintQuotes(URL_, { mintAmount: AMOUNT, melt: true }, f.deps)
    expect(r).toEqual({ mintOk: false, meltOk: null, nodes: null })
    expect(f.posted).toHaveLength(1)
    expect(f.checks).toEqual([{ url: URL_, rows: [{ kind: 'mint', ok: false, reason: 'http-500' }] }])
    expect(f.nodes).toEqual([])
  })
  it('a response without an invoice is a failure; an undecodable invoice keeps the stored node', async () => {
    const f = fake({ [`${URL_}/v1/mint/quote/bolt11`]: { ok: true, body: { quote: 'q1' } } })
    expect((await checkMintQuotes(URL_, { mintAmount: AMOUNT, melt: false }, f.deps)).mintOk).toBe(false)
    const g = fake({ [`${URL_}/v1/mint/quote/bolt11`]: { ok: true, body: { quote: 'q1', request: INV_TESTNET } } })
    expect(await checkMintQuotes(URL_, { mintAmount: AMOUNT, melt: false }, g.deps)).toEqual({ mintOk: true, meltOk: null, nodes: null })
    expect(g.nodes).toEqual([])
  })
  it('a refused withdrawal quote is recorded with its reason', async () => {
    const f = fake({
      [`${URL_}/v1/mint/quote/bolt11`]: { ok: true, body: { quote: 'q1', request: INV_HINTS } },
      [`${URL_}/v1/melt/quote/bolt11`]: { ok: false, reason: 'http-400' },
    })
    expect((await checkMintQuotes(URL_, { mintAmount: AMOUNT, melt: true }, f.deps)).meltOk).toBe(false)
    expect(f.checks).toEqual([{ url: URL_, rows: [{ kind: 'mint', ok: true, reason: null }, { kind: 'melt', ok: false, reason: 'http-400' }] }])
  })
  it.each([
    ['not an invoice', 'pay me'],
    ['a broken checksum', INV_HINTS.slice(0, -1) + 'q'],
    ['no amount', INV_PLAIN],
    ['no signature part', bech32.encode('lnbc20m', new Array(20).fill(0), false)],
  ])('%s is a failed deposit quote: no withdrawal quote, the stored node stays', async (_name, request) => {
    const f = fake({ [`${URL_}/v1/mint/quote/bolt11`]: { ok: true, body: { quote: 'q1', request } } })
    expect(await checkMintQuotes(URL_, { mintAmount: AMOUNT, melt: true }, f.deps)).toEqual({ mintOk: false, meltOk: null, nodes: null })
    expect(f.checks).toEqual([{ url: URL_, rows: [{ kind: 'mint', ok: false, reason: 'bad-invoice' }] }])
    expect(f.posted).toHaveLength(1)
    expect(f.nodes).toEqual([])
  })
  it('an invoice for another amount is a failed deposit quote', async () => {
    const f = fake({ [`${URL_}/v1/mint/quote/bolt11`]: { ok: true, body: { quote: 'q1', request: INV_HINTS } } })
    expect((await checkMintQuotes(URL_, { mintAmount: 1, melt: true }, f.deps)).mintOk).toBe(false)
    expect(f.checks).toEqual([{ url: URL_, rows: [{ kind: 'mint', ok: false, reason: 'bad-invoice' }] }])
  })
  it('asks nothing without a plan', async () => {
    const f = fake({})
    expect(await checkMintQuotes(URL_, { mintAmount: null, melt: false }, f.deps)).toEqual({ mintOk: null, meltOk: null, nodes: null })
    expect(f.posted).toEqual([])
  })
})

describe('runQuoteTick', () => {
  const at = (hour: number) => () => new Date(Date.UTC(2026, 11, 14, hour, 17))
  const urls = Array.from({ length: 60 }, (_, i) => `https://m${i}.example.com`)
  it('visits only the online mints of the UTC hour slot, one at a time', async () => {
    const slot = quoteSlotOf(urls[0]!)
    const f = fake({})
    const s = await runQuoteTick({
      deps: f.deps, now: at(slot), random: () => 0, sleep: async () => undefined, prune: async () => undefined, log: () => undefined,
      listTargets: async () => urls.map(url => ({ url, nuts: nuts(bolt()) })),
    })
    const expected = urls.filter(u => quoteSlotOf(u) === slot)
    expect(s.mints).toBe(expected.length)
    expect(f.posted.map(p => p.url)).toEqual(expected.map(u => `${u}/v1/mint/quote/bolt11`))
    expect(s.mintFailed).toBe(expected.length)
  })
  it('skips right after a vantage outage', async () => {
    const f = fake({})
    const now = at(3)
    const s = await runQuoteTick({
      deps: f.deps, now, sleep: async () => undefined, prune: async () => undefined, log: () => undefined,
      listTargets: async () => urls.map(url => ({ url, nuts: nuts(bolt()) })),
      lastVantageOutageAt: () => new Date(now().getTime() - QUOTE_VANTAGE_SKIP_MS + 1000).toISOString(),
    })
    expect(s.skipped).toBe('vantage-outage')
    expect(f.posted).toEqual([])
  })
})

describe('computeConcentration', () => {
  const NOW = Date.UTC(2026, 11, 14)
  const row = (i: number, extra: Partial<ConcentrationRow> = {}): ConcentrationRow => ({
    url: `https://m${i}.example.com`, name: `Mint ${i}`, online: true, isTest: false,
    netAsn: null, netOrg: null, netCountry: null, lnPayee: null, lnHintNodes: null, lnCheckedAt: new Date(NOW - 3600_000), ...extra,
  })
  const K = (c: string) => '02' + c.repeat(64)
  it('counts hosting networks of online non-test mints, top 5 and the rest', () => {
    const rows = [
      ...[1, 2, 3].map(i => row(i, { netAsn: 13335, netOrg: 'Cloudflare, Inc.', netCountry: 'US' })),
      ...[4, 5].map(i => row(i, { netAsn: 24940, netOrg: 'Hetzner Online GmbH', netCountry: 'DE' })),
      ...[6, 7, 8, 9, 10].map(i => row(i, { netAsn: 1000 + i })),
      row(11, { netAsn: 13335, online: false }),
      row(12, { netAsn: 13335, isTest: true }),
      row(13),
    ]
    const c = computeConcentration(rows, NOW)
    expect(c.hostedMints).toBe(10)
    expect(c.topHosts[0]).toEqual({
      asn: 13335, org: 'Cloudflare, Inc.', country: 'US', mints: 3, percent: 30,
      mintList: [1, 2, 3].map(i => ({ url: `https://m${i}.example.com`, name: `Mint ${i}` })),
    })
    expect(c.liveMints).toBe(11)
    expect(c.topHosts[1]).toMatchObject({ asn: 24940, mints: 2, percent: 20 })
    expect(c.topHosts).toHaveLength(5)
    expect(c.otherHosts).toMatchObject({ mints: 2, networks: 2 })
    expect(c.otherHosts.hosts.map(h => h.mintList[0]?.name).sort()).toEqual(['Mint 10', 'Mint 9'])
  })
  it('groups mints by the route-hint node, else the payee; only fresh nodes; only groups of two or more', () => {
    const rows = [
      row(1, { lnPayee: K('a'), lnHintNodes: [K('l')] }),
      row(2, { lnPayee: K('b'), lnHintNodes: [K('l'), K('m')] }),
      row(3, { lnPayee: K('c'), lnHintNodes: [] }),
      row(4, { lnPayee: K('c'), lnHintNodes: null }),
      row(5, { lnPayee: K('d') }),
      row(6, { lnPayee: K('c'), lnCheckedAt: new Date(NOW - LN_NODE_MAX_AGE_MS - 1) }),
      row(7, { lnPayee: K('c'), online: false }),
      row(8, { lnPayee: K('l') }), // the provider node itself as payee: same node, same group
    ]
    const c = computeConcentration(rows, NOW)
    expect(c.lnCheckedMints).toBe(6)
    expect(c.sharedNodes).toEqual([
      { node: K('l'), via: 'hint', mints: [{ url: 'https://m1.example.com', name: 'Mint 1' }, { url: 'https://m2.example.com', name: 'Mint 2' }, { url: 'https://m8.example.com', name: 'Mint 8' }], info: null },
      { node: K('c'), via: 'payee', mints: [{ url: 'https://m3.example.com', name: 'Mint 3' }, { url: 'https://m4.example.com', name: 'Mint 4' }], info: null },
    ])
    expect(c.mintsOnSharedNodes).toBe(5)
    expect(c.sharedNodeCount).toBe(2)
    // Stats C (2026-12-20): every node, the single ones too, most mints first.
    expect(c.nodes.map(n => [n.node, n.mints.length])).toEqual([[K('l'), 3], [K('c'), 2], [K('d'), 1]])
  })
  it('lists every node with single ones ordered by capacity, and every Lightning node host beyond the top rows', () => {
    const info = (capacitySat: number, asNumber: number) => ({ inGraph: true, alias: null, capacitySat, channels: 1, asNumber, asOrg: `AS ${asNumber}`, country: 'DE' })
    const rows = Array.from({ length: 9 }, (_, i) => row(i + 1, { lnPayee: K(String.fromCharCode(97 + i)), lnNode: info((i + 1) * 1000, 100 + i) }))
    const c = computeConcentration(rows, NOW)
    expect(c.sharedNodes).toEqual([])
    expect(c.nodes).toHaveLength(9)
    expect(c.nodes[0]!.info!.capacitySat).toBe(9000)
    expect(c.lnHosts.top).toHaveLength(6)
    expect(c.lnHosts.other).toMatchObject({ mints: 3, networks: 3 })
    expect(c.lnHosts.other.hosts).toHaveLength(3)
    expect(c.lnHosts.other.hosts[0]!.mintList).toHaveLength(1)
  })
})
