// Monthly reports, database side: reads one month's inputs, builds the report (monthlyReport.ts, pure) and stores it
// FROZEN in monthly_reports. A stored report never changes on its own (R2); only an explicit `force` rebuild (the
// freezeMonthlyReport script, for a correction) replaces it. docs/claude/monthly-reports.md.
//
// When a month is frozen: ensureMonthlyReports() runs at 02:05 UTC every day and shortly after start-up. It freezes every
// closed month from FIRST_REPORT_MONTH on that is missing and whose start is still inside the 90-day probe history, oldest
// first (each month compares with the one before). At 02:05 on the 1st the cashu.info detail cron (minutes 8 and 38) has
// stored that day's 7-day snapshots, which close the payments window; the history prune runs at 03:00.
import { pool } from './db.js'
import {
  buildMonthlyReport, monthBounds, monthsBetween, lastClosedMonth, previousMonth, isReportMonth, publicReport,
  withDerivedFields, FIRST_REPORT_MONTH, REPORT_NUT_KEYS, PARTS_MIN_DAYS,
  type MonthlyReport, type MonthInputs, type ReportMintInput, type ReportDayInput, type ReportOfflineRunInput,
  type ReportVersionInput, type ReportReviewInput, type ReportPaymentInput,
} from './monthlyReport.js'
import { operatorKeysOf } from './reviewsSync.js'
import { publicMintNameOrHost } from './mintNames.js'
import { stripCleanedNameQuotes, mintHostname } from './shared/mintSlug.js'
import { METHODOLOGY_VERSION } from './shared/methodology.js'
import { MULTIPLE_CHANGES_TEXT } from './mintChanges.js'
import { effectiveLatestVersions, type SoftwareVersionRow } from './versionCatalog.js'
import { LONG_STEP_DAYS, LONG_MAX_ROWS } from './auditCzDetail.js'

const DAY_MS = 86_400_000
/** mint_history keeps 90 days (prober.ts RETENTION_DAYS); a month starting earlier cannot be built any more. */
export const REPORT_HISTORY_DAYS = 90

// ── Reading one month's inputs ─────────────────────────────────

const dayKey = (d: Date): string => d.toISOString().slice(0, 10)

/** The declared NUT keys of each mint at `end`: today's confirmed baseline with every later nuts change undone, newest
 *  first. A merged change row ("multiple changes") has no old value: that mint's set becomes unknown (null). */
export function nutsAtEnd(
  baselines: ReadonlyArray<{ url: string; nuts: string | null }>,
  laterChanges: ReadonlyArray<{ url: string; oldValue: string | null; newValue: string | null; observedAt: Date }>,
): Map<string, string[] | null> {
  const parse = (v: string | null): string[] | null => {
    if (v === null) return null
    if (v === 'none') return []
    if (v === MULTIPLE_CHANGES_TEXT) return null
    return v.split(',').map(s => s.trim()).filter(s => /^\d{1,3}$/.test(s))
  }
  const out = new Map<string, string[] | null>()
  for (const b of baselines) out.set(b.url, parse(b.nuts))
  const sorted = [...laterChanges].sort((a, b) => b.observedAt.getTime() - a.observedAt.getTime())
  for (const c of sorted) {
    if (!out.has(c.url)) continue
    if (c.oldValue === null || c.newValue === MULTIPLE_CHANGES_TEXT) { out.set(c.url, null); continue }
    if (out.get(c.url) === null) continue
    out.set(c.url, parse(c.oldValue))
  }
  for (const [url, set] of out) if (set) out.set(url, set.filter(k => (REPORT_NUT_KEYS as readonly string[]).includes(k)))
  return out
}

/** The cashu.info long window ending on the month's last day: the 7-day snapshots stored on the next month's first day
 *  and 7, 14, 21 days before it, summed while each exists (auditCzDetail.ts sumLongWindow). Sent / received only when
 *  every summed snapshot has them (stored since 2026-11-22). */
