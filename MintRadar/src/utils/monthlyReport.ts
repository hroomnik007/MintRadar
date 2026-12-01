// Small pure helpers of the monthly report pages and the Stats entry (docs/claude/monthly-reports.md).

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/
const DAY_MS = 86_400_000

export function isReportMonth(s: string | undefined): s is string {
  return typeof s === 'string' && MONTH_RE.test(s)
}

/** "November 2026". */
export function monthLabel(month: string): string {
  const m = MONTH_RE.exec(month)
  return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : month
}

/** "November". */
export function monthName(month: string): string {
  const m = MONTH_RE.exec(month)
  return m ? MONTHS[Number(m[2]) - 1]! : month
}

/** "Nov". */
export function monthShort(month: string): string {
  const m = MONTH_RE.exec(month)
  return m ? SHORT[Number(m[2]) - 1]! : month
}

/** "22 Nov" (UTC). */
export function dayMonth(iso: string): string {
  const d = new Date(iso)
  return Number.isFinite(d.getTime()) ? `${d.getUTCDate()} ${SHORT[d.getUTCMonth()]}` : ''
}

/** "1 December 2026, 02:05 UTC". */
export function frozenStamp(iso: string): string {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return ''
  const hh = String(d.getUTCHours()).padStart(2, '0'), mm = String(d.getUTCMinutes()).padStart(2, '0')
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${hh}:${mm} UTC`
}

/** "17 d", "2 d 6 h", "5 h", "20 min". */
export function formatOutage(ms: number): string {
  const h = Math.floor(ms / 3_600_000)
  const d = Math.floor(h / 24)
  if (d >= 1) return h % 24 === 0 ? `${d} d` : `${d} d ${h % 24} h`
  if (h >= 1) return `${h} h`
  return `${Math.max(1, Math.round(ms / 60_000))} min`
}

/** The change of a software line's mint count against the previous month, or null when there is nothing to compare:
 *  no previous month, or a new release line came out (prevNewest: last month's newest line was another one, so
 *  "+13 on 0.22" would only say that 0.22 did not exist yet). */
export function softwareLineDelta(l: { onLine: number; prevOnLine: number | null; prevNewest?: unknown }): number | null {
  if (l.prevNewest || l.prevOnLine === null) return null
  return l.onLine - l.prevOnLine
}

/** "+3", "−2" (minus sign), "0". */
export function signed(n: number, digits = 0): string {
  const v = digits > 0 ? Math.abs(n).toFixed(digits) : String(Math.abs(Math.round(n)))
  if (n > 0) return `+${v}`
  if (n < 0) return `−${v}`
  return digits > 0 ? (0).toFixed(digits) : '0'
}

/** Days after a month's close during which Stats shows the full entry; after that only the small link (owner, P4). */
export const REPORT_ENTRY_FRESH_DAYS = 14

/** Which Stats entry to show for the newest report: 'fresh' (card on desktop, one row on a phone) or 'link'. */
export function reportEntryState(month: string, now: number): 'fresh' | 'link' {
  const m = MONTH_RE.exec(month)
  if (!m) return 'link'
  const closedAt = Date.UTC(Number(m[1]), Number(m[2]), 1)
  return now - closedAt < REPORT_ENTRY_FRESH_DAYS * DAY_MS ? 'fresh' : 'link'
}

/** The report's 'YYYY-MM' of a trend point date 'YYYY-MM-DD' that starts a month, else null. */
export function monthStartOf(date: string): string | null {
  return /^\d{4}-\d{2}-01$/.test(date) ? date.slice(0, 7) : null
}
