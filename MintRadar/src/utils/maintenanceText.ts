// The texts of announced maintenance on Mint Detail (methodology 11, 2026-12-11; backend maintenance.ts). Templates only:
// the operator's event text is never shown.
import { MAINTENANCE_GRACE_MINUTES, maintenanceWindowText } from './maintenanceRules'

export interface MaintenanceWindow {
  startsAt: string; endsAt: string
  /** Failed checks this window kept out of the history (GET /api/mints/maintenance, since 2026-12-13). */
  excusedChecks?: number
}

/** Minutes between two probes of one mint (backend cron.ts, every 5 minutes). */
export const PROBE_INTERVAL_MINUTES = 5
const DAY_MS = 86_400_000

/** "45 min", "3 h", "3 h 20 min". */
export function excusedDurationText(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60), rest = m % 60
  return rest === 0 ? `${h} h` : `${h} h ${rest} min`
}

/**
 * The line under Uptime in "How the N is made" (2026-12-13 review, U6, owner-approved mockup): how much time announced
 * maintenance excused in the last 30 days. Null when no window in that period kept a failed check out (no line then).
 */
/** Days counted by the excused-maintenance line under Uptime (same window as the maintenance API). */
export const EXCUSED_WINDOW_DAYS = 30

/** The excused-maintenance line under Uptime in "How the N is made" (2026-12-13 review, U6). */
export function excusedLineText(minutes: number, windows: number): { strong: string; rest: string; link: string } {
  return {
    strong: `${excusedDurationText(minutes)} excused`,
    rest: ` by announced maintenance in the last ${EXCUSED_WINDOW_DAYS} days (${windows} ${windows === 1 ? 'window' : 'windows'}). Failed checks inside a window do not count toward uptime.`,
    link: `See ${windows === 1 ? 'it' : 'them'} in History`,
  }
}

export function maintenanceExcusedSummary(windows: ReadonlyArray<MaintenanceWindow>, now: number): { minutes: number; windows: number } | null {
  let checks = 0, count = 0
  for (const w of windows) {
    const s = Date.parse(w.startsAt)
    const n = typeof w.excusedChecks === 'number' && Number.isFinite(w.excusedChecks) ? Math.max(0, Math.floor(w.excusedChecks)) : 0
    if (!Number.isFinite(s) || s > now || s < now - EXCUSED_WINDOW_DAYS * DAY_MS || n === 0) continue
    checks += n
    count++
  }
  return checks > 0 ? { minutes: checks * PROBE_INTERVAL_MINUTES, windows: count } : null
}

/** The header line for the current or next window, or null when there is none (or it ended with its grace period). */
export function maintenanceNotice(m: MaintenanceWindow | null | undefined, now: number): string | null {
  if (!m) return null
  const s = new Date(m.startsAt), e = new Date(m.endsAt)
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null
  if (now >= e.getTime() + MAINTENANCE_GRACE_MINUTES * 60_000) return null
  const when = maintenanceWindowText(s, e)
  if (now < s.getTime()) return `Planned maintenance on ${when}, announced with the mint's own key. Failed checks in that window are not counted.`
  return `In planned maintenance: ${when}, announced with the mint's own key. Failed checks are not counted until ${MAINTENANCE_GRACE_MINUTES} minutes after it ends.`
}

export const MAINTENANCE_PANEL_TITLE = 'Announced maintenance'
export const MAINTENANCE_PANEL_SUB = `Windows the mint announced with its own key, from 30 days back. Failed checks inside them and up to ${MAINTENANCE_GRACE_MINUTES} minutes after are not counted.`

/** One row of the History list: the window and whether it is still to come. */
export function maintenanceRowText(m: MaintenanceWindow, now: number): string {
  const s = new Date(m.startsAt), e = new Date(m.endsAt)
  const text = maintenanceWindowText(s, e)
  return now < s.getTime() ? `${text} (upcoming)` : text
}

export function parseMaintenanceWindows(body: unknown): MaintenanceWindow[] {
  const list = (body as { windows?: unknown } | null)?.windows
  if (!Array.isArray(list)) return []
  return list.filter((w): w is MaintenanceWindow =>
    w !== null && typeof w === 'object' && typeof (w as MaintenanceWindow).startsAt === 'string' && typeof (w as MaintenanceWindow).endsAt === 'string')
}
