// The two windows of the audit part (methodology 8) as the pages need them: the long window of a mint from
// /api/mints/known, and which of the two windows decides the part (so a row shows the numbers behind its points).
// The scoring itself stays in auditScore.ts (the copy of backend/src/shared/auditScore.ts).
import { AUDIT_MAX_AGE_HOURS, AUDIT_MIN_SAMPLES, auditComponent, type AuditLongWindow } from './auditScore'

// The same value as AUDIT_WINDOW_DAYS of tooltipTexts.ts, not imported from there: that file imports mintFormatting.ts, which imports this one.
const AUDIT_WINDOW_DAYS = AUDIT_MAX_AGE_HOURS / 24

export interface AuditLongFields {
  auditCzLongBlamed?: number | null
  auditCzLongTotal?: number | null
  auditCzLongDays?: number | null
  auditCzLongWithdrawals?: number | null
  auditCzLongWithdrawalsOk?: number | null
}

/** The long window of a mint; every field null while the server has not stored one. */
export function auditLongOf(m: AuditLongFields | null | undefined): AuditLongWindow {
  return { blamed: m?.auditCzLongBlamed ?? null, total: m?.auditCzLongTotal ?? null, days: m?.auditCzLongDays ?? null, withdrawals: m?.auditCzLongWithdrawals ?? null, withdrawalsOk: m?.auditCzLongWithdrawalsOk ?? null }
}

/** What /api/mints/known sends as `auditBoth` (backend auditBoth.ts): cashu.info and IMF added up, the figures behind the audit part of the score. */
export interface AuditBothFields {
  blamed: number | null
  total: number | null
  fetchedAt: string | null
  long: AuditLongWindow
  /** Swaps that worked in the 7 days and in the long window; null = not known. */
  ok: number | null
  longOk: number | null
  failedDeposits: number | null
  failedWithdrawals: number | null
}

export interface AuditMintFields extends AuditLongFields {
  auditBoth?: AuditBothFields | null
  auditCzBlamed?: number | null
  auditCzTotal?: number | null
  auditCzFetchedAt?: string | null
  auditCzFailedDeposits?: number | null
  auditCzFailedWithdrawals?: number | null
}

/** The audit figures every page shows and scores with: both audits, or cashu.info alone from a server that does not send the sum. */
export function auditOf(m: AuditMintFields | null | undefined): AuditBothFields {
  return m?.auditBoth ?? {
    blamed: m?.auditCzBlamed ?? null, total: m?.auditCzTotal ?? null, fetchedAt: m?.auditCzFetchedAt ?? null, long: auditLongOf(m),
    ok: null, longOk: null, failedDeposits: m?.auditCzFailedDeposits ?? null, failedWithdrawals: m?.auditCzFailedWithdrawals ?? null,
  }
}

/**
 * "Swaps worked" on Mint Detail: of the swaps that say something about this mint (they worked, or failed because of it),
 * how many worked, over the window the score takes. The same share as "Success, this mint" on the Audit tab.
 */
export function workedSwaps(a: AuditBothFields, w: AuditWindowFigures | null): { ok: number; total: number; days: number } | null {
  if (!w) return null
  const ok = w.days > AUDIT_WINDOW_DAYS ? a.longOk : a.ok
  return ok === null
    ? { ok: w.total - w.blamed, total: w.total, days: w.days }
    : { ok, total: ok + w.blamed, days: w.days }
}

export interface AuditWindowFigures { blamed: number; total: number; days: number }

/**
 * The window whose result the audit part takes: the one with the lower points, the 7-day window on a tie. Null
 * when neither window has enough swaps. Freshness is not checked here (auditDataState does that).
 */
export function decidingAuditWindow(
  blamed: number | null | undefined,
  total: number | null | undefined,
  long: AuditLongWindow | null | undefined,
): AuditWindowFigures | null {
  const now = 0
  const at = new Date(now)
  const short = typeof total === 'number' && typeof blamed === 'number' && total >= AUDIT_MIN_SAMPLES
    ? { blamed: Math.min(blamed, total), total, days: AUDIT_WINDOW_DAYS }
    : null
  const l = long && typeof long.total === 'number' && typeof long.blamed === 'number' && typeof long.days === 'number'
    && long.days > AUDIT_WINDOW_DAYS && long.total >= AUDIT_MIN_SAMPLES
    ? { blamed: Math.min(long.blamed, long.total), total: long.total, days: long.days }
    : null
  if (!short) return l
  if (!l) return short
  const sp = auditComponent(short.blamed, short.total, at, now)
  const lp = auditComponent(l.blamed, l.total, at, now)
  return lp < sp ? l : short
}
