import { METHODOLOGY_CHANGES, type MethodologyChange } from './methodology'
import { formatDate } from './formatDate'

// Where the Reliability Score methodology changed (METHODOLOGY_CHANGES), for the markers on the Reliability Score
// trend chart and the note under the movers. Entry 0 is the initial formula, not a change, so it is never marked.
// Dates are YYYY-MM-DD (UTC) like the chart's categories, so plain string comparison orders them.

const DAY_MS = 86_400_000

const realChanges = (changes: readonly MethodologyChange[]): MethodologyChange[] => changes.slice(1)

/** Changes dated between `from` and `to` (YYYY-MM-DD, both included), oldest first. */
export function methodologyChangesInRange(from: string, to: string, changes: readonly MethodologyChange[] = METHODOLOGY_CHANGES): MethodologyChange[] {
  return realChanges(changes).filter(c => c.date >= from && c.date <= to)
}

/** Changes inside the last `days` days up to `now` (UTC dates). */
export function methodologyChangesInWindow(days: number, now: number = Date.now(), changes: readonly MethodologyChange[] = METHODOLOGY_CHANGES): MethodologyChange[] {
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10)
  return methodologyChangesInRange(iso(now - days * DAY_MS), iso(now), changes)
}

/**
 * Versions that did not change how the score is computed, so the score chart draws no line for them (review 2026-12-01,
 * N2). v6 (2026-10-28) only changed the recommendation gate: "the score formula is unchanged" (METHODOLOGY_CHANGES).
 */
export const SCORE_UNCHANGED_VERSIONS: ReadonlySet<number> = new Set([6])

/** Changes this close together (days from the first of a group) share one line on the score chart (N2). */
export const MARKER_GROUP_DAYS = 7

export interface TrendMarker {
  /** The first version of the group (the React key). */
  version: number
  /** Every version on this line, oldest first (one, or several released within MARKER_GROUP_DAYS). */
  versions: number[]
  /** The changes, oldest first. */
  changes: MethodologyChange[]
  /** The first change date, YYYY-MM-DD. */
  date: string
  /** The chart point the marker sits on: the first data date on or after the first change date. */
  at: string
  /** "v2", "v2–3", "v4, v6". */
  label: string
}

function markerLabel(versions: readonly number[]): string {
  if (versions.length === 1) return `v${versions[0]}`
  const consecutive = versions.every((v, i) => i === 0 || v === versions[i - 1]! + 1)
  return consecutive ? `v${versions[0]}\u2013${versions[versions.length - 1]}` : versions.map(v => `v${v}`).join(', ')
}

/**
 * Markers for a chart whose category dates are `dates` (ascending): changes inside the shown period only, without the
 * versions that left the score as it was, and with changes released within MARKER_GROUP_DAYS of each other on one line.
 */
export function trendMarkers(dates: readonly string[], changes: readonly MethodologyChange[] = METHODOLOGY_CHANGES): TrendMarker[] {
  const first = dates[0]
  const last = dates[dates.length - 1]
  if (first === undefined || last === undefined) return []
  const shown = methodologyChangesInRange(first, last, changes).filter(c => !SCORE_UNCHANGED_VERSIONS.has(c.version))
  const groups: MethodologyChange[][] = []
  for (const c of shown) {
    const g = groups[groups.length - 1]
    if (g && (Date.parse(c.date) - Date.parse(g[0]!.date)) / DAY_MS <= MARKER_GROUP_DAYS) g.push(c)
    else groups.push([c])
  }
  return groups.map(g => {
    const versions = g.map(c => c.version)
    return { version: versions[0]!, versions, changes: g, date: g[0]!.date, at: dates.find(d => d >= g[0]!.date) ?? last, label: markerLabel(versions) }
  })
}

const shortDate = (date: string): string => formatDate(date, { year: false })

function joinAnd(parts: readonly string[]): string {
  return parts.length <= 1 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/** Text alternative of the chart markers; '' when there are none. */
export function trendMarkersSummary(markers: readonly TrendMarker[]): string {
  return markers.map(m => `Methodology changed to ${joinAnd(m.changes.map(c => `v${c.version} on ${shortDate(c.date)}`))}.`).join(' ')
}

/** The muted line under the movers; '' when the window holds no change. */
export function moversMethodologyNote(changes: readonly MethodologyChange[]): string {
  if (changes.length === 0) return ''
  // S12 (UI/UX review 2026-12-16): versions of the same day share their date ("14 Dec (v12, v13)"), and the last two
  // days are joined with "and" ("on 11 Dec (v11) and 14 Dec (v12, v13)").
  const days: Array<{ date: string; versions: number[] }> = []
  for (const c of changes) {
    const day = shortDate(c.date)
    const last = days[days.length - 1]
    if (last && last.date === day) last.versions.push(c.version)
    else days.push({ date: day, versions: [c.version] })
  }
  const parts = days.map(d => `${d.date} (${d.versions.map(v => `v${v}`).join(', ')})`)
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]!
  return `Includes ${changes.length === 1 ? 'a methodology change' : 'methodology changes'} on ${list}.`
}

export interface MarkerLabelPlace {
  side: 'left' | 'right'
  /** 0 = top line; a label that would touch another one moves down one row. */
  row: number
}

/**
 * Where each marker's version label goes. `xs` are the marker positions in px from the left edge of the plot
 * (ascending), `plotWidth` the plot width. A label sits right of its line (left of it when a line follows closely), or the
 * other side when that one is out of the plot or taken; when both sides touch a neighbour it drops to the next row.
 */
export function placeMarkerLabels(xs: readonly number[], plotWidth: number, labelWidth = 16, gap = 3, maxRows = 3): MarkerLabelPlace[] {
  const placed: Array<{ left: number; right: number; row: number }> = []
  return xs.map((x, i) => {
    // Next to a following line the label goes left, so the labels read in the order of their lines.
    const nextClose = i + 1 < xs.length && xs[i + 1]! - x < labelWidth + 2 * gap
    const sides = nextClose ? (['left', 'right'] as const) : (['right', 'left'] as const)
    for (let row = 0; row < maxRows; row++) {
      for (const side of sides) {
        const left = side === 'right' ? x + gap : x - gap - labelWidth
        const right = left + labelWidth
        const inside = left >= 0 && right <= plotWidth
        const free = placed.every(p => p.row !== row || right + 1 <= p.left || left >= p.right + 1)
        if (inside && free) {
          placed.push({ left, right, row })
          return { side, row }
        }
      }
    }
    placed.push({ left: x + gap, right: x + gap + labelWidth, row: 0 })
    return { side: 'right', row: 0 }
  })
}
