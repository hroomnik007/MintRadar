// Daily snapshots (report 2026-12-20, S1 and S4). Once an hour after a probe cycle the network figures of "The network right
// now" and every mint's score components are upserted into the row of the current UTC day, so the row of a past day holds
// the LAST value of that day. Stats compares today with the row of yesterday; the Score movers name the components that
// moved by comparing the stored components with the row at-or-before 7 / 30 days ago. Only numbers, no text.
// The definitions mirror the frontend ones on purpose (src/utils/networkUptime24h.ts: the population is the mints that are
// not degraded and have a 24 h figure, values rounded down to one decimal; online = latest probe answered).
import { pool } from './db.js'
import { loadKnownMints } from './knownMintsSnapshot.js'
import { stats } from './routes/stats.js'

export const DAILY_SNAPSHOT_MIN_GAP_MS = 55 * 60_000
export const DAILY_KEEP_DAYS = 120
let lastRunAt = 0

interface KnownRow { url?: unknown; online?: unknown; degraded?: unknown; uptimePct24h?: unknown; uptimePct24hExact?: unknown }
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export interface NetworkFigures { tracked: number; online: number; avgUptime24h: number | null; failedCheck: number }

/** The four counted figures from the /api/mints/known rows, defined as the Stats tiles define them. */
export function networkFigures(rows: readonly KnownRow[]): NetworkFigures {
  const up = rows
    .filter(r => r.degraded !== true)
    .map(r => num(r.uptimePct24hExact) ?? num(r.uptimePct24h))
    .filter((v): v is number => v !== null)
  const avg = up.length === 0 ? null : Math.floor(up.reduce((a, b) => a + b, 0) / up.length * 10 + 1e-9) / 10
  return { tracked: rows.length, online: rows.filter(r => r.online === true).length, avgUptime24h: avg, failedCheck: up.filter(v => v < 100).length }
}

export async function recordDailySnapshots(now = Date.now(), force = false): Promise<void> {
  if (!force && now - lastRunAt < DAILY_SNAPSHOT_MIN_GAP_MS) return
  lastRunAt = now
  try {
    const known = await loadKnownMints()
    const rows = Array.isArray(known.data) ? (known.data as KnownRow[]) : []
    if (rows.length === 0) return
    const f = networkFigures(rows)
    const latency = num((await stats.get() as { avgLatency24h?: unknown }).avgLatency24h)
    await pool.query(
      `INSERT INTO network_daily (day, tracked, online, avg_uptime_24h, failed_check, latency_ms)
       VALUES ((NOW() AT TIME ZONE 'UTC')::date, $1, $2, $3, $4, $5)
       ON CONFLICT (day) DO UPDATE SET tracked = $1, online = $2, avg_uptime_24h = $3, failed_check = $4, latency_ms = $5, updated_at = NOW()`,
      [f.tracked, f.online, f.avgUptime24h, f.failedCheck, latency === null ? null : Math.round(latency)])
    // One statement for all mints: the stored breakdown's component points, from mints.score_breakdown.
    await pool.query(
      `INSERT INTO mint_score_daily (url, day, score, parts)
       SELECT url, (NOW() AT TIME ZONE 'UTC')::date, last_reliability_score,
              jsonb_build_object('uptime', (score_breakdown->'uptime'->>'points')::numeric, 'audit', (score_breakdown->'audit'->>'points')::numeric,
                'nuts', (score_breakdown->'nuts'->>'points')::numeric, 'version', (score_breakdown->'version'->>'points')::numeric,
                'contact', (score_breakdown->'contact'->>'points')::numeric,
                'caps', COALESCE((score_breakdown->'auditCap'->>'points')::numeric, 0) + COALESCE((score_breakdown->'newMintCap'->>'points')::numeric, 0))
         FROM mints WHERE last_reliability_score IS NOT NULL AND score_breakdown IS NOT NULL
       ON CONFLICT (url, day) DO UPDATE SET score = EXCLUDED.score, parts = EXCLUDED.parts`)
    await pool.query(`DELETE FROM network_daily WHERE day < (NOW() AT TIME ZONE 'UTC')::date - $1::int`, [DAILY_KEEP_DAYS])
    await pool.query(`DELETE FROM mint_score_daily WHERE day < (NOW() AT TIME ZONE 'UTC')::date - $1::int`, [DAILY_KEEP_DAYS])
  } catch (err) {
    console.error('[daily-snapshots] failed:', err instanceof Error ? err.message : err)
  }
}

export const PART_NAMES = ['uptime', 'audit', 'nuts', 'version', 'contact', 'caps'] as const
export type PartName = typeof PART_NAMES[number]
export interface ScoreReason { part: PartName; delta: number }

/** The components whose points changed between two stored rows, biggest change first; changes under one point are left out. */
export function scoreReasons(then: Record<string, unknown> | null, now: Record<string, unknown> | null, max = 2): ScoreReason[] {
  if (!then || !now) return []
  const out: ScoreReason[] = []
  for (const p of PART_NAMES) {
    const a = num(then[p]); const b = num(now[p])
    if (a === null || b === null) continue
    const d = Math.round(b - a)
    if (Math.abs(d) >= 1) out.push({ part: p, delta: d })
  }
  return out.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta)).slice(0, max)
}
