// Monthly report (owner decisions 2026-11-29, mockup ~/Claude/refs/mintradar-reports-mockup-1129): one frozen page per
// closed UTC month at /reports/YYYY-MM. This file is PURE: it turns the month's inputs (read by monthlyReportStore.ts)
// and the previous month's frozen report into the report document. No database, no clock, no network.
//
// Rules (docs/claude/monthly-reports.md):
// - A mint is TRACKED in a month when it has at least one probe in it, LIVE when at least one probe succeeded. Test
//   mints (testMints.ts) are left out of everything. Averages use live mints only; mints silent all month are listed once.
// - The month's score of a mint is the mean of its daily mean scores (M1); movers compare it with the previous month's.
// - "Went quiet": live in the month and, at the month's last probe, offline for at least QUIET_DAYS (M2). Shorter
//   trailing outages are "offline at month end". A mint that was live in the previous month but did not answer at all
//   in this one also went quiet (in this month's report), unless the previous report already listed it as quiet. "Joined" lists every mint first seen in the month; it is a delta fact
//   only after JOINED_FACT_DAYS days with a successful probe.
// - Payments (M3/M4): cashu.info's own attribution, the 4 weekly 7-day snapshots ending on the month's last day
//   (audit_cz_daily, the same long window as the audit part of the score), sorted by failures on the mint.
// - NUT changes compare the same mints: those live with a known NUT list in both months (a mint that joins or leaves
//   changes the counts, not the support).
// - Software: this month's newest line per family; when the previous month's newest line was another one, the
//   comparison is with that line (prevNewest), not with this month's line a month earlier.
// - A first month with no frozen previous month is a BASELINE: no comparisons, no movers, no "came back".
import { isTestMint } from './testMints.js'
import { defangUrls } from './urlDefang.js'
import { scoreReasons, type ScoreReason } from './scoreReasons.js'
import { splitVersionString, canonicalSoftwareName, parseVersion, compareMintVersionNumbers, newestStableByFamily } from './shared/versionRule.js'

export const REPORT_FORMAT_VERSION = 1
/** The first month of the archive (D2: September aged out of the 90-day history before reports existed). */
export const FIRST_REPORT_MONTH = '2026-10'
export const QUIET_DAYS = 7
export const JOINED_FACT_DAYS = 7
export const MOVER_THRESHOLD = 10
export const OUTAGES_TOP_N = 5
export const PAYMENTS_TOP_N = 10
export const PAYMENTS_MIN_TOTAL = 10
export const PAYMENT_FAILURE_FACT_SHARE = 50
export const NUT_CHANGE_FACT_MIN = 2
export const UPTIME_CHANGE_FACT_PT = 0.5
export const UPGRADES_FACT_MIN = 2
export const MIN_FACTS_FOR_ARTICLE = 3
/** Days with stored score components a mint needs in a month before their average stands for the month. */
export const PARTS_MIN_DAYS = 20
/** NUTs counted in the NUT section: the 14 of the Reliability Score (shared/reliabilityScore.ts TRACKED_NUT_KEYS). */
export const REPORT_NUT_KEYS = ['4', '5', '7', '8', '9', '10', '11', '12', '14', '15', '17', '19', '20', '29'] as const
/** Software families in the software section, with the name the page shows. */
export const REPORT_SOFTWARE = [
  { family: 'nutshell', label: 'Nutshell' },
  { family: 'cdk', label: 'cdk-mintd' },
] as const

const DAY_MS = 86_400_000
const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/

export function isReportMonth(s: string): boolean {
  return MONTH_RE.test(s)
}

/** UTC bounds of a month: [start, end). */
export function monthBounds(month: string): { start: Date; end: Date } {
  const m = MONTH_RE.exec(month)
  if (!m) throw new Error(`not a month: ${month}`)
  const y = Number(m[1]), mo = Number(m[2]) - 1
  return { start: new Date(Date.UTC(y, mo, 1)), end: new Date(Date.UTC(y, mo + 1, 1)) }
}

export function monthOf(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

export function previousMonth(month: string): string {
  const { start } = monthBounds(month)
  return monthOf(new Date(start.getTime() - DAY_MS))
}

export function nextMonth(month: string): string {
  return monthOf(monthBounds(month).end)
}

/** Every month from `from` to `to` inclusive (empty when from > to). */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = []
  for (let m = from; m <= to && out.length < 1200; m = nextMonth(m)) out.push(m)
  return out
}

/** The newest month that has ended at `now` (the month before now's month). */
export function lastClosedMonth(now: Date): string {
  return previousMonth(monthOf(now))
}

