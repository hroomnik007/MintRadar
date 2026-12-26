import { reviewSurgeText, sameOperatorText, TEST_MINT_TEXT, failedPayoutsPillText, failedPayoutsTooltip, WITHDRAWALS_OFF_LABEL, WITHDRAWALS_OFF_TEXT } from '@/utils/tooltipTexts'
import { cardFailedPayouts } from '@/utils/mintFormatting'
import { isNutDisabled } from '@/utils/nutSupport'
import { lazy, Suspense, useState, type CSSProperties, useId } from 'react'
import { Link } from 'react-router-dom'
import { useMintHoverPrefetch } from '@/hooks/useMintHoverPrefetch'
import { ArrowLeftRight } from 'lucide-react'
import { MintFavicon } from '@/components/mint/MintFavicon'
import { UptimeBars } from '@/components/mint/UptimeBars'
import { mintHourTone, uptimeHourReadouts } from '@/utils/uptimeBars'
import { WatchStar } from '@/components/mint/WatchStar'
import { InfoTooltip } from '@/components/InfoTooltip'
import type { KnownMint } from '@/hooks/useKnownMints'
import { displayName as mintDisplayName, shouldShowHostLine, isNewMint, cardLatencyLabel, cardLightningLabel, headlineLatencyMs, latencyColor, isUptime30dLow, uptime30dShown, formatUptime30d, formatTimeAgo, statusDotColor, mintStatusLabel } from '@/utils/mintFormatting'
import { mintStatus } from '@/utils/mintStatus'
import { isTestMint } from '@/constants/testMints'
import { sortUnits } from '@/utils/sortUnits'
import { SCORE_BAND_HIGH, SCORE_BAND_MODERATE } from '@/utils/methodology'

// MintCard is on the home page, so what pulls in Dexie and the relay code (the Watchlist alerts) is loaded on use, not with
// the card (src/core/nostr/lazy.ts). The Watchlist page imports the
// alerts statically, so they are ready by the time its cards render.
const WatchAlerts = lazy(() => import('@/components/mint/NotifyStrip').then(m => ({ default: m.WatchAlerts })))
const AlertBell = lazy(() => import('@/components/mint/NotifyStrip').then(m => ({ default: m.AlertBell })))

function getHostname(url: string): string {
  try { return new URL(url).hostname } catch { return url }
}

