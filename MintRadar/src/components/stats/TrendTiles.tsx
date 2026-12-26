import type { TrendMetric, TrendPoint } from './ReliabilityTrendChart'

const TILES: ReadonlyArray<{ metric: TrendMetric; label: string; unit: string; value: (p: TrendPoint) => number | null | undefined }> = [
  { metric: 'score', label: 'Score', unit: '', value: p => p.avgReliability },
  { metric: 'uptime', label: 'Uptime', unit: '%', value: p => p.uptimePct },
  { metric: 'latency', label: 'Latency', unit: 'ms', value: p => p.medianLatencyMs },
]

/**
 * The metrics of the network chart (S1, owner-approved 2026-12-22 on phones, 2026-12-23 on desktop): each one is a tile with its newest
 * value and its range in the period, and the picked tile is what the chart draws. The three metric buttons looked like one
 * control with 30d | 90d; now only the period is a switch. Three tiles in a row on phones, a column beside the chart above.
 */
export function TrendTiles({ data, metric, periodDays, onPick }: {
  data: readonly TrendPoint[] | undefined
  metric: TrendMetric
  periodDays: number
  onPick: (m: TrendMetric) => void
}) {
  return (
    <div className="stats-tt" role="group" aria-label="Metric">
      {TILES.map(t => {
        const values = (data ?? []).map(t.value).filter((v): v is number => typeof v === 'number')
        const now = values.at(-1)
        const range = now === undefined ? null : `${Math.min(...values)} to ${Math.max(...values)}`
        const spoken = now === undefined ? '' : `: ${now}${t.unit && ` ${t.unit}`} now, ${range} in ${periodDays} days`
        return (
          <button key={t.metric} type="button" className="stats-tt-tile" aria-pressed={metric === t.metric} aria-label={`Show ${t.metric} trend${spoken}`} onClick={() => onPick(t.metric)}>
            <span className="stats-tt-label">{t.label}</span>
            <span className={`stats-tt-value${t.metric === 'score' ? ' is-score' : ''}`}>{now ?? '—'}{now !== undefined && t.unit && <small>{t.unit}</small>}</span>
            <span className="stats-tt-range">{range ?? '\u00a0'}</span>
          </button>
        )
      })}
    </div>
  )
}
