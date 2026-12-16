import { describe, it, expect, vi } from 'vitest'
import { cleanAlias, mempoolApiUrl, parseNodeResponse, runLnNodeLookups, LN_ALIAS_MAX_LEN, MEMPOOL_API_DEFAULT } from '../lnNodeInfo.js'

const K = (c: string): string => '02' + c.repeat(64)

describe('mempoolApiUrl', () => {
  it('defaults to mempool.space, takes an https base, turns off on "" / "off" / anything else', () => {
    expect(mempoolApiUrl({})).toBe(MEMPOOL_API_DEFAULT)
    expect(mempoolApiUrl({ MEMPOOL_API_URL: 'https://mempool.example.org/api/' })).toBe('https://mempool.example.org/api')
    expect(mempoolApiUrl({ MEMPOOL_API_URL: '' })).toBeNull()
    expect(mempoolApiUrl({ MEMPOOL_API_URL: 'off' })).toBeNull()
    expect(mempoolApiUrl({ MEMPOOL_API_URL: 'http://mempool.example.org/api' })).toBeNull()
    expect(mempoolApiUrl({ MEMPOOL_API_URL: 'https://u:p@mempool.example.org/api' })).toBeNull()
    expect(mempoolApiUrl({ MEMPOOL_API_URL: 'not a url' })).toBeNull()
  })
})

describe('cleanAlias', () => {
  it('drops control and bidi characters, collapses spaces, caps the length', () => {
    expect(cleanAlias('  mini\u202ebits\u0000 \n cash ')).toBe('minibits cash')
    expect(cleanAlias('\u200b')).toBeNull()
    expect(cleanAlias(42)).toBeNull()
    const long = cleanAlias('x'.repeat(100))!
    expect([...long].length).toBe(LN_ALIAS_MAX_LEN)
    expect(long.endsWith('…')).toBe(true)
  })
})

describe('parseNodeResponse', () => {
  it('reads alias, capacity (string or number) and active channels; a body for another key fails', () => {
    expect(parseNodeResponse(K('a'), { public_key: K('a'), alias: 'minibits.cash', capacity: '297713563', active_channel_count: 28 }))
      .toEqual({ kind: 'found', alias: 'minibits.cash', capacitySat: 297713563, channels: 28, asNumber: null, asOrg: null, country: null })
    expect(parseNodeResponse(K('a'), { public_key: K('a'), alias: '', capacity: -1, active_channel_count: 'x' }))
      .toEqual({ kind: 'found', alias: null, capacitySat: null, channels: null, asNumber: null, asOrg: null, country: null })
    expect(parseNodeResponse(K('a'), { public_key: K('b') })).toEqual({ kind: 'failed' })
  })

  // ST3 (report 1216c, 2026-12-16): the hosting network from the same answer (verified on the ACINQ node: as_number 16509,
  // as_organization "Amazon.com", iso_code "US").
  it('reads the hosting network: AS number, cleaned AS name, country code; none for a Tor-only node', () => {
    expect(parseNodeResponse(K('a'), { public_key: K('a'), alias: 'ACINQ', as_number: 16509, as_organization: 'Amazon.com', iso_code: 'us' }))
      .toMatchObject({ kind: 'found', asNumber: 16509, asOrg: 'Amazon.com', country: 'US' })
    expect(parseNodeResponse(K('a'), { public_key: K('a'), as_number: '24940', as_organization: 'Hetzner\u202eOnline', iso_code: 'DEU' }))
      .toMatchObject({ asNumber: 24940, asOrg: 'HetznerOnline', country: null })
    for (const as of [0, null, undefined, -5, 4294967295, 'AS1', 1.5]) {
      expect(parseNodeResponse(K('a'), { public_key: K('a'), as_number: as, as_organization: 'X', iso_code: 'DE' }))
        .toMatchObject({ asNumber: null, asOrg: null, country: null })
    }
    expect(parseNodeResponse(K('a'), [])).toEqual({ kind: 'failed' })
  })
})

describe('runLnNodeLookups', () => {
  it('asks each due key, stores found / not-in-graph, keeps the old row on a failure', async () => {
    const getJson = vi.fn(async (url: string) => {
      if (url.endsWith(K('a'))) return { status: 200, body: { public_key: K('a'), alias: 'A', capacity: 5, active_channel_count: 2 } }
      if (url.endsWith(K('b'))) return { status: 404, body: null }
      if (url.endsWith(K('c'))) return { status: 503, body: null }
      return null
    })
    const store = vi.fn(async () => undefined)
    const sleep = vi.fn(async () => undefined)
    const stats = await runLnNodeLookups({
      apiUrl: 'https://mempool.example/api',
      deps: { getJson, store, listKeys: async () => [K('a'), K('b'), K('c'), K('d'), 'not-a-key'], prune: async () => undefined },
      sleep,
      log: () => undefined,
    })
    expect(stats).toEqual({ skipped: null, nodes: 4, found: 1, notInGraph: 1, failed: 2 })
    expect(getJson).toHaveBeenCalledWith(`https://mempool.example/api/v1/lightning/nodes/${K('a')}`)
    expect(store.mock.calls).toEqual([
      [K('a'), { kind: 'found', alias: 'A', capacitySat: 5, channels: 2, asNumber: null, asOrg: null, country: null }],
      [K('b'), { kind: 'not-in-graph' }],
    ])
    expect(sleep).toHaveBeenCalledTimes(3)
  })

  it('does nothing when the lookup is off', async () => {
    const listKeys = vi.fn(async () => [K('a')])
    const stats = await runLnNodeLookups({ apiUrl: null, deps: { listKeys } })
    expect(stats.skipped).toBe('off')
    expect(listKeys).not.toHaveBeenCalled()
  })

  it('never throws when the key list fails', async () => {
    const stats = await runLnNodeLookups({ apiUrl: MEMPOOL_API_DEFAULT, deps: { listKeys: async () => { throw new Error('db') }, prune: async () => undefined }, log: () => undefined })
    expect(stats).toEqual({ skipped: null, nodes: 0, found: 0, notInGraph: 0, failed: 0 })
  })
})
