import { describe, it, expect } from 'vitest'
import { createMintWallet, relayEndpoint, MintRelayUnavailableError } from '../utils/mintRequest'

// Token Inspector via our relay for tracked mints (2026-12-13 review, U5): the mint sees our server, not the visitor.
const O = 'https://mintradar.org'

describe('relayEndpoint', () => {
  it('rewrites a mint endpoint to /api/mint/relay with mint base and path', () => {
    expect(relayEndpoint('https://m.example/v1/keysets', 'https://m.example', O))
      .toBe(`${O}/api/mint/relay?mint=${encodeURIComponent('https://m.example')}&path=${encodeURIComponent('/v1/keysets')}`)
    expect(relayEndpoint('https://m.example/cashu/v1/checkstate', 'https://m.example/cashu/', O))
      .toBe(`${O}/api/mint/relay?mint=${encodeURIComponent('https://m.example/cashu')}&path=${encodeURIComponent('/v1/checkstate')}`)
  })
  it('refuses endpoints outside the mint, with a query or a hash', () => {
    expect(relayEndpoint('https://evil.example/v1/info', 'https://m.example', O)).toBeNull()
    expect(relayEndpoint('https://m.example/other/v1/info', 'https://m.example/cashu', O)).toBeNull()
    expect(relayEndpoint('https://m.example/v1/info?x=1', 'https://m.example', O)).toBeNull()
    expect(relayEndpoint('https://m.example/v1/info#x', 'https://m.example', O)).toBeNull()
    expect(relayEndpoint('not a url', 'https://m.example', O)).toBeNull()
  })
})

describe('createMintWallet viaRelay', () => {
  type Opts = { customRequest?: (a: Record<string, unknown>) => Promise<unknown> }
  function setup(defaultRequest?: unknown) {
    const created: Opts[] = []
    class FakeMint { _request?: unknown; constructor(_u: string, o?: Opts) { created.push(o ?? {}); if (defaultRequest) this._request = defaultRequest } }
    class FakeWallet {}
    return { created, deps: { MintCtor: FakeMint as never, WalletCtor: FakeWallet as never } }
  }

  it('sends every request to the relay, keeping method and body', async () => {
    const seen: Record<string, unknown>[] = []
    const { created, deps } = setup((a: Record<string, unknown>) => { seen.push(a); return Promise.resolve({ ok: 1 }) })
    createMintWallet('https://m.example', 'sat', undefined, deps, true)
    const custom = created.at(-1)!.customRequest!
    await custom({ endpoint: 'https://m.example/v1/checkstate', method: 'POST', requestBody: { Ys: ['02ab'] } })
    expect(String(seen[0]!.endpoint)).toContain('/api/mint/relay?mint=')
    expect(seen[0]!.method).toBe('POST')
    expect(seen[0]!.requestBody).toEqual({ Ys: ['02ab'] })
  })

  it('fails closed instead of contacting the mint directly', async () => {
    expect(() => createMintWallet('https://m.example', 'sat', undefined, setup(undefined).deps, true)).toThrow(MintRelayUnavailableError)
    const { created, deps } = setup(() => Promise.resolve())
    createMintWallet('https://m.example', 'sat', undefined, deps, true)
    await expect(created.at(-1)!.customRequest!({ endpoint: 'https://other.example/v1/info' })).rejects.toThrow(MintRelayUnavailableError)
  })
})
