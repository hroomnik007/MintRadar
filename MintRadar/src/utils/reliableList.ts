// "Most reliable right now" (/reliable, 2026-12-14, owner-approved mockup after the cashu.info comparison, item 2).
// One list of every mint that passes every check today, ranked by Reliability Score, and the mints one check short of it
// with the check they miss. The first four checks are exactly the gate of the Top five on Stats (and of the wallet API's
// `eligibleForRecommendation`); the fifth (no swap blamed on the mint in the last 7 days) is this page's own.
// Pure: the page feeds it the /api/mints/known list it already has, nothing is fetched for it.
import {
  isEligibleForRecommendation, hasFreshProbe, hasSteadyUptime,
  MIN_RECOMMENDATION_AGE_DAYS, MAX_RECOMMENDATION_PROBE_AGE_HOURS, MIN_RECOMMENDATION_UPTIME_30D_PCT,
} from './reliabilityScore'
import { isNotRecommendedMint } from './notRecommended'
import { cardFailedPayouts } from './mintFormatting'
import { AUDIT_WINDOW_DAYS } from './tooltipTexts'

export type ReliableCheck = 'fresh' | 'age' | 'uptime' | 'notTest' | 'noBlamed'

export const RELIABLE_CHECKS: ReadonlyArray<{ id: ReliableCheck; text: string; note?: string }> = [
  { id: 'fresh', text: `Online at a check less than ${MAX_RECOMMENDATION_PROBE_AGE_HOURS} h old` },
  { id: 'age', text: `Tracked for ${MIN_RECOMMENDATION_AGE_DAYS} days or more` },
  { id: 'uptime', text: `Uptime ${MIN_RECOMMENDATION_UPTIME_30D_PCT} % or more over 30 days` },
  { id: 'notTest', text: 'Not a test mint' },
  { id: 'noBlamed', text: `No test swap failed on the mint's side in ${AUDIT_WINDOW_DAYS} days`, note: 'from cashu.info data' },
]

export interface ReliableInput {
  url: string
  online: boolean | null
  reliabilityScore?: number | null
  lastCheckedAt?: string | null
  discoveredAt?: string | null
  uptimePct30dExact?: number | null
  auditCzBlamed?: number | null
  auditCzTotal?: number | null
  auditCzFetchedAt?: string | null
}

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000

/** The checks a mint misses, in the order of RELIABLE_CHECKS. */
export function failedChecks(m: ReliableInput, now: number = Date.now()): ReliableCheck[] {
  const out: ReliableCheck[] = []
  if (!(m.online === true && hasFreshProbe(m.lastCheckedAt, now))) out.push('fresh')
  if (!isEligibleForRecommendation(m.discoveredAt, now)) out.push('age')
  if (!hasSteadyUptime(m.uptimePct30dExact)) out.push('uptime')
  if (isNotRecommendedMint(m)) out.push('notTest')
  if (cardFailedPayouts(m, now) !== null) out.push('noBlamed')
  return out
}

/** The one sentence under an "Almost there" row: what the mint has, and what the check needs. */
export function missingCheckText(m: ReliableInput, check: ReliableCheck, now: number = Date.now()): string {
  switch (check) {
    case 'fresh': {
      const t = m.lastCheckedAt ? Date.parse(m.lastCheckedAt) : Number.NaN
      if (!Number.isFinite(t)) return `No recent check, needs one within ${MAX_RECOMMENDATION_PROBE_AGE_HOURS} h`
      const h = Math.max(0, Math.floor((now - t) / HOUR_MS))
      return `Last check ${h} h ago, needs one within ${MAX_RECOMMENDATION_PROBE_AGE_HOURS} h`
    }
    case 'age': {
      const t = m.discoveredAt ? Date.parse(m.discoveredAt) : Number.NaN
      const d = Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / DAY_MS)) : 0
      return `Tracked for ${d} ${d === 1 ? 'day' : 'days'}, needs ${MIN_RECOMMENDATION_AGE_DAYS}`
    }
    case 'uptime':
      return typeof m.uptimePct30dExact === 'number'
        ? `Uptime ${(Math.floor(m.uptimePct30dExact * 10) / 10).toFixed(1)} % over 30 days, needs ${MIN_RECOMMENDATION_UPTIME_30D_PCT} %`
        : `No 30-day uptime yet, needs ${MIN_RECOMMENDATION_UPTIME_30D_PCT} %`
    case 'notTest':
      return 'A test mint'
    case 'noBlamed': {
      const f = cardFailedPayouts(m, now)
      return f ? `${f.blamed} of ${f.total} test swaps failed on the mint's side this week` : ''
    }
  }
}

export interface ReliableLists<T> {
  pass: T[]
  almost: Array<{ mint: T; check: ReliableCheck }>
}

/** Most mints shown under "Almost there". */
export const ALMOST_MAX = 8

/**
 * Pass = every check passed and a score, ranked by score (ties: the URL, so the order is stable). Almost there = online,
 * scored, not a test mint, exactly one other check missed; best score first, at most ALMOST_MAX. An offline mint is
 * never "almost there", and a test mint is never shown at all.
 */
export function reliableLists<T extends ReliableInput>(mints: readonly T[], now: number = Date.now()): ReliableLists<T> {
  const byScore = (a: T, b: T) => (b.reliabilityScore ?? 0) - (a.reliabilityScore ?? 0) || a.url.localeCompare(b.url)
  const pass: T[] = []
  const almost: Array<{ mint: T; check: ReliableCheck }> = []
  for (const m of mints) {
    if (typeof m.reliabilityScore !== 'number') continue
    const failed = failedChecks(m, now)
    if (failed.length === 0) pass.push(m)
    else if (failed.length === 1 && failed[0] !== 'notTest' && m.online === true) almost.push({ mint: m, check: failed[0]! })
  }
  pass.sort(byScore)
  almost.sort((a, b) => byScore(a.mint, b.mint))
  return { pass, almost: almost.slice(0, ALMOST_MAX) }
}
