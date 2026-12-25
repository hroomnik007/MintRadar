import { describe, it, expect } from 'vitest'
import { blamedMintOf, deadReceivers, parseImfSwap, sumImfByMint, type ImfSwap } from '../auditImf.js'

const NOW = Date.parse('2026-12-25T00:00:00Z')
const A = 'https://a.example', B = 'https://b.example', DEAD = 'https://dead.example'
let id = 0
const raw = (over: Record<string, unknown> = {}) => ({
  id: ++id, from_id: 1, to_id: 2, from_url: A, to_url: B, amount: 10, fee: 1, created_at: '2026-12-24T21:20:39Z', time_taken: 1500.5, state: 'OK', error: null, ...over,
})
const failed = (over: Record<string, unknown> = {}) =>
  raw({ state: 'ERROR', stage: 'paying the invoice', category: 'mint', error: 'paying the invoice — wallet error: Payment failed', failed_mint_id: 1, fee: 0, ...over })
const parse = (r: unknown): ImfSwap => { const s = parseImfSwap(r); if (!s) throw new Error('not parsed'); return s }

describe('parseImfSwap', () => {
  it('reads a swap that worked and one that failed', () => {
    expect(parse(raw({ from_url: 'https://A.example/' }))).toMatchObject({ fromUrl: A, toUrl: B, ok: true, amount: 10, fee: 1, durationMs: 1500.5, failedSide: null, stage: null, error: null })
    expect(parse(failed())).toMatchObject({ ok: false, failedSide: 'from', stage: 'paying the invoice' })
    expect(parse(failed({ failed_mint_id: 2 })).failedSide).toBe('to')
    expect(parse(failed({ failed_mint_id: 99 })).failedSide).toBeNull()
  })
  it('a time without a zone is UTC', () => {
    expect(parse(raw({ created_at: '2026-12-24T21:20:39.123456' })).at.toISOString()).toBe('2026-12-24T21:20:39.123Z')
  })
  it('leaves out attempts that never started a payment', () => {
    expect(parseImfSwap(failed({ stage: 'connecting to mint' }))).toBeNull()
    expect(parseImfSwap(failed({ category: 'internal' }))).toBeNull()
  })
  it('refuses unusable rows', () => {
    for (const r of [null, 'x', [], raw({ id: '5' }), raw({ id: -1 }), raw({ from_url: 'http://a.example' }), raw({ to_url: 'https://127.0.0.1' }), raw({ to_url: A }), raw({ created_at: 'soon' }), raw({ state: 'PENDING' })]) {
      expect(parseImfSwap(r)).toBeNull()
    }
    const odd = parse(raw({ amount: 1.5, fee: -2, time_taken: 'x' }))
    expect([odd.amount, odd.fee, odd.durationMs]).toEqual([null, null, null])
    expect(parse(failed({ error: 'x'.repeat(5000) })).error).toHaveLength(300)
  })
})

describe('blame', () => {
  const toDead = (n: number, over: Record<string, unknown> = {}) => Array.from({ length: n }, () => parse(failed({ to_id: 9, to_url: DEAD, ...over })))
  it('a bare "Payment failed" goes to a receiver that accepted none of at least 5 swaps', () => {
    const five = toDead(5)
    expect(deadReceivers(five, NOW)).toEqual(new Set([DEAD]))
    expect(blamedMintOf(five[0]!, deadReceivers(five, NOW))).toBe(DEAD)
    const four = toDead(4)
    expect(blamedMintOf(four[0]!, deadReceivers(four, NOW))).toBe(A)
    const oneOk = [...five, parse(raw({ to_id: 9, to_url: DEAD }))]
    expect(deadReceivers(oneOk, NOW).size).toBe(0)
  })
  it('swaps older than 28 days do not make a receiver dead', () => {
    expect(deadReceivers(toDead(6, { created_at: '2026-11-20T00:00:00Z' }), NOW).size).toBe(0)
  })
  it('any other error stays with the mint IMF names', () => {
    const s = parse(failed({ to_id: 9, to_url: DEAD, error: 'quoting the payment — Payment backend error' }))
    expect(blamedMintOf(s, new Set([DEAD]))).toBe(A)
    expect(blamedMintOf(parse(failed({ failed_mint_id: null })), new Set())).toBeNull()
    expect(blamedMintOf(parse(raw()), new Set([B]))).toBeNull()
  })
})

it('sumImfByMint: both windows, both directions, only the last 28 days', () => {
  const m = sumImfByMint([
    parse(raw()), parse(failed()),
    parse(failed({ failed_mint_id: 2, created_at: '2026-12-10T00:00:00Z' })),
    parse(raw({ created_at: '2026-11-20T00:00:00Z' })),
  ], NOW)
  expect(m.get(A)).toEqual({ total: 2, ok: 1, blamed: 1, failedDeposits: 0, failedWithdrawals: 1, longTotal: 3, longOk: 1, longBlamed: 1, longWithdrawals: 3, longWithdrawalsOk: 1, withdrawals: 2 })
  expect(m.get(B)).toEqual({ total: 2, ok: 1, blamed: 0, failedDeposits: 1, failedWithdrawals: 0, longTotal: 3, longOk: 1, longBlamed: 1, longWithdrawals: 0, longWithdrawalsOk: 0, withdrawals: 0 })
})
