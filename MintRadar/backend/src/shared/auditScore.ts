// Audit reliability score (the 25%-weight "audit" component of Reliability Score).
//
// This is the shared source of truth for both the server-side Reliability Score computation
// (prober.ts's computeServerReliabilityScore, run on every probe cycle) and the frontend's
// client-side Reliability Score Breakdown display (MintDetail.tsx, ComparisonModal.tsx) — the
// two must always agree on the same mint's audit component. The frontend cannot import this
// file directly (separate npm package, no workspace set up between backend/ and the frontend),
// so src/utils/auditScore.ts is a manually-synced copy — if you change the logic here, mirror
// the change there too (src/__tests__/sharedModules.test.ts compares both on one table).
//
// Source: the stored cashu.info per-mint detail (auditCzDetail.ts), 7-day window. The input is
// the number of swaps whose failure cashu.info attributes to the mint itself (`errorsBlamed`)
// over all swaps of the window (`swaps7d.all.total`), copied onto mints.audit_cz_blamed /
// audit_cz_total / audit_cz_fetched_at by the detail cron. audit.8333.space data is NOT used here
// (it stays stored and shown on the Audit tab only).

/** Fewer swaps than this in the 7-day window = not enough data, neutral. */
export const AUDIT_MIN_SAMPLES = 10
/** A stored detail older than this (hours since its fetched_at) is not scored, neutral. */
export const AUDIT_MAX_AGE_HOURS = 168
/** The value for "no usable audit data": the middle of the 0-25 range. */
export const AUDIT_NEUTRAL = 12.5

export type AuditDataState = 'scored' | 'no-data' | 'too-few' | 'too-old'

/**
 * The long window (methodology 8): the sum of up to four 7-day totals that do not overlap, each stored at the
 * start of a UTC day 7 days apart (auditCzDetail.ts, mints.audit_cz_long_*). `days` is 7, 14, 21 or 28: how much
 * history the sum covers. With 7 days it holds nothing the 7-day window does not, and is ignored.
 */
export interface AuditLongWindow {
  blamed: number | null | undefined
  total: number | null | undefined
  days: number | null | undefined
  /** Withdrawals tried in the window and how many went through (methodology 16); absent or null = not known. */
  withdrawals?: number | null | undefined
  withdrawalsOk?: number | null | undefined
}

/** Most days the long window covers. */
export const AUDIT_LONG_WINDOW_DAYS = 28

function usableLong(long: AuditLongWindow | null | undefined): { blamed: number; total: number } | null {
  if (!long) return null
  const { blamed, total, days } = long
  if (typeof total !== 'number' || typeof blamed !== 'number' || typeof days !== 'number') return null
  if (!Number.isFinite(total) || !Number.isFinite(blamed) || total < 0 || blamed < 0) return null
  if (days <= 7 || total < AUDIT_MIN_SAMPLES) return null
  return { blamed, total }
}

function band(blamed: number, total: number): number {
  const errorRate = Math.min(blamed, total) / total
  if (errorRate === 0) return 25
  if (errorRate < 0.01) return 20
  if (errorRate < 0.05) return 15
  if (errorRate < 0.15) return 10
  // Methodology 12: from 30 % of swaps failing on the mint's side the part gives nothing.
  if (errorRate < AUDIT_ZERO_FROM_RATE) return 5
  return 0
}

/** Methodology 12: an error rate at or above this scores 0 audit points (below it, 15 % and up scores 5). */
export const AUDIT_ZERO_FROM_RATE = 0.3
/** Methodology 12: when MORE than this share of the swaps of a window failed on the mint's side, the whole score is capped. */
export const AUDIT_FAILING_SHARE = 0.5
/** The ceiling for a mint where most swaps fail (methodology 12: 49; since 15: 39, the top of the "Low" band). */
export const AUDIT_FAILING_CAP = 39

/** The swaps that trigger the cap and the days they cover; `withdrawals`: these are withdrawals and none went through. */
export interface AuditFailingWindow { blamed: number; total: number; days: number; withdrawals?: true }

