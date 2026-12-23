import { memo } from 'react'
import {
  XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, LineChart, Line,
} from 'recharts'
import { latencyScale } from '@/utils/chartScale'

// The History tab's line chart. Lives in its own file so recharts (~350 kB) is a separate chunk that Mint Detail
// loads with React.lazy only when the History tab is opened (see MintDetail.tsx).

export interface HistoryChartPoint { label: string; latency: number | null; uptime: number | null; reliability: number | null }

// memo: MintDetailContent re-renders on every useNow tick (30 s) and the inline margin/tick/style objects below are
// new on each render, which made recharts rebuild its points and replay the line animation (~90 commits per tick).
// With memo the chart only re-renders when data, metric, interval or height actually change.
function MintDetailHistoryChart({ data, metric, interval, height, narrow = false }: {
  data: HistoryChartPoint[]
  /** Phone width: half as many X labels. */
  narrow?: boolean
  metric: 'latency' | 'uptime' | 'reliability'
  interval: '24h' | '7d' | '30d' | '90d'
  height: number
}) {
  const latency = metric === 'latency' ? latencyScale(data.map(d => d.latency)) : null
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 4, right: 16, left: 10, bottom: 4 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 13, fill: 'var(--text3)' }}
          // B3 (2026-12-22): room between the lowest value ("0 ms") and the first date, which touched at the origin.
          tickMargin={8}
          axisLine={false} tickLine={false}
          // M9 (UI/UX report 2026-11-22): on a phone the last date label ("22 Nov") was cut at the right edge; the
          // review of 2026-11-27 (D-C) found "27 No" cut on the desktop too, so the padding is the same at every width.
          padding={{ left: 0, right: 12 }}
          // At most one label per day (every 4th bucket for 24h); on a phone every second one, or seven "13 Nov" labels
          // run together (2026-11-19 redesign).
          interval={(() => {
            const base = interval === '24h' ? 4 : data.length <= 7 ? 1 : Math.ceil(data.length / 7)
            return base * (narrow ? 2 : 1) - 1
          })()}
        />
        <YAxis
          tick={{ fontSize: 13, fill: 'var(--text3)' }}
          axisLine={false} tickLine={false}
          width={60}
          domain={latency ? latency.domain : [0, 100]}
          {...(latency ? { ticks: latency.ticks } : {})}
          tickFormatter={(v: number) => metric === 'latency' ? `${Math.round(v)} ms` : metric === 'uptime' ? `${Math.round(v)}%` : `${Math.round(v)}`}
        />
        <Tooltip
          contentStyle={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 8, fontFamily: 'var(--font-body)', fontSize: 13 }}
          formatter={(value) => [metric === 'latency' ? `${String(value)} ms` : metric === 'uptime' ? `${String(value)}%` : String(value), metric === 'latency' ? 'Latency' : metric === 'uptime' ? 'Uptime' : 'Reliability Score']}
        />
        <Line
          type="monotone"
          dataKey={metric}
          stroke="var(--accent)"
          dot={false}
          strokeWidth={2}
          // Short: with the default 1.5 s the chart stood empty for a moment after every period or metric switch.
          animationDuration={350}
          connectNulls
        />
      </LineChart>
    </ResponsiveContainer>
  )
}

export default memo(MintDetailHistoryChart)
