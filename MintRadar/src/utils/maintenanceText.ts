// The texts of announced maintenance on Mint Detail (methodology 11, 2026-12-11; backend maintenance.ts). Templates only:
// the operator's event text is never shown.
import { MAINTENANCE_GRACE_MINUTES, maintenanceWindowText } from './maintenanceRules'

export interface MaintenanceWindow { startsAt: string; endsAt: string }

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
