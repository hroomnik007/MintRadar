import { useMemo, useState } from 'react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, Text, type XAxisTickContentProps } from 'recharts'
import { formatDate } from '@/utils/formatDate'
import { useIsMobile } from '@/hooks/useIsMobile'
import { trendMarkers, placeMarkerLabels } from '@/utils/methodologyMarkers'
import { selectTrendTicks, trendTickLabels, trendScoreDomain, DESKTOP_TREND_TICK_STEPS, DESKTOP_TREND_TICK_MIN_SPACING, TREND_TICK_STEPS, TREND_TICK_MIN_SPACING } from '@/utils/trendTicks'
import type { TrendPoint, TrendMetric } from './ReliabilityTrendChart'
import { monthStartOf, monthShort } from '@/utils/monthlyReport'

// The recharts part of the Reliability Score trend. It lives in its own file so that ReliabilityTrendChart.tsx (and with
// it the Stats route chunk) does not import recharts statically: this file is loaded with React.lazy when a chart is drawn.

// Axis labels are dates and numbers, not code: the body face (2026-11-18 type change; they were 9px mono).
const AXIS_TICK = { fontSize: 13, fill: 'var(--text3)', fontFamily: 'var(--font-body)' } as const
// One marker label row: the text box of a 12px label is 17px tall, so rows are 18px apart (9px labels had 12px).
const MARKER_ROW_PX = 18
// Width of a "v<N>" label at 12px (the helper's default of 16 was for the 9px label); a grouped label ("v7–9", N2) is
// wider, about 7px per character.
const MARKER_LABEL_PX = 20
const markerLabelPx = (label: string): number => Math.max(MARKER_LABEL_PX, label.length * 7 + 2)
// The chart margin (left -28) and the Y axis (width 60) leave the plot 32px in from the left edge, and the right margin
// is 4px: the first-to-last-point span is the container width minus 36.
const PLOT_INSET = 36

const METRIC_LABEL: Record<TrendMetric, string> = { score: 'Avg Reliability', uptime: 'Network uptime', latency: 'Median latency' }
const metricValue = (d: TrendPoint, m: TrendMetric): number | null =>
  m === 'score' ? d.avgReliability : m === 'uptime' ? d.uptimePct ?? null : d.medianLatencyMs ?? null

/** A round-numbered axis for latency in ms: about four ticks from 0 up to the next round value. */
function latencyDomain(values: readonly number[]): { lo: number; hi: number; ticks: number[] } {
  const max = values.length > 0 ? Math.max(...values) : 100
  const step = [50, 100, 200, 250, 500, 1000, 2000].find(s => max / s <= 4) ?? 5000
  const hi = Math.ceil(max / step) * step || step
  const ticks: number[] = []
  for (let t = 0; t <= hi; t += step) ticks.push(t)
  return { lo: 0, hi, ticks }
}

