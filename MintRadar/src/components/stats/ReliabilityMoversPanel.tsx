import { InfoTooltip } from '../InfoTooltip'
import type { ReactNode } from 'react'
import { TrendingUp, TrendingDown } from 'lucide-react'
import { Link } from 'react-router-dom'
import { FROM_STATS, rememberStatsScroll } from '../../utils/statsReturn'
import { MintFavicon } from '../mint/MintFavicon'
import { reasonParts } from '../../utils/moverReasons'

export interface ReliabilityMover {
  url: string
  name: string | null
  delta: number
  /** S4 (report 2026-12-20): the score components that moved most, from the daily snapshots; absent without a stored row that old. */
  reasons?: Array<{ part: string; delta: number }>
}

export interface ReliabilityMoversData {
  risers: ReliabilityMover[]
  fallers: ReliabilityMover[]
}

interface ReliabilityMoversPanelProps {
  period: '7d' | '30d'
  onPeriodChange: (period: '7d' | '30d') => void
  data: ReliabilityMoversData | undefined
  // True only on the very first load, when there is no data (not even stale
  // previous-period data) to show — renders a skeleton, never "No data yet".
  loading: boolean
  // True when data IS shown but a fresh fetch is in flight (background refresh,
  // or the 7d↔30d switch while keepPreviousData holds the old rows) — dims the
  // existing rows slightly instead of blanking them.
  refreshing?: boolean
  /** Called on a click on a row, before the link leaves the page (optional; the row is a link to Mint Detail). */
  onMintClick?: (url: string) => void
  getDisplayName: (mover: ReliabilityMover) => string
  getIconUrl: (mover: ReliabilityMover) => string | null
  /** The mint's current score and state from the mint list (review 2026-11-28, S2): "before → now" and the status dot. */
  getCurrent?: (mover: ReliabilityMover) => { score: number | null; online: boolean | null; lastOnlineAt?: string | null } | null
  // Optional muted line under the rows.
  footer?: ReactNode
  // Optional note ABOVE the rows, under the panel head: the methodology note (supplied by Stats.tsx). It explains why the
  // deltas below moved, so it is read before them (2026-11-15 audit; it was the footer). Same box as before, so the
  // reserved panel height (Stats.css --stats-reserve-note) is unchanged.
  note?: ReactNode
}

function SkeletonRows() {
  return (
    <div className="stats-movers-skeleton" aria-hidden="true">
      {[0, 1, 2].map(i => (
        <div key={i} className="stats-movers-sk-row">
          <div className="stats-movers-sk-avatar" />
          <div className="stats-movers-sk-lines">
            <div className="stats-movers-sk-line" style={{ width: '58%' }} />
            <div className="stats-movers-sk-line" style={{ width: '38%' }} />
          </div>
          <div className="stats-movers-sk-badge" />
        </div>
      ))}
    </div>
  )
}

// Extracted from Stats.tsx (rather than kept inline like its sibling modals)
// specifically so the toggle/empty-state/color-differentiation behavior can
// be unit-tested without mounting the whole Stats page — see
// ReliabilityMoversPanel.test.tsx. No `@/...`-aliased imports: vitest.config.ts has
// no path-alias resolution (unlike vite.config.ts), so this component takes
// all data via props instead of reaching into hooks/utils itself, and imports
// MintFavicon by relative path.
/** S4 (report 2026-12-20): how long a mint that is offline now has been silent, "6 h" / "3 d"; null without a usable time. */
function offlineFor(lastOnlineAt: string | null | undefined): string | null {
  if (!lastOnlineAt) return null
  const t = Date.parse(lastOnlineAt)
  if (!Number.isFinite(t)) return null
  const h = (Date.now() - t) / 3_600_000
  if (h < 1) return 'under 1 h'
  return h < 48 ? `${Math.floor(h)} h` : `${Math.floor(h / 24)} d`
}

