// The two small drawings of the monthly report (docs/claude/monthly-reports.md): the network's day-by-day uptime of one
// month, and a mover's daily score line. Plain SVG drawn to one scale, colours from the theme tokens, no chart library
// (the report page does not load recharts).
import { useLayoutEffect, useRef, useState } from 'react'
import { dayMonth } from '@/utils/monthlyReport'

/** The bottom of the day-by-day uptime axis: 90 %, or lower in steps of 5 when a day was lower. The page names it in the
 *  panel's description (the axis does not start at 0). */
export function dailyAxisFloor(daily: ReadonlyArray<{ uptimePct: number | null }>): number {
  const vals = daily.map(d => d.uptimePct).filter((v): v is number => v !== null)
  const min = vals.length > 0 ? Math.min(...vals) : 100
  return Math.min(90, Math.floor(min / 5) * 5)
}

/** Bars of the mean daily uptime of the live mints, on a 90-100 % axis (or lower when a day was lower). The worst day is
 *  named above its bar. */
export function NetworkDailyChart({ daily, label }: { daily: ReadonlyArray<{ day: string; uptimePct: number | null }>; label: string }) {
  // Drawn in CSS pixels at the box's real width, so the 12px labels stay 12px on a phone too.
  const box = useRef<HTMLDivElement | null>(null)
  const [W, setW] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const read = () => setW(Math.round(el.getBoundingClientRect().width))
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const narrow = W > 0 && W < 520
  const H = narrow ? 150 : 170, L = 38, R = 2, T = 22, B = 22
  const vals = daily.map(d => d.uptimePct).filter((v): v is number => v !== null)
  const min = vals.length > 0 ? Math.min(...vals) : 100
  const lo = dailyAxisFloor(daily)
  const n = daily.length || 1
  const gap = narrow ? 2 : 4
  const bw = Math.max(1, (W - L - R - gap * (n - 1)) / n)
  const y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (100 - lo))
  const worst = vals.length > 0 ? daily.findIndex(d => d.uptimePct === min) : -1
  // Whole-percent grid lines only (a 92.5 label did not fit the axis): the bottom, 95 when it is above the bottom, 100.
  const ticks = lo < 95 ? [lo, 95, 100] : [lo, 100]
  const summary = vals.length === 0
    ? `${label}: no data`
    : `${label}: lowest ${min}% on ${dayMonth(daily[worst]!.day + 'T00:00:00Z')}, highest ${Math.max(...vals)}%`
  if (W === 0) return <div ref={box} className="rp-daily-box" style={{ height: 170 }} />
  return (
    <div ref={box} className="rp-daily-box">
    <svg className="rp-daily" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary}>
      {ticks.map(t => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="rp-grid" />
          <text x={L - 8} y={y(t) + 4} textAnchor="end" className="rp-axis">{`${t}%`}</text>
        </g>
      ))}
      {daily.map((d, i) => {
        const x = L + i * (bw + gap)
        const label = i === 0 || (i + 1) % (narrow ? 10 : 5) === 0
        return (
          <g key={d.day}>
            {d.uptimePct !== null && (
              <rect x={x} y={y(d.uptimePct)} width={bw} height={Math.max(1, H - B - y(d.uptimePct))} rx={1.5}
                className={i === worst && min < 99 ? 'rp-bar is-worst' : 'rp-bar'} />
            )}
            {label && <text x={x + bw / 2} y={H - 6} textAnchor="middle" className="rp-axis">{i === 0 ? dayMonth(d.day + 'T00:00:00Z') : String(i + 1)}</text>}
          </g>
        )
      })}
      {worst >= 0 && min < 99 && (() => {
        const x = L + worst * (bw + gap) + bw / 2
        const right = worst > n * 0.75
        return (
          <g>
            <line x1={x} x2={x} y1={T - 4} y2={y(min) - 3} className="rp-call-line" />
            <text x={right ? x - 6 : x + 6} y={T - 6} textAnchor={right ? 'end' : 'start'} className="rp-call">{`${dayMonth(daily[worst]!.day + 'T00:00:00Z')}: ${min}%`}</text>
          </g>
        )
      })()}
    </svg>
    </div>
  )
}

/** A mover's daily score through the month (decorative: the numbers are next to it). */
export function ScoreSpark({ daily, direction }: { daily: ReadonlyArray<number | null>; direction: 'up' | 'down' }) {
  const pts = daily.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] !== null)
  if (pts.length < 2) return <span className="rp-spark" aria-hidden="true" />
  const w = 120, h = 26
  const vs = pts.map(p => p[1])
  const lo = Math.min(...vs) - 2, hi = Math.max(...vs) + 2
  const n = daily.length - 1 || 1
  const d = pts.map(([i, v], k) => `${k === 0 ? 'M' : 'L'}${((i / n) * w).toFixed(1)},${(h - 2 - ((v - lo) / (hi - lo)) * (h - 4)).toFixed(1)}`).join(' ')
  return (
    <svg className={`rp-spark is-${direction}`} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}
