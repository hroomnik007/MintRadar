// "Download CSV" on the Dashboard (2026-12-14, owner-approved list after the cashu.info comparison, item 3): the mints
// the current filters show, as a CSV file built in the browser from the list the page already has. Nothing is fetched
// and the server sees nothing, so an export costs no request (the owner did not want extra server load from bulk readers;
// scripts have the wallet API).
//
// Values are what MintRadar itself shows; no contact values. Text cells that a spreadsheet would run as a formula
// (starting with = + - @, a tab or a carriage return) get a leading apostrophe (OWASP "CSV injection"): mint names and
// versions come from the mints themselves.
import type { KnownMint } from '@/hooks/useKnownMints'
import { mintStatus } from './mintStatus'
import { cardLightningLabel } from './mintFormatting'
import { sortUnits } from './sortUnits'
import { auditDataState } from './auditScore'
import { auditOf } from './auditWindows'

export const MINTS_CSV_COLUMNS = [
  'name', 'url', 'status', 'reliability_score', 'uptime_24h_pct', 'uptime_30d_pct', 'latency_ms', 'units', 'lightning',
  'nut_count', 'software', 'audit_blamed_7d', 'audit_swaps_7d', 'review_count', 'review_avg', 'country', 'asn',
  'network_org', 'onion', 'first_seen',
] as const

type Cell = string | number | boolean | null | undefined

/** One CSV cell: quoted when needed, formula-looking text neutralised. Numbers and booleans are written as they are. */
export function csvCell(v: Cell): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  let s = v
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function auditCells(m: KnownMint, now: number): [Cell, Cell] {
  // Only a usable 7-day window (the one the score reads); stale or missing data stays empty.
  const { blamed, total, fetchedAt } = auditOf(m)
  const state = auditDataState(blamed, total, fetchedAt, now)
  if (state === 'no-data' || state === 'too-old') return [null, null]
  return [Math.min(blamed as number, total as number), total]
}

export function mintsCsvRow(m: KnownMint, now: number): Cell[] {
  const [blamed, swaps] = auditCells(m, now)
  return [
    m.name ?? '',
    m.url,
    mintStatus(m),
    m.reliabilityScore,
    m.uptimePct24h,
    m.uptimePct30d,
    m.latencyMs,
    m.units && m.units.length > 0 ? sortUnits(m.units).join(' ') : null,
    cardLightningLabel(m),
    m.nutCount,
    m.version,
    blamed,
    swaps,
    m.reviewCount,
    typeof m.reviewAvgRating === 'number' ? Math.round(m.reviewAvgRating * 10) / 10 : null,
    m.netCountry,
    m.netAsn,
    m.netOrg,
    m.hasOnion,
    m.discoveredAt ? m.discoveredAt.slice(0, 10) : null,
  ]
}

/** The whole file: a header line and one line per mint, CRLF line ends (RFC 4180). */
export function mintsCsv(mints: readonly KnownMint[], now: number = Date.now()): string {
  const lines = [MINTS_CSV_COLUMNS.join(',')]
  for (const m of mints) lines.push(mintsCsvRow(m, now).map(csvCell).join(','))
  return lines.join('\r\n') + '\r\n'
}

/** File name with the UTC date, e.g. mintradar-mints-2026-12-14.csv. */
export function mintsCsvFileName(now: number = Date.now()): string {
  return `mintradar-mints-${new Date(now).toISOString().slice(0, 10)}.csv`
}

/** Starts the download in the browser (a Blob URL, revoked right after). */
export function downloadMintsCsv(mints: readonly KnownMint[], now: number = Date.now()): void {
  const blob = new Blob([mintsCsv(mints, now)], { type: 'text/csv;charset=utf-8' })
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = mintsCsvFileName(now)
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 0)
}