export function sumPaymentWindow(
  rows: ReadonlyArray<{ url: string; day: string; total: number; blamed: number; sent: number | null; received: number | null }>,
  endDay: string,
): Map<string, ReportPaymentInput> {
  const byUrl = new Map<string, Map<string, (typeof rows)[number]>>()
  for (const r of rows) {
    const m = byUrl.get(r.url) ?? new Map()
    m.set(r.day, r)
    byUrl.set(r.url, m)
  }
  const t0 = Date.parse(`${endDay}T00:00:00Z`)
  const out = new Map<string, ReportPaymentInput>()
  for (const [url, days] of byUrl) {
    let total = 0, blamed = 0, n = 0
    let sent: number | null = 0, received: number | null = 0
    for (; n < LONG_MAX_ROWS; n++) {
      const r = days.get(dayKey(new Date(t0 - n * LONG_STEP_DAYS * DAY_MS)))
      if (!r) break
      total += r.total
      blamed += Math.min(r.blamed, r.total)
      sent = sent === null || r.sent === null ? null : sent + r.sent
      received = received === null || r.received === null ? null : received + r.received
    }
    if (n === 0) continue
    out.set(url, { url, total, blamed, days: n * LONG_STEP_DAYS, sent, received })
  }
  return out
}

function displayName(raw: string | null, url: string): string {
  return stripCleanedNameQuotes(publicMintNameOrHost(raw, url))
}

/**
 * The catalog rows as they stood at `end`: a release published after it is replaced by the version before it (or
 * dropped when there is none), so a report frozen days later does not name a line released after its month.
 */
export function catalogRowsAt(rows: readonly SoftwareVersionRow[], end: Date): SoftwareVersionRow[] {
  const out: SoftwareVersionRow[] = []
  for (const r of rows) {
    const releasedAfter = r.released_at != null && new Date(r.released_at).getTime() >= end.getTime()
    if (!releasedAfter) out.push(r)
    else if (r.previous_version != null) out.push({ ...r, latest_version: r.previous_version, previous_version: null, released_at: null })
  }
  return out
}

