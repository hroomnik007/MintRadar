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

export interface MaintenanceWindowRow { startsAt: string; endsAt: string; announcedAt: string; firstSeenAt: string; eventId: string }

/** One mint's windows that ended within MAINTENANCE_SHOWN_DAYS or are still to come, oldest first. */
export async function maintenanceWindowsOf(mintUrl: string): Promise<MaintenanceWindowRow[]> {
  const res = await pool.query(
    `SELECT event_id, starts_at, ends_at, announced_at, first_seen_at FROM mint_maintenance
      WHERE mint_url = $1 AND ends_at > now() - make_interval(days => $2)
      ORDER BY starts_at`,
    [mintUrl, MAINTENANCE_SHOWN_DAYS],
  )
  return (res.rows as { event_id: string; starts_at: Date; ends_at: Date; announced_at: Date; first_seen_at: Date }[]).map(r => ({
    startsAt: r.starts_at.toISOString(),
    endsAt: r.ends_at.toISOString(),
    announcedAt: r.announced_at.toISOString(),
    firstSeenAt: r.first_seen_at.toISOString(),
    eventId: r.event_id,
  }))
}
