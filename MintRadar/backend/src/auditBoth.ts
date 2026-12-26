// Methodology 17: the audit part of the Reliability Score reads BOTH audits, cashu.info (mints.audit_cz_*) and IMF
// (mints.audit_imf, auditImf.ts). Their swaps are different payments, so the two are added up, window by window: the last
// 7 days and up to 28 days. The bands, the minimum of 10 swaps and the caps of shared/auditScore.ts then apply to the sums.
//
// One function for the score (prober.ts) and for what the website shows beside it (`auditBoth` of /api/mints/known,
// knownMintsSnapshot.ts) and in the wallet API (walletApi.ts), so the numbers shown are the ones behind the points.
import { AUDIT_MIN_SAMPLES, auditAgeHours, AUDIT_MAX_AGE_HOURS, auditFailingCapApplies, auditPartPoints, type AuditLongWindow, type QuoteChecks } from './shared/auditScore.js'
import { readStoredBreakdown } from './scoreBreakdown.js'
import { IMF_LONG_DAYS, type ImfSums } from './auditImf.js'

export interface AuditFigures {
  blamed: number | null
  total: number | null
  fetchedAt: string | Date | null
  long: AuditLongWindow
}

const SUM_KEYS = ['total', 'ok', 'blamed', 'failedDeposits', 'failedWithdrawals', 'longTotal', 'longOk', 'longBlamed', 'longWithdrawals', 'longWithdrawalsOk'] as const

/** The stored jsonb as ImfSums; null when missing or not of that shape. */
export function readImfSums(raw: unknown): ImfSums | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  return SUM_KEYS.every(k => Number.isSafeInteger(o[k]) && (o[k] as number) >= 0) ? o as unknown as ImfSums : null
}

const fresh = (at: string | Date | null, now: number): boolean => {
  const age = auditAgeHours(at, now)
  return age !== null && age <= AUDIT_MAX_AGE_HOURS
}

/**
 * The figures the audit part is computed from. Returns `cz` itself (the same object) whenever IMF is not used:
 *  - IMF has no swaps for the mint, or its data is older than the maximum age;
 *  - cashu.info has nothing usable and IMF has too few swaps to score, so the own quote check still stands in;
 *  - the mint is down right now and the sum would score better: IMF does not test a mint that is offline, so its older
 *    successes must not lift one that nobody can use. They can only lower it.
 */
export function combineAudits(
  cz: AuditFigures, imf: ImfSums | null, imfFetchedAt: string | Date | null,
  quotes: QuoteChecks | null, ongoingOutage: boolean, now: number,
): AuditFigures {
  if (imf === null || imf.longTotal === 0 || !fresh(imfFetchedAt, now)) return cz
  const czUsable = cz.total !== null && cz.blamed !== null && fresh(cz.fetchedAt, now)
  if (!czUsable && imf.longTotal < AUDIT_MIN_SAMPLES) return cz
  const imfLong: AuditLongWindow = { blamed: imf.longBlamed, total: imf.longTotal, days: IMF_LONG_DAYS, withdrawals: imf.longWithdrawals, withdrawalsOk: imf.longWithdrawalsOk }
  const both: AuditFigures = czUsable
    ? { blamed: (cz.blamed as number) + imf.blamed, total: (cz.total as number) + imf.total, fetchedAt: cz.fetchedAt, long: addLong(cz, imfLong) }
    : { blamed: imf.blamed, total: imf.total, fetchedAt: imfFetchedAt, long: imfLong }
  if (ongoingOutage) {
    const points = (f: AuditFigures) => auditPartPoints(f.blamed, f.total, f.fetchedAt, now, f.long, quotes, true)
    const capped = (f: AuditFigures) => auditFailingCapApplies(f.blamed, f.total, f.fetchedAt, now, f.long)
    if (points(both) > points(cz) || (capped(cz) && !capped(both))) return cz
  }
  return both
}

/** cashu.info's long window (its 7 days while no longer one is stored) plus IMF's. */
function addLong(cz: AuditFigures, imf: AuditLongWindow): AuditLongWindow {
  const l = cz.long
  const has = typeof l.total === 'number' && typeof l.blamed === 'number' && typeof l.days === 'number'
  const total = has ? l.total as number : cz.total as number
  const blamed = has ? l.blamed as number : cz.blamed as number
  // Not known on one side = not known in the sum (methodology 16 then does not apply), unless that side had no swap.
  const known = total === 0 || (typeof l.withdrawals === 'number' && typeof l.withdrawalsOk === 'number')
  return {
    blamed: blamed + (imf.blamed as number), total: total + (imf.total as number), days: Math.max(has ? l.days as number : 0, IMF_LONG_DAYS),
    withdrawals: known ? (l.withdrawals ?? 0) + (imf.withdrawals as number) : null,
    withdrawalsOk: known ? (l.withdrawalsOk ?? 0) + (imf.withdrawalsOk as number) : null,
  }
}