// The mint card of the Mints page and the Watchlist (there with its alerts).
export function MintCard({
  mint,
  onCompare,
  showAlerts,
  sameOperatorUrls,
  duplicateDisplayNames,
}: {
  mint: KnownMint
  onCompare?: (url: string) => void
  /** Watchlist: the bell in the foot, which opens the mint's alert options under it. */
  showAlerts?: boolean
  // Other tracked mint URLs sharing this mint's /v1/info pubkey — see
  // groupMintsByPubkey() in mintFormatting.ts. Renders a "Same operator" badge
  // in the pill row; cards are never merged, only labeled.
  sameOperatorUrls?: string[]
  // From computeDuplicateMintNames() over the full known-mints list — lets
  // displayName()/shouldShowHostLine() tell a genuine sibling name collision
  // (e.g. two "aleafnd.org" mints) apart from a mint whose own name simply
  // happens to be a domain-suffix of its hostname with no real collision
  // (e.g. name="cashu.chat", url="https://mint.cashu.chat"). Omitted →
  // callers without the full list (rare) get the safe default: no fallback.
  duplicateDisplayNames?: ReadonlySet<string> | undefined
}) {
  const { onMintPointerEnter, onMintPointerLeave } = useMintHoverPrefetch()
  // Fixed when the card mounts (the hour labels of the bar readouts); a render must not call Date.now() itself.
  const [mountedAt] = useState(() => Date.now())
  const [alertsOpen, setAlertsOpen] = useState(false)
  const alertsId = useId()
  const hostname = getHostname(mint.url)
  const isOnline = mint.online === true
  // 24 h median, else the latest probe (headlineLatencyMs): the same figure as the list view, Mint Detail and the sort.
  const latency = headlineLatencyMs(mint)
  const isOfflineDegraded = mint.degraded === true
  // Archived: the backend stopped probing the mint after a long outage. The card says "Archived" (muted,
  // not the red "Offline"): it is a state of the listing, not a fresh failure. Still dimmed like a degraded card.
  const isArchived = mint.archived === true
  // One status rule with the wallet API (utils/mintStatus.ts): a degraded mint reads "Offline"
  // everywhere (U2, 2026-12-22).
  const statusWord = mintStatusLabel(mintStatus(mint))
  // Offline (24h+) cards are not dimmed with opacity; status colours are muted towards a text token instead.
  const offlineTone = (color: string, base: string) =>
    isOfflineDegraded ? `color-mix(in srgb, ${color} 50%, ${base})` : color
  // Latency is coloured only when slow (latencyColor, the list view's rule); the error tone is lifted like the chip's.
  const latencyTone = (ms: number) => {
    const c = latencyColor(ms)
    return c === 'var(--slow)' ? 'color-mix(in srgb, var(--red) 85%, var(--text))' : c
  }
  const displayName = mintDisplayName(mint, duplicateDisplayNames)
  const showHost = shouldShowHostLine(mint, duplicateDisplayNames)
  const isNew = isNewMint(mint.discoveredAt ?? null)
  const lightningLabel = cardLightningLabel(mint)
  const reliabilityBadges = (
    <>
      {isTestMint(mint.url) && (
        <InfoTooltip text={TEST_MINT_TEXT}>
          <span className="card-reliability-badge card-reliability-badge-test-mint">Test mint</span>
        </InfoTooltip>
      )}
      {sameOperatorUrls && sameOperatorUrls.length > 0 && (
        <InfoTooltip
          width={260}
          text={sameOperatorText(sameOperatorUrls.map(getHostname))}
        >
          <span className="card-reliability-badge card-reliability-badge-same-op">Shared key</span>
        </InfoTooltip>
      )}
    </>
  )

  // Reliability readout (2026-11-19 redesign, phase 3): the condensed number in its band colour and one word under it.
  const score = mint.reliabilityScore
  const scoreColor = score == null ? 'var(--text3)' : offlineTone(score >= SCORE_BAND_HIGH ? 'var(--green-bright)' : score >= SCORE_BAND_MODERATE ? 'var(--amber)' : 'var(--red)', 'var(--text3)')
  // The state (Offline / Archived) is said once, in the card foot; the score keeps its band word (greyed when offline).
  // No score on an offline mint is said as such, not "yet", which read as a new mint on long-tracked ones (2026-12-13 review, U3).
  const scoreWord = score == null ? (isOnline ? 'No score yet' : 'No score while offline') : score >= SCORE_BAND_HIGH ? 'High' : score >= SCORE_BAND_MODERATE ? 'Moderate' : 'Low'
  const units = mint.units && mint.units.length > 0 ? sortUnits(mint.units).join(', ') : null
  // Withdrawals switched off (2026-12-26, owner): "Online" alone hid it until the mint was opened. The foot has room for one
  // warning, and this one matters more than past failed swaps, so it replaces that pill.
  const withdrawalsOff = isOnline && isNutDisabled(mint.nutsLimits?.['5'])
  // "LN in" beside "Withdrawals off" says the same thing twice and pushed the units into an ellipsis.
  // "LN" as such since 2026-12-14 (owner: wallet users know it, and the failed-payouts pill needs the room).
  const lightningText = withdrawalsOff ? null : lightningLabel
  const failedPayouts = withdrawalsOff ? null : cardFailedPayouts(mint)
  const payoutText = failedPayouts ? failedPayoutsPillText(failedPayouts.blamed, failedPayouts.kind) : null
  const uptime24h = uptime30dShown(mint.uptimePct24hExact, mint.uptimePct24h)
  const lowUptime24h = isUptime30dLow(uptime24h)
  // "Archived" is the state word of the foot; it had a pill with the same word beside it until 2026-12-22 (U1).
  // No "New" beside "Withdrawals off" either: three words and two units do not fit a narrow foot.
  const stateBadge = isNew && !withdrawalsOff && !(isArchived && !isOnline) ? (
    <span className="card-pill card-hdr-badge card-hdr-new" style={{ fontWeight: 600, color: 'color-mix(in srgb, var(--amber) 80%, var(--text))', background: 'var(--amber-soft)', border: '1px solid var(--amber-soft-strong)' }}>New</span>
  ) : null
  const hasBadges = stateBadge !== null || isTestMint(mint.url) || (sameOperatorUrls?.length ?? 0) > 0

  return (
    <div
      className={`mint-card${isOfflineDegraded ? ' offline' : ''}`}
      // M5 (review 2026-12-19): a name per mint lets a sort change move each card to its new place (Dashboard). It is a
      // custom property: the card takes it as its view-transition-name only while a transition runs (12-redesign-1119.css),
      // so the rest of the time a card is no stacking context of its own.
      style={{ '--vt-name': `mc-${mint.url.replace(/[^a-zA-Z0-9]/g, '-')}` } as CSSProperties}
      onPointerEnter={() => { onMintPointerEnter(mint.url) }}
      onPointerLeave={onMintPointerLeave}
    >
      <div className="card-top">
        <div className="card-name-row">
          <MintFavicon url={mint.url} name={mint.name} iconUrl={mint.iconUrl ?? null} size={36} radius={9} className={isOfflineDegraded ? 'card-avatar-offline' : ''} />
          <div className="card-id">
            <div className="card-name-line">
              {/* Stretched link: its ::after covers the whole card (see .card-link in Dashboard.css), so the
                  card opens with middle/ctrl/cmd-click and "copy link address". Buttons and chips with a
                  title sit above the overlay (z-index: 1) and are not nested inside the <a>. */}
              <Link className="card-link" to={`/mint/${encodeURIComponent(mint.url)}`}>
                <span className="card-name" title={mint.nameFull ?? displayName}>{displayName}</span>
              </Link>
              {/* Watch star right after the name (owner, 2026-11-18), not next to Compare. */}
              <WatchStar url={mint.url} name={displayName} className="card-star" />
            </div>
            {showHost && <div className="card-host" title={hostname}>{hostname}</div>}
          </div>
          <div className="card-reliability">
            <div className={`card-reliability-score${score == null ? ' card-reliability-score-na' : ''}`} style={{ color: scoreColor }}>
              {score ?? '–'}
            </div>
            <div className={score == null ? 'card-reliability-na' : 'card-reliability-label'}>{scoreWord}</div>
          </div>
        </div>
      </div>

      {/* The lower block is pinned to the bottom of the card, so cards in one grid row line up whether or not they carry
          a badges row. */}
      <div className="card-lower">
      {/* The last 24 hours, one bar per hour (owner 2026-11-22); Mint Detail keeps the 30 daily bars. No "24 h" / "Now"
          scale under it (X1, review 2026-12-19): the "Uptime 24 h" label says the period, each bar's readout says its hour. */}
      {mint.uptimeHourly24 && (
        <div className="card-trace">
          <UptimeBars days={mint.uptimeHourly24} unit="hour" toneOf={mintHourTone} readouts={uptimeHourReadouts(mint.uptimeHourly24, mountedAt)} />
        </div>
      )}

      <dl className="card-facts">
        <div className="latency-block">
          <dt className="latency-label">{isOfflineDegraded ? 'Last seen' : 'Latency'}</dt>
          {isOfflineDegraded ? (
            <dd className="latency-value muted">
              {mint.lastOnlineAt ? formatTimeAgo(new Date(mint.lastOnlineAt)) : 'Never seen online'}
            </dd>
          ) : isOnline && latency !== null ? (
            <dd className="latency-value" style={{ color: latencyTone(latency) }}>
              {latency}<span className="latency-unit">ms</span>
            </dd>
          ) : (
            <dd className="latency-value muted">{cardLatencyLabel(mint)}</dd>
          )}
        </div>
        <div>
          <dt>Uptime 24 h</dt>
          {/* The last 24 hours since 2026-11-22 (owner; it was the 30-day figure, which stays on Mint Detail): one decimal,
              rounded down, never 100 with a failed probe. Below the 30-day gate's threshold it is ochre, as before. */}
          <dd className="card-fact-value" data-testid="card-uptime-24h" data-low={lowUptime24h ? 'true' : undefined} style={lowUptime24h ? { color: offlineTone('var(--med)', 'var(--text2)') } : undefined}>
            {uptime24h == null ? '–' : <>{formatUptime30d(uptime24h)}<span className="latency-unit">%</span></>}
          </dd>
        </div>
        <div className="card-fact-reviews">
          <dt>Reviews</dt>
          {(mint.reviewCount ?? 0) > 0 && mint.reviewAvgRating != null ? (
            <dd className="card-reliability-rating">
              <span className="card-reliability-star" aria-hidden="true">★</span>
              <span className="card-reliability-rating-val">{mint.reviewAvgRating.toFixed(1)}</span>
              <span className="card-reliability-rating-n">({mint.reviewCount})</span>
              {mint.reviewSurge && (
                <InfoTooltip
                  className="card-review-surge-flag"
                  tone="warn"
                  width={200}
                  iconSize={12}
                  label="Recent review surge"
                  text={reviewSurgeText()}
                />
              )}
            </dd>
          ) : (
            <dd className="card-reliability-no-reviews">None yet</dd>
          )}
        </div>
      </dl>

      <div className="card-foot">
        <span className="card-state">
          <span
            className={`status-dot${isOnline ? ' online' : ''}`}
            style={{ background: statusDotColor(statusWord) }}
            aria-hidden="true"
          />
          <span className="card-state-word" style={isOfflineDegraded && !isArchived ? { color: 'color-mix(in srgb, var(--red) 65%, var(--text))', fontWeight: 600 } : undefined}>{statusWord}</span>
        </span>
        {withdrawalsOff && (
          <InfoTooltip width={240} text={WITHDRAWALS_OFF_TEXT}>
            <span className="card-off-pill">{WITHDRAWALS_OFF_LABEL}</span>
          </InfoTooltip>
        )}
        {/* State and identity badges sit in the foot, so a badge never makes one card taller than the next. */}
        {hasBadges && <span className="card-pills">{stateBadge}{reliabilityBadges}</span>}
        {(units || lightningText) && (
          <span className="card-units">
            {units}
            {units && lightningText ? ', ' : ''}
            {lightningText && <span className="card-ln">{lightningText}</span>}
          </span>
        )}
        {failedPayouts && (
          <InfoTooltip width={240} text={failedPayoutsTooltip(failedPayouts.blamed, failedPayouts.total)}>
            <span className="card-payout-pill"><span>{payoutText!.lead}</span>{' '}<span>{payoutText!.tail}</span></span>
          </InfoTooltip>
        )}
        {showAlerts && (
          <Suspense fallback={null}>
            <AlertBell mintUrl={mint.url} name={displayName} open={alertsOpen} onToggle={() => setAlertsOpen(o => !o)} controls={alertsId} />
          </Suspense>
        )}
        {onCompare && isOnline && (
          <button
            type="button"
            className="card-compare-btn"
            aria-label={`Compare ${displayName}`}
            title={`Compare ${displayName}`}
            onClick={e => { e.stopPropagation(); onCompare(mint.url) }}
          >
            <ArrowLeftRight size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      </div>

      {showAlerts && alertsOpen && (
        <Suspense fallback={null}>
          <WatchAlerts id={alertsId} mintUrl={mint.url} name={displayName} />
        </Suspense>
      )}
    </div>
  )
}