export function dayKeysOf(month: string): string[] {
  const { start, end } = monthBounds(month)
  const out: string[] = []
  for (let t = start.getTime(); t < end.getTime(); t += DAY_MS) out.push(new Date(t).toISOString().slice(0, 10))
  return out
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export function monthLabel(month: string): string {
  const m = MONTH_RE.exec(month)
  if (!m) return month
  return `${MONTH_NAMES[Number(m[2]) - 1]} ${m[1]}`
}
export function monthName(month: string): string {
  const m = MONTH_RE.exec(month)
  return m ? MONTH_NAMES[Number(m[2]) - 1]! : month
}

// ── Inputs ─────────────────────────────────────────────────────

export interface ReportMintInput { url: string; name: string; discoveredAt: Date | null; operatorKeys: ReadonlySet<string> }
export interface ReportDayInput { url: string; day: string; total: number; up: number; avgScore: number | null }
/** One run of consecutive failed probes (at least 2) inside the month; `end` = the first successful probe after it,
 *  null when the run reaches the month's last probe of that mint (still offline when the month closed). */
export interface ReportOfflineRunInput { url: string; start: Date; end: Date | null }
export interface ReportVersionInput { url: string; version: string; firstSeenAt: Date }
export interface ReportReviewInput { url: string; pubkey: string; rating: number | null; comment: string | null; createdAt: number }
export interface ReportPaymentInput { url: string; total: number; blamed: number; days: number; sent: number | null; received: number | null }

export interface MonthInputs {
  month: string
  frozenAt: Date
  methodologyVersion: number
  mints: readonly ReportMintInput[]
  days: readonly ReportDayInput[]
  /** Last stored Reliability Score of each mint inside the month. */
  lastScores: ReadonlyMap<string, number>
  offlineRuns: readonly ReportOfflineRunInput[]
  /** Every version row first seen before the month's end. */
  versions: readonly ReportVersionInput[]
  /** Declared NUT keys at the month's end; null = unknown (a merged change row could not be undone). */
  nutsAtEnd: ReadonlyMap<string, readonly string[] | null>
  /** Every stored review created before the month's end (unix seconds in createdAt). */
  reviews: readonly ReportReviewInput[]
  /** cashu.info long window ending on the month's last day; absent mint = no data. */
  payments: ReadonlyMap<string, ReportPaymentInput>
  /** Newest release line per family from OUR release catalog (software_versions) as of the month's end. Where it has a
   *  value it sets the "newest line"; the mints' own versions are only the fallback (audit run-5: two submitted mints
   *  reporting a made-up version could otherwise set it in the signed article). Absent = mints only (older inputs). */
  catalogNewest?: Readonly<Record<string, { major: number; minor: number }>>
  /** Month averages of each mint's score components (mint_score_daily, PARTS_MIN_DAYS or more days); absent mint = too few days. */
  scoreParts?: ReadonlyMap<string, Record<string, number>>
  prev: MonthlyReport | null
}

// ── Output ─────────────────────────────────────────────────────

export interface ReportMintRef { url: string; name: string }
export interface ReportPerMint {
  url: string
  name: string
  live: boolean
  uptimePct: number | null
  avgScore: number | null
  version: string | null
  nuts: string[] | null
  /** Share of the mint's payments that failed on it (payments window, PAYMENTS_MIN_TOTAL or more); absent before 2026-12-28. */
  failedPct?: number | null
  /** Month averages of the score components; absent without enough stored days (stored since 2026-12-20). */
  parts?: Record<string, number>
}
/** The month against the previous one over the SAME mints: those that answered in both. A plain difference of the two
 *  averages mostly shows which mints left them (November 2026: +5.4 pt of uptime, about 0 among the same mints). */
export interface SameMints {
  count: number
  uptimePct: number
  prevUptimePct: number
  at999: number
  prevAt999: number
  score: number | null
  prevScore: number | null
}
export interface MonthlyReport {
  formatVersion: number
  month: string
  start: string
  end: string
  frozenAt: string
  rebuilt: boolean
  methodologyVersion: number
  /** No frozen previous month: no comparisons. */
  baseline: boolean
  prevMonth: string | null
  summary: string
  network: {
    trackedCount: number
    liveCount: number
    silentCount: number
    avgUptimePct: number | null
    mintsAt999: number
    avgScore: number | null
    /** Mean daily uptime of the live mints that were probed that day, one per day of the month. */
    daily: Array<{ day: string; uptimePct: number | null }>
  }
  /** baseline / rebuilt: whether the previous report was itself a baseline / built from history (absent before 2026-12-01). */
  prev: { liveCount: number; avgUptimePct: number | null; mintsAt999: number; avgScore: number | null; paymentsFailedPct: number | null; baseline?: boolean; rebuilt?: boolean } | null
  /** Absent in a stored report frozen before 2026-12-28 (withDerivedFields fills it from both reports' perMint). */
  same?: SameMints | null
  joined: Array<ReportMintRef & { firstSeen: string; version: string | null; endScore: number | null; daysOnline: number }>
  wentQuiet: Array<ReportMintRef & { offlineSince: string; endScore: number | null }>
  offlineAtEnd: Array<ReportMintRef & { offlineSince: string }>
  cameBack: ReportMintRef[] | null
  movers: { rose: ReportMover[]; fell: ReportMover[]; total: number } | null
  outages: Array<ReportMintRef & { longestMs: number; startedAt: string; ongoing: boolean; daily: Array<number | null> }>
  software: {
    /** prevOnLine / prevTotal: the previous month on this same line. prevNewest: the previous month's own newest line of
     *  the family when it was another line (a new release line came out); the page then compares with it and shows no
     *  +/- on the same line. Absent in reports frozen before 2026-12-01. */
    lines: Array<{ label: string; line: string; onLine: number; total: number; prevOnLine: number | null; prevTotal: number | null; prevNewest?: { line: string; onLine: number; total: number } | null }>
    /** software: the family's display name ("Nutshell", "cdk-mintd"); absent in reports frozen before 2026-11-30
     *  (publicReport fills it from perMint). */
    /** at: null when only the versions at the two month ends are known (a report frozen before 2026-12-28 kept 12 upgrades). */
    upgrades: Array<ReportMintRef & { from: string; to: string; at: string | null; software?: string }>
    upgradesTotal: number
  }
  /** known: live mints whose NUT list at month end is known, the denominator of every count (absent in reports frozen
   *  before 2026-11-30; publicReport fills it from perMint). compared: mints live with a known NUT list in both this
   *  and the previous month; each change's delta is (gained - lost) among them, count is out of `known` (absent in
   *  reports frozen before 2026-12-01, whose deltas were plain count differences). */
  nuts: { counts: Record<string, number>; known?: number; compared?: number; changes: Array<{ nut: string; count: number; delta: number }> | null }
  reviews: { newCount: number; total: number; byMint: Array<ReportMintRef & { count: number }> }
  payments: {
    days: number
    from: string
    to: string
    total: number
    blamed: number
    failedPct: number | null
    rows: Array<ReportMintRef & { uptimePct: number | null; sent: number | null; received: number | null; total: number; blamed: number; failedPct: number }>
  } | null
  silentAllMonth: ReportMintRef[]
  facts: ReportFacts
  perMint: ReportPerMint[]
}
export interface ReportMover extends ReportMintRef {
  prevScore: number; score: number; delta: number; daily: Array<number | null>
  /** What stands beside the move: the uptime of both months, the share of failed payments, and the score components that
   *  moved (only when both months have them). */
  prevUptimePct?: number | null; uptimePct?: number | null; failedPct?: number | null; reasons?: ScoreReason[]
}
export interface ReportFacts {
  joined: number
  wentQuiet: number
  cameBack: number
  movers: number
  upgrades: number
  nutChanges: number
  uptimeChange: number
  paymentFailures: number
  total: number
}

// ── Helpers ────────────────────────────────────────────────────

const round1 = (n: number): number => Math.round(n * 10) / 10
const mean = (xs: readonly number[]): number | null => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length)
/** Uptime share in percent, two decimals, rounded down (99.999 % never shows as 100). */
const pctDown = (up: number, total: number): number => Math.floor((Math.min(up, total) / total) * 10000) / 100

