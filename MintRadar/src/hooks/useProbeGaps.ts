import { useQuery } from '@tanstack/react-query'

// When our own probe lost its network in the last 24 hours (GET /api/probe-gaps, 2026-12-10). The Mints page says so,
// because the failed checks of those cycles were not recorded and sent no alerts. A failed request shows nothing: the
// banner is extra information, not a mint state.

export interface ProbeGap { start: string; end: string }

/** The answer checked field by field; null when it is not `{ gaps: [{ start, end }] }` with valid ISO times. */
export function parseProbeGaps(body: unknown): ProbeGap[] | null {
  if (typeof body !== 'object' || body === null) return null
  const gaps = (body as Record<string, unknown>)['gaps']
  if (!Array.isArray(gaps)) return null
  const out: ProbeGap[] = []
  for (const g of gaps) {
    if (typeof g !== 'object' || g === null) return null
    const { start, end } = g as Record<string, unknown>
    if (typeof start !== 'string' || typeof end !== 'string' || Number.isNaN(Date.parse(start)) || Number.isNaN(Date.parse(end))) return null
    out.push({ start, end })
  }
  return out
}

const PROBE_GAPS_REFRESH_MS = 5 * 60_000

export function useProbeGaps(): ProbeGap[] {
  const { data } = useQuery({
    queryKey: ['probe-gaps'],
    queryFn: async () => {
      const res = await fetch('/api/probe-gaps')
      if (!res.ok) return []
      return parseProbeGaps(await res.json().catch(() => null)) ?? []
    },
    staleTime: PROBE_GAPS_REFRESH_MS,
    refetchInterval: PROBE_GAPS_REFRESH_MS,
    refetchIntervalInBackground: false,
    retry: false,
  })
  return data ?? []
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (n: number) => String(n).padStart(2, '0')
function clock(d: Date, now: Date): string {
  const t = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
  return d.toISOString().slice(0, 10) === now.toISOString().slice(0, 10) ? t : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${t}`
}

/** The banner sentence; null without a gap. Times in UTC, another day with its date. */
export function probeGapText(gaps: readonly ProbeGap[], now: Date = new Date()): string | null {
  if (gaps.length === 0) return null
  const spans = gaps.map(g => {
    const a = clock(new Date(g.start), now)
    const b = clock(new Date(g.end), now)
    return a === b ? { a } : { a, b }
  })
  const tail = 'Checks from that time are not counted and sent no alerts.'
  if (spans.length === 1) {
    const s = spans[0]!
    return `Our probe lost its network ${s.b ? `from ${s.a} to ${s.b}` : `at ${s.a}`} UTC. ${tail}`
  }
  const list = spans.map(s => (s.b ? `${s.a}–${s.b}` : s.a))
  return `Our probe lost its network ${spans.length} times in the last 24 hours: ${list.slice(0, -1).join(', ')} and ${list[list.length - 1]!} UTC. ${tail}`
}