async function loadMonthInputs(month: string, frozenAt: Date, prev: MonthlyReport | null): Promise<MonthInputs> {
  const { start, end } = monthBounds(month)
  const endDay = dayKey(end)
  const payDays = Array.from({ length: LONG_MAX_ROWS }, (_, i) => dayKey(new Date(end.getTime() - i * LONG_STEP_DAYS * DAY_MS)))
  const [mintsRes, daysRes, lastRes, runsRes, versionsRes, baseRes, changesRes, reviewsRes, payRes, partsRes] = await Promise.all([
    pool.query(`SELECT url, name, discovered_at, contact_nostr, nostr_announce_pubkey FROM mints`),
    pool.query(
      `SELECT url, to_char((checked_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS day,
              COUNT(*) AS total, COUNT(*) FILTER (WHERE online) AS up, AVG(reliability_score) AS avg_score
         FROM mint_history WHERE checked_at >= $1 AND checked_at < $2
        GROUP BY url, day`, [start, end]),
    pool.query(
      `SELECT DISTINCT ON (url) url, reliability_score FROM mint_history
        WHERE checked_at >= $1 AND checked_at < $2 AND reliability_score IS NOT NULL
        ORDER BY url, checked_at DESC, id DESC`, [start, end]),
    // Runs of consecutive failed probes (gaps and islands); end_at = the next probe after the run (a success), NULL when
    // the run holds the mint's last probe of the month.
    pool.query(
      `WITH h AS (
         SELECT url, online, checked_at,
                LEAD(checked_at) OVER (PARTITION BY url ORDER BY checked_at, id) AS next_at,
                ROW_NUMBER() OVER (PARTITION BY url ORDER BY checked_at, id)
                  - ROW_NUMBER() OVER (PARTITION BY url, online ORDER BY checked_at, id) AS grp
           FROM mint_history WHERE checked_at >= $1 AND checked_at < $2)
       SELECT url, MIN(checked_at) AS start_at, (ARRAY_AGG(next_at ORDER BY checked_at DESC))[1] AS end_at
         FROM h WHERE NOT online GROUP BY url, grp HAVING COUNT(*) >= 2`, [start, end]),
    pool.query(`SELECT url, version, first_seen_at FROM mint_version_history WHERE first_seen_at < $1`, [end]),
    pool.query(`SELECT url, info->>'nuts' AS nuts FROM mint_change_state`),
    pool.query(
      `SELECT url, old_value, new_value, observed_at FROM mint_changes
        WHERE change_type = 'nuts_changed' AND observed_at >= $1`, [end]),
    pool.query(`SELECT url, pubkey, rating, comment, created_at FROM mint_reviews WHERE created_at < $1`, [Math.floor(end.getTime() / 1000)]),
    pool.query(
      `SELECT url, to_char(day, 'YYYY-MM-DD') AS day, total, blamed, source_total, dest_total
         FROM audit_cz_daily WHERE day = ANY($1::date[])`, [payDays]),
    // Month averages of the score components, for the reasons beside the score movers (stored since 2026-12-20).
    pool.query(
      `SELECT url, AVG((parts->>'uptime')::numeric)::float8 AS uptime, AVG((parts->>'audit')::numeric)::float8 AS audit,
              AVG((parts->>'nuts')::numeric)::float8 AS nuts, AVG((parts->>'version')::numeric)::float8 AS version,
              AVG((parts->>'contact')::numeric)::float8 AS contact, AVG((parts->>'caps')::numeric)::float8 AS caps
         FROM mint_score_daily WHERE day >= $1::date AND day < $2::date
        GROUP BY url HAVING COUNT(*) >= $3`, [dayKey(start), endDay, PARTS_MIN_DAYS],
    ).catch((err: unknown) => {
      console.error('[monthlyReport] mint_score_daily read failed, no score reasons:', err) // an extra: the report is built anyway
      return { rows: [] as Array<Record<string, unknown>> }
    }),
  ])

  const rawMints = (mintsRes.rows as Array<Record<string, unknown>>)
  const names = rawMints.map(r => displayName((r['name'] as string | null) ?? null, r['url'] as string))
  // Two tracked mints with the same name ("Cashu mint") get their host after it, as the website shows them.
  const seen = new Map<string, number>()
  for (const n of names) seen.set(n.toLowerCase(), (seen.get(n.toLowerCase()) ?? 0) + 1)
  const mints: ReportMintInput[] = rawMints.map((r, i) => ({
    url: r['url'] as string,
    name: (seen.get(names[i]!.toLowerCase()) ?? 0) > 1 && names[i] !== mintHostname(r['url'] as string)
      ? `${names[i]} (${mintHostname(r['url'] as string)})`
      : names[i]!,
    discoveredAt: r['discovered_at'] ? new Date(r['discovered_at'] as string | Date) : null,
    operatorKeys: operatorKeysOf({ contact_nostr: r['contact_nostr'], nostr_announce_pubkey: r['nostr_announce_pubkey'] }),
  }))
  const days: ReportDayInput[] = (daysRes.rows as Array<Record<string, unknown>>).map(r => ({
    url: r['url'] as string, day: r['day'] as string, total: Number(r['total']), up: Number(r['up']),
    avgScore: r['avg_score'] == null ? null : Number(r['avg_score']),
  }))
  const lastScores = new Map<string, number>((lastRes.rows as Array<Record<string, unknown>>).map(r => [r['url'] as string, Number(r['reliability_score'])]))
  const offlineRuns: ReportOfflineRunInput[] = (runsRes.rows as Array<Record<string, unknown>>).map(r => ({
    url: r['url'] as string, start: new Date(r['start_at'] as string | Date), end: r['end_at'] ? new Date(r['end_at'] as string | Date) : null,
  }))
  const versions: ReportVersionInput[] = (versionsRes.rows as Array<Record<string, unknown>>).map(r => ({
    url: r['url'] as string, version: r['version'] as string, firstSeenAt: new Date(r['first_seen_at'] as string | Date),
  }))
  const nuts = nutsAtEnd(
    (baseRes.rows as Array<Record<string, unknown>>).map(r => ({ url: r['url'] as string, nuts: (r['nuts'] as string | null) ?? null })),
    (changesRes.rows as Array<Record<string, unknown>>).map(r => ({
      url: r['url'] as string, oldValue: (r['old_value'] as string | null) ?? null, newValue: (r['new_value'] as string | null) ?? null,
      observedAt: new Date(r['observed_at'] as string | Date),
    })),
  )
  const reviews: ReportReviewInput[] = (reviewsRes.rows as Array<Record<string, unknown>>).map(r => ({
    url: r['url'] as string, pubkey: r['pubkey'] as string, rating: r['rating'] == null ? null : Number(r['rating']),
    comment: (r['comment'] as string | null) ?? null, createdAt: Number(r['created_at']),
  }))
  const payments = sumPaymentWindow(
    (payRes.rows as Array<Record<string, unknown>>).map(r => ({
      url: r['url'] as string, day: r['day'] as string, total: Number(r['total']), blamed: Number(r['blamed']),
      sent: r['source_total'] == null ? null : Number(r['source_total']),
      received: r['dest_total'] == null ? null : Number(r['dest_total']),
    })),
    endDay,
  )
  const scoreParts = new Map((partsRes.rows as Array<Record<string, unknown>>).map(r => {
    const { url, ...parts } = r
    return [url as string, Object.fromEntries(Object.entries(parts).filter((e): e is [string, number] => typeof e[1] === 'number'))]
  }))
  // Newest release per family as of the month's end (the same grace rule as the score, evaluated at the end).
  let catalogNewest: Record<string, { major: number; minor: number }> = {}
  try {
    const cat = await pool.query<SoftwareVersionRow>('SELECT software, latest_version, previous_version, released_at FROM software_versions')
    catalogNewest = effectiveLatestVersions(catalogRowsAt(cat.rows, end), end)
  } catch (err) {
    console.error('[monthlyReport] software_versions read failed, newest line from mints only:', err)
  }
  return { month, frozenAt, methodologyVersion: METHODOLOGY_VERSION, mints, days, lastScores, offlineRuns, versions, nutsAtEnd: nuts, reviews, payments, catalogNewest, scoreParts, prev }
}

