// Announced maintenance (methodology 11, 2026-12-11): the rules of the Nostr event a mint operator publishes before
// planned downtime, and the one text form of a window. This frontend copy is byte-identical to
// backend/src/shared/maintenanceRules.ts (code, comments aside); src/__tests__/sharedModules.test.ts fails when they
// drift. SOURCE OF TRUTH is the backend file. Rules and format: docs/claude/scoring-and-probing.md ("Announced maintenance").

/** Addressable event kind (free in the NIPs registry on 2026-12-11; 38172/38173 are NIP-87 announcements). */
export const MAINTENANCE_KIND = 38190
/** The event must be created at least this long before the window starts. */
export const MAINTENANCE_MIN_NOTICE_HOURS = 1
/** Longest window. */
export const MAINTENANCE_MAX_HOURS = 6
/** At most this many windows of one mint whose starts lie within 30 days of each other. */
export const MAINTENANCE_MAX_PER_30_DAYS = 4
/** Failed checks are still not counted this long after the window ends. */
export const MAINTENANCE_GRACE_MINUTES = 15

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (n: number): string => String(n).padStart(2, '0')
const day = (d: Date): string => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
const time = (d: Date): string => `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`

/** "12 Dec, 02:00–04:00 UTC"; across midnight "12 Dec 23:00 – 13 Dec 02:00 UTC". */
export function maintenanceWindowText(startsAt: Date, endsAt: Date): string {
  if (day(startsAt) === day(endsAt)) return `${day(startsAt)}, ${time(startsAt)}–${time(endsAt)} UTC`
  return `${day(startsAt)} ${time(startsAt)} – ${day(endsAt)} ${time(endsAt)} UTC`
}
