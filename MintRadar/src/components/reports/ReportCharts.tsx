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

/** The start of one of the month's longest outages, marked under the day axis (owner 2026-12-01, point 4). */
export interface ChartEvent { day: number; date: string; text: string }

/** Bars of the mean daily uptime of the live mints, on a 90-100 % axis (or lower when a day was lower). The worst day is
 *  named above its bar; a dashed line marks the month's average; a red diamond under the axis marks the start of each of
 *  the longest outages, named beside it (on narrow boxes numbered, with the names in a list under the chart). */
export function NetworkDailyChart({ daily, label, average = null, events = [] }: {
  daily: ReadonlyArray<{ day: string; uptimePct: number | null }>; label: string
  average?: number | null; events?: ReadonlyArray<ChartEvent>
}) {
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
  const evs = [...events].sort((a, b) => a.day - b.day)
  const L = 42, R = 2, T = 22
  const n = daily.length || 1
  const gap = narrow ? 2 : 4
  const bw = Math.max(1, (W - L - R - gap * (n - 1)) / n)
  const cx = (day: number) => L + (day - 1) * (bw + gap) + bw / 2
  // Event names beside their diamonds: each goes right of its mark, or left when that side would run off the chart, cover
  // another mark or touch a placed name, in one of two rows. When a name finds no free place (outages a day or two apart,
  // or a narrow box), every event is numbered under its mark instead and the names are listed under the chart.
  type EvPlace = { x: number; row: number; anchor: 'start' | 'middle' | 'end'; tx: number; label: string }
  const placed: Array<{ a: number; b: number; row: number }> = []
  const named: EvPlace[] = []
  let numbered = narrow
  for (const [k, e] of evs.entries()) {
    if (numbered) break
    const x = cx(e.day)
    const w = e.text.length * 6.6
    const marks = evs.map(o => cx(o.day)).filter((_, j) => j !== k)
    const free = (a: number, b: number, row: number) => a >= 0 && b <= W - R
      && !(row === 0 && marks.some(m => m > a - 6 && m < b + 6))
      && !placed.some(q => q.row === row && a < q.b + 14 && b > q.a - 14)
    const sides = x + 8 + w > W - R ? (['end', 'start'] as const) : (['start', 'end'] as const)
    let done = false
    for (const row of [0, 1]) {
      for (const side of sides) {
        const a = side === 'start' ? x + 8 : x - 8 - w, b = side === 'start' ? x + 8 + w : x - 8
        if (!done && free(a, b, row)) {
          placed.push({ a, b, row })
          named.push({ x, row, anchor: side, tx: side === 'start' ? x + 8 : x - 8, label: e.text })
          done = true
        }
      }
    }
    if (!done) numbered = true
  }
  const evLayout: EvPlace[] = numbered
    ? evs.reduce<EvPlace[]>((acc, e, k) => {
        const x = cx(e.day)
        // a number that would touch the one before it goes one row lower
        const prev = acc[k - 1]
        const row = prev && x - prev.x < 14 ? prev.row + 1 : 0
        acc.push({ x, row, anchor: 'middle', tx: x, label: String(k + 1) })
        return acc
      }, [])
    : named
  const rows = 1 + Math.max(0, ...evLayout.map(l => l.row))
  // The event band under the day labels.
  const EB = evs.length === 0 ? 0 : numbered ? 26 + rows * 15 : 12 + rows * 18
  const H = (narrow ? 150 : 170) + EB, B = 22 + EB
  const vals = daily.map(d => d.uptimePct).filter((v): v is number => v !== null)
  const min = vals.length > 0 ? Math.min(...vals) : 100
  const lo = dailyAxisFloor(daily)
  const y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (100 - lo))
  const worst = vals.length > 0 ? daily.findIndex(d => d.uptimePct === min) : -1
  // Whole-percent grid lines only (a 92.5 label did not fit the axis): the bottom, 95 when it is above the bottom, 100.
  const ticks = lo < 95 ? [lo, 95, 100] : [lo, 100]
  const summary = vals.length === 0
    ? `${label}: no data`
    : `${label}: lowest ${min}% on ${dayMonth(daily[worst]!.day + 'T00:00:00Z')}, highest ${Math.max(...vals)}%`
      + (average !== null ? `, month average ${average}%` : '')
      + (events.length ? `. Longest outages began: ${[...events].sort((a, b) => a.day - b.day).map(e => `${e.date}, ${e.text}`).join('; ')}` : '')
  if (W === 0) return <div ref={box} className="rp-daily-box" style={{ height: 170 + (events.length ? 30 : 0) }} />
  const base = H - B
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
              <rect x={x} y={y(d.uptimePct)} width={bw} height={Math.max(1, base - y(d.uptimePct))} rx={1.5}
                className={i === worst && min < 99 ? 'rp-bar is-worst' : 'rp-bar'} />
            )}
            {label && <text x={i === n - 1 && x + bw / 2 + 9 > W ? W : x + bw / 2} y={base + 16} textAnchor={i === n - 1 && x + bw / 2 + 9 > W ? 'end' : 'middle'} className="rp-axis">{i === 0 ? dayMonth(d.day + 'T00:00:00Z') : String(i + 1)}</text>}
          </g>
        )
      })}
      {average !== null && average >= lo && (
        <line x1={L} x2={W - R} y1={y(average)} y2={y(average)} className="rp-avg" />
      )}
      {evLayout.map((l, k) => {
        const my = base + 31
        const ty = numbered ? my + 17 + l.row * 15 : my + 4 + l.row * 18
        return (
          <g key={`${evs[k]!.day}-${k}`}>
            <path d={`M${l.x} ${my - 5}l4 4-4 4-4-4z`} className="rp-ev-mark" />
            {!numbered && l.row === 1 && <line x1={l.x} x2={l.x} y1={my + 4} y2={ty - 4} className="rp-ev-line" />}
            <text x={l.tx} y={ty} textAnchor={l.anchor} className="rp-ev">{l.label}</text>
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
    {numbered && evs.length > 0 && (
      <ol className="rp-evlist">
        {evs.map((e, k) => <li key={`${e.day}-${k}`}><b>{k + 1}</b><span>{e.date}: {e.text}</span></li>)}
      </ol>
    )}
    </div>
  )
}

/** A mover's daily score through the month (decorative: the numbers are next to it). */
export function ScoreSpark({ daily, direction }: { daily: ReadonlyArray<number | null>; direction: 'up' | 'down' }) {
  const pts = daily.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] !== null)
  if (pts.length < 2) return <span className="rp-spark" aria-hidden="true" />
  const w = 120, h = 26
  const vs = pts.map(p => p[1])
  // At least 40 points high, so a dip of 12 points does not look like a fall of 45.
  const mid = (Math.min(...vs) + Math.max(...vs)) / 2, half = Math.max(Math.max(...vs) - Math.min(...vs) + 4, 40) / 2
  const lo = mid - half, hi = mid + half
  const n = daily.length - 1 || 1
  const d = pts.map(([i, v], k) => `${k === 0 ? 'M' : 'L'}${((i / n) * w).toFixed(1)},${(h - 2 - ((v - lo) / (hi - lo)) * (h - 4)).toFixed(1)}`).join(' ')
  return (
    <svg className={`rp-spark is-${direction}`} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}
