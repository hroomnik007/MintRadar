// Reads of the stored maintenance windows (maintenance.ts writes them). Only db.ts is imported, so probeCycle.ts and the
// routes can use it without pulling in the Nostr sync.
import { pool } from './db.js'
import { MAINTENANCE_GRACE_MINUTES } from './shared/maintenanceRules.js'

/** Windows shown by GET /api/mints/maintenance: those that ended within this many days, and every upcoming one. */
export const MAINTENANCE_SHOWN_DAYS = 30

/** Mints whose failed checks are not recorded right now (inside a window or its grace period). */
export async function activeMaintenanceUrls(now: Date = new Date()): Promise<Set<string>> {
  const res = await pool.query(
    `SELECT DISTINCT mint_url FROM mint_maintenance
      WHERE starts_at <= $1 AND ends_at + make_interval(mins => $2) > $1`,
    [now, MAINTENANCE_GRACE_MINUTES],
  )
  return new Set((res.rows as { mint_url: string }[]).map(r => r.mint_url))
}

export interface MaintenanceWindowRow {
  startsAt: string; endsAt: string; announcedAt: string; firstSeenAt: string; eventId: string
  /** Failed checks of the mint this window kept out of the history (counted since 2026-12-13; 0 before). */
  excusedChecks: number
}

/**
 * Counts one failed check that announced maintenance kept out of the history (prober.ts), on the window that covers it
 * now (the latest started one, grace period included). 2026-12-13 review, U6.
 */
export async function recordExcusedCheck(mintUrl: string, now: Date = new Date()): Promise<void> {
  await pool.query(
    `UPDATE mint_maintenance SET excused_checks = excused_checks + 1
      WHERE event_id = (SELECT event_id FROM mint_maintenance
                         WHERE mint_url = $1 AND starts_at <= $2 AND ends_at + make_interval(mins => $3) > $2
                         ORDER BY starts_at DESC LIMIT 1)`,
    [mintUrl, now, MAINTENANCE_GRACE_MINUTES],
  )
}

/** One mint's windows that ended within MAINTENANCE_SHOWN_DAYS or are still to come, oldest first. */
export async function maintenanceWindowsOf(mintUrl: string): Promise<MaintenanceWindowRow[]> {
  const res = await pool.query(
    `SELECT event_id, starts_at, ends_at, announced_at, first_seen_at, excused_checks FROM mint_maintenance
      WHERE mint_url = $1 AND ends_at > now() - make_interval(days => $2)
      ORDER BY starts_at`,
    [mintUrl, MAINTENANCE_SHOWN_DAYS],
  )
  return (res.rows as { event_id: string; starts_at: Date; ends_at: Date; announced_at: Date; first_seen_at: Date; excused_checks?: number | string | null }[]).map(r => ({
    startsAt: r.starts_at.toISOString(),
    endsAt: r.ends_at.toISOString(),
    announcedAt: r.announced_at.toISOString(),
    firstSeenAt: r.first_seen_at.toISOString(),
    eventId: r.event_id,
    excusedChecks: Math.max(0, Number(r.excused_checks ?? 0) || 0),
  }))
}