/** `auditBoth` of a /api/mints/known row: the summed windows, and what only the website shows. */
export interface AuditBoth {
  blamed: number | null
  total: number | null
  fetchedAt: string | null
  long: AuditLongWindow
  /** Swaps that worked in each window; null while not known (a cashu.info row stored before the count existed). */
  ok: number | null
  longOk: number | null
  failedDeposits: number | null
  failedWithdrawals: number | null
}

const count = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null)
const plus = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : a + b)

/** The two audits of one snapshot row and what the sum took from them. */
function resolveBoth(r: Record<string, unknown>, now: number) {
  const cz: AuditFigures = {
    blamed: count(r['audit_cz_blamed']), total: count(r['audit_cz_total']), fetchedAt: (r['audit_cz_fetched_at'] as Date | string | null) ?? null,
    long: { blamed: count(r['audit_cz_long_blamed']), total: count(r['audit_cz_long_total']), days: count(r['audit_cz_long_days']), withdrawals: count(r['audit_cz_long_wd_total']), withdrawalsOk: count(r['audit_cz_long_wd_ok']) },
  }
  const stored = readStoredBreakdown(r['score_breakdown'])
  const imf = readImfSums(r['audit_imf'])
  const both = combineAudits(cz, imf, (r['audit_imf_fetched_at'] as Date | string | null) ?? null, stored?.auditQuotes ?? null, stored?.uptimeInputs?.ongoingOutage === true, now)
  const usesImf = both !== cz && imf !== null
  // Without usable cashu.info figures the sum is IMF alone.
  const czIn = !usesImf || both.fetchedAt === cz.fetchedAt
  return { cz, imf, both, usesImf, czIn }
}

/**
 * Pure: `auditBoth` from a row of the snapshot query. The outage flag and the quote check are the ones stored with the
 * score, so the page explains the score that is shown.
 */
export function auditBothOf(r: Record<string, unknown>, now: number = Date.now()): AuditBoth {
  const { cz, imf, both, usesImf, czIn } = resolveBoth(r, now)
  const dirs = r['audit_directions_json'] as { asDest?: { failed?: unknown } | null; asSource?: { failed?: unknown } | null } | null | undefined
  const czDep = count(dirs?.asDest?.failed), czWd = count(dirs?.asSource?.failed)
  const czFailed = plus(czDep, czWd)
  const czOk = cz.total === null || czFailed === null ? null : Math.max(0, cz.total - czFailed)
  const add = (c: number | null, i: number): number | null => (!usesImf ? c : czIn ? plus(c, i) : i)
  const czLongOk = cz.long.total === null ? czOk : count(r['audit_cz_long_ok'])
  return {
    blamed: both.blamed, total: both.total,
    fetchedAt: both.fetchedAt === null ? null : new Date(both.fetchedAt).toISOString(),
    long: both.long,
    ok: add(czOk, imf?.ok ?? 0),
    longOk: add(czLongOk, imf?.longOk ?? 0),
    failedDeposits: add(czDep, imf?.failedDeposits ?? 0),
    failedWithdrawals: add(czWd, imf?.failedWithdrawals ?? 0),
  }
}

/** IMF's part of the 7 days per direction, for the wallet API's `auditByDirection`. */
export interface ImfDirections {
  mint: { total: number; failed: number }
  melt: { total: number; failed: number }
  fetchedAt: string
  /** False: cashu.info has nothing usable, the figures are IMF alone. */
  withCz: boolean
}

/** Pure: null when the sum does not use IMF, or its stored sums do not know the directions yet. */
export function imfDirectionsOf(r: Record<string, unknown>, now: number = Date.now()): ImfDirections | null {
  const { imf, usesImf, czIn } = resolveBoth(r, now)
  const at = r['audit_imf_fetched_at'] as Date | string | null | undefined
  const melt = count(imf?.withdrawals)
  if (!usesImf || imf === null || !at || melt === null || melt > imf.total) return null
  return {
    mint: { total: imf.total - melt, failed: imf.failedDeposits }, melt: { total: melt, failed: imf.failedWithdrawals },
    fetchedAt: new Date(at).toISOString(), withCz: czIn,
  }
}
