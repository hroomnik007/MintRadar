import { describe, it, expect, vi, beforeEach } from 'vitest'

// Methodology 10 (shared/nutV3Leaves.ts), same harness as prober-nut-support.test.ts. Methodology 4: the NUT component counts a tracked NUT only when the mint lists it and does not mark it
// "supported": false (shared/nutSupport.ts). The probe stores nut_count and the score is computed from the stored count,
// so this test feeds the stored count of the UPDATE back into the score SELECT, as the database does.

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
let storedNutCount: number | null
let activeKeysetIds: string[]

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
  storedNutCount = null
  activeKeysetIds = []
  query.mockImplementation(async (sql: string, params?: unknown[]) => {
    if (/SELECT online FROM mint_history WHERE url = \$1/.test(sql)) return { rows: [] }
    if (/INSERT INTO mint_history/.test(sql)) return { rows: [{ id: 1 }] }
    if (/SELECT k\.keyset_id FROM mint_keysets k JOIN mints m/.test(sql)) return { rows: activeKeysetIds.map(keyset_id => ({ keyset_id })) }
    if (/UPDATE mints SET\n\s*name/.test(sql)) { storedNutCount = (params as unknown[])[3] as number; return { rowCount: 1 } }
    if (/FROM mints m\s*\n\s*LEFT JOIN mint_history h/.test(sql)) {
      return { rows: [{ nut_count: storedNutCount, version: '1.0.0', contact_count: 0, audit_cz_total: null, audit_cz_blamed: null, audit_cz_fetched_at: null, total: '4', online_count: '4', discovered_at: null }] }
    }
    return { rows: [], rowCount: 1 }
  })
})

function serve(nuts: Record<string, unknown>): void {
  safeFetch.mockImplementation(async (u: string) => u.endsWith('/v1/info')
    ? { ok: true, status: 200, json: async () => ({ name: 'M', version: 'Nutshell/1.0.0', nuts }) }
    : null)
}
const keysetReads = () => query.mock.calls.filter(c => /FROM mint_keysets/.test(String(c[0]))).length

const V3 = (c: string) => '02' + c.repeat(64)
const LEAVES = { '10': { supported: true, leaves: ['0001', '0002', '0003', '0004'] } }
const BASE = { '4': {}, '5': {}, '7': {}, '8': {}, '9': {} }

describe('probe: NUT-10 leaves on a keysets v3 mint (methodology 10)', () => {
  it('an all-v3 mint listing leaves 0001 and 0003 counts NUT-11 and NUT-14', async () => {
    activeKeysetIds = [V3('a'), V3('b')]
    serve({ ...BASE, ...LEAVES })
    await probeMintToDb(MINT)
    expect(storedNutCount).toBe(8) // 4, 5, 7, 8, 9, 10 + 11 and 14 through their leaves
  })

  it('a mint with any older keyset is counted as under methodology 9', async () => {
    activeKeysetIds = [V3('a'), '00ad268c4d1f5826']
    serve({ ...BASE, ...LEAVES })
    await probeMintToDb(MINT)
    expect(storedNutCount).toBe(6)
  })

  it('a mint without NUT-10 leaves (every mint today) is counted as before and costs no keysets read', async () => {
    activeKeysetIds = [V3('a')]
    serve({ ...BASE, '10': {}, '11': {}, '14': { supported: false } })
    await probeMintToDb(MINT)
    expect(storedNutCount).toBe(7) // 4, 5, 7, 8, 9, 10, 11
    expect(keysetReads()).toBe(0)
  })

  it('a NUT listed directly and through its leaf counts once', async () => {
    activeKeysetIds = [V3('a')]
    serve({ ...BASE, ...LEAVES, '11': {} })
    await probeMintToDb(MINT)
    expect(storedNutCount).toBe(8)
  })
})
