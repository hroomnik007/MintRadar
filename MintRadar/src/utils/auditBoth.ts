import type { AuditCzPeriodSplit, AuditCzPeriodView, AuditCzWeek } from '@/hooks/useAuditCz'
import type { AuditImfData, AuditImfSwap } from '@/hooks/useAuditImf'
import {
  auditCzSyncNote, auditSwapsForPeriod, auditWeeksForChart, cleanAuditError,
  type AuditCzView, type AuditDay, type AuditDirectionFigure, type AuditSwapRow,
} from './auditCz'
import { formatTimeAgo } from './mintFormatting'
import { formatDateTimeUtc } from './formatDate'

// The Audit tab shows cashu.info and IMF (audit.imf.gg) as ONE set of figures (owner-approved mockup, 2026-12-24): every
// number is the sum of both, one bar per audit under each other, and each swap of the list names its audit. Pure.
// Without IMF data (not read yet, or our request failed) everything is cashu.info alone.

const DAY_MS = 86_400_000
/** Our server reads their list once an hour: older than three runs is worth saying. */
const IMF_NOT_RECENT_MS = 3 * 3_600_000

export type AuditSourceName = 'cashu.info' | 'IMF'
export interface AuditSourceFigures { name: AuditSourceName; figures: AuditCzPeriodView }

export interface AuditTabPeriod {
  /** Both audits added up. */
  sum: AuditCzPeriodView
  /** One entry per audit; a single one when there is no IMF data. */
  sources: AuditSourceFigures[]
}

export interface AuditTabView {
  hasImf: boolean
  hasCz: boolean
  d7: AuditTabPeriod | null
  d30: AuditTabPeriod | null
  /** Deposits and withdrawals for a period without totals (d7 null, a partial cashu.info detail): "No data" where a side has none. */
  directions: AuditDirectionFigure[]
  daily: AuditDay[]
  weeks: AuditCzWeek[]
  swaps: AuditSwapRow[]
  swapsSince: string | null
  /** The mint's page on cashu.info; null when there is none. */
  czHref: string | null
  /** The mint's page on audit.imf.gg; null when IMF has no swap with it in the last 30 days. */
  imfHref: string | null
  syncNote: { text: string; stale: boolean; tip: string | null } | null
}

/** The mint's own page on audit.imf.gg; null unless the number is a plain positive integer. */
export function imfMintHref(id: unknown): string | null {
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? `https://audit.imf.gg/mints/${id}` : null
}

const emptySplit = (): AuditCzPeriodSplit => ({ success: 0, total: 0, failed: 0 })
const inWindow = (at: string, days: number, now: number) => now - Date.parse(at) <= days * DAY_MS

/** One audit's figures from a list of IMF swaps. */
export function imfPeriod(swaps: readonly AuditImfSwap[], days: 7 | 30, now: number): AuditCzPeriodView {
  const p: AuditCzPeriodView = { days, swaps: 0, succeeded: 0, failedElsewhere: 0, attributedFailures: 0, avgMs: null, deposits: emptySplit(), withdrawals: emptySplit(), fetchedAt: null }
  let ms = 0, timed = 0
  for (const s of swaps) {
    if (!inWindow(s.at, days, now)) continue
    const side = (s.direction === 'to' ? p.deposits : p.withdrawals) as AuditCzPeriodSplit
    p.swaps++
    side.total++
    if (s.outcome === 'ok') {
      p.succeeded++
      side.success++
      if (s.durationMs !== null) { ms += s.durationMs; timed++ }
    } else {
      side.failed++
      if (s.outcome === 'mint') p.attributedFailures++
      else p.failedElsewhere++
    }
  }
  p.avgMs = timed > 0 ? ms / timed : null
  return p
}

function addSplit(a: AuditCzPeriodSplit | null, b: AuditCzPeriodSplit | null): AuditCzPeriodSplit | null {
  return a && b ? { success: a.success + b.success, total: a.total + b.total, failed: a.failed + b.failed } : null
}