/**
 * Methodology 12: the window in which more than AUDIT_FAILING_SHARE of at least AUDIT_MIN_SAMPLES swaps failed on the
 * mint's side; null when there is none. A mint where most swaps fail is not "Moderate" because its uptime and NUTs are
 * fine, so the whole score is then capped at AUDIT_FAILING_CAP. Methodology 15: the long window (up to 28 days) counts
 * too, so a mint with too few swaps in 7 days, or one better week, does not lose the cap. The 7-day window is named first.
 */
export function auditFailingWindow(
  blamed: number | null | undefined,
  total: number | null | undefined,
  fetchedAt: string | Date | null | undefined,
  now: number = Date.now(),
  long?: AuditLongWindow | null,
): AuditFailingWindow | null {
  if (auditDataState(blamed, total, fetchedAt, now, long) !== 'scored') return null
  const l = usableLong(long)
  const windows: AuditFailingWindow[] = [
    { blamed: blamed as number, total: total as number, days: 7 },
    ...(l ? [{ blamed: l.blamed, total: l.total, days: long?.days as number }] : []),
  ]
  for (const w of windows) {
    const failed = Math.min(w.blamed, w.total)
    if (w.total >= AUDIT_MIN_SAMPLES && failed / w.total > AUDIT_FAILING_SHARE) return { ...w, blamed: failed }
  }
  // Methodology 16: a mint nobody could withdraw from is capped too, however many deposits worked. At least AUDIT_MIN_SAMPLES
  // withdrawals tried in the long window, none through, and at least as many failures there blamed on the mint itself.
  const wd = long?.withdrawals
  if (l && typeof wd === 'number' && wd >= AUDIT_MIN_SAMPLES && long?.withdrawalsOk === 0 && l.blamed >= AUDIT_MIN_SAMPLES) {
    return { blamed: wd, total: wd, days: long.days as number, withdrawals: true }
  }
  return null
}

/** True when the cap applies (auditFailingWindow). */
export function auditFailingCapApplies(
  blamed: number | null | undefined,
  total: number | null | undefined,
  fetchedAt: string | Date | null | undefined,
  now: number = Date.now(),
  long?: AuditLongWindow | null,
): boolean {
  return auditFailingWindow(blamed, total, fetchedAt, now, long) !== null
}

function toMs(fetchedAt: string | Date | null | undefined): number | null {
  if (fetchedAt === null || fetchedAt === undefined) return null
  const t = fetchedAt instanceof Date ? fetchedAt.getTime() : new Date(fetchedAt).getTime()
  return Number.isFinite(t) ? t : null
}

/** Age of the stored detail in hours; 0 for a timestamp in the future; null when missing/unparseable. */
export function auditAgeHours(fetchedAt: string | Date | null | undefined, now: number = Date.now()): number | null {
  const t = toMs(fetchedAt)
  return t === null ? null : Math.max(0, (now - t) / 3_600_000)
}

/** Why the audit component is (or is not) scored. 'no-data' covers null/non-finite/negative inputs and a missing timestamp. */
export function auditDataState(
  blamed: number | null | undefined,
  total: number | null | undefined,
  fetchedAt: string | Date | null | undefined,
  now: number = Date.now(),
  long?: AuditLongWindow | null,
): AuditDataState {
  if (typeof total !== 'number' || typeof blamed !== 'number') return 'no-data'
  if (!Number.isFinite(total) || !Number.isFinite(blamed) || total < 0 || blamed < 0) return 'no-data'
  const age = auditAgeHours(fetchedAt, now)
  if (age === null) return 'no-data'
  if (age > AUDIT_MAX_AGE_HOURS) return 'too-old'
  // Too few swaps in 7 days is still scored when the long window holds enough of them.
  if (total < AUDIT_MIN_SAMPLES && !usableLong(long)) return 'too-few'
  return 'scored'
}

