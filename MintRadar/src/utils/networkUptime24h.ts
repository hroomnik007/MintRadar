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

// ── Who failed, per hour (review 2026-12-15, F1) ──────────────────────────────────────────────────────────────────
// The bars were coloured by the network AVERAGE against 99.5 %: one mint down of 47 pulls the mean to ~97.9 %, so a
// single bad mint turned the whole strip amber for 13 hours while Network health read "Healthy". The colour now says how
// many mints had a failed check in that hour, and the readout names them.

/** At most this many mints with a failed check in one hour still read as a fine hour for the network. */
export const NETWORK_HOUR_OK_MAX_FAILING = 1
/** From this many mints with a failed check in one hour on, the hour is red. */
export const NETWORK_HOUR_DOWN_MIN_FAILING = 5

/**
 * Per UTC hour, oldest first, aligned exactly like networkHourly24: the mints whose hourly uptime in that hour is below
 * 100 % (at least one failed check), lowest first. An hour no mint has a check for is null.
 */
export function networkHourFailures<T extends Uptime24hMint>(mints: readonly T[]): Array<T[] | null> {
  const rows = uptime24hPopulation(mints).filter(m => Array.isArray(m.uptimeHourly24) && m.uptimeHourly24.length > 0)
  const n = Math.max(0, ...rows.map(m => (m.uptimeHourly24 as ReadonlyArray<number | null>).length))
  const out: Array<T[] | null> = []
  for (let i = 0; i < n; i++) {
    const at = rows.map(m => {
      const h = m.uptimeHourly24 as ReadonlyArray<number | null>
      return { m, v: h[h.length - n + i] }
    }).filter((x): x is { m: T; v: number } => typeof x.v === 'number')
    out.push(at.length === 0 ? null : at.filter(x => x.v < 100).sort((a, b) => a.v - b.v).map(x => x.m))
  }
  return out
}

/** Bar colour of one network hour from the number of mints with a failed check in it (null: no checks). */
export function networkHourTone(failing: number | null): 'ok' | 'warn' | 'down' | 'none' {
  if (failing === null) return 'none'
  if (failing <= NETWORK_HOUR_OK_MAX_FAILING) return 'ok'
  if (failing < NETWORK_HOUR_DOWN_MIN_FAILING) return 'warn'
  return 'down'
}

/** The line over the network bars: how many mints had a failed check, in how many of the hours. As short as the old
 *  "13 hours below 99.5%": it shares one line with "Network, last 24 hours" down to the 768 px column. */
export function networkHoursText(failures: ReadonlyArray<ReadonlyArray<{ url: string }> | null>): string {
  const checked = failures.filter((f): f is ReadonlyArray<{ url: string }> => f !== null)
  const hours = checked.filter(f => f.length > 0).length
  if (hours === 0) return 'All mints answered'
  const mints = new Set(checked.flatMap(f => f.map(m => m.url))).size
  return `${mints} ${mints === 1 ? 'mint' : 'mints'} failed in ${hours} h`
}

/** The readout text of one network hour: its average and who failed ("MintLND, Nuts and 2 more"). */
export function networkHourReadoutText(pct: number | null, failing: ReadonlyArray<string> | null): string {
  if (pct === null || failing === null) return 'No checks this hour'
  if (failing.length === 0) return 'Every mint answered'
  const shown = failing.slice(0, 3).join(', ')
  const more = failing.length > 3 ? ` and ${failing.length - 3} more` : ''
  return `Failed checks: ${shown}${more}`
}

/** One sentence for assistive tech, the same facts as the colours and the line above the bars. */
export function networkHoursSummary(failures: ReadonlyArray<ReadonlyArray<unknown> | null>): string {
  const checked = failures.filter((f): f is ReadonlyArray<unknown> => f !== null)
  const warn = checked.filter(f => networkHourTone(f.length) === 'warn').length
  const down = checked.filter(f => networkHourTone(f.length) === 'down').length
  const head = 'Network, last 24 hours'
  if (warn + down === 0) return `${head}: in every checked hour at most ${NETWORK_HOUR_OK_MAX_FAILING} mint had a failed check`
  return `${head}: ${warn + down} of ${checked.length} checked hours had ${NETWORK_HOUR_OK_MAX_FAILING + 1} or more mints with a failed check` +
    (down > 0 ? `, ${down} of them ${NETWORK_HOUR_DOWN_MIN_FAILING} or more` : '')
}
