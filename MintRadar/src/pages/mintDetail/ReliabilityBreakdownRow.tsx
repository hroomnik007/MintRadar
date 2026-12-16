// One row of the Reliability Score breakdown (moved out of MintDetail.tsx on 2026-12-15, no change).
import { InfoTooltip } from '@/components/InfoTooltip'
import { SCORE_PENDING_TEXT } from '@/utils/mintFormatting'

// One row of the Reliability Score breakdown (label + info tooltip + measured
// value + score bar). Rendered both inline on the Overview sidebar panel and
// inside the "Reliability Score Breakdown" modal; each usage has its own tooltip.
export type BreakdownRow = Parameters<typeof ReliabilityBreakdownRow>[0]

export function ReliabilityBreakdownRow({ label, display, displayLabel, displayMono, score, max, color, tooltip, note, detail }: {
  label: string
  display: string
  // P4 (UI/UX review 2026-12-16): a data value (the software version) is mono, like everywhere else.
  displayMono?: boolean
  // aria-label of a placeholder display ("—"), so it is announced as "not available yet".
  displayLabel?: string
  note?: string
  // Full-width explanation under the row (wraps; `display` is ellipsized at 170px).
  detail?: string
  // null = not known yet: shown as "—/max" with an empty bar.
  score: number | null
  max: number
  color: string
  tooltip: string
}) {
  return (
    <div className="rb-row">
      <div className="rb-row-top">
        <span className="rb-row-label">
          {label}
          <InfoTooltip iconSize={11} width={220} about={label} text={tooltip} />
        </span>
        <div className="rb-row-right">
          {note && <InfoTooltip text={tooltip} width={220}><span className="rb-row-note">{note}</span></InfoTooltip>}
          <span className={`rb-row-display${displayMono ? ' rb-row-display--mono' : ''}`} {...(displayLabel ? { role: 'img', 'aria-label': displayLabel } : {})}>{display}</span>
          <span className="rb-row-score" style={{ color }}>{score ?? SCORE_PENDING_TEXT}/{max}</span>
        </div>
      </div>
      {detail && <div className="rb-row-detail">{detail}</div>}
      <div className="rb-row-bar">
        <div style={{ height: '100%', width: `${((score ?? 0) / max) * 100}%`, background: color, borderRadius: 2, transition: 'width 0.3s ease' }} />
      </div>
    </div>
  )
}
