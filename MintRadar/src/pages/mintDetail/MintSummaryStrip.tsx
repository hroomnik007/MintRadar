// Mint Detail figure strip (moved out of MintDetail.tsx on 2026-12-11, no behaviour change): Reliability Score, latency with
// "Show my latency", uptime 24h, community rating, software. Every value is computed in MintDetail and passed in.
import type { ReactNode } from 'react'
import { InfoTooltip } from '@/components/InfoTooltip'
import { CLIENT_LATENCY_BUTTON_LABEL, PROBE_LOCATION } from '@/constants/probeLocation'
import { TRACKED_NUTS } from '@/constants/nuts'
import { MIN_MEANINGFUL_REVIEWS } from '@/utils/mintFormatting'
import { AUDIT_MIN_SAMPLES } from '@/utils/auditScore'
import { reviewSurgeText } from '@/utils/tooltipTexts'
import { starString } from './reviewFormat'
import { uptimeColor } from './uptimeColor'

export interface MintSummaryStripProps {
  scorePending: boolean
  scoreText: string
  scoreA11y: { role?: 'img'; 'aria-label'?: string }
  scoreTone: (color: string) => string
  badgeInfo: { color: string }
  tsInfo: { label: string }
  badgeLastNote: ReactNode
  setShowReliabilityBreakdown: (open: boolean) => void
  latency: number | null
  isArchived: boolean
  testClientLatency: () => Promise<void>
  testingLatency: boolean
  clientLatency: number | string | null
  uptimeTile: { value: ReactNode; sub: ReactNode; pct: number | null | undefined }
  tileReviewCount: number | null
  tileAvgRating: number | null
  reviewSurge: boolean | undefined
  tileOperatorExcluded: number
  operatorExcludedNote: string
  nutCount: number
  version: string | undefined
  isOutdated: boolean
  disabledNuts: readonly string[]
  /** D2 (report 2026-12-20): swaps without an attributed failure over the deciding audit window; null while there is no usable audit data. */
  swapsElsewhere: number
  swaps: { ok: number; total: number; days: number } | null
}