function versionAt(rows: readonly ReportVersionInput[], at: number): string | null {
  let best: ReportVersionInput | null = null
  for (const r of rows) if (r.firstSeenAt.getTime() < at && (!best || r.firstSeenAt.getTime() >= best.firstSeenAt.getTime())) best = r
  return best ? best.version : null
}

function lineOf(version: string | null, family: string): string | null {
  if (!version) return null
  const { software, versionNumber } = splitVersionString(version)
  if (canonicalSoftwareName(software) !== family) return null
  const p = parseVersion(versionNumber)
  return p ? `${p.major}.${p.minor}` : null
}

/** Display name of a version string's software: the REPORT_SOFTWARE label, else the software part as given. */
export function softwareLabel(version: string): string {
  const { software } = splitVersionString(version)
  const fam = canonicalSoftwareName(software)
  return REPORT_SOFTWARE.find(s => s.family === fam)?.label ?? software
}

function shortVersion(version: string): string {
  // Only the number and a known pre-release word: anything else after it is the mint's free text, and this ends up in an
  // article signed by MintRadar (audit run-6, finding 14).
  const m = /^v?(\d{1,9}(?:\.\d{1,9}){1,3})(-(?:alpha|beta|rc|dev|pre)(?:[.-]?\d{1,4})?(?![0-9A-Za-z]))?/i.exec(splitVersionString(version).versionNumber.trim())
  return m ? `${m[1]}${m[2] ?? ''}` : 'unknown'
}

// ── The same mints in both months ──────────────────────────────

export function sameMints(cur: readonly ReportPerMint[], prev: readonly ReportPerMint[]): SameMints | null {
  const before = new Map(prev.filter(p => p.live && p.uptimePct !== null).map(p => [p.url, p]))
  const pairs = cur.flatMap(c => {
    const p = before.get(c.url)
    return c.live && c.uptimePct !== null && p ? [{ c, p }] : []
  })
  if (pairs.length === 0) return null
  const scored = pairs.filter(x => x.c.avgScore !== null && x.p.avgScore !== null)
  const score = mean(scored.map(x => x.c.avgScore!)), prevScore = mean(scored.map(x => x.p.avgScore!))
  return {
    count: pairs.length,
    uptimePct: round1(mean(pairs.map(x => x.c.uptimePct!))!),
    prevUptimePct: round1(mean(pairs.map(x => x.p.uptimePct!))!),
    at999: pairs.filter(x => x.c.uptimePct! >= 99.9).length,
    prevAt999: pairs.filter(x => x.p.uptimePct! >= 99.9).length,
    score: score === null ? null : Math.round(score),
    prevScore: prevScore === null ? null : Math.round(prevScore),
  }
}

