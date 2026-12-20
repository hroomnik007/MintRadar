// "What changed this week" on Stats (report 2026-12-20, N4): the confirmed structural changes of the tracked mints in the last
// seven days (mintChanges.ts rows) and the mints first seen in that time. Pure: the SQL is in routes/stats.ts. Only the kind
// of change is published, never the old or new text: a mint's operator controls those values, and the Mint Detail page
// already shows them for one mint. Text-only changes (message of the day, name, description, contact) are left out as noise.
import { isTestMint } from './testMints.js'

export const WEEK_MS = 7 * 86_400_000
export const WEEKLY_MAX_ITEMS = 12

/** The change types worth a line on the network page. */
export const WEEKLY_CHANGE_TYPES = [
  'version_changed', 'nuts_changed', 'methods_changed', 'keyset_added', 'keyset_removed', 'keyset_deactivated',
  'keyset_reactivated', 'input_fee_changed', 'pubkey_changed',
] as const

export interface WeeklyChangeRow { url: string; name: string; type: string; observedAt: Date | string }
export interface WeeklyJoinedRow { url: string; name: string; discoveredAt: Date | string }

export interface WeeklyChanges {
  since: string
  /** Confirmed changes per type, all tracked non-test mints. */
  byType: Record<string, number>
  /** Mints with at least one such change. */
  mintsChanged: number
  /** The newest change per mint and type, newest first. */
  items: Array<{ url: string; name: string; type: string; at: string }>
  joined: Array<{ url: string; name: string; at: string }>
}

const iso = (d: Date | string): string => new Date(d).toISOString()

export function computeWeeklyChanges(changes: readonly WeeklyChangeRow[], joined: readonly WeeklyJoinedRow[], now: number): WeeklyChanges {
  const since = now - WEEK_MS
  const allowed = new Set<string>(WEEKLY_CHANGE_TYPES)
  const byType: Record<string, number> = {}
  const seen = new Set<string>()
  const items: WeeklyChanges['items'] = []
  const mints = new Set<string>()
  const sorted = changes
    .filter(c => allowed.has(c.type) && !isTestMint(c.url) && new Date(c.observedAt).getTime() >= since)
    .sort((a, b) => new Date(b.observedAt).getTime() - new Date(a.observedAt).getTime())
  for (const c of sorted) {
    byType[c.type] = (byType[c.type] ?? 0) + 1
    mints.add(c.url)
    const key = `${c.url}\n${c.type}`
    if (seen.has(key)) continue
    seen.add(key)
    if (items.length < WEEKLY_MAX_ITEMS) items.push({ url: c.url, name: c.name, type: c.type, at: iso(c.observedAt) })
  }
  const newcomers = joined
    .filter(j => !isTestMint(j.url) && new Date(j.discoveredAt).getTime() >= since)
    .sort((a, b) => new Date(b.discoveredAt).getTime() - new Date(a.discoveredAt).getTime())
    .slice(0, WEEKLY_MAX_ITEMS)
    .map(j => ({ url: j.url, name: j.name, at: iso(j.discoveredAt) }))
  return { since: new Date(since).toISOString(), byType, mintsChanged: mints.size, items, joined: newcomers }
}
