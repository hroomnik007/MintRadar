// Windows in which OUR probe lost its network (2026-12-10, analysis batch 7). probeCycle.ts drops the failures of a
// cycle classified as a suspected vantage outage (vantageOutage.ts); this file keeps WHEN that happened so the Mints
// page can say it. One row per window: a classified cycle within VANTAGE_GAP_JOIN_MS of the newest window's end extends
// it, otherwise a new window starts. Rows older than VANTAGE_GAP_KEEP_DAYS are deleted on the next write.
import { pool } from './db.js'

export const VANTAGE_GAP_JOIN_MS = 7 * 60_000
export const VANTAGE_GAP_KEEP_DAYS = 30
/** How far back GET /api/probe-gaps looks. */
export const VANTAGE_GAP_SHOWN_HOURS = 24

export interface VantageGap { start: string; end: string }

export async function recordVantageGap(at: Date = new Date()): Promise<void> {
  const extended = await pool.query(
    `UPDATE probe_vantage_gaps SET ended_at = $1
      WHERE id = (SELECT id FROM probe_vantage_gaps ORDER BY ended_at DESC LIMIT 1)
        AND ended_at >= $1::timestamptz - make_interval(secs => $2::double precision / 1000)`,
    [at, VANTAGE_GAP_JOIN_MS],
  )
  if ((extended.rowCount ?? 0) === 0) {
    await pool.query('INSERT INTO probe_vantage_gaps (started_at, ended_at) VALUES ($1, $1)', [at])
  }
  await pool.query(`DELETE FROM probe_vantage_gaps WHERE ended_at < now() - make_interval(days => $1)`, [VANTAGE_GAP_KEEP_DAYS])
}

/** The windows that ended in the last VANTAGE_GAP_SHOWN_HOURS, oldest first. */
export async function recentVantageGaps(hours: number = VANTAGE_GAP_SHOWN_HOURS): Promise<VantageGap[]> {
  const res = await pool.query(
    `SELECT started_at, ended_at FROM probe_vantage_gaps
      WHERE ended_at > now() - make_interval(hours => $1) ORDER BY started_at`,
    [hours],
  )
  return (res.rows as { started_at: Date; ended_at: Date }[]).map(r => ({ start: r.started_at.toISOString(), end: r.ended_at.toISOString() }))
}