/** What a report frozen before 2026-12-28 left out of its lists (it kept 3 movers each way and 12 upgrades), from both months'
 *  per-mint rows: the scores and versions are exact, the daily line and the upgrade's date are not known. */
function completeLists(r: MonthlyReport, prev: MonthlyReport): Pick<MonthlyReport, 'movers' | 'software'> {
  const before = new Map(prev.perMint.filter(m => m.live).map(m => [m.url, m]))
  const listed = new Set([...(r.movers?.rose ?? []), ...(r.movers?.fell ?? [])].map(m => m.url))
  const upgraded = new Set(r.software.upgrades.map(u => u.url))
  const movers: ReportMover[] = [], upgrades: MonthlyReport['software']['upgrades'] = []
  for (const c of r.perMint) {
    const p = before.get(c.url)
    if (!c.live || !p) continue
    if (!listed.has(c.url) && c.avgScore !== null && p.avgScore !== null && Math.abs(c.avgScore - p.avgScore) >= MOVER_THRESHOLD) {
      movers.push({ url: c.url, name: c.name, prevScore: p.avgScore, score: c.avgScore, delta: c.avgScore - p.avgScore, daily: [] })
    }
    if (upgraded.has(c.url) || !c.version || !p.version) continue
    const a = splitVersionString(p.version), b = splitVersionString(c.version)
    const family = canonicalSoftwareName(a.software)
    if (family && family === canonicalSoftwareName(b.software) && compareMintVersionNumbers(b.versionNumber, a.versionNumber) > 0) {
      upgrades.push({ url: c.url, name: c.name, from: shortVersion(p.version), to: shortVersion(c.version), at: null, software: softwareLabel(c.version) })
    }
  }
  const byMove = (a: ReportMover, b: ReportMover) => Math.abs(b.delta) - Math.abs(a.delta) || a.name.localeCompare(b.name)
  return {
    movers: r.movers && {
      ...r.movers,
      rose: [...r.movers.rose, ...movers.filter(m => m.delta > 0)].sort(byMove),
      fell: [...r.movers.fell, ...movers.filter(m => m.delta < 0)].sort(byMove),
    },
    software: { ...r.software, upgrades: [...r.software.upgrades, ...upgrades.sort((a, b) => a.name.localeCompare(b.name))] },
  }
}

/** The fields that need both months' per-mint rows: `same`, and what stands beside each mover. */
function compared(r: MonthlyReport, prev: MonthlyReport): Pick<MonthlyReport, 'same' | 'movers'> {
  const cur = new Map(r.perMint.map(m => [m.url, m]))
  const before = new Map(prev.perMint.map(m => [m.url, m]))
  const paid = new Map((r.payments?.rows ?? []).map(p => [p.url, p.failedPct]))
  const beside = (m: ReportMover): ReportMover => {
    const c = cur.get(m.url), p = before.get(m.url)
    const reasons = scoreReasons(p?.parts ?? null, c?.parts ?? null)
    return {
      ...m, prevUptimePct: p?.uptimePct ?? null, uptimePct: c?.uptimePct ?? null,
      failedPct: c?.failedPct ?? paid.get(m.url) ?? null, ...(reasons.length > 0 ? { reasons } : {}),
    }
  }
  return {
    same: sameMints(r.perMint, prev.perMint),
    movers: r.movers && { ...r.movers, rose: r.movers.rose.map(beside), fell: r.movers.fell.map(beside) },
  }
}

// ── Build ──────────────────────────────────────────────────────

