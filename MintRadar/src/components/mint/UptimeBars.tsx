import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { dayTone, uptimeBarsSummary } from '@/utils/uptimeBars'
import './UptimeBars.css'

// 30 bars, one per UTC day, oldest first (2026-11-19 redesign, phase 3): quiet when the day was fine, loud when it was
// not, so a mint's bad days stand out on a page full of healthy ones. Data: /api/mints/known `uptimeDaily30`.
//
// `readouts` (Mint Detail only, owner 2026-11-20): with a mouse, hovering a bar shows that day's date, uptime and time
// down. A visual extra for pointer users only: the whole set keeps its one summary sentence for assistive tech, and the
// day figures are in the History tab. On touch (N1, UI/UX report 2026-11-22; Android has no hover) a tap on a bar shows
// the same readout and a slide along the bars moves it; it goes away after a few seconds or on a tap anywhere else.
// The mouse behaviour is unchanged. The cards have no readouts (they are links), so nothing changes there.

/** How long a readout opened by a tap stays (ms). */
export const TOUCH_READOUT_MS = 4000

export function UptimeBars({ days, variant = 'card', className = '', readouts, unit = 'day', selectable, onSelect, selectHint, summaryHead, toneOf = dayTone, tones, summary }: {
  days: ReadonlyArray<number | null> | null | undefined
  variant?: 'card' | 'wide'
  className?: string
  readouts?: ReadonlyArray<{ date: string; text: string }>
  /** 'hour': the 24 hourly bars of the home cards (owner 2026-11-22); same colours (one mint's hours: see toneOf). */
  unit?: 'day' | 'hour'
  /** Mint Detail (owner 2026-11-26): the bars with an outage open it in the History tab. A mouse click opens it; on touch
   *  the first tap shows the readout with `selectHint` ("Tap again to see it in History") and a second tap opens it. */
  selectable?: ReadonlyArray<boolean>
  onSelect?: (i: number) => void
  selectHint?: { mouse: string; touch: string }
  /** The period in words for assistive tech when the bars are not the last 30 days (the monthly report's days of one month). */
  summaryHead?: string
  /** Colour class of one bar. Default dayTone; the hourly bars of one mint pass mintHourTone (utils/uptimeBars.ts). */
  toneOf?: (pct: number | null) => 'ok' | 'warn' | 'down' | 'none'
  /** Colour class per bar, when it does not follow from the bar's own percentage (Stats network hours: how many mints
   *  failed, review 2026-12-15 F1). Wins over toneOf. */
  tones?: ReadonlyArray<'ok' | 'warn' | 'down' | 'none'>
  /** The sentence for assistive tech, when `tones` say something the percentages alone do not. */
  summary?: string
}) {
  const [hover, setHover] = useState<number | null>(null)
  const [touchOpen, setTouchOpen] = useState(false)
  // The last pointer kind: keeps a touch tap from also counting as a click.
  const lastPointer = useRef<'mouse' | 'touch'>('mouse')
  const rootRef = useRef<HTMLDivElement | null>(null)
  const tipRef = useRef<HTMLDivElement | null>(null)
  // A readout opened by touch closes on a tap outside the bars and after TOUCH_READOUT_MS.
  useEffect(() => {
    if (!touchOpen) return
    const t = window.setTimeout(() => { setTouchOpen(false); setHover(null) }, TOUCH_READOUT_MS)
    const outside = (e: PointerEvent) => {
      if (rootRef.current && e.target instanceof Node && rootRef.current.contains(e.target)) return
      setTouchOpen(false); setHover(null)
    }
    document.addEventListener('pointerdown', outside)
    return () => { window.clearTimeout(t); document.removeEventListener('pointerdown', outside) }
  }, [touchOpen, hover])
  // The readout's width depends on its text (the History hint makes it much wider), so the edge classes alone let it
  // stick out of the panel (owner, 2026-11-26). After each render it is centred on the bar and clamped to the bars' box;
  // it is never wider than the box (CSS max-width, the hint wraps onto a second line).
  useLayoutEffect(() => {
    const root = rootRef.current, el = tipRef.current
    if (!root || !el || hover === null || !days || days.length === 0) return
    const W = root.clientWidth, w = el.offsetWidth
    const centre = ((hover + 0.5) / days.length) * W
    el.style.left = `${Math.min(Math.max(0, W - w), Math.max(0, centre - w / 2))}px`
    el.style.right = 'auto'
    el.style.transform = 'none'
  })
  if (!days || days.length === 0) return null
  const n = days.length
  const dayAt = (el: HTMLElement, clientX: number): number | null => {
    // From the x position, so the gaps and the space above a short bar count as that day too.
    const r = el.getBoundingClientRect()
    if (r.width <= 0) return null
    return Math.min(n - 1, Math.max(0, Math.floor(((clientX - r.left) / r.width) * n)))
  }
  const tip = hover !== null && readouts?.[hover] ? readouts[hover] : null
  const canSelect = (i: number | null): i is number => i !== null && onSelect !== undefined && selectable?.[i] === true
  const hint = canSelect(hover) && selectHint ? selectHint[touchOpen ? 'touch' : 'mouse'] : null
  // Near either end the readout is pinned to that edge so it never sticks out of the panel.
  // The hourly readout ("11:00-12:00 UTC  100% uptime") is wider than a card's half, so it pins to an edge from the
  // 40 % / 60 % mark on; the day readout of Mint Detail keeps its 3 bars.
  const wide = unit === 'hour'
  const edge = wide ? Math.round(n * 0.4) : 3
  const tipAlign = hover === null ? 'mid' : hover < edge ? 'start' : hover > n - 1 - edge ? 'end' : 'mid'
  return (
    <div
      className={`uptime-bars uptime-bars-${variant}${readouts ? ' has-readouts' : ''}${canSelect(hover) ? ' is-selectable' : ''} ${className}`.trim()}
      role="img"
      aria-label={summary ?? uptimeBarsSummary(days, unit, summaryHead)}
      style={{ ['--n' as string]: n }}
      data-unit={unit}
      data-testid="uptime-bars"
      ref={rootRef}
      onPointerMove={readouts ? e => {
        if (e.pointerType !== 'mouse' && !touchOpen) return
        if (e.pointerType === 'mouse') lastPointer.current = 'mouse'
        const i = dayAt(e.currentTarget, e.clientX)
        if (i !== null) setHover(i)
      } : undefined}
      onPointerDown={readouts ? e => {
        if (e.pointerType === 'mouse') { lastPointer.current = 'mouse'; return }
        const i = dayAt(e.currentTarget, e.clientX)
        if (i === null) return
        lastPointer.current = 'touch'
        // A second tap on the same bar while its readout is open opens it (only the bars with an outage).
        if (touchOpen && hover === i && canSelect(i)) { setTouchOpen(false); setHover(null); onSelect?.(i); return }
        setHover(i)
        setTouchOpen(true)
      } : undefined}
      onClick={onSelect ? e => {
        // Touch is handled on pointerdown (tap, then tap again); a click from a mouse or pen opens the day at once.
        if (lastPointer.current === 'touch') return
        const i = dayAt(e.currentTarget, e.clientX)
        if (canSelect(i)) onSelect(i)
      } : undefined}
      onPointerLeave={readouts ? e => { if (e.pointerType === 'mouse') setHover(null) } : undefined}
    >
      {days.map((d, i) => {
        const tone = tones?.[i] ?? toneOf(d)
        // A bad day is drawn as tall as its uptime (at least a stub), so a 40 % day reads lower than a 90 % one.
        const h = tone === 'ok' || tone === 'none' ? 100 : Math.max(22, d ?? 0)
        return (
          <i
            key={i}
            className={`ub-${tone}${hover === i ? ' is-hover' : ''}`}
            style={{ height: `${h}%`, ['--d' as string]: i }}
          />
        )
      })}
      {tip && hover !== null && (
        <div
          ref={tipRef}
          className={`ub-tip ub-tip-${tipAlign}`}
          style={{ ['--x' as string]: `${((hover + 0.5) / n) * 100}%` }}
          aria-hidden="true"
          data-testid="uptime-day-readout"
        >
          <span className="ub-tip-date">{tip.date}</span>
          <span className="ub-tip-text">{tip.text}</span>
          {hint && <span className="ub-tip-hint">{hint}</span>}
        </div>
      )}
    </div>
  )
}
