// Which components of the Reliability Score moved, from two sets of component points. PURE: used by the Score movers of
// Stats (daily snapshots, networkDaily.ts) and by the monthly report (month averages, monthlyReport.ts).
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export const PART_NAMES = ['uptime', 'audit', 'nuts', 'version', 'contact', 'caps'] as const
export type PartName = typeof PART_NAMES[number]
export interface ScoreReason { part: PartName; delta: number }

/** The components whose points changed between two sets, biggest change first; changes under one point are left out. */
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