/** Two audits added up; the average time is weighted by the swaps that worked. */
export function addPeriods(a: AuditCzPeriodView, b: AuditCzPeriodView): AuditCzPeriodView {
  const timed = [a, b].filter(p => p.avgMs !== null && p.succeeded > 0)
  const n = timed.reduce((s, p) => s + p.succeeded, 0)
  return {
    days: a.days,
    swaps: a.swaps + b.swaps,
    succeeded: a.succeeded + b.succeeded,
    failedElsewhere: a.failedElsewhere + b.failedElsewhere,
    attributedFailures: a.attributedFailures + b.attributedFailures,
    avgMs: n > 0 ? timed.reduce((s, p) => s + (p.avgMs as number) * p.succeeded, 0) / n : null,
    deposits: addSplit(a.deposits, b.deposits),
    withdrawals: addSplit(a.withdrawals, b.withdrawals),
    fetchedAt: a.fetchedAt,
  }
}

/** cashu.info's 7 days from the stored detail, for an answer without the official period. */
function czWeekFallback(cz: AuditCzView): AuditCzPeriodView | null {
  const v = cz.verdict
  if (!v) return null
  const split = (key: 'mints' | 'melts'): AuditCzPeriodSplit | null => {
    const d = cz.directions.find(x => x.key === key)
    return d && d.ok !== null && d.total !== null ? { success: d.ok, total: d.total, failed: d.failed } : null
  }
  return { days: 7, swaps: v.total, succeeded: v.ok, failedElsewhere: v.failedElsewhere, attributedFailures: v.blamed, avgMs: cz.avgMs, deposits: split('mints'), withdrawals: split('melts'), fetchedAt: cz.checkedAt }
}

function periodOf(cz: AuditCzView | null, imf: AuditImfSwap[] | null, days: 7 | 30, now: number): AuditTabPeriod | null {
  const c = cz === null ? null : days === 30 ? cz.periods.d30 : cz.periods.d7 ?? czWeekFallback(cz)
  if (cz !== null && c === null) return null // not stored yet: a sum without it would read as both
  const i = imf === null ? null : imfPeriod(imf, days, now)
  if (c && i) return { sum: addPeriods(c, i), sources: [{ name: 'cashu.info', figures: c }, { name: 'IMF', figures: i }] }
  const one = c ?? i
  return one ? { sum: one, sources: [{ name: c ? 'cashu.info' : 'IMF', figures: one }] } : null
}

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** Swaps per UTC day of both audits; the last 7 days when cashu.info sent none. */
export function addDaily(daily: readonly AuditDay[], imf: readonly AuditImfSwap[], now: number): AuditDay[] {
  const base = daily.length > 0 ? daily : Array.from({ length: 7 }, (_, i) => ({ day: utcDay(now - (6 - i) * DAY_MS), ok: 0, failed: 0, other: 0 }))
  const out = base.map(d => ({ ...d }))
  const byDay = new Map(out.map(d => [d.day, d]))
  for (const s of imf) {
    const d = byDay.get(utcDay(Date.parse(s.at)))
    if (d) { if (s.outcome === 'ok') d.ok++; else d.failed++ }
  }
  return out
}

/** The newest four weeks of both audits: cashu.info's stored weeks, or the last 28 days when it has none. */
export function addWeeks(weeks: readonly AuditCzWeek[], imf: readonly AuditImfSwap[], now: number): AuditCzWeek[] {
  const stored = auditWeeksForChart([...weeks])
  const none = { failed: 0, succeeded: 0, failedElsewhere: 0, attributedFailures: 0, swaps: 0, avgMs: null, amount: null, fees: null, deposits: null, withdrawals: null }
  const base: AuditCzWeek[] = stored.length > 0 ? stored
    : [3, 2, 1, 0].map(n => ({ ...none, start: utcDay(now + DAY_MS - (n + 1) * 7 * DAY_MS), end: utcDay(now + DAY_MS - n * 7 * DAY_MS) }))
  return base.map((w, i) => {
    const out = { ...w }
    for (const s of imf) {
      const day = utcDay(Date.parse(s.at))
      // The newest stored week ends this morning: today's swaps belong to it.
      if (day < w.start || (i < base.length - 1 && day >= w.end)) continue
      out.swaps++
      if (s.outcome === 'ok') { if (out.succeeded !== null) out.succeeded++; continue }
      if (out.failed !== null) out.failed++
      if (s.outcome === 'mint') out.attributedFailures++
      else if (out.failedElsewhere !== null) out.failedElsewhere++
    }
    return out
  })
}

