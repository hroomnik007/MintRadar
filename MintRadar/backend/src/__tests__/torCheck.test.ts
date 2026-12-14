import { describe, it, expect, vi } from 'vitest'

vi.mock('pg', () => ({ Pool: class { on = () => this; query = async () => ({ rows: [], rowCount: 0 }) } }))

import { onionUrlOf, isMintInfo, torSocksUrl, checkMintOverTor, runTorChecks, torCheckOf, TOR_VANTAGE_SKIP_MS, type TorDeps } from '../torCheck.js'

const ONION = 'a'.repeat(52) + 'bcdd' // 56 base32 characters
const HOST = `${ONION}.onion`

describe('onionUrlOf', () => {
  it('takes the first v3 onion URL, normalised, without a trailing slash', () => {
    expect(onionUrlOf(['https://mint.example.com', `http://${HOST}/`])).toBe(`http://${HOST}`)
    expect(onionUrlOf([`http://${HOST.toUpperCase()}:3338/Bitcoin/`])).toBe(`http://${HOST}:3338/Bitcoin`)
    expect(onionUrlOf([`https://${HOST}/cashu?x=1#y`])).toBe(`https://${HOST}/cashu`)
  })
  it('skips anything that is not a v3 onion over http(s)', () => {
    expect(onionUrlOf(null)).toBeNull()
    expect(onionUrlOf('x')).toBeNull()
    expect(onionUrlOf([`ftp://${HOST}`, 'http://abc.onion', 'http://127.0.0.1', 'http://mint.example.com', `http://u:p@${HOST}`, 42])).toBeNull()
    expect(onionUrlOf([`http://${'1'.repeat(56)}.onion`])).toBeNull() // 1 is not base32
    expect(onionUrlOf([`http://${HOST}.evil.com`])).toBeNull()
  })
})

describe('helpers', () => {
  it('isMintInfo: an object with a nuts object', () => {
    expect(isMintInfo({ nuts: {} })).toBe(true)
    expect(isMintInfo({ nuts: [] })).toBe(false)
    expect(isMintInfo(null)).toBe(false)
  })
  it('torSocksUrl: socks5 only, else off', () => {
    expect(torSocksUrl({ TOR_SOCKS_URL: 'socks5://tor:9050' })).toBe('socks5://tor:9050')
    expect(torSocksUrl({})).toBeNull()
    expect(torSocksUrl({ TOR_SOCKS_URL: 'http://tor:9050' })).toBeNull()
    expect(torSocksUrl({ TOR_SOCKS_URL: 'nonsense' })).toBeNull()
  })
  it('torCheckOf: the summary, or null when missing or malformed', () => {
    expect(torCheckOf({ ok: 29, total: 30 }, { ok: true, latencyMs: 2400, at: '2026-12-14T10:00:00Z' }))
      .toEqual({ ok: 29, total: 30, lastOk: true, lastAt: '2026-12-14T10:00:00.000Z', lastLatencyMs: 2400 })
    expect(torCheckOf({ ok: 0, total: 0 }, null)).toBeNull()
    expect(torCheckOf({ ok: 3, total: 2 }, { ok: true, at: '2026-12-14T10:00:00Z' })).toBeNull()
    expect(torCheckOf({ ok: 1, total: 2 }, { ok: 'yes', at: '2026-12-14T10:00:00Z' })).toBeNull()
    expect(torCheckOf({ ok: 1, total: 2 }, { ok: false, latencyMs: null, at: '2026-12-14T10:00:00Z' })?.lastLatencyMs).toBeNull()
  })
})

function fake(urls: unknown, tor: { ok: boolean; ms: number }) {
  const asked: string[] = []
  const stored: unknown[] = []
  const deps: TorDeps = {
    readUrls: async () => urls,
    fetchOverTor: async u => { asked.push(u); return tor },
    store: async (url, ok, ms) => { stored.push({ url, ok, ms }) },
  }
  return { deps, asked, stored }
}

describe('checkMintOverTor', () => {
  it('asks the onion address from the mint\'s own info and stores the result', async () => {
    const f = fake([`http://${HOST}/Bitcoin`], { ok: true, ms: 2412.6 })
    expect(await checkMintOverTor('https://mint.example.com/Bitcoin', f.deps)).toBe('ok')
    expect(f.asked).toEqual([`http://${HOST}/Bitcoin`])
    expect(f.stored).toEqual([{ url: 'https://mint.example.com/Bitcoin', ok: true, ms: 2413 }])
  })
  it('a failed Tor request is stored without latency', async () => {
    const f = fake([`http://${HOST}`], { ok: false, ms: 60000 })
    expect(await checkMintOverTor('https://m.example', f.deps)).toBe('failed')
    expect(f.stored).toEqual([{ url: 'https://m.example', ok: false, ms: null }])
  })
  it('no onion URL or a failed clearnet read: nothing asked, nothing stored', async () => {
    const a = fake(['https://m.example'], { ok: true, ms: 1 })
    expect(await checkMintOverTor('https://m.example', a.deps)).toBe('no-onion')
    const b = fake(undefined, { ok: true, ms: 1 })
    expect(await checkMintOverTor('https://m.example', b.deps)).toBe('info-failed')
    expect([...a.asked, ...b.asked, ...a.stored, ...b.stored]).toEqual([])
  })
})

describe('runTorChecks', () => {
  const base = { prune: async () => undefined, sleep: async () => undefined, log: () => undefined }
  it('is off without a SOCKS URL', async () => {
    const f = fake([`http://${HOST}`], { ok: true, ms: 1 })
    expect((await runTorChecks({ ...base, socksUrl: null, deps: f.deps, listTargets: async () => ['https://m.example'] })).skipped).toBe('off')
    expect(f.asked).toEqual([])
  })
  it('checks every listed mint; skips after a vantage outage', async () => {
    const f = fake([`http://${HOST}`], { ok: true, ms: 1 })
    const s = await runTorChecks({ ...base, socksUrl: 'socks5://tor:9050', deps: f.deps, listTargets: async () => ['https://a.example', 'https://b.example'] })
    expect(s).toMatchObject({ mints: 2, ok: 2 })
    const now = new Date('2026-12-14T12:00:00Z')
    const g = fake([`http://${HOST}`], { ok: true, ms: 1 })
    const t = await runTorChecks({ ...base, socksUrl: 'socks5://tor:9050', deps: g.deps, now: () => now, listTargets: async () => ['https://a.example'],
      lastVantageOutageAt: () => new Date(now.getTime() - TOR_VANTAGE_SKIP_MS + 1000).toISOString() })
    expect(t.skipped).toBe('vantage-outage')
    expect(g.asked).toEqual([])
  })
})
