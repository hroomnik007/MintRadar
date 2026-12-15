import { describe, it, expect, vi, beforeEach } from 'vitest'

// /v1/info top-level max_array_length (2026-12-13, Mint Detail "Coins per request"): a successful probe stores a whole
// number from 1 to 1,000,000 as max_array_length ($17 of the metadata UPDATE), anything else as NULL (not COALESCE'd).

vi.mock('../db.js', () => ({ pool: { query: vi.fn() } }))
vi.mock('dns/promises', () => ({ lookup: vi.fn() }))
vi.mock('../ssrf.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../ssrf.js')>()
  return { ...actual, safeFetch: vi.fn(), readJsonLimited: (res: { json: () => Promise<unknown> }) => res.json() }
})
vi.mock('../nostrService.js', () => ({
  notifySubscribers: vi.fn().mockResolvedValue(undefined),
  isNotificationServiceEnabled: vi.fn().mockReturnValue(false),
}))

const MINT = 'https://mint.example.com'
let query: ReturnType<typeof vi.fn>
let safeFetch: ReturnType<typeof vi.fn>
let probeMintToDb: typeof import('../prober.js')['probeMintToDb']
let storedMaxArray: unknown

beforeEach(async () => {
  vi.resetModules()
  const db = await import('../db.js')
  query = db.pool.query as unknown as ReturnType<typeof vi.fn>
  query.mockReset()
  const dns = await import('dns/promises')
  ;(dns.lookup as unknown as ReturnType<typeof vi.fn>).mockResolvedValue([{ address: '1.2.3.4', family: 4 }])
  const ssrf = await import('../ssrf.js')
  safeFetch = ssrf.safeFetch as unknown as ReturnType<typeof vi.fn>
  safeFetch.mockReset()
  ;({ probeMintToDb } = await import('../prober.js'))
  storedMaxArray = 'unset'
  query.mockImplementation(async (sql: string, params?: unknown[]) => {
    if (/SELECT online FROM mint_history WHERE url = \$1/.test(sql)) return { rows: [] }
    if (/INSERT INTO mint_history/.test(sql)) return { rows: [{ id: 1 }] }
    if (/UPDATE mints SET\n\s*name/.test(sql)) { expect(sql).toContain('max_array_length = $17'); storedMaxArray = (params as unknown[])[16]; return { rowCount: 1 } }
    if (/FROM mints m\s*\n\s*LEFT JOIN mint_history h/.test(sql)) {
      return { rows: [{ nut_count: 4, version: '1.0.0', contact_count: 0, audit_cz_total: null, audit_cz_blamed: null, audit_cz_fetched_at: null, total: '4', online_count: '4', discovered_at: null }] }
    }
    return { rows: [], rowCount: 1 }
  })
})

function serve(extra: Record<string, unknown>): void {
  safeFetch.mockImplementation(async (u: string) => u.endsWith('/v1/info')
    ? { ok: true, status: 200, json: async () => ({ name: 'M', version: 'Nutshell/1.0.0', nuts: { '4': {}, '5': {} }, ...extra }) }
    : null)
}

describe('maxArrayLengthOf', () => {
  it('keeps whole numbers from 1 to 1,000,000 only', async () => {
    const { maxArrayLengthOf } = await import('../prober.js')
    expect(maxArrayLengthOf(1000)).toBe(1000)
    expect(maxArrayLengthOf(1)).toBe(1)
    expect(maxArrayLengthOf(1_000_000)).toBe(1_000_000)
    for (const bad of [0, -5, 1.5, 1_000_001, '1000', null, undefined, NaN, Infinity, {}]) expect(maxArrayLengthOf(bad)).toBeNull()
  })
})

describe('probe: max_array_length', () => {
  it('stores the declared value', async () => {
    serve({ max_array_length: 1000 })
    await probeMintToDb(MINT)
    expect(storedMaxArray).toBe(1000)
  })
  it('stores NULL when the mint does not declare it or declares something unusable', async () => {
    serve({})
    await probeMintToDb(MINT)
    expect(storedMaxArray).toBeNull()
    serve({ max_array_length: '1000' })
    await probeMintToDb(MINT)
    expect(storedMaxArray).toBeNull()
  })
})
