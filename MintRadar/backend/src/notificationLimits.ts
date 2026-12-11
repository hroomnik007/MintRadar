// Named limits of the server-side notification pipeline (nostrService.ts, dmQuota.ts). Everything a
// future change might want to tune lives here; docs/claude/backend-api-and-data.md states the rules.

export type AlertKind = 'mint_melt' | 'version_outdated' | 'nut_loss'

/** Goes down / Goes up: at most one DM per subscriber, mint and direction per hour. */
export const UPDOWN_COOLDOWN_MINUTES = 60

/** "More alerts": minimum time between two DMs of the same type for one subscriber and mint. */
export const ALERT_COOLDOWN_HOURS: Record<AlertKind, number> = {
  mint_melt: 12,
  version_outdated: 24,
  nut_loss: 24,
}

/**
 * Hysteresis: after an alert condition has fired it is re-armed only after the condition has been
 * clear for this many consecutive probes (probes run every 5 minutes, so 12 is about one hour).
 * The streak is stored per mint (mints.alert_clear_streak_*), so it survives a restart.
 */
export const CLEAR_PROBES_TO_REARM = 12

/**
 * Public key / input fee change DMs: at most one per subscriber and mint per this many hours (2026-12-10, audit run-5
 * hardening). The daily cap below is per subscriber across ALL mints, so a mint that flips its fee every few probes
 * would otherwise use up a subscriber's whole day and silence the alerts of every other mint. Changes inside the
 * cooldown are not sent; they stay on the mint's change log (/api/mints/changes, Mint Detail).
 */
export const CHANGE_DM_COOLDOWN_HOURS = 6

/**
 * Announced maintenance DMs (maintenance.ts, 2026-12-11): at most one per subscriber and mint per this many hours. A
 * newer event replaces a window that has not started, so without it a mint could reschedule every 15 minutes and use up
 * its subscribers' daily cap (shared with every other mint). Windows inside the cooldown are still public on the site.
 */
export const MAINTENANCE_DM_COOLDOWN_HOURS = 6

/** At most this many notification DMs per subscriber pubkey (all mints, all seven types: down, up, the three "More alerts", public key change, input fee change) per window. */
export const DM_DAILY_CAP = 40
/** The window starts with the first DM and lasts this long; the first DM after it starts a new one. */
export const DM_CAP_WINDOW_HOURS = 24

/** Sent once per window when the cap is first exceeded; the rest of the window's DMs are dropped. */
/** The test DM (POST /api/notifications/test, 2026-12-10): fixed text, at most TEST_DM_PER_HOUR per pubkey, never takes a
 *  slot of the daily cap. */
export const TEST_DM_TEXT = '🔔 Test message from MintRadar. Your alerts arrive in this chat.\nhttps://mintradar.org/watchlist'
export const TEST_DM_PER_HOUR = 3

export const DM_CAP_SUMMARY_TEXT =
  `MintRadar paused alerts for the next hours because more than ${DM_DAILY_CAP} were due; details: https://mintradar.org/watchlist`
