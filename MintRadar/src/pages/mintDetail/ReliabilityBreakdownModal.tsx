// The "How the N is made" dialog of Mint Detail (was "Reliability Score Breakdown") (moved out of MintDetail.tsx on 2026-12-15, no change).
import { type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { IcClose } from '@/components/IcClose'
import { METHODOLOGY_VERSION } from '@/utils/methodology'
import { scoreFormulaText } from '@/utils/tooltipTexts'
import { LAST_SCORE_CAPTION } from '@/utils/unavailableMint'
import { reliabilityScoreColor } from '@/utils/mintFormatting'
import { ReliabilityBreakdownRow, type BreakdownRow } from './ReliabilityBreakdownRow'
import { useSheetSwipe } from '@/hooks/useSheetSwipe'

export function ReliabilityBreakdownModal({ dialogRef, onClose, reliabilityScore, scoreTone, scoreA11y, scoreText, badgeInfo, tsInfo, badgeLastNote, limitedDataLabel, unavailable, reliabilityBreakdownRows, storedCapLine }: {
  dialogRef: (dialog: HTMLElement | null) => void
  onClose: () => void
  reliabilityScore: number | null
  scoreTone: (c: string) => string
  scoreA11y: { role?: 'img'; 'aria-label'?: string }
  scoreText: string
  badgeInfo: { color: string; bg: string; border: string }
  tsInfo: { label: string }
  badgeLastNote: ReactNode
  limitedDataLabel: ReactNode
  unavailable: boolean
  reliabilityBreakdownRows: BreakdownRow[]
  storedCapLine: ReactNode
}) {
  const sheetSwipe = useSheetSwipe(onClose) // S7 (UI/UX review 2026-12-16): a bottom sheet on phones, pulled down to close
  return (
    <div className="rb-overlay" onClick={onClose}>
      <div className="rb-modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="reliability-breakdown-title" ref={dialogRef} {...sheetSwipe}>
        {/* S12 (UI/UX review 2026-12-16): the same name as the Overview panel ("How the 70 is made"), the methodology
            version as the subtitle under it (S7), the band word alone in the pill ("Moderate"). */}
        <div className="rb-head">
          <div className="rb-head-text">
            <div id="reliability-breakdown-title" className="rb-title">{reliabilityScore === null ? 'How the score is made' : `How the ${scoreText} is made`}</div>
            <Link to="/methodology" className="md-method-ver rb-method-ver">Methodology version {METHODOLOGY_VERSION}</Link>
          </div>
          <button type="button" className="rb-close" onClick={onClose} aria-label="Close"><IcClose /></button>
        </div>
        <div className="rb-hero">
          <div className="rb-hero-score" style={{color:reliabilityScore === null ? 'var(--text3)' : scoreTone(reliabilityScoreColor(reliabilityScore))}} {...scoreA11y}>{scoreText}</div>
          <span className="rb-hero-badge" data-testid="rb-hero-badge" style={{color:badgeInfo.color,background:badgeInfo.bg,borderColor:badgeInfo.border}}>{tsInfo.label.replace(/ Reliability$/, '')}{badgeLastNote}</span>
          {limitedDataLabel}
        </div>
        {unavailable && <div className="rb-scope-note md-ua-caption">{LAST_SCORE_CAPTION}</div>}
        {reliabilityBreakdownRows.map(row => (
          <ReliabilityBreakdownRow key={row.label} {...row} />
        ))}
        {storedCapLine}
        <div className="rb-formula">
          {scoreFormulaText()}
          {' '}<Link to="/methodology" className="rb-method-link">How the score is computed</Link>
        </div>
      </div>
    </div>
  )
}
