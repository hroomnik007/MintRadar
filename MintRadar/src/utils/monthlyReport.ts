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

/** "13 November" (UTC). */
export function dayMonthLong(iso: string): string {
  const d = new Date(iso)
  return Number.isFinite(d.getTime()) ? `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}` : ''
}

/** A piece of the report's opening sentences: plain text, or a figure set in bold. */
export type LedePart = string | { strong: string }

interface LedeInput {
  month: string
  prevMonth: string | null
  baseline: boolean
  network: { liveCount: number; avgUptimePct: number | null; mintsAt999: number }
  prev: { liveCount: number; avgUptimePct: number | null; mintsAt999: number } | null
  outages: ReadonlyArray<{ url: string; name: string; longestMs: number; startedAt: string; ongoing: boolean }>
}

const mints = (n: number) => (n === 1 ? 'mint' : 'mints')

/** The three sentences under the month's name (owner 2026-12-01, mockup ~/Claude/refs/mintradar-report-polish-1201,
 *  point 1): how many mints answered against the previous month; average uptime against the mints at 99.9 % (the two can
 *  move apart, then "but"); the longest outage. Built on the page from the frozen fields, so every stored report gets it;
 *  the stored `summary` stays the article's and the meta description's sentence. `nameOf` gives the page's display name. */
export function reportLede(r: LedeInput, nameOf: (o: { url: string; name: string }) => string = o => o.name): LedePart[] {
  const n = r.network
  const M = monthName(r.month)
  const P = r.prevMonth ? monthName(r.prevMonth) : ''
  const p = r.baseline || !r.prevMonth ? null : r.prev
  const out: LedePart[] = [{ strong: `${n.liveCount} ${mints(n.liveCount)}` }, ` answered in ${M}`]
  if (p) {
    const dl = n.liveCount - p.liveCount
    out.push(dl === 0 ? `, as many as in ${P}.` : `, ${Math.abs(dl)} ${dl < 0 ? 'fewer' : 'more'} than in ${P}.`)
  } else out.push('.')
  if (n.avgUptimePct !== null) {
    if (p && p.avgUptimePct !== null) {
      const du = Math.round((n.avgUptimePct - p.avgUptimePct) * 10) / 10
      const d9 = n.mintsAt999 - p.mintsAt999
      const join = du > 0 && d9 < 0 ? 'but only' : du < 0 && d9 > 0 ? 'but' : 'and'
      out.push(du === 0 ? ' Average uptime held at ' : ` Average uptime ${du > 0 ? 'rose' : 'fell'} to `, { strong: `${n.avgUptimePct}%` },
        `, ${join} `, { strong: String(n.mintsAt999) }, ` ${mints(n.mintsAt999)} held 99.9% or better`,
        d9 === 0 ? `, as in ${P}.` : `, ${d9 < 0 ? 'down' : 'up'} from ${p.mintsAt999}.`)
    } else {
      out.push(' Live mints averaged ', { strong: `${n.avgUptimePct}%` }, ' uptime and ', { strong: String(n.mintsAt999) },
        ` ${n.mintsAt999 === 1 ? 'mint was' : 'were'} at 99.9% or better.`)
    }
  }
  const o = r.outages[0]
  if (o) {
    out.push(o.ongoing
      // Review 2026-12-15 T1: the mint had the outage (it read "The longest outage, RoutstrMint, began…").
      ? ` ${nameOf(o)} had the longest outage: it stopped answering on ${dayMonthLong(o.startedAt)} and was still down at the month's end.`
      : ` ${nameOf(o)} had the longest outage: ${formatOutage(o.longestMs)} from ${dayMonthLong(o.startedAt)}.`)
  }
  return out
}

/** The month's upgrades, one row per mint (point 8: a mint that upgraded twice was listed twice): the first version,
 *  the last version, how many steps, the first step's date. Nutshell first, then cdk-mintd, then the rest; by date. */
export function mergeUpgrades<U extends { url: string; from: string; to: string; at: string; software?: string }>(ups: ReadonlyArray<U>): Array<U & { steps: number }> {
  const by = new Map<string, U & { steps: number }>()
  for (const u of [...ups].sort((a, b) => a.at.localeCompare(b.at))) {
    const g = by.get(u.url)
    if (g) { g.to = u.to; g.steps++ } else by.set(u.url, { ...u, steps: 1 })
  }
  const rank = (s: string | undefined) => { const i = ['Nutshell', 'cdk-mintd'].indexOf(s ?? ''); return i === -1 ? (s ? 2 : 3) : i }
  return [...by.values()].sort((a, b) => rank(a.software) - rank(b.software) || a.at.localeCompare(b.at))
}

/** The bottom of the bar scale, ONE for every row (D2, review 2026-12-01): 90 %, or lower in steps of 5 when a day of
 *  any month was lower. Each row used to pick its own (November 90-100 %, October 85-100 %), so two months could not be
 *  compared by eye. */
export function archiveScaleLow(rows: ReadonlyArray<{ daily: ReadonlyArray<{ uptimePct: number | null }> }>): number {
  const vals = rows.flatMap(r => r.daily.map(d => d.uptimePct)).filter((v): v is number => v !== null)
  return Math.min(90, ...vals.map(v => Math.floor(v / 5) * 5))
}