export function buildMonthlyReport(input: MonthInputs): MonthlyReport {
  const { month, prev } = input
  const { start, end } = monthBounds(month)
  const startMs = start.getTime(), endMs = end.getTime()
  const dayKeys = dayKeysOf(month)
  const dayIndex = new Map(dayKeys.map((d, i) => [d, i]))
  const mints = input.mints.filter(m => !isTestMint(m.url))
  const mintByUrl = new Map(mints.map(m => [m.url, m]))
  const ref = (url: string): ReportMintRef => ({ url, name: mintByUrl.get(url)?.name ?? url })

  // Per-mint day rows.
  const perDay = new Map<string, Array<ReportDayInput | null>>()
  for (const d of input.days) {
    if (!mintByUrl.has(d.url)) continue
    const i = dayIndex.get(d.day)
    if (i === undefined || !(d.total > 0)) continue
    let arr = perDay.get(d.url)
    if (!arr) { arr = Array<ReportDayInput | null>(dayKeys.length).fill(null); perDay.set(d.url, arr) }
    arr[i] = d
  }

  interface Acc { url: string; total: number; up: number; uptimePct: number; live: boolean; daysOnline: number; avgScore: number | null; dailyUptime: Array<number | null>; dailyScore: Array<number | null> }
  const acc = new Map<string, Acc>()
  for (const [url, arr] of perDay) {
    let total = 0, up = 0, daysOnline = 0
    const scores: number[] = []
    for (const d of arr) {
      if (!d) continue
      total += d.total; up += d.up
      if (d.up > 0) daysOnline++
      if (d.avgScore != null && Number.isFinite(d.avgScore)) scores.push(d.avgScore)
    }
    if (total === 0) continue
    const avg = mean(scores)
    acc.set(url, {
      url, total, up, uptimePct: pctDown(up, total), live: up > 0, daysOnline,
      avgScore: avg === null ? null : Math.round(avg),
      dailyUptime: arr.map(d => (d ? pctDown(d.up, d.total) : null)),
      dailyScore: arr.map(d => (d && d.avgScore != null ? Math.round(d.avgScore) : null)),
    })
  }
  const tracked = [...acc.values()]
  const live = tracked.filter(a => a.live)
  const liveSet = new Set(live.map(a => a.url))
  const silent = tracked.filter(a => !a.live)

  // Network.
  const avgUptime = mean(live.map(a => a.uptimePct))
  const avgScore = mean(live.map(a => a.avgScore).filter((s): s is number => s !== null))
  const daily = dayKeys.map((day, i) => {
    const vals = live.map(a => a.dailyUptime[i]).filter((v): v is number => v != null)
    const m = mean(vals)
    return { day, uptimePct: m === null ? null : round1(m) }
  })
  const network = {
    trackedCount: tracked.length,
    liveCount: live.length,
    silentCount: silent.length,
    avgUptimePct: avgUptime === null ? null : round1(avgUptime),
    mintsAt999: live.filter(a => a.uptimePct >= 99.9).length,
    avgScore: avgScore === null ? null : Math.round(avgScore),
    daily,
  }

  // Offline runs: longest per mint, and the trailing run (ongoing at the month's close).
  const longest = new Map<string, { ms: number; start: Date; ongoing: boolean }>()
  const trailing = new Map<string, Date>()
  for (const r of input.offlineRuns) {
    if (!liveSet.has(r.url)) continue
    const endAt = r.end ? r.end.getTime() : endMs
    const ms = Math.max(0, endAt - Math.max(r.start.getTime(), startMs))
    const cur = longest.get(r.url)
    if (!cur || ms > cur.ms) longest.set(r.url, { ms, start: r.start, ongoing: r.end === null })
    if (r.end === null) trailing.set(r.url, r.start)
  }

  // Joined, went quiet, offline at the end, came back.
  const lastScore = (url: string): number | null => input.lastScores.get(url) ?? null
  const joined = mints
    .filter(m => m.discoveredAt && m.discoveredAt.getTime() >= startMs && m.discoveredAt.getTime() < endMs && liveSet.has(m.url))
    .sort((a, b) => a.discoveredAt!.getTime() - b.discoveredAt!.getTime())
    .map(m => ({
      ...ref(m.url),
      firstSeen: m.discoveredAt!.toISOString(),
      version: versionAt(input.versions.filter(v => v.url === m.url), endMs),
      endScore: lastScore(m.url),
      daysOnline: acc.get(m.url)?.daysOnline ?? 0,
    }))
  const wentQuiet: MonthlyReport['wentQuiet'] = []
  const offlineAtEnd: MonthlyReport['offlineAtEnd'] = []
  for (const [url, since] of [...trailing].sort((a, b) => a[1].getTime() - b[1].getTime())) {
    if (endMs - since.getTime() >= QUIET_DAYS * DAY_MS) wentQuiet.push({ ...ref(url), offlineSince: since.toISOString(), endScore: lastScore(url) })
    else offlineAtEnd.push({ ...ref(url), offlineSince: since.toISOString() })
  }
  const prevLive = prev ? new Set(prev.perMint.filter(p => p.live).map(p => p.url)) : null
  const prevKnown = prev ? new Set(prev.perMint.map(p => p.url)) : null
  // Live last month, silent all of this one: it went quiet between the two reports. The previous report named it as
  // "offline at month end" (shorter than QUIET_DAYS then) or not at all; one it already listed as quiet is not repeated.
  if (prev && prevLive) {
    const prevQuiet = new Set(prev.wentQuiet.map(q => q.url))
    const prevOffSince = new Map(prev.offlineAtEnd.map(o => [o.url, o.offlineSince]))
    const extra = silent
      .filter(a => prevLive.has(a.url) && !prevQuiet.has(a.url))
      .map(a => ({ ...ref(a.url), offlineSince: prevOffSince.get(a.url) ?? start.toISOString(), endScore: lastScore(a.url) }))
    wentQuiet.push(...extra)
    wentQuiet.sort((a, b) => a.offlineSince.localeCompare(b.offlineSince) || a.name.localeCompare(b.name))
  }
  // Came back: silent all of the previous month (tracked, no successful probe), live now.
  const cameBack = prev && prevLive && prevKnown
    ? live.filter(a => prevKnown.has(a.url) && !prevLive.has(a.url)).map(a => ref(a.url))
    : null

  // Movers (month means, M1).
  let movers: MonthlyReport['movers'] = null
  if (prev) {
    const prevScore = new Map(prev.perMint.filter(p => p.live && p.avgScore !== null).map(p => [p.url, p.avgScore as number]))
    const all: ReportMover[] = []
    for (const a of live) {
      const p = prevScore.get(a.url)
      if (p === undefined || a.avgScore === null) continue
      const delta = a.avgScore - p
      if (Math.abs(delta) >= MOVER_THRESHOLD) all.push({ ...ref(a.url), prevScore: p, score: a.avgScore, delta, daily: a.dailyScore })
    }
    movers = {
      rose: all.filter(m => m.delta > 0).sort((a, b) => b.delta - a.delta || a.name.localeCompare(b.name)),
      fell: all.filter(m => m.delta < 0).sort((a, b) => a.delta - b.delta || a.name.localeCompare(b.name)),
      total: all.length,
    }
  }

  // Longest outages (live mints only).
  const outages = [...longest]
    .filter(([, o]) => o.ms > 0)
    .sort((a, b) => b[1].ms - a[1].ms || a[0].localeCompare(b[0]))
    .slice(0, OUTAGES_TOP_N)
    .map(([url, o]) => ({ ...ref(url), longestMs: o.ms, startedAt: o.start.toISOString(), ongoing: o.ongoing, daily: acc.get(url)!.dailyUptime }))

  // Software: version at the month's end per live mint, the newest release line among them, upgrades in the month.
  const versionsByUrl = new Map<string, ReportVersionInput[]>()
  for (const v of input.versions) {
    if (!mintByUrl.has(v.url)) continue
    const list = versionsByUrl.get(v.url) ?? []
    list.push(v)
    versionsByUrl.set(v.url, list)
  }
  const endVersion = new Map<string, string | null>()
  for (const a of live) endVersion.set(a.url, versionAt(versionsByUrl.get(a.url) ?? [], endMs))
  const newest = { ...newestStableByFamily(live.map(a => endVersion.get(a.url))), ...(input.catalogNewest ?? {}) }
  const prevVersion = new Map(prev ? prev.perMint.filter(p => p.live).map(p => [p.url, p.version]) : [])
  const lines: MonthlyReport['software']['lines'] = []
  for (const { family, label } of REPORT_SOFTWARE) {
    const nv = newest[family]
    if (!nv) continue
    const line = `${nv.major}.${nv.minor}`
    const fam = live.filter(a => {
      const v = endVersion.get(a.url)
      return v != null && canonicalSoftwareName(splitVersionString(v).software) === family
    })
    const onLine = fam.filter(a => lineOf(endVersion.get(a.url) ?? null, family) === line).length
    let prevOnLine: number | null = null, prevTotal: number | null = null
    if (prev) {
      const pf = [...prevVersion].filter(([, v]) => v !== null && canonicalSoftwareName(splitVersionString(v).software) === family)
      prevTotal = pf.length
      prevOnLine = pf.filter(([, v]) => lineOf(v, family) === line).length
    }
    const pl = prev?.software.lines.find(x => x.label === label) ?? null
    const prevNewest = prev ? (pl && pl.line !== line ? { line: pl.line, onLine: pl.onLine, total: pl.total } : null) : null
    lines.push({ label, line, onLine, total: fam.length, prevOnLine, prevTotal, prevNewest })
  }
  const upgrades: MonthlyReport['software']['upgrades'] = []
  for (const a of live) {
    // One line per mint, from its first version of the month to its last, so one mint cannot fill the list.
    const own: MonthlyReport['software']['upgrades'] = []
    const rows = [...(versionsByUrl.get(a.url) ?? [])].sort((x, y) => x.firstSeenAt.getTime() - y.firstSeenAt.getTime())
    for (let i = 1; i < rows.length; i++) {
      const cur = rows[i]!, before = rows[i - 1]!
      const t = cur.firstSeenAt.getTime()
      if (t < startMs || t >= endMs) continue
      const f1 = canonicalSoftwareName(splitVersionString(before.version).software)
      const f2 = canonicalSoftwareName(splitVersionString(cur.version).software)
      if (!f1 || f1 !== f2) continue
      if (compareMintVersionNumbers(splitVersionString(cur.version).versionNumber, splitVersionString(before.version).versionNumber) <= 0) continue
      own[0] = { ...ref(a.url), from: own[0]?.from ?? shortVersion(before.version), to: shortVersion(cur.version), at: cur.firstSeenAt.toISOString(), software: softwareLabel(cur.version) }
    }
    upgrades.push(...own)
  }
  upgrades.sort((x, y) => x.at!.localeCompare(y.at!))

  // NUTs at the month's end, live mints with a known set.
  const counts: Record<string, number> = {}
  for (const k of REPORT_NUT_KEYS) counts[k] = 0
  let nutsKnown = 0
  for (const a of live) {
    const set = input.nutsAtEnd.get(a.url)
    if (!set) continue
    nutsKnown++
    for (const k of set) if (k in counts) counts[k] = (counts[k] ?? 0) + 1
  }
  // Changes among the same mints: live with a known NUT list in both months.
  let nutsCompared: number | undefined
  let nutChanges: MonthlyReport['nuts']['changes'] = null
  if (prev) {
    const prevNuts = new Map(prev.perMint.filter(p => p.live && p.nuts !== null).map(p => [p.url, new Set(p.nuts!)]))
    const delta: Record<string, number> = {}
    for (const k of REPORT_NUT_KEYS) delta[k] = 0
    nutsCompared = 0
    for (const a of live) {
      const now = input.nutsAtEnd.get(a.url)
      const before = prevNuts.get(a.url)
      if (!now || !before) continue
      nutsCompared++
      const nowSet = new Set(now)
      for (const k of REPORT_NUT_KEYS) delta[k]! += (nowSet.has(k) ? 1 : 0) - (before.has(k) ? 1 : 0)
    }
    nutChanges = REPORT_NUT_KEYS.map(k => ({ nut: k, count: counts[k] ?? 0, delta: delta[k] ?? 0 }))
      .filter(c => c.delta !== 0)
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || Number(a.nut) - Number(b.nut))
  }

  // Reviews (the counting rule of reviewsSync.ts: empty events and the operator's own reviews do not count).
  const counted = input.reviews.filter(r => {
    if (!mintByUrl.has(r.url)) return false
    if (r.rating === null && (r.comment ?? '').trim() === '') return false
    return !mintByUrl.get(r.url)!.operatorKeys.has(r.pubkey.toLowerCase())
  })
  const startSec = startMs / 1000, endSec = endMs / 1000
  const newReviews = counted.filter(r => r.createdAt >= startSec && r.createdAt < endSec)
  const byMintCount = new Map<string, number>()
  for (const r of newReviews) byMintCount.set(r.url, (byMintCount.get(r.url) ?? 0) + 1)
  const reviews = {
    newCount: newReviews.length,
    total: counted.filter(r => r.createdAt < endSec).length,
    byMint: [...byMintCount].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([url, count]) => ({ ...ref(url), count })),
  }

  // Payments (cashu.info attribution, live mints with enough payments).
  let payments: MonthlyReport['payments'] = null
  const pay = [...input.payments.values()].filter(p => mintByUrl.has(p.url) && p.total > 0)
  if (pay.length > 0) {
    const days = Math.max(...pay.map(p => p.days))
    const total = pay.reduce((s, p) => s + p.total, 0)
    const blamed = pay.reduce((s, p) => s + Math.min(p.blamed, p.total), 0)
    const rows = pay
      .filter(p => liveSet.has(p.url) && p.total >= PAYMENTS_MIN_TOTAL && p.blamed > 0)
      .map(p => ({
        ...ref(p.url), uptimePct: acc.get(p.url)?.uptimePct ?? null, sent: p.sent, received: p.received,
        total: p.total, blamed: Math.min(p.blamed, p.total), failedPct: Math.round((Math.min(p.blamed, p.total) / p.total) * 100),
      }))
      .sort((a, b) => b.blamed - a.blamed || b.failedPct - a.failedPct || a.name.localeCompare(b.name))
      .slice(0, PAYMENTS_TOP_N)
    payments = {
      days,
      from: new Date(endMs - days * DAY_MS).toISOString().slice(0, 10),
      to: new Date(endMs - DAY_MS).toISOString().slice(0, 10),
      total, blamed, failedPct: total > 0 ? round1((blamed / total) * 100) : null, rows,
    }
  }

  const failedPctOf = (url: string): number | null => {
    const p = input.payments.get(url)
    return p && p.total >= PAYMENTS_MIN_TOTAL ? Math.round((Math.min(p.blamed, p.total) / p.total) * 100) : null
  }
  const perMint: ReportPerMint[] = tracked.map(a => {
    const parts = input.scoreParts?.get(a.url)
    return {
      url: a.url, name: ref(a.url).name, live: a.live, uptimePct: a.uptimePct, avgScore: a.avgScore,
      version: a.live ? endVersion.get(a.url) ?? null : null,
      nuts: a.live ? (input.nutsAtEnd.get(a.url) ? [...input.nutsAtEnd.get(a.url)!] : null) : null,
      failedPct: failedPctOf(a.url),
      ...(parts ? { parts } : {}),
    }
  }).sort((a, b) => a.url.localeCompare(b.url))
  const same = prev ? sameMints(perMint, prev.perMint) : null

  // Facts (the rule behind the Nostr article and the Stats card).
  const factsJoined = joined.filter(j => j.daysOnline >= JOINED_FACT_DAYS).length
  const facts: ReportFacts = {
    joined: factsJoined,
    wentQuiet: wentQuiet.length,
    cameBack: cameBack?.length ?? 0,
    movers: movers?.total ?? 0,
    upgrades: upgrades.length >= UPGRADES_FACT_MIN ? upgrades.length : 0,
    nutChanges: nutChanges ? nutChanges.filter(c => Math.abs(c.delta) >= NUT_CHANGE_FACT_MIN).length : 0,
    uptimeChange: same && Math.abs(round1(same.uptimePct - same.prevUptimePct)) >= UPTIME_CHANGE_FACT_PT ? 1 : 0,
    paymentFailures: payments ? payments.rows.filter(r => r.failedPct >= PAYMENT_FAILURE_FACT_SHARE).length : 0,
    total: 0,
  }
  facts.total = facts.joined + facts.wentQuiet + facts.cameBack + facts.movers + facts.upgrades + facts.nutChanges + facts.uptimeChange + facts.paymentFailures

  const report: MonthlyReport = {
    formatVersion: REPORT_FORMAT_VERSION,
    month,
    start: start.toISOString(),
    end: end.toISOString(),
    frozenAt: input.frozenAt.toISOString(),
    // Frozen more than a day after the month closed: built later from the stored history, not at the close.
    rebuilt: input.frozenAt.getTime() - endMs > DAY_MS,
    methodologyVersion: input.methodologyVersion,
    baseline: prev === null,
    prevMonth: prev ? prev.month : null,
    summary: '',
    network,
    prev: prev ? {
      liveCount: prev.network.liveCount, avgUptimePct: prev.network.avgUptimePct, mintsAt999: prev.network.mintsAt999,
      avgScore: prev.network.avgScore, paymentsFailedPct: prev.payments?.failedPct ?? null,
      baseline: prev.baseline, rebuilt: prev.rebuilt,
    } : null,
    same,
    joined,
    wentQuiet,
    offlineAtEnd,
    cameBack,
    movers,
    outages,
    software: { lines, upgrades, upgradesTotal: upgrades.length },
    nuts: { counts, known: nutsKnown, ...(nutsCompared !== undefined ? { compared: nutsCompared } : {}), changes: nutChanges },
    reviews,
    payments,
    silentAllMonth: silent.map(a => ref(a.url)).sort((a, b) => a.name.localeCompare(b.name)),
    facts,
    perMint,
  }
  if (prev) Object.assign(report, compared(report, prev))
  report.summary = reportSummary(report)
  return report
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

