import { describe, it, expect } from 'vitest'
import { csvCell, mintsCsv, mintsCsvFileName, mintsCsvRow, MINTS_CSV_COLUMNS } from '@/utils/mintsCsv'
import type { KnownMint } from '@/hooks/useKnownMints'

// Dashboard "Download CSV" (2026-12-14): built in the browser from the loaded list.
const NOW = Date.parse('2026-12-14T12:00:00Z')
const base = {
  url: 'https://mint.example', name: 'Example', iconUrl: null, degraded: false, online: true, latencyMs: 80,
  version: 'Nutshell/0.16.5', nutCount: 12, tosUrl: null, descriptionLong: null, nutsLimits: null,
  units: ['usd', 'sat'], mintMethods: [{ method: 'bolt11', unit: 'sat' }], meltMethods: [{ method: 'bolt11', unit: 'sat' }],
  reliabilityScore: 91, uptimePct24h: 100, uptimePct30d: 99, auditCzBlamed: 2, auditCzTotal: 40,
  auditCzFetchedAt: new Date(NOW - 3_600_000).toISOString(), reviewCount: 3, reviewAvgRating: 4.666,
  netCountry: 'DE', netAsn: 24940, netOrg: 'Hetzner Online GmbH', hasOnion: false, discoveredAt: '2026-09-01T10:00:00Z',
} as unknown as KnownMint

describe('csvCell', () => {
  it('quotes commas, quotes and line breaks', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('two\nlines')).toBe('"two\nlines"')
  })
  it('neutralises text a spreadsheet would run as a formula', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    for (const c of ['+1', '-1', '@SUM(A1)', '\tx']) expect(csvCell(c).startsWith("'") || csvCell(c).startsWith(`"'`)).toBe(true)
  })
  it('numbers, booleans and missing values', () => {
    expect(csvCell(-3)).toBe('-3') // a real number is not text and is written as it is
    expect(csvCell(Number.NaN)).toBe('')
    expect(csvCell(true)).toBe('true')
    expect(csvCell(null)).toBe('')
    expect(csvCell(undefined)).toBe('')
  })
})

describe('mintsCsv', () => {
  it('one header line and one line per mint, CRLF, as many cells as columns', () => {
    const out = mintsCsv([base, { ...base, url: 'https://b.example', name: 'B, Inc.' }], NOW)
    const lines = out.split('\r\n')
    expect(lines[0]).toBe(MINTS_CSV_COLUMNS.join(','))
    expect(lines).toHaveLength(4) // header, 2 rows, '' after the last CRLF
    expect(lines[3]).toBe('')
    expect(mintsCsvRow(base, NOW)).toHaveLength(MINTS_CSV_COLUMNS.length)
  })
  it('the values the site shows: status word, sorted units, LN label, 7-day audit, rounded rating, first-seen date', () => {
    const row = mintsCsvRow(base, NOW)
    const at = (c: typeof MINTS_CSV_COLUMNS[number]) => row[MINTS_CSV_COLUMNS.indexOf(c)]
    expect(at('status')).toBe('online')
    expect(at('units')).toBe('sat usd')
    expect(at('lightning')).toBe('LN')
    expect(at('audit_blamed_7d')).toBe(2)
    expect(at('audit_swaps_7d')).toBe(40)
    expect(at('review_avg')).toBe(4.7)
    expect(at('first_seen')).toBe('2026-09-01')
  })
  it('stale audit data is left empty, archived mints say so', () => {
    const row = mintsCsvRow({ ...base, archived: true, online: false, auditCzFetchedAt: new Date(NOW - 200 * 3_600_000).toISOString() }, NOW)
    expect(row[MINTS_CSV_COLUMNS.indexOf('status')]).toBe('archived')
    expect(row[MINTS_CSV_COLUMNS.indexOf('audit_blamed_7d')]).toBeNull()
  })
  it('a hostile mint name cannot become a formula', () => {
    expect(mintsCsv([{ ...base, name: '=cmd|"/c calc"!A1' }], NOW)).toContain(`"'=cmd|""/c calc""!A1"`)
  })
  it('file name carries the UTC date', () => expect(mintsCsvFileName(NOW)).toBe('mintradar-mints-2026-12-14.csv'))
})
