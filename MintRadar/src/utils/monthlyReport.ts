// Small pure helpers of the monthly report pages and the Stats entry (docs/claude/monthly-reports.md).
import { reasonsText, type MoverReason } from './moverReasons'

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

/** "1 December 2026" (UTC). */
export function frozenDate(iso: string): string {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return ''
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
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

/** Uptime has to move by this much between the months before it is named beside a score move. */
const WHY_UPTIME_PT = 1
/** From this share of failed payments on, the audit part of the score is 0 (methodology 12). */
const WHY_FAILED_PCT = 30

/** What stands beside a score move. The score components that moved when both months have them ("Audit −20, Uptime −4");
 *  before that the known facts that point the same way: uptime in both months, and payments that failed on the mint. */
export function moverWhy(m: { delta: number; prevUptimePct?: number | null; uptimePct?: number | null; failedPct?: number | null; reasons?: readonly MoverReason[] }): string | null {
  const parts = reasonsText(m.reasons)
  if (parts) return parts
  const out: string[] = []
  if (typeof m.uptimePct === 'number' && typeof m.prevUptimePct === 'number') {
    const d = m.uptimePct - m.prevUptimePct
    const pct = (v: number) => `${Math.floor(v * 10) / 10}%`
    if (Math.abs(d) >= WHY_UPTIME_PT && Math.sign(d) === Math.sign(m.delta)) out.push(`Uptime ${pct(m.prevUptimePct)} to ${pct(m.uptimePct)}`)
  }
  if (m.delta < 0 && typeof m.failedPct === 'number' && m.failedPct >= WHY_FAILED_PCT) out.push(`${m.failedPct}% of payments failed on the mint`)
  return out.length > 0 ? out.join(', ') : null
}

/** The month's upgrades, one row per mint (point 8: a mint that upgraded twice was listed twice): the first version,
 *  the last version, how many steps, the first step's date. Nutshell first, then cdk-mintd, then the rest; by date. */
export function mergeUpgrades<U extends { url: string; from: string; to: string; at: string | null; software?: string }>(ups: ReadonlyArray<U>): Array<U & { steps: number }> {
  // Unknown dates (null) last.
  const byDate = (a: { at: string | null }, b: { at: string | null }) => (a.at ?? '~').localeCompare(b.at ?? '~')
  const by = new Map<string, U & { steps: number }>()
  for (const u of [...ups].sort(byDate)) {
    const g = by.get(u.url)
    if (g) { g.to = u.to; g.steps++ } else by.set(u.url, { ...u, steps: 1 })
  }
  const rank = (s: string | undefined) => { const i = ['Nutshell', 'cdk-mintd'].indexOf(s ?? ''); return i === -1 ? (s ? 2 : 3) : i }
  return [...by.values()].sort((a, b) => rank(a.software) - rank(b.software) || byDate(a, b))
}

/** The bottom of the bar scale, ONE for every row (D2, review 2026-12-01): 90 %, or lower in steps of 5 when a day of
 *  any month was lower. Each row used to pick its own (November 90-100 %, October 85-100 %), so two months could not be
 *  compared by eye. */
export function archiveScaleLow(rows: ReadonlyArray<{ daily: ReadonlyArray<{ uptimePct: number | null }> }>): number {
  const vals = rows.flatMap(r => r.daily.map(d => d.uptimePct)).filter((v): v is number => v !== null)
  return Math.min(90, ...vals.map(v => Math.floor(v / 5) * 5))
}