/** One sentence for the page head, the Nostr summary and the archive list. */
export function reportSummary(r: MonthlyReport): string {
  const name = monthName(r.month)
  const parts: string[] = []
  parts.push(`${plural(r.network.liveCount, 'mint', 'mints')} answered in ${name}`)
  const tail: string[] = []
  if (r.network.avgUptimePct !== null) tail.push(`live mints averaged ${r.network.avgUptimePct}% uptime`)
  if (r.joined.length > 0) tail.push(`${plural(r.joined.length, 'new mint', 'new mints')} joined`)
  if (r.wentQuiet.length > 0) {
    tail.push(r.wentQuiet.length === 1
      ? `${defangUrls(r.wentQuiet[0]!.name)} went quiet`
      : `${r.wentQuiet.length} mints went quiet`)
  }
  const top = r.software.lines[0]
  if (top) tail.push(`${top.onLine} of ${top.total} ${top.label} mints run ${top.line}`)
  if (tail.length === 0) return `${parts[0]}.`
  const last = tail.pop()!
  const body = tail.length > 0 ? `${tail.join(', ')} and ${last}` : last
  return `${parts[0]}. ${body.charAt(0).toUpperCase()}${body.slice(1)}.`
}

/** The public form of a report: the per-mint table is internal (it feeds the next month's comparison). */
/** A stored report with the fields added after it was frozen filled in from its own per-mint rows (the page and the
 *  article both read this form). `prev` = the stored previous month, for the comparison over the same mints. */