// ── Stored reports ─────────────────────────────────────────────

export interface StoredReportRow { month: string; frozenAt: Date; report: MonthlyReport; nostrEventId: string | null; nostrPublishedAt: Date | null }

function rowOf(r: Record<string, unknown>): StoredReportRow {
  return {
    month: r['month'] as string,
    frozenAt: new Date(r['frozen_at'] as string | Date),
    report: r['report'] as MonthlyReport,
    nostrEventId: (r['nostr_event_id'] as string | null) ?? null,
    nostrPublishedAt: r['nostr_published_at'] ? new Date(r['nostr_published_at'] as string | Date) : null,
  }
}

export async function getStoredReport(month: string): Promise<StoredReportRow | null> {
  if (!isReportMonth(month)) return null
  const res = await pool.query(`SELECT month, frozen_at, report, nostr_event_id, nostr_published_at FROM monthly_reports WHERE month = $1`, [month])
  return res.rows[0] ? rowOf(res.rows[0] as Record<string, unknown>) : null
}

/** A stored report as the page and the article read it: with the fields that need the previous month's report. */
export async function getReadableReport(month: string): Promise<StoredReportRow | null> {
  const row = await getStoredReport(month)
  if (!row) return null
  const prev = row.report.same === undefined ? await getStoredReport(previousMonth(month)) : null
  return { ...row, report: withDerivedFields(row.report, prev?.report ?? null) }
}

export async function listStoredMonths(): Promise<string[]> {
  const res = await pool.query(`SELECT month FROM monthly_reports ORDER BY month DESC`)
  return (res.rows as Array<{ month: string }>).map(r => r.month)
}

export type FreezeResult =
  | { ok: true; report: MonthlyReport }
  | { ok: false; reason: 'not-closed' | 'history-gone' | 'exists' | 'bad-month' }

/** Builds and stores one closed month. Without `force` an existing report is left as it is (frozen). */
export async function freezeMonth(month: string, opts: { now?: Date; force?: boolean } = {}): Promise<FreezeResult> {
  if (!isReportMonth(month)) return { ok: false, reason: 'bad-month' }
  const now = opts.now ?? new Date()
  const { start, end } = monthBounds(month)
  if (end.getTime() > now.getTime()) return { ok: false, reason: 'not-closed' }
  if (start.getTime() < now.getTime() - REPORT_HISTORY_DAYS * DAY_MS) return { ok: false, reason: 'history-gone' }
  if (!opts.force && await getStoredReport(month)) return { ok: false, reason: 'exists' }
  const prevRow = await getStoredReport(previousMonth(month))
  const inputs = await loadMonthInputs(month, now, prevRow ? prevRow.report : null)
  const report = buildMonthlyReport(inputs)
  await pool.query(
    `INSERT INTO monthly_reports (month, frozen_at, report) VALUES ($1, $2, $3)
     ON CONFLICT (month) DO ${opts.force ? 'UPDATE SET frozen_at = EXCLUDED.frozen_at, report = EXCLUDED.report' : 'NOTHING'}`,
    [month, now, JSON.stringify(report)],
  )
  invalidateReportsCache()
  return { ok: true, report }
}

let ensureInFlight: Promise<string[]> | null = null