export function ReliabilityMoversPanel({ period, onPeriodChange, data, loading, refreshing = false, onMintClick, getDisplayName, getIconUrl, getCurrent, footer, note }: ReliabilityMoversPanelProps) {
  // Row markup mirrors .stats-top5-row (Most Reliable, in Stats.tsx) — favicon,
  // name on top with its hostname underneath, value flush right — so the two
  // panels in the same grid row read as one visual family. Only the right-hand
  // value differs: a colored delta badge instead of a plain percentage.
  const renderRows = (movers: ReliabilityMover[], direction: 'up' | 'down') => {
    if (!data) {
      // Skeleton while the request is still in flight; "No data yet" only once
      // the query has settled without ever producing data (e.g. a failed fetch).
      if (loading) return <SkeletonRows />
      return <div style={{ color: 'var(--text3)', fontSize: 13, fontFamily: 'var(--font-body)' }}>No data yet</div>
    }
    if (movers.length === 0) {
      return <div className="stats-movers-empty">No significant changes this period</div>
    }
    return movers.map(m => {
      const name = getDisplayName(m)
      // Review 2026-11-28 (S2): no host line (it cut the names off); the score before and now under the name, and the
      // mint's state as the dot after its name (green online, red offline), the word for screen readers only.
      const cur = getCurrent?.(m) ?? null
      const now = cur?.score ?? null
      return (
        // A real link (B3, review 2026-12-01): it opens in a new tab with Ctrl or the middle button. The last word of the
        // name and the status dot stay together (B1).
        <Link key={m.url} to={`/mint/${encodeURIComponent(m.url)}`} state={FROM_STATS} className="stats-top5-row" onClick={() => { rememberStatsScroll(); onMintClick?.(m.url) }}>
          <MintFavicon url={m.url} name={name} iconUrl={getIconUrl(m)} size={22} />
          <div style={{ flex: 1, minWidth: 0 }}>
            {/* UI/UX review 2026-12-16 (B1): one line with an ellipsis and the full name in the title, the status dot before
                the name, so a long name (mint.nostrzap.me) can no longer run over the delta on the right. */}
            <div className="stats-movers-name" title={name}>
              {cur?.online != null && <span className={`stats-movers-dot${cur.online ? ' on' : ''}`} aria-hidden="true" />}
              <span className="stats-movers-nm">{name}</span>
              {cur?.online != null && <span className="sr-only">{cur.online ? 'online' : 'offline'}</span>}
            </div>
            {/* Stats D1 (owner-approved mockup 2026-12-20): one line under the name, "70 → 90 · offline 6 d · Audit +15 · Uptime +5",
                each reason in the colour of its direction; it wraps on phones instead of being cut off. */}
            {(now !== null || reasonParts(m.reasons).length > 0) && (
              <div className="stats-movers-l2">
                {now !== null && <span className="stats-movers-fromto" data-testid="movers-from-to">{now - m.delta} → {now}</span>}
                {now !== null && cur?.online === false && offlineFor(cur.lastOnlineAt) !== null && <span className="stats-movers-off" data-testid="movers-offline"> · offline {offlineFor(cur.lastOnlineAt)}</span>}
                {reasonParts(m.reasons).length > 0 && (
                  <span className="stats-movers-why" data-testid="movers-why">
                    {now !== null && ' · '}
                    {reasonParts(m.reasons).map((r, i) => (
                      <span key={r.label}>{i > 0 && ' · '}{r.label} <span className={r.delta > 0 ? 'is-up' : 'is-down'}>{r.text}</span></span>
                    ))}
                  </span>
                )}
              </div>
            )}
          </div>
          <span className={`stats-movers-delta ${direction}`}>{direction === 'up' ? '+' : ''}{m.delta}</span>
        </Link>
      )
    })
  }

  return (
    <div className="stats-panel stats-movers-panel">
      <div className="stats-panel-head">
        <div>
          {/* X9 (review 2026-12-19): behind the ⓘ, not a permanent line. */}
          <div className="stats-panel-title">Score movers<InfoTooltip iconSize={12} width={200} about="Score movers" text="Test mints are not included." /></div>
        </div>
        <div className="stats-tab-toggle">
          <button type="button" className={`stats-tab-btn${period === '7d' ? ' active' : ''}`} onClick={() => onPeriodChange('7d')}>7d</button>
          <button type="button" className={`stats-tab-btn${period === '30d' ? ' active' : ''}`} onClick={() => onPeriodChange('30d')}>30d</button>
        </div>
      </div>
      {note}
      <div
        style={{ opacity: refreshing ? 0.5 : 1, transition: 'opacity 0.15s ease' }}
        aria-busy={refreshing || loading}
      >
        <div className="stats-movers-cols">
          <div>
            <div className="stats-movers-section-label up"><TrendingUp size={15} aria-hidden="true" /> Up</div>
            <div className="stats-movers-rows">{renderRows(data?.risers ?? [], 'up')}</div>
          </div>
          <div>
            <div className="stats-movers-section-label down"><TrendingDown size={15} aria-hidden="true" /> Down</div>
            <div className="stats-movers-rows">{renderRows(data?.fallers ?? [], 'down')}</div>
          </div>
        </div>
      </div>
      {footer}
    </div>
  )
}
