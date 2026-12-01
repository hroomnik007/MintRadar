// The network's last 24 hours on Stats, "The network right now" (review 2026-12-01, B4 and N1).
//
// One population for all three figures: the mints the average-uptime tile already used (not degraded, i.e. not offline
// for more than 24 h, and with a 24 h figure; test mints included). Values are rounded DOWN to one decimal, the rule of
// the mint cards' "Uptime 24 h": a day with a failed check never reads 100 % (the tile used Math.round of whole
// percentages and showed 100 % while 7 mints had failed checks).

export interface Uptime24hMint {
  degraded?: boolean | null
  uptimePct24h?: number | null
  uptimePct24hExact?: number | null
  uptimeHourly24?: ReadonlyArray<number | null> | null
}

const floor1 = (v: number): number => Math.floor(v * 10 + 1e-9) / 10

/** The 24 h uptime of one mint: the one-decimal figure, else the whole percent. */
export function mintUptime24h(m: Uptime24hMint): number | null {
  return m.uptimePct24hExact ?? m.uptimePct24h ?? null
}

/** The mints the 24 h figures are computed over. */
export function uptime24hPopulation<T extends Uptime24hMint>(mints: readonly T[]): T[] {
  return mints.filter(m => m.degraded !== true && mintUptime24h(m) !== null)
}

/** Average 24 h uptime, one decimal rounded down; null without any mint. */
export function averageUptime24h(mints: readonly Uptime24hMint[]): number | null {
  const pop = uptime24hPopulation(mints)
  if (pop.length === 0) return null
  return floor1(pop.reduce((s, m) => s + (mintUptime24h(m) as number), 0) / pop.length)
}

/** Mints with at least one failed check in 24 h (their 24 h uptime is below 100 %), lowest uptime first. */
export function mintsWithFailedCheck<T extends Uptime24hMint>(mints: readonly T[]): T[] {
  return uptime24hPopulation(mints)
    .filter(m => (mintUptime24h(m) as number) < 100)
    .sort((a, b) => (mintUptime24h(a) as number) - (mintUptime24h(b) as number))
}

/**
 * The network per UTC hour, oldest first, the current hour last: the mean of the mints' hourly uptime (the home cards'
 * bars, `uptimeHourly24`), one decimal rounded down; null for an hour no mint has a check for. Empty without data.
 */
export function networkHourly24(mints: readonly Uptime24hMint[]): Array<number | null> {
  const rows = uptime24hPopulation(mints).map(m => m.uptimeHourly24).filter((h): h is ReadonlyArray<number | null> => Array.isArray(h) && h.length > 0)
  const n = Math.max(0, ...rows.map(r => r.length))
  const out: Array<number | null> = []
  for (let i = 0; i < n; i++) {
    // Rows are aligned at the current hour (the last element), so a shorter row starts later.
    const vals = rows.map(r => r[r.length - n + i]).filter((v): v is number => typeof v === 'number')
    out.push(vals.length === 0 ? null : floor1(vals.reduce((s, v) => s + v, 0) / vals.length))
  }
  return out
}

/** "99.6%" / "100%": the tile's figure. */
export function formatUptimePct(v: number): string {
  return `${Number.isInteger(v) ? v : v.toFixed(1)}%`
}

/** The line over the network bars: how many hours fell below the "fine" mark of the bars (99.5 %, dayTone). */
export function hoursBelowText(hours: ReadonlyArray<number | null>): string {
  const below = hours.filter((h): h is number => h !== null && h < 99.5).length
  if (below === 0) return 'Every hour 99.5% or more'
  return `${below} ${below === 1 ? 'hour' : 'hours'} below 99.5%`
}