/** Freezes every missing closed month from FIRST_REPORT_MONTH on, oldest first. Returns the months it stored. */
export function ensureMonthlyReports(now: Date = new Date()): Promise<string[]> {
  if (ensureInFlight) return ensureInFlight
  ensureInFlight = (async () => {
    const stored = new Set(await listStoredMonths())
    const done: string[] = []
    for (const month of monthsBetween(FIRST_REPORT_MONTH, lastClosedMonth(now))) {
      if (stored.has(month)) continue
      const res = await freezeMonth(month, { now })
      if (res.ok) done.push(month)
    }
    return done
  })().finally(() => { ensureInFlight = null })
  return ensureInFlight
}

export async function markReportPublished(month: string, eventId: string, at: Date): Promise<void> {
  await pool.query(`UPDATE monthly_reports SET nostr_event_id = $2, nostr_published_at = $3 WHERE month = $1`, [month, eventId, at])
  invalidateReportsCache()
}

// ── Read cache for the API, Stats and the SPA head ─────────────

export interface ReportListEntry {
  month: string
  frozenAt: string
  rebuilt: boolean
  baseline: boolean
  summary: string
  facts: MonthlyReport['facts']
  joined: number
  wentQuiet: number
  topSoftware: MonthlyReport['software']['lines'][number] | null
  daily: MonthlyReport['network']['daily']
  nostrEventId: string | null
}

const CACHE_TTL_MS = 10 * 60_000
export interface ReportsCache {
  at: number
  list: ReportListEntry[]
  byMonth: Map<string, { report: ReturnType<typeof publicReport>; nostrEventId: string | null }>
}
let listCache: ReportsCache | null = null
let listInFlight: Promise<ReportsCache> | null = null

export function invalidateReportsCache(): void {
  listCache = null
}

const scoreChangeOf = (s: MonthlyReport['same']): number | null => (s && s.score !== null && s.prevScore !== null ? s.score - s.prevScore : null)

async function loadAll(): Promise<ReportsCache> {
  const res = await pool.query(`SELECT month, frozen_at, report, nostr_event_id, nostr_published_at FROM monthly_reports ORDER BY month DESC`)
  const rows = (res.rows as Array<Record<string, unknown>>).map(rowOf)
  const reportOf = new Map(rows.map(r => [r.month, r.report]))
  const byMonth = new Map(rows.map(r => [r.month, { report: publicReport(r.report, reportOf.get(previousMonth(r.month)) ?? null), nostrEventId: r.nostrEventId }]))
  const list = rows.map(r => ({
    month: r.month,
    frozenAt: r.report.frozenAt,
    rebuilt: r.report.rebuilt,
    baseline: r.report.baseline,
    summary: r.report.summary,
    facts: r.report.facts,
    joined: r.report.joined.length,
    wentQuiet: r.report.wentQuiet.length,
    topSoftware: r.report.software.lines[0] ?? null,
    daily: r.report.network.daily,
    // R1 (report 2026-12-20): the month's score, its change among the same mints, and the longest outage of the month.
    avgScore: r.report.network.avgScore ?? null,
    scoreChange: scoreChangeOf(byMonth.get(r.month)!.report.same),
    longestOutageMs: r.report.outages.reduce((m, o) => Math.max(m, o.longestMs), 0) || null,
    nostrEventId: r.nostrEventId,
  }))
  return { at: Date.now(), list, byMonth }
}

/** All stored reports, newest first (cached CACHE_TTL_MS, concurrent misses share one read). */
export function getReportsCached(): Promise<ReportsCache> {
  if (listCache && Date.now() - listCache.at < CACHE_TTL_MS) return Promise.resolve(listCache)
  if (listInFlight) return listInFlight
  listInFlight = loadAll().then(c => { listCache = c; return c }).finally(() => { listInFlight = null })
  return listInFlight
}

/** Months with a stored report from the last cache fill (empty before it): the SPA head reads this synchronously. */
export function cachedReportMonths(): ReadonlySet<string> {
  return new Set(listCache ? listCache.list.map(r => r.month) : [])
}

/** The newest stored report from the last cache fill, without a database read (Stats payload). null before the first fill:
 *  the cron warm-up (90 s after start), every freeze and every /api/reports request fill the cache. */
export function peekLatestReport(): ReportListEntry | null {
  return listCache?.list[0] ?? null
}
