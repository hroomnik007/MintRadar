import { describe, it, expect, vi, beforeEach } from 'vitest'

// TLS certificate end dates (tlsExpiry.ts, 2026-12-10). The handshake itself is not run against the network here:
// the guards that keep it off private addresses and non-https URLs are, and the daily job with a stubbed reader.
vi.mock('../db.js', () => ({ pool: { query: vi.fn() } }))
vi.mock('../nostrService.js', () => ({ notifyTlsExpiry: vi.fn() }))

let query: ReturnType<typeof vi.fn>
let notify: ReturnType<typeof vi.fn>

beforeEach(async () => {
  vi.resetModules()
  query = (await import('../db.js')).pool.query as unknown as ReturnType<typeof vi.fn>
  query.mockReset()
  notify = (await import('../nostrService.js')).notifyTlsExpiry as unknown as ReturnType<typeof vi.fn>
  notify.mockReset()
})

describe('readCertExpiry guards', () => {
  it('reads nothing for http, .onion, a bad URL, a private IP literal or a host resolving to one', async () => {
    const { readCertExpiry } = await import('../tlsExpiry.js')
    for (const url of ['http://mint.example.com', 'https://abc.onion', 'not a url', 'https://127.0.0.1', 'https://10.0.0.5:3338', 'https://[::1]', 'https://localhost']) {
      expect(await readCertExpiry(url, 2000)).toBeNull()
    }
  })
})

describe('isTlsExpirySoon', () => {
  it('true inside 14 days, false after the end and further out', async () => {
    const { isTlsExpirySoon, TLS_WARN_DAYS } = await import('../tlsExpiry.js')
    const now = new Date('2026-12-10T12:00:00Z')
    expect(TLS_WARN_DAYS).toBe(14)
    expect(isTlsExpirySoon(new Date('2026-12-24T11:00:00Z'), now)).toBe(true)
    expect(isTlsExpirySoon(new Date('2026-12-24T13:00:00Z'), now)).toBe(false)
    expect(isTlsExpirySoon(new Date('2026-12-10T11:00:00Z'), now)).toBe(false)
  })
})

describe('refreshTlsExpiry', () => {
  it('checks https mints that answered in 24 h, stores what it read, warns only inside the window, keeps failures as they were', async () => {
    const { refreshTlsExpiry } = await import('../tlsExpiry.js')
    query.mockImplementation((sql: string) => Promise.resolve(sql.startsWith('SELECT')
      ? { rows: [{ url: 'https://far.example' }, { url: 'https://soon.example' }, { url: 'https://broken.example' }] }
      : { rows: [], rowCount: 1 }))
    const far = new Date(Date.now() + 60 * 86_400_000)
    const soon = new Date(Date.now() + 5 * 86_400_000)
    const read = vi.fn((url: string) => Promise.resolve(url.includes('far') ? far : url.includes('soon') ? soon : null))
    expect(await refreshTlsExpiry(read)).toEqual({ checked: 3, read: 2 })
    const [select] = query.mock.calls[0] as [string]
    expect(select).toMatch(/url LIKE 'https:\/\/%'/)
    expect(select).toMatch(/h\.online AND h\.checked_at > now\(\) - INTERVAL '24 hours'/)
    const updates = query.mock.calls.filter(c => String(c[0]).startsWith('UPDATE mints SET tls_expires_at'))
    expect(updates.map(c => c[1])).toEqual(expect.arrayContaining([['https://far.example', far], ['https://soon.example', soon]]))
    expect(updates).toHaveLength(2)
    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenCalledWith('https://soon.example', soon)
  })
})