export function withDerivedFields(r: MonthlyReport, prev: MonthlyReport | null = null): MonthlyReport {
  let out = r
  if (r.same === undefined && !r.baseline && prev && Array.isArray(r.perMint) && Array.isArray(prev.perMint)) {
    const full = { ...r, ...completeLists(r, prev) }
    out = { ...full, ...compared(full, prev) }
  }
  // Reports frozen before nuts.known existed: the same count, from the stored per-mint rows.
  if (r.nuts.known === undefined && Array.isArray(r.perMint)) {
    out = { ...out, nuts: { ...out.nuts, known: r.perMint.filter(m => m.live && m.nuts !== null).length } }
  }
  // ... and before upgrades carried their software: the mint's version at month end names it (an upgrade never
  // crosses families).
  if (Array.isArray(r.perMint) && out.software.upgrades.some(u => u.software === undefined)) {
    const endVersion = new Map(r.perMint.map(m => [m.url, m.version]))
    out = {
      ...out,
      software: {
        ...out.software,
        upgrades: out.software.upgrades.map(u => {
          if (u.software !== undefined) return u
          const v = endVersion.get(u.url)
          return v ? { ...u, software: softwareLabel(v) } : u
        }),
      },
    }
  }
  return out
}

export function publicReport(r: MonthlyReport, prev: MonthlyReport | null = null): Omit<MonthlyReport, 'perMint'> {
  const rest: Partial<MonthlyReport> = { ...withDerivedFields(r, prev) }
  delete rest.perMint
  return rest as Omit<MonthlyReport, 'perMint'>
}
