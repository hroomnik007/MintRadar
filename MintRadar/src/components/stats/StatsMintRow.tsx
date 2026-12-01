import { Link } from 'react-router-dom'
import { MintFavicon } from '../mint/MintFavicon'
import { UptimeBars } from '../mint/UptimeBars'
import { MintNameWithDot } from './MintNameWithDot'
import { FROM_STATS, rememberStatsScroll } from '../../utils/statsReturn'

// One mint in a Stats dialog (software version, NUT, city, CDN, failed checks), review 2026-12-01 (M1, B3):
// - a real link to Mint Detail (B3): keyboard reachable, opens in a new tab with Ctrl / the middle button. A plain click
//   leaves the page, which unmounts the dialog with it; a click that opens a new tab leaves the dialog open.
// - the same parts as a Most reliable row (M1): the mint's picture (owner rule of 2026-11-28: always shown), the name
//   with its status dot after the last word, the 30 daily bars and the value in the readout face.

export interface StatsMintRowMint {
  url: string
  iconUrl?: string | null
  online?: boolean | null
  uptimeDaily30?: ReadonlyArray<number | null> | null
}

export function StatsMintRow({ mint, name, value, valueColor }: {
  mint: StatsMintRowMint
  name: string
  /** What the row ends with: the Reliability Score, or the 24 h uptime in the failed-checks dialog. */
  value: string
  valueColor: string
}) {
  return (
    <Link
      to={`/mint/${encodeURIComponent(mint.url)}`}
      state={FROM_STATS}
      onClick={rememberStatsScroll}
      className="nut-modal-row stats-mrow"
    >
      <MintFavicon url={mint.url} name={name} iconUrl={mint.iconUrl ?? null} size={22} />
      <span className="stats-mrow-name"><MintNameWithDot name={name} online={mint.online ?? null} /></span>
      <UptimeBars days={mint.uptimeDaily30} className="stats-top5-bars" />
      <span className="stats-mrow-value" style={{ color: valueColor }}>{value}</span>
    </Link>
  )
}