/**
 * The 0-25 audit component: the WORSE of the 7-day band and the long-window band (methodology 8), so a fresh
 * failure counts at once and an old one keeps counting for up to 28 days. A window with fewer than
 * AUDIT_MIN_SAMPLES swaps has no band; with no band at all the part is neutral. blamed greater than total is
 * clamped to total.
 */
export function auditComponent(
  blamed: number | null | undefined,
  total: number | null | undefined,
  fetchedAt: string | Date | null | undefined,
  now: number = Date.now(),
  long?: AuditLongWindow | null,
): number {
  if (auditDataState(blamed, total, fetchedAt, now, long) !== 'scored') return AUDIT_NEUTRAL
  const l = usableLong(long)
  const shortBand = (total as number) >= AUDIT_MIN_SAMPLES ? band(blamed as number, total as number) : null
  const longBand = l ? band(l.blamed, l.total) : null
  if (shortBand === null) return longBand as number
  return longBand === null ? shortBand : Math.min(shortBand, longBand)
}

/**
 * Methodology 13: our own quote check (backend quoteCheck.ts, once a day per mint: an unpaid Lightning deposit quote and,
 * if offered, a withdrawal quote for it; no sats move) stands in for the audit part when cashu.info has nothing usable
 * ('no-data' or 'too-old'). It shows the mint answers payment requests, not that payments go through, so it can earn at
 * most QUOTE_FALLBACK_MAX of the 25 points. Fewer than QUOTE_MIN_CHECKS quotes in 7 days: no fallback (neutral as before).
 */
export const QUOTE_FALLBACK_MAX = 18
export const QUOTE_MIN_CHECKS = 5
/** Days of quote checks the fallback counts. */
export const QUOTE_WINDOW_DAYS = 7

/** Quotes asked in the last QUOTE_WINDOW_DAYS and how many the mint answered. */
export interface QuoteChecks {
  ok: number | null | undefined
  total: number | null | undefined
}

/** 0-18 from the share of unanswered quotes (0 → 18, under 10 % → 12, under 30 % → 6, else 0); null when not enough checks. */
export function quoteFallbackPoints(quotes: QuoteChecks | null | undefined): number | null {
  if (!quotes) return null
  const { ok, total } = quotes
  if (typeof ok !== 'number' || typeof total !== 'number' || !Number.isFinite(ok) || !Number.isFinite(total) || ok < 0) return null
  if (total < QUOTE_MIN_CHECKS) return null
  const failed = (total - Math.min(ok, total)) / total
  if (failed === 0) return QUOTE_FALLBACK_MAX
  if (failed < 0.1) return 12
  if (failed < 0.3) return 6
  return 0
}

/** True when the audit part comes from the quote check: cashu.info has no usable data and the check has enough quotes. */
export function quoteFallbackApplies(
  blamed: number | null | undefined,
  total: number | null | undefined,
  fetchedAt: string | Date | null | undefined,
  now: number,
  long: AuditLongWindow | null | undefined,
  quotes: QuoteChecks | null | undefined,
): boolean {
  const state = auditDataState(blamed, total, fetchedAt, now, long)
  return (state === 'no-data' || state === 'too-old') && quoteFallbackPoints(quotes) !== null
}

/** The audit part with the methodology 13 fallback: the quote check's points when it applies, else auditComponent. */
export function auditPartPoints(
  blamed: number | null | undefined,
  total: number | null | undefined,
  fetchedAt: string | Date | null | undefined,
  now: number,
  long: AuditLongWindow | null | undefined,
  quotes: QuoteChecks | null | undefined,
  ongoingOutage: boolean = false,
): number {
  if (quoteFallbackApplies(blamed, total, fetchedAt, now, long, quotes)) return quoteFallbackPoints(quotes) as number
  // Methodology 14: a mint that is down right now earns no neutral half-credit for audit data that is missing or too
  // old (the data went stale BECAUSE it is down); data that is still scored, and the quote check, count as before.
  if (ongoingOutage && auditDataState(blamed, total, fetchedAt, now, long) !== 'scored') return 0
  return auditComponent(blamed, total, fetchedAt, now, long)
}