function ReliabilityTrendPlot({ data: rawData, metric = 'score', reportMonths, onOpenReport, onOpenMethodology }: {
  data: readonly TrendPoint[]
  metric?: TrendMetric
  /** Months with a frozen monthly report (Stats passes them); none = no month lines. */
  reportMonths?: ReadonlySet<string> | undefined
  onOpenReport?: ((month: string) => void) | undefined
  /** The version labels open the methodology change log (N2, review 2026-12-01). */
  onOpenMethodology?: (() => void) | undefined
}) {
  const [width, setWidth] = useState(0)
  // One value per day for the chosen metric; days without it are left out (the line bridges them).
  const data = useMemo(() => rawData.flatMap(d => { const v = metricValue(d, metric); return v === null ? [] : [{ ...d, value: v }] }), [rawData, metric])
  const dates = useMemo(() => data.map(d => d.date), [data])
  const isMobile = useIsMobile()
  const ticks = useMemo(
    () => selectTrendTicks(dates, width - PLOT_INSET, isMobile ? TREND_TICK_MIN_SPACING : DESKTOP_TREND_TICK_MIN_SPACING, isMobile ? TREND_TICK_STEPS : DESKTOP_TREND_TICK_STEPS),
    [dates, width, isMobile],
  )
  const labels = useMemo(() => trendTickLabels(ticks), [ticks])
  const yAxis = useMemo(() => metric === 'latency' ? latencyDomain(data.map(d => d.value)) : trendScoreDomain(data.map(d => d.value)), [data, metric])
  const first = dates[0]
  const last = dates[dates.length - 1]
  const markers = useMemo(() => (metric === 'score' ? trendMarkers(dates) : []), [dates, metric])
  // Monthly reports (owner P2, 2026-11-29): a line on the first day of every month that has a frozen report, its label at
  // the foot of the plot ("Oct report") opens the report. Methodology labels sit at the top, so the two never meet.
  const reportMarkers = useMemo(() => {
    if (metric !== 'score' || !reportMonths || reportMonths.size === 0) return []
    return dates.map(d => monthStartOf(d)).map((m, i) => (m && reportMonths.has(m) ? { month: m, at: dates[i]! } : null)).filter((x): x is { month: string; at: string } => x !== null)
  }, [reportMonths, dates, metric])
  // Version labels next to their lines; they never leave the plot or touch each other (placeMarkerLabels).
  const pxPerIndex = dates.length > 1 ? (width - PLOT_INSET) / (dates.length - 1) : 0
  const labelPlaces = useMemo(
    () => placeMarkerLabels(markers.map(m => dates.indexOf(m.at) * pxPerIndex), width - PLOT_INSET, Math.max(MARKER_LABEL_PX, ...markers.map(m => markerLabelPx(m.label)))),
    [markers, dates, pxPerIndex, width],
  )

  // The newest date sits on the right edge and is right aligned, the oldest point on the left edge is left aligned:
  // neither label is clipped. Every other label is centred on its point.
  const renderTick = ({ x, y, payload, verticalAnchor }: XAxisTickContentProps) => {
    const value = String(payload?.value ?? '')
    const anchor = value === last ? 'end' : value === first ? 'start' : 'middle'
    return (
      <Text x={x} y={y} {...AXIS_TICK} verticalAnchor={verticalAnchor} textAnchor={anchor} className="recharts-cartesian-axis-tick-value">
        {labels.get(value) ?? ''}
      </Text>
    )
  }

  return (
    <ResponsiveContainer width="100%" height="100%" onResize={w => setWidth(prev => (prev === w ? prev : w))}>
      <AreaChart data={data} margin={{top:4,right:4,left:-28,bottom:0}}>
        <defs>
          <linearGradient id="reliabilityGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="var(--accent)" stopOpacity={0.25}/>
            <stop offset="95%" stopColor="var(--accent)" stopOpacity={0}/>
          </linearGradient>
        </defs>
        <XAxis dataKey="date" ticks={ticks} interval={0} tick={renderTick} axisLine={false} tickLine={false} />
        <YAxis domain={[yAxis.lo, yAxis.hi]} ticks={yAxis.ticks} allowDataOverflow tick={AXIS_TICK} axisLine={false} tickLine={false} />
        <Tooltip
          contentStyle={{background:'var(--bg2)',border:'1px solid var(--border)',borderRadius:6,fontSize:13,fontFamily:'var(--font-body)'}}
          labelStyle={{color:'var(--text3)'}}
          labelFormatter={d => formatDate(String(d)) || String(d)}
          formatter={(v) => [v === undefined || v === null ? '—' : metric === 'uptime' ? `${v} %` : metric === 'latency' ? `${v} ms` : v, METRIC_LABEL[metric]]}
        />
        {markers.map((m, i) => (
          <ReferenceLine
            key={m.version}
            x={m.at}
            className="stats-trend-marker"
            stroke="var(--copper)"
            strokeOpacity={0.7}
            strokeWidth={1}
            strokeDasharray="3 3"
            ifOverflow="visible"
            label={({ viewBox }: { viewBox?: { x?: number; y?: number } }) => {
              const { side, row } = labelPlaces[i] ?? { side: 'right', row: 0 }
              const left = side === 'left'
              // N2 (review 2026-12-01): the label is a link to the change log on /methodology.
              return (
                <a
                  href="/methodology#change-log"
                  className="stats-trend-marker-link"
                  aria-label={`Methodology ${m.label.replace('\u2013', ' to ')}: change log`}
                  onClick={e => { if (onOpenMethodology) { e.preventDefault(); onOpenMethodology() } }}
                >
                  <text x={(viewBox?.x ?? 0) + (left ? -3 : 3)} y={(viewBox?.y ?? 0) + 10 + row * MARKER_ROW_PX} textAnchor={left ? 'end' : 'start'} {...AXIS_TICK} fill="var(--action)" textDecoration="underline">
                    {m.label}
                  </text>
                </a>
              )
            }}
          />
        ))}
        {reportMarkers.map(m => (
          <ReferenceLine
            key={`report-${m.month}`}
            x={m.at}
            className="stats-trend-month"
            stroke="var(--text3)"
            strokeOpacity={0.6}
            strokeWidth={1}
            strokeDasharray="2 4"
            ifOverflow="visible"
            label={({ viewBox }: { viewBox?: { x?: number; y?: number; height?: number } }) => {
              const nearEnd = (viewBox?.x ?? 0) > width - 80
              return (
                <a
                  href={`/reports/${m.month}`}
                  className="stats-trend-month-link"
                  onClick={e => { if (onOpenReport) { e.preventDefault(); onOpenReport(m.month) } }}
                >
                  <text x={(viewBox?.x ?? 0) + (nearEnd ? -4 : 4)} y={(viewBox?.y ?? 0) + (viewBox?.height ?? 0) - 6} textAnchor={nearEnd ? 'end' : 'start'} {...AXIS_TICK} fill="var(--action)" textDecoration="underline">
                    {`${monthShort(m.month)} report`}
                  </text>
                </a>
              )
            }}
          />
        ))}
        <Area type="monotone" dataKey="value" stroke="var(--accent)" strokeWidth={1.5} fill="url(#reliabilityGrad)" dot={false} />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export default ReliabilityTrendPlot