// IMF's stage texts as the stage codes of cashu.info, so both lists use the same words ("failed at Lightning payment").
const IMF_STAGE: Readonly<Record<string, string>> = {
  'requesting invoice': 'mint_quote',
  'quoting the payment': 'melt_quote',
  'paying the invoice': 'melt',
}

function imfRow(s: AuditImfSwap): AuditSwapRow {
  const ok = s.outcome === 'ok'
  const reason = ok ? null : cleanAuditError(s.error)
  return {
    swapId: `imf-${s.id}`, audit: 'IMF', toUrl: s.otherMintUrl, amount: s.amount, fee: s.fee, createdAt: s.at, timeTakenMs: s.durationMs,
    state: ok ? 'OK' : 'failed', error: s.error, stage: ok || s.stage === null ? null : IMF_STAGE[s.stage] ?? s.stage, direction: s.direction,
    ...(reason ? { reason } : {}),
  }
}

function bothSyncNote(cz: AuditCzView | null, imf: AuditImfData | null, now: number): AuditTabView['syncNote'] {
  const c = cz ? auditCzSyncNote(cz, now) : null
  const at = imf?.fetchedAt ? new Date(imf.fetchedAt) : null
  if (!at || !Number.isFinite(at.getTime())) return c
  const old = now - at.getTime() > IMF_NOT_RECENT_MS
  const tip = `Last synced from IMF: ${formatDateTimeUtc(at)}${old ? ', more than 3 hours ago' : ''}.`
  if (c) return { ...c, tip: c.tip ? `${c.tip} ${tip}` : tip }
  return { text: old ? 'not updated recently' : `synced ${now - at.getTime() < 60_000 ? 'just now' : formatTimeAgo(at, now)}`, stale: old, tip }
}

/** Everything the tab shows; null when neither audit has anything about this mint. */
export function buildAuditTabView(cz: AuditCzView | null, data: AuditImfData | undefined, now: number): AuditTabView | null {
  const imfData = data && data.fetchedAt !== null && Array.isArray(data.swaps) ? data : null
  // A mint neither audit has tested keeps the "no audit data" panel.
  const imf = imfData && (cz !== null || imfData.swaps.length > 0) ? imfData : null
  if (cz === null && imf === null) return null
  const swaps = imf?.swaps ?? []
  const rows: AuditSwapRow[] = imf
    ? [...(cz?.swaps ?? []).map(r => ({ ...r, audit: 'cashu.info' as const })), ...auditSwapsForPeriod(swaps.map(imfRow), 30, now)]
      .sort((a, b) => Date.parse(b.createdAt ?? '') - Date.parse(a.createdAt ?? '') || 0)
    : cz?.swaps ?? []
  return {
    hasImf: imf !== null,
    hasCz: cz !== null,
    d7: periodOf(cz, imf ? swaps : null, 7, now),
    d30: periodOf(cz, imf ? swaps : null, 30, now),
    directions: cz?.directions ?? [],
    daily: imf ? addDaily(cz?.daily ?? [], swaps, now) : cz?.daily ?? [],
    weeks: imf ? addWeeks(cz?.weeks ?? [], swaps, now) : cz?.weeks ?? [],
    swaps: rows,
    swapsSince: cz?.swapsSince ?? null,
    czHref: cz?.sourceHref ?? null,
    imfHref: imfMintHref(imf?.mintId),
    syncNote: bothSyncNote(cz, imf, now),
  }
}

/** The period the tab opens on: 7 days, or 30 when the last 7 are empty and there are older swaps. */
export function openingPeriod(view: AuditTabView): 7 | 30 {
  return (view.d7?.sum.swaps ?? 0) === 0 && (view.d30?.sum.swaps ?? 0) > 0 ? 30 : 7
}