export function MintSummaryStrip({
  scorePending, scoreText, scoreA11y, scoreTone, badgeInfo, tsInfo, badgeLastNote, setShowReliabilityBreakdown, latency,
  isArchived, testClientLatency, testingLatency, clientLatency, uptimeTile, tileReviewCount, tileAvgRating, reviewSurge,
  tileOperatorExcluded, operatorExcludedNote, nutCount, version, isOutdated, disabledNuts, swaps, swapsElsewhere,
}: MintSummaryStripProps) {
  return (
    <div className="md-summary md-strip">
      <div className="md-sc md-sc-score" data-testid="md-summary-score">
        <div className="md-sc-value md-strip-readout" style={{color: scorePending ? 'var(--text-faint)' : scoreTone(badgeInfo.color)}} {...scoreA11y}>{scoreText}</div>
        <div className="md-sc-label">Reliability Score</div>
        <div className="md-sc-sub">
          {/* The band word alone ("High", owner 2026-11-19; "Pending" while the score is pending, so the tile keeps its
              height when it arrives). No "Operational health, not solvency." sentence since 2026-12-11 (owner): the
              word and "How it is made" share one line, so the strip is lower; the footer of every page says it. */}
          <span>{scorePending ? 'Pending' : tsInfo.label.replace(/ Reliability$/, '')}{badgeLastNote}</span>
          <button type="button" className="md-strip-link md-sc-score-link" onClick={() => openScoreBreakdown(setShowReliabilityBreakdown)}>How it is made</button>
        </div>
      </div>
      <div className="md-sc md-sc-latency">
        <div className="md-sc-value">{latency !== null ? <>{latency}<span className="md-strip-unit"> ms</span></> : '—'}</div>
        {/* MH3 (headers report v3): where it was measured beside the word; phones drop "From" (E0 A: "Latency Nuremberg"). */}
        <div className="md-sc-label">Latency <span className="md-sc-label-aside"><span className="md-sc-from">From </span>{PROBE_LOCATION}</span></div>
        <div className="md-sc-sub">
          {/* No "Show my latency" for an archived mint (N5, 2026-11-27): it has not answered for days, often its DNS is gone.
              An invisible slot of the same box keeps the strip as tall as for any other mint (mint-detail-hero-offline). */}
          {isArchived && <span className="latency-test-btn latency-test-slot" aria-hidden="true">{CLIENT_LATENCY_BUTTON_LABEL}</span>}
          {!isArchived && <button
            type="button"
            onClick={() => { void testClientLatency() }}
            disabled={testingLatency}
            className="latency-test-btn"
          >
            {testingLatency && <span className="latency-spinner" />}
            {/* The result replaces the label in the same button (same spot, same height, the strip does not grow);
                a click measures again. */}
            {clientLatency === null ? CLIENT_LATENCY_BUTTON_LABEL
              : typeof clientLatency === 'number' ? `Your latency: ${clientLatency} ms`
              : clientLatency.startsWith('Unreachable') ? <>Unreachable<span className="sr-only">{clientLatency.slice('Unreachable'.length)}</span></>
              : clientLatency}
          </button>}
        </div>
      </div>
      <div className="md-sc md-sc-uptime">
        <div className="md-sc-value" style={{color: uptimeColor(uptimeTile.pct)}}>{splitPercent(uptimeTile.value)}</div>
        <div className="md-sc-label">Uptime 24 h</div>
        <div className="md-sc-sub" data-testid="md-uptime-24h-checks">{uptimeTile.sub}</div>
      </div>
      <div className="md-sc md-sc-rating">
        {tileReviewCount === null ? (
          <div className="md-sc-value sm" style={{color:'var(--text-faint)'}} aria-label="Loading reviews">…</div>
        ) : tileReviewCount === 0 ? (
          <div className="md-sc-value sm" style={{color:'var(--text-faint)'}}>No reviews yet</div>
        ) : tileAvgRating !== null ? (
          <div className="md-sc-value" style={{opacity: tileReviewCount < MIN_MEANINGFUL_REVIEWS ? 0.6 : 1}}>
            <span className="md-sc-rating-num">{tileAvgRating}</span>{' '}
            <span className="md-sc-stars" aria-label={`${tileAvgRating} out of 5`}>{starString(tileAvgRating)}</span>
          </div>
        ) : (
          <div className="md-sc-value sm" style={{color:'var(--text-faint)'}}>Unrated</div>
        )}
        <div className="md-sc-label md-strip-label-row">
          Community rating
          {reviewSurge && (
            <InfoTooltip
              className="review-surge-flag"
              tone="warn"
              width={210}
              iconSize={11}
              label="Recent review surge"
              text={reviewSurgeText()}
            />
          )}
          {tileOperatorExcluded > 0 && (
            <InfoTooltip
              className="operator-excluded-info"
              width={220}
              iconSize={11}
              label="Operator reviews not counted"
              text={operatorExcludedNote}
            />
          )}
        </div>
        {tileReviewCount !== null && tileReviewCount > 0 && (
          <div className="md-sc-sub">
            {tileReviewCount} review{tileReviewCount !== 1 ? 's' : ''}
            {tileReviewCount < MIN_MEANINGFUL_REVIEWS ? ', too few to be reliable' : ''}
          </div>
        )}
      </div>
      <div className="md-sc md-sc-software">
        {/* MH2 (headers report v3): "14 of 14" / "NUTs supported", the software as the detail line ("Nutshell 0.22.0"). */}
        <div className="md-sc-value"><span className="md-sc-nut-count">{nutCount}</span><span className="md-strip-unit"> of {TRACKED_NUTS.length}</span></div>
        <div className="md-sc-label">NUTs supported</div>
        <div className="md-sc-sub">
          <span className="md-strip-code">{version ? version.replace('/', ' ') : 'Version unknown'}</span>
          {isOutdated && <span className="md-outdated-pill">Outdated</span>}
          {disabledNuts.length > 0 && <span className="md-sc-nut-disabled">{disabledNuts.length} disabled</span>}
        </div>
      </div>
      {/* D2: the strongest figure of the Audit tab, the share of swaps that worked (same count as the Audit row of the score). */}
      <div className="md-sc md-sc-swaps" data-testid="md-summary-swaps">
        {swaps && swaps.total > 0 ? (
          <div className="md-sc-value">{Math.round((swaps.ok / swaps.total) * 100)}<span className="md-strip-unit">%</span></div>
        ) : (
          <div className="md-sc-value sm" style={{color:'var(--text-faint)'}}>No data</div>
        )}
        <div className="md-sc-label">Swaps worked</div>
        <div className="md-sc-sub">{swaps && swaps.total > 0 ? `${swaps.ok} of ${swaps.total} in ${swaps.days} d` : `Fewer than ${AUDIT_MIN_SAMPLES} swaps`}</div>
        {swaps && swapsElsewhere > 0 && <div className="md-sc-sub">{swapsElsewhere} more failed elsewhere</div>}
      </div>
    </div>
  )
}

/** "100%" as the number and a smaller unit (MH2, headers report v3); any other text ("—") as it is. */
function splitPercent(value: ReactNode): ReactNode {
  if (typeof value !== 'string' || !value.endsWith('%')) return value
  return <>{value.slice(0, -1)}<span className="md-strip-unit">%</span></>
}

// P5 (UI/UX review 2026-12-16): from 1024px the Overview shows the same breakdown in its side panel ("How the N is made"),
// so the link scrolls there and moves focus to its heading; below 1024px (or on another tab, where the panel is not
// rendered) it opens the dialog as before.
function openScoreBreakdown(openDialog: (open: boolean) => void) {
  const heading = document.getElementById('md-rb-title')
  if (heading && window.matchMedia('(min-width: 1024px)').matches) {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    heading.closest('section')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    heading.focus({ preventScroll: true })
    return
  }
  openDialog(true)
}
